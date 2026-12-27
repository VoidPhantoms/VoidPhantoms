import * as THREE from "three";

/*
 * VOIDPHANTOMS / ECLIPSE COSMIC DRIFT
 * Real perspective scene: layered procedural nebula, depth-distributed stars,
 * a distant ringed planet and an occasional meteor. No touch-ripple simulation.
 */
(() => {
  "use strict";
  const canvas=document.getElementById("cosmic-background");
  if(!canvas)return;
  const motionButton=document.getElementById("motion-toggle");
  const reducedMotion=window.matchMedia("(prefers-reduced-motion: reduce)");
  const compact=window.matchMedia("(max-width: 760px)").matches;
  const lowMemory=Number(navigator.deviceMemory||8)<=4;
  const saveData=Boolean(navigator.connection&&navigator.connection.saveData);
  const lowPower=compact||lowMemory||saveData;
  const frameInterval=lowPower?1000/28:1000/42;
  let renderer=null,scene=null,camera=null,resizeObserver=null;
  let frameRequest=0,lastFrame=0,lastDraw=0,elapsed=0;
  let running=!reducedMotion.matches&&(!motionButton||motionButton.getAttribute("aria-pressed")!=="true");
  let pageVisible=!document.hidden,disposed=false;
  let pointerX=0,pointerY=0,targetX=0,targetY=0;
  let stars=null,dust=null,planetGroup=null,meteor=null;
  let meteorAge=0,meteorDelay=10+Math.random()*12;
  let meteorStart=new THREE.Vector3(),meteorDirection=new THREE.Vector3(1,-0.62,0);
  const nebulaMaterials=[],geometries=new Set(),materials=new Set();

  const nebulaVertex=`
    varying vec2 vUv;
    void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}
  `;
  const nebulaFragment=`
    precision highp float;
    varying vec2 vUv;
    uniform float uTime,uSeed,uIntensity;
    uniform vec3 uTintA,uTintB,uTintC;
    float hash21(vec2 p){
      p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);
    }
    float noise2d(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
      float a=hash21(i),b=hash21(i+vec2(1.0,0.0));
      float c=hash21(i+vec2(0.0,1.0)),d=hash21(i+vec2(1.0,1.0));
      return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
    }
    float fbm(vec2 p){
      float v=0.0,a=0.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);
      for(int i=0;i<4;i++){v+=a*noise2d(p);p=m*p;a*=0.5;}
      return v;
    }
    void main(){
      vec2 p=(vUv-0.5)*vec2(4.2,2.5);
      vec2 drift=vec2(uTime*0.006,-uTime*0.004);
      vec2 warp=vec2(fbm(p*1.05+vec2(uSeed,2.1)+drift),
                     fbm(p*1.05+vec2(7.3,uSeed)-drift));
      vec2 q=p+warp*1.05-0.52;
      float broad=fbm(q*1.42+vec2(uSeed*0.17,-uSeed*0.11));
      float detail=fbm(q*3.05+vec2(-uTime*0.009,uTime*0.006)+uSeed);
      float filament=1.0-smoothstep(0.035,0.25,abs(detail-0.52));
      float curve=q.y-0.19*sin(q.x*1.32+uSeed*0.7);
      float band=exp(-curve*curve*2.0);
      float cloud=smoothstep(0.43,0.78,broad+detail*0.12);
      float density=(cloud*0.58+pow(filament,3.0)*0.075)*band;
      float edge=1.0-smoothstep(0.48,1.55,length((vUv-0.5)*vec2(2.25,1.48)));
      density*=edge;
      vec3 colour=mix(uTintA,uTintB,smoothstep(0.38,0.76,broad));
      colour=mix(colour,uTintC,smoothstep(0.63,0.88,detail)*0.28);
      float alpha=clamp(density*uIntensity,0.0,0.38);
      gl_FragColor=vec4(colour,alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;
  const starVertex=`
    attribute float aSize;attribute float aPhase;attribute vec3 aColor;
    uniform float uTime;varying vec3 vColor;varying float vPulse;
    void main(){
      vColor=aColor;vPulse=0.84+0.16*sin(uTime*(0.45+aPhase*0.06)+aPhase);
      vec4 viewPosition=modelViewMatrix*vec4(position,1.0);
      gl_Position=projectionMatrix*viewPosition;
      gl_PointSize=clamp(aSize*(120.0/max(20.0,-viewPosition.z)),0.7,4.2);
    }
  `;
  const starFragment=`
    precision highp float;varying vec3 vColor;varying float vPulse;
    void main(){
      float r=length(gl_PointCoord-0.5);
      float halo=1.0-smoothstep(0.08,0.5,r);
      float core=1.0-smoothstep(0.0,0.19,r);
      float alpha=(halo*0.36+core*0.92)*vPulse;
      if(alpha<0.012)discard;
      gl_FragColor=vec4(vColor,alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;
  const atmosphereVertex=`
    varying vec3 vNormalView;varying vec3 vViewPosition;
    void main(){
      vec4 p=modelViewMatrix*vec4(position,1.0);
      vNormalView=normalize(normalMatrix*normal);vViewPosition=-p.xyz;
      gl_Position=projectionMatrix*p;
    }
  `;
  const atmosphereFragment=`
    precision highp float;varying vec3 vNormalView;varying vec3 vViewPosition;
    uniform vec3 uColor;uniform float uOpacity;
    void main(){
      float facing=max(dot(normalize(vNormalView),normalize(vViewPosition)),0.0);
      float rim=pow(1.0-facing,3.0);
      gl_FragColor=vec4(uColor,smoothstep(0.08,0.96,rim)*uOpacity);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;

  function remember(object){
    if(object.geometry)geometries.add(object.geometry);
    const list=Array.isArray(object.material)?object.material:[object.material];
    list.filter(Boolean).forEach(m=>materials.add(m));
  }
  function createNebula(o){
    const material=new THREE.ShaderMaterial({
      uniforms:{
        uTime:{value:0},uSeed:{value:o.seed},uIntensity:{value:o.intensity},
        uTintA:{value:new THREE.Color(o.tintA)},
        uTintB:{value:new THREE.Color(o.tintB)},
        uTintC:{value:new THREE.Color(o.tintC)}
      },
      vertexShader:nebulaVertex,fragmentShader:nebulaFragment,
      transparent:true,blending:THREE.AdditiveBlending,
      depthWrite:false,depthTest:true,side:THREE.DoubleSide,toneMapped:false
    });
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(o.width,o.height),material);
    mesh.position.set(o.x,o.y,o.z);mesh.rotation.z=o.rotation;
    scene.add(mesh);nebulaMaterials.push(material);remember(mesh);
  }
  function randomGenerator(seed){
    let value=seed>>>0;
    return function(){
      value+=0x6D2B79F5;let t=value;
      t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);
      return((t^t>>>14)>>>0)/4294967296;
    };
  }
  function createStarField(count,seed,depthBias,sizeScale){
    const random=randomGenerator(seed);
    const positions=new Float32Array(count*3),sizes=new Float32Array(count);
    const phases=new Float32Array(count),colours=new Float32Array(count*3);
    const palette=["#e9e3ff","#c0a5ff","#b6c9f5","#e8c5b1"].map(c=>new THREE.Color(c));
    const aspect=Math.max(0.75,Math.min(2.1,window.innerWidth/Math.max(1,window.innerHeight)));
    for(let i=0;i<count;i++){
      const distance=depthBias+random()*118;
      positions[i*3]=(random()-0.5)*distance*1.55*aspect;
      positions[i*3+1]=(random()-0.5)*distance*0.82;
      positions[i*3+2]=24-distance;
      sizes[i]=(0.34+Math.pow(random(),2.1)*1.35)*sizeScale;
      phases[i]=random()*Math.PI*2;
      const pick=random(),colour=pick<0.62?palette[0]:pick<0.84?palette[1]:pick<0.95?palette[2]:palette[3];
      colours[i*3]=colour.r;colours[i*3+1]=colour.g;colours[i*3+2]=colour.b;
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.BufferAttribute(positions,3));
    geometry.setAttribute("aSize",new THREE.BufferAttribute(sizes,1));
    geometry.setAttribute("aPhase",new THREE.BufferAttribute(phases,1));
    geometry.setAttribute("aColor",new THREE.BufferAttribute(colours,3));
    const material=new THREE.ShaderMaterial({
      uniforms:{uTime:{value:0}},vertexShader:starVertex,fragmentShader:starFragment,
      transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,depthTest:true,toneMapped:false
    });
    const points=new THREE.Points(geometry,material);
    points.frustumCulled=false;scene.add(points);remember(points);return points;
  }
  function createPlanet(){
    planetGroup=new THREE.Group();planetGroup.position.set(18,-8,-55);
    planetGroup.rotation.set(0.18,0.12,-0.23);
    const planet=new THREE.Mesh(
      new THREE.SphereGeometry(7.7,48,36),
      new THREE.MeshStandardMaterial({
        color:new THREE.Color("#171326"),emissive:new THREE.Color("#110c20"),
        emissiveIntensity:0.34,roughness:0.93,metalness:0.09
      })
    );
    planet.rotation.z=0.11;planetGroup.add(planet);remember(planet);
    const atmosphere=new THREE.Mesh(
      new THREE.SphereGeometry(8.06,40,32),
      new THREE.ShaderMaterial({
        uniforms:{uColor:{value:new THREE.Color("#9b7bd1")},uOpacity:{value:0.31}},
        vertexShader:atmosphereVertex,fragmentShader:atmosphereFragment,
        transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false
      })
    );
    planetGroup.add(atmosphere);remember(atmosphere);
    const ring=new THREE.Mesh(
      new THREE.RingGeometry(9.0,12.1,112),
      new THREE.MeshBasicMaterial({
        color:new THREE.Color("#a891d0"),transparent:true,opacity:0.16,
        side:THREE.DoubleSide,blending:THREE.AdditiveBlending,depthWrite:false
      })
    );
    ring.rotation.set(1.28,0.21,-0.28);planetGroup.add(ring);remember(ring);
    scene.add(planetGroup);
    const moon=new THREE.Mesh(
      new THREE.SphereGeometry(0.84,20,16),
      new THREE.MeshStandardMaterial({color:new THREE.Color("#453955"),roughness:0.96,metalness:0.02})
    );
    moon.position.set(27,4,-64);scene.add(moon);remember(moon);
  }
  function createMeteor(){
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.BufferAttribute(new Float32Array(6),3));
    const material=new THREE.LineBasicMaterial({
      color:new THREE.Color("#d5c1ff"),transparent:true,opacity:0,
      blending:THREE.AdditiveBlending,depthWrite:false
    });
    meteor=new THREE.Line(geometry,material);meteor.visible=false;
    meteor.frustumCulled=false;scene.add(meteor);remember(meteor);
  }
  function launchMeteor(){
    const side=Math.random()<0.5?-1:1;
    meteorStart.set(side<0?-48:48,13+Math.random()*19,-28-Math.random()*52);
    meteorDirection.set(side<0?1:-1,-0.58-Math.random()*0.28,0);
    meteorAge=0;meteor.visible=true;
  }
  function updateMeteor(delta){
    if(!meteor)return;
    if(!meteor.visible){meteorDelay-=delta;if(meteorDelay<=0)launchMeteor();return;}
    meteorAge+=delta;
    const progress=Math.min(1,meteorAge/0.92);
    const head=meteorStart.clone().addScaledVector(meteorDirection,progress*33);
    const tail=head.clone().addScaledVector(meteorDirection,-5.4);
    const attribute=meteor.geometry.attributes.position;
    attribute.setXYZ(0,tail.x,tail.y,tail.z);attribute.setXYZ(1,head.x,head.y,head.z);
    attribute.needsUpdate=true;meteor.material.opacity=Math.sin(progress*Math.PI)*0.58;
    if(progress>=1){meteor.visible=false;meteor.material.opacity=0;meteorDelay=13+Math.random()*18;}
  }
  function renderOnce(){
    if(renderer&&scene&&camera&&!disposed&&pageVisible)renderer.render(scene,camera);
  }
  function requestFrame(){
    if(frameRequest||!running||!pageVisible||disposed)return;
    frameRequest=requestAnimationFrame(animate);
  }
  function stopAnimation(){
    if(frameRequest)cancelAnimationFrame(frameRequest);
    frameRequest=0;lastFrame=0;lastDraw=0;
  }
  function animate(now){
    frameRequest=0;if(!running||!pageVisible||disposed||!renderer)return;
    if(lastDraw&&now-lastDraw<frameInterval){requestFrame();return;}
    const delta=lastFrame?Math.min((now-lastFrame)/1000,0.05):1/60;
    lastFrame=now;lastDraw=now;elapsed+=delta;
    targetX+=(pointerX*0.65-targetX)*0.018;
    targetY+=(pointerY*0.42-targetY)*0.018;
    camera.position.x+=(targetX-camera.position.x)*0.02;
    camera.position.y+=(-targetY-camera.position.y)*0.02;camera.lookAt(0,0,0);
    stars.material.uniforms.uTime.value=elapsed;
    dust.material.uniforms.uTime.value=elapsed*0.62;
    stars.rotation.y=elapsed*0.0019;stars.rotation.x=Math.sin(elapsed*0.035)*0.008;
    dust.rotation.y=-elapsed*0.0027;dust.rotation.x=elapsed*0.0011;
    nebulaMaterials.forEach((m,i)=>m.uniforms.uTime.value=elapsed*(i===0?1:0.72));
    if(planetGroup){
      planetGroup.rotation.y=0.12+Math.sin(elapsed*0.035)*0.018;
      planetGroup.rotation.z=-0.23+Math.sin(elapsed*0.022)*0.008;
    }
    updateMeteor(delta);renderer.render(scene,camera);requestFrame();
  }
  function setRunning(next){
    running=Boolean(next)&&pageVisible&&!disposed;
    if(running)requestFrame();else{stopAnimation();renderOnce();}
  }
  function syncMotionButton(){
    const paused=motionButton&&motionButton.getAttribute("aria-pressed")==="true";
    setRunning(!paused);
  }
  function onMotionToggle(){requestAnimationFrame(syncMotionButton);}
  function onReducedMotion(event){if(event.matches)setRunning(false);}
  function onVisibility(){
    pageVisible=!document.hidden;
    if(!pageVisible)stopAnimation();else if(running)requestFrame();else renderOnce();
  }
  function onMouseMove(event){
    if(!window.matchMedia("(pointer:fine)").matches)return;
    pointerX=(event.clientX/Math.max(1,window.innerWidth)-0.5)*2;
    pointerY=(event.clientY/Math.max(1,window.innerHeight)-0.5)*2;
    if(!running)renderOnce();
  }
  function resize(){
    if(!renderer||!camera||disposed)return;
    camera.aspect=window.innerWidth/Math.max(1,window.innerHeight);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,lowPower?1:1.2));
    renderer.setSize(Math.max(1,window.innerWidth),Math.max(1,window.innerHeight),false);
    if(running)requestFrame();else renderOnce();
  }
  function onContextLost(event){
    event.preventDefault();stopAnimation();
    document.documentElement.classList.add("cosmic-unavailable");
    canvas.dataset.state="context-lost";
  }
  async function onContextRestored(){
    try{
      if(!renderer||disposed)return;
      await renderer.compileAsync(scene,camera);
      document.documentElement.classList.remove("cosmic-unavailable");
      canvas.dataset.state="ready";
      if(running)requestFrame();else renderOnce();
    }catch(error){fail(error);}
  }
  function fail(error){
    console.warn("[VoidPhantoms cosmic background] WebGL unavailable:",error);
    stopAnimation();document.documentElement.classList.add("cosmic-unavailable");
    canvas.dataset.state="fallback";renderer?.dispose();renderer=null;
  }
  function dispose(){
    if(disposed)return;disposed=true;stopAnimation();resizeObserver?.disconnect();
    scene?.traverse(remember);
    geometries.forEach(g=>g.dispose());
    materials.forEach(m=>{
      Object.values(m).forEach(value=>{if(value&&value.isTexture)value.dispose();});
      m.dispose();
    });
    renderer?.dispose();renderer=null;
  }
  async function initialise(){
    try{
      renderer=new THREE.WebGLRenderer({
        canvas,alpha:false,antialias:false,depth:true,stencil:false,
        powerPreference:lowPower?"low-power":"high-performance"
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,lowPower?1:1.2));
      renderer.setSize(window.innerWidth,window.innerHeight,false);
      renderer.outputColorSpace=THREE.SRGBColorSpace;
      renderer.toneMapping=THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure=1.08;
      renderer.setClearColor(new THREE.Color("#090811"),1);
      scene=new THREE.Scene();scene.background=new THREE.Color("#090811");
      scene.fog=new THREE.FogExp2(new THREE.Color("#090811"),0.00165);
      camera=new THREE.PerspectiveCamera(46,window.innerWidth/Math.max(1,window.innerHeight),0.1,260);
      camera.position.set(0,0,24);camera.lookAt(0,0,0);
      scene.add(new THREE.HemisphereLight(0xd9d0ff,0x100d1b,0.56));
      const key=new THREE.DirectionalLight(0xbba9ee,1.12);key.position.set(-28,24,22);scene.add(key);
      const rim=new THREE.PointLight(0x9277c5,22,96,1.7);rim.position.set(15,8,-30);scene.add(rim);
      createNebula({
        width:154,height:96,x:-7,y:1,z:-48,rotation:-0.13,seed:2.4,intensity:1.15,
        tintA:"#3d285f",tintB:"#9b73cb",tintC:"#74506d"
      });
      createNebula({
        width:142,height:88,x:12,y:-7,z:-64,rotation:0.19,seed:7.8,intensity:0.74,
        tintA:"#252850",tintB:"#656da7",tintC:"#8b5a55"
      });
      stars=createStarField(lowPower?1450:2850,12017,22,1.0);
      dust=createStarField(lowPower?300:620,7823,34,0.58);
      createPlanet();createMeteor();
      resizeObserver=new ResizeObserver(resize);resizeObserver.observe(document.documentElement);
      window.addEventListener("resize",resize,{passive:true});
      window.addEventListener("mousemove",onMouseMove,{passive:true});
      document.addEventListener("visibilitychange",onVisibility);
      canvas.addEventListener("webglcontextlost",onContextLost,false);
      canvas.addEventListener("webglcontextrestored",onContextRestored,false);
      motionButton?.addEventListener("click",onMotionToggle);
      reducedMotion.addEventListener?.("change",onReducedMotion);
      window.addEventListener("pagehide",dispose,{once:true});
      await renderer.compileAsync(scene,camera);
      if(disposed)return;
      document.documentElement.classList.remove("cosmic-unavailable");
      document.documentElement.classList.add("cosmic-ready");
      canvas.dataset.state="ready";
      if(motionButton&&motionButton.getAttribute("aria-pressed")==="true")running=false;
      if(reducedMotion.matches&&!motionButton)running=false;
      if(running)requestFrame();else renderOnce();
    }catch(error){fail(error);}
  }
  initialise();
})();
