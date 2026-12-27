import React, { useEffect, useState } from "react";
import axios from "axios";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AuthPage from "./components/AuthPage";
import { useLanguage } from "./context/LanguageContext";
import { useAuth } from "./context/AuthContext";
import { useToast } from "./components/ToastProvider";
import { loginDestination, loginIntent } from "./navigation";
import { accountError } from "./accountText";
import { API } from "./catalogue";
import { takeSignupPhoto } from "./signupPhoto";

export default function EmailVerification() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const navigate = useNavigate();
  const { state } = useLocation();
  const { loginWithToken, refreshUser } = useAuth();
  const { showToast } = useToast();
  const email = state?.email || "";
  const redirectTo = loginDestination(state);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");
  const [verified, setVerified] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    if (!verified || !signedIn) return undefined;
    const timer = window.setTimeout(() => navigate(redirectTo, { replace: true, state: null }), 2000);
    return () => window.clearTimeout(timer);
  }, [verified, signedIn, navigate, redirectTo]);

  const verify = async (event) => {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      await axios.post(`${API}/auth/verify-email`, { email, verification_code: code });
      const token = state?.token || localStorage.getItem("token");
      const member = token && await loginWithToken(token);
      const photo = takeSignupPhoto(email);
      if (member && photo) {
        const body = new FormData();body.append("file",photo);
        try {
          await axios.post(`${API}/auth/user/profile-picture`,body,{headers:{Authorization:"Bearer "+token},timeout:15000});
          await refreshUser?.();
        } catch {
          showToast(t("Llogaria u krijua. Fotografia nuk u ruajt; mund ta shtosh te profili.", "Your account is ready. The photo was not saved; add it from your profile."),"error");
        }
      }
      setSignedIn(Boolean(member));
      setVerified(true);
    } catch (failure) {
      setError(accountError(failure, lang, "Verifikimi dështoi. Provo përsëri.", "Verification failed. Please try again."));
    } finally { setBusy(false); }
  };
  const resend = async () => {
    setResending(true); setError("");
    try {
      const { data } = await axios.post(`${API}/auth/send-verification`, { email });
      // The server returns the code only when the email could not be sent.
      if (data.verification_code) setError(t("Kodi nuk u dërgua. Provo përsëri më vonë.", "The code could not be sent. Please try again later."));
      else showToast(t("Kodi u dërgua. Kontrollo emailin.", "Code sent. Check your email."), "success");
    } catch (failure) {
      setError(accountError(failure, lang, "Kodi nuk u dërgua. Provo përsëri.", "The code could not be sent. Please try again."));
    } finally { setResending(false); }
  };

  if (verified) return <AuthPage title={t("Emaili u verifikua", "Email verified")}>
    <p role="status">{signedIn ? t("Llogaria është gati.", "Your account is ready.") : t("Hyr për të vazhduar.", "Sign in to continue.")}</p>
    <Link className="route-button" to={signedIn ? redirectTo : "/login"} state={signedIn ? null : loginIntent(redirectTo)}>{signedIn ? t("Vazhdo", "Continue") : t("Hyr", "Sign in")}</Link>
  </AuthPage>;

  if (!email) return <AuthPage title={t("Verifiko emailin", "Verify your email")}>
    <p>{t("Hyr ose krijo një llogari që të dimë cilin email duhet të verifikojmë.", "Sign in or create an account so we know which email to verify.")}</p>
    <div className="auth-links"><Link className="route-link" to="/login">{t("Hyr", "Sign in")}</Link><Link className="route-link" to="/signup">{t("Krijo llogari", "Create an account")}</Link></div>
  </AuthPage>;

  return <AuthPage title={t("Shkruaj kodin", "Enter your code")} intro={<>{t("E dërguam te", "We sent it to")} <strong>{email}</strong>.</>}>
    <form className="route-form" onSubmit={verify}>
      <label className="route-field">{t("Kodi i verifikimit", "Verification code")}<input autoComplete="one-time-code" inputMode="numeric" required disabled={busy} value={code} onChange={(event) => setCode(event.target.value)} /></label>
      {error && <p role="alert" className="route-error">{error}</p>}
      <button className="route-button" type="submit" disabled={busy}>{busy ? t("Duke verifikuar…", "Verifying…") : t("Verifiko emailin", "Verify email")}</button>
    </form>
    <div className="auth-links">
      <p>{t("Nuk e ke marrë?", "Did not get it?")} <button type="button" className="route-text-button" onClick={resend} disabled={resending || busy}>{resending ? t("Duke dërguar…", "Sending…") : t("Dërgoje përsëri", "Send it again")}</button></p>
      <Link className="route-link" to="/support">{t("Kërko ndihmë", "Get help")}</Link>
    </div>
  </AuthPage>;
}

