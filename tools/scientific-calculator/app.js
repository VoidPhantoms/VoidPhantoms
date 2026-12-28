(function(){"use strict";
const E=window.VPMathEngine,M=window.VPModules;
if(!E||!M)throw new Error("Calculator modules could not be loaded.");
const $=id=>document.getElementById(id),all=(s,r)=>Array.from((r||document).querySelectorAll(s));
const STORAGE={history:"vp-prime-history-v1",memory:"vp-prime-memory-v1",settings:"vp-prime-settings-v1"};
const safeRead=(key,fallback)=>{try{const v=localStorage.getItem(key);return v===null?fallback:JSON.parse(v);}catch(_){return fallback;}};
const safeWrite=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true;}catch(_){return false;}};
const loadedMemory=Number(safeRead(STORAGE.memory,0));
const loadedHistory=safeRead(STORAGE.history,[]);
const loadedSettings=safeRead(STORAGE.settings,{});
const defaultSettings={theme:"dark",angleMode:"DEG",precision:12,notation:"standard",grouping:true,haptics:false,sound:false};
const validHistory=Array.isArray(loadedHistory)?loadedHistory.filter(item=>
 item&&typeof item.expression==="string"&&item.expression.length<=1000&&
 (typeof item.result==="string"||typeof item.result==="number")&&
 (typeof item.result!=="number"||Number.isFinite(item.result))&&
 String(item.id||"").length<=100&&String(item.source||"").length<=40
).slice(0,100).map(item=>({
 id:String(item.id||Date.now().toString(36)),
 expression:item.expression,
 result:item.result,
 timestamp:Number.isFinite(Number(item.timestamp))?Number(item.timestamp):0,
 source:String(item.source||"standard")
})):[];
const state={
 mode:"standard",ans:null,memory:Number.isFinite(loadedMemory)?loadedMemory:0,history:validHistory,
 settings:{
  theme:loadedSettings&&["dark","light"].includes(loadedSettings.theme)?loadedSettings.theme:defaultSettings.theme,
  angleMode:loadedSettings&&["DEG","RAD","GRAD"].includes(loadedSettings.angleMode)?loadedSettings.angleMode:defaultSettings.angleMode,
  precision:loadedSettings&&[6,9,12,15].includes(Number(loadedSettings.precision))?Number(loadedSettings.precision):defaultSettings.precision,
  notation:loadedSettings&&["standard","scientific","engineering"].includes(loadedSettings.notation)?loadedSettings.notation:defaultSettings.notation,
  grouping:loadedSettings&&typeof loadedSettings.grouping==="boolean"?loadedSettings.grouping:defaultSettings.grouping,
  haptics:loadedSettings&&typeof loadedSettings.haptics==="boolean"?loadedSettings.haptics:defaultSettings.haptics,
  sound:loadedSettings&&typeof loadedSettings.sound==="boolean"?loadedSettings.sound:defaultSettings.sound
 }
};
const format=n=>E.format(n,state.settings);
let toastTimer=0,graphRAF=0,graphResize=null,traceMode=false,graphPointer=null;
function announce(message){$("screen-reader-status").textContent=message;}
function toast(message){const el=$("toast");el.textContent=message;el.classList.add("is-visible");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("is-visible"),2200);announce(message);}
function addHistory(expression,result,source){
 if(typeof result==="number"&&!Number.isFinite(result))return;
 state.history.unshift({id:Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,8),expression:String(expression),result,timestamp:Date.now(),source:source||state.mode});
 state.history=state.history.slice(0,100);safeWrite(STORAGE.history,state.history);renderHistory();
}
function metric(parent,label,value){M.addMetric(parent,label,value);}
function setOutput(node,message){node.replaceChildren();const p=document.createElement("p");p.className="tool-result-note";p.textContent=message;node.append(p);}
function renderHistory(){
 const list=$("history-list"),query=$("history-search").value.trim().toLowerCase();list.replaceChildren();
 const entries=state.history.filter(x=>x.expression.toLowerCase().includes(query)||String(x.result).toLowerCase().includes(query));
 $("history-count").textContent=entries.length+" / "+state.history.length;
 if(!entries.length){const p=document.createElement("p");p.className="empty-state";p.textContent=state.history.length?"No matching calculations.":"Completed calculations will appear here.";list.append(p);return;}
 entries.forEach(item=>{
  const row=document.createElement("div");row.className="history-item";
  const reuse=document.createElement("button");reuse.className="history-reuse";reuse.type="button";reuse.dataset.reuse=item.id;
  const expr=document.createElement("span");expr.className="history-expression";expr.textContent=item.expression;
  const value=document.createElement("span");value.className="history-value";value.textContent=typeof item.result==="string"?item.result:format(item.result);
  reuse.append(expr,value);
  const actions=document.createElement("span");actions.className="history-item-actions";
  const copy=document.createElement("button");copy.type="button";copy.className="history-mini";copy.textContent="⧉";copy.title="Copy result";copy.setAttribute("aria-label","Copy saved result");copy.dataset.copy=item.id;
  const remove=document.createElement("button");remove.type="button";remove.className="history-mini";remove.textContent="×";remove.title="Delete entry";remove.setAttribute("aria-label","Delete history entry");remove.dataset.remove=item.id;
  actions.append(copy,remove);row.append(reuse,actions);list.append(row);
 });
}
async function copyText(text){
 try{await navigator.clipboard.writeText(String(text));toast("Copied to clipboard.");}
 catch(_){const input=document.createElement("textarea");input.value=String(text);input.className="clipboard-fallback";document.body.append(input);input.select();const ok=document.execCommand("copy");input.remove();toast(ok?"Copied to clipboard.":"Clipboard access unavailable.");}
}
function currentValue(showError){
 const text=$("expression").value.trim(),result=$("result"),feedback=$("feedback");
 if(!text){result.textContent="0";result.classList.remove("is-error");feedback.textContent="Ready. Enter an expression or use the keypad.";return null;}
 try{
  const value=E.evaluate(text,{angleMode:state.settings.angleMode,ans:state.ans});
  result.textContent=format(value);result.classList.remove("is-error");feedback.textContent="Expression is valid.";return value;
 }catch(err){
  if(showError){result.textContent=err.message;result.classList.add("is-error");feedback.textContent=err.message;feedback.dataset.state="error";}
  else{result.textContent="…";result.classList.remove("is-error");feedback.textContent=err.message;feedback.dataset.state="ready";}
  return null;
 }
}
function setExpression(value,focus){
 const input=$("expression");input.value=value;if(focus!==false){input.focus();const p=value.length;input.setSelectionRange(p,p);}currentValue(false);
}
function insertAtCursor(text,cursorOffset){
 const input=$("expression"),start=input.selectionStart??input.value.length,end=input.selectionEnd??start;
 input.value=input.value.slice(0,start)+text+input.value.slice(end);
 const p=start+(Number.isInteger(cursorOffset)?cursorOffset:text.length);input.focus();input.setSelectionRange(p,p);currentValue(false);
}
function insertFunction(button){
 const head=button.dataset.insert,arity=Number(button.dataset.args||1);
 const template=arity===2?", )":")";
 insertAtCursor(head+template,head.length);
}
function insertArgumentSeparator(){
 const input=$("expression"),start=input.selectionStart??input.value.length,end=input.selectionEnd??start;
 if(start===end){
  const existing=input.value.slice(end).match(/^,\s*/);
  if(existing){const position=end+existing[0].length;input.focus();input.setSelectionRange(position,position);currentValue(false);return;}
 }
 insertAtCursor(", ");
}
function clearAll(){
 $("expression").value="";$("result").textContent="0";$("result").classList.remove("is-error");
 $("feedback").textContent="Cleared."; $("feedback").dataset.state="ready";$("expression").focus();
}
function clearEntry(){
 const input=$("expression"),start=input.selectionStart??input.value.length,end=input.selectionEnd??start;
 const before=input.value.slice(0,start),after=input.value.slice(end),m=before.match(/(?:[A-Za-z_][A-Za-z0-9_]*|\d*\.?\d+(?:e[+-]?\d+)?|.)$/i);
 const cut=m?m.index:before.length;input.value=before.slice(0,cut)+after;input.focus();input.setSelectionRange(cut,cut);currentValue(false);
}
function toggleSign(){
 const input=$("expression"),start=input.selectionStart??input.value.length,end=input.selectionEnd??start,selected=input.value.slice(start,end);
 if(selected){insertAtCursor("(-"+selected+")");return;}
 const before=input.value.slice(0,start),m=before.match(/(\d*\.?\d+(?:e[+-]?\d+)?)$/i);
 if(m){const at=start-m[1].length;input.value=input.value.slice(0,at)+"(-"+m[1]+")"+input.value.slice(start);const p=at+m[1].length+3;input.focus();input.setSelectionRange(p,p);currentValue(false);}
 else insertAtCursor("-");
}
function calculate(){
 const input=$("expression"),text=input.value.trim();if(!text){toast("Enter an expression first.");return null;}
 try{
  const value=E.evaluate(text,{angleMode:state.settings.angleMode,ans:state.ans});
  state.ans=value;$("result").textContent=format(value);$("result").classList.remove("is-error");
  $("feedback").textContent="Calculated and saved to history.";$("feedback").dataset.state="success";
  addHistory(text,value,state.mode);toast("Result: "+format(value));return value;
 }catch(err){$("result").textContent=err.message;$("result").classList.add("is-error");$("feedback").textContent=err.message;$("feedback").dataset.state="error";announce(err.message);return null;}
}
function buzz(){
 if(state.settings.haptics&&navigator.vibrate)navigator.vibrate(8);
 if(!state.settings.sound)return;
 try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;const ctx=new Audio(),o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=650;g.gain.setValueAtTime(.02,ctx.currentTime);g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.035);o.connect(g);g.connect(ctx.destination);o.start();o.stop(ctx.currentTime+.04);o.onended=()=>ctx.close();}catch(_){}
}
function setMode(mode){
 const target=all("[data-mode]").find(b=>b.dataset.mode===mode);if(!target)return;
 state.mode=mode;
 all("[data-mode]").forEach(b=>{const active=b===target;b.setAttribute("aria-selected",String(active));b.tabIndex=active?0:-1;});
 all("[data-panel]").forEach(panel=>{panel.hidden=!panel.dataset.panel.split(/\s+/).includes(mode);});
 $("active-mode-label").textContent=mode==="scientific"?"Scientific calculator":"Standard calculator";
 $("scientific-library").hidden=mode!=="scientific";
 $("panel-basic").setAttribute("aria-labelledby",target.id);
 if(mode==="graph"){resizeGraph();scheduleGraph();}
 else if(mode==="standard"||mode==="scientific"){currentValue(false);}
 else{const panel=$(`[data-panel~="${mode}"]`);if(panel){panel.tabIndex=-1;panel.focus({preventScroll:true});}}
 announce(target.textContent.trim()+" mode selected.");
}
function runBasicAction(button){
 if(button.dataset.insert===",")insertArgumentSeparator();
 else if(button.dataset.insert!==undefined)insertAtCursor(button.dataset.insert);
 else if(button.dataset.action==="equals")calculate();
 else if(button.dataset.action==="clear")clearAll();
 else if(button.dataset.action==="clear-entry")clearEntry();
 else if(button.dataset.action==="sign")toggleSign();
 buzz();
}

