const test = require('node:test');
const assert = require('node:assert/strict');
const { defaults } = require('../diagnosis.js');
const { predict, report } = require('../benchmarks.js');
test('8K is excluded from calibration, engines and bit widths remain separate', () => {
  const r = predict(defaults);
  assert.ok(Math.abs(r.decode.tps - 1 / (0.75 / 60.3 + 0.25 / 57.5)) < 1e-10);
  assert.ok(r.decode.tps !== 57.8);
  assert.equal(predict({ ...defaults, engine: 'llama', depth: 0, bits: 8 }).decode.tps, 27.4);
  const rows = report();
  assert.equal(rows.length, 8);
  assert.ok(rows.every((row) => row.depth === 8192 && row.error >= 0 && row.error < 5));
  assert.equal(rows.find((x) => x.engine === 'llama' && x.bits === 4 && x.phase === 'prefill').actual, 1119);
  for (const opt of [
    { system: 'spark' },
    { peak: 55 },
    { memory: 32 },
    { bw: 128 },
    { model: 'ink' },
    { kvFormat: 'int8' },
    { batch: 2 },
    { depth: 32769 },
    { engine: 'raw' },
    { bits: 16 },
  ]) {
    const changed = predict({ ...defaults, ...opt });
    assert.ok(!changed.decode.calibrated && !changed.prefill.calibrated);
  }
  assert.ok(!predict({ ...defaults, output: 512 }).decode.calibrated);
  assert.ok(!predict({ ...defaults, prompt: 512 }).prefill.calibrated);
});
