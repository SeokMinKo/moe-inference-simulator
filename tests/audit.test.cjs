'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const Lab = require('../diagnosis.js');
const Bench = require('../benchmarks.js');
const close = (x, y) => assert.ok(Math.abs(x-y) < 1e-9 * Math.max(1, y), x+' != '+y);

test('A1 eviction does not eliminate writes and benchmark sums actual index updates', () => {
  const ink = Lab.diagnose({...Lab.defaults, model:'ink', memory:1024, prompt:1000});
  close(ink.prefill.kvWriteGB, 1000 * (11*8+55*16) * 128 * 4 / 1e9);
  const tg = Lab.diagnose({...Lab.defaults, depth:2046, output:4}).decode;
  close(tg.kvWriteGB*1e9, 20480+2560/4);
  close(tg.kvReadGB*1e9, ((2046+2047+2048+2048)*20480 + (512+512+512+513)*2560)/4);
});

test('A2 engine fitting updates duration as well as TOPS and rate', () => {
  for (const engine of ['llama','gufo']) for (const bits of [4,8]) {
    const r = Bench.predict({...Lab.defaults,engine,bits});
    for(const phase of [r.prefill,r.decode]){
      close(phase.tps * phase.seconds, phase.tokens);
      close(phase.tops * phase.seconds * 1000, phase.work);
    }
  }
});

test('B1 union is bounded by the number of selections even under cancellation', () => {
  const {expertUnion,calculateKV} = require('../model.js');
  assert.equal(expertUnion({experts:100000000,active:1,sharing:1},1),1);
  assert.throws(()=>calculateKV({kvFormat:'constructor',kvKB:10}));
});

test('B2 custom sweep preserves both original endpoints and order', () => {
  const {buildSweepValues} = require('../sweep.js');
  const end=1.00000000001;
  assert.deepEqual(buildSweepValues({mode:'range',start:1,end,step:1,direction:'down'}),[end,1]);
  assert.deepEqual(buildSweepValues({mode:'range',start:0,end:0.3,step:0.1,direction:'up'}),[0,0.1,0.2,0.3]);
});

function roofline(query) {
  const html = require('node:fs').readFileSync('roofline-lab/index.html','utf8');
  const {document, HTMLSelectElement} = require('linkedom').parseHTML(html);
  Object.defineProperty(HTMLSelectElement.prototype, 'value', {configurable:true, value:'', writable:true});
  let copied;
  const scope = {document,window:{},location:{search:query,origin:'https://example.org',pathname:'/roofline-lab/'},
    history:{replaceState(_s,_t,url){scope.location.search=new URL(url,scope.location.origin).search;}},navigator:{clipboard:{writeText:value=>{copied=value;}}},URLSearchParams};
  require('node:vm').runInNewContext(html.split('<script>')[1].split('</script>')[0],scope);
  return {doc:document, location:scope.location, api:scope.window.RooflineLab, state:scope.window.RooflineLab.getState(),
    share:()=>{document.querySelector('#share').click();return new URL(copied).searchParams;}};
}

test('B4 current override does not alter the identical baseline preset or mask prefill overflow',()=>{
  const {doc}=roofline('?baseline=lp5x6&bwOverride=204.8&promptTokens=8192');
  assert.match(doc.querySelector('#roofline-note').textContent,/2(?:\.0+)?×/);
  assert.match(Array.from(doc.querySelectorAll('#model-body tr')).find(row=>row.textContent.includes('QWEN3.8')).textContent,/초과/);
});

test('B5 unsupported shared parameters retain valid controls',()=>{
  const {state}=roofline('?batch=1.2&context=111&peakOverride=bad&capOverride=-1');
  assert.equal(state.batch,8);
  assert.equal(state.context,4096);
  assert.equal(state.peakOverride,null);
  assert.equal(state.capOverride,null);
});

