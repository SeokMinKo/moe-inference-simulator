'use strict';

/*
 * Mobile AP roofline + measured calibration model.
 *
 * Trust boundary:
 * - Vendor-published relative performance/precision facts are metadata only.
 * - Third-party peak TOPS/FLOPS are never converted directly into TPS.
 * - Absolute TPS requires a measured anchor or explicit workload geometry + efficiency.
 */

const MOBILE_AP_SCHEMA = 'mobile-ap-roofline/v1';
const EPS = 1e-12;

function mobileMemory(shippingGBs, theoreticalGBs, references) {
  return Object.freeze({
    shippingGBs, theoreticalGBs, evidence: 'third-party-derived', ...references,
    note: '출하 사양 ' + shippingGBs + ' GB/s (이론 최대 ' + theoreticalGBs + ' GB/s) · 효율은 별도로 적용합니다.'
  });
}

function mobileEstimate(id, product, deviceFamily, npu, int8TOPS, shippingGBs, theoreticalGBs, sourceUrl, references) {
  return Object.freeze({
    id, soc: product, product, deviceFamily, sourceUrl, ...references,
    cpu: Object.freeze({ name: 'CPU', peakOps: null, peakClockGHz: null, evidence: 'unknown',
      note: 'No measured CPU anchor.' }),
    gpu: Object.freeze({ name: 'GPU', evidence: 'unknown',
      peak: Object.freeze({ fp32TFLOPS: null, fp16TFLOPS: null, int8TOPS: null, int4TOPS: null }),
      note: 'GPU rates are undisclosed.' }),
    npu: Object.freeze({ name: npu, peak: Object.freeze({ int8TOPS, int4TOPS: null, fp16TFLOPS: null, fp8TFLOPS: null }),
      precisions: Object.freeze(['int8']), evidence: 'third-party', evidenceUrls: references.evidenceUrls,
      note: 'Third-party INT8 estimate. The vendor does not publish this absolute rate. No TPS calibration.' }),
    memory: mobileMemory(shippingGBs, theoreticalGBs, references),
    officialRelative: Object.freeze({})
  });
}

