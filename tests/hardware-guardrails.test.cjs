'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const H=require('../hardware.js'), Lab=require('../diagnosis.js'), Bench=require('../benchmarks.js');
const mobile=require('../serving/mobile-ap-roofline.js');
const {boot}=require('./dom-helper.cjs');
const targets=require('./hardware-targets.cjs');

test('platform memory, per-format dense peaks and sparse metadata match the approved table',()=>{
  for(const [system,[memory,bw,theoreticalBw,device,precision,dense,sparse=[]]] of Object.entries(targets)){
    const c=H.COMPUTE[system], v=H.configure(Lab.defaults,{system});
    for(const entry of [c,H.MEM[c.ram]]){
      assert.deepEqual([entry.bw,entry.theoreticalBw,entry.device],[bw,theoreticalBw,device],system);
      assert.ok(entry.bw>0&&entry.bw<=entry.theoreticalBw&&entry.device.trim(),system);
    }
    assert.deepEqual([v.memory,v.bw,v.precision],[memory,bw,precision],system);
    for(const [i,key] of ['fp16','fp8','int8','int4'].entries()){
      const p=c.precisions[key],next=H.configure(v,{precision:key});
      assert.deepEqual([p.peak,p.sparsePeak??null,p.mode],[dense[i],sparse[i]??null,'dense'],system+' '+key);
      assert.equal(p.confidence,dense[i]==null?'unknown':['sm8750','sm8850','dimensity9500','a19pro'].includes(system)?'third-party':'official');
      const fp4=key==='int4'&&['spark','rtx5090','rtxpro6000','thor'].includes(system);
      assert.equal(H.unit(next),key.startsWith('fp')||fp4?'TFLOPS':'TOPS');
      assert.equal(next.peak,dense[i]??'');
      if(dense[i]==null)assert.throws(()=>Lab.diagnose(next));
      const manual={...next,peak:42.25};
      assert.deepEqual({...manual,...H.fromRoof(H.roof(manual),manual)},manual);
    }
  }
});
test('precision changes discard old overrides, preserve workload and gate benchmark fits',()=>{
  const v=H.configure(Lab.defaults,{system:'halo',precision:'int8',peak:60});
  assert.equal(Bench.predict(v).decode.calibrated,false);
  assert.equal(H.configure(v,{precision:'fp8'}).peak,'');
  assert.equal(H.configure(v,{precision:'fp16'}).peak,60);
  assert.equal(H.configure(v,{system:'spark',peak:100}).peak,100);
  assert.equal(H.configure(v,{system:'rtx5090',precision:'int8'}).bits,v.bits);
  assert.throws(()=>Lab.diagnose({...v,precision:'constructor'}));
  for(const phase of ['prefill','decode']){
    const timing=precision=>Lab.flow(H.configure(v,{system:'rtx5090',precision}),Lab.diagnose(H.configure(v,{system:'rtx5090',precision})),phase).compute.time;
    assert.ok(Math.abs(timing('fp16')/timing('int8')-4)<1e-9);
  }
});
test('new mobile entries are estimates without measurement anchors',()=>{
  for(const [id,peak,bw] of [['dimensity_9500',100,85.3],['apple_a19_pro',35,76.8]]){
    const h=mobile.MOBILE_AP_HARDWARE[id];
    assert.equal(h.npu.peak.int8TOPS,peak);
    assert.equal(h.npu.evidence,'third-party');
    assert.equal(h.memory.theoreticalGBs,bw);
    assert.equal(h.memory.shippingGBs,76.8);
    assert.equal(h.cpu.peakOps,null);
    assert.equal(h.gpu.peak.fp16TFLOPS,null);
    assert.ok(!mobile.MOBILE_AP_MEASUREMENTS.some(m=>m.hardwareId===id));
  }
});

