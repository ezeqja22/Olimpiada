import {loginIntent} from "./navigation";
import React,{useEffect,useState} from "react";
import axios from "axios";
import {Link} from "react-router-dom";
import {useAuth} from "./context/AuthContext";
import MathRenderer from "./MathRenderer";
import {useLanguage} from "./context/LanguageContext";
import "./WeeklyWorkspace.css";
import SitePageIntro from "./components/SitePageIntro";
import { shortDate } from "./dates";
import {visitorHeaders} from "./catalogue";
import WeekClimb from "./components/WeekClimb";
import {AnswerFiles,WeeklyFigures,submitWeekly} from "./WeeklyFiles";
import {statusLabel} from "./weeklyCalendar";
export {default as AdminWeekly} from "./WeeklyAdmin";
import {PastWeek,WeeklyRankings,useWeeklyRankings} from "./WeeklyRankings";
const API=process.env.REACT_APP_API_URL||"http://127.0.0.1:8000";
const hdr=()=>({Authorization:"Bearer "+localStorage.getItem("token")});
const sqDays=["e diel","e hënë","e martë","e mërkurë","e enjte","e premte","e shtunë"];
/** The deadline as weekday and time in Albania, e.g. "e diel, ora 20:00". */
const clock=(s,sq)=>{
 const parts=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Tirane",weekday:"long",hour:"2-digit",minute:"2-digit",day:"numeric",month:"numeric"}).formatToParts(new Date(s+"Z")).map(p=>[p.type,p.value]));
 const day=sq?sqDays[["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].indexOf(parts.weekday)]:parts.weekday;
 return `${day[0].toUpperCase()+day.slice(1)} ${parts.day}.${parts.month}, ${sq?"ora ":""}${parts.hour}:${parts.minute}`;
};
export default function WeeklyPage(){
 const {lang}=useLanguage(),sq=lang==="sq";
 const {currentUser}=useAuth(),[challenge,setChallenge]=useState(null),[answer,setAnswer]=useState(""),[notice,setNotice]=useState("");
 const [sending,setSending]=useState(false),[files,setFiles]=useState([]);
 const rankings=useWeeklyRankings(`${challenge?.id}-${challenge?.status}`);
 const [loading,setLoading]=useState(true),[loadError,setLoadError]=useState(false);
 const reload=()=>{setLoading(true);setLoadError(false);return axios.get(API+"/core/weekly",{headers:visitorHeaders()}).then(r=>setChallenge(r.data.challenge)).catch(()=>setLoadError(true)).finally(()=>setLoading(false));};
 useEffect(()=>{reload();},[]);
 useEffect(()=>{
  const refresh=()=>axios.get(API+"/core/weekly",{headers:visitorHeaders()}).then(r=>setChallenge(r.data.challenge)).catch(()=>{});
  const timer=setInterval(refresh,60000);
  window.addEventListener("focus",refresh);
  return()=>{clearInterval(timer);window.removeEventListener("focus",refresh);};
 },[]);
 const send=async e=>{e.preventDefault();if(sending)return;setSending(true);try{
  await submitWeekly(challenge.id,answer,files);
  setNotice(sq?"Zgjidhja u dërgua për shqyrtim.":"Your solution was submitted for review.");setAnswer("");setFiles([]);}catch(e){setNotice(e.response?.data?.detail||(sq?"Dërgimi dështoi. Zgjidhja jote është ruajtur në formular.":"Submission failed. Your solution is still in the form."));}finally{setSending(false);}};
 return <main className="weekly-page">
  <SitePageIntro contentKey="page_weekly" title={sq?"Sfida e javës":"Weekly challenge"} subtitle={sq?"Çdo të hënë në 08:00 publikohet problemi i ri. Dërgimet mbyllen të dielën në 20:00. Rezultatet publikohen pas vlerësimit.":"A new problem every Monday at 08:00. Submissions close Sunday at 20:00. Results are published after grading."}>
   <WeekClimb/>
  </SitePageIntro>
  <div className="route-wrap route-body route-columns">
   <div>
    {loading?<p role="status">{sq?"Duke ngarkuar…":"Loading…"}</p>:loadError?<div role="alert"><p>{sq?"Sfida nuk u ngarkua.":"Could not load the weekly challenge."}</p><button className="route-button" onClick={reload}>{sq?"Riprovo":"Retry"}</button></div>:!challenge?<section className="weekly-awaiting"><h2>{sq?"Sfida e radhës":"The next challenge"}</h2><p>{sq?"Problema nuk është publikuar ende. Publikimi bëhet të hënën në 08:00.":"The problem has not been published yet. Check back on Monday at 08:00."}</p><Link className="route-link" to="/feed">{sq?"Shfleto problemet ndërkohë":"Browse problems meanwhile"}</Link></section>:<>
     <article className="weekly-statement"><h2><MathRenderer text={challenge.problem.title}/></h2>
      <p className="route-note">{sq?"Java e":"Week of"} {shortDate(challenge.week_date,lang)}, {statusLabel(challenge.status,sq).toLowerCase()}</p>
      {currentUser&&<><div className="weekly-text"><MathRenderer text={challenge.problem.description}/></div><WeeklyFigures figures={challenge.problem.figures} pictures={challenge.problem.pictures} sq={sq}/></>}</article>
     {!currentUser&&<section className="weekly-section"><h2>{sq?"Lexoje me llogari":"Read it with an account"}</h2><p>{sq?"Problema dhe zgjidhja e saj hapen vetëm për anëtarët. Llogaria është falas.":"The problem and its solution are open to members only. An account is free."}</p><div className="route-actions"><Link to="/login" state={loginIntent("/weekly")} className="route-button">{sq?"Hyr për ta lexuar":"Log in to read it"}</Link><Link to="/signup" state={loginIntent("/weekly")} className="route-button route-button--line">{sq?"Krijo llogari":"Create an account"}</Link></div></section>}
     {currentUser&&challenge.status==="open"&&<section className="weekly-section"><h2>{sq?"Zgjidhja jote":"Your solution"}</h2><p>{sq?"Një zgjidhje për çdo nxënës. Çdo zgjidhje vlerësohet nga 0 deri në 10 pikë.":"One solution per student. Each is scored from 0 to 10 points."}</p>
      <form className="route-form" onSubmit={send}><textarea aria-label={sq?"Zgjidhja jote":"Your solution"} required={!files.length} rows={9} maxLength={20000} value={answer} onChange={e=>setAnswer(e.target.value)} placeholder={sq?"Shpjego si arrite te përgjigjja":"Explain how you reached the answer"}/>{challenge.accepts_files&&<AnswerFiles files={files} onChange={setFiles} disabled={sending} sq={sq}/>}<div className="route-actions"><button className="route-button" type="submit" disabled={sending}>{sending?(sq?"Duke dërguar…":"Sending…"):(sq?"Dërgo zgjidhjen":"Submit solution")}</button></div></form>
     </section>}
     {challenge.status==="closed"&&<p role="status">{sq?'Dërgimet janë mbyllur. Rezultatet presin përfundimin e vlerësimit.':'Submissions are closed. Results await completion of grading.'}</p>}
     {currentUser&&challenge.status==="published"&&<section className="weekly-section"><h2>{sq?"Zgjidhja zyrtare":"Official solution"}</h2><div className="weekly-text"><MathRenderer text={challenge.official_solution}/></div><WeeklyFigures pictures={challenge.solution_pictures} sq={sq}/></section>}
    </>}
    <PastWeek rankings={rankings} current={challenge} lang={lang}/>
    {notice&&<p className="weekly-notice" role="status">{notice}</p>}
   </div>
   <aside className="route-aside">
    <section><h2>{sq?"Afati":"Deadline"}</h2><p>{challenge?.closes_at?clock(challenge.closes_at,sq):(sq?"E diel, ora 20:00":"Sunday, 20:00")}</p><p className="route-note">{sq?"Sipas orës së Shqipërisë":"Albanian time"}</p></section>
    <WeeklyRankings rankings={rankings} lang={lang} me={currentUser?.username}/>
   </aside>
  </div>
 </main>;
}