const MOBILE_AP_HARDWARE = Object.freeze({
  dimensity_9500: mobileEstimate('dimensity_9500', 'MediaTek Dimensity 9500', 'Dimensity 9500', 'NPU 990',
    100, 76.8, 85.3, 'https://www.mediatek.com/products/smartphones/mediatek-dimensity-9500', {
      device: "vivo X300 Pro (표준 16 GB · LPDDR5X Ultra)",
      evidenceUrls:["https://www.techinsights.com/blog/dimensity-9500-debuts-arm-c1-cores-and-dual-npu", "https://www.vivo.com/en/products/param/x300-pro", "https://www.notebookcheck.net/OnePlus-15-Top-tier-variant-has-a-hidden-RAM-speed-boost.1163436.0.html"],
      evidenceLabels:["TechInsights · Dimensity 9500 NPU 990 100 TOPS", "vivo X300 Pro · 16 GB LPDDR5X Ultra", "Notebookcheck · LPDDR5X Ultra 9600 / Ultra+ 10667 Mbps"],
      bandwidthNote:'100 INT8 TOPS · vivo X300 Pro 표준 16 GB (LPDDR5X Ultra 4×16-bit · 9600 Mbps 등급 매핑 가정, 공식 표 Mbps 미기재) 76.8 GB/s (이론 최대 85.3 GB/s · LPDDR5X-10667 / 포토그래퍼 에디션 Ultra Pro)'
    }),
  apple_a19_pro: mobileEstimate('apple_a19_pro', 'Apple A19 Pro', 'iPhone 17 Pro / Pro Max', '16-core Neural Engine',
    35, 76.8, 76.8, 'https://www.apple.com/iphone-17-pro/specs/', {
      device: "iPhone 17 Pro / 17 Pro Max (12 GB)",
      evidenceUrls:["https://en.wikipedia.org/wiki/Apple_A19", "https://www.notebookcheck.net/Apple-A19-Pro-Processor-Benchmarks-and-Specs.1126974.0.html"],
      evidenceLabels:["Wikipedia · Apple A19", "Notebookcheck · Apple A19 Pro"],
      bandwidthNote:'35 INT8 TOPS · iPhone 17 Pro 12 GB · LPDDR5X 9600 MT/s × 64-bit ÷ 8 = 76.8 GB/s (제3자 추정치)'
    }),
  sm8750_galaxy: Object.freeze({
    id: 'sm8750_galaxy',
    soc: 'Qualcomm SM8750-AC',
    product: 'Snapdragon 8 Elite for Galaxy',
    deviceFamily: 'Galaxy S25',
    cpu: Object.freeze({
      name: 'Qualcomm Oryon',
      peakOps: null,
      peakClockGHz: 4.47,
      evidence: 'official-clock',
      note: 'CPU TOPS is intentionally not synthesized; use measured kernels/LLM anchors.'
    }),
    gpu: Object.freeze({
      name: 'Adreno 830',
      peak: Object.freeze({ fp32TFLOPS: 3.6864, fp16TFLOPS: null, int8TOPS: null, int4TOPS: null }),
      evidence: 'third-party-derived',
      note: 'FP32 peak is architecture/clock derived for the Galaxy high-clock variant, not a Qualcomm serving claim.'
    }),
    npu: Object.freeze({
      name: 'Hexagon NPU',
      peak: Object.freeze({ int8TOPS: 65.25, int4TOPS: null, fp16TFLOPS: null }),
      precisions: Object.freeze(['int4', 'int8', 'int16', 'fp16']),
      evidence: 'third-party',
      note: 'Qualcomm publishes precision support and generational uplift, but not this absolute TOPS value in the product brief.'
    }),
    memory: mobileMemory(76.8, 84.8, {
      device: "Samsung Galaxy S25 Ultra (LPDDR5X-9600 · 기기별 구성 가정)",
      evidenceUrls:["https://arxiv.org/html/2606.13740v1", "https://www.notebookcheck.net/Qualcomm-Snapdragon-8-Elite-for-Galaxy-Processor-Benchmarks-and-Specs.961308.0.html", "https://www.notebookcheck.net/Samsung-confirms-Galaxy-S25-series-uses-Micron-RAM-and-storage.966354.0.html"],
      evidenceLabels:["arXiv:2606.13740 · SM8750 Hexagon NPU profiling", "Notebookcheck · Snapdragon 8 Elite for Galaxy 4×16-bit LPDDR5X-4800", "Notebookcheck · Galaxy S25 Micron LPDDR5X"],
      bandwidthNote:'65.25 INT8 TOPS · Galaxy S25 Ultra (Snapdragon 8 Elite for Galaxy 4×16-bit LPDDR5X-9600 / 4800 MHz 기준 기기별 구성 가정 · 제조사 표 MT/s 미기재) 76.8 GB/s (이론 최대 84.8 GB/s · SM8750 5300 MHz)'
    }),
    officialRelative: Object.freeze({ cpuPerformanceUpliftPct: 45, gpuPerformanceUpliftPct: 40, npuPerformanceUpliftPct: 45 })
  }),

  sm8850_galaxy: Object.freeze({
    id: 'sm8850_galaxy',
    soc: 'Qualcomm SM8850',
    product: 'Snapdragon 8 Elite Gen 5 for Galaxy',
    deviceFamily: 'Galaxy S26',
    cpu: Object.freeze({
      name: '3rd Gen Qualcomm Oryon',
      peakOps: null,
      peakClockGHz: 4.74,
      evidence: 'official',
      note: 'CPU TOPS is intentionally not synthesized; use measured kernels/LLM anchors.'
    }),
    gpu: Object.freeze({
      name: 'Adreno 840',
      peak: Object.freeze({ fp32TFLOPS: 3.6864, fp16TFLOPS: null, int8TOPS: null, int4TOPS: null }),
      evidence: 'third-party-derived',
      note: 'FP32 peak is a third-party architecture/clock calculation, not a Qualcomm serving claim.'
    }),
    npu: Object.freeze({
      name: 'Hexagon NPU',
      peak: Object.freeze({ int8TOPS: 89.4, int4TOPS: null, fp8TFLOPS: null, fp16TFLOPS: null }),
      precisions: Object.freeze(['int2', 'int4', 'int8', 'int16', 'fp8', 'fp16']),
      evidence: 'third-party',
      note: 'Qualcomm officially publishes +37% NPU performance and precision support, not 89.4 TOPS.'
    }),
    // The measurements remain Galaxy S26 anchors. This memory profile describes the 16 GB OnePlus SKU.
    memory: mobileMemory(84.8, 84.8, {
      device: "OnePlus 15 (16 GB · LPDDR5X Ultra+)",
      evidenceUrls:["https://arxiv.org/html/2606.13740v1", "https://www.notebookcheck.net/OnePlus-15-Top-tier-variant-has-a-hidden-RAM-speed-boost.1163436.0.html", "https://www.notebookcheck.net/Qualcomm-Snapdragon-8-Elite-Gen-5-for-Galaxy-Processor-Benchmarks-and-Specs.1271123.0.html"],
      evidenceLabels:["arXiv:2606.13740 · SM8850 Hexagon NPU profiling", "Notebookcheck · OnePlus 15 16 GB LPDDR5X Ultra+ 10667 Mbps", "Notebookcheck · SM8850 64-bit 5300 MHz"],
      bandwidthNote:'89.4 INT8 TOPS · OnePlus 15 16 GB (LPDDR5X Ultra+ 10667 Mbps) · SM8850 4×16-bit 5300 MHz 버스 상한 84.8 GB/s (이론 최대 84.8 GB/s; 12 GB 모델 LPDDR5X Ultra 9600 Mbps = 76.8 GB/s)'
    }),
    officialRelative: Object.freeze({ cpuPerformanceUpliftPct: 20, gpuPerformanceUpliftPct: 23, npuPerformanceUpliftPct: 37 })
  })
});

