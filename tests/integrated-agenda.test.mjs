import {test} from "node:test";
import assert from "node:assert/strict";
import {validateAppointment,planImport,exactClient,localToday,startWeek,endTime,readPersonalAgenda} from "../lib/integrated-agenda.mjs";
const clients=[{id:1,name:"Persona Test"},{id:2,name:"Cliente Due"},{id:3,name:"Omonimo Test"},{id:4,name:"Omonimo Test"}];
const row={id:"old-1",title:"Test Persona",date:"2027-01-05",start:"09:00",end:"09:30",cat:1};
test("archive exact unique matching, reordered names, mislinked IDs and unresolved visits",()=>{
 assert.equal(validateAppointment(row,clients,{importing:true}).clientId,1);
 assert.equal(validateAppointment({...row,tmfitClientId:2},clients,{importing:true}).clientId,null);
 assert.equal(validateAppointment({...row,title:"Omonimo Test"},clients,{importing:true}).clientId,null);
 assert.equal(validateAppointment({...row,cat:3},clients,{importing:true}).clientId,null);
 assert.equal(validateAppointment({...row,title:"New Patient"},clients,{importing:true}).clientId,null);
 assert.throws(()=>validateAppointment({...row,clientId:2},clients));
});
test("import is repeatable and changed stable IDs conflict without overwriting",()=>{
 const a=planImport([row,{...row,id:"old-2",title:"Other Patient"}],[],clients);
 assert.deepEqual(a.map(x=>x.status),["ready","ready"]);
 assert.deepEqual(planImport([row,{...row,id:"new-id"}],a.map(x=>x.row),clients).map(x=>x.status),["duplicate","duplicate"]);
 assert.equal(planImport([{...row,start:"08:30"}],a.map(x=>x.row),clients)[0].status,"conflict");
 assert.equal(planImport([{...row,date:"2027-02-31"}],[],clients)[0].status,"invalid");
});
test("Italian day, Monday and default duration",()=>{assert.equal(localToday(new Date("2027-01-01T23:30:00Z")),"2027-01-02");assert.equal(startWeek("2027-01-05"),"2027-01-04");assert.equal(endTime("09:00",30),"09:30");});

test("unique association for new client appointments",()=>{
 const directory=[{id:8,name:"Cliente Uno"},{id:47,name:"Cliente Due"}];
 const saved=validateAppointment({...row,title:"Cliente Due"},directory);
 assert.equal(saved.clientId,47);
 assert.equal(validateAppointment({...row,title:"Cliente Duu"},directory).clientId,null);
 assert.equal(validateAppointment({...row,title:"Cliente Due",cat:3},directory).clientId,null);
 assert.throws(()=>validateAppointment({...row,title:"Cliente Due",clientId:8},directory));
});

test("personal agenda uses only safe fields and leaves authorization to RLS",async()=>{
 const calls=[];const query={select(fields){calls.push(fields);return this},order(){return this},range(){return Promise.resolve({data:[{id:"visit",appointment_date:"2027-01-06",start_time:"09:00:00",end_time:"09:30:00",category:1}],error:null})}};
 const db={from(table){assert.equal(table,"tmfit_integrated_appointments");return query}};
 assert.deepEqual(await readPersonalAgenda(db),{appointments:[{id:"visit",date:"2027-01-06",start:"09:00",end:"09:30",cat:1}],connected:true});
 assert.deepEqual(calls,["id,appointment_date,start_time,end_time,category"]);
 query.range=()=>Promise.resolve({error:new Error("denied")});await assert.rejects(readPersonalAgenda(db),/denied/);
});
