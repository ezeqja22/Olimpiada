import React, { useRef, useState } from "react";
import axios from "axios";
import Dialog from "./Dialog";
import { UserAvatar } from "./problem-detail/commentUi";
import { useToast } from "./ToastProvider";
import { useConfirm } from "./ConfirmProvider";
import { useLanguage } from "../context/LanguageContext";
import { API, authHeaders } from "../catalogue";

/** Edits the member's picture and text. `onChange` receives the changed fields. */
export default function ProfileDialog({ user, onChange, onClose }) {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const [bio, setBio] = useState(user.bio || "");
  const [busy, setBusy] = useState(false);
  const picker = useRef(null);

  const send = async (request, done, failed) => {
    setBusy(true);
    try {
      done((await request()).data);
    } catch {
      showToast(failed, "error");
    } finally { setBusy(false); }
  };
  const save = (event) => {
    event.preventDefault();
    send(() => axios.put(`${API}/auth/user/profile`, { bio }, { headers: authHeaders() }),
      () => { onChange({ bio }); showToast(t("Profili u ruajt.", "Profile saved."), "success"); onClose(); },
      t("Profili nuk u ruajt. Provo përsëri.", "The profile was not saved. Please try again."));
  };
  const upload = (event) => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { showToast(t("Fotografia duhet të jetë nën 5 MB.", "The picture must be under 5 MB."), "error"); return; }
    const body = new FormData();
    body.append("file", file);
    send(() => axios.post(`${API}/auth/user/profile-picture`, body, { headers: authHeaders() }),
      (data) => onChange({ profile_picture: data.file_path }),
      t("Fotografia nuk u ngarkua. Provo përsëri.", "The picture was not uploaded. Please try again."));
  };
  const remove = async () => {
    if (!await confirm({ title: t("Hiq fotografinë?", "Remove the picture?"), message: t("Në vend të saj do të shfaqet shkronja e parë e emrit.", "The first letter of your name will be shown instead."), confirmText: t("Hiq", "Remove"), cancelText: t("Anulo", "Cancel") })) return;
    send(() => axios.delete(`${API}/auth/user/profile-picture`, { headers: authHeaders() }),
      () => onChange({ profile_picture: null }),
      t("Fotografia nuk u hoq. Provo përsëri.", "The picture was not removed. Please try again."));
  };

  return <Dialog title={t("Ndrysho profilin", "Edit profile")} onClose={onClose}>
    <form className="route-form" onSubmit={save}>
      <div className="profile-picture">
        <UserAvatar user={user} size={84} />
        <input ref={picker} type="file" accept="image/*" hidden onChange={upload} />
        <button type="button" className="route-button route-button--line" disabled={busy} onClick={() => picker.current.click()}>{user.profile_picture ? t("Ndrysho fotografinë", "Change picture") : t("Shto fotografi", "Add a picture")}</button>
        {user.profile_picture && <button type="button" className="route-text-button route-text-button--danger" disabled={busy} onClick={remove}>{t("Hiqe", "Remove")}</button>}
      </div>
      <label className="route-field">{t("Rreth teje", "About you")}<textarea rows={4} value={bio} onChange={(event) => setBio(event.target.value)} /></label>
      <div className="route-actions">
        <button className="route-button" disabled={busy}>{t("Ruaj", "Save")}</button>
        <button type="button" className="route-button route-button--line" onClick={onClose}>{t("Anulo", "Cancel")}</button>
      </div>
    </form>
  </Dialog>;
}
