'use strict';
(() => {
  const by = (id) => document.getElementById(id);
  const main = document.querySelector('main'),
    form = by('controls');
  const { defaults, models, systems, limits } = Lab;
  const home = { ...defaults, mode: 'e2e', prompt: 4096, depth: 0 };
  const options = {
    mode: { e2e: 'End-to-End', benchmark: 'Benchmark · PP / TG' },
    scaleMetric: { tps: 'Decode · tok/s', tpot: 'TPOT · ms' },
    profile: {
      ...Object.fromEntries(
        Object.entries(Lab.profiles).map(([k, [p, o]]) => [
          k,
          k.startsWith('LISO ')?k+' · '+o+' out': k + ' · ' + (p>=8192 ? p/1024+'K':p.toLocaleString('en-US')) + ' → ' + (o>=8192?o/1024+'K':o.toLocaleString('en-US')),
        ]),
      ),
      Custom: 'Custom',
    },
    cacheMode: { warm: 'Warm start', cold: 'Cold start', prefix: 'Prefix hit', turn: 'Multi-turn' },
    model: Object.fromEntries(Object.entries(models).map(([k, m]) => [k, m.name])),
    system: Object.fromEntries(Object.entries(systems).map(([k, h]) => [k, h.name])),
    engine: Bench.engines,
    bits: { 4: '4-bit', 8: '8-bit', 16: '16-bit' },
    kvFormat: { fp16: 'FP16', int8: 'INT8', int4: 'INT4' },
    sharing: { 0: 'Same experts', 1: 'Independent', 2: 'Max spread' },
    pressure: { weights: 'Weights', kv: 'KV cache', total: 'Total' },
  };
  const select = (id, value) =>
    `<select id="${id}" aria-label="${id === 'pressure' ? 'Memory pressure basis' : id}">${Object.entries(
      options[id],
    )
      .map(([k, label]) => `<option value="${k}" ${k === String(value) ? 'selected' : ''}>${label}</option>`)
      .join('')}</select>`;
  const groups = [
    [
      'Deployment',
      {
        mode: 'Mode',
        model: 'Model',
        system: 'System',
        engine: 'Inference engine',
        bits: 'Weights',
        kvFormat: 'KV cache',
      },
    ],
    [
      'Workload',
      {
        profile: 'Profile',
        prompt: 'Input tokens',
        output: 'Output tokens',
        cacheMode: 'Cache state',
        depth: 'KV depth',
        prefixPct: 'Prefix hit · %',
        batch: 'Batch',
        clients: 'Concurrency',
        budget: 'Token budget',
      },
    ],
    ['Hardware', { memory: 'Memory · GB', bw: 'BW · GB/s', peak: 'Peak · TOPS', workspace: 'Reserve · GB' }],
    [
      'Storage & routing',
      { ssdBW: 'SSD · GB/s', lat: 'Latency · µs', qd: 'Queue depth', sharing: 'Expert overlap' },
    ],
  ];
  form.innerHTML = groups
    .map(([name, fields], i) => {
      const controls = Object.entries(fields)
        .map(([k, title]) => {
          const [min, max] = limits[k] || [];
          const step = ['batch', 'depth', 'prompt', 'output', 'qd', 'clients', 'budget'].includes(k)
            ? 1
            : 'any';
          return `<label class="${['model', 'system', 'engine', 'sharing', 'mode', 'profile', 'cacheMode', 'budget'].includes(k) ? 'wide' : ''}">${title}${
            options[k]
              ? select(k, defaults[k])
              : `<input type="number" required id="${k}" min="${min}" max="${max}" step="${step}">`
          }</label>`;
        })
        .join('');
      return `<section>${i === 3 ? `<details><summary>${name}</summary>` : `<h3>${name}</h3>`}<div class="fields">${controls}</div>${i === 3 ? '</details>' : ''}</section>`;
    })
    .join('');
  const num = (n, d = 2) =>
    Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: d }) : '—';
  const sig = (n) => (n === 0 ? '0' : Number(n.toPrecision(3)).toString());
  const dot = (p) => `<i class="dot ${p}"></i>`;
  const status = (p) =>
    p.absent
      ? '첫 토큰만 생성'
      : !p.tps
        ? '용량 부족'
        : p.calibrated
          ? 'Engine fit'
          : p.ioGB > 0
            ? 'SSD estimate'
            : 'Roofline bound';
  const metric = (title, value, unit, desc) =>
    `<div class="metric"><h3>${title}</h3><div class="value">${value}<small>${unit}</small></div><small>${desc}</small></div>`;
  const panel = (title, side, body) =>
    `<section class="panel"><div class="row"><h2>${title}</h2>${side}</div>${body}</section>`;
  const table = (labels, rows) =>
    `<div class="tablebox"><table><thead><tr>${labels.map((t) => `<th>${t}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
  const tr = (data, cls = '') => `<tr class="${cls}">${data.map((t) => `<td>${t}</td>`).join('')}</tr>`;
  const pct = (n) => num(n * 100, 1) + '%';
  const info = (s) => `<p class="desc">${s}</p>`;
  const link = (url, name) => `<a href="${url}" target="_blank" rel="noopener">${name}</a>`;
  const bar = (f) => `<span class="bar"><i style="width:${Math.min(100, f * 100)}%"></i></span>${pct(f)}`;
  const modelName = (key) => models[key].name;
  const phaseName = (k) => (k === 'decode' ? 'Decode' : 'Prefill');
  const phases = ['prefill', 'decode'];
  function timeline(v, r) {
    const timing = (n) => (n == null ? '—' : n < 1 ? num(n * 1000, 2) + ' ms' : num(n, 3) + ' s');
    const pctElapsed = (s) => (r.elapsed ? (100 * s) / r.elapsed : 0);
    return `<section class="panel timeline">
      <div class="row"><h2>Request timeline</h2><small>${num(r.start)} cached + ${num(r.fresh)} new · ${num(r.steps)} decode steps · ${num(r.length)} KV tokens</small></div>
      <div class="bigbar"><i style="width:${pctElapsed(r.startupSec)}%;background:var(--amber)"></i><i style="width:${pctElapsed(r.prefill.seconds)}%;background:var(--accent)"></i><i style="width:${pctElapsed(r.decode.seconds * r.steps)}%;background:var(--mint)"></i></div>
      <div class="legend">
        <span>Load · ${timing(r.feasible ? r.startupSec : null)}</span>
        <span>${dot('prefill')}TTFT · ${timing(r.ttft)}</span>
        <span>${dot('decode')}Decode · ${timing(r.feasible ? r.decode.seconds * r.steps : null)}</span>
        <span>E2E · <b>${timing(r.elapsed)}</b></span><span>${num(r.endTPS)} output tok/s</span>
      </div>
      </section>`;
  }

  function workloads(v) {
    const longer = group === 'liso';
    const keys = longer ? ['LISO', 'LISO 8K', 'LISO 128K', 'LISO 256K'] : ['SISO', 'SILO', 'LISO', 'LILO'];
    const grid = keys.map((key) => {
      const [prompt, output] = Lab.profiles[key];
      const params = { ...v, prompt, output };
      try {
        return { key, prompt, output, r: Lab.diagnose(params) };
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        return { key, prompt, output, error: error.message };
      }
    });
    const valid = grid.filter((row) => row.r).map((row) => row.r);
    const cards = grid
      .map(({ key, prompt, output, r, error }) => {
        const meta = `<button data-profile="${key}" aria-pressed="${Lab.profileFor(v) === key}">${longer ? '적용' : key}</button>`;
        if (!r) return panel(key, meta, info(error));
        return panel(
          `${key} · ${num(prompt)} → ${num(output)}`,
          meta,
          Plots.map(r, valid) +
            `<div class="legend"><span>${dot('prefill')}${r.prefill.region}</span><span>${dot('decode')}${r.decode.region}</span></div>`,
        );
      })
      .join('');
    const rows = grid
      .map(({ key, r }) =>
        r
          ? tr(
              [
                key,
                num(r.length),
                num(r.kv, 3),
                num(r.total, 2),
                num(r.ttft == null ? null : r.ttft * 1000),
                num(r.decode.tps),
                num(r.itl?.p95, 4),
                num(r.elapsed, 3),
                num(r.ssdGB, 3),
              ],
              key === Lab.profileFor(v) ? 'selected' : '',
            )
          : tr([key, ...Array(8).fill('—')]),
      )
      .join('');
    return (
      panel(
        'Workload comparison',
        select('pressure', v.pressure),
        `<div class="segment group">
          <button data-group="paper" aria-pressed="${!longer}">RooflineDiag</button>
          <button data-group="liso" aria-pressed="${longer}">LISO · 4K–256K</button></div>` +
          info(
            `${longer ? '출력을 128토큰으로 고정하고 4K·8K·128K·256K 입력을 비교합니다. 1K는 1,024토큰입니다.' : link('https://github.com/HuzhouNLP/RooflineDiag', 'RooflineDiag') + ' · 입력과 출력은 각각 128 또는 4,096토큰입니다.'} 동일한 축과 Batch ${v.batch}에서 비교합니다. ${v.mode === 'e2e' ? 'TTFT는 첫 출력 토큰까지의 시간이며 Cold start의 초기 적재를 포함합니다.' : 'Benchmark는 단계별 독립 실험으로 E2E와 요청당 SSD 합계를 산출하지 않습니다.'}`,
          ),
      ) +
      `<div class="plots gridMaps">${cards}</div>` +
      panel(
        'Workload metrics',
        '<small>Physical model · No engine fit</small>',
        table(
          [
            'Workload',
            'KV tokens',
            'KV · GB',
            'Peak · GB',
            'TTFT · ms',
            'Decode tok/s',
            'ITL P95 · ms',
            'E2E · s',
            'SSD · GB',
          ],
          rows,
        ),
      )
    );
  }

  function continuous(v) {
    if (v.mode !== 'e2e') return info('Continuous batching은 End-to-End 모드에서 활성화됩니다.');
    const s = Lab.schedule(v);
    const values =
      s.tps == null
        ? info(s.reason)
        : table(
            [
              'Completed',
              'Max active',
              'Mixed steps',
              'Max queue · ms',
              'Mean TTFT · ms',
              'Mean TPOT · ms',
              'ITL P95 · ms',
              'ITL P99 · ms',
              'Output tok/s',
            ],
            tr([
              s.completed + '/' + v.clients,
              s.peakActive,
              s.mixedSteps,
              num(s.maxQueue * 1000),
              num(s.meanTTFT * 1000),
              num(s.meanTPOT === null ? null : s.meanTPOT * 1000),
              num(s.itl?.p95, 3),
              num(s.itl?.p99, 3),
              num(s.tps),
            ]),
          );
    return panel(
      'Continuous batching',
      `<small>${v.clients} clients · ${v.batch} slots · ${num(v.budget)} tokens/step</small>`,
      info(
        '동시에 도착한 요청을 빈 슬롯에 배정합니다. Decode를 먼저 실행하고 남는 토큰 예산으로 Prefill을 처리합니다. 설정의 Workload에서 Concurrency와 Token budget을 변경할 수 있습니다.',
      ) + values,
    );
  }

  function scaling(v) {
    const data = Lab.sweep(v);
    const offload = data.find((x) => x.ssdBW > 0);
    const transition = data.find((x) => x.bound === 'SSD');
    const hint = transition
      ? `비교한 조건 중 Batch ${transition.batch}에서 처음으로 SSD 대기가 Decode step의 절반을 넘습니다.`
      : offload
        ? `Batch ${offload.batch}에서 SSD 읽기가 발생하지만 비교 구간에서 대기 비중은 50% 이하입니다.`
        : data.some((x) => x.tps !== null)
          ? '실행 가능한 배치에서 Decode 중 SSD 읽기가 없습니다.'
          : '실행 가능한 Decode 구간이 없습니다.';
    const time = scaleMetric === 'tpot';
    return (
      `<div class="plots">${panel(
        'Batch scaling',
        select('scaleMetric', scaleMetric),
        Plots.scaling(data, false, time) +
          `<div class="legend">${time ? '' : `<span>${dot('prefill')}Aggregate</span>`}<span>${dot('decode')}Per request</span></div>`,
      )}
      ${panel(
        'Storage pressure',
        '<small>SSD read · GB/s</small>',
        Plots.scaling(data, true) +
          `<div class="legend"><span>${dot('decode')}Decode bandwidth</span><span>Device · ${num(v.ssdBW)} GB/s</span></div>`,
      )}</div>` +
      panel(
        'Batch sweep',
        '<small>Fixed batch · Physical model</small>',
        info(
          hint +
            ' 행의 Batch를 선택하면 현재 설정에 적용됩니다. 용량 부족 및 Decode가 없는 조건은 선을 끊어 표시합니다.',
        ) +
          table(
            [
              'Batch',
              'Union / layer',
              'Peak · GB',
              'TPOT · ms',
              'SSD · GB/s',
              'Aggregate',
              'Per request',
              'Dominant',
            ],
            data
              .map((x) =>
                tr(
                  [
                    `<button class="item" data-batch="${x.batch}">${x.batch}</button>`,
                    v.mode === 'e2e' && v.output === 1 ? '—' : x.union,
                    num(x.total),
                    num(x.tpot),
                    num(x.ssdBW, 4),
                    num(x.tps),
                    num(x.perRequest),
                    x.bound,
                  ],
                  v.batch === x.batch ? 'selected' : '',
                ),
              )
              .join(''),
          ),
      ) +
      continuous(v)
    );
  }

  function overview(v, r) {
    const { prefill: p, decode: d } = r;
    const metrics = `<div class="metrics">
      ${metric(dot('prefill') + 'Prefill', num(p.tps, 1), 'tok/s', status(p))}
      ${metric(dot('decode') + 'Decode', num(d.tps), 'tok/s', status(d))}
      ${metric(r.connected ? 'ITL · Mean' : 'Time per output token', d.tps ? num((1000 * v.batch) / d.tps, 3) : '—', 'ms', r.connected ? 'TPOT · Per request' : 'Per request')}
      ${metric('Memory demand', num(r.total, 1), 'GB', bar(r.total / v.memory))}</div>`;
    const why = !r.feasible
      ? '공통 가중치, KV, 작업 공간과 expert 하나를 담을 수 없습니다. 메모리를 늘리거나 배치와 컨텍스트를 줄이세요.'
      : r.total > v.memory
        ? '전체 용량이 메모리를 초과합니다. Storage에서 예상 SSD 전송량과 지연을 확인하세요.'
        : '';
    const legend = (fn) =>
      `<div class="legend">${phases.map((k) => `<span>${dot(k)}${phaseName(k)} · ${fn(r[k])}</span>`).join('')}</div>`;
    const plots = `<div class="plots">
      ${panel(
        'Roofline',
        `<small>Ridge · ${num((v.peak * 1000) / v.bw, 1)} op/B</small>`,
        Plots.roof(v, r) + legend((a) => (a.tps ? sig(a.tops) + ' TOPS' : 'Unavailable')),
      )}
      ${panel('Compatibility map', select('pressure', v.pressure), Plots.map(r) + legend((a) => a.region))}
    </div>`;
    const compare = panel(
      'Model comparison',
      '<small>Same system · Decode</small>',
      table(
        ['Model', 'Active', 'Weights', 'KV + state', 'Compute fit', 'Region', 'tok/s'],
        Object.keys(models)
          .map((k) => {
            const a = Bench.predict({ ...v, model: k });
            return tr(
              [
                `<button class="item" data-model="${k}">${modelName(k)}</button>`,
                a.m.activeB + 'B' + (k === 'glm' ? '*' : ''),
                num(a.weights, 1) + ' GB',
                num(a.kv, 2) + ' GB',
                a.decode.absent ? '—' : sig(a.decode.fit) + '×',
                a.decode.region,
                num(a.decode.tps) + (a.decode.calibrated ? ' †' : ''),
              ],
              v.model === k ? 'selected' : '',
            );
          })
          .join(''),
      ),
    );
    const details = `<details class="panel details"><summary>계산 근거 · ${r.m.note}</summary>
      ${info(`${link(r.m.source, r.m.name)} · ${r.connected ? 'Prefill을 ' + r.prefill.chunks + '개 chunk로 처리한 뒤 첫 토큰을 내고 나머지를 생성합니다. TTFT는 적재와 Prefill을 포함하며 네트워크·샘플링은 제외합니다.' : 'Prefill과 Decode는 같은 KV depth에서 따로 시작합니다.'} 처리량은 배치 합계입니다. †는 Gufo 또는 llama.cpp의 보정값입니다. 나머지는 이론 상한 또는 SSD 지연 추정입니다. * GLM-5.4는 GLM-5 구조를 대입하고 28개 층을 한 번 더 계산합니다.`)}
      ${info(`Map의 x는 연산 집약도(OI)를 장치의 전환점(Ridge)으로 나눈 값입니다. y는 ${options.pressure[v.pressure]} 용량 ÷ 메모리 = ${sig(p.pressure)}배입니다. 두 축의 기준선은 1입니다. 실제 적재 판단에는 전체 용량을 적용합니다. Hmem은 Ridge까지의 상대 거리, Hcomp는 최대 연산량 대비 남은 비율입니다.`)}
      ${table(
        ['Phase', 'OI · op/B', 'Compute fit', 'Hmem', 'Hcomp', 'Expert union'],
        phases
          .map((k) => {
            const a = r[k];
            if (a.absent) return tr(['Decode', '—', '—', '—', '—', '—']);
            return tr([
              phaseName(k),
              sig(a.oi),
              sig(a.fit),
              pct(a.hMem),
              a.tps ? pct(a.hComp) : '—',
              a.union,
            ]);
          })
          .join(''),
      )}</details>`;
    return (
      metrics +
      Signals.diagram(v, r, phase, paused) +
      (why ? `<div class="panel warn">${why}</div>` : '') +
      (r.connected ? timeline(v, r) : '') +
      Signals.trace(r, zoom) +
      (v.prompt >= 131072
        ? info(
            '장문 추정에는 단계별 KV 전송과 메모리 예약을 포함합니다. Attention score와 softmax의 추가 연산, 커널 오버헤드는 제외하므로 실제 Prefill 시간이 더 길 수 있습니다.',
          )
        : '') +
      plots +
      compare +
      details
    );
  }

  function storage(v, r) {
    const parts = [
      ['Trunk', r.trunk, '#b5b3ff'],
      ['Experts', r.bank, '#7878de'],
      ['PLE', r.table, '#70c6ef'],
      ['KV + state', r.kv, '#5adbc0'],
      ['Reserve', v.workspace, '#edbf78'],
    ];
    const allocation = panel(
      'Memory allocation',
      `<small>${num(r.total)} / ${v.memory} GB</small>`,
      `<div class="bigbar">${parts.map(([, size, color]) => `<div style="width:${(100 * size) / r.total}%;background:${color}"></div>`).join('')}</div>
      <div class="legend">${parts.map(([name, size, color]) => `<span style="color:${color}">${name} · ${num(size)} GB</span>`).join('')}</div>` +
        info(
          `Expert cache ${num(r.cache)} GB · PLE 비상주율 ${pct(r.tableMiss)} · Expert 비상주량 ${num(r.spill)} GB. 공통 가중치와 KV를 먼저 배치하고, 남은 메모리에 expert와 PLE 순으로 적재합니다.`,
        ),
    );
    const io = panel(
      'Storage service',
      r.connected
        ? `<small>${options.cacheMode[v.cacheMode]} · ${r.prefill.chunks} chunks</small>`
        : '<small>Benchmark · Independent phases</small>',
      table(
        ['Phase', 'Expert read · MB', 'PLE read · MB', 'Wait · ms', 'DRAM read/write · GB', 'tok/s'],
        phases
          .map((k) => {
            const p = r[k],
              read = (kind) =>
                r.feasible && !p.absent
                  ? num((p.events.find((e) => e.kind === kind)?.gb || 0) * 1000, 4)
                  : '—';
            return tr([
              k === 'decode' ? 'Decode / step' : 'Prefill / prompt',
              read('expert-demand-read'),
              read('ple-read'),
              r.feasible && !p.absent ? num(p.ioMs, 4) : '—',
              num(p.traffic, 3),
              num(p.tps),
            ]);
          })
          .join(''),
      ),
    );
    const sweep = r.connected
      ? panel(
          'Request totals',
          '<small>Batch · ' + v.batch + '</small>',
          table(
            ['Load · GB', 'Prefill · GB', 'Decode · GB', 'Total SSD · GB', 'SSD · GB/s', 'DRAM · GB'],
            tr(
              (r.feasible
                ? [
                    r.startupGB,
                    r.prefill.ioGB,
                    r.steps * r.decode.ioGB,
                    r.ssdGB,
                    r.ssdGB / r.elapsed,
                    r.prefill.traffic + r.steps * r.decode.traffic,
                  ]
                : Array(6).fill(null)
              ).map((x) => num(x, 4)),
            ),
          ),
        )
      : '';
    const target = new URL('serving/index.html', location.href);
    const inputs = {
      layers: r.m.layers,
      experts: r.m.experts,
      active: r.m.active,
      esize: (r.bank * 1000) / (1.03 * r.m.layers * r.m.experts),
      resident: r.trunk + r.table,
      host: v.memory,
      dramBW: v.bw,
      ssdBW: v.ssdBW,
      lat: v.lat,
      qd: v.qd,
      prompt: r.fresh,
      output: v.output,
      context: r.start,
      kv: (r.kv * 1e6) / (v.batch * r.length),
    };
    target.search = new URLSearchParams(inputs);
    const action =
      r.start && v.output <= 1024
        ? `<a id="handoff" class="action" href="${target.href}">Open SSD Serving</a>`
        : '<small>Colibri 한도 · 기존 KV ≥ 1, 출력 ≤ 1,024</small>';
    return (
      allocation +
      io +
      sweep +
      panel(
        'Colibri · Event simulation',
        action,
        info(
          'SSD Serving에는 토폴로지·용량·대역폭·지연·요청 길이를 전달합니다. PLE는 상주, KV는 평균 크기로 환산하며 배치와 별개로 단일 요청부터 시작합니다. 연산 시간과 라우팅 정책은 별도 설정입니다.',
        ),
      )
    );
  }

  function bench() {
    const rows = Bench.report(),
      error = Bench.mape(rows);
    const title = panel(
      'Qwen4-35B-A3B · Strix Halo 128 GB',
      link(Bench.source, 'Source data'),
      info(
        '고정 검증 세트 · ROCm 10.1, 단일 요청, AR, pp2048 / tg128. 0과 32,768 토큰의 토큰당 시간을 선형 보간해 제외한 8,192 토큰의 실측값과 비교했습니다. 이 결과는 한 장비의 깊이 보간 검증에 한정됩니다. 다른 장비의 정확도는 미검증입니다.',
      ),
    );
    const metrics = `<div class="metrics">${metric('Holdout MAPE', num(error), '%', 'Target ≤ 5%')}
      ${phases.map((k) => metric(phaseName(k) + ' MAPE', num(Bench.mape(rows.filter((x) => x.phase === k))), '%', '4 observations')).join('')}
      ${metric('Worst error', num(Math.max(...rows.map((x) => x.error))), '%', '8 observations')}</div>`;
    return (
      title +
      metrics +
      panel(
        'Held-out depth · 8,192',
        '<small>Throughput · tok/s</small>',
        table(
          ['Engine', 'Quant', 'Phase', 'Raw bound', 'Predicted', 'Measured', 'Error'],
          rows
            .map((x) =>
              tr([
                Bench.engines[x.engine],
                'UD-Q' + x.bits + '_K_XL',
                phaseName(x.phase),
                num(x.raw),
                num(x.tps),
                num(x.actual),
                num(x.error) + '%',
              ]),
            )
            .join(''),
        ),
      ) +
      panel(
        'Calibration points',
        '<small>tok/s · Prefill / Decode</small>',
        table(
          ['Engine', 'Quant', 'Depth 0', 'Depth 32,768'],
          Bench.profiles
            .map((x) => tr([Bench.engines[x.engine], 'Q' + x.bits, x.start.join(' / '), x.end.join(' / ')]))
            .join(''),
        ),
      ) +
      panel(
        'E2E validation plan',
        '<button id="plan">CSV 저장</button>',
        info(
          '장비당 640회 실험 계획입니다. Qwen4 기준 4개 워크로드 × Batch 1·2·4·8 × 엔진 2종 × Q4·Q8 × Cold·Warm × 5회입니다. 관측값은 비어 있으며 위 보간 검증에 포함되지 않습니다.',
        ),
      ) +
      panel(
        'Community runs',
        '<small>Excluded from fit</small>',
        info(
          `${link('https://www.reddit.com/r/LowEndLocalAI/comments/1yewiro/', 'RTX 3070 Laptop 8 GB')} · Q4, 입력 55 토큰에서 llama.cpp 39.3, Strata 71.0 tok/s. ${link('https://www.reddit.com/r/StrixHalo/comments/1ycvq4o/', 'Strix Halo · MTP')} · Q8_0 41.7 tok/s. 하드웨어, 양자화 또는 추측 디코딩 조건이 달라 보정에서 제외했습니다.`,
        ),
      )
    );
  }
  const params = new URLSearchParams(location.search);
  let phase = params.get('phase') === 'prefill' ? 'prefill' : 'decode';
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let zoom = false;
  let group =
    params.get('group') === 'liso' ||
    (!params.has('group') &&
      ['8192', '131072', '262144'].includes(params.get('prompt')) &&
      Number(params.get('output') || 128) === 128)
      ? 'liso'
      : 'paper';
  let view = ['storage', 'bench', 'scaling', 'workloads'].includes(params.get('view'))
    ? params.get('view')
    : 'overview';
  let pressure = params.get('pressure') || defaults.pressure;
  let scaleMetric = params.get('scaleMetric') === 'tpot' ? 'tpot' : 'tps';
  let manual = false;
  const modeFields = ['prompt', 'output', 'depth', 'cacheMode', 'batch'];
  const savedModes = new Map();
  function fill(v) {
    for (const key of Object.keys(defaults)) if (key !== 'pressure') by(key).value = v[key];
    pressure = v.pressure;
  }
  function visibility() {
    const e2e = by('mode').value === 'e2e',
      kind = by('cacheMode').value;
    const hidden = {
      engine: e2e,
      cacheMode: !e2e,
      depth: e2e && kind !== 'turn',
      prefixPct: !e2e || kind !== 'prefix',
      clients: !e2e,
      budget: !e2e,
    };
    for (const [key, hide] of Object.entries(hidden)) {
      by(key).parentElement.hidden = hide;
      by(key).disabled = hide;
    }
    by('clients').parentElement.hidden = !e2e || (view !== 'scaling' && by('clients').validity.valid);
    by('clients').title = 'Batch 탭에서 동시에 도착하는 요청 수';
    by('budget').title = '한 번의 스케줄링으로 처리할 최대 토큰 수';
  }
  function render() {
    visibility();
    const v = { ...defaults, pressure };
    for (const key of Object.keys(defaults)) {
      if (key === 'pressure') continue;
      if (by(key).disabled) {
        if (key === 'depth') v.depth = 0;
        continue;
      }
      const val = by(key).value;
      v[key] = typeof defaults[key] === 'number' ? (val === '' ? NaN : Number(val)) : val;
    }
    by('profile').value = manual ? 'Custom' : Lab.profileFor(v);
    let r;
    try {
      r = Bench.predict(v);
    } catch (error) {
      by('error').hidden = false;
      by('error').textContent = error.message;
      by('heading').textContent = '입력값을 확인하세요.';
      main.textContent = error.message;
      by('share').disabled = true;
      return;
    }
    by('error').hidden = true;
    by('share').disabled = false;
    const system = systems[v.system];
    const custom = ['peak', 'bw', 'memory'].some((k) => v[k] !== system[k]);
    const fit = ['overview', 'storage'].includes(view)
      ? [r.prefill, r.decode].filter((p) => p.calibrated).length
      : 0;
    const badge = fit === 2 ? 'Engine calibrated' : fit ? 'Partial calibration' : 'Analytical estimate';
    const title = view === 'bench' ? 'Calibration report' : modelName(v.model);
    const sub =
      view === 'bench'
        ? 'Qwen4 · December 2026 · Public benchmarks'
        : `${system.name}${custom ? ' (custom)' : ''}　/　${v.bits}-bit　/　Batch ${v.batch}　/　${Lab.profileFor(v)} · ${num(v.prompt)} → ${num(v.output)}`;
    by('heading').innerHTML = `<div><h1>${title}</h1><div class="sub">${sub}</div></div>
      <span class="badge ${view !== 'bench' && fit !== 2 ? 'warn' : ''}">●　${view === 'bench' ? 'Single device' : badge}</span>`;
    document
      .querySelectorAll('[data-view]')
      .forEach((b) => b.setAttribute('aria-current', String(b.dataset.view === view)));
    main.innerHTML =
      view === 'workloads'
        ? workloads(v)
        : view === 'scaling'
          ? scaling(v)
          : view === 'bench'
            ? bench()
            : view === 'storage'
              ? storage(v, r)
              : overview(v, r);
    if (view === 'overview') { Signals.bind(r);Board.bind(); }
    if (view !== 'bench' && v.mode === 'benchmark' && fit < 2)
      main.insertAdjacentHTML(
        'beforeend',
        info(
          'Workloads와 Batch는 물리 모델을 비교합니다. Overview와 Storage의 엔진 보정은 기본 Strix Halo 설정의 Qwen4 UD-Q4/Q8, FP16 KV, 배치 1, 깊이 0–32,768에 한정됩니다. Prefill 2,048 및 Decode 128 토큰 조건은 각각 적용됩니다. 그 외 값은 엔진과 무관한 추정입니다.',
        ),
      );
    if (view !== 'bench' && v.system !== 'halo')
      main.insertAdjacentHTML(
        'beforeend',
        info(
          'Peak TOPS는 변경 가능한 시나리오 가정입니다. 모델과 하드웨어의 실제 지원 여부를 보장하지 않습니다.',
        ),
      );
    if (v.mode === 'e2e' && view !== 'bench')
      main.insertAdjacentHTML(
        'beforeend',
        info(
          'End-to-End는 각 step에서 연산과 DRAM 시간 중 긴 쪽에 직렬 SSD 대기를 더한 추정입니다. Gufo와 llama.cpp 보간은 Benchmark 모드에서만 사용합니다.',
        ),
      );
    if (location.protocol.startsWith('http'))
      history.replaceState(null, '', '?' + new URLSearchParams({ ...v, view, scaleMetric, phase, group }));
  }
  fill({
    ...(params.get('mode') === 'benchmark' || (!params.has('mode') && params.has('depth')) ? defaults : home),
    ...(Object.hasOwn(systems, params.get('system')) ? systems[params.get('system')] : {}),
    ...Object.fromEntries(
      Object.keys(defaults)
        .filter((k) => params.has(k))
        .map((k) => [k, params.get(k)]),
    ),
  });
  form.onsubmit = (e) => e.preventDefault();
  form.oninput = (e) => {
    if (e.target.id === 'profile') {
      manual = by('profile').value === 'Custom';
      if (manual) by('prompt').focus();
      else [by('prompt').value, by('output').value] = Lab.profiles[by('profile').value];
    }
    if (['prompt', 'output'].includes(e.target.id)) manual = false;
    if (['prompt', 'output', 'profile', 'mode'].includes(e.target.id)) {
      group = Lab.profileFor({
        prompt: Number(by('prompt').value),
        output: Number(by('output').value),
      }).startsWith('LISO ')
        ? 'liso'
        : 'paper';
    }
    if (e.target.id === 'mode') {
      manual = false;
      const prev = e.target.value === 'benchmark' ? 'e2e' : 'benchmark';
      savedModes.set(prev, Object.fromEntries(modeFields.map((k) => [k, by(k).value])));
      const base = savedModes.get(e.target.value) || (e.target.value === 'benchmark' ? defaults : home);
      for (const key of modeFields) by(key).value = base[key];
    }
    if (e.target.id === 'cacheMode' && e.target.value === 'turn' && !Number(by('depth').value))
      by('depth').value = 8192;
    if (e.target.id === 'system')
      for (const k of ['memory', 'bw', 'peak']) by(k).value = systems[e.target.value][k];
    render();
  };
  main.onchange = (e) => {
    if (e.target.id === 'scaleMetric') {
      scaleMetric = e.target.value;
      render();
      by('scaleMetric').focus();
    }
    if (e.target.id === 'pressure') {
      pressure = e.target.value;
      render();
      by('pressure').focus();
    }
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.phase || b.dataset.group || b.id === 'motion' || b.id === 'zoom') {
      if (b.dataset.phase) phase = b.dataset.phase;
      if (b.dataset.group) group = b.dataset.group;
      if (b.id === 'motion') paused = !paused;
      if (b.id === 'zoom') zoom = !zoom;
      render();
      const next = b.id
        ? by(b.id)
        : main.querySelector(
            b.dataset.phase ? '[data-phase="' + phase + '"]' : '[data-group="' + group + '"]',
          );
      next?.focus({ preventScroll: true });
      return;
    }
    if (b.id === 'plan') {
      const url = URL.createObjectURL(new Blob([Bench.planCSV()], { type: 'text/csv;charset=utf-8' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'Qwen4-35B-E2E-640.csv';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    if (b.dataset.view) {
      view = b.dataset.view;
      render();
    }
    if (b.dataset.profile) {
      manual = false;
      [by('prompt').value, by('output').value] = Lab.profiles[b.dataset.profile];
      view = 'overview';
      render();
    }
    if (b.dataset.batch) {
      by('batch').value = b.dataset.batch;
      render();
    }
    if (b.dataset.model) {
      by('model').value = b.dataset.model;
      render();
    }
  });
  by('reset').onclick = () => {
    manual = false;
    savedModes.clear();
    scaleMetric = 'tps';
    group = 'paper';
    phase = 'decode';
    zoom = false;
    Board.reset();
    fill(home);
    render();
  };
  by('share').onclick = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      const button = by('share'),
        html = button.innerHTML;
      button.disabled = true;
      button.textContent = 'Copied';
      setTimeout(() => {
        button.innerHTML = html;
        button.disabled = !by('error').hidden;
      }, 1300);
    } catch {
      window.prompt('공유 링크', location.href);
    }
  };
  function drawer(open) {
    by('sidebar').classList.toggle('open', open);
    by('backdrop').hidden = !open;
    document.querySelector('.workspace').inert = open;
    by(open ? 'close' : 'settings').focus();
  }
  by('settings').onclick = () => drawer(true);
  by('close').onclick = by('backdrop').onclick = () => drawer(false);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !by('backdrop').hidden) drawer(false);
  });
  matchMedia('(min-width:850px)').onchange = () => drawer(false);
  Board.onLayout(render);
  render();
})();
