import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifySignatureAppRouter } from "@upstash/qstash/nextjs";
import webpush from "web-push";
import { linkedMatteoCoach } from "../../../../lib/matteo-coach-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Invoked by a signed QStash schedule. No identifiers supplied by the caller.
async function deliver() {
  const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key,
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = process.env;
  if (!url || !key || !publicKey || !privateKey) return NextResponse.json({ error: "Configuration missing" }, { status: 503 });
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:info@tmfit.it", publicKey, privateKey);
  const now = new Date().toISOString();
  const { data: jobs, error } = await db.from("coach_workout_outbox").select("*")
    .is("sent_at", null).lte("next_attempt_at", now).lt("attempts", 10)
    .gte("created_at",new Date(Date.now()-86400000).toISOString())
    .or("lease_until.is.null,lease_until.lt." + now).order("next_attempt_at").limit(15);
  if (error) return NextResponse.json({ error: "Queue unavailable" }, { status: 503 });
  let processed = 0;
  for (const job of jobs || []) {
    const lease = new Date(Date.now() + 120000).toISOString();
    const { data: claimed } = await db.from("coach_workout_outbox")
      .update({ lease_until: lease, attempts: job.attempts + 1 })
      .eq("session_id", job.session_id).eq("attempts", job.attempts).is("sent_at", null)
      .or("lease_until.is.null,lease_until.lt." + now).select("*").maybeSingle();
    if (!claimed) continue;
    const delivered = new Set(claimed.delivered_ids || []);
    let retry = false;
    try {
      // Re-check ownership and current professional role at delivery time.
      const { data: workout, error: workoutError } = await db.from("workout_sessions")
        .select("id,client_id,status,completed_at").eq("id", job.session_id).maybeSingle();
      if (workoutError) throw workoutError;
      const { data: owner, error: ownerError } = workout
        ? await db.from("clients").select("professional_id").eq("id", workout.client_id).maybeSingle()
        : { data: null, error: null };
      if (ownerError) throw ownerError;
      const { data: profile, error: roleError } = await db.from("profiles").select("role").eq("id",job.professional_id).maybeSingle();
      if (roleError) throw roleError;
      if (owner?.professional_id === job.professional_id && profile?.role === "professional" &&
          (workout?.status === "completed" || workout?.completed_at)) {
        const recipients = [];
        const { data: mobileLinks, error: linksError } = await db.from("coach_mobile_links")
          .select("user_id").eq("professional_id",job.professional_id).eq("enabled",true).not("authorized_session_id","is",null);
        if (linksError) throw linksError;
        for (const mobileLink of mobileLinks || []) {
          const linked = await linkedMatteoCoach(db, mobileLink.user_id);
          if (linked && linked.professionalId === job.professional_id) {
            const { data: devices, error: devicesError } = await db.from("coach_push_devices")
              .select("subscription_id,activated_at").eq("user_id",linked.userId).eq("enabled",true)
              .lte("activated_at",job.created_at);
            if (devicesError) throw devicesError;
            if (!devices?.length) continue;
            const { data: mobileSubs, error: mobileError } = await db.from("push_subscriptions")
              .select("id,user_id,subscription").eq("user_id",linked.userId)
              .eq("client_id",linked.clientId).eq("enabled",true).in("id",devices.map(d=>d.subscription_id));
            if (mobileError) throw mobileError;
            recipients.push(...(mobileSubs || []));
          }
        }
        const payload = JSON.stringify({ type: "coach_workout", title: "TMFIT · Nuovo allenamento",
          body: "Un cliente ha completato l’allenamento. Apri il suo riepilogo.",
          url: "/?coach_session=" + encodeURIComponent(job.session_id),
          tag: "tmfit-coach-" + job.session_id });
        await Promise.all(recipients.map(async (sub) => {
          if (delivered.has(String(sub.id))) return;
          try {
            await webpush.sendNotification(sub.subscription, payload, { TTL: 86400, urgency: "normal", timeout: 5000 });
            delivered.add(String(sub.id));
          } catch (e) {
            if ([404,410].includes(Number(e.statusCode))) {
              await db.from("push_subscriptions").update({ enabled:false }).eq("id",sub.id).eq("user_id",sub.user_id);
              delivered.add(String(sub.id));
            } else retry = true;
          }
        }));
      }
    } catch { retry = true; }
    const result = await db.from("coach_workout_outbox").update({
      delivered_ids:[...delivered], lease_until:null,
      sent_at:retry ? null : new Date().toISOString(),
      next_attempt_at:new Date(Date.now()+Math.min(3600000,60000*2**job.attempts)).toISOString()
    }).eq("session_id",job.session_id).eq("lease_until",lease);
    if (!result.error) processed++;
  }
  return NextResponse.json({ processed });
}

export const POST = verifySignatureAppRouter(deliver);
