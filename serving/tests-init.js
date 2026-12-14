const APP_INTEGRITY_COLIBRI_FIXTURE = Object.freeze(sweepClone(readColibri()));
const APP_INTEGRITY_AFM_FIXTURE = Object.freeze(sweepClone(readAFM()));

function verifyIntegrityScenario(c) {
  const result = runSimulationConfig({ ...c, prompt: 8, output: 2 });
  const artifact = createScenarioArtifact(result.c, result);
  const verified = parseScenarioArtifactReplay(JSON.stringify(artifact));
  const expected = globalThis.__ARTIFACT_V5_INSTALLED__ ? 'moe-ssd-sim/v5' : 'moe-ssd-sim/v4';
  return artifact.schemaVersion === expected && artifact.sweep === null &&
    verified.replayResult.runId === artifact.runId &&
    bottleneckInsightsMatch(artifact.insight, createBottleneckInsight(verified.replayResult));
}

function tests() {
  const log = [], t = (n, f) => { try { log.push((f() ? 'PASS ' : 'FAIL ') + n); } catch (e) { log.push(`ERROR ${n} ${e.message}`); } };
  const c = { ...sweepClone(APP_INTEGRITY_COLIBRI_FIXTURE), placement: 'manual', layers: 75, experts: 256, active: 8 };
  t('Deterministic Colibri result', () => simulateColibri(c).avg === simulateColibri(c).avg);
  t('SSD BW increase does not reduce TPS', () => simulateColibri({ ...c, ssdBW: c.ssdBW * 2 }).tps >= simulateColibri(c).tps);
  t('DRAM BW decrease does not increase TPS', () => simulateColibri({ ...c, dramBW: c.dramBW / 2 }).tps <= simulateColibri(c).tps + EPS);
  t('No swap below trigger', () => {
    const x = { ...c, host: 512, mem: { ...c.mem, backgroundGB: 0 } };
    return simulateColibri(x).state.totalSwapOutGB === 0;
  });
  t('Lower swap trigger starts no later', () => {
    const base = { ...c, host: 72, context: 20000, output: 16, dcache: 30, minDCache: 30, expertBacking: 'anonymous', mem: { ...c.mem, backgroundGB: 4, minHeadroomGB: 0, compressionEnabled: false, soft: 0.6, compress: 0.65, swap: 0.9, hard: 0.99, swapCapacityGB: 128 } };
    const a = simulateColibri(base), b = simulateColibri({ ...base, mem: { ...base.mem, swap: 0.7 } });
    const ta = a.state.swapStartToken ?? Infinity, tb = b.state.swapStartToken ?? Infinity;
    return tb <= ta;
  });
  t('File-backed reclaim avoids expert swap writes', () => {
    const x = { ...c, host: 64, context: 20000, output: 16, dcache: 30, minDCache: 0, expertBacking: 'file', mem: { ...c.mem, backgroundGB: 4, minHeadroomGB: 0, compressionEnabled: false, soft: 0.65, compress: 0.7, swap: 0.8, hard: 0.99 } };
    const r = simulateColibri(x);
    return !r.error && r.state.totalExpertReclaimedGB > 0 && r.state.swapExpertGB === 0;
  });
  t('Anonymous pressure can create swap traffic', () => {
    const x = { ...c, host: 72, context: 20000, output: 16, dcache: 30, minDCache: 30, expertBacking: 'anonymous', mem: { ...c.mem, backgroundGB: 4, minHeadroomGB: 0, compressionEnabled: false, soft: 0.65, compress: 0.7, swap: 0.75, hard: 0.99, swapCapacityGB: 128 } };
    const r = simulateColibri(x);
    if (!(r.state.totalSwapOutGB > 0)) throw new Error(`swap=${r.state.totalSwapOutGB} peak=${r.state.peakPhysicalGB} policy=${r.c.mem.policy}`);
    return true;
  });
  t('Observed DRAM BW respects configured', () => {
    const r = simulateColibri({ ...c, dramBW: 20 });
    return r.state.peakDramGBs <= 20.001;
  });
  t('More memory delays or removes swap', () => {
    const x = { ...c, host: 72, context: 20000, output: 16, dcache: 30, minDCache: 30, expertBacking: 'anonymous', mem: { ...c.mem, backgroundGB: 4, minHeadroomGB: 0, compressionEnabled: false, soft: 0.65, compress: 0.7, swap: 0.75, hard: 0.99, swapCapacityGB: 128 } };
    const a = simulateColibri(x), b = simulateColibri({ ...x, host: 128 });
    return (b.state.swapStartToken ?? Infinity) >= (a.state.swapStartToken ?? Infinity);
  });
  t('Pinned Experts create no Expert storage reads', () => {
    const x = { ...c, prompt: 1, output: 2, host: 512, pinned: 400, dcache: 0, minDCache: 0, vcache: 0, page: 0, odirect: true };
    const r = simulateColibri(x);
    return !r.error && !(r.storageByKind['expert-demand-read'] || 0) && !(r.storageByKind['expert-prefetch-read'] || 0);
  });
  t('Queue depth is applied exactly once', () => {
    const x = { ...c, prompt: 0, output: 1, layers: 1, experts: 256, active: 8, pinned: 0, dcache: 0, minDCache: 0, vcache: 0, pf: false, qd: 2, ssdBW: 1000000, lat: 10000, resident: 0, kvKB: 0, attn: 0, ems: 0, par: 8, dramBW: 1000000 };
    const r = simulateColibri(x);
    return r.ssdBusy >= 39.9 && r.ssdBusy <= 40.1;
  });
  t('Prefill warms the first decode Expert', () => {
    const x = { ...c, prompt: 16, output: 1, layers: 1, experts: 1, active: 1, pinned: 0, dcache: 0.02, minDCache: 0, vcache: 0, pf: false, attn: 0, ems: 0, dramBW: 1000000 };
    const r = simulateColibri(x);
    return !r.error && !(r.storageByKind['expert-demand-read'] || 0) && r.tot.d === 1 && r.prefillBreakdown.storageGB > 0;
  });
  t('Prefill compute changes TTFT', () => {
    const x = { ...c, prompt: 128, output: 1, arch: 'unified', host: 512, pinned: 357, dcache: 0, minDCache: 0, vcache: 0, pf: false, attn: 5, dramBW: 1000000 };
    const fast = simulateColibri(x), slow = simulateColibri({ ...x, attn: 20 });
    return !fast.error && !slow.error && slow.ttft - fast.ttft > 300;
  });
  t('Auto placement grows with RAM and VRAM', () => {
    const x = { ...c, placement: 'auto', prompt: 0, output: 1, context: 1024, arch: 'discrete', host: 64, vram: 8, pinned: 0, dcache: 0, vcache: 0, pf: false };
    const small = simulateColibri(x).c, large = simulateColibri({ ...x, host: 128, vram: 24 }).c;
    return large.dcache > small.dcache && large.vcache > small.vcache;
  });
  t('Manual placement preserves cache budgets', () => {
    const r = simulateColibri({ ...c, placement: 'manual', dcache: 12.5, vcache: 3.25 });
    return r.c.dcache === 12.5 && r.c.vcache === 3.25;
  });
  const a = sweepClone(APP_INTEGRITY_AFM_FIXTURE), d = afmDerived(a);
  t('AFM 2-bit expert raw size ≈12.976MB', () => Math.abs(d.rawExpertGB * 1000 - 12.976128) < 0.001);
  t('AFM 33rd token is first boundary', () => { const r = simulateAFM({ ...a, output: 33 }); return r.switches.length === 1 && r.tokens[32].boundary; });
  t('AFM active Expert weights remain pinned', () => { const r = simulateAFM({ ...a, host: 32, mem: { ...a.mem, backgroundGB: 0 } }); return !r.error && r.tokens.every(tk => tk.memory.expertCacheGB === d.activeGB); });
  t('KV thrash can produce swap-in and swap-out', () => {
    const x = { ...a, host: 32, context: 50000, output: 8, mem: { ...a.mem, backgroundGB: 4, minHeadroomGB: 0, compressionEnabled: false, soft: 0.65, compress: 0.7, swap: 0.75, hard: 0.99, swapCapacityGB: 128, kvTouchFraction: 1 } };
    const r = simulateAFM(x);
    if (r.error || !(r.state.totalSwapOutGB > 0 && r.state.totalSwapInGB > 0)) throw new Error(`error=${r.error || 'none'} in=${r.state?.totalSwapInGB} out=${r.state?.totalSwapOutGB} peak=${r.state?.peakPhysicalGB}`);
    return true;
  });
  t('Advisor exposes four bounded phase scorecards', () => {
    const insight = createBottleneckInsight(simulateColibri({ ...c, prompt: 8, output: 4 }));
    return insight.phases.length === 4 && insight.phases.every(phase => phase.resources.length === 4 && phase.resources.every(resource => Number.isInteger(resource.score) && resource.score >= 0 && resource.score <= 100));
  });
  t('Scenario replay preserves Advisor insight', () => verifyIntegrityScenario(c));
  t('1.5 TPS at 1× = 666.7ms', () => Math.abs(delay(1000 / 1.5, 1) - 666.6667) < 0.01);
  const passed = log.filter(line => line.startsWith('PASS')).length;
  const area = $('integrityResults');
  const menu = $('test').closest?.('.toolbarOverflow');
  if (menu) menu.open = false;
  area.hidden = false;
  area.open = true;
  $('integritySummary').textContent = `앱 무결성 테스트 · ${passed}/${log.length} 통과`;
  $('tests').textContent = log.join('\n') + `\n\n${passed}/${log.length} passed`;
  $('tests').scrollTop = 0;
  $('integritySummary').focus?.({ preventScroll: true });
  area.scrollIntoView?.({ block: 'center' });
}

