"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const AxeBuilder=require("@axe-core/playwright").default;

const BASE=process.env.CALCULATOR_URL||"http://127.0.0.1:4173/tools/scientific-calculator/";
let browser;
test.before(async()=>{browser=await chromium.launch({headless:true});});
test.after(async()=>{if(browser)await browser.close();});

async function openPage(viewport){
 const context=await browser.newContext({viewport:viewport||{width:1365,height:900},serviceWorkers:"allow"});
 const page=await context.newPage();
 // Visual dependencies are optional. Keep the calculation suite deterministic and prove
 // that the app remains usable when the CDN/font network is unavailable.
 await page.route(url=>["cdn.jsdelivr.net","fonts.googleapis.com","fonts.gstatic.com"].includes(new URL(url).hostname),route=>route.abort());
 await page.route(url=>new URL(url).hostname==="voidphantoms-portfolio-ai.camelgoga451.workers.dev",async route=>{
  const request=route.request(),pathname=new URL(request.url()).pathname;
  const origin=request.headers().origin||"https://voidphantoms.github.io";
  const cors={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Access-Control-Max-Age":"86400"};
  if(request.method()==="OPTIONS"){
   await route.fulfill({status:204,headers:cors,body:""});
  }else if(pathname==="/health"&&request.method()==="GET"){
   await route.fulfill({status:200,headers:{...cors,"Content-Type":"application/json"},body:JSON.stringify({ok:true,service:"VoidPhantoms portfolio assistant"})});
  }else if(pathname==="/chat"&&request.method()==="POST"){
   const body=request.postDataJSON(),last=Array.isArray(body.messages)?body.messages[body.messages.length-1]:null;
   await route.fulfill({status:200,headers:{...cors,"Content-Type":"application/json"},body:JSON.stringify({answer:"Calculator test reply: "+String(last?.content||"").slice(0,120)})});
  }else await route.fulfill({status:404,headers:{...cors,"Content-Type":"application/json"},body:JSON.stringify({error:"Not found"})});
 });
 const errors=[];
 page.on("pageerror",error=>errors.push(error.message));
 page.on("console",message=>{
  if(message.type()!=="error")return;
  if(message.text().startsWith("Failed to load resource:"))return;
  errors.push(message.text());
 });
 page.on("requestfailed",request=>{
  const url=request.url();
  const optionalVisualAsset=["https://cdn.jsdelivr.net/","https://fonts.googleapis.com/","https://fonts.gstatic.com/"].some(prefix=>url.startsWith(prefix));
  if(!optionalVisualAsset)errors.push("First-party request failed: "+url+" ("+request.failure()?.errorText+")");
 });
 await page.goto(BASE,{waitUntil:"networkidle"});
 await page.locator("#expression").waitFor();
 return {context,page,errors};
}
function assertNoRuntimeErrors(errors){assert.deepEqual(errors,[],"Browser runtime or console errors were emitted.");}

test("page boots and all nine calculator modes switch without runtime errors",async()=>{
 const {context,page,errors}=await openPage();
 try{
  await page.waitForTimeout(150);
  assert.equal(await page.locator('[data-mode]').count(),9);
  for(const mode of ["standard","scientific","graph","equation","statistics","complex","matrix","programmer","advanced"]){
   await page.locator('[data-mode="'+mode+'"]').click();
   assert.equal(await page.locator('[data-mode="'+mode+'"]').getAttribute("aria-selected"),"true");
   assert.equal(await page.locator('[data-panel]:visible').count(),1);
  }
  assertNoRuntimeErrors(errors);
 }finally{await context.close();}
});

test("standard, scientific expressions, angle units, keyboard and memory work",async()=>{
 const {context,page,errors}=await openPage();
 try{
  const input=page.locator("#expression"),result=page.locator("#result");
  await input.fill("2+3*4");await input.press("Enter");assert.equal((await result.textContent()).trim(),"14");
  await page.locator('[data-mode="scientific"]').click();
  await input.fill("log(1000,10)");await input.press("Enter");assert.equal((await result.textContent()).trim(),"3");
  await input.fill("atan2(1,1)");await input.press("Enter");assert.equal((await result.textContent()).trim(),"45");
  await page.locator('[data-angle="RAD"]').click();
  await input.fill("sin(pi/6)");await input.press("Enter");assert.match((await result.textContent()).trim(),/^0\.5$/);
  await page.locator('[data-angle="DEG"]').click();
  await input.fill("9");await page.locator('#panel-basic [data-memory="store"]').click();
  assert.equal((await page.locator("#memory-value").textContent()).trim(),"9");
  await input.fill("");await page.locator('#panel-basic [data-memory="recall"]').click();
  assert.equal(await input.inputValue(),"9");
  await page.locator("#history-search").fill("log");
  assert.ok(await page.locator(".history-item").count()>=1);
  await page.locator("#history-search").fill("");
  await input.fill("");
  await page.locator("body").click({position:{x:4,y:250}});
  await page.keyboard.type("12+3");await page.keyboard.press("Enter");
  assert.equal((await result.textContent()).trim(),"15");
  assertNoRuntimeErrors(errors);
 }finally{await context.close();}
});

test("scientific function buttons guide one- and two-argument entry without external typing",async()=>{
 const {context,page,errors}=await openPage();
 try{
  await page.locator('[data-mode="scientific"]').click();
  const input=page.locator("#expression");
  await page.locator('[data-insert="npr("]').click();
  assert.equal(await input.inputValue(),"npr(, )");
  assert.equal(await input.evaluate(el=>el.selectionStart),4);
  await page.keyboard.type("4");
  await page.locator("#argument-separator").click();
  await page.keyboard.type("2");
  assert.equal(await input.inputValue(),"npr(4, 2)");
  await input.press("Enter");
  assert.equal((await page.locator("#result").textContent()).trim(),"12");
  await input.fill("");
  await page.locator('[data-insert="sin("]').click();
  assert.equal(await input.inputValue(),"sin()");
  assert.equal(await input.evaluate(el=>el.selectionStart),4);
  await page.keyboard.type("30");
  await input.press("Enter");
  assert.match((await page.locator("#result").textContent()).trim(),/^0[.]5$/);
  await input.fill("gcd(12,8)");
  await input.press("Enter");
  assert.equal((await page.locator("#result").textContent()).trim(),"4");
  assertNoRuntimeErrors(errors);
 }finally{await context.close();}
});

test("programmer mode shows concise bitwise answers and explains the operation",async()=>{
 const {context,page,errors}=await openPage();
 try{
  await page.locator('[data-mode="programmer"]').click();
  assert.equal(await page.locator("#programmer-a").inputValue(),"0");
  assert.equal(await page.locator("#programmer-b").inputValue(),"1");
  assert.equal(await page.locator("#programmer-width").inputValue(),"8");
  assert.equal(await page.locator("#programmer-operation").inputValue(),"xor");
  await page.locator("#programmer-run").click();
  let rows=await page.locator("#programmer-result .metric-item").allTextContents();
  assert.ok(rows.some(row=>/Result \(decimal\)\s*1/.test(row)),rows.join(" | "));
  assert.ok(rows.some(row=>/Binary \(compact\)\s*0b1$/.test(row)),rows.join(" | "));
  assert.ok(!rows.some(row=>row.includes("0b00000001")),rows.join(" | "));
  assert.match(await page.locator("#programmer-operation-help").textContent(),/different.*0 XOR 1 = 1/i);
  await page.locator("#programmer-width").selectOption("16");
  await page.locator("#programmer-run").click();
  rows=await page.locator("#programmer-result .metric-item").allTextContents();
  assert.ok(rows.some(row=>/Binary \(compact\)\s*0b1$/.test(row)),rows.join(" | "));
  await page.locator("#programmer-base").selectOption("2");
  await page.locator("#programmer-a").fill("101");
  await page.locator("#programmer-b").fill("1");
  await page.locator("#programmer-run").click();
  rows=await page.locator("#programmer-result .metric-item").allTextContents();
  assert.ok(rows.some(row=>/Result \(decimal\)\s*4/.test(row)),rows.join(" | "));
  assert.ok(rows.some(row=>/Binary \(compact\)\s*0b100$/.test(row)),rows.join(" | "));
  assertNoRuntimeErrors(errors);
 }finally{await context.close();}
});

test("calculator page reuses the original Void AI assistant and Cloudflare chat client",async()=>{
 const {context,page,errors}=await openPage();
 try{
  const toggle=page.locator("#vp-ai-toggle"),panel=page.locator("#vp-ai-panel"),input=page.locator("#vp-ai-input");
  const expression=page.locator("#expression");
  await expression.fill("123+1");
  assert.ok(await toggle.isVisible());
  assert.equal(await toggle.getAttribute("aria-expanded"),"false");
  await toggle.click();
  await panel.waitFor({state:"visible"});
  await page.waitForFunction(()=>document.querySelector("#vp-ai-status-text")?.textContent==="Mr Void is live at your service");
  assert.equal(await input.isEnabled(),true);
  assert.equal(await page.locator(".vp-ai-prompt").count(),3);
  await input.fill("Explain the XOR result.");
  await page.locator("#vp-ai-send").click();
  const response=page.locator('.vp-ai-message[data-role="assistant"]').last();
  await response.waitFor({state:"visible"});
  await page.waitForFunction(()=>document.querySelector('.vp-ai-message[data-role="assistant"]:last-of-type')?.textContent?.includes("Calculator test reply"));
  assert.match(await response.textContent(),/Calculator test reply: Explain the XOR result/);
  await page.keyboard.press("Escape");
  await page.waitForFunction(()=>document.querySelector("#vp-ai-panel")?.hidden===true);
  assert.equal(await toggle.getAttribute("aria-expanded"),"false");
  assert.equal(await expression.inputValue(),"123+1","Closing Void AI must not clear the calculator expression.");
  assertNoRuntimeErrors(errors);
 }finally{await context.close();}
});

test("graph, equation, statistics and probability tools perform real calculations",async()=>{
 const {context,page,errors}=await openPage();
 try{
  await page.locator('[data-mode="graph"]').click();
  const canvas=page.locator("#graph-canvas");
  await canvas.waitFor();
  assert.ok(await canvas.evaluate(el=>el.width>0&&el.height>0));
  await page.locator("[data-graph-expression]").first().fill("x");
  await page.locator("#graph-analyze").click();
  assert.match(await page.locator("#graph-analysis").textContent(),/x = 0/);
  await page.locator("#graph-add").click();assert.equal(await page.locator("[data-graph-expression]").count(),2);
  await page.locator("#graph-xmin").fill("-4");await page.locator("#graph-xmax").fill("4");
  await page.locator("#graph-apply-ranges").click();

  await page.locator('[data-mode="equation"]').click();
  await page.locator("#equation-input").fill("x^2-5=0");
  await page.locator("#equation-solve").click();
  assert.match(await page.locator("#equation-result").textContent(),/2\.236|2\.237/);

  await page.locator('[data-mode="statistics"]').click();
  await page.locator("#statistics-run").click();
  assert.match(await page.locator("#statistics-result").textContent(),/11\.5/);
  await page.locator("#statistics-add-value").click();
  assert.equal(await page.locator("#statistics-entry-body tr").count(),9);
  await page.locator("#statistics-entry-body tr").last().locator("input").fill("20");
  await page.locator("#statistics-run").click();
  await page.locator("#statistics-entry-body tr").last().locator("[data-stat-remove]").click();
  assert.equal(await page.locator("#statistics-entry-body tr").count(),8);
  await page.locator("#probability-run").click();
  const probability=await page.locator("#probability-result").textContent();
  assert.match(probability,/16\.6|16\.7/);assert.match(probability,/20/);assert.match(probability,/10/);
  assertNoRuntimeErrors(errors);
 }finally{await context.close();}
});

test("complex, matrix/vector, programmer and advanced tools execute",async()=>{
 const {context,page,errors}=await openPage();
 try{
  await page.locator('[data-mode="complex"]').click();
  await page.locator("#complex-operation").selectOption("sqrt");
  await page.locator("#complex-a").fill("0");await page.locator("#complex-b").fill("0");
  await page.locator("#complex-run").click();
  assert.match(await page.locator("#complex-result").textContent(),/Undefined/);
  await page.locator("#complex-operation").selectOption("divide");
  await page.locator("#complex-c").fill("0");await page.locator("#complex-d").fill("0");
  await page.locator("#complex-run").click();
  assert.match(await page.locator("#complex-result").textContent(),/Cannot divide/);

  await page.locator('[data-mode="matrix"]').click();
  await page.locator("#matrix-a").fill("3,2\n1,2");
  await page.locator("#matrix-operation").selectOption("solve");
  await page.locator("#matrix-vector").fill("5,5");
  await page.locator("#matrix-run").click();
  assert.match(await page.locator("#matrix-result").textContent(),/2\.5/);

  await page.locator("#matrix-submode").selectOption("vector");
  await page.locator("#vector-operation").selectOption("cross");
  await page.locator("#vector-a").fill("1,0,0");await page.locator("#vector-b").fill("0,1,0");
  await page.locator("#vector-run").click();assert.match(await page.locator("#vector-result").textContent(),/0, 0, 1/);

  await page.locator('[data-mode="programmer"]').click();
  await page.locator("#programmer-width").selectOption("8");
  await page.locator("#programmer-a").fill("1");await page.locator("#programmer-b").fill("256");
  await page.locator("#programmer-operation").selectOption("left");
  await page.locator("#programmer-run").click();
  assert.ok((await page.locator("#programmer-result").textContent()).includes("Binary (compact)0b0"));

  await page.locator('[data-mode="advanced"]').click();
  await page.locator("#advanced-task").selectOption("integrate");
  await page.locator("#advanced-expression").fill("x^2");
  await page.locator("#advanced-a").fill("0");await page.locator("#advanced-b").fill("3");
  await page.locator("#advanced-run").click();
  assert.match(await page.locator("#advanced-result").textContent(),/9/);
  assertNoRuntimeErrors(errors);
 }finally{await context.close();}
});

test("settings and history persist, local data can be cleared and accessibility has no serious violations",async()=>{
 const {context,page,errors}=await openPage();
 try{
  await page.locator("#expression").fill("7*8");await page.locator("#expression").press("Enter");
  await page.locator("#open-settings").click();
  await page.locator("#setting-theme").selectOption("light");
  await page.locator("#setting-precision").selectOption("9");
  await page.locator("#settings-dialog").locator("form").press("Escape").catch(()=>{});
  await page.locator("#close-settings").click().catch(()=>{});
  await page.reload({waitUntil:"networkidle"});
  assert.equal(await page.locator("body").getAttribute("data-theme"),"light");
  assert.ok(await page.locator(".history-item").count()>=1);
  for(const theme of ["light","dark"]){
   await page.locator("#open-settings").click();
   await page.locator("#setting-theme").selectOption(theme);
   await page.waitForFunction(expected=>document.body.dataset.theme===expected,theme);
   assert.equal(await page.locator("body").getAttribute("data-theme"),theme);
   await page.locator("#close-settings").click();
   const toastContrast=await page.locator("#toast").evaluate(element=>{
    const styles=getComputedStyle(element);
    const channels=value=>value.match(/[\d.]+/g).map(Number).slice(0,3).map(channel=>channel/255<=.04045?channel/255/12.92:Math.pow((channel/255+.055)/1.055,2.4));
    const luminance=rgb=>{const c=channels(rgb);return .2126*c[0]+.7152*c[1]+.0722*c[2];};
    const foreground=luminance(styles.color),background=luminance(styles.backgroundColor);
    return (Math.max(foreground,background)+.05)/(Math.min(foreground,background)+.05);
   });
   assert.ok(toastContrast>=4.5,theme+" theme feedback contrast "+toastContrast+" is below WCAG AA.");
   const axe=await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21aa"]).analyze();
   const serious=axe.violations.filter(v=>v.impact==="serious"||v.impact==="critical");
   assert.deepEqual(serious.map(v=>({theme,id:v.id,help:v.help,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary,html:n.html}))})),[]);
  }
  assertNoRuntimeErrors(errors);
 }finally{await context.close();}
});

