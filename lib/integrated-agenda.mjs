export const categories=["Prima visita","Controllo","Personal training","Personale"];
export const durations=[60,30,60,30];
export const nameKey=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim().replace(/\s+/g," ");
const sortedName=value=>nameKey(value).split(" ").sort().join(" ");
export function exactClient(clients,title){
 const key=sortedName(title),matches=key?clients.filter(c=>sortedName(c.name)===key):[];
 return matches.length===1?matches[0]:null;
}
const isDate=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v>="1900-01-01"&&v<="2100-12-31"&&new Date(v+"T12:00:00Z").toISOString().slice(0,10)===v;
const isTime=v=>typeof v==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export function validateAppointment(row,clients,{importing=false}={}){
 if(!row||typeof row.id!=="string"||!/^[a-zA-Z0-9_-]{1,100}$/.test(row.id)||typeof row.title!=="string"||!row.title.trim()||row.title.length>200||!isDate(row.date)||!isTime(row.start)||!isTime(row.end)||row.start>=row.end||!Number.isInteger(row.cat)||!categories[row.cat])throw Error("Appuntamento non valido.");
 const title=row.title.trim();
 const matching=row.cat===3?null:exactClient(clients,title);
 // Never trust a stale exported client ID or a fuzzy match; an explicit choice must belong to this coach.
 let client=matching;
 if(!importing&&row.clientId!=null){
  client=clients.find(c=>String(c.id)===String(row.clientId));
  if(!client||row.cat===3||nameKey(client.name)!==nameKey(title))throw Error("Cliente non valido.");
 }
 if(importing&&row.tmfitClientId!=null&&(!matching||String(matching.id)!==String(row.tmfitClientId)))client=null;
 return {id:row.id,title,date:row.date,start:row.start,end:row.end,cat:row.cat,clientId:client?.id??null};
}
export const fingerprint=r=>JSON.stringify([nameKey(r.title),r.date,r.start,r.end,r.cat]);
export function planImport(rows,existing,clients){
 if(!Array.isArray(rows)||!rows.length||rows.length>3000)throw Error("Il backup deve contenere da 1 a 3.000 appuntamenti.");
 const byId=new Map(existing.map(r=>[r.id,r])),byValue=new Map(existing.map(r=>[fingerprint(r),r])),records=[];
 for(const raw of rows){
  try{
   const row=validateAppointment(raw,clients,{importing:true}),old=byId.get(row.id),same=byValue.get(fingerprint(row));
   if(old&&fingerprint(old)!==fingerprint(row)){records.push({status:"conflict",row,reason:"ID già presente con dati diversi."});continue;}
   if(old||same){records.push({status:"duplicate",row});continue;}
   records.push({status:"ready",row});byId.set(row.id,row);byValue.set(fingerprint(row),row);
  }catch{records.push({status:"invalid",row:null,reason:"Appuntamento non valido."});}
 }
 return records;
}
export function localToday(now=new Date()){
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;
}
export const addDays=(iso,n)=>{const d=new Date(iso+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
export const startWeek=iso=>addDays(iso,-((new Date(iso+"T12:00:00Z").getUTCDay()+6)%7));
export const endTime=(t,n)=>{const [h,m]=t.split(":").map(Number),v=Math.min(1439,h*60+m+n);return String(Math.floor(v/60)).padStart(2,"0")+":"+String(v%60).padStart(2,"0")};

// The database enforces ownership through RLS. Never pass a client identifier.
export async function readPersonalAgenda(db){
 const appointments=[];
 for(let from=0;;from+=500){
  const {data,error}=await db.from("tmfit_integrated_appointments").select("id,appointment_date,start_time,end_time,category").order("appointment_date").order("start_time").order("id").range(from,from+499);
  if(error)throw error;
  for(const row of data||[])appointments.push({id:row.id,date:row.appointment_date,start:row.start_time.slice(0,5),end:row.end_time.slice(0,5),cat:row.category});
  if((data||[]).length<500)return {appointments,connected:true};
 }
}