test('Roofline opens and resets to Qwen4, with both phases, sweep and working set in sync',()=>{
  const {doc,api,share}=roofline('');
  assert.equal(share().get('selected'),'qwen4');
  const current=()=>api.getState().selected;
  assert.equal(current(),'qwen4');
  for(const selector of ['#results','#decode-legend','#prefill-legend']){
    const items=Array.from(doc.querySelectorAll(selector+' [data-model]'));
    assert.deepEqual(items.map(x=>x.dataset.model),['qwen4','deepseek','qwen']);
    assert.ok(items[0].classList.contains('active'));
    assert.match(items[0].textContent,/Qwen4-35B-A3B/);
  }
  assert.equal(doc.querySelector('#sweep-name').textContent,'Qwen4-35B-A3B');
  assert.match(doc.querySelector('#model-body tr').textContent,/QWEN4.*55[.]5B.*3[.]8B/);
  assert.doesNotMatch(doc.body.innerHTML.split('<script>')[0],/GLM-5[.]3|glm5_next/i);
  doc.querySelector('#results [data-model="qwen"]').click();
  assert.equal(current(),'qwen');
  assert.equal(share().get('selected'),'qwen');
  assert.equal(doc.querySelector('#sweep-name').textContent,'Qwen3.8 Flash Next');
  doc.querySelector('#reset').click();
  assert.equal(current(),'qwen4');
  assert.equal(roofline('?selected=qwen').state.selected,'qwen');
  assert.equal(roofline('?selected=deepseek').state.selected,'deepseek');
  const old=roofline('?selected=glm&batch=4');
  assert.equal(old.state.selected,'qwen4');
  assert.equal(old.state.batch,4);
  assert.equal(old.share().get('selected'),'qwen4');
  assert.equal(old.share().get('batch'),'4');
  assert.match(old.doc.querySelector('#lab-import').textContent,/Qwen4/);
});

test('Qwen4 ideal weight packing, sparse PLE traffic and hybrid cache across precisions',()=>{
  for(const bits of [4,8,16]){
    const {api}=roofline('?bits='+bits+'&batch=1&context=4096&promptTokens=128&routing=same');
    const model=api.MODELS.find(m=>m.id==='qwen4');
    assert.ok(model);
    const q=Lab.models.qwen;
    assert.deepEqual([model.mainB,model.activeB,model.k,model.expertCount],[q.total,q.activeB,q.active,q.experts]);
    const d=api.calc(model),p=api.calcPrefill(model);
    const stateBytes=30*32*128*128*4;
    close(d.weightGB,55.5*bits/8);
    close(d.kvCapacityGB,(4096*20480+1024*2560+stateBytes)/1e9);
    close(d.bytesGB,3.8*bits/8+(2048*20480+1024*2560+4096)/1e9);
    close(p.kvCapacityGB,(128*20480+32*2560+stateBytes)/1e9);
    const promptB=35-(35-3.8)/(1-8/256)*(1-8/256)**128;
    close(p.bytesGB,promptB*bits/8+(128*20480+32*2560+128*4096)/1e9);
    assert.ok(p.tps>0 && d.tps>0);
    close(api.calcPrefill(model,undefined,2).kvCapacityGB,2*p.kvCapacityGB);
  }
  const {api}=roofline('?routing=disjoint&batch=32');
  const d=api.calc(api.MODELS[0]);
  close(d.sharedB+d.unionB,35);
});

test('A3 mixed steps respect overlap among decoding requests',()=>{
  // At step two, two decoders share one set and 32 prompt tokens route independently.
  const v={...Lab.defaults,mode:'e2e',clients:3,batch:3,prompt:32,output:2,budget:64,sharing:0};
  const r=Lab.schedule(v);
  assert.equal(r.mixedSteps,1);
  const independent=Lab.schedule({...v,sharing:1});
  assert.ok(r.elapsed<independent.elapsed);
  close(r.elapsed,Lab.diagnose({...v,batch:2,output:1}).ttft+
    (Lab.diagnose({...v,batch:1,prompt:33}).prefill.weightGB+4096e-9+ // extra PLE row for decoder 2
     32*21120e-9+2*(32*21120+23040)*1e-9)/v.bw+
    Lab.diagnose({...v,batch:1}).decode.seconds);
});

