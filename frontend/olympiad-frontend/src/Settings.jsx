import React, { useEffect, useState } from "react";
import axios from "axios";
import { Link, useNavigate } from "react-router-dom";
import RoutePage from "./components/RoutePage";
import Dialog from "./components/Dialog";
import { PasswordField } from "./components/AuthPage";
import { useAuth } from "./context/AuthContext";
import { useLanguage } from "./context/LanguageContext";
import { API, authHeaders } from "./catalogue";
import { accountError } from "./accountText";
import { shortDate, utcMillis } from "./dates";
import "./Settings.css";

const request = () => ({ headers: authHeaders() });

function PasswordDialog({ email, onClose }) {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const [form, setForm] = useState({ current: "", next: "", repeated: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const field = (name) => ({ id: `password-${name}`, value: form[name], disabled: busy, onChange: (event) => setForm({ ...form, [name]: event.target.value }) });

  const send = async (path, body, message) => {
    setBusy(true); setError("");
    try {
      await axios.post(`${API}/auth/${path}`, body, request());
      setDone(message);
    } catch (failure) {
      setError(accountError(failure, lang, "Veprimi dështoi. Provo përsëri.", "That did not work. Please try again."));
    } finally { setBusy(false); }
  };
  const submit = (event) => {
    event.preventDefault();
    if (form.next !== form.repeated) { setError(t("Fjalëkalimet e reja nuk përputhen.", "The new passwords do not match.")); return; }
    send("change-password", { old_password: form.current, new_password: form.next }, t("Fjalëkalimi u ndryshua. Pajisjet e tjera u nxorën nga llogaria.", "Password changed. Your other devices have been signed out."));
  };

  return <Dialog title={t("Ndrysho fjalëkalimin", "Change password")} onClose={onClose}>
    {done ? <div className="route-form"><p role="status">{done}</p><div className="route-actions"><button type="button" className="route-button" onClick={onClose}>{t("Mbyll", "Close")}</button></div></div>
      : <form className="route-form" onSubmit={submit}>
        <PasswordField label={t("Fjalëkalimi aktual", "Current password")} autoComplete="current-password" {...field("current")}
          aside={<button type="button" className="route-text-button" disabled={busy || !email} onClick={() => send("forgot-password", { email }, t("Të dërguam një lidhje me email për të vendosur një fjalëkalim të ri.", "We emailed you a link to set a new password."))}>{t("E harrova", "I forgot it")}</button>} />
        <PasswordField label={t("Fjalëkalimi i ri", "New password")} autoComplete="new-password" {...field("next")} />
        <PasswordField label={t("Përsërit fjalëkalimin e ri", "Repeat the new password")} autoComplete="new-password" {...field("repeated")} />
        {error && <p role="alert" className="route-error">{error}</p>}
        <div className="route-actions"><button className="route-button" disabled={busy}>{busy ? t("Duke ruajtur…", "Saving…") : t("Ruaj", "Save")}</button><button type="button" className="route-button route-button--line" onClick={onClose}>{t("Anulo", "Cancel")}</button></div>
      </form>}
  </Dialog>;
}

function DeleteDialog({ onClose, onDeleted }) {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async (path, body, next, sq, en) => {
    setBusy(true); setError("");
    try {
      await axios.post(`${API}/auth/${path}`, body, request());
      next();
    } catch (failure) {
      setError(accountError(failure, lang, sq, en));
      setBusy(false);
      return;
    }
    setBusy(false);
  };
  const submit = (event) => {
    event.preventDefault();
    if (codeSent) send("delete-account", { verification_code: code }, onDeleted, "Llogaria nuk u fshi. Provo përsëri.", "The account was not deleted. Please try again.");
    else send("delete-account-request", {}, () => setCodeSent(true), "Kodi nuk u dërgua. Provo përsëri.", "The code could not be sent. Please try again.");
  };
  return <Dialog title={t("Fshi llogarinë", "Delete account")} onClose={onClose}>
    <form className="route-form" onSubmit={submit}>
      {codeSent
        ? <label className="route-field">{t("Kodi i dërguar me email", "Code sent to your email")}<input autoComplete="one-time-code" inputMode="numeric" maxLength={6} required value={code} onChange={(event) => setCode(event.target.value)} /></label>
        : <p className="settings-warning">{t("Fshirja është përfundimtare. Problemet dhe komentet e tua mbeten, por pa emrin tënd. Për ta konfirmuar do të të dërgojmë një kod me email.", "Deletion is permanent. Your problems and comments stay, but without your name. We will email you a code to confirm it.")}</p>}
      {error && <p role="alert" className="route-error">{error}</p>}
      <div className="route-actions">
        <button className="route-button" disabled={busy}>{busy ? t("Prit pak…", "One moment…") : codeSent ? t("Fshi përfundimisht", "Delete permanently") : t("Dërgo kodin", "Send the code")}</button>
        <button type="button" className="route-button route-button--line" onClick={onClose}>{t("Anulo", "Cancel")}</button>
      </div>
    </form>
  </Dialog>;
}

const notificationGroups = [
  { key: "email", sq: "Me email", en: "By email", fields: ["likes", "follows", "forum_invitations", "forum_join_requests", "forum_deleted", "marketing"] },
  { key: "in_app", sq: "Në platformë", en: "On the site", fields: ["likes", "follows", "forum_deleted"] },
];
const notificationNames = {
  likes: { sq: "Pëlqime dhe komente", en: "Likes and comments" },
  follows: { sq: "Ndjekës të rinj", en: "New followers" },
  forum_invitations: { sq: "Ftesa në forume", en: "Forum invitations" },
  forum_join_requests: { sq: "Kërkesa për anëtarësim", en: "Forum join requests" },
  forum_deleted: { sq: "Fshirja e një forumi", en: "A forum is deleted" },
  marketing: { sq: "Lajme nga platforma", en: "Platform news" },
};

function Notifications() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const [choices, setChoices] = useState(null);
  const [state, setState] = useState("loading");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setState("loading");
    axios.get(`${API}/auth/notification-preferences`, request())
      .then(({ data }) => { if (active) { setChoices(data); setState(""); } })
      .catch(() => { if (active) setState("unavailable"); });
    return () => { active = false; };
  }, [version]);
  const change = async (name, value) => {
    const before = choices, next = { ...choices, [name]: value };
    setChoices(next); setState("saving");
    try {
      setChoices((await axios.put(`${API}/auth/notification-preferences`, next, request())).data);
      setState("saved");
    } catch {
      setChoices(before); setState("failed");
    }
  };
  if (!choices) return state === "unavailable"
    ? <p role="alert">{t("Njoftimet nuk u ngarkuan.", "Your notification choices could not be loaded.")} <button type="button" className="route-text-button" onClick={() => setVersion((value) => value + 1)}>{t("Provo përsëri", "Try again")}</button></p>
    : <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>;
  return <>
    <div className="route-pair">{notificationGroups.map((group) => <fieldset key={group.key} disabled={state === "saving"}>
      <legend>{group[lang]}</legend>
      {group.fields.map((name) => <label className="route-check" key={name}><input type="checkbox" checked={Boolean(choices[`${group.key}_${name}`])} onChange={(event) => change(`${group.key}_${name}`, event.target.checked)} />{notificationNames[name][lang]}</label>)}
    </fieldset>)}</div>
    {state === "failed" ? <p role="alert" className="route-error">{t("Ndryshimi nuk u ruajt. Provo përsëri.", "The change was not saved. Please try again.")}</p>
      : <p role="status" className="route-note">{state === "saving" ? t("Duke ruajtur…", "Saving…") : state === "saved" ? t("U ruajt.", "Saved.") : t("Ndryshimet ruhen vetë.", "Changes save by themselves.")}</p>}
  </>;
}