test("phone and tablet layouts do not overflow horizontally",async()=>{
 const {context,page,errors}=await openPage({width:360,height:800});
 try{
  for(const width of [320,360,390,768,820,1024,1365]){
   await page.setViewportSize({width,height:900});
   await page.waitForTimeout(70);
   const dimensions=await page.evaluate(()=>({viewport:window.innerWidth,document:document.documentElement.scrollWidth,body:document.body.scrollWidth}));
   assert.ok(dimensions.document<=dimensions.viewport+1,"Horizontal overflow at width "+width+": "+JSON.stringify(dimensions));
  }
  await page.setViewportSize({width:360,height:800});
  await page.locator('[data-mode="graph"]').click();
  assert.notEqual(await page.locator("#graph-canvas").evaluate(el=>el.getBoundingClientRect().width),0);
  await page.locator('[data-mode="statistics"]').click();
  assert.equal(await page.locator("#statistics-entry-body tr").count(),8);
  assertNoRuntimeErrors(errors);
 }finally{await context.close();}
});

test("service worker caches the calculator for offline reload after first visit",async()=>{
 const {context,page,errors}=await openPage();
 try{
  await page.waitForFunction(()=>("serviceWorker"in navigator),{timeout:5000});
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  await page.reload({waitUntil:"networkidle"});
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{timeout:10000});
  await context.setOffline(true);
  await page.reload({waitUntil:"domcontentloaded"});
  assert.equal(await page.title(),"Scientific Calculator | VOIDPHANTOMS PRIME");
  await page.locator("#expression").fill("6*7");
  await page.locator("#expression").press("Enter");
  assert.equal((await page.locator("#result").textContent()).trim(),"42");
  assertNoRuntimeErrors(errors);
 }finally{await context.setOffline(false);await context.close();}
});

