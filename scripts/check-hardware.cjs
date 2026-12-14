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
  sm8850:["https://arxiv.org/html/2606.13740v1"],
  sm8750:["https://arxiv.org/html/2606.13740v1"],
  dimensity9500:["https://nanoreview.net/en/soc/mediatek-dimensity-9500"],
  a19pro:["https://en.wikipedia.org/wiki/Apple_A19","https://nanoreview.net/en/soc/apple-a19-pro"],
  spark:["https://docs.nvidia.com/dgx/dgx-spark/hardware.html"],
  thor:["https://developer.nvidia.com/downloads/assets/embedded/secure/jetson/thor/docs/jetson-thor-series-modules-datasheet_ds-11945-001.pdf"],
  rtx5090:["https://images.nvidia.com/aem-dam/Solutions/geforce/blackwell/nvidia-rtx-blackwell-gpu-architecture.pdf"],
  rtxpro6000:["https://www.nvidia.com/content/dam/en-zz/Solutions/design-visualization/quadro-product-literature/pdf/NVIDIA-RTX-Blackwell-PRO-GPU-Architecture-v1_1.pdf"]
};
assert.equal(H.COMPUTE.a19pro.bw,9.6*64/8);
assert.match(H.COMPUTE.thor.precisions.int8.note,/각주 5/);
assert.equal(H.rate(H.COMPUTE.thor.precisions.fp16),null);
assert.match(H.COMPUTE.rtxpro6000.precisions.int4.note,/4,000 TOPS sparse/);
const mobile=require('../serving/mobile-ap-roofline.js').MOBILE_AP_HARDWARE;
function checkEvidence(id,entry){
  assert.ok(evidence[id],id+' missing approved numeric references');
  assert.match(entry.sourceUrl,https,id);
  assert.deepEqual(entry.evidenceUrls,evidence[id],id);
  assert.match(entry.bandwidthNote,/GB\/s/,id);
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
    checkEvidence(id,presets[c.servingId]);
    assert.equal(presets[c.servingId].bandwidthNote,c.bandwidthNote,id);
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
for(const [id,key] of [['dimensity9500','dimensity_9500'],['a19pro','apple_a19_pro']]){
  checkEvidence(id,mobile[key]);
  assert.equal(mobile[key].bandwidthNote,H.COMPUTE[id].bandwidthNote);
  assert.equal(mobile[key].memory.theoreticalGBs,H.COMPUTE[id].bw);
  assert.equal(mobile[key].npu.peak.int8TOPS,H.COMPUTE[id].peak);
}
for(const html of [roof,read('batch.html'),batch]){
  assert.equal(html.split('</head>')[0].split('<link rel="icon" href="data:,">').length,2,'Use one inline favicon');
}
assert.deepEqual([H.PEAK_MIN,H.PEAK_MAX],[0.01,100000]);
assert.deepEqual(require('../diagnosis.js').limits.peak,[H.PEAK_MIN,H.PEAK_MAX]);
assert.ok(roof.includes('id="peak-override" type="number" min="'+H.PEAK_MIN+'" max="'+H.PEAK_MAX+'"'));
assert.ok(read('silicon.js').includes(H.COMPUTE.halo.sourceUrl));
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
for(const [id,[memory,bw,precision,dense,sparse=[]]] of Object.entries(targets)){
  const c=H.COMPUTE[id],m=H.MEM[c.ram],preset=presets[c.servingId];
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
