class EventQueue {
  constructor() {
    this.heap = [];
    this.sequence = 0;
  }
  get size() { return this.heap.length; }
  compare(a, b) { return a.time - b.time || a.sequence - b.sequence; }
  push(event) {
    const entry = { ...event, sequence: this.sequence++ };
    this.heap.push(entry);
    let index = this.heap.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (this.compare(this.heap[parent], entry) <= 0) break;
      this.heap[index] = this.heap[parent];
      index = parent;
    }
    this.heap[index] = entry;
    return entry;
  }
  peek() { return this.heap[0] || null; }
  pop() {
    if (!this.heap.length) return null;
    const first = this.heap[0];
    const last = this.heap.pop();
    if (this.heap.length) {
      let index = 0;
      while (true) {
        const left = index * 2 + 1;
        const right = left + 1;
        if (left >= this.heap.length) break;
        let child = left;
        if (right < this.heap.length && this.compare(this.heap[right], this.heap[left]) < 0) child = right;
        if (this.compare(last, this.heap[child]) <= 0) break;
        this.heap[index] = this.heap[child];
        index = child;
      }
      this.heap[index] = last;
    }
    return first;
  }
}

class SharedServingResource {
  constructor(name, bandwidthGBs = Infinity, latencyMs = 0, parallelism = 1) {
    this.name = name;
    this.bandwidthGBs = bandwidthGBs;
    this.latencyMs = latencyMs;
    this.parallelism = Math.max(1, parallelism | 0);
    this.freeAt = 0;
    this.busyMs = 0;
    this.queueMs = 0;
    this.workGB = 0;
    this.jobs = 0;
    this.phases = {};
  }
  recordPhase(phase, service, wait, gb = 0) {
    if (!phase) return;
    const stats = this.phases[phase] || { jobs: 0, workGB: 0, busyMs: 0, queueMs: 0 };
    stats.jobs++;
    stats.workGB += gb;
    stats.busyMs += service;
    stats.queueMs += wait;
    this.phases[phase] = stats;
  }
  reserveGB(gb, arrivalMs, requests = 1, phase = null, bwRatio = 1) {
    if (!(gb > EPS)) return { start: arrivalMs, end: arrivalMs, wait: 0, service: 0, gb: 0 };
    const start = Math.max(arrivalMs, this.freeAt);
    const wait = start - arrivalMs;
    const transfer = gb / Math.max(EPS, this.bandwidthGBs * bwRatio) * 1000;
    const waves = Math.ceil(Math.max(1, requests) / this.parallelism);
    const service = transfer + waves * this.latencyMs;
    const end = start + service;
    this.freeAt = end;
    this.busyMs += service;
    this.queueMs += wait;
    this.workGB += gb;
    this.jobs++;
    this.recordPhase(phase, service, wait, gb);
    return { start, end, wait, service, gb };
  }
  reserveMs(durationMs, arrivalMs, phase = null) {
    if (!(durationMs > EPS)) return { start: arrivalMs, end: arrivalMs, wait: 0, service: 0 };
    const start = Math.max(arrivalMs, this.freeAt);
    const wait = start - arrivalMs;
    const end = start + durationMs;
    this.freeAt = end;
    this.busyMs += durationMs;
    this.queueMs += wait;
    this.jobs++;
    this.recordPhase(phase, durationMs, wait);
    return { start, end, wait, service: durationMs };
  }
  snapshot() {
    return { jobs: this.jobs, workGB: this.workGB, busyMs: this.busyMs, queueMs: this.queueMs, freeAt: this.freeAt, phases: this.phases };
  }
}

