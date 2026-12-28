(function(root){"use strict";
const E=root.VPMathEngine;
const finite=E.finite;
const val=(expression,vars,angleMode,ans)=>E.evaluate(expression,{variables:vars||{},angleMode:angleMode||"DEG",ans});
const fmt=(n,settings)=>E.format(n,settings);
function addMetric(target,label,value){
  const row=document.createElement("div");row.className="metric-item";
  const name=document.createElement("span");name.textContent=label;
  const result=document.createElement("strong");result.textContent=String(value);
  row.append(name,result);target.append(row);
}
function equation(source,options){
  const sourceText=String(source).trim(),match=sourceText.match(/^([\s\S]+?)=([\s\S]+)$/);
  if(!match||(sourceText.match(/=/g)||[]).length!==1)throw new Error("Enter one equation containing exactly one equals sign.");
  const left=E.parse(match[1]),right=E.parse(match[2]);
  const fn=x=>E.evaluateAst(left,{variables:{x}})-E.evaluateAst(right,{variables:{x}});
  const leftPoly=E.polynomial(left,"x"),rightPoly=E.polynomial(right,"x");
  let poly=null;
  if(leftPoly&&rightPoly){
    const length=Math.max(leftPoly.length,rightPoly.length);
    poly=Array.from({length},(_,i)=>(leftPoly[i]||0)-(rightPoly[i]||0));
    const scale=Math.max(0,...poly.map(Math.abs));
    const coefficientTolerance=scale===0?0:scale*Number.EPSILON*64;
    while(poly.length>1&&Math.abs(poly[poly.length-1])<=coefficientTolerance)poly.pop();
    for(let i=0;i<poly.length;i++)if(Math.abs(poly[i])<=coefficientTolerance)poly[i]=0;
  }
  if(poly&&poly.length===1){
    const identity=poly[0]===0;
    return {type:identity?"identity":"none",solutions:[],detail:identity?"Every real x satisfies this identity.":"No solution: the equation reduces to a non-zero constant."};
  }
  if(poly&&poly.length===2){
    const root=-poly[0]/poly[1];
    if(!Number.isFinite(root))throw new Error("The linear solution exceeds the supported numeric range.");
    return {type:"linear",method:"linear algebraic solution",solutions:[root],verify:fn};
  }
  if(poly&&poly.length===3){
    const [constant,linear,quadratic]=poly;
    const discriminant=linear*linear-4*quadratic*constant;
    const discriminantScale=Math.abs(linear*linear)+Math.abs(4*quadratic*constant);
    const discriminantTolerance=discriminantScale*Number.EPSILON*64;
    if(discriminant < -discriminantTolerance)return {type:"none",solutions:[],detail:"No real solutions. The discriminant is negative."};
    if(Math.abs(discriminant)<=discriminantTolerance){
      const root=-linear/(2*quadratic);
      if(!Number.isFinite(root))throw new Error("The quadratic solution exceeds the supported numeric range.");
      return {type:"quadratic",method:"quadratic formula (repeated root)",solutions:[root],verify:fn};
    }
    const sqrt=Math.sqrt(discriminant);
    const q=-0.5*(linear+(linear>=0?1:-1)*sqrt);
    const solutions=(q===0?[-linear/(2*quadratic)]:[q/quadratic,constant/q]).sort((x,y)=>x-y);
    if(solutions.some(x=>!Number.isFinite(x)))throw new Error("The quadratic solutions exceed the supported numeric range.");
    return {type:"quadratic",method:"quadratic formula",solutions,verify:fn};
  }
  const o=options||{},tolerance=Number(o.tolerance),iterations=Number(o.iterations);
  if(!Number.isFinite(tolerance)||tolerance<=0)throw new Error("Solver tolerance must be a finite positive number.");
  if(!Number.isInteger(iterations)||iterations<1||iterations>1000)throw new Error("Iteration limit must be an integer from 1 to 1,000.");
  if(!Number.isFinite(Number(o.a)))throw new Error("Enter a finite starting value or lower bound.");
  if(o.method==="secant"&&!Number.isFinite(Number(o.b)))throw new Error("Enter a finite second starting value.");
  let solved;
  if(o.method==="newton")solved=E.newton(fn,Number(o.a),tolerance,iterations);
  else if(o.method==="secant")solved=E.secant(fn,Number(o.a),Number(o.b),tolerance,iterations);
  else solved=E.bisect(fn,Number(o.a),Number(o.b),tolerance,iterations);
  if(!solved.converged)throw new Error("Iteration limit reached without convergence. Change the starting values or method.");
  return {type:"numerical",method:solved.method+" numerical estimate ("+solved.iterations+" iterations)",solutions:[solved.root],residual:solved.residual,verify:fn};
}
function parseNumbers(text){
  const tokens=String(text).split(/[\s,;]+/).map(x=>x.trim()).filter(Boolean);
  if(!tokens.length)throw new Error("Enter at least one data value.");
  if(tokens.length>10000)throw new Error("Use at most 10,000 data values.");
  const values=tokens.map(Number);if(values.some(x=>!Number.isFinite(x)))throw new Error("Every data item must be finite.");
  return values;
}
function median(sorted){const n=sorted.length,m=Math.floor(n/2);return n%2?sorted[m]:(sorted[m-1]+sorted[m])/2;}
function statistics(text){
  const values=parseNumbers(text),sorted=values.slice().sort((a,b)=>a-b),n=values.length;
  const origin=values[0];let meanOffset=0,m2=0,count=0;
  values.forEach(x=>{
    const shifted=x-origin;
    if(!Number.isFinite(shifted))throw new Error("The dataset span exceeds the supported numeric range.");
    count++;const delta=shifted-meanOffset;meanOffset+=delta/count;m2+=delta*(shifted-meanOffset);
  });
  const mean=origin+meanOffset,med=median(sorted),freq=new Map();
  values.forEach(x=>freq.set(x,(freq.get(x)||0)+1));
  const maxFreq=Math.max(...freq.values()),modes=maxFreq===1?[]:[...freq].filter(x=>x[1]===maxFreq).map(x=>x[0]);
  if(!Number.isFinite(m2))throw new Error("Variance exceeds the supported numeric range.");
  const variance=m2/n,sample=n>1?m2/(n-1):null;
  const lower=sorted.slice(0,Math.floor(n/2)),upper=sorted.slice(Math.ceil(n/2));const q1=lower.length?median(lower):med,q3=upper.length?median(upper):med;
  const regressionRows=Array.from(freq).sort((a,b)=>a[0]-b[0]).map(([value,count])=>({value,count}));
  return {count:n,mean,median:med,modes,min:sorted[0],max:sorted[n-1],range:sorted[n-1]-sorted[0],q1,q3,iqr:q3-q1,
    populationVariance:variance,populationSD:Math.sqrt(variance),sampleVariance:sample,sampleSD:sample===null?null:Math.sqrt(sample),frequency:regressionRows};
}
function regression(text){
  const rows=String(text).split(/[\n;]+/).map(line=>line.trim()).filter(Boolean);
  const pairs=rows.map(line=>line.includes(",")?line.split(",").map(part=>part.trim()):line.split(/\s+/)).map(parts=>parts.map(Number));
  if(pairs.length<2||pairs.length>5000||pairs.some((pair,index)=>
    pair.length!==2||(rows[index].includes(",")&&rows[index].split(",").some(part=>!part.trim()))||pair.some(value=>!Number.isFinite(value))
  ))throw new Error("Enter 2–5,000 valid x,y pairs, one pair per line.");
  const n=pairs.length;let mx=0,my=0,sxx=0,syy=0,sxy=0,count=0;
  pairs.forEach(([x,y])=>{count++;const dx=x-mx,dy=y-my;mx+=dx/count;my+=dy/count;sxx+=dx*(x-mx);syy+=dy*(y-my);sxy+=dx*(y-my);});
  if(sxx===0||syy===0)throw new Error("Regression requires variation in both x and y.");
  const slope=sxy/sxx,intercept=my-slope*mx,r=Math.max(-1,Math.min(1,sxy/Math.sqrt(sxx*syy)));
  return {count:n,slope,intercept,r,rSquared:r*r};
}
function C(re,im){const real=Number(re),imaginary=Number(im);if(!Number.isFinite(real)||!Number.isFinite(imaginary))throw new Error("Complex result exceeds the supported numeric range.");return {re:real,im:imaginary};}
const cAdd=(a,b)=>C(a.re+b.re,a.im+b.im),cSub=(a,b)=>C(a.re-b.re,a.im-b.im);
const cMul=(a,b)=>C(a.re*b.re-a.im*b.im,a.re*b.im+a.im*b.re);
const cAbs=a=>Math.hypot(a.re,a.im),cArg=a=>{if(a.re===0&&a.im===0)throw new Error("The argument of zero is undefined.");return Math.atan2(a.im,a.re);};
function cDiv(a,b){const scale=Math.max(Math.abs(b.re),Math.abs(b.im));if(scale===0)throw new Error("Cannot divide by complex zero.");const cr=b.re/scale,ci=b.im/scale,den=cr*cr+ci*ci,ar=a.re/scale,ai=a.im/scale;const re=(ar*cr+ai*ci)/den,im=(ai*cr-ar*ci)/den;if(!Number.isFinite(re)||!Number.isFinite(im))throw new Error("Complex division exceeded the supported numeric range.");return C(re,im);}
function cPow(a,b){if(cAbs(a)===0){if(b.re>0&&b.im===0)return C(0,0);throw new Error("Zero cannot be raised to this complex power.");}const r=cAbs(a),t=cArg(a),lr=Math.log(r),m=Math.exp(b.re*lr-b.im*t),p=b.im*lr+b.re*t;return C(m*Math.cos(p),m*Math.sin(p));}
function complexOperation(ar,ai,br,bi,op,angleMode){
  const a=C(ar,ai),b=C(br,bi);let z;
  if(op==="add")z=cAdd(a,b);else if(op==="subtract")z=cSub(a,b);else if(op==="multiply")z=cMul(a,b);
  else if(op==="divide")z=cDiv(a,b);else if(op==="power")z=cPow(a,b);
  else if(op==="sqrt"){const magnitude=cAbs(a),m=Math.sqrt(magnitude),p=magnitude===0?0:cArg(a)/2;z=C(m*Math.cos(p),m*Math.sin(p));}
  else if(op==="conjugate")z=C(a.re,-a.im);
  else if(op==="modulus")z=C(cAbs(a),0);
  else if(op==="argument"){const arg=cArg(a);z=C(angleMode==="DEG"?arg*180/Math.PI:angleMode==="GRAD"?arg*200/Math.PI:arg,0);}
  else throw new Error("Unknown complex operation.");
  return {value:z,modulus:cAbs(z),argument:cAbs(z)===0?null:cArg(z),conjugate:C(z.re,-z.im)};
}
function complexFormat(z,settings){
  const re=fmt(Object.is(z.re,-0)?0:z.re,settings),im=fmt(Math.abs(Object.is(z.im,-0)?0:z.im),settings);
  if(Math.abs(z.im)<1e-14)return re;if(Math.abs(z.re)<1e-14)return (z.im<0?"−":"")+im+"i";
  return re+(z.im<0?" − ":" + ")+im+"i";
}
function parseMatrix(text){
  const source=String(text).trim();
  if(!source)throw new Error("Enter matrix rows and values.");
  const rawRows=source.split(/[\n;]+/).map(row=>row.trim()).filter(Boolean);
  if(!rawRows.length||rawRows.length>10)throw new Error("Enter a matrix with 1–10 rows.");
  const rows=rawRows.map(row=>{
    const cells=row.includes(",")?row.split(",").map(cell=>cell.trim()):row.split(/\s+/);
    if(cells.some(cell=>cell===""))throw new Error("Matrix cells cannot be blank.");
    return cells.map(Number);
  });
  if(rows[0].length<1||rows[0].length>10)throw new Error("Enter a matrix with 1–10 columns.");
  const width=rows[0].length;
  if(rows.some(row=>row.length!==width||row.some(value=>!Number.isFinite(value))))throw new Error("Matrix rows need equal length and finite values.");
  return rows;
}
const clone=a=>a.map(r=>r.slice());
function matrixScale(a){
  let scale=0;for(const row of a)for(const value of row)scale=Math.max(scale,Math.abs(value));
  return scale;
}
function matrixTolerance(a){
  const scale=matrixScale(a);
  return scale===0?0:Number.EPSILON*Math.max(a.length,a[0].length)*scale*32;
}
function determinant(a){
  if(a.length!==a[0].length)throw new Error("Determinant requires a square matrix.");
  const m=clone(a),n=m.length,tolerance=matrixTolerance(m);let det=1;
  for(let i=0;i<n;i++){
    let p=i;for(let r=i+1;r<n;r++)if(Math.abs(m[r][i])>Math.abs(m[p][i]))p=r;
    if(Math.abs(m[p][i])<=tolerance)return 0;
    if(p!==i){[m[i],m[p]]=[m[p],m[i]];det=-det;}
    const pivot=m[i][i];det*=pivot;
    for(let r=i+1;r<n;r++){const factor=m[r][i]/pivot;for(let c=i+1;c<n;c++)m[r][c]-=factor*m[i][c];}
  }
  if(!Number.isFinite(det))throw new Error("Determinant exceeds the supported numeric range.");
  return det;
}
function rref(a){
  const m=clone(a),rows=m.length,cols=m[0].length,pivots=[];let r=0;
  const tolerance=matrixTolerance(m);
  for(let c=0;c<cols&&r<rows;c++){
    let p=r;for(let i=r+1;i<rows;i++)if(Math.abs(m[i][c])>Math.abs(m[p][c]))p=i;
    if(Math.abs(m[p][c])<=tolerance)continue;
    [m[p],m[r]]=[m[r],m[p]];const pivot=m[r][c];for(let j=0;j<cols;j++)m[r][j]/=pivot;
    for(let i=0;i<rows;i++)if(i!==r){const factor=m[i][c];for(let j=0;j<cols;j++)m[i][j]-=factor*m[r][j];}
    pivots.push(c);r++;
  }
  return {matrix:m,rank:pivots.length,pivots};
}
function inverse(a){
  if(a.length!==a[0].length)throw new Error("Inverse requires a square matrix.");
  const n=a.length,m=a.map((r,i)=>r.concat(r.map((_,j)=>i===j?1:0))),tolerance=matrixTolerance(a);
  for(let i=0;i<n;i++){
    let p=i;for(let r=i+1;r<n;r++)if(Math.abs(m[r][i])>Math.abs(m[p][i]))p=r;
    if(Math.abs(m[p][i])<=tolerance)throw new Error("Matrix is singular at the working precision and has no inverse.");
    [m[i],m[p]]=[m[p],m[i]];const pivot=m[i][i];for(let j=0;j<2*n;j++)m[i][j]/=pivot;
    for(let r=0;r<n;r++)if(r!==i){const factor=m[r][i];for(let j=0;j<2*n;j++)m[r][j]-=factor*m[i][j];}
  }
  const result=m.map(r=>r.slice(n));
  if(result.some(row=>row.some(value=>!Number.isFinite(value))))throw new Error("Matrix inverse exceeds the supported numeric range.");
  return result;
}
function solveLinear(a,vector){
  if(a.length!==a[0].length)throw new Error("Solve requires a square coefficient matrix.");
  if(!vector||vector.length!==a.length||vector.some(v=>!Number.isFinite(v)))throw new Error("Right-hand vector dimension must match the matrix.");
  const n=a.length,m=a.map((row,i)=>row.concat(vector[i])),tolerance=matrixTolerance(a);
  for(let col=0;col<n;col++){
    let p=col;for(let r=col+1;r<n;r++)if(Math.abs(m[r][col])>Math.abs(m[p][col]))p=r;
    if(Math.abs(m[p][col])<=tolerance)throw new Error("The system has no unique solution (singular coefficient matrix).");
    [m[col],m[p]]=[m[p],m[col]];
    for(let r=col+1;r<n;r++){const factor=m[r][col]/m[col][col];m[r][col]=0;for(let j=col+1;j<=n;j++)m[r][j]-=factor*m[col][j];}
  }
  const solution=Array(n).fill(0);
  for(let i=n-1;i>=0;i--){let rhs=m[i][n];for(let j=i+1;j<n;j++)rhs-=m[i][j]*solution[j];solution[i]=rhs/m[i][i];}
  if(solution.some(v=>!Number.isFinite(v)))throw new Error("Linear-system solution exceeds the supported numeric range.");
  return solution;
}
function matrixOperation(a,b,op,vector){
  if(op==="transpose")return a[0].map((_,c)=>a.map(r=>r[c]));
  if(op==="determinant")return [[determinant(a)]];
  if(op==="inverse")return inverse(a);
  if(op==="rank")return [[rref(a).rank]];
  if(op==="rref")return rref(a).matrix;
  if(op==="solve")return solveLinear(a,vector).map(value=>[value]);
  if(!b)throw new Error("Second matrix is required.");
  if(op==="add"||op==="subtract"){if(a.length!==b.length||a[0].length!==b[0].length)throw new Error("Addition/subtraction require matching dimensions.");return a.map((r,i)=>r.map((v,j)=>op==="add"?v+b[i][j]:v-b[i][j]));}
  if(op==="multiply"){if(a[0].length!==b.length)throw new Error("Columns in A must match rows in B.");return a.map(r=>b[0].map((_,j)=>r.reduce((s,v,k)=>s+v*b[k][j],0)));}
  throw new Error("Unknown matrix operation.");
}
function vectorOperation(a,b,op){
  const mag=v=>Math.hypot(...v);
  if(!Array.isArray(a)||a.length<1||a.length>3||a.some(v=>!Number.isFinite(v)))throw new Error("Vector A needs 1–3 finite components.");
  if(op==="magnitude")return {value:mag(a)};
  if(op==="normalise"){const m=mag(a);if(m===0)throw new Error("Zero vector cannot be normalised.");return {value:a.map(x=>x/m)};}
  if(!Array.isArray(b)||b.length!==a.length||b.some(v=>!Number.isFinite(v)))throw new Error("Vectors must have matching dimensions and finite values.");
  if(op==="add")return {value:a.map((v,i)=>v+b[i])};
  if(op==="subtract")return {value:a.map((v,i)=>v-b[i])};
  if(op==="dot")return {value:a.reduce((s,v,i)=>s+v*b[i],0)};
  if(op==="cross"){if(a.length!==3)throw new Error("Cross product requires two 3D vectors.");return {value:[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]};}
  throw new Error("Unknown vector operation.");
}
function parseBigInt(text,base){
  if(![2,8,10,16].includes(base))throw new Error("Choose binary, octal, decimal or hexadecimal input.");
  let s=String(text).trim().replace(/_/g,"");
  if(!s)throw new Error("Enter an integer.");
  if(s.length>128)throw new Error("Integer input is too long (maximum 128 characters).");
  let sign=1n;
  if(s[0]==="-"){sign=-1n;s=s.slice(1);}else if(s[0]==="+")s=s.slice(1);
  const prefix=s.match(/^0([xob])/i);
  if(prefix){
    const prefixBase={x:16,o:8,b:2}[prefix[1].toLowerCase()];
    if(prefixBase!==base)throw new Error("The integer prefix does not match the selected input base.");
    s=s.slice(2);
  }
  if(!s)throw new Error("Enter digits.");
  const chars="0123456789abcdef";let n=0n;
  for(const c of s.toLowerCase()){const d=chars.indexOf(c);if(d<0||d>=base)throw new Error("Digit '"+c+"' is invalid in base "+base+".");n=n*BigInt(base)+BigInt(d);}
  return sign*n;
}
function programmer(aText,bText,base,bits,op){
  if(![8,16,32,64].includes(bits))throw new Error("Select an 8, 16, 32 or 64-bit width.");
  const mod=1n<<BigInt(bits),mask=mod-1n,a=parseBigInt(aText,base),b=(op==="value"||op==="not")?0n:parseBigInt(bText,base);
  if((op==="left"||op==="right")&&b<0n)throw new Error("Shift count must not be negative.");
  const x=((a%mod)+mod)%mod&mask,y=((b%mod)+mod)%mod&mask;let z;
  if(op==="and")z=x&y;else if(op==="or")z=x|y;else if(op==="xor")z=x^y;
  else if(op==="not")z=(~x)&mask;else if(op==="left")z=b>=BigInt(bits)?0n:(x<<b)&mask;else if(op==="right")z=b>=BigInt(bits)?0n:x>>b;else z=x;
  const compactBinary="0b"+z.toString(2);
  const bitPattern=z.toString(2).padStart(bits,"0");
  return {value:z,binary:compactBinary,bitPattern,octal:"0o"+z.toString(8),decimal:z.toString(10),hex:"0x"+z.toString(16).toUpperCase(),bits};
}
function differentiate(source,x,h,angleMode){
  if(!Number.isFinite(x)||!Number.isFinite(h)||h<=0)throw new Error("Derivative point and step must be finite; the step must be positive.");
  const ast=E.parse(source),step=Math.max(1e-9,h),f=v=>E.evaluateAst(ast,{variables:{x:v},angleMode:angleMode||"DEG"});
  const value=(f(x+step)-f(x-step))/(2*step);
  if(!Number.isFinite(value))throw new Error("Derivative estimate exceeds the supported numeric range.");
  return {value,step};
}
function integrate(source,a,b,steps,angleMode){
  if(!Number.isFinite(a)||!Number.isFinite(b)||a===b||!Number.isFinite(b-a))throw new Error("Integration bounds must be finite, distinct and have a finite span.");
  const requested=Number(steps);
  if(!Number.isInteger(requested)||requested<2||requested>10000)throw new Error("Use an integer number of integration intervals from 2 to 10,000.");
  const n=requested%2?requested+1:requested;
  const ast=E.parse(source),f=x=>E.evaluateAst(ast,{variables:{x},angleMode:angleMode||"DEG"}),h=(b-a)/n;
  let sum=f(a)+f(b);
  if(!Number.isFinite(h)||!Number.isFinite(sum))throw new Error("Integration range exceeds the supported numeric scale.");
  for(let i=1;i<n;i++){
    sum+=(i%2?4:2)*f(a+i*h);
    if(!Number.isFinite(sum))throw new Error("Integration sum exceeded the supported numeric range.");
  }
  const value=sum*h/3;
  if(!Number.isFinite(value))throw new Error("Integral estimate exceeds the supported numeric range.");
  return {value,steps:n};
}
function summation(source,start,end,kind){
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||end<start||end-start>10000)
    throw new Error("Use safe integer limits with no more than 10,001 terms.");
  const ast=E.parse(source);let value=kind==="product"?1:0;
  for(let n=start;n<=end;n++){
    const term=E.evaluateAst(ast,{variables:{n,x:n}});
    value=kind==="product"?value*term:value+term;
    if(!Number.isFinite(value))throw new Error("Accumulated result exceeded the numerical range.");
  }
  return value;
}
function fraction(value,maxDenominator){
  if(!Number.isFinite(value))throw new Error("Enter a finite value.");
  if(Math.abs(value)>Number.MAX_SAFE_INTEGER)throw new Error("Fraction conversion is limited to values within the safe-integer range.");
  const max=Math.max(1,Math.min(1000000,Math.floor(Number(maxDenominator)||1000000))),sign=value<0?-1n:1n;let x=Math.abs(value),h1=1n,h0=0n,k1=0n,k0=1n;
  for(let i=0;i<48;i++){const part=Math.floor(x);if(!Number.isSafeInteger(part))break;const term=BigInt(part),h=term*h1+h0,k=term*k1+k0;if(k>BigInt(max))break;h0=h1;h1=h;k0=k1;k1=k;const rest=x-part;if(rest<1e-14)break;x=1/rest;}
  const gcd=(a,b)=>{while(b){const t=a%b;a=b;b=t;}return a||1n;},g=gcd(h1,k1);
  const p=sign*h1/g,q=k1/g,whole=p/q,remainder=p<0n?-(p%q):p%q;
  return {numerator:Number(p),denominator:Number(q),proper:p+"/"+q,mixed:whole!==0n&&remainder!==0n?whole+" "+remainder+"/"+q:p+"/"+q,decimal:value};
}
function advanced(source,task,args){
  if(task==="differentiate")return differentiate(source,args.x,args.step,args.angleMode);
  if(task==="integrate")return integrate(source,args.a,args.b,args.steps,args.angleMode);
  if(task==="sum"||task==="product")return {value:summation(source,args.start,args.end,task)};
  if(task==="evaluate")return {value:val(source,{x:args.x},args.angleMode)};
  if(task==="fraction")return fraction(args.value,args.maxDenominator);
  if(task==="notation")return {standard:fmt(args.value,args.settings),scientific:fmt(args.value,Object.assign({},args.settings,{notation:"scientific"})),engineering:fmt(args.value,Object.assign({},args.settings,{notation:"engineering"}))};
  throw new Error("Unknown advanced mathematics operation.");
}
root.VPModules=Object.freeze({
  equation,statistics,regression,complexOperation,complexFormat,matrixOperation,vectorOperation,
  parseMatrix,matrixText:(m,settings)=>m.map(r=>r.map(v=>fmt(v,settings)).join("   ")).join("\n"),
  programmer,advanced,addMetric,parseNumbers,format:fmt
});
})(window);