test("corrupt local storage is sanitised without runtime errors or HTML injection",async()=>{
 const context=await browser.newContext({viewport:{width:390,height:844}});
 await context.addInitScript(()=>{
  localStorage.setItem("vp-prime-history-v1",JSON.stringify([
   {id:"safe",expression:"2+2",result:4,source:"standard"},
   {id:"bad",expression:"<img src=x onerror=alert(1)>",result:"<script>alert(1)</script>",source:"standard"},
   {id:"long",expression:"x".repeat(4000),result:1,source:"standard"}
  ]));
  localStorage.setItem("vp-prime-memory-v1",JSON.stringify("Infinity"));
  localStorage.setItem("vp-prime-settings-v1",JSON.stringify({theme:"unknown",angleMode:"INVALID",precision:999,notation:"broken",grouping:"yes"}));
 });
 const page=await context.newPage(),errors=[];
 page.on("pageerror",error=>errors.push(error.message));
 await page.goto(BASE,{waitUntil:"networkidle"});
 assert.equal(await page.locator("body").getAttribute("data-theme"),"dark");
 assert.equal((await page.locator("#memory-value").textContent()).trim(),"0");
 assert.equal(await page.locator(".history-item").count(),2);
 assert.equal(await page.locator("img").count(),1);
 assert.deepEqual(errors,[]);
 await context.close();
});

