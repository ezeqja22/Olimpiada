import React, { useState } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import AuthPage from "./components/AuthPage";
import { useLanguage } from "./context/LanguageContext";
import { accountError } from "./accountText";
import { API } from "./catalogue";

export default function ForgotPassword() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      await axios.post(`${API}/auth/forgot-password`, { email });
      setSent(true);
    } catch (failure) {
      setError(accountError(failure, lang, "Lidhja nuk u dërgua. Provo përsëri.", "The link could not be sent. Please try again."));
    } finally { setBusy(false); }
  };

  return <AuthPage title={sent ? t("Kontrollo emailin", "Check your inbox") : t("Harrove fjalëkalimin?", "Forgot your password?")}
    intro={sent ? undefined : t("Të dërgojmë një lidhje për të vendosur një të ri.", "We will send you a link to set a new one.")}>
    {sent
      ? <p role="status">{t("Nëse ky email ka një llogari, lidhja është dërguar. Shiko edhe te mesazhet e padëshiruara (spam).", "If this email has an account, the link is on its way. Check your spam folder too.")}</p>
      : <form className="route-form" onSubmit={submit}>
        <label className="route-field">Email<input type="email" autoComplete="email" spellCheck={false} required disabled={busy} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        {error && <p role="alert" className="route-error">{error}</p>}
        <button className="route-button" type="submit" disabled={busy}>{busy ? t("Duke dërguar…", "Sending…") : t("Dërgo lidhjen", "Send reset link")}</button>
      </form>}
    <div className="auth-links">
      <Link className="route-link" to="/login">{t("Kthehu te hyrja", "Back to sign in")}</Link>
      <Link className="route-link" to="/support">{t("Kërko ndihmë", "Get help")}</Link>
    </div>
  </AuthPage>;
}
