'use client'
import {useState as state,useEffect as effect,useLayoutEffect,useRef} from 'react'
import {createPortal} from 'react-dom'
import {draft,nextFree,parseRows,conflict} from './original/quick'
import {exactClient,suggestClients,normalizeName} from '../../lib/agenda-client-match.mjs'
import {localToday,durations} from '../../lib/integrated-agenda.mjs'
import AgendaChat from './original/AgendaChat'
import {ChevronLeft,ChevronRight,Plus,UserRound,Search,X,RefreshCw,Download,Check,Trash2,CalendarDays,ShieldCheck,Upload} from 'lucide-react'
import './original-agenda.css'
const cats=['Prima visita','Controllo','Personal training','Personale'],colors=['#007765','#446ccd','#be691d','#9262b8']
const pad=i=>String(i).padStart(2,'0'),iso=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-'),add=(d,i)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+i,12),parse=s=>new Date(s+'T12:00'),week=d=>add(d,-((d.getDay()+6)%7)),arr=n=>Array.from({length:n},(_,i)=>i),fmt=(d,f)=>d.toLocaleDateString('it-IT',f),month=d=>fmt(d,{month:'long',year:'numeric'}),day=d=>fmt(d,{weekday:'short',day:'numeric',month:'short'}),mins=t=>+t.slice(0,2)*60 + +t.slice(3),time=m=>pad(Math.floor(m/60))+':'+pad(m%60)
function Logo(){return <strong className="doctor-name">Dott. Trobbiani Matteo</strong>}
function Agenda({token,logout}){
const [data,D]=state({items:[],rev:0}),[date,G]=state(()=>parse(localToday())),[view,W]=state(()=>typeof window!=="undefined"&&innerWidth>760?'Settimana':'Giorno'),[modal,M]=state(null),[q,Q]=state(''),[hidden,H]=state([]),[err,E]=state(''),[busy,B]=state(false),[now,N]=state(new Date()),scroll=useRef(null)
const [duration,T]=state(30),[clients,setClients]=state([]),[directoryState,setDirectoryState]=state('loading'),[loaded,setLoaded]=state(false),[backupRows,setBackupRows]=state(null),[backupPlan,setBackupPlan]=state(null),[confirmed,setConfirmed]=state(false),[notice,setNotice]=state('')
const lock=useRef(false),fileInput=useRef(null),live=useRef(true)
function toItem(row){return {...row,tmfitClientId:row.clientId}}
async function api(body){
 const res=await fetch('/api/agenda?view=coach',{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store'})
 let result;try{result=await res.json()}catch{throw Error('Agenda non disponibile. Riprova.')}
 if(!res.ok)throw Error(result.error||'Agenda non disponibile.')
 return result
}
async function reload(){
 const payload=await api()
 if(!live.current)return
 D(old=>({items:payload.appointments.map(toItem),rev:old.rev+1}));setClients(payload.clients);setDirectoryState('ready');setLoaded(true)
}
effect(()=>{live.current=true;void sync();return()=>{live.current=false}},[token])
async function writeChanges(next){
 const before=new Map(items.map(row=>[row.id,row])),after=new Map(next.map(row=>[row.id,row]))
 const removed=items.filter(row=>!after.has(row.id)),added=next.filter(row=>!before.has(row.id)),changed=next.filter(row=>before.has(row.id)&&JSON.stringify(row)!==JSON.stringify(before.get(row.id)))
 if(removed.length===1&&!added.length&&!changed.length){const row=removed[0];await api({action:'delete',id:row.id,version:row.version})}
 else if(!removed.length&&changed.length===1&&!added.length){const row=changed[0];await api({action:'save',row:{...row,clientId:row.tmfitClientId??null}})}
 else if(!removed.length&&!changed.length&&added.length===1){const row=added[0];await api({action:'save',row:{...row,clientId:row.tmfitClientId??null}})}
 else if(!removed.length&&!changed.length&&added.length>1){await api({action:'import',rows:added})}
 else if(removed.length||added.length||changed.length)throw Error('Operazione non valida. Riprova.')
 await reload()
}
async function importBackup(file){
 if(!file||lock.current)return
 lock.current=true;B(true);E('');setConfirmed(false);setBackupPlan(null)
 try{if(file.size>1500000)throw Error('Backup troppo grande.');const rows=JSON.parse(await file.text());const r=await api({action:'preview',rows});setBackupRows(rows);setBackupPlan(r.plan);M('backup')}
 catch(e){E(e.message)}finally{lock.current=false;B(false)}
}
async function confirmBackup(){
 if(!confirmed||lock.current||!backupPlan||backupPlan.some(r=>['conflict','invalid'].includes(r.status)))return
 lock.current=true;B(true);E('')
 try{const r=await api({action:'import',rows:backupRows});await reload();setNotice(r.saved+' appuntamenti importati · '+r.duplicates+' già presenti.');M(null)}
 catch(e){E(e.message)}finally{lock.current=false;B(false)}
}
const dialogOpen = Boolean(modal)
effect(() => {
  if (!dialogOpen) return
  const viewport = window.visualViewport
  const root = document.documentElement
  let frame
  let settled
  function revealField() {
    const field = document.activeElement
    const box = field?.closest('.box')
    if (!box || !field.matches('input:not([type=date]), textarea') || window.innerWidth > 760) return
    const top = Math.max(box.getBoundingClientRect().top, viewport?.offsetTop ?? 0)
    const bounds = field.getBoundingClientRect()
    const distance = bounds.top - top - 32
    if (Math.abs(distance) > 2) box.scrollTop += distance
  }
  function queueReveal() {
    cancelAnimationFrame(frame)
    clearTimeout(settled)
    frame = requestAnimationFrame(revealField)
    settled = setTimeout(revealField, 350)
  }
  document.addEventListener('focusin', queueReveal)
  function updateViewport() {
    root.style.setProperty('--dialog-height', (viewport?.height ?? window.innerHeight) + 'px')
    root.style.setProperty('--dialog-top', (viewport?.offsetTop ?? 0) + 'px')
    queueReveal()
  }
  updateViewport()
  root.classList.add('dialog-open')
  viewport?.addEventListener('resize', updateViewport)
  viewport?.addEventListener('scroll', updateViewport)
  window.addEventListener('resize', updateViewport)
  return () => {
    cancelAnimationFrame(frame)
    clearTimeout(settled)
    document.removeEventListener('focusin', queueReveal)
    root.classList.remove('dialog-open')
    viewport?.removeEventListener('resize', updateViewport)
    viewport?.removeEventListener('scroll', updateViewport)
    window.removeEventListener('resize', updateViewport)
    root.style.removeProperty('--dialog-height')
    root.style.removeProperty('--dialog-top')
  }
}, [dialogOpen])
const swipe=useRef(null)
const sheet=useRef(null)
const direction=useRef(0)
function resetSwipe(){
  swipe.current=null
  if(sheet.current)sheet.current.style.transform=''
}
function startSwipe(e){
  resetSwipe()
  if(e.touches.length!==1||view==='Mese')return
  swipe.current=[e.touches[0].clientX,e.touches[0].clientY]
}
function moveSwipe(e){
  if(!swipe.current||e.touches.length!==1)return resetSwipe()
  const dx=e.touches[0].clientX-swipe.current[0]
  const dy=e.touches[0].clientY-swipe.current[1]
  if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx))return resetSwipe()
  if(Math.abs(dx)>10&&Math.abs(dx)>2*Math.abs(dy)&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    sheet.current.style.transform='translateX('+Math.max(-90,Math.min(90,dx*0.55))+'px)'
  }
}
function endSwipe(e){
  if(!swipe.current)return
  const dx=e.changedTouches[0].clientX-swipe.current[0]
  const dy=e.changedTouches[0].clientY-swipe.current[1]
  resetSwipe()
  if(Math.abs(dx)>65&&Math.abs(dx)>2*Math.abs(dy)){
    direction.current=dx<0?1:-1
    G(add(date,direction.current*7))
  }
}
useLayoutEffect(()=>{
  const sign=direction.current
  direction.current=0
  if(!sign||!sheet.current?.animate||matchMedia('(prefers-reduced-motion: reduce)').matches)return
  const animation=sheet.current.animate([{transform:'translateX('+sign*48+'%)'},{transform:'translateX(0)'}],{duration:280,easing:'cubic-bezier(.2,.72,.24,1)'})
  return ()=>animation.cancel()
},[date])
async function storeChatRows(rows){
 if(lock.current)throw Error('Attendi il completamento.')
 const next=[...items]
 for(const row of rows){if(conflict(next,row))throw Error('Orario già occupato.');next.push(row)}
 lock.current=true;B(true)
 try{await writeChanges(next);G(parse(rows[0].date));H([])}finally{lock.current=false;B(false)}
}
const gridStart=7*60, gridEnd=21*60
const gridPosition=minutes=>'calc(var(--hour-height) * '+((minutes-gridStart)/60)+')'
const {items,rev}=data,today=iso(now),sel=iso(date),first=new Date(date.getFullYear(),date.getMonth(),1),days=arr(view==='Giorno'?1:view==='Mese'?42:7).map(i=>add(view==='Giorno'?date:week(view==='Mese'?first:date),i))
const events=items.filter(x=>!hidden.includes(x.cat)).sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start))
const on=d=>events.filter(x=>x.date===iso(d))
async function sync(){
 if(lock.current)return
 lock.current=true;B(true)
 try{await reload();E('')}catch(e){setDirectoryState('error');E(e.message||'Aggiornamento non riuscito. Riprova.')}finally{lock.current=false;B(false)}
}
effect(()=>{let t=setInterval(()=>N(new Date()),30000);return()=>clearInterval(t)},[])
effect(()=>{if(modal||busy)return
const refresh=()=>{if(!document.hidden)sync()}
window.addEventListener('focus',refresh);let t=setInterval(refresh,60000)
return()=>{clearInterval(t);window.removeEventListener('focus',refresh)}},[modal,busy,rev])
effect(()=>{if(scroll.current)scroll.current.scrollTop=0},[view,sel])
effect(()=>{function key(e){if(e.key==='Escape'&&!busy){if(modal)M(null);else logout?.()}}window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[busy,modal,logout])
function open(x){if(x?.id)T(mins(x.end)-mins(x.start));E('');Q('');M(x)}
function create(d=date,h){if(!loaded||busy)return;const date=iso(d);open(draft(date,h==null?(nextFree(items,date)??540):h*60))}
function change(patch){E('');M({...modal,...patch})}
function jump(n,monthly=false){G(monthly||view==='Mese'?new Date(date.getFullYear(),date.getMonth()+n,1):add(date,n*(view==='Giorno'?1:7)))}
function choose(d){G(d);if(view==='Mese')W('Giorno')}
async function save(next,again=false){
if(lock.current)return;lock.current=true;B(true);E('')
try{await writeChanges(next);if(modal==='bulk')H(hidden.filter(i=>i!==1));if(modal?.date){G(parse(modal.date));H(hidden.filter(i=>i!==modal.cat))}if(again){const m=nextFree(next,modal.date,mins(modal.end));if(m!==null){T(Math.min(duration,1439-m));M({...draft(modal.date,m,modal.cat),end:time(Math.min(m+duration,1439))});return}}M(null)}
catch(e){E('Salvataggio non riuscito. '+e.message)}finally{lock.current=false;B(false)}
}
const edit=modal?.id,existing=edit&&items.some(x=>x.id===edit),rest=items.filter(x=>x.id!==edit),overlap=edit&&rest.find(x=>x.date===modal.date&&x.start<modal.end&&modal.start<x.end)
const batch=modal==='bulk'?parseRows(q,sel,items):null
const slots=edit?arr(48).map(i=>i*30).filter(m=>m+duration<=1439&&!conflict(rest,{date:modal.date,start:time(m),end:time(m+duration)})).sort((a,b)=>Math.abs(a-(modal.start?mins(modal.start):540))-Math.abs(b-(modal.start?mins(modal.start):540))).slice(0,4).sort((a,b)=>a-b):[]
const nav=mini=><div className="row">{[-1,1].map(n=><button key={n} aria-label={n<0?'Indietro':'Avanti'} onClick={()=>jump(n,mini)}>{n<0?<ChevronLeft/>:<ChevronRight/>}</button>)}</div>
const miniCal=<div className="mini"><div className="row between"><b>{month(date)}</b>{nav(true)}</div><div className="dates">{'LMMGVSD'.split('').map((l,i)=><small key={i}>{l}</small>)}{arr(42).map(i=>{let d=add(week(first),i);return <button key={i} className={iso(d)===sel?'active':iso(d)===today?'today':d.getMonth()!==date.getMonth()?'muted':''} onClick={()=>choose(d)}>{d.getDate()}{on(d).length>0&&<i/>}</button>})}</div></div>
function filters(){return <div className="filters"><h3>Calendari</h3>{cats.map((c,i)=><button key={c} onClick={()=>H(hidden.includes(i)?hidden.filter(x=>x!==i):[...hidden,i])}><span style={{background:hidden.includes(i)?'white':colors[i],borderColor:colors[i]}}>{!hidden.includes(i)&&<Check size={14}/>}</span>{c}</button>)}</div>}
function backup(){if(!confirm('Scaricare una copia in chiaro degli appuntamenti su questo dispositivo?'))return
const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(items.map(({id,date,start,end,cat,title,tmfitClientId})=>({id,date,start,end,cat,title,tmfitClientId})),null,2)],{type:'application/json'}));a.download='Agenda-Trobbiani-'+today+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)}
const actions=<><button title="Aggiorna" onClick={sync}><RefreshCw/></button><button title="Esporta dati" onClick={backup}><Download/></button><button title="Importa backup" onClick={()=>fileInput.current?.click()}><Upload/></button></>
return <><input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={e=>{const f=e.target.files?.[0];e.target.value='';void importBackup(f)}}/><header><Logo/><span className="brand">Agenda</span><div className="row right"><button onClick={()=>open('search')} aria-label="Cerca"><Search/></button><div className="row desktop">{actions}</div><button className="avatar" aria-label="Profilo e impostazioni" onClick={()=>open('options')}>MT</button><button className="agenda-exit" disabled={busy} onClick={logout} aria-label="Chiudi agenda" title="Chiudi agenda"><X/></button></div></header>
<div className="workspace"><aside>{miniCal}{filters()}<footer><ShieldCheck/> Agenda privata</footer></aside>
<main className="calendar">{!loaded&&busy&&<div role="status" className="bridge-note">Caricamento agenda…</div>}{notice&&<div role="status" className="bridge-note">{notice}<button onClick={()=>setNotice('')}>Chiudi</button></div>}<div className="toolbar row"><div className="toolbar-heading"><h2 onClick={()=>open('dates')}>{month(date)}</h2><div className="tabs row">{['Giorno','Settimana','Mese'].map(x=><button key={x} aria-label={x} title={x} aria-pressed={view===x} className={view===x?'picked':''} onClick={()=>W(x)}>{x}</button>)}</div></div>{nav(false)}<button className="outline" onClick={()=>G(parse(localToday()))}>Oggi</button>
<button className="dictate assistant-launch" title="Apri assistente personale" aria-label="Apri assistente personale" onClick={()=>open("chat")}><img src="/agenda-assistant-tm.png" alt=""/></button><button className="primary" disabled={!loaded||busy} onClick={()=>create()}><Plus/>Nuovo<span className="long"> appuntamento</span></button></div>
<div className="agenda-window" onTouchStart={startSwipe} onTouchMove={moveSwipe} onTouchEnd={endSwipe} onTouchCancel={resetSwipe}><div className="agenda-sheet" ref={sheet}>
{!modal&&err&&<p role="alert">{err}</p>}
{view==='Giorno'&&<div className="strip">{arr(7).map(i=>{let d=add(week(date),i);return <button key={i} className={iso(d)===sel?'active':''} onClick={()=>G(d)}>{day(d).slice(0,3)}<b>{d.getDate()}</b>{on(d).length>0&&<i/>}</button>})}</div>}
{view==='Giorno'&&<section className="daycaption">
<div className="row between"><b>{day(date)} · {on(date).length}</b><button onClick={()=>open('bulk')}>Incolla elenco</button></div>
{hidden.length>0&&<button onClick={()=>H([])}>Mostra tutti i calendari</button>}
</section>}
{view!=='Mese'&&days.flatMap(d=>on(d).filter(x=>mins(x.end)<=gridStart||mins(x.start)>=gridEnd).map(x=><button className="outside" key={x.id} onClick={()=>open(x)}>Fuori fascia · {day(d)} · {x.start} · {x.title}</button>))}
{view==='Mese'?<div className="month">{['Lun','Mar','Mer','Gio','Ven','Sab','Dom'].map(l=><b key={l}>{l}</b>)}{days.map(d=><button key={iso(d)} className={iso(d)===today?'today':d.getMonth()!==date.getMonth()?'muted':''} onClick={()=>choose(d)}>{d.getDate()}{on(d).slice(0,3).map(x=><div key={x.id} style={{color:colors[x.cat]}}>{x.start} {x.title}</div>)}{on(d).length>3&&'+'+(on(d).length-3)}</button>)}</div>:
<div className={view==='Giorno'?'grid daily-grid':'grid'} ref={scroll} style={{'--n':days.length}}><div className="heads"><small>Ore</small>{days.map(d=><button key={iso(d)} onClick={()=>{G(d);W('Giorno')}} className={iso(d)===today?'today':iso(d)===sel?'selected':''}>{fmt(d,{weekday:days.length===1?'long':'short'})}<b>{d.getDate()}</b></button>)}</div>
<div className="columns"><div>{arr(15).map(i=><small key={i}>{pad(i+7)}:00</small>)}</div>
{days.map(d=><div key={iso(d)} className={'col '+(iso(d)===today?'tint':'')}>{arr(view==='Giorno'?28:14).map(i=>{
const hour=7+(view==='Giorno'?i/2:i)
return <button key={i} title={day(d)+' '+time(hour*60)} onClick={()=>create(d,hour)}/>
})}
{on(d).filter(x=>mins(x.start)<gridEnd&&mins(x.end)>gridStart).map(x=><button key={x.id} className={"event"+(mins(x.end)-mins(x.start)<=30?" event-short":"")} title={x.title+" · "+x.start+"–"+x.end} style={{top:gridPosition(Math.max(gridStart,mins(x.start))),height:'calc(var(--hour-height) * '+((Math.min(gridEnd,mins(x.end))-Math.max(gridStart,mins(x.start)))/60)+' - 1px)',color:colors[x.cat],background:colors[x.cat]+'19'}} onClick={()=>open(x)}><b>{x.title}</b> <span>{x.start} – {x.end}</span>{view==='Giorno'?<small> · {mins(x.end)-mins(x.start)} min</small>:<div>{x.place}</div>}</button>)}
{iso(d)===today&&now.getHours()>=7&&now.getHours()<21&&<div className="now" style={{top:gridPosition(now.getHours()*60+now.getMinutes())}}/>}</div>)}</div></div>}</div></div></main></div>
{modal&&<div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)M(null)}}><div role="dialog" aria-modal="true" className="box"><button className="close" disabled={busy} onClick={()=>M(null)}><X/></button>
{modal==='chat'?<AgendaChat items={items} storeRows={storeChatRows}/>:modal==='backup'?<section><h2>Importa backup</h2><p>{backupPlan?.filter(x=>x.status==='ready').length||0} nuovi · {backupPlan?.filter(x=>x.status==='duplicate').length||0} già presenti</p>{backupPlan?.map((x,i)=><p key={i}><b>{x.row?.title||'Riga non valida'}</b><br/>{x.row?.date} · {x.row?.start}–{x.row?.end}<br/>{x.status==='ready'?'Da importare':x.status==='duplicate'?'Già presente':x.reason}</p>)}<label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Confermo il backup</label><button className="primary" disabled={busy||!confirmed||!backupPlan?.some(x=>x.status==='ready')||backupPlan.some(x=>['conflict','invalid'].includes(x.status))} onClick={confirmBackup}>Importa appuntamenti</button></section>:modal==='options'?<><h2>Matteo</h2>{filters()}<div className="row">{actions}</div></>:modal==='dates'?miniCal:modal==='search'?<><h2>Cerca in agenda</h2><input autoFocus={window.matchMedia("(min-width: 761px)").matches} placeholder="Nome, luogo o nota" value={q} onChange={e=>Q(e.target.value)}/>{items.filter(x=>[x.title,x.place,x.notes,cats[x.cat]].join(' ').toLowerCase().includes(q.toLowerCase())).sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start)).map(x=><button key={x.id} className="result" onClick={()=>open(x)}><b>{x.title}</b>{day(parse(x.date))} {x.date.slice(0,4)} · {x.start}</button>)}<p className="empty">Nessun appuntamento</p></>:
modal==='bulk'?<div className="bulk"><h2>Incolla elenco</h2><p>{day(date)} · Controlli di 30 minuti</p>
<label>Un appuntamento per riga<textarea autoFocus={window.matchMedia("(min-width: 761px)").matches} value={q} onChange={e=>{Q(e.target.value);E('')}} placeholder={'09:00 Mario Rossi\n09:30 Anna Bianchi'} rows={5}/></label>
{batch.errors.map(x=><p key={x} role="alert">{x}</p>)}
{batch.rows.map(x=><div key={x.start} className="preview"><b>{x.start}</b> {x.title}</div>)}
<button className="primary" disabled={busy||!batch.rows.length||!!batch.errors.length} onClick={()=>save([...items,...batch.rows])}>{busy?'Salvataggio…':'Salva controlli ('+batch.rows.length+')'}</button></div>:
<form className="entry" key={edit} onSubmit={e=>{
e.preventDefault()
if(modal.start&&mins(modal.start)+duration>1439)return E('La durata supera la fine della giornata.')
if(!modal.title.trim()||!modal.date||!modal.start)return E('Completa nome e orario.')
if(mins(modal.end)-mins(modal.start)<15)return E('Scegli un orario entro le 23:44.')
if(overlap)return E('Orario occupato da '+overlap.title+' ('+overlap.start+' – '+overlap.end+').')
const matched=modal.cat!==3?(clients.find(c=>String(c.id)===String(modal.tmfitClientId)&&normalizeName(c.name)===normalizeName(modal.title))||exactClient(clients,modal.title)):null
save([...rest,{...modal,title:matched?.name||modal.title.trim(),tmfitClientId:modal.cat===3?null:matched?.id||null}],e.nativeEvent.submitter?.value==='again')
}}>
<h2>{existing?'Modifica appuntamento':'Nuovo appuntamento'}</h2>
<div className="patient-picker"><label className="patient-name">Nome e cognome<input autoFocus={window.matchMedia("(min-width: 761px)").matches} autoComplete="off" autoCapitalize="words" enterKeyHint="done" placeholder="Cerca cliente o scrivi nome" maxLength={100} required value={modal.title} onChange={e=>change({title:e.target.value,tmfitClientId:null})}/></label>
{modal.cat!==3&&(modal.tmfitClientId?<div className="client-linked"><Check size={16}/> Cliente TMFIT riconosciuto</div>:directoryState==='ready'?<div className="client-suggestions">{suggestClients(clients,modal.title).map(c=><button type="button" key={c.id} onClick={()=>change({title:c.name,tmfitClientId:c.id})}><UserRound size={17}/><span>{c.name}</span><Check size={16}/></button>)}{normalizeName(modal.title).length>=2&&!suggestClients(clients,modal.title).length&&<small>Nessun cliente corrispondente. Puoi salvare un nuovo nominativo.</small>}</div>:directoryState==='error'?<div className="client-linked">Elenco non disponibile. <button type="button" onClick={()=>sync()}>Riprova</button></div>:<small className="client-linked">Caricamento clienti…</small>)}</div>