test("statistics blank observations and complex argument output are handled correctly",async()=>{
 const {context,page,errors}=await openPage();
 try{
  await page.locator('[data-mode="statistics"]').click();
  await page.locator("#statistics-add-value").click();
  await page.locator("#statistics-run").click();
  assert.match(await page.locator("#statistics-result").textContent(),/blank entries/i);
  await page.locator("#statistics-entry-body tr").last().locator("input").fill("22");
  await page.locator("#statistics-run").click();
  assert.ok((await page.locator("#statistics-result").textContent()).includes("22"));
  await page.locator('[data-mode="complex"]').click();
  await page.locator("#complex-a").fill("1");await page.locator("#complex-b").fill("1");
  await page.locator("#complex-operation").selectOption("argument");
  await page.locator("#complex-run").click();
  assert.match(await page.locator("#complex-result").textContent(),/45/);
  assertNoRuntimeErrors(errors);
 }finally{await context.close();}
});
test("vector mode rejects blank and malformed comma-separated components",async()=>{
 const {context,page,errors}=await openPage();
 try{
  await page.locator('[data-mode="matrix"]').click();
  await page.locator("#matrix-submode").selectOption("vector");
  await page.locator("#vector-a").fill("1,,3");
  await page.locator("#vector-operation").selectOption("dot");
  await page.locator("#vector-run").click();
  assert.match(await page.locator("#vector-result").textContent(),/cells cannot be blank/i);
  await page.locator("#vector-operation").selectOption("magnitude");
  await page.locator("#vector-a").fill("3,4");
  await page.locator("#vector-b").fill("");
  await page.locator("#vector-run").click();
  assert.match(await page.locator("#vector-result").textContent(),/5/);
  assertNoRuntimeErrors(errors);
 }finally{await context.close();}
});

