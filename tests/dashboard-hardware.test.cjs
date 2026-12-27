'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'), vm=require('node:vm');
const {parseHTML}=require('linkedom');

function dashboard(query='',origin='https://example.org/'){
  const {document,HTMLSelectElement,HTMLInputElement}=parseHTML(fs.readFileSync('index.html','utf8'));
  // Linkedom lacks native select setters, input validation and layout observers.
  Object.defineProperties(HTMLSelectElement.prototype,{
    value:{configurable:true,get(){return this._value??this.options[0]?.value??'';},set(value){this._value=String(value);}},
    selectedOptions:{configurable:true,get(){return [...this.options].filter(o=>o.value===this.value);}}
  });
  Object.defineProperty(HTMLInputElement.prototype,'validity',{configurable:true,get:()=>({valid:true})});
  const location=new URL(origin+query);
  const scope=vm.createContext({
    document,location,URL,URLSearchParams,NodeFilter:{SHOW_TEXT:4},console,
    history:{replaceState(_state,_title,url){assert.notEqual(location.protocol,'file:');location.search=url;}},
    matchMedia:()=>({matches:false,addEventListener(){}}),
    IntersectionObserver:class{observe(){}},localStorage:{getItem:()=>null},
    window:{scrollTo(){}},setTimeout,clearTimeout
  });
  for(const tag of document.querySelectorAll('script[src]')){
    const filename=tag.getAttribute('src');
    vm.runInContext(fs.readFileSync(filename,'utf8'),scope,{filename});
  }
  const by=id=>document.getElementById(id);
  function input(id,value){
    const target=by(id);target.value=String(value);by('controls').oninput({target});
  }
  return {document,location,by,input};
}

test('M9 invalid pressure recovers and offline design editing does not replace history',()=>{
  const d=dashboard('?pressure=garbage');
  assert.equal(d.location.searchParams.get('pressure'),'total');
  assert.equal(d.by('error').hidden,true);
  const file=dashboard('?view=design','file:///index.html');
  file.by('search-grid').oninput({target:file.by('plan-speed')});
  assert.match(file.by('results').textContent,/다시 실행/);
});

test('Lab binds the catalog to Silicon, URL, manual entry and imported experiments',async()=>{
  const {document,location,by,input}=dashboard();
  assert.equal(by('precision').value,'fp16');
  assert.equal(by('peak').value,'60');
  input('system','rtx5090');
  input('precision','int8');
  assert.equal(by('peak').value,'838');
  assert.match(by('system-flow').textContent,/838 TOPS/);
  assert.equal(location.searchParams.get('precision'),'int8');
  assert.equal(new URL(document.querySelectorAll('.labs a')[2].href).searchParams.get('precision'),'int8');
  input('system','sm8850');
  assert.match(by('hw-trust').textContent,/제3자/);
  input('precision','fp8');
  assert.equal(by('peak').value,'');
  assert.equal(by('share').disabled,true);
  assert.equal(by('system-flow'),null);
  assert.equal(location.searchParams.get('precision'),'fp8');
  assert.equal(location.searchParams.get('peak'),'');
  input('peak','12.5');
  assert.match(by('system-flow').textContent,/12.5 TFLOPS/);
  const restored=dashboard(location.search);
  assert.equal(restored.by('precision').value,'fp8');
  assert.equal(restored.by('peak').value,'12.5');
  const file=by('experiment-file');
  file.files=[{size:500,text:async()=>JSON.stringify({schema:'moe-experiment/2',version:'test',saved:[],rows:[],
    screen:'overview',current:{system:'m3ultra',precision:'int8',peak:56}})}];
  await file.onchange();
  assert.equal(by('system').value,'m3ultra');
  assert.equal(by('peak').value,'56');
  assert.equal(by('precision').value,'int8');
  assert.match(by('hw-note').textContent,/TOPS/);
});

test('R2: invalid precision normalizes on load and reload, including manual-only platforms',()=>{
  for(const [system,precision] of [['sm8850','int8'],['m5max','fp16'],['spark','int4']]){
    const first=dashboard('?system='+system+'&precision=garbage');
    assert.equal(first.by('precision').value,precision);
    assert.equal(first.location.searchParams.get('precision'),precision);
    assert.equal(dashboard(first.location.search).by('precision').value,precision);
  }
});
test('R2: product and numeric evidence links follow the selected accelerator',()=>{
  const {by,input}=dashboard();
  const H=require('../hardware.js');
  for(const id of ['m3ultra','sm8850','sm8750','dimensity9500','a19pro','rtx5090','rtxpro6000','thor','spark']){
    input('system',id);
    const c=H.COMPUTE[id];
    assert.equal(by('hw-source').getAttribute('href'),c.sourceUrl);
    assert.deepEqual([...by('hw-evidence-links').querySelectorAll('a')].map(a=>a.getAttribute('href')),c.evidenceUrls);
    assert.match(by('hw-evidence-links').textContent,/GB\/s/);
  }
  for(const id of ['rtx5090','rtxpro6000','r9700','w7900']){
    input('system',id);
    assert.match(by('hw-details').textContent,/VRAM.*단일 메모리.*RAM.*PCIe.*Serving Simulator/);
  }
  input('system','halo');
  assert.doesNotMatch(by('hw-details').textContent,/외장 GPU/);
  assert.equal(by('hw-evidence-links').textContent,'');
  assert.equal(by('peak').getAttribute('max'),'100000');
  assert.equal(by('peak').getAttribute('min'),'0.01');
});