/* Persistent preferences, import and export */
function syncSettingsUI(){
 $("setting-theme").value=state.settings.theme;$("setting-angle").value=state.settings.angleMode;
 $("setting-precision").value=String(state.settings.precision);$("setting-notation").value=state.settings.notation;
 $("setting-grouping").checked=!!state.settings.grouping;$("setting-haptics").checked=!!state.settings.haptics;$("setting-sound").checked=!!state.settings.sound;
}
function openSettings(){
 syncSettingsUI();const dialog=$("settings-dialog");if(dialog.showModal)dialog.showModal();else dialog.setAttribute("open","");
}
function applySettings(){
 state.settings={
  theme:$("setting-theme").value,angleMode:$("setting-angle").value,precision:Number($("setting-precision").value),
  notation:$("setting-notation").value,grouping:$("setting-grouping").checked,
  haptics:$("setting-haptics").checked,sound:$("setting-sound").checked
 };
 document.body.dataset.theme=state.settings.theme;
 all("[data-angle]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.angle===state.settings.angleMode)));
 safeWrite(STORAGE.settings,state.settings);currentValue(false);renderHistory();scheduleGraph();
 toast("Settings saved on this device.");
}
function exportData(){
 const data={format:"voidphantoms-prime-calculator",version:1,exportedAt:new Date().toISOString(),history:state.history,memory:state.memory,settings:state.settings};
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
 const a=document.createElement("a");a.href=url;a.download="voidphantoms-prime-calculator-backup.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast("Calculator data exported.");
}
function importData(file){
 if(!file)return;
 if(file.size>2*1024*1024){toast("Backup file exceeds the 2 MB limit.");return;}
 const reader=new FileReader();
 reader.onload=()=>{
  try{
   const data=JSON.parse(String(reader.result));
   if(data.format!=="voidphantoms-prime-calculator"||data.version!==1||!Array.isArray(data.history)||data.history.length>1000)
    throw new Error("Unsupported or invalid calculator backup.");
   state.history=data.history.filter(item=>
    item&&typeof item.expression==="string"&&item.expression.length<=1000&&
    (typeof item.result==="string"||typeof item.result==="number")&&
    (typeof item.result!=="number"||Number.isFinite(item.result))
   ).slice(0,100).map(item=>({
    id:String(item.id||Date.now().toString(36)).slice(0,100),
    expression:item.expression,
    result:item.result,
    timestamp:Number.isFinite(Number(item.timestamp))?Number(item.timestamp):0,
    source:String(item.source||"standard").slice(0,40)
   }));
   const importedMemory=Number(data.memory);
   state.memory=Number.isFinite(importedMemory)?importedMemory:0;
   const settings=data.settings&&typeof data.settings==="object"?data.settings:{};
   state.settings={
    theme:["dark","light"].includes(settings.theme)?settings.theme:"dark",
    angleMode:["DEG","RAD","GRAD"].includes(settings.angleMode)?settings.angleMode:"DEG",
    precision:[6,9,12,15].includes(Number(settings.precision))?Number(settings.precision):12,
    notation:["standard","scientific","engineering"].includes(settings.notation)?settings.notation:"standard",
    grouping:typeof settings.grouping==="boolean"?settings.grouping:true,
    haptics:typeof settings.haptics==="boolean"?settings.haptics:false,
    sound:typeof settings.sound==="boolean"?settings.sound:false
   };
   safeWrite(STORAGE.history,state.history);safeWrite(STORAGE.memory,state.memory);safeWrite(STORAGE.settings,state.settings);
   document.body.dataset.theme=state.settings.theme;renderHistory();renderMemory();syncSettingsUI();
   all("[data-angle]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.angle===state.settings.angleMode)));
   currentValue(false);toast("Backup imported.");
  }catch(err){toast(err.message||"Unable to import backup.");}
 };
 reader.onerror=()=>toast("The selected file could not be read.");
 reader.readAsText(file);
}

/* History and memory */
function renderMemory(){$("memory-value").textContent=format(state.memory);}
function memoryAction(action){
 if(action==="clear"){state.memory=0;safeWrite(STORAGE.memory,state.memory);renderMemory();toast("Memory cleared.");return;}
 if(action==="recall"){setMode("standard");insertAtCursor(format(state.memory));return;}
 const value=currentValue(true);if(value===null){toast("Enter a valid expression first.");return;}
 let next=state.memory;
 if(action==="store")next=value;else if(action==="add")next=state.memory+value;else if(action==="subtract")next=state.memory-value;
 if(!Number.isFinite(next)){toast("Memory value exceeded the supported range.");return;}
 state.memory=next;safeWrite(STORAGE.memory,state.memory);renderMemory();toast("Memory updated.");
}

/* Graph canvas: cached parsing, high-DPI rendering and pointer-based pan/trace. */
const graphColors=["#b9a2ff","#ffc17e","#6ed7e8","#f28fab","#9cdb9b","#e6d18d","#a8bfff","#e1a7ff"];
let graphFunctions=[{id:1,expression:"sin(x)",color:graphColors[0],visible:true}],graphId=2;
let graphView={xmin:-10,xmax:10,ymin:-6,ymax:6},graphCompiled=[];
function renderGraphRows(){
 const root=$("graph-functions");root.replaceChildren();
 graphFunctions.forEach((fn,index)=>{
  const row=document.createElement("div");row.className="graph-function-row";
  const dot=document.createElement("span");dot.className="graph-colour";dot.setAttribute("aria-hidden","true");dot.classList.add("colour-"+index);
  const input=document.createElement("input");input.value=fn.expression;input.dataset.graphExpression=fn.id;input.setAttribute("aria-label","Function "+(index+1)+" expression");
  const toggle=document.createElement("button");toggle.type="button";toggle.className="graph-visibility";toggle.dataset.graphToggle=fn.id;toggle.textContent=fn.visible?"Visible":"Hidden";toggle.setAttribute("aria-pressed",String(fn.visible));
  const remove=document.createElement("button");remove.type="button";remove.className="graph-remove";remove.dataset.graphRemove=fn.id;remove.textContent="×";remove.setAttribute("aria-label","Remove function "+(index+1));remove.disabled=graphFunctions.length===1;
  row.append(dot,input,toggle,remove);root.append(row);
 });
 $("graph-add").disabled=graphFunctions.length>=8;$("graph-function-count").textContent=graphFunctions.length+" / 8";
}
function graphSize(){const r=$("graph-canvas").getBoundingClientRect();return {w:Math.max(1,r.width),h:Math.max(1,r.height)};}
function pointToValue(point,size){return {x:graphView.xmin+point.x/size.w*(graphView.xmax-graphView.xmin),y:graphView.ymax-point.y/size.h*(graphView.ymax-graphView.ymin)};}
function scheduleGraph(){cancelAnimationFrame(graphRAF);graphRAF=requestAnimationFrame(drawGraph);}
function drawGraph(){
 const canvas=$("graph-canvas"),ctx=canvas.getContext("2d");if(!ctx)return;
 const size=graphSize(),dpr=Math.min(2,window.devicePixelRatio||1),width=Math.round(size.w*dpr),height=Math.round(size.h*dpr);
 if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,size.w,size.h);
 const xr=graphView.xmax-graphView.xmin,yr=graphView.ymax-graphView.ymin;
 const step=s=>{const base=Math.pow(10,Math.floor(Math.log10(s/10))),n=(s/10)/base;return (n<2?1:n<5?2:5)*base;};
 const xs=step(xr),ys=step(yr);ctx.font="10px ui-monospace,monospace";ctx.lineWidth=1;ctx.strokeStyle="rgba(185,162,255,.1)";
 for(let x=Math.ceil(graphView.xmin/xs)*xs;x<=graphView.xmax;x+=xs){const px=(x-graphView.xmin)/xr*size.w;ctx.beginPath();ctx.moveTo(px,0);ctx.lineTo(px,size.h);ctx.stroke();}
 for(let y=Math.ceil(graphView.ymin/ys)*ys;y<=graphView.ymax;y+=ys){const py=size.h-(y-graphView.ymin)/yr*size.h;ctx.beginPath();ctx.moveTo(0,py);ctx.lineTo(size.w,py);ctx.stroke();}
 ctx.strokeStyle="rgba(235,225,255,.68)";ctx.lineWidth=1.2;
 if(graphView.xmin<=0&&graphView.xmax>=0){const px=-graphView.xmin/xr*size.w;ctx.beginPath();ctx.moveTo(px,0);ctx.lineTo(px,size.h);ctx.stroke();}
 if(graphView.ymin<=0&&graphView.ymax>=0){const py=size.h+graphView.ymin/yr*size.h;ctx.beginPath();ctx.moveTo(0,py);ctx.lineTo(size.w,py);ctx.stroke();}
 ctx.fillStyle="rgba(214,204,237,.72)";
 for(let x=Math.ceil(graphView.xmin/xs)*xs;x<=graphView.xmax;x+=xs){const px=(x-graphView.xmin)/xr*size.w;ctx.fillText(Number(x.toPrecision(4)).toString(),Math.min(size.w-25,Math.max(2,px+3)),size.h-7);}
 for(let y=Math.ceil(graphView.ymin/ys)*ys;y<=graphView.ymax;y+=ys){const py=size.h-(y-graphView.ymin)/yr*size.h;if(py>12&&py<size.h-10)ctx.fillText(Number(y.toPrecision(4)).toString(),4,py-3);}
 graphCompiled=[];
 for(const fn of graphFunctions.filter(f=>f.visible)){
  let ast;try{ast=E.parse(fn.expression);}catch(_){continue;}
  ctx.beginPath();ctx.strokeStyle=fn.color;ctx.lineWidth=2;ctx.lineJoin="round";
  let connected=false,previousY=null;const samples=Math.min(1800,Math.max(700,Math.round(size.w*1.5)));
  const values=[];
  for(let i=0;i<=samples;i++){
   const x=graphView.xmin+i/samples*xr;let y;
   try{y=E.evaluateAst(ast,{angleMode:state.settings.angleMode,ans:state.ans,variables:{x}});}catch(_){y=NaN;}
   values.push({x,y});
   if(!Number.isFinite(y)||y<graphView.ymin-yr*2||y>graphView.ymax+yr*2){connected=false;previousY=null;continue;}
   const px=i/samples*size.w,py=size.h-(y-graphView.ymin)/yr*size.h;
   if(!connected||previousY!==null&&Math.abs(py-previousY)>size.h*.55){ctx.moveTo(px,py);connected=true;}else ctx.lineTo(px,py);
   previousY=py;
  }
  ctx.stroke();graphCompiled.push({id:fn.id,expression:fn.expression,ast,values,color:fn.color});
 }
 if(graphPointer&&traceMode){
  const point=pointToValue(graphPointer,size),first=graphCompiled[0];
  let traceY=NaN;
  if(first){try{traceY=E.evaluateAst(first.ast,{angleMode:state.settings.angleMode,ans:state.ans,variables:{x:point.x}});}catch(_){traceY=NaN;}}
  const markerY=Number.isFinite(traceY)?size.h-(traceY-graphView.ymin)/yr*size.h:graphPointer.y;
  ctx.strokeStyle="rgba(255,193,126,.9)";ctx.setLineDash([4,4]);ctx.beginPath();
  ctx.moveTo(graphPointer.x,0);ctx.lineTo(graphPointer.x,size.h);
  if(Number.isFinite(traceY)&&markerY>=0&&markerY<=size.h){ctx.moveTo(0,markerY);ctx.lineTo(size.w,markerY);}
  ctx.stroke();ctx.setLineDash([]);
  if(Number.isFinite(traceY)&&markerY>=0&&markerY<=size.h){
   ctx.beginPath();ctx.arc(graphPointer.x,markerY,4,0,Math.PI*2);ctx.fillStyle="#ffc17e";ctx.fill();
  }
  let message="x = "+format(point.x);
  if(first){
   message+="  ·  "+first.expression+" = "+(Number.isFinite(traceY)?format(traceY):"undefined");
   for(const fn of graphCompiled.slice(1,4)){
    try{message+="  ·  "+fn.expression+" = "+format(E.evaluateAst(fn.ast,{angleMode:state.settings.angleMode,ans:state.ans,variables:{x:point.x}}));}
    catch(_){message+="  ·  "+fn.expression+" undefined";}
   }
  }
  $("graph-trace-readout").textContent=message;
 }
}
function resizeGraph(){
 if(graphResize)graphResize.disconnect();
 if("ResizeObserver"in window){graphResize=new ResizeObserver(scheduleGraph);graphResize.observe($("graph-canvas"));}
 scheduleGraph();
}
function range(xmin,xmax,ymin,ymax){
 const xSpan=xmax-xmin,ySpan=ymax-ymin;
 if(![xmin,xmax,ymin,ymax,xSpan,ySpan].every(Number.isFinite)||xmin>=xmax||ymin>=ymax||xSpan<1e-12||ySpan<1e-12||xSpan>1e15||ySpan>1e15||Math.max(Math.abs(xmin),Math.abs(xmax),Math.abs(ymin),Math.abs(ymax))>1e15)return false;
 graphView={xmin,xmax,ymin,ymax};["xmin","xmax","ymin","ymax"].forEach(k=>{$("graph-"+k).value=String(graphView[k]);});scheduleGraph();return true;
}
function graphAnalyze(){
 const visible=graphFunctions.filter(f=>f.visible);if(!visible.length){$("graph-analysis").textContent="Show at least one function to analyze.";return;}
 const xmin=graphView.xmin,xmax=graphView.xmax,steps=1200,dx=(xmax-xmin)/steps;
 const list=visible.map(f=>({f,ast:E.parse(f.expression)})),roots=[],extrema=[],intersections=[];
 const evaluate=(ast,x)=>{try{return E.evaluateAst(ast,{angleMode:state.settings.angleMode,variables:{x}});}catch(_){return NaN;}};
 list.forEach(({f,ast})=>{
  let x0=xmin,y0=evaluate(ast,x0),previous=null;
  for(let i=1;i<=steps;i++){
   const x=xmin+i*dx,y=evaluate(ast,x);
   if(Number.isFinite(y0)&&Number.isFinite(y)&&y0===0){roots.push({x:x0,fn:f.expression});}
   else if(Number.isFinite(y0)&&Number.isFinite(y)&&y===0){roots.push({x,fn:f.expression});}
   else if(Number.isFinite(y0)&&Number.isFinite(y)&&y0*y<0){try{roots.push({x:E.bisect(q=>evaluate(ast,q),x0,x,1e-8,90).root,fn:f.expression});}catch(_){}}
   if(previous&&Number.isFinite(previous.y)&&Number.isFinite(y0)&&Number.isFinite(y)&&(y0-previous.y)*(y-y0)<0)extrema.push({x:x0,y:y0,type:y0>previous.y?"maximum":"minimum",fn:f.expression});
   previous={x:x0,y:y0};x0=x;y0=y;
  }
 });
 for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
  const a=list[i],b=list[j];let x0=xmin,y0=evaluate(a.ast,x0)-evaluate(b.ast,x0);
  for(let k=1;k<=steps;k++){const x=xmin+k*dx,y=evaluate(a.ast,x)-evaluate(b.ast,x);if(Number.isFinite(y0)&&Number.isFinite(y)&&y0===0){intersections.push({x:x0,y:evaluate(a.ast,x0)});}
   else if(Number.isFinite(y0)&&Number.isFinite(y)&&y===0){intersections.push({x,y:evaluate(a.ast,x)});}
   else if(Number.isFinite(y0)&&Number.isFinite(y)&&y0*y<0){try{const q=E.bisect(t=>evaluate(a.ast,t)-evaluate(b.ast,t),x0,x,1e-8,90).root;intersections.push({x:q,y:evaluate(a.ast,q)});}catch(_){}}x0=x;y0=y;}
 }
 const unique=arr=>arr.filter((v,i)=>arr.findIndex(w=>Math.abs(v.x-w.x)<1e-4)===i).slice(0,6);
 const rootLines=unique(roots).map(v=>v.fn+" = 0 at x ≈ "+format(v.x));
 const extremeLines=unique(extrema).map(v=>v.type+" of "+v.fn+" near ("+format(v.x)+", "+format(v.y)+")");
 const intersectionLines=unique(intersections).map(v=>"Intersection near ("+format(v.x)+", "+format(v.y)+")");
 $("graph-analysis").textContent=["Numerical scan across the visible x-range.","Roots: "+(rootLines.join("; ")||"none detected."),"Local extrema: "+(extremeLines.join("; ")||"none detected."),"Intersections: "+(intersectionLines.join("; ")||"none detected."),"Estimates only. Tangencies or closely spaced features may be missed."].join("\n");
}
function graphPoint(e){const r=$("graph-canvas").getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}

