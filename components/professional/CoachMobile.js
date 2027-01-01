"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, ArrowLeft, Bell, Check, ChevronRight, ClipboardCheck, Dumbbell, LogOut, RefreshCw, X } from "lucide-react";

const styles = "rounded-2xl border border-slate-200 bg-white";
const name = (client) => [client?.first_name, client?.last_name].filter(Boolean).join(" ") || "Cliente TMFIT";
const date = (value) => value ? new Date(value).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short", timeZone:"Europe/Rome" }) : "—";
const dayLabel = (value) => value ? new Date(value).toLocaleDateString("it-IT",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"Europe/Rome"}) : "Data non disponibile";
const LINKED_READ_CUTOFF = Date.parse("2026-12-27T16:36:31.832Z");
const time = (item) => item.completed_at || item.created_at || item.session_date;
const notes = (item) => item.client_notes || item.notes || "";
const done = (item) => item.status === "completed" || Boolean(item.completed_at);

async function paged(query) {
  const rows = [];
  for (let from = 0; ; from += 200) {
    const { data, error } = await query().range(from, from + 199);
    if (error) throw error;
    rows.push(...(data || []));
    if ((data || []).length < 200) return rows;
  }
}

async function fetchLinked(database, sessionId) {
  const {data} = await database.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error("Accesso richiesto");
  const url = "/api/coach-workouts/matteo" + (sessionId ? "?session=" + encodeURIComponent(sessionId) : "");
  const res = await fetch(url,{headers:{Authorization:"Bearer "+token},cache:"no-store"});
  if(!res.ok) throw new Error("Accesso o aggiornamento non disponibile");
  return res.json();
}
export default function CoachMobile({ database, session, userProfile, onLogout, onFull, onPushActivation, linked=false, desktop=false, onBack, initialSessionId="", onSessionOpened }) {
  const userId = session.user.id;
  const readKey = "tmfit_prof_read_activity_" + userId;
  const [clients, setClients] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [reads, setReads] = useState([]);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(20);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [logs, setLogs] = useState([]);
  const [detail, setDetail] = useState("idle");
  const [push, setPush] = useState("");
  const [pushBusy, setPushBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    try {
      const current = JSON.parse(localStorage.getItem(readKey) || "[]");
      if (Array.isArray(current)) setReads(current);
    } catch {}
  }, [readKey]);

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    let refreshTimer;
    async function load() {
      if (inFlight || cancelled) return;
      inFlight = true;
      try {
        if (linked) {
          const result = await fetchLinked(database);
          if (!cancelled) {
            setClients(result.clients || []);
            setSessions((result.sessions || []).filter(done).sort((a,b) => new Date(time(b)) - new Date(time(a))));
            setError("");
          }
          return;
        }
        const owners = await paged(() => database.from("clients").select("id,first_name,last_name,professional_id")
          .eq("professional_id", userId).order("id"));
        const results = [];
        for (let i = 0; i < owners.length; i += 50) {
          const ids = owners.slice(i, i + 50).map((client) => client.id);
          results.push(...await paged(() => database.from("workout_sessions").select("*,workout_days(title)")
            .in("client_id", ids).or("status.eq.completed,completed_at.not.is.null")
            .order("created_at", { ascending: false }).order("id", { ascending: false })));
        }
        if (cancelled) return;
        setClients(owners);
        setSessions(results.filter(done).sort((a,b) => new Date(time(b)) - new Date(time(a))));
        setError("");
      } catch {
        if (!cancelled) setError("Non riesco ad aggiornare le attività. Riprova.");
      } finally {
        inFlight = false;
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    const interval = setInterval(load, 60000);
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onVisible);
    const channel = linked ? null : database.channel("tmfit-mobile-coach-" + userId)
      .on("postgres_changes", { event: "*", schema: "public", table: "workout_sessions" }, (event) => {
        if (document.visibilityState === "visible" && done(event.new || {})) {
          clearTimeout(refreshTimer);
          refreshTimer = setTimeout(load, 750);
        }
      }).subscribe();
    return () => { cancelled = true; clearInterval(interval); clearTimeout(refreshTimer); document.removeEventListener("visibilitychange", onVisible); if (channel) database.removeChannel(channel); };
  }, [database, userId, refresh, linked]);

  const byClient = useMemo(() => new Map(clients.map((client) => [String(client.id), client])), [clients]);
  const readSet = useMemo(() => new Set(reads), [reads]);
  const isRead = (item) => readSet.has("session:" + item.id) || ((linked || desktop) && Date.parse(item.updated_at || item.completed_at || item.created_at) <= LINKED_READ_CUTOFF);
  const unread = sessions.filter((item) => !isRead(item)).length;
  const visible = sessions.filter((item) =>
    (!search || name(byClient.get(String(item.client_id))).toLowerCase().includes(search.toLowerCase())) &&
    (filter !== "notes" || notes(item)) &&
    (filter !== "unread" || !isRead(item)));
  const grouped = new Map();
  visible.slice(0,limit).forEach(item => {
    const day = dayLabel(time(item));
    if(!grouped.has(day)) grouped.set(day, []);
    grouped.get(day).push(item);
  });
  function openReport(item) {
    setLogs([]); setDetail("loading"); setSelected(item);
  }
  const selectedId = selected?.id;
  const selectedOwner = selected && byClient.has(String(selected.client_id)) ? selected.client_id : null;
  useEffect(() => {
    if (loading || !sessions.length) return;
    const url = new URL(window.location.href);
    const id = String(initialSessionId || url.searchParams.get("coach_session") || "");
    if (!id) return;
    const item = sessions.find((row) => String(row.id) === id);
    if (item) {
      openReport(item);
      if (initialSessionId) onSessionOpened?.();
      url.searchParams.delete("coach_session");
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  }, [loading, sessions, initialSessionId]);

  useEffect(() => {
    if (!selectedId || !selectedOwner) return;
    let cancelled = false;
    setLogs([]);
    setDetail("loading");
    const id = selectedOwner;
    (linked ? fetchLinked(database, selectedId).then(result => result.logs || []) : paged(() => database.from("workout_set_logs")
      .select("*,workout_exercises(exercise_name,sort_order,workout_blocks(sort_order)),workout_exercise_sets(workout_exercise_id,workout_exercises(exercise_name,sort_order,workout_blocks(sort_order))),workout_sessions!inner(client_id)")
      .eq("session_id", selectedId).eq("workout_sessions.client_id", id).order("id")))
      .then((rows) => { if (!cancelled) { setLogs(rows); setDetail("ready"); } })
      .catch(() => { if (!cancelled) setDetail("error"); });
    return () => { cancelled = true; };
  }, [selectedId, database, selectedOwner, linked]);

  function markRead(...items) {
    setReads((old) => {
      const next = [...new Set([...old, ...items.map(item => "session:" + item.id)])];
      try { localStorage.setItem(readKey, JSON.stringify(next)); } catch {}
      return next;
    });
  }

  const [deviceEnabled,setDeviceEnabled]=useState(false);
  async function coachDeviceRequest(action,endpoint) {
    const {data}=await database.auth.getSession();
    const token=data?.session?.access_token;
    if(!token)throw new Error("auth");
    const result=await fetch("/api/coach-workouts/activate",{method:"POST",
      headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
      body:JSON.stringify({action,endpoint}),cache:"no-store"});
    const payload=await result.json().catch(()=>({}));
    if(!result.ok)throw new Error(payload.error||"unavailable");
    return payload;
  }
  useEffect(()=>{
    if(!linked||typeof navigator==="undefined"||!navigator.serviceWorker)return;
    let cancelled=false;
    (async()=>{
      try{
        const reg=await navigator.serviceWorker.getRegistration();
        const sub=await reg?.pushManager?.getSubscription();
        if(!sub)return;
        const result=await coachDeviceRequest("status",sub.endpoint);
        if(!cancelled)setDeviceEnabled(Boolean(result.enabled));
      }catch{}
    })();
    return()=>{cancelled=true;};
  },[linked,database,session.user.id]);

  async function enable() {
    if (pushBusy) return;
    if(linked && window.location.origin!=="https://app.tmfit.it"){
      setPush("Per attivare le notifiche su iPhone usa app.tmfit.it dopo la pubblicazione, non l’anteprima.");
      return;
    }
    setPushBusy(true);
    setPush("Attivazione…");
    try {
      if(linked&&deviceEnabled){
        const reg=await navigator.serviceWorker.getRegistration();
        const sub=await reg?.pushManager?.getSubscription();
        if(!sub)throw new Error("subscription");
        await coachDeviceRequest("disable",sub.endpoint);
        setDeviceEnabled(false);setPush("Notifiche report disattivate su questo dispositivo.");
        return;
      }
      const result = await onPushActivation();
      if(result.ok && linked){
        await coachDeviceRequest("enable",result.subscription.endpoint);
        setDeviceEnabled(true);
        setPush("Notifiche report attive su questo dispositivo. Il servizio verifica le nuove sedute ogni 5 minuti.");
        return;
      }
      setPush(result.ok ? "Dispositivo registrato per le notifiche. La consegna richiede il servizio push attivo." :
        result.status === "install_required" ? "Su iPhone: Condividi → Aggiungi alla schermata Home, poi apri TMFIT da lì." :
        result.status === "denied" ? "Consenti le notifiche nelle impostazioni." : "Attivazione non riuscita. Riprova.");
    } catch { setPush("Attivazione non riuscita. Riprova: le notifiche report non sono ancora confermate."); }
    finally { setPushBusy(false); }
  }

  useEffect(() => {
    if (!selectedId) return;
    const body = document.body, root = document.documentElement;
    const y = window.scrollY;
    const previous = {position:body.style.position, top:body.style.top, width:body.style.width, overflow:body.style.overflow, rootOverflow:root.style.overflow, overscroll:root.style.overscrollBehavior};
    Object.assign(body.style,{position:"fixed",top:"-"+y+"px",width:"100%",overflow:"hidden"});
    root.style.overflow="hidden"; root.style.overscrollBehavior="none";
    return () => {
      Object.assign(body.style,{position:previous.position,top:previous.top,width:previous.width,overflow:previous.overflow});
      root.style.overflow=previous.rootOverflow; root.style.overscrollBehavior=previous.overscroll;
      requestAnimationFrame(()=>window.scrollTo(0,y));
    };
  },[selectedId]);

  const exercises = new Map();
  const unlinked = [];
  logs.forEach((log) => {
    const planned = log.workout_exercise_sets;
    const exercise = log.workout_exercises || planned?.workout_exercises;
    const key = log.workout_exercise_id || planned?.workout_exercise_id;
    if (!key || !exercise?.exercise_name) { unlinked.push(log); return; }
    if (!exercises.has(key)) exercises.set(key, { name: exercise.exercise_name, order:exercise.sort_order??0, block:exercise.workout_blocks?.sort_order??0, sets: [] });
    exercises.get(key).sets.push(log);
  });
  const orderedExercises = [...exercises.values()].sort((a,b)=>a.block-b.block||a.order-b.order);
  const loggedSets = logs.filter(row=>row.completed!==false).length;
  function seriesRow(row,i,unknown=false) {
    return <div key={row.id||i} className="mt-2 rounded-xl bg-slate-50 p-2 text-xs font-semibold">
      <div className="flex items-center justify-between gap-2"><span>{unknown ? "Registrazione "+(i+1)+(row.set_number?" · Serie "+row.set_number:"") : "Serie "+(row.set_number||i+1)}</span><span>{row.load_kg??"—"} kg</span><span>{row.reps_done??"—"} reps</span><span aria-label={row.completed===false?"Non completata":"Completata"}>{row.completed===false?"Non svolta":<Check size={14}/>}</span></div>
      {row.notes&&<p className="mt-1 whitespace-pre-wrap break-words text-slate-600">{row.notes}</p>}
    </div>;
  }

  if (selected) return <div role="dialog" aria-modal="true" aria-label="Riepilogo allenamento" className="fixed inset-0 z-[100] flex flex-col overflow-hidden overscroll-none bg-[#f5f7fb] text-slate-950">
    <header className="shrink-0 bg-[#07111f] px-4 pb-4 pt-[max(1rem,env(safe-area-inset-top))] text-white">
      <div className="mx-auto flex max-w-[480px] md:max-w-[1040px] items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs font-black uppercase tracking-wider text-teal-300">Riepilogo allenamento</p><h2 className="mt-1 text-xl font-black">{name(byClient.get(String(selected.client_id)))}</h2><p className="text-xs text-slate-300">{date(time(selected))}</p>{selected.workout_days?.title && <p className="mt-1 text-sm font-bold">{selected.workout_days.title}</p>}</div><button type="button" aria-label="Chiudi riepilogo" onClick={()=>setSelected(null)} className="shrink-0 rounded-xl bg-white/10 p-3"><X size={20}/></button></div>
    </header>
    <main className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain" style={{WebkitOverflowScrolling:"touch",touchAction:"pan-y"}}>
      <div className="mx-auto max-w-[480px] md:max-w-[1040px] space-y-3 px-4 py-4">
        <div className="grid grid-cols-3 gap-2">{[["Durata", selected.duration_seconds ? Math.round(selected.duration_seconds/60)+" min" : selected.duration_minutes ? selected.duration_minutes+" min":"—"],["Serie",selected.completed_sets ?? (detail==="ready"?loggedSets:"—")],["Sforzo", selected.session_rpe || selected.perceived_effort || "—"]].map(([label,value])=><div key={label} className={styles+" p-3"}><p className="text-[10px] font-bold text-slate-500">{label}</p><p className="mt-1 text-base font-black">{value}</p></div>)}</div>
        <div className="rounded-2xl bg-teal-50 p-3"><p className="text-xs font-black text-teal-800">Note fine allenamento</p><p className="mt-2 whitespace-pre-wrap break-words text-sm">{notes(selected)||"Nessuna nota."}</p>{(selected.session_feeling||selected.feeling)&&<p className="mt-2 text-xs font-semibold">Sensazioni: {selected.session_feeling||selected.feeling}</p>}</div>
        {detail==="loading"&&<p role="status" className="py-3 text-sm">Caricamento serie…</p>}
        {detail==="error"&&<p role="alert" className="py-3 text-sm text-amber-800">Serie non disponibili. Riapri il riepilogo per riprovare.</p>}
        {detail==="ready"&&<p className="text-xs font-bold text-slate-600">{orderedExercises.length} esercizi identificati · {loggedSets} serie completate{logs.length>loggedSets?" · "+(logs.length-loggedSets)+" non completate":""}</p>}
        {detail==="ready"&&!logs.length&&<p className="rounded-xl bg-white p-3 text-sm text-slate-500">Nessuna serie registrata.</p>}
        {orderedExercises.map((exercise,index)=><div key={index} className={styles+" p-3"}><p className="text-sm font-black">{exercise.name}</p>{exercise.sets.sort((a,b)=>(a.set_number||0)-(b.set_number||0)).map((row,i)=>seriesRow(row,i))}</div>)}
        {unlinked.length>0&&<div className={styles+" p-3"}><p className="text-sm font-black">Serie senza esercizio associato ({unlinked.length})</p><p className="mt-1 text-xs text-slate-500">Il nome non è più disponibile nello storico. Le serie registrate sono riportate integralmente.</p>{unlinked.sort((a,b)=>String(a.created_at||"").localeCompare(String(b.created_at||""))||String(a.id).localeCompare(String(b.id))).map((row,i)=>seriesRow(row,i,true))}</div>}
      </div>
    </main>
    <footer className="shrink-0 border-t border-slate-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"><button type="button" onClick={()=>{markRead(selected);setSelected(null);}} className="mx-auto flex w-full max-w-[480px] md:max-w-[1040px] items-center justify-center gap-2 rounded-xl bg-[#07111f] p-3 font-black text-white"><ClipboardCheck size={18}/> {isRead(selected)?"Letto · Chiudi":"Segna come letto"}</button></footer>
  </div>;

  return <div className="min-h-screen bg-[#f5f7fb] text-slate-950">
    <header className="sticky top-0 z-30 bg-[#07111f] p-4 text-white shadow-xl">
      <div className="mx-auto flex max-w-[480px] md:max-w-[1040px] items-center justify-between gap-3">
        <div><p className="text-[11px] font-black uppercase tracking-[.25em] text-teal-300">TMFIT · Professionista</p>
          <h1 className="mt-1 text-2xl font-black">{linked || desktop ? "Report utenti" : "Centro attività"}</h1></div>
        <button type="button" aria-label={desktop ? "Torna al centro operativo" : linked ? "Torna alla tua scheda" : "Esci"} onClick={linked || desktop ? onBack : onLogout} className="grid h-11 w-11 place-items-center rounded-2xl border border-white/10 bg-white/10">{linked || desktop ? <ArrowLeft size={20}/> : <LogOut size={20}/>}</button>
      </div>
    </header>
    <main className="mx-auto max-w-[480px] md:max-w-[1040px] space-y-3 px-4 py-4 pb-24">
      <section className="rounded-3xl bg-[#07111f] p-4 text-white">
        <p className="text-xs font-black uppercase tracking-wider text-teal-300">Allenamenti ricevuti</p>
        <div className="mt-2 flex items-center justify-between"><div><p className="text-3xl font-black">{unread}</p><p className="text-sm text-slate-300">Da leggere</p></div>
          {!desktop&&<button type="button" onClick={enable} disabled={pushBusy} className="flex items-center gap-2 rounded-xl bg-teal-300 px-3 py-3 text-xs font-black text-[#07111f]"><Bell size={17}/> {linked && deviceEnabled ? "Disattiva notifiche" : "Attiva notifiche"}</button>}</div>
        {unread>0&&<button type="button" onClick={()=>markRead(...sessions)} className="mt-3 flex items-center gap-2 text-xs font-bold text-teal-300"><ClipboardCheck size={16}/> Segna tutti come letti</button>}
        {push && <p role="status" className="mt-2 text-xs text-slate-200">{push}</p>}
      </section>
      <section className={styles + " p-3"}><div className="flex items-center gap-2">
        <input aria-label="Cerca cliente" value={search} onChange={(e) => {setSearch(e.target.value); setLimit(20);}} placeholder="Cerca cliente" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm"/>
        <button type="button" aria-label="Aggiorna attività" onClick={() => {setLoading(true);setRefresh((n)=>n+1);}} className="grid h-11 w-11 place-items-center rounded-xl bg-slate-100"><RefreshCw size={18}/></button></div>
        <div className="mt-2 flex gap-1">{[["all","Tutte"],["unread","Da leggere"],["notes","Con note"]].map(([key,label]) => <button key={key} type="button" onClick={()=>{setFilter(key);setLimit(20);}} className={"flex-1 rounded-xl px-2 py-2 text-xs font-black " + (filter === key ? "bg-[#07111f] text-white" : "bg-slate-100 text-slate-600")}>{label}</button>)}</div>
      </section>
      {loading && <p role="status" className="p-3 text-sm text-slate-500">Aggiornamento attività…</p>}
      {error && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{error}</p>}
      {!loading && !error && !visible.length && <p className="p-5 text-center text-sm text-slate-500">Nessun allenamento da mostrare.</p>}
      {[...grouped].map(([day,items])=><section key={day} className="space-y-2"><h2 className="px-1 pt-2 text-sm font-black capitalize text-slate-600">{day}</h2>{items.map((item) => <button type="button" key={item.id} onClick={() => openReport(item)} className={styles + " flex w-full items-start gap-3 p-3 text-left active:bg-slate-50"}>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-teal-100 text-teal-800"><Dumbbell size={19}/></span>
        <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><p className="truncate font-black">{name(byClient.get(String(item.client_id)))}</p>{isRead(item) ? <span aria-label="Letto" className="shrink-0 text-teal-600"><Check size={15}/></span> : <span aria-label="Non letto" className="h-2 w-2 shrink-0 rounded-full bg-teal-500"/>}</div>
          {item.workout_days?.title && <p className="mt-1 text-xs font-bold text-slate-700">{item.workout_days.title}</p>}
          <p className="mt-1 text-xs font-semibold text-slate-500">{date(time(item))}{item.duration_seconds ? " · " + Math.round(item.duration_seconds/60) + " min" : ""}</p>
          {notes(item) && <p className="mt-1 line-clamp-2 text-xs font-semibold text-teal-800">{notes(item)}</p>}</div><ChevronRight size={19} className="mt-2 shrink-0 text-slate-400"/>
      </button>)}</section>)}
      {visible.length > limit && <button type="button" onClick={()=>setLimit((n)=>n+20)} className={styles+" w-full p-3 text-sm font-bold"}>Mostra altre attività</button>}
      {!linked && !desktop && <button type="button" onClick={onFull} className={styles+" flex w-full items-center justify-center gap-2 p-3 text-sm font-bold"}><Activity size={17}/> Apri area admin completa</button>}
    </main>
  </div>;
}