const MOBILE_AP_MEASUREMENTS = Object.freeze([
  Object.freeze({
    id: 's26-sm8850-gemma4-26b-a4b-cpu-offload', hardwareId: 'sm8850_galaxy', modelId: 'gemma4-26b-a4b', backend: 'cpu',
    offloading: 'moe', tps: 5.69, computeMs: 104, exposedFlashWaitMs: 56, cacheHit: 0.69, expertCacheMB: 2000,
    source: 'user-measured', flashWaitDefinition: 'post-compute exposed wait after compute/flash overlap'
  }),
  Object.freeze({
    id: 's26-sm8850-qwen3.6-35b-a3b-cpu-offload', hardwareId: 'sm8850_galaxy', modelId: 'qwen3.6-35b-a3b', backend: 'cpu',
    offloading: 'moe', tps: 8.39, computeMs: 85, exposedFlashWaitMs: 38, cacheHit: 0.67, expertCacheMB: null,
    source: 'user-measured', flashWaitDefinition: 'post-compute exposed wait after compute/flash overlap'
  }),
  Object.freeze({
    id: 's26-sm8850-gemma4-e4b-gpu-resident', hardwareId: 'sm8850_galaxy', modelId: 'gemma4-e4b', backend: 'gpu',
    offloading: 'none', tps: 21.83, computeMs: null, exposedFlashWaitMs: 0, cacheHit: null, expertCacheMB: null,
    source: 'user-measured'
  }),
  Object.freeze({
    id: 's26-sm8850-gemma4-e4b-cpu-resident', hardwareId: 'sm8850_galaxy', modelId: 'gemma4-e4b', backend: 'cpu',
    offloading: 'none', tps: 15.72, computeMs: null, exposedFlashWaitMs: 0, cacheHit: null, expertCacheMB: null,
    source: 'user-measured'
  }),
  Object.freeze({
    id: 's25-sm8750-gemma4-26b-a4b-cpu-offload', hardwareId: 'sm8750_galaxy', modelId: 'gemma4-26b-a4b', backend: 'cpu',
    offloading: 'moe', tps: 5.26, computeMs: 103, exposedFlashWaitMs: 69, cacheHit: 0.69, expertCacheMB: 2000,
    source: 'user-measured', flashWaitDefinition: 'post-compute exposed wait after compute/flash overlap'
  })
]);

