const { report, mape, source } = require('../benchmarks.js');
const rows = report();
console.log(source);
console.table(rows);
for (const phase of ['prefill', 'decode', 'all']) {
  const group = rows.filter((r) => phase === 'all' || phase === r.phase);
  console.log(phase, group.length, 'depth 8192, MAPE (%)', mape(group).toFixed(4));
}
if (mape(rows) > 5) process.exitCode = 1;
