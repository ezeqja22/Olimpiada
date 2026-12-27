import React,{useEffect,useState} from "react";
import axios from "axios";
import {Link} from "react-router-dom";
import {CalendarDays, BookOpen, Trophy, ArrowUpRight, Lightbulb} from "lucide-react";
import MathRenderer from "./MathRenderer";
import {shortDate} from "./dates";
import {API} from "./catalogue";
import {useLanguage} from "./context/LanguageContext";

const endpoints={weekly:"/core/weekly",guides:"/public/olympiads",books:"/public/library",rankings:"/core/weekly/rankings"};
const asArray=value=>Array.isArray(value)?value:[];
export default function HomepageHighlights() {
  const {lang}=useLanguage(),sq=lang==="sq",t=(a,b)=>sq?a:b;
  const [data,setData]=useState({});
  useEffect(()=>{
    const controller=new AbortController();
    for(const [key,path] of Object.entries(endpoints)){
      axios.get(API+path,{signal:controller.signal}).then(({data:value})=>{
        if(!controller.signal.aborted)setData(old=>({...old,[key]:{value}}));
      }).catch(()=>{if(!controller.signal.aborted)setData(old=>({...old,[key]:{failed:true}}));});
    }
    return ()=>controller.abort();
  },[]);
  const week=data.weekly?.value?.challenge;
  const nextBook=asArray(data.books?.value)[0];
  const guides=asArray(data.guides?.value), published=asArray(data.rankings?.value?.weeks);
  // Only use already published history, never the private queue or unpublished solutions.
  const freshDate=published[0] ? shortDate(published[0]+"T12:00:00",lang) : null;
  const items=[
    {icon:Lightbulb,key:"weekly",label:t("Problema e javës","Weekly challenge"),title:week?.problem?.title||t("Sfida e radhës","Next challenge"),math:true,
      note:week?.status==="open"?t("Dërgimet mbyllen të dielën, ora 20:00.","Submissions close Sunday at 20:00."):week?.status==="closed"?t("Në pritje të rezultateve","Awaiting results"):week?.status==="published"?t("Zgjidhja është publikuar","Solution published"):t("Çdo të hënë, ora 08:00","Every Monday at 08:00"),
      to:"/weekly",action:t("Shiko problemën","View problem")},
    {icon:CalendarDays,key:"guides",label:t("Olimpiadat","Olympiads"),title:guides.length?t("Udhëzues për "+guides.length+" olimpiada","Guides to "+guides.length+" olympiads"):t("Rruga drejt olimpiadave","Explore olympiads"),
      note:t("Kriteret e pjesëmarrjes dhe burimet zyrtare.","Eligibility and official information."),to:"/olympiads",action:t("Shfleto olimpiadat","Browse olympiads")},
    {icon:BookOpen,key:"books",label:t("Nga biblioteka","From the library"),title:nextBook?.title||t("Libra dhe materiale","Books and resources"),note:nextBook?[nextBook.subject,nextBook.level].filter(Boolean).join(" · "):t("Materiale sipas lëndës dhe nivelit.","Materials by subject and level."),
      to:nextBook?"/library/"+nextBook.id:"/library",action:t("Shiko materialet","Explore resources")},
    {icon:Trophy,key:"rankings",label:t("Rezultatet","Results"),title:freshDate?t("Java e "+freshDate,"Week of "+freshDate):t("Renditja e sfidave","Challenge rankings"),
      note:published.length?t("Rezultatet e publikuara dhe zgjidhjet zyrtare.","Published results and official solutions."):t("Rezultatet shfaqen pas vlerësimit.","Results appear after grading."),
      to:"/weekly#weekly-rankings",action:t("Shiko rezultatet","View results")},
  ];
  return <section className="home-highlights" aria-labelledby="home-highlights-title">
    <div className="route-wrap">
      <header className="home-highlights-heading"><h2 id="home-highlights-title">{t("Çfarë po ndodh në Olimpiada.al?","What’s happening on Olimpiada.al?")}</h2></header>
      <div className="home-highlights-grid">{items.map(({icon:Icon,key,label,title,math,note,to,action})=><article key={key} className="home-highlight">
        <div className="home-highlight-label"><Icon size={20} strokeWidth={1.7} aria-hidden="true"/><span>{label}</span></div>
        <h3>{math?<MathRenderer text={title}/>:title}</h3>
        <p>{note}</p>
        <Link className="home-highlight-link" to={to}>{action}<ArrowUpRight size={17} aria-hidden="true"/></Link>
      </article>)}</div>
    </div>
  </section>;
}
