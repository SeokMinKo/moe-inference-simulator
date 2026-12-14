'use strict';
// Optional adapter mounted by the full Inference Lab distribution.
// Keep native Colibri immutable. The original scenario is evaluated in a separate worker.
(()=>{
 const source=new URLSearchParams(location.search);
 const origin=new URLSearchParams(source.get('fromLab'));
 const get=id=>document.getElementById(id);
 const root=document.createElement('section');
 root.className='panel labBridge';
 root.id='labBridge';
 get('guidedWorkflow').before(root);
 const workflow=[get('guidedWorkflow'),get('actionToolbar'),document.querySelector('.wrap > .grid')].filter(Boolean);
 const custom=origin.get('model')==='custom';
 const available=get('presetSummary').textContent.startsWith('Inference Lab · 통합');
 const original=Object.fromEntries(origin.entries());
 let worker,current,alternative=null;
 const n=(x,d=3)=>Number.isFinite(x)?x.toLocaleString('en-US',{maximumFractionDigits:d}):'—';
 root.innerHTML=`<div class="lb-head"><h2>SSD Serving · 동일 조건 분석</h2><span>통합 모델 · 고정 배치 · 추정</span></div>
   <div class="lb-fields">
   <label>메모리 GB<input type="number" id="lb-memory" min="1" max="4096" step="any"></label>
   <label>저장장치 GB/s<input type="number" id="lb-ssdBW" min=".05" max="3072" step="any"></label>
   ${custom?'<label>Repick · tok<input type="number" id="lb-repick" min="1" max="65536"></label><label>Predictor · M<input type="number" id="lb-predictor" min="0" max="100000" step="any"></label>':''}
   <button id="lb-run">동일 조건 재계산</button><a id="lb-apply">통합 화면에 적용</a></div>
   <p id="lb-status" role="status">조건 확인 중…</p><div id="lb-output"></div>
   <div class="lb-fields"><button id="lb-alt" aria-expanded="false" disabled>Colibri 별도 정책 열기</button>
     <button id="lb-fit" hidden>메모리 조정</button><button id="lb-reset">보낸 조건 복원</button></div>
   <p class="note">위 계산은 원래 라우팅·연산·KV·I/O 정책을 유지합니다. 아래 Colibri는 토큰별 개별 라우팅, 평균 KV, PLE 전체 상주, 추가 런타임 예약 3.8 GB와 별도 연산 시간을 사용합니다. 통합 모델의 Predictor·Repick·fio·중첩 설정은 Colibri에 적용되지 않습니다.</p>`;
 const fields=Array.from(root.querySelectorAll('input'));
 const toggle=open=>{
  for(const node of workflow)node.classList.toggle('lb-closed',!open);
  get('lb-alt').setAttribute('aria-expanded',String(open));
  get('lb-alt').textContent=open?'Colibri 닫기':'Colibri 별도 정책 열기';
 };
 toggle(false);
 get('lb-alt').onclick=()=>toggle(get('lb-alt').getAttribute('aria-expanded')!=='true');
 function paint(){
   if(!current)return;
   const c=current,a=alternative&&!alternative.error&&alternative.mode==='colibri'?alternative:null;
   const p=a?.prefillBreakdown,cache=a?.c?.dcache??c.altCache;
   const line=(name,x,y)=>'<tr><th>'+name+'</th><td>'+x+'</td><td>'+y+'</td></tr>';
   const warn=!available?'Colibri 입력 범위를 벗어났습니다. 통합 모델만 표시합니다.':
     c.blocked?'Colibri 고정 용량 '+n(c.fixed,2)+' GB로 용량 부족이 예상됩니다. 통합 모델은 기존 배치를 유지합니다.':
     'Colibri의 다른 가정으로 비교하려면 아래에서 별도 정책을 열고 실행하세요.';
   get('lb-status').textContent=alternative?.error?'Colibri 실행 결과 · '+alternative.error:!c.feasible?'통합 모델의 필수 용량이 부족합니다.':a?'두 모델의 실행 결과입니다. TTFT와 읽기량의 차이를 확인하세요.':warn;
   const ratio=(x,y)=>x>0&&Number.isFinite(y)?n(y/x,2)+'배':'—';
   get('lb-output').innerHTML=`<div class="lb-metrics">
     <div>요청당 Decode<b>${n(c.per,2)} tok/s</b></div><div>첫 토큰<b>${n(c.ttft)} s</b></div>
     <div>선택당 읽기<b>${n(c.mb)} MB</b></div><div>P99 간격<b>${n(c.p99)} ms</b></div></div>
     <div class="lb-table"><table><thead><tr><th>분석 조건</th><th>통합 모델</th><th>Colibri · ${a?'실행값':'실행 전 예상'}</th></tr></thead><tbody>
      ${line('Expert 캐시 GB',n(c.cache),available?n(cache):'—')}
      ${line('첫 선택 포함 갱신',n(c.count,0),'토큰별 독립 라우팅')}
      ${line('Prefill 읽기 GB',n(c.firstRead,4),n(p?.storageGB,4))}
      ${line('Decode 읽기 GB',n(c.decodeRead,4),n(a?.decodeStorageGB,4))}
      ${line('TTFT · s',n(c.ttft),a?n(a.ttft/1000):'—')}
      ${line('전체 출력 tok/s',n(c.total,2),n(a?.serving?.throughputTPS,2))}
     </tbody></table></div>
     ${a?'<p class="lb-delta">Colibri의 Prefill 읽기 '+ratio(c.firstRead,p?.storageGB)+' · TTFT '+ratio(c.ttft,a.ttft/1000)+' · Expert 캐시 차이 '+n(cache-c.cache)+' GB. 통합 모델은 청크별로 필요한 Expert를 모아서 읽고 Colibri는 캐시에서 밀려난 Expert의 반복 접근까지 계산합니다. Colibri Prefill 연산 '+n(p?.computeMs/1000)+' s · 저장장치 '+n(p?.storageMs/1000)+' s. 두 경로는 겹칠 수 있습니다.</p>':''}
     ${c.burstRows.length?'<details><summary>읽기 발생 토큰 · 최대 128개</summary><div class="lb-table"><table><thead><tr><th>출력 토큰</th><th>토큰 간격 ms</th><th>읽기 MB</th></tr></thead><tbody>'+c.burstRows.map(r=>line(n(r[0]),n(r[1]),n(r[2]))).join('')+'</tbody></table></div></details>':''}`;
 }
 function run(){
   worker?.terminate();current=null;alternative=null;toggle(false);
   get('lb-alt').disabled=true;get('lb-fit').hidden=true;
   get('lb-apply').removeAttribute('href');get('lb-output').textContent='';
   const v={...original};
   for(const f of fields){if(!f.value||!f.checkValidity()){f.reportValidity();get('lb-status').textContent='입력 범위를 확인하세요.';return;}v[f.id.slice(3)]=f.value;}
   const same=fields.every(f=>Number(f.value)===Number(original[f.id.slice(3)]));
   const changed=new URLSearchParams(v);changed.delete('plan');changed.set('view','storage');
   get('lb-status').textContent='계산 중…';
   const w=worker=new Worker('../planner.js');
   w.onerror=()=>{get('lb-status').textContent='통합 계산을 시작할 수 없습니다.';w.terminate();};
   w.onmessage=({data})=>{
     w.terminate();if(w!==worker)return;
     if(data.error){get('lb-status').textContent=data.error;return;}
     current=data;paint();
     get('lb-apply').href='../?'+changed;
     get('lb-alt').disabled=!same||!available;
     if(!same)get('lb-status').textContent='통합 모델에 변경을 적용했습니다. 변경한 조건으로 Colibri도 비교하려면 통합 화면에 적용 후 다시 이동하세요.';
     if(data.min>Number(v.memory)&&data.min<=4096){
       get('lb-fit').hidden=false;get('lb-fit').textContent=data.min+' GB로 통합 화면에서 확인';
       get('lb-fit').onclick=()=>{changed.set('memory',data.min);location.href='../?'+changed;};
     }
   };
   w.postMessage({kind:'bridge',v});
 }
 function reset(){fields.forEach(f=>f.value=original[f.id.slice(3)]);run();}
 fields.forEach(f=>f.oninput=()=>{
   worker?.terminate();worker=null;current=null;alternative=null;
   get('lb-status').textContent='입력이 바뀌었습니다. 다시 계산하세요.';get('lb-output').textContent='';
   get('lb-alt').disabled=true;get('lb-fit').hidden=true;get('lb-apply').removeAttribute('href');toggle(false);
 });
 get('lb-reset').onclick=reset;get('lb-run').onclick=run;
 get('run').addEventListener('click',()=>{
   if(!current)return;
   alternative=lastResult;paint();
   root.scrollIntoView({block:'start'});
 });
 get('guidedControls').addEventListener('input',()=>{
   if(!current)return;
   alternative=null;paint();get('lb-status').textContent='Colibri 설정이 수정되었습니다. 다시 실행하면 변경된 정책과 비교합니다.';
 });
 reset();
})();