function syncModeControls(applyPreset = false) {
  const mode = $('mode').value;
  const afm = mode === 'afm3';
  const bigmoe = mode === 'bigmoe-edge';
  const colibri = mode === 'colibri';
  document.querySelectorAll('.afmOnly').forEach(e => e.classList.toggle('hidden', !afm));
  document.querySelectorAll('.colibriOnly').forEach(e => e.classList.toggle('hidden', !colibri));
  document.querySelectorAll('.bigmoeOnly').forEach(e => e.classList.toggle('hidden', !bigmoe));
  document.querySelectorAll('.nonBigmoeHardware, .nonBigmoeMemoryPolicy').forEach(e => e.classList.toggle('hidden', bigmoe));
  $('conc').disabled = bigmoe;
  if (bigmoe) $('conc').value = '1';
  $('modeBadge').textContent = afm ? 'AFM 3 IFP' : bigmoe ? 'BigMoEEdge' : 'Colibri';
  if (afm && applyPreset) {
    $('arch').value = 'unified'; $('host').value = '128'; $('dramBW').value = '273'; $('ssdBW').value = '9.2';
  }
  if (bigmoe && applyPreset) {
    $('arch').value = 'unified'; $('host').value = '11.3'; $('dramBW').value = '60'; $('ssdBW').value = '4.5'; $('lat').value = '120'; $('conc').value = '1';
    $('memPolicy').value = 'strict'; $('backgroundGB').value = '0.5'; $('osReservedGB').value = '1'; $('minHeadroomGB').value = '0.5';
  }
  syncPlacement();
}

