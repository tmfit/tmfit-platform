import {parseAnthroWorkbook,same} from "./anthro-history.mjs";

export const MAX_FILES=500;
export const MAX_FILE_BYTES=10*1024*1024;
export const MAX_TOTAL_BYTES=200*1024*1024;
const normalized=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
export const normalizeIdentity=s=>normalized(s).replace(/[’‘]/g,"'").replace(/\s*([-'])\s*/g,"$1");
export const clientName=c=>[c.first_name,c.last_name].filter(Boolean).join(" ").trim();
const identityKeys=c=>[normalizeIdentity(clientName(c)),normalizeIdentity([c.last_name,c.first_name].filter(Boolean).join(" "))].filter(Boolean);
export function createClientIndex(clients,professionalId){
 const index=new Map(),seen=new Set();
 for(const c of clients||[]){
  if(!c?.id||String(c.professional_id)!==String(professionalId)||!c.first_name?.trim()||!c.last_name?.trim()||seen.has(String(c.id)))continue;
  seen.add(String(c.id));
  for(const key of new Set(identityKeys(c))){const rows=index.get(key)||[];rows.push(c);index.set(key,rows);}
 }
 return index;
}
export function identify(index,name){return index.get(normalizeIdentity(name))||[];}
export function isHistoryFile(name){
 return /^inserimento[ _-]+storico[ _-]+dati(?:\s*\(\d+(?:-\d+)?\))?\.xlsx$/i.test(String(name??"").trim());
}
export function scanFolder(files){
 const picked=Array.from(files||[]),candidates=[];
 for(const file of picked){
  if(!isHistoryFile(file.name))continue;
  const path=String(file.webkitRelativePath||"").replace(/\\/g,"/");
  const parts=path.split("/").filter(Boolean);
  // webkitRelativePath includes the selected root, client folder and filename.
  const folder=parts.length>=3&&!parts.some(p=>p==="."||p==="..")&&parts.at(-1)===file.name?parts[1]:"";
  candidates.push({key:path||file.name,path:path||file.name,folder,file});
 }
 if(candidates.length>MAX_FILES)throw Error("Troppi storici selezionati. Suddividi la cartella in gruppi di massimo 500 file.");
 if(candidates.reduce((n,x)=>n+Number(x.file.size||0),0)>MAX_TOTAL_BYTES)throw Error("Gli storici superano 200 MB complessivi. Importa gruppi più piccoli.");
 return {candidates,ignored:picked.length-candidates.length};
}
export function resolveAssociation(index,folder,patient){
 if(!folder)return {reason:"Il file non è in una sottocartella cliente della cartella principale."};
 const a=identify(index,folder),b=identify(index,patient);
 if(a.length>1||b.length>1)return {reason:"Omonimia: sono presenti più account compatibili."};
 if(!a.length)return {reason:"Nessun cliente corrispondente al nome della cartella."};
 if(!String(patient||"").trim())return {reason:"Anagrafica Excel non compilata."};
 if(!b.length)return {reason:"Il nominativo interno dell'Excel non corrisponde a un cliente."};
 if(String(a[0].id)!==String(b[0].id))return {reason:"Cartella e anagrafica Excel appartengono a clienti differenti."};
 return {client:a[0]};
}
function guardWorkbook(XLSX,wb){
 for(const sheetName of wb.SheetNames){
  const key=normalized(sheetName);
  if(!["anagrafica","database"].includes(key))continue;
  const ref=wb.Sheets[sheetName]?.["!ref"];
  if(!ref)continue;
  const range=XLSX.utils.decode_range(ref);
  if(range.e.r>5000||range.e.c>127||range.s.r!==0||range.s.c!==0)throw Error("Dimensioni del foglio non valide o superiori ai limiti.");
 }
}
export async function readBulkFile(candidate,XLSX,index){
 const {file,...meta}=candidate;
 const folderMatches=identify(index,meta.folder);
 const base={...meta,folderClientId:folderMatches.length===1?String(folderMatches[0].id):null};
 if(!meta.folder)return {...base,status:"blocked",reason:"Il file deve trovarsi nella cartella di un cliente."};
 if(!Number.isFinite(file.size)||file.size<=0||file.size>MAX_FILE_BYTES)return {...base,status:"blocked",reason:"Dimensione file non supportata (massimo 10 MB)."};
 try{
  const wb=XLSX.read(await file.arrayBuffer(),{type:"array",cellDates:false,cellFormula:false,cellHTML:false});
  guardWorkbook(XLSX,wb);
  const parsed=parseAnthroWorkbook(XLSX,wb);
  const match=resolveAssociation(index,meta.folder,parsed.patient);
  const result={...base,patient:parsed.patient,client:match.client||null,parsed};
  if(!match.client)return {...result,status:"blocked",reason:match.reason};
  if(parsed.issues.length)return {...result,status:"blocked",reason:"Righe non valide: correggi il file prima di importarlo."};
  if(!parsed.rows.length)return {...result,status:"empty",reason:"Nessuna visita compilata."};
  return {...result,status:"pending"};
 }catch{return {...base,status:"blocked",reason:"File Excel non leggibile o struttura non valida."};}
}
export function classifyRows(rows,existing){
 const old=new Map((existing||[]).map(r=>[r.measurement_date,r.measurements]));
 const fresh=[],duplicates=[],conflicts=[];
 for(const r of rows||[]){
  if(!old.has(r.measurement_date))fresh.push(r);
  else if(same(old.get(r.measurement_date),r.measurements))duplicates.push(r);
  else conflicts.push(r);
 }
 return {fresh,duplicates,conflicts};
}
export function markMultipleFiles(records){
 const counts=new Map();
 for(const r of records){if(r.folderClientId)counts.set(r.folderClientId,(counts.get(r.folderClientId)||0)+1);}
 return records.map(r=>r.folderClientId&&counts.get(r.folderClientId)>1?{...r,status:"blocked",reason:"Più file storico per lo stesso cliente: conserva un solo file sorgente prima dell'importazione."}:r);
}
export function applyExisting(records,byClient){
 return records.map(r=>{
  if(r.status!=="pending")return r;
  const plan=classifyRows(r.parsed.rows,byClient.get(String(r.client.id))||[]);
  const status=plan.conflicts.length?"conflict":plan.fresh.length?"ready":"duplicate";
  return {...r,...plan,status,reason:status==="conflict"?"Una o più visite esistono con dati differenti. Nessuna sovrascrittura.":status==="duplicate"?"Tutte le visite sono già presenti.":"Pronto per l'importazione."};
 });
}
export async function loadOwnedClients(supabase,professionalId){
 const rows=[];
 for(let from=0;;from+=500){
  const {data,error}=await supabase.from("clients").select("id,first_name,last_name,professional_id").eq("professional_id",professionalId).order("id").range(from,from+499);
  if(error)throw error;
  rows.push(...(data||[]));
  if((data||[]).length<500)break;
 }
 return rows;
}
export async function verifySession(supabase,professionalId){
 const {data,error}=await supabase.auth.getUser();
 if(error||!data?.user||String(data.user.id)!==String(professionalId))throw Error("Accesso amministratore non verificato.");
}
export async function loadExistingVisits(supabase,professionalId,clientIds){
 const ids=[...new Set(clientIds.filter(id=>id!=null).map(String))], byClient=new Map();
 for(let start=0;start<ids.length;start+=25){
  const chunk=ids.slice(start,start+25);
  for(let from=0;;from+=500){
   const {data,error}=await supabase.from("tmfit_anthropometric_visits").select("client_id,measurement_date,measurements").eq("professional_id",professionalId).in("client_id",chunk).order("client_id").order("measurement_date").range(from,from+499);
   if(error)throw error;
   for(const r of data||[]){const key=String(r.client_id);if(!byClient.has(key))byClient.set(key,[]);byClient.get(key).push(r);}
   if((data||[]).length<500)break;
  }
 }
 return byClient;
}
// Only confirmed fresh dates from the reviewed snapshot may be inserted. Recheck
// ownership, both identities and conflicts immediately before any write.
export async function commitPreview({records,selected,index,professionalId,loadExisting,insert,isCancelled=()=>false,onProgress=()=>{}}){
 const out=[];
 const candidates=records.filter(r=>r.status==="ready"&&selected.has(r.key));
 for(const r of candidates){
  if(isCancelled())break;
  let result;
  try{
   const match=resolveAssociation(index,r.folder,r.patient);
   if(!match.client||String(match.client.id)!==String(r.client.id))throw Error("L'associazione è cambiata. Ripeti l'anteprima.");
   const old=await loadExisting(r.client.id);
   const recheck=classifyRows(r.parsed.rows,old);
   if(recheck.conflicts.length)result={key:r.key,status:"conflict",count:0,reason:"L'archivio contiene dati differenti: nessuna visita di questo file è stata salvata."};
   else {
    const allowed=new Set(r.fresh.map(v=>v.measurement_date));
    const fresh=recheck.fresh.filter(v=>allowed.has(v.measurement_date));
    if(recheck.fresh.some(v=>!allowed.has(v.measurement_date)))throw Error("L'archivio è cambiato. Ripeti l'anteprima.");
    if(isCancelled())break;
    if(fresh.length){
     await insert(fresh.map(v=>({...v,client_id:r.client.id,professional_id:professionalId})));
     // Confirm persisted values independently, not merely the successful insert response.
     try{
      const persisted=classifyRows(fresh,await loadExisting(r.client.id));
      result=persisted.duplicates.length===fresh.length
       ?{key:r.key,status:"saved",count:fresh.length,reason:"Importazione completata: valori e date verificati nell'archivio."}
       :{key:r.key,status:"unverified",count:0,reason:"Salvataggio eseguito, ma verifica dei valori non riuscita. Controlla lo storico prima di riprovare."};
     }catch{result={key:r.key,status:"unverified",count:0,reason:"Salvataggio eseguito, ma rilettura non riuscita. Controlla lo storico prima di riprovare."};}
    }else result={key:r.key,status:"duplicate",count:0,reason:"Visite già presenti; nessuna duplicazione."};
   }
  }catch(e){result={key:r.key,status:"failed",count:0,reason:e?.code==="23505"?"Una visita è stata aggiunta nel frattempo. Ripeti l'anteprima.":(e?.message==="L'associazione è cambiata. Ripeti l'anteprima."||e?.message==="L'archivio è cambiato. Ripeti l'anteprima."?e.message:"Salvataggio non riuscito; verifica l'archivio prima di riprovare.")};}
  out.push(result);onProgress(out.slice());
 }
 return out;
}
