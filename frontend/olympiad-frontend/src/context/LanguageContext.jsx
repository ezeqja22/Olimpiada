import React,{createContext,useContext,useEffect,useMemo,useState} from "react";
import axios from "axios";
const API=process.env.REACT_APP_API_URL||"http://127.0.0.1:8000";
const Context=createContext(null);
const TEXT={
 sq:{weekly:"Problema e Javës", partner:"Partner zyrtar", login:"Hyr", subjects:"Lëndët", profile:"Profili im", family:"Prindër & Raporte", settings:"Cilësimet", admin:"Paneli Admin", logout:"Dil", signup:"Regjistrohu"},
 en:{weekly:"Problem of the Week", partner:"Official partner", login:"Log in", subjects:"Subjects", profile:"My Profile", family:"Parents & Reports", settings:"Settings", admin:"Admin Panel", logout:"Log out", signup:"Sign up"},
};
export function LanguageProvider({children}){
 const [lang,setLang]=useState(()=>localStorage.getItem("olimpiada_language")==="en"?"en":"sq");
 useEffect(()=>{localStorage.setItem("olimpiada_language",lang);document.documentElement.lang=lang;},[lang]);
 useEffect(()=>{
   const token=localStorage.getItem("token");if(!token)return;
   axios.get(API+"/experience/language",{headers:{Authorization:"Bearer "+token}})
    .then(r=>{if(["sq","en"].includes(r.data.language))setLang(r.data.language);}).catch(()=>{});
 },[]);
 const chooseLanguage=(next)=>{
   setLang(next);
   const token=localStorage.getItem("token");if(!token)return;
   axios.put(API+"/experience/language",{language:next},
      {headers:{Authorization:"Bearer "+token}}).catch(()=>{});
 };
 const value=useMemo(()=>({lang,setLang:chooseLanguage,t:(key)=>TEXT[lang][key]||key}),[lang]);
 return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useLanguage(){const ctx=useContext(Context);if(!ctx)throw Error("LanguageProvider missing");return ctx;}
export function LanguageSwitch(){const {lang,setLang}=useLanguage();return <div className="language-switch" aria-label="Language / Gjuha">
 <button aria-pressed={lang==="sq"} onClick={()=>setLang("sq")} type="button">Shqip</button>
 <button aria-pressed={lang==="en"} onClick={()=>setLang("en")} type="button">English</button>
 </div>;}
