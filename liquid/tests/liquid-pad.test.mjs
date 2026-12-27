import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { setupLiquidFullscreen } from "../fullscreen.mjs";

const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const main=readFileSync(new URL("../main.js",import.meta.url),"utf8");
const physicsSource=readFileSync(new URL("../physics.js",import.meta.url),"utf8");
const css=readFileSync(new URL("../liquid.css",import.meta.url),"utf8");

function createField(width=900,height=650){
  const source=physicsSource.replace("export class FluidField","class FluidField")+"\nglobalThis.FluidField=FluidField;";
  const sandbox={Float32Array,Uint8Array,Math,Array};
  vm.createContext(sandbox);
  vm.runInContext(source,sandbox);
  return new sandbox.FluidField(width,height);
}

test("Liquid page uses the shared root-level VoidPhantoms favicon formats",()=>{
  assert.match(html,/rel="icon" type="image\/x-icon" href="\.\.\/favicon\.ico\?v=20261227-void-mark"/);
  assert.match(html,/rel="icon" type="image\/svg\+xml" href="\.\.\/favicon\.svg\?v=20261227-void-mark"/);
  assert.match(html,/rel="icon" type="image\/png" sizes="32x32" href="\.\.\/favicon-32x32\.png\?v=20261227-void-mark"/);
  const pageUrl=new URL("https://voidphantoms.github.io/VoidPhantoms/liquid/");
  assert.equal(new URL("../favicon.ico",pageUrl).pathname,"/VoidPhantoms/favicon.ico");
  assert.equal(new URL("../favicon.svg",pageUrl).pathname,"/VoidPhantoms/favicon.svg");
  assert.equal(new URL("../favicon-32x32.png",pageUrl).pathname,"/VoidPhantoms/favicon-32x32.png");
});

test("liquid page refreshes the drawing-pad CSS, app and physics module caches",()=>{
  assert.match(html,/liquid\.css\?v=20261227-fullscreen-v1/);
  assert.match(html,/main\.js\?v=20261227-fullscreen-v1/);
  assert.match(main,/physics\.js\?v=20261227-paint-canvas-v2/);
});

