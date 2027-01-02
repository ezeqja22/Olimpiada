import { FileList } from "./components/CourseFiles";
import React,{useState,useEffect,useRef} from 'react';
import axios from 'axios';
import {Link} from 'react-router-dom';
import {useLanguage} from './context/LanguageContext';
import MathRenderer from './MathRenderer';
import {subjectLabel} from './navigation';
import './Learning.css';
const API=process.env.REACT_APP_API_URL||'http://127.0.0.1:8000';
const headers=()=>({Authorization:'Bearer '+localStorage.getItem('token')});
export default function TeacherWorkspace(){
 const reviewVersion=useRef(0);
 const [reviewLoading,setReviewLoading]=useState(false),[reviewError,setReviewError]=useState(false);
 useEffect(()=>()=>{reviewVersion.current+=1},[]);
 const {lang}=useLanguage(),[classes,setClasses]=useState([]),[items,setItems]=useState([]),[form,setForm]=useState({forum_id:"",title:"",meet_url:"",starts_at:""}),[notice,setNotice]=useState(""),[chosen,setChosen]=useState(null),[answers,setAnswers]=useState([]),[grade,setGrade]=useState({});
 const [loading,setLoading]=useState(true),[loadError,setLoadError]=useState(false),[saving,setSaving]=useState(null);
 const reload=()=>{setLoading(true);setLoadError(false);Promise.all([axios.get(API+"/experience/teacher/classes",{headers:headers()}),axios.get(API+"/experience/teacher/courses",{headers:headers()})]).then(([c,i])=>{setClasses(c.data);setItems(i.data)}).catch(()=>setLoadError(true)).finally(()=>setLoading(false))};
 useEffect(()=>{reload()},[]);
 const open=async id=>{const version=++reviewVersion.current;setChosen(id);setReviewLoading(true);setReviewError(false);setAnswers([]);setGrade({});setNotice("");try{const r=await axios.get(API+"/experience/teacher/courses/"+id+"/submissions",{headers:headers()});if(version!==reviewVersion.current)return;setAnswers(r.data);setGrade(Object.fromEntries(r.data.map(a=>[a.attempt_id,{score:a.score??0,feedback:a.feedback??""}])));}catch(e){if(version===reviewVersion.current)setReviewError(true);}finally{if(version===reviewVersion.current)setReviewLoading(false);}};
 const saveGrade=async id=>{if(saving!==null)return;setSaving(id);try{await axios.post(API+"/experience/teacher/submissions/"+id+"/grade",{score:Number(grade[id]?.score||0),feedback:grade[id]?.feedback||""},{headers:headers()});await open(chosen);setNotice(lang==="sq"?"Vlerësimi u ruajt.":"Assessment saved.");}catch(e){setNotice(lang==="sq"?"Vlerësimi nuk u ruajt.":"Assessment could not be saved.");}finally{setSaving(null)}};
 const meeting=async e=>{e.preventDefault();try{await axios.post(API+"/experience/teacher/meetings",{...form,forum_id:Number(form.forum_id),starts_at:new Date(form.starts_at).toISOString().slice(0,19)},{headers:headers()});setNotice(lang==="sq"?"Takimi u publikua.":"Meeting published.");}catch(e){setNotice(lang==="sq"?"Takimi nuk u publikua.":"Meeting could not be published.");}};
 const sq=lang==='sq';
 const name=i=>({material:sq?'Material':'Material',homework:sq?'Detyrë':'Homework',test:'Test'}[i.kind]||i.kind);
 return <section className="teaching">
  <header className="section-intro"><h2>{sq?'Klasat dhe vlerësimet':'Classes and assessment'}</h2><p>{sq?'Forumet dhe materialet që të janë caktuar.':'Your assigned forums, learning materials and student work.'}</p></header>
  {notice&&<p role="status" className="route-message">{notice}</p>}
  {loading&&<p role="status">{sq?'Duke ngarkuar…':'Loading workspace…'}</p>}{loadError&&<p role="alert">{sq?'Hapësira nuk u ngarkua.':'Could not load the workspace.'} <button className="route-text-button" onClick={reload}>{sq?'Provo përsëri':'Retry'}</button></p>}
  <div className="route-columns">
   <div><h3>{sq?'Për t’u vlerësuar':'To review'}</h3>{!!items.length&&<ul className="route-rows">{items.map(i=><li className="lesson-row" key={i.id}><div><h3>{i.title}</h3><p className="route-note">{[subjectLabel(i.subject,lang),name(i)].filter(Boolean).join(', ')}</p></div><button type="button" className="route-text-button" aria-pressed={chosen===i.id} onClick={()=>open(i.id)}>{sq?'Shiko dorëzimet':'View submissions'}</button></li>)}</ul>}{!loading&&!loadError&&!items.length&&<p>{sq?'Ende nuk ka materiale për të vlerësuar.':'No materials to review yet.'}</p>}
   {chosen&&<section className="submissions" aria-labelledby="teaching-review-heading"><header><h3 id="teaching-review-heading">{sq?'Dorëzimet: ':'Submissions: '}{items.find(i=>i.id===chosen)?.title}</h3><button className="route-text-button" onClick={()=>{reviewVersion.current+=1;setChosen(null);}}>{sq?'Mbyll':'Close'}</button></header>
    {reviewLoading?<p role="status">{sq?'Duke ngarkuar përgjigjet…':'Loading answers…'}</p>:reviewError?<p role="alert">{sq?'Dorëzimet nuk u ngarkuan.':'Could not load submissions.'} <button className="route-text-button" onClick={()=>open(chosen)}>{sq?'Provo përsëri':'Retry'}</button></p>:!answers.length?<p>{sq?'Ende nuk ka dorëzime.':'No submissions yet.'}</p>:answers.map(a=><article key={a.attempt_id}><h4>{a.student_username||`${sq?'Nxënësi':'Student'} ${a.student_id}`}</h4><div className="submissions__answer">{a.files?.length ? <FileList files={a.files}/> : <MathRenderer text={a.answers||''}/>}</div><form onSubmit={e=>{e.preventDefault();saveGrade(a.attempt_id);}}>
    <label className="route-field">{sq?"Pikët nga 100":"Score out of 100"}<input type="number" min="0" max="100" value={grade[a.attempt_id]?.score??a.score??0} onChange={e=>setGrade({...grade,[a.attempt_id]:{...grade[a.attempt_id],score:e.target.value}})}/></label><label className="route-field">{sq?"Komenti":"Feedback"}<textarea rows={2} value={grade[a.attempt_id]?.feedback??a.feedback??''} onChange={e=>setGrade({...grade,[a.attempt_id]:{...grade[a.attempt_id],feedback:e.target.value}})}/></label><button className="route-button" disabled={saving!==null}>{sq?'Ruaj vlerësimin':'Save assessment'}</button></form></article>)}
   </section>}</div>
   <aside className="route-aside"><section><h2>{sq?'Klasat e mia':'My classes'}</h2>{!!classes.length&&<ul className="route-rows">{classes.map(c=><li key={c.id}><Link to={'/forum/'+c.id}><strong>{c.title}</strong></Link><p className="route-note">{subjectLabel(c.subject,lang)}</p></li>)}</ul>}{!loading&&!loadError&&!classes.length&&<p>{sq?'Nuk të është caktuar ende një klasë.':'No classes have been assigned yet.'}</p>}</section>
    {!!classes.length&&<details className="teaching-meeting"><summary>{sq?'Planifiko një takim':'Schedule a meeting'}</summary><form className="route-form" onSubmit={meeting}>
      <label className="route-field">{sq?'Forumi':'Forum'}<select required value={form.forum_id} onChange={e=>setForm({...form,forum_id:e.target.value})}><option value="">{sq?'Zgjidh klasën':'Choose a class'}</option>{classes.map(c=><option value={c.id} key={c.id}>{c.title}</option>)}</select></label>
      <label className="route-field">{sq?'Titulli':'Title'}<input required value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label>
      <label className="route-field">{sq?'Adresa e Google Meet':'Google Meet address'}<input type="url" required placeholder="https://meet.google.com/..." value={form.meet_url} onChange={e=>setForm({...form,meet_url:e.target.value})}/></label>
      <label className="route-field">{sq?'Data dhe ora':'Date and time'}<input type="datetime-local" required value={form.starts_at} onChange={e=>setForm({...form,starts_at:e.target.value})}/></label><button className="route-button">{sq?'Publiko takimin':'Publish meeting'}</button>
    </form></details>}
   </aside>
  </div>
 </section>;
}