/* Nine modules powered by the shared engine. */
function solveEquation(){
 const out=$("equation-result");out.replaceChildren();
 try{
  const sol=M.equation($("equation-input").value,{method:$("equation-method").value,a:Number($("equation-a").value),b:Number($("equation-b").value),tolerance:Number($("equation-tolerance").value),iterations:Number($("equation-iterations").value)});
  if(sol.detail){setOutput(out,sol.detail);return;}
  sol.solutions.forEach((x,i)=>{const row=document.createElement("p");row.className="tool-result-line";const residual=sol.verify?Math.abs(sol.verify(x)):0;row.textContent="x"+(sol.solutions.length>1?" "+(i+1):"")+" = "+format(x)+"   ·   residual "+format(residual);out.append(row);});
  const note=document.createElement("p");note.className="tool-result-note";note.textContent=sol.method+". Each reported solution is substituted into the original equation.";out.append(note);
  addHistory("Solve "+$("equation-input").value,sol.solutions[0],"equation");toast("Equation solved.");
 }catch(err){setOutput(out,err.message);}
}
let statisticValues=[4,7,7,9,12,15,18,20];
function renderStatisticsTable(){
 const body=$("statistics-entry-body");body.replaceChildren();
 statisticValues.forEach((value,index)=>{
  const row=document.createElement("tr");
  const number=document.createElement("th");number.scope="row";number.textContent=String(index+1);
  const cell=document.createElement("td");
  const input=document.createElement("input");input.type="number";input.step="any";input.className="stat-value-input";input.value=String(value);
  input.dataset.statValue=String(index);input.setAttribute("aria-label","Observation "+(index+1));cell.append(input);
  const action=document.createElement("td");
  const remove=document.createElement("button");remove.type="button";remove.className="history-mini";remove.textContent="×";
  remove.dataset.statRemove=String(index);remove.setAttribute("aria-label","Remove observation "+(index+1));action.append(remove);
  row.append(number,cell,action);body.append(row);
 });
 $("statistics-add-value").disabled=statisticValues.length>=10000;
}
function readStatisticsTable(){
 if(!statisticValues.length)return [];
 if(statisticValues.length>10000)throw new Error("Use at most 10,000 observations.");
 const values=statisticValues.map(value=>value===null||value===""?NaN:Number(value));
 if(values.some(value=>!Number.isFinite(value)))throw new Error("Every observation must contain a finite number; blank entries are not treated as zero.");
 return values;
}
function runStatistics(){
 const out=$("statistics-result");out.replaceChildren();
 try{
  const values=readStatisticsTable();if(!values.length)throw new Error("Add at least one observation.");
  const s=M.statistics(values.join(" "));
  [["Count",s.count],["Mean",format(s.mean)],["Median",format(s.median)],["Mode",s.modes.length?s.modes.map(format).join(", "):"No repeated value"],
   ["Minimum",format(s.min)],["Maximum",format(s.max)],["Range",format(s.range)],["Q1",format(s.q1)],["Q3",format(s.q3)],["IQR",format(s.iqr)],
   ["Population variance",format(s.populationVariance)],["Population SD",format(s.populationSD)],
   ["Sample variance",s.sampleVariance===null?"Requires n ≥ 2":format(s.sampleVariance)],["Sample SD",s.sampleSD===null?"Requires n ≥ 2":format(s.sampleSD)]
  ].forEach(([k,v])=>metric(out,k,v));
  const freq=$("frequency-result");freq.replaceChildren();const table=document.createElement("table");table.className="data-table";
  [["Value","Frequency"],...s.frequency.slice(0,80).map(x=>[format(x.value),x.count])].forEach((row,i)=>{const tr=document.createElement("tr");row.forEach(value=>{const cell=document.createElement(i?"td":"th");cell.textContent=String(value);tr.append(cell);});table.append(tr);});freq.append(table);
  addHistory("Statistics · "+s.count+" data points",s.mean,"statistics");
 }catch(err){setOutput(out,err.message);}
}
function runProbability(){
 const out=$("probability-result");out.replaceChildren();
 try{
  const favourable=Number($("probability-favourable").value),total=Number($("probability-total").value);
  const n=Number($("probability-n").value),r=Number($("probability-r").value);
  if(!Number.isSafeInteger(favourable)||!Number.isSafeInteger(total)||total<=0||favourable<0||favourable>total)throw new Error("Use integer counts with 0 ≤ favourable ≤ total and total greater than zero.");
  if(!Number.isSafeInteger(n)||!Number.isSafeInteger(r)||n<0||r<0||r>n||n>170)throw new Error("Use integer n and r with 0 ≤ r ≤ n ≤ 170.");
  const probability=favourable/total,permutations=E.evaluate("npr("+n+","+r+")"),combinations=E.evaluate("ncr("+n+","+r+")");
  [["Probability",format(probability)],["Percentage",format(probability*100)+"%"],["nPr",format(permutations)],["nCr",format(combinations)]].forEach(([label,value])=>metric(out,label,value));
  addHistory("Probability "+favourable+"/"+total,probability,"statistics");
 }catch(err){setOutput(out,err.message);}
}
function runRegression(){
 const out=$("regression-result");out.replaceChildren();
 try{const r=M.regression($("regression-data").value);
  [["Pairs",r.count],["Slope",format(r.slope)],["Intercept",format(r.intercept)],["Correlation r",format(r.r)],["R²",format(r.rSquared)]].forEach(([k,v])=>metric(out,k,v));
  const p=document.createElement("p");p.className="tool-result-note";p.textContent="Least-squares model: y = "+format(r.slope)+"x "+(r.intercept<0?"− ":"+ ")+format(Math.abs(r.intercept));out.append(p);addHistory("Linear regression · "+r.count+" pairs",r.r,"statistics");
 }catch(err){setOutput(out,err.message);}
}
function runComplex(){
 const out=$("complex-result");out.replaceChildren();
 try{
  const operation=$("complex-operation").value;
  const r=M.complexOperation(Number($("complex-a").value),Number($("complex-b").value),Number($("complex-c").value),Number($("complex-d").value),operation,state.settings.angleMode);
  const angle=operation==="argument"?format(r.value.re):r.argument===null?"Undefined":format(r.argument*(state.settings.angleMode==="DEG"?180/Math.PI:state.settings.angleMode==="GRAD"?200/Math.PI:1));
  [["Rectangular",M.complexFormat(r.value,state.settings)],["Modulus",format(r.modulus)],["Argument ("+state.settings.angleMode+")",angle],["Conjugate",M.complexFormat(r.conjugate,state.settings)]].forEach(([k,v])=>metric(out,k,v));
  const polar=document.createElement("p");polar.className="tool-result-note";
  polar.textContent=operation==="argument"?"Argument of the original complex number: "+angle+" "+state.settings.angleMode:
   r.argument===null?"Polar argument is undefined for zero.":"Principal polar form: "+format(r.modulus)+" ∠ "+angle+" "+state.settings.angleMode;
  out.append(polar);
  addHistory("Complex "+operation,M.complexFormat(r.value,state.settings),"complex");
 }catch(err){setOutput(out,err.message);}
}
function parseNumericVector(text,label){
 const source=String(text).trim();if(!source)throw new Error((label||"Vector")+" needs finite numeric components.");
 const parts=source.includes(",")?source.split(",").map(value=>value.trim()):source.split(/\s+/);
 if(parts.some(part=>part===""))throw new Error((label||"Vector")+" cells cannot be blank.");
 const values=parts.map(Number);
 if(values.some(value=>!Number.isFinite(value)))throw new Error((label||"Vector")+" needs finite numeric components.");
 return values;
}
function runMatrix(){
 const out=$("matrix-result");out.textContent="";$("matrix-meta").replaceChildren();
 try{
  const a=M.parseMatrix($("matrix-a").value),op=$("matrix-operation").value;
  const b=["add","subtract","multiply"].includes(op)?M.parseMatrix($("matrix-b").value):null;
  const vector=op==="solve"?parseNumericVector($("matrix-vector").value,"Right-hand vector"):null;
  const value=M.matrixOperation(a,b,op,vector);
  out.textContent=M.matrixText(value,state.settings);
  metric($("matrix-meta"),"Output dimensions",value.length+" × "+value[0].length);
  addHistory("Matrix "+op,M.matrixText(value,state.settings),"matrix");
 }catch(err){out.textContent=err.message;}
}
function runVector(){
 const out=$("vector-result");out.replaceChildren();
 try{
  const operation=$("vector-operation").value;
  const a=parseNumericVector($("vector-a").value,"Vector A");
  const b=["magnitude","normalise"].includes(operation)?[]:parseNumericVector($("vector-b").value,"Vector B");
  const r=M.vectorOperation(a,b,operation),v=r.value;
  metric(out,"Result",Array.isArray(v)?"["+v.map(format).join(", ")+"]":format(v));
  metric(out,"|A|",format(Math.hypot(...a)));
  if(b.length===a.length)metric(out,"|B|",format(Math.hypot(...b)));
  addHistory("Vector "+operation,Array.isArray(v)?"["+v.map(format).join(", ")+"]":v,"matrix");
 }catch(err){setOutput(out,err.message);}
}
function updateProgrammerHelp(){
 const operation=$("programmer-operation").value;
 const help={
  and:"AND returns 1 only where both input bits are 1.",
  or:"OR returns 1 where at least one input bit is 1.",
  xor:"XOR returns 1 where the two input bits are different. Example: 0 XOR 1 = 1.",
  not:"NOT flips every bit of A within the selected bit width.",
  left:"Left shift moves A's bits to the left. Bits that move beyond the selected width are discarded.",
  right:"Right shift moves A's bits to the right. Empty positions are filled with zeroes.",
  value:"Convert A into decimal, binary, octal and hexadecimal."
 };
 $("programmer-operation-help").textContent=help[operation]||"Choose an operation.";
}
function runProgrammer(){
 const out=$("programmer-result");out.replaceChildren();
 try{
  const base=Number($("programmer-base").value),bits=Number($("programmer-width").value),operation=$("programmer-operation").value;
  const r=M.programmer($("programmer-a").value,$("programmer-b").value,base,bits,operation);
  metric(out,"Result (decimal)",r.decimal);
  metric(out,"Binary (compact)",r.binary);
  metric(out,"Octal",r.octal);
  metric(out,"Hexadecimal",r.hex);
  const note=document.createElement("p");note.className="tool-result-note";
  note.textContent=bits+"-bit unsigned result · leading zeroes hidden · overflow wraps modulo 2^"+bits+".";
  out.append(note);
  addHistory("Programmer "+operation,r.decimal,"programmer");
 }catch(err){setOutput(out,err.message);}
}
function advancedVisibility(){
 const task=$("advanced-task").value;
 $("advanced-b-row").hidden=task!=="integrate";$("advanced-steps-row").hidden=task!=="integrate";
 $("advanced-start-row").hidden=!["sum","product"].includes(task);$("advanced-end-row").hidden=!["sum","product"].includes(task);
 $("advanced-step-row").hidden=task!=="differentiate";$("advanced-a-label").textContent=task==="fraction"||task==="notation"?"Decimal value":task==="integrate"?"Lower bound a":"At x";
 $("advanced-expression").disabled=["fraction","notation"].includes(task);$("advanced-expression").placeholder=task==="fraction"||task==="notation"?"Not required":"Expression in x or n";
}
function runAdvanced(){
 const out=$("advanced-result");out.replaceChildren();const task=$("advanced-task").value,source=$("advanced-expression").value.trim();
 try{
  let r;
  if(task==="fraction"){
   r=M.advanced("",task,{value:Number($("advanced-a").value),maxDenominator:1000000});
   metric(out,"Fraction",r.proper);metric(out,"Mixed fraction",r.mixed);metric(out,"Decimal",format(r.decimal));
   addHistory("Fraction conversion "+r.decimal,r.numerator/r.denominator,"advanced");return;
  }
  if(task==="notation"){
   r=M.advanced("",task,{value:Number($("advanced-a").value),settings:state.settings});
   Object.entries(r).forEach(([k,v])=>metric(out,k[0].toUpperCase()+k.slice(1),v));addHistory("Notation conversion "+$("advanced-a").value,Number($("advanced-a").value),"advanced");return;
  }
  if(task==="differentiate")r=M.advanced(source,task,{x:Number($("advanced-a").value),step:Number($("advanced-step").value),angleMode:state.settings.angleMode});
  else if(task==="integrate")r=M.advanced(source,task,{a:Number($("advanced-a").value),b:Number($("advanced-b").value),steps:Number($("advanced-steps").value),angleMode:state.settings.angleMode});
  else if(task==="sum"||task==="product")r=M.advanced(source,task,{start:Number($("advanced-start").value),end:Number($("advanced-end").value),angleMode:state.settings.angleMode});
  else r=M.advanced(source,task,{x:Number($("advanced-a").value),angleMode:state.settings.angleMode});
  metric(out,task==="differentiate"?"Derivative estimate":task==="integrate"?"Integral estimate":task==="sum"?"Summation":task==="product"?"Product":"Function value",format(r.value));
  const note=document.createElement("p");note.className="tool-result-note";
  note.textContent=task==="differentiate"?"Central finite difference, h = "+format(r.step)+". Numerical estimate.":task==="integrate"?"Composite Simpson's 1/3 rule using "+r.steps+" intervals. Numerical estimate.":task==="sum"||task==="product"?"Integer-indexed terms, evaluated independently.":"Function evaluated with the shared expression engine.";
  out.append(note);addHistory("Advanced "+task+" · "+source,r.value,"advanced");
 }catch(err){setOutput(out,err.message);}
}

