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
import "./SignupDetails.css";

export default function Signup() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const { logout } = useAuth();
  const { state } = useLocation();
  // Someone who comes from a parent invitation signs up with the invited address.
  const invited = state?.email || "";
  const redirectTo = loginDestination(state);
  const teaching = redirectTo === "/teacher/apply";
  const [form, setForm] = useState({ ...emptyEducation, account_kind: teaching ? "teacher" : invited ? "parent" : "student", username: "", email: invited, password: "", parent_email: "", email_notifications: false, marketing_emails: false });
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const text = (name) => ({ value: form[name], disabled: busy, required: true, onChange: (event) => setForm({ ...form, [name]: event.target.value }) });
  const check = (name) => ({ type: "checkbox", checked: form[name], disabled: busy, onChange: (event) => setForm({ ...form, [name]: event.target.checked }) });

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    try {
      logout();
      const { data } = await axios.post(`${API}/auth/register`, { ...form, ...educationPayload(form), parent_email: form.account_kind==="student" ? form.parent_email : "" });
      rememberSignupPhoto(form.email, photo);
      if (data.access_token) localStorage.setItem("token", data.access_token);
      navigate("/verify-email", { state: { email: form.email, username: form.username, ...loginIntent(redirectTo), ...(data.access_token && { token: data.access_token }) } });
    } catch (failure) {
      setError(accountError(failure, lang, "Regjistrimi dështoi. Kontrollo të dhënat dhe provo përsëri.", "Sign-up failed. Check your details and try again."));
    } finally { setBusy(false); }
  };

  return <AuthPage title={t("Krijo llogarinë tënde", "Create your account")} intro={teaching ? t("Ky është hapi i parë për t'u bërë mësues. Pas verifikimit të emailit vazhdon me aplikimin.", "This is the first step to becoming a teacher. After you verify your email, you continue with the application.") : t("Ruaj probleme, merr pjesë në diskutime dhe përdor materialet me një llogari.", "Save problems, join discussions and use the materials with one account.")}>
    <form className="route-form" onSubmit={submit}>
      <label className="route-field">{t("Emri i përdoruesit", "Username")}<input autoComplete="username" {...text("username")} /></label>
      <label className="route-field">Email<input type="email" autoComplete="email" spellCheck={false} {...text("email")} /></label>
      <PasswordField id="signup-password" label={t("Fjalëkalimi", "Password")} autoComplete="new-password" {...text("password")} />
      <EducationFields values={form} onChange={setForm} disabled={busy} lockedKind={!!invited || teaching}/>
      <SignupPhoto file={photo} onChange={setPhoto} disabled={busy}/>
      {!invited && !teaching && form.account_kind==="student" && <div><label className="route-field">{t("Emaili i prindit (jo i detyrueshëm)", "Parent's email (optional)")}<input type="email" autoComplete="off" spellCheck={false} maxLength={254} aria-describedby="parent-email-note" {...text("parent_email")} required={false} /></label>
        <small id="parent-email-note" className="route-note signup-note">{t("Për nxënësit. Prindi merr një ftesë dhe sheh progresin tënd vetëm nëse e pranon.", "For students. Your parent gets an invitation and sees your progress only if they accept it.")}</small></div>}
      <div>
        <label className="route-check"><input {...check("email_notifications")} />{t("Email për pëlqime, komente dhe ndjekës", "Email about likes, comments and follows")}</label>
        <label className="route-check"><input {...check("marketing_emails")} />{t("Lajme dhe përditësime nga platforma", "Occasional platform news and updates")}</label>
      </div>
      {error && <p role="alert" className="route-error">{error}</p>}
      <button className="route-button" type="submit" disabled={busy}>{busy ? t("Duke krijuar llogarinë…", "Creating account…") : t("Krijo llogari", "Create account")}</button>
      <p className="route-note auth-note">{t("Pas regjistrimit do të verifikosh emailin me një kod.", "After signing up you verify your email with a code.")}</p>
    </form>
    <div className="auth-links"><p>{t("Ke llogari?", "Already have an account?")} <Link className="route-link" to="/login" state={loginIntent(redirectTo)}>{t("Hyr", "Sign in")}</Link></p></div>
  </AuthPage>;
}

