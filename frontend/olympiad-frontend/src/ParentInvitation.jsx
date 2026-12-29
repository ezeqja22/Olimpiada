import React, { useEffect, useState } from "react";
import axios from "axios";
import { Link, useLocation } from "react-router-dom";
import AuthPage from "./components/AuthPage";
import { useLanguage } from "./context/LanguageContext";
import { useAuth } from "./context/AuthContext";
import { accountError } from "./accountText";
import { API } from "./catalogue";

/** Opened from the parent's email. The key after # stays in the browser and is sent only to our own server. */
export default function ParentInvitation() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const { currentUser } = useAuth();
  const token = useLocation().hash.slice(1);
  const [invitation, setInvitation] = useState(null);
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setInvitation(null); setFailed("");
    axios.post(`${API}/experience/parent-invitations/open`, { token })
      .then(({ data }) => { if (active) setInvitation(data); })
      .catch((failure) => { if (active) setFailed([404, 422].includes(failure.response?.status) ? "missing" : "error"); });
    return () => { active = false; };
  }, [token, version]);
  const answer = async (accept) => {
    setBusy(true); setError("");
    try {
      setInvitation((await axios.post(`${API}/experience/parent-invitations/answer`, { token, accept })).data);
    } catch (failure) {
      setError(accountError(failure, lang, "Përgjigjja nuk u ruajt. Provo përsëri.", "Your answer was not saved. Please try again."));
    } finally { setBusy(false); }
  };

  if (failed === "missing") return <AuthPage title={t("Ftesa nuk vlen më", "This invitation is no longer valid")}>
    <p role="alert">{t("Nxënësi mund ta ketë hequr. Kërkoji të të ftojë përsëri.", "The student may have removed it. Ask them to invite you again.")}</p>
    <Link className="route-link" to="/homepage">{t("Shko te kreu", "Go to the homepage")}</Link>
  </AuthPage>;
  if (!invitation) return <AuthPage title={t("Ftesë për prindin", "Parent invitation")}>
    {failed ? <p role="alert">{t("Ftesa nuk u ngarkua.", "The invitation could not be loaded.")} <button type="button" className="route-text-button" onClick={() => setVersion((value) => value + 1)}>{t("Provo përsëri", "Try again")}</button></p>
      : <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>}
  </AuthPage>;

  const { student, student_id: studentId, email, status, expired } = invitation;
  const problem = error && <p role="alert" className="route-error">{error}</p>;
  if (status === "approved") {
    const progress = `/progress/${studentId}`;
    const signedIn = currentUser?.email?.toLowerCase() === email;
    return <AuthPage title={t(`Tani ndjek progresin e ${student}`, `You now follow ${student}`)}>
      <p role="status">{t("Raportet do të vijnë te", "Reports will arrive at")} <strong>{email}</strong>.</p>
      <p>{t("Nuk të duhet një llogari. Do të marrësh raportet e progresit me email.", "You do not need an account. You will receive progress reports by email.")}</p>
      {signedIn && <Link className="route-button" to={progress}>{t("Shiko rezultatet", "See the results")}</Link>}
      <div className="auth-links"><button type="button" className="route-text-button route-text-button--danger" disabled={busy} onClick={() => answer(false)}>{t("Ndalo raportet", "Stop the reports")}</button></div>
      {problem}
    </AuthPage>;
  }
  if (expired) return <AuthPage title={t("Ftesa ka skaduar", "This invitation has expired")}>
    <p role="alert">{t(`Ftesat vlejnë 30 ditë. Kërkoji ${student} të të ftojë përsëri.`, `Invitations are valid for 30 days. Ask ${student} to invite you again.`)}</p>
  </AuthPage>;
  if (status === "declined") return <AuthPage title={t("Nuk do të marrësh raporte", "You will not receive reports")}>
    <p role="status">{t(`${student} nuk mund të të ftojë përsëri. Nëse ndërron mendje, mund ta pranosh ftesën këtu.`, `${student} cannot invite you again. If you change your mind, you can accept here.`)}</p>
    {problem}
    <button type="button" className="route-button route-button--line" disabled={busy} onClick={() => answer(true)}>{t("Prano ftesën", "Accept the invitation")}</button>
  </AuthPage>;
  return <AuthPage title={t(`${student} të fton si prind`, `${student} invites you as a parent`)} intro={t("Olimpiada është platforma shqiptare për olimpiadat shkencore.", "Olimpiada is the Albanian platform for science olympiads.")}>
    <div className="route-form">
      <p className="auth-note">{t("Nëse pranon, do të marrësh automatikisht me email çdo rezultat të publikuar të detyrave dhe testeve. Nuk të duhet llogari dhe mund t’i ndalosh kur të duash.", "If you accept, each published homework and test result will automatically be sent to your email. You do not need an account and can stop at any time.")}</p>
      {problem}
      <button type="button" className="route-button" disabled={busy} onClick={() => answer(true)}>{t("Prano ftesën", "Accept the invitation")}</button>
      <button type="button" className="route-button route-button--line" disabled={busy} onClick={() => answer(false)}>{t("Refuzo", "Decline")}</button>
      <p className="route-note auth-note">{t("Nuk e njeh këtë nxënës? Refuzoje dhe nuk të shkruajmë më për të.", "Do you not know this student? Decline and we will not write to you about them again.")}</p>
    </div>
  </AuthPage>;
}