/* Mode and panel controls */
all("[data-mode]").forEach((button,index)=>{
 button.addEventListener("click",()=>setMode(button.dataset.mode));
 button.addEventListener("keydown",event=>{if(event.key!=="ArrowRight"&&event.key!=="ArrowLeft"&&event.key!=="Home"&&event.key!=="End")return;event.preventDefault();const tabs=all("[data-mode]");let next=index;if(event.key==="ArrowRight")next=(index+1)%tabs.length;else if(event.key==="ArrowLeft")next=(index+tabs.length-1)%tabs.length;else if(event.key==="Home")next=0;else next=tabs.length-1;setMode(tabs[next].dataset.mode);tabs[next].focus();});
});
$("expression").addEventListener("input",()=>currentValue(false));
$("expression").addEventListener("keydown",event=>{if(event.key===","){event.preventDefault();insertArgumentSeparator();}});
$("backspace-entry").addEventListener("click",clearEntry);
$("clear-entry").addEventListener("click",clearEntry);
$("keypad").addEventListener("click",event=>{const b=event.target.closest("button");if(b){runBasicAction(b);}});
$("function-groups").addEventListener("click",event=>{const b=event.target.closest("[data-insert]");if(b){if(b.dataset.insert.endsWith("("))insertFunction(b);else insertAtCursor(b.dataset.insert);buzz();}});
$("function-search").addEventListener("input",event=>{
 const query=event.target.value.trim().toLowerCase();
 all(".function-group").forEach(group=>{let count=0;all("button[data-insert]",group).forEach(b=>{const show=!query||b.textContent.toLowerCase().includes(query)||b.dataset.insert.toLowerCase().includes(query);b.hidden=!show;if(show)count++;});group.hidden=count===0;});
});
all("[data-angle]").forEach(button=>button.addEventListener("click",()=>{state.settings.angleMode=button.dataset.angle;all("[data-angle]").forEach(b=>b.setAttribute("aria-pressed",String(b===button)));safeWrite(STORAGE.settings,state.settings);currentValue(false);scheduleGraph();}));
$("copy-result").addEventListener("click",()=>{const value=currentValue(true);if(value!==null)copyText(format(value));});
$("use-answer").addEventListener("click",()=>insertAtCursor("Ans"));
$("history-search").addEventListener("input",renderHistory);
$("history-list").addEventListener("click",event=>{
 const reuse=event.target.closest("[data-reuse]"),copy=event.target.closest("[data-copy]"),remove=event.target.closest("[data-remove]");
 if(reuse){const item=state.history.find(x=>x.id===reuse.dataset.reuse);if(item){setMode("standard");if(item.source==="standard"||item.source==="scientific")setExpression(item.expression);else if(typeof item.result==="number")setExpression(format(item.result));else copyText(item.result);}}
 if(copy){const item=state.history.find(x=>x.id===copy.dataset.copy);if(item)copyText(typeof item.result==="number"?format(item.result):item.result);}
 if(remove){state.history=state.history.filter(x=>x.id!==remove.dataset.remove);safeWrite(STORAGE.history,state.history);renderHistory();}
});
$("clear-history").addEventListener("click",()=>{state.history=[];safeWrite(STORAGE.history,state.history);renderHistory();toast("History cleared.");});
$("export-data").addEventListener("click",exportData);
$("open-settings").addEventListener("click",openSettings);$("open-settings-side").addEventListener("click",openSettings);
$("close-settings").addEventListener("click",()=>$("settings-dialog").close());
$("settings-dialog").addEventListener("click",event=>{if(event.target===$("settings-dialog"))$("settings-dialog").close();});
["theme","angle","precision","notation","grouping","haptics","sound"].forEach(name=>$("setting-"+name).addEventListener("change",applySettings));
$("import-data").addEventListener("click",()=>$("import-file").click());
$("import-file").addEventListener("change",event=>{importData(event.target.files[0]);event.target.value="";});
const menuToggle=$("menu-toggle"),mobileNav=$("mobile-nav");
if(menuToggle&&mobileNav){
 menuToggle.addEventListener("click",()=>{
  const expanded=menuToggle.getAttribute("aria-expanded")==="true";
  menuToggle.setAttribute("aria-expanded",String(!expanded));menuToggle.setAttribute("aria-label",expanded?"Open navigation":"Close navigation");
  mobileNav.hidden=expanded;
 });
 mobileNav.addEventListener("click",event=>{
  if(event.target.closest("a")){mobileNav.hidden=true;menuToggle.setAttribute("aria-expanded","false");menuToggle.setAttribute("aria-label","Open navigation");}
 });
}
$("clear-all-data").addEventListener("click",()=>{
 if(!confirm("Clear calculator history, memory and saved preferences from this device?"))return;
 Object.values(STORAGE).forEach(k=>localStorage.removeItem(k));state.history=[];state.memory=0;
 state.settings={theme:"dark",angleMode:"DEG",precision:12,notation:"standard",grouping:true,haptics:false,sound:false};
 document.body.dataset.theme="dark";renderHistory();renderMemory();syncSettingsUI();$("settings-dialog").close();openSettings();toast("Local calculator data cleared.");
});
all("[data-memory]").forEach(button=>button.addEventListener("click",()=>memoryAction(button.dataset.memory)));
document.addEventListener("keydown",event=>{
 const dialog=$("settings-dialog");if(event.key==="Escape"&&dialog.open)return;
 const aiPanel=$("vp-ai-panel");if(event.key==="Escape"&&aiPanel&&!aiPanel.hidden)return;
 if(event.key==="Escape"){if(document.activeElement===$("expression"))clearAll();else if(state.mode!=="standard"&&state.mode!=="scientific")setMode("standard");else clearAll();return;}
 const active=document.activeElement,tag=active&&active.tagName,editing=tag==="INPUT"||tag==="TEXTAREA"||tag==="SELECT"||(active&&active.isContentEditable);
 if((state.mode==="standard"||state.mode==="scientific")&&!editing&&!event.ctrlKey&&!event.metaKey&&!event.altKey){
  if(/^[0-9]$/.test(event.key)||[".","+","-","*","/","^","%","(",")","!",","].includes(event.key)){event.preventDefault();insertAtCursor(event.key);return;}
  if(event.key==="Enter"){event.preventDefault();calculate();return;}
  if(event.key==="Backspace"||event.key==="Delete"){event.preventDefault();clearEntry();return;}
 }
 if(event.key==="Enter"&&active===$("expression")){event.preventDefault();calculate();}
 if((event.key==="Backspace"||event.key==="Delete")&&active!==$("expression")&&!editing){event.preventDefault();clearEntry();}
});

