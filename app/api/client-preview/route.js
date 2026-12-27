import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { authorizedMatteoCoachSession } from "../../../lib/matteo-coach-access";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
async function allRows(make){const rows=[];for(let from=0;;from+=500){const {data,error}=await make().range(from,from+499);if(error)throw error;rows.push(...(data||[]));if((data||[]).length<500)return rows;}}
export async function GET(req){
 try{
  const {NEXT_PUBLIC_SUPABASE_URL:url,NEXT_PUBLIC_SUPABASE_ANON_KEY:anon,SUPABASE_SERVICE_ROLE_KEY:service}=process.env;
  if(!url||!anon||!service)return reply({error:"Servizio non disponibile"},503);
  const token=req.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
  if(!token)return reply({error:"Accesso richiesto"},401);
  const config={auth:{persistSession:false,autoRefreshToken:false}};
  const auth=createClient(url,anon,config),db=createClient(url,service,config);
  const {data,error}=await auth.auth.getUser(token);
  if(error||!data?.user)return reply({error:"Accesso richiesto"},401);
  const link=await authorizedMatteoCoachSession(db,data.user.id,token);
  if(!link)return reply({error:"Accesso non autorizzato"},403);
  const mode=req.nextUrl.searchParams.get("mode");
  if(mode==="agenda"){
   const {data:row,error:e}=await db.from("tmfit_agenda_preview").select("appointments,revision,updated_at").eq("client_id",link.clientId).maybeSingle();
   if(e)throw e;
   return reply({appointments:row?.appointments||[],connected:Boolean(row&&row.revision>=0),updatedAt:row?.revision>=0?row.updated_at:null});
  }
  if(mode!=="progress")return reply({error:"Richiesta non valida"},400);
  const cutoff=new Date(Date.now()-180*86400000).toISOString().slice(0,10);
  const sessions=await allRows(()=>db.from("workout_sessions").select("id,session_date,completed_at").eq("client_id",link.clientId).or("status.eq.completed,completed_at.not.is.null").gte("session_date",cutoff).order("session_date").order("id"));
  const bySession=new Map(sessions.map(s=>[s.id,s.session_date]));
  const exercises=new Map();let unnamed=0;
  for(let i=0;i<sessions.length;i+=40){
   const rows=await allRows(()=>db.from("workout_set_logs").select("id,session_id,load_kg,reps_done,completed,workout_exercises(exercise_name),workout_exercise_sets(workout_exercises(exercise_name))").in("session_id",sessions.slice(i,i+40).map(s=>s.id)).eq("completed",true).order("id"));
   for(const row of rows){
    const exercise=String(row.workout_exercises?.exercise_name||row.workout_exercise_sets?.workout_exercises?.exercise_name||"").trim();
    if(!exercise){unnamed++;continue;}
    const load=Number(row.load_kg),reps=Number(row.reps_done),date=bySession.get(row.session_id);
    if(!date||!Number.isFinite(load)||load<=0||!Number.isFinite(reps)||reps<=0)continue;
    const key=exercise.toLocaleLowerCase("it-IT").replace(/\s+/g," ");
    if(!exercises.has(key))exercises.set(key,{name:exercise,days:new Map()});
    const group=exercises.get(key),old=group.days.get(date);
    if(!old||load>old.load||(load===old.load&&reps>old.reps))group.days.set(date,{date,load,reps});
   }
  }
  return reply({sessions:sessions.map(s=>({date:s.session_date})),exercises:[...exercises.values()].map(g=>({name:g.name,points:[...g.days.values()].sort((a,b)=>a.date.localeCompare(b.date))})).sort((a,b)=>a.name.localeCompare(b.name,"it")),unnamed});
 }catch{return reply({error:"Dati temporaneamente non disponibili"},503);}
}
