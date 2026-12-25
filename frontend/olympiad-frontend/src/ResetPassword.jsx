import React, { useState } from "react";
import axios from "axios";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import AuthPage, { PasswordField } from "./components/AuthPage";
import { useLanguage } from "./context/LanguageContext";
import { accountError } from "./accountText";
import { API } from "./catalogue";

export default function ResetPassword() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const token = useSearchParams()[0].get("token");
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  if (!token) return <Navigate to="/login" replace />;

  const submit = async (event) => {
    event.preventDefault();
    if (password !== repeated) return setError(t("Fjalëkalimet nuk përputhen.", "The passwords do not match."));
    setBusy(true); setError("");
    try {
      await axios.post(`${API}/auth/reset-password`, { token, new_password: password });
      setSaved(true);
    } catch (failure) {
      setError(accountError(failure, lang, "Fjalëkalimi nuk u ndryshua. Provo përsëri.", "The password could not be changed. Please try again."));
    } finally { setBusy(false); }
  };

  return <AuthPage title={saved ? t("Fjalëkalimi u ndryshua", "Password changed") : t("Vendos një fjalëkalim të ri", "Set a new password")}
    intro={saved ? undefined : t("Zgjidh një që nuk e përdor në faqe të tjera.", "Choose one you do not use on other sites.")}>
    {saved
      ? <><p role="status">{t("Tani mund të hysh me fjalëkalimin e ri.", "You can now sign in with your new password.")}</p><Link className="route-button" to="/login">{t("Hyr", "Sign in")}</Link></>
      : <><form className="route-form" onSubmit={submit}>
        <PasswordField id="reset-new" label={t("Fjalëkalimi i ri", "New password")} autoComplete="new-password" disabled={busy} value={password} onChange={(event) => setPassword(event.target.value)} />
        <PasswordField id="reset-repeat" label={t("Përsërite fjalëkalimin", "Repeat the password")} autoComplete="new-password" disabled={busy} value={repeated} onChange={(event) => setRepeated(event.target.value)} />
        {error && <p role="alert" className="route-error">{error}</p>}
        <button className="route-button" type="submit" disabled={busy}>{busy ? t("Duke ruajtur…", "Saving…") : t("Ruaj fjalëkalimin", "Save password")}</button>
      </form>
      <div className="auth-links">
        <Link className="route-link" to="/forgot-password">{t("Kërko një lidhje tjetër", "Request another link")}</Link>
        <Link className="route-link" to="/login">{t("Kthehu te hyrja", "Back to sign in")}</Link>
      </div></>}
  </AuthPage>;
}
