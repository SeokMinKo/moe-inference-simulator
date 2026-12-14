'use strict';

const THEME_STORAGE_KEY = 'moe-ssd-theme';

function normalizedTheme(theme) {
  return theme === 'light' ? 'light' : 'dark';
}

function applyTheme(theme, options = {}) {
  const selected = normalizedTheme(theme);
  const root = options.root || (typeof document === 'object' ? document.documentElement : null);
  const button = options.button || (typeof $ === 'function' ? $('themeToggle') : null);
  const storage = Object.prototype.hasOwnProperty.call(options, 'storage')
    ? options.storage
    : typeof localStorage === 'undefined' ? null : localStorage;
  root?.setAttribute('data-theme', selected);
  if (button) {
    const light = selected === 'light';
    button.textContent = light ? '어둡게' : '밝게';
    button.setAttribute('aria-label', light ? '어두운 테마로 전환' : '밝은 테마로 전환');
    button.setAttribute('aria-pressed', String(light));
  }
  if (options.persist !== false && storage) {
    try {
      storage.setItem(THEME_STORAGE_KEY, selected);
    } catch (error) {
      console.warn('테마 설정 저장 실패', { message: error.message });
    }
  }
  if (options.redraw !== false) {
    if (typeof lastResult === 'object' && lastResult && !lastResult.error) {
      drawPerformance(lastResult); renderStorageIO(lastResult); drawMemory(lastResult);
    }
    if (typeof activeSweepExecution === 'object' && activeSweepExecution && typeof renderSweepResults === 'function') renderSweepResults(activeSweepExecution);
  }
  return selected;
}

function initializeTheme(options = {}) {
  const root = options.root || (typeof document === 'object' ? document.documentElement : null);
  const button = options.button || (typeof $ === 'function' ? $('themeToggle') : null);
  const storage = Object.prototype.hasOwnProperty.call(options, 'storage')
    ? options.storage
    : typeof localStorage === 'undefined' ? null : localStorage;
  const media = options.media || (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: light)') : null);
  let stored = null;
  if (storage) {
    try {
      stored = storage.getItem(THEME_STORAGE_KEY);
    } catch (error) {
      console.warn('테마 설정 읽기 실패', { message: error.message });
    }
  }
  let current = stored === 'light' || stored === 'dark' ? stored : media?.matches ? 'light' : 'dark';
  current = applyTheme(current, { ...options, root, button, storage, persist: false });
  if (button) button.onclick = () => {
    current = applyTheme(current === 'light' ? 'dark' : 'light', { ...options, root, button, storage, persist: true });
  };
  return current;
}

function initializeResponsiveChartRedraw(options = {}) {
  const target = options.target || (typeof window === 'object' ? window : null);
  const schedule = options.requestAnimationFrame || (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : callback => setTimeout(callback, 0));
  if (!target?.addEventListener) return false;
  let redrawPending = false;
  target.addEventListener('resize', () => {
    if (redrawPending) return;
    redrawPending = true;
    schedule(() => {
      redrawPending = false;
      if (typeof lastResult === 'object' && lastResult && !lastResult.error) {
        drawPerformance(lastResult);
        renderStorageIO(lastResult);
        drawMemory(lastResult);
      }
    });
  });
  return true;
}

function initializeResponsiveGraphFilters(options = {}) {
  const disclosure = options.disclosure || $('graphFilterDisclosure');
  const media = options.media || (typeof matchMedia === 'function' ? matchMedia('(max-width: 720px)') : null);
  if (!disclosure) return false;
  const sync = () => { disclosure.open = !media?.matches; };
  sync();
  media?.addEventListener?.('change', sync);
  return true;
}

function hardwareTarget(label, sourceUrl, capacity, bw, device, type = 'unified', evidence = {}) {
  const discrete = type === 'discrete';
  const theoreticalBw = evidence.theoreticalBw ?? bw;
  return Object.freeze({
    label, sourceUrl, device, bw, theoreticalBw, ...evidence,
    confidence: type === 'mobile' ? 'third-party' : 'official',
    sourced: capacity + (discrete ? ' GB VRAM' : ' GB unified memory') +
      ' · ' + bw + ' GB/s (이론 최대 ' + theoreticalBw + ' GB/s)',
    manual: (discrete ? 'host RAM, host DRAM bandwidth, effective PCIe bandwidth, ' : '') +
      'effective SSD bandwidth, storage latency/QD, and model runtime compute calibration',
    values: Object.freeze(discrete ? { arch: 'discrete', vram: capacity } :
      { arch: 'unified', host: capacity, dramBW: bw })
  });
}

