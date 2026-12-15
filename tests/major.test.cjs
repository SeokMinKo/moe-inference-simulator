'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const L=require('../diagnosis'),H=require('../hardware'),X=require('../experiments'),Bench=require('../benchmarks');
const {simulateMoE,labRoof}=require('../model');
const {LAB_DEFAULTS}=require('../config');
const read=file=>fs.readFileSync(file,'utf8');
const v={...L.defaults,system:'custom',mode:'e2e',memory:16,output:100};
function roof(search){
  const {document,HTMLSelectElement}=require('linkedom').parseHTML(read('roofline-lab/index.html'));
  Object.defineProperty(HTMLSelectElement.prototype,'value',{configurable:true,value:'',writable:true});
  // Linkedom has neither the native Option constructor nor HTMLSelectElement.add.
  function Option(label,value){const node=document.createElement('option');node.value=value;node.textContent=label;return node;}
  for(const select of document.querySelectorAll('select'))select.add=node=>select.append(node);
  let link;
  const scope={document,Option,window:{},location:{search,origin:'https://example.org',pathname:'/roofline-lab/'},
    URLSearchParams,history:{replaceState(){}},navigator:{clipboard:{writeText:url=>{link=url;}}}};
  vm.createContext(scope);
  vm.runInContext(read('roofline-lab/index.html').split('<script>')[1].split('</script>')[0],scope);
  const api=scope.window.RooflineLab;
  document.querySelector('#share').click();
  return {api,document,state:api.getState(),query:new URL(link).search,
    errors:vm.runInContext('MODEL_CATALOG.map(m=>calc(m).sharedB+expertPoolB(m)-m.mainB)',scope)};
}

test('M1 bridge accepts every built-in drive',()=>{
  const max=Number(read('lab-bridge.js').match(/id="lb-ssdBW"[^>]*max="([^"]+)"/)[1]);
  console.log('M1',max,H.MEM.hbf3.bw);
  assert.equal(max,L.limits.ssdBW[1]);
  for(const id of H.flashIDs)assert.ok(H.MEM[id].bw<=max);
});
test('M2 shared links preserve custom prompt and context without fromLab',()=>{
  const a=roof('?promptTokens=1500&context=3000&batch=3&bits=8&fromLab=prompt%3D3000');
  assert.equal(new URLSearchParams(a.query).has('fromLab'),false);
  const b=roof(a.query);
  console.log('M2',b.state.promptTokens,b.state.context,b.api.calcPrefill(b.api.MODELS[0]).stepSec);
  assert.deepEqual([b.state.promptTokens,b.state.context],[1500,3000]);
  for(const name of ['calc','calcPrefill'])assert.equal(a.api[name](a.api.MODELS[0]).tps,b.api[name](b.api.MODELS[0]).tps);
  for(const id of ['context','prompt'])assert.ok([...b.document.querySelector('#'+id).options].some(o=>o.value===String(id==='context'?3000:1500)));
  assert.equal(roof('?context=1048576').state.context,1048576);
  assert.equal(roof('?context=1048577&promptTokens=-1').state.promptTokens,1024);
});
test('M3 flash apply resets changed platform RAM, bounds overrides and keeps equivalent Halo calibration',()=>{
  const back=patch=>({...L.defaults,...H.fromRoof({...H.roof(L.defaults),...patch},L.defaults)});
  const a=back({compute:'rtx5090',memory:'ufs5'}),b=back({capOverride:8192,bwOverride:.5});
  const c=back({memory:'ufs5',bwOverride:.1,bwEff:10});
  const calibrated=Bench.predict({...L.defaults,ram:'ram-halo'}).decode.calibrated;
  const tiers=['h200','b200'].map(id=>roof('?compute='+id).state.memory);
  console.log('M3',a.memory,a.bw,b.memory,b.bw,c.ssdBW,calibrated,tiers);
  assert.deepEqual([a.memory,a.bw,b.memory,b.bw,c.ssdBW,calibrated,...tiers],[32,1792,4096,1,.05,true,'hbm','hbmB']);
  for(const input of [a,b,c])L.diagnose(input);
});
test('M4 discrete handoff preserves preset, VRAM and random cap separately from host',()=>{
  const x=H.configure(v,{system:'rtx5090',ssdBW:10,randomBW:1});
  const a=X.serving(x,L.diagnose(x));
  console.log('M4',a.arch,a.servingId,a.host,a.dramBW,a.vram,a.ssdBW);
  assert.deepEqual([a.arch,a.servingId,a.vram,a.ssdBW],['discrete',H.COMPUTE.rtx5090.servingId,32,1]);
  assert.notEqual(a.dramBW,1792);
});
test('M5 DMA writes share the DRAM bus under complete overlap',()=>{
  const r=L.diagnose({...v,bw:100,ssdBW:100,lat:0,overlap:100,prefetch:100});
  for(const d of [r.decode,r.prefill]){
    console.log('M5',d.traffic+d.ioGB,d.seconds,(d.traffic+d.ioGB)/d.seconds);
    assert.ok(d.ioGB>0 && d.seconds*100+1e-9>=d.traffic+d.ioGB);
  }
});
test('M6 roof starts with an ascending bandwidth segment',()=>{
  for(const bw of [38.5,...Array.from({length:1000},(_,i)=>i+1)]){
    const x={...LAB_DEFAULTS,dramBW:bw,dramUse:100};
    const points=labRoof(x,simulateMoE(x)).current.split(' ').map(p=>p.split(',').map(Number));
    if(bw===38.5)console.log('M6',points);
    assert.ok(points.length>=3 && points[0][1]>points[1][1],String(bw));
  }
});
test('M7 distant fio block sizes retain fallback latency',()=>{
  const ple=curve=>L.diagnose({...v,curve,qd:32}).decode.events.find(e=>e.kind==='ple-read');
  const a=ple(''),b=ple(JSON.stringify([{bytes:131072,qd:32,bw:5}]));
  console.log('M7',a.service,b.service);
  assert.equal(b.service,a.service);
  assert.ok(b.extrapolated && !b.measurement);
});
test('M8 sensitivity, sweep and inverse use the same sequential/random ratio and full limits',()=>{
  const x={...v,randomBW:1,lat:0,bw:10000,peak:10000};
  const gain=X.sensitivity(x).find(p=>p.key==='ssdBW').gain;
  const rates=X.plan(x,{axis:'ssdBW',ssdBW:'1 32'}).rows.map(r=>r.per);
  const floors=X.inverse(x,{speed:30,first:100}).floors;
  const row=k=>floors.find(f=>f.key===k);
  console.log('M8',gain,rates,row('ssdBW').value,row('ssdBW').candidates.at(-1),row('bw').candidates.at(-1));
  assert.ok(gain>0 && rates[1]>rates[0] && row('ssdBW').value>32);
  for(const key of ['ssdBW','bw'])assert.equal(row(key).candidates.at(-1),L.limits[key][1]);
});
test('M9 only APs and edge have mobile batch limits and dashboard uses device labels',()=>{
  const mobile=Object.keys(H.COMPUTE).filter(H.mobile);
  console.log('M9',mobile);
  for(const system of ['qualcomm80','qualcomm45'])assert.equal(L.sweep(H.configure(v,{system})).at(-1).batch,64);
  assert.deepEqual(mobile,Object.keys(H.COMPUTE).filter(id=>id==='edge'||H.COMPUTE[id].group==='Mobile AP'));
  assert.ok(read('dashboard.js').includes('x.bound === X.device(v)'));
});
test('M10 catalog conserves parameters and missing Peak has no compute diagnosis',()=>{
  const r=roof('?compute=m3ultra');
  const legend=r.document.querySelector('#decode-legend').textContent;
  console.log('M10',Array.from(r.errors),legend.slice(0,90));
  assert.ok(r.errors.every(n=>Math.abs(n)<1e-10));
  assert.match(legend,/Peak 미입력/);
  assert.doesNotMatch(legend,/COMPUTE-bound/);
});
test('M17 MINSTD excludes modulus and Batch Custom retains valid rates',()=>{
  const a={...v,shockPct:1,seed:2147483647};
  const ui=require('./dom-helper.cjs').boot();
  ui.set('system','custom');
  console.log('M17',L.limits.seed[1],ui.el('decodeTops').value,X.events({...a,seed:L.limits.seed[1]},L.diagnose(v)).stallCount);
  assert.throws(()=>L.diagnose(a),/seed/);
  assert.throws(()=>X.events(a,L.diagnose(v)),/seed/);
  assert.ok(Number(ui.el('decodeTops').value)>0 && Number(ui.el('prefillTops').value)>0);
});
test('RES3 overview distinguishes service time from exposed wait',()=>{
  const note=read('lab-panels.js').split('Decode 병목 확인')[1].split('));')[0];
  console.log('RES3',note.slice(-150));
  assert.match(note,/전체 서비스 시간/);
  assert.match(note,/보조 지표/);
});

