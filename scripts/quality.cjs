'use strict';
// Use the same copy of this runner from either of two clean worktrees.
const assert = require('node:assert/strict');
const {execFileSync, spawn} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const load = require('node:module').createRequire(path.resolve('package.json'));
const L = load('./diagnosis'), X = load('./experiments'), I = load('./io-profile'), B = load('./benchmarks');
const base = {...L.defaults, mode:'e2e', depth:0, prompt:4096};
const cfg = patch => ({...base, ...patch});
const close = (a,b) => assert.ok(Number.isFinite(a) && Number.isFinite(b) &&
  Math.abs(a-b) <= 1e-8 * Math.max(1,Math.abs(b)), a+' != '+b);
const only = process.argv[2] === '--only' ? process.argv[3]?.split(',') : null;
const selected = id => !only || only.includes(id);
const scores = {};
async function check(id, action) {
  if (!selected(id)) return;
  try {
    await action();
    scores[id] = 5;
    console.log(id, 'PASS');
  } catch (error) {
    scores[id] = 0;
    console.error(id, 'FAIL', error.message.slice(0,350));
  }
}
const run = (command, args) => {
  console.log('>', command, ...args);
  execFileSync(command, args, {stdio:'inherit'});
};
const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();
async function numerical() {
  await check('A1', () => {
    for (const output of [1,2,128]) for (const batch of [1,4]) {
      const r = L.diagnose(cfg({output,batch}));
      close(r.ttft + (r.itl?.samples || []).reduce((a,b)=>a+b/1000,0), r.elapsed);
      close(r.endTPS*r.elapsed,batch*output);
      if (output===1) {
        assert.equal(r.itl,null);
        assert.equal(r.decode.tps,null);
      } else {
        assert.equal(r.itl.count,output-1);
        close(r.decode.tps/batch,1000/r.itl.mean);
      }
    }
  });
  await check('A2', () => {
    for (const [kvFormat,bytes] of [['fp16',192000],['int8',96000],['int4',48000]]) {
      const r = L.diagnose(cfg({model:'custom',batch:3,kvFormat}));
      close(r.kv,3*4223*bytes/1e9);
      close(r.decode.kvWriteGB,3*bytes/1e9);
    }
    const ink = L.diagnose(cfg({model:'ink',cacheMode:'turn',depth:8192,prompt:1000}));
    close(ink.prefill.kvWriteGB,495616000/1e9);
  });
  await check('A3', () => {
    for (const model of ['qwen','custom']) {
      const v=cfg({model});
      const min=L.diagnose(v).minimum;
      const yes=L.diagnose({...v,memory:min}), no=L.diagnose({...v,memory:min-1e-5});
      assert.ok(yes.feasible && yes.decode.tps>0 && !no.feasible);
      assert.deepEqual([no.ttft,no.decode.tps,no.endTPS],[null,null,null]);
      close(yes.total,yes.weights+yes.kv+v.workspace);
      close(yes.total,min+yes.spill+yes.table*yes.tableMiss);
      close(yes.weights,yes.trunk+yes.bank+yes.table);
    }
  });
  await check('A4', () => {
    for (const batch of [1,3]) {
      const v=cfg({model:'custom',cacheMode:'turn',depth:513,prompt:137,output:35,
        clients:1,batch,budget:64,attnLayers:32,attnWidth:4096,peak:0.3});
      const on=L.diagnose(v), off=L.diagnose({...v,attnWidth:0});
      const gop = at => 4 * 4096 * 32 * batch * at / 1e9;
      let pre=0, dec=0;
      for (let i=1;i<=137;i++) pre+=gop(513+i);
      for (let i=1;i<=34;i++) dec+=gop(650+i);
      close(on.prefill.work-off.prefill.work,pre);
      close(on.decode.work-off.decode.work,dec/34);
      close(on.ttft-off.ttft,pre/300);
      if(batch===1) close(on.elapsed,L.schedule(v).elapsed);
    }
    const normal=cfg({model:'custom'});
    close(L.diagnose(normal).elapsed,L.diagnose({...normal,attnWidth:0}).elapsed);
  });
  await check('A5', () => {
    const r=L.schedule(cfg({model:'custom',memory:64,prompt:97,output:75,batch:3,clients:7,budget:64,repick:32}));
    assert.deepEqual([r.completed,r.prefilled,r.generated,r.itl.count,r.refreshes],[7,679,525,518,21]);
    assert.ok(r.mixedSteps>0 && r.peakActive<=3 && r.peakTokens<=64 && r.maxQueue>0);
    close(r.meanTPOT*1000,r.itl.mean);
  });
  await check('B1', () => {
    const r=L.diagnose(cfg({cacheMode:'cold',memory:16,ssdBW:100,bw:100,lat:0,overlap:100}));
    close(r.ssdGB,r.startupGB+r.prefill.ioGB+127*r.decode.ioGB);
    assert.ok(r.startupGB>0);
    for(const p of [r.prefill,r.decode]) {
      assert.ok(p.ioGB>0 && p.seconds*100+1e-8>=p.traffic+p.ioGB && p.seconds*1000+1e-8>=p.ioMs);
      close(p.events.reduce((a,e)=>a+e.gb,0),p.ioGB);
    }
  });
  await check('B2', () => {
    const job=(bs,kb_base,extra={})=>({'job options':{bs,kb_base,rw:'randread',iodepth:'16'},
      read:{bw:10000,clat_ns:{percentile:{'99.000000':12500}}},...extra});
    for(const [kb,bs,expected] of [[1024,'4k',4096],[1024,'4KiB',4000],[1000,'4k',4000],[1000,'4KiB',4096]]) {
      const [p]=I.parse([{jobs:[job(bs,kb)]}]);
      assert.equal(p.bytes,expected);
      close(p.bw,0.01024);
      close(p.p99,12.5);
    }
    const a=job('4k',1024), bad=job('8k',1024,{error:5});
    assert.throws(()=>I.parse([{jobs:[a,bad]}]));
    assert.throws(()=>I.parse([{jobs:[a,a]}]));
    assert.throws(()=>I.parse([{jobs:[job('4k',1024,{'job options':{bs:'4k',iodepth:1.5,numjobs:2,group_reporting:1}})]}]));
    const p={bytes:4096,qd:16,bw:1};
    assert.throws(()=>I.decode(JSON.stringify([p,p])));
  });
  await check('B3', () => {
    for(const [bytes,memory] of [[4096,16],[1,16],[4096,128]]) {
      const r=L.diagnose(cfg({memory,cacheMode:'cold',curve:JSON.stringify([{bytes,qd:16,bw:1}])}));
      assert.ok(r.ioCoverage,'missing phase-level fio byte coverage');
      for(const phase of ['startup','prefill','decode']) {
        const row=r.ioCoverage[phase], count=phase==='decode'?127:1;
        const total=phase==='startup'?r.startupGB:r[phase].ioGB*count;
        const expected=phase==='startup'||bytes===1||memory===128?0:
          r[phase].events.filter(e=>e.kind==='ple-read').reduce((s,e)=>s+e.gb,0)*count;
        close(row.measuredGB,expected);
        close(row.assumedGB,total-expected);
        if(phase!=='startup' && memory===16 && bytes===4096) assert.ok(expected>0 && expected<total);
      }
    }
  });
  await check('B4', () => {
    const v=cfg({memory:16,lat:90,ssdBW:3,qd:1});
    const plan=X.plan(v,{mode:'goal',memory:'8,16,64',ssdBW:'1,5',peak:'8,60',first:2,speed:15});
    const valid=plan.rows.filter(({v})=>{const r=L.diagnose(v);return r.ttft!=null && r.ttft<=2 && r.decode.tps/v.batch>=15;});
    assert.ok(valid.length && valid.length<plan.rows.length);
    assert.deepEqual(plan.best.v,valid[0].v);
    const initial=L.diagnose(v).decode;
    for(const patch of [{ssdBW:6},{qd:32}]) {
      const next=L.diagnose({...v,...patch}).decode;
      close(initial.ioGB,next.ioGB);
      assert.ok(next.ioMs<initial.ioMs);
    }
  });
  await check('C1', () => {
    const rows=B.report();
    assert.equal(rows.length,8);
    assert.ok(rows.every(r=>r.depth===8192 && r.actual>0));
    const err=rows.reduce((a,r)=>a+Math.abs(r.tps/r.actual-1)*100/8,0);
    close(err,B.mape(rows));
    assert.ok(err<=5);
    for(const diff of [{system:'spark'},{batch:2},{depth:32769},{mode:'e2e'}]) {
      const result=B.predict({...L.defaults,...diff});
      assert.ok(!result.prefill.calibrated && !result.decode.calibrated);
    }
    assert.equal(B.predict({...L.defaults,prompt:1}).prefill.calibrated,false);
    assert.equal(B.predict({...L.defaults,output:1}).decode.calibrated,false);
  });
  if(selected('C4')) console.log('C4 REVIEW REQUIRED — independent hardware evidence scored separately');
}
const download = async (page,id) => {
  const [item] = await Promise.all([page.waitForEvent('download'),page.click(id)]);
  return JSON.parse(fs.readFileSync(await item.path(),'utf8'));
};
const upload = (page,id,data) => page.setInputFiles(id,{
  name:'test.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(data))
});
async function browserCases(url) {
  const browser=await load('playwright').chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox']});
  console.log('Chromium',browser.version());
  const journey=(id,fn,width=1440)=>check(id,async()=>{
    const page=await browser.newPage({viewport:{width,height:900}});
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    page.on('console', m=>{if(m.type()==='error') errors.push(m.text());});
    page.setDefaultTimeout(6000);
    try {
      await page.goto(url);
      await fn(page);
      assert.deepEqual(errors,[]);
    } finally {await page.close();}
  });
  try {
    await journey('C2',async p=>{
      const before=await p.innerText('#readout');
      await p.click('nav [data-view="bench"]');
      assert.equal(await p.locator('#measurement-template').count(),1,'missing E2E template');
      const data=await download(p,'#measurement-template');
      assert.equal(data.inputs.prompt,4096);
      assert.ok(data.version && data.build);
      const r=L.diagnose(base);
      data.metadata={device:'fixture',engine:'test',model:'fixture',backend:'test'};
      data.runs=[1,2].map(id=>({id,ttft_ms:id*r.ttft*1000,tpot_ms:id*r.decode.seconds*1000}));
      const send=async (value,outcome)=>{
        await upload(p,'#measurement-file',value);
        await p.waitForSelector('#measurement-result[data-state="'+outcome+'"]');
      };
      await send(data,'success');
      const value=await p.innerText('#measurement-result');
      assert.match(value,/TTFT[\s\S]*25[.0]*%[\s\S]*[-−]25[.0]*%/);
      assert.match(value,/TPOT[\s\S]*25[.0]*%[\s\S]*[-−]25[.0]*%/);
      for(const patch of [{version:'other'},{inputs:{...data.inputs,batch:8}},
        {runs:[data.runs[0],data.runs[0]]},{runs:[{id:1,ttft_ms:-1,tpot_ms:3}]}]){
        await send({...data,...patch},'error');
        await send(data,'success');
      }
      await p.click('nav [data-view="overview"]');
      assert.equal(await p.innerText('#readout'),before);
    });
    await journey('C3',async p=>{
      await p.click('nav [data-view="bench"]');
      const rows=B.report();
      const raw=rows.reduce((s,x)=>s+100*Math.abs(x.raw/x.actual-1),0)/rows.length;
      const page=await p.innerText('main');
      for (const n of [raw,B.mape(rows)]) assert.ok(page.includes(n.toFixed(2)), 'missing MAPE '+n.toFixed(2));
      assert.match(page,/다른 장비.*미검증/);
      assert.equal(await p.locator('main a').first().getAttribute('href'),B.source);
      assert.equal(B.planCSV().trim().split(/\r?\n/).length,641);
    });
    await journey('D1',async p=>{
      for(const width of [320,375,1024,1440]) {
        await p.setViewportSize({width,height:900});
        for(const view of ['overview','workloads','scaling','storage','compare','design','bench']) {
          await p.click('nav [data-view="'+view+'"]');
          assert.ok((await p.innerText('main')).trim().length>0);
          const actual=await p.evaluate(()=>document.documentElement.scrollWidth);
          assert.ok(actual<=width,view+' at '+width+' needs '+actual);
        }
      }
    });
    await journey('D2',async p=>{
      const focus=selector=>p.evaluate(s=>document.activeElement.matches(s),selector);
      await p.keyboard.press('Tab');
      assert.ok(await focus('a[href="#results"]'),'first Tab should skip settings');
      await p.keyboard.press('Enter');
      assert.ok(await focus('main'));
      await p.setViewportSize({width:375,height:812});
      await p.focus('#settings');
      await p.keyboard.press('Enter');
      assert.equal(await p.getAttribute('#settings','aria-expanded'),'true');
      assert.ok(await focus('#close'));
      await p.keyboard.press('Escape');
      assert.equal(await p.getAttribute('#settings','aria-expanded'),'false');
      assert.ok(await focus('#settings'));
    });
    await journey('D3',async p=>{
      await p.fill('#memory','');
      assert.equal((await p.innerText('#readout')).trim(),'');
      for(const id of ['#pin','#save-case','#share']) assert.ok(await p.isDisabled(id));
      assert.equal(await p.getAttribute('#memory','aria-invalid'),'true');
      assert.match(await p.getAttribute('#memory','aria-describedby')||'',/\berror\b/);
      assert.ok(await p.isVisible('#error'));
      await p.fill('#memory','16');
      assert.notEqual(await p.getAttribute('#memory','aria-invalid'),'true');
      assert.ok(await p.isEnabled('#share') && (await p.innerText('#readout')).includes('tok/s'));
    });
    await journey('D4',async p=>{
      await p.fill('#memory','24');
      await p.fill('#output','37');
      const first=await p.innerText('#readout');
      await p.goto(p.url());
      assert.equal(await p.innerText('#readout'),first);
      const saved=await download(p,'#save-json');
      await p.fill('#memory','128');
      await p.click('#pin');
      const original=await p.evaluate(()=>JSON.stringify(localStorage));
      assert.notEqual(original,'{}');
      await upload(p,'#experiment-file',saved);
      await p.waitForSelector('#exit-session');
      assert.equal(await p.innerText('#readout'),first);
      assert.equal(await p.inputValue('#output'),'37');
      assert.equal(await p.evaluate(()=>JSON.stringify(localStorage)),original);
    });
  } finally { await browser.close(); }
}
async function main() {
  const full=!only;
  if(full && git('status','--porcelain')) throw Error('Run from a clean worktree.');
  console.log('Node',process.version,'source',git('rev-parse','HEAD'));
  await check('E1',()=>{
    run('npm',['ci','--ignore-scripts','--no-audit']);
    run('npm',['run','check']);
    run('npm',['test']);
    run('npm',['run','benchmark']);
  });
  await numerical();
  const web=['C2','C3','D1','D2','D3','D4'].some(selected);
  if(full || selected('E2') || selected('E3')) {
    run('node',['scripts/build.cjs']);
    run('git',['diff','--exit-code','--stat']);
    run('npm',['run','stage']);
    await check('E2',()=>{
      const manifest=JSON.parse(fs.readFileSync('_site/serving/release-manifest.json'));
      assert.equal(manifest.commit,git('rev-parse','HEAD'));
      assert.ok(fs.readFileSync('_site/index.html','utf8').includes(manifest.commit));
      run('npm',['--prefix','serving','audit','--audit-level=high']);
      run('npm',['audit','--audit-level=high']);
    });
  }
  if(web || selected('E3')) {
    const dir=full||selected('E3')||selected('E2')?'_site':'.';
    const server=spawn('python3',['-u','-m','http.server','0','--bind','127.0.0.1','-d',dir],{stdio:['ignore','pipe','ignore']});
    try {
      const port=await new Promise((resolve,reject)=>{
        server.once('error',reject);
        server.once('exit',()=>reject(Error('Local HTTP server failed')));
        server.stdout.once('data',line=>resolve(/port (\d+)/.exec(String(line))?.[1]));
      });
      assert.ok(port);
      const url='http://127.0.0.1:'+port+'/';
      if(web) await browserCases(url);
      await check('E3',()=>{process.env.LAB_URL=url; run(process.execPath,['scripts/browser.cjs']);});
    } finally { server.kill(); }
  }
  const ids=Object.keys(scores).sort();
  if(full) assert.equal(ids.length,19);
  else assert.deepEqual([...ids,...(selected('C4')?['C4']:[])].sort(),[...only].sort());
  console.log('Rubric v1',JSON.stringify(Object.fromEntries(ids.map(k=>[k,scores[k]]))));
  console.log('Verified points:',ids.reduce((n,id)=>n+scores[id],0),full?'/ 100 (C4 pending independent review)':'/ '+(ids.length*5));
  if(ids.some(id=>!scores[id])) process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=2;});