const GUIDED_HW_PRESETS = Object.freeze({
  'nvidia-dgx-spark-128': hardwareTarget('NVIDIA DGX Spark · 128 GB',
    'https://www.nvidia.com/en-us/products/workstations/dgx-spark/', 128, 273,
    "NVIDIA DGX Spark (GB10 · 128 GB)", 'unified', {
      evidenceUrls:["https://docs.nvidia.com/dgx/dgx-spark/hardware.html"],
      evidenceLabels:["NVIDIA DGX Spark · Hardware"],
      bandwidthNote:'128 GB · LPDDR5X 256-bit · 273 GB/s · 1 PFLOP FP4 sparse'
    }),
  'apple-macbook-pro-m5-max-128': hardwareTarget('Apple MacBook Pro · M5 Max · 128 GB',
    'https://support.apple.com/en-us/126318', 128, 614,
    "MacBook Pro 14\"/16\" (M5 Max · 40-core GPU · 128 GB)"),
  'apple-mac-studio-m3-ultra-512': hardwareTarget('Apple Mac Studio · M3 Ultra · 512 GB',
    'https://support.apple.com/en-us/122211', 512, 819,
    "Mac Studio (M3 Ultra · 80-core GPU · 512 GB)", 'unified', {
      sourceUrls: Object.freeze([
        'https://www.apple.com/newsroom/2025/03/apple-reveals-m3-ultra-taking-apple-silicon-to-a-new-extreme/',
        'https://support.apple.com/en-us/122211'
      ]),
      sourceLabels: Object.freeze(['512 GB memory source', '819 GB/s bandwidth source'])
    }),
  'nvidia-rtx-5090-32': hardwareTarget('NVIDIA GeForce RTX 5090 · 32 GB',
    'https://www.nvidia.com/en-us/geforce/graphics-cards/50-series/rtx-5090/', 32, 1792,
    "NVIDIA GeForce RTX 5090 (32 GB)", 'discrete', {
      evidenceUrls: ['https://images.nvidia.com/aem-dam/Solutions/geforce/blackwell/nvidia-rtx-blackwell-gpu-architecture.pdf'],
      evidenceLabels: ['NVIDIA RTX Blackwell Whitepaper · Appendix A (PDF)'],
      bandwidthNote: 'GDDR7 512-bit · 1792 GB/s'
    }),
  'amd-radeon-pro-w7900-48': hardwareTarget('AMD Radeon PRO W7900 · 48 GB',
    'https://www.amd.com/en/products/graphics/workstations/radeon-pro/w7900.html', 48, 864,
    "AMD Radeon PRO W7900 (48 GB)", 'discrete'),
  'snapdragon-x2-elite-extreme': hardwareTarget('Snapdragon X2 Elite Extreme',
    'https://www.qualcomm.com/laptops/products/snapdragon-x2-elite', 64, 228,
    "ASUS Zenbook A16 (UX3607 · X2E-94/96-100)", 'unified', {
      capacityAssumption: true,
      evidenceUrls:["https://www.notebookcheck.net/Qualcomm-Snapdragon-X2-Elite-Extreme-Analysis-Benchmarks-Efficiency-Serious-rival-for-Apple-and-a-problem-for-AMD-Intel.1266974.0.html"],
      evidenceLabels:["Notebookcheck · Zenbook A16 · LPDDR5X-9523"],
      bandwidthNote:'Zenbook A16 48 GB 리뷰 · LPDDR5X 9523 MT/s · 192-bit · 228 GB/s · 프리셋은 중상위 용량 64 GB 가정 (Snapdragon X2 최대 128 GB)'
    }),
  'snapdragon-x2-elite': hardwareTarget('Snapdragon X2 Elite',
    'https://www.qualcomm.com/laptops/products/snapdragon-x2-elite', 64, 152,
    "ASUS Zenbook A14 (UX3704NA · X2E-88-100)", 'unified', {
      capacityAssumption: true,
      evidenceUrls:["https://www.notebookcheck.net/Qualcomm-Snapdragon-X2-Elite-Extreme-Analysis-Benchmarks-Efficiency-Serious-rival-for-Apple-and-a-problem-for-AMD-Intel.1266974.0.html"],
      evidenceLabels:["Notebookcheck · Zenbook A14 · LPDDR5X-9523"],
      bandwidthNote:'Zenbook A14 32 GB 리뷰 · LPDDR5X 9523 MT/s · 128-bit · 152 GB/s · 프리셋은 중상위 용량 64 GB 가정 (Snapdragon X2 최대 128 GB)'
    }),
  'amd-ryzen-ai-max-plus-395': hardwareTarget('AMD Ryzen AI Max+ 395 · Strix Halo',
    'https://www.amd.com/en/products/processors/laptop/ryzen/ai-300-series/amd-ryzen-ai-max-plus-395.html', 128, 256,
    "ASUS ROG Flow Z13 (2025) / HP ZBook Ultra G1a"),
  'intel-panther-lake': hardwareTarget('Intel Core Ultra Series 3 (Panther Lake)',
    'https://www.intel.com/content/www/us/en/products/details/processors/core-ultra.html', 64, 153.6,
    "ASUS Zenbook Duo (UX8407) / Lenovo Yoga Slim 7i Ultra (Core Ultra X9 388H)", 'unified', {
      capacityAssumption: true,
      evidenceUrls:["https://www.notebookcheck.net/Intel-Panther-Lake-Core-Ultra-X9-388H-performance-analysis-Outpaces-Arrow-Lake-and-exceeds-Zen-5-in-efficiency.1212583.0.html"],
      evidenceLabels:["Notebookcheck · Core Ultra X9 388H"],
      bandwidthNote:'Zenbook Duo UX8407 32 GB 리뷰 · LPDDR5X 9600 MT/s · 128-bit · 153.6 GB/s · 프리셋은 중상위 용량 64 GB 가정 (Panther Lake X 최대 96 GB)'
    }),
  'intel-lunar-lake': hardwareTarget('Intel Core Ultra Series 2 (Lunar Lake)',
    'https://www.intel.com/content/www/us/en/products/details/processors/core-ultra/series-2.html', 32, 136.5,
    "ASUS Zenbook S 14 (UX5406 · Core Ultra 9 288V)", 'unified', {
      evidenceUrls:["https://www.notebookcheck.net/Intel-Core-Ultra-9-288V-Processor-Benchmarks-and-Specs.856335.0.html"],
      evidenceLabels:["Notebookcheck · Core Ultra 9 288V"],
      bandwidthNote:'LPDDR5X-8533 · 128-bit · 136.5 GB/s'
    }),
  'snapdragon-8-elite-gen-5': hardwareTarget('Snapdragon 8 Elite Gen 5',
    'https://www.qualcomm.com/products/mobile/snapdragon/smartphones/snapdragon-8-series-mobile-platforms/snapdragon-8-elite-gen-5', 16, 84.8,
    "OnePlus 15 (16 GB · LPDDR5X Ultra+)", 'mobile', {
      evidenceUrls:["https://arxiv.org/html/2606.13740v1", "https://www.notebookcheck.net/OnePlus-15-Top-tier-variant-has-a-hidden-RAM-speed-boost.1163436.0.html", "https://www.notebookcheck.net/Qualcomm-Snapdragon-8-Elite-Gen-5-for-Galaxy-Processor-Benchmarks-and-Specs.1271123.0.html"],
      evidenceLabels:["arXiv:2606.13740 · SM8850 Hexagon NPU profiling", "Notebookcheck · OnePlus 15 16 GB LPDDR5X Ultra+ 10667 Mbps", "Notebookcheck · SM8850 64-bit 5300 MHz"],
      bandwidthNote:'89.4 INT8 TOPS · OnePlus 15 16 GB (LPDDR5X Ultra+ 10667 Mbps) · SM8850 4×16-bit 5300 MHz 버스 상한 84.8 GB/s (이론 최대 84.8 GB/s; 12 GB 모델 LPDDR5X Ultra 9600 Mbps = 76.8 GB/s)'
    }),
  'snapdragon-8-elite': hardwareTarget('Snapdragon 8 Elite',
    'https://www.qualcomm.com/products/mobile/snapdragon/smartphones/snapdragon-8-series-mobile-platforms/snapdragon-8-elite-mobile-platform', 16, 76.8,
    "Samsung Galaxy S25 Ultra (LPDDR5X-9600 · 기기별 구성 가정)", 'mobile', {
      theoreticalBw: 84.8,
      evidenceUrls:["https://arxiv.org/html/2606.13740v1", "https://www.notebookcheck.net/Qualcomm-Snapdragon-8-Elite-for-Galaxy-Processor-Benchmarks-and-Specs.961308.0.html", "https://www.notebookcheck.net/Samsung-confirms-Galaxy-S25-series-uses-Micron-RAM-and-storage.966354.0.html"],
      evidenceLabels:["arXiv:2606.13740 · SM8750 Hexagon NPU profiling", "Notebookcheck · Snapdragon 8 Elite for Galaxy 4×16-bit LPDDR5X-4800", "Notebookcheck · Galaxy S25 Micron LPDDR5X"],
      bandwidthNote:'65.25 INT8 TOPS · Galaxy S25 Ultra (Snapdragon 8 Elite for Galaxy 4×16-bit LPDDR5X-9600 / 4800 MHz 기준 기기별 구성 가정 · 제조사 표 MT/s 미기재) 76.8 GB/s (이론 최대 84.8 GB/s · SM8750 5300 MHz)'
    }),
  'mediatek-dimensity-9500': hardwareTarget('MediaTek Dimensity 9500',
    'https://www.mediatek.com/products/smartphones/mediatek-dimensity-9500', 16, 76.8,
    "vivo X300 Pro (표준 16 GB · LPDDR5X Ultra)", 'mobile', {
      theoreticalBw: 85.3,
      evidenceUrls:["https://www.techinsights.com/blog/dimensity-9500-debuts-arm-c1-cores-and-dual-npu", "https://www.vivo.com/en/products/param/x300-pro", "https://www.notebookcheck.net/OnePlus-15-Top-tier-variant-has-a-hidden-RAM-speed-boost.1163436.0.html"],
      evidenceLabels:["TechInsights · Dimensity 9500 NPU 990 100 TOPS", "vivo X300 Pro · 16 GB LPDDR5X Ultra", "Notebookcheck · LPDDR5X Ultra 9600 / Ultra+ 10667 Mbps"],
      bandwidthNote:'100 INT8 TOPS · vivo X300 Pro 표준 16 GB (LPDDR5X Ultra 4×16-bit · 9600 Mbps 등급 매핑 가정, 공식 표 Mbps 미기재) 76.8 GB/s (이론 최대 85.3 GB/s · LPDDR5X-10667 / 포토그래퍼 에디션 Ultra Pro)'
    }),
  'apple-a19-pro': hardwareTarget('Apple A19 Pro',
    'https://www.apple.com/iphone-17-pro/specs/', 12, 76.8,
    "iPhone 17 Pro / 17 Pro Max (12 GB)", 'mobile', {
      evidenceUrls:["https://en.wikipedia.org/wiki/Apple_A19", "https://www.notebookcheck.net/Apple-A19-Pro-Processor-Benchmarks-and-Specs.1126974.0.html"],
      evidenceLabels:["Wikipedia · Apple A19", "Notebookcheck · Apple A19 Pro"],
      bandwidthNote:'35 INT8 TOPS · iPhone 17 Pro 12 GB · LPDDR5X 9600 MT/s × 64-bit ÷ 8 = 76.8 GB/s (제3자 추정치)'
    }),
  'nvidia-rtx-pro-6000-96': hardwareTarget('NVIDIA RTX PRO 6000 Blackwell Workstation (96 GB)',
    'https://www.nvidia.com/en-us/products/workstations/professional-desktop-gpus/rtx-pro-6000/', 96, 1792,
    "NVIDIA RTX PRO 6000 Blackwell Workstation (600W · 96 GB)", 'discrete', {
      evidenceUrls:["https://www.nvidia.com/content/dam/en-zz/Solutions/design-visualization/quadro-product-literature/pdf/NVIDIA-RTX-Blackwell-PRO-GPU-Architecture-v1_1.pdf"],
      evidenceLabels:["NVIDIA RTX Blackwell PRO GPU Architecture · Table 4, pp. 46–47 (PDF)"],
      bandwidthNote:'GDDR7 ECC 512-bit · 1792 GB/s'
    }),
  'amd-radeon-ai-pro-r9700-32': hardwareTarget('AMD Radeon AI PRO R9700 (32 GB)',
    'https://www.amd.com/en/products/graphics/workstations/radeon-ai-pro/ai-9000-series/amd-radeon-ai-pro-r9700.html', 32, 640,
    "AMD Radeon AI PRO R9700 (32 GB)", 'discrete'),
  'nvidia-jetson-agx-thor-128': hardwareTarget('NVIDIA Jetson AGX Thor (128 GB)',
    'https://www.nvidia.com/en-us/autonomous-machines/embedded-systems/jetson-thor/', 128, 273,
    "NVIDIA Jetson AGX Thor Developer Kit (T5000 · MAXN 130W · 128 GB)", 'unified', {
      evidenceUrls:["https://developer.nvidia.com/downloads/assets/embedded/secure/jetson/thor/docs/jetson-thor-series-modules-datasheet_ds-11945-001.pdf"],
      evidenceLabels:["NVIDIA Jetson Thor DS-11945-001 (PDF)"],
      bandwidthNote:'Jetson T5000 MAXN 130W · 128 GB · 273 GB/s · 각주 5에 따라 FP8 TFLOPS = INT8 TOPS'
    })
});

