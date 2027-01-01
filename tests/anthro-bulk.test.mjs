import {test} from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {FIELDS,parseAnthroWorkbook} from "../lib/anthro-history.mjs";
import {scanFolder,createClientIndex,resolveAssociation,readBulkFile,markMultipleFiles,applyExisting,classifyRows,commitPreview} from "../lib/anthro-bulk.mjs";
const require=createRequire(import.meta.url);
const XLSX=require("../public/vendor/xlsx-0.20.3.min.js");
const owner="coach-test";
const clients=[
 {id:1,professional_id:owner,first_name:"Mario",last_name:"Rossi"},
 {id:2,professional_id:owner,first_name:"Luisa",last_name:"Bianchi"},
 {id:3,professional_id:owner,first_name:"Andrea",last_name:"Verdi"},
 {id:4,professional_id:owner,first_name:"Andrea",last_name:"Verdi"},
 {id:5,professional_id:"other-coach",first_name:"Mario",last_name:"Rossi"}
];
const index=createClientIndex(clients,owner);
const header=["Data",...FIELDS.map(f=>f[0]),"Note"];
function workbook(patient,visits=[["2026-12-01",70],["2026-12-20",71]]){
 const wb=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([["Nome e Cognome",patient],["Sesso","M"],["Età",30],["Altezza (cm)",175]]),"ANAGRAFICA");
 XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([header,...visits]),"DATABASE");
 return wb;
}
function makeFile(folder,patient,visits,name="Inserimento storico dati.xlsx",sub=""){
 const arr=XLSX.write(workbook(patient,visits),{bookType:"xlsx",type:"array"});
 return {name,size:arr.byteLength,webkitRelativePath:`CLIENTI/${folder}/${sub?sub+"/":""}${name}`,arrayBuffer:async()=>arr};
}
async function scan(files,existing=new Map()){
 const result=scanFolder(files);
 return applyExisting(markMultipleFiles(await Promise.all(result.candidates.map(c=>readBulkFile(c,XLSX,index)))),existing);
}
test("recursive selection ignores every other file and accepts case/suffix variants",()=>{
 const good=makeFile("Mario Rossi","Mario Rossi",undefined,"INSERIMENTO STORICO DATI (1).XLSX","Visite/Storico");
 const ignored={name:"Dieta.pdf",size:1,webkitRelativePath:"CLIENTI/Mario Rossi/Dieta.pdf",arrayBuffer:()=>{throw Error("must not read")}};
 const temporary={...ignored,name:"~$Inserimento storico dati.xlsx"};
 const result=scanFolder([good,ignored,temporary]);
 assert.equal(result.ignored,2);assert.equal(result.candidates[0].folder,"Mario Rossi");assert.equal(result.candidates.length,1);
});
test("association requires unique exact owner profile for both identities",()=>{
 assert.equal(resolveAssociation(index,"Rossi Mario","mario rossi").client.id,1);
 assert.equal(resolveAssociation(index,"Mario Rossi","Luisa Bianchi").client,undefined);
 assert.equal(resolveAssociation(index,"Andrea Verdi","Andrea Verdi").client,undefined);
 assert.equal(resolveAssociation(index,"Marlo Rossi","Mario Rossi").client,undefined);
 assert.equal(resolveAssociation(index,"Mario Rossi","").client,undefined);
});
test("real SheetJS parser reads synthetic visits; repeat date or invalid rows block",async()=>{
 const good=await scan([makeFile("Mario Rossi","Mario Rossi")]);
 assert.equal(good[0].status,"ready");assert.equal(good[0].fresh.length,2);
 assert.equal(good[0].fresh[0].measurements.weight_kg,70);
 const bad=await scan([makeFile("Mario Rossi","Mario Rossi",[["2026-12-01",70],["2026-12-01",72]])]);
 assert.equal(bad[0].status,"blocked");
 const blank=await scan([makeFile("Mario Rossi","Mario Rossi",[])]);
 assert.equal(blank[0].status,"empty");
});
test("identical existing visits skipped; conflicting visits block whole file",async()=>{
 const parsed=parseAnthroWorkbook(XLSX,workbook("Mario Rossi"));
 const [v1,v2]=parsed.rows;
 const plan=classifyRows(parsed.rows,[v1]);
 assert.equal(plan.fresh.length,1);assert.equal(plan.duplicates.length,1);
 const ready=await scan([makeFile("Mario Rossi","Mario Rossi")],new Map([["1",[v1]]]));
 assert.equal(ready[0].status,"ready");assert.equal(ready[0].fresh.length,1);
 const duplicate=await scan([makeFile("Mario Rossi","Mario Rossi")],new Map([["1",[v1,v2]]]));
 assert.equal(duplicate[0].status,"duplicate");
 const conflict=await scan([makeFile("Mario Rossi","Mario Rossi")],new Map([["1",[{...v1,measurements:{weight_kg:90}}]]]));
 assert.equal(conflict[0].status,"conflict");
});
test("multiple workbook sources for one client block both even across nested folders",async()=>{
 const records=await scan([makeFile("Mario Rossi","Mario Rossi"),makeFile("Rossi Mario","Mario Rossi",undefined,"Inserimento storico dati(2).xlsx","Backup")]);
 assert.ok(records.every(r=>r.status==="blocked"));
});
test("no association for blank/mismatched spreadsheet, no account, wrong root or oversized file",async()=>{
 const records=await scan([
  makeFile("Luisa Bianchi","Mario Rossi"),makeFile("Andrea Verdi","Andrea Verdi"),
  makeFile("Nessun Account","Nessun Account"),makeFile("Mario Rossi","")
 ]);
 assert.ok(records.every(r=>r.status==="blocked"));
 const good=makeFile("Mario Rossi","Mario Rossi");
 const bad={...good,webkitRelativePath:"CLIENTI/Inserimento storico dati.xlsx"};
 assert.equal((await scan([bad]))[0].status,"blocked");
 const huge={...good,size:11*1024*1024,arrayBuffer:()=>{throw Error("must not read")}};
 assert.equal((await scan([huge]))[0].status,"blocked");
});
test("commit writes only selected, reviewed new rows; second run inserts nothing",async()=>{
 const records=await scan([makeFile("Mario Rossi","Mario Rossi"),makeFile("Luisa Bianchi","Luisa Bianchi")]);
 const store=new Map(),written=[];
 const insert=async rows=>{written.push(...rows);for(const r of rows){const a=store.get(r.client_id)||[];a.push(r);store.set(r.client_id,a);}};
 const args={records,selected:new Set([records[0].key]),index,professionalId:owner,loadExisting:async id=>store.get(id)||[],insert};
 assert.equal(written.length,0);
 const result=await commitPreview(args);
 assert.equal(result[0].count,2);assert.equal(written.length,2);assert.ok(written.every(r=>r.client_id===1&&r.professional_id===owner));
 const again=await commitPreview(args);
 assert.equal(again[0].status,"duplicate");assert.equal(written.length,2);
});
test("new conflicting data, changed association, and concurrent duplicate never overwrite",async()=>{
 const records=await scan([makeFile("Mario Rossi","Mario Rossi")]),selected=new Set([records[0].key]);
 let writes=0;
 const base={records,selected,index,professionalId:owner,insert:async()=>{writes++;}};
 const conflict=await commitPreview({...base,loadExisting:async()=>[{measurement_date:"2026-12-01",measurements:{weight_kg:99}}]});
 assert.equal(conflict[0].status,"conflict");assert.equal(writes,0);
 const moved=await commitPreview({...base,index:createClientIndex([{...clients[0],id:99}],owner),loadExisting:async()=>[]});
 assert.equal(moved[0].status,"failed");assert.equal(writes,0);
 const concurrent=await commitPreview({...base,loadExisting:async()=>[],insert:async()=>{throw {code:"23505"}}});
 assert.equal(concurrent[0].status,"failed");
});
test("commit does not save when not selected or cancelled",async()=>{
 const records=await scan([makeFile("Mario Rossi","Mario Rossi")]);
 const opts={records,selected:new Set(),index,professionalId:owner,loadExisting:async()=>[],insert:async()=>{throw Error("must not write")}};
 assert.deepEqual(await commitPreview(opts),[]);
 assert.deepEqual(await commitPreview({...opts,selected:new Set([records[0].key]),isCancelled:()=>true}),[]);
});

