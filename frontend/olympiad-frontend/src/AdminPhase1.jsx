import {useLanguage} from "./context/LanguageContext";
import {PublishingHeader} from "./components/PublishingWorkspace";
import {subjectLabel} from "./navigation";
import {timeAgo} from "./dates";
import {AdminTable,AdminState,AdminStatus,ReasonDialog,useAdminText} from "./components/AdminKit";
import React,{useEffect,useState} from "react";
import axios from "axios";
const API=process.env.REACT_APP_API_URL||"http://127.0.0.1:8000";
const headers=()=>({Authorization:"Bearer "+localStorage.getItem("token")});
const decisions = (t) => ({ pending: t("Në pritje", "Pending"), approved: t("Miratuar", "Approved"), rejected: t("Refuzuar", "Rejected") });

export function AdminTutoring() {
  const { lang, t } = useAdminText();
  const [requests, setRequests] = useState(null);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState("");
  const [deciding, setDeciding] = useState(null);
  const [notice, setNotice] = useState("");
  const load = () => {
    setFailed(false);
    return axios.get(API + "/access/admin/tutoring", { headers: headers() }).then(({ data }) => setRequests(data)).catch(() => setFailed(true));
  };
  useEffect(() => { load(); }, []);
  const decide = async (note) => {
    const { id, approve } = deciding;
    setDeciding(null);
    try {
      await axios.post(`${API}/access/admin/tutoring/${id}/review`, { approve, note }, { headers: headers() });
      setNotice(t("Vendimi u ruajt.", "Decision saved."));
      load();
    } catch {
      setNotice(t("Vendimi nuk u ruajt. Provo përsëri.", "The decision was not saved. Please try again."));
    }
  };
  const shown = (requests || []).filter((request) => !status || request.status === status);
  return <div className="publishing-workspace">
    <PublishingHeader title={t("Kërkesat individuale", "1-to-1 requests")} description={t("Nxënës që kërkojnë mësim individual me një mësues.", "Students who ask for individual lessons with a teacher.")} to="/tutoring" linkLabel={t("Shiko faqen e mentorimit", "View the tutoring page")} />
    <div className="route-tabs admin-tabs" role="group" aria-label={t("Statusi", "Status")}>
      {["", "pending", "approved", "rejected"].map((key) => <button key={key} type="button" aria-pressed={status === key} onClick={() => setStatus(key)}>{key ? decisions(t)[key] : t("Të gjitha", "All")}</button>)}
    </div>
    {notice && <p className="publishing-notice" role="status">{notice}</p>}
    <AdminState loading={!requests && !failed} error={failed && t("Kërkesat nuk u ngarkuan.", "The requests could not be loaded.")} onRetry={load} empty={requests && !shown.length && t("Nuk ka kërkesa këtu.", "There are no requests here.")} />
    <section className="publishing-history" aria-label={t("Kërkesat për mentorim", "Tutoring requests")}>
      {shown.map((request) => <article key={request.id}>
        <h2>{subjectLabel(request.subject, lang)}, {request.student || t(`nxënësi ${request.student_id}`, `student ${request.student_id}`)}</h2>
        <p><AdminStatus tone={request.status === "pending" ? "wait" : undefined}>{decisions(t)[request.status] || request.status}</AdminStatus> {t("Mësuesi", "Teacher")}: {request.teacher || request.teacher_id}. {timeAgo(request.created_at, lang)}</p>
        <div className="publishing-submission">{request.message}</div>
        {request.status === "pending" && <div className="route-actions">
          <button type="button" className="route-button" onClick={() => setDeciding({ id: request.id, approve: true })}>{t("Mirato", "Approve")}</button>
          <button type="button" className="route-button route-button--line" onClick={() => setDeciding({ id: request.id, approve: false })}>{t("Refuzo", "Reject")}</button></div>}
      </article>)}
    </section>
    {deciding && <ReasonDialog optional danger={!deciding.approve} title={deciding.approve ? t("Mirato kërkesën", "Approve the request") : t("Refuzo kërkesën", "Reject the request")}
      confirm={deciding.approve ? t("Mirato", "Approve") : t("Refuzo", "Reject")} onClose={() => setDeciding(null)} onConfirm={decide} />}
  </div>;
}

export function AdminFinance(){
 const {lang}=useLanguage();
 const tr=(sq,en)=>lang==="en"?en:sq;
 const year=new Date().getFullYear();
 const [selectedYear,setYear]=useState(year),[data,setData]=useState({expenses:[],total_all:0}),[form,setForm]=useState({year,month:new Date().getMonth()+1,category:"Platforma",description:"",amount_all:0}),[notice,setNotice]=useState("");
 const reload=()=>axios.get(API+"/access/admin/expenses?year="+selectedYear,{headers:headers()}).then(r=>setData(r.data)).catch(()=>setNotice(tr("Shpenzimet nuk u ngarkuan.","Expenses could not load.")));
 useEffect(()=>{reload();},[selectedYear]);
 const submit=async e=>{e.preventDefault();try{await axios.post(API+"/access/admin/expenses",form,{headers:headers()});setNotice(tr("Shpenzimi u ruajt.","Expense saved."));reload();}catch(e){setNotice(tr("Ruajtja dështoi.","Could not save."));}};
 return <section className="publishing-section"><div className="publishing-heading admin-finance"><div><h2>{tr("Shpenzimet mujore","Monthly expenses")}</h2><p className="route-note">{tr("Raporti i vitit të kaluar u dërgohet superadministratorëve në janar.","The previous year's report is sent automatically to super administrators in January.")}</p></div>
 <label>{tr("Viti","Year")}<input type="number" min="2020" max="2100" value={selectedYear} onChange={e=>setYear(Number(e.target.value))}/></label></div>
 <h3>{tr("Totali","Total")} {selectedYear}: {data.total_all.toLocaleString(lang==="en"?"en-GB":"sq-AL")} ALL</h3>
 <div className="publishing-columns"><div>{data.expenses.length?<AdminTable label={tr("Shpenzimet","Expenses")} head={[tr("Kategoria","Category"),tr("Muaji","Month"),tr("Përshkrimi","Description"),"ALL"]}
  rows={data.expenses.map(e=>({key:e.id,cells:[<strong>{e.category}</strong>,e.month,e.description,e.amount_all.toLocaleString(lang==="en"?"en-GB":"sq-AL")]}))}/>:<p className="admin-empty">{tr("Nuk ka shpenzime për këtë vit.","No expenses for this year.")}</p>}</div>
 <form className="publishing-form" onSubmit={submit}><h3>{tr("Shto shpenzim","Add expense")}</h3>
 <div className="publishing-details"><label>{tr("Muaji","Month")}<input type="number" min="1" max="12" value={form.month} onChange={e=>setForm({...form,month:Number(e.target.value)})}/></label>
 <label>{tr("Viti","Year")}<input type="number" min="2020" max="2100" value={form.year} onChange={e=>setForm({...form,year:Number(e.target.value)})}/></label></div>
 <label>{tr("Kategoria","Category")}<input value={form.category} onChange={e=>setForm({...form,category:e.target.value})} required/></label>
 <label>{tr("Përshkrimi","Description")}<input value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label>
 <label>{tr("Shuma (ALL)","Amount (ALL)")}<input type="number" min="0" value={form.amount_all} onChange={e=>setForm({...form,amount_all:Number(e.target.value)})} required/></label>
 <button className="route-button" type="submit">{tr("Ruaj shpenzimin","Save expense")}</button></form></div>
 {notice&&<p role="status" className="publishing-notice">{notice}</p>}
 </section>;
}