const GUIDED_RESOURCE_LABELS = Object.freeze({
  storage: '스토리지',
  'data-movement': '데이터 이동',
  compute: '연산',
  'capacity-policy': '용량 / 정책'
});
const GUIDED_PHASE_LABELS = Object.freeze({
  prefill: '프리필 (Prefill)',
  'first-token': '첫 토큰 (First token)',
  decode: '디코드 (Decode)',
  'memory-pressure': '메모리 압력 (Memory pressure)'
});

function guidedSweepParameterFor(resourceId, config) {
  if (resourceId === 'storage') return 'ssdBW';
  if (resourceId === 'data-movement') {
    if (config?.mode === 'afm3') return 'patchBW';
    return config?.arch === 'discrete' ? 'pcieBW' : 'dramBW';
  }
  if (resourceId === 'compute') {
    if (config?.mode === 'afm3') return 'ffn';
    if (config?.mode === 'bigmoe-edge') return 'runtime.attentionMs';
    if (config?.compute?.mode === 'calibrated') return 'compute.' + config.compute.attentionDevice + '.attentionMs';
    return 'attn';
  }
  if (resourceId === 'capacity-policy') return 'host';
  return null;
}

function guidedRankBottlenecks(insight, config = null) {
  if (!insight || !Array.isArray(insight.phases)) return [];
  const strongest = new Map();
  for (const phase of insight.phases) {
    for (const resource of phase.resources || []) {
      const current = strongest.get(resource.id);
      if (!current || resource.score > current.score) {
        strongest.set(resource.id, {
          resourceId: resource.id,
          resourceLabel: GUIDED_RESOURCE_LABELS[resource.id] || resource.label,
          score: resource.score,
          phaseId: phase.id,
          phaseLabel: GUIDED_PHASE_LABELS[phase.id] || phase.label,
          tradeoff: resource.recommendation?.tradeoff || '',
          direction: resource.recommendation?.direction || '',
          parameterPath: config ? guidedSweepParameterFor(resource.id, config) : null
        });
      }
    }
  }
  return [...strongest.values()].sort((a, b) => b.score - a.score || a.resourceId.localeCompare(b.resourceId)).slice(0, 2);
}