function syncMode(applyPreset = false, renderResult = true) {
  syncModeControls(applyPreset);
  if (applyPreset && typeof markGuidedHardwareCustom === 'function') markGuidedHardwareCustom();
  if (renderResult) { const r = simulate(); render(r); }
}

function syncPlacement() {
  const auto = $('placement').value === 'auto';
  $('dcache').disabled = auto;
  $('vcache').disabled = auto;
}

function initializeAccessibility() {
  document.querySelectorAll('.f').forEach(row => {
    const label = row.querySelector('label');
    const control = row.querySelector('input, select, textarea');
    if (label && control?.id) label.htmlFor = control.id;
  });
  const chart = $('chart');
  const memoryChart = $('memoryChart');
  chart.setAttribute('role', 'img');
  chart.setAttribute('aria-label', '토큰 성능 추적');
  memoryChart.setAttribute('role', 'img');
  memoryChart.setAttribute('aria-label', '메모리와 스왑 추적');
  $('warn').setAttribute('role', 'alert');
  $('status').setAttribute('aria-live', 'polite');
  $('tests').setAttribute('aria-live', 'polite');
}

$('mode').onchange = () => syncMode(true);
$('modelPreset').onchange = () => { applySelectedModelPreset(); const r = simulate(); render(r); };
for (const id of ['layers', 'experts', 'active']) $(id).oninput = markModelPresetCustom;
$('placement').onchange = () => { syncPlacement(); const r = simulate(); render(r); };
$('afmProfile').onchange = () => { if ($('afmProfile').value !== 'custom') $('afmOverlap').value = $('afmProfile').value; };
$('afmOverlap').oninput = () => { $('afmProfile').value = 'custom'; };
$('run').onclick = () => { const r = simulate(); render(r); if (!r.error) { startAnim(r); if (typeof setGuidedStep === 'function') setGuidedStep(2); } };
$('pause').onclick = pause;
$('test').onclick = tests;
$('speed').onchange = () => { if (anim.timer && !anim.paused) { const sim = Math.max(0, anim.due - performance.now()) * anim.oldSpeed; schedule(anim.action, sim); } };
$('graphViewMode').onchange = syncGraphView;
$('graphTab').onchange = syncGraphView;
$('storageXAxis').onchange = () => { if (lastResult && !lastResult.error) renderStorageIO(lastResult); };
$('storageYAxis').onchange = () => { if (lastResult && !lastResult.error) renderStorageIO(lastResult); };
// Respect a saved preference. Start with the Lab palette on a first visit from the dashboard.
if (typeof location !== 'undefined' && location.search && new URLSearchParams(location.search).has('fromLab')) {
  initializeTheme({ media: { matches: false } });
} else {
  initializeTheme();
}
initializeResponsiveChartRedraw();
initializeResponsiveGraphFilters();
applySimulationInputLimits();
initializeModelPresets();
syncMode(false, false);
initializeReproControls();
initializeAccessibility();
initializeParameterHelp();
initializeSweepLab();
initializeGuidedUI();

