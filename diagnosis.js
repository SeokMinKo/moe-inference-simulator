'use strict';
function locate(peak, bw, oi, achieved, bytes, budget) {
  const fit = (oi * bw) / (1000 * peak);
  const pressure = bytes / budget;
  const region =
    pressure > 1
      ? fit >= 1
        ? 'Memory-limited'
        : 'Offload-required'
      : fit >= 1
        ? 'Good match'
        : 'Bandwidth-bound';
  return { fit, pressure, hMem: Math.max(0, 1 - fit), hComp: Math.max(0, 1 - achieved / peak), region };
}

const Lab = (() => {
  const profile=typeof module==='undefined'?IoProfile:require('./io-profile.js');
  const math = typeof module === 'undefined' ? { labKVGeometry, expertUnion } : require('./model.js');
  const Storage =
    typeof module === 'undefined' ? StorageResource : require('./serving/core.js').StorageResource;
  // Parameter counts in billions. Total includes routed bank, excludes auxiliary tables.
  const models = {
    qwen: {
      name: 'Qwen4-35B-A3B',
      total: 35,
      activeB: 3.8,
      layers: 40,
      experts: 256,
      active: 8,
      note: '40 layers · 8/256 · 20.5B PLE',
      source: 'https://huggingface.co/Qwen/Qwen4-35B-A3B',
    },
    ink: {
      name: 'Inkling',
      total: 975,
      activeB: 41,
      layers: 64,
      experts: 256,
      active: 6,
      note: '66 layers · 6/256 · SWA 512',
      source: 'https://thinkingmachines.ai/inkling/',
    },
    glm: {
      name: 'GLM-5.4',
      total: 750,
      activeB: 40,
      layers: 75,
      experts: 256,
      active: 8,
      note: '28 layers × 2 · GLM-5 기반 추정',
      source: 'https://z.ai/blog/glm-5.4?lang=en',
    },
    m4: {
      name: 'MiniMax-M4',
      total: 2740,
      activeB: 66,
      layers: 64,
      experts: 384,
      active: 4,
      note: '68 layers · 4/384 · MSA2',
      source: 'https://arxiv.org/html/2612.11484v1',
    },
    mini: {
      name: 'MiniMax-M3.1-Flash',
      total: 428,
      activeB: 23,
      layers: 57,
      experts: 128,
      active: 4,
      note: '60 layers · 4/128 · MSA',
      source: 'https://huggingface.co/MiniMaxAI/MiniMax-M3.1-Flash',
    },
  };
  const hw=typeof module==='undefined'?Hardware:require('./hardware.js');
  const systems=hw.systems;
  function systemName(v) {
    const preset=systems[v.system],compute=hw.COMPUTE[v.system],ram=hw.MEM[v.ram];
    const family=({edge:'Mobile',large:'Unified',custom:'Custom'})[v.system]||hw.names[v.system]||preset?.name;
    const changed=hw.rate(hw.precisionFor(v.system,v.precision))!==v.peak||preset&&['memory','bw'].some(k=>preset[k]!==v[k]);
    const adjusted=ram&&(v.memory!==ram.capacity||v.bw!==ram.bw);
    return [family,ram?.platform?null:ram?.name,v.memory+' GB',hw.precisionFor(v.system,v.precision).label,changed||adjusted?'Custom':''].filter(Boolean).join(' · ');
  }
  function modelFor(v) {
    if (v.model !== 'custom') return models[v.model];
    const {totalB,sharedB,layers,experts,topK,predictor,repick} = v;
    return {name:'Custom MoE',total:totalB,activeB:sharedB+(totalB-sharedB)*topK/experts,
      layers, experts, active:topK, note:layers+' layers · '+topK+'/'+experts+' · '+predictor+'M predictor / '+repick+' tok'};
  }
  const defaults = {
    model: 'qwen',
    system: 'halo',precision:'fp16',ram:'auto',offload:'auto',bwEff:100,computeEff:100,
    engine: 'gufo',
    bits: 4,
    batch: 1,
    prompt: 2048,
    depth: 8192,
    output: 128,
    kvFormat: 'fp16',
    sharing: 1,
    ssdBW: 5,
    lat: 80,
    qd: 16,
    memory: 128,
    bw: 256,
    peak: 60,
    workspace: 2,
    pressure: 'total',
    mode: 'benchmark',
    cacheMode: 'warm',
    prefixPct: 75,
    budget: 8192,
    clients: 8,
    totalB:30, sharedB:2, layers:48, experts:128, topK:8, predictor:300, repick:32, kvKB:192,
    attnWidth:0, attnLayers:48,
    readKB:0, randomBW:0, hitPct:-1, overlap:0, prefetch:100, pleLocal:0,
    shockPct:2, shockMs:12, seed:42, watts:0, curve:"",
  };
  const limits = {
    watts:[0,1000000],...hw.labRanges,
    batch: [1, 64],
    prompt: [1, 1000000],
    depth: [0, 1000000],
    output: [1, 65536],
    prefixPct: [0, 99],
    budget: [64, 131072],
    clients: [1, 128],
    totalB:[0.001,10000], sharedB:[0,9999], layers:[1,500], experts:[2,4096], topK:[1,4095],
    predictor:[0,100000], repick:[1,65536], kvKB:[0.001,1000000],
    attnWidth:[0,131072], attnLayers:[1,1024],
    readKB:[0,1048576], randomBW:[0,1000], hitPct:[-1,100], overlap:[0,100],
    prefetch:[0,100], pleLocal:[0,100], shockPct:[0,100], shockMs:[0,1000000], seed:[1,2147483646],
    lat: [0, 100000],
    qd: [1, 4096],
    peak: [hw.PEAK_MIN, hw.PEAK_MAX],
    workspace: [0, 4096],
  };
  const invalid = (message,...fields) => Object.assign(new RangeError(message),{fields});
  function validate(v) {
    for (const [k, [lo, hi]] of Object.entries(limits)) {
      if (
        !Number.isFinite(v[k]) ||
        v[k] < lo ||
        v[k] > hi ||
        (['bwEff','computeEff','batch', 'prompt', 'depth', 'output', 'qd', 'budget', 'clients', 'layers', 'experts', 'topK', 'repick', 'seed','attnWidth','attnLayers'].includes(k) &&
          !Number.isInteger(v[k]))
      )
        throw invalid(k + ' · ' + lo + ' – ' + hi,k);
    }
    for (const [k, values] of Object.entries({
      mode: ['benchmark', 'e2e'],
      cacheMode: ['cold', 'warm', 'prefix', 'turn'],
      model: [...Object.keys(models), "custom"],
      system: Object.keys(hw.COMPUTE),precision:Object.keys(hw.formats),
      ram:['auto',...hw.ramIDs],offload:['auto',...hw.flashIDs],
      engine: ['gufo', 'gufo-http', 'llama', 'raw'],
      bits: [4, 8, 16],
      sharing: [0, 1, 2],
      kvFormat: ['fp16', 'int8', 'int4'],
      pressure: ['weights', 'kv', 'total'],
    })) {
      if (!values.includes(v[k])) throw invalid(k + ' 설정을 확인하세요.',k);
    }
    if (v.hitPct < 0 && v.hitPct !== -1) throw invalid('Hit · -1 (자동) 또는 0–100%','hitPct');
    if (v.model === 'custom' && v.sharedB >= v.totalB)
      throw invalid('공통 파라미터는 전체보다 작아야 합니다.','sharedB','totalB');
    if (v.model === 'custom' && v.topK >= v.experts)
      throw invalid('Top-K는 Expert 수보다 작아야 합니다.','topK','experts');
    if (request(v).length > 1048576)
      throw invalid('컨텍스트 길이가 1,048,576토큰을 초과했습니다.','prompt','output','depth');
  }

  const profiles = {
    SISO: [128, 128],
    SILO: [128, 4096],
    LISO: [4096, 128],
    LILO: [4096, 4096],
    'LISO 8K': [8192, 128],
    'LISO 128K': [131072, 128],
    'LISO 256K': [262144, 128],
    Agent: [16384, 512],
    Coding: [32768, 4096],
    'Long RAG': [65536, 512],
    'Long Reasoning': [8192, 16384],
  };
  const profileFor = (v) =>
    Object.keys(profiles).find((k) => profiles[k][0] === v.prompt && profiles[k][1] === v.output) || 'Custom';

  function request(v) {
    const connected = v.mode === 'e2e';
    const prior = !connected || v.cacheMode === 'turn' ? v.depth : 0;
    const hit = connected && v.cacheMode === 'prefix' ? Math.floor((v.prompt * v.prefixPct) / 100) : 0;
    return {
      connected,
      prior,
      fresh: v.prompt - hit,
      start: prior + hit,
      steps: connected ? v.output - 1 : v.output,
      length: prior + (connected ? v.prompt + v.output - 1 : Math.max(v.prompt, v.output)),
    };
  }
  function prepare(v) {
    validate(v);
    v=hw.effective(v);
    const points=profile.decode(v.curve);
    const req = request(v),
      geo = math.labKVGeometry(v);
    const m = modelFor(v),
      q = v.model === 'qwen',
      batch = v.batch;
    const artifact = q && v.bits !== 16;
    const table = q ? { 4: 11.5, 8: 21.8, 16: 41 }[v.bits] : 0;
    const predGB = v.model === 'custom' ? v.predictor * v.bits / 8000 : 0;
    const weights = predGB + (artifact ? (v.bits === 4 ? 36.2 : 62.3) : (m.total * v.bits) / 8 + table);
    // Infer a bank + common trunk from full and single-token traffic. Do not stream the entire PLE.
    const activeGB = artifact ? (v.bits === 4 ? 3.14 : 4.3) : (m.activeB * v.bits) / 8;
    const bank = (weights - table - predGB - activeGB) / (1 - m.active / m.experts);
    const trunk = weights - table - bank;
    const repeat = v.model === 'glm' ? 1 + 28 / 78 : 1;
    const state = q ? (30 * 32 * 128 * 128 * 4) / 1e9 : 0; // FP32 Gated DeltaNet recurrent state
    const kv = (geo.size(req.length) + state) * batch;
    const total = weights + kv + v.workspace;
    const free = v.memory - v.workspace - kv - trunk;
    const cache = Math.max(0, Math.min(bank, free));
    const spill = Math.max(0, bank - cache);
    const tableMiss = table ? Math.min(1, Math.max(0, total - v.memory) / table) : 0;
    const windowed = v.model === 'custom' && v.repick > 1 && req.steps > 0;
    const selectedGB = bank * math.expertUnion({...m, sharing:v.sharing},batch)/m.experts;
    const minimum = trunk + kv + v.workspace + (windowed ? selectedGB : bank / m.experts / m.layers);
    const feasible = v.memory + 1e-10 >= minimum;
    const cold = req.connected && v.cacheMode === 'cold' && feasible;
    const startupGB = cold ? trunk + cache + table * (1 - tableMiss) : 0;
    const startup = new Storage({ qd: v.qd, ssdBW: Math.min(v.ssdBW, v.bw), lat: v.lat });
    startup.reserveGB(startupGB, 0, 'resident-load');
    const startupSec = startup.busy / 1000;
    const pressureGB = { weights, kv, total }[v.pressure];
    // Each new query sees all earlier positions and itself. QK and AV cost
    // two multiply-adds per head dimension. Projection weights are in activeB.
    const perPair = v.model === 'custom' ? 4*v.attnLayers*v.attnWidth/1e9 : 0;
    const attention = (prior,n) => perPair*n*(prior+(n+1)/2);
    function path(tokens, prefill, decoders = 0, refresh = true, renewals = refresh && !prefill ? tokens : 0) {
      let union = math.expertUnion({ ...m, sharing: prefill ? 1 : v.sharing }, tokens);
      if (prefill && decoders && v.sharing !== 1) {
        // Independent prompt picks fill any slots outside the decode union.
        const fixed = math.expertUnion({ ...m, sharing: v.sharing }, decoders);
        const miss = (1 - m.active / m.experts) ** (tokens - decoders);
        union = Math.ceil(m.experts - (m.experts - fixed) * miss - 1e-9);
      }
      const selected = (bank * union) / m.experts;
      const lookup = q ? (tokens * 2048 * 2) / 1e9 : 0; // One 2048-wide embedding at layer 2
      const predict = renewals>0 && v.model === 'custom';
      // Mixed steps use weights for every request, but only new selections fetch experts.
      const fetching=windowed ? (prefill ? Math.min(union, math.expertUnion({...m,sharing:1},tokens-decoders)+
        (renewals?math.expertUnion({...m,sharing:v.sharing},renewals):0)) :
        (renewals?math.expertUnion({...m,sharing:v.sharing},renewals):0)) : union;
      const demand=bank*fetching/m.experts;
      const work = 2 * (tokens*m.activeB*repeat + (predict ? renewals*v.predictor / 1000 : 0));
      const weightTraffic = (trunk - predGB + selected) * repeat + lookup + (predict ? predGB : 0);
      const storage = new Storage({ qd:v.qd, ssdBW:Math.min(v.randomBW || v.ssdBW,v.ssdBW,v.bw), lat:v.lat });
      let requests = 0, waves = 0;
      function reserve(gb, kind, count) {
        if (!(gb > 1e-12)) return;
        const n = Math.max(1, count, v.readKB ? Math.ceil(gb * 1e6 / v.readKB) : 0);
        requests += n;
        waves += Math.ceil(n/v.qd);
        const outstanding=Math.min(n,v.qd);
        const nearest=points&&profile.closest(points,gb*1e9/n,outstanding);
        const extrapolated=!!nearest&&!profile.inRange(nearest,gb*1e9/n,outstanding);
        const row=extrapolated?null:nearest;
        const link=Math.min(v.randomBW||v.ssdBW,v.ssdBW,v.bw);
        storage.c.ssdBW=row?Math.min(link,row.bw):link;
        // Measured throughput already includes completion latency.
        storage.c.lat=row?0:v.lat;
        const ev=storage.reserveGB(gb,0,kind,n);
        Object.assign(ev,{requests:n,qd:outstanding,bytes:gb*1e9/n,measurement:row,extrapolated:extrapolated?nearest:null});
      }
      // One cache hit cannot avoid more bytes than the selected set or resident cache.
      // Expose a locality sensitivity override only for decode, preserving full-residency behavior.
      const missed = !prefill && v.hitPct >= 0 && spill > 1e-10
        ? Math.min(spill, Math.max(demand-cache, demand*(1-v.hitPct/100), 0))
        : spill * fetching / m.experts;
      if (refresh && missed > 1e-10)
        reserve(missed*repeat, 'expert-demand-read', Math.ceil(m.layers*m.experts*missed/bank*repeat - 1e-10));
      if (tableMiss > 1e-10) {
        const pages = Math.ceil(tokens * 16 * tableMiss * (1-v.pleLocal/100));
        reserve(pages * 4096 / 1e9, 'ple-read', pages);
      }
      const baseTime=(kvGB,extra)=>Math.max((work+extra)/(1000*v.peak),(weightTraffic+kvGB)/v.bw);
      const exposed = (kvGB,extra) => {
        const io=storage.busy/1000;
        return io-Math.min(baseTime(kvGB,extra),io)*(v.overlap/100)*(v.prefetch/100);
      };
      const duration = (kvGB,extra) => {
        const overlapped=baseTime(kvGB,extra)+exposed(kvGB,extra);
        // SSD reads also write the destination DRAM, even under full DMA overlap.
        return Math.max(overlapped,(weightTraffic+kvGB+storage.gb)/v.bw);
      };
      return {
        tokens,
        union,
        work,
        weightTraffic,
        duration,exposed,
        requests, waves,
        ioGB: storage.gb,
        ioMs: storage.busy,
        events: storage.events,
      };
    }
    function summarize(segment, kvGB, seconds) {
      const { work, tokens, union, ioGB, ioMs, events, weightTraffic } = segment;
      const traffic = weightTraffic + kvGB,
        oi = work / traffic,
        ceiling = Math.min(v.peak, (v.bw * oi) / 1000);
      const tops = feasible ? work / (1000 * seconds) : 0;
      return {
        work,
        traffic,
        kvGB,
        oi,
        union,
        ceiling,
        tops,
        tokens,
        seconds: feasible ? seconds : null,
        tps: feasible ? tokens / seconds : null,
        ioGB,
        ioMs,
        events, requests:segment.requests, waves:segment.waves,
        ...locate(v.peak, v.bw, oi, tops, pressureGB, v.memory),
      };
    }
    return {
      req,
      geo,
      attention,
      path,
      summarize,
      allocation: {
        startupGB,
        startupSec,
        m,
        weights,
        bank,
        trunk,
        table,
        tableMiss,
        cache,
        spill,
        kv,
        total,
        feasible, minimum, windowed,
      },
    };
  }

  // One observation per emitted token after the first. When requests decode
  // together the same interval occurs once for every decoding sequence.
  function intervals(trace = false) {
    const frequencies = new Map();
    const samples = trace ? [] : null;
    let count = 0,
      sum = 0;
    function add(seconds, n = 1) {
      if (!n) return;
      const ms = seconds * 1000;
      if (trace) samples.push(ms);
      count += n;
      sum += ms * n;
      frequencies.set(ms, (frequencies.get(ms) || 0) + n);
    }
    function stats() {
      if (!count) return null;
      const sorted = [...frequencies.keys()].sort((a, b) => a - b);
      function percentile(p) {
        let rank = Math.ceil((count * p) / 100);
        for (const ms of sorted) {
          rank -= frequencies.get(ms);
          if (rank <= 0) return ms;
        }
      }
      return {
        count,
        mean: sum / count,
        min: sorted[0],
        p50: percentile(50),
        p95: percentile(95),
        p99: percentile(99),
        max: sorted.at(-1),
        samples,
      };
    }
    return { add, stats };
  }

  // Compute and DRAM can overlap. Their demands are not additive.
  function flow(v, r, phase) {
    v=hw.effective(v);
    const p = r[phase];
    if (!r.feasible || !p?.tps) return null;
    const load = phase === 'prefill';
    const seconds = p.tokens / p.tps + (load ? r.startupSec : 0);
    function resource(time, gb) {
      const share = Math.min(1, time / seconds);
      return {
        time,
        gb,
        share,
        level: share >= 0.7 ? 'high' : share >= 0.3 ? 'medium' : share > 0 ? 'low' : 'idle',
      };
    }
    const f = {
      seconds,
      ssd: {
        ...resource(p.ioMs / 1000 + (load ? r.startupSec : 0), p.ioGB + (load ? r.startupGB : 0)),
        exposedSec: p.exposedSec + (load ? r.startupSec : 0),
      },
      dram: resource(p.traffic / v.bw, p.traffic),
      compute: resource(p.work / (1000 * v.peak)),
    };
    f.dominant = ['ssd', 'dram', 'compute'].sort((a, b) => f[b].share - f[a].share)[0];
    return f;
  }
  // Classify before combining full chunks and tails. Their BS/QD can differ.
  function addCoverage(row, events, repeats) {
    for (const event of events)
      row[event.measurement ? 'measuredGB' : 'assumedGB'] += event.gb * repeats;
  }
  function diagnose(v, trace = true) {
    const { req, geo, attention, path, summarize, allocation } = prepare(v);
    const { start, fresh, steps, connected } = req;
    const batch = v.batch;
    // A synchronous batch shares each prefill chunk fairly across its sequences.
    const width = connected ? Math.min(fresh, Math.floor(v.budget / batch)) : fresh;
    const chunks = Math.ceil(fresh / width);
    const whole = path(Math.min(fresh, width) * batch, true);
    let preExposed=0,preRead=0,preKV = 0,
      preSeconds = 0;
    const pre = {
      tokens: fresh * batch,
      union: whole.union,
      work: 0,
      weightTraffic: 0,
      ioGB: 0,
      ioMs: 0,
      events: [], requests:0, waves:0,
    };
    const fullCount = Math.floor(fresh / width);
    const ioCoverage = {
      startup: {assumedGB:allocation.startupGB, measuredGB:0},
      prefill: {assumedGB:0, measuredGB:0},
      decode: {assumedGB:0, measuredGB:0},
    };
    const tail = fresh % width ? path((fresh % width) * batch, true) : null;
    for (const [part, count] of [
      [whole, fullCount],
      [tail, 1],
    ]) {
      if (!part || !count) continue;
      addCoverage(ioCoverage.prefill, part.events, count);
      for (const k of ['work', 'weightTraffic', 'ioGB', 'ioMs','requests','waves']) pre[k] += count * part[k];
      for (const ev of part.events) {
        const entry = pre.events.find((e) => e.kind === ev.kind);
        if (entry) {
          entry.gb += count * ev.gb;
          entry.extrapolated ||= ev.extrapolated;
        } else pre.events.push({ kind: ev.kind, gb: count * ev.gb, extrapolated:ev.extrapolated });
      }
    }
    for (let pos = 0; pos < fresh; pos += width) {
      const n = Math.min(fresh - pos, width),
        at = start + pos;
      const segment = n === width ? whole : tail;
      const kvGB = batch * (geo.read(at) + geo.write(at, n));
      preRead+=batch*geo.read(at);
      preKV += kvGB;
      const extra=batch*attention(at,n);
      preExposed+=segment.exposed(kvGB,extra);
      preSeconds += segment.duration(kvGB,extra);
    }
    const preAttention=batch*attention(start,fresh);
    pre.work+=preAttention;
    const prefill = { ...summarize(pre, preKV, preSeconds), attentionGop:preAttention,kvReadGB:preRead,kvWriteGB:Math.max(0,preKV-preRead),weightGB:pre.weightTraffic,chunks };
    prefill.exposedSec=Math.max(0,Math.min(prefill.ioMs/1000,preExposed));
    // Aggregate exact step times, including changes of regime inside the request.
    const refresh = path(batch, false);
    const reuse = allocation.windowed ? path(batch,false,0,false) : refresh;
    const dec = {...refresh};
    if (allocation.windowed) {
      const ratio = Math.ceil(steps/v.repick) / steps;
      for (const k of ['work','weightTraffic','ioGB','ioMs','requests','waves'])
        dec[k] = ratio * refresh[k] + (1-ratio) * reuse[k];
      dec.events = refresh.events.map(e=>({...e,gb:e.gb*ratio,service:e.service*ratio,end:e.end*ratio}));
    }
    const gaps = intervals(true);
    addCoverage(ioCoverage.decode, dec.events, steps);
    let decExposed=0,decRead=0,kvSum = 0,
      decodeTime = 0;
    // TG starts at its own depth. Nonlinear windows, strided writes and
    // compute/BW transitions must be evaluated before averaging.
    const decodeStart = connected ? start + fresh : start;
    for (let j = 0; j < steps; j++) {
      const at = decodeStart + j;
      const read = batch * geo.read(at);
      const bytes = read + batch * geo.write(at, 1);
      decRead += read;
      kvSum += bytes;
      const part=allocation.windowed && j%v.repick ? reuse : refresh;
      const extra=batch*attention(at,1);
      decExposed+=part.exposed(bytes,extra);
      const dt = part.duration(bytes,extra);
      if (connected && trace) gaps.add(dt);
      decodeTime += dt;
    }
    const decAttention=steps ? batch*attention(decodeStart,steps)/steps : 0;
    dec.work+=decAttention;
    const decode = steps
      ? summarize(dec, kvSum / steps, decodeTime / steps)
      : {
          absent: true,
          tps: null,
          seconds: null,
          tops: 0,
          ioGB: 0,
          ioMs: 0,
          events: [],
          traffic: 0,
          union: 0,
          region: '—',
          pressure: prefill.pressure,
        };
    decode.attentionGop=decAttention;
    decode.kvReadGB=steps?decRead/steps:0;
    decode.kvWriteGB=steps?Math.max(0,(kvSum-decRead)/steps):0;
    decode.exposedSec=steps?Math.max(0,Math.min(decode.ioMs/1000,decExposed/steps)):0;
    decode.burst={mb:refresh.ioGB*1000,ms:refresh.ioMs,requests:refresh.requests,events:refresh.events};
    decode.weightGB=steps?dec.weightTraffic:0;
    const timed = connected && allocation.feasible;
    const ttft = timed ? allocation.startupSec + prefill.seconds : null;
    const elapsed = timed ? ttft + decodeTime : null;
    const ssdGB = timed ? allocation.startupGB + prefill.ioGB + steps * decode.ioGB : null;
    return {
      ...allocation,
      ...req,
      prefill,
      decode,
      ttft,
      elapsed,
      ssdGB,
      ioCoverage: allocation.feasible ? ioCoverage : null,
      itl: timed && trace ? gaps.stats() : null,
      endTPS: timed ? (batch * v.output) / elapsed : null,
    };
  }
  // One finite burst, all clients arriving at t=0. KV capacity is reserved
  // for admitted slots only. Completion releases a slot for the next iteration.
  function schedule(v) {
    validate(v);
    if (v.mode !== 'e2e') throw RangeError('Continuous batching은 End-to-End에서 지원합니다.');
    const slots = Math.min(v.clients, v.batch);
    const { req, geo, attention, allocation, path } = prepare({ ...v, batch: slots });
    if (!allocation.feasible)
      return { tps: null, reason: '활성 슬롯의 KV와 공통 가중치가 메모리를 초과합니다.' };
    // Bound interactive work, including worst case of a tightly packed decode loop.
    if (v.clients * (v.output + Math.ceil(req.fresh / v.budget)) * slots > 4000000)
      return { tps: null, reason: '이벤트 계산 범위를 초과했습니다. 동시 요청 수나 출력 길이를 줄이세요.' };
    const waiting = [],
      tracks = [],
      segments = new Map();
    let elapsed = allocation.startupSec,
      ssdGB = allocation.startupGB;
    const gaps = intervals();
    let attentionGop=0,refreshes=0,peakTokens = 0,
      peakActive = 0,
      mixedSteps = 0,
      iterations = 0,
      prefilled = 0,
      generated = 0;
    while (tracks.length < v.clients || waiting.length) {
      while (tracks.length < v.clients && waiting.length < slots) {
        const row = {
          queue: tracks.length < slots ? 0 : elapsed,
          left: req.fresh,
          at: req.start,
          produced: 0,
        };
        tracks.push(row);
        waiting.push(row);
      }
      peakActive = Math.max(peakActive, waiting.length);
      // Decode first. Fill spare budget with FIFO prompt chunks, never
      // decoding a just-prefilled sequence during this same step.
      let extra=0,reads = 0,
        renewals=0,decodeCount = 0,
        pp = 0;
      for (const row of waiting) {
        if (row.left) continue;
        reads += geo.read(row.at) + geo.write(row.at, 1);
        extra+=attention(row.at,1);
        row.at++;
        if(!allocation.windowed || (row.produced-1)%v.repick===0)renewals++;
        row.produced++;
        decodeCount++;
      }
      for (const row of waiting) {
        if (!row.left) continue;
        const take = Math.min(row.left, v.budget - decodeCount - pp);
        if (!take) break;
        reads += geo.read(row.at) + geo.write(row.at, take);
        extra+=attention(row.at,take);
        row.at += take;
        row.left -= take;
        pp += take;
        if (!row.left) row.produced = 1;
      }
      const count = pp + decodeCount;
      refreshes+=renewals;
      const key = [pp,decodeCount,renewals].join("/");
      if (!segments.has(key)) segments.set(key, path(count, pp > 0, decodeCount, pp>0||renewals>0,renewals));
      const step = segments.get(key);
      const dt = step.duration(reads,extra);
      attentionGop+=extra;
      gaps.add(dt, decodeCount);
      elapsed += dt;
      ssdGB += step.ioGB;
      prefilled += pp;
      generated += decodeCount;
      iterations++;
      if (pp && decodeCount) mixedSteps++;
      peakTokens = Math.max(peakTokens, count);
      for (let i = waiting.length - 1; i >= 0; i--) {
        const row = waiting[i];
        if (!row.left && row.first === undefined) {
          row.first = elapsed;
          generated++;
        }
        if (row.produced === v.output) {
          row.finish = elapsed;
          waiting.splice(i, 1);
        }
      }
    }
    if (generated !== v.clients * v.output || prefilled !== v.clients * req.fresh)
      throw Error('Scheduler token mismatch');
    const mean = (fn) => tracks.reduce((sum, row) => sum + fn(row), 0) / tracks.length;
    return {
      attentionGop, refreshes,completed: tracks.length,
      itl: gaps.stats(),
      elapsed,
      ssdGB,
      peakTokens,
      peakActive,
      mixedSteps,
      iterations,
      prefilled,
      generated,
      meanTTFT: mean((r) => r.first),
      lastTTFT: Math.max(...tracks.map((r) => r.first)),
      maxQueue: Math.max(...tracks.map((r) => r.queue)),
      meanLatency: mean((r) => r.finish),
      meanTPOT: req.steps ? mean((r) => (r.finish - r.first) / req.steps) : null,
      tps: generated / elapsed,
    };
  }

  function sweep(v) {
    const cap = { edge: 4, custom: 16, halo: 16, spark: 32, large: 64 }[v.system]??(hw.mobile(v.system)?4:64);
    return [...new Set([...[1, 2, 4, 8, 16, 32, 64].filter((b) => b <= cap), v.batch])]
      .sort((a, b) => a - b)
      .map((batch) => {
        const r = diagnose({ ...v, batch }),
          d = r.decode;
        const valid = !!d.tps;
        return {
          batch,
          union: d.union,
          total: r.total,
          ioMs: valid ? d.ioMs : null,
          tps: d.tps,
          perRequest: valid ? d.tps / batch : null,
          tpot: valid ? d.seconds * 1000 : null,
          ssdBW: valid ? d.ioGB / d.seconds : null,
          ssdGB: r.ssdGB,
          bound: !valid ? '—' : {ssd:hw.device(v),dram:'DRAM',compute:'Compute'}[flow({...v,batch},r,'decode').dominant],
        };
      });
  }
  return { locate, systemName, modelFor, request, intervals, diagnose, defaults, models, systems, limits, profiles, profileFor, schedule, sweep, flow };
})();
if (typeof module !== 'undefined') module.exports = Lab;
