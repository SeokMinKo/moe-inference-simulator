'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const L=require('../diagnosis.js'), X=require('../experiments.js');
const base={...L.defaults,mode:'e2e',system:'edge',...L.systems.edge,depth:0,prompt:4096};
const custom={...base,model:'custom'};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' vs '+b);
test('80% overlap exposes only 4.52 ms and all views identify DRAM',()=>{
 const v={...base,memory:24,ssdBW:4,overlap:80},r=L.diagnose(v),f=L.flow(v,r,'decode');
 assert.equal(L.sweep(v)[0].bound,'DRAM');assert.equal(X.point(v).bound,'DRAM');
 close(f.ssd.time,r.decode.ioMs/1000);close(f.ssd.exposedSec,.2*f.ssd.time);close(f.ssd.exposedSec+f.dram.time,f.seconds);
 assert.equal(r.decode.tps.toFixed(2),'23.82');
 const a=X.sensitivity(v);assert.ok(a.find(x=>x.key==='bw').gain>a.find(x=>x.key==='ssdBW').gain);
});
test('budgeted scheduling honors windows and predictor for each request',()=>{
 for(const repick of [1,32,128]){
  const v={...custom,clients:1,repick},r=L.diagnose(v),s=L.schedule(v);
  assert.equal(s.completed,1);close(s.elapsed,r.elapsed);close(s.ssdGB,r.ssdGB);
  assert.equal(s.refreshes,Math.ceil(127/repick));
  const b=L.schedule({...v,clients:4,batch:3,budget:128,prompt:193,output:35});
  assert.equal(b.refreshes,4*Math.ceil(34/repick));assert.equal(b.generated,140);
 }
});
test('four refresh bursts conserve bytes, identify tail population and QD',()=>{
 const r=L.diagnose(custom),b=X.bursts(custom,r);
 assert.equal(b.count,4);close(b.mb,122.551);close(b.mb*4,r.decode.ioGB*127000);
 assert.equal(b.refresh.count,4);assert.equal(b.normal.count,123);
 assert.ok(b.peak[1]<=5.00001&&b.peak[1]>=b.peak[100]&&b.qd<=16);
 const z=X.point({...custom,repick:128});assert.ok(z.max>z.p99+20);assert.equal(z.count,1);
});
test('same-engine transfer and alternative policy cost are explicit',()=>{
 const h=X.bridge(custom);close(h.ttft,L.diagnose(custom).ttft);close(h.cache,12.039184);
 assert.equal(h.altCache.toFixed(2),'5.04');assert.ok(h.count===4);
 assert.ok(X.bridge(base).blocked);assert.equal(X.bridge(base).fixed.toFixed(1),'19.7');
 assert.ok(!X.bridge({...base,memory:32}).blocked);
});
test('fio block size and depth select measured BW without counting latency twice',()=>{
 const I=require('../io-profile.js');
 const job=(bs,qd,bw)=>({'job options':{bs,iodepth:qd,rw:'randread'},read:{bw_bytes:bw,clat_ns:{percentile:{'99.000000':45000}}}});
 const curve=I.parse([{jobs:[job('4k',1,1e8),job('4k',16,1e9),job('128k',16,2e9)]}]);
 assert.equal(I.closest(curve,4096,16).bw,1);assert.equal(I.closest(curve,4096,1).p99,45);
 const d=L.diagnose({...base,readKB:4.096,curve:JSON.stringify(curve)}).decode;
 close(d.ioMs,d.ioGB*1000);
 assert.throws(()=>I.parse([{jobs:[{}]}]));
});
test('goal inversion, archived results, stress repeats and single output boundaries',()=>{
 const r=L.diagnose(custom);const e=X.repeats(custom,r,12);assert.equal(e.runs,12);
 assert.deepEqual(X.repeats(custom,r,12),e);
 const z=X.inverse({...base,memory:24},{speed:15,first:2});
 assert.ok(z.floors.find(t=>t.key==='ssdBW').value<=5);
 assert.equal(X.point({...base,output:1}).p99,null);
 assert.equal(X.point({...base,memory:1}).per,null);
 const p=X.point({...custom,watts:6});close(p.energy,6*r.elapsed);
 assert.ok(X.csv([p]).includes('peak_1ms_GB_s'));
});
test('planning preserves the 20 tok/s case and distinguishes a requested hit rate from full residency',()=>{
 const p=X.plan(base,{mode:'goal',memory:'24,32',ssdBW:'4,5,6',peak:'15,30,45,60,90',speed:20,first:1.5});
 assert.equal(p.rows.filter(x=>x.pass).length,12);
 assert.equal(p.best.per.toFixed(2),'26.63'); assert.equal(p.best.ttft.toFixed(3),'1.256');
 assert.ok(p.advice.changes.some(x=>x.name==='UFS 5.0'));
 const resident=X.inverse({...custom,system:'halo',memory:128},{speed:15,first:3});
 assert.equal(resident.floors.find(x=>x.key==='hitPct').na,true);
 assert.ok(resident.changes.some(x=>x.name==='Client PCIe 5'));
 assert.ok(resident.changes.every(x=>!x.name.includes('UFS')));
});
test('measured service does not imply a per-wave latency bound',()=>{
 const a=X.inverse({...custom,curve:'[{"bytes":4096,"qd":1,"bw":3}]'},{speed:15,first:3});
 assert.equal(a.floors.find(x=>x.key==='lat').na,true);
});