test("every clinical field and date survives XLSX decoding and verified persistence without crossover",async()=>{
 const values=[72.45,99.1,110.2,32.3,81.4,94.5,55.6,10.7,11.8,12.9,13.1,14.2,15.3,16.4,94.4,1.052,20.23,79.77,23.65];
 const measurements=Object.fromEntries(FIELDS.map(([,key],i)=>[key,values[i]]));
 Object.assign(measurements,{source_sex:"M",source_workbook_age:30,source_height_cm:175,notes:"Nota di prova"});
 const records=await scan([
  makeFile("Mario Rossi","Mario Rossi",[["18/12/2026",...values,"Nota di prova"]]),
  makeFile("Luisa Bianchi","Luisa Bianchi",[[46374,81.2]])
 ]);
 assert.equal(records[0].fresh[0].measurement_date,"2026-12-18");
 assert.deepEqual(records[0].fresh[0].measurements,measurements);
 assert.equal(records[1].fresh[0].measurement_date,"2026-12-18");
 const store=new Map();
 const result=await commitPreview({records,selected:new Set(records.map(r=>r.key)),index,professionalId:owner,loadExisting:async id=>store.get(id)||[],insert:async rows=>{store.set(rows[0].client_id,structuredClone(rows));}});
 assert.ok(result.every(r=>r.status==="saved"&&r.count===1));
 assert.deepEqual(store.get(1)[0].measurements,measurements);
 assert.equal(store.get(2)[0].measurements.weight_kg,81.2);
});
test("write acknowledgement alone is not success if stored values differ or cannot be read",async()=>{
 const records=await scan([makeFile("Mario Rossi","Mario Rossi")]);
 let wrote=false;
 const args={records,selected:new Set([records[0].key]),index,professionalId:owner,insert:async()=>{wrote=true;}};
 const mismatch=await commitPreview({...args,loadExisting:async()=>wrote?[{measurement_date:"2026-12-01",measurements:{weight_kg:999}}]:[]});
 assert.equal(mismatch[0].status,"unverified");assert.equal(mismatch[0].count,0);
 wrote=false;
 const offline=await commitPreview({...args,loadExisting:async()=>{if(wrote)throw Error("offline");return [];}});
 assert.equal(offline[0].status,"unverified");assert.equal(offline[0].count,0);
});
