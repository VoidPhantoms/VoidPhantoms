"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const root=path.join(__dirname,"..","tools","scientific-calculator");
const Engine=require(path.join(root,"engine.js"));
global.window=global;
global.VPMathEngine=Engine;
require(path.join(root,"modules.js"));
const Modules=global.VPModules;
const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const app=fs.readFileSync(path.join(root,"app.js"),"utf8");
const assistant=fs.readFileSync(path.join(root,"assistant.js"),"utf8");
const assistantCss=fs.readFileSync(path.join(root,"assistant.css"),"utf8");
const sw=fs.readFileSync(path.join(root,"sw.js"),"utf8");
const manifest=JSON.parse(fs.readFileSync(path.join(root,"manifest.webmanifest"),"utf8"));
const approx=(actual,expected,tol=1e-10)=>assert.ok(Math.abs(actual-expected)<=tol,String(actual)+" is not approximately "+String(expected));

test("nine distinct calculator modes are discoverable and have matching panels",()=>{
 const modes=["standard","scientific","graph","equation","statistics","complex","matrix","programmer","advanced"];
 for(const mode of modes){
  assert.match(html,new RegExp('data-mode="'+mode+'"'));
  const panelModes=[...html.matchAll(/data-panel="([^"]+)"/g)].map(match=>match[1].trim().split(/\s+/));
  assert.ok(panelModes.some(values=>values.includes(mode)),"panel missing: "+mode);
 }
 assert.equal((html.match(/class="mode-tab"[^>]*data-mode=/g)||[]).length,9);
 assert.match(html,/Scientific functions/);assert.match(html,/Graphing workspace/);
 assert.match(html,/Equation solver/);assert.match(html,/Statistics calculator/);
 assert.match(html,/Complex numbers/);assert.match(html,/Matrix &amp; vector tools|Matrix & vector tools/);
 assert.match(html,/Programmer calculator/);assert.match(html,/Advanced mathematics/);
});

test("standard arithmetic, precedence and chained expressions",()=>{
 assert.equal(Engine.evaluate("2+2"),4);assert.equal(Engine.evaluate("100/4"),25);
 assert.equal(Engine.evaluate("7*8"),56);assert.equal(Engine.evaluate("(5+3)*2"),16);
 assert.equal(Engine.evaluate("2+3*4"),14);assert.equal(Engine.evaluate("(2+3)*4"),20);
 assert.equal(Engine.evaluate("2^10"),1024);assert.equal(Engine.evaluate("2^3^2"),512);
 assert.equal(Engine.evaluate("-2^2"),-4);assert.equal(Engine.evaluate("(-2)^2"),4);
 assert.equal(Engine.evaluate("2^-3"),0.125);
});

test("implicit multiplication, constants, unary and parentheses",()=>{
 assert.equal(Engine.evaluate("2(3+4)"),14);approx(Engine.evaluate("2pi*3"),6*Math.PI);
 approx(Engine.evaluate("2π×3"),6*Math.PI);approx(Engine.evaluate("2sin(30)"),1);
 assert.equal(Engine.evaluate("--5"),5);assert.equal(Engine.evaluate("-(2+3)"),-5);
 assert.equal(Engine.evaluate("((2+3)*(4-1))"),15);approx(Engine.evaluate("ln(e)"),1);
 approx(Engine.evaluate("phi"),(1+Math.sqrt(5))/2);
});

test("scientific functions and angle modes",()=>{
 approx(Engine.evaluate("sin(30)",{angleMode:"DEG"}),.5);
 approx(Engine.evaluate("cos(60)",{angleMode:"DEG"}),.5);
 approx(Engine.evaluate("tan(45)",{angleMode:"DEG"}),1);
 approx(Engine.evaluate("sin(pi/6)",{angleMode:"RAD"}),.5);
 approx(Engine.evaluate("sin(30°)",{angleMode:"RAD"}),.5);
 approx(Engine.evaluate("sin(100)",{angleMode:"GRAD"}),1);
 approx(Engine.evaluate("asin(1)",{angleMode:"DEG"}),90);
 approx(Engine.evaluate("atan(1)",{angleMode:"GRAD"}),50);
 approx(Engine.evaluate("sinh(0)"),0);approx(Engine.evaluate("cosh(0)"),1);
 approx(Engine.evaluate("tanh(0)"),0);approx(Engine.evaluate("asinh(0)"),0);
 approx(Engine.evaluate("acosh(1)"),0);approx(Engine.evaluate("atanh(0)"),0);
});

