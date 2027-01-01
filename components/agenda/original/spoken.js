import {clock,draft} from './quick'
const months='gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre'.split(' ')
const weekdays='domenica lunedi martedi mercoledi giovedi venerdi sabato'.split(' ')
const numbers='zero una due tre quattro cinque sei sette otto nove dieci undici dodici tredici quattordici quindici sedici diciassette diciotto diciannove venti ventuno ventidue ventitre'.split(' ')
const fold=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
const iso=d=>[d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-')
export function spokenAppointment(text,now=new Date()){
  const dayWords=[...numbers,'ventiquattro','venticinque','ventisei','ventisette','ventotto','ventinove','trenta','trentuno']
  const phrase=text.replace(/\b(luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì])\s*al{1,2}e(?=\s+\d)/gi,'$1 alle').trim().replace(/[.!?]+$/,'')
    .replace(/(\p{L}+)\s+(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\b/giu,(all,num,month)=>{
      const value=dayWords.indexOf(fold(num))
      return value>0?value+' '+month:all
    })
  const folded=fold(phrase)
  const datePattern=/\b(oggi|dopodomani|domani|\d{1,2}\s+(?:gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)(?:\s+\d{4})?|lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica)\b/
  const dateMatch=folded.match(datePattern)
  const timeMatch=folded.match(/\b(?:alle(?:\s+ore)?|ore|all['’])\s*([a-z0-9]+)(?:[:., ]+(?:e\s+)?(mezza|mezzo|quindici|trenta|quarantacinque|un quarto|\d{1,2}))?\b/)
  if(!dateMatch||!timeMatch)throw Error('Manca una data o un orario riconoscibile. Puoi correggere la trascrizione.')
  let title=phrase
  for(const part of [dateMatch,timeMatch].sort((a,b)=>b.index-a.index))
    title=title.slice(0,part.index)+' '+title.slice(part.index+part[0].length)
  title=title.replace(/\b(?:aggiungi|inserisci|prenota|fissa|metti|segna)(?:mi)?\b/ig,' ')
    .replace(/\b(?:(?:un|una)\s+)?(?:prima visita|visita|controllo|appuntamento)\b/ig,' ')
    .replace(/(?:^[\s,.:;-]*(?:in agenda|inserire|per|con|a|il|giorno)\b)+/ig,' ')
    .replace(/(?:\b(?:per|il|giorno|con)\s*)*[\s,.:;-]+$/ig,'').replace(/^[\s,.:;-]+/,'').replace(/\s+/g,' ').trim()
  const match=[null,dateMatch[1],timeMatch[1],timeMatch[2]]
  const [,day,hour,minute]=match
  const h=/^\d+$/.test(hour)?Number(hour):(hour==='uno'?1:numbers.indexOf(hour))
  const m=({mezza:30,mezzo:30,trenta:30,quindici:15,quarantacinque:45,'un quarto':15})[minute]??Number(minute||0)
  if(!title||!Number.isFinite(m)||h<0||h>23||m>59)throw Error('Controlla nome e orario.')
  const date=new Date(now.getFullYear(),now.getMonth(),now.getDate(),12)
  if(/^\d/.test(day)){
    const [n,month,year]=day.split(' '), index=months.indexOf(month)
    date.setFullYear(Number(year)||now.getFullYear(),index,Number(n))
    if(index<0||date.getMonth()!==index)throw Error('Controlla la data.')
    if(!year&&iso(date)<iso(now))date.setFullYear(date.getFullYear()+1)
  }else{
    const offset=({oggi:0,domani:1,dopodomani:2})[day]??((weekdays.indexOf(day)-date.getDay()+7)%7)
    date.setDate(date.getDate()+offset)
  }
  const first=/prima visita/i.test(phrase)
  const end=h*60+m+(first?60:30)
  if(end>1439)throw Error('La visita supera la fine della giornata.')
  return {...draft(iso(date),h*60+m,first?0:1),end:clock(end),title}
}

export function spokenVisits(text){
  const normalized=text.replace(/\b(\d{1,2})\s*[,]\s*(\d{2})\b/g,'$1:$2')
  const phrases=normalized.split(/\s*(?:;|\bpoi\b|\be inoltre\b)\s*/i).filter(Boolean)
  if(!phrases.length)throw Error('Non ho capito la frase. Registra di nuovo.')
  return phrases.map(phrase=>{
    const clean=phrase.trim().replace(/,?\s+della durata di /i,' per ').replace(/,?\s+di (mezz['’ ]ora|un['’ ]ora|\d+ minuti)\s*$/i,' per $1').replace(/[.,!?]+$/,'')
    const duration=clean.match(/\s*[, ]+(?:per |durata (?:di )?)(?:(\d+|trenta|sessanta|quaranta|quarantacinque) minuti|(?:un.ora|mezz.ora))$/i)
    const row=spokenAppointment(duration?clean.slice(0,duration.index):clean)
    if(duration){
      const amount=Number(duration[1])||({trenta:30,sessanta:60,quaranta:40,quarantacinque:45})[duration[1]]||(/mezz/i.test(duration[0])?30:60)
      const end=Number(row.start.slice(0,2))*60+Number(row.start.slice(3))+amount
      if(amount<15||end>1439)throw Error('Controlla la durata della visita.')
      row.end=String(Math.floor(end/60)).padStart(2,'0')+':'+String(end%60).padStart(2,'0')
    }
    return row
  })
}
