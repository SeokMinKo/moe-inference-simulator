'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const files=['core','compute','config','memory','colibri','afm','bigmoe-config','bigmoe-cache','bigmoe-edge',
  'serving','serving-device','storage-io','advisor','sweep','device-experience','repro','artifact-v5'];
const s=vm.createContext({console,structuredClone});
for(const file of files)vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file+'.js'),'utf8'),s,{filename:file});
vm.runInContext('installDeviceExperienceModel();installArtifactV5();globalThis.Resource=SharedServingResource',s);
const mem={policy:'swap',backgroundGB:0,osReservedGB:0,minHeadroomGB:0,soft:.4,compress:.5,swap:.9,hard:1,
  compressionEnabled:true,compressionRatio:2,compressionBW:25,swapEnabled:false,swapCapacityGB:0,swapWriteRatio:1,kvTouchFraction:0};
const base={mode:'colibri',prompt:0,output:4,context:3,conc:2,arch:'unified',host:20,vram:0,dramBW:10,pcieBW:24,
  ssdBW:.5,lat:0,seed:260730,mem,cold:false,placement:'manual',layers:1,experts:8,active:8,esize:10,resident:0,kvKB:1e6,
  vcache:0,dcache:0,minDCache:0,expertBacking:'file',pinned:0,page:0,odirect:true,corr:0,qd:8,attn:1,ems:.1,par:4,
  pf:false,recall:.7,precision:.8,budget:0,prefillSpeedup:4};
const requests=[{id:'a',arrivalMs:0},{id:'b',arrivalMs:1}];
const single={...base,conc:1,context:1,kvKB:1,host:128,mem:{...mem,policy:'strict',compressionEnabled:false}};