<div className="row meta"><label className="datepick"><CalendarDays/>{day(parse(modal.date))}<input type="date" aria-label="Cambia giorno" value={modal.date} onChange={e=>{if(e.target.value)change({date:e.target.value})}}/></label>
{!existing&&<button type="button" onClick={()=>{Q('');E('');M('bulk');G(parse(modal.date))}}>Incolla elenco</button>}</div>

<div className="pair"><label>Tipo<select value={modal.cat} onChange={e=>{const cat=+e.target.value,n=durations[cat];T(n);change({cat,end:time(Math.min(1439,mins(modal.start)+n)),...(cat===3?{tmfitClientId:null}:{})})}}>{cats.map((c,i)=><option key={i} value={i}>{c}</option>)}</select></label>
<label>Orario<input type="time" required value={modal.start} onChange={e=>{const start=e.target.value;change({start,end:start?time(Math.min(1439,mins(start)+duration)):''})}}/></label></div>
<div className="quicktimes">{slots.map(m=><button type="button" key={m} className={modal.start===time(m)?'active':''} onClick={()=>change({start:time(m),end:time(Math.min(1439,m+duration))})}>{time(m)}</button>)}</div>
<details><summary>Durata · {duration} min</summary><input type="number" aria-label="Durata in minuti" min="15" max="1439" required value={duration||''} onChange={e=>{let n=+e.target.value;T(n);if(modal.start)change({end:time(Math.min(1439,mins(modal.start)+n))})}}/></details>
<div className="row buttons">{existing?<button type="button" disabled={busy} onClick={()=>confirm('Eliminare questo appuntamento?')&&save(rest)}><Trash2/>Elimina</button>:<button className="outline" type="submit" value="again" disabled={busy}>Salva e continua</button>}<button type="submit" className="primary" disabled={busy}>{busy?'Salvataggio…':'Salva'}</button></div></form>}
{err&&<p role="alert">{err}</p>}</div></div>}</>
}

export default function IntegratedAgenda({token,onBack}){
 const [mounted,setMounted]=state(false)
 effect(()=>{setMounted(true);const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=old}},[])
 effect(()=>{if(!mounted)return;const portal=document.querySelector('.tmfit-agenda-original');const siblings=[...document.body.children].filter(x=>x!==portal&&x.tagName!=='SCRIPT'&&x.tagName!=='STYLE');const previous=siblings.map(x=>[x,x.inert]);for(const x of siblings)x.inert=true;return()=>{for(const [x,old] of previous)x.inert=old}},[mounted])
 return mounted?createPortal(<div className="tmfit-agenda-original" role="dialog" aria-modal="true" aria-label="Agenda TMFIT"><Agenda token={token} logout={onBack}/></div>,document.body):null
}
