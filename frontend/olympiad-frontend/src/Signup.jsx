import React, { useState } from "react";
import axios from "axios";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AuthPage, { PasswordField } from "./components/AuthPage";
import { useLanguage } from "./context/LanguageContext";
import { useAuth } from "./context/AuthContext";
import { loginDestination, loginIntent } from "./navigation";
import { accountError } from "./accountText";
import { API } from "./catalogue";
import { EducationFields, emptyEducation, educationPayload } from "./EducationFields";
import SignupPhoto from "./SignupPhoto";
import { rememberSignupPhoto } from "./signupPhoto";
import { rememberPendingVerification } from "./verificationIntent";
import "./SignupDetails.css";

export default function Signup() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const { logout } = useAuth();
  const { state } = useLocation();
  const redirectTo = loginDestination(state);
  const [form, setForm] = useState({ ...emptyEducation, username: "", email: "", password: "", parent_email: "", email_notifications: false, marketing_emails: false });
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const text = (name) => ({ value: form[name], disabled: busy, required: true, onChange: (event) => setForm({ ...form, [name]: event.target.value }) });
  const check = (name) => ({ type: "checkbox", checked: form[name], disabled: busy, onChange: (event) => setForm({ ...form, [name]: event.target.checked }) });

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (form.email.trim().toLowerCase() === form.parent_email.trim().toLowerCase()) {
      setError(t("Shkruaj emailin e prindit, jo tëndin.", "Enter your parent's email, not your own."));
      return;
    }
    setBusy(true); setError("");
    try {
      logout();
      const { data } = await axios.post(`${API}/auth/register`, { ...form, ...educationPayload(form), email: form.email.trim(), parent_email: form.parent_email.trim() });
      const email = data.email || form.email.trim();
      rememberSignupPhoto(email, photo);
      rememberPendingVerification(email, data.access_token);
      navigate("/verify-email", { replace: true, state: { email, emailSent: data.email_sent, ...loginIntent(redirectTo) } });
    } catch (failure) {
      if (failure.response?.status === 400 && /^This email is waiting for verification/i.test(String(failure.response.data?.detail))) {
        const email = form.email.trim();
        rememberPendingVerification(email);
        navigate("/verify-email", { replace: true, state: { email, ...loginIntent(redirectTo) } });
        return;
      }
      setError(accountError(failure, lang, "Regjistrimi dështoi. Kontrollo të dhënat dhe provo përsëri.", "Sign-up failed. Check your details and try again."));
    } finally { setBusy(false); }
  };

  return <AuthPage title={t("Krijo llogarinë tënde", "Create your account")} intro={t("Ruaj probleme, merr pjesë në diskutime dhe përdor materialet me një llogari.", "Save problems, join discussions and use the materials with one account.")}>
    <form className="route-form" onSubmit={submit}>
      <label className="route-field">{t("Emri i përdoruesit", "Username")}<input minLength={2} maxLength={50} autoComplete="username" {...text("username")} /></label>
      <label className="route-field">Email<input type="email" maxLength={254} autoComplete="email" spellCheck={false} {...text("email")} /></label>
      <PasswordField id="signup-password" label={t("Fjalëkalimi", "Password")} autoComplete="new-password" {...text("password")} />
      <EducationFields values={form} onChange={setForm} disabled={busy}/>
      <SignupPhoto file={photo} onChange={setPhoto} disabled={busy}/>
      <div><label className="route-field">{t("Emaili i prindit", "Parent's email")}<input type="email" autoComplete="off" spellCheck={false} maxLength={254} aria-describedby="parent-email-note" {...text("parent_email")} /></label>
        <small id="parent-email-note" className="route-note signup-note">{t("Prindi nuk ka nevojë për llogari. Pas verifikimit tënd, ai merr një ftesë me email për të ndjekur progresin tënd.", "Your parent does not need an account. After you verify your email, they receive an invitation by email to follow your progress.")}</small></div>
      <div>
        <label className="route-check"><input {...check("email_notifications")} />{t("Email për pëlqime, komente dhe ndjekës", "Email about likes, comments and follows")}</label>
        <label className="route-check"><input {...check("marketing_emails")} />{t("Lajme dhe përditësime nga platforma", "Occasional platform news and updates")}</label>
      </div>
      {error && <p role="alert" className="route-error">{error}</p>}
      <button className="route-button" type="submit" disabled={busy}>{busy ? t("Duke krijuar llogarinë…", "Creating account…") : t("Krijo llogari", "Create account")}</button>
      <p className="route-note auth-note">{t("Pas regjistrimit do të verifikosh emailin me një kod.", "After signing up you verify your email with a code.")}</p>
    </form>
    <div className="auth-links"><Link className="route-link" to="/verify-email" state={loginIntent(redirectTo)}>{t("E ke marrë kodin e verifikimit?", "Already have a verification code?")}</Link><p>{t("Ke llogari?", "Already have an account?")} <Link className="route-link" to="/login" state={loginIntent(redirectTo)}>{t("Hyr", "Sign in")}</Link></p></div>
  </AuthPage>;
}