test("logarithms, powers, roots and combinatorics",()=>{
 approx(Engine.evaluate("log10(1000)"),3);assert.equal(Engine.evaluate("log2(8)"),3);
 approx(Engine.evaluate("log(1000,10)"),3);assert.equal(Engine.evaluate("atan2(1,1)"),45);
 assert.equal(Engine.evaluate("ncr(5,2)"),10);assert.equal(Engine.evaluate("gcd(-24,18)"),6);
 assert.equal(Engine.evaluate("lcm(-12,18)"),36);assert.equal(Engine.evaluate("10^3"),1000);
 assert.equal(Engine.evaluate("exp10(3)"),1000);assert.equal(Engine.evaluate("exp2(5)"),32);
 assert.equal(Engine.evaluate("sqrt(144)"),12);assert.equal(Engine.evaluate("cbrt(27)"),3);
 assert.equal(Engine.evaluate("root(-27,3)"),-3);assert.equal(Engine.evaluate("5!"),120);
 assert.throws(()=>Engine.evaluate("171!"),/170/i);
});

test("percent, reciprocal, modulo and number helpers",()=>{
 assert.equal(Engine.evaluate("50%"),.5);assert.equal(Engine.evaluate("10%*200"),20);
 assert.equal(Engine.evaluate("17%5"),2);assert.equal(Engine.evaluate("reciprocal(4)"),.25);
 assert.equal(Engine.evaluate("abs(-9)"),9);assert.equal(Engine.evaluate("floor(2.9)"),2);
 assert.equal(Engine.evaluate("ceil(2.1)"),3);assert.equal(Engine.evaluate("round(2.6)"),3);
 assert.equal(Engine.evaluate("sign(-3)"),-1);
});

test("invalid syntax and mathematical domains fail explicitly",()=>{
 assert.throws(()=>Engine.evaluate("1/0"),/divide by zero/i);
 assert.throws(()=>Engine.evaluate("sqrt(-1)"),/not real/i);
 assert.throws(()=>Engine.evaluate("ln(0)"),/positive/i);
 assert.throws(()=>Engine.evaluate("log10(-5)"),/positive/i);
 assert.throws(()=>Engine.evaluate("asin(2)"),/−1 to 1/i);
 assert.throws(()=>Engine.evaluate("tan(90)",{angleMode:"DEG"}),/undefined/i);
 assert.throws(()=>Engine.evaluate("atanh(1)"),/strictly between/i);
 assert.throws(()=>Engine.evaluate("root(-16,2)"),/odd integer/i);
 assert.throws(()=>Engine.evaluate("172!"),/170/i);
 assert.throws(()=>Engine.evaluate("(2+3"),/Expected/);
 assert.throws(()=>Engine.evaluate("2+3)"),/extra closing/i);
 assert.throws(()=>Engine.evaluate("2+*4"),/Expected a value|Expected/i);
 assert.throws(()=>Engine.evaluate("unknown(5)"),/Unknown name/);
 assert.throws(()=>Engine.evaluate("2".repeat(1001)),/too long/i);
});

test("display formatting normalises negative zero and supports notation",()=>{
 assert.equal(Engine.format(-0),"0");assert.match(Engine.format(1e-14),/e-/);
 assert.match(Engine.format(123456789,{notation:"scientific"}),/e\+/);
 assert.match(Engine.format(12000,{notation:"engineering"}),/e\+/);
});

test("polynomial extraction and equation solving",()=>{
 const ast=Engine.parse("x^2-5");assert.deepEqual(Engine.polynomial(ast,"x"),[-5,0,1]);
 const roots=Modules.equation("x^2 - 5 = 0",{});
 assert.equal(roots.type,"quadratic");assert.equal(roots.solutions.length,2);
 approx(roots.solutions[0],-Math.sqrt(5));approx(roots.solutions[1],Math.sqrt(5));
 approx(Modules.equation("3x - 9 = 0",{}).solutions[0],3);
 assert.equal(Modules.equation("2x+1=2x+1",{}).type,"identity");
 assert.equal(Modules.equation("2x+1=2x+2",{}).type,"none");
});

