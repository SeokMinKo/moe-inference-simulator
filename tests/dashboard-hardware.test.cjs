'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'), vm=require('node:vm');
const {parseHTML}=require('linkedom');

function dashboard(query=''){
  const {document,HTMLSelectElement,HTMLInputElement}=parseHTML(fs.readFileSync('index.html','utf8'));
  // Linkedom lacks native select setters, input validation and layout observers.
  Object.defineProperties(HTMLSelectElement.prototype,{
    value:{configurable:true,get(){return this._value??this.options[0]?.value??'';},set(value){this._value=String(value);}},
    selectedOptions:{configurable:true,get(){return [...this.options].filter(o=>o.value===this.value);}}
  });
  Object.defineProperty(HTMLInputElement.prototype,'validity',{configurable:true,get:()=>({valid:true})});
  const location=new URL('https://example.org/'+query);
  const scope=vm.createContext({
    document,location,URL,URLSearchParams,NodeFilter:{SHOW_TEXT:4},console,
    history:{replaceState(_state,_title,url){location.search=url;}},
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
