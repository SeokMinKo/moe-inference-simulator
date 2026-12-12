'use strict';
// Views only. Lab supplies the same time and byte populations as the Overview.
const Signals = (() => {
  const fmt = (value, dp = 2) => value.toLocaleString('en-US', { maximumFractionDigits: dp });
  const duration = (s) =>
    s === 0
      ? '0 ms'
      : s < 0.001
        ? fmt(s * 1e6, 1) + ' µs'
        : s < 1
          ? fmt(s * 1000, 3) + ' ms'
          : fmt(s, 3) + ' s';
  const bytes = (gb) =>
    gb === 0
      ? '0 B'
      : gb < 0.001
        ? fmt(gb * 1e6, 1) + ' KB'
        : gb < 1
          ? fmt(gb * 1000, 2) + ' MB'
          : fmt(gb, 3) + ' GB';
  const percentage = (x) => (x > 0 && x < 0.001 ? '<0.1%' : fmt(x * 100, 1) + '%');
  const icons = {
    runtime: 'M4 5h16v14H4z M8 9l3 3-3 3m5 0h3',
    router: 'M3 10h4v4H3z M17 3h4v4h-4z M17 17h4v4h-4z M7 12h5V5h5 M12 12v7h5',
    output: 'M2 12h4l3-8 5 16 3-8h5',
    ssd: 'M3 11l3-7h12l3 7v8H3z M3 11h18 M7 15h2m3 0h1',
    dram: 'M2 6h20v11H2z M6 10v3m4-3v3m4-3v3m4-3v3 M5 17v2m4-2v2m6-2v2m4-2v2',
    compute: 'M5 5h14v14H5z M9 9h6v6H9z M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
    pause: 'M8 5v14m8-14v14',
    play: 'M7 4l12 8-12 8z',
    flow: 'M4 5h5v5H4zM15 14h5v5h-5zM9 7h8v4M7 10v7h5',
    clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 6v6l4 2',
  };
  const icon = (k) =>
    `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[k]}"/></svg>`;
  const title = { ssd: 'SSD', dram: 'DRAM', compute: 'Compute' };
  function block(key, label, value, note, resource) {
    const side = resource ? `<b>${percentage(resource.share)}</b>` : '';
    return `<div class="component ${key}" data-part="${key}" data-level="${resource?.level || 'neutral'}">
 <div class="component-head">${icon(key)}<span>${label}</span>${side}</div>
 <strong>${value}</strong><small>${note}</small>
 ${resource ? `<div class="loadbar"><i style="width:${100 * resource.share}%"></i></div>` : ''}</div>`;
  }
  function diagram(v, r, phase, paused) {
    const stage = r.decode.absent ? 'prefill' : phase;
    const p = r[stage],
      isPP = stage === 'prefill',
      f = Lab.flow(v, r, stage);
    const heading = `<div class="row flow-title"><h2>${icon('flow')}System flow</h2>
 <div class="flow-tools"><div class="segment">${['prefill', 'decode'].map((k) => `<button data-phase="${k}" aria-pressed="${stage === k}" ${r[k].absent ? 'disabled' : ''}>${k === 'prefill' ? 'Prefill' : 'Decode'}</button>`).join('')}</div>
 <button id="motion" aria-pressed="${paused}" aria-label="흐름 일시정지" title="${paused ? '재생' : '일시정지'}" ${f ? '' : 'disabled'}>${icon(paused ? 'play' : 'pause')}</button></div></div>`;
    if (!f)
      return `<section class="panel" id="system-flow">${heading}<p class="desc">실행할 메모리가 부족해 데이터 흐름과 자원별 시간을 계산할 수 없습니다.</p></section>`;
    const sw = r.connected ? 'Fixed batch' : p.calibrated ? Bench.engines[v.engine] : 'Roofline only';
    const cache = { cold: 'Cold', warm: 'Warm', prefix: 'Prefix', turn: 'Multi-turn' }[v.cacheMode];
    const step = isPP ? (r.startupGB ? 'Load + Prefill' : 'Prefill') : 'Decode step';
    const system = Lab.systems[v.system];
    const routing = isPP ? `${fmt(r.prefill.chunks)} chunks` : `Top-${r.m.active} · Batch ${v.batch}`;
    const wire = (key, level = 'neutral', active = true) =>
      `<div aria-hidden="true" class="wire ${key} ${active ? 'active' : ''}" data-level="${level}"><i></i></div>`;
    const load = isPP ? r.startupGB : 0;
    const read = (kind) => p.events.find((e) => e.kind === kind)?.gb || 0;
    const readText = f.ssd.gb ? `${bytes(f.ssd.gb)} read` : 'No reads';
    const power = fmt(p.work >= 1000 ? p.work / 1000 : p.work) + (p.work >= 1000 ? ' TOP' : ' GOP');
    const hardware = (key, value, spec) =>
      block(key, title[key], value, `${spec} · ${duration(f[key].time)}`, f[key]);
    return `<section class="panel system-flow ${paused ? 'paused' : ''}" id="system-flow">
 ${heading}
 <div class="flow-meta"><span>${system.name}${['memory', 'peak', 'bw'].some((k) => system[k] !== v[k]) ? ' · custom' : ''}　/　${step} · ${duration(f.seconds)}</span>
 <span class="bottleneck" data-level="${f[f.dominant].level}">주요 병목 · ${title[f.dominant]} ${percentage(f[f.dominant].share)}</span></div>
 <div class="circuit">
 ${block('runtime', 'Runtime', sw, r.connected ? `${cache} · ${fmt(r.fresh)} new tokens` : `Depth ${fmt(r.start)} · B${v.batch}`)}
 ${wire('dispatch')}
 ${block('router', 'MoE router', `${p.union} / ${r.m.experts} experts`, routing + (isPP ? ' · peak union' : ' · per layer'))}
 ${wire('fetch')}
 ${block('output', 'Output', isPP ? (r.connected ? 'First token' : 'Prompt processed') : fmt(p.tps / v.batch, 2) + ' tok/s', isPP ? fmt(p.tokens) + ' input tokens' : `${duration(f.seconds)} · per request`)}
 ${wire('emit')}
 ${hardware('ssd', readText, fmt(v.ssdBW) + ' GB/s · QD ' + v.qd)}
 ${wire('feed', f.ssd.level, f.ssd.gb > 0)}
 ${hardware('dram', bytes(p.traffic) + ' R/W', fmt(v.memory) + ' GB · ' + fmt(v.bw) + ' GB/s')}
 ${wire('transfer', f.dram.level)}
 ${hardware('compute', power, fmt(v.peak) + ' TOPS')}
 </div>
 <div class="flow-key"><span data-level="high">높음 ≥70%</span><span data-level="medium">중간 30–70% 미만</span><span data-level="low">낮음 &lt;30%</span><span data-level="idle">유휴</span>
 <details><summary>전송량과 계산 근거</summary>
 <div>SSD · 적재 ${bytes(load)}, expert ${bytes(read('expert-demand-read'))}, PLE ${bytes(read('ple-read'))}. DRAM · 가중치 등 ${bytes(p.traffic - p.kvGB)}, KV ${bytes(p.kvGB)} (${v.kvFormat.toUpperCase()}).</div>
 <div>각 자원에 필요한 시간을 ${step} 시간으로 나눈 추정치입니다. 연산과 DRAM 전송은 겹칠 수 있어 비율의 합이 100%를 넘을 수 있습니다. 화살표는 논리적 이동 방향이며 점의 속도는 대역폭과 무관합니다. ${p.calibrated ? '전체 시간에 엔진 보간을 반영했으며 미설명 시간은 자원에 배분하지 않습니다.' : ''}</div></details></div>
 </section>`;
  }

  // Retain both extrema in each display bucket. CSV, cursor and quantiles
  // always use every interval, regardless of viewport and output length.
  function path(data, lo, hi) {
    const count = data.length;
    const step = Math.max(1, Math.ceil(count / 600));
    const points = [];
    for (let j = 0; j < count; j += step) {
      let a = j,
        b = j;
      for (let i = j + 1; i < Math.min(count, j + step); i++) {
        if (data[i] < data[a]) a = i;
        if (data[i] > data[b]) b = i;
      }
      points.push(Math.min(a, b));
      if (a !== b) points.push(Math.max(a, b));
    }
    if (points[0] !== 0) points.unshift(0);
    if (points.at(-1) !== count - 1) points.push(count - 1);
    const y = (value) => 90 - (80 * (value - lo)) / (hi - lo);
    if (count === 1) return `M0 ${y(data[0])} L900 ${y(data[0])}`;
    return points
      .map((i, j) => (j ? 'L' : 'M') + ((900 * i) / (count - 1)).toFixed(3) + ' ' + y(data[i]).toFixed(3))
      .join(' ');
  }
  function trace(r, zoom) {
    const t = r.itl;
    if (!t)
      return r.connected
        ? '<section class="panel"><h2>Inter-token latency</h2><p class="desc">실행 가능한 요청에서 출력이 2개 이상일 때 토큰 간격을 계산합니다.</p></section>'
        : '';
    const span = t.max - t.min;
    const pad = zoom && span > 0 ? 0 : Math.max(t.mean * 0.035 - span / 2, 0);
    const lo = Math.max(0, t.min - pad),
      hi = t.max + pad;
    const line = path(t.samples, lo, hi);
    const digits = zoom && span > 0 && span < 0.01 ? 6 : 3;
    const stat = (label, x) => `<div><small>${label}</small><strong>${fmt(x, digits)}</strong></div>`;
    return `<section class="panel trace" id="itl">
 <div class="row flow-title"><h2>${icon('clock')}Inter-token latency <small>ms</small></h2>
 <div class="flow-tools"><button id="zoom" aria-pressed="${zoom}" ${span ? '' : 'disabled'}>${zoom ? '원래 축' : '확대'}</button><button id="itl-download">CSV ↓</button></div></div>
 <div class="trace-stats">${stat('Mean', t.mean)}${stat('P50', t.p50)}${stat('P95', t.p95)}${stat('P99', t.p99)}${stat('Max', t.max)}</div>
 <div class="trace-view"><div class="trace-axis"><small>${fmt(hi, digits)}</small><small>${fmt(lo, digits)}</small></div>
 <div class="trace-line">
 <svg viewBox="0 0 900 100" preserveAspectRatio="none" aria-label="토큰별 ITL 추정치" role="img"><defs><linearGradient id="tint" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#9594ff" stop-opacity=".24"/><stop offset="1" stop-color="#9594ff" stop-opacity=".01"/></linearGradient></defs>
 <path d="${line} L900 100 L0 100Z" fill="url(#tint)"/><path d="${line}" vector-effect="non-scaling-stroke" fill="none" stroke="#a8a5ff" stroke-width="1.8"/></svg>
 <i id="itl-line"></i><input id="itl-cursor" type="range" min="2" max="${t.count + 1}" value="2" aria-label="출력 토큰 번호"/>
 </div></div>
 <div class="trace-foot"><output id="itl-readout"></output><small>${fmt(t.count)} intervals · TTFT 제외</small></div>
 </section>`;
  }
  function bind(r) {
    const el = document.querySelector('#itl-cursor');
    if (!el) return;
    const line = document.querySelector('#itl-line'),
      out = document.querySelector('#itl-readout');
    const draw = () => {
      const n = Number(el.value);
      line.style.left = ((n - 2) / Math.max(1, r.itl.count - 1)) * 100 + '%';
      out.textContent =
        'Token ' + fmt(n - 1) + ' → ' + fmt(n) + '  ·  ' + fmt(r.itl.samples[n - 2], 7) + ' ms';
      el.setAttribute('aria-valuetext', out.textContent);
    };
    el.oninput = draw;
    el.onpointermove = (e) => {
      if (e.pointerType === 'touch') return;
      const box = el.getBoundingClientRect();
      el.value = 2 + Math.round(((r.itl.count - 1) * (e.clientX - box.left)) / box.width);
      draw();
    };
    draw();
    document.querySelector('#itl-download').onclick = () => {
      let seconds = r.ttft;
      const rows = r.itl.samples.map((ms, i) => {
        seconds += ms / 1000;
        return [i + 2, ms, seconds * 1000].join(',');
      });
      const url = URL.createObjectURL(
        new Blob(['output_token,estimated_itl_ms,estimated_elapsed_ms\r\n' + rows.join('\r\n') + '\r\n'], {
          type: 'text/csv',
        }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = 'estimated-itl.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
  }
  return { diagram, trace, bind };
})();