test("numerical equation methods converge and reject invalid brackets",()=>{
 approx(Engine.bisect(x=>x*x-2,0,2,1e-10,100).root,Math.sqrt(2),1e-8);
 approx(Engine.newton(x=>x*x-2,1,1e-10,60).root,Math.sqrt(2),1e-8);
 approx(Engine.secant(x=>x*x-2,1,2,1e-10,80).root,Math.sqrt(2),1e-8);
 assert.throws(()=>Engine.bisect(x=>x*x+1,-1,1,1e-8,50),/bracket/i);
 assert.throws(()=>Engine.newton(x=>x*x+1,0,1e-8,5),/derivative/i);
});

test("statistics summaries handle singleton and sample/population distinction",()=>{
 const s=Modules.statistics("4, 7, 7, 9, 12");
 assert.equal(s.count,5);assert.equal(s.mean,7.8);assert.equal(s.median,7);
 assert.deepEqual(s.modes,[7]);approx(s.populationVariance,6.96);approx(s.sampleVariance,8.7);
 assert.equal(s.q1,5.5);assert.equal(s.q3,10.5);assert.equal(s.iqr,5);
 const one=Modules.statistics("42");assert.equal(one.q1,42);assert.equal(one.q3,42);assert.equal(one.sampleSD,null);
 assert.throws(()=>Modules.statistics("1, two, 3"),/finite/i);
});

test("linear regression returns slope, intercept, correlation and R squared",()=>{
 const r=Modules.regression("1,2\n2,4\n3,6\n4,8");
 approx(r.slope,2);approx(r.intercept,0);approx(r.r,1);approx(r.rSquared,1);
});

test("complex arithmetic supports addition, division, powers and square roots",()=>{
 const z=Modules.complexOperation(1,2,3,4,"multiply").value;
 assert.deepEqual(z,{re:-5,im:10});
 const d=Modules.complexOperation(1,2,1,-1,"divide").value;approx(d.re,-.5);approx(d.im,1.5);
 const sq=Modules.complexOperation(-4,0,0,0,"sqrt").value;approx(sq.re,0,1e-10);approx(Math.abs(sq.im),2);
 assert.throws(()=>Modules.complexOperation(1,2,0,0,"divide"),/zero/i);
 const arg=Modules.complexOperation(0,1,0,0,"argument","DEG");approx(arg.value.re,90);
});

test("matrix operations respect dimensions, singularity and rank",()=>{
 const a=[[1,2],[3,4]],b=[[5,6],[7,8]];
 assert.deepEqual(Modules.matrixOperation(a,b,"add"),[[6,8],[10,12]]);
 assert.deepEqual(Modules.matrixOperation(a,b,"multiply"),[[19,22],[43,50]]);
 assert.equal(Modules.matrixOperation(a,null,"determinant")[0][0],-2);
 const inv=Modules.matrixOperation(a,null,"inverse");approx(inv[0][0],-2);approx(inv[0][1],1);
 assert.equal(Modules.matrixOperation([[1,2],[2,4]],null,"rank")[0][0],1);
 assert.throws(()=>Modules.matrixOperation(a,[[1,2,3]],"multiply"),/columns/i);
 assert.throws(()=>Modules.matrixOperation([[1,2],[2,4]],null,"inverse"),/singular/i);
});

test("vector arithmetic supports magnitude, dot, cross and normalisation",()=>{
 assert.deepEqual(Modules.vectorOperation([1,2,3],[4,5,6],"add").value,[5,7,9]);
 assert.equal(Modules.vectorOperation([1,2,3],[4,5,6],"dot").value,32);
 assert.deepEqual(Modules.vectorOperation([1,0,0],[0,1,0],"cross").value,[0,0,1]);
 approx(Modules.vectorOperation([3,4],[0,0],"magnitude").value,5);
 assert.throws(()=>Modules.vectorOperation([0,0,0],[],"normalise"),/zero vector/i);
});

