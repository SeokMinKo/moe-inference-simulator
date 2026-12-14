'use strict';
// Same equations for interactive use, saved scenarios and worker-side planning.
const Experiments = (() => {
  const lab = typeof module === 'undefined' ? Lab : require('./diagnosis.js');
  const bench = typeof module === 'undefined' ? Bench : require('./benchmarks.js');
  const hw=typeof module==='undefined'?Hardware:require('./hardware.js');
  const device=hw.device;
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
  const version='lab-2.0';
  function vary(v,key,value){
    const state={...v,[key]:value};
    if(key==='ssdBW'&&v.randomBW)
      state.randomBW=Math.min(lab.limits.randomBW[1],v.randomBW*value/v.ssdBW);
    return state;
  }
  function sensitivity(v) {
    const r=lab.diagnose(v,false);
    return ['bw','ssdBW','peak'].map(key=>{
      const value=Math.min(lab.limits[key][1],v[key]*1.1);
      const next=lab.diagnose(vary(v,key,value),false);
      return {key,value,per:next.decode.tps?next.decode.tps/v.batch:null,
        gain:r.decode.tps&&next.decode.tps?100*(next.decode.tps/r.decode.tps-1):null,
        first:next.ttft};
    }).sort((a,b)=>b.gain-a.gain);
  }
  // Exact rolling peaks for equal-size, non-overlapping rectangular service intervals.
  // The derivative of the integral changes sign at a service end or a window start.
  function rolling(starts,ms,mb,width) {
    if(!starts.length||!mb||!ms)return 0;
    let i=0,j=0,peak=0;
    for(let k=0;k<starts.length;k++){
      const end=starts[k]+ms;
      while(i<k&&starts[i]+ms<=end-width)i++;
      peak=Math.max(peak,(k-i+1)*ms-Math.max(0,end-width-starts[i]));
      j=Math.max(j,k);
      while(j+1<starts.length&&starts[j+1]<starts[k]+width)j++;
      peak=Math.max(peak,(j-k+1)*ms-Math.max(0,starts[j]+ms-starts[k]-width));
    }
    return Math.min(width,peak)*mb/(width*ms);
  }
  function bursts(v,r){
    const d=r.decode,b=d.burst;
    if(!r.itl||!b)return null;
    const {mb,ms,requests}=b;
    const starts=[],normal=lab.intervals(),refresh=lab.intervals();
    const period=r.windowed?v.repick:1;
    let at=0,minGap=Infinity,prev=null;
    for(let i=0;i<r.itl.samples.length;i++){
      const gap=r.itl.samples[i];
      if(i%period===0){
        if(prev!==null)minGap=Math.min(minGap,at-prev);
        prev=at;starts.push(at);refresh.add(gap/1000);
      }else normal.add(gap/1000);
      at+=gap;
    }
    const peak=Object.fromEntries([1,10,100].map(w=>[w,rolling(starts,ms,mb,w)]));
    const qd=Math.max(0,...b.events.map(e=>e.qd));
    const cap=r.bank*d.union/r.m.experts*(v.model==='glm'?1+28/78:1);
    const hit=Math.max(0,1-(b.events.find(e=>e.kind==='expert-demand-read')?.gb||0)/cap);
    return {count:starts.length,mb,ms,requests,qd,hit,peak,period,normal:normal.stats(),refresh:refresh.stats(),
      minGap:Number.isFinite(minGap)?minGap:null,peakIOPS:ms?requests*1000/ms:0,events:b.events};
  }
  function repeats(v,r,runs=32){
    if(!r.itl)return null;
    if(!Number.isInteger(runs)||runs<2||runs>100)throw Error('반복 횟수는 2–100회입니다.');
    const stats=[],deadline=1000/Math.max(1e-12,r.decode.tps/v.batch);
    let delays=0,late=0;
    const period=r.windowed?v.repick:1,ms=r.decode.burst.ms;
    for(let i=0;i<runs;i++){
      const z=events({...v,seed:1+(v.seed-1+i*104729)%2147483646},r);
      stats.push(z.itl.p99);delays+=z.stallCount;
      for(let j=0;j<z.itl.count;j+=period)
        if(ms+z.itl.samples[j]-r.itl.samples[j]>deadline*period+1e-8)late++;
    }
    const mean=stats.reduce((a,b)=>a+b,0)/runs;
    const half=1.96*Math.sqrt(stats.reduce((a,b)=>a+(b-mean)**2,0)/(runs*(runs-1)));
    return {runs,mean,half,delays,late,deadline:deadline*period,n:runs*Math.ceil(r.steps/period)};
  }
  function bridge(v,r=bench.predict(v)){
    const b=bursts(v,r);
    // Match the defaults of the automatic unified Colibri placement on import.
    const kv=r.kv/r.length*(r.start+r.fresh+v.output);
    const fixed=r.trunk+r.table+v.workspace+3.8;
    const altCache=Math.max(0,Math.min(r.bank,.8*v.memory-fixed-kv));
    return {ttft:r.ttft,cache:r.cache,per:r.decode.tps?r.decode.tps/v.batch:null,total:r.endTPS,
      firstRead:r.prefill.ioGB,load:r.startupGB,decodeRead:r.steps*r.decode.ioGB,kv,fixed,altCache,
      min:Math.ceil((fixed+kv)/.8),blocked:fixed>v.memory*.97,feasible:r.feasible,
      count:b?.count,mb:b?.mb,ms:b?.ms,p99:r.itl?.p99,peak:b?.peak[10],fresh:r.fresh,
      burstRows:b?r.itl.samples.map((n,i)=>[i+2,n,i%b.period===0?b.mb:0]).filter(a=>a[2]>0).slice(0,128):[]};
  }
  function inverse(v,spec){
    const speed=Number(spec.speed),first=Number(spec.first);
    if(!(speed>0&&first>0&&v.mode==='e2e'&&v.output>1))throw Error('목표를 양수로 입력하세요.');
    const profile=typeof module==='undefined'?IoProfile:require('./io-profile.js');
    function run(patch){
      const state={...v,...patch},r=lab.diagnose(state,false);
      const per=r.decode.tps?r.decode.tps/state.batch:null;
      return {patch,per,first:r.ttft,ok:per>=speed&&r.ttft!=null&&r.ttft<=first};
    }
    const grid={
      memory:[4,6,8,10,12,14,16,18,20,22,24,28,32,36,40,48,64,80,96,128,192,256,384,512,768,1024,2048,4096],
      bw:[16,32,48,64,68,80,85,96,100,120,136,150,170,200,256,300,400,512,800,1024,2048,4096],
      ssdBW:[.25,.5,1,1.5,2,2.5,3,3.5,4,4.5,5,6,7,8,10,12,14,16,20,24,28,32],
      hitPct:[0,10,20,30,40,50,60,70,75,80,85,90,92,95,97,98,99,100],
      lat:[2000,1000,750,500,400,300,250,200,150,120,100,80,60,50,40,30,20,10,5,1,0]};
    for(const key of ['bw','ssdBW']){
      const max=lab.limits[key][1];
      while(grid[key].at(-1)<max)grid[key].push(Math.min(max,grid[key].at(-1)*2));
    }
    if(v.model==='custom')grid.repick=[1,2,4,8,16,32,64,128,256,512].filter(n=>n<=v.output);
    const result=lab.diagnose(v,false);
    const floors=[];
    for(const [key,values] of Object.entries(grid)){
      // Residency bypasses the hit override, and fio supplies an inclusive service time.
      if((key==='hitPct'&&result.spill<=1e-10)||(key==='lat'&&(v.curve||!result.ssdGB))){
        floors.push({key,na:true,value:null,candidates:[]});
        continue;
      }
      const candidates=[...new Set([...values,...(v[key]>=0?[v[key]]:[])])].sort((a,b)=>key==='lat'?b-a:a-b);
      const row=candidates.find(n=>run(vary(v,key,n)).ok);
      floors.push({key,value:row??null,candidates});
    }
    const drives=device(v)==='UFS'?['UFS 4.1','UFS 5.0']:['Client PCIe 4','Client PCIe 5','Enterprise PCIe 5'];
    const changes=[['현재 설정',{}],...(v.memory<=4092?[['DRAM +4 GB',{memory:v.memory+4}]]:[]),
      ...drives.map(name=>{
        const [ssdBW,lat,qd,readKB]=profile.drives[name];return [name,{ssdBW,lat,qd,readKB,randomBW:0,curve:''}];
      })].map(([name,patch])=>({name,...run(patch)}));
    return {floors,changes,lead:result.feasible?Math.ceil(result.decode.burst.ms*speed/1000):null};
  }
  function point(v) {
    const r=bench.predict(v), b=bursts(v,r);
    const f=lab.flow(v,r,'decode');
    return {
      p95:r.itl?.p95??null,p99:r.itl?.p99??null,max:r.itl?.max??null,count:b?.count??null,
      hit:b?b.hit*100:null,peak1:b?.peak[1]??null,peak10:b?.peak[10]??null,peak100:b?.peak[100]??null,
      burst:b?.mb??null,preGB:r.feasible?r.prefill.ioGB:null,decGB:r.feasible?r.decode.ioGB*r.steps:null,
      read:r.ssdGB,free:r.feasible?Math.max(0,v.memory-r.total):null,energy:v.watts&&r.elapsed?v.watts*r.elapsed:null,
      v, model:title(v), total:r.total, minimum:r.minimum, feasible:r.feasible,
      source:!r.feasible?'용량 부족':r.decode.absent?'첫 토큰만':r.decode.calibrated?'엔진 보간':r.decode.ioGB?'I/O 추정':'이론 상한',
      ttft:r.ttft, elapsed:r.elapsed, per:r.decode.tps ? r.decode.tps/v.batch : null,
      all:r.decode.tps, pre:r.prefill.tps, end:r.endTPS, io:f ? f.ssd.gb*1000 : null,
      bound:f ? ({compute:'Compute',dram:'DRAM',ssd:device(v)})[f.dominant] : '—'
    };
  }
  const axes={memory:'DRAM · GB',ssdBW:'Storage · GB/s',peak:'Compute · TOPS',bw:'DRAM · GB/s',qd:'Queue depth',lat:'Latency · µs',batch:'Batch',hitPct:'Expert hit · %',repick:'Repick · tokens',overlap:'Overlap · %',prefetch:'On-time · %'};
  function values(key,text) {
    const [min,max]=lab.limits[key];
    const list=String(text).trim().split(/[,\s]+/).map(Number);
    if(!String(text).trim() || list.length>64 || list.some(x=>!Number.isFinite(x)||x<min||x>max||(['qd','batch','repick'].includes(key)&&!Number.isInteger(x))))
      throw Error(axes[key]+' 범위 '+min+'–'+max+' · 최대 64개');
    return [...new Set(list)].sort((a,b)=>a-b);
  }
  function plan(v, spec) {
    const goal=spec.mode==='goal';
    if(goal && (v.mode!=='e2e'||v.output<2)) throw Error('목표 탐색은 End-to-End, 출력 2토큰 이상에서 사용할 수 있습니다.');
    if(goal && ![spec.speed,spec.first].every(n=>Number.isFinite(n)&&n>0))throw Error('목표 속도와 첫 토큰 시간을 양수로 입력하세요.');
    const keys=goal?['memory','ssdBW','peak']:[spec.axis];
    if(!Object.hasOwn(axes,keys[0]))throw Error('분석할 항목을 선택하세요.');
    if(keys[0]==='repick' && v.model!=='custom')throw Error('Repick은 Custom MoE에서 변경하세요.');
    const grid=keys.map(k=>values(k,spec[k]));
    const count=grid.reduce((a,b)=>a*b.length,1);
    if(count>2048 || count*(v.output+Math.ceil(lab.request(v).fresh/Math.max(1,Math.floor(v.budget/Math.max(v.batch,...(keys[0]==='batch'?grid[0]:[]))))))>12000000)
      throw Error('계산량이 많습니다. 후보 수를 줄이거나 출력 길이를 줄이세요.');
    const rows=[];
    function visit(state,i){
      if(i<keys.length) {
        for(const value of grid[i])visit(vary(state,keys[i],value),i+1);
        return;
      }
      const p=point(state);
      p.pass=!!(goal && p.per>=spec.speed && p.ttft!==null && p.ttft<=spec.first);
      rows.push(p);
    }
    visit(v,0);
    // Sorted nested loops: smaller DRAM, then storage bandwidth, then TOPS.
    const best=rows.find(x=>x.pass);
    return {rows,best,goal,advice:goal?inverse(best?.v||v,spec):null};
  }
  function events(v,r) {
    if(!Number.isInteger(v.seed)||v.seed<1||v.seed>lab.limits.seed[1])throw RangeError('seed 범위를 확인하세요.');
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
  // PLE consumes capacity. Packed bytes and logical parameter counts are independent.
  function batch(v,r) {
    v=hw.effective(v);
    const kvPerStep=r.kv/r.length;
    const buffersGB=v.workspace+r.table;
    const kv=kvPerStep*(r.start+r.fresh+v.output-1);
    const available=v.memory-r.trunk-buffersGB-kv;
    const bankB=r.table ? (r.m.total-r.m.activeB)/(1-r.m.active/r.m.experts) : r.bank*8/v.bits;
    const sharedB=r.table ? r.m.total-bankB : r.trunk*8/v.bits;
    const kvKB=kvPerStep*1e6/v.batch*({fp16:1,int8:2,int4:4})[v.kvFormat];
    const cacheGB=Math.max(r.bank/r.m.experts/r.m.layers,Math.min(r.bank,available));
    const residentPct=Math.min(100,100*cacheGB/r.bank);
    const hit=residentPct>=100-1e-9?100:(v.hitPct<0?residentPct:v.hitPct);
    return {batch:v.batch,prompt:r.fresh,layers:r.m.layers,experts:r.m.experts,active:r.m.active,
      expertM:bankB*1000/(r.m.layers*r.m.experts),sharedB,
      expertPacking:r.bank*8/(v.bits*bankB),sharedPacking:sharedB?r.trunk*8/(v.bits*sharedB):1,
      priorContext:r.start,labModel:v.model,labReferenceKB:kvKB,
      bits:v.bits,decodeTops:v.peak,prefillTops:v.peak,dramBW:v.bw,dramUse:100,dramGB:v.memory,
      ufs:v.ssdBW,cacheGB,buffersGB,kvKB,
      kvFormat:v.kvFormat,sharing:v.sharing,window:v.model==='custom'?v.repick:1,
      hit,initialHit:v.cacheMode==='cold'?0:hit,startup:0,
      predictorMs:v.model==='custom'?v.predictor*0.002/v.peak:0,output:v.output};
  }
  function serving(v,r) {
    v=hw.effective(v);
    const discrete=['rtx5090','rtxpro6000','r9700','w7900'].includes(v.system);
    const servingId=hw.COMPUTE[v.system]?.servingId;
    // A discrete device supplies no host specification. Keep the Serving host controls.
    const placement=discrete?{arch:'discrete',vram:v.memory}:{arch:'unified',host:v.memory,dramBW:v.bw};
    return {...placement,...(servingId?{servingId}:{}),layers:r.m.layers,experts:r.m.experts,active:r.m.active,
      esize:r.bank*1000/(1.03*r.m.layers*r.m.experts),resident:r.trunk+r.table,
      ssdBW:Math.min(v.ssdBW,v.randomBW||v.ssdBW),lat:v.lat,qd:v.qd,prompt:r.fresh,
      output:v.output,context:r.start,kv:r.kv*1e6/(v.batch*r.length),conc:v.batch,
      reserve:v.workspace,cold:Number(v.mode==='e2e'&&v.cacheMode==='cold')};
  }
  function csv(rows) {
    const metrics={p95:'itl_p95_ms',p99:'itl_p99_ms',max:'itl_max_ms',count:'selection_count',hit:'hit_pct',peak1:'peak_1ms_GB_s',peak10:'peak_10ms_GB_s',peak100:'peak_100ms_GB_s',burst:'burst_MB',preGB:'prefill_GB',decGB:'decode_GB',read:'total_GB',free:'free_GB',energy:'energy_J'};
    const headers=['scenario','model_name','feasible','decode_basis','prefill_total_tok_s','decode_per_request_tok_s',
      'decode_total_tok_s','ttft_s','e2e_s','e2e_total_tok_s','read_MB_per_decode_step','minimum_GB','dominant','engine_version',...Object.values(metrics),...Object.keys(lab.defaults)];
    const cell=x=>{
      const t=String(x??'');
      return '"'+(typeof x==='string'&&/^\s*[=+@-]/.test(t)?"'":'')+t.replaceAll('"','""')+'"';
    };
    return [headers,...rows.map(p=>[p.name,p.model,p.feasible,p.source,p.pre,p.per,p.all,p.ttft,p.elapsed,p.end,p.io,
      p.minimum,p.bound,p.version||version,...Object.keys(metrics).map(k=>p[k]),...Object.keys(lab.defaults).map(k=>p.v[k])])].map(row=>row.map(cell).join(',')).join('\r\n');
  }
  return {sensitivity,rolling,bursts,bridge,repeats,inverse,version,device,title,sharedSize,topology,batch,point,plan,events,axes,serving,csv};
})();
if(typeof module!=='undefined')module.exports=Experiments;