test('A4 all 12,960 combinations conserve token counts, time and transfer bounds', () => {
  let cases = 0;
  for (const model in Lab.models) for (const system in Lab.systems)
    for (const mode of ['benchmark','e2e']) for (const cacheMode of ['cold','prefix','turn','warm'])
      for (const batch of [1,4,64]) for (const output of [1,2,128])
        for (const bits of [4,8,16]) for (const sharing of [0,1,2]) {
          const v = {...Lab.defaults,...Lab.systems[system],model,system,mode,cacheMode,
            batch,output,bits,sharing,depth:512,prompt:2049,budget:512};
          const r = Bench.predict(v);
          cases++;
          if (!r.feasible) {
            assert.equal(r.prefill.tps,null);
            assert.equal(r.decode.tps,null);
            continue;
          }
          for (const p of [r.prefill,r.decode]) if (!p.absent) {
            close(p.seconds*p.tps,p.tokens);
            assert.ok(p.tops<=p.ceiling+1e-8);
            close(p.traffic,p.weightGB+p.kvWriteGB+p.kvReadGB);
            assert.ok(p.ioGB<=p.seconds*v.ssdBW+1e-8);
          }
          if (mode==='e2e') {
            close(r.elapsed,r.ttft+(r.decode.seconds||0)*(output-1));
            close(r.elapsed*r.endTPS,batch*output);
            assert.ok(r.ssdGB<=v.ssdBW*r.elapsed+1e-7);
          }
        }
  assert.equal(cases,12960);
});

test('Roofline applies hardware separately from restoring the source workload',()=>{
  const src=new URLSearchParams({system:'edge',memory:24,ram:'auto',model:'custom',batch:3,prompt:512,plan:'old'});
  const {doc}=roofline('?memory=hbf3&bwEff=60&compute=mtk48&computeEff=33&fromLab='+encodeURIComponent(src));
  const link=id=>new URL(doc.querySelector(id).getAttribute('href'),'https://example.org/roofline-lab/').searchParams;
  const applied=link('#apply-hardware');
  assert.equal(link('#back-lab').toString(),src.toString());
  assert.deepEqual(['system','offload','memory','ram','model','batch','prompt','computeEff'].map(k=>applied.get(k)),
    ['mtk48','hbf3','24','auto','custom','3','512','33']);
  assert.equal(applied.has('plan'),false);
  assert.equal(Number(applied.get('ssdBW')),1843.2);
  assert.equal(roofline('?compute=jalapeno').doc.querySelector('#apply-hardware').hasAttribute('href'),false);
});

test('earlier Lab custom handoffs retain the original system and its calibration precision',()=>{
  const original=new URLSearchParams({system:'halo',memory:128,bw:256,peak:60,ram:'auto'});
  const {doc}=roofline('?compute=custom&peakOverride=60&capOverride=128&bwOverride=256&fromLab='+encodeURIComponent(original));
  const q=new URL(doc.querySelector('#apply-hardware').getAttribute('href'),'https://example.org').searchParams;
  assert.deepEqual(['system','precision','peak'].map(k=>q.get(k)),['halo','fp16','60']);
});

test('Roofline separates compute precision, manual overrides, sharing and weight bits',()=>{
  const {doc,api,share}=roofline('?compute=rtx5090&precision=int8&bits=4&computeEff=100');
  const control=doc.querySelector('#compute-precision');
  assert.equal(control.value,'int8');
  assert.equal(share().get('precision'),'int8');
  assert.equal(api.getState().bits,4);
  assert.match(doc.querySelector('#metric-peak').textContent,/838/);
  const change=(id,value,event='change')=>{
    const el=doc.querySelector(id);
    el.value=value;
    el.dispatchEvent(new doc.defaultView.Event(event));
  };
  change('#compute-precision','fp8');
  assert.match(doc.querySelector('#metric-peak').textContent,/419/);
  for(const id of ['#roofline','#roofline-prefill'])assert.match(doc.querySelector(id).textContent,/TFLOPS/);
  change('#compute','a19pro');
  assert.match(doc.querySelector('#compute-trust').textContent,/제3자/);
  change('#compute-precision','fp16');
  assert.match(doc.querySelector('#compute-trust').textContent,/미공개/);
  assert.ok(!doc.querySelector('#apply-hardware').hasAttribute('href'));
  change('#peak-override','12.5','input');
  const q=new URL(doc.querySelector('#apply-hardware').getAttribute('href'),'https://example.org').searchParams;
  assert.deepEqual(['system','precision','peak','memory','bw'].map(k=>q.get(k)),['a19pro','fp16','12.5','12','76.8']);
  assert.equal(roofline('?'+share()).state.peakOverride,12.5);
  change('#compute-precision','int8');
  assert.equal(api.getState().peakOverride,null);
});

