import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const validTime=v=>typeof v==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
function validDate(v){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const d=new Date(v+"T12:00:00Z");return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===v;}
export async function POST(req){
 try{
  const token=req.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{64})$/i)?.[1];if(!token)return reply({error:"Non autorizzato"},401);
  const {NEXT_PUBLIC_SUPABASE_URL:url,SUPABASE_SERVICE_ROLE_KEY:service}=process.env;if(!url||!service)return reply({error:"Servizio non disponibile"},503);
  const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const hash=createHash("sha256").update(token).digest("hex");
  const {data:bridge,error}=await db.from("tmfit_agenda_preview").select("client_id,revision").eq("secret_hash",hash).maybeSingle();
  if(error)throw error;if(!bridge)return reply({error:"Non autorizzato"},403);
  const {data:link,error:linkError}=await db.from("coach_mobile_links").select("client_id").eq("client_id",bridge.client_id).eq("enabled",true).maybeSingle();
  if(linkError)throw linkError;if(!link)return reply({error:"Collegamento non disponibile"},403);
  const raw=await req.text();if(raw.length>150000)return reply({error:"Dati troppo grandi"},413);
  const body=JSON.parse(raw);
  // Private directory for the authenticated personal-agenda bridge only.
  if(body.mode==="clients"){
   if(Number(bridge.client_id)!==14)return reply({error:"Non autorizzato"},403);
   const clients=[];
   for(let from=0;;from+=250){
    const {data:rows,error:directoryError}=await db.from("clients").select("id,first_name,last_name").eq("active",true).not("user_id","is",null).order("id").range(from,from+249);
    if(directoryError)throw directoryError;
    clients.push(...(rows||[]).map(row=>({id:row.id,name:[row.first_name,row.last_name].filter(Boolean).join(" ").trim()})).filter(row=>row.name));
    if((rows||[]).length<250)break;
   }
   return reply({clients});
  }
  if(!Number.isSafeInteger(body.revision)||body.revision<0||!Array.isArray(body.appointments)||body.appointments.length>1000)return reply({error:"Dati non validi"},400);
  const ids=new Set(),appointments=[];
  for(const item of body.appointments){
   if(!item||typeof item.id!=="string"||!/^[a-zA-Z0-9_-]{1,100}$/.test(item.id)||ids.has(item.id)||!validDate(item.date)||!validTime(item.start)||!validTime(item.end)||item.end<=item.start||![0,1,2].includes(item.cat))return reply({error:"Appuntamento non valido"},400);
   ids.add(item.id);appointments.push({id:item.id,date:item.date,start:item.start,end:item.end,cat:item.cat});
  }
  // Pilot: only the authorised coach bridge can publish this single test slot.
  let pilotAppointments=null;
  if(body.pilotProtocol===2&&body.pilotAppointments!==undefined){
   if(Number(bridge.client_id)!==14||!Array.isArray(body.pilotAppointments)||body.pilotAppointments.length>1)return reply({error:"Test non valido"},400);
   pilotAppointments=[];
   for(const item of body.pilotAppointments){
    if(!item||typeof item.id!=="string"||!/^[a-zA-Z0-9_-]{1,100}$/.test(item.id)||item.date!=="2027-01-05"||!validTime(item.start)||!validTime(item.end)||item.end<=item.start||![0,1,2].includes(item.cat))return reply({error:"Test non valido"},400);
    pilotAppointments.push({id:item.id,date:item.date,start:item.start,end:item.end,cat:item.cat});
   }
   const {data:previous,error:readError}=await db.from("tmfit_agenda_preview").select("revision,appointments").eq("client_id",8).maybeSingle();
   if(readError)throw readError;
   const same=previous&&Number(previous.revision)===body.revision&&JSON.stringify(previous.appointments)===JSON.stringify(pilotAppointments);
   if(previous&&!same&&Number(previous.revision)<=body.revision){
    const {error:pilotError}=await db.from("tmfit_agenda_preview").update({revision:body.revision,appointments:pilotAppointments,updated_at:new Date().toISOString()}).eq("client_id",8).lte("revision",body.revision);
    if(pilotError)throw pilotError;
   }
  }
  if(body.revision<=Number(bridge.revision))return reply({ok:true});
  const {error:updateError}=await db.from("tmfit_agenda_preview").update({revision:body.revision,appointments,updated_at:new Date().toISOString()}).eq("client_id",bridge.client_id).eq("secret_hash",hash).lt("revision",body.revision);
  if(updateError)throw updateError;return reply({ok:true});
 }catch{return reply({error:"Sincronizzazione non disponibile"},503);}
}
