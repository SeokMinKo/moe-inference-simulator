'use strict';
// Run one copy of this file against both site roots. Never import application logic.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');
const root = fs.realpathSync(process.env.UX_ROOT || '.');
const axe = fs.readFileSync(process.env.AXE_PATH || require.resolve('axe-core/axe.min.js'), 'utf8');
assert.ok(axe.includes('axe v4.11.1'));
const server = http.createServer((req, res) => {
  const url = new URL(req.url,'http://localhost/');
  const file = path.resolve(root,'.'+(url.pathname === '/' ? '/index.html' : url.pathname));
  if (!file.startsWith(root+path.sep) || !fs.statSync(file,{throwIfNoEntry:false})?.isFile()) {
    res.writeHead(404).end();
    return;
  }
  const types = {'.js':'text/javascript','.html':'text/html','.css':'text/css','.svg':'image/svg+xml'};
  res.setHeader('Content-Type', (types[path.extname(file)] || 'application/octet-stream')+'; charset=utf-8');
  fs.createReadStream(file).pipe(res);
});
const views = ['overview','workloads','scaling','storage','compare','design','bench'];
const grid = [320,375,412,768,850,1024,1440];
const desktop = 1440, mobile = 375;
const screen = width => ({ width, height:width===320?640:width<500?812:950 });
let browser, url;
const report = { scores:{}, failures:{}, samples:{} };
const tests = {};
const test = (id,fn) => { tests[id] = fn; };
const go = (p,q='') => p.goto(url+q);
const tab = v => 'nav [data-view="'+v+'"]';
const focus = (p,s) => p.evaluate(s=>document.activeElement.matches(s),s);
const frame = p => p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
const visible = (p,s) => p.locator(s).first().evaluate(el=>{
  const r=el.getBoundingClientRect();
  const mid=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
  return r.left>=0 && r.right<=innerWidth+0.5 && r.top>=0 && r.bottom<=innerHeight+0.5 &&
    !!r.width && !!r.height && el.contains(mid);
});
async function check(widths,fn,init) {
  const issues=[];
  for (const width of widths) {
    const p=await browser.newPage({viewport:screen(width),reducedMotion:'reduce'});
    p.setDefaultTimeout(2100);
    p.on('pageerror',e=>issues.push(width+' '+e));
    p.on('console',m=>{if(m.type()==='error')issues.push(width+' '+m.text())});
    p.on('response',r=>{if(r.status()===404)issues.push(r.url())});
    try {
      if(init)await p.addInitScript(init);
      await go(p);
      await fn(p,width);
    }catch(e){issues.push(width+' '+e.message.split('Call log:')[0].trim().slice(0,185))}
    finally {await p.close()}
  }
  if(issues.length)throw Error(issues.join(' | '));
}
const noClips = (p,s) => p.locator(s).evaluateAll(els=>{
  const rects=els.map(el=>el.getBoundingClientRect());
  return els.length>0 && els.every((el,i)=>{
    const r=rects[i];
    return el.clientWidth+1>=el.scrollWidth && el.clientHeight+1>=el.scrollHeight &&
      r.width && r.left>=-1 && r.right<=innerWidth+1 && rects.every((t,j)=>
        i===j || t.right<=r.left+1 || r.right<=t.left+1 || t.bottom<=r.top+1 || r.bottom<=t.top+1);
  });
});
const both = [desktop,mobile];
test('A1',()=>check(both,async p=>{
  assert.match(await p.innerText('#heading'),/Qwen4-35B-A3B[\s\S]*Batch 1[\s\S]*4,096[\s\S]*128/);
  assert.match(await p.innerText('#readout'),/요청당 Decode[\s\S]*80.39[\s\S]*tok\/s[\s\S]*전체 Decode[\s\S]*TTFT[\s\S]*ms[\s\S]*E2E[\s\S]*2.099 s[\s\S]*Prefill[\s\S]*38.4[\s\S]*GB[\s\S]*미검증/);
  assert.equal(await p.locator('.kpis .metric').count(),6);
  for(const s of ['#heading','.kpis','.basis']) assert.ok(await visible(p,s),s);
}));
test('A2',()=>check([375,1024,1440],async p=>{
  const sizes=await p.locator('.kpis .metric').evaluateAll(els=>els.map(el=>{
    const style=s=>getComputedStyle(el.querySelector(s));
    const size=s=>parseFloat(style(s).fontSize);
    return [size('.value'),size('h3'),size(':scope > small'),style('.value').fontVariantNumeric];
  }));
  const primary=sizes[0][0],second=Math.max(...sizes.slice(1).map(a=>a[0]));
  assert.ok(primary>=24 && primary>=second*1.2,'hierarchy '+primary+' / '+second);
  assert.ok(sizes.every(([,a,b,c])=>a>=13 && b>=12 && c.includes('tabular-nums')));
  assert.ok(await noClips(p,'.kpis h3, .kpis .value'));
}));
test('A3',()=>check(both,async p=>{
  for(const [q,id,resource] of [['','bw','DRAM'],['?mode=e2e&system=edge&prompt=262144','ssdBW','UFS'],['?mode=e2e&output=1','peak','Compute']]){
    await go(p,q);
    assert.ok((await p.innerText('.basis')).includes(resource));
    const button=p.locator('.basis [data-jump="'+id+'"]');
    assert.equal(await button.count(),1,resource);
    await button.click();
    assert.ok(await focus(p,'#'+id) && await visible(p,'#'+id),resource);
  }
}));
test('A4',()=>check(both,async p=>{
  const help=p.getByRole('button',{name:/지표 설명/});
  assert.equal(await help.count(),1);
  await help.click();
  const d=p.getByRole('dialog');
  for(const re of [/요청당/,/전체/,/배치/,/TTFT/,/E2E/,/Prefill/,/겹/])assert.match(await d.innerText(),re);
  await p.keyboard.press('Escape');
  assert.ok(!await d.isVisible() && await help.evaluate(el=>el===document.activeElement));
}));
test('B1',()=>check(both,async(p,w)=>{
  await p.evaluate(()=>scrollTo(0,document.body.scrollHeight));
  await p.waitForTimeout(220);
  const s=await visible(p,'.kpis')?'.kpis':'#compact-kpi';
  assert.ok(await p.locator(s).count() && await visible(p,s),'sticky KPIs');
  assert.match(await p.innerText(s),/80.39[\s\S]*TTFT[\s\S]*518.83/);
  if(w===mobile)assert.ok(await visible(p,'#settings'));
  assert.ok(await visible(p,tab('storage')),'navigation');
  await p.click(tab('storage'));
  assert.ok(await p.isVisible(tab('storage')+'[aria-current=true]'));
}));
test('B2',()=>check(both,async(p,w)=>{
  if(w===mobile)await p.click('#settings');
  for(const id of ['profile','memory','ssdBW']){
    await p.locator('#sidebar').evaluate(el=>el.scrollTop=el.scrollHeight);
    const btn='#sidebar [data-jump="'+id+'"]';
    assert.ok(await p.locator(btn).count() && await visible(p,btn),id);
    await p.click(btn);
    assert.ok(await focus(p,'#'+id) && await visible(p,'#'+id),id);
  }
}));
test('B3',()=>check([mobile],async p=>{
  await p.click('#settings');
  await p.fill('#batch','4');
  assert.ok(await visible(p,'#batch'));
  assert.match(await p.innerText('#sidebar'),/48.14[\s\S]*2.075 s/);
  assert.ok(await visible(p,'#drawer-result'));
  await p.fill('#batch','');
  assert.ok(await visible(p,'#error') && !(await p.innerText('#sidebar')).includes('48.14'));
  await p.fill('#batch','4');
  await p.click('#drawer-result');
  assert.ok(await visible(p,'.kpis') && await p.isHidden('#backdrop'));
}));
test('B4',()=>check(both,async(p,w)=>{
  const samples=await p.evaluate(async()=>{
    const batch=document.getElementById('batch'),times=[];
    for(let i=0;i<22;i++){
      const start=performance.now();
      batch.value=i%2?'1':'4';
      batch.dispatchEvent(new Event('input',{bubbles:true}));
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
      if(!document.querySelector('.kpis .value').innerText.includes(i%2?'80.39':'48.14'))throw Error('stale');
      if(i>=2)times.push(Math.round((performance.now()-start)*10)/10);
    }
    return times;
  });
  report.samples['latencyMs'+w]=samples;
  samples.sort((a,b)=>a-b);
  assert.ok(samples[18]<=200 && samples[19]<=500);
}));
const download = async (p,s)=>{
  const [item]=await Promise.all([p.waitForEvent('download'),p.click(s)]);
  return fs.readFileSync(await item.path(),'utf8');
};
async function save(p,name){
  await p.click('#save-case');
  await p.fill('#case-name',name);
  await p.click('#case-dialog [value=save]');
  await p.waitForFunction(()=>document.getElementById('count').textContent==='1');
}
test('C1',()=>check(both,async p=>{
  for(const s of [tab('workloads'),'[data-group=liso]','[data-profile="LISO 256K"]'])await p.click(s);
  assert.ok(await visible(p,'#heading') && await p.isVisible(tab('overview')+'[aria-current=true]'));
  await p.reload();
  assert.equal(await p.inputValue('#prompt'),'262144');
  assert.equal(await p.inputValue('#output'),'128');
}));
test('C2',()=>check(both,async(p,w)=>{
  await p.click('#pin');
  if(w===mobile)await p.click('#settings');
  await p.fill('#batch','4');
  if(w===mobile)await p.click('#close');
  for(let i=0;i<2;i++){
    if(i)await p.reload();
    const kpis=await p.innerText('#readout');
    assert.match(kpis,/기준/);
    for(const [s,expected] of [['.metric:first-child',100*(48.14/80.39-1)],['.metric:nth-child(3)',100*(2075/518.83-1)]]){
      const val=(await p.innerText('.kpis '+s)).replace('−','-').match(/[+-][0-9.]+(?=%)/);
      assert.ok(val && Math.abs(+val[0]-expected)<=0.2,'delta '+expected);
    }
  }
  await p.getByRole('button',{name:'기준 복원',exact:true}).click();
  assert.equal(await p.inputValue('#batch'),'1');
  assert.match(await p.innerText('.kpis'),/80.39/);
}));
test('C3',()=>check(both,async(p,w)=>{
  const name='내 실험 <A> & B';
  await save(p,name);
  if(w===mobile)await p.click('#settings');
  await p.fill('#memory','16');
  if(w===mobile)await p.click('#close');
  await p.click(tab('compare'));
  await p.reload();
  assert.equal(await p.locator('.case-row b').first().innerText(),name);
  p.once('dialog',d=>d.dismiss());
  await p.click('[data-remove="0"]');
  assert.ok((await download(p,'#export-cases')).includes(name));
  await p.click('[data-load="0"]');
  assert.equal(await p.inputValue('#memory'),'128');
  assert.match(await p.innerText('#readout'),/80.39/);
}));
test('C4',()=>check([desktop],async p=>{
  await p.fill('#memory','1');
  assert.match(await p.innerText('main'),/실행 불가.*GB 이상/);
  await p.click('[data-cap]');
  assert.doesNotMatch(await p.innerText('#readout'),/실행 불가/);
  await p.fill('#output','1');
  assert.match(await p.innerText('.kpis .metric:first-child'),/—[\s\S]*첫 토큰만/);
  await p.fill('#memory','');
  assert.equal((await p.innerText('#readout')).trim(),'');
  for(const s of ['#share','#save-case','#pin'])assert.ok(await p.isDisabled(s));
  assert.equal(await p.getAttribute('#memory','aria-invalid'),'true');
  assert.match(await p.getAttribute('#memory','aria-describedby'),/\berror\b/);
  const before=await p.inputValue('#output');
  await p.fill('#memory','16');
  assert.ok(await p.isHidden('#error') && await p.isEnabled('#share'));
  await p.fill('#output','100');
  await p.click('#undo');
  assert.equal(await p.inputValue('#output'),before);
}));
test('D1',()=>check(grid,async(p,w)=>{
  const fail=[];
  report.samples['views'+w]=0;
  for(const v of views){
    await p.click(tab(v));
    await frame(p);
    const actual=await p.evaluate(()=>document.documentElement.scrollWidth);
    if(!(await p.innerText('main')).trim() || actual>w)fail.push(v+' '+actual);
    report.samples['views'+w]++;
  }
  assert.deepEqual(fail,[]);
}));
test('D2',()=>check([320,375,412],async(p,w)=>{
  const issues=[];
  for(const s of ['header button, nav button, #readout button, .flow-tools button, .bus-filter button',
    '#sidebar button, #controls input, #controls select, #controls summary']){
    if(s.startsWith('#sidebar')){
      await p.click('#settings');
      await p.locator('#ssdBW').evaluate(e=>e.closest('details').open=true);
    }
    const details=await p.locator(s).evaluateAll(els=>els.flatMap(el=>{
      const r=el.getBoundingClientRect();
      if(!r.height || !r.width)return [];
      const px=parseFloat(getComputedStyle(el).fontSize);
      return r.width<43.99 || r.height<43.99 || (el.matches('input,select') && px<16)?
        [el.id||el.textContent.trim().slice(0,14)]:[];
    }));
    issues.push(...details);
  }
  report.samples['smallTargets'+w]=issues.length;
  assert.deepEqual(issues,[]);
}));
test('D3',()=>check([mobile],async p=>{
  const fail=[];
  let moved=0;
  for(const v of views){
    await p.click(tab(v));
    const regions=p.locator('.tablebox:visible, .sw-sequence:visible');
    await frame(p);
    for(const r of await regions.all()){
      if(!await r.evaluate(el=>el.scrollWidth>el.clientWidth+1))continue;
      const valid=await r.evaluate(el=>el.tabIndex>=0 && el.getAttribute('aria-label') &&
        /좌우|가로/.test(el.getAttribute('aria-label')+' '+el.getAttribute('aria-description')) &&
        (!el.querySelector('table') || el.querySelector('th')!==null));
      if(!valid){fail.push(v);continue}
      await r.focus();
      await p.keyboard.press('ArrowRight');
      await p.waitForTimeout(165);
      if(await r.evaluate(el=>el.scrollLeft>0))moved++;else fail.push(v+' ArrowRight');
    }
  }
  report.samples.scrollRegions=moved;
  assert.deepEqual(fail,[]);
  assert.ok(moved);
}));
test('D4',()=>check([320,850,1024],async p=>{
  const name='Z'.repeat(64);
  await save(p,name);
  for(const q of ['?mode=e2e&system=edge&prompt=262144','?mode=e2e&batch=64&memory=512',
    '?mode=e2e&model=custom','?mode=e2e&view=compare']){
    await go(p,q);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),q);
    for(const s of ['.kpis .metric','nav button','.kpis .value'])assert.ok(await noClips(p,s),q+' '+s);
    if(q.includes('compare')){
      assert.ok((await p.innerText('.cases')).includes(name));
      assert.ok(await noClips(p,'.case-row b'));
    }
  }
}));
test('E1',()=>check(both,async(p,w)=>{
  await p.addScriptTag({content:axe});
  const violations=[], review=[];
  for(const v of [...views,...(w===mobile?['drawer']:[])]){
    if(v==='drawer')await p.click('#settings');else await p.click(tab(v));
    await frame(p);
    const result=await p.evaluate(async()=>{
      const r=await window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});
      return {violations:r.violations.map(x=>[x.id,x.nodes.length,x.nodes[0].target[0]]),
        review:r.incomplete.map(x=>x.id)};
    });
    violations.push(...result.violations.map(a=>[v,...a]));
    review.push(...result.review);
  }
  report.samples['axe'+w]={violations,incompleteRules:review.length,manual:[...new Set(review)]};
  assert.equal(violations.length,0);
}));
test('E2',()=>check([desktop],async p=>{
  await p.keyboard.press('Tab');
  assert.ok(await focus(p,'a[href="#results"]'));
  await p.keyboard.press('Enter');
  assert.ok(await focus(p,'main'));
  for(const s of [tab('storage'),'#memory','#pin']){
    await p.focus(s);
    assert.ok(await p.locator(s).evaluate(el=>parseFloat(getComputedStyle(el).outlineWidth)>=2));
  }
  await p.locator('#ssdBW').evaluate(el=>el.closest('details').open=true);
  const fields=await p.locator('#controls label input:visible,#controls label select:visible').all();
  assert.ok(fields.length>=25);
  for(const field of fields){
    const [text,role]=await field.evaluate(el=>[el.closest('label').firstChild.textContent.trim(),
      el.matches('select')?'combobox':'spinbutton']);
    assert.ok(text.length && await p.getByRole(role,{name:text,exact:true}).and(field).count(),text);
  }
}));
test('E3',()=>check([mobile],async p=>{
  await p.focus('#settings');await p.keyboard.press('Enter');
  assert.ok(await focus(p,'#close'));
  await p.keyboard.press('Shift+Tab');
  assert.ok(await focus(p,'#sidebar *'),'drawer wrap');
  await p.focus('#batch');
  await p.keyboard.press('Escape');
  assert.ok(await focus(p,'#settings'));
  await p.focus('#expand-board');await p.keyboard.press('Enter');
  assert.equal(await p.getAttribute('#expand-board','aria-pressed'),'true');
  await p.focus('#system-flow button[data-phase=prefill]');
  await p.keyboard.press('Shift+Tab');
  assert.ok(await focus(p,'#system-flow *'));
  await p.keyboard.press('Escape');
  assert.ok(await focus(p,'#expand-board') && await visible(p,'#expand-board'));
}));
test('E4',()=>check(both,async p=>{
  assert.equal(await p.getAttribute('#motion','aria-pressed'),'true');
  assert.ok(await p.locator('.packet').evaluateAll(a=>a.length>0 && a.every(el=>
    getComputedStyle(el).animationPlayState==='paused' || getComputedStyle(el).animationName==='none')));
  assert.equal(await p.locator('svg.plot').and(p.getByRole('img',{name:/.+/})).count(),2);
  await p.focus('#itl-cursor');
  await p.keyboard.press('End');assert.match(await p.innerText('#itl-readout'),/127 → 128/);
  await p.keyboard.press('Home');assert.match(await p.innerText('#itl-readout'),/1 → 2/);
  await p.focus('[data-hardware=dram]');await p.keyboard.press('Enter');
  assert.match(await p.innerText('#inspect-output'),/DRAM[\s\S]*GB\/s/);
}));
test('F1',()=>check(both,async p=>{
  const titles=new Set();
  const verify=async v=>{
    assert.equal(await p.locator('nav [aria-current=true]').count(),1);
    assert.equal(await p.getAttribute(tab(v),'aria-current'),'true');
    assert.equal(await p.inputValue('#batch'),'4');
  };
  await go(p,'?mode=e2e&batch=4');
  for(const v of views){
    await p.click(tab(v));
    await verify(v);titles.add(await p.title());
  }
  assert.equal(titles.size,7);
  await p.goBack();await verify('design');
  await p.goForward();await verify('bench');
}));
test('F2',()=>check([desktop],async p=>{
  await p.waitForTimeout(600);
  const live='#result-status[aria-live=polite]';
  assert.equal(await p.locator(live).count(),1);
  await p.locator(live).evaluate(el=>{
    window.updates=[];
    new MutationObserver(()=>window.updates.push(el.textContent)).observe(el,{childList:true,subtree:true,characterData:true});
  });
  for(const n of [2,3,4])await p.fill('#batch',String(n));
  await p.waitForTimeout(600);
  const updates=await p.evaluate(()=>window.updates);
  assert.equal(updates.length,1);
  assert.match(updates[0],/48.14[\s\S]*TTFT[\s\S]*2.075/);
  await p.fill('#batch','');
  assert.doesNotMatch(await p.textContent(live),/48.14/);
}));
test('F3',async()=>{
  let saved;
  await check([desktop],async p=>{
    await p.click('#pin');
    assert.match(await p.innerText('#notice'),/세션/);
    await p.click(tab('compare'));
    assert.equal(await p.locator('.case-row').count(),2);
    saved=await download(p,'#save-json');
    assert.equal(JSON.parse(saved).saved.length,1);
  },()=>{Storage.prototype.setItem=()=>{throw Error('no storage')}});
  await check([desktop],async p=>{
    await save(p,'기존 원본');
    const before=await p.evaluate(()=>JSON.stringify(localStorage));
    await p.setInputFiles('#experiment-file',{name:'case.json',mimeType:'application/json',buffer:Buffer.from(saved)});
    await p.waitForSelector('#exit-session');
    assert.match(await p.innerText('main'),/사본/);
    assert.equal(await p.evaluate(()=>JSON.stringify(localStorage)),before);
  });
});
test('F4',()=>check([desktop],async p=>{
  await p.click('#pin');await p.selectOption('#mode','benchmark');
  const text=await p.innerText('#readout');
  assert.match(text,/독립 PP\s*\/\s*TG/);
  assert.match(text,/보간 범위/);
  assert.match(text,/모드.{0,16}다[르른라]/);
  assert.doesNotMatch(text,/[+-][0-9.]+%/);
  await p.click(tab('compare'));
  assert.doesNotMatch(await p.innerText('.case-row:last-child'),/[+-][0-9.]+%/);
  await p.click(tab('bench'));assert.match(await p.innerText('main'),/다른 장비.*미검증/);
}));
(async()=>{
  try{
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    url='http://127.0.0.1:'+server.address().port+'/';
    browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox']});
    report.browser=browser.version();
    const filter=process.argv.slice(2);
    assert.ok(filter.every(id=>tests[id]));
    for(const [id,fn] of Object.entries(tests)){
      if(filter.length && !filter.includes(id))continue;
      try {await fn();report.scores[id]=4}
      catch(err){report.scores[id]=0;report.failures[id]=err.message}
      console.error(id,report.scores[id],report.failures[id]||'');
    }
    if(!filter.length){
      report.scores.G1=0;
      report.failures.G1='Independent users and real device evidence required';
      report.total=Object.values(report.scores).reduce((a,b)=>a+b,0);
      report.accepted=report.total>=95 && ['A1','C3','C4','D1','E1'].every(id=>report.scores[id]===4);
      if(!report.accepted)process.exitCode=1;
    }else if(Object.keys(report.failures).length)process.exitCode=1;
    console.log(JSON.stringify(report,null,2));
  }finally{
    await browser?.close();
    server.close();
  }
})().catch(e=>{console.error(e);process.exitCode=2});
