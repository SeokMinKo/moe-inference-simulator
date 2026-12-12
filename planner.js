'use strict';
importScripts('model.js','serving/core.js','diagnosis.js','benchmarks.js','serving/presets.js','experiments.js');
self.onmessage=({data})=>{
  try {self.postMessage(Experiments.plan(data.v,data.spec));}
  catch(e){self.postMessage({error:e.message});}
};
