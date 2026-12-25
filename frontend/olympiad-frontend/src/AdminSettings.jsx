import React, { useEffect, useId, useState } from "react";
import axios from "axios";
import { accountError } from "./accountText";
import { API, authHeaders, textKey } from "./catalogue";
import { AdminState, useAdminText } from "./components/AdminKit";
import { useConfirm } from "./components/ConfirmProvider";
import { PublishingHeader } from "./components/PublishingWorkspace";
import { useToast } from "./components/ToastProvider";
import { shortDate, utcMillis } from "./dates";
import { settingsGroups } from "./settingsFields";

function SettingField({ field: [key, type, sq, en, limits], setting, onChange }) {
  const { lang, t } = useAdminText();
  const id = useId();
  const value = setting?.value ?? "";
  const change = (event) => onChange(key, event.target.value);
  const changed = setting?.updated_at && <small>{t("Ndryshuar më", "Changed on")} {shortDate(utcMillis(setting.updated_at), lang)}{setting.updated_by && t(` nga ${setting.updated_by}`, ` by ${setting.updated_by}`)}</small>;
  if (type === "boolean") return <div className="admin-setting">
    <label className="route-check" htmlFor={id}><input id={id} type="checkbox" checked={String(value) === "true"} onChange={(event) => onChange(key, String(event.target.checked))} />{t(sq, en)}</label>{changed}
  </div>;
  return <div className="admin-setting">
    <label htmlFor={id}>{t(sq, en)}</label>
    {type === "textarea" ? <textarea id={id} rows={3} value={value} onChange={change} />
      : <input id={id} type={type} min={limits?.[0]} max={limits?.[1]} value={value} onChange={change} />}
    {limits && <small>{t(`Nga ${limits[0]} deri në ${limits[1]}.`, `From ${limits[0]} to ${limits[1]}.`)} </small>}{changed}
  </div>;
}

