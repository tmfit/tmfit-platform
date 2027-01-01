"use client";
import {useEffect,useMemo,useState} from "react";
import {Activity,CalendarDays,BookOpen,ChevronDown,ChevronRight,RefreshCw,Search} from "lucide-react";
import {readPersonalAgenda} from "../../lib/integrated-agenda.mjs";
const card="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm";
const fmt=(n)=>Number(n).toLocaleString("it-IT",{maximumFractionDigits:2});
const dateLabel=(value)=>new Date(value+"T12:00:00").toLocaleDateString("it-IT",{day:"2-digit",month:"short",year:"numeric"});
const dateShort=(value)=>new Date(value+"T12:00:00").toLocaleDateString("it-IT",{day:"2-digit",month:"short"});
const categories=["Prima visita","Controllo","Personal training"];
const articles=[
 {id:"diario",category:"Allenamento",title:"Il diario di allenamento",intro:"Come leggere i propri progressi.",body:"Registra carico e ripetizioni al termine di ogni serie. Confronta le sedute dello stesso esercizio e della stessa variante, tenendo conto anche delle ripetizioni e della tecnica. Un grafico dei carichi è utile per osservare la tendenza, non per giudicare da solo la qualità di ogni allenamento."},
 {id:"programma",category:"Allenamento",title:"Seguire una programmazione",intro:"Perché il contesto della seduta conta.",body:"La scheda non è soltanto un elenco di esercizi: serie, ripetizioni, recuperi e modalità sono parte della programmazione. Se un esercizio non è disponibile o non riesci a eseguirlo, annotalo e chiedi al coach una variante."},
 {id:"organizzazione",category:"Nutrizione",title:"Organizzare la settimana",intro:"Piccole abitudini pratiche.",body:"Consulta il tuo piano assegnato prima di organizzare la spesa. Prepara una lista, verifica quello che hai già in casa e pianifica i pasti compatibilmente con i tuoi impegni. Per eventuali variazioni del piano, confrontati con il professionista."}
];
function usePreview(token,mode){
 const [result,setResult]=useState(null),[error,setError]=useState(false),[busy,setBusy]=useState(true),[refresh,setRefresh]=useState(0);
 useEffect(()=>{if(!token||!mode)return;let cancelled=false,running=false;const load=async()=>{if(running||cancelled)return;running=true;try{const response=await fetch(mode==="agenda"?"/api/agenda?view=client":"/api/client-preview?mode="+mode,{headers:{Authorization:"Bearer "+token},cache:"no-store"});if(!response.ok)throw Error();const payload=await response.json();if(!cancelled){setResult(payload);setError(false);}}catch{if(!cancelled)setError(true);}finally{running=false;if(!cancelled)setBusy(false);}};setBusy(true);void load();const visible=()=>{if(!document.hidden)void load();};const interval=setInterval(visible,60000);document.addEventListener("visibilitychange",visible);return()=>{cancelled=true;clearInterval(interval);document.removeEventListener("visibilitychange",visible);};},[token,mode,refresh]);
 return {result,error,busy,reload:()=>setRefresh(n=>n+1)};
}
function Status({busy,error,reload}){return <>{busy&&<p role="status" className="text-sm font-semibold text-slate-500">Aggiornamento dati…</p>}{error&&<div role="alert" className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">Dati non disponibili. <button onClick={reload} className="font-bold underline">Riprova</button></div>}</>;}
function chartScale(points) {
 const values=points.map(point=>point.load),min=Math.min(...values),max=Math.max(...values);
 const padding=Math.max((max-min)*.18,max*.035,.5);
 const rawStep=Math.max((max-min+2*padding)/3,.25),power=10**Math.floor(Math.log10(rawStep));
 const step=([1,2,2.5,5,10].find(n=>n*power>=rawStep)||10)*power;
 const lo=Math.max(0,Math.floor((min-padding)/step)*step),hi=Math.max(lo+step,Math.ceil((max+padding)/step)*step);
 const ticks=[];for(let v=lo;v<=hi+step*.001&&ticks.length<10;v+=step)ticks.push(Number(v.toFixed(5)));
 return {lo,hi,ticks};
}
function LoadChart({points,activeDate,onSelect}) {
 if(!points.length)return null;
 const first=points[0],last=points[points.length-1],active=points.find(p=>p.date===activeDate)||last;
 const {lo,hi,ticks}=chartScale(points);
 const start=Date.parse(first.date),end=Date.parse(last.date),left=42,right=305,top=13,bottom=151;
 const x=p=>start===end?(left+right)/2:left+(Date.parse(p.date)-start)/(end-start)*(right-left);
 const y=v=>bottom-(v-lo)/(hi-lo)*(bottom-top);
 const line=points.map((p,i)=>(i?"L":"M")+x(p)+" "+y(p.load)).join(" ");
 const area=line+" L"+x(last)+" "+bottom+" L"+x(first)+" "+bottom+" Z";
 const middle=points.length>3?points[Math.floor((points.length-1)/2)]:null;
 const middleX=middle?x(middle):0;
 return <svg viewBox="0 0 320 178" className="block h-auto w-full max-w-full" role="group" aria-label="Grafico interattivo del carico massimo giornaliero in chilogrammi">
   <defs><linearGradient id="tmfit-progress-area" x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox"><stop offset="0%" stopColor="#5eead4" stopOpacity=".25"/><stop offset="100%" stopColor="#5eead4" stopOpacity=".012"/></linearGradient></defs>
   {ticks.map(v=><g key={v}><line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke="#344153" strokeWidth="1" strokeDasharray="3 5"/><text x="34" y={y(v)+4} textAnchor="end" fill="#94a3b8" fontSize="11">{fmt(v)}</text></g>)}
   {points.length>1&&<><path d={area} fill="url(#tmfit-progress-area)"/><path d={line} fill="none" stroke="#5eead4" strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round"/></>}
   <line x1={x(active)} x2={x(active)} y1={y(active.load)} y2={bottom} stroke="#5eead4" strokeOpacity=".35" strokeDasharray="3 4"/>
   {points.map(p=><g key={p.date}><circle cx={x(p)} cy={y(p.load)} r={p.date===active.date?8:3.2} fill={p.date===active.date?"#5eead4":"#0b1727"} stroke="#5eead4" strokeWidth="1.5"/>{p.date===active.date&&<circle cx={x(p)} cy={y(p.load)} r="3" fill="#07111f"/>}<circle cx={x(p)} cy={y(p.load)} r="14" fill="transparent" role="button" tabIndex={0} aria-label={dateShort(p.date)+": "+fmt(p.load)+" kg, "+p.reps+" ripetizioni"} onClick={()=>onSelect(p.date)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onSelect(p.date);}}}/></g>)}
   <text x={left} y="170" fontSize="11" fill="#94a3b8">{dateShort(first.date)}</text>
   {middle&&middleX-left>65&&right-middleX>65&&<text x={middleX} textAnchor="middle" y="170" fontSize="11" fill="#94a3b8">{dateShort(middle.date)}</text>}
   {points.length>1&&<text x={right} y="170" textAnchor="end" fontSize="11" fill="#94a3b8">{dateShort(last.date)}</text>}
 </svg>;
}
function Progress({token,demoAllowed=false}){
 const [demoMode,setDemoMode]=useState(Boolean(demoAllowed));
 const demo=demoAllowed&&demoMode;
 const real=usePreview(token,demo?null:"progress");
 const simulation=usePreview(token,demo?"progress-demo":null);
 const {result,error,busy,reload}=demo?simulation:real;
 const [period,setPeriod]=useState(30),[exercise,setExercise]=useState(demoAllowed?"Panca inclinata MP 20°":""),[activeDate,setActiveDate]=useState("");
 const switchMode=(value)=>{setDemoMode(value);setExercise(value?"Panca inclinata MP 20°":"");setActiveDate("");};
 const start=new Date(Date.now()-period*86400000).toISOString().slice(0,10);
 const groups=useMemo(()=>(result?.exercises||[]).map(g=>({...g,points:g.points.filter(p=>p.date>=start&&Number.isFinite(p.load)&&p.load>0)})).filter(g=>g.points.length),[result,start]);
 const selected=groups.find(g=>g.name===exercise)||groups.find(g=>g.points.length>1)||groups[0];
 const points=selected?.points||[],first=points[0],last=points[points.length-1],active=points.find(p=>p.date===activeDate)||last;
 const change=first&&last?last.load-first.load:0,percent=first?.load?change/first.load*100:0;
 const signed=(n)=>(n>0?"+":"")+fmt(Number(n.toFixed(1)));
 return <div className="space-y-3">
 <div className="flex items-center justify-between gap-2 px-1"><h2 className="text-2xl font-black tracking-tight text-slate-950">Progressi</h2>{demoAllowed&&<label className="relative min-w-0"><span className="sr-only">Fonte dei dati</span><select aria-label="Fonte dei dati" value={demo?"demo":"real"} onChange={e=>switchMode(e.target.value==="demo")} className="max-w-[155px] appearance-none rounded-xl border border-slate-200 bg-white py-2 pl-3 pr-7 text-xs font-bold text-slate-600"><option value="demo">Dati di prova</option><option value="real">Dati reali</option></select><ChevronDown size={14} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-500"/></label>}</div>
 <section className="rounded-3xl bg-[#07111f] p-4 text-white shadow-sm sm:p-5">
 <label className="relative block"><span className="sr-only">Scegli esercizio</span><select aria-label="Scegli esercizio" value={selected?.name||""} disabled={!groups.length} onChange={e=>{setExercise(e.target.value);setActiveDate("");}} className="block min-h-12 w-full min-w-0 appearance-none truncate rounded-2xl border border-white/10 bg-[#151f2d] py-3 pl-3 pr-10 text-base font-black text-white"><option value="" disabled>{busy?"Caricamento esercizi…":"Nessun esercizio nel periodo"}</option>{groups.map(g=><option key={g.name} value={g.name}>{g.name}</option>)}</select><ChevronDown size={19} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-teal-300"/></label>
 <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-white/5 p-1">{[[30,"30 g"],[90,"90 g"],[180,"180 g"]].map(([n,label])=><button type="button" key={n} aria-pressed={period===n} onClick={()=>{setPeriod(n);setActiveDate("");}} className={"min-h-10 rounded-lg px-1 py-2 text-sm font-bold "+(period===n?"bg-teal-300 text-slate-950":"text-slate-300")}>{label}</button>)}</div>
 {active?<><div className="mt-6 flex items-end justify-between gap-2">
 <div className="min-w-0"><p className="text-xs font-bold text-slate-300">{active.date===last.date?"Ultimo carico":"Carico selezionato"}</p><p className="mt-1 whitespace-nowrap text-4xl font-black tracking-tight tabular-nums">{fmt(active.load)} <span className="text-xl font-bold text-slate-300">kg</span></p><p className="mt-1 text-xs font-semibold text-slate-400">{dateShort(active.date)} · {active.reps} rip.</p></div>
 {points.length>1?<div className={"shrink-0 rounded-2xl px-3 py-2 text-right "+(change>0?"bg-teal-300/10 text-teal-300":"bg-white/10 text-slate-300")}><p className="text-lg font-black tabular-nums">{signed(percent)}%</p><p className="text-[11px] font-semibold">{signed(change)} kg nel periodo</p></div>:<p className="text-xs font-semibold text-slate-400">1 rilevazione</p>}
 </div><div className="mt-4"><LoadChart points={points} activeDate={active.date} onSelect={setActiveDate}/></div><p className="mt-2 text-[11px] font-medium text-slate-400">Carico massimo per giorno · Le ripetizioni possono variare.</p></>:!busy?<p className="py-8 text-center text-sm text-slate-300">Nessun carico registrato nel periodo.</p>:<p role="status" className="py-8 text-center text-sm text-slate-300">Aggiornamento dati…</p>}
 {error&&<div role="alert" className="mt-3 rounded-xl bg-white/10 p-3 text-xs text-slate-200">Aggiornamento non riuscito. <button type="button" onClick={reload} className="font-bold text-teal-300 underline">Riprova</button></div>}
 </section>
 {demo&&<p className="px-1 text-center text-[11px] font-semibold text-slate-500">Dati di prova · Separati dal diario reale</p>}
 </div>;
}
function usePersonalAgenda(db,token,online){
 const [result,setResult]=useState(null),[error,setError]=useState(false),[busy,setBusy]=useState(true),[refresh,setRefresh]=useState(0);
 useEffect(()=>{
  let cancelled=false,running=false;
  setResult(null);setError(false);
  if(!db||!token||!online){setBusy(false);return;}
  const load=async()=>{if(cancelled||running)return;running=true;setBusy(true);try{const data=await readPersonalAgenda(db);if(!cancelled){setResult(data);setError(false);}}catch{if(!cancelled){setResult(null);setError(true);}}finally{running=false;if(!cancelled)setBusy(false);}};
  void load();const visible=()=>{if(!document.hidden)void load();};const timer=setInterval(visible,30000);document.addEventListener("visibilitychange",visible);window.addEventListener("focus",visible);
  return()=>{cancelled=true;clearInterval(timer);document.removeEventListener("visibilitychange",visible);window.removeEventListener("focus",visible);};
 },[db,token,online,refresh]);
 return {result,error,busy,reload:()=>setRefresh(n=>n+1)};
}
function Agenda({token,db,online=true,home,onOpen,onReauthenticate}){
 const {result,error,busy,reload}=usePersonalAgenda(db,token,online);
 const now=new Date(),parts=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now).filter(p=>p.type!=="literal").map(p=>[p.type,p.value])),date=parts.year+"-"+parts.month+"-"+parts.day,clock=parts.hour+":"+parts.minute;
 const sorted=[...(result?.appointments||[])].sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
 const future=sorted.filter(item=>item.date>date||(item.date===date&&item.end>clock));
 const row=item=><div key={item.id} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-teal-100 text-teal-800"><CalendarDays size={21}/></span><div className="min-w-0 flex-1"><p className="font-black">{categories[item.cat]||"Appuntamento"}</p><p className="mt-1 text-xs font-semibold text-slate-600">{dateLabel(item.date)} · {item.start}–{item.end}</p></div></div>;
 if(home)return <button type="button" onClick={onOpen} className={card+" flex w-full items-center gap-3 text-left"}><CalendarDays className="shrink-0 text-teal-700" size={23}/><span className="min-w-0 flex-1"><span className="block text-sm font-black">Prossimo appuntamento</span><span className="block text-xs text-slate-600">{future[0]?dateLabel(future[0].date)+" · "+future[0].start:busy?"Aggiornamento…":error?"Apri l’agenda per riprovare":"Nessun appuntamento assegnato"}</span></span><ChevronRight className="shrink-0 text-slate-500" size={18}/></button>;
 return <div className="space-y-4"><section className="rounded-3xl bg-[#07111f] p-5 text-white"><CalendarDays size={25} className="text-teal-300"/><h2 className="mt-3 text-2xl font-black">Agenda</h2><p className="mt-1 text-sm text-slate-300">Appuntamenti assegnati dal tuo professionista</p></section>{!online?<div role="status" className={card}>Collegati a Internet per visualizzare gli appuntamenti.</div>:!token?<div className={card}>Accedi per visualizzare la tua agenda. <button onClick={onReauthenticate} className="font-bold underline">Accedi</button></div>:<Status {...{busy,error,reload}}/>}<section className={card}><div className="mb-3 flex items-center justify-between gap-2"><h3 className="text-lg font-black">Prossimi appuntamenti</h3><button type="button" disabled={!online||!token||busy} onClick={reload} className="flex items-center gap-1 rounded-xl bg-slate-50 p-2 text-xs font-bold text-slate-700" aria-label="Aggiorna agenda"><RefreshCw size={16}/></button></div><div className="space-y-2">{future.map(row)}{result&&!future.length&&!busy&&!error&&<p className="text-sm text-slate-500">Nessun appuntamento in programma.</p>}</div></section></div>;
}
function Library(){
 const [category,setCategory]=useState("Tutti"),[search,setSearch]=useState("");
 const visible=articles.filter(a=>(category==="Tutti"||a.category===category)&&[a.title,a.intro,a.body].join(" ").toLowerCase().includes(search.toLowerCase()));
 return <div className="space-y-4"><section className="rounded-3xl bg-[#07111f] p-5 text-white"><BookOpen size={25} className="text-teal-300"/><h2 className="mt-3 text-2xl font-black">Biblioteca TMFIT</h2><p className="mt-1 text-sm text-slate-300">Anteprima della rubrica educativa</p></section><section className={card}><label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2"><Search size={17} className="shrink-0 text-slate-500"/><input aria-label="Cerca contenuti" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Cerca contenuti" className="min-w-0 flex-1 bg-transparent p-1 text-sm"/></label><div className="mt-3 flex flex-wrap gap-2">{["Tutti","Allenamento","Nutrizione"].map(c=><button type="button" key={c} aria-pressed={category===c} onClick={()=>setCategory(c)} className={"rounded-xl px-3 py-2 text-xs font-black "+(category===c?"bg-[#07111f] text-white":"bg-slate-100 text-slate-600")}>{c}</button>)}</div></section>{visible.map(a=><details key={a.id} className={card}><summary className="cursor-pointer"><span className="text-[11px] font-black uppercase tracking-wider text-teal-700">{a.category}</span><span className="mt-1 block text-lg font-black">{a.title}</span><span className="mt-1 block text-sm text-slate-500">{a.intro}</span></summary><p className="mt-3 border-t border-slate-100 pt-3 text-sm leading-6 text-slate-700">{a.body}</p></details>)}{!visible.length&&<p className="text-center text-sm text-slate-500">Nessun contenuto trovato.</p>}</div>;
}
export default function ClientPreview(props){if(props.mode==="progress")return <Progress {...props}/>;if(props.mode==="agenda"||props.mode==="agenda-home")return <Agenda {...props} home={props.mode==="agenda-home"}/>;return <Library/>;}
