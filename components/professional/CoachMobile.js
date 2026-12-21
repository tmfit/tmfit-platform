"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, ArrowLeft, Bell, Check, ChevronRight, ClipboardCheck, Dumbbell, LogOut, RefreshCw, X } from "lucide-react";

const styles = "rounded-2xl border border-slate-200 bg-white";
const name = (client) => [client?.first_name, client?.last_name].filter(Boolean).join(" ") || "Cliente TMFIT";
const date = (value) => value ? new Date(value).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" }) : "—";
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
export default function CoachMobile({ database, session, userProfile, onLogout, onFull, onPushActivation, linked=false, onBack }) {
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
  const unread = sessions.filter((item) => !reads.includes("session:" + item.id)).length;
  const visible = sessions.filter((item) =>
    (!search || name(byClient.get(String(item.client_id))).toLowerCase().includes(search.toLowerCase())) &&
    (filter !== "notes" || notes(item)) &&
    (filter !== "unread" || !reads.includes("session:" + item.id)));
  const selectedId = selected?.id;
  const selectedOwner = selected && byClient.has(String(selected.client_id)) ? selected.client_id : null;
  useEffect(() => {
    if (loading || !sessions.length) return;
    const url = new URL(window.location.href);
    const id = url.searchParams.get("coach_session");
    if (!id) return;
    const item = sessions.find((row) => String(row.id) === id);
    if (item) {
      setSelected(item);
      url.searchParams.delete("coach_session");
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  }, [loading, sessions]);

  useEffect(() => {
    if (!selectedId || !selectedOwner) return;
    let cancelled = false;
    setLogs([]);
    setDetail("loading");
    const id = selectedOwner;
    (linked ? fetchLinked(database, selectedId).then(result => result.logs || []) : paged(() => database.from("workout_set_logs")
      .select("*,workout_exercises(exercise_name),workout_sessions!inner(client_id)")
      .eq("session_id", selectedId).eq("workout_sessions.client_id", id).order("id")))
      .then((rows) => { if (!cancelled) { setLogs(rows); setDetail("ready"); } })
      .catch(() => { if (!cancelled) setDetail("error"); });
    return () => { cancelled = true; };
  }, [selectedId, database, selectedOwner, linked]);

  function markRead(item) {
    setReads((old) => {
      const next = [...new Set([...old, "session:" + item.id])];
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

  const exercises = new Map();
  logs.forEach((log) => {
    const key = log.workout_exercise_id || log.workout_exercises?.exercise_name || "exercise";
    if (!exercises.has(key)) exercises.set(key, { name: log.workout_exercises?.exercise_name || "Esercizio", sets: [] });
    exercises.get(key).sets.push(log);
  });

  return <div className="min-h-screen bg-[#f5f7fb] text-slate-950">
    <header className="sticky top-0 z-30 bg-[#07111f] p-4 text-white shadow-xl">
      <div className="mx-auto flex max-w-[480px] items-center justify-between gap-3">
        <div><p className="text-[11px] font-black uppercase tracking-[.25em] text-teal-300">TMFIT · Professionista</p>
          <h1 className="mt-1 text-2xl font-black">{linked ? "Report utenti" : "Centro attività"}</h1></div>
        <button type="button" aria-label={linked ? "Torna alla tua scheda" : "Esci"} onClick={linked ? onBack : onLogout} className="grid h-11 w-11 place-items-center rounded-2xl border border-white/10 bg-white/10">{linked ? <ArrowLeft size={20}/> : <LogOut size={20}/>}</button>
      </div>
    </header>
    <main className="mx-auto max-w-[480px] space-y-3 px-4 py-4 pb-24">
      <section className="rounded-3xl bg-[#07111f] p-4 text-white">
        <p className="text-xs font-black uppercase tracking-wider text-teal-300">Allenamenti ricevuti</p>
        <div className="mt-2 flex items-center justify-between"><div><p className="text-3xl font-black">{unread}</p><p className="text-sm text-slate-300">Da leggere</p></div>
          <button type="button" onClick={enable} disabled={pushBusy} className="flex items-center gap-2 rounded-xl bg-teal-300 px-3 py-3 text-xs font-black text-[#07111f]"><Bell size={17}/> {linked && deviceEnabled ? "Disattiva notifiche" : "Attiva notifiche"}</button></div>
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
      {visible.slice(0,limit).map((item) => <button type="button" key={item.id} onClick={() => setSelected(item)} className={styles + " flex w-full items-start gap-3 p-3 text-left active:bg-slate-50"}>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-teal-100 text-teal-800"><Dumbbell size={19}/></span>
        <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><p className="truncate font-black">{name(byClient.get(String(item.client_id)))}</p>{!reads.includes("session:"+item.id) && <span aria-label="Non letto" className="h-2 w-2 shrink-0 rounded-full bg-teal-500"/>}</div>
          {item.workout_days?.title && <p className="mt-1 text-xs font-bold text-slate-700">{item.workout_days.title}</p>}
          <p className="mt-1 text-xs font-semibold text-slate-500">{date(time(item))}{item.duration_seconds ? " · " + Math.round(item.duration_seconds/60) + " min" : ""}</p>
          {notes(item) && <p className="mt-1 line-clamp-2 text-xs font-semibold text-teal-800">{notes(item)}</p>}</div><ChevronRight size={19} className="mt-2 shrink-0 text-slate-400"/>
      </button>)}
      {visible.length > limit && <button type="button" onClick={()=>setLimit((n)=>n+20)} className={styles+" w-full p-3 text-sm font-bold"}>Mostra altre attività</button>}
      {!linked && <button type="button" onClick={onFull} className={styles+" flex w-full items-center justify-center gap-2 p-3 text-sm font-bold"}><Activity size={17}/> Apri area admin completa</button>}
    </main>
    {selected && <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-2" role="dialog" aria-modal="true" aria-label="Riepilogo allenamento">
      <div className="max-h-[90dvh] w-full max-w-[480px] overflow-y-auto rounded-3xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="flex items-start justify-between"><div><p className="text-xs font-black uppercase tracking-wider text-teal-700">Riepilogo allenamento</p><h2 className="mt-1 text-xl font-black">{name(byClient.get(String(selected.client_id)))}</h2><p className="text-xs text-slate-500">{date(time(selected))}</p>{selected.workout_days?.title && <p className="mt-1 text-sm font-bold">{selected.workout_days.title}</p>}</div><button type="button" aria-label="Chiudi riepilogo" onClick={()=>setSelected(null)} className="rounded-xl bg-slate-100 p-3"><X size={18}/></button></div>
        <div className="my-4 grid grid-cols-3 gap-2">{[["Durata", selected.duration_seconds ? Math.round(selected.duration_seconds/60)+" min" : selected.duration_minutes ? selected.duration_minutes+" min":"—"],["Serie",selected.completed_sets ?? (detail==="ready"?logs.filter(l=>l.completed!==false).length:"—")],["Sforzo", selected.session_rpe || selected.perceived_effort || "—"]].map(([label,value])=><div key={label} className="rounded-2xl bg-slate-50 p-3"><p className="text-[10px] font-bold text-slate-500">{label}</p><p className="mt-1 text-base font-black">{value}</p></div>)}</div>
        <div className="rounded-2xl bg-teal-50 p-3"><p className="text-xs font-black text-teal-800">Note fine allenamento</p><p className="mt-2 whitespace-pre-wrap break-words text-sm">{notes(selected)||"Nessuna nota."}</p>{(selected.session_feeling||selected.feeling)&&<p className="mt-2 text-xs font-semibold">Sensazioni: {selected.session_feeling||selected.feeling}</p>}</div>
        {detail==="loading"&&<p role="status" className="py-3 text-sm">Caricamento serie…</p>}
        {detail==="error"&&<p role="alert" className="py-3 text-sm text-amber-800">Serie non disponibili. Riapri il riepilogo per riprovare.</p>}
        {[...exercises.values()].map((exercise,index)=><div key={index} className={styles+" mt-3 p-3"}><p className="text-sm font-black">{exercise.name}</p>{exercise.sets.sort((a,b)=>(a.set_number||0)-(b.set_number||0)).map((row,i)=><div key={row.id||i} className="mt-2 flex items-center justify-between rounded-xl bg-slate-50 p-2 text-xs font-semibold"><span>Serie {row.set_number||i+1}</span><span>{row.load_kg??"—"} kg</span><span>{row.reps_done??"—"} reps</span><span>{row.completed===false?"—":<Check size={14}/>}</span></div>)}</div>)}
        <button type="button" onClick={()=>{markRead(selected);setSelected(null);}} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#07111f] p-3 font-black text-white"><ClipboardCheck size={18}/> Segna come letto</button>
      </div>
    </div>}
  </div>;
}