export default function Settings() {
  const { lang, setLang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [dialog, setDialog] = useState(null);
  useEffect(() => {
    let active = true;
    axios.get(`${API}/auth/me`, request()).then(({ data }) => { if (active) setUser(data); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const sections = [["account", t("Llogaria", "Account")], ["parents", t("Prindërit", "Parents")], ["notifications", t("Njoftimet", "Notifications")], ["language", t("Gjuha", "Language")], ["security", t("Siguria", "Security")]];
  const heading = Object.fromEntries(sections);
  return <RoutePage><div className="route-wrap route-body settings-page">
    <h1 className="route-title">{t("Cilësimet", "Settings")}</h1>
    <div className="settings-columns">
      <nav aria-label={t("Pjesët e cilësimeve", "Settings sections")}>{sections.map(([id, name]) => <a key={id} href={`#${id}`}>{name}</a>)}</nav>
      <div>
        <section id="account"><h2>{heading.account}</h2>
          <dl>
            <div><dt>{t("Emri i përdoruesit", "Username")}</dt><dd>{user?.username}</dd></div>
            <div><dt>Email</dt><dd>{user?.email}</dd></div>
            <div><dt>{t("Anëtar që prej", "Member since")}</dt><dd>{user?.created_at && shortDate(utcMillis(user.created_at), lang)}</dd></div>
          </dl>
          <Link className="route-button route-button--line" to="/profile?edit=1">{t("Ndrysho fotografinë dhe përshkrimin", "Change your picture and text")}</Link>
        </section>
        <section id="parents"><h2>{heading.parents}</h2>
          <div className="settings-row"><p>{t("Fto prindin me email që të shohë progresin tënd dhe të marrë raporte.", "Invite a parent by email to see your progress and receive reports.")}</p>
            <Link className="route-button route-button--line" to="/family">{t("Emaili i prindit", "Parent's email")}</Link></div>
        </section>
        <section id="notifications"><h2>{heading.notifications}</h2><Notifications /></section>
        <section id="language"><h2>{heading.language}</h2>
          <div role="radiogroup" aria-label={heading.language}>{[["sq", "Shqip"], ["en", "English"]].map(([value, name]) => <label className="route-check" key={value}><input type="radio" name="language" checked={lang === value} onChange={() => setLang(value)} />{name}</label>)}</div>
        </section>
        <section id="security"><h2>{heading.security}</h2>
          <div className="settings-row"><div><h3>{t("Fjalëkalimi", "Password")}</h3><p>{t("Ndryshimi nxjerr pajisjet e tjera nga llogaria.", "Changing it signs out your other devices.")}</p></div>
            <button type="button" className="route-button route-button--line" onClick={() => setDialog("password")}>{t("Ndrysho fjalëkalimin", "Change password")}</button></div>
          <div className="settings-row"><div><h3>{t("Fshirja e llogarisë", "Account deletion")}</h3><p>{t("Nuk mund të kthehet. Problemet dhe komentet mbeten pa emrin tënd.", "This cannot be undone. Your problems and comments stay without your name.")}</p></div>
            <button type="button" className="route-text-button route-text-button--danger" onClick={() => setDialog("delete")}>{t("Fshi llogarinë", "Delete account")}</button></div>
        </section>
      </div>
    </div>
    {dialog === "password" && <PasswordDialog email={user?.email} onClose={() => setDialog(null)} />}
    {dialog === "delete" && <DeleteDialog onClose={() => setDialog(null)} onDeleted={() => { logout(); navigate("/homepage", { replace: true }); }} />}
  </div></RoutePage>;
}
