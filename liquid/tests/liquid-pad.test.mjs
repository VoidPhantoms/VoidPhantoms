import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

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

test("liquid page refreshes the drawing-pad CSS, app and physics module caches",()=>{
  assert.match(html,/liquid\.css\?v=20261227-drawing-pad-v1/);
  assert.match(html,/main\.js\?v=20261227-drawing-pad-v1/);
  assert.match(main,/physics\.js\?v=20261227-drawing-pad-v1/);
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

test("FluidField deposits custom red pigment without contaminating green or blue channels",()=>{
  const field=createField();
  for(const channel of [field.r,field.g,field.b]) channel.fill(0);
  field.u.fill(0);field.v.fill(0);
  field.splat(.5,.5,0,0,1,[1,0,0],1);
  const x=Math.floor(1+.5*(field.nx-2)),y=Math.floor(1+.5*(field.ny-2));
  const k=field.index(x,y);
  assert.ok(field.r[k]>0,"red pigment should be deposited");
  assert.equal(field.g[k],0,"green pigment should remain zero");
  assert.equal(field.b[k],0,"blue pigment should remain zero");
});

test("FluidField deposits custom blue pigment in the blue channel",()=>{
  const field=createField();
  for(const channel of [field.r,field.g,field.b]) channel.fill(0);
  field.splat(.5,.5,0,0,1,[0,0,1],1);
  const x=Math.floor(1+.5*(field.nx-2)),y=Math.floor(1+.5*(field.ny-2));
  const k=field.index(x,y);
  assert.equal(field.r[k],0);
  assert.equal(field.g[k],0);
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
  assert.match(main,/vec3 pigment=f\.gba/);
  assert.match(main,/pigmentColor=pigment\/max\(pigmentPeak/);
  assert.match(css,/@media\(max-width:700px\)/);
  assert.match(css,/@media\(max-width:390px\)/);
  assert.match(css,/prefers-reduced-motion:\s*reduce/);
  assert.match(css,/\.drawing-dock/);
});
