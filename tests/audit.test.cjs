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
  const scope = {document,window:{},location:{search:query},URLSearchParams};
  require('node:vm').runInNewContext(html.split('<script>')[1].split('</script>')[0],scope);
  return {doc:document, state:scope.window.RooflineLab.getState()};
}

test('B4 current override does not alter the identical baseline preset or mask prefill overflow',()=>{
  const {doc}=roofline('?baseline=lp5x6&bwOverride=204.8&promptTokens=8192');
  assert.match(doc.querySelector('#roofline-note').textContent,/2(?:\.0+)?×/);
  assert.match(doc.querySelectorAll('#model-body tr')[1].textContent,/초과/);
});

test('B5 unsupported shared parameters retain valid controls',()=>{
  const {state}=roofline('?batch=1.2&context=111&peakOverride=bad&capOverride=-1');
  assert.equal(state.batch,8);
  assert.equal(state.context,4096);
  assert.equal(state.peakOverride,null);
  assert.equal(state.capOverride,null);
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
