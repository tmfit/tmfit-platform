export const normalizeName = value => String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ')
const sortedName = value => normalizeName(value).split(' ').sort().join(' ')
export function exactClient(clients, query){
 const key=sortedName(query)
 if(!key)return null
 const matches=clients.filter(c=>sortedName(c.name)===key)
 return matches.length===1?matches[0]:null
}
function distance(a,b){
 let prev=Array.from({length:b.length+1},(_,i)=>i)
 for(let i=1;i<=a.length;i++){
  const cur=[i]
  for(let j=1;j<=b.length;j++)cur[j]=Math.min(cur[j-1]+1,prev[j]+1,prev[j-1]+Number(a[i-1]!==b[j-1]))
  prev=cur
 }
 return prev[b.length]
}
function score(q,name){
 const n=normalizeName(name), words=n.split(' '), qs=q.split(' ')
 if(q===n||sortedName(q)===sortedName(n))return 0
 if(n.startsWith(q)||words.some(w=>w.startsWith(q)))return .04
 if(qs.every(t=>words.some(w=>w.startsWith(t))))return .08
 if(n.includes(q))return .12
 const d=Math.min(distance(q,n),distance(sortedName(q),sortedName(n)))/Math.max(q.length,n.length)
 const t=qs.map(part=>Math.min(...words.map(w=>w.startsWith(part)?0:distance(part,w)/Math.max(part.length,w.length)))).reduce((a,b)=>a+b,0)/qs.length
 return Math.min(d,t+.06)+.12
}
export function suggestClients(clients,query){
 const q=normalizeName(query)
 if(q.length<2)return []
 return clients.map(c=>({c,s:score(q,c.name)})).filter(x=>x.s<=(q.length<=3?.25:.48)).sort((a,b)=>a.s-b.s||a.c.name.localeCompare(b.c.name,'it')).slice(0,5).map(x=>x.c)
}

// Never use a fuzzy suggestion to associate existing appointments.
export function reconcileAppointments(items,clients,corrections){
 const confirmed=new Map(corrections.map(c=>[normalizeName(c.from),c.to]))
 let correctionsCount=0,linksCount=0
 const next=items.map(item=>{
  if(![0,1,2].includes(item.cat))return item
  const corrected=confirmed.get(normalizeName(item.title))
  const title=corrected||item.title
  const matched=exactClient(clients,title)
  if(!matched&&!corrected)return item
  if(item.tmfitClientId&&matched&&String(item.tmfitClientId)!==String(matched.id)&&!corrected)return item
  const id=matched?.id||null
  const titleChanged=title!==item.title
  const linkChanged=id!==null&&String(id)!==String(item.tmfitClientId)
  if(!titleChanged&&!linkChanged)return item
  if(titleChanged)correctionsCount++
  if(linkChanged)linksCount++
  return {...item,title,...(id!==null?{tmfitClientId:id}:{})}
 })
 return {items:next,correctionsCount,linksCount,changed:correctionsCount+linksCount>0}
}
