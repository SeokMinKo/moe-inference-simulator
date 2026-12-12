'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Lab=require('../diagnosis.js');
const mobile={...Lab.defaults,mode:'e2e',system:'edge',...Lab.systems.edge,depth:0,prompt:4096};
const check=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,[a,b].join(' vs '));
test('active memory label, minimum capacity, and separate batch populations',()=>{
 const v={...mobile,memory:24,batch:8}, r=Lab.diagnose(v);
 assert.match(Lab.systemName(v),/24 GB/);
 assert.equal(r.decode.tps.toFixed(2),'29.35');
 assert.equal((r.decode.tps/v.batch).toFixed(2),'3.67');
 assert.equal(r.endTPS.toFixed(2),'22.08');
 const m=Lab.diagnose({...mobile,model:'m4'});
 assert.equal(Math.ceil(m.minimum),22);
 assert.equal(Lab.diagnose({...mobile,model:'m4',memory:21}).feasible,false);
 assert.equal(Lab.diagnose({...mobile,model:'m4',memory:22}).feasible,true);
});
test('custom routed bank and predictor, repick burst, conservation and bounds',()=>{
 const v={...mobile,memory:16,model:'custom',repick:32,predictor:300,output:34};
 const r=Lab.diagnose(v);
 check(r.weights,15.15);check(r.bank,14);check(r.trunk,1.15);
 assert.equal(r.itl.count,33);
 assert.ok(r.itl.samples[0]>r.itl.samples[1]&&r.itl.samples[32]>r.itl.samples[31]);
 check(r.elapsed,r.ttft+r.itl.samples.reduce((a,b)=>a+b,0)/1000);
 check(r.ssdGB,r.startupGB+r.prefill.ioGB+r.decode.ioGB*33);
 assert.throws(()=>Lab.diagnose({...v,topK:129}));
});
test('I/O split, latency, overlap and prefetch respect physical limits',()=>{
 const raw=Lab.diagnose(mobile).decode, small=Lab.diagnose({...mobile,readKB:4}).decode;
 assert.ok(small.requests>raw.requests);check(small.ioGB,raw.ioGB);
 assert.ok(small.ioMs>raw.ioMs);
 const overlapped=Lab.diagnose({...mobile,overlap:100}).decode;
 check(overlapped.seconds,Math.max(raw.ioMs/1000,raw.traffic/mobile.bw,raw.work/(1000*mobile.peak)));
 assert.ok(Lab.diagnose({...mobile,randomBW:1}).decode.tps<raw.tps);
 assert.ok(Lab.diagnose({...mobile,hitPct:95}).decode.ioGB<raw.ioGB);
});
test('Colibri accepts empty prior KV for a nonempty prompt only',()=>{
 const fs=require('fs');
 const text=fs.readFileSync('serving/config.js','utf8');
 assert.match(text,/integer\('context', c.context, c.mode === 'colibri' && c.prompt > 0 \? 0 : 1/);
 assert.match(fs.readFileSync('serving/tests-init.js','utf8'),/params.has\('conc'\)/);
 assert.match(fs.readFileSync('serving/index.html','utf8'),/id="finishTrace"/);
});
const X=require('../experiments.js');
test('goal grid uses per request speed and TTFT, skips OOM and returns a reproducible minimum',()=>{
 const grid={mode:'goal',memory:'32,24,16,1',peak:'45',ssdBW:'6,5',speed:15,first:2};
 const result=X.plan(mobile,grid);
 assert.equal(result.rows.length,8);
 assert.equal(result.best.v.memory,24);
 assert.equal(result.best.v.ssdBW,5);
 check(result.best.per,Lab.diagnose({...mobile,memory:24}).decode.tps);
 assert.equal(X.plan({...mobile,batch:8},{...grid,first:100,speed:10000}).best,undefined);
 assert.throws(()=>X.plan(mobile,{...grid,memory:'-1'}));
 assert.equal(X.plan(mobile,{mode:'axis',axis:'memory',memory:'16,24,32'}).rows.length,3);
});
test('seeded event stress does not pollute analytics and only affects storage reads',()=>{
 const r=Lab.diagnose(mobile),v={...mobile,shockPct:100,shockMs:20};
 const z=X.events(v,r);check(z.itl.p99,r.itl.p99+20);assert.equal(z.stallCount,127);
 assert.equal(X.events(v,Lab.diagnose({...v,memory:64})).stallCount,0);
 assert.deepEqual(X.events(mobile,r),X.events(mobile,r));
});
test('handoff keeps zero context, actual capacity, concurrency, and uses only uncached tokens',()=>{
 const v={...mobile,memory:24,batch:8},a=X.serving(v,Lab.diagnose(v));
 assert.deepEqual([a.host,a.prompt,a.context,a.conc],[24,4096,0,8]);
 const p={...v,cacheMode:'prefix'},b=X.serving(p,Lab.diagnose(p));
 assert.deepEqual([b.prompt,b.context],[1024,3072]);
 assert.ok(X.csv([{...X.point(v),name:'=1'}]).includes("'=1"));
});
test('IFP reserves PLE before sizing cache and preserves output and warm resident hits',()=>{
 const {simulateMoE}=require('../model.js');
 const {LAB_DEFAULTS}=require('../config.js');
 for(const memory of [24,128]){
   const v={...mobile,memory},r=Lab.diagnose(v);
   const cfg=X.batch(v,r);
   const sim=simulateMoE({...LAB_DEFAULTS,...cfg});
   assert.ok(sim.feasible,sim.issues.join(' '));
   check(sim.resident,Math.min(memory,r.total));
   assert.equal(sim.output,128);
   if(memory===128){check(sim.missGB,0);check(sim.initialGB,0);}
 }
});