/* Graph interactions */
$("graph-functions").addEventListener("input",event=>{
 const id=Number(event.target.dataset.graphExpression),fn=graphFunctions.find(x=>x.id===id);if(fn){fn.expression=event.target.value;scheduleGraph();}
});
$("graph-functions").addEventListener("click",event=>{
 const toggle=event.target.closest("[data-graph-toggle]"),remove=event.target.closest("[data-graph-remove]");
 if(toggle){const fn=graphFunctions.find(x=>x.id===Number(toggle.dataset.graphToggle));if(fn){fn.visible=!fn.visible;renderGraphRows();scheduleGraph();}}
 if(remove&&graphFunctions.length>1){graphFunctions=graphFunctions.filter(x=>x.id!==Number(remove.dataset.graphRemove));renderGraphRows();scheduleGraph();}
});
$("graph-add").addEventListener("click",()=>{if(graphFunctions.length>=8)return;graphFunctions.push({id:graphId++,expression:"x",color:graphColors[graphFunctions.length%graphColors.length],visible:true});renderGraphRows();scheduleGraph();});
$("graph-zoom-in").addEventListener("click",()=>{const x=(graphView.xmin+graphView.xmax)/2,y=(graphView.ymin+graphView.ymax)/2,dx=(graphView.xmax-graphView.xmin)*.38,dy=(graphView.ymax-graphView.ymin)*.38;range(x-dx,x+dx,y-dy,y+dy);});
$("graph-zoom-out").addEventListener("click",()=>{const x=(graphView.xmin+graphView.xmax)/2,y=(graphView.ymin+graphView.ymax)/2,dx=(graphView.xmax-graphView.xmin)*.72,dy=(graphView.ymax-graphView.ymin)*.72;range(x-dx,x+dx,y-dy,y+dy);});
$("graph-reset").addEventListener("click",()=>range(-10,10,-6,6));
$("graph-apply-ranges").addEventListener("click",()=>{const values=["xmin","xmax","ymin","ymax"].map(k=>Number($("graph-"+k).value));if(!range(...values))toast("Each minimum must be smaller than its maximum.");});
$("graph-trace-toggle").addEventListener("click",event=>{traceMode=!traceMode;event.currentTarget.setAttribute("aria-pressed",String(traceMode));event.currentTarget.textContent=traceMode?"Trace on":"Trace mode";if(!traceMode){graphPointer=null;$("graph-trace-readout").textContent="Move over the graph to inspect a coordinate.";scheduleGraph();}});
$("graph-analyze").addEventListener("click",()=>{try{graphAnalyze();}catch(err){$("graph-analysis").textContent=err.message;}});
const canvas=$("graph-canvas");canvas.tabIndex=0;
canvas.addEventListener("keydown",event=>{
 if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","+","=","-"].includes(event.key))return;event.preventDefault();
 if(traceMode&&graphCompiled.length){const size=graphSize(),step=(graphView.xmax-graphView.xmin)*.01,cur=graphPointer?pointToValue(graphPointer,size).x:0,next=cur+(event.key==="ArrowLeft"?-step:event.key==="ArrowRight"?step:0);graphPointer={x:Math.max(0,Math.min(size.w,(next-graphView.xmin)/(graphView.xmax-graphView.xmin)*size.w)),y:size.h/2};scheduleGraph();}
 else{const dx=(graphView.xmax-graphView.xmin)*.05,dy=(graphView.ymax-graphView.ymin)*.05,zoom=event.key==="+"||event.key==="="?0.85:event.key==="-"?1.18:1,cx=(graphView.xmin+graphView.xmax)/2,cy=(graphView.ymin+graphView.ymax)/2,hx=(graphView.xmax-graphView.xmin)*zoom/2,hy=(graphView.ymax-graphView.ymin)*zoom/2,ox=event.key==="ArrowLeft"?-dx:event.key==="ArrowRight"?dx:0,oy=event.key==="ArrowDown"?-dy:event.key==="ArrowUp"?dy:0;range(cx+ox-hx,cx+ox+hx,cy+oy-hy,cy+oy+hy);}
});
canvas.addEventListener("pointerdown",event=>{
 const p=graphPoint(event);
 if(traceMode){graphPointer=p;scheduleGraph();return;}
 canvas.setPointerCapture(event.pointerId);graphPointer={...p,pan:true,startX:event.clientX,startY:event.clientY,view:{...graphView}};
});
canvas.addEventListener("pointermove",event=>{
 const p=graphPoint(event);
 if(graphPointer&&graphPointer.pan){
  const r=canvas.getBoundingClientRect(),dx=event.clientX-graphPointer.startX,dy=event.clientY-graphPointer.startY,v=graphPointer.view,xr=v.xmax-v.xmin,yr=v.ymax-v.ymin;
  range(v.xmin-dx/r.width*xr,v.xmax-dx/r.width*xr,v.ymin+dy/r.height*yr,v.ymax+dy/r.height*yr);
 }else if(traceMode){graphPointer=p;scheduleGraph();}
});
canvas.addEventListener("pointerup",()=>{if(graphPointer)graphPointer.pan=false;});
canvas.addEventListener("pointercancel",()=>{if(graphPointer)graphPointer.pan=false;});
canvas.addEventListener("wheel",event=>{
 event.preventDefault();const p=graphPoint(event),s=graphSize(),at=pointToValue(p,s),f=event.deltaY<0?.85:1.18;
 range(at.x-(at.x-graphView.xmin)*f,at.x+(graphView.xmax-at.x)*f,at.y-(at.y-graphView.ymin)*f,at.y+(graphView.ymax-at.y)*f);
},{passive:false});

