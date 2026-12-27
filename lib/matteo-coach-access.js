// Server-only mapping. No personal account identifiers are stored in the repository.
// Links are provisioned by an administrator in coach_mobile_links, not by a client.
export async function linkedMatteoCoach(db, authenticatedUserId) {
  if (!authenticatedUserId) return null;
  const { data: link, error: linkError } = await db.from("coach_mobile_links")
    .select("user_id,client_id,professional_id").eq("user_id",authenticatedUserId).eq("enabled",true).maybeSingle();
  if (linkError) throw linkError;
  if (!link) return null;
  const { data: client, error: clientError } = await db.from("clients")
    .select("id,user_id,professional_id").eq("id",link.client_id)
    .eq("user_id",link.user_id).eq("professional_id",link.professional_id).maybeSingle();
  if (clientError) throw clientError;
  if (!client) return null;
  const { data: profiles, error } = await db.from("profiles").select("id,role")
    .in("id",[link.user_id,link.professional_id]);
  if (error) throw error;
  if (!profiles?.some(p=>p.id===link.user_id&&p.role==="client") ||
      !profiles?.some(p=>p.id===link.professional_id&&p.role==="professional")) return null;
  return { userId:link.user_id, clientId:link.client_id, professionalId:link.professional_id };
}

// This is called only after auth.getUser(token) has verified the JWT. A new
// login creates a different session ID and is not authorized by this link.
export async function authorizedMatteoCoachSession(db, authenticatedUserId, verifiedToken) {
  const link = await linkedMatteoCoach(db, authenticatedUserId);
  if (!link || !verifiedToken) return null;
  let sessionId;
  try { sessionId = JSON.parse(Buffer.from(verifiedToken.split(".")[1],"base64url").toString("utf8")).session_id; }
  catch { return null; }
  if (typeof sessionId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sessionId)) return null;
  const { data: approved, error } = await db.from("coach_mobile_links")
    .select("user_id").eq("user_id",authenticatedUserId).eq("enabled",true)
    .eq("authorized_session_id",sessionId).maybeSingle();
  if (error) throw error;
  return approved ? link : null;
}
