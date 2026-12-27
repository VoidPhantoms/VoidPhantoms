const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

export class FluidField {
  constructor(width,height){
    this.nx=Math.max(72,Math.min(128,Math.round(width/9)));
    this.ny=Math.max(48,Math.min(96,Math.round(this.nx*height/width)));
    const n=this.nx*this.ny;
    this.u=new Float32Array(n);this.v=new Float32Array(n);
    this.oldU=new Float32Array(n);this.oldV=new Float32Array(n);
    this.pressure=new Float32Array(n);this.pressureNext=new Float32Array(n);
    this.divergence=new Float32Array(n);this.curl=new Float32Array(n);
    this.r=new Float32Array(n);this.g=new Float32Array(n);this.b=new Float32Array(n);
    this.oldR=new Float32Array(n);this.oldG=new Float32Array(n);this.oldB=new Float32Array(n);
    this.pixels=new Uint8Array(n*4);this.impulse=0;this.reset();
  }
  index(x,y){return y*this.nx+x;}
  sample(field,x,y){
    const nx=this.nx,ny=this.ny;
    x=clamp(x,0,nx-1.001);y=clamp(y,0,ny-1.001);
    const x0=x|0,y0=y|0,x1=x0+1,y1=y0+1,sx=x-x0,sy=y-y0;
    const a=field[this.index(x0,y0)]*(1-sx)+field[this.index(x1,y0)]*sx;
    const b=field[this.index(x0,y1)]*(1-sx)+field[this.index(x1,y1)]*sx;
    return a*(1-sy)+b*sy;
  }
  splat(xNorm,yNorm,dx,dy,strength=1,color=null,size=1){
    const nx=this.nx,ny=this.ny,cx=1+xNorm*(nx-2),cy=1+(1-yNorm)*(ny-2);
    const hue=this.impulse++%3;
    const palette=hue===0?[.92,.46,1]:hue===1?[.28,.88,1]:[1,.62,.34];
    const colors=Array.isArray(color)&&color.length===3?color:palette;
    const radius=Math.max(4,Math.min(nx,ny)*.075)*clamp(size,.45,2.4),r2=radius*radius;
    const minX=Math.max(1,Math.floor(cx-radius*2)),maxX=Math.min(nx-2,Math.ceil(cx+radius*2));
    const minY=Math.max(1,Math.floor(cy-radius*2)),maxY=Math.min(ny-2,Math.ceil(cy+radius*2));
    const vx=clamp(dx*nx*2.5,-18,18)*strength,vy=clamp(-dy*ny*2.5,-18,18)*strength;
    for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
      const ox=x-cx,oy=y-cy,q=(ox*ox+oy*oy)/r2;if(q>4)continue;
      const w=Math.exp(-q*1.7),k=this.index(x,y);
      this.u[k]+=vx*w;this.v[k]+=vy*w;
      this.r[k]=Math.min(1.8,this.r[k]+clamp(colors[0],0,1)*w*.52);
      this.g[k]=Math.min(1.8,this.g[k]+clamp(colors[1],0,1)*w*.52);
      this.b[k]=Math.min(1.8,this.b[k]+clamp(colors[2],0,1)*w*.52);
    }
  }
  project(){
    const nx=this.nx,ny=this.ny,idx=(x,y)=>this.index(x,y);
    this.divergence.fill(0);this.pressure.fill(0);this.pressureNext.fill(0);
    for(let y=1;y<ny-1;y++)for(let x=1;x<nx-1;x++){
      const k=idx(x,y);
      this.divergence[k]=.5*((this.u[idx(x+1,y)]-this.u[idx(x-1,y)])+(this.v[idx(x,y+1)]-this.v[idx(x,y-1)]));
    }
    for(let it=0;it<20;it++){
      for(let y=1;y<ny-1;y++)for(let x=1;x<nx-1;x++){
        const k=idx(x,y);
        this.pressureNext[k]=(this.pressure[idx(x-1,y)]+this.pressure[idx(x+1,y)]+this.pressure[idx(x,y-1)]+this.pressure[idx(x,y+1)]-this.divergence[k])*.25;
      }
      const swap=this.pressure;this.pressure=this.pressureNext;this.pressureNext=swap;
    }
    for(let y=1;y<ny-1;y++)for(let x=1;x<nx-1;x++){
      const k=idx(x,y);
      this.u[k]=clamp(this.u[k]-.5*(this.pressure[idx(x+1,y)]-this.pressure[idx(x-1,y)]),-24,24);
      this.v[k]=clamp(this.v[k]-.5*(this.pressure[idx(x,y+1)]-this.pressure[idx(x,y-1)]),-24,24);
    }
    for(let x=0;x<nx;x++){this.u[idx(x,0)]=this.u[idx(x,ny-1)]=0;this.v[idx(x,0)]=this.v[idx(x,ny-1)]=0;}
    for(let y=0;y<ny;y++){this.u[idx(0,y)]=this.u[idx(nx-1,y)]=0;this.v[idx(0,y)]=this.v[idx(nx-1,y)]=0;}
  }
  step(dt){
    const nx=this.nx,ny=this.ny,idx=(x,y)=>this.index(x,y);dt=clamp(dt,0,.025);
    this.oldU.set(this.u);this.oldV.set(this.v);
    const decay=Math.pow(.992,dt*60);
    for(let y=1;y<ny-1;y++)for(let x=1;x<nx-1;x++){
      const k=idx(x,y),bx=x-this.oldU[k]*dt,by=y-this.oldV[k]*dt;
      this.u[k]=this.sample(this.oldU,bx,by)*decay;this.v[k]=this.sample(this.oldV,bx,by)*decay;
    }
    for(let y=1;y<ny-1;y++)for(let x=1;x<nx-1;x++){
      const k=idx(x,y);
      this.curl[k]=.5*((this.v[idx(x+1,y)]-this.v[idx(x-1,y)])-(this.u[idx(x,y+1)]-this.u[idx(x,y-1)]));
    }
    for(let y=2;y<ny-2;y++)for(let x=2;x<nx-2;x++){
      const k=idx(x,y),gx=Math.abs(this.curl[idx(x+1,y)])-Math.abs(this.curl[idx(x-1,y)]),gy=Math.abs(this.curl[idx(x,y+1)])-Math.abs(this.curl[idx(x,y-1)]);
      const mag=Math.hypot(gx,gy)+1e-5,omega=clamp(this.curl[k],-45,45),force=Math.min(.006,Math.abs(omega)*.00012)*dt*60;
      this.u[k]=clamp(this.u[k]+gy/mag*omega*force,-24,24);this.v[k]=clamp(this.v[k]-gx/mag*omega*force,-24,24);
    }
    this.project();
    this.oldR.set(this.r);this.oldG.set(this.g);this.oldB.set(this.b);
    const dyeDecay=Math.pow(.9993,dt*60);
    for(let y=1;y<ny-1;y++)for(let x=1;x<nx-1;x++){
      const k=idx(x,y),bx=x-this.u[k]*dt,by=y-this.v[k]*dt;
      this.r[k]=this.sample(this.oldR,bx,by)*dyeDecay;
      this.g[k]=this.sample(this.oldG,bx,by)*dyeDecay;
      this.b[k]=this.sample(this.oldB,bx,by)*dyeDecay;
    }
  }
  writeTexture(time){
    let p=0;const nx=this.nx,ny=this.ny;
    for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
      const k=this.index(x,y),density=clamp((this.r[k]+this.g[k]+this.b[k])*.3,0,1);
      const fx=x/nx,fy=y/ny,ambient=.5+.5*Math.sin(fx*8.2+Math.sin(fy*5.5+time*.13)*1.4+time*.08);
      const wave=clamp(Math.abs(this.curl[k])*.003,0,.18)+ambient*.055,height=clamp(.19+density*.72+wave,0,1);
      // RGBA texture packs surface height plus the three channels of user-selected pigment.
      this.pixels[p++]=Math.round(height*255);
      this.pixels[p++]=Math.round(clamp(this.r[k]*.9,0,1)*255);
      this.pixels[p++]=Math.round(clamp(this.g[k]*.9,0,1)*255);
      this.pixels[p++]=Math.round(clamp(this.b[k]*.9,0,1)*255);
    }
    return this.pixels;
  }
  reset(){
    for(const a of [this.u,this.v,this.oldU,this.oldV,this.pressure,this.pressureNext,this.divergence,this.curl,this.r,this.g,this.b,this.oldR,this.oldG,this.oldB])a.fill(0);
    this.impulse=0;this.splat(.34,.48,.004,-.002,1);this.splat(.67,.55,-.003,.003,1);this.splat(.52,.32,.001,.003,.75);this.writeTexture(0);
  }
}