function finite(value, name, min = 0) {
  if (!Number.isFinite(value) || value < min) throw new TypeError(`${name} must be a finite number >= ${min}`);
  return value;
}

function measurementById(id) {
  return MOBILE_AP_MEASUREMENTS.find(row => row.id === id) || null;
}

function decomposeMeasurement(measurement) {
  if (!measurement || typeof measurement !== 'object') throw new TypeError('measurement is required');
  const tps = finite(measurement.tps, 'measurement.tps', EPS);
  const tpotMs = 1000 / tps;
  const computeMs = Number.isFinite(measurement.computeMs) ? measurement.computeMs : null;
  const exposedFlashWaitMs = Number.isFinite(measurement.exposedFlashWaitMs) ? measurement.exposedFlashWaitMs : 0;
  const residualMs = computeMs === null ? null : tpotMs - computeMs - exposedFlashWaitMs;
  return {
    tpotMs,
    computeMs,
    exposedFlashWaitMs,
    residualMs,
    accountedMs: computeMs === null ? null : computeMs + exposedFlashWaitMs,
    accountedFraction: computeMs === null ? null : (computeMs + exposedFlashWaitMs) / tpotMs
  };
}

function measuredDenseBackendRatio(hardwareId, modelId, fasterBackend = 'gpu', slowerBackend = 'cpu') {
  const faster = MOBILE_AP_MEASUREMENTS.find(x => x.hardwareId === hardwareId && x.modelId === modelId && x.backend === fasterBackend && x.offloading === 'none');
  const slower = MOBILE_AP_MEASUREMENTS.find(x => x.hardwareId === hardwareId && x.modelId === modelId && x.backend === slowerBackend && x.offloading === 'none');
  if (!faster || !slower) return null;
  return {
    hardwareId,
    modelId,
    fasterBackend,
    slowerBackend,
    tpsRatio: faster.tps / slower.tps,
    latencyRatio: slower.tps / faster.tps,
    evidence: 'same-device-same-model-measured'
  };
}

function rooflineLatencyMs({ operations, bytes, peakOpsPerSec, memoryBandwidthGBs, computeEfficiency = 1, memoryEfficiency = 1, overheadMs = 0 }) {
  finite(operations, 'operations');
  finite(bytes, 'bytes');
  finite(peakOpsPerSec, 'peakOpsPerSec', EPS);
  finite(memoryBandwidthGBs, 'memoryBandwidthGBs', EPS);
  finite(computeEfficiency, 'computeEfficiency', EPS);
  finite(memoryEfficiency, 'memoryEfficiency', EPS);
  finite(overheadMs, 'overheadMs');
  if (computeEfficiency > 1 || memoryEfficiency > 1) throw new RangeError('efficiency must be <= 1');
  const computeMs = operations / (peakOpsPerSec * computeEfficiency) * 1000;
  const memoryMs = bytes / (memoryBandwidthGBs * 1e9 * memoryEfficiency) * 1000;
  const dominant = computeMs >= memoryMs ? 'compute' : 'memory';
  return { totalMs: Math.max(computeMs, memoryMs) + overheadMs, computeMs, memoryMs, overheadMs, dominant };
}

function exposedFlashWaitMs({ flashReadyMs, computeEndMs, overlapEfficiency = 1 }) {
  finite(flashReadyMs, 'flashReadyMs');
  finite(computeEndMs, 'computeEndMs');
  finite(overlapEfficiency, 'overlapEfficiency');
  if (overlapEfficiency > 1) throw new RangeError('overlapEfficiency must be <= 1');
  const hiddenByComputeMs = Math.min(flashReadyMs, computeEndMs * overlapEfficiency);
  return Math.max(0, flashReadyMs - hiddenByComputeMs);
}

