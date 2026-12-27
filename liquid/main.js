import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.js';
import { FluidField } from './physics.js';

const canvas=document.getElementById('liquid-canvas');
const status=document.getElementById('status');
const hint=document.getElementById('hint');
const pauseButton=document.getElementById('pause');
const resetButton=document.getElementById('reset');
const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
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
    float h=(fluid.r-.35)*2.6;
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
    float spec=pow(max(dot(reflect(-L,N),V),0.0),54.0);
    float broad=pow(max(dot(reflect(-L,N),V),0.0),13.0);
    float fresnel=pow(1.0-max(dot(N,V),0.0),3.0);
    float dye=max(f.g,f.b);
    vec3 deep=vec3(.025,.018,.060),violet=vec3(.34,.19,.62);
    vec3 cyan=vec3(.10,.54,.66),amber=vec3(.70,.34,.18);
    vec3 base=mix(deep,violet,clamp(f.g*.95,0.0,.9));
    base=mix(base,cyan,clamp(f.b*.72,0.0,.68));
    base=mix(base,amber,clamp((f.g-f.b)*.42,0.0,.42));
    float contour=sin((vUv.x*3.0+vUv.y*2.0+uTime*.018)*18.0+vHeight*7.0)*.5+.5;
    base+=vec3(.045,.035,.09)*contour*(.18+dye*.22);
    vec3 color=base*(.52+diffuse*.52)+vec3(.30,.23,.50)*broad*.32;
    color+=vec3(.68,.51,1.0)*spec*.92;
    color+=mix(vec3(.20,.55,.72),vec3(.70,.46,.96),vUv.x)*fresnel*.42;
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
function down(e){
  pointer.down=true;pointer.px=e.clientX/window.innerWidth;pointer.py=e.clientY/window.innerHeight;
  canvas.setPointerCapture?.(e.pointerId);fluid.splat(pointer.px,pointer.py,0,0,1.1);
  if(paused){fluid.step(1/60);fluid.writeTexture(elapsed);upload();draw();}
  hint.classList.add('hidden');
}
function move(e){
  if(!pointer.down)return;
  const x=e.clientX/window.innerWidth,y=e.clientY/window.innerHeight;
  const dx=x-pointer.px,dy=y-pointer.py;
  if(Math.abs(dx)+Math.abs(dy)>.0005)fluid.splat(x,y,dx,dy,1);
  pointer.px=x;pointer.py=y;
  if(paused){fluid.step(1/60);fluid.writeTexture(elapsed);upload();draw();}
}
function up(){pointer.down=false;}

try{
  renderer=new THREE.WebGLRenderer({canvas,antialias:false,alpha:false,powerPreference:'high-performance'});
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
  const geometry=new THREE.PlaneGeometry(aspect*10.9,10.9,240,136);
  material=new THREE.ShaderMaterial({uniforms:{uFluid:{value:texture},uTime:{value:0}},vertexShader,fragmentShader,side:THREE.DoubleSide,transparent:false,depthWrite:true});
  mesh=new THREE.Mesh(geometry,material);mesh.rotation.x=-.11;scene.add(mesh);
  ready=true;document.documentElement.classList.add('liquid-ready');
  document.querySelector('.fallback-waves').style.display='none';
  draw();window.addEventListener('resize',resize,{passive:true});
  canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);
  canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);
  pauseButton.addEventListener('click',()=>{paused=!paused;setRunning();});
  resetButton.addEventListener('click',reset);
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
