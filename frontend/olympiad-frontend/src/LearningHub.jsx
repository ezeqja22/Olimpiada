import React,{useState,useEffect,useCallback} from "react";
import {Link,useSearchParams} from "react-router-dom";
import {api} from "./learningApi";
import RoutePage from "./components/RoutePage";
import MathRenderer from "./MathRenderer";
import {dateTime} from "./dates";
import {useLanguage} from "./context/LanguageContext";
import Learning from "./Learning";
import CourseHub from "./CourseHub";
import AdminCourses from "./AdminCourses";
import TeacherWorkspace from "./TeacherWorkspace";
import {Tutoring} from "./AccessPages";
import "./Learning.css";

/** The next lesson, written on the classroom board. */
function Chalkboard({lessons,t,lang}){
 const next=lessons.filter(l=>l.published&&new Date(l.ends_at)>new Date()).sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at))[0];
 if(!next)return null;
 return <section className="chalkboard" aria-label={t("Ora e radhës","Next lesson")}><p>{dateTime(next.starts_at,lang)}</p><h2>{next.title}</h2>{next.objectives&&<div className="chalkboard__text"><MathRenderer text={next.objectives}/></div>}
 {next.meeting_url&&<a className="route-button" href={next.meeting_url} target="_blank" rel="noreferrer">{t("Hyr në orë","Join the lesson")}</a>}</section>;
}

export default function LearningHub({adminMode=false}){
 const {lang}=useLanguage(),t=(sq,en)=>lang==="en"?en:sq;
 const [params,setParams]=useSearchParams(),[data,setData]=useState(null),[error,setError]=useState(false),[offset,setOffset]=useState(0);
 const load=useCallback(async()=>{try{const response=await api.get("/overview",{params:{offset},timeout:15000});setData(response.data);setError(false);}catch(e){setError(true);setData(null);}},[offset]);
 useEffect(()=>{load()},[load]);
 const teacher=data?.can_teach===true,admin=data?.is_admin===true;
 const tabs=[["classrooms",t("Grupet","Classrooms")],["calendar",t("Kalendari","Calendar")],["materials",t("Materiale dhe teste","Materials & tests")],["tutoring",t("Mentorimi","Tutoring")],...(teacher?[["publish",t("Publikimi","Publishing")],["assessment",t("Vlerësimi","Assessment")]]:[])];
 const available=adminMode?tabs.filter(([key])=>["classrooms","calendar","publish"].includes(key)):tabs;
 const requested=params.get("tab")||"classrooms";
 const tab=available.some(([key])=>key===requested)?requested:"classrooms";
 const roomId=params.get("room"),lessonId=params.get("lesson");
 function switchTab(key,room=null,lesson=null){const next={tab:key};if(room)next.room=String(room);if(lesson)next.lesson=String(lesson);setParams(next);}
 if(adminMode&&data&&!admin)return <p role="alert">{t("Kërkohet administrator.","Administrator access required.")}</p>;
 const lessons=(data?.classrooms||[]).flatMap(r=>r.lessons);
 const content=<>
 <nav className="route-tabs" aria-label={t("Navigimi mësimor","Learning navigation")}>{available.map(([key,label])=><Link key={key} aria-current={tab===key?"page":undefined} to={"?tab="+key}>{label}</Link>)}{!adminMode&&<Link to="/progress">{t("Progresi im","My progress")}</Link>}</nav>
 {error&&tab!=="tutoring"&&<p role="alert">{t("Hapësira nuk u ngarkua.","Could not load the workspace.")} <button className="route-text-button" onClick={load}>{t("Riprovo","Retry")}</button></p>}
 {!data&&!error&&tab!=="tutoring"&&<p role="status">{t("Duke ngarkuar…","Loading…")}</p>}
 {tab==="tutoring"&&<div className="learning-tab"><Tutoring/></div>}
 {data&&tab!=="tutoring"&&<div className="learning-tab">
 {["classrooms","calendar"].includes(tab)&&<Learning data={data} reload={load} calendarOnly={tab==="calendar"} onNavigate={switchTab} initialRoom={roomId} onPage={setOffset} offset={offset}/>}
 {tab==="materials"&&<>{roomId&&<button className="route-text-button" onClick={()=>switchTab("materials")}>{t("Të gjitha materialet","All materials")}</button>}<CourseHub key={(roomId||"all")+":"+(lessonId||"all")+":"+params.get("kind")} classroomId={roomId} lessonId={lessonId} initialKind={params.get("kind")}/></>}

 {tab==="publish"&&teacher&&<AdminCourses key={(roomId||"all")+":"+(lessonId||"all")} embedded rooms={data.classrooms.filter(r=>r.manage)} initialRoom={roomId} initialLesson={lessonId} approvedSubjects={admin?null:data.approved_subjects}/>}
 {tab==="assessment"&&teacher&&<TeacherWorkspace/>}
 </div>}</>;
 if(adminMode)return <div className="learning-page"><h1>{t("Menaxhimi mësimor","Academic management")}</h1>{content}</div>;
 return <RoutePage className="learning-page">
 <header className="class-head"><div className="route-wrap"><div><h1>{t("Mësimi","Learning hub")}</h1><p>{t("Orët, materialet dhe testet e tua.","Your lessons, materials and tests.")}</p></div>{data&&<Chalkboard lessons={lessons} t={t} lang={lang}/>}</div></header>
 <div className="route-wrap route-body">{content}</div>
 </RoutePage>;
}