test('Regression: Serving placement follows hardware metadata for all platforms and new IDs',()=>{
  const presets=vm.runInNewContext(read('serving/ui.js')+'\nGUIDED_HW_PRESETS');
  const r=L.diagnose(v);
  for(const system of Object.keys(require('./hardware-targets.cjs'))){
    const c=H.COMPUTE[system],input=H.configure(v,{system,bwEff:100});
    const handoff=X.serving(input,r),expected=presets[c.servingId].values;
    assert.equal(handoff.servingId,c.servingId,system);
    assert.equal(handoff.arch,expected.arch,system);
    for(const field of ['host','dramBW','vram'])assert.equal(handoff[field],expected[field],system);
  }
  H.COMPUTE.futureGPU={...H.COMPUTE.rtx5090};
  try {
    const next=X.serving({...v,system:'futureGPU',memory:40},r);
    assert.deepEqual([next.arch,next.vram,next.host,next.dramBW],['discrete',40,undefined,undefined]);
  } finally {delete H.COMPUTE.futureGPU;}
});

test('Regression: README explains the three service times and auxiliary exposed wait',()=>{
  const line=read('README.md').split('\n').find(row=>row.includes('통합 모델')&&row.includes('병목')&&row.includes('판정'));
  assert.match(line,/연산·DRAM·저장장치의 전체 서비스 시간.*비교.*병목으로 판정/);
  assert.match(line,/노출된 대기.*보조 지표/);
  assert.doesNotMatch(line,/끝난 뒤 남은 대기를 사용/);
});

test('Regression: manual Expert preview handles blanks and recovers on input', () => {
  const { document, Event } = require('linkedom').parseHTML('<div class="colibriOnly"><input id="attn"></div>');
  const context = vm.createContext({});
  vm.runInContext(read('serving/device-experience.js'), context);
  context.document = document;
  assert.ok(context.deviceInjectControls());
  const input = document.getElementById('deviceManualExpertMB');
  const summary = document.getElementById('deviceDerivedSummary');
  for (const blank of ['', '   ']) {
    input.value = blank;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    assert.doesNotMatch(summary.textContent, /NaN|Infinity/);
    assert.match(summary.textContent, /입력/);
    assert.ok(Number.isNaN(context.deviceNumber(input.id, 19)));
    input.value = '12.5';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    assert.match(summary.textContent, /12\.500 MB/);
  }
});
