export const FIELDS=[
 ["Peso","weight_kg"],["Petto","chest_cm"],["Spalle","shoulders_cm"],["Braccio","right_arm_cm"],
 ["Addome","abdomen_cm"],["Fianco","hips_cm"],["Coscia","right_thigh_cm"],
 ["Sottoscapolare","subscapular_mm"],["Ascellare","axillary_mm"],["Pettorale","chest_fold_mm"],
 ["Tricipitale","triceps_mm"],["Fianco Plica","suprailiac_mm"],["Addome Plica","abdominal_fold_mm"],["Coscia Plica","thigh_fold_mm"],
 ["Somma Pliche","source_sum_mm"],["Densità","source_density"],["%BF","source_bf_pct"],["%FFM","source_ffm_pct"],["BMI","source_bmi"]
];
export const clean=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
const blank=v=>v==null||(typeof v==="string"&&!v.trim());
function number(v){if(blank(v))return null;if(typeof v==="string"&&!/^\s*\d+(?:[.,]\d+)?\s*$/.test(v))return NaN;return typeof v==="number"?v:typeof v==="string"?Number(v.trim().replace(",",".")):NaN;}
function dateKey(v,XLSX,mode1904){
 let y,m,d;if(v instanceof Date){y=v.getUTCFullYear();m=v.getUTCMonth()+1;d=v.getUTCDate();}
 else if(typeof v==="number"){const z=XLSX.SSF.parse_date_code(v,{date1904:mode1904});if(!z)return null;({y,m,d}=z);}
 else {const s=String(v??"").trim();let a=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);if(a){[,y,m,d]=a.map(Number)}else{a=s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);if(!a)return null;[,d,m,y]=a.map(Number)}}
 const dt=new Date(Date.UTC(y,m-1,d));if(dt.getUTCFullYear()!==y||dt.getUTCMonth()+1!==m||dt.getUTCDate()!==d||y<1900||y>2100)return null;
 return dt.toISOString().slice(0,10);
}
export function parseAnthroWorkbook(XLSX,wb){
 const name=wb.SheetNames.find(x=>clean(x)==="anagrafica"),db=wb.SheetNames.find(x=>clean(x)==="database");
 if(!name||!db)throw Error("Sono necessari i fogli ANAGRAFICA e DATABASE.");
 const a=XLSX.utils.sheet_to_json(wb.Sheets[name],{header:1,defval:null,raw:true});
 const val=label=>a.find(r=>clean(r[0])===clean(label))?.[1]??null;
 const patient=String(val("Nome e Cognome")??"").trim(),sex=String(val("Sesso")??"").trim(),age=number(val("Età")),height=number(val("Altezza (cm)"));
 const rows=XLSX.utils.sheet_to_json(wb.Sheets[db],{header:1,defval:null,raw:true,blankrows:true});
 if(rows.length>5001)throw Error("Il file supera il limite di 5.000 righe.");
 const header=rows[0]?.map(clean)||[];
 for(const k of ["Data",...FIELDS.slice(0,14).map(f=>f[0]),"Note"])if(!header.includes(clean(k)))throw Error("Colonna mancante: "+k);
 const idx=k=>header.indexOf(clean(k));const read=(r,k)=>r[idx(k)]??null;
 const output=[],issues=[],seen=new Set(),date1904=Boolean(wb.Workbook?.WBProps?.date1904);
 for(let i=1;i<rows.length;i++){
  const r=rows[i]||[],raw=FIELDS.slice(0,14).map(([k])=>read(r,k)),note=read(r,"Note");
  if(blank(read(r,"Data"))&&raw.every(blank)&&blank(note))continue;
  const date=dateKey(read(r,"Data"),XLSX,date1904);
  if(!date){issues.push("Riga "+(i+1)+": data non valida.");continue;}
  if(seen.has(date)){issues.push("Riga "+(i+1)+": visita duplicata ("+date+").");continue;}seen.add(date);
  if(raw.every(blank)){issues.push("Riga "+(i+1)+": nessuna misurazione.");continue;}
  const values={};let bad=false;
  for(let j=0;j<FIELDS.length;j++){
    const [label,key]=FIELDS[j],v=number(read(r,label));
    if(v===null)continue;
    if(!Number.isFinite(v)||v<0||(j<14&&v===0)||(["source_bf_pct","source_ffm_pct"].includes(key)&&v>100)){
     if(j<14){issues.push("Riga "+(i+1)+": valore non valido per "+label+".");bad=true}
     continue;
    }
    values[key]=v;
  }
  if(bad)continue;
  if(sex)values.source_sex=sex;
  if(Number.isFinite(age)&&age!==null&&age>0)values.source_workbook_age=age;
  if(Number.isFinite(height)&&height!==null&&height>0)values.source_height_cm=height;
  if(!blank(note)){if(String(note).length>4000){issues.push("Riga "+(i+1)+": note troppo lunghe.");continue;}values.notes=String(note);}
  output.push({measurement_date:date,measurements:values});
 }
 return {patient,rows:output.sort((a,b)=>a.measurement_date.localeCompare(b.measurement_date)),issues};
}
export const same=(a,b)=>JSON.stringify(Object.entries(a||{}).sort(([x],[y])=>x.localeCompare(y)))===JSON.stringify(Object.entries(b||{}).sort(([x],[y])=>x.localeCompare(y)));
