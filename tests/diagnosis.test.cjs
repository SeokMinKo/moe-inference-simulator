const test = require('node:test');
const assert = require('node:assert/strict');
const { diagnose, locate, defaults } = require('../diagnosis.js');
test('Eq. 3–6: 60 TOPS / 256 GB/s, ridge belongs to high-fit, exactly full fits', () => {
  assert.deepEqual(locate(60, 256, 117.1875, 15, 64, 128), {
    fit: 0.5,
    pressure: 0.5,
    hMem: 0.5,
    hComp: 0.75,
    region: 'Bandwidth-bound',
  });
  assert.equal(locate(60, 256, 234.375, 60, 128, 128).region, 'Good match');
  assert.equal(locate(60, 256, 240, 40, 129, 128).region, 'Memory-limited');
  assert.equal(locate(60, 256, 1, 0, 129, 128).region, 'Offload-required');
});
const run = (v = {}) => diagnose({ ...defaults, ...v });
test('Q4 artifact, phase roofs, capacity and SSD sensitivity under one configuration', () => {
  const r = run();
  assert.equal(r.weights, 36.2);
  assert.equal(r.decode.union, 8);
  assert.equal(r.prefill.union, 256);
  assert.ok(r.decode.oi < r.prefill.oi);
  for (const p of [r.prefill, r.decode]) {
    assert.ok(p.tops <= p.ceiling + 1e-9);
    assert.equal(p.ioGB, 0);
  }
  assert.equal(run({ batch: 2 }).kv, 2 * r.kv);
  const slow = run({ memory: 24, ssdBW: 1 }),
    fast = run({ memory: 24, ssdBW: 4 });
  assert.ok(slow.decode.ioGB > 0 && slow.decode.tps < fast.decode.tps);
  assert.equal(slow.decode.ioGB, fast.decode.ioGB);
  assert.equal(run({ memory: 1 }).decode.tps, null);
  assert.equal(run({ bits: 8 }).weights, 62.3);
  assert.ok(run({ kvFormat: 'int8' }).kv < r.kv);
  assert.equal(run({ model: 'glm' }).weights, 375);
  assert.ok(run({ model: 'glm', memory: 512 }).decode.work > 80);
  for (const v of [
    { batch: 0 },
    { batch: 1.5 },
    { model: 'constructor' },
    { bw: NaN },
    { depth: -1 },
    { kvFormat: 'bad' },
    { bits: 3 },
  ])
    assert.throws(() => run(v));
});
test('M4 shared-KV main + compressed index, and Qwen PLE random reads', () => {
  const m = run({ model: 'm4', memory: 2048, prompt: 4, output: 4, depth: 0 });
  assert.equal(m.m.layers, 64);
  assert.equal(m.weights, 1370);
  assert.ok(Math.abs(m.kv * 1e9 - 68 * (4 * 256 + 128) * 2) < 1e-8);
  const p = run({ memory: 16 });
  assert.equal(p.tableMiss, 1);
  assert.equal(p.decode.events.find((e) => e.kind === 'ple-read').gb, (16 * 4096) / 1e9);
});
test('All presets keep allocation and rate bounds, no transfer cost after full residency', () => {
  for (const model of Object.keys(require('../diagnosis.js').models))
    for (const bits of [4, 8, 16])
      for (const memory of [1, 16, 128, 512, 4096])
        for (const batch of [1, 64]) {
          const r = run({ model, bits, memory, batch });
          assert.ok(Math.abs(r.bank + r.trunk + r.table - r.weights) < 1e-8);
          if (r.feasible)
            assert.ok(r.cache + r.kv + r.trunk + 2 + r.table * (1 - r.tableMiss) <= memory + 1e-8);
          for (const p of [r.prefill, r.decode]) {
            assert.equal(p.tps === null, !r.feasible);
            assert.ok(Number.isFinite(p.oi) && p.oi > 0 && p.tops <= p.ceiling + 1e-10);
            if (r.total <= memory) assert.equal(p.ioGB, 0);
          }
        }
});