export default function AdminSettings() {
  const { lang, t } = useAdminText();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const [settings, setSettings] = useState(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [open, setOpen] = useState("site");
  const [search, setSearch] = useState("");
  const [test, setTest] = useState(null);
  const config = { headers: authHeaders() };

  const load = async () => {
    setFailed(false);
    try {
      const { data } = await axios.get(`${API}/get-settings`, config);
      setSettings(Object.assign({}, ...Object.values(data || {})));
      setDirty(false);
    } catch {
      setFailed(true);
    }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (key, value) => { setDirty(true); setSettings((previous) => ({ ...previous, [key]: { ...previous[key], value } })); };
  const fail = (error) => showToast(accountError(error, lang, "Veprimi dështoi. Kontrollo vlerat dhe provo përsëri.", "That did not work. Check the values and try again."), "error");
  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const values = Object.fromEntries(Object.entries(settings).filter(([, entry]) => entry?.value !== undefined).map(([key, entry]) => [key, entry.value ?? ""]));
      await axios.post(`${API}/save-settings`, { settings: values }, config);
      showToast(t("Cilësimet u ruajtën.", "The settings were saved."), "success");
      await load();
    } catch (error) {
      fail(error);
    } finally {
      setSaving(false);
    }
  };
  const startOver = async (path, title, message, confirmText, done) => {
    if (!await confirm({ title, message, confirmText, variant: "danger" })) return;
    try {
      await axios.post(`${API}/admin/settings/${path}`, {}, config);
      showToast(done, "success");
      load();
    } catch (error) {
      fail(error);
    }
  };
  const exportFile = async () => {
    try {
      const { data } = await axios.get(`${API}/admin/settings/export`, config);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      link.download = `settings-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (error) {
      fail(error);
    }
  };
  const runTest = async () => {
    try {
      const { data: { results } } = await axios.get(`${API}/test-settings`, config);
      setTest(results);
    } catch (error) {
      fail(error);
    }
  };

  const query = textKey(search).trim();
  const groups = settingsGroups.map((group) => ({
    ...group,
    fields: group.fields.filter(([key, , sq, en]) => !query || textKey([group.sq, group.en, sq, en, key.replaceAll("_", " ")].join(" ")).includes(query)),
  })).filter((group) => group.fields.length);
  const shown = query ? groups : groups.filter((group) => group.id === open);
  const yesNo = (value) => (value ? t("Po", "Yes") : t("Jo", "No"));

  return <div className="publishing-workspace">
    <PublishingHeader title={t("Cilësimet", "Settings")} description={t("Ndryshimet vlejnë për të gjithë faqen sapo t'i ruash.", "Changes apply to the whole site as soon as you save them.")} />
    <AdminState loading={!settings && !failed} error={failed && t("Cilësimet nuk u ngarkuan.", "The settings could not be loaded.")} onRetry={load} />
    {settings && <div className="publishing-settings-columns">
      <aside>
        <label>{t("Kërko cilësimet", "Search settings")}<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        {!query && <nav className="admin-groups" aria-label={t("Grupet e cilësimeve", "Settings groups")}>
          {settingsGroups.map((group) => <button key={group.id} type="button" aria-pressed={open === group.id} onClick={() => setOpen(group.id)}>{t(group.sq, group.en)}</button>)}
        </nav>}
      </aside>
      <form onSubmit={save}>
        {!shown.length && <p role="status">{t("Nuk u gjet asnjë cilësim.", "No matching settings.")}</p>}
        {shown.map((group) => <section key={group.id} className="publishing-section"><header><h2>{t(group.sq, group.en)}</h2></header>
          {group.fields.map((field) => <SettingField key={field[0]} field={field} setting={settings[field[0]]} onChange={change} />)}</section>)}
        {shown.length > 0 && <div className="admin-save"><button type="submit" className="route-button" disabled={saving || !dirty}>{saving ? t("Duke ruajtur…", "Saving…") : t("Ruaj ndryshimet", "Save changes")}</button>
          {dirty && <span role="status">{t("Ke ndryshime të paruajtura.", "You have unsaved changes.")}</span>}</div>}
      </form>
    </div>}
    <details className="publishing-maintenance"><summary>{t("Kopje, provë dhe vlerat fillestare", "Backup, test and default values")}</summary>
      <div className="admin-actions">
        <button type="button" className="route-text-button" onClick={exportFile}>{t("Shkarko një kopje", "Download a copy")}</button>
        <button type="button" className="route-text-button" onClick={runTest}>{t("Provo cilësimet", "Test the settings")}</button>
        <button type="button" className="route-text-button" onClick={() => startOver("initialize", t("T'i plotësojmë vlerat fillestare?", "Fill in the default values?"), t("Cilësimet pa vlerë marrin vlerën fillestare.", "Settings without a value get the default one."), t("Plotëso", "Fill in"), t("Vlerat fillestare u plotësuan.", "The default values were filled in."))}>{t("Plotëso vlerat që mungojnë", "Fill in missing values")}</button>
        <button type="button" className="route-text-button route-text-button--danger" onClick={() => startOver("reset", t("Të kthehen të gjitha cilësimet?", "Reset all settings?"), t("Çdo cilësim kthehet në vlerën fillestare. Kjo nuk zhbëhet.", "Every setting goes back to its default. This cannot be undone."), t("Kthe cilësimet", "Reset settings"), t("Cilësimet u kthyen.", "The settings were reset."))}>{t("Kthe të gjitha cilësimet", "Reset all settings")}</button>
      </div>
      {test && <dl className="publishing-health" role="status">{[
        [t("Emri i faqes", "Site name"), test.site_name], [t("Mirëmbajtje", "Maintenance"), yesNo(test.maintenance_mode)],
        [t("Forumet e hapura", "Forums open"), yesNo(test.forums_enabled)], [t("Regjistrimi i hapur", "Sign-ups open"), yesNo(test.registration_enabled)],
        [t("Dërgimi i email-eve", "Email sending"), test.email_configured ? t("Gati", "Ready") : t("Nuk është gati", "Not ready")],
      ].map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>}
    </details>
  </div>;
}