test('R2: Lab keeps precision canonical while Peak is out of range, then restores both boundaries',()=>{
  const {by,location,input,document}=dashboard('?system=sm8850&precision=garbage&peak=100001');
  assert.equal(by('precision').value,'int8');
  assert.equal(location.searchParams.get('precision'),'int8');
  assert.equal(by('share').disabled,true);
  for(const value of [0.01,100000]){
    input('peak',value);
    assert.equal(by('share').disabled,false);
    const roof=new URL(document.querySelectorAll('.labs a')[2].href);
    assert.equal(roof.searchParams.get('peakOverride'),String(value));
    assert.equal(roof.searchParams.get('precision'),'int8');
    assert.equal(dashboard(location.search).by('peak').value,String(value));
  }
});

test('R2: switching to a manual-only device also replaces stale memory in the address bar',()=>{
  const {input,location}=dashboard('?system=rtx5090');
  input('system','m5max');
  const restored=dashboard(location.search);
  assert.equal(restored.by('memory').value,'128');
  assert.equal(restored.by('bw').value,'614');
  assert.equal(restored.by('peak').value,'');
});

test('R3: Thor FP16 requires a manual Peak and changing precision discards it',()=>{
  const {by,input,location}=dashboard('?system=thor');
  assert.equal(by('precision').value,'int4');
  assert.equal(by('peak').value,'1035');
  input('precision','fp16');
  assert.equal(by('peak').value,'');
  assert.match(by('hw-trust').textContent,/미공개/);
  assert.equal(by('system-flow'),null);
  assert.equal(by('share').disabled,true);
  input('peak','42.25');
  assert.equal(by('share').disabled,false);
  assert.equal(dashboard(location.search).by('peak').value,'42.25');
  input('precision','int8');
  assert.equal(by('peak').value,'517');
  assert.match(by('system-flow').textContent,/517 TOPS/);
});

test('R3: RTX PRO 6000 selects dense Workstation rates across all four formats',()=>{
  const {by,input}=dashboard('?system=rtxpro6000');
  assert.equal(by('precision').value,'int4');
  for(const [key,peak] of [['int4','2015.2'],['fp16','503.8'],['fp8','1007.6'],['int8','1007.6']]){
    input('precision',key);
    assert.equal(by('peak').value,peak);
    assert.ok(by('hw-note').textContent.includes(key==='int8'?'TOPS':'TFLOPS'));
  }
});

test('Lab summary, details and RAM options keep nominal rates visible for every platform',()=>{
  const {by,input,location}=dashboard();
  for(const [id,[,bw,max,device]] of Object.entries(require('./hardware-targets.cjs'))){
    input('system',id);
    const label=bw+' GB/s (이론 최대 '+max+' GB/s)';
    assert.ok(by('hw-note').textContent.includes(label),id);
    assert.ok(by('hw-details').textContent.includes(device)&&by('hw-details').textContent.includes(label),id);
    assert.ok(by('ram').querySelector('option[value="ram-'+id+'"]').textContent.includes(label),id);
    if(bw!==max){
      input('bwEff',70);
      assert.match(by('hw-note').textContent,/실효 53[.]76 GB\/s/);
      const restored=dashboard(location.search);
      assert.equal(restored.by('bw').value,'76.8');
      assert.ok(restored.by('hw-note').textContent.includes(label));
    }
  }
});

test('Lab imports shipping values and retains an explicit legacy bandwidth override',async()=>{
  const {by}=dashboard();
  for(const [system,bw] of [['sm8750',76.8],['dimensity9500',76.8],['sm8750',84.8],['dimensity9500',85.3]]){
    const current={system,ram:'ram-'+system,bw,bwEff:70};
    const file=by('experiment-file');
    file.files=[{size:500,text:async()=>JSON.stringify({schema:'moe-experiment/2',saved:[],rows:[],screen:'overview',current})}];
    await file.onchange();
    assert.equal(by('system').value,system);
    assert.equal(Number(by('bw').value),bw);
    assert.ok(by('hw-note').textContent.includes('76.8 GB/s (이론 최대 '));
    if(bw!==76.8)assert.match(by('hw-details').textContent,/직접 변경/);
  }
});

