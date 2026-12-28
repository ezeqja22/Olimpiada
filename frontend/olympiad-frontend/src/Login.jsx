import React, { useState } from "react";
import axios from "axios";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AuthPage, { PasswordField } from "./components/AuthPage";
import { useLanguage } from "./context/LanguageContext";
import { useAuth } from "./context/AuthContext";
import { loginDestination, loginIntent } from "./navigation";
import { accountError } from "./accountText";
import { API } from "./catalogue";
import { rememberPendingVerification } from "./verificationIntent";

export default function Login() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const { loginWithToken } = useAuth();
  const redirectTo = loginDestination(useLocation().state);

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    try {
      const { data } = await axios.post(`${API}/auth/login`, { email, password });
      const token = data.token || data.access_token;
      if (!token || !await loginWithToken(token)) {
        setError(t("Hyrja nuk u krye. Provo përsëri.", "Your session could not be verified. Please try again."));
        return;
      }
      navigate(redirectTo, { replace: true, state: null });
    } catch (failure) {
      if (failure.response?.status === 403 && String(failure.response.data?.detail).includes("Email not verified")) {
        rememberPendingVerification(email);
        navigate("/verify-email", { state: { email: email.trim(), ...loginIntent(redirectTo), fromLogin: true } });
      } else setError(accountError(failure, lang, "Hyrja dështoi. Provo përsëri.", "Sign-in failed. Please try again."));
    } finally { setBusy(false); }
  };

  return <AuthPage title={t("Hyr në Olimpiada", "Sign in to Olimpiada")} intro={t("Vazhdo aty ku e le.", "Continue where you left off.")}>
    <form className="route-form" onSubmit={submit}>
      <label className="route-field">Email<input name="email" type="email" autoComplete="email" spellCheck={false} required disabled={busy} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
      <PasswordField id="login-password" name="password" label={t("Fjalëkalimi", "Password")} autoComplete="current-password" disabled={busy} value={password} onChange={(event) => setPassword(event.target.value)} />
      {error && <p role="alert" className="route-error">{error}</p>}
      <button className="route-button" type="submit" disabled={busy}>{busy ? t("Duke hyrë…", "Signing in…") : t("Hyr", "Sign in")}</button>
    </form>
    <div className="auth-links">
      <Link className="route-link" to="/verify-email" state={loginIntent(redirectTo)}>{t("Verifiko emailin", "Verify your email")}</Link>
      <Link className="route-link" to="/forgot-password">{t("Harrove fjalëkalimin?", "Forgot your password?")}</Link>
      <p>{t("Nuk ke llogari?", "No account yet?")} <Link className="route-link" to="/signup" state={loginIntent(redirectTo)}>{t("Krijo llogari", "Create an account")}</Link></p>
    </div>
  </AuthPage>;
}
