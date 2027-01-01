"use client";
import {useEffect,useRef,useState} from "react";
import {FolderOpen,CheckCircle2,AlertCircle,ChevronDown,FileSpreadsheet} from "lucide-react";
import {scanFolder,createClientIndex,readBulkFile,markMultipleFiles,applyExisting,loadOwnedClients,loadExistingVisits,verifySession,commitPreview,clientName} from "../../lib/anthro-bulk.mjs";

import {FIELDS} from "../../lib/anthro-history.mjs";

const dateLabel=d=>d?.split("-").reverse().join("/")||"—";
const chip={
 ready:["Pronto","bg-teal-50 text-teal-800"],
 duplicate:["Già presente","bg-slate-100 text-slate-600"],
 blocked:["Da verificare","bg-amber-50 text-amber-900"],
 conflict:["Conflitto","bg-red-50 text-red-800"],
 empty:["Vuoto","bg-slate-100 text-slate-600"],
 saved:["Importato","bg-teal-100 text-teal-900"],
 unverified:["Verifica necessaria","bg-amber-50 text-amber-900"],
 failed:["Non importato","bg-red-50 text-red-800"]
};

export default function HistoryBulkImport({professionalId,supabase,loadExcel,onImported}){
 const [open,setOpen]=useState(false),[phase,setPhase]=useState("idle"),[records,setRecords]=useState([]),[selected,setSelected]=useState(new Set()),[confirmed,setConfirmed]=useState(false),[ignored,setIgnored]=useState(0),[progress,setProgress]=useState({done:0,total:0}),[results,setResults]=useState([]),[error,setError]=useState("");
 const input=useRef(null),active=useRef(true),lock=useRef(false);
 const busy=phase==="scan"||phase==="save";
 useEffect(()=>{active.current=true;return()=>{active.current=false}},[]);
 useEffect(()=>{if(phase!=="save")return;const warn=e=>{e.preventDefault();e.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn)},[phase]);
 const ready=records.filter(r=>r.status==="ready");
 const chosen=ready.filter(r=>selected.has(r.key));
 const chosenCount=chosen.reduce((n,r)=>n+r.fresh.length,0);
 const totalNew=ready.reduce((n,r)=>n+r.fresh.length,0);
 const totalDuplicates=records.reduce((n,r)=>n+(r.duplicates?.length||0),0);
 const review=records.filter(r=>["blocked","conflict","empty"].includes(r.status)).length;
 const resultMap=new Map(results.map(r=>[r.key,r]));
 const totalSaved=results.reduce((n,r)=>n+r.count,0);
 function clear(){
  if(lock.current)return;
  setRecords([]);setSelected(new Set());setConfirmed(false);setResults([]);setError("");setIgnored(0);setPhase("idle");setProgress({done:0,total:0});
 }
 async function scan(fileList){
  if(lock.current)return;
  lock.current=true;setPhase("scan");setRecords([]);setSelected(new Set());setConfirmed(false);setResults([]);setError("");setIgnored(0);
  try{
   const {candidates,ignored:skipped}=scanFolder(fileList);
   setIgnored(skipped);setProgress({done:0,total:candidates.length});
   if(!candidates.length)throw Error("Non ho trovato file Inserimento storico dati.xlsx nelle sottocartelle selezionate.");
   await verifySession(supabase,professionalId);
   const clients=await loadOwnedClients(supabase,professionalId);
   const index=createClientIndex(clients,professionalId);
   const XLSX=await loadExcel();
   const all=[];
   for(const candidate of candidates){
    if(!active.current)return;
    all.push(await readBulkFile(candidate,XLSX,index));
    if(active.current)setProgress({done:all.length,total:candidates.length});
   }
   const unique=markMultipleFiles(all);
   const existing=await loadExistingVisits(supabase,professionalId,unique.filter(r=>r.status==="pending").map(r=>r.client.id));
   if(!active.current)return;
   const preview=applyExisting(unique,existing).sort((a,b)=>a.folder.localeCompare(b.folder,"it",{sensitivity:"base"}));
   setRecords(preview);setSelected(new Set(preview.filter(r=>r.status==="ready").map(r=>r.key)));setPhase("review");
  }catch(e){if(active.current){setError(e?.message?.startsWith("Non ho trovato")||e?.message?.startsWith("Troppi storici")||e?.message?.startsWith("Gli storici")?e.message:"Non è stato possibile verificare l'archivio. Nessun dato è stato importato.");setPhase("idle");}}
  finally{lock.current=false;}
 }
 function toggle(key){
  setSelected(old=>{const next=new Set(old);if(next.has(key))next.delete(key);else next.add(key);return next;});setConfirmed(false);
 }
 function selectAll(yes){setSelected(new Set(yes?ready.map(r=>r.key):[]));setConfirmed(false);}
 async function save(){
  if(lock.current||phase!=="review"||!confirmed||!chosenCount)return;
  lock.current=true;setPhase("save");setResults([]);setError("");setProgress({done:0,total:chosen.length});
  let all=[];
  try{
   await verifySession(supabase,professionalId);
   const current=await loadOwnedClients(supabase,professionalId);
   const index=createClientIndex(current,professionalId);
   all=await commitPreview({
    records,selected,index,professionalId,
    isCancelled:()=>!active.current,
    loadExisting:async id=>(await loadExistingVisits(supabase,professionalId,[id])).get(String(id))||[],
    insert:async payload=>{const {error}=await supabase.from("tmfit_anthropometric_visits").insert(payload);if(error)throw error;},
    onProgress:next=>{if(active.current){setResults(next);setProgress({done:next.length,total:chosen.length});}}
   });
   if(active.current){setResults(all);setPhase("complete");setConfirmed(false);if(all.some(r=>r.count>0||r.status==="unverified"))onImported?.();}
  }catch{if(active.current){setError("Non è stato possibile verificare l'accesso o l'archivio. Ripeti la scansione prima di riprovare.");setPhase("complete");setConfirmed(false);}}
  finally{lock.current=false;}
 }
 return <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
  <button type="button" disabled={busy} onClick={()=>setOpen(x=>!x)} aria-expanded={open} className="flex w-full items-center gap-3 p-4 text-left disabled:cursor-default">
   <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-teal-100 text-teal-800"><FolderOpen size={22}/></span>
   <span className="min-w-0 flex-1"><span className="block text-sm font-black text-slate-950">Importa storici clienti</span><span className="mt-0.5 block text-xs font-semibold text-slate-500">Cartella CLIENTI · tutti gli Excel in un'unica operazione</span></span>
   <ChevronDown className={"shrink-0 text-slate-500 transition-transform "+(open?"rotate-180":"")} size={20}/>
  </button>
  {open&&<div className="space-y-4 border-t border-slate-100 p-4">
   <input ref={input} type="file" webkitdirectory="" directory="" multiple className="hidden" onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value="";if(files.length)void scan(files);}}/>
   <div className="flex flex-wrap items-center gap-2">
    <button type="button" disabled={busy} onClick={()=>input.current?.click()} className="inline-flex items-center gap-2 rounded-xl bg-[#07111f] px-4 py-2.5 text-sm font-black text-white disabled:opacity-40"><FolderOpen size={17}/> Seleziona cartella CLIENTI</button>
    {!!records.length&&!busy&&<button type="button" onClick={clear} className="rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-700">Azzera anteprima</button>}
   </div>
   <p className="text-xs font-semibold leading-relaxed text-slate-500">Lettura locale delle sottocartelle. I file originali non vengono caricati né modificati. Solo le visite confermate sono inviate all'archivio privato TMFIT.</p>
   {busy&&<div role="status" className="space-y-2 rounded-xl bg-slate-50 p-3"><p className="text-sm font-bold text-teal-800">{phase==="scan"?"Analisi file":"Importazione in corso"} · {progress.done}/{progress.total}</p><progress className="h-2 w-full accent-teal-600" value={progress.done} max={Math.max(1,progress.total)}/>{phase==="save"&&<p className="text-xs text-slate-600">Non chiudere questa schermata. Ogni cliente viene salvato separatamente.</p>}</div>}
   {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-800"><AlertCircle className="mr-1 inline" size={16}/>{error}</p>}
   {!!records.length&&<>
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
     {[[records.length,"File rilevati"],[totalNew,"Nuove visite"],[totalDuplicates,"Già presenti"],[review,"File da verificare"]].map(([n,label])=><div key={label} className="rounded-xl bg-slate-50 p-3"><p className="text-xl font-black text-slate-950">{n}</p><p className="text-xs font-bold text-slate-500">{label}</p></div>)}
    </div>
    {ignored>0&&<p className="text-xs text-slate-500">{ignored} altri file ignorati (non sono storici Excel).</p>}
    {phase==="review"&&<div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-black text-slate-900">Anteprima · {chosen.length} clienti selezionati</p><div className="flex gap-2"><button type="button" onClick={()=>selectAll(true)} className="text-xs font-bold text-teal-800 underline">Seleziona pronti</button><button type="button" onClick={()=>selectAll(false)} className="text-xs font-bold text-slate-600 underline">Deseleziona</button></div></div>}
    <div className="max-h-[460px] space-y-2 overflow-auto overscroll-contain pr-1">
     {records.map((r,i)=>{
      const result=resultMap.get(r.key),state=result?.status||r.status;
      const [label,style]=chip[state]||["Da verificare","bg-slate-100 text-slate-600"];
      return <div key={r.key+":"+i} className="rounded-xl border border-slate-200 p-3">
       <div className="flex min-w-0 items-start gap-3">
        {phase==="review"&&r.status==="ready"?<input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-teal-600" aria-label={"Seleziona "+clientName(r.client)} checked={selected.has(r.key)} onChange={()=>toggle(r.key)}/>:<FileSpreadsheet size={19} className="mt-0.5 shrink-0 text-slate-400"/>}
        <div className="min-w-0 flex-1"><p className="break-words text-sm font-black text-slate-950">{r.folder||r.path}</p><p className="break-words text-xs font-semibold text-slate-600">Excel: {r.patient||"—"} · TMFIT: {r.client?clientName(r.client):"Non associato"}</p><p className="mt-1 break-words text-xs text-slate-500">{result?.reason||r.reason}</p></div>
        <span className={"shrink-0 rounded-full px-2 py-1 text-[10px] font-black "+style}>{label}</span>
       </div>
       {!!r.parsed?.rows?.length&&<details className="mt-2 border-t border-slate-100 pt-2"><summary className="cursor-pointer text-xs font-bold text-slate-700">{result?result.count+" salvate":(r.fresh?.length||0)+" nuove · "+(r.duplicates?.length||0)+" già presenti · "+(r.conflicts?.length||0)+" conflitti"} — {r.parsed.rows.length} visite lette</summary>
        <div className="mt-2 max-h-64 space-y-1 overflow-auto">{r.parsed.rows.map(v=><details key={v.measurement_date} className="rounded-md bg-slate-50 p-2"><summary className={"cursor-pointer text-xs font-semibold "+(r.conflicts?.some(x=>x.measurement_date===v.measurement_date)?"text-red-800":"text-slate-700")}>{dateLabel(v.measurement_date)} · {r.conflicts?.some(x=>x.measurement_date===v.measurement_date)?"Conflitto":r.duplicates?.some(x=>x.measurement_date===v.measurement_date)?"Già presente":"Valori Excel"}</summary><dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs sm:grid-cols-3">{FIELDS.filter(([,key])=>v.measurements[key]!=null).map(([field,key])=><div key={key}><dt className="text-slate-500">{field}</dt><dd className="font-bold text-slate-900">{String(v.measurements[key]).replace(".",",")}</dd></div>)}</dl>{v.measurements.notes&&<p className="mt-2 break-words text-xs text-slate-600">Note: {v.measurements.notes}</p>}</details>)}</div>
       </details>}
       {!!r.parsed?.issues?.length&&<details className="mt-2"><summary className="cursor-pointer text-xs font-bold text-amber-800">{r.parsed.issues.length} problemi nel file</summary><div className="mt-1 max-h-28 overflow-auto text-xs text-amber-900">{r.parsed.issues.map((s,j)=><p key={j}>{s}</p>)}</div></details>}
      </div>
     })}
    </div>
    {phase==="review"&&<>
     <label className="flex items-start gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-teal-600" checked={confirmed} disabled={!chosenCount} onChange={e=>setConfirmed(e.target.checked)}/> Ho verificato i nominativi, le date e i valori e confermo l'importazione di sole visite nuove per i clienti selezionati.</label>
     <button type="button" disabled={!confirmed||!chosenCount} onClick={save} className="w-full rounded-xl bg-teal-300 p-3 text-sm font-black text-slate-950 disabled:opacity-40">Importa {chosenCount} visite · {chosen.length} clienti</button>
    </>}
    {phase==="complete"&&<div role="status" className="rounded-xl bg-teal-50 p-3 text-sm font-bold text-teal-900"><CheckCircle2 size={17} className="mr-1 inline"/>{totalSaved} visite importate e verificate · {results.filter(r=>r.status==="saved").length} clienti. {results.filter(r=>["conflict","failed"].includes(r.status)).length} file non salvati. {results.filter(r=>r.status==="unverified").length>0&&<span className="text-amber-900">{results.filter(r=>r.status==="unverified").length} file salvati ma da verificare. </span>} Scansiona di nuovo per eventuali nuovi tentativi: i dati già presenti saranno esclusi.</div>}
   </>}
  </div>}
 </section>;
}
