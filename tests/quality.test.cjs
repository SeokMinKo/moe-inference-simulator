'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const I = require('../io-profile');
const L = require('../diagnosis');
const cfg = changes => ({...L.defaults,mode:'e2e',depth:0,prompt:4096,...changes});
const near = (a,b) => assert.ok(Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b)),a+' vs '+b);

test('B2 fio prefix rules and failed samples also apply to grouped jobs and restored curves',()=>{
  function parse(kb_base,bs,more={}) {
    return I.parse([{'global options':{kb_base,numjobs:'2',group_reporting:'1',iodepth:'8'},
      jobs:[{'job options':{bs},read:{bw:1024,clat_us:{percentile:{99:7}}},...more}]}])[0];
  }
  for(const [base,bs,expected] of [[1024,'1mi',1e6],[1000,'1m',1e6],[1024,'1M',1048576],[1000,'1MiB',1048576]]) {
    const p=parse(String(base),bs);
    assert.deepEqual([p.bytes,p.qd,p.p99],[expected,16,7]);
    near(p.bw,1048576/1e9);
    assert.throws(()=>I.decode(JSON.stringify([p,p])));
  }
  assert.throws(()=>parse(1024,'4k',{error:1}));
  assert.throws(()=>parse(1024,'4k',{read:{total_ios:0,bw:10}}));
  assert.throws(()=>parse(512,'4k'));
});

test('B3 cold, unequal prefill chunks and periodic decode preserve measured and assumed bytes',()=>{
  for (const model of ['qwen','custom']) for (const output of [1,34,128]) {
    const v=cfg({memory:14,model,prompt:513,budget:128,output,cacheMode:'cold',
      curve:JSON.stringify([{bytes:4096,qd:16,bw:2}])});
    const r=L.diagnose(v);
    assert.ok(r.ioCoverage);
    const rows=Object.values(r.ioCoverage);
    near(rows.reduce((s,p)=>s+p.assumedGB+p.measuredGB,0),r.ssdGB);
    near(r.ioCoverage.startup.assumedGB,r.startupGB);
    if(model==='qwen'){
      near(r.ioCoverage.prefill.measuredGB,513*16*4096/1e9);
      near(r.ioCoverage.decode.measuredGB,(output-1)*16*4096/1e9);
    }
    if(output===1) assert.deepEqual(r.ioCoverage.decode,{assumedGB:0,measuredGB:0});
  }
  assert.equal(L.diagnose(cfg({memory:1})).ioCoverage,null);
});

test('A4 causal QK and AV count only fresh queries, including prefix and mixed iterations',()=>{
  const v=cfg({model:'custom',attnWidth:2048,attnLayers:24,cacheMode:'prefix',prefixPct:75,
    prompt:516,output:6,batch:3,clients:7,budget:64,memory:128});
  // Fresh queries occupy 1-based positions 388..516, then five decode positions.
  const gop=(first,last)=>4*2048*24*(last-first+1)*(first+last)/2/1e9;
  const fixed=L.diagnose(v), stream=L.schedule(v);
  near(fixed.prefill.attentionGop,3*gop(388,516));
  near(fixed.decode.attentionGop,3*gop(517,521)/5);
  assert.ok(stream.mixedSteps>0);
  near(stream.attentionGop,7*gop(388,521));
  near(L.diagnose({...v,budget:2048}).prefill.work,fixed.prefill.work);
  near(L.diagnose({...v,mode:'benchmark',depth:5}).decode.attentionGop,3*gop(6,11)/6);
  near(L.diagnose({...v,model:'qwen'}).prefill.attentionGop,0);
  near(L.diagnose({...v,output:1}).decode.attentionGop,0);
  for(const patch of [{attnWidth:-1},{attnWidth:0.5},{attnLayers:0}])
    assert.throws(()=>L.diagnose({...v,...patch}),RangeError);
});

test('C3 same eight points expose physical bound error separately from interpolation',()=>{
  const B=require('../benchmarks');
  for(const row of B.report()){
    near(row.rawError,100*Math.abs(row.raw-row.actual)/row.actual);
    near(row.error,100*Math.abs(row.tps-row.actual)/row.actual);
  }
});

test('C3 December 24 HTTP profile interpolates only inside measured depths and keeps standalone runs intact',()=>{
  const B=require('../benchmarks');
  const http={...L.defaults,engine:'gufo-http',bits:8};
  const expected=1/((6/7)/49.04+(1/7)/49.51);
  assert.equal(B.source.includes('112e3e87e620f0131d31c6538cbf8b550e067e46'),true);
  near(B.predict(http).decode.tps,expected);
  near(B.predict({...http,depth:4096,bits:4}).prefill.tps,3471.40);
  near(B.predict({...http,depth:32768}).decode.tps,49.51);
  for (const patch of [{depth:4095},{depth:32769},{mode:'e2e'},{system:'spark'},{batch:2}])
    assert.equal(B.predict({...http,...patch}).decode.calibrated,false);
  const rows=B.httpReport();
  assert.equal(rows.length,12);
  assert.deepEqual([...new Set(rows.map(r=>r.depth))].sort((a,b)=>a-b),[8192,12288,16384]);
  const row=rows.find(r=>r.depth===8192 && r.bits===8 && r.phase==='decode');
  near(row.actual,49.96);
  near(row.error,Math.abs(expected/49.96-1)*100);
  near(row.oldError,100*Math.abs(B.predict({...L.defaults,bits:8}).decode.tps/49.96-1));
  assert.equal(B.report().length,8);
});

test('C2 E2E measurement comparison fixes identity, uses each measured value as divisor and never fits',()=>{
  const M=require('../measurements');
  const v=cfg({batch:4}), build='fixture';
  const before=L.diagnose(v);
  const file=M.template(v,build);
  assert.deepEqual(file.runs,[{id:1,ttft_ms:null,tpot_ms:null}]);
  const data=JSON.parse(JSON.stringify(file));
  data.metadata={engine:'example-v1',backend:'fixture',device:'fixture',model:'example-q4'};
  const a=before.ttft*1000, b=before.decode.seconds*1000;
  data.runs=[{id:1,ttft_ms:2*a,tpot_ms:b/2},{id:2,ttft_ms:a/2,tpot_ms:b}];
  const report=M.evaluate(v,build,data);
  near(report.ttft.mape,75);
  near(report.ttft.bias,25);
  near(report.tpot.mape,50);
  near(report.tpot.bias,50);
  near(report.tpot.predicted,b);
  assert.deepEqual(L.diagnose(v),before);
  for (const patch of [{metadata:{}},{build:'other'},{version:'other'},{schema:'other'},
    {inputs:{...v,qd:v.qd+1}},{inputs:{...v,unknown:2}},{runs:[]},{runs:[data.runs[0],data.runs[0]]},
    {runs:[{id:1,ttft_ms:1,tpot_ms:0}]},{runs:[{id:1,ttft_ms:'1',tpot_ms:2}]}])
    assert.throws(()=>M.evaluate(v,build,{...data,...patch}));
  for(const patch of [{mode:'benchmark'},{memory:1},{output:1}])
    assert.throws(()=>M.template({...v,...patch},build));
});