function stableValue(value) {
  if (Array.isArray(value)) return `[${value.map(stableValue).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableValue(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

function simulatorProvenance() {
  const injected = globalThis.__MOE_SSD_BUILD__ && typeof globalThis.__MOE_SSD_BUILD__ === 'object'
    ? globalThis.__MOE_SSD_BUILD__
    : {};
  const readIdentity = (key, fallback) => typeof injected[key] === 'string' && injected[key] ? injected[key] : fallback;
  return Object.freeze({
    schemaVersion: readIdentity('schemaVersion', 'moe-ssd-sim/v4'),
    modelVersion: readIdentity('modelVersion', '1.6.2'),
    packageVersion: readIdentity('packageVersion', '1.6.2'),
    commit: readIdentity('commit', 'development'),
    buildVersion: readIdentity('buildVersion', 'source-tree')
  });
}

function servingRunId(config, requests, provenance = simulatorProvenance(), executionIdentity = null) {
  const identity = { provenance, config, requests };
  if (executionIdentity) identity.executionIdentity = executionIdentity;
  const text = stableValue(identity);
  const mask64 = (1n << 64n) - 1n;
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < text.length; i++) {
    hash ^= BigInt(text.charCodeAt(i));
    hash = (hash * 0x100000001b3n) & mask64;
  }
  const packageVersion = String(provenance.packageVersion || 'unknown').replace(/[^0-9A-Za-z.-]/g, '-');
  return `sim-${packageVersion}-${hash.toString(16).padStart(16, '0')}`;
}

function defaultServingRequests(config) {
  return Array.from({ length: config.conc }, (_, index) => ({ id: `request-${index + 1}`, arrivalMs: 0, output: config.output }));
}

function bigMoeCanonicalRequestError(config, requests, servingOptions) {
  if (!servingOptions || typeof servingOptions !== 'object' || Array.isArray(servingOptions) || Object.keys(servingOptions).length !== 0) {
    return 'BigMoEEdge serial v1 does not support scheduler options.';
  }
  const requestError = validateServingRequests(config, requests, servingOptions);
  if (requestError) return requestError;
  const request = requests[0];
  const keys = Object.keys(request).sort();
  if (keys.length !== 3 || keys[0] !== 'arrivalMs' || keys[1] !== 'id' || keys[2] !== 'output' ||
      request.id !== 'request-1' || request.arrivalMs !== 0 || request.output !== config.output) {
    return "BigMoEEdge serial v1 requires the canonical BigMoEEdge request: id 'request-1', arrivalMs 0, and output equal to config.output.";
  }
  return null;
}

function runSimulationConfig(config, servingOptions = {}, requestSpecs = undefined) {
  if (!config || !['colibri', 'afm3', 'bigmoe-edge'].includes(config.mode)) {
    return {
      error: `Unsupported simulation mode: ${config?.mode ?? 'missing'}`,
      errorCode: 'UNSUPPORTED_MODE'
    };
  }
  const requests = requestSpecs === undefined ? defaultServingRequests(config) : requestSpecs;
  if (config.mode === 'bigmoe-edge') {
    const requestError = bigMoeCanonicalRequestError(config, requests, servingOptions);
    if (requestError) return { error: requestError, errorCode: 'INVALID_REQUESTS' };
    const result = simulateBigMoeEdge(config);
    result.c = config;
    result.runId = servingRunId(config, requests);
    return result;
  }
  const engine = config.mode === 'afm3' ? simulateAFM : simulateColibri;
  const placedConfig = config.mode === 'colibri' ? applyColibriPlacement(config) : config;
  const requestError = validateServingRequests(placedConfig, requests, servingOptions);
  if (requestError) return { error: requestError };
  const uniform = uniformServingRequests(placedConfig, requests);
  const result = uniform ? engine(placedConfig) : traceForRequest(placedConfig, requests[0], 0);
  if (result.error || (uniform && result.oom)) {
    result.runId = servingRunId(result.c || placedConfig, requests);
    return result;
  }
  const serving = simulateServing(placedConfig, requests, servingOptions, uniform ? result : null);
  if (serving.error) {
    return {
      c: placedConfig, mode: placedConfig.mode,
      error: serving.error,
      oom: Boolean(serving.oom),
      completedTokens: serving.completedTokens,
      runId: servingRunId(placedConfig, requests)
    };
  }
  result.serving = serving;
  result.agg = serving.throughputTPS;
  if (serving.memoryTrace) {
    Object.assign(result, serving.memoryTrace);
    delete serving.memoryTrace;
    result.ttft = serving.p50TtftMs;
    const intervals = result.tokens.filter(t => t.phase === 'decode').map(t => t.tpot);
    result.avg = intervals.length ? intervals.reduce((a, b) => a + b, 0) / intervals.length : null;
    result.p95 = serving.p95TokenMs;
    result.tps = result.avg > 0 ? 1000 / result.avg : null;
    result.decodeStorageGB = (serving.resources.ssd.phases['first-token']?.workGB || 0) +
      (serving.resources.ssd.phases.decode?.workGB || 0);
    result.startupStorageGB = serving.resources.ssd.phases.prefill?.workGB || 0;
    result.ssdPt = result.decodeStorageGB / serving.completedTokens;
  }
  result.c = placedConfig;
  result.runId = serving.runId;
  return result;
}

function percentile(values, ratio) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * ratio) - 1)];
}

function traceForRequest(config, request, index, cacheState = null) {
  const requestConfig = {
    ...config,
    conc: 1,
    output: request.output ?? config.output,
    seed: Number((BigInt(config.seed || 0) + BigInt(index) * 104729n) % 9007199254740992n),
    ...(config.mode === 'colibri' && config.placement === 'auto' ? { placement: 'manual' } : {})
  };
  return config.mode === 'afm3' ? simulateAFM(requestConfig) : simulateColibri(requestConfig, { cacheState });
}

function mergeColibriCacheState(current, incoming, config) {
  if (!incoming) return current;
  const c = { ...config, esize: colibriEffectiveExpertMB(config) };
  const capacities = {
    v: c.arch === 'discrete' ? cpl(c.vcache, c) : 0,
    d: cpl(c.dcache, c),
    p: c.odirect ? 0 : cpl(c.page, c)
  };
  return Object.fromEntries(['v', 'd', 'p'].map(tier => {
    const layers = Array.from({ length: config.layers }, (_, layer) => {
      const ordered = [...(current?.[tier]?.[layer] || []), ...(incoming[tier]?.[layer] || [])];
      const unique = [...new Set(ordered.reverse())].reverse();
      return capacities[tier] > 0 ? unique.slice(-capacities[tier]) : [];
    });
    return [tier, layers];
  }));
}

function tokenWork(token) {
  const swapInGB = Math.max(0, token.memory?.swapInGB || 0);
  const swapOutGB = Math.max(0, token.memory?.swapOutGB || 0);
  const prefetchGB = Math.max(0, token.prefetchGB || 0);
  const demandGB = Math.max(0, token.demandGB ?? token.ssdGB ?? 0);
  const memoryCpuMs = Math.max(0, token.memoryCpuMs || 0);
  const computeMs = Math.max(0, token.computeOnlyMs ?? ((token.computeMs ?? token.tpot ?? 0) - memoryCpuMs));
  return {
    demandGB,
    prefetchGB,
    swapInGB,
    swapOutGB,
    ssdRequests: Math.max(1, token.storageRequests || 1),
    demandRequests: Math.max(0, token.demandRequests ?? (demandGB > EPS ? token.storageRequests || 1 : 0)),
    prefetchRequests: Math.max(0, token.prefetchRequests ?? (prefetchGB > EPS ? token.storageRequests || 1 : 0)),
    pcieGB: Math.max(0, token.pcieGB || 0),
    criticalDramGB: Math.max(0, (token.memory?.dramTrafficGB || 0) - prefetchGB - swapOutGB),
    memoryCpuMs,
    computeMs,
    computeOnlyMs: computeMs,
    patchMs: Math.max(0, token.patchMs || 0)
  };
}

function initialSwapOutGB(trace) {
  const tokenSwapOut = trace.tokens.reduce((sum, token) => sum + (token.memory?.swapOutGB || 0), 0);
  return Math.max(0, (trace.storageByKind?.['swap-out-write'] || 0) - tokenSwapOut);
}

function validateServingRequests(config, requestSpecs, options) {
  if (!Array.isArray(requestSpecs) || requestSpecs.length === 0) return 'At least one request is required.';
  if (requestSpecs.length > 64) return 'At most 64 requests are allowed.';
  if (requestSpecs.length !== config.conc) return 'Serving request count must equal config.conc.';
  if (!options || typeof options !== 'object') return 'Scheduler options must be an object.';
  const batchWindowMs = options.batchWindowMs === undefined ? 2 : options.batchWindowMs;
  if (!Number.isFinite(batchWindowMs) || batchWindowMs < 0 || batchWindowMs > 1000) return 'batchWindowMs must be finite and between 0 and 1000.';
  const ids = new Set();
  let totalOutput = 0;
  for (let index = 0; index < requestSpecs.length; index++) {
    const spec = requestSpecs[index];
    if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return `Request ${index} must be an object.`;
    const id = String(spec.id ?? index);
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(id)) return `Request ${index} id is invalid.`;
    if (ids.has(id)) return `Request id ${id} is duplicated.`;
    ids.add(id);
    const arrivalMs = spec.arrivalMs ?? 0;
    if (!Number.isFinite(arrivalMs) || arrivalMs < 0 || arrivalMs > 1_000_000_000) return `Request ${id} arrivalMs must be finite and nonnegative.`;
    const output = spec.output ?? config.output;
    if (!Number.isSafeInteger(output) || output < SIMULATION_LIMITS.output.min || output > SIMULATION_LIMITS.output.max) {
      return `Request ${id} output must be a safe integer between ${SIMULATION_LIMITS.output.min} and ${SIMULATION_LIMITS.output.max}.`;
    }
    totalOutput += output;
  }
  if (totalOutput > 65_536) return 'Total requested output exceeds the serving work budget.';
  return null;
}

function uniformServingRequests(config, requests) {
  return requests.every(r => (r.arrivalMs ?? 0) === (requests[0].arrivalMs ?? 0) &&
    (r.output ?? config.output) === config.output);
}

// Unequal requests own their KV until completion. Model the host pool as
// uniformly compressed/paged, with each request touching its logical share.
// Expert caches and the device KV budget are shared, never multiplied by N.
function liveServingMemory(c) {
  const afm = c.mode === 'afm3' ? afmDerived(c) : null;
  const gpuKV = !afm && c.arch === 'discrete' && colibriProfileForRun(c).attentionDevice === 'gpu';
  const deviceCap = gpuKV ? Math.max(0, c.vram - c.vcache - 0.8) : 0;
  const state = createMemoryState(c, c.mode, 0, deviceCap);
  const perToken = c.kvKB / 1e6;
  const tokens = [], prefillStorageEvents = [];
  const nonSwap = events => events.filter(e => e.kind !== 'swap-in-read' && e.kind !== 'swap-out-write');
  let expertGB = 0, pageGB = 0, deviceCacheGB = 0;
  let expertHighWaterGB = 0, pageHighWaterGB = 0;
  let initialSwapServiceMs = 0, initialCompressionCpuMs = 0;
  const hostKV = () => state.kvUncompressedGB + state.kvCompressedOriginalGB +
    state.kvSwapRawOriginalGB + state.kvSwapCompressedOriginalGB;
  function dynamic() {
    if (afm) return afmDynamic(c, afm, state);
    const fixedGB = c.resident + c.pinned + c.mem.osReservedGB + c.mem.backgroundGB + 3 + (c.arch === 'unified' ? 0.8 : 0);
    const kvGB = kvPhysicalGB(state, c);
    return { fixedGB, expertGB, pageGB, kvGB, deviceGB: deviceCacheGB + state.deviceKVGB,
      physicalGB: fixedGB + expertGB + pageGB + kvGB + state.pendingSwapOutGB };
  }
  function release(request) {
    const remain = hostKV() > EPS ? Math.max(0, 1 - request.hostGB / hostKV()) : 0;
    for (const key of ['kvUncompressedGB','kvCompressedOriginalGB','kvSwapRawOriginalGB','kvSwapCompressedOriginalGB']) state[key] *= remain;
    state.swapStoredGB = swapResidentGB(state, c);
    state.deviceKVGB = Math.max(0, state.deviceKVGB - request.deviceGB);
  }
  function admit(request, token, now, resources, phase) {
    completePendingSwapOuts(state, now);
    const start = now;
    const swaps = [];
    const io = { reserveGB(gb, time, kind, count, ratio) {
      const source = kind === 'swap-out-write' ? resources.dram.reserveGB(gb, time, 1, phase).end : time;
      const job = resources.ssd.reserveGB(gb, source, count, phase, ratio);
      swaps.push({ ...job, kind });
      return job;
    }};
    const share = token && hostKV() > EPS ? Math.min(1, request.hostGB / hostKV()) : 0;
    const touch = touchMemoryAtTokenStart({ ...c, mem: { ...c.mem, kvTouchFraction: c.mem.kvTouchFraction * share } }, state, io, now);
    now = touch.readyAt;
    completePendingSwapOuts(state, now);
    const growth = perToken * (token ? 1 : c.context + c.prompt);
    const beforeDevice = state.deviceKVGB;
    growKV(c, state, growth);
    const deviceGrowth = state.deviceKVGB - beforeDevice;
    request.deviceGB = (request.deviceGB || 0) + deviceGrowth;
    request.hostGB = (request.hostGB || 0) + growth - deviceGrowth;
    if (!afm) {
      const m = token?.memory || request.trace.initialMemory;
      // Each private trace describes the same cache. Admit only newly observed bytes.
      expertGB += Math.max(0, m.expertCacheGB - expertHighWaterGB);
      pageGB += Math.max(0, m.pageCacheGB - pageHighWaterGB);
      expertHighWaterGB = Math.max(expertHighWaterGB, m.expertCacheGB);
      pageHighWaterGB = Math.max(pageHighWaterGB, m.pageCacheGB);
      deviceCacheGB = Math.max(deviceCacheGB, m.deviceUsedGB - m.deviceKVGB);
    }
    const demand = dynamic().physicalGB;
    state.peakAllocationDemandGB = Math.max(state.peakAllocationDemandGB, demand);
    if (!afm && c.mem.policy !== 'strict') {
      let need = Math.max(0, demand - state.pendingSwapOutGB - thresholdGB(c, c.mem.soft));
      const page = Math.min(need, pageGB);
      pageGB -= page;
      state.totalPageReclaimedGB += page;
      need -= page;
      if (c.expertBacking === 'file') {
        const removed = Math.min(need, Math.max(0, expertGB - c.minDCache));
        expertGB -= removed;
        state.totalExpertReclaimedGB += removed;
      }
    }
    const pressure = applyKVPressure(c, state, tokens.length + (token ? 1 : 0), dynamic);
    const swap = scheduleSwapOut(c, state, pressure, io, now, dynamic);
    if (pressure.oom) return { error: 'Concurrent memory OOM at ' + phase + ' for ' + request.id, oom: true };
    const memoryCpuMs = touch.compressionCpuMs + pressure.compressionCpuMs;
    const swapServiceMs = touch.storageServiceMs + (swap.job?.service || 0);
    const memory = memorySnapshot(c, state, pressure.dyn, pressure, tokens.length + (token ? 1 : 0), {
      swapInGB: touch.swapInGB, compressionTrafficGB: touch.compressionTrafficGB
    });
    if (token) {
      const dramTrafficGB = token.memory.dramTrafficGB - token.memory.swapInGB - token.memory.swapOutGB -
        token.memory.compressionTrafficGB + memory.swapInGB + memory.swapOutGB + memory.compressionTrafficGB;
      state.totalDramTrafficGB += dramTrafficGB;
      const storageEvents = [...nonSwap(token.storageEvents), ...summarizeStorageEvents(swaps)];
      const storageServiceMs = storageEvents.reduce((sum, e) => sum + e.service, 0);
      const storageQueueMs = storageEvents.reduce((sum, e) => sum + e.wait, 0);
      const swapQueueMs = swaps.reduce((sum, e) => sum + e.wait, 0);
      // Replace private pressure with shared work. Swap blocking is scheduled
      // separately by admission and CPU service by the batch dispatcher.
      const baseMs = afm ? token.computeOnlyMs + token.exposed :
        Math.max(token.computeOnlyMs, token.tpot - token.memoryCpuMs - token.swapServiceMs - token.swapQueueMs - token.memory.dramStallMs);
      const dramStallMs = Math.max(0, dramTrafficGB / c.dramBW * 1000 - baseMs - memoryCpuMs);
      state.totalDramStallMs += dramStallMs;
      Object.assign(token, { phase, requestId: request.id, memory: { ...token.memory, ...memory, dramTrafficGB, dramStallMs },
        computeMs: token.computeOnlyMs + (token.patchMs || 0) + memoryCpuMs,
        tpot: baseMs + memoryCpuMs + dramStallMs, memoryCpuMs, storageEvents, storageServiceMs, storageQueueMs,
        swapQueueMs, swapServiceMs, swapInGB: memory.swapInGB, swapOutGB: memory.swapOutGB });
      tokens.push(token);
    } else {
      prefillStorageEvents.push(...nonSwap(request.trace.prefillStorageEvents), ...swaps);
      initialCompressionCpuMs += memoryCpuMs;
      initialSwapServiceMs += swapServiceMs;
    }
    return { delay: swap.blockedUntil - start, memoryCpuMs };
  }
  function summary() {
    const storageByKind = {};
    for (const e of [...prefillStorageEvents, ...tokens.flatMap(t => t.storageEvents)]) {
      storageByKind[e.kind] = (storageByKind[e.kind] || 0) + e.gb;
    }
    for (const token of tokens) {
      const m = token.memory;
      const gbps = m.dramTrafficGB / Math.max(EPS, token.tpot / 1000);
      m.dramGBs = gbps;
      m.dramUtilization = gbps / c.dramBW;
      state.peakDramGBs = Math.max(state.peakDramGBs, gbps);
    }
    return { state, tokens, storageByKind, prefillStorageEvents: summarizeStorageEvents(prefillStorageEvents),
      initialSwapServiceMs, initialCompressionCpuMs };
  }
  return { admit, release, summary };
}

// The aggregate trace assumes simultaneous, equal-length sequences. Distribute
// its pressure work over those requests, retaining any larger local demand.
function servingPressure(config, requests, aggregate) {
  if (requests.length < 2) return null;
  if (!uniformServingRequests(config, requests)) return { live: liveServingMemory(config) };
  const trace = aggregate || (config.mode === 'afm3' ? simulateAFM(config) : simulateColibri(config));
  if (trace.error || trace.oom) return {error:trace.error || 'Concurrent memory OOM.', oom:!!trace.oom};
  const n = requests.length;
  if (!trace.state.totalSwapOutGB && !trace.state.totalCompressionTrafficGB) return null;
  return { tokens:trace.tokens, n, initialSwap:initialSwapOutGB(trace)/n, initialCpu:(trace.initialCompressionCpuMs || 0)/n };
}

function addPressureWork(pressure, index, token, work, config) {
  if (!pressure) return 0;
  const joint = pressure.tokens[index], n = pressure.n;
  const read = Math.max(0, joint.memory.swapInGB/n - work.swapInGB);
  const cpu = Math.max(0, joint.memoryCpuMs/n - work.memoryCpuMs);
  const compression = Math.max(0, joint.memory.compressionTrafficGB/n - token.memory.compressionTrafficGB);
  work.swapOutGB = Math.max(work.swapOutGB, joint.memory.swapOutGB/n);
  const firstRead = read > EPS && work.swapInGB <= EPS;
  work.swapInGB += read;
  work.criticalDramGB += read + compression;
  work.memoryCpuMs += cpu;
  // The isolated trace already includes its own service. Add only new work.
  return Math.max((read+compression)/config.dramBW*1000,
    read/config.ssdBW*1000 + (firstRead ? config.lat/1000 : 0));
}

function simulateServing(config, requestSpecs, options = {}, aggregate = null) {
  const validation = validateSimulationConfig(config);
  if (!validation.valid) {
    return { error: `Invalid configuration: ${formatConfigErrors(validation)}`, validationErrors: validation.errors };
  }
  const requestError = validateServingRequests(config, requestSpecs, options);
  if (requestError) return { error: requestError };

  const requests = requestSpecs.map((spec, index) => {
    return {
      id: String(spec.id ?? index),
      arrivalMs: spec.arrivalMs ?? 0,
      output: spec.output ?? config.output,
      trace: null,
      traceIndex: index,
      nextToken: 0,
      completed: [],
      firstTokenAt: null,
      completionMs: null,
      error: null
    };
  });
  const isSingleRequest = requests.length === 1;
  const pressure = servingPressure(config, requests, aggregate);
  if (pressure?.error) return pressure;
  const live = pressure?.live;

  const resources = {
    ssd: new SharedServingResource('ssd', config.ssdBW, config.lat / 1000, config.qd || 1),
    pcie: new SharedServingResource('pcie', Math.min(config.pcieBW || Infinity, config.dramBW), 0, 1),
    dram: new SharedServingResource('dram', config.dramBW, 0, 1),
    patch: new SharedServingResource('patch'),
    compute: new SharedServingResource('compute')
  };
  const queue = new EventQueue();
  const batchWindowMs = options.batchWindowMs ?? (isSingleRequest ? 0 : 2);
  const readyBatch = [];
  let dispatchScheduled = false;
  let sharedColibriCacheState = null;
  for (const request of requests) queue.push({ time: request.arrivalMs, type: 'arrival', request });

  while (queue.size) {
    const event = queue.pop();
    const request = event.request;
    if (event.type === 'arrival') {
      request.trace = traceForRequest(config, request, request.traceIndex, sharedColibriCacheState);
      if (request.trace.error) return { error: `Request ${request.id}: ${request.trace.error}`, oom: Boolean(request.trace.oom) };
      if (request.trace.oom || request.trace.tokens.length !== request.output) {
        return {
          error: `Request ${request.id}: OOM before completing ${request.output} output tokens.`,
          oom: true,
          completedTokens: request.trace.tokens.length
        };
      }
      const admission = live?.admit(request, null, event.time, resources, 'prefill');
      if (admission?.error) return admission;
      const initialCpu = admission?.memoryCpuMs ?? Math.max(request.trace.initialCompressionCpuMs || 0, pressure?.initialCpu || 0);
      let readyAt;
      if (config.mode === 'afm3') {
        const selector = resources.compute.reserveMs(config.initSel, event.time, 'prefill');
        const storage = resources.ssd.reserveGB(request.trace.tot.initialReadGB, selector.end, config.chunks, 'prefill');
        const initialPatchMs = request.trace.tot.initialReadGB > EPS
          ? config.patchBase + request.trace.tot.initialReadGB / config.patchBW * 1000
          : 0;
        const patch = resources.patch.reserveMs(initialPatchMs, storage.end, 'prefill');
        const prefill = resources.compute.reserveMs(config.prompt / config.prefillTPS * 1000, patch.end, 'prefill');
        const compression = resources.compute.reserveMs(initialCpu, prefill.end, 'prefill');
        const analyticReadyAt = event.time + Math.max(0, request.trace.ttft - (request.trace.tokens[0]?.tpot || 0));
        readyAt = Math.max(compression.end, analyticReadyAt);
      } else {
        const breakdown = request.trace.prefillBreakdown || {};
        const storage = resources.ssd.reserveGB(breakdown.storageGB || 0, event.time, breakdown.storageRequests || 1, 'prefill');
        const dram = resources.dram.reserveGB(breakdown.dramTrafficGB || 0, event.time, 1, 'prefill');
        const pcie = resources.pcie.reserveGB(breakdown.transferGB || 0, event.time, 1, 'prefill');
        const compute = resources.compute.reserveMs(breakdown.computeMs || 0, event.time, 'prefill');
        const prefillReady = Math.max(storage.end, dram.end, pcie.end, compute.end);
        const compression = resources.compute.reserveMs(initialCpu, prefillReady, 'prefill');
        const prefillMs = Math.max(0, request.trace.ttft - (request.trace.tokens[0]?.tpot || 0));
        const contentionWait = isSingleRequest ? 0 : Math.max(storage.wait, dram.wait, pcie.wait, compute.wait);
        readyAt = Math.max(event.time + prefillMs + contentionWait, compression.end);
      }
      if (!live) resources.ssd.reserveGB(Math.max(initialSwapOutGB(request.trace), pressure?.initialSwap || 0), readyAt, 1, 'prefill', config.mem.swapWriteRatio);
      request.decodeReadyAt = Math.max(readyAt, event.time + (admission?.delay || 0));
      queue.push({ time: request.decodeReadyAt, type: 'token-ready', request });
    } else if (event.type === 'token-ready') {
      const token = request.trace.tokens[request.nextToken];
      if (!token) continue;
      const phase = request.nextToken === 0 ? 'first-token' : 'decode';
      const admission = live?.admit(request, token, event.time, resources, phase);
      if (admission?.error) return admission;
      const work = tokenWork(token);
      const pressureMs = admission?.delay ?? addPressureWork(pressure, request.nextToken, token, work, config);
      // Live admission has reserved the swap traffic on the shared resources.
      if (live) work.swapInGB = work.swapOutGB = 0;
      const swapIn = resources.ssd.reserveGB(work.swapInGB, event.time + (admission?.delay || 0), work.swapInGB > EPS ? 1 : 0, phase);
      const storage = resources.ssd.reserveGB(work.demandGB, swapIn.end, Math.max(1, work.demandRequests), phase);
      const dram = resources.dram.reserveGB(work.criticalDramGB, event.time, 1, phase);
      const pcie = resources.pcie.reserveGB(work.pcieGB, event.time, 1, phase);
      const storageWait = swapIn.wait + storage.wait;
      const contentionWait = isSingleRequest ? 0 : Math.max(storageWait, dram.wait, pcie.wait);
      queue.push({
        time: event.time + contentionWait + pressureMs,
        type: 'data-ready',
        request,
        token,
        work,
        phase,
        baselineCompleteAt: event.time + token.tpot + contentionWait + pressureMs
      });
    } else if (event.type === 'data-ready') {
      readyBatch.push(event);
      if (!dispatchScheduled) {
        dispatchScheduled = true;
        queue.push({ time: event.time + batchWindowMs, type: 'batch-dispatch' });
      }
    } else if (event.type === 'batch-dispatch') {
      dispatchScheduled = false;
      const batch = readyBatch.splice(0, readyBatch.length);
      if (!batch.length) continue;
      const batchReady = Math.max(event.time, ...batch.map(item => item.time));
      let memoryCpuReady = batchReady;
      for (const item of batch) {
        const memoryCpu = resources.compute.reserveMs(item.work.memoryCpuMs, item.time, item.phase);
        memoryCpuReady = Math.max(memoryCpuReady, memoryCpu.end);
      }
      for (const item of batch) {
        const prefetch = resources.ssd.reserveGB(item.work.prefetchGB, item.time, Math.max(1, item.work.prefetchRequests), item.phase);
        resources.dram.reserveGB(item.work.prefetchGB, prefetch.end, 1, item.phase);
        const swapSource = resources.dram.reserveGB(item.work.swapOutGB, item.time, 1, item.phase);
        resources.ssd.reserveGB(item.work.swapOutGB, swapSource.end, 1, item.phase, config.mem.swapWriteRatio);
      }
      const batchFactor = 1 + 0.08 * Math.max(0, batch.length - 1);
      const maxCompute = Math.max(...batch.map(item => item.work.computeMs));
      const maxPatch = Math.max(...batch.map(item => item.work.patchMs));
      const batchPhases = new Set(batch.map(item => item.phase));
      const computePhase = batchPhases.size === 1 ? batch[0].phase : 'mixed';
      const patchService = maxPatch * batchFactor;
      const computeService = maxCompute * batchFactor;
      const batchService = patchService + computeService;
      const patch = resources.patch.reserveMs(patchService, memoryCpuReady, computePhase);
      const pipeline = config.mode === 'afm3' && config.chunkMode === 'pipelined' && config.doubleBuffer && config.chunks > 1;
      // The analytic interval already includes exposed chunks and selection.
      const compute = resources.compute.reserveMs(computeService, pipeline ? memoryCpuReady : patch.end, computePhase);
      const batchOverhead = Math.max(0, batchService - maxCompute - maxPatch);
      for (const item of batch) {
        const admissionDelay = batchReady - item.time;
        const memoryCpuContention = Math.max(0, memoryCpuReady - batchReady - item.work.memoryCpuMs);
        const resourceWait = isSingleRequest ? 0 : memoryCpuContention + patch.wait + compute.wait;
        const completeAt = Math.max(item.baselineCompleteAt + admissionDelay + resourceWait + batchOverhead, memoryCpuReady, patch.end, compute.end);
        queue.push({ time: completeAt, type: 'complete', request: item.request, token: item.token, batchSize: batch.length });
      }
    } else if (event.type === 'complete') {
      request.completed.push({ token: request.nextToken + 1, completedAt: event.time, tpotMs: event.time - (request.completionMs ?? request.arrivalMs), batchSize: event.batchSize });
      if (live) event.token.tpot = event.time - (request.completionMs ?? request.decodeReadyAt);
      request.nextToken++;
      if (request.nextToken === request.output) live?.release(request);
      if (request.firstTokenAt === null) request.firstTokenAt = event.time;
      request.completionMs = event.time;
      if (request.nextToken < request.trace.tokens.length) queue.push({ time: event.time, type: 'token-ready', request });
      else if (config.mode === 'colibri') sharedColibriCacheState = mergeColibriCacheState(sharedColibriCacheState, request.trace.cacheState, config);
    }
  }

  const completedTokens = requests.reduce((sum, request) => sum + request.completed.length, 0);
  const firstArrival = Math.min(...requests.map(request => request.arrivalMs));
  const finalCompletion = Math.max(...requests.map(request => request.completionMs ?? request.arrivalMs));
  const makespanMs = Math.max(0, finalCompletion - firstArrival);
  const decodeTokenLatencies = requests.flatMap(request => request.completed.slice(1).map(token => token.tpotMs));
  const requestResults = requests.map(request => ({
    id: request.id,
    arrivalMs: request.arrivalMs,
    output: request.output,
    completedTokens: request.completed.length,
    ttftMs: request.firstTokenAt === null ? null : request.firstTokenAt - request.arrivalMs,
    completionMs: request.completionMs,
    latencyMs: request.completionMs === null ? null : request.completionMs - request.arrivalMs,
    tokens: request.completed
  }));
  const ttftLatencies = requestResults.map(request => request.ttftMs).filter(Number.isFinite);
  const normalizedSpecs = requests.map(request => ({ id: request.id, arrivalMs: request.arrivalMs, output: request.output }));
  return {
    ...(live ? { memoryTrace: live.summary() } : {}),
    modelStatus: 'Estimated · event-driven shared-resource model',
    schedulerSchema: 'serving/v1',
    schedulerOptions: { batchWindowMs },
    runId: servingRunId(config, normalizedSpecs, simulatorProvenance(), {
      schedulerSchema: 'serving/v1',
      batchWindowMs
    }),
    completedTokens,
    makespanMs,
    throughputTPS: makespanMs > EPS ? completedTokens / (makespanMs / 1000) : 0,
    p50TokenMs: percentile(decodeTokenLatencies, 0.5),
    p95TokenMs: percentile(decodeTokenLatencies, 0.95),
    p50TtftMs: percentile(ttftLatencies, 0.5),
    p95TtftMs: percentile(ttftLatencies, 0.95),
    requests: requestResults,
    resources: Object.fromEntries(Object.entries(resources).map(([name, resource]) => [name, resource.snapshot()]))
  };
}