test('R2: Roofline rejects invalid overrides before computing or applying anything',()=>{
  const {doc,location,share}=roofline('?compute=sm8850&precision=garbage&peakOverride=100001');
  const input=doc.querySelector('#peak-override'),link=doc.querySelector('#apply-hardware');
  const set=n=>{input.value=String(n);input.dispatchEvent(new doc.defaultView.Event('input'));};
  assert.equal(doc.querySelector('#compute-precision').value,'int8');
  assert.equal(new URLSearchParams(location.search).get('precision'),'int8');
  assert.equal(link.hasAttribute('href'),false);
  assert.equal(doc.querySelector('#metric-peak').textContent,'—');
  assert.equal(input.getAttribute('max'),'100000');
  assert.equal(input.getAttribute('min'),'0.01');
  for(const n of [100001,0.009,0,-5,100000,0.01,100001,100000]){
    set(n);
    if(n>100000||n<0.01){
      assert.equal(link.hasAttribute('href'),false);
      assert.match(link.textContent,/0\.01.*100000/);
      assert.equal(doc.querySelector('#metric-peak').textContent,'—');
      assert.equal(doc.querySelector('#share').disabled,true);
    }else{
      const q=new URL(link.getAttribute('href'),'https://example.org').searchParams;
      assert.equal(Number(q.get('peak')),n);
      assert.equal(share().get('precision'),'int8');
      assert.equal(share().get('peakOverride'),String(n));
    }
  }
});
test('R2: Roofline labels manufacturer and numeric sources separately',()=>{
  const H=require('../hardware.js');
  for(const id of ['m3ultra','sm8850','sm8750','a19pro','dimensity9500','rtx5090','rtxpro6000','thor','spark']){
    const {doc}=roofline('?compute='+id);
    assert.equal(doc.querySelector('#compute-source').getAttribute('href'),H.COMPUTE[id].sourceUrl);
    assert.deepEqual([...doc.querySelectorAll('#compute-evidence a')].map(a=>a.getAttribute('href')),H.COMPUTE[id].evidenceUrls);
  }
});

test('R3: Thor FP16 has no Roofline or apply link until the user supplies a Peak',()=>{
  const {doc}=roofline('?compute=thor&precision=fp16');
  const link=doc.querySelector('#apply-hardware');
  assert.match(doc.querySelector('#compute-trust').textContent,/미공개/);
  assert.equal(doc.querySelector('#metric-peak').textContent,'—');
  assert.equal(link.hasAttribute('href'),false);
  const input=doc.querySelector('#peak-override');
  input.value='42.25';
  input.dispatchEvent(new doc.defaultView.Event('input'));
  const q=new URL(link.getAttribute('href'),'https://example.org').searchParams;
  assert.deepEqual(['system','precision','peak'].map(k=>q.get(k)),['thor','fp16','42.25']);
});

test('Roofline shows device bandwidth on compute and memory, and returns nominal GB/s to Lab',()=>{
  for(const [id,[,bw,max,device]] of Object.entries(require('./hardware-targets.cjs'))){
    const {doc,share}=roofline('?compute='+id+'&memory=ram-'+id+'&bwEff=70');
    const label=bw+' GB/s (이론 최대 '+max+' GB/s)';
    for(const selector of ['#compute-trust','#memory-notes','#platform-memory option[value="ram-'+id+'"]']){
      assert.ok(doc.querySelector(selector).textContent.includes(label),id+' '+selector);
    }
    assert.ok(doc.querySelector('#memory-notes').textContent.includes(device),id);
    if(bw!==max){
      const q=new URL(doc.querySelector('#apply-hardware').getAttribute('href'),'https://example.org').searchParams;
      assert.deepEqual([q.get('bw'),q.get('bwEff')],['76.8','70']);
      assert.equal(share().get('memory'),'ram-'+id);
      assert.equal(doc.querySelector('#metric-bw').textContent,'53.76');
    }
  }
});

