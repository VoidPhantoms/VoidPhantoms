const manifest=JSON.parse(readFileSync(new URL("../liquid.webmanifest",import.meta.url),"utf8"));

test("Liquid Canvas declares an installable fullscreen PWA manifest",()=>{
  assert.equal(manifest.name,"VoidPhantoms Liquid Canvas");
  assert.equal(manifest.display,"fullscreen");
  assert.deepEqual(manifest.display_override,["fullscreen","standalone"]);
  assert.equal(manifest.id,"/VoidPhantoms/liquid/");
  assert.equal(manifest.start_url,"/VoidPhantoms/liquid/?launch=fullscreen-app");
  assert.equal(manifest.scope,"/VoidPhantoms/liquid/");
  assert.equal(manifest.prefer_related_applications,false);
  assert.ok(manifest.icons.some(icon=>icon.type==="image/svg+xml"&&icon.sizes==="any"&&icon.purpose==="any"));
});

test("Liquid page links its manifest and exposes a user-approved install action",()=>{
  assert.match(html,/rel="manifest" href="\.\/liquid\.webmanifest\?v=20261227-fullscreen-app-v1"/);
  assert.match(html,/id="install-app"/);
  assert.match(html,/INSTALL FULLSCREEN/);
  assert.match(html,/apple-mobile-web-app-capable/);
});

test("install action uses the browser install prompt and does not force fullscreen on page load",()=>{
  assert.match(main,/beforeinstallprompt/);
  assert.match(main,/deferredInstallPrompt\.prompt\(\)/);
  assert.match(main,/userChoice/);
  assert.match(main,/display-mode: fullscreen/);
  assert.doesNotMatch(main,/requestFullscreen\(\)/);
});

test("installed app mode locks the experience to a fullscreen canvas",()=>{
  assert.match(css,/@media\(display-mode:fullscreen\)/);
  assert.match(css,/\.liquid-stage\{[^}]*height:100dvh/);
  assert.match(css,/\.game-section\{display:none!important\}/);
});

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
  assert.match(html,/liquid\.css\?v=20261227-paint-canvas-v2/);
  assert.match(html,/main\.js\?v=20261227-paint-canvas-v2/);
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
