'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const H=require('../hardware.js');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const targets=require('../tests/hardware-targets.cjs');
const serving=vm.runInNewContext(read('serving/ui.js')+'\nJSON.stringify(GUIDED_HW_PRESETS)');
const presets=JSON.parse(serving);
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
