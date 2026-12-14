const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const screenshots = require('node:os').tmpdir();
const url = process.env.LAB_URL || 'http://127.0.0.1:8844/';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] });
  try {
    for (const width of [1440, 1024, 375]) {
      const page = await browser.newPage({ viewport: { width, height: 950 } });
      const errors = [];
      page.on('response', response => {
        if (response.status() === 404) errors.push('404 ' + response.url());
      });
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
      const board = page.locator('#system-flow');
      const nodes = board.locator('svg [data-hardware]');
      const order = await nodes.evaluateAll((items) => items.map((el) => el.dataset.hardware));
      assert.deepEqual(order, ['compute', 'dram', 'storage']);
      const bounds = await nodes.evaluateAll((items) => items.map((el) => {
        const { top, bottom, left, right } = el.getBoundingClientRect();
        return { top, bottom, left, right };
      }));
      // The sidebar also makes the 1024px view use the vertical layout.
      const [start, end] = width === 1440 ? ['left', 'right'] : ['top', 'bottom'];
      assert.ok(bounds[0][end] < bounds[1][start] && bounds[1][end] < bounds[2][start]);
      assert.deepEqual(await board.locator('[data-part]').evaluateAll((els) => els.map((e) => e.dataset.part)),
        ['compute', 'dram', 'ssd']);
      assert.equal(await board.locator('.sw-sequence > div').count(), 5);
      const packets = (name) => board.locator('[data-line="' + name + '"] .packet');
      assert.equal(await page.locator('#system-flow [data-part="dram"]').getAttribute('data-level'), 'high');
      assert.equal(await packets('ssd').count(), 0);
      assert.ok(await packets('kv').count());
      await page.click('[data-phase="prefill"]');
      assert.equal(await page.locator('[data-part="compute"]').getAttribute('data-level'), 'high');
      assert.equal(await packets('kv').count(), 0);
      await page.click('#motion');
      assert.equal(await page.locator('#motion').getAttribute('aria-pressed'), 'true');
      assert.equal(await packets('weight').first().evaluate((el) => getComputedStyle(el).animationPlayState), 'paused');
      await page.click('#motion');
      await page.click('[data-phase="decode"]');
      await page.focus('#itl-cursor');
      await page.keyboard.press('End');
      assert.match(await page.innerText('#itl-readout'), /128/);
      const trace = page.waitForEvent('download');
      await page.click('#itl-download');
      const traceRows = require('node:fs')
        .readFileSync(await (await trace).path(), 'utf8')
        .trim()
        .split(/\r?\n/);
      assert.equal(traceRows.length, 128);
      assert.equal(traceRows[1].split(',')[0], '2');
      await page.click('[data-view="workloads"]');
      await page.click('[data-group="liso"]');
      await fits();
      assert.equal(await page.locator('svg.plot').count(), 4);
      assert.match(await page.innerText('main'), /262,271/);
      await page.click('[data-profile="LISO 256K"]');
      await page.reload();
      assert.equal(await page.inputValue('#profile'), 'LISO 256K');
      assert.equal(await page.inputValue('#prompt'), '262144');
      await page.click('#zoom');
      assert.equal(await page.locator('#zoom').getAttribute('aria-pressed'), 'true');
      await page.locator('#system-flow summary').click();
      assert.match(await board.locator('details').innerText(), /DRAM 전송.*저장장치 읽기/);
      await board.locator('[data-trace="kv"]').click();
      assert.match(await board.locator('[data-explain]:visible').innerText(), /KV와 인덱스/);
      await page.goto(url + '?system=edge&mode=e2e&prompt=262144');
      assert.equal(await page.inputValue('#memory'), '16');
      assert.equal(await page.inputValue('#bw'), '85');
      assert.equal(await page.locator('[data-part="ssd"]').getAttribute('data-level'), 'high');
      for (const line of ['ssd', 'weight', 'kv', 'write']) assert.ok(await packets(line).count(), line);
      await board.locator('[data-trace="ssd"]').click();
      assert.equal(await board.getAttribute('data-pick'), 'ssd');
      assert.match(await board.locator('[data-explain]:visible').innerText(), /DMA/);
      await page.click('#expand-board');
      assert.equal(await board.locator('#expand-board').getAttribute('aria-pressed'), 'true');
      await page.keyboard.press('Escape');
      assert.equal(await board.locator('#expand-board').getAttribute('aria-pressed'), 'false');
      await board.locator('[data-trace="all"]').click();
      assert.equal(await board.getAttribute('data-pick'), 'all');
      await page.goto(url + '?mode=e2e&prompt=8192&output=128');
      assert.equal(await page.inputValue('#profile'), 'LISO 8K');
      await page.click('[data-view="workloads"]');
      assert.equal(await page.locator('[data-group="liso"]').getAttribute('aria-pressed'), 'true');
      await page.click('[data-group="paper"]');
      assert.equal(await page.locator('[data-profile="LISO"]').count(), 1);
      await fits();
      await page.goto(url + '?mode=e2e&prompt=131072&memory=16');
      assert.equal(await page.locator('[data-part="ssd"]').getAttribute('data-level'), 'high');
      assert.ok(await packets('ssd').count());
      await page.goto(url + '?mode=e2e&prompt=131072&memory=26');
      assert.equal(await page.locator('[data-part="dram"]').getAttribute('data-level'), 'medium');
      await page.goto(url + '?mode=e2e&prompt=262144&memory=24&batch=4');
      assert.equal(await page.locator('#itl-cursor, #system-flow .floorplan').count(), 0);
      assert.ok(await page.locator('#motion').isDisabled());
      await page.goto(url);
      await page.screenshot({ path: screenshots + '/overview' + width + '.png', fullPage: true });
      await page.click('[data-view="workloads"]');
      await fits();
      assert.equal(await page.locator('svg.plot').count(), 4);
      assert.match(await page.innerText('main'), /8,191/);
      await page.screenshot({ path: screenshots + '/workloads' + width + '.png', fullPage: true });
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
      await page.screenshot({ path: screenshots + '/scaling' + width + '.png', fullPage: true });
      await page.click('[data-view="overview"]');
      await page.selectOption('#pressure', 'kv');
      assert.equal(await page.inputValue('#pressure'), 'kv');
      await page.selectOption('#pressure', 'weights');
      await page.screenshot({ path: screenshots + '/lab' + width + '.png', fullPage: true });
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
      assert.equal(await page.locator('#itl-cursor').count(), 0);
      assert.equal(await page.locator('[data-phase="decode"]').isDisabled(), true);
      assert.equal(await page.inputValue('#profile'), 'Custom');
      assert.doesNotMatch(await page.locator('main').innerHTML(), /NaN|Infinity/);
      await page.selectOption('#mode', 'benchmark');
      await page.selectOption('#engine', 'llama');
      assert.match(await page.innerText('#system-flow'), /llama.cpp/);
      assert.equal(await page.locator('#itl-cursor').count(), 0);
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
      assert.match(await page.innerText('#readout'), /오프로딩/);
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
      // The static input holds 75 until tests-init.js imports the Qwen4 scenario.
      await page.waitForSelector('#lb-output .lb-metrics');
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
      // Exercise both the common Lab worker and the separately imported Colibri fields.
      for (const [search,expected] of [
        ['system=halo&offload=hbf3',{ssdBW:'3072',arch:'unified'}],
        ['system=rtx5090&ssdBW=10&randomBW=1',{arch:'discrete',vram:'32',ssdBW:'1',hardwarePreset:'nvidia-rtx-5090-32'}]
      ]) {
        await page.goto(url+'?mode=e2e&view=storage&output=9&'+search);
        await page.click('#handoff');
        await page.waitForSelector('#lb-output .lb-metrics');
        assert.equal(await page.getAttribute('#lb-ssdBW','max'),'3072');
        await page.click('#lb-alt');
        assert.equal(await page.getAttribute('#lb-alt','aria-expanded'),'true');
        for (const [id,value] of Object.entries(expected)) assert.equal(await page.inputValue('#'+id),value);
        if (expected.arch==='discrete') assert.notEqual(await page.inputValue('#dramBW'),'1792');
      }
      await page.goto(url + 'serving/index.html?layers=16');
      assert.equal(await page.inputValue('#layers'), '75');
      // The initial result card used to intercept clicks on all four menu actions.
      await page.click('.toolbarOverflow > summary');
      for (const id of ['test', 'exportScenario', 'importScenario', 'setBaseline']) {
        await page.locator('#' + id).click({ trial: true });
      }
      await page.click('#test', { timeout: 20000 });
      await page.waitForSelector('#integrityResults[open]', { timeout: 20000 });
      assert.match(await page.innerText('#integritySummary'), /22\/22/);
      assert.equal(await page.getAttribute('#expertModeToggle', 'aria-pressed'), 'false');
      assert.ok(await page.isVisible('#tests'));
      assert.equal(await page.locator('.toolbarOverflow[open]').count(), 0);
      await fits();
      await page.goto(url + '?mode=e2e&system=edge');
      await page.click('#pin');
      await page.goto(url + '?mode=e2e&system=edge&memory=24&batch=8&view=compare');
      assert.match(await page.innerText('#readout'), /3.67[\s\S]*29.35[\s\S]*22.08/);
      assert.match(await page.innerText('main'), /memory 16 → 24/);
      await fits();
      await page.click('[data-load="0"]');
      assert.equal(await page.inputValue('#memory'), '16');
      await page.click('nav [data-view="design"]');
      await page.getByRole('button', { name: '조합 찾기' }).click();
      await page.waitForSelector('#results [data-result]');
      assert.match(await page.innerText('#results'), /11 \/ 150/);
      await fits();
      await page.getByRole('button', { name: '추천 조합 적용' }).click();
      assert.equal(await page.inputValue('#memory'), '24');
      assert.equal(await page.inputValue('#ssdBW'), '4');
      // Retain the causal checks across the desktop, tablet and mobile layouts.
      await page.goto(url + '?mode=e2e&system=edge&memory=24&ssdBW=4&overlap=80&view=scaling');
      assert.match(await page.innerText('#readout'), /DRAM 89.2%/);
      assert.match(await page.innerText('main'), /23[.]82\s+23[.]82\s+DRAM/);
      await page.goto(url + '?mode=e2e&system=edge&view=storage');
      assert.match(await page.innerText('main'), /Colibri 용량 부족 예상/);
      await page.click('#handoff');
      await page.waitForSelector('#lb-fit');
      assert.match(await page.innerText('#lb-status'), /용량 부족/);
      await fits();
      await page.goto(url + '?mode=e2e&system=edge&model=custom&view=storage');
      assert.match(await page.innerText('main'), /122[.]551 MB/);
      await page.click('#handoff');
      await page.waitForSelector('#lb-output .lb-metrics');
      assert.match(await page.innerText('#lb-output'), /30[.]97 tok\/s[\s\S]+1[.]079 s/);
      await fits();
      await page.fill('#lb-repick', '1');
      await page.click('#lb-run');
      await page.waitForSelector('#lb-output .lb-metrics');
      assert.match(await page.innerText('#lb-output'), /17[.]23 tok\/s/);
      await page.click('#lb-reset');
      await page.click('#lb-alt');
      await page.click('#run');
      await page.waitForSelector('.lb-delta');
      // This custom workload is storage-bound. Check the DRAM traffic
      // separately so a token-wise reread cannot hide behind the same TTFT.
      assert.match(await page.innerText('.lb-delta'), /TTFT 113[.]64배/);
      const prefill = await page.evaluate(() => {
        const { c, prefillBreakdown: p } = lastResult;
        const union = c.resident + c.layers * p.uniquePerLayer * c.esize / 1000;
        const kv = (c.context + c.prompt) * c.kvKB * c.conc / 1e6;
        return { hostReads: p.dramTrafficGB - p.storageGB, limit: union + 2 * kv,
          storageMs: p.storageMs, elapsedMs: p.ms };
      });
      assert.ok(prefill.hostReads > 0 && prefill.hostReads <= prefill.limit + 1e-9);
      assert.equal(prefill.elapsedMs, prefill.storageMs);
      await page.goto(url + '?mode=e2e&system=edge&model=custom');
      await page.click('#stress');
      await page.getByText(/합성 P99 평균/).waitFor();
      const fio = {jobs:[{'job options':{bs:'128k',iodepth:16,rw:'randread'},
        read:{bw_bytes:2000000000,clat_ns:{percentile:{'99.000000':45000}}}}]};
      await page.setInputFiles('#fio-files', {name:'read.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fio))});
      await page.waitForFunction(() => document.querySelector('#curve').value !== '');
      assert.equal(JSON.parse(await page.inputValue('#curve'))[0].p99,45);
      await page.click('nav [data-view="storage"]');
      assert.match(await page.innerText('main'), /128 KiB \/ QD 16.*외삽 제외/);
      assert.match(await page.textContent('#fio-state'), /설정 지연 적용/);
      await fits();
      await page.goto(url + '?mode=e2e&system=edge&view=design');
      for (const [k, v] of Object.entries({speed:'20',first:'1.5',memory:'24,32',ssdBW:'4,5,6'})) {
        await page.fill('#plan-' + k, v);
      }
      await page.click('#search-grid button[type="submit"]');
      await page.waitForSelector('#results [data-result]');
      assert.ok(new URL(page.url()).searchParams.has('plan'));
      await page.reload();
      await page.waitForSelector('#results [data-result]');
      assert.match(await page.innerText('#results'), /26[.]63 tok\/s.*1[.]256 s.*12 \/ 30/);
      await fits();
      const jsonDownload = page.waitForEvent('download');
      await page.click('#save-json');
      const path = await (await jsonDownload).path();
      const snapshot = JSON.parse(require('node:fs').readFileSync(path, 'utf8'));
      assert.equal(snapshot.rows.length, 30);
      assert.equal(snapshot.current.precision,'int8');
      assert.equal(snapshot.saved.length, 1);
      assert.equal(snapshot.plan.spec.first, 1.5);
      assert.equal(snapshot.commit.length, 40);
      await page.goto(url);
      await page.setInputFiles('#experiment-file', path);
      await page.waitForSelector('#results [data-result]');
      assert.match(await page.innerText('main'), /가져온 사본/);
      assert.match(await page.innerText('#results'), /12 \/ 30/);
      await page.click('nav [data-view="compare"]');
      await page.check('[data-column="p95"]');
      assert.match(await page.innerText('#stats-table'),/P95 ms/);
      await fits();
      await page.goto(url);
      await config();
      const roofLink = page.getByRole('link', {name:'Roofline Lab',exact:true});
      assert.equal(new URL(await roofLink.getAttribute('href')).searchParams.get('selected'), 'qwen4');
      await roofLink.click();
      await page.waitForSelector('#results [data-model="qwen4"][aria-pressed="true"]');
      assert.equal(await page.innerText('#sweep-name'), 'Qwen4-35B-A3B');
      assert.equal(await page.locator('[data-model="glm"]').count(),0);
      assert.equal(await page.locator('#results .result').count(),3);
      assert.equal(await page.locator('#decode-legend [data-model="qwen4"].active, #prefill-legend [data-model="qwen4"].active').count(),2);
      assert.doesNotMatch(await page.innerText('body'), /GLM-5[.]3/);
      await fits();
      await page.click('#results [data-model="qwen"]');
      assert.equal(await page.innerText('#sweep-name'), 'Qwen3.8 Flash Next');
      await page.click('#reset');
      assert.equal(await page.innerText('#sweep-name'), 'Qwen4-35B-A3B');
      await page.goto(url + 'roofline-lab/?selected=glm&batch=4');
      assert.equal(await page.inputValue('#batch'), '4');
      assert.match(await page.innerText('#lab-import'),/숨김/);
      await fits();
      await page.goto(url);
      await config();
      const checkValues=async values=>{
        for(const [id,value] of Object.entries(values))assert.equal(await page.inputValue('#'+id),String(value),id);
      };
      assert.equal(await page.locator('#system option').count(),28);
      assert.equal(await page.locator('#ram option').count(),24);
      assert.equal(await page.locator('#offload option').count(),6);
      await page.selectOption('#system','rtx5090');
      await checkValues({precision:'fp16',peak:209.5,memory:32,bw:1792});
      await page.selectOption('#precision','int8');
      await checkValues({peak:838});
      assert.match(await page.innerText('#hw-note'),/TOPS/);
      await page.reload();
      await config();
      await checkValues({system:'rtx5090',precision:'int8',peak:838});
      await done();
      await page.setInputFiles('#experiment-file',{name:'precision.json',mimeType:'application/json',
        buffer:Buffer.from(JSON.stringify({...snapshot,screen:'overview',plan:null,rows:[],saved:[],
          current:{...snapshot.current,system:'rtx5090',ram:'ram-rtx5090',memory:32,bw:1792,precision:'fp8',peak:419}}))});
      await page.waitForFunction(()=>document.getElementById('precision').value==='fp8');
      await config();
      await checkValues({system:'rtx5090',precision:'fp8',peak:419});
      await page.selectOption('#system','sm8850');
      assert.match(await page.innerText('#hw-trust'),/제3자/);
      await page.selectOption('#precision','fp8');
      await checkValues({peak:''});
      assert.match(await page.innerText('#hw-trust'),/미공개/);
      await page.fill('#peak','12.5');
      await checkValues({peak:12.5});
      await page.selectOption('#system','h200');
      await checkValues({ram:'hbm',memory:141,bw:4800,peak:989.5});
      assert.match(await page.innerText('#hw-note'),/TFLOPS/);
      await page.selectOption('#system','b200');
      await checkValues({ram:'hbmB',memory:180,bw:8000,peak:2250});
      await page.selectOption('#system','qualcomm80');
      await page.selectOption('#ram','lp5x6');
      await page.selectOption('#offload','ufs5');
      await page.click('#roof-eff');
      await checkValues({memory:96,bw:102.4,peak:80,ssdBW:10.8,computeEff:35,bwEff:70});
      assert.match(await page.innerText('#hw-note'),/71.68 GB.s .*28 TOPS/);
      await page.fill('#memory','24');
      await fits();
      await roofLink.click();
      await page.waitForSelector('#mem-grid [data-mem="lp5x6"].selected');
      await checkValues({compute:'qualcomm80',baseline:'ufs5','cap-override':24});
      await page.selectOption('#compute','mtk48');
      await page.click('#apply-hardware');
      await page.waitForSelector('#system-flow .floorplan');
      await checkValues({system:'mtk48',ram:'lp5x6',memory:24,offload:'ufs5',peak:4.8,bwEff:70,computeEff:35});
      await fits();
      await config();
      await page.selectOption('#offload','hbf3');
      await checkValues({memory:24,ssdBW:3072});
      await page.selectOption('#system','jalapeno');
      assert.match(await page.textContent('#error'),/Peak/);
      await page.fill('#peak','40');
      await done();
      assert.equal(await page.locator('#system-flow .floorplan').count(),1);
      await fits();
      await page.goto(url+'?system=sm8850&precision=garbage');
      for(let attempt=0;attempt<2;attempt++){
        if(attempt)await page.reload();
        await checkValues({system:'sm8850',precision:'int8',peak:89.4});
        assert.equal(new URL(page.url()).searchParams.get('precision'),'int8');
        assert.equal(await page.locator('#hw-evidence-links a').first().getAttribute('href'),'https://arxiv.org/html/2606.13740v1');
      }
      await page.goto(url+'roofline-lab/?compute=rtx5090&precision=garbage&peakOverride=100001');
      await checkValues({'compute-precision':'fp16','peak-override':100001});
      assert.equal(new URL(page.url()).searchParams.get('precision'),'fp16');
      assert.match(await page.getAttribute('#compute-evidence a','href'),/nvidia-rtx-blackwell-gpu-architecture\.pdf$/);
      const peakInput=page.locator('#peak-override');
      const apply=page.locator('#apply-hardware');
      for(const peak of [100001,100000,100001,100000]){
        await peakInput.fill(String(peak));
        assert.equal(await peakInput.evaluate(n=>n.validity.valid),peak===100000);
        if(peak>100000){
          assert.equal(await apply.getAttribute('href'),null);
          assert.match(await page.innerText('#peak-error'),/0\.01.*100000/);
          assert.equal(await page.innerText('#metric-peak'),'—');
        }else{
          assert.equal(new URL(await apply.getAttribute('href'),page.url()).searchParams.get('peak'),'100000');
        }
      }
      await apply.click();
      await page.waitForSelector('#system-flow .floorplan');
      await checkValues({system:'rtx5090',precision:'fp16',peak:100000});
      await config();
      await roofLink.click();
      await checkValues({'peak-override':100000,'compute-precision':'fp16'});
      await page.goto(url+'batch.html?system=sm8850&precision=garbage');
      await checkValues({'lab-precision':'int8','lab-decodeTops':89.4});
      assert.equal(new URL(page.url()).searchParams.get('precision'),'int8');
      await page.goto(url + 'batch.html');
      assert.equal(await page.innerText('#lab-tps'), '18.26');
      await page.goto(url);
      await config();
      for (const [system, bw] of [['spark', 273], ['halo', 256]]) {
        await page.selectOption('#system', system);
        await checkValues({system, ram:'auto', bw});
        const label = bw + ' GB/s (이론 최대 ' + bw + ' GB/s)';
        assert.ok((await page.textContent('#ram option:checked')).includes(label));
        assert.equal(new URL(page.url()).searchParams.get('ram'), 'auto');
        await fits();
      }
      for (const [id, term] of [
        ['sm8850', 'OnePlus 15 16 GB'], ['sm8750', '기기별 구성 가정'], ['dimensity9500', '등급 매핑 가정'],
        ['a19pro', '9600 MT/s'], ['x2extreme', 'Zenbook A16 48 GB'], ['qualcomm80', 'Zenbook A14 32 GB'],
        ['panther', 'Zenbook Duo UX8407 32 GB'],
      ]) {
        await page.selectOption('#system', id);
        assert.ok((await page.innerText('#hw-evidence-links')).includes(term), id);
      }
      const appleLinks = async selector => {
        const links = page.locator(selector);
        for (const href of [
          'https://support.apple.com/en-us/122211',
          'https://www.apple.com/newsroom/2025/03/apple-reveals-m3-ultra-taking-apple-silicon-to-a-new-extreme/',
        ]) {
          const link = links.and(page.locator('a[href="' + href + '"]'));
          assert.ok(await link.isVisible(), selector + ' ' + href);
        }
      };
      for (const [system, servingId, bw, max] of [
        ['sm8750', 'snapdragon-8-elite', 76.8, 84.8],
        ['dimensity9500', 'mediatek-dimensity-9500', 76.8, 85.3],
        ['m3ultra', 'apple-mac-studio-m3-ultra-512', 819, 819],
      ]) {
        const label = bw + ' GB/s (이론 최대 ' + max + ' GB/s)';
        const apple = system === 'm3ultra';
        await page.goto(url + '?system=' + system + '&bwEff=70');
        await config();
        await checkValues({system, bw, bwEff:70});
        assert.ok(await page.isVisible('#hw-note'));
        assert.ok((await page.innerText('#hw-note')).includes(label));
        assert.ok((await page.textContent('#ram option:checked')).includes(label));
        await page.click('#hw-note');
        assert.ok((await page.innerText('#hw-details')).includes(label));
        if (apple) await appleLinks('#hw-source, #hw-evidence-links a');
        else {
          assert.match(await page.innerText('#hw-note'), /실효 53[.]76 GB\/s/);
          await done();
          const saving = page.waitForEvent('download');
          await page.click('#save-json');
          const saved = await (await saving).path();
          const current = JSON.parse(require('node:fs').readFileSync(saved, 'utf8')).current;
          assert.deepEqual([current.system, current.bw, current.bwEff], [system, bw, 70]);
          await page.goto(url);
          await page.setInputFiles('#experiment-file', saved);
          await page.waitForFunction(id => document.getElementById('system').value === id, system);
          await checkValues({system, bw, bwEff:70});
          await page.reload();
          await config();
          await checkValues({system, bw, bwEff:70});
        }
        await fits();
        if (apple) await page.goto(url + 'roofline-lab/?compute=m3ultra');
        else await roofLink.click();
        await checkValues({compute:system, 'platform-memory':'ram-' + system});
        for (const selector of ['#compute-trust', '#memory-notes', '#platform-memory option:checked']) {
          assert.ok((await page.textContent(selector)).includes(label), selector);
        }
        if (apple) await appleLinks('#compute-source, #compute-evidence a');
        else {
          assert.equal(await page.innerText('#metric-bw'), '53.76');
          await page.click('#apply-hardware');
          await page.waitForSelector('#system-flow .floorplan');
          await checkValues({system, bw, bwEff:70});
        }
        for (const file of ['batch.html', 'moe-inference-simulator.html']) {
          await page.goto(url + file + '?system=' + system);
          await checkValues({'lab-system':system, 'lab-dramBW':bw});
          assert.ok((await page.innerText('#lab-hardware-note')).includes(label));
          if (apple) await appleLinks('#lab-hardware-links a');
          await fits();
        }
        await page.goto(url + 'serving/index.html');
        await page.selectOption('#hardwarePreset', servingId);
        assert.ok((await page.innerText('#hardwarePresetSummary')).includes(label));
        if (apple) await appleLinks('#hardwarePresetSummary a');
        await fits();
      }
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
