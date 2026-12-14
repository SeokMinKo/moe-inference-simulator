const {parseHTML}=require('linkedom');const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
function boot(query='',file='batch.html'){
 const {window}=parseHTML(fs.readFileSync(path.join(root,file),'utf8')),document=window.document;
 // linkedom does not implement writable select.value / timer scheduling.
 for(const n of document.querySelectorAll('select')){let val=n.querySelector('option[selected]')?.getAttribute('value')||n.querySelector('option')?.getAttribute('value')||'';Object.defineProperty(n,'value',{get:()=>val,set:x=>val=String(x)});}
 let next=0;const timers=new Map();
 const location=new URL('https://example.org/batch.html'+query);
 const history={replaceState(_s,_t,url){location.href=new URL(url,location).href;}};
 const c=vm.createContext({document,location,history,URLSearchParams,Event:window.Event,matchMedia:()=>({matches:false}),console,setTimeout:fn=>{const id=++next;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id)});
 for(const n of document.querySelectorAll('script')){
   const src=n.getAttribute('src');
   vm.runInContext(src?fs.readFileSync(path.join(root,src),'utf8'):n.textContent,c,{filename:src||file});
 }
 const el=id=>document.getElementById('lab-'+id);const set=(id,v)=>{el(id).value=String(v);el(id).dispatchEvent(new window.Event(el(id).tagName==='SELECT'?'change':'input'));};
 const click=id=>el(id).dispatchEvent(new window.Event('click'));const tick=()=>{const tasks=[...timers.values()];timers.clear();tasks.forEach(fn=>fn());};
 return {document,location,window,el,set,click,tick,timers};
}
module.exports={boot};
