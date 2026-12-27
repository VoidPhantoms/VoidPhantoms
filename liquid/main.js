import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.js';
import { FluidField } from './physics.js?v=20261227-paint-canvas-v2';

const canvas=document.getElementById('liquid-canvas');
const status=document.getElementById('status');
const hint=document.getElementById('hint');
const pauseButton=document.getElementById('pause');
const resetButton=document.getElementById('reset');
const colorPicker=document.getElementById('custom-color');
const swatches=[...document.querySelectorAll('.ink-swatch')];
const brushSize=document.getElementById('brush-size');
const brushReadout=document.getElementById('brush-readout');
const selectedInk=document.getElementById('selected-ink');
const installButton=document.getElementById('install-app');
const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
let selectedColor=[125/255,235/255,1];
let brushScale=1;
let renderer,scene,camera,mesh,texture,material,raf=0,paused=reducedMotion.matches,ready=false,lastTime=0,elapsed=0;
const fluid=new FluidField(window.innerWidth,window.innerHeight);
const pointer={down:false,px:0,py:0};

const vertexShader=`
  uniform sampler2D uFluid;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying float vHeight;
  void main(){
    vUv=uv;
    vec4 fluid=texture2D(uFluid,uv);
    float h=(fluid.r-.29)*1.95;
    vec3 p=position;
    p.z+=h;
    vHeight=h;
    vec4 world=modelMatrix*vec4(p,1.0);
    vWorld=world.xyz;
    gl_Position=projectionMatrix*viewMatrix*world;
  }
`;
const fragmentShader=`
  uniform sampler2D uFluid;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying float vHeight;
  void main(){
    vec4 f=texture2D(uFluid,vUv);
    vec3 dx=dFdx(vWorld),dy=dFdy(vWorld);
    vec3 N=normalize(cross(dx,dy));
    if(!gl_FrontFacing)N=-N;
    vec3 V=normalize(cameraPosition-vWorld),L=normalize(vec3(-.42,.72,.88));
    float diffuse=max(dot(N,L),0.0);
    float reflected=max(dot(reflect(-L,N),V),0.0);
    float spec=pow(reflected,76.0);
    float broad=pow(reflected,18.0);
    float fresnel=pow(1.0-max(dot(N,V),0.0),2.6);
    // The fluid texture already contains mass-weighted pigment reflectance.
    // Treat it as paint; never add overlapping pigment channels as light.
    vec3 base=f.gba;
    vec3 color=base*(.76+diffuse*.34);
    color+=vec3(.20,.28,.36)*broad*.075;
    color+=vec3(.52,.62,.72)*spec*.19;
    color+=mix(vec3(.08,.27,.34),vec3(.23,.18,.40),vUv.x)*fresnel*.12;
    float edge=smoothstep(0.0,.12,min(min(vUv.x,1.0-vUv.x),min(vUv.y,1.0-vUv.y)));
    color*=.58+.42*edge;
    gl_FragColor=vec4(color,1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function draw(){if(renderer&&ready)renderer.render(scene,camera);}
function upload(){texture.needsUpdate=true;}
function frame(now){
  raf=0;if(!ready||paused||document.hidden)return;
  const dt=lastTime?Math.min(.025,(now-lastTime)/1000):1/60;
  lastTime=now;elapsed+=dt;fluid.step(dt);fluid.writeTexture(elapsed);upload();
  material.uniforms.uTime.value=elapsed;draw();raf=requestAnimationFrame(frame);
}
function setRunning(){
  cancelAnimationFrame(raf);lastTime=0;
  if(!paused&&!document.hidden)raf=requestAnimationFrame(frame);
  status.textContent=paused?'FIELD PAUSED':'FLUID SOLVER ACTIVE';
  status.dataset.state=paused?'paused':'active';
  pauseButton.textContent=paused?'Resume field':'Pause field';
  pauseButton.setAttribute('aria-pressed',String(paused));
}
function resize(){
  if(!renderer||!camera||!mesh)return;
  const w=window.innerWidth,h=window.innerHeight,aspect=w/h;
  renderer.setSize(w,h,false);camera.left=-aspect*5.4;camera.right=aspect*5.4;
  camera.top=5.4;camera.bottom=-5.4;camera.updateProjectionMatrix();draw();
}
function reset(){fluid.reset();upload();draw();if(!paused)setRunning();}
function paint(x,y,dx,dy,strength=1){
  fluid.splat(x,y,dx,dy,strength,selectedColor,brushScale);
  if(paused){fluid.step(1/60);fluid.writeTexture(elapsed);upload();draw();}
}
function down(e){
  if(e.button!==undefined&&e.button!==0)return;
  pointer.down=true;pointer.px=e.clientX/window.innerWidth;pointer.py=e.clientY/window.innerHeight;
  canvas.setPointerCapture?.(e.pointerId);
  paint(pointer.px,pointer.py,0,0,1.1);
  hint.classList.add('hidden');
}
function move(e){
  if(!pointer.down)return;
  const x=e.clientX/window.innerWidth,y=e.clientY/window.innerHeight;
  const dx=x-pointer.px,dy=y-pointer.py;
  const distance=Math.hypot(dx,dy);
  if(distance>.00035)paint(x,y,dx,dy,Math.min(1.45,.78+distance*22));
  pointer.px=x;pointer.py=y;
}
function up(){pointer.down=false;}
function hexToRgb(hex){
  const value=Number.parseInt(hex.replace('#',''),16);
  return [(value>>16&255)/255,(value>>8&255)/255,(value&255)/255];
}
function selectInk(hex,name,sourceButton=null){
  selectedColor=hexToRgb(hex);
  colorPicker.value=hex;
  selectedInk.replaceChildren();
  const label=document.createElement('span');
  label.textContent=name.toUpperCase();
  const value=document.createElement('b');
  value.textContent=hex.toUpperCase();
  selectedInk.append(label,value);
  swatches.forEach(button=>{
    const active=button===sourceButton;
    button.classList.toggle('is-active',active);
    button.setAttribute('aria-pressed',String(active));
  });
  document.documentElement.style.setProperty('--selected-ink',hex);
}
function updateBrush(){
  brushScale=Number(brushSize.value);
  brushReadout.textContent=Math.round(brushScale*100)+'%';
}

let deferredInstallPrompt=null;
const isFullscreenApp=()=>window.matchMedia('(display-mode: fullscreen)').matches;
const isInstalledApp=()=>isFullscreenApp()||window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true;
if(isInstalledApp())installButton.hidden=true;

function showInstallHint(message){
  hint.textContent=message;
  hint.classList.remove('hidden');
  window.setTimeout(()=>hint.classList.add('hidden'),8500);
}
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  deferredInstallPrompt=event;
  installButton.hidden=isInstalledApp();
});
window.addEventListener('appinstalled',()=>{
  deferredInstallPrompt=null;
  installButton.hidden=true;
  status.textContent='FULLSCREEN APP INSTALLED · OPEN FROM HOME SCREEN';
});
installButton.addEventListener('click',async()=>{
  if(!deferredInstallPrompt){
    showInstallHint('OPEN BROWSER MENU ⋮ → INSTALL APP · THEN LAUNCH THE HOME-SCREEN ICON');
    return;
  }
  installButton.disabled=true;
  try{
    await deferredInstallPrompt.prompt();
    const choice=await deferredInstallPrompt.userChoice;
    if(choice?.outcome==='accepted'){
      installButton.textContent='APP INSTALLED';
      installButton.hidden=true;
      showInstallHint('INSTALLED · CLOSE THIS TAB AND OPEN LIQUID CANVAS FROM YOUR HOME SCREEN');
    }else{
      showInstallHint('INSTALL CANCELLED · YOU CAN INSTALL LATER FROM THE BROWSER MENU');
    }
  }catch(error){
    console.warn('Liquid Canvas install prompt unavailable:',error);
    showInstallHint('OPEN BROWSER MENU ⋮ → INSTALL APP');
  }finally{
    deferredInstallPrompt=null;
    installButton.disabled=false;
  }
});

try{
  renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.6));
  renderer.setSize(window.innerWidth,window.innerHeight,false);
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;
  scene=new THREE.Scene();
  const aspect=window.innerWidth/window.innerHeight;
  camera=new THREE.OrthographicCamera(-aspect*5.4,aspect*5.4,5.4,-5.4,.1,100);
  camera.position.set(0,0,24);camera.lookAt(0,0,0);
  texture=new THREE.DataTexture(fluid.pixels,fluid.nx,fluid.ny,THREE.RGBAFormat,THREE.UnsignedByteType);
  texture.minFilter=THREE.LinearFilter;texture.magFilter=THREE.LinearFilter;
  texture.generateMipmaps=false;texture.needsUpdate=true;texture.flipY=false;
  const meshBudget=57600;
  const widthSegments=Math.max(180,Math.min(420,Math.round(Math.sqrt(meshBudget*aspect))));
  const heightSegments=Math.max(160,Math.min(360,Math.round(meshBudget/widthSegments)));
  const geometry=new THREE.PlaneGeometry(aspect*10.9,10.9,widthSegments,heightSegments);
  material=new THREE.ShaderMaterial({uniforms:{uFluid:{value:texture},uTime:{value:0}},vertexShader,fragmentShader,side:THREE.DoubleSide,transparent:false,depthWrite:true});
  mesh=new THREE.Mesh(geometry,material);mesh.rotation.x=-.11;scene.add(mesh);
  ready=true;document.documentElement.classList.add('liquid-ready');
  document.querySelector('.fallback-waves').style.display='none';
  draw();window.addEventListener('resize',resize,{passive:true});
  canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);
  canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);
  pauseButton.addEventListener('click',()=>{paused=!paused;setRunning();});
  resetButton.addEventListener('click',reset);
  swatches.forEach(button=>button.addEventListener('click',()=>{
    selectInk(button.dataset.color,button.dataset.name,button);
  }));
  colorPicker.addEventListener('input',()=>selectInk(colorPicker.value,'Custom ink'));
  brushSize.addEventListener('input',updateBrush);
  updateBrush();
  selectInk(colorPicker.value,'Ice glow',swatches[0]);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(raf);raf=0;}else if(!paused)setRunning();});
  reducedMotion.addEventListener?.('change',e=>{paused=e.matches;setRunning();});
  if(paused){status.textContent='REDUCED MOTION · TAP TO STIR';status.dataset.state='paused';pauseButton.textContent='Resume field';pauseButton.setAttribute('aria-pressed','true');}
  else setRunning();
  window.setTimeout(()=>hint.classList.add('hidden'),5200);
}catch(error){
  console.error('Liquid renderer could not initialize:',error);
  status.textContent='STATIC PREVIEW · GRAPHICS UNAVAILABLE';status.dataset.state='paused';
  pauseButton.disabled=true;resetButton.disabled=true;
}