function predictTokenFromMeasuredComponents({ computeMs, exposedFlashWaitMs: flashWaitMs, residualMs = 0 }) {
  finite(computeMs, 'computeMs');
  finite(flashWaitMs, 'exposedFlashWaitMs');
  // Measured phases can overlap. Keep the signed reconciliation term for identity replay.
  finite(residualMs, 'residualMs', -Infinity);
  const tpotMs = computeMs + flashWaitMs + residualMs;
  if (tpotMs < 0) throw new RangeError('Signed residual exceeds total component time.');
  return { tpotMs, tps: tpotMs > EPS ? 1000 / tpotMs : Infinity, computeMs, exposedFlashWaitMs: flashWaitMs, residualMs };
}

function predictBackendFromAnchor({ anchorId, targetBackend, computeScale = null, preserveExposedFlashWait = true, residualScale = 1 }) {
  const anchor = measurementById(anchorId);
  if (!anchor) throw new Error(`Unknown measurement anchor: ${anchorId}`);
  const parts = decomposeMeasurement(anchor);
  if (parts.computeMs === null) throw new Error('Anchor lacks measured computeMs; use an offload measurement with compute decomposition.');
  let scale = computeScale;
  let scaleEvidence = 'explicit';
  if (scale === null && anchor.backend === 'cpu' && targetBackend === 'gpu') {
    const ratio = measuredDenseBackendRatio(anchor.hardwareId, 'gemma4-e4b', 'gpu', 'cpu');
    if (!ratio) throw new Error('No same-device CPU/GPU calibration pair available.');
    scale = ratio.latencyRatio;
    scaleEvidence = ratio.modelId === anchor.modelId ? ratio.evidence : 'same-device-cross-model-transfer';
  }
  if (!Number.isFinite(scale) || scale <= 0) {
    throw new Error('A positive computeScale is required. NPU is intentionally not inferred from TOPS alone.');
  }
  const computeMs = parts.computeMs * scale;
  const flashWaitMs = preserveExposedFlashWait ? parts.exposedFlashWaitMs : 0;
  const residualMs = (parts.residualMs ?? 0) * finite(residualScale, 'residualScale');
  return {
    schema: MOBILE_AP_SCHEMA,
    anchorId,
    targetBackend,
    prediction: predictTokenFromMeasuredComponents({ computeMs, exposedFlashWaitMs: flashWaitMs, residualMs }),
    calibration: { computeScale: scale, evidence: scaleEvidence, flashPolicy: preserveExposedFlashWait ? 'preserve-exposed-wait' : 'caller-recompute-required' },
    confidence: targetBackend === 'gpu' && scaleEvidence === 'same-device-same-model-measured' ? 'medium' : 'low',
    warning: preserveExposedFlashWait ? 'Compute acceleration can reduce overlap and increase exposed Flash wait; recompute from a raw Flash timeline when available.' : null
  };
}

function calibrationReport() {
  const rows = MOBILE_AP_MEASUREMENTS.map(measurement => ({ id: measurement.id, ...decomposeMeasurement(measurement) }));
  const denseGpuCpu = measuredDenseBackendRatio('sm8850_galaxy', 'gemma4-e4b');
  return {
    schema: MOBILE_AP_SCHEMA,
    rows,
    denseGpuCpu,
    validationAnchors: {
      sm8850GemmaResidualMs: rows.find(x => x.id === 's26-sm8850-gemma4-26b-a4b-cpu-offload')?.residualMs ?? null,
      sm8750GemmaResidualMs: rows.find(x => x.id === 's25-sm8750-gemma4-26b-a4b-cpu-offload')?.residualMs ?? null
    }
  };
}

const api = {
  MOBILE_AP_SCHEMA,
  MOBILE_AP_HARDWARE,
  MOBILE_AP_MEASUREMENTS,
  measurementById,
  decomposeMeasurement,
  measuredDenseBackendRatio,
  rooflineLatencyMs,
  exposedFlashWaitMs,
  predictTokenFromMeasuredComponents,
  predictBackendFromAnchor,
  calibrationReport
};

if (typeof module === 'object' && module.exports) module.exports = api;
if (typeof globalThis === 'object') globalThis.MobileAPRoofline = Object.freeze(api);