test('C2 Lab handoff separates logical active weights, resident PLE and prior KV',()=>{
  const X=require('../experiments.js'), {simulateMoE}=require('../model.js');
  for(const model of ['qwen','ink']){
    const v={...Lab.defaults,model,mode:'e2e',prompt:model==='ink'?128:4096,output:128,
      cacheMode:model==='ink'?'turn':'warm',depth:8192,memory:model==='ink'?1024:128};
    const r=Lab.diagnose(v),cfg=X.batch(v,r),b=simulateMoE(cfg);
    console.log('C2',model,b.activeB,b.weightGB,b.decodeKVReadGB,r.decode.kvReadGB,b.resident);
    close(b.activeB,r.m.activeB);
    close(b.resident,r.total);
    close(b.weightGB,r.decode.weightGB);
    close(b.decodeKVReadGB,r.decode.kvReadGB);
    assert.equal(cfg.priorContext,r.start);
    const ui=require('./dom-helper.cjs').boot('?'+new URLSearchParams({...cfg,fromLab:'model='+model}));
    assert.equal(ui.el('activeB').textContent,b.activeB.toFixed(3)+' B');
    assert.equal(ui.el('decodeTPS').textContent,b.decodeTPS.toFixed(2));
  }
});

test('C3 manual hit rate cannot read more than spilled experts in one step',()=>{
  const base={...Lab.defaults,mode:'e2e',prompt:512,output:128,hitPct:0,batch:16};
  const [full,edge]=[27.9236,27.9216].map(memory=>Lab.diagnose({...base,memory}));
  console.log('C3',full.decode.tps,edge.decode.tps,edge.spill,edge.decode.ioGB);
  assert.ok(edge.spill>0 && edge.decode.tps>full.decode.tps*.95);
  for(let batch=1;batch<=64;batch++){
    const r=Lab.diagnose({...base,batch},false);
    for(const hitPct of [0,1,50,99,100])for(const spill of [1e-8,.001]){
      const a=Lab.diagnose({...base,batch,hitPct,memory:r.total-r.table-spill},false);
      const read=a.decode.events.find(e=>e.kind==='expert-demand-read')?.gb||0;
      assert.ok(read<=a.spill+1e-9 && Math.abs(a.spill-spill)<1e-9);
    }
  }
});

test('C4 full SSD service tracks sensitivity even during DMA overlap',()=>{
  const v={...Lab.defaults,mode:'e2e',memory:24,ssdBW:6,lat:0,overlap:100,prefetch:100,prompt:4096};
  const r=Lab.diagnose(v),f=Lab.flow(v,r,'decode');
  console.log('C4',f.dominant,f.ssd.share,f.dram.share,r.decode.exposedSec);
  assert.equal(require('../experiments.js').sensitivity(v)[0].key,'ssdBW');
  assert.equal(f.dominant,'ssd');
  close(f.ssd.share,1);
  assert.ok(f.ssd.time>f.dram.time && f.ssd.time<2*f.dram.time);
  const fast={...v,ssdBW:60},hidden=Lab.flow(fast,Lab.diagnose(fast),'decode');
  assert.notEqual(hidden.ssd.level,'idle');
  close(hidden.ssd.exposedSec,0);
});

test('C6 single-request prompt union is independent of batch coupling',()=>{
  for(const bits of [16,4]){
    const rows=['independent','same','disjoint'].map(routing=>{
      const {api}=roofline('?batch=1&promptTokens=4096&memory=ufs5&compute=halo&precision=fp16&bwEff=100&computeEff=100&bits='+bits+'&routing='+routing);
      return JSON.parse(JSON.stringify([api.calc(api.MODELS[0]),api.calcPrefill(api.MODELS[0])]));
    });
    console.log('C6',bits,rows.map(row=>[row[1].bytesGB,row[1].tps]));
    for(const row of rows.slice(1))assert.deepEqual(row,rows[0]);
  }
});
