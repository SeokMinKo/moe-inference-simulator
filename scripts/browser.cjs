const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const url = process.env.LAB_URL || 'http://127.0.0.1:8844/';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] });
  try {
    for (const width of [1440, 1024, 375]) {
      const page = await browser.newPage({ viewport: { width, height: 950 } });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      page.setDefaultTimeout(5000);
      await page.goto(url);
      assert.equal(await page.locator('main svg.plot').count(), 2, JSON.stringify(errors));
      const fits = async () =>
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await fits();
      assert.equal(await page.locator('#mode').count(), 1);
      assert.equal(await page.inputValue('#mode'), 'e2e');
      assert.equal(await page.inputValue('#profile'), 'LISO');
      assert.equal(await page.inputValue('#pressure'), 'total');
      assert.match(await page.innerText('main'), /4,223/);
      await page.screenshot({ path: '/tmp/overview' + width + '.png', fullPage: true });
      await page.click('[data-view="workloads"]');
      await fits();
      assert.equal(await page.locator('svg.plot').count(), 4);
      assert.match(await page.innerText('main'), /8,191/);
      await page.screenshot({ path: '/tmp/workloads' + width + '.png', fullPage: true });
      await page.click('[data-profile="SILO"]');
      assert.equal(await page.inputValue('#output'), '4096');
      await page.click('[data-view="storage"]');
      assert.equal(await page.locator('#handoff').count(), 0);
      await page.click('[data-view="scaling"]');
      await fits();
      assert.equal(await page.locator('svg.plot').count(), 2);
      assert.match(await page.innerText('main'), /Continuous batching/);
      await page.selectOption('#scaleMetric', 'tpot');
      assert.match(await page.innerText('main'), /TPOT · ms/);
      await page.click('[data-batch="4"]');
      assert.equal(await page.inputValue('#batch'), '4');
      await page.reload();
      assert.equal(await page.inputValue('#scaleMetric'), 'tpot');
      assert.equal(await page.inputValue('#profile'), 'SILO');
      assert.equal(await page.inputValue('#batch'), '4');
      await page.screenshot({ path: '/tmp/scaling' + width + '.png', fullPage: true });
      await page.click('[data-view="overview"]');
      await page.selectOption('#pressure', 'kv');
      assert.equal(await page.inputValue('#pressure'), 'kv');
      await page.selectOption('#pressure', 'weights');
      await page.screenshot({ path: '/tmp/lab' + width + '.png', fullPage: true });
      const config = async () => {
        if (width < 850) await page.click('#settings');
      };
      const done = async () => {
        if (width < 850) await page.click('#close');
      };
      await config();
      await page.selectOption('#profile', 'Custom');
      assert.equal(await page.inputValue('#profile'), 'Custom');
      await page.selectOption('#cacheMode', 'prefix');
      await page.fill('#prefixPct', '50');
      assert.match(await page.innerText('main'), /64 new/);
      await page.fill('#output', '1');
      assert.equal(await page.inputValue('#profile'), 'Custom');
      assert.doesNotMatch(await page.locator('main').innerHTML(), /NaN|Infinity/);
      await page.selectOption('#mode', 'benchmark');
      await page.selectOption('#engine', 'llama');
      assert.match(await page.innerText('main'), /40.47/);
      await page.selectOption('#mode', 'e2e');
      assert.equal(await page.inputValue('#output'), '1');
      assert.equal(await page.inputValue('#batch'), '4');
      await page.selectOption('#mode', 'benchmark');
      assert.equal(await page.inputValue('#engine'), 'llama');
      await page.fill('#memory', '');
      assert.ok(await page.isVisible('#error'));
      await page.fill('#memory', '16');
      await done();
      assert.match(await page.innerText('main'), /Offload-required/);
      await page.click('[data-view="storage"]');
      await fits();
      assert.match(await page.innerText('main'), /PLE/);
      await page.click('[data-view="bench"]');
      assert.match(await page.innerText('main'), /1.77/);
      await fits();
      const download = page.waitForEvent('download');
      await page.click('#plan');
      const file = await download;
      assert.equal(
        require('node:fs')
          .readFileSync(await file.path(), 'utf8')
          .trim()
          .split(/\r?\n/).length,
        641,
      );
      await page.click('#reset');
      await page.click('[data-view="overview"]');
      await page.click('[data-model="ink"]');
      assert.equal(await page.inputValue('#model'), 'ink');
      await page.reload();
      assert.equal(await page.inputValue('#model'), 'ink');
      await page.goto(url + '?engine=gufo&prompt=2048&depth=8192&output=128');
      assert.equal(await page.inputValue('#mode'), 'benchmark');
      assert.match(await page.innerText('main'), /59.57/);
      await page.click('[data-view="storage"]');
      await page.click('#handoff');
      await page.waitForSelector('#layers', { state: 'attached' });
      assert.equal(await page.inputValue('#layers'), '40');
      assert.equal(await page.inputValue('#experts'), '256');
      assert.equal(await page.inputValue('#context'), '8192');
      const result = await page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const worker = new Worker('simulation-worker.js');
            worker.onerror = (e) => reject(Error(e.message));
            worker.onmessage = (e) => {
              worker.terminate();
              resolve(e.data);
            };
            worker.postMessage({ config: readColibri() });
          }),
      );
      assert.ok(!result.error, result.error);
      assert.equal(result.config.layers, 40);
      await page.goto(url + 'serving/index.html?layers=16');
      assert.equal(await page.inputValue('#layers'), '75');
      await page.goto(url + 'batch.html');
      assert.equal(await page.innerText('#lab-tps'), '18.26');
      assert.deepEqual(errors, []);
      console.log('OK', width);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
