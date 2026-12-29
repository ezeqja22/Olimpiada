import React from "react";
import {ArrowUp, ArrowDown, Plus, Trash2} from "lucide-react";
import "./OlympiadEditorial.css";
import "./Olympiads.css";

/** The stages of a competition drawn as a climb. Without edited stages it uses the guide's plain steps. */
export function Roadmap({row,sq,heading}) {
 const road=row.editorial?.roadmap?.length?row.editorial.roadmap:row.steps.map(step=>["","",step]);
 return <div className="route-wrap">{heading&&<h2>{heading}</h2>}
  <ol className="climb-steps">{road.map(([title,period,description],i)=><li key={i} style={{"--step":i}}><div>{period&&<span>{period}</span>}{title&&<strong>{title}</strong>}<span>{description}</span></div></li>)}</ol>
  <p className="climb-note">{sq?"Datat dhe kriteret konfirmohen për çdo edicion.":"Dates and selection criteria are confirmed for each edition."}</p></div>;
}
export function EditorialFacts({row,sq}) {
 const e=row.editorial||{};
 const kosovo = ["omk-kosove", "bebras-kosove"].includes(row.slug);
 return <>{e.fact&&<section><h2>{kosovo ? (sq ? "Gara në Kosovë" : "The competition in Kosovo") : (sq ? "Shqipëria në këtë garë" : "Albania in this competition")}</h2><p className="guide-fact">{e.fact}</p>{e.fact_url&&<a className="route-link" href={e.fact_url} target="_blank" rel="noreferrer">{sq?"Burimi":"Source"}</a>}</section>}{e.photo_credit&&<p className="route-note">{sq?"Foto: ":"Photo: "}{e.photo_credit}</p>}</>;
}
export function EditorialEditor({value,onChange,sq}) {
 const e=value||{}, t=(a,b)=>sq?a:b;
 const update=(key,val)=>onChange({...e,[key]:val});
 function rows(key,labels){const list=e[key]||[]; const change=(i,j,v)=>update(key,list.map((r,n)=>n===i?r.map((s,k)=>k===j?v:s):r)); const move=(i,d)=>{const next=list.map(r=>[...r]);[next[i],next[i+d]]=[next[i+d],next[i]];update(key,next);};
 return <div className="oe-builder"><h4>{key==="roadmap"?t("Skema e kualifikimit","Qualification roadmap"):t("Organizatorët","Organizers")}</h4>{list.map((r,i)=><div className="oe-editor-row" key={i}><div className="oe-row-top"><strong>{i+1}</strong><button type="button" disabled={!i} aria-label={t("Lart","Up")} onClick={()=>move(i,-1)}><ArrowUp size={16}/></button><button type="button" disabled={i===list.length-1} aria-label={t("Poshtë","Down")} onClick={()=>move(i,1)}><ArrowDown size={16}/></button><button type="button" aria-label={t("Hiq","Remove")} onClick={()=>update(key,list.filter((_,n)=>n!==i))}><Trash2 size={16}/></button></div>{labels.map((label,j)=><label key={j}>{label}<input required type={key==="organizers"&&j===1?"url":"text"} maxLength={key==="organizers"&&j===1?500:250} value={r[j]||""} onChange={event=>change(i,j,event.target.value)}/></label>)}</div>)}<button type="button" className="route-button route-button--line" disabled={list.length>=10} onClick={()=>update(key,[...list,labels.map(()=>"")])}><Plus size={16}/> {key==="roadmap"?t("Shto fazë","Add stage"):t("Shto organizator","Add organizer")}</button></div>;}
 return <section className="oe-admin"><h3>{t("Udhërrëfyesi i garës","Competition guide")}</h3>{rows("roadmap",[t("Faza","Stage"),t("Periudha","Period"),t("Përshkrimi","Description")])}{rows("organizers",[t("Organizatori","Organization"),"URL"])}<label>{t("Fakt për Shqipërinë","Fact about Albania")}<textarea rows={3} maxLength={1500} value={e.fact||""} onChange={v=>update("fact",v.target.value)}/></label>{[["fact_url",t("Burimi i faktit","Fact source")],["photo_url",t("Adresa HTTPS e fotografisë","HTTPS photo URL")],["photo_credit",t("Autori / burimi i fotografisë","Photo credit")]].map(([key,label])=><label key={key}>{label}<input type={key.endsWith("_url")?"url":"text"} maxLength={500} value={e[key]||""} onChange={v=>update(key,v.target.value)}/></label>)}{e.roadmap?.length>0&&<div className="oe-preview"><h4>{t("Pamje paraprake","Live preview")}</h4><Roadmap row={{editorial:e,steps:[]}} sq={sq}/></div>}</section>;
}
