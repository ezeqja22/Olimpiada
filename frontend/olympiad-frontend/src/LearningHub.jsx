import React,{useState,useEffect,useCallback} from "react";
import {Link,useSearchParams} from "react-router-dom";
import {api} from "./learningApi";
import Header from "./components/Header";
import {useLanguage} from "./context/LanguageContext";
import Learning from "./Learning";
import CourseHub,{AdminCourses} from "./CourseHub";
import TeacherWorkspace from "./TeacherWorkspace";
import {Learning as Resources,Tutoring} from "./AccessPages";
import "./Learning.css";

export default function LearningHub({adminMode=false}){
 const {lang}=useLanguage(),t=(sq,en)=>lang==="en"?en:sq;
 const [params,setParams]=useSearchParams(),[data,setData]=useState(null),[error,setError]=useState(false),[offset,setOffset]=useState(0);
 const load=useCallback(async()=>{try{const response=await api.get("/overview",{params:{offset}});setData(response.data);setError(false);}catch(e){setError(true);setData(null);}},[offset]);
 useEffect(()=>{load()},[load]);
 const teacher=data?.can_teach===true,admin=data?.is_admin===true;
 const tabs=[["classrooms",t("Grupet","Classrooms")],["calendar",t("Kalendari","Calendar")],["materials",t("Materiale dhe teste","Materials & tests")],["resources",t("Biblioteka mësimore","Learning resources")],["tutoring",t("Mentorimi","Tutoring")],...(teacher?[["publish",t("Publikimi","Publishing")],["assessment",t("Vlerësimi","Assessment")]]:[])];
 const available=adminMode?tabs.filter(([key])=>["classrooms","calendar","publish"].includes(key)):tabs;
 const requested=params.get("tab")||"classrooms";
 const tab=available.some(([key])=>key===requested)?requested:"classrooms";
 const roomId=params.get("room"),lessonId=params.get("lesson");
 function switchTab(key,room=null,lesson=null){const next={tab:key};if(room)next.room=String(room);if(lesson)next.lesson=String(lesson);setParams(next);}
 if(adminMode&&data&&!admin)return <p role="alert">{t("Kërkohet administrator.","Administrator access required.")}</p>;
 return <>{!adminMode&&<Header/>}<div className="lr-hub" id={adminMode?undefined:"main-content"} role={adminMode?undefined:"main"}>
 <header className="lr-hub-header"><div><span className="lr-eyebrow">OLIMPIADA / {t("AKADEMI","ACADEMY")}</span><h1>{adminMode?t("Menaxhimi mësimor","Academic management"):t("Hapësira mësimore","Learning hub")}</h1></div><Link to="/olympiads">{t("Olimpiadat","Olympiads")} →</Link></header>
 <nav className="lr-nav" aria-label={t("Navigimi mësimor","Learning navigation")}>{available.map(([key,label])=><Link key={key} aria-current={tab===key?"page":undefined} className={tab===key?"active":""} to={"?tab="+key}>{label}</Link>)}</nav>
 {error&&<div role="alert" className="lr-error lr-hub-feedback"><span>{t("Hapësira nuk u ngarkua.","Could not load the workspace.")}</span><button type="button" className="lr-outline" onClick={load}>{t("Riprovo","Retry")}</button></div>}
 {!data&&!error&&<p role="status">{t("Duke ngarkuar…","Loading…")}</p>}
 {data&&<>
 {["classrooms","calendar"].includes(tab)&&<Learning data={data} reload={load} calendarOnly={tab==="calendar"} onNavigate={switchTab} initialRoom={roomId} onPage={setOffset} offset={offset}/>}
 {tab==="materials"&&<>{roomId&&<button type="button" className="lr-outline" onClick={()=>switchTab("materials")}>{t("Të gjitha materialet","All materials")}</button>}<CourseHub key={(roomId||"all")+":"+(lessonId||"all")} embedded classroomId={roomId} lessonId={lessonId}/></>}
 {tab==="resources"&&<Resources embedded/>}
 {tab==="tutoring"&&<Tutoring embedded/>}
 {tab==="publish"&&teacher&&<AdminCourses key={(roomId||"all")+":"+(lessonId||"all")} embedded rooms={data.classrooms.filter(r=>r.manage)} initialRoom={roomId} initialLesson={lessonId} approvedSubjects={admin?null:data.approved_subjects}/>}
 {tab==="assessment"&&teacher&&<TeacherWorkspace embedded/>}
 </>}
 </div></>;
}
