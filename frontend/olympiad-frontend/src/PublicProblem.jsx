import React,{useEffect,useState} from "react";
import axios from "axios";
import {Link,useLocation,useParams} from "react-router-dom";
import RoutePage from "./components/RoutePage";
import MathRenderer from "./MathRenderer";
import {WeeklyFigures} from "./WeeklyFiles";
import {API} from "./catalogue";
import {useLanguage} from "./context/LanguageContext";
import {loginIntent,subjectLabel} from "./navigation";
import {problemHead} from "./seo.mjs";
import "./PublicProblem.css";

export default function PublicProblem() {
  const {lang}=useLanguage(),sq=lang==="sq",t=(a,b)=>sq?a:b;
  const {id}=useParams(),location=useLocation();
  const returnPath=location.pathname+location.search+location.hash;
  const [problem,setProblem]=useState(null),[status,setStatus]=useState("loading"),[version,setVersion]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setProblem(null);setStatus("loading");
    axios.get(API+"/auth/problems/public/"+encodeURIComponent(id),{signal:controller.signal}).then(({data})=>{
      if(!controller.signal.aborted){setProblem(data);setStatus("ready");}
    }).catch(error=>{
      if(!controller.signal.aborted)setStatus(error.response?.status===404?"missing":"error");
    });
    return ()=>controller.abort();
  },[id,version]);
  return <RoutePage className="public-problem">
    <header className="sun-head"><div className="route-wrap">
      <Link className="route-link" to="/feed">{t("Kthehu te problemat","Back to problems")}</Link>
      <h1 data-page-title={problem?problemHead(problem).title:undefined}>{problem?<MathRenderer text={problem.title}/>:t("Problema","Problem")}</h1>
      {problem&&<p>{[subjectLabel(problem.subject,lang),problem.level!=="Any Level"&&problem.level,problem.year].filter(Boolean).join(" · ")}</p>}
    </div></header>
    <div className="route-wrap route-body route-columns">
      <section>
        {status==="loading"&&<p role="status">{t("Duke ngarkuar…","Loading…")}</p>}
        {status==="missing"&&<p>{t("Problema nuk është e disponueshme publikisht.","This problem is not publicly available.")}</p>}
        {status==="error"&&<div role="alert"><p>{t("Problema nuk u ngarkua.","The problem could not be loaded.")}</p><button className="route-button route-button--line" onClick={()=>setVersion(v=>v+1)}>{t("Provo përsëri","Retry")}</button></div>}
        {problem&&<><div className="public-problem-text"><MathRenderer text={problem.description}/></div>
          <WeeklyFigures figures={problem.figures||[]} pictures={problem.pictures||[]} sq={sq}/>
          <section className="public-problem-join" id="discussion">
            <h2>{t("Dëshiron ta zgjidhësh?","Ready to solve it?")}</h2>
            <p>{t("Hyr për të shkruar zgjidhjen, për të lexuar diskutimet dhe për ta ruajtur problemën.","Sign in to share a solution, read the discussion and save the problem.")}</p>
            <div className="route-actions"><Link className="route-button" to="/login" state={loginIntent(returnPath)}>{t("Hyr për të zgjidhur","Sign in to solve")}</Link><Link className="route-button route-button--line" to="/signup" state={loginIntent(returnPath)}>{t("Krijo llogari","Create an account")}</Link></div>
          </section></>}
      </section>
      <aside className="route-aside"><section><h2>{t("Vazhdo stërvitjen","Keep practising")}</h2><p>{t("Provo edhe problemën e javës, me një sfidë të re çdo të hënë.","Try the weekly challenge, with a new problem every Monday.")}</p><Link className="route-link" to="/weekly">{t("Sfida e javës","Weekly challenge")}</Link></section></aside>
    </div>
  </RoutePage>;
}
