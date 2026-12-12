const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
test('Batch lab and versioned Serving simulator share one distribution', () => {
  assert.ok(fs.existsSync('batch.html') && fs.existsSync('serving/index.html'));
  assert.match(fs.readFileSync('batch.html', 'utf8'), /lab-batch/);
  const { StorageResource } = require('../serving/core.js');
  const device = new StorageResource({ qd: 4, lat: 100, ssdBW: 2 });
  assert.equal(device.reserveGB(1, 0, 'read', 5).service, 500.2);
});