test("programmer operations retain exact 64-bit values and bound shift counts",()=>{
 const allOnes=Modules.programmer("FFFFFFFFFFFFFFFF","0",16,64,"value");
 assert.equal(allOnes.decimal,"18446744073709551615");
 assert.equal(Modules.programmer("0","0",10,8,"not").decimal,"255");
 assert.equal(Modules.programmer("1","999999999999999999",10,64,"left").decimal,"0");
 assert.equal(Modules.programmer("42","15",10,8,"and").decimal,"10");
 assert.equal(Modules.programmer("FF","",16,8,"value").decimal,"255");
 const xor=Modules.programmer("0","1",10,8,"xor");
 assert.equal(xor.decimal,"1");
 assert.equal(xor.binary,"0b1");
 assert.equal(xor.bitPattern,"00000001");
 assert.equal(Modules.programmer("0","1",10,64,"xor").binary,"0b1");
 assert.equal(Modules.programmer("0","0",10,8,"not").binary,"0b11111111");
 assert.throws(()=>Modules.programmer("1","-1",10,8,"left"),/negative/i);
});

test("advanced numerical calculus and fraction conversion",()=>{
 approx(Modules.advanced("x^2","differentiate",{x:3,step:1e-5}).value,6,1e-7);
 approx(Modules.advanced("x^2","integrate",{a:0,b:3,steps:1000}).value,9,1e-9);
 assert.equal(Modules.advanced("n","sum",{start:1,end:5}).value,15);
 assert.equal(Modules.advanced("n","product",{start:1,end:5}).value,120);
 assert.equal(Modules.advanced("","fraction",{value:.75,maxDenominator:1000}).proper,"3/4");
});

