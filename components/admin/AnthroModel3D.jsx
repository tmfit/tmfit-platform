"use client";
import {useEffect,useRef,useState} from "react";
import {BODY_MODELS} from "./Anthro3DAsset";

const VERTEX=`
attribute vec3 aPosition;
attribute vec3 aNormal;
uniform vec3 uTarget;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uForward;
uniform vec2 uScale;
varying vec3 vNormal;
void main(){
 vec3 p=aPosition-uTarget;
 gl_Position=vec4(dot(p,uRight)*uScale.x,dot(p,uUp)*uScale.y,-dot(p,uForward)*0.46,1.0);
 vNormal=vec3(dot(aNormal,uRight),dot(aNormal,uUp),dot(aNormal,uForward));
}`;
const FRAGMENT=`
precision mediump float;
varying vec3 vNormal;
uniform vec3 uColor;
uniform float uAccent;
uniform float uOpacity;
void main(){
 vec3 n=normalize(vNormal);
 vec3 light=normalize(vec3(-0.55,0.78,1.0));
 float diffuse=max(dot(n,light),0.0);
 float fill=max(dot(n,normalize(vec3(0.7,-0.15,0.6))),0.0);
 float rim=pow(1.0-clamp(n.z,0.0,1.0),2.2);
 float spec=pow(max(dot(n,normalize(vec3(-0.25,0.35,1.0))),0.0),25.0);
 vec3 body=uColor*(0.39+0.49*diffuse+0.11*fill)+vec3(0.12,0.16,0.20)*rim+vec3(0.11)*spec;
 vec3 accent=uColor*(0.85+0.15*diffuse);
 gl_FragColor=vec4(mix(body,accent,uAccent),uOpacity);
}`;
const TAU=Math.PI*2;
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const mul=(a,s)=>a.map(v=>v*s);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>{const d=Math.hypot(...a)||1;return mul(a,1/d)};
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const wrapAngle=(from,to)=>from+((to-from+Math.PI)%TAU+TAU)%TAU-Math.PI;
const bytes=s=>{const a=atob(s),arr=new Uint8Array(a.length);for(let i=0;i<a.length;i++)arr[i]=a.charCodeAt(i);return arr};
export function decodeBody(data){
 const p=bytes(data.positions),n=bytes(data.normals),i=bytes(data.indices);
 const a=new DataView(p.buffer),b=new DataView(i.buffer),positions=new Float32Array(p.byteLength/2),normals=new Float32Array(n.byteLength),indices=new Uint16Array(i.byteLength/2);
 for(let j=0;j<positions.length;j++)positions[j]=a.getInt16(j*2,true)/10000;
 for(let j=0;j<normals.length;j++)normals[j]=(n[j]>127?n[j]-256:n[j])/127;
 for(let j=0;j<indices.length;j++)indices[j]=b.getUint16(j*2,true);
 return {positions,normals,indices};
}
export function tubeGeometry(points,radius=.0034){
 const positions=[],normals=[],indices=[],sides=10;
 for(let i=0;i<points.length;i++){
  const p=points[i],t=norm(sub(points[(i+1)%points.length],points[(i+points.length-1)%points.length]));
  const ref=Math.abs(t[1])<.9?[0,1,0]:[0,0,1],a=norm(cross(t,ref)),b=norm(cross(t,a));
  for(let j=0;j<sides;j++){
   const theta=j*TAU/sides,n=add(mul(a,Math.cos(theta)),mul(b,Math.sin(theta)));
   positions.push(...add(p,mul(n,radius)));normals.push(...n);
   const v=i*sides+j,w=i*sides+(j+1)%sides,k=((i+1)%points.length)*sides+j,l=((i+1)%points.length)*sides+(j+1)%sides;
   indices.push(v,k,w,w,k,l);
  }
 }
 return {positions:new Float32Array(positions),normals:new Float32Array(normals),indices:new Uint16Array(indices)};
}
export function pointGeometry(center,radius=.0088){
 const positions=[],normals=[],indices=[],rows=12,cols=20;
 for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
  const theta=i*Math.PI/rows,phi=j*TAU/cols,n=[Math.sin(theta)*Math.cos(phi),Math.cos(theta),Math.sin(theta)*Math.sin(phi)];
  positions.push(...add(center,mul(n,radius)));normals.push(...n);
  if(i<rows&&j<cols){const a=i*(cols+1)+j,b=a+cols+1;indices.push(a,b,a+1,a+1,b,b+1)}
 }
 return {positions:new Float32Array(positions),normals:new Float32Array(normals),indices:new Uint16Array(indices)};
}
function program(gl){
 const compile=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const e=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error(e||"Shader non disponibile");}return s};
 const v=compile(gl.VERTEX_SHADER,VERTEX),f=compile(gl.FRAGMENT_SHADER,FRAGMENT),p=gl.createProgram();
 gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);gl.deleteShader(v);gl.deleteShader(f);
 if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p)||"Motore 3D non disponibile");
 return p;
}
function bufferGeometry(gl,geo){
 const make=(target,arr)=>{const b=gl.createBuffer();gl.bindBuffer(target,b);gl.bufferData(target,arr,gl.STATIC_DRAW);return b};
 return {p:make(gl.ARRAY_BUFFER,geo.positions),n:make(gl.ARRAY_BUFFER,geo.normals),i:make(gl.ELEMENT_ARRAY_BUFFER,geo.indices),count:geo.indices.length};
}
function createScene(canvas,asset,initialKey,onFailure){
 const gl=canvas.getContext("webgl",{alpha:true,antialias:true,premultipliedAlpha:false,preserveDrawingBuffer:false,powerPreference:"high-performance"});
 if(!gl)throw Error("WebGL non disponibile");
 const p=program(gl);gl.useProgram(p);
 const a={position:gl.getAttribLocation(p,"aPosition"),normal:gl.getAttribLocation(p,"aNormal")};
 const u=Object.fromEntries(["Target","Right","Up","Forward","Scale","Color","Accent","Opacity"].map(k=>[k,gl.getUniformLocation(p,"u"+k)]));
 const body=bufferGeometry(gl,decodeBody(asset)),markers={};
 for(const [key,m] of Object.entries(asset.markers)){
  // The chest tape passes around the rib cage, underneath the arms, not around the upper arms.
  const path=key==="chest_cm"?m.points.map(([x,y,z])=>{const radius=Math.hypot(x,z),limit=radius/Math.max(1e-6,Math.hypot(x/.171,z/.135)),scale=Math.min(1,limit/Math.max(radius,1e-6));return [x*scale,y,z*scale]}):m.points;
  markers[key]={geo:bufferGeometry(gl,path?tubeGeometry(path):pointGeometry(m.point)),color:m.point?[1,.18,.22]:[.30,.98,.85]};
 }
 gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.clearColor(0,0,0,0);
 let current={angle:0,zoom:1.04,target:[0,.90,0]},desired={...current,target:[...current.target]},active="",lastMarker="",fadeStart=0,lastTime=0,frame=0,destroyed=false,drag=null;
 const motion=window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches?0:1;
 function schedule(){if(!frame&&!destroyed)frame=requestAnimationFrame(draw)}
 function setMeasure(key){
  const m=asset.markers[key];if(key===active)return;if(!m&&key!=="")return;
  lastMarker=active;active=key;fadeStart=performance.now();desired=m?{angle:wrapAngle(current.angle,m.angle*Math.PI/180),zoom:m.zoom,target:m.target.slice()}:{angle:wrapAngle(current.angle,0),zoom:1.04,target:[0,.90,0]};schedule();
 }
 function rotate(delta){desired.angle+=delta;schedule()}
 function zoom(factor){desired.zoom=clamp(desired.zoom*factor,.83,3.0);schedule()}
 function resize(){
  const rect=canvas.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,1.6,Math.sqrt(1500000/Math.max(1,rect.width*rect.height)));
  const w=Math.max(1,Math.round(rect.width*dpr)),h=Math.max(1,Math.round(rect.height*dpr));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  return {w,h};
 }
 function renderGeo(g,color,accent,opacity){
  gl.uniform3fv(u.Color,color);gl.uniform1f(u.Accent,accent);gl.uniform1f(u.Opacity,opacity);
  gl.bindBuffer(gl.ARRAY_BUFFER,g.p);gl.enableVertexAttribArray(a.position);gl.vertexAttribPointer(a.position,3,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ARRAY_BUFFER,g.n);gl.enableVertexAttribArray(a.normal);gl.vertexAttribPointer(a.normal,3,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,g.i);gl.drawElements(gl.TRIANGLES,g.count,gl.UNSIGNED_SHORT,0);
 }
 function draw(now){
  frame=0;if(destroyed)return;
  const dt=lastTime?Math.min(50,Math.max(1,now-lastTime)):16.7;lastTime=now;
  const easing=motion?1-Math.exp(-dt/145):1;
  current.angle+=(desired.angle-current.angle)*easing;current.zoom+=(desired.zoom-current.zoom)*easing;
  current.target=current.target.map((v,i)=>v+(desired.target[i]-v)*easing);
  const {w,h}=resize(),pitch=.025,angle=current.angle,forward=[Math.sin(angle)*Math.cos(pitch),Math.sin(pitch),Math.cos(angle)*Math.cos(pitch)],right=[Math.cos(angle),0,-Math.sin(angle)],up=cross(forward,right);
  const halfHeight=1.02/current.zoom,halfWidth=halfHeight*w/h;
  gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(p);
  gl.uniform3fv(u.Target,current.target);gl.uniform3fv(u.Right,right);gl.uniform3fv(u.Up,up);gl.uniform3fv(u.Forward,forward);gl.uniform2f(u.Scale,1/halfWidth,1/halfHeight);
  gl.depthMask(true);renderGeo(body,[.73,.80,.85],0,1);
  // Marker depth test remains enabled: the body hides the rear half of each real 3D band.
  gl.depthMask(false);const fade=motion?clamp((now-fadeStart)/380,0,1):1,alpha=fade*fade*(3-2*fade);
  if(lastMarker&&alpha<1&&markers[lastMarker])renderGeo(markers[lastMarker].geo,markers[lastMarker].color,1,1-alpha);
  if(active&&markers[active])renderGeo(markers[active].geo,markers[active].color,1,alpha);
  gl.depthMask(true);
  if(Math.abs(desired.angle-current.angle)>.0005||Math.abs(desired.zoom-current.zoom)>.001||Math.hypot(...sub(desired.target,current.target))>.0005||alpha<1)schedule();else lastTime=0;
 }
 function down(e){if(e.button!==0&&e.button!==2)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,last:e.clientX,moved:false,button:e.button};canvas.setPointerCapture?.(e.pointerId);canvas.style.cursor="grabbing"}
 function move(e){if(!drag||drag.id!==e.pointerId)return;const dx=e.clientX-drag.last;if(Math.abs(e.clientX-drag.x)+Math.abs(e.clientY-drag.y)>5)drag.moved=true;if(drag.moved)rotate(-dx*.008);drag.last=e.clientX}
 function up(e){if(!drag||drag.id!==e.pointerId)return;if(!drag.moved){const rect=canvas.getBoundingClientRect();rotate(drag.button===2?Math.PI/4:e.clientX-rect.left<rect.width/2?-Math.PI/4:Math.PI/4)}drag=null;canvas.style.cursor="grab";try{canvas.releasePointerCapture?.(e.pointerId)}catch{}}
 function cancel(){drag=null;canvas.style.cursor="grab"}
 function wheel(e){e.preventDefault();zoom(Math.exp(-e.deltaY*.0012))}
 function context(e){e.preventDefault()}
 function key(e){if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();e.stopPropagation();rotate(e.key==="ArrowLeft"?-Math.PI/4:Math.PI/4)}else if(e.key==="+"||e.key==="="||e.key==="-"){e.preventDefault();zoom(e.key==="-"?.87:1.15)}}
 function lost(e){e.preventDefault();destroyed=true;if(frame)cancelAnimationFrame(frame);onFailure("Il contesto grafico 3D è stato interrotto. Riapri la presentazione.")}
 const ro=typeof ResizeObserver!=="undefined"?new ResizeObserver(schedule):null;ro?.observe(canvas);
 canvas.addEventListener("pointerdown",down);canvas.addEventListener("pointermove",move);canvas.addEventListener("pointerup",up);canvas.addEventListener("pointercancel",cancel);canvas.addEventListener("wheel",wheel,{passive:false});canvas.addEventListener("contextmenu",context);canvas.addEventListener("keydown",key);canvas.addEventListener("webglcontextlost",lost);
 setMeasure(initialKey);schedule();
 return {setMeasure,dispose(){destroyed=true;if(frame)cancelAnimationFrame(frame);ro?.disconnect();canvas.removeEventListener("pointerdown",down);canvas.removeEventListener("pointermove",move);canvas.removeEventListener("pointerup",up);canvas.removeEventListener("pointercancel",cancel);canvas.removeEventListener("wheel",wheel);canvas.removeEventListener("contextmenu",context);canvas.removeEventListener("keydown",key);canvas.removeEventListener("webglcontextlost",lost);for(const g of [body,...Object.values(markers).map(m=>m.geo)]){gl.deleteBuffer(g.p);gl.deleteBuffer(g.n);gl.deleteBuffer(g.i)}gl.deleteProgram(p)}};
}

