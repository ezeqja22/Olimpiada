import React, { useEffect, useState } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import RoutePage from "./components/RoutePage";
import SitePageIntro from "./components/SitePageIntro";
import RichInlineText from "./components/RichInlineText";
import { useAuth } from "./context/AuthContext";
import { useLanguage } from "./context/LanguageContext";
import { API, CatalogueState, useCatalogue } from "./catalogue";
import { accountError } from "./accountText";
import "./Help.css";

export function FAQPage() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const state = useCatalogue("/experience/faq");
  return <RoutePage>
    <SitePageIntro camp contentKey="page_faq" title={t("Pyetje të shpeshta", "Frequently asked questions")} />
    <div className="route-wrap route-body route-columns">
      <div className="faq-list">
        {!state.rows ? <CatalogueState state={state} />
          : !state.rows.length ? <p>{t("Po përditësojmë përgjigjet. Ndërkohë, mund të na shkruash.", "We are updating the answers. You can write to us in the meantime.")}</p>
            : state.rows.map((item) => <details key={item.id}>
              <summary>{item[`question_${lang}`]}<ChevronDown size={22} aria-hidden="true" /></summary>
              <p><RichInlineText text={item[`answer_${lang}`]} /></p>
            </details>)}
      </div>
      <aside className="route-aside"><section>
        <h2>{t("Nuk e gjete përgjigjen?", "Did not find your answer?")}</h2>
        <p>{t("Na shkruaj dhe do të të përgjigjemi me email.", "Write to us and we will reply by email.")}</p>
        <Link className="route-link" to="/support">{t("Kontakto suportin", "Contact support")}</Link>
      </section></aside>
    </div>
  </RoutePage>;
}

export function SupportPage() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const { currentUser } = useAuth();
  const [form, setForm] = useState({ name: "", email: "", category: "technical", subject: "", message: "", website: "" });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (currentUser) setForm((old) => ({ ...old, name: old.name || currentUser.username || "", email: old.email || currentUser.email || "" }));
  }, [currentUser]);
  const field = (name) => ({ value: form[name], onChange: (event) => setForm({ ...form, [name]: event.target.value }) });
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true); setSent(null); setError("");
    try {
      const { data } = await axios.post(`${API}/experience/support/tickets`, form);
      setSent(data.ticket_id);
      setForm((old) => ({ ...old, subject: "", message: "" }));
    } catch (failure) {
      setError(accountError(failure, lang, "Mesazhi nuk u dërgua. Provo përsëri.", "Your message was not sent. Please try again."));
    } finally { setBusy(false); }
  };
  return <RoutePage>
    <SitePageIntro camp contentKey="page_support" title={t("Si mund të të ndihmojmë?", "How can we help?")} />
    <div className="route-wrap route-body route-columns">
      <form className="route-form help-form" onSubmit={submit}>
        <div className="help-trap" aria-hidden="true"><label htmlFor="support-website">Website (leave blank)</label>
          <input id="support-website" name="website" autoComplete="off" tabIndex={-1} {...field("website")} /></div>
        <div className="route-pair">
          <label className="route-field">{t("Emri", "Name")}<input required minLength={2} maxLength={120} autoComplete="name" {...field("name")} /></label>
          <label className="route-field">Email<input required type="email" maxLength={254} autoComplete="email" {...field("email")} /></label>
        </div>
        <label className="route-field">{t("Lloji i pyetjes", "Type of question")}<select {...field("category")}>
          <option value="technical">{t("Problem teknik", "Technical issue")}</option>
          <option value="content">{t("Përmbajtja", "Content")}</option>
          <option value="general">{t("Pyetje e përgjithshme", "General question")}</option>
        </select></label>
        <label className="route-field">{t("Tema", "Subject")}<input required minLength={4} maxLength={200} {...field("subject")} /></label>
        <label className="route-field">{t("Mesazhi", "Message")}<textarea required minLength={12} maxLength={5000} rows={7} {...field("message")} /></label>
        {error && <p role="alert" className="route-error">{error}</p>}
        {sent && <p role="status">{t(`Mesazhi u dërgua. Numri i kërkesës është #${sent}.`, `Your message was sent. The request number is #${sent}.`)}</p>}
        <div className="route-actions"><button className="route-button" disabled={busy}>{busy ? t("Duke dërguar…", "Sending…") : t("Dërgo", "Send")}</button></div>
      </form>
      <aside className="route-aside"><section>
        <h2>{t("Pyetje të shpeshta", "Frequently asked questions")}</h2>
        <p>{t("Ndoshta përgjigjja është tashmë aty.", "The answer may already be there.")}</p>
        <Link className="route-link" to="/faq">{t("Shiko pyetjet", "See the questions")}</Link>
      </section></aside>
    </div>
  </RoutePage>;
}
