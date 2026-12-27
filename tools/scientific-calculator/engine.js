var VP_MATH_ENGINE = (function (root) {
  "use strict";
  const PI = Math.PI, E = Math.E, PHI = (1 + Math.sqrt(5)) / 2;
  const GAMMA = 0.5772156649015329, TAU = 2 * PI;
  const CONSTANTS = Object.freeze({ pi:PI, e:E, phi:PHI, gamma:GAMMA, tau:TAU });

  class MathError extends Error {
    constructor(message, code) { super(message); this.name = "MathError"; this.code = code || "MATH_ERROR"; }
  }
  const fail = (message, code) => { throw new MathError(message, code); };
  const unwrap = value => value && value.__vpAngle ? value.value : value;
  function finite(value, label) {
    const n = unwrap(value);
    if (typeof n !== "number" || !Number.isFinite(n)) fail((label || "Result") + " is outside the supported real-number range.", "NON_FINITE");
    return n;
  }
  function integer(value, label, min) {
    const n = finite(value, label);
    if (!Number.isInteger(n) || !Number.isSafeInteger(n) || n < (min === undefined ? 0 : min))
      fail((label || "Value") + " must be a safe integer " + (min === undefined ? "greater than or equal to zero." : "of at least " + min + "."), "INTEGER_REQUIRED");
    return n;
  }
  function toRadians(value, mode) {
    const n = finite(value, "Angle");
    return mode === "DEG" ? n * PI / 180 : mode === "GRAD" ? n * PI / 200 : n;
  }
  function fromRadians(value, mode) {
    return mode === "DEG" ? value * 180 / PI : mode === "GRAD" ? value * 200 / PI : value;
  }

  function tokenize(source) {
    if (typeof source !== "string" || !source.trim()) fail("Enter a mathematical expression.", "EMPTY_EXPRESSION");
    if (source.length > 1000) fail("Expression is too long (maximum 1,000 characters).", "EXPRESSION_TOO_LONG");
    const tokens = []; let i = 0;
    while (i < source.length) {
      const rest = source.slice(i);
      if (/^\s+/.test(rest)) { i += rest.match(/^\s+/)[0].length; continue; }
      const number = rest.match(/^(?:(?:\d+\.?\d*)|(?:\.\d+))(?:[eE][+-]?\d+)?/);
      if (number) {
        if (rest[number[0].length] === ".") fail("A number can contain only one decimal point.", "INVALID_NUMBER");
        const value = Number(number[0]);
        if (!Number.isFinite(value)) fail("That number is outside the supported range.", "NUMBER_RANGE");
        tokens.push({type:"number",value}); i += number[0].length; continue;
      }
      const ident = rest.match(/^[A-Za-z_][A-Za-z0-9_]*/);
      if (ident) { tokens.push({type:"identifier",value:ident[0].toLowerCase()}); i += ident[0].length; continue; }
      const char = source[i];
      if ("πφγτ√∛".includes(char)) {
        const mapped = {"π":"pi","φ":"phi","γ":"gamma","τ":"tau","√":"sqrt","∛":"cbrt"}[char];
        tokens.push({type:"identifier",value:mapped}); i++; continue;
      }
      const op = {"×":"*","÷":"/","−":"-","–":"-","％":"%"}[char] || char;
      if ("+-*/^()%!,°,".includes(op)) { tokens.push({type:"symbol",value:op}); i++; continue; }
      fail("Unexpected character: " + char, "UNEXPECTED_CHARACTER");
    }
    return tokens;
  }

  const FUNCTIONS = new Set([
    "sin","cos","tan","asin","acos","atan","atan2","sinh","cosh","tanh","asinh","acosh","atanh",
    "log","log10","ln","log2","exp","exp10","exp2","sqrt","cbrt","root","abs","floor","ceil",
    "round","sign","factorial","fact","reciprocal","percent","sec","csc","cot","npr","ncr",
    "gcd","lcm","remainder","min","max","mean"
  ]);
  function parse(source) {
    const tokens = tokenize(source); let cursor = 0;
    const peek = () => tokens[cursor] || {type:"eof",value:""};
    const take = () => tokens[cursor++] || {type:"eof",value:""};
    const is = value => peek().value === value;
    const expect = value => { if (!is(value)) fail("Expected '" + value + "'.", "EXPECTED_TOKEN"); return take(); };
    const canStart = token => token.type === "number" || token.type === "identifier" || token.value === "(";

    function primary() {
      const token = take();
      if (token.type === "number") return {type:"number",value:token.value};
      if (token.value === "(") { const node = expression(0); expect(")"); return node; }
      if (token.type === "identifier") {
        const name = token.value;
        if (Object.prototype.hasOwnProperty.call(CONSTANTS,name)) return {type:"number",value:CONSTANTS[name]};
        if (name === "ans" || name === "x" || name === "y" || name === "z" || name === "n") return {type:"variable",name};
        if (FUNCTIONS.has(name)) {
          if (is("(")) {
            take(); const args=[];
            if (!is(")")) { args.push(expression(0)); while (is(",")) { take(); args.push(expression(0)); } }
            expect(")"); return {type:"call",name,args};
          }
          return {type:"call",name,args:[expression(31)]};
        }
        fail("Unknown name: " + name, "UNKNOWN_NAME");
      }
      fail(token.type === "eof" ? "Expression ends too early." : "Expected a value.", "EXPECTED_VALUE");
    }

    function expression(minBp) {
      let left;
      const first = peek();
      if (is("+") || is("-")) {
        const op=take().value;
        left={type:"unary",op,value:expression(25)};
      } else left=primary();

      while (true) {
        const token=peek();
        if (token.value === "!") {
          if (40 < minBp) break;
          take(); left={type:"call",name:"factorial",args:[left]}; continue;
        }
        if (token.value === "°") {
          if (40 < minBp) break;
          take(); left={type:"angle",value:left}; continue;
        }
        if (token.value === "%") {
          const next=tokens[cursor+1] || {type:"eof",value:""};
          if (canStart(next)) {
            const lbp=20,rbp=21;if(lbp<minBp)break;take();
            left={type:"binary",op:"%",left,right:expression(rbp)};continue;
          }
          if (40 < minBp) break;
          take();left={type:"call",name:"percent",args:[left]};continue;
        }
        let op=token.value,lbp,rbp,implicit=false;
        if (op==="+"||op==="-"){lbp=10;rbp=11;}
        else if(op==="*"||op==="/"||op==="%"){lbp=20;rbp=21;}
        else if(op==="^"){lbp=30;rbp=30;}
        else if(canStart(token)){op="*";lbp=20;rbp=21;implicit=true;}
        else break;
        if(lbp<minBp)break;
        if(!implicit)take();
        const right=expression(rbp);
        left={type:"binary",op,left,right};
      }
      return left;
    }
    const ast=expression(0);
    if(cursor<tokens.length) fail(peek().value===")"?"There is an extra closing bracket.":"Unexpected token: "+peek().value,peek().value===")"?"EXTRA_CLOSING_BRACKET":"UNEXPECTED_TOKEN");
    return ast;
  }

  function factorial(value) {
    const n=integer(value,"Factorial input");
    if(n>170)fail("Factorial is limited to 170 in the standard precision engine.","FACTORIAL_LIMIT");
    let out=1;for(let i=2;i<=n;i++)out*=i;return out;
  }
  function gcd(a,b) {
    let x=Math.abs(integer(a,"First GCD value",-Number.MAX_SAFE_INTEGER)),y=Math.abs(integer(b,"Second GCD value",-Number.MAX_SAFE_INTEGER));
    while(y){const next=x%y;x=y;y=next;}return x;
  }
  function ncr(nValue,rValue,permutation) {
    const n=integer(nValue,"n"),r=integer(rValue,"r");
    if(r>n)fail("r cannot be greater than n.","COMBINATORICS_DOMAIN");
    if(n>170)fail("n must not exceed 170 in the standard precision engine.","COMBINATORICS_LIMIT");
    const k=permutation?r:Math.min(r,n-r);let result=1;
    if(permutation){for(let i=0;i<r;i++)result*=n-i;}
    else for(let i=1;i<=k;i++)result=result*(n-k+i)/i;
    return finite(result,"Combinatorics result");
  }
  function call(name,args,options) {
    const mode=options.angleMode||"DEG";
    const get=i=>finite(args[i],"Function argument");
    const arity=(min,max)=>{if(args.length<min||args.length>max)fail(name+" expects "+(min===max?min:min+" or "+max)+" argument(s).","FUNCTION_ARITY");};
    const rad=value=>value&&value.__vpAngle?value.value:toRadians(value,mode);
    const inv=value=>fromRadians(value,mode);
    let out;
    switch(name){
      case "sin":arity(1,1);out=Math.sin(rad(args[0]));break;
      case "cos":arity(1,1);out=Math.cos(rad(args[0]));break;
      case "tan":{arity(1,1);const r=rad(args[0]);if(Math.abs(Math.cos(r))<1e-12)fail("Tangent is undefined at this angle.","TRIGONOMETRIC_DOMAIN");out=Math.tan(r);break;}
      case "asin":arity(1,1);if(Math.abs(get(0))>1)fail("asin accepts values from −1 to 1.","TRIGONOMETRIC_DOMAIN");out=inv(Math.asin(get(0)));break;
      case "acos":arity(1,1);if(Math.abs(get(0))>1)fail("acos accepts values from −1 to 1.","TRIGONOMETRIC_DOMAIN");out=inv(Math.acos(get(0)));break;
      case "atan":arity(1,1);out=inv(Math.atan(get(0)));break;
      case "atan2":arity(2,2);out=inv(Math.atan2(get(0),get(1)));break;
      case "sinh":arity(1,1);out=Math.sinh(get(0));break;
      case "cosh":arity(1,1);out=Math.cosh(get(0));break;
      case "tanh":arity(1,1);out=Math.tanh(get(0));break;
      case "asinh":arity(1,1);out=Math.asinh(get(0));break;
      case "acosh":arity(1,1);if(get(0)<1)fail("acosh requires a value greater than or equal to 1.","HYPERBOLIC_DOMAIN");out=Math.acosh(get(0));break;
      case "atanh":arity(1,1);if(Math.abs(get(0))>=1)fail("atanh requires a value strictly between −1 and 1.","HYPERBOLIC_DOMAIN");out=Math.atanh(get(0));break;
      case "log":case "log10":{arity(1,2);const x=get(0),b=args.length===2?get(1):10;if(x<=0||b<=0||b===1)fail("Logarithms require a positive value and a positive base other than 1.","LOG_DOMAIN");out=args.length===1?Math.log10(x):Math.log(x)/Math.log(b);break;}
      case "ln":arity(1,1);if(get(0)<=0)fail("ln is defined only for positive values.","LOG_DOMAIN");out=Math.log(get(0));break;
      case "log2":arity(1,1);if(get(0)<=0)fail("log2 is defined only for positive values.","LOG_DOMAIN");out=Math.log2(get(0));break;
      case "exp":arity(1,1);out=Math.exp(get(0));break;
      case "exp10":arity(1,1);out=Math.pow(10,get(0));break;
      case "exp2":arity(1,1);out=Math.pow(2,get(0));break;
      case "sqrt":arity(1,1);if(get(0)<0)fail("Square root of a negative number is not real. Use the Complex mode.","ROOT_DOMAIN");out=Math.sqrt(get(0));break;
      case "cbrt":arity(1,1);out=Math.cbrt(get(0));break;
      case "root":{arity(2,2);const x=get(0),n=get(1);if(n===0)fail("The root index cannot be zero.","ROOT_DOMAIN");if(x<0&&(!Number.isInteger(n)||Math.abs(n%2)!==1))fail("A negative value has a real nth root only for an odd integer index.","ROOT_DOMAIN");out=x<0?-Math.pow(-x,1/n):Math.pow(x,1/n);break;}
      case "abs":arity(1,1);out=Math.abs(get(0));break;
      case "floor":arity(1,1);out=Math.floor(get(0));break;
      case "ceil":arity(1,1);out=Math.ceil(get(0));break;
      case "round":arity(1,1);out=Math.round(get(0));break;
      case "sign":arity(1,1);out=Math.sign(get(0));break;
      case "percent":arity(1,1);out=get(0)/100;break;
      case "reciprocal":arity(1,1);if(get(0)===0)fail("Cannot divide by zero.","DIVISION_BY_ZERO");out=1/get(0);break;
      case "factorial":case "fact":arity(1,1);out=factorial(get(0));break;
      case "npr":arity(2,2);out=ncr(get(0),get(1),true);break;
      case "ncr":arity(2,2);out=ncr(get(0),get(1),false);break;
      case "gcd":arity(2,2);out=gcd(get(0),get(1));break;
      case "lcm":arity(2,2);{const a=integer(get(0),"First LCM value",-Number.MAX_SAFE_INTEGER),b=integer(get(1),"Second LCM value",-Number.MAX_SAFE_INTEGER);out=a===0||b===0?0:Math.abs(a/gcd(a,b)*b);break;}
      case "remainder":arity(2,2);if(get(1)===0)fail("Cannot calculate a remainder with a divisor of zero.","DIVISION_BY_ZERO");out=get(0)%get(1);break;
      case "sec":arity(1,1);{const c=Math.cos(rad(args[0]));if(Math.abs(c)<1e-12)fail("Secant is undefined at this angle.","TRIGONOMETRIC_DOMAIN");out=1/c;break;}
      case "csc":arity(1,1);{const s=Math.sin(rad(args[0]));if(Math.abs(s)<1e-12)fail("Cosecant is undefined at this angle.","TRIGONOMETRIC_DOMAIN");out=1/s;break;}
      case "cot":arity(1,1);{const t=Math.tan(rad(args[0]));if(Math.abs(t)<1e-12)fail("Cotangent is undefined at this angle.","TRIGONOMETRIC_DOMAIN");out=1/t;break;}
      case "min":arity(1,20);out=Math.min(...args.map((_,i)=>get(i)));break;
      case "max":arity(1,20);out=Math.max(...args.map((_,i)=>get(i)));break;
      case "mean":arity(1,20);out=args.reduce((sum,_,i)=>sum+get(i),0)/args.length;break;
      default:fail("Function is not supported: "+name,"UNKNOWN_FUNCTION");
    }
    return finite(out,"Function result");
  }
  function evaluateNode(node,options) {
    switch(node.type){
      case "number":return node.value;
      case "variable":{
        if(node.name==="ans"){
          const ans=options.ans;
          if(typeof ans!=="number"||!Number.isFinite(ans))fail("There is no previous answer to use yet.","NO_ANSWER");
          return ans;
        }
        if(Object.prototype.hasOwnProperty.call(options.variables||{},node.name))return finite(options.variables[node.name],"Variable "+node.name);
        fail("Variable "+node.name+" has no value.","UNDEFINED_VARIABLE");
      }
      case "angle":return {__vpAngle:true,value:finite(evaluateNode(node.value,options))*PI/180};
      case "unary":{const n=evaluateNode(node.value,options);return node.op==="-"?(n&&n.__vpAngle?{__vpAngle:true,value:-n.value}:-finite(n)):(n&&n.__vpAngle?n:finite(n));}
      case "binary":{
        const a=finite(evaluateNode(node.left,options)),b=finite(evaluateNode(node.right,options));let v;
        switch(node.op){
          case "+":v=a+b;break;case "-":v=a-b;break;case "*":v=a*b;break;
          case "/":if(b===0)fail("Cannot divide by zero.","DIVISION_BY_ZERO");v=a/b;break;
          case "%":if(b===0)fail("Cannot divide by zero.","DIVISION_BY_ZERO");v=a%b;break;
          case "^":v=Math.pow(a,b);break;
          default:fail("Unsupported operator: "+node.op,"UNKNOWN_OPERATOR");
        }
        return finite(v);
      }
      case "call":return call(node.name,node.args.map(arg=>evaluateNode(arg,options)),options);
      default:fail("Invalid expression structure.","INVALID_AST");
    }
  }
  function evaluate(source,options) {
    const opts=Object.assign({angleMode:"DEG",ans:null,variables:{}},options||{});
    if(!["DEG","RAD","GRAD"].includes(opts.angleMode))fail("Unknown angle mode.","ANGLE_MODE");
    return finite(evaluateNode(parse(source),opts),"Result");
  }
  function evaluateAst(ast,options){return finite(evaluateNode(ast,Object.assign({angleMode:"DEG",ans:null,variables:{}},options||{})),"Result");}
  function format(value,settings) {
    const opts=Object.assign({precision:12,notation:"standard",grouping:true},settings||{});
    const n=finite(value,"Display value");if(Object.is(n,-0)||n===0)return "0";
    const p=Math.max(3,Math.min(15,Number(opts.precision)||12)),abs=Math.abs(n);
    if(opts.notation==="scientific"||(opts.notation==="standard"&&(abs>=1e12||abs<1e-8)))
      return n.toExponential(p-1).replace(/(\.\d*?[1-9])0+e/,"$1e").replace(/\.0+e/,"e").replace(/e([+-])0+(\d+)/,"e$1$2");
    if(opts.notation==="engineering"){
      const exponent=Math.floor(Math.log10(abs)/3)*3,mantissa=n/Math.pow(10,exponent);
      const body=Number(mantissa.toPrecision(p)).toLocaleString("en-US",{maximumSignificantDigits:p,useGrouping:!!opts.grouping});
      return exponent===0?body:body+"e"+(exponent>=0?"+":"")+exponent;
    }
    return n.toLocaleString("en-US",{maximumSignificantDigits:p,useGrouping:!!opts.grouping});
  }

  function polynomial(ast,variable) {
    const v=variable||"x";
    function add(a,b,sign){if(!a||!b)return null;const out=Array(Math.max(a.length,b.length)).fill(0);for(let i=0;i<out.length;i++)out[i]=(a[i]||0)+sign*(b[i]||0);return trim(out);}
    function mul(a,b){if(!a||!b||a.length+b.length-2>2)return null;const out=Array(Math.min(3,a.length+b.length-1)).fill(0);for(let i=0;i<a.length;i++)for(let j=0;j<b.length&&i+j<3;j++)out[i+j]+=a[i]*b[j];return trim(out);}
    function trim(a){while(a.length>1&&a[a.length-1]===0)a.pop();return a;}
    function visit(n){
      if(n.type==="number")return [n.value];
      if(n.type==="variable")return n.name===v?[0,1]:null;
      if(n.type==="unary"){const a=visit(n.value);return !a?null:n.op==="-"?a.map(x=>-x):a;}
      if(n.type==="binary"){
        const a=visit(n.left),b=visit(n.right);if(!a||!b)return null;
        if(n.op==="+")return add(a,b,1);
        if(n.op==="-")return add(a,b,-1);
        if(n.op==="*")return mul(a,b);
        if(n.op==="/"&&b.length===1&&b[0]!==0)return trim(a.map(x=>x/b[0]));
        if(n.op==="^"&&b.length===1&&Number.isInteger(b[0])&&b[0]>=0&&b[0]<=2){
          let out=[1];for(let i=0;i<b[0];i++)out=mul(out,a);return out;
        }
        return null;
      }
      return null;
    }
    return visit(ast);
  }

  function bisect(fn,left,right,tolerance,iterations){
    let a=finite(left),b=finite(right),fa=finite(fn(a)),fb=finite(fn(b));
    if(a===b)fail("The interval endpoints must be different.","SOLVER_INTERVAL");
    if(fa===0)return {root:a,iterations:0,residual:0,converged:true,method:"bisection"};
    if(fb===0)return {root:b,iterations:0,residual:0,converged:true,method:"bisection"};
    if(Math.sign(fa)===Math.sign(fb))fail("The interval does not bracket a sign change. Choose endpoints with opposite signs.","SOLVER_BRACKET");
    const tol=Math.max(1e-14,Math.min(1e-2,Number(tolerance)||1e-8)),limit=Math.max(1,Math.min(1000,Number(iterations)||100));
    for(let i=1;i<=limit;i++){
      const mid=(a+b)/2,fm=finite(fn(mid));
      if(fm===0||Math.abs(b-a)<=tol*(1+Math.abs(mid)))
        return {root:mid,iterations:i,residual:Math.abs(fm),converged:true,method:"bisection"};
      if(Math.sign(fa)!==Math.sign(fm)){b=mid;fb=fm;}else{a=mid;fa=fm;}
    }
    const root=(a+b)/2;
    return {root,iterations:limit,residual:Math.abs(finite(fn(root))),converged:false,method:"bisection"};
  }
  function newton(fn,x0,tolerance,iterations,derivative){
    let x=finite(x0),tol=Math.max(1e-14,Math.min(1e-2,Number(tolerance)||1e-8)),limit=Math.max(1,Math.min(500,Number(iterations)||80));
    const initialResidual=Math.abs(finite(fn(x)));
    if(initialResidual===0)return {root:x,iterations:0,residual:0,converged:true,method:"newton"};
    const residualTolerance=tol*Math.max(initialResidual,Number.MIN_VALUE);
    const d=derivative||((v)=>{const h=Math.max(1e-7,Math.abs(v)*1e-6);return (fn(v+h)-fn(v-h))/(2*h);});
    for(let i=1;i<=limit;i++){
      const y=finite(fn(x)),dy=finite(d(x));
      if(Math.abs(y)<=residualTolerance)return {root:x,iterations:i-1,residual:Math.abs(y),converged:true,method:"newton"};
      if(dy===0)fail("Newton–Raphson stopped because the derivative is zero at the current estimate.","SOLVER_DERIVATIVE");
      const next=x-y/dy;
      if(!Number.isFinite(next))fail("Newton–Raphson diverged outside the supported range.","SOLVER_DIVERGED");
      const residual=Math.abs(finite(fn(next)));
      if(Math.abs(next-x)<=tol*(1+Math.abs(next))){
        if(residual<=residualTolerance)return {root:next,iterations:i,residual,converged:true,method:"newton"};
        if(next===x)fail("Newton–Raphson stagnated before reaching the requested relative residual tolerance.","SOLVER_STAGNATION");
      }
      x=next;
    }
    return {root:x,iterations:limit,residual:Math.abs(finite(fn(x))),converged:false,method:"newton"};
  }
  function secant(fn,x0,x1,tolerance,iterations){
    let a=finite(x0),b=finite(x1),fa=finite(fn(a)),fb=finite(fn(b));
    if(fa===0)return {root:a,iterations:0,residual:0,converged:true,method:"secant"};
    if(fb===0)return {root:b,iterations:0,residual:0,converged:true,method:"secant"};
    const tol=Math.max(1e-14,Math.min(1e-2,Number(tolerance)||1e-8)),limit=Math.max(1,Math.min(500,Number(iterations)||80));
    const residualTolerance=tol*Math.max(Math.abs(fa),Math.abs(fb),Number.MIN_VALUE);
    for(let i=1;i<=limit;i++){
      const denominator=fb-fa;
      if(denominator===0)fail("Secant method stopped because successive function values are equal.","SOLVER_SINGULAR");
      const c=b-fb*(b-a)/denominator;
      if(!Number.isFinite(c))fail("Secant method diverged outside the supported range.","SOLVER_DIVERGED");
      const fc=finite(fn(c));
      if(fc===0||Math.abs(fc)<=residualTolerance)return {root:c,iterations:i,residual:Math.abs(fc),converged:true,method:"secant"};
      a=b;fa=fb;b=c;fb=fc;
    }
    return {root:b,iterations:limit,residual:Math.abs(fb),converged:false,method:"secant"};
  }

  return Object.freeze({parse,tokenize,evaluate,evaluateAst,format,polynomial,MathError,bisect,newton,secant,factorial,gcd,ncr,constants:CONSTANTS,finite});
})(typeof globalThis!=="undefined"?globalThis:this);
if(typeof globalThis!=="undefined")globalThis.VPMathEngine=VP_MATH_ENGINE;
if(typeof module!=="undefined"&&module.exports)module.exports=VP_MATH_ENGINE;