export default function AnthroModel3D({sex,metricKey}){
 const canvas=useRef(null),scene=useRef(null),latestKey=useRef(metricKey),[error,setError]=useState("");
 latestKey.current=metricKey;
 useEffect(()=>{
  setError("");try{scene.current=createScene(canvas.current,BODY_MODELS[sex==="F"?"F":"M"],latestKey.current,setError)}catch(e){setError("Visualizzazione 3D non disponibile in questo browser. Verifica l’accelerazione hardware di Chrome.")}
  return()=>{scene.current?.dispose();scene.current=null}
 },[sex]);
 useEffect(()=>{scene.current?.setMeasure(metricKey)},[metricKey]);
 return <div className="relative min-h-0 min-w-0 overflow-hidden rounded-3xl" style={{height:"100%",minHeight:480,background:"radial-gradient(ellipse at 50% 45%,#1d3344 0%,#101e2b 40%,#09131f 74%)"}}>
  <canvas ref={canvas} tabIndex={0} aria-label="Modello anatomico tridimensionale. Trascina o clicca ai lati per ruotare; usa la rotellina per ingrandire." style={{width:"100%",height:"100%",display:"block",outline:"none",cursor:"grab",touchAction:"none",visibility:error?"hidden":"visible"}}/>
  {error?<div className="absolute inset-0 flex items-center justify-center p-8 text-center text-sm font-bold text-slate-300">{error}</div>:<div className="pointer-events-none absolute bottom-4 left-0 right-0 text-center text-[11px] font-semibold tracking-wide text-slate-400">Clic ai lati o trascina per ruotare · Rotellina per zoom</div>}
 </div>
}