test('automatic RAM labels follow Halo and Spark through URL and experiment restore without changing auto',async()=>{
  const {by,input,location}=dashboard();
  for(const [system,bw] of [['halo',256],['spark',273]]){
    input('system',system);
    const check=get=>{
      assert.equal(get('ram').value,'auto');
      assert.equal(Number(get('bw').value),bw);
      assert.ok(get('ram').selectedOptions[0].textContent.includes(bw+' GB/s (이론 최대 '+bw+' GB/s)'),system);
    };
    check(by);
    assert.equal(location.searchParams.get('ram'),'auto');
    check(dashboard(location.search).by);
    const current={system,ram:'auto',bw};
    for(const legacy of ['edge','large','custom']){
      input('system',legacy);
      assert.equal(by('ram').value,'auto');
      assert.equal(by('ram').selectedOptions[0].textContent,'기본값 / 직접 입력',legacy);
    }
    const file=by('experiment-file');
    file.files=[{size:500,text:async()=>JSON.stringify({schema:'moe-experiment/2',saved:[],rows:[],screen:'overview',current})}];
    await file.onchange();
    check(by);
  }
});

test('Apple profiles distinguish the M3 Ultra sources and list both M5 Max sizes',()=>{
  const {by,input}=dashboard('?system=m3ultra');
  assert.equal(by('hw-source').textContent,'Apple Support · 819 GB/s');
  assert.doesNotMatch(by('hw-evidence-links').textContent,/Apple Support/);
  assert.ok(by('hw-evidence-links').textContent.includes('512 GB 통합 메모리 · 819 GB/s (이론 최대 819 GB/s)'));
  input('system','m5max');
  assert.ok(by('hw-details').textContent.includes('MacBook Pro 14"/16"'));
});

test('B3 storage shows cold, prefill and decode fio coverage without combining independent runs',()=>{
  const q=new URLSearchParams({view:'storage',mode:'e2e',memory:'16',cacheMode:'cold',
    curve:JSON.stringify([{bytes:4096,qd:16,bw:1}])});
  const d=dashboard('?'+q);
  const text=d.by('io-coverage')?.textContent||'';
  assert.match(text,/시작 적재.*Prefill.*Decode.*요청 전체/);
  assert.match(text,/fio.*가정/);
  d.input('mode','benchmark');
  assert.doesNotMatch(d.by('io-coverage').textContent,/요청 전체/);
  d.input('memory','1');
  assert.equal(d.by('io-coverage'),null);
});

test('A4 optional attention is visible, shareable and cleared when loading another topology',()=>{
  const d=dashboard('?mode=e2e&model=custom&attnWidth=4096&attnLayers=32');
  assert.match(d.document.querySelector('main').textContent,/QKᵀ.*AV/);
  assert.equal(d.location.searchParams.get('attnWidth'),'4096');
  d.input('topology','0');
  assert.equal(d.by('attnWidth').value,'0');
});

test('C3 Calibration identifies the dated HTTP source and the same-sample error',()=>{
  const d=dashboard('?view=bench');
  assert.match(d.document.querySelector('main').textContent,/13\.48%.*1\.14%/);
  assert.ok(d.document.querySelector('main a[href*="b2825c1c"]'));
});

test('D3 invalid custom combinations identify related fields and clear errors after repair',()=>{
  const d=dashboard('?model=custom&mode=e2e');
  d.input('topK','128');
  for (const name of ['topK','experts']) {
    assert.equal(d.by(name).getAttribute('aria-invalid'),'true');
    assert.equal(d.by(name).getAttribute('aria-describedby'),'error');
  }
  d.input('topK','2');
  assert.equal(d.by('topK').hasAttribute('aria-invalid'),false);
  assert.equal(d.by('experts').hasAttribute('aria-describedby'),false);
  d.input('hitPct','-0.5');
  assert.ok(d.by('hitPct').closest('details').open);
  assert.equal(d.by('hitPct').getAttribute('aria-invalid'),'true');
});

test('D2 / E3 the skip target stays unique while editing more than one goal',()=>{
  const d=dashboard('?view=design');
  assert.equal(d.document.querySelectorAll('#results').length,1);
  assert.equal(d.by('results'),d.document.querySelector('main'));
  for(const id of ['plan-speed','plan-first']){
    const field=d.by(id);
    assert.ok(field);
    field.value='10';
    d.by('search-grid').oninput({target:field});
    assert.ok(d.by('search-grid'));
  }
});

test('B3 sub-percent fio matches remain distinguishable from zero coverage',()=>{
  const q=new URLSearchParams({view:'storage',mode:'e2e',memory:'16',cacheMode:'cold',
    curve:JSON.stringify([{bytes:4096,qd:16,bw:2}])});
  const table=dashboard('?'+q).by('io-coverage');
  const decode=[...table.querySelectorAll('tbody tr')].find(r=>r.textContent.includes('Decode'));
  assert.match(decode.lastElementChild.textContent,/0\.019%/);
});
