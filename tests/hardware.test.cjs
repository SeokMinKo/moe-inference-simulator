'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const Lab=require('../diagnosis.js'), X=require('../experiments.js'), Bench=require('../benchmarks.js');
const H=require('../hardware.js');
const base={...Lab.defaults,mode:'e2e',prompt:4096,depth:0};
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8*Math.max(1,Math.abs(y)),x+' vs '+y);
test('Roofline standalone and dashboard share the complete accelerator and tier catalog',()=>{
 const html=fs.readFileSync('roofline-lab/index.html','utf8');
 assert.ok(html.includes(fs.readFileSync('hardware.js','utf8').trim()));
 assert.equal(Object.keys(H.COMPUTE).length,28);
 assert.equal(Object.keys(H.MEM).length,28);
 for(const [system,a] of Object.entries(H.COMPUTE)){
   if(!a.peak)continue;
   const v=H.configure(base,{system});
   assert.equal(v.peak,a.peak);
   assert.ok(Lab.diagnose(v).decode.tps>0);
   assert.ok(Lab.sweep(v).length>=3);
   assert.equal(Bench.predict({...v,mode:'benchmark',prompt:2048}).decode.calibrated,system==='halo');
 }
 const manual=H.configure(base,{system:'jalapeno'});
 assert.throws(()=>Lab.diagnose(manual));
 assert.ok(Lab.diagnose({...manual,peak:32}).decode.tps);
 assert.throws(()=>Lab.diagnose({...base,ram:'ufs5'}));
 assert.throws(()=>Lab.diagnose({...base,offload:'hbm'}));
});
test('matched GPU defaults, independent RAM and offload preserve capacity',()=>{
 const gpu=H.configure(base,{system:'h200'});
 assert.deepEqual([gpu.memory,gpu.bw,gpu.peak,gpu.ram],[141,4800,989.5,'hbm']);
 const b=H.configure(base,{system:'b200'});
 assert.deepEqual([b.memory,b.bw,b.peak],[180,8000,2250]);
 for(const [id,t] of Object.entries(H.MEM)){
   const v=H.configure(gpu,t.family==='dram'?{ram:id}:{offload:id});
   if(t.family==='dram')assert.deepEqual([v.memory,v.bw,v.peak],[t.capacity,t.bw,989.5]);
   else assert.deepEqual([v.memory,v.bw,v.ssdBW],[141,4800,t.bw]);
   assert.ok(Lab.diagnose(v).feasible);
 }
 const x=H.configure(base,{system:'qualcomm80',ram:'lp66',offload:'ufs5',memory:16});
 assert.deepEqual([x.bw,x.memory,X.device(x)],[170.7,16,'UFS']);
 assert.ok(Lab.diagnose(x).decode.ioGB>0);
 assert.equal(X.device(H.configure(x,{offload:'hbf1'})),'HBF');
 assert.equal(H.configure(x,{offload:'pcie5'}).ssdBW,63);
});
test('efficiency is applied once across request, scheduler, flow and handoffs',()=>{
 const v=H.configure(base,{system:'qualcomm80',ram:'lp5x6',offload:'ufs5',bwEff:70,computeEff:35,clients:1});
 const ref={...v,bwEff:100,computeEff:100,bw:71.68,peak:28};
 const a=Lab.diagnose(v),b=Lab.diagnose(ref);
 near(a.elapsed,b.elapsed);near(a.ttft,b.ttft);
 near(Lab.schedule(v).elapsed,b.elapsed);
 near(Lab.flow(v,a,'decode').dram.time,b.decode.traffic/71.68);
 near(Lab.flow(v,a,'prefill').compute.time,b.prefill.work/28000);
 near(X.batch(v,a).dramBW,71.68);near(X.batch(v,a).decodeTops,28);
 near(X.serving(v,a).dramBW,71.68);
 const roof=H.roof(v);
 assert.deepEqual([roof.memory,roof.compute,roof.baseline,roof.bwEff,roof.computeEff],['lp5x6','qualcomm80','ufs5',70,35]);
 assert.ok(!Bench.predict({...Lab.defaults,bwEff:80}).decode.calibrated);
 assert.ok(!Bench.predict({...Lab.defaults,ram:'lp5x6'}).decode.calibrated);
 assert.equal(Bench.predict(Lab.defaults).decode.calibrated,true);
 assert.throws(()=>Lab.diagnose({...v,bwEff:0}));
 assert.throws(()=>Lab.diagnose({...v,computeEff:101}));
});
test('Roofline imports only the selected tier and retains user adjustments',()=>{
 const v=H.configure(base,{system:'qualcomm80',ram:'lp5x6',memory:24,bwEff:70,computeEff:35});
 const r=H.roof(v);
 assert.deepEqual({...v,...H.fromRoof(r,v)},v);
 const flash=H.fromRoof({...r,memory:'ufs5'},v);
 assert.equal(flash.memory,undefined);
 near(flash.ssdBW,7.56);
 assert.equal(H.fromRoof({...r,compute:'jalapeno'},v),null);
 assert.deepEqual({...base,...H.fromRoof({memory:'lp5x6',...H.roof(base)},base)},base);
});
