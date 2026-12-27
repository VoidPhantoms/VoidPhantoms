import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

/*
 * VOIDPHANTOMS / ECLIPSE TIDAL
 * A genuinely displaced 3D Three.js surface.
 *
 * Physics: damped 2D wave equation on a discretised free surface,
 * integrated with a stable fixed time step. Pointer impulses inject
 * momentum; ripples propagate through the grid and displace mesh vertices.
 */
(() => {
  "use strict";

  const canvas = document.getElementById("liquid-background");
  if (!canvas) return;

  const motionButton = document.getElementById("motion-toggle");
  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const compact = window.matchMedia("(max-width: 760px)").matches;
  const lowMemory = Number(navigator.deviceMemory || 8) <= 4;
  const saveData = Boolean(navigator.connection && navigator.connection.saveData);
  const lowPower = compact || lowMemory || saveData;
  const FIXED_DT = 1 / 60;

  let renderer = null;
  let scene = null;
  let camera = null;
  let surface = null;
  let surfaceGeometry = null;
  let surfaceMaterial = null;
  let simScene = null;
  let simCamera = null;
  let simQuad = null;
  let simGeometry = null;
  let simMaterial = null;
  let waveState = null;
  let environmentTarget = null;
  let resizeObserver = null;
  let raycaster = null;
  let interactionPlane = null;
  let contextAvailable = false;
  let waveLinearFiltering = false;
  let running = !reducedMotionQuery.matches;
  let pageVisible = !document.hidden;
  let frameRequest = 0;
  let settleRequest = 0;
  let previousFrame = 0;
  let lastRenderedAt = 0;
  let accumulator = 0;
  let elapsed = 0;
  let ambientTimer = 0;
  let lastPointer = null;
  let pendingImpulses = [];
  let viewportAspect = 1;
  let surfaceWidth = 40;
  let surfaceHeight = 40;
  let disposed = false;

  const simulationSize = lowPower ? 192 : 320;
  const segmentsX = lowPower ? 150 : 260;
  const segmentsY = lowPower ? 96 : 176;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, lowPower ? 1 : 1.35);

  const simulationVertex = `  in vec3 position;
  in vec2 uv;
  out vec2 vUv;
  void main(){
    vUv=uv;
    gl_Position=vec4(position.xy,0.0,1.0);
  }`;

  const waveFragment = `  precision highp float;
  in vec2 vUv;
  out vec4 outState;
  uniform sampler2D uState;
  uniform vec2 uTexel;
  uniform float uDt;
  uniform float uWaveSpeed;
  uniform float uDamping;
  void main(){
    vec2 centre=texture(uState,vUv).rg;
    float left=texture(uState,vUv-vec2(uTexel.x,0.0)).r;
    float right=texture(uState,vUv+vec2(uTexel.x,0.0)).r;
    float down=texture(uState,vUv-vec2(0.0,uTexel.y)).r;
    float up=texture(uState,vUv+vec2(0.0,uTexel.y)).r;
    float laplacian=left+right+down+up-4.0*centre.r;
    float acceleration=uWaveSpeed*uWaveSpeed*laplacian-uDamping*centre.g;
    float velocity=centre.g+acceleration*uDt;
    float height=centre.r+velocity*uDt;
    outState=vec4(clamp(height,-1.2,1.2),clamp(velocity,-90.0,90.0),0.0,1.0);
  }`;

  const impulseFragment = `  precision highp float;
  in vec2 vUv;
  out vec4 outState;
  uniform sampler2D uState;
  uniform vec2 uResolution;
  uniform vec2 uCentre;
  uniform float uRadius;
  uniform float uImpulse;
  void main(){
    vec2 state=texture(uState,vUv).rg;
    vec2 delta=(vUv-uCentre)*uResolution;
    float radius=max(uRadius,1.0);
    float distanceToCentre=length(delta);
    float core=exp(-dot(delta,delta)/(radius*radius));
    float ring=exp(-pow((distanceToCentre-radius*1.65)/(radius*.48),2.0))*.18;
    float edge=core-ring;
    float velocity=clamp(state.g+uImpulse*edge,-90.0,90.0);
    outState=vec4(state.r,velocity,0.0,1.0);
  }`;

  function makeTarget() {
    const target = new THREE.WebGLRenderTarget(simulationSize, simulationSize, {
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      minFilter: waveLinearFiltering ? THREE.LinearFilter : THREE.NearestFilter,
      magFilter: waveLinearFiltering ? THREE.LinearFilter : THREE.NearestFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false
    });
    target.texture.name = "VoidPhantoms wave state";
    target.texture.generateMipmaps = false;
    return target;
  }

  function clearTarget(target) {
    const previousColor = renderer.getClearColor(new THREE.Color());
    const previousAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000,0);
    renderer.setRenderTarget(target);
    renderer.clear(true,false,false);
    renderer.setRenderTarget(null);
    renderer.setClearColor(previousColor,previousAlpha);
  }

  function resetWaveState() {
    if (waveState) {
      waveState.read.dispose();
      waveState.write.dispose();
    }
    waveState = { read: makeTarget(), write: makeTarget() };
    clearTarget(waveState.read);
    clearTarget(waveState.write);
    pendingImpulses.length = 0;
    applyImpulse({ x:.18, y:.25, strength:3.8, radius:17 });
    applyImpulse({ x:.78, y:.68, strength:-3.1, radius:21 });
    applyImpulse({ x:.53, y:.52, strength:2.6, radius:14 });
    for (let i=0;i<24;i++) simulateStep();
  }

  function renderSimulation(material) {
    simQuad.material = material;
    renderer.setRenderTarget(waveState.write);
    renderer.render(simScene, simCamera);
    renderer.setRenderTarget(null);
    const old = waveState.read;
    waveState.read = waveState.write;
    waveState.write = old;
  }

  function applyImpulse(impulse) {
    if (!waveState || !contextAvailable) return;
    simMaterial.userData.impulse.uniforms.uState.value = waveState.read.texture;
    simMaterial.userData.impulse.uniforms.uResolution.value.set(simulationSize, simulationSize);
    simMaterial.userData.impulse.uniforms.uCentre.value.set(impulse.x, impulse.y);
    simMaterial.userData.impulse.uniforms.uRadius.value = impulse.radius || 15;
    simMaterial.userData.impulse.uniforms.uImpulse.value = impulse.strength;
    renderSimulation(simMaterial.userData.impulse);
  }

  function simulateStep() {
    if (!waveState || !contextAvailable) return;
    const uniforms = simMaterial.userData.wave.uniforms;
    uniforms.uState.value = waveState.read.texture;
    uniforms.uTexel.value.set(1 / simulationSize, 1 / simulationSize);
    uniforms.uDt.value = FIXED_DT;
    uniforms.uWaveSpeed.value = 29.5;
    uniforms.uDamping.value = .92;
    renderSimulation(simMaterial.userData.wave);
  }

  function makeSimulation() {
    simScene = new THREE.Scene();
    simCamera = new THREE.OrthographicCamera(-1,1,1,-1,0,1);
    simGeometry = new THREE.PlaneGeometry(2,2);
    simMaterial = new THREE.MeshBasicMaterial();
    const makeRaw = (fragmentShader, uniforms) => new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: simulationVertex,
      fragmentShader,
      uniforms,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending
    });
    simMaterial.userData.wave = makeRaw(waveFragment, {
      uState:{value:null},
      uTexel:{value:new THREE.Vector2(1/simulationSize,1/simulationSize)},
      uDt:{value:FIXED_DT},
      uWaveSpeed:{value:29.5},
      uDamping:{value:.92}
    });
    simMaterial.userData.impulse = makeRaw(impulseFragment, {
      uState:{value:null},
      uResolution:{value:new THREE.Vector2(simulationSize,simulationSize)},
      uCentre:{value:new THREE.Vector2(.5,.5)},
      uRadius:{value:15},
      uImpulse:{value:0}
    });
    simQuad = new THREE.Mesh(simGeometry, simMaterial.userData.wave);
    simQuad.position.z = -.5;
    simScene.add(simQuad);
  }

  function makeSurfaceMaterial() {
    const material = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#765b9b"),
      metalness: .24,
      roughness: .115,
      clearcoat: 1,
      clearcoatRoughness: .035,
      iridescence: .72,
      iridescenceIOR: 1.32,
      iridescenceThicknessRange: [110, 470],
      envMapIntensity: 1.35,
      side: THREE.DoubleSide
    });

    material.defines = { ...(material.defines || {}), USE_UV: "" };
    material.onBeforeCompile = shader => {
      shader.uniforms.uWave = { value: waveState.read.texture };
      shader.uniforms.uWaveTexel = { value: new THREE.Vector2(1/simulationSize,1/simulationSize) };
      shader.uniforms.uWaveHeight = { value: 1.65 };
      shader.uniforms.uNormalScale = { value: 8.5 };

      shader.vertexShader = shader.vertexShader.replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D uWave;
        uniform vec2 uWaveTexel;
        uniform float uWaveHeight;
        uniform float uNormalScale;
        varying float vFluidHeight;`
      );
      shader.vertexShader = shader.vertexShader.replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>
        float waveLeft=texture2D(uWave,uv-vec2(uWaveTexel.x,0.0)).r;
        float waveRight=texture2D(uWave,uv+vec2(uWaveTexel.x,0.0)).r;
        float waveDown=texture2D(uWave,uv-vec2(0.0,uWaveTexel.y)).r;
        float waveUp=texture2D(uWave,uv+vec2(0.0,uWaveTexel.y)).r;
        objectNormal=normalize(vec3(
          -(waveRight-waveLeft)*uNormalScale,
          -(waveUp-waveDown)*uNormalScale,
          1.0
        ));`
      );
      shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float fluidHeight=texture2D(uWave,uv).r;
        transformed.z+=fluidHeight*uWaveHeight;
        vFluidHeight=fluidHeight;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <common>",
        `#include <common>
        varying float vFluidHeight;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float crest=smoothstep(.045,.43,abs(vFluidHeight));
        vec3 liquidTint=mix(vec3(.55,.42,.82),vec3(1.0,.63,.39),smoothstep(.08,.62,vFluidHeight));
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*liquidTint,crest*.22);`
      );
      material.userData.waveShader = shader;
    };
    material.customProgramCacheKey = () => "voidphantoms-3d-liquid-wave-surface-v1";
    return material;
  }

  function updateSurfaceUniforms() {
    const shader = surfaceMaterial?.userData.waveShader;
    if (!shader || !waveState) return;
    shader.uniforms.uWave.value = waveState.read.texture;
  }

  function resizeSurface() {
    if (!renderer || !camera || !surface || !contextAvailable) return;
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    viewportAspect = width / height;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    camera.aspect = viewportAspect;
    camera.updateProjectionMatrix();

    const cameraDistance = camera.position.distanceTo(new THREE.Vector3(0,0,0));
    const viewHeight = 2 * cameraDistance * Math.tan(THREE.MathUtils.degToRad(camera.fov * .5));
    surfaceHeight = viewHeight * 1.48;
    surfaceWidth = surfaceHeight * viewportAspect;
    const nextGeometry = new THREE.PlaneGeometry(
      surfaceWidth, surfaceHeight,
      segmentsX, segmentsY
    );
    if (surfaceGeometry) surfaceGeometry.dispose();
    surfaceGeometry = nextGeometry;
    surface.geometry = surfaceGeometry;
    if (raycaster) raycaster.setFromCamera(new THREE.Vector2(0,0),camera);
  }

  function queueImpulse(clientX,clientY,strength,radius) {
    if (!raycaster || !camera || !surface) return;
    const ndc = new THREE.Vector2(
      (clientX / Math.max(1,window.innerWidth)) * 2 - 1,
      1 - (clientY / Math.max(1,window.innerHeight)) * 2
    );
    raycaster.setFromCamera(ndc,camera);
    const point = new THREE.Vector3();
    const hit = raycaster.ray.intersectPlane(interactionPlane,point);
    if (!hit) return;
    const u = (point.x / surfaceWidth) + .5;
    const v = (point.y / surfaceHeight) + .5;
    if (u<.015 || u>.985 || v<.015 || v>.985) return;
    pendingImpulses.push({x:u,y:v,strength,radius});
    if (pendingImpulses.length > 5) pendingImpulses.shift();
    if (!running) settleInteraction();
  }

  function processImpulses() {
    const batch = pendingImpulses.splice(0,4);
    batch.forEach(applyImpulse);
  }

  function settleInteraction() {
    if (!contextAvailable || !pageVisible || settleRequest || !pendingImpulses.length) return;
    settleRequest = requestAnimationFrame(() => {
      settleRequest = 0;
      processImpulses();
      for (let i=0;i<7;i++) simulateStep();
      updateSurfaceUniforms();
      renderer.render(scene,camera);
    });
  }

  function onPointerMove(event) {
    if (!event.isPrimary || !contextAvailable) return;
    const x = event.clientX;
    const y = event.clientY;
    if (lastPointer) {
      const dx = (x-lastPointer.x) / Math.max(1,window.innerWidth);
      const dy = (y-lastPointer.y) / Math.max(1,window.innerHeight);
      const distance = Math.hypot(dx*simulationSize,dy*simulationSize);
      if (distance > .7) {
        queueImpulse(x,y,Math.min(23,Math.max(2.5,distance*1.35)),lowPower?11:15);
      }
    }
    lastPointer = {x,y};
    if (running) requestFrame();
  }

  function onPointerDown(event) {
    if (!event.isPrimary || !contextAvailable) return;
    queueImpulse(event.clientX,event.clientY,lowPower?12:17,lowPower?14:18);
    lastPointer = {x:event.clientX,y:event.clientY};
    if (running) requestFrame();
  }

  function requestFrame() {
    if (!contextAvailable || !pageVisible || !running || frameRequest) return;
    frameRequest = requestAnimationFrame(animate);
  }

  function stopFrame() {
    if (frameRequest) cancelAnimationFrame(frameRequest);
    frameRequest = 0;
    previousFrame = 0;
    lastRenderedAt = 0;
    accumulator = 0;
  }

  function animate(now) {
    frameRequest = 0;
    if (!contextAvailable || !pageVisible || !running) return;
    const frameInterval = lowPower ? 1000/30 : 1000/48;
    if (lastRenderedAt && now-lastRenderedAt < frameInterval) {
      frameRequest = requestAnimationFrame(animate);
      return;
    }
    lastRenderedAt = now;
    if (!previousFrame) previousFrame = now;
    const frameDelta = Math.min((now-previousFrame)/1000,.05);
    previousFrame = now;
    accumulator += frameDelta;
    elapsed += frameDelta;
    ambientTimer += frameDelta;

    if (ambientTimer > (lowPower?5.5:4.1)) {
      ambientTimer = 0;
      const phase = elapsed * .17;
      pendingImpulses.push({
        x:.5+Math.sin(phase)*.28,
        y:.5+Math.cos(phase*.73)*.29,
        strength:lowPower?3.0:4.2,
        radius:lowPower?14:18
      });
    }

    processImpulses();
    let steps=0;
    while (accumulator>=FIXED_DT && steps<3) {
      simulateStep();
      accumulator-=FIXED_DT;
      steps++;
    }
    updateSurfaceUniforms();
    renderer.render(scene,camera);
    requestFrame();
  }

  function setRunning(next) {
    running = Boolean(next);
    if (running) requestFrame();
    else stopFrame();
  }

  function onMotionToggle() {
    requestAnimationFrame(() => {
      if (!motionButton) return;
      setRunning(motionButton.getAttribute("aria-pressed") !== "true");
    });
  }

  function onMotionPreference(event) {
    if (event.matches) setRunning(false);
    else if (!motionButton || motionButton.getAttribute("aria-pressed") !== "true") setRunning(true);
  }

  function onVisibility() {
    pageVisible = !document.hidden;
    if (!pageVisible) stopFrame();
    else if (running) requestFrame();
  }

  function onContextLost(event) {
    event.preventDefault();
    contextAvailable = false;
    stopFrame();
    document.documentElement.classList.remove("liquid-ready");
    document.documentElement.classList.add("liquid-unavailable");
    canvas.dataset.state = "context-lost";
  }

  async function onContextRestored() {
    try {
      if (!renderer || disposed) return;
      contextAvailable = true;
      resetWaveState();
      await renderer.compileAsync(scene,camera);
      updateSurfaceUniforms();
      document.documentElement.classList.remove("liquid-unavailable");
      document.documentElement.classList.add("liquid-ready");
      canvas.dataset.state = "ready";
      if (running) requestFrame();
      else {
        for (let i=0;i<8;i++) simulateStep();
        updateSurfaceUniforms();
        renderer.render(scene,camera);
      }
    } catch(error) {
      fail(error);
    }
  }

  function fail(error) {
    console.warn("[VoidPhantoms 3D liquid] Renderer unavailable:",error);
    contextAvailable = false;
    stopFrame();
    document.documentElement.classList.remove("liquid-ready");
    document.documentElement.classList.add("liquid-unavailable");
    canvas.dataset.state = "fallback";
    renderer?.dispose();
    renderer = null;
  }

  async function initialise() {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha:false,
      antialias:!lowPower,
      depth:true,
      stencil:false,
      powerPreference:lowPower?"low-power":"high-performance"
    });
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(window.innerWidth,window.innerHeight,false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setClearColor(0x090811,1);

    if (!renderer.capabilities.isWebGL2 || !renderer.extensions.has("EXT_color_buffer_float")) {
      throw new Error("WebGL2 floating-point render targets are required for 3D wave physics.");
    }
    waveLinearFiltering = renderer.extensions.has("OES_texture_float_linear");
    contextAvailable = true;

    scene = new THREE.Scene();
    scene.background = new THREE.Color("#090811");
    camera = new THREE.PerspectiveCamera(40,viewportAspect,.1,180);
    camera.position.set(0,-5.5,38);
    camera.lookAt(0,0,0);

    scene.add(new THREE.HemisphereLight(0xe5d7ff,0x110c1c,.92));
    const key = new THREE.DirectionalLight(0xffe5cb,2.3);
    key.position.set(-8,11,15);
    scene.add(key);
    const violet = new THREE.PointLight(0xb991ff,48,80,1.6);
    violet.position.set(-16,8,12);
    scene.add(violet);
    const amber = new THREE.PointLight(0xffb879,35,75,1.8);
    amber.position.set(17,-8,10);
    scene.add(amber);
    const rim = new THREE.PointLight(0x8064d6,22,60,1.7);
    rim.position.set(0,18,-8);
    scene.add(rim);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    environmentTarget = pmrem.fromScene(room,.035);
    scene.environment = environmentTarget.texture;
    room.dispose?.();
    pmrem.dispose();

    makeSimulation();
    resetWaveState();

    surfaceGeometry = new THREE.PlaneGeometry(1,1,segmentsX,segmentsY);
    surfaceMaterial = makeSurfaceMaterial();
    surface = new THREE.Mesh(surfaceGeometry,surfaceMaterial);
    surface.frustumCulled = false;
    surface.position.z = 0;
    scene.add(surface);

    camera.updateProjectionMatrix();
    raycaster = new THREE.Raycaster();
    interactionPlane = new THREE.Plane(new THREE.Vector3(0,0,1),0);
    resizeSurface();

    await renderer.compileAsync(scene,camera);
    updateSurfaceUniforms();
    renderer.render(scene,camera);

    contextAvailable = true;
    canvas.dataset.state = "ready";
    document.documentElement.classList.remove("liquid-unavailable");
    document.documentElement.classList.add("liquid-ready");
  }

  function dispose() {
    disposed = true;
    stopFrame();
    if (settleRequest) cancelAnimationFrame(settleRequest);
    resizeObserver?.disconnect();
    window.removeEventListener("pointermove",onPointerMove);
    window.removeEventListener("pointerdown",onPointerDown);
    window.removeEventListener("resize",resizeSurface);
    document.removeEventListener("visibilitychange",onVisibility);
    motionButton?.removeEventListener("click",onMotionToggle);
    reducedMotionQuery.removeEventListener?.("change",onMotionPreference);
    surfaceGeometry?.dispose();
    surfaceMaterial?.dispose();
    simGeometry?.dispose();
    simMaterial?.userData.wave?.dispose();
    simMaterial?.userData.impulse?.dispose();
    simMaterial?.dispose();
    waveState?.read.dispose();
    waveState?.write.dispose();
    environmentTarget?.dispose();
    renderer?.dispose();
  }

  canvas.addEventListener("webglcontextlost",onContextLost,false);
  canvas.addEventListener("webglcontextrestored",onContextRestored,false);
  window.addEventListener("pointermove",onPointerMove,{passive:true});
  window.addEventListener("pointerdown",onPointerDown,{passive:true});
  window.addEventListener("pointerup",()=>{lastPointer=null;},{passive:true});
  window.addEventListener("blur",()=>{lastPointer=null;},{passive:true});
  window.addEventListener("resize",resizeSurface,{passive:true});
  document.addEventListener("visibilitychange",onVisibility);
  motionButton?.addEventListener("click",onMotionToggle);
  reducedMotionQuery.addEventListener?.("change",onMotionPreference);
  window.addEventListener("pagehide",dispose,{once:true});

  if ("ResizeObserver" in window) {
    resizeObserver = new ResizeObserver(resizeSurface);
    resizeObserver.observe(document.documentElement);
  }

  initialise().then(() => {
    if (!disposed && running) requestFrame();
  }).catch(fail);
})();
