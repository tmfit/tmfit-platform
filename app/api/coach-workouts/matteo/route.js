import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { authorizedMatteoCoachSession } from "../../../../lib/matteo-coach-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const respond = (data,status=200) => NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function paged(query) {
  const rows=[];
  for(let offset=0;;offset+=200){
    const {data,error}=await query().range(offset,offset+199);
    if(error) throw error;
    rows.push(...(data||[]));
    if((data||[]).length<200) return rows;
  }
}
export async function GET(request) {
  try {
    const { NEXT_PUBLIC_SUPABASE_URL:url,NEXT_PUBLIC_SUPABASE_ANON_KEY:anon,SUPABASE_SERVICE_ROLE_KEY:service }=process.env;
    if(!url||!anon||!service) return respond({error:"Servizio non disponibile"},503);
    const token=request.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
    if(!token) return respond({error:"Accesso richiesto"},401);
    const config={auth:{persistSession:false,autoRefreshToken:false}};
    const auth=createClient(url,anon,config);
    const {data,error}=await auth.auth.getUser(token);
    if(error||!data?.user) return respond({error:"Accesso richiesto"},401);
    const db=createClient(url,service,config);
    if(request.nextUrl.searchParams.get("admin_access")==="1"){
      const {data:profile,error:profileError}=await db.from("profiles").select("role").eq("id",data.user.id).maybeSingle();
      if(profileError)throw profileError;
      if(profile?.role!=="professional")return respond({allowed:false},403);
      const {data:links,error:linksError}=await db.from("coach_mobile_links").select("user_id").eq("professional_id",data.user.id).eq("enabled",true).limit(1);
      if(linksError)throw linksError;
      return respond({allowed:Boolean(links?.length)});
    }
    const link=await authorizedMatteoCoachSession(db,data.user.id,token);
    if(!link) return respond({error:"Accesso non autorizzato"},403);
    if(request.nextUrl.searchParams.get("access")==="1") return respond({allowed:true});
    const sessionId=request.nextUrl.searchParams.get("session");
    if(sessionId!==null){
      if(!UUID.test(sessionId))return respond({error:"Richiesta non valida"},400);
      const {data:session,error:sessionError}=await db.from("workout_sessions")
       .select("id,client_id,status,completed_at").eq("id",sessionId).maybeSingle();
      if(sessionError)throw sessionError;
      if(!session||(session.status!=="completed"&&!session.completed_at))return respond({error:"Seduta non disponibile"},404);
      const {data:owner,error:ownerError}=await db.from("clients").select("id").eq("id",session.client_id)
       .eq("professional_id",link.professionalId).maybeSingle();
      if(ownerError)throw ownerError;
      if(!owner)return respond({error:"Seduta non disponibile"},404);
      const logs=await paged(()=>db.from("workout_set_logs").select("id,workout_exercise_id,planned_set_id,set_number,load_kg,reps_done,rpe,rir,completed,notes,created_at,workout_exercises(exercise_name,sort_order,workout_blocks(sort_order)),workout_exercise_sets(workout_exercise_id,workout_exercises(exercise_name,sort_order,workout_blocks(sort_order)))")
       .eq("session_id",sessionId).order("id"));
      return respond({logs});
    }
    const clients=await paged(()=>db.from("clients").select("id,first_name,last_name").eq("professional_id",link.professionalId).order("id"));
    if(request.nextUrl.searchParams.get("recent")==="1"){
      const names=new Map(clients.map(c=>[String(c.id),[c.first_name,c.last_name].filter(Boolean).join(" ")||"Cliente TMFIT"]));
      const recent=[];
      const cutoff=new Date(Date.now()-7*86400000).toISOString();
      for(let i=0;i<clients.length;i+=50){
        const ids=clients.slice(i,i+50).map(c=>c.id);
        const {data:rows,error:recentError}=await db.from("workout_sessions")
          .select("id,client_id,completed_at,updated_at,created_at,status")
          .in("client_id",ids).or("status.eq.completed,completed_at.not.is.null")
          .gte("updated_at",cutoff).order("updated_at",{ascending:false}).order("id",{ascending:false}).limit(100);
        if(recentError)throw recentError;
        recent.push(...(rows||[]));
      }
      recent.sort((a,b)=>new Date(b.updated_at||b.completed_at||b.created_at)-new Date(a.updated_at||a.completed_at||a.created_at));
      return respond({reports:recent.slice(0,100).map(row=>({id:row.id,client_name:names.get(String(row.client_id))||"Cliente TMFIT"}))});
    }
    const sessions=[];
    for(let i=0;i<clients.length;i+=50){
      const ids=clients.slice(i,i+50).map(c=>c.id);
      sessions.push(...await paged(()=>db.from("workout_sessions")
       .select("id,client_id,status,completed_at,created_at,updated_at,session_date,duration_seconds,duration_minutes,completed_sets,planned_sets,session_rpe,perceived_effort,session_feeling,feeling,client_notes,notes,workout_days(title)")
       .in("client_id",ids).or("status.eq.completed,completed_at.not.is.null").order("created_at",{ascending:false}).order("id",{ascending:false})));
    }
    return respond({clients,sessions});
  }catch{return respond({error:"Aggiornamento non disponibile"},503);}
}
