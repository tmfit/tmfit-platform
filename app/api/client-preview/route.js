import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { authorizedMatteoCoachSession } from "../../../lib/matteo-coach-access";
import {agendaPilotClientIds,agendaClientEnabled} from "../../../lib/integrated-agenda.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
async function allRows(make){const rows=[];for(let from=0;;from+=500){const {data,error}=await make().range(from,from+499);if(error)throw error;rows.push(...(data||[]));if((data||[]).length<500)return rows;}}
export async function GET(req){
 try{
  const {NEXT_PUBLIC_SUPABASE_URL:url,NEXT_PUBLIC_SUPABASE_ANON_KEY:anon,SUPABASE_SERVICE_ROLE_KEY:service}=process.env;
  if(!url||!anon)return reply({error:"Servizio non disponibile"},503);
  const token=req.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
  if(!token)return reply({error:"Accesso richiesto"},401);
  const config={auth:{persistSession:false,autoRefreshToken:false}};
  const auth=createClient(url,anon,config);
  const {data,error}=await auth.auth.getUser(token);
  if(error||!data?.user)return reply({error:"Accesso richiesto"},401);
  const mode=req.nextUrl.searchParams.get("mode");
  if(!["progress","progress-demo","agenda"].includes(mode))return reply({error:"Richiesta non valida"},400);
  let db,link;
  if(mode==="progress"){
   // Use the caller's verified JWT and ordinary row-level security, never the service key.
   db=createClient(url,anon,{...config,global:{headers:{Authorization:"Bearer "+token}}});
   const {data:own,error:ownError}=await db.from("clients").select("id").eq("user_id",data.user.id).maybeSingle();
   if(ownError)throw ownError;
   if(!own)return reply({exercises:[]});
   link={clientId:own.id};
  }else{
   if(!service)return reply({error:"Servizio non disponibile"},503);
   db=createClient(url,service,config);
   if(mode==="agenda"){
    const {data:pilot,error:pilotError}=await db.from("clients").select("id").in("id",agendaPilotClientIds).eq("user_id",data.user.id).eq("active",true).maybeSingle();
    if(pilotError)throw pilotError;
    if(pilot)link={clientId:pilot.id};
   }
   if(!link)link=await authorizedMatteoCoachSession(db,data.user.id,token);
   if(!link)return reply({error:"Accesso non autorizzato"},403);
  }
  if(mode==="agenda"){
   // Compatibility for the installed pilot app, including old cached shells.
   if(agendaClientEnabled(link.clientId)){
    const {data:client,error:ce}=await db.from("clients").select("professional_id").eq("id",link.clientId).eq("user_id",data.user.id).eq("active",true).maybeSingle();
    if(ce)throw ce;if(!client)return reply({error:"Accesso non autorizzato"},403);
    const rows=await allRows(()=>db.from("tmfit_integrated_appointments").select("id,appointment_date,start_time,end_time,category").eq("professional_id",client.professional_id).eq("client_id",link.clientId).neq("category",3).order("appointment_date").order("start_time").order("id"));
    return reply({appointments:rows.map(r=>({id:r.id,date:r.appointment_date,start:r.start_time.slice(0,5),end:r.end_time.slice(0,5),cat:r.category})),connected:true});
   }
   const {data:row,error:e}=await db.from("tmfit_agenda_preview").select("appointments,revision,updated_at").eq("client_id",link.clientId).maybeSingle();
   if(e)throw e;
   return reply({appointments:row?.appointments||[],connected:Boolean(row&&row.revision>=0),updatedAt:row?.revision>=0?row.updated_at:null});
  }
  const demo=mode==="progress-demo";
  if(mode!=="progress"&&!demo)return reply({error:"Richiesta non valida"},400);
  const cutoff=new Date(Date.now()-180*86400000).toISOString().slice(0,10);
  const sessions=demo
   ? await allRows(()=>db.from("tmfit_preview_workout_sessions").select("id,session_date,title,duration_minutes").eq("client_id",link.clientId).eq("batch_key","matteo_demo_4_weeks_20261227").gte("session_date",cutoff).order("session_date").order("id"))
   : await allRows(()=>db.from("workout_sessions").select("id,session_date,completed_at").eq("client_id",link.clientId).or("status.eq.completed,completed_at.not.is.null").gte("session_date",cutoff).order("session_date").order("id"));
  const bySession=new Map(sessions.map(s=>[s.id,s.session_date]));
  const exercises=new Map(),history=new Map();let unnamed=0;
  if(demo)for(const session of sessions)history.set(session.id,{id:session.id,date:session.session_date,title:session.title,duration:session.duration_minutes,sets:[]});
  for(let i=0;i<sessions.length;i+=40){
   const ids=sessions.slice(i,i+40).map(s=>s.id);
   const rows=demo
    ? await allRows(()=>db.from("tmfit_preview_workout_sets").select("id,session_id,exercise_name,exercise_order,set_number,load_kg,reps_done").in("session_id",ids).order("id"))
    : await allRows(()=>db.from("workout_set_logs").select("id,session_id,load_kg,reps_done,completed,workout_exercises(exercise_name),workout_exercise_sets(workout_exercises(exercise_name))").in("session_id",ids).eq("completed",true).order("id"));
   for(const row of rows){
    const exercise=String(row.exercise_name||row.workout_exercises?.exercise_name||row.workout_exercise_sets?.workout_exercises?.exercise_name||"").trim();
    if(!exercise){unnamed++;continue;}
    const load=Number(row.load_kg),reps=Number(row.reps_done),date=bySession.get(row.session_id);
    if(!date||!Number.isFinite(load)||load<=0||!Number.isFinite(reps)||reps<=0)continue;
    if(demo)history.get(row.session_id)?.sets.push({name:exercise,order:row.exercise_order,set:row.set_number,load,reps});
    const key=exercise.toLocaleLowerCase("it-IT").replace(/\s+/g," ");
    if(!exercises.has(key))exercises.set(key,{name:exercise,days:new Map()});
    const group=exercises.get(key),old=group.days.get(date);
    if(!old||load>old.load||(load===old.load&&reps>old.reps))group.days.set(date,{date,load,reps});
   }
  }
  return reply({exercises:[...exercises.values()].map(g=>({name:g.name,points:[...g.days.values()].sort((a,b)=>a.date.localeCompare(b.date))})).sort((a,b)=>a.name.localeCompare(b.name,"it")),unnamed,...(demo?{simulated:true,sessions:sessions.map(s=>({date:s.session_date})),history:[...history.values()].reverse().map(h=>({...h,sets:h.sets.sort((a,b)=>a.order-b.order||a.set-b.set)}))}:{})});
 }catch{return reply({error:"Dati temporaneamente non disponibili"},503);}
}
