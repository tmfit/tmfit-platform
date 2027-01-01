'use client'
import {useEffect,useRef,useState} from 'react'
import {respond,describe} from './agenda-dialog'
export default function AgendaChat({items,storeRows}){
 const [lines,setLines]=useState([]),[input,setInput]=useState(''),[working,setWorking]=useState(false),[status,setStatus]=useState('')
 const pending=useRef(null),tail=useRef(null),lock=useRef(false),voice=useRef(null)
 useEffect(()=>()=>{voice.current?.abort?.()},[])
 useEffect(()=>{tail.current?.scrollIntoView({block:'nearest'})},[lines,status])
 async function send(value){
  if(!value.trim()||lock.current)return
  lock.current=true;setWorking(true);setInput('');setLines(old=>[...old,{user:true,message:value}])
  try{const answer=respond(value,items,pending.current);if(answer.save){await storeRows(answer.save);answer.message='Inserito in agenda.\n'+answer.save.map(describe).join('\n')}pending.current=answer.pending||null;setLines(old=>[...old,{message:answer.message}])}
  catch(e){setLines(old=>[...old,{message:e.message}])}finally{lock.current=false;setWorking(false)}
 }
 async function record(){
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition
  if(!Recognition||typeof Recognition.available!=='function'){setStatus('Dettatura locale non disponibile su questo dispositivo. Puoi usare la tastiera.');return}
  try{const availability=await Recognition.available({langs:['it-IT'],processLocally:true});if(availability!=='available'){setStatus('La lingua italiana non è disponibile per la dettatura locale.');return}
   const r=new Recognition();r.lang='it-IT';r.processLocally=true;voice.current=r;setStatus('In ascolto…');r.onresult=e=>{setInput(e.results[0][0].transcript);setStatus('Controlla il testo e premi Invia.')};r.onerror=()=>setStatus('Dettatura non disponibile.');r.start()
  }catch{setStatus('Dettatura locale non disponibile.')}
 }
 return <section className="agenda-chat"><h2>Assistente personale</h2><div className="chat-log" role="log" aria-live="polite">{lines.map((l,i)=><div className={l.user?'chat-user':'chat-answer'} key={i}>{l.message}</div>)}<p role="status">{status}</p><div ref={tail}/></div><form onSubmit={e=>{e.preventDefault();send(input)}}><label>Messaggio<input value={input} onChange={e=>setInput(e.target.value)} placeholder="Quando torna Mario Rossi?"/></label><div className="row"><button type="button" className="outline" disabled={working} onClick={record}>Parla</button><button className="primary" disabled={working||!input.trim()}>Invia</button></div></form></section>
}