test('M11 discrete resident traffic, direct cache, grouped swap-in and popularity',()=>{
  const gpu=s.simulateColibri({...single,arch:'discrete',vram:2,resident:9.9,prompt:1});
  const auto={...single,host:30,placement:'auto',experts:1000,esize:100};
  const loss=s.applyColibriPlacement(auto).dcache-s.applyColibriPlacement({...auto,page:20}).dcache;
  const swap=s.simulateColibri({...single,host:5,expertBacking:'anonymous',dcache:.083,
    mem:{...mem,swapEnabled:true,swapCapacityGB:2,swap:.76,compressionEnabled:false}});
  const t=swap.tokens[0];
  const top=s.causalPrefetchCandidates({...single,active:2,pf:true,budget:100,precision:1,prefetchPolicy:'popularity'},[],()=>0,e=>e>=3);
  console.log('M11',gpu.tokens[0].pcieGB,gpu.prefillBreakdown.transferGB,loss,t.swapQueueMs,t.swapServiceMs,top);
  assert.ok(gpu.tokens[0].pcieGB>=9.9 && gpu.prefillBreakdown.transferGB>=9.9);
  assert.equal(loss,0);
  assert.equal(s.applyColibriPlacement({...auto,page:20}).page,0);
  assert.ok(t.swapInGB>.08 && t.swapQueueMs<=t.swapServiceMs+1e-8);
  assert.deepEqual(Array.from(top),[3,4]);
});
test('M12 parallel waits include both dependencies and runtime is independent of layer imbalance',()=>{
  const profile={execution:'parallel',overlapEfficiency:1};
  const work=s.deviceServingTokenWork({computeBreakdown:{cpuExpertMs:100,gpuExpertMs:100,
    exposedExpertMs:180,runtimeMs:3.9,attentionMs:0,exposedComputeMs:183.9}},profile);
  const cpuCompute=new s.Resource('cpu'),gpuCompute=new s.Resource('gpu');
  cpuCompute.reserveMs(50,0);gpuCompute.reserveMs(120,0);
  const job=s.deviceServingReserveExperts({cpuCompute,gpuCompute},work,0,'decode',profile);
  const b=s.simulateColibri(single).tokens[0].computeBreakdown;
  console.log('M12',work.runtimeMs,job.wait,b.runtimeMs,b.exposedExpertMs);
  assert.equal(work.runtimeMs,3.9);
  assert.equal(job.wait,120);
  assert.ok(Math.abs(b.runtimeMs+b.exposedExpertMs+b.attentionMs-b.exposedComputeMs)<1e-9);
});
test('M13 dequant inputs fail closed, including blank controls and subnormals',()=>{
  const cpu={speedScale:1,attentionMs:40,expertMs:20,parallelExperts:2,prefillSpeedup:2};
  const compute={mode:'calibrated',attentionDevice:'gpu',expertDevice:'gpu',cpu,gpu:cpu,
    hybrid:{cpuExpertFraction:.5,execution:'parallel',overlapEfficiency:1}};
  const valid=(dequantMode,cpuDequantBW,gpuDequantBW)=>s.validateDeviceComputeConfig({...single,compute,
    quantization:{payloadMode:'manual',format:'int4',weightBits:4,packing:1,manualExpertMB:10,
      cpuKernelMultiplier:1,gpuKernelMultiplier:1,dequantMode,cpuDequantBW,gpuDequantBW}}).valid;
  const results=[valid('fused',-999,'evil'),valid('separate',1e-308,1),valid('fused',.001,1e6)];
  let html='';
  s.document={getElementById:()=>({value:'',insertAdjacentHTML:(_,text)=>{html=text;}})};
  const empty=s.deviceNumber('input',10);
  vm.runInContext('let lastResult={serving:{resources:{cpuCompute:{utilization:.5}}}};function renderBottleneckAdvisor(){}; deviceInstallRenderExtensions();renderBottleneckAdvisor({})',s);
  delete s.document;
  console.log('M13',results,empty,html.includes('50.0%'));
  assert.deepEqual(results,[false,false,true]);
  assert.ok(Number.isNaN(empty) && html.includes('50.0%'));
});
test('M14 async storage buckets respect service time even across several events',()=>{
  const event={kind:'swap-out-write',gb:14,service:14000,wait:0};
  const rates=s.buildStorageIOBuckets({ttft:210,prefillStorageEvents:[event],
    tokens:[{tpot:210,storageEvents:[event,event]}]},{yMode:'gbps'}).map(b=>b.series.swapOutWrite);
  console.log('M14',rates);
  assert.ok(rates.every(n=>Number.isFinite(n)&&n>=0&&n<=1));
});
test('M15 hard admission, actual KV, output and per-layer command waves',()=>{
  const c=s.bigMoeEdgePreset();
  Object.assign(c,{host:10,context:100,prompt:100,output:2,lat:100});
  Object.assign(c.mem,{soft:.6,compress:.7,swap:.8,hard:.9,minHeadroomGB:0});
  Object.assign(c.model,{layers:8,active:1,denseResidentGB:8.08,kvKB:100});
  Object.assign(c.runtime,{cacheMode:'off',cacheMiB:0,ioThreads:8});
  const a=s.simulateBigMoeEdge(c);
  const b=s.simulateBigMoeEdge({...c,host:20,mem:{...c.mem,minHeadroomGB:1}});
  const large=s.validateBigMoeEdgeConfig({...c,output:2000});
  console.log('M15',a.errorCode,a.requiredHostGB,b.requiredHostGB,b.tokens[0].timing.storageCommandMs,large.valid,b.observed);
  assert.equal(a.errorCode,'HOST_OOM');
  assert.ok(Math.abs(b.requiredHostGB-9.6002)<1e-8);
  assert.equal(b.tokens[0].timing.storageCommandMs,.8);
  assert.equal(large.valid,false);
  assert.ok(Math.abs(b.observed-1000*b.decodeStorageGB/b.tokens.reduce((sum,t)=>sum+t.tpot,0))<1e-9);
});
test('M16 signed residual, model transfer, zero axis and canonical V5 replay',()=>{
  const ap=require('../mobile-ap-roofline');
  const anchor=ap.MOBILE_AP_MEASUREMENTS.find(m=>m.modelId.includes('qwen'));
  const a=ap.predictBackendFromAnchor({anchorId:anchor.id,targetBackend:'cpu',computeScale:1});
  const transfer=ap.predictBackendFromAnchor({anchorId:anchor.id,targetBackend:'gpu'});
  const candidates=s.autoSweepValues(s.sweepDescriptor('lat','Storage',0,1e7),0);
  const artifact=s.createScenarioArtifact(single,s.simulateColibri(single));
  const compact=s.compactReplayResultForUI({cacheState:{d:['x'.repeat(4200000)]},tokens:[]});
  console.log('M16',a.prediction.tps,transfer.calibration.evidence,candidates,artifact.executionIdentity.batchWindowMs,JSON.stringify(compact).length);
  assert.ok(Math.abs(a.prediction.tps-anchor.tps)<1e-10);
  assert.equal(transfer.confidence,'low');
  assert.ok(candidates.includes(0)&&candidates.some(n=>n>0));
  assert.equal(artifact.executionIdentity.batchWindowMs,0);
  assert.ok(!('cacheState' in compact));
  assert.ok(s.parseScenarioArtifactReplay(JSON.stringify(artifact)).replayResult.serving);
});
test('M12 sequential batches use the longest complete expert path',()=>{
  const jobs=[{cpuExpertMs:80,gpuExpertMs:10},{cpuExpertMs:5,gpuExpertMs:70}];
  const config={...single,output:1,conc:2,compute:{mode:'calibrated',attentionDevice:'gpu',
    expertDevice:'hybrid',cpu:{},gpu:{},hybrid:{execution:'sequential',cpuExpertFraction:.5}}};
  const original=s.traceForRequest;
  try {
    // Opposite CPU/GPU skews on two simultaneous requests. No I/O or attention.
    s.traceForRequest=(_,request,i)=>{
      const tpot=jobs[i].cpuExpertMs+jobs[i].gpuExpertMs;
      return {ttft:tpot,tokens:[{tpot,computeBreakdown:{...jobs[i],exposedComputeMs:tpot}}]};
    };
    const r=s.simulateDeviceServing(config,[{id:'a'},{id:'b'}],{batchWindowMs:2},{state:{}});
    assert.equal(r.error,undefined);
    console.log('M12 sequential',r.makespanMs);
    assert.ok(Math.abs(r.makespanMs-(2+90*1.08))<1e-8);
  } finally {s.traceForRequest=original;}
});
function standaloneScenario(){
  const warn={};
  const logs=[];
  const context=vm.createContext({console:{error:(event,details)=>logs.push([event,details])},structuredClone,
    document:{getElementById:()=>warn}});
  for(const file of ['core','config','memory','colibri','afm','serving','advisor','sweep','repro'])
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file+'.js'),'utf8'),context);
  context.lastResult=s.simulateColibri(single);
  return {context,warn,logs};
}

