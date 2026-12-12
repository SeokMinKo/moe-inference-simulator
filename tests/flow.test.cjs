const assert = require('node:assert/strict');
const test = require('node:test');
const Lab = require('../diagnosis');
const Bench = require('../benchmarks');
const cfg = (o = {}) => ({ ...Lab.defaults, mode: 'e2e', prompt: 4096, depth: 0, ...o });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8 * Math.max(1, Math.abs(b)), a + ' != ' + b);
test('L1 preserves the original four cases and expands LISO up to 256K', () => {
  assert.deepEqual(Object.keys(Lab.profiles).slice(0, 4), ['SISO', 'SILO', 'LISO', 'LILO']);
  for (const k of [4, 8, 128, 256]) {
    const profile = k === 4 ? 'LISO' : 'LISO ' + k + 'K';
    const prompt = k * 1024,
      v = cfg({ prompt }),
      r = Bench.predict(v);
    assert.equal(Lab.profileFor(v), profile);
    assert.deepEqual(Lab.profiles[profile], [prompt, 128]);
    assert.equal(r.length, prompt + 127);
    assert.equal(r.prefill.chunks, Math.ceil(k / 8));
    assert.equal(r.decode.calibrated, false);
  }
  assert.equal(Bench.planCSV().trim().split('\n').length, 641);
});
test('L2 records decode gaps in ms with the first token excluded, including the KV index boundary', () => {
  const v = cfg({ prompt: 128, output: 5, batch: 2 });
  const r = Lab.diagnose(v);
  const { samples, mean, p50, p95, p99, max } = r.itl;
  assert.equal(samples.length, 4);
  const weight = r.trunk + (r.bank * 16) / 256 + (2 * 2048 * 2) / 1e9;
  // 128 existing tokens, 2-byte KV plus 32 previous index blocks and one write.
  close(samples[0], (1000 * (weight + (2 * (129 * 20480 + 33 * 2560)) / 1e9)) / 256);
  close(p50, [...samples].sort((a, b) => a - b)[1]);
  close(p95, max);
  close(p99, max);
  close(mean, r.decode.seconds * 1000);
  close(mean, 2000 / r.decode.tps);
  close(samples.reduce((a, b) => a + b, 0) / 1000, r.elapsed - r.ttft);
  assert.deepEqual(Lab.diagnose({ ...v, cacheMode: 'cold' }).itl, r.itl);
  for (const o of [{ output: 1 }, { mode: 'benchmark' }, { memory: 1 }])
    assert.equal(Lab.diagnose({ ...v, ...o }).itl, null);
});
test('L2 continuous ITL has one observation per gap per request, including mixed iterations', () => {
  const v = cfg({ prompt: 513, clients: 5, batch: 2, budget: 256, output: 12 });
  const a = Lab.schedule(v);
  assert.equal(a.itl.count, 55);
  close(a.itl.mean, a.meanTPOT * 1000);
  assert.ok(a.itl.max > a.itl.p50 && a.mixedSteps > 0);
  const one = Lab.schedule({ ...v, clients: 1, batch: 1 });
  const fixed = Lab.diagnose({ ...v, batch: 1 });
  close(one.itl.p95, fixed.itl.p95);
  assert.equal(Lab.schedule({ ...v, output: 1 }).itl, null);
});
test('L3 service ratios are bounded, cold reads count once, bottlenecks follow real paths', () => {
  for (const o of [
    {},
    { memory: 16 },
    { cacheMode: 'cold' },
    { mode: 'benchmark' },
    { memory: 32, batch: 4, prompt: 262144 },
  ]) {
    const v = cfg(o),
      r = Bench.predict(v);
    for (const phase of ['prefill', 'decode']) {
      const f = Lab.flow(v, r, phase),
        p = r[phase],
        load = phase === 'prefill' ? r.startupSec : 0;
      assert.ok(f);
      close(f.seconds, p.tokens / p.tps + load);
      close(f.ssd.share, (p.ioMs / 1000 + load) / f.seconds);
      close(f.dram.share, p.traffic / v.bw / f.seconds);
      close(f.compute.share, p.work / (1000 * v.peak) / f.seconds);
      close(f.ssd.gb, p.ioGB + (phase === 'prefill' ? r.startupGB : 0));
      for (const key of ['ssd', 'dram', 'compute']) assert.ok(f[key].share >= 0 && f[key].share <= 1 + 1e-9);
    }
  }
  const flow = (o, k = 'decode') => Lab.flow(cfg(o), Bench.predict(cfg(o)), k);
  assert.equal(flow({}).dominant, 'dram');
  assert.equal(flow({}).ssd.level, 'idle');
  assert.equal(flow({}, 'prefill').dominant, 'compute');
  assert.equal(flow({ memory: 16 }).dominant, 'ssd');
  assert.equal(flow({ memory: 1 }), null);
  assert.equal(flow({ memory: 24, batch: 4, prompt: 262144 }), null);
  assert.equal(flow({ output: 1 }), null);
  assert.equal(flow({ cacheMode: 'cold' }).ssd.gb, 0);
  assert.equal(flow({ cacheMode: 'cold' }, 'prefill').ssd.level, 'high');
});
test('L4 board transfer labels partition DRAM and storage traffic in each phase', () => {
  for (const model of Object.keys(Lab.models)) {
    for (const [system, device] of Object.entries(Lab.systems)) {
      for (const cacheMode of ['cold', 'warm', 'prefix', 'turn']) {
        for (const prompt of [128, 4096, 8192, 131072, 262144]) {
          for (const batch of [1, 4]) {
            const v = cfg({ ...device, system, model, cacheMode, prompt, batch });
            const r = Bench.predict(v);
            for (const p of [r.prefill, r.decode]) {
              assert.ok(p.kvReadGB >= 0 && p.kvWriteGB >= 0 && p.weightGB >= 0);
              close(p.kvReadGB + p.kvWriteGB, p.kvGB);
              close(p.weightGB + p.kvGB, p.traffic);
              close(p.events.reduce((sum, event) => sum + event.gb, 0), p.ioGB);
            }
          }
        }
      }
    }
  }
  const first = Bench.predict(cfg({ prompt: 128, output: 1 }));
  assert.equal(first.prefill.kvReadGB, 0);
  assert.ok(first.prefill.kvWriteGB > 0);
  assert.equal(first.decode.kvReadGB + first.decode.kvWriteGB + first.decode.weightGB, 0);
});