// Only transfer an entire valid Colibri scenario. Never run a URL-triggered simulation.
function importLabScenario(search) {
  const params = new URLSearchParams(search);
  if (!params.has('layers')) return;
  const arch = params.get('arch') ?? 'unified';
  const presetId = params.get('servingId');
  const preset = Object.hasOwn(GUIDED_HW_PRESETS, presetId) ? GUIDED_HW_PRESETS[presetId] : null;
  const fields = ['layers','experts','active','esize','resident',...(arch === 'discrete' ? ['vram'] : ['host','dramBW']),'ssdBW',
    'lat','qd','prompt','output','context','kv'];
  const values = Object.fromEntries(fields.map(key=>[key, Number(params.get(key))]));
  if (params.has('conc')) fields.push('conc');
  if (params.has('reserve')) fields.push('reserve');
  const conc = Number(params.get('conc') ?? 1);
  const reserve = Number(params.get('reserve') ?? 2);
  const cold = params.get('cold') !== '0';
  const incoming = {...values,arch,conc,pinned:0,page:0,backgroundGB:0,osReservedGB:reserve,
    minHeadroomGB:0,minDCache:0,placement:'auto',vcache:0};
  const current = readColibri();
  const proposed = {...current, ...incoming, kvKB:values.kv, cold,
    mem:{...current.mem,backgroundGB:0,osReservedGB:reserve,minHeadroomGB:0}};
  if (['arch','servingId'].some(k=>params.getAll(k).length>1) || (presetId && preset?.values.arch !== arch) ||
      fields.some(k=>!params.get(k)?.trim() || params.getAll(k).length!==1) ||
      !validateSimulationConfig(proposed).valid) {
    $('warn').hidden = false;
    $('warn').textContent = 'Inference Lab 설정이 유효하지 않아 기본 설정을 유지합니다.';
    return;
  }
  $('cold').checked = cold;
  for (const [key, value] of Object.entries(incoming)) {
    $(key).value = String(value);
  }
  if (preset && Object.entries(preset.values).every(([key,value])=>incoming[key]===value)) {
    $('hardwarePreset').value = presetId;
    renderGuidedHardwarePresetSummary(preset);
  } else markGuidedHardwareCustom();
  markModelPresetCustom();
  syncPlacement();
  const msg = 'Inference Lab · 통합 ' + (arch === 'discrete' ? '외장 GPU VRAM ' + values.vram : values.host) + ' GB · 동시 ' + conc + '건 · 입력 ' + values.prompt + ' / 출력 ' + values.output +
    ' · 기존 KV ' + values.context + ' · ' + (cold ? 'Cold' : 'Warm') +
    ' | Colibri는 PLE 상주, 평균 KV, 독립 요청과 별도 연산·캐시 정책을 사용합니다. 고정 배치 결과와 직접 비교할 수 없습니다.';
  $('presetSummary').textContent = msg;
  const notice = document.createElement('p');
  notice.className='note';
  notice.textContent=msg;
  document.querySelector('.appHeader')?.after(notice);
}
if ($('finishTrace')) $('finishTrace').onclick = finishTrace;
if (typeof location !== 'undefined' && location.search) {
  const from = new URLSearchParams(location.search).get('fromLab');
  if (from && $('backToLab')) {
    $('backToLab').href = '../?' + new URLSearchParams(from);
    $('backToLab').textContent = 'Inference Lab · 원래 실험 복원';
  }
  importLabScenario(location.search);
}

// This optional adapter is served by the parent distribution only for explicit handoffs.
if (typeof location !== 'undefined' && location.search) {
  const handoff = new URLSearchParams(location.search);
  if (handoff.get('common') === '1' && handoff.has('fromLab')) {
    const script = document.createElement('script');
    script.src = '../lab-bridge.js';
    script.onerror = () => {
      $('warn').hidden = false;
      $('warn').textContent = '통합 모델을 불러오지 못했습니다. 아래는 Colibri 별도 정책입니다.';
    };
    document.body.appendChild(script);
  }
}