function guidedSweepValues(descriptor, baseline) {
  if (descriptor?.type !== 'number' || !Number.isFinite(baseline) || baseline === 0) return autoSweepValues(descriptor, baseline);
  const ratios = [0.25, 0.5, 1, 2, 4];
  const values = ratios.map(ratio => clamp(baseline * ratio, descriptor.min, descriptor.max)).map(value => descriptor.integer ? Math.round(value) : Number(value.toPrecision(12)));
  return [...new Set(values)].sort((a, b) => a - b);
}

function guidedSweepSelections(insight, config) {
  const catalog = sweepCatalogForConfig(config);
  const descriptors = new Map(catalog.map(item => [item.path, item]));
  const selections = [];
  for (const item of guidedRankBottlenecks(insight, config)) {
    const descriptor = descriptors.get(item.parameterPath);
    if (!descriptor) continue;
    const baseline = sweepValueAtPath(config, descriptor.path);
    const values = guidedSweepValues(descriptor, baseline);
    if (values.length < 2 || values.every(value => stableValue(value) === stableValue(baseline))) continue;
    selections.push({ path: descriptor.path, values, resourceId: item.resourceId, score: item.score });
  }
  return selections.slice(0, 2);
}

function guidedThroughputSummary(execution) {
  if (execution?.status !== 'completed' || execution?.baselineMetrics?.status !== 'completed') return { measured: false };
  const baseline = execution?.baselineMetrics?.aggregateTPS;
  if (!(Number.isFinite(baseline) && baseline > 0)) return { measured: false };
  const completed = (execution.results || []).filter(row => row?.metrics?.status === 'completed' && Number.isFinite(row.metrics.aggregateTPS));
  if (!completed.length) return { measured: false };
  const sorted = [...completed].sort((a, b) => a.metrics.aggregateTPS - b.metrics.aggregateTPS);
  const worst = sorted[0];
  const best = sorted[sorted.length - 1];
  const percent = value => Math.round((value / baseline - 1) * 10000) / 100;
  return {
    measured: true,
    baselineAggregateTPS: baseline,
    bestAggregateTPS: best.metrics.aggregateTPS,
    worstAggregateTPS: worst.metrics.aggregateTPS,
    bestImprovementPct: percent(best.metrics.aggregateTPS),
    worstImprovementPct: percent(worst.metrics.aggregateTPS),
    bestChanges: sweepClone(best.changes),
    completedScenarios: completed.length
  };
}

