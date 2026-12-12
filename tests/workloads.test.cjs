const assert = require('node:assert/strict');
const test = require('node:test');
const Lab = require('../diagnosis.js');
const Bench = require('../benchmarks.js');
const run = (overrides = {}) =>
  Bench.predict({ ...Lab.defaults, mode: 'e2e', depth: 0, cacheMode: 'warm', budget: 8192, ...overrides });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8 * Math.max(1, Math.abs(b)), a + ' != ' + b);
test('W1 Connected request grows KV through prefill and output minus one, preserving separate PP/TG benchmarks', () => {
  const s = run({ prompt: 128 }),
    l = run({ prompt: 4096 });
  assert.equal(s.length, 255);
  assert.equal(l.length, 4223);
  close(s.kv, 0.0683008);
  close(l.kv, 0.15210496);
  assert.ok(s.decode.tps > l.decode.tps);
  assert.equal(run({ prompt: 4096, output: 4096 }).length, 8191);
  assert.equal(run({ prompt: 128, output: 4096 }).length, 4223);
  assert.equal(run().decode.calibrated, false);
  assert.equal(Bench.predict(Lab.defaults).decode.calibrated, true);
  assert.equal(run({ output: 1 }).decode.tps, null);
  assert.equal(run({ output: 1 }).ttft, run({ output: 1 }).elapsed);
  assert.throws(() => run({ prompt: 1000000, output: 65536 }), /컨텍스트/);
});
test('W2 cold load, prefix reuse and multi-turn preserve distinct token and byte populations', () => {
  const warm = run({ prompt: 4096, output: 4096 }),
    cold = run({ prompt: 4096, output: 4096, cacheMode: 'cold' });
  close(cold.startupGB, 36.2);
  close(cold.ttft - warm.ttft, 36.2 / 5 + 80e-6);
  close(warm.elapsed, warm.ttft + 4095 * warm.decode.seconds);
  close(warm.endTPS, 4096 / warm.elapsed);
  const prefix = run({ prompt: 4096, output: 4096, cacheMode: 'prefix', prefixPct: 75 });
  const turn = run({ prompt: 1024, output: 4096, cacheMode: 'turn', depth: 3072 });
  assert.equal(prefix.fresh, 1024);
  assert.equal(prefix.start, 3072);
  close(prefix.kv, warm.kv);
  close(prefix.elapsed, turn.elapsed);
  close(prefix.decode.tps, warm.decode.tps);
  assert.ok(prefix.ttft < warm.ttft);
  const low = run({ batch: 8, output: 4096, memory: 16, cacheMode: 'cold' });
  close(low.ssdGB, low.startupGB + low.prefill.ioGB + 4095 * low.decode.ioGB);
  assert.ok(low.ssdGB / low.elapsed <= 5);
  assert.equal(run({ memory: 1 }).endTPS, null);
});
test('W3 token budget limits prefill reuse, decode cost stays independent of tiling', () => {
  const small = run({ prompt: 4096, budget: 512, batch: 2 });
  const large = run({ prompt: 4096, budget: 8192, batch: 2 });
  assert.equal(small.prefill.chunks, 16);
  assert.equal(small.prefill.tokens, 8192);
  assert.ok(small.prefill.traffic > large.prefill.traffic);
  close(small.decode.tps, large.decode.tps);
  assert.equal(small.decode.union, 16);
});
test('W3 continuous scheduler keeps TTFT inclusive of queue, respects token and slot budgets', () => {
  const scenario = {
    ...Lab.defaults,
    mode: 'e2e',
    depth: 0,
    cacheMode: 'cold',
    clients: 1,
    batch: 1,
    budget: 256,
    prompt: 513,
    output: 12,
  };
  assert.equal(typeof Lab.schedule, 'function');
  const single = Lab.schedule(scenario);
  const paired = run(scenario);
  close(single.elapsed, paired.elapsed);
  close(single.meanTTFT, paired.ttft);
  close(single.ssdGB, paired.ssdGB);
  const multi = Lab.schedule({ ...scenario, clients: 5, batch: 2 });
  assert.equal(multi.completed, 5);
  assert.equal(multi.prefilled, 513 * 5);
  assert.equal(multi.generated, 12 * 5);
  assert.equal(multi.peakActive, 2);
  assert.ok(multi.peakTokens <= 256 && multi.mixedSteps > 0);
  assert.ok(multi.lastTTFT > multi.meanTTFT && multi.maxQueue > 0);
  close(multi.tps, 60 / multi.elapsed);
  assert.equal(Lab.schedule({ ...scenario, memory: 1 }).tps, null);
  assert.equal(Lab.schedule({ ...scenario, output: 1 }).meanTPOT, null);
  assert.throws(() => Lab.schedule({ ...scenario, mode: 'benchmark' }));
});

test('W3 fixed sweep uses per-device landmarks plus the active batch and gaps', () => {
  const v = {
    ...Lab.defaults,
    mode: 'e2e',
    system: 'edge',
    memory: 16,
    prompt: 4096,
    output: 128,
    depth: 0,
    batch: 3,
  };
  const rows = Lab.sweep(v);
  assert.deepEqual(
    rows.map((x) => x.batch),
    [1, 2, 3, 4],
  );
  for (const x of rows) {
    close(x.perRequest * x.batch, x.tps);
    close(x.perRequest * x.tpot, 1000);
    assert.ok(x.ssdBW > 0 && x.ssdBW <= v.ssdBW);
  }
  assert.ok(
    Lab.sweep({ ...v, memory: 1 }).every((x) => x.tps === null && x.tpot === null && x.ssdBW === null),
  );
  assert.ok(Lab.sweep({ ...v, output: 1 }).every((x) => x.tps === null));
  for (const [system, max] of Object.entries({ halo: 16, spark: 32, large: 64 }))
    assert.equal(Lab.sweep({ ...v, system }).at(-1).batch, max);
});
test('W3 synchronized arrivals, no idle steps, maximum loaded batch and guard', () => {
  const v = {
    ...Lab.defaults,
    mode: 'e2e',
    cacheMode: 'warm',
    clients: 128,
    batch: 64,
    budget: 64,
    prompt: 1,
    output: 2,
  };
  const r = Lab.schedule(v);
  assert.equal(r.iterations, 4);
  assert.equal(r.peakTokens, 64);
  assert.equal(r.completed, 128);
  close(r.elapsed, 2 * run(v).elapsed);
  assert.equal(Lab.schedule({ ...v, output: 65536 }).tps, null);
});
test('W5 E2E measurement plan contains 640 unique cases, without fabricated observations', () => {
  const [headers, ...rows] = Bench.planCSV()
    .trim()
    .split(/\r?\n/)
    .map((s) => s.split(','));
  assert.equal(rows.length, 640);
  assert.equal(new Set(rows.map((r) => r.join(','))).size, 640);
  for (const row of rows) {
    assert.equal(row.length, headers.length);
    const obj = Object.fromEntries(headers.map((h, i) => [h, row[i]]));
    assert.equal(obj.measured_ttft_ms, '');
    assert.equal(obj.measured_tpot_ms, '');
    assert.deepEqual(Lab.profiles[obj.workload], [Number(obj.input_tokens), Number(obj.output_tokens)]);
    assert.ok(['warm', 'cold'].includes(obj.cache));
    assert.ok(['1', '2', '4', '8'].includes(obj.batch));
    assert.ok(['Gufo', 'llama.cpp'].includes(obj.engine));
  }
});
