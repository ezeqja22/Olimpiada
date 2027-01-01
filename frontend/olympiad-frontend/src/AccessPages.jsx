import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { useAuth } from "./context/AuthContext";
import { visitorHeaders } from "./catalogue";
import SitePageIntro from "./components/SitePageIntro";
import SectionIntro from "./components/SectionIntro";
import { competitionLabel } from "./competition";
import { subjectLabel } from "./navigation";
import { dateTime } from "./dates";
import "./Learning.css";
import MathRenderer from "./MathRenderer";
import { useLanguage } from "./context/LanguageContext";
const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";
const authHeaders = () => ({
  Authorization: "Bearer " + localStorage.getItem("token"),
});
export function Explore() {
  const {lang}=useLanguage();const sq=lang==='sq';
  const [forums, setForums] = useState([]);
  const [weekly, setWeekly] = useState(null);
  const { currentUser } = useAuth();
  const [status, setStatus] = useState("loading"),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    setStatus("loading");
    Promise.all([
      axios.get(API + "/public/forums"),
      axios.get(API + "/core/weekly", { headers: visitorHeaders() }),
    ])
      .then(([f, w]) => {
        if (live) {
          setForums(f.data);
          setWeekly(w.data.challenge?.problem || null);
          setStatus("ready");
        }
      })
      .catch(() => {
        if (live) setStatus("error");
      });
    return () => {
      live = false;
    };
  }, [retry]);
  const canForum = !!currentUser;
  return <main className="explore-page">
    <SitePageIntro contentKey="page_explore" title={sq?'Eksploro Olimpiada':'Explore Olimpiada'} subtitle={sq?'Probleme, diskutime dhe materiale mësimore.':'Problems, discussions and learning materials.'}/>
    <div className="route-wrap route-body">
    <ul className="route-rows explore-paths">{[
      ['/feed',sq?'Zgjidh probleme':'Solve problems',sq?'Shfleto sipas lëndës dhe diskuto zgjidhjet.':'Browse by subject and discuss solutions.'],
      ['/learning?tab=materials',sq?'Materiale dhe teste':'Materials and tests',sq?'Lexo materialet dhe provo njohuritë.':'Read materials and test your understanding.'],
      ['/olympiads',sq?'Olimpiadat':'Olympiads',sq?'Shiko fazat e çdo gare dhe si merret pjesë.':'See the stages of each competition and how to take part.'],
      ['/learning?tab=tutoring',sq?'Mësim individual':'Tutoring',sq?'Gjej një mësues sipas lëndës.':'Find a tutor by subject.']
    ].map(([to,title,description])=><li key={to}><h2><Link to={to}>{title}</Link></h2><p>{description}</p></li>)}</ul>
    {status==='loading'&&<p role="status">{sq?'Duke ngarkuar…':'Loading…'}</p>}{status==='error'&&<p role="alert">{sq?'Përmbledhja nuk u ngarkua.':'Could not load this overview.'} <button className="route-text-button" onClick={()=>setRetry(x=>x+1)}>{sq?'Provo përsëri':'Retry'}</button></p>}
    {status==='ready'&&<div className="route-columns"><section><h2>{sq?'Problema e javës':'Problem of the week'}</h2>{weekly?<><h3>{weekly.title}</h3>{weekly.description&&<MathRenderer text={weekly.description}/>}<p className="route-note">{[subjectLabel(weekly.subject,lang),competitionLabel(weekly.competition_level,lang)||weekly.level].filter(Boolean).join(', ')}</p><Link className="route-button" to="/weekly">{sq?'Provo ta zgjidhësh':'Try to solve it'}</Link></>:<p>{sq?'Problema e radhës nuk është publikuar ende.':'The next weekly problem has not been published yet.'}</p>}</section>
      <aside className="route-aside"><section><h2>{sq?'Forume publike':'Public forums'}</h2>{forums.length?<ul className="route-rows">{forums.map(f=><li key={f.id}><Link to={canForum?'/forum/'+f.id:'/forums'}>{f.title}</Link></li>)}</ul>:<p>{sq?'Ende nuk ka forume publike.':'No public forums yet.'}</p>}</section></aside>
    </div>}
    </div>
  </main>;
}
export function Tutoring() {
  const {lang}=useLanguage(),t=(sq,en)=>lang==="en"?en:sq;
  const [subject, setSubject] = useState("");
  const [teachers, setTeachers] = useState([]);
  const [sending,setSending]=useState(false);
  const [teacher, setTeacher] = useState("");
  const [message, setMessage] = useState("");
  const [result, setResult] = useState("");
  const [loadError, setLoadError] = useState(false),
    [retry, setRetry] = useState(0),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    setLoading(true);
    setLoadError(false);
    axios
      .get(API + "/access/teachers")
      .then((r) => {
        if (live) setTeachers(r.data);
      })
      .catch(() => {
        if (live) setLoadError(true);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [retry]);
  const subjects = [...new Set(teachers.map((t) => t.subject))];
  const submit = async (e) => {
    e.preventDefault();
    if(sending || !teacher || !subject)return;
    setSending(true);
    setResult("");
    try {
      const r = await axios.post(
        API + "/access/tutoring/requests",
        { subject, teacher_id: Number(teacher), message },
        { headers: authHeaders(), timeout:20000 },
      );
      setTeacher("");setMessage("");
      setResult(
        t("Kërkesa #","Request #")+r.data.id+t(" iu dërgua administratorit për miratim."," was sent to the administrator for approval."),
      );
    } catch (e) {
      setResult(t("Kërkesa nuk mund të dërgohet.","Request could not be sent."));
    } finally {setSending(false);}
  };
  return <section>
    <SectionIntro contentKey="page_tutoring" title={t("Seanca individuale","One-to-one tutoring")} subtitle={t("Zgjidh lëndën dhe mësuesin. Administratori e konfirmon seancën.","Choose a subject and tutor. The administrator confirms the session.")}/>
    {loading&&<p role="status">{t("Duke ngarkuar mësuesit…","Loading tutors…")}</p>}
    {loadError&&<p role="alert">{t("Mësuesit nuk u ngarkuan.","Tutors could not load.")} <button className="route-text-button" onClick={()=>setRetry(x=>x+1)}>{t("Riprovo","Retry")}</button></p>}
    <form className="route-columns tutoring" onSubmit={submit}>
      <div><label className="route-field">{t("Lënda","Subject")}<select value={subject} onChange={e=>{setSubject(e.target.value);setTeacher("");}} required><option value="">{t("Të gjitha lëndët","All subjects")}</option>{subjects.map(s=><option key={s} value={s}>{subjectLabel(s,lang)}</option>)}</select></label>
        <ul className="route-rows tutors">{teachers.filter(row=>!subject||row.subject===subject).map(row=><li key={`${row.teacher_id}-${row.subject}`}><button type="button" aria-pressed={String(teacher)===String(row.teacher_id)&&subject===row.subject} onClick={()=>{setSubject(row.subject);setTeacher(String(row.teacher_id));setResult("");}}><strong>{row.teacher}</strong><span>{subjectLabel(row.subject,lang)}</span></button></li>)}</ul>
        {!loading&&!loadError&&teachers.length===0&&<p>{t("Ende nuk ka mësues për seanca individuale.","There are no tutors yet.")}</p>}
      </div>
      <div className="route-form tutoring-request"><h3>{t("Kërko një seancë","Request a session")}</h3><label className="route-field">{t("Mësuesi","Tutor")}<select value={teacher} onChange={e=>setTeacher(e.target.value)} required><option value="">{t("Zgjidh mësuesin","Choose tutor")}</option>{teachers.filter(row=>row.subject===subject).map(row=><option value={row.teacher_id} key={row.teacher_id}>{row.teacher}</option>)}</select></label><label className="route-field">{t("Mesazh (opsional)","Message (optional)")}<textarea maxLength={2000} rows={5} value={message} onChange={e=>setMessage(e.target.value)}/></label><button className="route-button" disabled={sending||!teacher} type="submit">{t("Dërgo kërkesën","Send request")}</button>{result&&<p role="status">{result}</p>}</div>
    </form>
  </section>;
}
