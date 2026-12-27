'use strict';
(() => {
  const by = (id) => document.getElementById(id);
  const main = document.querySelector('main'),
    form = by('controls');
  const { defaults, models, limits } = Lab;
  const home = { ...defaults, mode: 'e2e', prompt: 4096, depth: 0 };
  const {MEM,COMPUTE}=Hardware;
  const tierOptions=ids=>Object.fromEntries(ids.map(id=>{
    const m=MEM[id];
    return [id,m.name+' · '+(m.platform?Hardware.formatBandwidth(m.bw,m.theoreticalBw):m.bw)];
  }));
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
    system: Hardware.names,
    precision: Hardware.formats,
    ram: {auto:'기본값 / 직접 입력', ...tierOptions(Hardware.ramIDs)},
    offload: {auto:'기본값 / 직접 입력', ...tierOptions(Hardware.flashIDs)},
    engine: {...Bench.engines,gufo:'Gufo · bench 12/06–07','gufo-http':'Gufo HTTP · 12/24'},
    bits: { 4: '4-bit', 8: '8-bit', 16: '16-bit' },
    kvFormat: { fp16: 'FP16', int8: 'INT8', int4: 'INT4' },
    sharing: { 0: 'Same experts', 1: 'Independent', 2: 'Max spread' },
    pressure: { weights: 'Weights', kv: 'KV cache', total: 'Total' },
  };
  options.model.custom = 'Custom MoE';
  const X = Experiments;
  function select(id,value){
    const groupName=k=>id==='system'?(COMPUTE[k]?.group||'Systems'):
      id==='ram'&&k!=='auto'?(MEM[k].platform?'플랫폼 메모리':k.startsWith('hbm')?'HBM':'LPDDR'):
      id==='offload'&&k!=='auto'?(MEM[k].family==='hbf'?'High Bandwidth Flash':'Storage & interconnect'):'';
    let group='',html='';
    for(const [k,label] of Object.entries(options[id])){
      const next=groupName(k);
      if(next!==group){
        if(group)html+='</optgroup>';
        group=next;
        if(group)html+='<optgroup label="'+presetHtml(group)+'">';
      }
      html+='<option value="'+presetHtml(k)+'" '+(k===String(value)?'selected':'')+'>'+presetHtml(label)+'</option>';
    }
    const label={pressure:'Memory pressure basis',scaleMetric:'배치 그래프 지표'}[id];
    return `<select id="${id}"${label?' aria-label="'+label+'"':''}>${html}${group?'</optgroup>':''}</select>`;
  }
  const groups = [
    [
      'Deployment',
      {
        mode: 'Mode',
        model: 'Model',
        system: 'System',
        precision: 'Compute precision · 연산 정밀도',
        ram: 'Memory · DRAM / HBM · GB/s',
        offload: 'Storage · Offload · GB/s',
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
    ['Hardware', { memory: 'Memory · GB', bw: 'BW · GB/s', peak: 'Peak · TOPS', workspace: 'Reserve · GB', bwEff:'BW 효율 · %', computeEff:'연산 효율 · %',watts:'평균 소비전력 · W (0 미입력)' }],
    [
      'Storage & routing',
      { ssdBW: 'SSD · GB/s', lat: 'Latency · µs', qd: 'Queue depth', sharing: 'Expert overlap',
        readKB:'Max I/O · KB', randomBW:'Rand · GB/s', hitPct:'Expert hit %', pleLocal:'PLE hit %',
        overlap:'I/O overlap %',prefetch:'적시 도착 %',shockPct:'지연 발생 %',shockMs:'추가 지연 ms',seed:'Event seed' },
    ],
    ['Custom MoE', {totalB:'Total · B',sharedB:'Shared · B',layers:'MoE layers',experts:'Experts / L',topK:'Top-K',predictor:'Predictor · M',repick:'Repick · tok',kvKB:'KV 16b · KB',
      attnWidth:'Q 폭 · 층당',attnLayers:'Attention 층 수'},
    ],
  ];
  form.innerHTML = groups
    .map(([name, fields], i) => {
      const controls = Object.entries(fields)
        .map(([k, title]) => {
          const [min, max] = limits[k] || [];
          const step = ['bwEff','computeEff','batch', 'depth', 'prompt', 'output', 'qd', 'clients', 'budget', 'layers', 'experts', 'topK', 'repick', 'seed','attnWidth','attnLayers'].includes(k)
            ? 1
            : 'any';
          return `<label class="${['model', 'system', 'precision', 'ram', 'offload', 'engine', 'sharing', 'mode', 'profile', 'cacheMode', 'budget','watts'].includes(k) ? 'wide' : ''}">${title}${
            options[k]
              ? select(k, defaults[k])
              : `<input type="number" required id="${k}" min="${min}" max="${max}" step="${step}">`
          }</label>`;
        })
        .join('');
      return `<section>${i === 3 ? `<details><summary>${name}</summary>` : `<h3>${name}</h3>`}<div class="fields">${controls}</div>${i === 3 ? '</details>' : ''}</section>`;
    })
    .join('');
  form.insertAdjacentHTML('beforeend','<input id="curve" type="hidden">');
  by('precision').parentElement.after(by('compute-info').content.cloneNode(true));
  by('offload').parentElement.insertAdjacentHTML('afterend',
    '<details class="wide hw-info"><summary id="hw-note"></summary><p class="helper" id="hw-details"></p><button type="button" id="edit-hardware">Hardware 수치 조정</button></details>');
  by('edit-hardware').onclick=()=>Workspace.jump('memory');
  by('computeEff').parentElement.insertAdjacentHTML('afterend',
    '<div class="wide hw-actions"><button type="button" id="roof-eff">Roofline · 70 / 35%</button><button type="button" id="full-eff">모두 100%</button></div>');
  for(const [id,bw,peak] of [['roof-eff',70,35],['full-eff',100,100]]){
    by(id).onclick=()=>{remember();by('bwEff').value=bw;by('computeEff').value=peak;render();};
  }
  function describeHardware(v){
    const c=COMPUTE[v.system],m=MEM[v.ram],s=MEM[v.offload],eff=Hardware.effective(v);
    const p=Hardware.precisionFor(v.system,v.precision),manual=!Number.isFinite(v.peak);
    Hardware.precisionOptions(by('precision'),v.system);
    by('hw-trust').textContent=Hardware.describe(v.system,v.precision,v.peak);
    by('hw-trust').classList.toggle('estimate',c?.confidence==='third-party'||Hardware.rate(p)==null);
    Hardware.renderSources(by('hw-source'),by('hw-evidence-links'),p);
    // Keep nominal options in the list, but show the actual bandwidth after manual edits.
    for(const [id,tier,rate] of [['ram',m,v.bw],['offload',s,v.ssdBW]]){
      for(const opt of by(id).options)opt.textContent=options[id][opt.value];
      if(tier&&rate!==tier.bw)by(id).selectedOptions[0].textContent=(tier.platform?options[id][v[id]]:tier.name)+' · '+num(rate,3)+'*';
    }
    if(v.ram==='auto'&&c?.theoreticalBw!=null){
      by('ram').selectedOptions[0].textContent='기본값 · '+Hardware.formatBandwidth(c.bw,c.theoreticalBw)+' (직접 입력)';
    }
    by('peak').parentNode.firstChild.textContent='Peak · '+Hardware.unit(v);
    const nominal=m||MEM[c?.ram];
    const shipping=nominal?.platform?'출하 사양 '+Hardware.formatBandwidth(nominal.bw,nominal.theoreticalBw)+' · ':'';
    by('hw-note').textContent=shipping+(manual?'미공개(수동 입력) · Peak 입력 필요':
      `${num(v.memory)} GB · 실효 ${num(eff.bw,3)} GB/s · ${num(eff.peak,3)} ${Hardware.unit(v)}`);
    const discrete=['rtx5090','rtxpro6000','r9700','w7900'].includes(v.system);
    if(discrete)by('hw-note').textContent+=' · 외장 GPU · VRAM 단일 계층';
    by('hw-details').textContent=[
      discrete?'외장 GPU의 VRAM 용량·대역폭을 단일 메모리 계층으로 근사합니다. 호스트 RAM과 PCIe를 분리하려면 Serving Simulator를 사용하세요.':'',
      p.note,
      !manual&&v.peak!==Hardware.rate(p)?'Peak를 직접 변경했습니다.':'',
      nominal?.note||'메모리는 현재 설정값을 사용합니다.',
      nominal&&(nominal.capacity!==v.memory||nominal.bw!==v.bw)?'메모리 설정을 직접 변경했습니다.':'',
      s?s.note:'',
      (m&&v.bw!==m.bw||s&&v.ssdBW!==s.bw)?'* 대역폭을 직접 조정했습니다.':'',
      '오프로딩 상한 '+num(v.ssdBW,3)+' GB/s. 저장장치 용량은 DRAM에 포함하지 않습니다.',
      '가상 조합입니다. Hardware에서 효율을, Storage & routing에서 지연과 QD를 조정하세요.'
    ].filter(Boolean).join(' ');
  }
  by('ssdBW').closest('details').querySelector('summary').insertAdjacentHTML('afterend',
    '<label>실효 I/O 예시<select id="drive"><option value="">직접 입력</option>'+
    Object.keys(IoProfile.drives).map(k=>'<option>'+k+'</option>').join('')+
    '</select></label><label>I/O 경로 · QD 예시<select id="io-path"><option value="">직접 입력</option>'+
    Object.entries(IoProfile.paths).map(([k,n])=>'<option value="'+k+'">'+k+' · QD '+n+'</option>').join('')+
    '</select></label><p class="helper">세대별 예시이며 제품 사양이 아닙니다. 경로는 QD만 변경합니다. fio는 실제 읽기 대역폭에 장치 상한을 적용합니다.</p>'+
    '<div class="tools"><button type="button" id="fio-load">fio JSON 불러오기</button><button type="button" id="fio-clear">해제</button></div><input type="file" hidden multiple accept=".json" id="fio-files"><p id="fio-state" class="helper"></p>');
  const customForm=by('totalB').closest('section');
  form.children[0].after(customForm);
  customForm.querySelector('h3').insertAdjacentHTML('afterend',
    '<label>공개 구조 불러오기<select id="topology"><option value="">직접 입력 · 30B 기본값</option>'+
    MOE_MODEL_PRESETS.map((p,i)=>'<option value="'+i+'">'+presetHtml(p.model)+'</option>').join('')+
    '</select></label><p class="helper" id="topology-note">Total은 Predictor 제외. KV는 토큰당 FP16 크기입니다. Repick마다 선택한 Expert를 유지합니다.</p>');
  customForm.insertAdjacentHTML('beforeend',
    '<p class="helper">Full attention을 추가하려면 Q 폭에 query head 수 × head 차원을 입력하세요. 예를 들어 32 × 128이면 4096입니다. 0이면 제외합니다. KV 크기와 Attention 층 수는 독립 설정입니다.</p>');
  by('seed').closest('details').insertAdjacentHTML('beforeend',
    '<p class="helper">Max I/O와 Rand가 0이면 기본 요청과 장치 대역폭을 씁니다. Expert hit −1은 용량 기반 자동 추정입니다. PLE hit는 비상주 행 재사용률입니다. 지연 확률·추가 시간·seed는 이벤트 그래프에만 적용됩니다.</p>');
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
  const metric = (title, value, unit, desc, change='') =>
    `<div class="metric"><h3>${title}</h3><div class="value">${value}<small>${unit}</small></div><small>${desc}</small>${change}</div>`;
  const panel = (title, side, body) =>
    `<section class="panel"><div class="row"><h2>${title}</h2>${side}</div>${body}</section>`;
  const table = (labels, rows) =>
    `<div class="tablebox"><table><thead><tr>${labels.map((t) => `<th>${t}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
  const tr = (data, cls = '') => `<tr class="${cls}">${data.map((t) => `<td>${t}</td>`).join('')}</tr>`;
  const pct = (n) => num(n * 100, 1) + '%';
  const info = (s) => `<p class="desc">${s}</p>`;
  const link = (url, name) => `<a href="${url}" target="_blank" rel="noopener">${name}</a>`;
  const bar = (f,label=pct(f)) => `<span class="bar"><i style="width:${Math.min(100, f * 100)}%"></i></span>${label}`;
  const modelName = (key) => options.model[key];
  const phaseName = (k) => (k === 'decode' ? 'Decode' : 'Prefill');
  const phases = ['prefill', 'decode'];
  const panels=insightPanels({num,table,tr,panel,info,escape:presetHtml,pct});
  const build=document.querySelector('meta[name="lab-build"]').content;
  const engine=X.version+' @ '+build.slice(0,10);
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
        <span>E2E · <b>${timing(r.elapsed)}</b></span><span>${num(r.endTPS)} tok/s · E2E 전체</span>
      </div>
      </section>`;
  }

  function mapDescription(p) {
    if(p.absent || !Number.isFinite(p.fit) || !Number.isFinite(p.pressure)) return status(p);
    return p.region+' · 연산 적합도 '+sig(p.fit)+' · 메모리 압력 '+sig(p.pressure)+'×';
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
    if (!keys.includes(Lab.profileFor(v))) grid.unshift({key:Lab.profileFor(v),prompt:v.prompt,output:v.output,r:Lab.diagnose(v),current:true});
    const valid = grid.filter((row) => row.r).map((row) => row.r);
    const cards = grid
      .map(({ key, prompt, output, r, error, current }) => {
        const meta = current ? '<small>현재 조건</small>' : `<button data-profile="${key}" aria-label="${key} 적용" aria-pressed="${Lab.profileFor(v) === key}">${longer ? '적용' : key}</button>`;
        if (!r) return panel(key, meta, info(error));
        return panel(
          `${key} · ${num(prompt)} → ${num(output)}`,
          meta,
          Plots.map(r, valid) +
            `<div class="legend"><span>${dot('prefill')}Prefill · ${mapDescription(r.prefill)}</span><span>${dot('decode')}Decode · ${mapDescription(r.decode)}</span></div>`,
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
      (v.mode==='benchmark'?info('위 요약은 선택한 엔진 기준이며 아래 비교는 보간 전의 물리 모델입니다.'):'') + panel(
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
            'Decode 전체 tok/s',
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
      ) + (s.tps&&v.model==='custom'?info('요청별 첫 선택 포함 갱신 '+s.refreshes+'회 · 각 요청의 Decode 시작을 기준으로 독립 집계합니다.'): '') + values,
    );
  }

  function scaling(v) {
    const data = Lab.sweep(v);
    const fit=Bench.predict(v,false).decode;
    const note=fit.calibrated?'<div class="panel warn">Batch 1 · '+Bench.engines[v.engine]+' 보간 '+num(fit.tps)+' tok/s · 물리 상한 '+num(fit.raw)+' tok/s. 비교 곡선은 모든 배치에 물리 모델을 사용합니다.</div>':'';
    const offload = data.find((x) => x.ssdBW > 0);
    const transition = data.find((x) => x.bound === X.device(v));
    const hint = transition
      ? `비교한 조건 중 Batch ${transition.batch}에서 처음으로 ${X.device(v)} 서비스 시간이 가장 깁니다.`
      : offload
        ? `Batch ${offload.batch}에서 ${X.device(v)} 읽기가 발생하지만 비교 구간에서 ${X.device(v)} 서비스 시간이 가장 긴 행은 없습니다.`
        : data.some((x) => x.tps !== null)
          ? `실행 가능한 배치에서 Decode 중 ${X.device(v)} 읽기가 없습니다.`
          : '실행 가능한 Decode 구간이 없습니다.';
    const time = scaleMetric === 'tpot';
    return (
      note + `<div class="plots">${panel(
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
                    `<button class="item" data-batch="${x.batch}" aria-label="Batch ${x.batch} 적용">${x.batch}</button>`,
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

  function attentionPanel(v,r) {
    if (v.model !== 'custom' || !v.attnWidth) {
      return v.prompt+r.start >= 8192 || v.model === 'custom'
        ? info('KV 전송과 용량을 반영합니다. QKᵀ·AV 및 softmax 추가 연산은 제외합니다. Custom MoE에서 Q 폭을 입력하면 causal full attention의 두 행렬곱을 추가할 수 있습니다.')
        : '';
    }
    return '<div id="attention-work">'+panel('Full attention · QKᵀ + AV',
      '<small>Q 폭 '+num(v.attnWidth)+' × '+num(v.attnLayers)+'층</small>',
      table(['구간','기본 행렬 연산 · GOP','QKᵀ + AV · GOP','연산량 중 비중'],
        phases.map(k=>{
          const p=r[k];
          if (p.absent) return '';
          return tr([k==='prefill'?'Prefill 전체':'Decode / step',
            num(p.work-p.attentionGop,3),num(p.attentionGop,3),pct(p.attentionGop/p.work)]);
        }).join('')) +
      info('각 새 토큰은 자신과 앞선 문맥을 참조합니다. 이 연산량을 시간 계산에 포함했습니다. Softmax, 희소·윈도우 패턴, 추가 커널 비용은 제외합니다. 아래 비교의 다른 모델과 별도 고급 앱에는 적용하지 않습니다.'))+'</div>';
  }
  function overview(v, r) {
    const { prefill: p, decode: d } = r;
    const legend = (fn) =>
      `<div class="legend">${phases.map((k) => `<span>${dot(k)}${phaseName(k)} · ${fn(r[k])}</span>`).join('')}</div>`;
    const eff=Hardware.effective(v);
    const plots = `<div class="plots">
      ${panel(
        'Roofline',
        `<small>Ridge · ${num((eff.peak * 1000) / eff.bw, 1)} op/B</small>`,
        Plots.roof(eff, r) + legend((a) => (a.tps ? sig(a.tops) + ' '+Hardware.unit(v)+' · '+sig(a.oi)+' op/B' : status(a))),
      )}
      ${panel('Compatibility map', select('pressure', v.pressure), Plots.map(r) + legend(mapDescription))}
    </div>`;
    const compare = panel(
      'Model comparison',
      '<small>Same system · Decode 전체</small>',
      table(
        ['Model', 'Active', 'Weights', 'KV + state', 'Compute fit', 'Region', '전체 tok/s','요청당 tok/s'],
        [...Object.keys(models),...(v.model==='custom'?['custom']:[])]
          .map((k) => {
            const a = Bench.predict({ ...v, model: k },false);
            return tr(
              [
                `<button class="item" data-model="${k}">${modelName(k)}</button>`,
                num(a.m.activeB,3) + 'B' + (k === 'glm' ? '*' : ''),
                num(a.weights, 1) + ' GB',
                num(a.kv, 2) + ' GB',
                a.decode.absent ? '—' : sig(a.decode.fit) + '×',
                a.decode.region,
                num(a.decode.tps) + (a.decode.calibrated ? ' †' : ''),a.decode.tps?num(a.decode.tps/v.batch):'—',
              ],
              v.model === k ? 'selected' : '',
            );
          })
          .join(''),
      ),
    );
    const details = `<details class="panel details"><summary>계산 근거 · ${r.m.note}</summary>
      ${info(`${r.m.source ? link(r.m.source, r.m.name) : r.m.name} · ${r.connected ? 'Prefill을 ' + r.prefill.chunks + '개 chunk로 처리한 뒤 첫 토큰을 내고 나머지를 생성합니다. TTFT는 적재와 Prefill을 포함하며 네트워크·샘플링은 제외합니다.' : 'Prefill과 Decode는 같은 KV depth에서 따로 시작합니다.'} 전체 처리량은 배치 합계입니다. †는 Gufo 또는 llama.cpp의 보정값입니다. 나머지는 이론 상한 또는 SSD 지연 추정입니다. * GLM-5.4는 GLM-5 구조를 대입하고 28개 층을 한 번 더 계산합니다.`)}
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
      Signals.diagram(v, r, phase, paused) +
      (r.connected ? timeline(v, r) : '') +
      attentionPanel(v,r) +
      panels.sensitivity(v,r)+latencyPanel(v,r)+panels.tails(v,r) +
      plots +
      compare +
      details
    );
  }

  function coveragePanel(v,r) {
    const rows = r.ioCoverage;
    if (!rows || !v.curve) return '';
    const row = (label,{measuredGB,assumedGB}) => {
      const total = measuredGB + assumedGB;
      const share = total ? measuredGB/total : 0;
      const rate = share>0 && share<0.00001 ? '&lt;0.001%' :
        assumedGB>0 && share>0.99999 ? '&gt;99.999%' : num(100*share,3)+'%';
      return tr([label,num(measuredGB*1000,4),num(assumedGB*1000,4),
        total ? bar(share,rate) : '전송 없음']);
    };
    const total = Object.values(rows).reduce((sum,p)=>({
      measuredGB:sum.measuredGB+p.measuredGB, assumedGB:sum.assumedGB+p.assumedGB,
    }),{measuredGB:0,assumedGB:0});
    const body = (r.connected ? row('시작 적재',rows.startup) : '') +
      row('Prefill',rows.prefill) + row('Decode · '+num(r.steps)+' steps',rows.decode) +
      (r.connected ? row('요청 전체',total) : '');
    return '<div id="io-coverage">'+panel('fio 대역폭 적용 범위','<small>단계별 읽기량 기준</small>',
      table(['구간','fio 적용 · MB','가정 적용 · MB','fio 적용률'],body) +
      info('전송량은 모델 추정치입니다. fio 적용 구간은 측정 대역폭과 장치 상한 중 작은 값을 씁니다. 시작 적재와 BS 또는 QD가 근접점의 ¼배 미만이거나 4배를 넘는 읽기에는 설정 대역폭과 지연을 적용합니다.'))+'</div>';
  }
  function storage(v, r) {
    const allocation = allocationPanel(v,r);
    const io = panel(
      'Storage service',
      r.connected
        ? `<small>${options.cacheMode[v.cacheMode]} · ${r.prefill.chunks} chunks</small>`
        : '<small>Benchmark · Independent phases</small>',
      table(
        ['Phase', 'Expert read · MB', 'PLE read · MB', 'Service · ms','노출 대기 · ms', 'DRAM read/write · GB', '전체 tok/s'],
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
              r.feasible&&!p.absent?num(p.exposedSec*1000,4):'—',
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
    const action = v.output<=1024 ? '<a id="handoff" class="action" href="'+advancedURL('serving',v,r)+'">Open SSD Serving</a>' :
      '<small>Colibri 한도 · 출력 1,024 이하</small>';
    return (
      allocation + coveragePanel(v,r) + panels.transfer(v,r,action) + panels.burst(v,r) + serviceDetail(v,r) + io + sweep
    );
  }

  function measurementPanel(v,r) {
    const title='내 실험과 실측 비교';
    const state='<small>로컬 파일 · E2E</small>';
    if (!r.connected || !r.feasible || !r.steps)
      return panel(title,state,info('End-to-End에서 메모리에 맞는 설정을 고르고 출력 토큰을 2개 이상으로 지정하세요.'));
    return panel(title,state,
      '<p class="measure-context">'+escape(X.title(v))+' · '+escape(Lab.systemName(v))+
      ' · Batch '+v.batch+' · '+num(v.prompt)+' → '+num(v.output)+' · '+options.cacheMode[v.cacheMode]+'</p>'+
      '<div class="tools"><button id="measurement-template">실측 양식 저장</button>'+
      '<button class="action" id="measurement-open">기록 불러오기</button>'+
      '<input type="file" accept=".json" id="measurement-file" hidden></div>'+
      '<div id="measurement-result" role="status" aria-live="polite"></div>'+
      '<details><summary>측정값 입력 방법</summary>'+
      info('JSON의 metadata에 장비, 엔진과 버전, 백엔드, 모델과 양자화를 적으세요. runs 배열에 실행마다 서로 다른 정수 id와 시간(ms)을 입력하세요. 한 조건에서 5회 이상을 권장합니다.')+
      info('ttft_ms는 요청 시작부터 첫 토큰까지, tpot_ms는 첫 토큰 이후 경과 시간을 (출력 수 − 1)로 나눈 값입니다. 동기 배치에서는 같은 길이 요청의 평균을 기록합니다. 전송과 서버 대기를 제외하고 Cold 적재 조건을 맞추세요.')+
      info('같은 빌드와 설정에서 다시 여세요. 양식에는 현재 입력과 fio 측정점이 포함됩니다. 비교는 브라우저에서만 수행하며 예측 계수나 저장한 실험에 영향을 주지 않습니다.')+
      '</details>');
  }
  function bindMeasurements(v) {
    const input=by('measurement-file'), out=by('measurement-result');
    if (!input) return;
    by('measurement-template').onclick=()=>saveFile('inference-measurements.json',
      JSON.stringify(Measurements.template(v,build),null,2));
    by('measurement-open').onclick=()=>input.click();
    let request=0;
    input.onchange=async()=>{
      const file=input.files[0];
      input.value='';
      if (!file) return;
      const id=++request;
      const current=()=>out.isConnected && request===id;
      out.dataset.state='reading';
      out.textContent='측정 기록을 확인하고 있습니다.';
      try {
        if (file.size>2000000) throw Error('2 MB 이하의 JSON을 선택하세요.');
        const text=await file.text();
        if (!current()) return;
        const data=JSON.parse(text);
        const report=Measurements.evaluate(v,build,data);
        const cells=(name,x)=>tr([name,num(x.predicted,4),num(x.measured,4),
          num(x.mape)+'%',num(x.bias)+'%',num(x.worst)+'%']);
        out.innerHTML=info(escape(data.metadata.device)+' · '+escape(data.metadata.engine)+' · '+
          report.count+'회 비교'+(report.count<5?' · 표본 5개 미만':''))+
          table(['지표','예측 ms','실측 평균 ms','MAPE','평균 편향','최대 절대 오차'],
            cells('TTFT',report.ttft)+cells('TPOT',report.tpot))+
          info('각 실행의 실측 시간을 분모로 오차를 구합니다. 편향이 음수이면 평균적으로 시간을 짧게 예측했습니다.')+
          '<button id="measurement-export">비교 결과 저장</button>';
        by('measurement-export').onclick=()=>saveFile('inference-comparison.json',
          JSON.stringify({schema:'inference-lab/comparison-v1',measurement:data,report},null,2));
        out.dataset.state='success';
      } catch (error) {
        if (!current()) return;
        out.textContent=error instanceof SyntaxError?'JSON 형식을 확인하세요.':error.message;
        out.dataset.state='error';
      }
    };
  }
  function bench(v,r) {
    const rows = Bench.report(),
      error = Bench.mape(rows);
    const http = Bench.httpReport();
    const comparison = panel('Gufo HTTP · Strix Halo 128 GB',
      link(Bench.httpSource,'2026-12-24 원자료'),
      info('같은 HTTP 관측값 12개에 대한 MAPE는 기존 Gufo 보간 '+num(Bench.mape(http,'oldError'))+
        '%, HTTP 전용 보간 '+num(Bench.mape(http))+'%입니다. 빌드와 실행 방식이 함께 바뀌어 차이를 단일 원인으로 볼 수 없습니다.')+
      info('Benchmark에서 Gufo HTTP를 선택하세요. gufo serve 33cb475f의 캐시된 prefix 깊이 4,096과 32,768로 보간하며 그 사이 세 깊이는 평가에만 사용합니다. 입력 2,048 · 출력 128 · 단일 요청 · 추측 생성 끔.')+
      '<details><summary>깊이별 검증 결과 · tok/s</summary>'+
      table(['깊이','양자화','구간','기존 보간','HTTP 보간','HTTP 실측','기존 오차','HTTP 오차'],
        http.map(p=>tr([num(p.depth),'Q'+p.bits,phaseName(p.phase),num(p.old),num(p.tps),num(p.actual),num(p.oldError)+'%',num(p.error)+'%'])).join(''))+
      '</details>');
    const title = panel(
      'Qwen4-35B-A3B · Strix Halo 128 GB',
      link(Bench.source, '2026-12-04~07 원자료'),
      info(
        '고정 검증 세트 · ROCm 10.1, 단일 요청, AR, pp2048 / tg128. 0과 32,768 토큰의 토큰당 시간을 선형 보간해 제외한 8,192 토큰의 실측값과 비교했습니다. 이 결과는 한 장비의 깊이 보간 검증에 한정됩니다. 다른 장비의 정확도는 미검증입니다.',
      ),
    );
    const metrics = `<div class="metrics">${metric('물리 상한 MAPE', num(Bench.mape(rows,'rawError')), '%', '보간 전 · 8개 표본')}
      ${metric('엔진 보간 MAPE',num(error),'%','동일한 8개 표본')}
      ${phases.map((k) => metric(phaseName(k) + ' 보간', num(Bench.mape(rows.filter((x) => x.phase === k))), '%', 'MAPE · 4개 표본')).join('')}</div>`;
    return (
      title +
      metrics +
      measurementPanel(v,r) +
      comparison +
      panel(
        'Held-out depth · 8,192',
        '<small>Throughput · tok/s</small>',
        table(
          ['Engine', 'Quant', 'Phase', '물리 상한', '엔진 보간', '실측', '상한 오차', '보간 오차'],
          rows
            .map((x) =>
              tr([
                Bench.engines[x.engine],
                'UD-Q' + x.bits + '_K_XL',
                phaseName(x.phase),
                num(x.raw),
                num(x.tps),
                num(x.actual),
                num(x.rawError) + '%',
                num(x.error) + '%',
              ]),
            )
            .join(''),
        ) + info('MAPE는 실측값 대비 절대 백분율 오차의 평균입니다. 물리 상한은 자원 제약으로 계산한 이상적인 성능입니다. 보간 최대 오차는 '+num(Math.max(...rows.map(x=>x.error)))+'%입니다. 두 오차 모두 현재 E2E 실험의 예측 오차와 구별해야 합니다.'),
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
  let view = ['compare','design','storage', 'bench', 'scaling', 'workloads'].includes(params.get('view'))
    ? params.get('view')
    : 'overview';
  let pressure = defaults.pressure;
  let scaleMetric = params.get('scaleMetric') === 'tpot' ? 'tpot' : 'tps';
  let manual = false;
  const modeFields = ['prompt', 'output', 'depth', 'cacheMode', 'batch'];
  const savedModes = new Map();
  const defaultTopologyNote=by('topology-note').textContent;
  function fill(v) {
    by('topology').value='';
    by('topology-note').textContent=defaultTopologyNote;
    for (const key of Object.keys(defaults)) if (key !== 'pressure') by(key).value = v[key];
    pressure = Object.hasOwn(options.pressure,v.pressure)?v.pressure:defaults.pressure;
  }
  function visibility() {
    const e2e = by('mode').value === 'e2e',
      kind = by('cacheMode').value;
    customForm.hidden=by('model').value!=='custom';
    for(const input of customForm.querySelectorAll('input'))input.disabled=customForm.hidden;
    by('ssdBW').parentNode.firstChild.textContent=X.device({system:by('system').value,offload:by('offload').value})+' · GB/s';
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
    stopPlan();
    for(const el of form.querySelectorAll('[aria-invalid]')){
      el.removeAttribute('aria-invalid');
      el.removeAttribute('aria-describedby');
    }
    if(stressWorker){stressWorker.terminate();stressWorker=null;}
    visibility();
    Workspace.identify(view,by('mode').value);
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
    v.precision=Hardware.normalizePrecision(v.system,v.precision);
    by('precision').value=v.precision;
    by('profile').value = manual ? 'Custom' : Lab.profileFor(v);
    describeHardware(v);
    let r;
    try {
      if(!Number.isFinite(v.peak))throw Object.assign(Error('Hardware에서 Peak ('+Hardware.unit(v)+')를 직접 입력하세요.'),{fields:['peak']});
      r = Bench.predict(v);
    } catch (error) {
      if(!Hardware.validPeak(v.peak)&&location.protocol.startsWith('http')){
        history.replaceState(null,'','?'+encoded({...v,peak:by('peak').value}));
      }
      by('error').hidden = false;
      by('error').textContent = error.message;
      const invalid=(error.fields||[]).map(by).filter(el=>el&&!el.disabled);
      for (const el of invalid) {
        el.setAttribute('aria-invalid','true');
        el.setAttribute('aria-describedby','error');
        const section=el.closest('details');
        if (section) section.open=true;
      }
      by('heading').textContent = '입력값을 확인하세요.';
      main.textContent = error.message;
      if (invalid.length) {
        const recover=document.createElement('button');
        recover.textContent='입력란으로 이동';
        recover.onclick=()=>Workspace.jump(invalid[0].id,recover);
        main.appendChild(recover);
      }
      by('share').disabled = by('save-case').disabled = by('pin').disabled = true;
      by('readout').innerHTML='';
      Workspace.feedback('',false);
      document.querySelectorAll('.labs a').forEach(a=>a.removeAttribute('href'));
      return;
    }
    const matched=X.topology(v);
    by('topology').value=matched<0?'':String(matched);
    by('topology-note').textContent=matched<0?defaultTopologyNote:
      '공개 구조 기반 근사 · 활성량에서 Shared를 역산했습니다. KV·Predictor·Repick은 별도로 지정하세요.';
    by('error').hidden = true;
    by('share').disabled = by('save-case').disabled = by('pin').disabled = false;
    last = v;
    by('fio-state').textContent=v.curve?'fio 측정점 '+IoProfile.decode(v.curve).length+'개 · log₂(BS·QD) 축에서 가까운 점 사용':'fio 미적용';
    if(v.curve&&[r.prefill,r.decode].some(p=>p.events?.some(e=>e.extrapolated)))
      by('fio-state').textContent+=' · 측정 범위 밖(2옥타브 초과) 외삽 제외, 설정 지연 적용';
    by('fio-clear').disabled=!v.curve;
    const compatible=k=>X.device(v)!=='HBF'&&k.startsWith('UFS')===(X.device(v)==='UFS');
    for(const opt of by('drive').options)opt.hidden=!!opt.value&&!compatible(opt.value);
    by('drive').value=v.curve||v.randomBW?'':Object.keys(IoProfile.drives).find(k=>compatible(k)&&IoProfile.drives[k].every((n,i)=>n===[v.ssdBW,v.lat,v.qd,v.readKB][i]))||'';
    by('io-path').value=selectedPath&&IoProfile.paths[selectedPath]===v.qd?selectedPath:'';
    const fixed=r.trunk+r.table+v.workspace+3.8;
    by('compat').textContent=fixed>v.memory*.97?'Colibri 용량 부족 예상 · 고정 '+num(fixed)+' GB. '+(r.feasible?'통합 모델 사용 가능':'통합 모델도 용량 부족'):'';
    by('compat').hidden=fixed<=v.memory*.97;
    by('undo').disabled = !historyStack.length;
    by('count').textContent = saved.length || '';
    by('system').selectedOptions[0].textContent=COMPUTE[v.system]||v.ram!=='auto'?options.system[v.system]:Lab.systemName(v);
    for(const opt of by('system').options)if(opt.value!==v.system)opt.textContent=options.system[opt.value];
    for (const el of form.querySelectorAll('.wide select'))
      el.title=el.selectedOptions[0]?.textContent || '';
    const fit = [r.prefill,r.decode].filter(p=>p.calibrated).length;
    const badge = fit===2?'엔진 보간':fit?'일부 엔진 보간':'분석 추정 · 미검증';
    const title = view === 'bench' ? 'Calibration report' : escape(X.title(v));
    const sub =
      view === 'bench'
        ? 'Qwen4 · December 2026 · Public benchmarks'
        : `${presetHtml(Lab.systemName(v))}　/　${v.bits}-bit　/　Batch ${v.batch}　/　${Lab.profileFor(v)} · ${num(v.prompt)} → ${num(v.output)}`;
    by('heading').innerHTML = `<div class="model-name"><h1>${title}</h1>
      <span class="badge ${view !== 'bench' && fit !== 2 ? 'warn' : ''}">${view === 'bench' ? '단일 장비' : badge}</span></div>
      <div class="sub">${sub}</div>
      <button id="show-guide" aria-haspopup="dialog"><span aria-hidden="true">?</span>지표 설명</button>`;
    by('readout').innerHTML = view==='bench'?'':readout(v,r);
    const speed=r.decode.tps?num(r.decode.tps/v.batch)+' tok/s':status(r.decode);
    const detail=r.connected?'TTFT '+secs(r.ttft):'KV '+num(v.depth);
    Workspace.feedback('요청당 '+speed+' · '+detail,view!=='bench');
    main.innerHTML =
      view==='compare' ? comparison(v) : view==='design' ? design(v) :
      view === 'workloads'
        ? workloads(v)
        : view === 'scaling'
          ? scaling(v)
          : view === 'bench'
            ? bench(v,r)
            : view === 'storage'
              ? storage(v, r)
              : overview(v, r);
    if(view==='overview'||view==='storage')main.insertAdjacentHTML('beforeend',summaryTools());
    if(view!=='bench')main.insertAdjacentHTML('afterbegin',archiveNotice()+capacityHint(v,r));
    if(X.device(v)!=='SSD') {
      const walker=document.createTreeWalker(main,NodeFilter.SHOW_TEXT);
      while(walker.nextNode()){
        const n=walker.currentNode;
        if(!n.parentElement.closest('a,svg,.preserve,button,.cases')&&/\bSSD\b/.test(n.data))
          n.data=n.data.replace(/\bSSD\b(?! Serving)/g,X.device(v));
      }
    }
    if (view === 'overview') { Signals.bind(traceResult || r);Board.bind();bindInspector(v,r); }
    if (view === 'design') bindPlan(v);
    if (view === 'bench') bindMeasurements(v);
    if (view !== 'bench' && v.mode === 'benchmark' && fit < 2)
      main.insertAdjacentHTML(
        'beforeend',
        info(
          'Workloads와 Batch는 물리 모델을 비교합니다. Overview와 Storage의 엔진 보정은 기본 Strix Halo 설정의 Qwen4 UD-Q4/Q8, FP16 KV, 배치 1, 깊이 0–32,768(Gufo HTTP는 4,096–32,768)에 한정됩니다. Prefill 2,048 및 Decode 128 토큰 조건은 각각 적용됩니다. 그 외 값은 엔진과 무관한 추정입니다.',
        ),
      );
    if (view !== 'bench' && v.system !== 'halo')
      main.insertAdjacentHTML(
        'beforeend',
        info(
          '연산 Peak는 변경 가능한 시나리오 가정입니다. 모델과 하드웨어의 실제 지원 여부를 보장하지 않습니다.',
        ),
      );
    if (v.mode === 'e2e' && view !== 'bench')
      main.insertAdjacentHTML(
        'beforeend',
        info(
          'End-to-End는 연산과 DRAM 시간 중 긴 쪽에 노출된 저장장치 대기를 더합니다. Gufo와 llama.cpp 보간은 Benchmark 모드에서만 사용합니다.',
        ),
      );
    updateLinks(v,r);
    if (location.protocol.startsWith('http'))
      history.replaceState(null, '', '?' + encoded(v));
  }

  const escape = presetHtml;
  const secs = t => t == null ? '—' : t<1 ? num(1000*t,2)+' ms' : num(t,3)+' s';
  const storageLabel = (v,k) => ({compute:'Compute',dram:'DRAM',ssd:X.device(v)})[k];
  const phaseType = (p,v) => p.calibrated ? Bench.engines[v.engine]+' 보간' :
    p.ioGB && p.tps ? X.device(v)+' 추정' : p.tps ? '이론 상한' : status(p);
  function readout(v,r) {
    const d=r.decode, p=r.prefill, fixed=r.connected;
    const aggregate=d.tps?num(d.tps):'—';
    const ref=saved[baseline];
    const same=ref && v.mode===ref.v.mode;
    const base=same?X.point(ref.v):null;
    function kpi(label,value,unit,note,key,current,lower=false){
      const before=base?.[key];
      let change='';
      if(before>0 && Number.isFinite(current) && current>0){
        const delta=100*(current/before-1);
        const sign=delta>0?'+':'';
        const trend=Math.abs(delta)<0.05?'':(delta<0)===lower?'gain':'loss';
        change=`<span class="delta ${trend}">${trend?sign+num(delta,1)+'%':'변화 없음'}</span>`;
      }
      return metric(label,value,unit,note,change);
    }
    const focus=Lab.flow(v,r,d.absent?'prefill':'decode');
    const bottleneck=focus?storageLabel(v,focus.dominant)+' '+pct(focus[focus.dominant].share):'실행 불가';
    const badge=d.calibrated || p.calibrated ?
      `보간 범위 · ${Bench.engines[v.engine]} · Strix Halo · Q${v.bits} · KV depth ${num(v.depth)} · 단일 요청` :
      '현재 조건의 실측 오차 미검증';
    const field=focus && {compute:'peak',dram:'bw',ssd:'ssdBW'}[focus.dominant];
    const adjust=field==='peak'?'연산 조정':'대역폭 조정';
    const step=d.absent?'Prefill':'Decode';
    return `<section class="headline" aria-label="주요 결과">
      <div class="kpis">
        ${kpi('요청당 Decode',d.tps?num(d.tps/v.batch):'—','tok/s',d.tps?num(d.seconds*1000,2)+' ms / tok':status(d),'per',d.tps/v.batch)}
        ${kpi('전체 Decode',aggregate,'tok/s','Batch '+v.batch+' · '+phaseType(d,v),'all',d.tps)}
        ${fixed?kpi('첫 토큰 · TTFT',secs(r.ttft),'','적재 + Prefill','ttft',r.ttft,true):metric('KV depth',num(v.depth),'','독립 PP / TG')}
        ${fixed?kpi('전체 시간 · E2E',secs(r.elapsed),'',num(r.endTPS)+' tok/s · 전체','elapsed',r.elapsed,true):metric('원시 Decode',num(d.raw),'tok/s','보간 전 전체')}
        ${kpi('전체 Prefill',num(p.tps,1),'tok/s',phaseType(p,v),'pre',p.tps)}
        ${kpi('전체 상주 요구량',num(r.total,1),'GB',`장착 ${num(v.memory)} GB · ${pct(r.total/v.memory)}`,'total',r.total,true)}
      </div>
      <div class="basis">
        <div class="bound"><b>${step} 시간 비중 · ${bottleneck}</b>
          ${field?`<i aria-hidden="true"><i style="width:${pct(Math.min(1,focus[focus.dominant].share))}"></i></i>`:''}
        </div>
        ${field?`<button data-jump="${field}">${adjust} <span aria-hidden="true">↗</span></button>`:''}
        <span>${v.model==='glm'?'GLM-5 구조 대입 · ':''}${badge}</span>
        ${r.feasible?`<button data-view="storage">${r.total>v.memory?'오프로딩 '+num(r.total-v.memory,2)+' GB':'모두 상주'} <span aria-hidden="true">→</span></button>`:''}
      </div>
      ${ref?`<div class="reference"><span><b>${same?'기준 대비':'모드가 다른 실험 · 변화율 생략'}</b> · ${escape(ref.name)}</span>
        <button id="restore-base">기준 복원</button></div>`:''}
    </section>`;
  }
  by('readout').onclick=e=>{
    if(!e.target.closest('#restore-base') || !saved[baseline])return;
    const item=saved[baseline];
    remember();eventsOn=!!item.trace;
    restore(item.v,view);
    by('readout').focus({preventScroll:true});
  };
  function capacityHint(v,r){
    if(r.feasible)return '';
    const enough=Math.ceil(r.minimum);
    const noKV=r.minimum-r.kv>v.memory;
    return `<div class="panel warn"><b>실행 불가 · ${num(r.minimum,4)} GB 이상 필요</b>
      <p>공통 ${num(r.trunk,3)} + KV·상태 ${num(r.kv,3)} + 예약 ${num(v.workspace)} + ${r.windowed?'선택된 Expert':'Expert 1개'} ${num(r.minimum-r.trunk-r.kv-v.workspace,5)} GB</p>
      ${noKV?'KV를 모두 빼도 부족합니다.':'입력 길이나 배치를 줄이면 KV 요구량이 감소합니다.'}
      ${enough<=limits.memory[1]?`<button data-cap="${enough}">${enough} GB로 적용</button>`:'지원하는 메모리 범위를 초과했습니다.'}</div>`;
  }
  function allocationPanel(v,r){
    const s=Math.max(v.memory,r.total);
    const parts=[['공통',r.trunk,'#b5b3ff'],['KV + 상태',r.kv,'#5adbc0'],['예약',v.workspace,'#edbf78'],
      ['Expert 상주',r.cache,'#7878de'],['PLE 상주',r.table*(1-r.tableMiss),'#70c6ef'],
      ['Expert 비상주',r.spill,'#bc806d'],['PLE 비상주',r.table*r.tableMiss,'#e6ac89']];
    return panel('Memory allocation',`<small>필요 ${num(r.total)} / 장착 ${v.memory} GB</small>`,
      `<div class="cap-bar"><div class="bigbar">${parts.map(([,size,color])=>`<i style="width:${100*size/s}%;background:${color}"></i>`).join('')}</div>
       <i style="left:calc(${v.memory*100/s}% - 2px)"></i></div>
       <div class="legend">${parts.filter(([,size])=>size>1e-9).map(([k,n,c])=>`<span style="color:${c}">${k} ${num(n,3)} GB</span>`).join('')}</div>`+
       info(`흰 선은 DRAM 한도입니다. 최소 ${num(r.minimum,4)} GB · ${r.feasible?'실제 상주 '+num(Math.min(r.total,v.memory))+' GB · 여유 '+num(Math.max(0,v.memory-r.total))+' GB':'필수 용량도 부족합니다. 배치 전 요구량을 표시합니다.'} · 전체 상주까지 ${num(Math.max(0,r.total-v.memory))} GB 부족`));
  }
  function serviceDetail(v,r) {
    const p=r.decode;
    if(!p.tps)return '';
    const rate=p.ioGB/p.seconds;
    const miss=p.events.find(e=>e.kind==='expert-demand-read')?.gb||0;
    const selections=r.bank*p.union/r.m.experts*(v.model==='glm'?1+28/78:1);
    const frequency=r.windowed?Math.ceil(r.steps/v.repick)/r.steps:1;
    return panel('Decode · '+X.device(v)+' I/O',`<small>한 step 평균 · ${v.batch}개 요청</small>`,
      `<div class="facts">${[
        ['전송 대역폭',num(rate,4)+' GB/s'],['설정 BW 대비',pct(rate/v.ssdBW)],['노출 대기 비율',pct(p.exposedSec/p.seconds)],
        ['읽기 요청',num(p.requests,2)+' 회'],['처리량',num(p.requests/p.seconds,1)+' IOPS'],['평균 요청 크기',p.requests?num(p.ioGB*1e6/p.requests)+' KB':'—'],
        ['설정 QD',v.qd],['동시 요청 수 추정',p.waves?num(p.requests/p.waves):'—'],['Expert 적중 추정',pct(Math.max(0,1-miss/(selections*frequency)))],
        ['Expert 읽기',num(miss*1000,4)+' MB'],['PLE 읽기',num((p.ioGB-miss)*1000,4)+' MB'],['I/O 서비스',num(p.ioMs,3)+' ms']
      ].map(([k,n])=>`<div><small>${k}</small><b>${n}</b></div>`).join('')}</div>`+
      info(`시작 적재는 순차 ${num(Math.min(v.ssdBW,Hardware.effective(v).bw))} GB/s, Expert·PLE의 대역폭 상한은 ${num(Math.min(v.ssdBW,v.randomBW||v.ssdBW,Hardware.effective(v).bw))} GB/s입니다.${v.curve?' fio 측정 대역폭이 이보다 낮으면 측정값을 적용합니다.':''} 동시 요청 수는 명령 수 ÷ 처리 차수로 근사합니다. 실제 Outstanding QD는 측정하지 않습니다. Expert hit는 메모리에 들어가는 양을 넘을 수 없습니다.`)+
      info(`연산·메모리와 I/O 중 짧은 시간의 ${num(v.overlap*v.prefetch/100)}%를 숨깁니다. 설정한 중첩 비율 × 프리페치 적시 도착률로 계산하며 오예측에 따른 추가 바이트는 제외합니다.`));
  }
  let traceResult,eventsOn=params.get('trace')==='events';
  function latencyPanel(v,r){
    traceResult=null;
    if(!r.itl)return Signals.trace(r,zoom);
    if(eventsOn)traceResult=X.events(v,r);
    const controls=`<div class="tools"><button data-trace-mode="analytic" aria-pressed="${!eventsOn}">분석 ITL</button>
      <button data-trace-mode="events" aria-pressed="${eventsOn}">이벤트 ITL</button></div>`;
    let markup=Signals.trace(traceResult||r,zoom);
    if(eventsOn)markup=markup.replace(/Analytical ITL[^<]*/,`합성 I/O 지연 실험 · 읽기 step마다 ${v.shockPct}% 확률로 ${v.shockMs} ms 추가 · seed ${v.seed} · ${traceResult.stallCount}회 지연. 분석 P99 ${num(r.itl.p99,4)} ms. 상단 성능과 분리한 민감도 분석입니다. Storage & routing에서 조정하세요.`);
    return markup.replace('<div class="trace-stats">',controls+'<div class="trace-stats">');
  }
  function bindInspector(v,r){
    const board=by('system-flow'),out=by('inspect-output');
    if(!out)return;
    const stage=r.decode.absent?'prefill':phase, p=r[stage],f=Lab.flow(v,r,stage);
    const inspect=k=>{
      const key={compute:'peak',dram:'bw',ssd:'ssdBW'}[k], val=Math.min(limits[key][1],v[key]*2);
      const base=Lab.diagnose(v,false)[stage],next=Lab.diagnose({...v,[key]:val},false)[stage];
      const relevant=k==='ssd'?`평균 ${num(f.ssd.gb/f.seconds,3)} GB/s · 설정 대비 ${pct(f.ssd.gb/f.seconds/v.ssdBW)} · 읽기 ${num(f.ssd.gb*1000,3)} MB · 노출 대기 ${num(f.ssd.exposedSec*1000,3)} ms`:
        k==='dram'?`전송 ${num(p.traffic,3)} GB · ${num(p.traffic/f.seconds,2)} GB/s · 상주 ${num(Math.min(r.total,v.memory))} GB`:
        `연산량 ${num(p.work,2)} GOP · ${num(p.tops,3)} ${Hardware.unit(v)} · 연산 집약도 ${num(p.oi,2)} op/B`;
      out.hidden=false;
      out.innerHTML=`<b>${storageLabel(v,k)} · ${phaseName(stage)} 시간 비중 ${pct(f[k].share)}</b><p>${relevant}</p>
        <p>물리 모델 · ${num(v[key])}에서 ${num(val)} ${key==='peak'?Hardware.unit(v):'GB/s'}로 변경 시 전체 ${num(base.tps)} → ${num(next.tps)} tok/s (${num((next.tps/base.tps-1)*100,1)}% 변화)</p>
        ${k==='dram'?allocationPanel(v,r):k==='ssd'&&stage==='decode'?serviceDetail(v,r):''}`;
      out.scrollIntoView({block:'nearest'});
    };
    for(const b of board.querySelectorAll('[data-hardware],[data-inspect]')){
      const k=b.dataset.inspect||b.dataset.hardware;
      b.onclick=()=>inspect(k==='storage'?'ssd':k);
      if(b.dataset.hardware)b.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();b.onclick();}};
    }
  }


  let stressWorker,selectedPath,last,editKey,noticeTimer,planWorker,planRows=[],saved=[],baseline=null;
  const historyStack=[],storeKey='inference-lab.cases.v1';
  function notify(msg){
    clearTimeout(noticeTimer);by('notice').hidden=false;by('notice').textContent=msg;
    noticeTimer=setTimeout(()=>by('notice').hidden=true,3500);
  }
  function remember(){
    if(!last)return;
    if(JSON.stringify(last)!==JSON.stringify(historyStack.at(-1)))historyStack.push({...last});
    if(historyStack.length>60)historyStack.shift();
    by('undo').disabled=false;
  }
  function restore(v,next='overview'){
    manual=false;editKey=null;view=next;savedModes.clear();
    fill(v); render();window.scrollTo(0,0);
  }
  by('undo').onclick=()=>{if(historyStack.length)restore(historyStack.pop(),view);};
  const indicators={
    ttft:['첫 토큰 · s',3],per:['요청당 tok/s',2],all:['전체 tok/s',2],elapsed:['E2E · s',3],end:['E2E 전체 tok/s',2],
    io:['MB/step',4],p95:['P95 ms',3],p99:['P99 ms',3],max:['Max ms',3],count:['선택 횟수',0],hit:['Expert hit %',2],
    peak1:['1ms GB/s',3],peak10:['10ms GB/s',3],peak100:['100ms GB/s',3],burst:['MB/선택',3],
    preGB:['Prefill GB',4],decGB:['Decode GB',4],read:['총 읽기 GB',4],free:['여유 GB',3],energy:['에너지 J',3]
  };
  const selected=new Set(['ttft','per','all','elapsed','end','io','p99','max','burst','read']);
  let session=false,sourceBuild=params.get('engineBuild'),savedPlan=null,cachedPlan=null,replay=null,archiveSource=null;
  function clean(v){
    const a=Hardware.restoreInputs(defaults,v);
    for(const k of Object.keys(a))if(typeof a[k]!==typeof defaults[k])throw Error('잘못된 실험 설정');
    Lab.diagnose(a,false);return a;
  }
  const metricSnapshot=v=>{const p=X.point(v);delete p.v;return {...p,version:engine};};
  const summaryTools=()=>'<div class="tools archive"><button id="save-json">실험 JSON 저장</button><button id="open-json">JSON 열기</button>'+
    (view==='compare'?'<button id="copy-set">비교 링크 복사</button>':'')+
    '<small>'+engine+'</small></div>';
  function saveFile(name,content){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([content],{type:'application/json'}));a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  }
  function exportState(includeRows){
    const rows=includeRows&&cachedPlan?cachedPlan.rows.map(p=>{
      const {v,...point}=p;
      return {...point,inputs:Object.fromEntries(Object.entries(v).filter(([k,n])=>cachedPlan.base[k]!==n))};
    }):[];
    return {schema:'moe-experiment/2',version:engine,commit:build,created:new Date().toISOString(),
      current:last,result:metricSnapshot(last),trace:eventsOn,screen:view,saved,baseline,columns:[...selected],
      plan:recipe(),rows,advice:includeRows?cachedPlan?.advice:undefined};
  }
  function settingsFor(raw){
    const s={...initialSpec};
    for(const k of Object.keys(s)){
      const x=raw?.[k]??s[k];
      if(typeof x!==typeof s[k]||String(x).length>1100)throw Error('탐색 조건을 확인하세요.');
      s[k]=x;
    }
    if(!['goal','axis'].includes(s.mode)||!Object.hasOwn(X.axes,s.axis))throw Error('지원하지 않는 탐색 항목');
    return s;
  }
  function recipe(){return {spec:{...spec},base:savedPlan,run:!!savedPlan};}
  function readRecipe(data){
    const s=settingsFor(data?.spec);
    const base=data?.run?clean(data.base):null;
    Object.assign(spec,s);savedPlan=base;cachedPlan=null;replay=base;
  }
  function fileSet(data){
    if(data.schema!=='moe-experiment/2'||!Array.isArray(data.saved)||data.saved.length>50||!Array.isArray(data.rows)||data.rows.length>2048)
      throw Error('지원하지 않는 실험 파일입니다.');
    const current=clean(data.current);
    const items=data.saved.map(t=>({v:clean(t.v),name:String(t.name).slice(0,64),snapshot:t.snapshot,trace:!!t.trace,recipe:t.recipe}));
    readRecipe(data.plan);
    saved=items;baseline=Number.isInteger(data.baseline)&&saved[data.baseline]?data.baseline:(saved.length?0:null);
    session=true;archiveSource=data;sourceBuild=String(data.version).slice(0,64);
    if(Array.isArray(data.columns)){
      selected.clear();for(const k of Object.keys(indicators))if(data.columns.includes(k))selected.add(k);
    }
    eventsOn=!!data.trace;historyStack.length=0;
    restore(current,['storage','overview','compare','design','workloads','scaling'].includes(data.screen)?data.screen:'compare');
  }
  function archiveNotice(){
    const version=sourceBuild&&engine!==sourceBuild?'저장 당시 '+escape(String(sourceBuild).slice(0,64))+' · 현재 '+engine+'로 재계산했습니다. ':'';
    if(!version&&!session)return '';
    return '<div class="panel attention">'+version+(session?'가져온 사본에서 작업 중입니다. 이 브라우저의 기존 실험은 유지됩니다. 변경분은 JSON으로 저장하세요. <button id="exit-session">내 실험으로</button>':'')+
      (archiveSource?'<details><summary>저장 당시 결과 · 탐색 '+archiveSource.rows.length+'개</summary><p>요청당 '+num(archiveSource.result?.per)+' tok/s · TTFT '+num(archiveSource.result?.ttft,3)+' s</p>'+
      table(['탐색 입력','요청당 tok/s','TTFT · s','목표'],archiveSource.rows.slice(0,64).map(r=>tr([escape(JSON.stringify(r?.inputs||{}).slice(0,135)),num(r?.per),num(r?.ttft,3),r?.pass?'충족':'—'])).join(''))+'</details>':'')+'</div>';
  }
  function columns(rows){
    const keys=Object.keys(indicators).filter(k=>selected.has(k));
    return table(['실험','Decode 근거',...keys.map(k=>indicators[k][0]),'병목'],
      rows.map((p,i)=>tr([escape(p.name),p.source,...keys.map(k=>num(p[k],indicators[k][1])),p.bound],i===baseline?'selected':'')).join(''));
  }
  const openJson=document.createElement('input');openJson.id='experiment-file';openJson.type='file';openJson.accept='.json';openJson.hidden=true;
  document.body.appendChild(openJson);
  openJson.onchange=async()=>{
    const f=openJson.files[0];openJson.value='';if(!f)return;
    try{
      if(f.size>12000000)throw Error('최대 12 MB까지 지원합니다.');
      const data=JSON.parse(await f.text());fileSet(data);
    }catch{notify('불러올 수 없습니다. 실험 JSON 형식·버전·크기를 확인하세요.');}
  };
  function persist(){
    if(session){notify('가져온 사본에 적용했습니다. JSON으로 내보내세요.');return false;}
    try{localStorage.setItem(storeKey,JSON.stringify({saved,baseline}));return true;}
    catch{notify('저장 공간을 사용할 수 없어 이번 세션에서만 유지됩니다.');return false;}
  }
  try{
    const data=JSON.parse(localStorage.getItem(storeKey)||'{}');
    for(const item of (data.saved||[]).slice(0,50)){
      try{
        const v=clean(item.v);
        X.point(v);saved.push({name:String(item.name).slice(0,64),v,snapshot:item.snapshot,recipe:item.recipe,trace:!!item.trace});
      }catch{}
    }
    if(Number.isInteger(data.baseline)&&saved[data.baseline])baseline=data.baseline;
  }catch{}
  const suggestName=v=>[X.title(v),v.system.toUpperCase(),v.memory+'GB','B'+v.batch,
    v.prompt+'→'+v.output,...(v.model==='custom'?['R'+v.repick]:[])].join(' · ').slice(0,64);
  function saveCase(v,name,pin=false){
    if(saved.length>=50){notify('최대 50개까지 저장할 수 있습니다. 비교 탭에서 정리하세요.');return;}
    saved.push({name,v:{...v},trace:eventsOn,snapshot:metricSnapshot(v),recipe:view==='design'||cachedPlan?.rows.some(p=>p.v===v||JSON.stringify(p.v)===JSON.stringify(v))?recipe():undefined});
    if(pin || baseline===null)baseline=saved.length-1;
    if(persist())notify((pin?'기준 실험':'실험')+'을 저장했습니다.');
    by('count').textContent=saved.length;
    if(view==='compare')render();
    else if(view!=='bench' && by('error').hidden)
      by('readout').innerHTML=readout(last,Bench.predict(last));
  }
  by('pin').onclick=()=>saveCase(last,suggestName(last),true);
  by('save-case').onclick=()=>{
    by('case-name').value=suggestName(last);
    by('case-dialog').returnValue='';
    by('case-dialog').showModal();by('case-name').select();
  };
  by('case-dialog').onclose=()=>{
    if(by('case-dialog').returnValue==='save')saveCase(last,by('case-name').value.trim()||suggestName(last));
  };
  function download(rows){
    const file=new Blob(['\uFEFF'+X.csv(rows)],{type:'text/csv;charset=utf-8'});
    const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download='inference-lab-'+view+'.csv';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  }
  function cases(v){
    return [...saved.map(x=>({...X.point(x.v),name:x.name})),{...X.point(v),name:'현재 설정'}];
  }
  function comparison(v){
    const rows=cases(v),ref=rows[baseline]||rows.at(-1);
    const max=Math.max(0.001,...rows.map(p=>p.per||0));
    const changes=(p)=>Object.keys(defaults).filter(k=>k!=='pressure'&&p.v[k]!==ref.v[k])
        .map(k=>k==='curve'?'fio 데이터 변경':`${k} ${escape(ref.v[k])} → ${escape(p.v[k])}`).join(' · ');
    const chart=rows.map((p,i)=>{
      const delta=p.v.mode===ref.v.mode&&p.per&&ref.per?(p.per/ref.per-1)*100:null;
      const label=p.v.mode!==ref.v.mode?'모드 다름':delta===null?'—':(delta>0?'+':'')+num(delta,1)+'%';
      return `<div class="case-row ${i===baseline?'base':''}"><div><b>${escape(p.name)}</b><small>${escape(p.model)} · ${escape(Lab.systemName(p.v))} · ${p.v.mode==='e2e'?'E2E':'Benchmark'} · B${p.v.batch} · ${p.v.ssdBW} GB/s</small></div>
        <span class="comparison-bar"><i style="width:${100*(p.per||0)/max}%"></i></span>
        <strong>${num(p.per)}</strong><span>${i===baseline?'기준':label}</span>
        <div class="tools">${saved[i]?`<button data-load="${i}" aria-label="${escape(p.name)} 복원">복원</button><button data-base="${i}" aria-label="${escape(p.name)} 기준 지정" ${i===baseline?'disabled':''}>기준</button><button data-remove="${i}" aria-label="${escape(p.name)} 삭제">삭제</button>`:'<button id="save-current">저장</button>'}</div>
        ${saved[i]?.snapshot?'<small class="changes">저장 당시 '+escape(String(saved[i].snapshot.version))+' · '+num(saved[i].snapshot.per)+' tok/s · TTFT '+num(saved[i].snapshot.ttft,3)+' s · P99 '+num(saved[i].snapshot.p99,3)+' ms</small>':''}
        ${changes(p)?`<small class="changes">${changes(p)}</small>`:''}</div>`;
    }).join('');
    const stats='<div class="metrics-pick">'+Object.entries(indicators).map(([key,[label]])=>
      '<label><input type="checkbox" data-column="'+key+'" '+(selected.has(key)?'checked':'')+'>'+label+'</label>').join('')+
      '</div><div id="stats-table">'+columns(rows)+'</div>'+info('지연은 분석 ITL, 대역폭은 Decode 구간 추정입니다. 에너지는 사용자가 지정한 평균 소비전력 × 전체 시간입니다. 미입력 시 표시하지 않습니다.');
    return '<div class="cases">'+summaryTools()+info('JSON과 비교 링크는 표에 있는 실험 이름·조건·요약을 포함합니다. 상단 링크 복사는 활성 실험을 공유합니다.')+panel('실험 비교 · 요청당 Decode','<button id="export-cases">CSV 내보내기</button>',
      info(saved.length?'단위는 tok/s입니다. 기준과 달라진 입력값을 표시합니다. 이 브라우저에 저장된 실험은 현재 계산식으로 다시 평가합니다.':'상단의 기준 저장을 누른 뒤 설정을 바꾸면 여기에서 변화를 비교할 수 있습니다.')+chart)+
      panel('조건별 지표','<small>시간 단위 · s</small>',stats+info('Benchmark는 각 단계를 독립적으로 계산합니다. End-to-End와 혼합 시 계산 근거를 확인하세요.'))+'</div>';
  }


  function stopPlan(){
    if(planWorker)planWorker.terminate();
    planWorker=null;planRows=[];
  }
  const spec={mode:'goal',speed:15,first:2,memory:'8, 12, 16, 20, 24',ssdBW:'1, 2, 3, 4, 5, 6',peak:'15, 30, 45, 60, 90',axis:'memory',
    values:'8, 12, 16, 20, 24, 28, 32, 40, 48, 64, 128'};
  const initialSpec={...spec};
  try{if(params.has('plan'))readRecipe(JSON.parse(params.get('plan')));}catch{notify('잘못된 탐색 설정을 제외했습니다.');}
  const series={repick:'1, 2, 4, 8, 16, 32, 64, 128',hitPct:'0, 25, 50, 75, 90, 95, 99, 100',overlap:'0, 25, 50, 75, 100',prefetch:'0, 25, 50, 75, 100',memory:spec.values,ssdBW:'0.5, 1, 2, 3, 4, 5, 6, 8, 10, 16, 32',peak:'5, 10, 20, 40, 60, 80, 100, 150',
    bw:'64, 85, 128, 192, 256, 512, 800',qd:'1, 2, 4, 8, 16, 32, 64',lat:'0, 10, 20, 40, 80, 100, 200',batch:'1, 2, 4, 8, 16, 32, 64'};
  const axisLabel=(v,k)=>k==='peak'?'Compute · '+Hardware.unit(v):X.axes[k];
  function design(v){
    const goal=spec.mode==='goal';
    const field=(key,label,type='text')=>`<label>${label}<input id="plan-${key}" type="${type}" value="${escape(spec[key])}" ${type==='number'?'min="0.00001" step="any"':''}></label>`;
    return summaryTools()+panel('하드웨어 탐색',`<div class="tools"><button data-plan="goal" aria-pressed="${goal}">목표 성능</button><button data-plan="axis" aria-pressed="${!goal}">Sweep</button></div>`,
      info(goal?'후보 목록에서 요청당 Decode와 첫 토큰 시간 조건을 동시에 만족하는 조합을 찾습니다. DRAM 용량, 저장장치 대역폭, 연산 Peak 순으로 작은 값을 우선합니다.':'한 번에 한 입력값만 바꿉니다. 나머지는 현재 실험의 설정을 사용합니다.')+
      `<form id="search-grid"><div class="grid-fields">${goal?
        field('speed','요청당 Decode 하한 · tok/s','number')+field('first','첫 토큰 상한 · 초','number')+
        field('memory','DRAM 후보 · GB')+field('ssdBW',X.device(v)+' 후보 · GB/s')+field('peak','연산 후보 · '+Hardware.unit(v)):
        `<label>변경할 항목<select id="plan-axis">${Object.keys(X.axes).map(k=>`<option value="${k}" ${k===spec.axis?'selected':''}>${axisLabel(v,k)}</option>`).join('')}</select></label>`+field('values','비교할 값')}
      </div><div class="tools"><button class="action" type="submit">${goal?'조합 찾기':'Sweep 실행'}</button>
        <small>쉼표로 구분 · 목록당 64개, 최대 2,048조합</small></div></form>`)+
      `<section class="panel" id="plan-results" aria-live="polite"><p class="desc">현재 ${escape(X.title(v))} · ${v.bits}-bit · Batch ${v.batch} · ${num(v.prompt)} / ${num(v.output)} tokens. 결과에서 원하는 조합을 적용하거나 저장하세요.</p></section>`;
  }
  function bindPlan(v){
    const search=by('search-grid');
    search.oninput=e=>{
      stopPlan();
      cachedPlan=savedPlan=replay=null;
      const key=e.target.id.slice(5);
      spec[key]=e.target.type==='number'?Number(e.target.value):e.target.value;
      if(key==='axis')by('plan-values').value=spec.values=series[spec.axis];
      if(location.protocol.startsWith('http'))history.replaceState(null,'','?'+encoded(last));
      by('plan-results').textContent='후보가 변경되었습니다. 다시 실행하세요.';
    };
    search.onsubmit=e=>{e.preventDefault();runPlan(v);};
    const restoreTable=()=>{
      planRows=cachedPlan.rows;
      const changed=JSON.stringify(v)!==JSON.stringify(cachedPlan.base);
      by('plan-results').innerHTML=(changed?'<p class="attention">이전 탐색 결과를 유지했습니다. 현재 조건을 기준으로 다시 계산하려면 위에서 실행하세요.</p>':'')+cachedPlan.html;
    };
    function runPlan(v){
      stopPlan();cachedPlan=savedPlan=null;
      const out=by('plan-results');
      out.textContent='계산 중…';
      const worker=planWorker=new Worker('planner.js');
      worker.onerror=()=>{out.textContent='탐색을 실행할 수 없습니다. 새로고침 후 다시 시도하세요.';stopPlan();};
      worker.onmessage=({data})=>{
        if(planWorker!==worker)return;
        stopPlan();
        if(data.error){out.textContent=data.error;return;}
        const {rows,goal,best}=data;
        savedPlan={...v};
        planRows=rows;
        const max=Math.max(...rows.map(x=>x.per||0),0.001);
        const count=rows.filter(x=>x.pass).length;
        const picks=goal&&best?rows.filter(x=>x.pass):rows;
        const fastest=rows.reduce((a,b)=>(a.per||0)>=(b.per||0)?a:b);
        const first=rows.find(p=>p.per>=max*0.95);
        const intro=goal?(best?`후보 내 추천 · DRAM ${best.v.memory} GB · ${X.device(v)} ${best.v.ssdBW} GB/s · ${best.v.peak} ${Hardware.unit(v)}`:'목표를 만족하는 후보가 없습니다.'):
          first?`비교 범위 최고 속도의 95%에 도달하는 첫 지점 · ${axisLabel(v,spec.axis)} ${first.v[spec.axis]}`:'Decode 가능한 후보가 없습니다.';
        const summary=best?`요청당 ${num(best.per)} tok/s · 첫 토큰 ${secs(best.ttft)} · ${count} / ${rows.length}개 충족. 전체 후보를 CSV에 포함합니다.`:
          fastest.per?`최고 ${num(fastest.per)} tok/s · 이때 첫 토큰 ${secs(fastest.ttft)} · ${rows.length}개 계산`:'메모리, 출력 길이와 후보 목록을 확인하세요.';
        const recommended=best?rows.findIndex(x=>x.pass):-1;
        const apply=recommended<0?'':`<button class="action" data-result="${recommended}">추천 조합 적용</button>`;
        out.innerHTML=`<div class="row"><h2>${intro}</h2><div class="tools">${apply}<button id="export-plan">CSV 내보내기</button></div></div>`+info(summary)+
          table([...(goal?['GB','GB/s',Hardware.unit(v)]:[axisLabel(v,spec.axis)]),'요청당 tok/s','TTFT','E2E','MB/step','병목','적용'],
            picks.slice(0,64).map(p=>{
              const i=rows.indexOf(p);
              return tr([...(goal?[p.v.memory,p.v.ssdBW,p.v.peak]:[p.v[spec.axis]]),
                `<span class="mini-bar"><i style="width:${100*(p.per||0)/max}%"></i></span>${num(p.per)}`,
                secs(p.ttft),secs(p.elapsed),num(p.io,3),p.feasible?p.bound:'용량 부족',
                `<button data-result="${i}">적용</button> <button data-add="${i}">저장</button>`],i===recommended?'selected':'');
            }).join(''))+info(`입력한 후보만 비교합니다. 연속 범위의 최솟값이나 실측 보장치가 아닙니다.${picks.length>64?' 표에는 첫 64개를 표시합니다.':''}`);
        const extra=data.advice?panels.advice(data.advice,best?.v||v):'';
        cachedPlan={base:v,rows,advice:data.advice,html:out.innerHTML+extra};
        restoreTable();if(location.protocol.startsWith('http'))history.replaceState(null,'','?'+encoded(last));updateLinks(last,Bench.predict(last,false));
      };
      worker.postMessage({v,spec:spec.mode==='axis'?{...spec,[spec.axis]:spec.values}:spec});
    }
    if(cachedPlan)restoreTable();
    else if(replay||savedPlan){const initial=replay||savedPlan;replay=null;runPlan(initial);}
  }
  main.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b)return;
    const q=b.dataset;
    if(q.cap){remember();by('memory').value=q.cap;render();}
    if(q.traceMode){eventsOn=q.traceMode==='events';render();by('itl')?.scrollIntoView({block:'center'});}
    if(b.id==='stress'){
      const out=by('stress-report');b.disabled=true;out.textContent='계산 중…';
      const w=stressWorker=new Worker('planner.js');
      function finish(msg){out.textContent=msg;w.terminate();stressWorker=null;b.disabled=false;}
      w.onmessage=({data:z})=>finish(z.error||('합성 P99 평균 '+num(z.mean,3)+' ms · 평균의 근사 95% 신뢰구간 '+num(z.mean-z.half,3)+'–'+num(z.mean+z.half,3)+' ms · 지연 '+z.delays+'회 · 주기 예산 '+num(z.deadline,2)+' ms 초과 '+z.late+' / '+z.n+'회. 서로 다른 시드의 합성 반복이며 실제 장치 오차를 나타내지 않습니다.'));
      w.onerror=()=>finish('반복 분석을 실행할 수 없습니다.');
      w.postMessage({kind:'repeat',v:last});
    }
    if(b.id==='open-json')openJson.click();
    if(b.id==='save-json'&&planWorker){notify('탐색이 끝나면 저장하세요.');return;}
    if(b.id==='save-json')saveFile('inference-lab.json',JSON.stringify(exportState(true),null,2));
    if(b.id==='exit-session')location.assign(location.pathname);
    if(b.id==='copy-set'){
      const url=location.origin+location.pathname+'#experiment='+encodeURIComponent(JSON.stringify(exportState(false)));
      if(url.length>120000)notify('링크가 너무 깁니다. JSON 저장을 사용하세요.');
      else navigator.clipboard.writeText(url).then(()=>notify('비교 링크를 복사했습니다.')).catch(()=>prompt('비교 링크',url));
    }
    if(q.plan){if(spec.mode!==q.plan)cachedPlan=savedPlan=replay=null;spec.mode=q.plan;render();}
    if(q.load){
      const item=saved[q.load];remember();eventsOn=!!item.trace;
      if(item.recipe)try{readRecipe(item.recipe);}catch{notify('탐색 조건 형식을 확인하세요.');return;}
      restore(item.v,item.recipe?'design':'overview');
    }
    if(q.base){baseline=Number(q.base);persist();render();}
    if(q.remove){
      const i=Number(q.remove);
      if(!confirm('저장한 실험 “'+saved[i].name+'”을 삭제할까요?'))return;
      saved.splice(i,1);baseline=saved.length?(baseline===i?0:baseline-Number(baseline>i)):null;
      persist();render();
    }
    if(q.result){remember();restore(planRows[q.result].v);}
    if(q.add){const v=planRows[q.add].v;saveCase(v,suggestName(v));}
    if(b.id==='save-current')by('save-case').click();
    if(b.id==='export-cases')download(cases(last));
    if(b.id==='export-plan')download(planRows.map((p,i)=>({...p,name:'Case '+(i+1)+(p.pass?' · pass':'')})));
  });


  function loadTopology(){
    const selected=by('topology').value;
    if(!selected){
      for(const input of customForm.querySelectorAll('input'))input.value=defaults[input.id];
      return;
    }
    const m=MOE_MODEL_PRESETS[Number(selected)];
    for(const [k,val] of Object.entries({layers:m.layers,experts:m.experts,topK:m.active,repick:1,predictor:0,attnWidth:0,attnLayers:m.layers}))by(k).value=val;
    const shared=X.sharedSize(m);
    const ok=shared!==null;
    by('totalB').value=m.totalParamsB||'';
    by('sharedB').value=shared??'';
    by('topology-note').textContent=ok?'공개 구조 기반 근사 · 활성량에서 Shared를 역산했습니다. KV는 직접 지정하세요.':'공개값만으로 Shared를 정할 수 없습니다. 전체·공통 크기와 KV를 직접 입력하세요.';
  }
  const encoded=v=>new URLSearchParams({...v,view,scaleMetric,phase,group,engineBuild:engine,...(view==='design'?{plan:JSON.stringify(recipe())}:{}),trace:eventsOn?'events':'analytic'}).toString();
  function advancedURL(kind,v,r){
    let url=new URL(({serving:'serving/index.html',batch:'batch.html',roof:'roofline-lab/index.html'})[kind],location.href);
    let data;
    if(kind==='serving')data={...X.serving(v,r),common:1};
    if(kind==='batch')data=X.batch(v,r);
    if(kind==='roof')data={...(v.model==='qwen'?{selected:'qwen4'}:{}),...Hardware.roof(v),batch:v.batch,bits:v.bits,
      promptTokens:r.fresh,context:r.start+r.fresh,routing:['same','independent','disjoint'][v.sharing]};
    url.search=new URLSearchParams({...data,fromLab:encoded(v)});
    return url.href;
  }
  function updateLinks(v,r){
    const links=document.querySelectorAll('.labs a');
    for(const [index,k] of ['batch','serving','roof'].entries()){
      links[index].href=advancedURL(k,v,r);
      links[index].onclick=e=>{
        let msg='';
        if(k==='serving'&&v.output>1024)msg='Colibri는 최대 1,024토큰까지 지원합니다. 출력 길이를 조정하세요.';
        if(k==='batch'&&(!r.cache||v.output<2))msg='IFP에는 Expert 캐시와 출력 2토큰 이상이 필요합니다.';
        if(msg){e.preventDefault();notify(msg);}
      };
    }
  }


  const initial=params.get('mode')==='benchmark'||(!params.has('mode')&&params.has('depth'))?defaults:home;
  fill(Hardware.configure(initial,Object.fromEntries(
    Object.keys(defaults).filter(k=>params.has(k)).map(k=>[k,params.get(k)])
  )));
  by('fio-load').onclick=()=>by('fio-files').click();
  by('fio-clear').onclick=()=>{remember();by('curve').value='';render();};
  by('fio-files').onchange=async e=>{
    const files=Array.from(e.target.files);e.target.value='';if(!files.length)return;
    try{
      if(files.length>128||files.reduce((n,f)=>n+f.size,0)>16000000)throw Error('최대 128개 파일, 합계 16 MB');
      const rows=IoProfile.parse(await Promise.all(files.map(async f=>JSON.parse(await f.text()))));
      remember();by('curve').value=JSON.stringify(rows);render();notify('fio 읽기 측정점 '+rows.length+'개를 적용했습니다.');
    }catch(error){notify(error instanceof SyntaxError?'fio JSON 형식을 확인하세요.':error.message);}
  };
  form.onsubmit = (e) => e.preventDefault();
  form.addEventListener('focusin',()=>{editKey=null;});
  form.oninput = (e) => {
    if(e.target.id==='fio-files')return;
    if (editKey!==e.target.id || e.target.tagName==='SELECT') remember();
    editKey=e.target.id;
    if(e.target.id==='drive' && e.target.value){
      ['ssdBW','lat','qd','readKB'].forEach((k,i)=>by(k).value=IoProfile.drives[e.target.value][i]);
      by('randomBW').value=0;by('curve').value='';selectedPath='';
    }
    if(e.target.id==='io-path'||e.target.id==='qd')selectedPath='';
    if(e.target.id==='io-path' && e.target.value){
      selectedPath=e.target.value;by('qd').value=IoProfile.paths[selectedPath];
    }
    if(e.target.id==='topology') loadTopology();
    else if(customForm.contains(e.target)) by('topology').value='';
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
    if(e.target.id==='precision'){
      by('peak').value=Hardware.rate(Hardware.precisionFor(by('system').value,e.target.value))??'';
    }
    if(['system','ram','offload'].includes(e.target.id)){
      const patch=Hardware.configure({},{[e.target.id]:e.target.value});
      for(const [key,value] of Object.entries(patch))by(key).value=value;
    }
    if(['system','precision'].includes(e.target.id)){
      console.debug('hardware.selected',{system:by('system').value,precision:by('precision').value,peak:by('peak').value});
      if(!by('peak').value)by('peak').focus();
    }
    render();
  };
  main.onchange = (e) => {
    if(e.target.dataset.column){
      const k=e.target.dataset.column;
      if(e.target.checked)selected.add(k);else selected.delete(k);
      by('stats-table').innerHTML=columns(cases(last));return;
    }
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
      if(view!==b.dataset.view && location.protocol.startsWith('http'))
        history.pushState(null,'',location.href);
      view = b.dataset.view;
      render();
      Workspace.showView(view);
    }
    if(b.dataset.profile || b.dataset.batch || b.dataset.model) remember();
    if (b.dataset.profile) {
      manual = false;
      [by('prompt').value, by('output').value] = Lab.profiles[b.dataset.profile];
      view = 'overview';
      render();
      window.scrollTo(0,0);
      by('readout').focus({preventScroll:true});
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
    Board.reset();selectedPath='';Object.assign(spec,initialSpec);cachedPlan=savedPlan=replay=null;
    remember();
    eventsOn=false;
    view='overview';
    fill(home);
    render();
    window.scrollTo(0,0);
  };
  by('share').onclick = async () => {
    try {
      if(planWorker){notify('탐색이 끝나면 다시 복사하세요.');return;}
      await navigator.clipboard.writeText(location.href);
      const button = by('share'),
        html = button.innerHTML;
      button.disabled = true;
      button.textContent = '복사됨';
      setTimeout(() => {
        button.innerHTML = html;
        button.disabled = !by('error').hidden;
      }, 1300);
    } catch {
      window.prompt('공유 링크', location.href);
    }
  };
  window.addEventListener?.('popstate',()=>{
    const next=new URLSearchParams(location.search).get('view');
    view=['overview','workloads','scaling','storage','compare','design','bench'].includes(next)?next:'overview';
    render();
    Workspace.showView(view);
  });
  Board.onLayout(render);
  if(location.hash.startsWith('#experiment=')){
    try{fileSet(JSON.parse(decodeURIComponent(location.hash.slice(12))));return;}
    catch{notify('비교 링크를 읽을 수 없습니다.');}
  }
  render();
})();
