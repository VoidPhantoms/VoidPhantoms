const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

export class FluidField {
  constructor(width,height){
    const safeWidth=Math.max(1,width),safeHeight=Math.max(1,height);
    const aspect=safeWidth/safeHeight;
    const targetCells=Math.min(42000,Math.max(18000,Math.round(safeWidth*safeHeight/42)));
    this.nx=clamp(Math.round(Math.sqrt(targetCells*aspect)),144,272);
    this.ny=clamp(Math.round(this.nx/aspect),88,192);
    const n=this.nx*this.ny;
    this.pressureIterations=n>=32000?14:16;
    this.u=new Float32Array(n);this.v=new Float32Array(n);
    this.oldU=new Float32Array(n);this.oldV=new Float32Array(n);
    this.pressure=new Float32Array(n);this.pressureNext=new Float32Array(n);
    this.divergence=new Float32Array(n);this.curl=new Float32Array(n);
    // RGB channels are premultiplied pigment; dye is the paint mass per cell.
    this.r=new Float32Array(n);this.g=new Float32Array(n);this.b=new Float32Array(n);
    this.dye=new Float32Array(n);
    this.oldR=new Float32Array(n);this.oldG=new Float32Array(n);this.oldB=new Float32Array(n);
    this.oldDye=new Float32Array(n);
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
    const colors=Array.isArray(color)&&color.length===3?color.map(channel=>clamp(channel,0,1)):palette;
    const radius=Math.max(4,Math.min(nx,ny)*.075)*clamp(size,.45,2.4),r2=radius*radius;
    const minX=Math.max(1,Math.floor(cx-radius*2)),maxX=Math.min(nx-2,Math.ceil(cx+radius*2));
    const minY=Math.max(1,Math.floor(cy-radius*2)),maxY=Math.min(ny-2,Math.ceil(cy+radius*2));
    const vx=clamp(dx*nx*2.5,-18,18)*strength,vy=clamp(-dy*ny*2.5,-18,18)*strength;
    for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
      const ox=x-cx,oy=y-cy,q=(ox*ox+oy*oy)/r2;if(q>4)continue;
      const w=Math.exp(-q*1.7),k=this.index(x,y);
      this.u[k]+=vx*w;this.v[k]+=vy*w;
      const amount=Math.min(w*.52*strength,Math.max(0,2.6-this.dye[k]));
      if(amount<=0)continue;
      this.dye[k]+=amount;
      this.r[k]+=colors[0]*amount;this.g[k]+=colors[1]*amount;this.b[k]+=colors[2]*amount;
    }
  }
  project(){
    const nx=this.nx,ny=this.ny,idx=(x,y)=>this.index(x,y);
    this.divergence.fill(0);this.pressure.fill(0);this.pressureNext.fill(0);
    for(let y=1;y<ny-1;y++)for(let x=1;x<nx-1;x++){
      const k=idx(x,y);
      this.divergence[k]=.5*((this.u[idx(x+1,y)]-this.u[idx(x-1,y)])+(this.v[idx(x,y+1)]-this.v[idx(x,y-1)]));
    }
    for(let it=0;it<this.pressureIterations;it++){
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
    this.oldR.set(this.r);this.oldG.set(this.g);this.oldB.set(this.b);this.oldDye.set(this.dye);
    const dyeDecay=Math.pow(.9993,dt*60);
    for(let y=1;y<ny-1;y++)for(let x=1;x<nx-1;x++){
      const k=idx(x,y),bx=x-this.u[k]*dt,by=y-this.v[k]*dt;
      this.r[k]=this.sample(this.oldR,bx,by)*dyeDecay;
      this.g[k]=this.sample(this.oldG,bx,by)*dyeDecay;
      this.b[k]=this.sample(this.oldB,bx,by)*dyeDecay;
      this.dye[k]=this.sample(this.oldDye,bx,by)*dyeDecay;
    }
  }
  writeTexture(time){
    let p=0;const nx=this.nx,ny=this.ny;
    for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
      const k=this.index(x,y),mass=this.dye[k],coverage=1-Math.exp(-mass*1.65);
      const inverseMass=mass>1e-5?1/mass:0;
      const pigmentR=clamp(this.r[k]*inverseMass,0,1);
      const pigmentG=clamp(this.g[k]*inverseMass,0,1);
      const pigmentB=clamp(this.b[k]*inverseMass,0,1);
      // Mass-weighted pigment averaging creates paint-like overlaps, not additive white.
      const paintR=.022+(pigmentR-.022)*coverage;
      const paintG=.018+(pigmentG-.018)*coverage;
      const paintB=.045+(pigmentB-.045)*coverage;
      const fx=x/nx,fy=y/ny;
      const ambient=.5+.5*Math.sin(fx*5.4+Math.sin(fy*4.7+time*.11)*1.15+time*.065);
      const wave=clamp(Math.abs(this.curl[k])*.0022,0,.11)+ambient*.022;
      const height=clamp(.255+coverage*.33+wave,0,1);
      this.pixels[p++]=Math.round(height*255);
      this.pixels[p++]=Math.round(clamp(paintR,0,1)*255);
      this.pixels[p++]=Math.round(clamp(paintG,0,1)*255);
      this.pixels[p++]=Math.round(clamp(paintB,0,1)*255);
    }
    return this.pixels;
  }
  reset(){
    for(const field of [this.u,this.v,this.oldU,this.oldV,this.pressure,this.pressureNext,this.divergence,this.curl,this.r,this.g,this.b,this.dye,this.oldR,this.oldG,this.oldB,this.oldDye])field.fill(0);
    this.impulse=0;this.writeTexture(0);
  }
}
