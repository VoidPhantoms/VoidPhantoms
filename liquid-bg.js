/*
 * VOIDPHANTOMS / ECLIPSE FLUID
 * GPU semi-Lagrangian fluid field:
 * velocity advection → divergence → Jacobi pressure solve → projection
 * → dye advection → refractive displacement render.
 */
(() => {
  "use strict";

  const canvas = document.getElementById("liquid-background");
  if (!canvas) return;

  const motionControl = document.getElementById("motion-toggle");
  const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const smallScreen = window.matchMedia("(max-width: 760px)").matches;
  const lowMemory = Number(navigator.deviceMemory || 8) <= 4;
  const saveData = Boolean(navigator.connection && navigator.connection.saveData);
  const lowPower = smallScreen || lowMemory || saveData;

  let gl = null;
  let linearFiltering = false;
  let programs = {};
  let velocity = null;
  let pressure = null;
  let dye = null;
  let divergence = null;
  let simWidth = 0;
  let simHeight = 0;
  let outputWidth = 0;
  let outputHeight = 0;
  let time = 0;
  let raf = 0;
  let interactionRaf = 0;
  let lastFrame = 0;
  let animationEnabled = !reduceQuery.matches;
  let contextAvailable = false;
  let resizeObserver = null;
  let pageActive = !document.hidden;
  let pendingSplats = [];
  let lastPointer = null;
  let paletteIndex = 0;

  const VERTEX = `#version 300 es
  precision highp float;
  out vec2 vUv;
  void main(){
    vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
    vUv=p*.5;
    gl_Position=vec4(p-1.0,0.0,1.0);
  }`;

  const SAMPLE = `
  vec4 sampleField(sampler2D source,vec2 uv){
    vec2 size=vec2(textureSize(source,0));
    vec2 p=clamp(uv,vec2(0.0),vec2(1.0))*size-0.5;
    vec2 i=floor(p);
    vec2 f=fract(p);
    vec2 hi=size-1.0;
    vec2 a=(clamp(i,vec2(0.0),hi)+0.5)/size;
    vec2 b=(clamp(i+vec2(1.0,0.0),vec2(0.0),hi)+0.5)/size;
    vec2 c=(clamp(i+vec2(0.0,1.0),vec2(0.0),hi)+0.5)/size;
    vec2 d=(clamp(i+vec2(1.0),vec2(0.0),hi)+0.5)/size;
    return mix(mix(texture(source,a),texture(source,b),f.x),
               mix(texture(source,c),texture(source,d),f.x),f.y);
  }`;

  const LINEAR_SAMPLE = `
  vec4 sampleField(sampler2D source,vec2 uv){
    return texture(source,clamp(uv,vec2(0.0),vec2(1.0)));
  }`;

  const SHADERS = {
    velocity: `#version 300 es
      precision highp float;
      in vec2 vUv;
      out vec4 outColor;
      uniform sampler2D uVelocity;
      uniform vec2 uResolution;
      uniform float uDt;
      uniform float uTime;
      ${SAMPLE}
      void main(){
        vec2 current=sampleField(uVelocity,vUv).xy;
        vec2 back=vUv-current*uDt/uResolution;
        vec2 flow=sampleField(uVelocity,back).xy;
        vec2 curl=vec2(cos(vUv.y*8.2+uTime*.19),sin(vUv.x*7.4-uTime*.16));
        flow+=curl*(uDt*2.15);
        flow*=exp(-uDt*.34);
        outColor=vec4(clamp(flow,vec2(-180.0),vec2(180.0)),0.0,1.0);
      }`,
    splatVelocity: `#version 300 es
      precision highp float;
      in vec2 vUv;
      out vec4 outColor;
      uniform sampler2D uVelocity;
      uniform vec2 uResolution;
      uniform vec2 uPoint;
      uniform vec2 uImpulse;
      uniform float uRadius;
      ${SAMPLE}
      void main(){
        ivec2 cell=ivec2(gl_FragCoord.xy);
        vec2 flow=texelFetch(uVelocity,cell,0).xy;
        vec2 delta=(vUv-uPoint)*uResolution;
        float weight=exp(-dot(delta,delta)/(uRadius*uRadius));
        flow+=uImpulse*weight;
        outColor=vec4(clamp(flow,vec2(-180.0),vec2(180.0)),0.0,1.0);
      }`,
    divergence: `#version 300 es
      precision highp float;
      in vec2 vUv;
      out vec4 outColor;
      uniform sampler2D uVelocity;
      uniform vec2 uTexel;
      ${SAMPLE}
      void main(){
        ivec2 cell=ivec2(gl_FragCoord.xy);
        ivec2 hi=textureSize(uVelocity,0)-1;
        vec2 left=texelFetch(uVelocity,clamp(cell+ivec2(-1,0),ivec2(0),hi),0).xy;
        vec2 right=texelFetch(uVelocity,clamp(cell+ivec2(1,0),ivec2(0),hi),0).xy;
        vec2 bottom=texelFetch(uVelocity,clamp(cell+ivec2(0,-1),ivec2(0),hi),0).xy;
        vec2 top=texelFetch(uVelocity,clamp(cell+ivec2(0,1),ivec2(0),hi),0).xy;
        float div=.5*((right.x-left.x)+(top.y-bottom.y));
        outColor=vec4(div,0.0,0.0,1.0);
      }`,
    pressure: `#version 300 es
      precision highp float;
      in vec2 vUv;
      out vec4 outColor;
      uniform sampler2D uPressure;
      uniform sampler2D uDivergence;
      uniform vec2 uTexel;
      ${SAMPLE}
      void main(){
        ivec2 cell=ivec2(gl_FragCoord.xy);
        ivec2 hi=textureSize(uPressure,0)-1;
        float l=texelFetch(uPressure,clamp(cell+ivec2(-1,0),ivec2(0),hi),0).r;
        float r=texelFetch(uPressure,clamp(cell+ivec2(1,0),ivec2(0),hi),0).r;
        float b=texelFetch(uPressure,clamp(cell+ivec2(0,-1),ivec2(0),hi),0).r;
        float t=texelFetch(uPressure,clamp(cell+ivec2(0,1),ivec2(0),hi),0).r;
        float div=texelFetch(uDivergence,cell,0).r;
        float p=(l+r+b+t-div)*.25;
        outColor=vec4(p,0.0,0.0,1.0);
      }`,
    project: `#version 300 es
      precision highp float;
      in vec2 vUv;
      out vec4 outColor;
      uniform sampler2D uVelocity;
      uniform sampler2D uPressure;
      uniform vec2 uTexel;
      ${SAMPLE}
      void main(){
        ivec2 cell=ivec2(gl_FragCoord.xy);
        ivec2 hi=textureSize(uPressure,0)-1;
        vec2 flow=texelFetch(uVelocity,cell,0).xy;
        float l=texelFetch(uPressure,clamp(cell+ivec2(-1,0),ivec2(0),hi),0).r;
        float r=texelFetch(uPressure,clamp(cell+ivec2(1,0),ivec2(0),hi),0).r;
        float b=texelFetch(uPressure,clamp(cell+ivec2(0,-1),ivec2(0),hi),0).r;
        float t=texelFetch(uPressure,clamp(cell+ivec2(0,1),ivec2(0),hi),0).r;
        flow-=.5*vec2(r-l,t-b);
        vec2 edge=min(vUv,1.0-vUv)*vec2(1.0/uTexel);
        float boundary=clamp(min(edge.x,edge.y)/3.0,0.0,1.0);
        flow*=boundary;
        outColor=vec4(flow,0.0,1.0);
      }`,
    dye: `#version 300 es
      precision highp float;
      in vec2 vUv;
      out vec4 outColor;
      uniform sampler2D uDye;
      uniform sampler2D uVelocity;
      uniform vec2 uResolution;
      uniform float uDt;
      ${SAMPLE}
      void main(){
        vec2 flow=sampleField(uVelocity,vUv).xy;
        vec2 back=vUv-flow*uDt/uResolution;
        vec4 pigment=sampleField(uDye,back)*exp(-uDt*.115);
        outColor=vec4(clamp(pigment.rgb,0.0,1.35),clamp(pigment.a,0.0,1.0));
      }`,
    splatDye: `#version 300 es
      precision highp float;
      in vec2 vUv;
      out vec4 outColor;
      uniform sampler2D uDye;
      uniform vec2 uResolution;
      uniform vec2 uPoint;
      uniform vec3 uColor;
      uniform float uRadius;
      uniform float uStrength;
      ${SAMPLE}
      void main(){
        ivec2 cell=ivec2(gl_FragCoord.xy);
        vec4 pigment=texelFetch(uDye,cell,0);
        vec2 delta=(vUv-uPoint)*uResolution;
        float weight=exp(-dot(delta,delta)/(uRadius*uRadius))*uStrength;
        pigment.rgb+=uColor*weight*.42;
        pigment.a+=weight*.31;
        outColor=vec4(clamp(pigment.rgb,0.0,1.35),clamp(pigment.a,0.0,1.0));
      }`,
    render: `#version 300 es
      precision highp float;
      in vec2 vUv;
      out vec4 outColor;
      uniform sampler2D uDye;
      uniform sampler2D uVelocity;
      uniform vec2 uSimResolution;
      uniform float uTime;
      uniform float uAspect;
      ${SAMPLE}
      vec3 substrate(vec2 uv){
        float a=exp(-length((uv-vec2(.18,.20))*vec2(uAspect,1.0))*2.15);
        float b=exp(-length((uv-vec2(.83,.73))*vec2(uAspect,1.0))*2.05);
        float c=exp(-length((uv-vec2(.54,.48))*vec2(uAspect,1.0))*2.8);
        vec3 col=vec3(.025,.018,.039);
        col+=vec3(.105,.052,.16)*a;
        col+=vec3(.11,.047,.031)*b;
        col+=vec3(.035,.022,.075)*c;
        float grain=sin(uv.x*11.0+uv.y*7.0+uTime*.035)*.5+.5;
        col+=vec3(.012,.009,.02)*grain;
        return col;
      }
      void main(){
        vec2 texel=1.0/uSimResolution;
        vec4 pigment=sampleField(uDye,vUv);
        float density=pigment.a;
        float left=sampleField(uDye,vUv-vec2(texel.x,0.0)).a;
        float right=sampleField(uDye,vUv+vec2(texel.x,0.0)).a;
        float bottom=sampleField(uDye,vUv-vec2(0.0,texel.y)).a;
        float top=sampleField(uDye,vUv+vec2(0.0,texel.y)).a;
        vec2 gradient=vec2(right-left,top-bottom);
        vec3 normal=normalize(vec3(-gradient*4.2,1.0));
        vec2 flow=sampleField(uVelocity,vUv).xy;
        float liquid=smoothstep(.012,.23,density);
        vec2 displacement=normal.xy*(.004+liquid*.033)+flow/uSimResolution*.12;
        vec2 refracted=clamp(vUv+displacement,vec2(.001),vec2(.999));
        vec3 col=substrate(refracted);

        vec3 tint=pigment.rgb/max(density,.0005);
        tint=clamp(tint,0.0,1.0);
        float rim=exp(-abs(density-.16)*19.0)*smoothstep(.012,.075,density);
        vec3 lightDir=normalize(vec3(-.42,.58,.78));
        float specular=pow(max(dot(normal,lightDir),0.0),25.0);
        float fresnel=pow(1.0-clamp(normal.z,0.0,1.0),2.4);
        float caustic=pow(max(0.0,sin((refracted.x*12.0+refracted.y*8.0+uTime*.09)*3.14159)),16.0)*liquid;

        col=mix(col,col+tint*(.09+rim*.42),liquid);
        col+=vec3(.42,.28,.67)*rim*.32;
        col+=vec3(.72,.64,1.0)*specular*liquid*.48;
        col+=vec3(1.0,.58,.31)*fresnel*liquid*.22;
        col+=vec3(.42,.29,.68)*caustic*.085;
        float vignette=1.0-.20*pow(length((vUv-.5)*vec2(uAspect,1.0)),1.55);
        col*=vignette;
        outColor=vec4(col,1.0);
      }`
  };

  function compileShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader) || "Unknown shader compilation error";
      gl.deleteShader(shader);
      throw new Error(message);
    }
    return shader;
  }

  function createProgram(fragmentSource) {
    const vertex = compileShader(gl.VERTEX_SHADER, VERTEX);
    const fragment = compileShader(gl.FRAGMENT_SHADER, fragmentSource);
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const message = gl.getProgramInfoLog(program) || "Unknown shader link error";
      gl.deleteProgram(program);
      throw new Error(message);
    }
    return { handle: program, uniforms: new Map() };
  }

  function location(pass, name) {
    if (!pass.uniforms.has(name)) pass.uniforms.set(name, gl.getUniformLocation(pass.handle, name));
    return pass.uniforms.get(name);
  }

  function uniform1f(pass, name, value) {
    const loc = location(pass, name);
    if (loc !== null) gl.uniform1f(loc, value);
  }
  function uniform2f(pass, name, x, y) {
    const loc = location(pass, name);
    if (loc !== null) gl.uniform2f(loc, x, y);
  }
  function uniform3f(pass, name, x, y, z) {
    const loc = location(pass, name);
    if (loc !== null) gl.uniform3f(loc, x, y, z);
  }
  function bindTexture(pass, name, texture, unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    const loc = location(pass, name);
    if (loc !== null) gl.uniform1i(loc, unit);
  }

  function createTarget(width, height) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    const filtering=linearFiltering?gl.LINEAR:gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filtering);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filtering);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      gl.deleteFramebuffer(framebuffer);
      gl.deleteTexture(texture);
      throw new Error("Float texture framebuffer unavailable: 0x" + status.toString(16));
    }
    return { texture, framebuffer, width, height };
  }

  function createPair(width, height) {
    return {
      read: createTarget(width, height),
      write: createTarget(width, height),
      swap() {
        const old = this.read;
        this.read = this.write;
        this.write = old;
      }
    };
  }

  function clearTarget(target) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, target.width, target.height);
    gl.clearColor(0,0,0,0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  function pass(program, target, drawWidth, drawHeight, setup) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.framebuffer : null);
    gl.viewport(0,0,drawWidth,drawHeight);
    gl.useProgram(program.handle);
    setup(program);
    gl.drawArrays(gl.TRIANGLES,0,3);
  }

  let vao = null;

  function destroyTargets() {
    if (!gl || gl.isContextLost()) return;
    const targets = [];
    if (velocity) targets.push(velocity.read,velocity.write);
    if (pressure) targets.push(pressure.read,pressure.write);
    if (dye) targets.push(dye.read,dye.write);
    if (divergence) targets.push(divergence);
    targets.forEach(target => {
      gl.deleteFramebuffer(target.framebuffer);
      gl.deleteTexture(target.texture);
    });
    velocity = pressure = dye = divergence = null;
  }

  function resize() {
    if (!gl || !contextAvailable) return;
    const width = Math.max(1,window.innerWidth);
    const height = Math.max(1,window.innerHeight);
    const maxWidth = lowPower ? 224 : 440;
    const maxHeight = lowPower ? 352 : 300;
    const scale = Math.min(maxWidth/width,maxHeight/height,.46);
    const nextWidth = Math.max(128,Math.round(width*scale));
    const nextHeight = Math.max(128,Math.round(height*scale));
    const ratio = Math.min(window.devicePixelRatio||1,lowPower?.58:(linearFiltering?.68:.54));
    const nextOutputWidth = Math.max(1,Math.round(width*ratio));
    const nextOutputHeight = Math.max(1,Math.round(height*ratio));
    const changed = nextWidth!==simWidth || nextHeight!==simHeight;
    simWidth=nextWidth;
    simHeight=nextHeight;
    outputWidth=nextOutputWidth;
    outputHeight=nextOutputHeight;
    if (canvas.width!==outputWidth || canvas.height!==outputHeight) {
      canvas.width=outputWidth;
      canvas.height=outputHeight;
    }
    if (changed || !velocity) {
      destroyTargets();
      velocity=createPair(simWidth,simHeight);
      pressure=createPair(simWidth,simHeight);
      dye=createPair(simWidth,simHeight);
      divergence=createTarget(simWidth,simHeight);
      clearTarget(velocity.read);clearTarget(velocity.write);
      clearTarget(pressure.read);clearTarget(pressure.write);
      clearTarget(dye.read);clearTarget(dye.write);
      clearTarget(divergence);
      seedFluid();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.viewport(0,0,outputWidth,outputHeight);
    gl.bindVertexArray(vao);
    drawBackground();
  }

  function drawVelocitySplat(splat) {
    const shader=programs.splatVelocity;
    pass(shader,velocity.write,simWidth,simHeight,p=>{
      bindTexture(p,"uVelocity",velocity.read.texture,0);
      uniform2f(p,"uResolution",simWidth,simHeight);
      uniform2f(p,"uPoint",splat.x,splat.y);
      uniform2f(p,"uImpulse",splat.dx*simWidth*6.5,-splat.dy*simHeight*6.5);
      uniform1f(p,"uRadius",splat.radius||24);
    });
    velocity.swap();
  }

  function drawDyeSplat(splat) {
    const shader=programs.splatDye;
    pass(shader,dye.write,simWidth,simHeight,p=>{
      bindTexture(p,"uDye",dye.read.texture,0);
      uniform2f(p,"uResolution",simWidth,simHeight);
      uniform2f(p,"uPoint",splat.x,splat.y);
      uniform3f(p,"uColor",splat.color[0],splat.color[1],splat.color[2]);
      uniform1f(p,"uRadius",splat.radius||24);
      uniform1f(p,"uStrength",splat.strength||1);
    });
    dye.swap();
  }

  function seedFluid() {
    const seeds=[
      {x:.19,y:.26,dx:.032,dy:-.009,color:[.64,.43,.96],radius:35,strength:.75},
      {x:.80,y:.66,dx:-.026,dy:.012,color:[1.0,.58,.34],radius:32,strength:.72},
      {x:.53,y:.88,dx:.012,dy:-.018,color:[.78,.49,.96],radius:29,strength:.54}
    ];
    seeds.forEach(seed=>{
      drawVelocitySplat(seed);
      drawDyeSplat(seed);
    });
    for(let i=0;i<9;i++) stepFluid(1/60,false);
  }

  function stepFluid(dt, renderAfter = true) {
    if (!contextAvailable || !velocity) return;
    const v=programs.velocity;
    pass(v,velocity.write,simWidth,simHeight,p=>{
      bindTexture(p,"uVelocity",velocity.read.texture,0);
      uniform2f(p,"uResolution",simWidth,simHeight);
      uniform1f(p,"uDt",dt);
      uniform1f(p,"uTime",time);
    });
    velocity.swap();

    const splats=pendingSplats.splice(0,3);
    splats.forEach(drawVelocitySplat);

    const div=programs.divergence;
    pass(div,divergence,simWidth,simHeight,p=>{
      bindTexture(p,"uVelocity",velocity.read.texture,0);
      uniform2f(p,"uTexel",1/simWidth,1/simHeight);
    });

    clearTarget(pressure.read);
    clearTarget(pressure.write);
    const solve=programs.pressure;
    const iterations=lowPower?7:12;
    for(let i=0;i<iterations;i++){
      pass(solve,pressure.write,simWidth,simHeight,p=>{
        bindTexture(p,"uPressure",pressure.read.texture,0);
        bindTexture(p,"uDivergence",divergence.texture,1);
        uniform2f(p,"uTexel",1/simWidth,1/simHeight);
      });
      pressure.swap();
    }

    const project=programs.project;
    pass(project,velocity.write,simWidth,simHeight,p=>{
      bindTexture(p,"uVelocity",velocity.read.texture,0);
      bindTexture(p,"uPressure",pressure.read.texture,1);
      uniform2f(p,"uTexel",1/simWidth,1/simHeight);
    });
    velocity.swap();

    const advectDye=programs.dye;
    pass(advectDye,dye.write,simWidth,simHeight,p=>{
      bindTexture(p,"uDye",dye.read.texture,0);
      bindTexture(p,"uVelocity",velocity.read.texture,1);
      uniform2f(p,"uResolution",simWidth,simHeight);
      uniform1f(p,"uDt",dt);
    });
    dye.swap();
    splats.forEach(drawDyeSplat);

    time+=dt;
    if(renderAfter)drawBackground();
  }

  function drawBackground() {
    if (!contextAvailable || !programs.render || !dye || !velocity) return;
    const shader=programs.render;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.viewport(0,0,outputWidth,outputHeight);
    gl.useProgram(shader.handle);
    bindTexture(shader,"uDye",dye.read.texture,0);
    bindTexture(shader,"uVelocity",velocity.read.texture,1);
    uniform2f(shader,"uSimResolution",simWidth,simHeight);
    uniform1f(shader,"uTime",time);
    uniform1f(shader,"uAspect",outputWidth/outputHeight);
    gl.drawArrays(gl.TRIANGLES,0,3);
  }

  function requestLoop() {
    if (!contextAvailable || !pageActive || !animationEnabled || raf) return;
    lastFrame=0;
    raf=window.requestAnimationFrame(animate);
  }

  function stopLoop() {
    if (raf) window.cancelAnimationFrame(raf);
    raf=0;
  }

  function animate(timestamp) {
    raf=0;
    if (!contextAvailable || !pageActive || !animationEnabled) return;
    const targetInterval=lowPower?1000/30:1000/48;
    if (lastFrame && timestamp-lastFrame<targetInterval) {
      raf=window.requestAnimationFrame(animate);
      return;
    }
    const dt=lastFrame?Math.min((timestamp-lastFrame)/1000,1/30):1/60;
    lastFrame=timestamp;
    stepFluid(dt,true);
    raf=window.requestAnimationFrame(animate);
  }

  function requestInteractionSettle() {
    if (!contextAvailable || !pageActive || animationEnabled || interactionRaf || !pendingSplats.length) return;
    interactionRaf=window.requestAnimationFrame(()=>{
      interactionRaf=0;
      for(let i=0;i<8&&pendingSplats.length;i++)stepFluid(1/60,false);
      drawBackground();
    });
  }

  function colorFor(x) {
    const mix=Math.max(0,Math.min(1,.5+.5*Math.sin(x*8.4+paletteIndex*.73)));
    paletteIndex++;
    const violet=[.66,.44,.98],amber=[1.0,.58,.34];
    return violet.map((v,i)=>v*(1-mix)+amber[i]*mix);
  }

  function onPointerMove(event) {
    if (!contextAvailable || !event.isPrimary) return;
    const x=Math.max(0,Math.min(1,event.clientX/Math.max(1,window.innerWidth)));
    const y=1-Math.max(0,Math.min(1,event.clientY/Math.max(1,window.innerHeight)));
    if (lastPointer) {
      const dx=x-lastPointer.x,dy=y-lastPointer.y;
      if (Math.abs(dx)+Math.abs(dy)>.0007) {
        pendingSplats.push({x,y,dx,dy,color:colorFor(x),radius:lowPower?22:27,strength:.9});
        if(pendingSplats.length>5)pendingSplats.shift();
        if(!animationEnabled)requestInteractionSettle();
      }
    }
    lastPointer={x,y};
    if (animationEnabled) requestLoop();
  }

  function onPointerDown(event) {
    if (!contextAvailable || !event.isPrimary) return;
    const x=Math.max(0,Math.min(1,event.clientX/Math.max(1,window.innerWidth)));
    const y=1-Math.max(0,Math.min(1,event.clientY/Math.max(1,window.innerHeight)));
    const angle=(x*17.3+y*11.7);
    pendingSplats.push({
      x,y,dx:Math.cos(angle)*.035,dy:Math.sin(angle)*.035,
      color:colorFor(x),radius:lowPower?28:34,strength:1.15
    });
    if(pendingSplats.length>5)pendingSplats.shift();
    lastPointer={x,y};
    if(animationEnabled)requestLoop();else requestInteractionSettle();
  }

  function handleMotionToggle() {
    if (!motionControl) return;
    // Read after the existing Three.js listener has updated aria-pressed.
    window.requestAnimationFrame(()=>{
      animationEnabled=motionControl.getAttribute("aria-pressed")!=="true";
      if(animationEnabled)requestLoop();else stopLoop();
    });
  }

  function handleMotionPreference(event) {
    if(event.matches){
      animationEnabled=false;
      stopLoop();
    }else{
      animationEnabled=true;
      requestLoop();
    }
  }

  function handleVisibility() {
    pageActive=!document.hidden;
    if(!pageActive)stopLoop();
    else if(animationEnabled)requestLoop();
  }

  function onContextLost(event) {
    event.preventDefault();
    contextAvailable=false;
    stopLoop();
    canvas.dataset.state="context-lost";
    velocity=pressure=dye=divergence=null;
    programs={};
    vao=null;
    simWidth=simHeight=0;
    document.documentElement.classList.add("liquid-unavailable");
    document.documentElement.classList.remove("liquid-ready");
  }

  function onContextRestored() {
    try {
      initialise();
      if(animationEnabled)requestLoop();
    } catch(error) {
      fail(error);
    }
  }

  function fail(error) {
    console.warn("[VoidPhantoms liquid] Background simulation unavailable:",error);
    contextAvailable=false;
    stopLoop();
    document.documentElement.classList.remove("liquid-ready");
    document.documentElement.classList.add("liquid-unavailable");
    canvas.dataset.state="fallback";
  }

  function initialise() {
    if(!gl){
      gl=canvas.getContext("webgl2",{
        alpha:false,antialias:false,depth:false,stencil:false,
        premultipliedAlpha:false,preserveDrawingBuffer:false,
        powerPreference:lowPower?"low-power":"default"
      });
    }
    if(!gl)throw new Error("WebGL 2 is not available.");
    if(!gl.getExtension("EXT_color_buffer_float"))throw new Error("Floating-point render targets are unavailable.");

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
    gl.bindVertexArray(null);

    linearFiltering=Boolean(gl.getExtension("OES_texture_float_linear"));
    programs={};
    for(const [name,source] of Object.entries(SHADERS)){
      const fragmentSource=linearFiltering?source.replaceAll(SAMPLE,LINEAR_SAMPLE):source;
      programs[name]=createProgram(fragmentSource);
    }
    vao=gl.createVertexArray();
    gl.bindVertexArray(vao);
    contextAvailable=true;
    canvas.dataset.state="ready";
    document.documentElement.classList.remove("liquid-unavailable");
    document.documentElement.classList.add("liquid-ready");
    resize();
  }

  canvas.addEventListener("webglcontextlost",onContextLost,false);
  canvas.addEventListener("webglcontextrestored",onContextRestored,false);
  window.addEventListener("pointermove",onPointerMove,{passive:true});
  window.addEventListener("pointerdown",onPointerDown,{passive:true});
  window.addEventListener("pointerup",()=>{lastPointer=null;},{passive:true});
  window.addEventListener("blur",()=>{lastPointer=null;},{passive:true});
  motionControl?.addEventListener("click",handleMotionToggle);
  reduceQuery.addEventListener?.("change",handleMotionPreference);
  document.addEventListener("visibilitychange",handleVisibility);
  window.addEventListener("pagehide",()=>{
    stopLoop();
    if(interactionRaf)window.cancelAnimationFrame(interactionRaf);
    resizeObserver?.disconnect();
    window.removeEventListener("pointermove",onPointerMove);
    window.removeEventListener("pointerdown",onPointerDown);
  },{once:true});
  window.addEventListener("resize",resize,{passive:true});
  if("ResizeObserver" in window){
    resizeObserver=new ResizeObserver(()=>resize());
    resizeObserver.observe(document.documentElement);
  }

  try{
    initialise();
    if(animationEnabled)requestLoop();
  }catch(error){
    fail(error);
  }
})();
