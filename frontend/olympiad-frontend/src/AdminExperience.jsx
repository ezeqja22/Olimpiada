import {useLanguage} from "./context/LanguageContext";
import {PublishingHeader} from "./components/PublishingWorkspace";
import React,{useEffect,useState} from "react";
import axios from "axios";
import {Link} from "react-router-dom";
import AdminUserSelect from "./components/AdminUserSelect";
import {shortDate,utcMillis} from "./dates";
import {subjectLabel} from "./navigation";
import ApplicationAnswers from "./components/ApplicationAnswers";
const API=process.env.REACT_APP_API_URL||"http://127.0.0.1:8000";
const headers=()=>({Authorization:"Bearer "+localStorage.getItem("token")});
const api=(path)=>API+"/experience"+path;
export function AdminTeachers(){
 const {lang}=useLanguage();
 const tr=(sq,en)=>lang==="en"?en:sq;
 const [loading,setLoading]=useState(true),[loadError,setLoadError]=useState(false);
 const [rows,setRows]=useState([]),[forms,setForms]=useState({}),[forums,setForums]=useState([]),[notice,setNotice]=useState(""),[notes,setNotes]=useState({});
 const load=()=>{setLoading(true);setLoadError(false);return axios.get(api("/admin/teachers"),{headers:headers()}).then(r=>setRows(r.data)).catch(()=>{setLoadError(true);setNotice(tr("Aplikimet nuk u ngarkuan.","Applications could not load."));}).finally(()=>setLoading(false));};
 useEffect(()=>{load();axios.get(API+"/core/forums/catalog",{headers:headers()}).then(r=>setForums(r.data)).catch(()=>setNotice(tr("Klasat nuk u ngarkuan. Ringarko faqen për të caktuar një klasë.","Classes could not load. Reload the page before assigning a class.")));},[]);
 const review=async(id,approve)=>{try{await axios.post(api("/admin/teachers/"+id+"/review"),{approve,note:notes[id]||""},{headers:headers()});setNotice(approve?tr("Aplikimi u miratua dhe aplikanti u njoftua.","Application approved. The applicant has been told."):tr("Aplikimi u refuzua dhe aplikanti u njoftua.","Application rejected. The applicant has been told."));load();}catch(e){setNotice(e.response?.data?.detail||tr("Nuk u ruajt vendimi.","Could not save the decision."));}};
 const assign=async(e,id)=>{e.preventDefault();try{await axios.post(api("/admin/teacher-assignments"),{teacher_id:Number(forms[id]?.teacher_id||id),forum_id:Number(forms[id]?.forum_id)},{headers:headers()});setNotice(tr("Mësuesi u caktua në forum.","Teacher assigned to forum."));}catch(e){setNotice(e.response?.data?.detail||tr("Caktimi dështoi.","Assignment failed."));}};
 return <div className="publishing-workspace"><PublishingHeader title={tr("Aplikimet e mësuesve","Teacher applications")} description={tr("Shqyrto përvojën dhe lëndën e çdo aplikanti. Mësuesit e miratuar mund të caktohen në një klasë.","Review each applicant's experience and subject. Approved teachers may be assigned to a class.")} to="/teacher/apply" linkLabel={tr("Shiko aplikimin","View application")}/>
 {notice&&<p className="publishing-notice" role="status">{notice}</p>}
 <div className="publishing-history">{rows.map(r=><section className="publishing-ticket" key={r.id}><div><div className="publishing-actions"><div><h2>{r.first_name} {r.last_name}</h2><p>{subjectLabel(r.subject,lang)}, {({pending:tr("Në pritje","Pending"),approved:tr("Miratuar","Approved"),rejected:tr("Refuzuar","Rejected")})[r.status]||r.status}. {tr("Dërguar më","Sent on")} {shortDate(utcMillis(r.submitted_at),lang)}. <Link to={"/user/"+encodeURIComponent(r.username)}>@{r.username}</Link></p></div></div>
 <ApplicationAnswers answers={r} email={r.email}/></div><div className="publishing-review">
 {r.status!=="pending"&&r.review_note&&<p className="publishing-submission application-note">{tr("Mesazhi për aplikantin:","Message to the applicant:")} {r.review_note}</p>}
 {r.status==="pending"&&<div className="publishing-form"><label>{tr("Mesazh për aplikantin (jo i detyrueshëm)","Message to the applicant (optional)")}<textarea rows={3} maxLength={1000} value={notes[r.id]||""} onChange={e=>setNotes({...notes,[r.id]:e.target.value})}/></label>
 <div className="publishing-actions"><button className="route-button" onClick={()=>review(r.id,true)}>{tr("Mirato","Approve")}</button><button className="route-button route-button--line" onClick={()=>review(r.id,false)}>{tr("Refuzo","Reject")}</button></div></div>}
 {r.status==="approved"&&<form className="publishing-actions" onSubmit={e=>assign(e,r.user_id)}>
 <label>{tr("Klasa / Forumi","Class / forum")}<select required value={forms[r.user_id]?.forum_id||""} onChange={e=>setForms({...forms,[r.user_id]:{forum_id:e.target.value}})}>
 <option value="">{tr("Zgjidh forumin","Choose forum")}</option>{forums.map(f=><option key={f.id} value={f.id}>{f.title}{f.subject&&`, ${subjectLabel(f.subject,lang)}`}</option>)}
 </select></label>
 <button className="route-button">{tr("Cakto në klasë","Assign to class")}</button></form>}</div></section>)}</div>
 {loading&&<p role="status">{tr("Duke ngarkuar…","Loading…")}</p>}{loadError&&<button className="route-button route-button--line" onClick={load}>{tr("Provo përsëri","Retry")}</button>}{!loading&&!loadError&&rows.length===0&&<p className="publishing-notice">{tr("Nuk ka ende aplikime.","No applications yet.")}</p>}</div>;
}
export function AdminTemplates(){
 const {lang}=useLanguage();
 const tr=(sq,en)=>lang==="en"?en:sq;
 const [rows,setRows]=useState([]),[editing,setEditing]=useState(null),[form,setForm]=useState({}),[notice,setNotice]=useState("");
 const [recipients,setRecipients]=useState(""),[dispatchFields,setDispatchFields]=useState("{}");
 const load=()=>axios.get(api("/admin/templates"),{headers:headers()}).then(r=>setRows(r.data)).catch(()=>{});
 useEffect(()=>{load();},[]);
 const save=async e=>{e.preventDefault();try{await axios.put(api("/admin/templates/"+form.key),form,{headers:headers()});setNotice(tr("Modeli u ruajt.","Template saved."));setEditing(null);load();}catch(e){setNotice(e.response?.data?.detail||tr("Ruajtja dështoi.","Could not save."));}};
 return <section className="publishing-section">
 <p className="route-note">{tr("Modele të personalizueshme sipas llojit të njoftimit. Fushat dinamike:","Customizable templates by notification type. Placeholders:")} {"{{name}}, {{title}}, {{child_name}}, {{forum_name}}, {{result}}, {{link}}"}.</p>
 <div className="publishing-settings-columns"><nav className="publishing-queue" aria-label={tr("Modelet e njoftimeve","Notification templates")}>{rows.map(row=><button aria-pressed={editing===row.key} key={row.key} onClick={()=>{setForm(row);setEditing(row.key);}}>{row.key}</button>)}
 <button className="route-button route-button--line" onClick={()=>{setForm({key:"new_template",subject_sq:"",subject_en:"",body_sq:"",body_en:"",active:true});setEditing("new");}}>{tr("Model i ri","New template")}</button></nav>
 {editing&&<form className="publishing-form" onSubmit={save}>
 <label>{tr("Identifikuesi i modelit","Template key")}<input required value={form.key} disabled={editing!=="new"} onChange={e=>setForm({...form,key:e.target.value})}/></label>
 {["subject_sq","body_sq","subject_en","body_en"].map(k=><label key={k}>{({subject_sq:tr("Subjekti (shqip)","Subject (Albanian)"),body_sq:tr("Përmbajtja (shqip)","Body (Albanian)"),subject_en:tr("Subjekti (anglisht)","Subject (English)"),body_en:tr("Përmbajtja (anglisht)","Body (English)")})[k]||k}<textarea  required rows={k.startsWith("body")?5:2} value={form[k]||""} onChange={e=>setForm({...form,[k]:e.target.value})}/></label>)}
 <label><input type="checkbox" checked={!!form.active} onChange={e=>setForm({...form,active:e.target.checked})}/> {tr("Aktiv","Active")}</label>
 <button className="route-button">{tr("Ruaj modelin","Save template")}</button></form>}</div>
 {editing&&<div className="publishing-form"><h3>{tr("Dërgo te përdorues specifikë (maksimumi 25)","Send to specific users (maximum 25)")}</h3>
 <label>{tr("Numrat e anëtarëve, të ndarë me presje","Member numbers, separated by commas")}<input value={recipients} onChange={e=>setRecipients(e.target.value)} placeholder="12, 35, 90"/></label>
 <label>{tr("Vlerat e fushave (JSON)","Field values (JSON)")}<input value={dispatchFields} onChange={e=>setDispatchFields(e.target.value)} placeholder='{"title":"Detyrë e re","link":"/courses"}'/></label>
 <button className="route-button route-button--line" type="button" onClick={async()=>{try{const ids=recipients.split(",").map(n=>Number(n.trim())).filter(n=>Number.isInteger(n)&&n>0);if(!ids.length)throw new Error("Choose at least one recipient");const fields=JSON.parse(dispatchFields);
 const r=await axios.post(api("/admin/templates/"+form.key+"/send"),{recipient_user_ids:ids,fields},{headers:headers()});setNotice(tr(`U dërguan ${r.data.recipients} njoftime.`, `${r.data.recipients} notifications sent.`));}
 catch(e){setNotice(e.response?.data?.detail||tr("Dërgimi dështoi.","Sending failed."));}}}>{tr("Dërgo modelin","Send template")}</button></div>}
 {notice&&<p role="status" className="publishing-notice" role="status">{notice}</p>}</section>;
}
export function AdminParents(){
 const {lang}=useLanguage();
 const tr=(sq,en)=>lang==="en"?en:sq;
 const [parent,setParent]=useState(""),[student,setStudent]=useState(""),[link,setLink]=useState(""),[report,setReport]=useState(""),[notice,setNotice]=useState("");
 const [links,setLinks]=useState([]),[loadError,setLoadError]=useState(false),[loading,setLoading]=useState(true);
 const load=()=>{setLoading(true);setLoadError(false);return axios.get(api("/admin/parent-links"),{headers:headers()}).then(r=>setLinks(r.data)).catch(()=>setLoadError(true)).finally(()=>setLoading(false));};
 useEffect(()=>{load();},[]);
 const connect=async e=>{e.preventDefault();try{await axios.post(api("/admin/parent-links"),{parent_id:Number(parent),student_id:Number(student)},{headers:headers()});setNotice(tr("Ftesa u dërgua te prindi. Pastaj duhet ta miratojë nxënësi.","The parent has been told. After that the student must approve."));load();}catch(e){setNotice(e.response?.data?.detail||tr("Krijimi dështoi.","Could not create the link."));}};
 const remove=async l=>{if(!window.confirm(tr("Ta heqim lidhjen?","Remove this link?")))return;try{await axios.delete(api("/admin/parent-links/"+l.id),{headers:headers()});if(link===String(l.id))setLink("");setNotice(tr("Lidhja u hoq.","Link removed."));load();}catch(e){setNotice(tr("Lidhja nuk u hoq.","The link was not removed."));}};
 const send=async e=>{e.preventDefault();const f=new FormData();f.append("report",report);try{const r=await axios.post(api("/admin/parent-reports/"+link),f,{headers:headers()});setNotice(r.data.delivered?tr("Raporti u dërgua.","Report sent."):tr("Raporti u ruajt në njoftimet e prindit; email-i nuk u dorëzua.","Report saved in the parent's notifications; email was not delivered."));}catch(e){setNotice(e.response?.data?.detail||tr("Lidhja duhet konfirmuar.","The link must be confirmed."));}};
 return <div className="publishing-workspace"><PublishingHeader title={tr("Raportet për prindërit","Parent reports")} description={tr("Nxënësi mund ta ftojë vetë prindin me email. Këtu lidh dy llogari ekzistuese dhe dërgon raporte. Çdo lidhje kërkon miratimin e të dyve.","Students can invite a parent by email themselves. Here you link two existing accounts and send reports. Every link needs both to agree.")} to="/family" linkLabel={tr("Shiko hapësirën familjare","View family workspace")}/>
 <div className="publishing-columns"><form className="publishing-section publishing-form" onSubmit={connect}><h2>{tr("Lidh prindin dhe nxënësin","Link parent and student")}</h2><AdminUserSelect label={tr("Prindi","Parent")} value={parent} onChange={setParent}/><AdminUserSelect label={tr("Nxënësi","Student")} value={student} onChange={setStudent}/><button className="route-button">{tr("Krijo lidhjen","Create link")}</button></form>
 <form className="publishing-section publishing-form" onSubmit={send}><h2>{tr("Dërgo raport progresi","Send progress report")}</h2><label>{tr("Lidhja familjare e miratuar","Approved family link")}<select required value={link} onChange={e=>setLink(e.target.value)}><option value="">{tr("Zgjidh një lidhje të miratuar","Choose an approved link")}</option>{links.filter(l=>l.status==="approved").map(l=><option key={l.id} value={l.id}>{l.parent||l.parent_id}, {tr("prindi i","parent of")} {l.student||l.student_id}</option>)}</select></label><label>{tr("Raporti","Report")}<textarea  minLength={10} required rows={6} value={report} onChange={e=>setReport(e.target.value)}/></label><button className="route-button">{tr("Dërgo raportin","Send report")}</button></form></div>
 <section className="publishing-section publishing-history"><h2>{tr("Lidhjet familjare","Family links")}</h2>{loading&&<p role="status">{tr("Duke ngarkuar…","Loading…")}</p>}{loadError&&<p role="alert">{tr("Lidhjet nuk u ngarkuan.","Links could not load.")}<button className="route-button route-button--line" onClick={load}>{tr("Provo përsëri","Retry")}</button></p>}{!loading&&!loadError&&!links.length&&<p>{tr("Nuk ka lidhje familjare.","No family links.")}</p>}{links.map(l=><div className="admin-line" key={l.id}><span><strong>{l.parent||l.parent_id}</strong> {tr("me","with")} {l.student||l.student_id}. {({pending:tr("Në pritje","Pending"),parent_accepted:tr("Pret nxënësin","Waiting for the student"),approved:tr("Miratuar","Approved"),declined:tr("Prindi refuzoi","Declined by the parent"),rejected:tr("Nxënësi refuzoi","Declined by the student")})[l.status]||l.status}</span><span className="route-actions"><Link className="route-button route-button--line" to={"/progress/"+l.student_id}>{tr("Progresi","Progress")}</Link>{l.status==="approved"&&<button className="route-button route-button--line" onClick={()=>setLink(String(l.id))}>{tr("Përdor për raport","Use for report")}</button>}<button className="route-text-button route-text-button--danger" onClick={()=>remove(l)}>{tr("Hiq","Remove")}</button></span></div>)}</section>
 {notice&&<p className="publishing-notice" role="status">{notice}</p>}</div>;
}
