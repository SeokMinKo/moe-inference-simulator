'use strict';
importScripts('io-profile.js','model.js','serving/core.js','hardware.js','diagnosis.js','benchmarks.js','serving/presets.js','experiments.js');
self.onmessage=({data})=>{
  try {
    if(data.kind==='repeat')self.postMessage(Experiments.repeats(data.v,Lab.diagnose(data.v),32));
    else if(data.kind==='bridge'){
      const v=Object.fromEntries(Object.entries(Lab.defaults).map(([key,d])=>
        [key,typeof d==='number'?Number(data.v[key]??d):String(data.v[key]??d)]));
      self.postMessage(Experiments.bridge(v));
    }
    else self.postMessage(Experiments.plan(data.v,data.spec));
  }
  catch(e){self.postMessage({error:e.message});}
};
