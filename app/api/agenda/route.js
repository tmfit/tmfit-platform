import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {authorizedMatteoCoachSession} from "../../../lib/matteo-coach-access";
import {validateAppointment,planImport,nameKey,agendaPilotClientIds} from "../../../lib/integrated-agenda.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const table="tmfit_integrated_appointments";
const columns="id,client_id,title,appointment_date,start_time,end_time,category,updated_at";
const asAppointment=r=>({id:r.id,clientId:r.client_id,title:r.title,date:r.appointment_date,start:r.start_time.slice(0,5),end:r.end_time.slice(0,5),cat:r.category,version:r.updated_at});
const toRow=(r,owner)=>({professional_id:owner,id:r.id,client_id:r.clientId,title:r.title,normalized_title:nameKey(r.title),appointment_date:r.date,start_time:r.start,end_time:r.end,category:r.cat,updated_at:new Date().toISOString()});
async function allRows(make){const out=[];for(let i=0;;i+=500){const {data,error}=await make().range(i,i+499);if(error)throw error;out.push(...(data||[]));if((data||[]).length<500)return out;}}
async function context(req,coach){
 const token=req.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
 const {NEXT_PUBLIC_SUPABASE_URL:url,NEXT_PUBLIC_SUPABASE_ANON_KEY:anon,SUPABASE_SERVICE_ROLE_KEY:service}=process.env;
 if(!token||!url||!anon||!service)return null;
 const config={auth:{persistSession:false,autoRefreshToken:false}};
 const auth=createClient(url,anon,config),{data,error}=await auth.auth.getUser(token);
 if(error||!data?.user)return null;
 const db=createClient(url,service,config),uid=data.user.id;
 if(!coach){
  // Pilot clients only. Derive the client ID from the verified account, never the request.
  const {data:client,error:e}=await db.from("clients").select("id,professional_id").in("id",agendaPilotClientIds).eq("user_id",uid).eq("active",true).maybeSingle();
  if(e)throw e;return client?{db,owner:client.professional_id,clientId:client.id}:null;
 }
 const {data:pilot,error:e}=await db.from("coach_mobile_links").select("professional_id").eq("client_id",14).eq("enabled",true).maybeSingle();
 if(e)throw e;if(!pilot)return null;
 const {data:profile,error:p}=await db.from("profiles").select("role").eq("id",uid).maybeSingle();
 if(p)throw p;
 if(uid===pilot.professional_id&&profile?.role==="professional")return {db,owner:uid};
 const link=await authorizedMatteoCoachSession(db,uid,token);
 return link&&Number(link.clientId)===14&&link.professionalId===pilot.professional_id?{db,owner:link.professionalId}:null;
}
async function clientsFor({db,owner}){
 return (await allRows(()=>db.from("clients").select("id,first_name,last_name").eq("professional_id",owner).eq("active",true).not("user_id","is",null).order("id"))).map(c=>({id:c.id,name:[c.first_name,c.last_name].filter(Boolean).join(" ").trim()})).filter(c=>c.name);
}
async function entries({db,owner}){return (await allRows(()=>db.from(table).select(columns).eq("professional_id",owner).order("appointment_date").order("start_time").order("id"))).map(asAppointment);}
export async function GET(req){
 try{
  const coach=req.nextUrl.searchParams.get("view")==="coach",ctx=await context(req,coach);
  if(!ctx)return reply({error:"Accesso non autorizzato."},403);
  if(coach)return reply({appointments:await entries(ctx),clients:await clientsFor(ctx),connected:true});
  const rows=await allRows(()=>ctx.db.from(table).select("id,appointment_date,start_time,end_time,category").eq("professional_id",ctx.owner).eq("client_id",ctx.clientId).neq("category",3).order("appointment_date").order("start_time").order("id"));
  return reply({appointments:rows.map(r=>({id:r.id,date:r.appointment_date,start:r.start_time.slice(0,5),end:r.end_time.slice(0,5),cat:r.category})),connected:true});
 }catch{return reply({error:"Agenda temporaneamente non disponibile."},503);}
}
export async function POST(req){
 try{
  const ctx=await context(req,true);if(!ctx)return reply({error:"Accesso non autorizzato."},403);
  const raw=await req.text();if(raw.length>1500000)return reply({error:"File troppo grande."},413);
  let body;try{body=JSON.parse(raw)}catch{return reply({error:"Richiesta non valida."},400);}
  const {db,owner}=ctx,clients=await clientsFor(ctx);
  if(body.action==="preview"||body.action==="import"){
   let plan;try{plan=planImport(body.rows,await entries(ctx),clients)}catch(e){return reply({error:e.message},400);}
   if(body.action==="preview")return reply({plan});
   if(plan.some(x=>x.status==="invalid"||x.status==="conflict"))return reply({error:"Il backup contiene conflitti o righe non valide. Nessun dato salvato.",plan},409);
   const fresh=plan.filter(r=>r.status==="ready").map(x=>toRow(x.row,owner));
   if(fresh.length){const {error}=await db.from(table).insert(fresh);if(error)return reply({error:"L'archivio è cambiato o contiene duplicati. Ripeti l'anteprima."},409);}
   return reply({saved:fresh.length,duplicates:plan.length-fresh.length});
  }
  if(body.action==="delete"){
   if(typeof body.id!=="string"||typeof body.version!=="string")return reply({error:"Richiesta non valida."},400);
   const {data,error}=await db.from(table).delete().eq("professional_id",owner).eq("id",body.id).eq("updated_at",body.version).select("id");
   if(error||data?.length!==1)return reply({error:"Appuntamento cambiato. Aggiorna l'agenda."},409);
   return reply({ok:true});
  }
  if(body.action!=="save")return reply({error:"Richiesta non valida."},400);
  let row;try{row=validateAppointment(body.row,clients)}catch(e){return reply({error:e.message},400);}
  const all=await entries(ctx);
  if(all.some(x=>x.id!==row.id&&x.date===row.date&&x.start<row.end&&x.end>row.start))return reply({error:"Orario già occupato."},409);
  const payload=toRow(row,owner);
  if(body.row.version){
   const {data,error}=await db.from(table).update(payload).eq("professional_id",owner).eq("id",row.id).eq("updated_at",body.row.version).select("id");
   if(error||data?.length!==1)return reply({error:"Appuntamento cambiato o duplicato. Aggiorna l'agenda."},409);
  }else{
   const {error}=await db.from(table).insert(payload);if(error)return reply({error:"Appuntamento già presente o non salvato."},409);
  }
  return reply({ok:true});
 }catch{return reply({error:"Agenda temporaneamente non disponibile."},503);}
}