function guidedSweepMatchesResult(execution, result) {
  if (!execution?.baselineConfig || !result?.c) return false;
  return stableValue(execution.baselineConfig) === stableValue(result.c);
}

function createGuidedSweepContract(selections) {
  return {
    schema: 'guided-oat/v1',
    objective: 'aggregateTPS',
    selections: (selections || []).slice(0, 2).map(selection => ({ path: selection.path, values: sweepClone(selection.values) }))
  };
}

function guidedSweepMatchesAnalysis(execution, result, insight) {
  if (!guidedSweepMatchesResult(execution, result)) return false;
  if (execution.status !== 'completed' || execution.baselineMetrics?.status !== 'completed') return false;
  if (execution.definition?.mode !== 'oat' || execution.guidedContract?.schema !== 'guided-oat/v1' || execution.guidedContract.objective !== 'aggregateTPS') return false;
  const expected = createGuidedSweepContract(guidedSweepSelections(insight, result.c));
  const actual = createGuidedSweepContract(execution.selections);
  if (expected.selections.length === 0 || stableValue(execution.guidedContract.selections) !== stableValue(expected.selections) || stableValue(actual.selections) !== stableValue(expected.selections)) return false;
  const allowed = new Map(expected.selections.map(selection => [selection.path, new Set(selection.values.map(stableValue))]));
  const rowsMatch = rows => Array.isArray(rows) && rows.length > 0 && rows.every(row => {
    const changes = Object.entries(row?.changes || {});
    return changes.length === 1 && allowed.get(changes[0][0])?.has(stableValue(changes[0][1]));
  });
  return rowsMatch(execution.scenarios) && rowsMatch(execution.results) && execution.scenarios.length === execution.results.length;
}

