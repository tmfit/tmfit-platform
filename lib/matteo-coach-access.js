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
