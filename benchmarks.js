'use strict';
const Bench = (() => {
  const lab = typeof module === 'undefined' ? Lab : require('./diagnosis.js');
  const snapshot = sha => 'https://github.com/gufo-org/gufo/blob/'+sha+'/docs/internal/models/qwen4-35b-a3b/BENCHMARKS.md';
  const source = snapshot('112e3e87e620f0131d31c6538cbf8b550e067e46');
  const httpSource = snapshot('b2825c1c0bfa3d2424f0560aa952eeb1f6abb229');
  // Strix Halo 128 GB, ROCm 10.1, December 4–7 2026. No speculative generation.
  // Pair order [pp2048, tg128] in tokens/s. Keep evaluation labels out of predict().
  const profiles = [
    { engine: 'gufo', bits: 4, start: [3638, 60.3], end: [3302, 57.5] },
    { engine: 'llama', bits: 4, start: [1282, 42.5], end: [752, 35.4] },
    { engine: 'gufo', bits: 8, start: [2806, 34.7], end: [2689, 33.9] },
    { engine: 'llama', bits: 8, start: [1135, 27.4], end: [705, 24.3] },
  ];
  const heldOut = { gufo4: [3510, 57.8], llama4: [1119, 40], gufo8: [2816, 34], llama8: [1013, 26.4] };
  // Dec 24: gufo serve 33cb475f on cached prefixes. No depth-zero observation.
  const httpProfiles = [
    { engine:'gufo-http', bits:4, minDepth:4096, start:[3471.40,63.11], end:[3475.47,64.01] },
    { engine:'gufo-http', bits:8, minDepth:4096, start:[3291.55,49.04], end:[3278.43,49.51] },
  ];
  const engines = { gufo: 'Gufo', 'gufo-http':'Gufo HTTP', llama: 'llama.cpp', raw: 'Roofline only' };
  const phases = ['prefill', 'decode'];
  function predict(v, trace = true) {
    const result = lab.diagnose(v, trace);
    const candidates = v.engine === 'gufo-http' ? httpProfiles : profiles;
    const profile = candidates.find((p) => p.engine === v.engine && p.bits === v.bits);
    const minDepth = profile?.minDepth ?? 0;
    const supported =
      v.mode === 'benchmark' &&
      profile &&
      v.depth >= minDepth && v.depth <= 32768 &&
      result.total <= v.memory &&
      ['model', 'system', 'precision', 'ram', 'offload', 'bwEff', 'computeEff', 'memory', 'peak', 'bw', 'batch', 'kvFormat', 'workspace'].every(
        (key) => v[key] === lab.defaults[key] || (key === 'ram' && v.ram === 'ram-halo'),
      );
    phases.forEach((name, i) => {
      const p = result[name];
      p.raw = p.tps;
      p.calibrated = false;
      if (!supported || (i === 0 ? v.prompt !== 2048 : v.output !== 128)) return;
      // Linear in time per token, not throughput. Reject rates above the physical ceiling.
      const f = (v.depth-minDepth) / (32768-minDepth);
      const rate = 1 / ((1 - f) / profile.start[i] + f / profile.end[i]);
      if (rate > p.raw) return;
      p.rawSeconds = p.seconds;
      p.tps = rate;
      p.seconds = p.tokens / rate;
      p.tops = (p.work * rate) / (1000 * p.tokens);
      p.hComp = 1 - p.tops / v.peak;
      p.calibrated = true;
    });
    return result;
  }
  function report() {
    return profiles.flatMap(({ engine, bits }) => {
      const depth = 8192;
      const result = predict({ ...lab.defaults, depth, engine, bits });
      return phases.map((phase, i) => {
        const actual = heldOut[engine + bits][i];
        const { raw, tps, calibrated } = result[phase];
        if (!calibrated) throw Error('Calibration unavailable for ' + engine + ' Q' + bits + ' ' + phase);
        return {
          engine,
          bits,
          phase,
          depth,
          actual,
          raw,
          rawError: (100 * Math.abs(raw - actual)) / actual,
          tps,
          error: (100 * Math.abs(tps - actual)) / actual,
        };
      });
    });
  }
  const mape = (rows, key='error') => rows.reduce((sum, row) => sum + row[key], 0) / rows.length;
  function httpReport() {
    const observations = [
      [4,8192,3537.14,63.58], [4,12288,3524.71,63.99], [4,16384,3490.82,64.64],
      [8,8192,3262.11,49.96], [8,12288,3283.60,49.10], [8,16384,3206.68,49.88],
    ];
    return observations.flatMap(([bits,depth,...measured])=>{
      const inputs={...lab.defaults,bits,depth};
      const bench=predict(inputs,false), http=predict({...inputs,engine:'gufo-http'},false);
      return phases.map((phase,i)=>{
        if(!bench[phase].calibrated || !http[phase].calibrated) throw Error('HTTP calibration unavailable');
        const actual=measured[i], old=bench[phase].tps, tps=http[phase].tps;
        return {bits,depth,phase,actual,old,tps,error:100*Math.abs(tps/actual-1),oldError:100*Math.abs(old/actual-1)};
      });
    });
  }
  function planCSV() {
    const rows = [
      [
        'model',
        'workload',
        'input_tokens',
        'output_tokens',
        'batch',
        'engine',
        'quant',
        'cache',
        'repeat',
        'device',
        'engine_version',
        'backend',
        'power_mode',
        'model_hash',
        'kv_format',
        'speculative',
        'token_budget',
        'measured_ttft_ms',
        'measured_tpot_ms',
        'measured_output_tok_s',
        'measured_ssd_gb',
        'status',
      ],
    ];
    for (const workload of ['SISO', 'SILO', 'LISO', 'LILO']) {
      for (const batch of [1, 2, 4, 8]) {
        for (const { engine, bits } of profiles) {
          for (const cache of ['warm', 'cold']) {
            for (let repeat = 1; repeat <= 5; repeat++) {
              rows.push([
                lab.models.qwen.name,
                workload,
                ...lab.profiles[workload],
                batch,
                engines[engine],
                'UD-Q' + bits + '_K_XL',
                cache,
                repeat,
                '',
                '',
                '',
                '',
                '',
                'FP16',
                'off',
                8192,
                '',
                '',
                '',
                '',
                'planned',
              ]);
            }
          }
        }
      }
    }
    return rows.map((row) => row.join(',')).join('\r\n') + '\r\n';
  }
  return { source, profiles, engines, predict, report, mape, planCSV, httpSource, httpReport };
})();
if (typeof module !== 'undefined') module.exports = Bench;
