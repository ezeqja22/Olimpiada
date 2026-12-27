import React, {useState} from "react";
import axios from "axios";
import {API, authHeaders} from "./catalogue";
import {useLanguage} from "./context/LanguageContext";

export const emptyEducation = {account_kind:"student",student_school:"",student_grade:"",student_city:""};
export function educationPayload(form) {
  const student = form.account_kind === "student";
  return {account_kind:form.account_kind || null,
    student_school:student ? form.student_school?.trim() || null : null,
    student_grade:student && form.student_grade ? Number(form.student_grade) : null,
    student_city:student ? form.student_city?.trim() || null : null};
}

export function EducationFields({values,onChange,disabled=false,lockedKind=false}) {
  const {lang}=useLanguage(), sq=lang==="sq";
  const t=(a,b)=>sq?a:b;
  const field=(name)=>({value:values[name]??"",disabled,onChange:e=>onChange({...values,[name]:e.target.value})});
  return <fieldset className="account-education">
    <legend>{t("Rreth teje","About you")}</legend>
    <label className="route-field">{t("Po regjistrohem si","I am joining as")}
      <select {...field("account_kind")} disabled={disabled||lockedKind}>
        <option value="student">{t("Nxënës/e","Student")}</option>
        <option value="parent">{t("Prind","Parent")}</option>
        <option value="teacher">{t("Mësues/e","Teacher")}</option>
        <option value="other">{t("Tjetër","Other")}</option>
      </select>
    </label>
    {values.account_kind==="student"&&<>
      <label className="route-field">{t("Shkolla","School")}<input autoComplete="organization" maxLength={160} placeholder={t("Emri i shkollës","School name")} {...field("student_school")}/></label>
      <div className="education-pair">
        <label className="route-field">{t("Klasa","Grade")}<select {...field("student_grade")}><option value="">{t("Zgjidh klasën","Choose a grade")}</option>{Array.from({length:12},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select></label>
        <label className="route-field">{t("Qyteti","City")}<input autoComplete="address-level2" maxLength={100} placeholder={t("Qyteti","City")} {...field("student_city")}/></label>
      </div>
      <small className="route-note">{t("Fushat shkollore janë jo të detyrueshme dhe nuk shfaqen në profilin publik.","School information is optional and is not displayed on your public profile.")}</small>
    </>}
  </fieldset>;
}

export function EducationProfile({user,onSaved}) {
  const {lang}=useLanguage(), sq=lang==="sq", t=(a,b)=>sq?a:b;
  const [values,setValues]=useState({...emptyEducation,...Object.fromEntries(Object.keys(emptyEducation).map(key=>[key,user[key]??emptyEducation[key]]))});
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState("");
  const save=async e=>{
    e.preventDefault();if(busy)return;setBusy(true);setError("");setNotice("");
    try {
      const {data}=await axios.put(API+"/auth/user/education",educationPayload(values),{headers:authHeaders()});
      onSaved(data);setNotice(t("Të dhënat u ruajtën.","Details saved."));
    } catch {setError(t("Të dhënat nuk u ruajtën. Provo përsëri.","Could not save the details. Please retry."));}
    finally {setBusy(false);}
  };
  return <details className="private-education"><summary>{t("Të dhënat e mia shkollore","My education details")}</summary>
    <form className="route-form" onSubmit={save}>
      <EducationFields values={values} onChange={setValues} disabled={busy}/>
      {notice&&<p role="status">{notice}</p>}
      {error&&<p role="alert" className="route-error">{error}</p>}
      <button className="route-button" type="submit" disabled={busy}>{t("Ruaj të dhënat","Save details")}</button>
    </form>
  </details>;
}
