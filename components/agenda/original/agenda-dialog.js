import {spokenAppointment,spokenVisits} from './spoken'
import {clock,minutes,conflict} from './quick'
export const greeting='BUONGIORNO DOTTOR MATTEO, COSA POSSO FARE PER LEI?'
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim()
const types=['Prima visita','Controllo','Personal training','Personale']
const months='gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre'.split(' ')
const dayPattern=new RegExp('\\b(oggi|dopodomani|domani|lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica|\\d{1,2} (?:'+months.join('|')+')(?: \\d{4})?)\\b')
function expandDates(input){
  return input.replace(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?\b/g,(all,d,m,y)=>months[+m-1]?d+' '+months[+m-1]+(y?' '+y:''):all)
}
export const describe=r=>r.title+' · '+new Date(r.date+'T12:00').toLocaleDateString('it-IT',{weekday:'long',day:'numeric',month:'long',year:'numeric'})+' · '+r.start+'–'+r.end+' · '+types[r.cat]
function preview(rows,items){
  const next=[...items]
  for(const row of rows){
    const hit=conflict(next,row)
    if(hit)return {message:'Quell’orario è occupato da '+describe(hit)+'. Indichi un altro appuntamento.'}
    next.push(row)
  }
  return {message:rows.map(describe).join('\n')+'\nConferma l’inserimento?',pending:{kind:'confirm',rows}}
}
function matchNames(query,items){
  const tokens=new Set(norm(query).split(' '))
  const names=[...new Set(items.map(x=>x.title))]
  const full=names.filter(name=>norm(name).split(' ').every(t=>tokens.has(t)))
  return full.length?full:names.filter(name=>norm(name).split(' ').some(t=>t.length>2&&tokens.has(t)))
}
// Rank only for clarification. A suggestion never changes a visit by itself.
function similarNames(query,items){
  const words=norm(query).split(' ')
  function distance(a,b){
    let previous=Array.from({length:b.length+1},(_,i)=>i)
    for(let i=1;i<=a.length;i++){
      const current=[i]
      for(let j=1;j<=b.length;j++)
        current.push(Math.min(current[j-1]+1,previous[j]+1,previous[j-1]+Number(a[i-1]!==b[j-1])))
      previous=current
    }
    return previous[b.length]
  }
  return [...new Set(items.map(item=>item.title))].map(name=>{
    const tokens=norm(name).split(' ')
    const score=tokens.reduce((sum,t)=>sum+Math.min(...words.map(w=>distance(t,w)/Math.max(t.length,w.length))),0)/tokens.length
    return {name,score}
  }).filter(x=>x.score<=0.32).sort((a,b)=>a.score-b.score).slice(0,3).map(x=>x.name)
}
export function respond(input,items,pending){
  let raw=expandDates(input.trim()).replace(/visita di controllo/gi,'controllo').replace(/\b(?:in giorno|in data|il giorno)\s+/gi,' ').replace(/\b(?:a che ora|a quale ora)\b/gi,'quando')
  let q=norm(raw)
  if(/^(annulla|no|lascia stare)$/.test(q))return {message:'Annullato.'}
  if(pending?.kind==='confirm'&&/^(si|si conferma|conferma|confermo)$/.test(q))return {save:pending.rows}
  if(pending?.kind==='name'){
    const rows=pending.rows.map(r=>({...r}))
    const index=pending.index
    if(/^(si|esatto|corretto)$/.test(q)){if(pending.suggestion)rows[index].title=pending.suggestion}
    else rows[index].title=raw
    if(rows[index].title.trim().split(/\s+/).length<2)return {message:'Può indicare nome e cognome per esteso?',pending:{...pending,rows}}
    return verifyNames(rows,items,index+1)
  }
  if(pending?.kind==='details'){raw=pending.raw+' '+raw;q=norm(raw)}
  if(pending?.kind==='lookup')raw=pending.prefix+' '+raw
  q=norm(raw)
  if(/\b(aggiungi|inserisci|inserire|prenota|fissa|segna|metti|registra)\b/.test(q)||(!/\?|quando|quanto|quali|chi |ho |liber|disponib/.test(raw.toLowerCase())&&/\balle\b/.test(q))){
    let rows
    try{rows=spokenVisits(raw.replace(/\b(?:cliente|paziente)\s+/gi,''))}
    catch{return {message:'Mi indica nome e cognome, giorno e ora? Può aggiungere il dato mancante oppure dire “annulla”.',pending:{kind:'details',raw}}}
    return verifyNames(rows,items,0)
  }
  const dateToken=q.match(dayPattern)?.[0]
  let date
  if(dateToken){try{date=spokenAppointment('Agenda '+dateToken+' alle 12').date}catch{return {message:'Può ripetere la data?'}}}
  let names=matchNames(raw,items)
  const wantsClient=/quando|cliente|paziente|appuntamento (di|con)|viene/.test(q)
  if(names.length>1)return {message:'A quale cliente si riferisce? '+names.join(', ')+'.',pending:{kind:'lookup',prefix:'Quando ha appuntamento '+(dateToken||'')}}
  if(!names.length&&wantsClient)return {message:'Non riesco a identificare il cliente. Mi ripete nome e cognome?',pending:{kind:'lookup',prefix:'Quando ha appuntamento '+(dateToken||'')}}
  const calendarRows=items.filter(x=>(!names.length||names.includes(x.title))&&(!date||x.date===date)).sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start))
  const current=new Date()
  const dayKey=[current.getFullYear(),String(current.getMonth()+1).padStart(2,'0'),String(current.getDate()).padStart(2,'0')].join('-')
  const rows=wantsClient&&!date&&!/scors|passat|ultima|storico/.test(q)?calendarRows.filter(r=>r.date>dayKey||(r.date===dayKey&&minutes(r.end)>current.getHours()*60+current.getMinutes())):calendarRows
  if(/liber|disponib/.test(q)&&date){
    let cursor=420;const gaps=[]
    for(const row of rows){const a=Math.max(420,minutes(row.start)),b=Math.min(1260,minutes(row.end));if(a>=b)continue;if(a>cursor)gaps.push(clock(cursor)+'–'+clock(a));cursor=Math.max(cursor,b)}
    if(cursor<1260)gaps.push(clock(cursor)+'–21:00')
    return {message:gaps.length?'Fasce libere: '+gaps.join(', '):'Giornata completa.'}
  }
  if(names.length||date)return {message:rows.length?rows.map(describe).join('\n'):'Non risultano visite per questa richiesta.'}
  return {message:'Posso cercare un cliente, elencare le visite di una giornata, controllare le fasce libere o fissare un appuntamento. Che cosa desidera sapere?'}
}
function verifyNames(rows,items,start){
  for(let i=start;i<rows.length;i++){
    const matches=similarNames(rows[i].title,items)
    if(!items.some(x=>norm(x.title)===norm(rows[i].title))){
      if(matches.length===1)return {message:'Ho sentito “'+rows[i].title+'”. Intende '+matches[0]+'? Dica sì oppure ripeta nome e cognome.',pending:{kind:'name',suggestion:matches[0],rows,index:i}}
      return {message:'Ho capito “'+rows[i].title+'”. '+(matches.length?'In agenda trovo '+matches.join(', ')+'. ':'')+'È la grafia corretta? Dica “sì” oppure ripeta nome e cognome.',pending:{kind:'name',rows,index:i}}
    }
  }
  return preview(rows,items)
}