test('Regression: standalone artifact ignores evidence objects and calls canonical callbacks',()=>{
  const {context}=standaloneScenario();
  const result=context.lastResult;
  let canonical;
  const reference=context.createScenarioArtifact(single,result,null,value=>{canonical=value;});
  assert.ok(canonical.serving);
  const artifact=context.createScenarioArtifact(single,result,null,{source:'telemetry'});
  assert.equal(artifact.runId,reference.runId);
});

test('Regression: baseline keeps previous selection and reports partial OOM and invalid results',()=>{
  const {context,warn,logs}=standaloneScenario();
  context.document.getElementById=id=>id==='warn'?warn:null;
  context.selectBaseline();
  const baseline=vm.runInContext('baselineScenario',context);
  assert.ok(baseline.runId);
  const valid=context.lastResult;
  for(const [patch,reason] of [[{state:{oom:true}},/OOM/],[{c:{...single,output:-1}},/Invalid configuration/],[{error:'failed run'},/failed run/]]){
    warn.hidden=true;
    context.lastResult={...valid,...patch};
    assert.doesNotThrow(()=>context.selectBaseline());
    assert.equal(vm.runInContext('baselineScenario',context),baseline);
    assert.equal(warn.hidden,false);
    assert.match(warn.textContent,reason);
    assert.equal(logs.at(-1)[0],'scenario.baseline.failed');
    assert.match(logs.at(-1)[1].reason,reason);
  }
  assert.equal(logs.length,3);
});

test('Regression: baseline on a bare worker error keeps the simulation error in the warning',()=>{
  const {context,warn,logs}=standaloneScenario();
  context.selectBaseline();
  const baseline=vm.runInContext('baselineScenario',context);
  context.lastResult={error:'worker crashed'};
  assert.doesNotThrow(()=>context.selectBaseline());
  assert.equal(vm.runInContext('baselineScenario',context),baseline);
  assert.match(warn.textContent,/worker crashed/);
  assert.doesNotMatch(warn.textContent,/JSON/);
  assert.match(logs.at(-1)[1].reason,/worker crashed/);
});

test('M16 stale sweep and partial OOM surface an export warning',()=>{
  const {context,warn,logs}=standaloneScenario();
  context.activeSweepExecution={status:'completed',baselineConfig:{...single,output:3},baselineMetrics:{},definition:{}};
  context.downloadScenario();
  assert.match(warn.textContent,/baseline/i);
  context.lastResult.oom=true;
  context.downloadScenario();
  assert.match(warn.textContent,/OOM/);
  assert.equal(logs.length,2);
});
test('RES1 staggered compressed serving respects each DRAM ceiling',()=>{
  for(const dramBW of [10,15])for(const ssdBW of [.5,1]){
    const r=s.runSimulationConfig({...base,context:4,dramBW,ssdBW},{},requests);
    assert.equal(r.error,undefined);
    console.log('RES1',dramBW,ssdBW,r.state.peakDramGBs);
    assert.ok(r.tokens.some(t=>t.memoryCpuMs>0));
    assert.ok(r.state.peakDramGBs<=dramBW+1e-9);
  }
});
test('RES2 a shared cache snapshot cannot be reclaimed more than once',()=>{
  const c={...base,context:2,dcache:2,esize:240};
  const r=s.runSimulationConfig(c,{},requests);
  console.log('RES2',r.state.totalExpertReclaimedGB,c.dcache);
  assert.ok(r.state.totalExpertReclaimedGB>0 && r.state.totalExpertReclaimedGB<=c.dcache+1e-9);
});

test('Regression: standalone baseline logs OOM without a document',()=>{
  const {context,logs}=standaloneScenario();
  delete context.document;
  context.lastResult.oom=true;
  assert.doesNotThrow(()=>context.selectBaseline());
  assert.match(logs[0][1].reason,/OOM/);
});