/* Specialized tools */
$("equation-solve").addEventListener("click",solveEquation);
$("equation-input").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();solveEquation();}});
$("statistics-run").addEventListener("click",runStatistics);$("regression-run").addEventListener("click",runRegression);
$("statistics-add-value").addEventListener("click",()=>{if(statisticValues.length<10000){statisticValues.push(null);renderStatisticsTable();const inputs=all("[data-stat-value]");inputs[inputs.length-1].focus();}});
$("statistics-reset-sample").addEventListener("click",()=>{statisticValues=[4,7,7,9,12,15,18,20];renderStatisticsTable();$("statistics-result").replaceChildren();});
$("statistics-import-values").addEventListener("click",()=>{try{const values=M.parseNumbers($("statistics-bulk").value);statisticValues=values;renderStatisticsTable();runStatistics();toast(values.length+" values loaded.");}catch(err){toast(err.message);}});
$("statistics-entry-body").addEventListener("input",event=>{const input=event.target.closest("[data-stat-value]");if(input)statisticValues[Number(input.dataset.statValue)]=input.value===""?null:Number(input.value);});
$("statistics-entry-body").addEventListener("click",event=>{const button=event.target.closest("[data-stat-remove]");if(button){statisticValues.splice(Number(button.dataset.statRemove),1);renderStatisticsTable();}});
$("probability-run").addEventListener("click",runProbability);
$("complex-run").addEventListener("click",runComplex);$("matrix-run").addEventListener("click",runMatrix);
$("vector-run").addEventListener("click",runVector);$("programmer-operation").addEventListener("change",updateProgrammerHelp);
$("programmer-run").addEventListener("click",runProgrammer);
updateProgrammerHelp();$("advanced-run").addEventListener("click",runAdvanced);
$("matrix-submode").addEventListener("change",()=>{const v=$("matrix-submode").value;$("matrix-workspace").hidden=v!=="matrix";$("vector-workspace").hidden=v!=="vector";});
$("matrix-operation").addEventListener("change",()=>{
 const op=$("matrix-operation").value;$("matrix-b-row").hidden=!["add","subtract","multiply"].includes(op);$("matrix-vector-row").hidden=op!=="solve";
});
$("advanced-task").addEventListener("change",()=>{
 const task=$("advanced-task").value;
 $("advanced-b-row").hidden=task!=="integrate";$("advanced-steps-row").hidden=task!=="integrate";
 $("advanced-start-row").hidden=!["sum","product"].includes(task);$("advanced-end-row").hidden=!["sum","product"].includes(task);
 $("advanced-step-row").hidden=task!=="differentiate";
 $("advanced-a-label").textContent=task==="fraction"||task==="notation"?"Decimal value":task==="integrate"?"Lower bound a":"At x";
 $("advanced-expression").disabled=["fraction","notation"].includes(task);
});
/* Initial state */
document.body.dataset.theme=state.settings.theme;
if(!["DEG","RAD","GRAD"].includes(state.settings.angleMode))state.settings.angleMode="DEG";
if(![6,9,12,15].includes(Number(state.settings.precision)))state.settings.precision=12;
all("[data-angle]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.angle===state.settings.angleMode)));
$("setting-theme").value=state.settings.theme;$("setting-angle").value=state.settings.angleMode;
$("setting-precision").value=String(state.settings.precision);$("setting-notation").value=state.settings.notation;
$("setting-grouping").checked=state.settings.grouping;$("setting-haptics").checked=state.settings.haptics;$("setting-sound").checked=state.settings.sound;
renderHistory();renderMemory();renderStatisticsTable();renderGraphRows();$("matrix-operation").dispatchEvent(new Event("change"));$("advanced-task").dispatchEvent(new Event("change"));
if("serviceWorker"in navigator&&window.isSecureContext)navigator.serviceWorker.register("./sw.js",{scope:"./"}).then(()=>$("connection-status").textContent="OFFLINE READY").catch(()=>$("connection-status").textContent="LOCAL / READY");
const updateOnline=()=>{$("connection-status").textContent=navigator.onLine?"LOCAL / READY":"OFFLINE / ACTIVE";$("connection-status").classList.toggle("is-offline",!navigator.onLine);};
window.addEventListener("online",updateOnline);window.addEventListener("offline",updateOnline);updateOnline();
if("ResizeObserver"in window){graphResize=new ResizeObserver(scheduleGraph);graphResize.observe(canvas);}
})();