test('calibration CLI preserves five Galaxy measurements and uses the four browser memory profiles',()=>{
  const {execFileSync}=require('node:child_process');
  const cli=JSON.parse(execFileSync(process.execPath,[require.resolve('../serving/tools/mobile-ap-calibrate.cjs')]));
  const keys={sm8750:'sm8750_galaxy',sm8850:'sm8850_galaxy',dimensity9500:'dimensity_9500',a19pro:'apple_a19_pro'};
  for(const [id,key] of Object.entries(keys)){
    const {memory}=cli.hardware[key], c=H.COMPUTE[id];
    assert.deepEqual([memory.shippingGBs,memory.theoreticalGBs,memory.device],[c.bw,c.theoreticalBw,c.device],key);
    assert.equal(memory.evidence,'third-party-derived');
    for(const field of ['evidenceUrls','evidenceLabels','bandwidthNote'])assert.deepEqual(memory[field],c[field],key+' '+field);
  }
  assert.equal(cli.measurements.length,5);
  assert.deepEqual(cli.measurements,mobile.MOBILE_AP_MEASUREMENTS.map(row=>({
    ...row,decomposition:mobile.decomposeMeasurement(row)
  })));
  assert.equal(cli.hardware.sm8850_galaxy.deviceFamily,'Galaxy S26');
  assert.equal(cli.measuredDenseGpuCpu.hardwareId,'sm8850_galaxy');
});
test('Batch uses the shared catalog and clears unavailable phase rates',()=>{
  const {el,set,click}=boot();
  set('system','rtx5090');
  assert.deepEqual(['decodeTops','prefillTops','dramGB','dramBW'].map(k=>Number(el(k).value)),[209.5,209.5,32,1792]);
  assert.match(el('roof-readout').textContent,/TFLOPS/);
  set('precision','int8');
  assert.equal(Number(el('decodeTops').value),838);
  set('system','m3ultra');
  assert.equal(el('decodeTops').value,'');
  assert.equal(el('tps').textContent,'—');
  assert.equal(el('roof-current').getAttribute('points'),'');
  click('reset');
  assert.equal(el('tps').textContent,'18.26');
});

test('old experiments retain explicit peaks and missing precision uses the device default',()=>{
  const restore=v=>H.restoreInputs(Lab.defaults,JSON.parse(JSON.stringify(v)));
  for(const [system,precision,peak] of [['spark','int4',100],['qualcomm80','int8',80],['halo','fp16',60]]){
    const v=restore({system,peak,memory:96,bw:101});
    assert.deepEqual([v.precision,v.peak,v.memory,v.bw],[precision,peak,96,101]);
  }
  const manual=H.configure(Lab.defaults,{system:'m5max',precision:'fp8',peak:31.75});
  assert.deepEqual(restore(manual),manual);
  assert.throws(()=>Lab.diagnose(restore({system:'m5max',peak:null})));
  assert.throws(()=>Lab.diagnose(restore({system:'halo',precision:'fp8'})));
});
test('catalog provenance, generated files and Serving mappings are checked together',()=>{
  require('../scripts/check-hardware.cjs');
});
test('unsafe source links are removed and unknown values cannot become calibrated',()=>{
  const a=require('linkedom').parseHTML('<a href="https://example.org/">old</a>').document.querySelector('a');
  for(const url of ['javascript:alert(1)','http://example.org','https://x/" onclick="alert(1)']){
    H.sourceLink(a,'<img onerror=x>',url);
    assert.equal(a.hasAttribute('href'),false);
    assert.equal(a.querySelector('img'),null);
  }
  assert.equal(H.fromRoof({compute:'constructor',memory:'hbm'}),null);
  assert.equal(H.fromRoof({compute:'halo',memory:'hbm',precision:'fp8'}),null);
  assert.equal(H.precisionFor('jalapeno','int8').peak,null);
});

test('legacy scenario assumptions stay separate from undisclosed vendor peaks',()=>{
  for(const [system,peak] of [['edge',45],['large',120]]){
    const v=H.configure(Lab.defaults,{system});
    assert.equal(v.peak,peak);
    assert.match(H.describe(system,v.precision,peak),/모델 가정/);
    assert.deepEqual({...v,...H.fromRoof(H.roof(v),v)},v);
  }
  for(const c of Object.values(H.COMPUTE))for(const p of Object.values(c.precisions)){
    if(p.confidence==='unknown')assert.equal(p.peak,null,c.name+' '+p.label);
  }
});

