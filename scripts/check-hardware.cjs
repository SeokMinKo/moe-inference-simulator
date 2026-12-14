'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const H=require('../hardware.js');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const targets=require('../tests/hardware-targets.cjs');
const serving=vm.runInNewContext(read('serving/ui.js')+'\nJSON.stringify(GUIDED_HW_PRESETS)',{}, {filename:'serving/ui.js'});
const presets=JSON.parse(serving);
const spark=presets['nvidia-dgx-spark-128'];
assert.equal(spark.sourceUrl,'https://www.nvidia.com/en-us/products/workstations/dgx-spark/');
assert.deepEqual(spark.values,{arch:'unified',host:128,dramBW:273});
const picker=read('serving/index.html').split('id="hardwarePreset"')[1].split('</select>')[0];
const docs=read('serving/docs/hardware-presets.md');
const catalog=read('hardware.js').trim();
const roof=read('roofline-lab/index.html');
const batch=read('moe-inference-simulator.html');
const bridgeMax=Number(read('lab-bridge.js').match(/id="lb-ssdBW"[^>]*max="([^"]+)"/)[1]);
assert.equal(bridgeMax,require('../diagnosis.js').limits.ssdBW[1],'Lab bridge bandwidth limit');
for(const id of H.flashIDs)assert.ok(H.MEM[id].bw<=bridgeMax,id+' exceeds bridge limit');
const catalogSource=roof.slice(roof.indexOf('const MODEL_CATALOG'),roof.indexOf('const MODELS ='));
const poolSource=roof.slice(roof.indexOf('function expertPoolB'),roof.indexOf('function cacheGB'));
const models=vm.runInNewContext(catalogSource+poolSource+'MODEL_CATALOG.map(m=>[m,expertPoolB(m)])');
assert.ok(models.length>0);
for(const [m,pool] of models){
  const shared=m.activeB-pool*m.k/m.expertCount;
  assert.ok(shared>=0 && pool>0 && Math.abs(shared+pool-m.mainB)<1e-9,m.id+' parameter conservation');
}
assert.equal(roof.split('// BEGIN GENERATED HARDWARE\n')[1].split('\n// END GENERATED HARDWARE')[0],catalog,'Rebuild Roofline');
for(const file of ['hardware.js','config.js','model.js','sweep.js','app.js']){
  assert.ok(batch.includes('<script>'+read(file)+'</script>'),'Rebuild standalone '+file);
}
assert.ok(batch.includes('<style>'+read('styles.css')+'</style>'),'Rebuild standalone CSS');
assert.equal(Object.keys(presets).length,17);
assert.equal(new Set(Object.values(H.COMPUTE).map(c=>c.servingId).filter(Boolean)).size,17);
assert.deepEqual(['AI PC','Mobile AP','Workstation / Edge'].map(group=>Object.values(H.COMPUTE).filter(c=>c.group===group).length),[6,4,7]);
const keys=['fp16','fp8','int8','int4'];
const https=/^https:\/\/[^\s"'<>]+$/;
const evidence={
  x2extreme:["https://www.notebookcheck.net/Qualcomm-Snapdragon-X2-Elite-Extreme-Analysis-Benchmarks-Efficiency-Serious-rival-for-Apple-and-a-problem-for-AMD-Intel.1266974.0.html"],
  qualcomm80:["https://www.notebookcheck.net/Qualcomm-Snapdragon-X2-Elite-Extreme-Analysis-Benchmarks-Efficiency-Serious-rival-for-Apple-and-a-problem-for-AMD-Intel.1266974.0.html"],
  panther:["https://www.notebookcheck.net/Intel-Panther-Lake-Core-Ultra-X9-388H-performance-analysis-Outpaces-Arrow-Lake-and-exceeds-Zen-5-in-efficiency.1212583.0.html"],
  lunar:["https://www.notebookcheck.net/Intel-Core-Ultra-9-288V-Processor-Benchmarks-and-Specs.856335.0.html"],
  sm8850:["https://arxiv.org/html/2606.13740v1", "https://www.notebookcheck.net/OnePlus-15-Top-tier-variant-has-a-hidden-RAM-speed-boost.1163436.0.html", "https://www.notebookcheck.net/Qualcomm-Snapdragon-8-Elite-Gen-5-for-Galaxy-Processor-Benchmarks-and-Specs.1271123.0.html"],
  sm8750:["https://arxiv.org/html/2606.13740v1", "https://www.notebookcheck.net/Qualcomm-Snapdragon-8-Elite-for-Galaxy-Processor-Benchmarks-and-Specs.961308.0.html", "https://www.notebookcheck.net/Samsung-confirms-Galaxy-S25-series-uses-Micron-RAM-and-storage.966354.0.html"],
  dimensity9500:["https://www.techinsights.com/blog/dimensity-9500-debuts-arm-c1-cores-and-dual-npu", "https://www.vivo.com/en/products/param/x300-pro", "https://www.notebookcheck.net/OnePlus-15-Top-tier-variant-has-a-hidden-RAM-speed-boost.1163436.0.html"],
  a19pro:["https://en.wikipedia.org/wiki/Apple_A19", "https://www.notebookcheck.net/Apple-A19-Pro-Processor-Benchmarks-and-Specs.1126974.0.html"],
  m3ultra:["https://www.apple.com/newsroom/2025/03/apple-reveals-m3-ultra-taking-apple-silicon-to-a-new-extreme/"],
  spark:["https://docs.nvidia.com/dgx/dgx-spark/hardware.html"],
  rtx5090:["https://images.nvidia.com/aem-dam/Solutions/geforce/blackwell/nvidia-rtx-blackwell-gpu-architecture.pdf"],
  rtxpro6000:["https://www.nvidia.com/content/dam/en-zz/Solutions/design-visualization/quadro-product-literature/pdf/NVIDIA-RTX-Blackwell-PRO-GPU-Architecture-v1_1.pdf"],
  thor:["https://developer.nvidia.com/downloads/assets/embedded/secure/jetson/thor/docs/jetson-thor-series-modules-datasheet_ds-11945-001.pdf"]
};
assert.equal(H.COMPUTE.a19pro.bw,9.6*64/8);
assert.match(H.COMPUTE.thor.precisions.int8.note,/각주 5/);
assert.equal(H.rate(H.COMPUTE.thor.precisions.fp16),null);
assert.match(H.COMPUTE.rtxpro6000.precisions.int4.note,/4,000 TOPS sparse/);
const shippingTerms={
  sm8850:['OnePlus 15 16 GB','10667 Mbps','4×16-bit','5300 MHz','12 GB 모델','9600 Mbps'],
  sm8750:['Galaxy S25 Ultra','4×16-bit','LPDDR5X-9600','4800 MHz','기기별 구성 가정','MT/s 미기재'],
  dimensity9500:['vivo X300 Pro 표준 16 GB','4×16-bit','9600 Mbps','등급 매핑 가정','Mbps 미기재','10667'],
  a19pro:['iPhone 17 Pro','12 GB','9600 MT/s','64-bit'],
  x2extreme:['Zenbook A16 48 GB','9523 MT/s','192-bit','최대 128 GB','64 GB 가정'],
  qualcomm80:['Zenbook A14 32 GB','9523 MT/s','128-bit','최대 128 GB','64 GB 가정'],
  panther:['Zenbook Duo UX8407 32 GB','9600 MT/s','128-bit','최대 96 GB','64 GB 가정']
};
function checkEvidence(id,entry){
  assert.ok(evidence[id],id+' missing approved numeric references');
  assert.match(entry.sourceUrl,https,id);
  assert.deepEqual(entry.evidenceUrls,evidence[id],id);
  assert.match(entry.bandwidthNote,/GB\/s/,id);
  for(const term of shippingTerms[id]||[])assert.ok(entry.bandwidthNote.includes(term),id+' missing '+term);
  for(const [i,url] of entry.evidenceUrls.entries()){
    assert.match(url,https,id);
    assert.notEqual(url,entry.sourceUrl,id);
    assert.ok(entry.evidenceLabels[i]?.trim(),id);
    assert.ok(docs.includes(url),id);
  }
}
for(const [id,c] of Object.entries(H.COMPUTE)){
  if(c.confidence==='third-party'||evidence[id]){
    checkEvidence(id,c);
    const preset=presets[c.servingId];
    if(id==='m3ultra'){
      assert.equal(c.sourceUrl,'https://support.apple.com/en-us/122211');
      assert.deepEqual(preset.sourceUrls,[...evidence[id],c.sourceUrl]);
      for(const url of preset.sourceUrls)assert.ok(docs.includes(']('+url+')'),id);
    }else{
      checkEvidence(id,preset);
      assert.equal(preset.bandwidthNote,c.bandwidthNote,id);
      assert.deepEqual(preset.evidenceLabels,c.evidenceLabels,id);
      if(shippingTerms[id]){
        const row=docs.split('\n').find(line=>line.includes('| '+c.bandwidthNote+' |'));
        assert.ok(row&&c.evidenceUrls.every(url=>row.includes(']('+url+')')),id+' shipping sources');
      }
    }
  }
  for(const p of Object.values(c.precisions)){
    if(p.confidence==='third-party'||evidence[id])checkEvidence(id,p);
    if(c.group==='Mobile AP'&&p.peak!==null)assert.equal(p.confidence,'third-party',id);
  }
}
for(const tier of Object.values(H.MEM)){
  if(tier.confidence==='third-party'||evidence[tier.platform])checkEvidence(tier.platform,tier);
  if(H.COMPUTE[tier.platform]?.group==='Mobile AP')assert.equal(tier.confidence,'third-party',tier.platform);
}
const cli=JSON.parse(require('node:child_process').execFileSync(process.execPath,[
  path.join(__dirname,'../serving/tools/mobile-ap-calibrate.cjs')
],{encoding:'utf8'}));
const mobileIds={sm8750:'sm8750_galaxy',sm8850:'sm8850_galaxy',dimensity9500:'dimensity_9500',a19pro:'apple_a19_pro'};
for(const [id,key] of Object.entries(mobileIds)){
  const c=H.COMPUTE[id], hw=cli.hardware[key], m=hw.memory, preset=presets[c.servingId];
  if(!key.endsWith('_galaxy'))checkEvidence(id,hw);
  assert.equal(hw.npu.peak.int8TOPS,c.peak,key);
  assert.equal(m.evidence,'third-party-derived',key);
  for(const entry of [c,preset]){
    assert.deepEqual([m.shippingGBs,m.theoreticalGBs],[entry.bw,entry.theoreticalBw],key);
    for(const field of ['device','evidenceUrls','evidenceLabels','bandwidthNote'])assert.deepEqual(m[field],entry[field],key+' '+field);
  }
  assert.equal(m.shippingGBs,preset.values.dramBW,key);
  assert.ok(m.note.includes(H.formatBandwidth(c.bw,c.theoreticalBw)),key);
}
for(const html of [roof,read('batch.html'),batch]){
  assert.equal(html.split('</head>')[0].split('<link rel="icon" href="data:,">').length,2,'Use one inline favicon');
}
assert.deepEqual([H.PEAK_MIN,H.PEAK_MAX],[0.01,100000]);
assert.deepEqual(require('../diagnosis.js').limits.peak,[H.PEAK_MIN,H.PEAK_MAX]);
assert.ok(roof.includes('id="peak-override" type="number" min="'+H.PEAK_MIN+'" max="'+H.PEAK_MAX+'"'));
assert.equal(H.COMPUTE.halo.sourceUrl,'https://www.amd.com/en/products/processors/laptop/ryzen/ai-300-series/amd-ryzen-ai-max-plus-395.html');
assert.ok(read('silicon.js').includes(H.COMPUTE.halo.sourceUrl));
assert.equal(H.formatBandwidth(68.3),'68.3 GB/s');
for(const id of ['edge','large','custom'])assert.equal(H.COMPUTE[id].theoreticalBw,undefined,id);
assert.deepEqual([H.COMPUTE.edge.bw,H.COMPUTE.large.bw],[85,800]);
assert.equal(Object.keys(targets).length,17);
assert.deepEqual(Object.keys(presets).filter(id=>presets[id].capacityAssumption).sort(),
  ['intel-panther-lake','snapdragon-x2-elite','snapdragon-x2-elite-extreme']);
assert.deepEqual(Object.fromEntries(Object.entries(H.MEM).filter(([,m])=>!m.platform).map(([k,m])=>[k,[m.capacity,m.bw]])),{
  ufs5:[512,10.8],pcie5:[1024,63],pcie6:[1024,126],lp5x4:[64,68.3],lp5x6:[96,102.4],lp64:[96,113.8],
  lp66:[128,170.7],hbm:[141,4800],hbmB:[180,8000],hbf1:[512,384],hbf3:[512,3072]
});
const sha256=data=>require('node:crypto').createHash('sha256').update(data).digest('hex');
const ap=read('serving/mobile-ap-roofline.js');
assert.equal(sha256(ap.slice(ap.indexOf('const MOBILE_AP_MEASUREMENTS'),ap.indexOf('function finite('))),'862bf88225dce4c67f64ac972dd50bb69753d327f678527384d142f9ad7ab21d','Galaxy calibration changed');
assert.equal(cli.measurements.length,5);
assert.equal(sha256(JSON.stringify(cli.measurements)),'fcbdbd86aec7a24cd2def0f92e7b55007fdfb32322142d722c11e0da71bed761','CLI measurement decomposition changed');
console.log('Shipping evidence OK: 7 device profiles, 4 CLI memory profiles, 5 unchanged decompositions');
assert.equal(sha256(read('package-lock.json')),'224ec23cc46d04c51e7928d093605cbc9b8a52a2c96bc4660bcf6ecf5a8b4bb1','Dependency snapshot changed');
console.log('Evidence OK: 4 mobile estimates, 3 NVIDIA PDFs, DGX Spark hardware reference, 3 favicons, Peak '+H.PEAK_MIN+'..'+H.PEAK_MAX);
for(const [id,c] of Object.entries(H.COMPUTE)){
  assert.deepEqual(Object.keys(c.precisions),keys,id);
  assert.equal(H.rate(c.precisions[c.defaultPrecision]),c.peak,id);
  for(const [key,p] of Object.entries(c.precisions)){
    const context=id+' '+key;
    assert.ok(p.source&&p.note&&p.label,context);
    if(c.sourceUrl||c.servingId)assert.match(p.sourceUrl,https,context);
    assert.ok(['official','third-party','unknown'].includes(p.confidence),context);
    assert.equal(p.mode,'dense',context);
    assert.equal(p.unit,key==='int8'||key==='int4'&&p.label!=='FP4'?'TOPS':'TFLOPS',context);
    if(p.peak===null){
      assert.equal(p.confidence,'unknown',context);
      assert.equal(p.sparsePeak,null,context);
      if(p.modelPeak!=null){
        assert.equal(key,'int8',context);
        assert.equal(p.modelPeak,({edge:45,large:120})[id],context);
      }else assert.match(p.note,/미공개/,context);
    }else{
      assert.ok(Number.isFinite(p.peak)&&p.peak>0,context);
      assert.equal(p.confidence,c.group==='Mobile AP'?'third-party':'official',context);
      if(p.sparsePeak!==null)assert.ok(p.sparsePeak>p.peak&&Math.abs(p.sparsePeak-2*p.peak)<=1,context);
    }
  }
}
for(const [id,[memory,bw,theoreticalBw,device,precision,dense,sparse=[]]] of Object.entries(targets)){
  const c=H.COMPUTE[id],m=H.MEM[c.ram],preset=presets[c.servingId];
  const label=bw+' GB/s (이론 최대 '+theoreticalBw+' GB/s)';
  for(const entry of [c,m,preset]){
    assert.ok(entry.device?.trim()&&Number.isFinite(entry.theoreticalBw)&&entry.bw>0&&entry.bw<=entry.theoreticalBw,id);
    assert.deepEqual([entry.bw,entry.theoreticalBw,entry.device],[bw,theoreticalBw,device],id);
  }
  assert.equal(H.formatBandwidth(bw,theoreticalBw),label,id);
  assert.ok(preset.sourced.includes(label)&&m.note.includes(label),id);
  const row=docs.split('\n').find(line=>line.includes('| '+device+' |'));
  assert.ok(row?.includes(label)&&row.includes(c.sourceUrl),id+' documentation');
  if(preset.values.arch==='unified')assert.ok(row.includes('DRAM '+bw+' GB/s'),id+' applied field');
  assert.ok(Math.abs(H.effective({bw:c.bw,bwEff:70,peak:1,computeEff:100}).bw-bw*.7)<1e-9,id);
  assert.deepEqual([m.capacity,m.bw,c.defaultPrecision],[memory,bw,precision],id);
  assert.ok(m.source&&https.test(m.sourceUrl)&&['official','third-party'].includes(m.confidence),id);
  assert.deepEqual(keys.map(key=>c.precisions[key].peak),dense,id);
  assert.deepEqual(keys.map(key=>c.precisions[key].sparsePeak),keys.map((_,i)=>sparse[i]??null),id);
  assert.ok(picker.includes('value="'+c.servingId+'"')&&docs.includes(c.sourceUrl),id);
  assert.ok((preset.sourceUrls||[preset.sourceUrl]).includes(c.sourceUrl),id);
  assert.deepEqual(preset.values,['rtx5090','rtxpro6000','r9700','w7900'].includes(id)?
    {arch:'discrete',vram:memory}:{arch:'unified',host:memory,dramBW:bw},id);
}
for(const file of ['dashboard.js','hardware.js','scripts/browser.cjs','serving/ui.js']){
  assert.doesNotMatch(read(file),/[ \t]+$/m,file+' trailing whitespace');
}
console.log('Hardware OK: 17 platforms, '+Object.keys(H.COMPUTE).length+' presets × 4 precisions, Serving, Roofline and standalone synchronized');
