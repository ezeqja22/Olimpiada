import React, { useEffect, useRef, useState } from "react";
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
import { pendingVerificationEmail, finishPendingVerification } from "./verificationIntent";

export default function EmailVerification() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const navigate = useNavigate();
  const { state } = useLocation();
  const { loginWithToken, refreshUser } = useAuth();
  const { showToast } = useToast();
  const redirectTo = loginDestination(state);
  const [email, setEmail] = useState(() => state?.email || pendingVerificationEmail());
  const emailInput = useRef(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deliveryFailed, setDeliveryFailed] = useState(state?.emailSent === false);
  const [verified, setVerified] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    if (!verified || !signedIn) return undefined;
    const timer = window.setTimeout(() => navigate(redirectTo, { replace: true, state: null }), 2000);
    return () => window.clearTimeout(timer);
  }, [verified, signedIn, navigate, redirectTo]);

  const verify = async (event) => {
    event.preventDefault();
    if (busy || resending || !event.currentTarget.reportValidity()) return;
    const address = email.trim();
    setBusy(true); setError(""); setNotice(""); setDeliveryFailed(false);
    try {
      await axios.post(`${API}/auth/verify-email`, { email: address, verification_code: code });
    } catch (failure) {
      setError(accountError(failure, lang, "Verifikimi dështoi. Provo përsëri.", "Verification failed. Please try again."));
      setBusy(false);
      return;
    }

    // A verified email is successful even if the optional automatic sign-in
    // or photo upload fails. Never use an unrelated active session.
    const token = finishPendingVerification(address) ||
      (state?.email?.trim().toLowerCase() === address.toLowerCase() ? state?.token : null);
    let member = null;
    try {
      if (token) member = await loginWithToken(token);
      const photo = member && takeSignupPhoto(address);
      if (photo) {
        const body = new FormData(); body.append("file", photo);
        try {
          await axios.post(`${API}/auth/user/profile-picture`, body, { headers: { Authorization: "Bearer " + token }, timeout: 15000 });
          await refreshUser?.();
        } catch {
          showToast(t("Llogaria u krijua. Fotografia nuk u ruajt; mund ta shtosh te profili.", "Your account is ready. The photo was not saved; add it from your profile."), "error");
        }
      }
    } catch { /* Sign-in remains available after a successful verification. */ }
    setSignedIn(Boolean(member));
    setVerified(true);
    setBusy(false);
  };

  const resend = async () => {
    if (resending || busy || !emailInput.current?.reportValidity()) return;
    setResending(true); setError(""); setNotice(""); setDeliveryFailed(false);
    try {
      const { data } = await axios.post(`${API}/auth/send-verification`, { email: email.trim() });
      // Older API versions signalled failed delivery with this field. Never display it.
      if (data?.verification_code) {
        setError(t("Kodi nuk u dërgua. Provo përsëri më vonë.", "The code could not be sent. Please try again later."));
        return;
      }
      setNotice(t("Nëse llogaria pret verifikimin, një kod i ri është dërguar. Kontrollo edhe dosjen Spam.", "If the account needs verification, a new code has been sent. Check your spam folder too."));
      setCode("");
    } catch (failure) {
      setError(accountError(failure, lang, "Kodi nuk u dërgua. Provo përsëri.", "The code could not be sent. Please try again."));
    } finally { setResending(false); }
  };

  if (verified) return <AuthPage compact title={t("Emaili u verifikua", "Email verified")}>
    <p role="status">{signedIn ? t("Llogaria është gati.", "Your account is ready.") : t("Hyr për të vazhduar.", "Sign in to continue.")}</p>
    <Link className="route-button" to={signedIn ? redirectTo : "/login"} state={signedIn ? null : loginIntent(redirectTo)}>{signedIn ? t("Vazhdo", "Continue") : t("Hyr", "Sign in")}</Link>
  </AuthPage>;

  return <AuthPage compact title={t("Verifiko emailin", "Verify your email")} intro={t("Shkruaj kodin 6-shifror që ke marrë me email. Kodi vlen 15 minuta.", "Enter the 6-digit code you received by email. The code is valid for 15 minutes.")}>
    <form className="route-form" onSubmit={verify}>
      <label className="route-field">Email
        <input ref={emailInput} name="email" type="email" autoComplete="email" spellCheck={false} maxLength={254} required disabled={busy || resending} value={email} onChange={(event) => { setEmail(event.target.value); setCode(""); setError(""); setNotice(""); setDeliveryFailed(false); }} />
      </label>
      <label className="route-field">{t("Kodi i verifikimit", "Verification code")}
        <input className="auth-verification-code" name="verification_code" type="text" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" placeholder="000000" required disabled={busy || resending} value={code} onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, "").slice(0, 6))} />
      </label>
      {deliveryFailed && <p role="alert" className="route-error">{t("Llogaria u krijua, por emaili nuk u dërgua. Kërko një kod të ri më poshtë.", "Your account was created, but the email could not be sent. Request a new code below.")}</p>}
      {error && <p role="alert" className="route-error">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <button className="route-button" type="submit" disabled={busy || resending}>{busy ? t("Duke verifikuar…", "Verifying…") : t("Verifiko emailin", "Verify email")}</button>
    </form>
    <div className="auth-links">
      <p>{t("Nuk e ke marrë?", "Did not get it?")} <button type="button" className="route-text-button" onClick={resend} disabled={resending || busy}>{resending ? t("Duke dërguar…", "Sending…") : t("Dërgoje përsëri", "Send it again")}</button></p>
      <Link className="route-link" to="/login" state={loginIntent(redirectTo)}>{t("Hyr në llogari", "Sign in")}</Link>
      <Link className="route-link" to="/signup" state={loginIntent(redirectTo)}>{t("Krijo llogari", "Create an account")}</Link>
      <Link className="route-link" to="/support">{t("Kërko ndihmë", "Get help")}</Link>
    </div>
  </AuthPage>;
}