test("application scripts parse, have a restrictive CSP and avoid dynamic code execution",()=>{
 assert.doesNotThrow(()=>new vm.Script(app));assert.doesNotThrow(()=>new vm.Script(assistant));assert.doesNotThrow(()=>new vm.Script(sw));
 assert.doesNotMatch(app,/\beval\s*\(|\bnew\s+Function\s*\(/);
 assert.doesNotMatch(fs.readFileSync(path.join(root,"engine.js"),"utf8"),/\beval\s*\(|\bnew\s+Function\s*\(/);
 assert.match(html,/Content-Security-Policy/);
 assert.ok(html.includes("script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net"));
 assert.ok(html.includes("style-src 'self' https://fonts.googleapis.com"));
 assert.ok(html.includes("connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com https://voidphantoms-portfolio-ai.camelgoga451.workers.dev"));
 assert.ok(html.includes('id="vp-ai-shell"'));
 assert.ok(html.includes('href="./assistant.css?v=1"'));
 assert.ok(html.includes('src="./assistant.js?v=1"'));
 assert.ok(assistant.includes('"/health"')&&assistant.includes('"/chat"'));
 assert.equal(assistant,fs.readFileSync(path.join(root,"..","..","assistant.js"),"utf8"));
 assert.equal(assistantCss,fs.readFileSync(path.join(root,"..","..","assistant.css"),"utf8"));
 assert.match(html,/0 XOR 1 = 1/);
 assert.doesNotMatch(html,/unsafe-eval/);
 assert.match(app,/navigator\.serviceWorker\.register/);
 assert.match(html,/inputmode="none"/);assert.match(html,/id="backspace-entry"/);
 assert.match(html,/id="statistics-entry-table"/);assert.match(html,/id="probability-run"/);
 assert.match(sw,/CACHE_NAME=CACHE_PREFIX\+"v12"/);assert.match(sw,/await fetch\(request\)/);
 assert.ok(sw.includes("./assistant.css?v=1"));assert.ok(sw.includes("./assistant.js?v=1"));
 assert.match(html,/id="cosmic-background"/);assert.match(html,/id="argument-separator"/);
 assert.match(html,/data-insert="npr\(" data-args="2"/);
 assert.match(app,/function insertFunction\(button\)/);assert.match(app,/function insertArgumentSeparator\(\)/);
 assert.equal(manifest.scope,"./");assert.equal(manifest.display,"standalone");
});

test("all literal DOM ids referenced by the application exist",()=>{
 const ids=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
 const references=new Set([...app.matchAll(/\$\("([^"]+)"\)/g)].map(m=>m[1]));
 const missing=[...references].filter(id=>!ids.has(id));assert.deepEqual(missing,[]);
});

test("offline cache includes local calculator modules and the optional shared portfolio renderer",()=>{
 for(const file of ["calculator.css?v=7","assistant.css?v=1","assistant.js?v=1","engine.js?v=4","modules.js?v=4","app.js?v=7","cosmic-background-loader.js","manifest.webmanifest","./portfolio-styles.css","./portfolio-prime.css","./portfolio-cosmic-bg.js","./portfolio-cosmic-bg.css","./portfolio-motion.css","./portfolio-brand-identity.css","./calculator-logo.svg"])assert.ok(sw.includes(file));
 assert.match(sw,/THREE_URL=/);assert.match(sw,/cache\.put\(THREE_URL/);
 assert.ok(html.includes('href="./portfolio-styles.css"'));
 assert.ok(html.includes('href="./portfolio-prime.css"'));
 assert.ok(html.includes('href="./portfolio-cosmic-bg.css"'));
 assert.ok(html.includes('href="./portfolio-motion.css"'));
 assert.ok(html.includes('href="./portfolio-brand-identity.css"'));
 assert.ok(html.includes('src="./calculator-logo.svg"'));
 assert.ok(html.includes('import("./portfolio-cosmic-bg.js")')||fs.readFileSync(path.join(root,"cosmic-background-loader.js"),"utf8").includes('import("./portfolio-cosmic-bg.js")'));
 assert.ok(html.includes("https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.js"));
 assert.match(html,/fonts\.googleapis\.com/);
 const engine=fs.readFileSync(path.join(root,"engine.js"),"utf8");
 assert.doesNotMatch(engine,/fetch\s*\(|XMLHttpRequest|https?:\/\//);
});


test("multi-argument functions tokenize commas and preserve argument order",()=>{
 approx(Engine.evaluate("log(1000,10)"),3);
 approx(Engine.evaluate("atan2(1,1)"),45);
 assert.equal(Engine.evaluate("npr(5,2)"),20);
 assert.equal(Engine.evaluate("ncr(5,2)"),10);
 assert.equal(Engine.evaluate("min(2,1,3)"),1);
 assert.equal(Engine.evaluate("max(2,1,3)"),3);
 assert.equal(Engine.evaluate("mean(2,4,6)"),4);
});

test("malformed decimal literals are rejected rather than interpreted as multiplication",()=>{
 assert.throws(()=>Engine.evaluate("2..4"),/one decimal point/i);
 assert.throws(()=>Engine.evaluate("1.2.3"),/one decimal point/i);
 assert.throws(()=>Engine.evaluate("1e3.4"),/one decimal point/i);
 assert.throws(()=>Engine.evaluate("gcd(9007199254740992,2)"),/safe integer/i);
});

test("matrix routines use scale-relative tolerances and solve systems without inversion",()=>{
 const tiny=[[1e-20]];
 approx(Modules.matrixOperation(tiny,null,"determinant")[0][0],1e-20,1e-32);
 approx(Modules.matrixOperation(tiny,null,"inverse")[0][0],1e20,1e8);
 const solved=Modules.matrixOperation([[3,2],[1,2]],null,"solve",[5,5]);
 approx(solved[0][0],0);approx(solved[1][0],2.5);
 assert.throws(()=>Modules.matrixOperation([[1,2],[2,4]],null,"solve",[3,6]),/no unique solution/i);
});

test("complex zero square root is valid and zero has no defined argument",()=>{
 const squareRoot=Modules.complexOperation(0,0,0,0,"sqrt");
 assert.equal(squareRoot.value.re,0);
 assert.equal(squareRoot.value.im,0);
 assert.equal(squareRoot.argument,null);
 assert.throws(()=>Modules.complexOperation(0,0,0,0,"argument","DEG"),/argument of zero is undefined/i);
});

test("programmer shifts use the full shift count instead of masking it to the word size",()=>{
 assert.equal(Modules.programmer("1","256",10,8,"left").decimal,"0");
 assert.equal(Modules.programmer("255","256",10,8,"right").decimal,"0");
 assert.equal(Modules.programmer("1","8",10,8,"left").decimal,"0");
 assert.equal(Modules.programmer("1","7",10,8,"left").decimal,"128");
});

test("statistics use stable online variance and regression accumulators",()=>{
 const s=Modules.statistics("10000000000000000 10000000000000002 10000000000000004");
 approx(s.mean,10000000000000002,2);
 approx(s.populationVariance,8/3,1e-9);
 const offset=1e12;
 const rows=[0,1,2,3].map(x=>(offset+x)+","+(2*(offset+x)+3)).join("\n");
 const r=Modules.regression(rows);
 approx(r.slope,2,1e-5);
});

test("app runtime handlers are defined before they are registered",()=>{
 for(const name of ["renderStatisticsTable","readStatisticsTable","runStatistics","runProbability","runRegression","runComplex","runMatrix","runVector","runProgrammer","runAdvanced","solveEquation"])
  assert.match(app,new RegExp("function\\s+"+name+"\\s*\\("),"Missing application handler: "+name);
 assert.match(app,/let statisticValues=/);
 assert.ok(app.includes("renderStatisticsTable();"),"Statistics table is not rendered during startup.");
});

test("small-scale linear and quadratic equations retain valid coefficients",()=>{
 const linear=Modules.equation("1e-20*x + 1e-20 = 0",{});
 assert.equal(linear.type,"linear");approx(linear.solutions[0],-1);
 const repeated=Modules.equation("1e-20*x^2 - 2e-20*x + 1e-20 = 0",{});
 assert.equal(repeated.solutions.length,1);approx(repeated.solutions[0],1);
 const close=Modules.equation("x^2 - 2x + 0.999999999 = 0",{});
 assert.equal(close.solutions.length,2);
});

test("programmer prefixes must match the selected input base",()=>{
 assert.equal(Modules.programmer("0xFF","0",16,16,"value").decimal,"255");
 assert.equal(Modules.programmer("0b1111","0",2,8,"value").decimal,"15");
 assert.throws(()=>Modules.programmer("0xFF","0",10,16,"value"),/prefix does not match/i);
 assert.throws(()=>Modules.programmer("0o77","0",16,16,"value"),/prefix does not match/i);
});

test("matrix and regression parsers reject empty cells",()=>{
 assert.throws(()=>Modules.parseMatrix("1,,2\n3,4,5"),/blank/i);
 assert.throws(()=>Modules.regression("1,,2\n3,4"),/valid x,y pairs/i);
});

test("complex argument operation returns its selected angle unit",()=>{
 const result=Modules.complexOperation(1,1,0,0,"argument","DEG");
 approx(result.value.re,45);
 const radians=Modules.complexOperation(1,1,0,0,"argument","RAD");
 approx(radians.value.re,Math.PI/4);
});

test("summation rejects unsafe integer bounds and numerical integration rejects invalid intervals",()=>{
 assert.throws(()=>Modules.advanced("n","sum",{start:Number.MAX_SAFE_INTEGER+1,end:Number.MAX_SAFE_INTEGER+2}),/safe integer/i);
 assert.throws(()=>Modules.advanced("x","integrate",{a:0,b:1,steps:1}),/intervals/i);
 assert.throws(()=>Modules.advanced("x","integrate",{a:-1e308,b:1e308,steps:100}),/finite span/i);
});

test("local persistence loading is bounded and validates setting values",()=>{
 assert.match(app,/loadedHistory= safeRead|loadedHistory=safeRead/);
 assert.match(app,/item\.expression\.length<=1000/);
 assert.match(app,/loadedSettings&&\["dark","light"\]/);
 assert.match(app,/file\.size>2\*1024\*1024/);
});

test("root solvers preserve sign at tiny function scales and do not false-converge",()=>{
 const tinyBisection=Engine.bisect(x=>1e-200*(x-1),0,2,1e-10,100);
 approx(tinyBisection.root,1,1e-8);
 const tinyNewton=Engine.newton(x=>1e-20*(x-1),0,1e-10,30);
 approx(tinyNewton.root,1,1e-8);
 assert.throws(()=>Engine.newton(x=>x*x+1,0,1e-8,5),/derivative/i);
});
test("vector mode uses the strict component parser",()=>{
 assert.ok(app.includes("function parseNumericVector(text,label)"));
 assert.ok(app.includes('parseNumericVector($("vector-a").value,"Vector A")'));
});