function guidedScrollBehavior(targetWindow) {
  if (!targetWindow?.matchMedia) return 'auto';
  return targetWindow.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

function renderGuidedHardwarePresetSummary(preset) {
  const target = typeof $ === 'function' ? $('hardwarePresetSummary') : null;
  if (!target) return;
  if (!preset) {
    target.innerHTML = '<b>사용자 지정 하드웨어 입력</b> · 하드웨어 제품 대상을 선택하지 않았습니다. 모든 하드웨어 및 스토리지 값을 직접 입력합니다.';
    return;
  }
  const estimated = preset.confidence === 'third-party';
  const basis = estimated ? '<strong>제3자 추정치 (third-party)</strong> · 실제 기기별 메모리 구성을 확인하세요' :
    preset.capacityAssumption ? '플랫폼 지원 범위 내 용량 가정' : '공식 출처에서 적용';
  const sourceUrls = Array.isArray(preset.sourceUrls) ? preset.sourceUrls : [preset.sourceUrl];
  const evidenceUrls = Array.isArray(preset.evidenceUrls) ? preset.evidenceUrls : [];
  const sourceLinks = [...sourceUrls, ...evidenceUrls].flatMap((url, index) => {
    const safeUrl = typeof url === 'string' && /^https:\/\/[^\s"'<>]+$/.test(url) ? url : null;
    if (!safeUrl) return [];
    const label = index >= sourceUrls.length
      ? preset.evidenceLabels?.[index - sourceUrls.length] || '수치 근거'
      : preset.sourceLabels?.[index] || (estimated ? '제품 정보' : '공식 사양');
    return [`<a href="${presetHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${presetHtml(label)}</a>`];
  });
  const source = sourceLinks.length ? sourceLinks.join(' · ') : '출처를 사용할 수 없음';
  target.innerHTML = `<b>${presetHtml(preset.label)}</b><br>대표 기기 · ${presetHtml(preset.device)}<br>${basis}: ${presetHtml(preset.sourced)} · ${source}<br>` +
    (preset.bandwidthNote ? `수치 근거 · ${presetHtml(preset.bandwidthNote)}<br>` : '') +
    `시스템 및 워크로드 의존 항목은 현재 입력을 유지합니다: ${presetHtml(preset.manual)}.`;
}

function applyGuidedHardwarePreset(id) {
  if (id === 'custom') {
    renderGuidedHardwarePresetSummary(null);
    return true;
  }
  if (!Object.hasOwn(GUIDED_HW_PRESETS, id)) return false;
  const preset = GUIDED_HW_PRESETS[id];
  for (const [controlId, value] of Object.entries(preset.values)) {
    const control = typeof $ === 'function' ? $(controlId) : null;
    if (control) control.value = String(value);
  }
  renderGuidedHardwarePresetSummary(preset);
  if (typeof syncModeControls === 'function') syncModeControls(false);
  return true;
}

function markGuidedHardwareCustom() {
  const preset = typeof $ === 'function' ? $('hardwarePreset') : null;
  if (preset) preset.value = 'custom';
  renderGuidedHardwarePresetSummary(null);
}

function setGuidedStep(step) {
  if (typeof document?.querySelectorAll !== 'function') return;
  document.querySelectorAll('[data-guide-step]').forEach(button => {
    const current = Number(button.dataset.guideStep) === step;
    if (current) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current');
  });
}

function renderGuidedAnalysis(insight, result = null) {
  const target = typeof $ === 'function' ? $('guidedAnalysisContent') : null;
  if (!target) return;
  const summary = $('guidedSweepSummary');
  const execution = typeof activeSweepExecution === 'undefined' ? null : activeSweepExecution;
  if (summary && !guidedSweepMatchesResult(execution, result)) {
    summary.innerHTML = '<span>현재 시나리오에 대한 비교 결과가 없습니다.</span>';
  }
  const config = result?.c || (typeof readCurrentSweepConfig === 'function' ? readCurrentSweepConfig() : null);
  const ranked = guidedRankBottlenecks(insight, config);
  const selections = config ? guidedSweepSelections(insight, config) : [];
  if (!ranked.length || !result || result.error) {
    target.innerHTML = '<div class="guidedEmpty">유효한 시뮬레이션을 실행하면 상위 병목 2개와 검증할 매개변수를 제안합니다.</div>';
    $('runGuidedSweep').disabled = true;
    return;
  }
  target.innerHTML = `<div class="guidedBottleneckGrid">${ranked.map((item, index) => `<article class="guidedBottleneck"><span class="rank">0${index + 1}</span><div><b>${advisorEscape(item.resourceLabel)}</b><small>${advisorEscape(item.phaseLabel)} · 상대 압력 ${item.score}/100</small><p>${advisorEscape(item.direction)}</p><p class="tradeoff"><b>부작용</b> ${advisorEscape(item.tradeoff)}</p></div></article>`).join('')}</div><div class="guidedSweepPlan"><b>검증 계획</b><span>${selections.map(selection => `${advisorEscape(selection.path)} · OAT ${selection.values.length}점`).join(' + ') || '현재 설정에서 자동 스윕 가능한 매개변수가 없습니다.'}</span></div>`;
  $('runGuidedSweep').disabled = selections.length === 0;
}

function renderGuidedSweepSummary(execution) {
  const target = typeof $ === 'function' ? $('guidedSweepSummary') : null;
  if (!target) return;
  const result = typeof lastResult === 'undefined' ? null : lastResult;
  const insight = result ? createBottleneckInsight(result) : null;
  if (!guidedSweepMatchesAnalysis(execution, result, insight)) {
    target.innerHTML = '<span>상위 병목 자동 분석으로 완료된 OAT 결과만 여기에 표시됩니다.</span>';
    return;
  }
  const summary = guidedThroughputSummary(execution);
  if (!summary.measured) {
    target.innerHTML = '<span>아직 완료된 비교 결과가 없습니다.</span>';
    return;
  }
  const sign = value => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
  target.innerHTML = `<div><span>기준 전체 TPS</span><b>${fmt(summary.baselineAggregateTPS, 2)}</b></div><div><span>최고 측정 개선</span><b class="${summary.bestImprovementPct >= 0 ? 'good' : 'bad'}">${sign(summary.bestImprovementPct)}</b></div><div><span>측정 범위</span><b>${sign(summary.worstImprovementPct)} → ${sign(summary.bestImprovementPct)}</b></div><div><span>최적 변경</span><b>${advisorEscape(Object.entries(summary.bestChanges).map(([key, value]) => `${key}=${value}`).join(', '))}</b></div>`;
  if (execution?.status === 'completed') setGuidedStep(3);
}

function prepareGuidedSweep() {
  if (!lastResult || lastResult.error) return;
  const insight = createBottleneckInsight(lastResult);
  const selections = guidedSweepSelections(insight, lastResult.c);
  if (!selections.length) return;
  sweepSelectedPaths = new Set(selections.map(selection => selection.path));
  sweepParameterDrafts.clear();
  for (const selection of selections) {
    sweepParameterDrafts.set(selection.path, {
      strategy: 'custom',
      min: selection.values[0],
      max: selection.values[selection.values.length - 1],
      step: 5,
      custom: selection.values.join(', ')
    });
  }
  $('sweepMode').value = 'oat';
  renderSweepParameterPicker();
  sweepOpener = $('runGuidedSweep');
  $('sweepLab').showModal();
  runSweepFromUI({ guidedContract: createGuidedSweepContract(selections) });
}

function initializeGuidedUI() {
  const controls = typeof $ === 'function' ? $('guidedControls') : null;
  if (!controls) return;
  const expert = $('expertModeToggle');
  expert.onclick = () => {
    const enabled = controls.classList.toggle('expert-enabled');
    expert.setAttribute('aria-pressed', String(enabled));
    expert.textContent = enabled ? '전문가 모드 닫기' : '전문가 모드 열기';
  };
  $('hardwarePreset').onchange = event => {
    if (applyGuidedHardwarePreset(event.target.value) && event.target.value !== 'custom') render(simulate());
  };
  for (const id of ['arch', 'host', 'vram', 'dramBW', 'pcieBW', 'ssdBW', 'lat', 'qd']) {
    const control = $(id);
    if (control) control.addEventListener('input', markGuidedHardwareCustom);
  }
  document.querySelectorAll('[data-guide-step]').forEach(button => button.onclick = () => {
    const step = Number(button.dataset.guideStep);
    setGuidedStep(step);
    const destination = step === 1 ? controls : step === 2 ? $('advisor') : $('guidedAnalysis');
    destination?.scrollIntoView({ behavior: guidedScrollBehavior(typeof window === 'undefined' ? null : window), block: 'start' });
  });
  $('runGuidedSweep').onclick = prepareGuidedSweep;
  setGuidedStep(1);
}
