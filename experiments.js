'use strict';
// Same equations for interactive use, saved scenarios and worker-side planning.
const Experiments = (() => {
  const lab = typeof module === 'undefined' ? Lab : require('./diagnosis.js');
  const bench = typeof module === 'undefined' ? Bench : require('./benchmarks.js');
  const device = v => v.system === 'edge' ? 'UFS' : 'SSD';
  function sharedSize(m) {
    const ratio=m.active/m.experts;
    const shared=(m.activeParamsB-m.totalParamsB*ratio)/(1-ratio);
    return m.totalParamsB>0 && m.activeParamsB>0 && shared>=0 && shared<m.totalParamsB
      ? Number(shared.toPrecision(7)) : null;
  }
  function topology(v) {
    if(v.model!=='custom'||typeof MOE_MODEL_PRESETS==='undefined')return -1;
    return MOE_MODEL_PRESETS.findIndex(m=>m.totalParamsB===v.totalB && m.layers===v.layers &&
      m.experts===v.experts && m.active===v.topK && sharedSize(m)===v.sharedB);
  }
  function title(v) {
    const i=topology(v);
    if(i>=0)return MOE_MODEL_PRESETS[i].model+' · 구조 근사';
    return v.model==='custom'?'Custom MoE · '+v.totalB+'B':lab.models[v.model].name;
  }
  function point(v) {
    const r=bench.predict(v,false);
    const f=lab.flow(v,r,'decode');
    return {
      v, model:title(v), total:r.total, minimum:r.minimum, feasible:r.feasible,
      source:!r.feasible?'용량 부족':r.decode.absent?'첫 토큰만':r.decode.calibrated?'엔진 보간':r.decode.ioGB?'I/O 추정':'이론 상한',
      ttft:r.ttft, elapsed:r.elapsed, per:r.decode.tps ? r.decode.tps/v.batch : null,
      all:r.decode.tps, pre:r.prefill.tps, end:r.endTPS, io:f ? f.ssd.gb*1000 : null,
      bound:f ? ({compute:'Compute',dram:'DRAM',ssd:device(v)})[f.dominant] : '—'
    };
  }
  const axes={memory:'DRAM · GB',ssdBW:'Storage · GB/s',peak:'Compute · TOPS',bw:'DRAM · GB/s',qd:'Queue depth',lat:'Latency · µs',batch:'Batch'};
  function values(key,text) {
    const [min,max]=lab.limits[key];
    const list=String(text).trim().split(/[,\s]+/).map(Number);
    if(!String(text).trim() || list.length>64 || list.some(x=>!Number.isFinite(x)||x<min||x>max||(['qd','batch'].includes(key)&&!Number.isInteger(x))))
      throw Error(axes[key]+' 범위 '+min+'–'+max+' · 최대 64개');
    return [...new Set(list)].sort((a,b)=>a-b);
  }
  function plan(v, spec) {
    const goal=spec.mode==='goal';
    if(goal && (v.mode!=='e2e'||v.output<2)) throw Error('목표 탐색은 End-to-End, 출력 2토큰 이상에서 사용할 수 있습니다.');
    if(goal && ![spec.speed,spec.first].every(n=>Number.isFinite(n)&&n>0))throw Error('목표 속도와 첫 토큰 시간을 양수로 입력하세요.');
    const keys=goal?['memory','ssdBW','peak']:[spec.axis];
    if(!Object.hasOwn(axes,keys[0]))throw Error('분석할 항목을 선택하세요.');
    const grid=keys.map(k=>values(k,spec[k]));
    const count=grid.reduce((a,b)=>a*b.length,1);
    if(count>2048 || count*(v.output+Math.ceil(lab.request(v).fresh/Math.max(1,Math.floor(v.budget/Math.max(v.batch,...(keys[0]==='batch'?grid[0]:[]))))))>12000000)
      throw Error('계산량이 많습니다. 후보 수를 줄이거나 출력 길이를 줄이세요.');
    const rows=[];
    function visit(state,i){
      if(i<keys.length) {
        for(const value of grid[i])visit({...state,[keys[i]]:value},i+1);
        return;
      }
      const p=point(state);
      p.pass=!!(goal && p.per>=spec.speed && p.ttft!==null && p.ttft<=spec.first);
      rows.push(p);
    }
    visit(v,0);
    // Sorted nested loops: smaller DRAM, then storage bandwidth, then TOPS.
    const best=rows.find(x=>x.pass);
    return {rows,best,goal};
  }
  function events(v,r) {
    if(!r.itl)return null;
    const gaps=lab.intervals(true);
    let state=v.seed,count=0;
    const hasLoads=r.decode.events.some(e=>e.kind==='ple-read');
    r.itl.samples.forEach((ms,i)=>{
      // Seeded two-point tail stress. One potential stall per step with storage service.
      state=state*16807%2147483647;
      const eligible=r.decode.ioGB>0 && (hasLoads || !r.windowed || i%v.repick===0);
      const stall=eligible && state/2147483647 < v.shockPct/100;
      if(stall)count++;
      gaps.add((ms+(stall?v.shockMs:0))/1000);
    });
    return {...r,itl:gaps.stats(),stallCount:count};
  }
  // IFP keeps the full PLE in DRAM. Reserve old KV as capacity only, since
  // the separate teaching model evaluates the new prompt and its decode.
  function batch(v,r) {
    const kvPerStep=r.kv/r.length;
    const buffersGB=v.workspace+kvPerStep*r.start;
    const kv=kvPerStep*(r.fresh+v.output-1);
    const available=v.memory-r.trunk-r.table-buffersGB-kv;
    const cacheGB=Math.max(r.bank/r.m.experts/r.m.layers,Math.min(r.bank,available));
    const residentPct=Math.min(100,100*cacheGB/r.bank);
    const hit=residentPct>=100-1e-9?100:(v.hitPct<0?residentPct:v.hitPct);
    return {batch:v.batch,prompt:r.fresh,layers:r.m.layers,experts:r.m.experts,active:r.m.active,
      expertM:r.bank*8000/(v.bits*r.m.layers*r.m.experts),sharedB:(r.trunk+r.table)*8/v.bits,
      bits:v.bits,decodeTops:v.peak,prefillTops:v.peak,dramBW:v.bw,dramUse:100,dramGB:v.memory,
      ufs:v.ssdBW,cacheGB,buffersGB,kvKB:kvPerStep*1e6/v.batch*({fp16:1,int8:2,int4:4})[v.kvFormat],
      kvFormat:v.kvFormat,sharing:v.sharing,window:v.model==='custom'?v.repick:1,
      hit,initialHit:v.cacheMode==='cold'?0:hit,startup:0,
      predictorMs:v.model==='custom'?v.predictor*0.002/v.peak:0,output:v.output};
  }
  function serving(v,r) {
    return {layers:r.m.layers,experts:r.m.experts,active:r.m.active,
      esize:r.bank*1000/(1.03*r.m.layers*r.m.experts),resident:r.trunk+r.table,
      host:v.memory,dramBW:v.bw,ssdBW:v.ssdBW,lat:v.lat,qd:v.qd,prompt:r.fresh,
      output:v.output,context:r.start,kv:r.kv*1e6/(v.batch*r.length),conc:v.batch,
      reserve:v.workspace,cold:Number(v.mode==='e2e'&&v.cacheMode==='cold')};
  }
  function csv(rows) {
    const headers=['scenario','model_name','feasible','decode_basis','prefill_total_tok_s','decode_per_request_tok_s',
      'decode_total_tok_s','ttft_s','e2e_s','e2e_total_tok_s','read_MB_per_decode_step','minimum_GB','dominant',...Object.keys(lab.defaults)];
    const cell=x=>{
      const t=String(x??'');
      return '"'+(typeof x==='string'&&/^\s*[=+@-]/.test(t)?"'":'')+t.replaceAll('"','""')+'"';
    };
    return [headers,...rows.map(p=>[p.name,p.model,p.feasible,p.source,p.pre,p.per,p.all,p.ttft,p.elapsed,p.end,p.io,
      p.minimum,p.bound,...Object.keys(lab.defaults).map(k=>p.v[k])])].map(row=>row.map(cell).join(',')).join('\r\n');
  }
  return {device,title,sharedSize,topology,batch,point,plan,events,axes,serving,csv};
})();
if(typeof module!=='undefined')module.exports=Experiments;
