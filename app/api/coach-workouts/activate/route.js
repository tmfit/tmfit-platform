import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { authorizedMatteoCoachSession } from "../../../../lib/matteo-coach-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const respond = (data,status=200) => NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const DESTINATION = "https://app.tmfit.it/api/coach-workouts/deliver";
const SCHEDULE_ID = "tmfit-coach-workouts-v1";
const CRON = "*/5 * * * *"; // Periodic fallback; avoids a request every minute on the QStash quota.

export async function POST(request) {
  try {
    const {NEXT_PUBLIC_SUPABASE_URL:url,NEXT_PUBLIC_SUPABASE_ANON_KEY:anon,SUPABASE_SERVICE_ROLE_KEY:service,
      QSTASH_TOKEN:token,NEXT_PUBLIC_VAPID_PUBLIC_KEY:pub,VAPID_PRIVATE_KEY:priv,QSTASH_CURRENT_SIGNING_KEY:signing,QSTASH_NEXT_SIGNING_KEY:nextSigning}=process.env;
    if(!url||!anon||!service)return respond({error:"config"},503);
    const authToken=request.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
    if(!authToken)return respond({error:"auth"},401);
    const config={auth:{persistSession:false,autoRefreshToken:false}};
    const auth=createClient(url,anon,config);
    const {data,error}=await auth.auth.getUser(authToken);
    if(error||!data?.user)return respond({error:"auth"},401);
    const db=createClient(url,service,config);
    const link=await authorizedMatteoCoachSession(db,data.user.id,authToken);
    if(!link)return respond({error:"forbidden"},403);
    const input=await request.json().catch(()=>({}));
    if(typeof input.endpoint!=="string"||input.endpoint.length>4096||!["enable","disable","status"].includes(input.action))return respond({error:"invalid"},400);
    const {data:sub,error:subError}=await db.from("push_subscriptions").select("id,enabled")
      .eq("user_id",link.userId).eq("client_id",link.clientId).eq("endpoint",input.endpoint).maybeSingle();
    if(subError)throw subError;
    if(!sub)return respond({error:"subscription"},404);
    const {data:registration,error:deviceError}=await db.from("coach_push_devices")
      .select("enabled").eq("subscription_id",sub.id).eq("user_id",link.userId).maybeSingle();
    if(deviceError)throw deviceError;
    if(input.action==="status")return respond({enabled:Boolean(registration?.enabled&&sub.enabled)});
    if(input.action==="disable"){
      const {error:disableError}=await db.from("coach_push_devices").update({enabled:false}).eq("subscription_id",sub.id).eq("user_id",link.userId);
      if(disableError)throw disableError;
      return respond({enabled:false});
    }
    // A PWA subscription is origin-specific. Do not start a production schedule from a preview.
    if(request.nextUrl.origin!=="https://app.tmfit.it")return respond({error:"production_required"},409);
    if(!sub.enabled||!token||!pub||!priv||!signing||!nextSigning)return respond({error:"config"},503);
    const base=(process.env.QSTASH_URL||"https://qstash.upstash.io").replace(/\/$/,"");
    const schedule=await fetch(base+"/v2/schedules/"+DESTINATION,{
      method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",
        "Upstash-Cron":CRON,"Upstash-Schedule-Id":SCHEDULE_ID,"Upstash-Method":"POST","Upstash-Retries":"1"},
      body:"{}",cache:"no-store"
    });
    if(!schedule.ok)return respond({error:"scheduler_unavailable"},503);
    // A linked report account may have only one enabled notification device.
    const {error:otherDeviceError}=await db.from("coach_push_devices").update({enabled:false}).eq("user_id",link.userId).neq("subscription_id",sub.id);
    if(otherDeviceError)throw otherDeviceError;
    if(!registration?.enabled){
      const {error:saveError}=await db.from("coach_push_devices").upsert({subscription_id:sub.id,user_id:link.userId,enabled:true,activated_at:new Date().toISOString()},{onConflict:"subscription_id"});
      if(saveError)throw saveError;
    }
    return respond({enabled:true,intervalMinutes:5});
  }catch{return respond({error:"unavailable"},503);}
}