test('R2: precision normalization and shared Peak bounds',()=>{
  for(const key of ['','garbage','__proto__','constructor',null,['fp8']]){
    const v=H.configure(Lab.defaults,{system:'sm8850',precision:key});
    assert.deepEqual([v.precision,v.peak],['int8',89.4]);
    assert.equal(H.restoreInputs(Lab.defaults,{system:'spark',precision:key}).precision,'int4');
  }
  assert.deepEqual([H.PEAK_MIN,H.PEAK_MAX],[0.01,100000]);
  assert.deepEqual(Lab.limits.peak,[H.PEAK_MIN,H.PEAK_MAX]);
  for(const peak of [0.009,0.01,100000,100001,Infinity,NaN]){
    const v={...Lab.defaults,peak};
    const back=H.fromRoof({...H.roof(v),peakOverride:peak},v);
    if(peak===0.01||peak===100000){
      assert.equal(back.peak,peak);
      assert.doesNotThrow(()=>Lab.diagnose(v));
    }else{
      assert.equal(back,null);
      assert.throws(()=>Lab.diagnose(v));
    }
  }
});
test('R2: Batch restores direct and nested precision and links estimate sources safely',()=>{
  const direct=boot('?system=rtx5090');
  assert.equal(direct.el('precision').value,'fp16');
  assert.equal(direct.el('decodeTops').value,'209.5');
  const {location,el,set}=boot('?system=sm8850&precision=garbage');
  assert.equal(el('precision').value,'int8');
  assert.equal(location.searchParams.get('precision'),'int8');
  assert.equal(Number(el('decodeTops').value),89.4);
  for(const system of ['m3ultra','sm8750','sm8850','a19pro','dimensity9500','rtx5090','rtxpro6000','thor','spark']){
    set('system',system);
    const c=H.COMPUTE[system];
    const links=Array.from(el('hardware-links').querySelectorAll('a'),a=>a.getAttribute('href'));
    assert.deepEqual(links,[c.sourceUrl,...c.evidenceUrls]);
  }
  const nested=boot('?fromLab='+encodeURIComponent('system=rtx5090&precision=bad'));
  assert.equal(nested.el('precision').value,'fp16');
  assert.equal(new URLSearchParams(nested.location.searchParams.get('fromLab')).get('precision'),'fp16');
  assert.equal(nested.el('return').href.includes('precision=fp16'),true);
});
test('R2: evidence labels are text, unsafe destinations are omitted',()=>{
  const doc=require('linkedom').parseHTML('<a id="product"></a><span id="extra"></span>').document;
  const extra=doc.getElementById('extra');
  H.renderSources(doc.getElementById('product'),extra,{source:'<svg>',sourceUrl:'javascript:alert(1)',
    evidenceUrls:['https://example.org/reference','javascript:alert(2)','https://x/" onclick="x'],
    evidenceLabels:['<img onerror=x>','bad','bad'],bandwidthNote:'<script>bad</script>'});
  assert.equal(doc.querySelectorAll('a[href]').length,1);
  assert.equal(doc.querySelector('img,svg,script'),null);
  assert.match(extra.textContent,/<img onerror=x>/);
});
test('R2: both offline heads include one empty favicon and Halo references its product',()=>{
  const read=f=>require('node:fs').readFileSync(f,'utf8');
  for(const file of ['batch.html','roofline-lab/index.html','moe-inference-simulator.html']){
    assert.equal(read(file).split('</head>')[0].split('<link rel="icon" href="data:,">').length,2,file);
  }
  assert.ok(read('silicon.js').includes(H.COMPUTE.halo.sourceUrl));
});

test('R3: published NVIDIA rates retain their source context and A19 Pro uses its 64-bit bus',()=>{
  const {thor,rtxpro6000,a19pro}=H.COMPUTE;
  assert.equal(a19pro.bw,9.6*64/8);
  assert.match(a19pro.bandwidthNote,/76\.8 GB\/s/);
  assert.match(rtxpro6000.precisions.int4.note,/4,000 TOPS sparse/);
  assert.match(thor.precisions.int8.note,/각주 5/);
  assert.equal(H.rate(thor.precisions.fp16),null);
});

test('shipping bandwidth is discounted once and round-trips independently of overrides',()=>{
  for(const system of ['sm8750','dimensity9500']){
    const v=H.configure(Lab.defaults,{system,bwEff:70});
    assert.equal(v.bw,76.8);
    const eff=H.effective(v);
    assert.ok(Math.abs(eff.bw-53.76)<1e-9);
    assert.equal(H.effective(eff).bw,eff.bw);
    for(const bw of [76.8,63.25,H.COMPUTE[system].theoreticalBw]){
      const saved={...v,bw};
      assert.deepEqual(H.restoreInputs(Lab.defaults,JSON.parse(JSON.stringify(saved))),saved);
      assert.deepEqual({...saved,...H.fromRoof(H.roof(saved),saved)},saved);
    }
  }
  assert.deepEqual(['system','precision','peak','bw'].map(k=>Lab.defaults[k]),['halo','fp16',60,256]);
  assert.equal(Bench.mape(Bench.report()).toFixed(4),'1.7709');
});

test('Batch and standalone show all shipping configurations and both M3 Ultra references',()=>{
  for(const file of ['batch.html','moe-inference-simulator.html']){
    const {el,set}=boot('',file);
    for(const [id,[,bw,max,device]] of Object.entries(targets)){
      set('system',id);
      const note=el('hardware-note').textContent;
      assert.ok(note.includes(device)&&note.includes(bw+' GB/s (이론 최대 '+max+' GB/s)'),file+' '+id);
      assert.equal(Number(el('dramBW').value),bw,id);
      if(id==='m3ultra')assert.deepEqual([...el('hardware-links').querySelectorAll('a[href]')].map(a=>a.getAttribute('href')),
        ['https://support.apple.com/en-us/122211','https://www.apple.com/newsroom/2025/03/apple-reveals-m3-ultra-taking-apple-silicon-to-a-new-extreme/']);
    }
  }
});
