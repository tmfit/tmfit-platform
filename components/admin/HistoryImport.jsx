"use client";
import {useEffect,useRef,useState} from "react";
import {FileSpreadsheet,CheckCircle2,AlertCircle,ChevronDown} from "lucide-react";
import AnthroVisitStudio from "./AnthroVisitStudio";

const FIELDS=[
 ["Peso","weight_kg"],["Petto","chest_cm"],["Spalle","shoulders_cm"],["Braccio","right_arm_cm"],
 ["Addome","abdomen_cm"],["Fianco","hips_cm"],["Coscia","right_thigh_cm"],
 ["Sottoscapolare","subscapular_mm"],["Ascellare","axillary_mm"],["Pettorale","chest_fold_mm"],
 ["Tricipitale","triceps_mm"],["Fianco Plica","suprailiac_mm"],["Addome Plica","abdominal_fold_mm"],["Coscia Plica","thigh_fold_mm"],
 ["Somma Pliche","source_sum_mm"],["Densità","source_density"],["%BF","source_bf_pct"],["%FFM","source_ffm_pct"],["BMI","source_bmi"]
];
const clean=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
const blank=v=>v==null||(typeof v==="string"&&!v.trim());
function number(v){if(blank(v))return null;if(typeof v==="string"&&!/^\s*\d+(?:[.,]\d+)?\s*$/.test(v))return NaN;return typeof v==="number"?v:typeof v==="string"?Number(v.trim().replace(",",".")):NaN;}
function dateKey(v,XLSX,mode1904){
 let y,m,d;if(v instanceof Date){y=v.getUTCFullYear();m=v.getUTCMonth()+1;d=v.getUTCDate();}
 else if(typeof v==="number"){const z=XLSX.SSF.parse_date_code(v,{date1904:mode1904});if(!z)return null;({y,m,d}=z);}
 else {const s=String(v??"").trim();let a=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);if(a){[,y,m,d]=a.map(Number)}else{a=s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);if(!a)return null;[,d,m,y]=a.map(Number)}}
 const dt=new Date(Date.UTC(y,m-1,d));if(dt.getUTCFullYear()!==y||dt.getUTCMonth()+1!==m||dt.getUTCDate()!==d||y<1900||y>2100)return null;
 return dt.toISOString().slice(0,10);
}
export function parseAnthroWorkbook(XLSX,wb){
 const name=wb.SheetNames.find(x=>clean(x)==="anagrafica"),db=wb.SheetNames.find(x=>clean(x)==="database");
 if(!name||!db)throw Error("Sono necessari i fogli ANAGRAFICA e DATABASE.");
 const a=XLSX.utils.sheet_to_json(wb.Sheets[name],{header:1,defval:null,raw:true});
 const val=label=>a.find(r=>clean(r[0])===clean(label))?.[1]??null;
 const patient=String(val("Nome e Cognome")??"").trim(),sex=String(val("Sesso")??"").trim(),age=number(val("Età")),height=number(val("Altezza (cm)"));
 const rows=XLSX.utils.sheet_to_json(wb.Sheets[db],{header:1,defval:null,raw:true,blankrows:true});
 if(rows.length>5001)throw Error("Il file supera il limite di 5.000 righe.");
 const header=rows[0]?.map(clean)||[];
 for(const k of ["Data",...FIELDS.slice(0,14).map(f=>f[0]),"Note"])if(!header.includes(clean(k)))throw Error("Colonna mancante: "+k);
 const idx=k=>header.indexOf(clean(k));const read=(r,k)=>r[idx(k)]??null;
 const output=[],issues=[],seen=new Set(),date1904=Boolean(wb.Workbook?.WBProps?.date1904);
 for(let i=1;i<rows.length;i++){
  const r=rows[i]||[],raw=FIELDS.slice(0,14).map(([k])=>read(r,k)),note=read(r,"Note");
  if(blank(read(r,"Data"))&&raw.every(blank)&&blank(note))continue;
  const date=dateKey(read(r,"Data"),XLSX,date1904);
  if(!date){issues.push("Riga "+(i+1)+": data non valida.");continue;}
  if(seen.has(date)){issues.push("Riga "+(i+1)+": visita duplicata ("+date+").");continue;}seen.add(date);
  if(raw.every(blank)){issues.push("Riga "+(i+1)+": nessuna misurazione.");continue;}
  const values={};let bad=false;
  for(let j=0;j<FIELDS.length;j++){
    const [label,key]=FIELDS[j],v=number(read(r,label));
    if(v===null)continue;
    if(!Number.isFinite(v)||v<0||(j<14&&v===0)||(["source_bf_pct","source_ffm_pct"].includes(key)&&v>100)){
     if(j<14){issues.push("Riga "+(i+1)+": valore non valido per "+label+".");bad=true}
     continue;
    }
    values[key]=v;
  }
  if(bad)continue;
  if(sex)values.source_sex=sex;
  if(Number.isFinite(age)&&age!==null&&age>0)values.source_workbook_age=age;
  if(Number.isFinite(height)&&height!==null&&height>0)values.source_height_cm=height;
  if(!blank(note)){if(String(note).length>4000){issues.push("Riga "+(i+1)+": note troppo lunghe.");continue;}values.notes=String(note);}
  output.push({measurement_date:date,measurements:values});
 }
 return {patient,rows:output.sort((a,b)=>a.measurement_date.localeCompare(b.measurement_date)),issues};
}
const same=(a,b)=>JSON.stringify(Object.entries(a||{}).sort(([x],[y])=>x.localeCompare(y)))===JSON.stringify(Object.entries(b||{}).sort(([x],[y])=>x.localeCompare(y)));
const fmtDate=d=>d?.split("-").reverse().join("/")||"—";
async function storeHandle(key,handle){
 if(!handle)return;
 const db=await new Promise((ok,fail)=>{const r=indexedDB.open("tmfit-anthro-local",1);r.onupgradeneeded=()=>r.result.createObjectStore("handles");r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
 try{await new Promise((ok,fail)=>{const t=db.transaction("handles","readwrite");t.objectStore("handles").put(handle,key);t.oncomplete=ok;t.onerror=()=>fail(t.error);t.onabort=()=>fail(t.error);});}finally{db.close();}
}
export default function HistoryImport({client,professionalId,supabase,loadExcel}){
 const [parsed,setParsed]=useState(null),[fileName,setFileName]=useState(""),[existing,setExisting]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[confirmed,setConfirmed]=useState(false),[message,setMessage]=useState(""),[handle,setHandle]=useState(null);
 const input=useRef(null),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;void refresh();return()=>{mounted.current=false}},[]);
 async function refresh(){try{const all=[];for(let from=0;;from+=500){const {data,error}=await supabase.from("tmfit_anthropometric_visits").select("measurement_date,measurements").eq("client_id",client.id).eq("professional_id",professionalId).order("measurement_date").range(from,from+499);if(error)throw error;all.push(...(data||[]));if((data||[]).length<500)break;}if(mounted.current)setExisting(all);}catch{if(mounted.current){setExisting(null);setError("Archivio non disponibile. Nessun dato verrà salvato.");}}}
 const clientName=[client.first_name,client.last_name].filter(Boolean).join(" ");
 const reverseName=[client.last_name,client.first_name].filter(Boolean).join(" ");
 const nameMatch=!!parsed?.patient&&(clean(parsed.patient)===clean(clientName)||clean(parsed.patient)===clean(reverseName));
 const old=new Map((existing||[]).map(r=>[r.measurement_date,r.measurements]));
 const fresh=(parsed?.rows||[]).filter(r=>!old.has(r.measurement_date));
 const conflicts=(parsed?.rows||[]).filter(r=>old.has(r.measurement_date)&&!same(old.get(r.measurement_date),r.measurements));
 const duplicates=(parsed?.rows||[]).length-fresh.length-conflicts.length;
 async function read(file,h=null){
  setError("");setMessage("");setParsed(null);setConfirmed(false);setHandle(null);
  if(!file)return;
  setFileName(file.name);setBusy(true);
  try{
   if(!/\.xlsx$/i.test(file.name)||file.size>10*1024*1024)throw Error("Seleziona un file .xlsx inferiore a 10 MB.");
   const XLSX=await loadExcel(),wb=XLSX.read(await file.arrayBuffer(),{type:"array",cellDates:false});
   const result=parseAnthroWorkbook(XLSX,wb);if(mounted.current){setParsed(result);setHandle(h);}
  }catch(e){if(mounted.current)setError(e.message||"Impossibile leggere il file.");}finally{if(mounted.current)setBusy(false);}
 }
 async function pick(){if(!window.showOpenFilePicker){input.current?.click();return;}try{const [h]=await window.showOpenFilePicker({multiple:false,types:[{description:"Storico Excel",accept:{"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":[".xlsx"]}}]});if(h)await read(await h.getFile(),h);}catch(e){if(e.name!=="AbortError")setError("Impossibile aprire il file. Usa la selezione alternativa.");}}
 async function save(){
  if(!confirmed||busy||!nameMatch||existing===null||parsed.issues.length||conflicts.length||!fresh.length)return;
  setBusy(true);setError("");setMessage("");
  try{
   const payload=fresh.map(r=>({...r,client_id:client.id,professional_id:professionalId}));
   const {error}=await supabase.from("tmfit_anthropometric_visits").insert(payload);
   if(error)throw error;
   if(handle){try{await storeHandle(professionalId+":"+client.id,handle);setMessage("Storico importato. File locale collegato (nessuna scrittura).");}catch{setMessage("Storico importato. Il collegamento locale non è riuscito: il file originale resta invariato.");}}
   else setMessage("Storico importato. Il file originale resta invariato.");
   setConfirmed(false);await refresh();
  }catch(e){setError(e.code==="23505"?"Una visita è già presente. Nessun dato sovrascritto; ricarica l'archivio.":"Importazione non riuscita. Nessun dato è stato sovrascritto.");await refresh();}finally{if(mounted.current)setBusy(false);}
 }
 return <div className="space-y-4">
  <AnthroVisitStudio client={client} professionalId={professionalId} supabase={supabase} existing={existing} refresh={refresh} archiveError={error}/>
  <details className="rounded-3xl border border-slate-200 bg-white shadow-sm">
  <summary className="flex cursor-pointer list-none items-center gap-3 p-5">
   <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-teal-100 text-teal-800"><FileSpreadsheet size={22}/></span>
   <div className="min-w-0 flex-1"><h2 className="text-lg font-black text-slate-950">Importa storico dati Excel</h2><p className="mt-1 text-sm font-semibold text-slate-500">{existing===null?"Archivio da verificare":existing.length+" visite in archivio"}</p></div>
   <ChevronDown size={20} className="shrink-0 text-slate-500"/>
  </summary>
  <section className="space-y-4 border-t border-slate-100 p-5">
  <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={pick} className="rounded-2xl bg-[#07111f] px-4 py-3 text-sm font-black text-white disabled:opacity-50">Seleziona file Excel</button><button type="button" disabled={busy} onClick={()=>input.current?.click()} className="rounded-2xl border border-slate-200 px-4 py-3 text-sm font-bold text-slate-700">Selezione alternativa</button><input ref={input} type="file" accept=".xlsx" className="hidden" onChange={e=>{const f=e.target.files?.[0];e.target.value="";void read(f)}}/></div>
  {fileName&&<p className="break-all text-xs font-semibold text-slate-500">{fileName}</p>}
  {busy&&<p role="status" className="text-sm font-bold text-teal-700">Elaborazione…</p>}
  {error&&<div role="alert" className="rounded-2xl bg-red-50 p-3 text-sm font-bold text-red-800"><AlertCircle className="mr-2 inline" size={16}/>{error}</div>}
  {message&&<div role="status" className="rounded-2xl bg-teal-50 p-3 text-sm font-bold text-teal-900"><CheckCircle2 className="mr-2 inline" size={16}/>{message}</div>}
  {parsed&&<div className="space-y-3">
    <div className={"rounded-2xl p-3 text-sm font-bold "+(nameMatch?"bg-teal-50 text-teal-900":"bg-amber-50 text-amber-900")}>Anagrafica Excel: {parsed.patient||"non compilata"} · {nameMatch?"Corrisponde al cliente":"Non corrisponde: importazione bloccata"}</div>
    <div className="grid grid-cols-3 gap-2">{[[fresh.length,"Nuove"],[duplicates,"Già presenti"],[conflicts.length,"Conflitti"]].map(([n,label])=><div key={label} className="rounded-2xl bg-slate-50 p-3"><p className="text-lg font-black">{n}</p><p className="text-xs font-bold text-slate-500">{label}</p></div>)}</div>
    {parsed.issues.length>0&&<div className="max-h-40 overflow-auto rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">{parsed.issues.map((v,i)=><p key={i}>{v}</p>)}</div>}
    {conflicts.length>0&&<p className="text-sm font-bold text-red-800">Dati differenti nelle visite del {conflicts.map(r=>fmtDate(r.measurement_date)).join(", ")}. Nessuna sovrascrittura automatica.</p>}
    <div className="max-h-80 overflow-auto rounded-2xl border border-slate-200"><table className="w-full text-left text-xs"><thead className="sticky top-0 bg-slate-100"><tr><th className="p-3">Data</th>{FIELDS.map(([label,key],i)=><th key={key} className="whitespace-nowrap p-3">{label}{i===0?" (kg)":i<7?" (cm)":i<15?" (mm)":""}</th>)}<th className="p-3">Note</th></tr></thead><tbody>{parsed.rows.map(r=><tr key={r.measurement_date} className="border-t border-slate-100"><td className="p-3 font-bold">{fmtDate(r.measurement_date)}</td>{FIELDS.map(([,key])=><td key={key} className="whitespace-nowrap p-3">{r.measurements[key]??"—"}</td>)}<td className="min-w-[140px] p-3">{r.measurements.notes??"—"}</td></tr>)}</tbody></table>{!parsed.rows.length&&<p className="p-3 text-sm text-slate-500">Nessuna visita nel file.</p>}</div>
    <label className="flex items-start gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={confirmed} disabled={!nameMatch||!fresh.length||existing===null||!!parsed.issues.length||!!conflicts.length||busy} onChange={e=>setConfirmed(e.target.checked)} className="mt-1"/> Confermo l'associazione al cliente e l'importazione delle sole nuove visite.</label>
    <button type="button" onClick={save} disabled={!confirmed||busy||!nameMatch||!fresh.length||existing===null||!!parsed.issues.length||!!conflicts.length} className="w-full rounded-2xl bg-teal-300 p-3 text-sm font-black text-slate-950 disabled:opacity-40">Importa {fresh.length} visite</button>
    <p className="text-xs text-slate-500">Solo Admin. I dati non saranno pubblicati nell'app cliente. Il file Excel locale non viene modificato durante l'importazione.</p>
  </div>}
 </section></details></div>;
}
