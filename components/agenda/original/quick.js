export const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3))
export const clock=m=>[Math.floor(m/60),m%60].map(n=>String(n).padStart(2,'0')).join(':')
export const conflict=(items,x)=>items.find(y=>y.date===x.date&&y.start<x.end&&x.start<y.end)
export function draft(date,m=540,cat=1){
 return {id:crypto.randomUUID(),date,start:clock(m),end:clock(Math.min(m+30,1439)),cat,title:''}
}
export function nextFree(items,date,m=540){
 const day=items.filter(x=>x.date===date)
 while(m<=1424){
 const hit=conflict(day,{date,start:clock(m),end:clock(Math.min(1439,m+30))})
 if(!hit)return m
 m=minutes(hit.end)
 }
 return null
}
export function parseRows(raw,date,items){
 const rows=[],errors=[]
 for(const [index,line] of raw.split(/\r?\n/).entries()){
 if(!line.trim())continue
 const parts=line.trim().match(/^([01]?\d|2[0-3])[:.,]([0-5]\d)[\s;\-–]+(.+)$/)
 const fail=reason=>errors.push('Riga '+(index+1)+' · '+reason)
 if(!parts){fail('Usa il formato 09:00 Mario Rossi');continue}
 const m=+parts[1]*60 + +parts[2]
 const title=parts[3].replace(/\s+controllo$/i,'').trim()
 if(!title||title.length>100||m>1424){fail('Controlla nome e orario');continue}
 const row={...draft(date,m),title}
 const hit=conflict(items,row)||conflict(rows,row)
 if(hit){fail('Orario occupato da '+hit.title+' alle '+hit.start);continue}
 rows.push(row)
 }
 return {rows:rows.sort((a,b)=>a.start.localeCompare(b.start)),errors}
}