test("drawing pad exposes eight presets, custom colour and adjustable brush",()=>{
  assert.equal((html.match(/class="ink-swatch/g)||[]).length,8);
  assert.match(html,/id="custom-color" type="color"/);
  assert.match(html,/id="brush-size" type="range"/);
  assert.match(html,/min="0\.55" max="2\.4"/);
  assert.match(html,/id="selected-ink"/);
});

test("canvas is accessible and explains paint, pause and reset actions",()=>{
  assert.match(html,/role="application" aria-describedby="pad-instructions"/);
  assert.match(html,/Choose an ink colour and brush width/);
  assert.match(html,/LIQUID DRAWING PAD/);
  assert.match(html,/id="pause"/);
  assert.match(html,/id="reset"/);
});

test("pointer drawing forwards the currently selected RGB pigment and brush scale",()=>{
  assert.match(main,/function hexToRgb\(hex\)/);
  assert.match(main,/function selectInk\(hex,name,sourceButton=null\)/);
  assert.match(main,/fluid\.splat\(x,y,dx,dy,strength,selectedColor,brushScale\)/);
  assert.match(main,/colorPicker\.addEventListener\('input'/);
  assert.match(main,/brushSize\.addEventListener\('input'/);
});

test("FluidField deposits red pigment into premultiplied channels and records paint mass",()=>{
  const field=createField();field.reset();
  field.splat(.5,.5,0,0,1,[1,0,0],1);
  const x=Math.floor(1+.5*(field.nx-2)),y=Math.floor(1+.5*(field.ny-2));
  const k=field.index(x,y);
  assert.ok(field.r[k]>0,"red pigment should be deposited");
  assert.equal(field.g[k],0,"green pigment should remain zero");
  assert.equal(field.b[k],0,"blue pigment should remain zero");
  assert.ok(field.dye[k]>0,"paint mass should be recorded");
});

test("FluidField deposits blue pigment in the blue channel",()=>{
  const field=createField();field.reset();
  field.splat(.5,.5,0,0,1,[0,0,1],1);
  const x=Math.floor(1+.5*(field.nx-2)),y=Math.floor(1+.5*(field.ny-2));
  const k=field.index(x,y);
  assert.equal(field.r[k],0);assert.equal(field.g[k],0);
  assert.ok(field.b[k]>0);
});

test("brush size changes the physical pigment footprint",()=>{
  const small=createField(),large=createField();
  for(const field of [small,large]){
    field.r.fill(0);field.g.fill(0);field.b.fill(0);
  }
  small.splat(.5,.5,0,0,1,[1,1,1],.55);
  large.splat(.5,.5,0,0,1,[1,1,1],2.4);
  const count=field=>field.r.reduce((total,value)=>total+(value>0?1:0),0);
  assert.ok(count(large)>count(small),"larger brush should affect more fluid cells");
});

test("texture packs displaced height and all three selected pigment channels",()=>{
  const field=createField();
  for(const channel of [field.r,field.g,field.b]) channel.fill(0);
  field.splat(.5,.5,0,0,1,[.2,.5,1],1);
  field.writeTexture(0);
  const x=Math.floor(1+.5*(field.nx-2)),y=Math.floor(1+.5*(field.ny-2));
  const offset=field.index(x,y)*4;
  assert.ok(field.pixels[offset]>0,"height channel must remain populated");
  assert.ok(field.pixels[offset+1]>0,"red pigment must reach texture");
  assert.ok(field.pixels[offset+2]>0,"green pigment must reach texture");
  assert.ok(field.pixels[offset+3]>field.pixels[offset+1],"blue pigment must remain distinct");
});

test("overlapping red and blue strokes mix to purple instead of additive white",()=>{
  const field=createField();field.reset();
  field.splat(.5,.5,0,0,1,[1,0,0],1);
  field.splat(.5,.5,0,0,1,[0,0,1],1);
  field.writeTexture(0);
  const x=Math.floor(1+.5*(field.nx-2)),y=Math.floor(1+.5*(field.ny-2));
  const offset=field.index(x,y)*4;
  const red=field.pixels[offset+1],green=field.pixels[offset+2],blue=field.pixels[offset+3];
  assert.ok(red>green*2,"mixed pigment should retain red");
  assert.ok(blue>green*2,"mixed pigment should retain blue");
  assert.ok(Math.abs(red-blue)<12,"equal red and blue paint should make balanced purple");
  assert.ok(green<80,"overlapping pigment must not turn white");
});

test("reset clears paint pigment and restores a blank canvas",()=>{
  const field=createField();
  field.splat(.5,.5,0,0,1,[1,.2,.1],1);
  assert.ok(field.dye.some(value=>value>0));
  field.reset();
  assert.equal(field.dye.some(value=>value>0),false);
  assert.equal(field.r.some(value=>value>0),false);
  assert.equal(field.g.some(value=>value>0),false);
  assert.equal(field.b.some(value=>value>0),false);
});

test("higher resolution fluid grid and balanced mesh tessellation reduce visible cell stepping",()=>{
  const field=createField(1536,864);
  assert.ok(field.nx>=220,"tablet fluid grid should be wider than the old 128 cells");
  assert.ok(field.nx*field.ny>128*86*2.5,"fluid grid should hold at least 2.5 times the old cells");
  assert.ok(field.nx*field.ny<=42000,"simulation remains under its bounded cell budget");
  assert.match(main,/meshBudget=57600/);
});

test("legacy splats without a colour keep a visible default colour palette",()=>{
  const field=createField();
  for(const channel of [field.r,field.g,field.b]) channel.fill(0);
  field.impulse=0;
  field.splat(.5,.5,0,0,1);
  const x=Math.floor(1+.5*(field.nx-2)),y=Math.floor(1+.5*(field.ny-2));
  const k=field.index(x,y);
  assert.ok(field.r[k]>0&&field.g[k]>0&&field.b[k]>0);
});

test("shader reads RGB pigment while responsive and reduced-motion styling remain",()=>{
  assert.match(main,/vec3 base=f\.gba/);
  assert.match(main,/spec\*\.19/);
  assert.match(main,/antialias:true/);
  assert.match(css,/@media\(max-width:700px\)/);
  assert.match(css,/@media\(max-width:390px\)/);
  assert.match(css,/prefers-reduced-motion:\s*reduce/);
  assert.match(css,/\.drawing-dock/);
});


// Small DOM event harness keeps the fullscreen API behavior tests deterministic in Node.\nfunction mockEventTarget(){
  const listeners=new Map();
  return {
    addEventListener(type,listener){
      if(!listeners.has(type))listeners.set(type,new Set());
      listeners.get(type).add(listener);
    },
    removeEventListener(type,listener){
      listeners.get(type)?.delete(listener);
    },
    dispatch(type){
      return [...(listeners.get(type)||[])].map(listener=>listener());
    }
  };
}

function createFullscreenMocks(){
  const documentRef=mockEventTarget();
  documentRef.fullscreenEnabled=true;
  documentRef.fullscreenElement=null;
  documentRef.exitFullscreen=async()=>{
    documentRef.fullscreenElement=null;
    documentRef.dispatch("fullscreenchange");
  };
  const stage=mockEventTarget();
  const canvas=mockEventTarget();
  const button=mockEventTarget();
  button.hidden=true;
  button.textContent="";
  button.attributes={};
  button.setAttribute=(name,value)=>{button.attributes[name]=value;};
  return {documentRef,stage,canvas,button};
}

test("Liquid Canvas exposes an accessible fullscreen toggle and refreshes its own assets",()=>{
  assert.match(html,/liquid\.css\?v=20261227-fullscreen-v1/);
  assert.match(html,/id="fullscreen-toggle"[^>]*aria-label="Enter fullscreen mode"[^>]*hidden/);
  assert.match(main,/fullscreen\.mjs\?v=20261227-fullscreen-v1/);
  assert.match(main,/setupLiquidFullscreen\(\{stage,canvas,button:fullscreenButton,documentRef:document,onChange:resize\}\)/);
  assert.match(css,/\.liquid-stage:fullscreen\{[^}]*min-height:0/);
});

test("fullscreen controller attempts entry on load and keeps the shrink control synchronized",async()=>{
  const mocks=createFullscreenMocks();
  let requestedOptions=null;
  mocks.stage.requestFullscreen=async options=>{
    requestedOptions=options;
    mocks.documentRef.fullscreenElement=mocks.stage;
    mocks.documentRef.dispatch("fullscreenchange");
  };
  const changes=[];
  const controller=setupLiquidFullscreen({...mocks,onChange:active=>changes.push(active)});
  assert.equal(mocks.button.hidden,false);
  assert.equal(await controller.initialAttempt,true);
  assert.deepEqual(requestedOptions,{navigationUI:"hide"});
  assert.equal(mocks.button.textContent,"Shrink view");
  assert.equal(mocks.button.attributes["aria-label"],"Exit fullscreen mode");
  assert.equal(mocks.button.attributes["aria-pressed"],"true");
  const clickResults=mocks.button.dispatch("click");
  await Promise.all(clickResults);
  assert.equal(mocks.documentRef.fullscreenElement,null);
  assert.equal(mocks.button.textContent,"Full screen");
  assert.equal(mocks.button.attributes["aria-pressed"],"false");
  assert.deepEqual(changes,[false,true,false]);
  controller.destroy();
});

test("a rejected automatic attempt retries once on the first canvas gesture",async()=>{
  const mocks=createFullscreenMocks();
  let calls=0;
  mocks.stage.requestFullscreen=async()=>{
    calls++;
    if(calls===1)throw new Error("User activation required");
    mocks.documentRef.fullscreenElement=mocks.stage;
    mocks.documentRef.dispatch("fullscreenchange");
  };
  const controller=setupLiquidFullscreen(mocks);
  assert.equal(await controller.initialAttempt,false);
  assert.equal(calls,1);
  mocks.canvas.dispatch("pointerdown");
  assert.equal(calls,2);
  assert.equal(mocks.documentRef.fullscreenElement,mocks.stage);
  mocks.canvas.dispatch("pointerdown");
  assert.equal(calls,2,"the gesture fallback must run only once");
  controller.destroy();
});

test("fullscreen control stays hidden when the browser does not support the API",async()=>{
  const mocks=createFullscreenMocks();
  mocks.documentRef.fullscreenEnabled=false;
  const controller=setupLiquidFullscreen(mocks);
  assert.equal(controller.supported,false);
  assert.equal(await controller.initialAttempt,false);
  assert.equal(mocks.button.hidden,true);
  controller.destroy();
});
