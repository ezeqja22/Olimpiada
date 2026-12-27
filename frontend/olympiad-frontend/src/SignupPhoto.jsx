import React,{useEffect,useState} from "react";
import {validSignupPhoto} from "./signupPhoto";
import {useLanguage} from "./context/LanguageContext";

export default function SignupPhoto({file,onChange,disabled}) {
  const {lang}=useLanguage(),sq=lang==="sq",t=(a,b)=>sq?a:b;
  const [url,setUrl]=useState(""),[error,setError]=useState("");
  useEffect(()=>{
    if(!file){setUrl("");return;}
    const preview=URL.createObjectURL(file);setUrl(preview);
    return ()=>URL.revokeObjectURL(preview);
  },[file]);
  return <div className="signup-picture">
    <div className="signup-picture-avatar" aria-hidden="true">{url?<img src={url} alt=""/>:<span>{t("Foto","Photo")}</span>}</div>
    <div><label className="route-field">{t("Foto profili (opsionale)","Profile photo (optional)")}
      <input disabled={disabled} type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{
        const f=e.target.files?.[0];e.target.value="";
        if(!f)return;
        if(!validSignupPhoto(f)){setError(t("Zgjidh JPEG, PNG ose WebP deri në 5 MB.","Choose a JPEG, PNG or WebP up to 5 MB."));return;}
        setError("");onChange(f);
      }}/>
      </label>
      {file&&<><small className="route-note signup-note">{file.name}</small><button type="button" className="route-text-button" disabled={disabled} onClick={()=>onChange(null)}>{t("Hiqe foton","Remove photo")}</button></>}
      <small className="route-note signup-note">{t("Fotoja e profilit mund të shihet nga anëtarët. Ngarkohet vetëm pasi të verifikosh emailin.","Your profile photo may be visible to other members. It is uploaded only after email verification.")}</small>
      {error&&<p role="alert" className="route-error">{error}</p>}
    </div>
  </div>;
}
