import React, { useState } from "react";
import axios from "axios";
import { API, authHeaders } from "./catalogue";
import { AdminState, useAdminText } from "./components/AdminKit";
import ModerationHistory from "./components/ModerationHistory";
import { PublishingHeader } from "./components/PublishingWorkspace";

export default function AdminUserHistory() {
  const { t } = useAdminText();
  const [username, setUsername] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const search = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    setData(null);
    try {
      const member = await axios.get(`${API}/auth/user/${encodeURIComponent(username.trim())}`, { headers: authHeaders() });
      setData((await axios.get(`${API}/admin/users/${member.data.user.id}/moderation-history`, { headers: authHeaders() })).data);
    } catch (failure) {
      setError(failure.response?.status === 404 ? t("Nuk ka anëtar me këtë emër.", "There is no member with this name.") : t("Historiku nuk u ngarkua.", "The history could not be loaded."));
    } finally {
      setLoading(false);
    }
  };

  return <div className="publishing-workspace">
    <PublishingHeader title={t("Historiku i përdoruesve", "User history")} description={t("Paralajmërimet, bllokimet dhe vendimet e tjera për një anëtar.", "Warnings, bans and other decisions about a member.")} />
    <form className="admin-filters" onSubmit={search}>
      <label>{t("Emri i përdoruesit", "Username")}<input type="search" required value={username} onChange={(event) => setUsername(event.target.value)} /></label>
      <button type="submit" className="route-button" disabled={loading}>{t("Kërko", "Search")}</button>
    </form>
    <AdminState loading={loading} error={error} />
    {data && <section className="publishing-section"><header><h2>{data.user.username}</h2><p>{data.user.email}</p></header><ModerationHistory data={data} /></section>}
  </div>;
}
