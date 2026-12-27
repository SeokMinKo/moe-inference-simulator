'use strict';
function insightPanels({num,table,tr,panel,info,escape,pct}) {
 const X=Experiments;
 const fieldNames={memory:'DRAM · GB',bw:'DRAM · GB/s',peak:'연산 · TOPS',ssdBW:'저장장치 · GB/s',hitPct:'Expert hit · %',lat:'지연 상한 · µs',repick:'Repick · tok'};
 const fieldName=(k,v)=>k==='peak'?'연산 · '+Hardware.unit(v):fieldNames[k];
 const cards=rows=>'<div class="facts">'+rows.map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join('')+'</div>';
 function sensitivity(v,r){
   if(!r.decode.tps)return '';
   const d=r.decode, phys=Lab.diagnose(v,false).decode;
   const options=X.sensitivity(v);
   return panel('Decode 병목 확인','<small>물리 모델 · 한 항목씩 +10%</small>',
    cards([['I/O 서비스',num(d.ioMs,3)+' ms'],['숨겨진 시간',num(d.ioMs-d.exposedSec*1000,3)+' ms'],
      ['노출된 대기',num(d.exposedSec*1000,3)+' ms'],['스텝 대비 대기',pct(d.exposedSec/d.seconds)]])+
    table(['변경 항목','기존 → 변경','요청당 tok/s','개선율','TTFT · s'],options.map(o=>tr([
      o.key==='ssdBW'?X.device(v)+' · GB/s':fieldName(o.key,v),num(v[o.key])+' → '+num(o.value,3),
      num(o.per),(o.gain>0?'+':'')+num(o.gain,2)+'%',num(o.first,3)])).join(''))+
    info('기준 '+num(phys.tps/v.batch)+' tok/s · 연산과 DRAM은 겹칠 수 있습니다. 연산·DRAM·저장장치의 전체 서비스 시간을 비교해 병목을 판정합니다. 노출된 대기는 중첩 후 남는 시간을 보여 주는 보조 지표입니다. 상한에서는 변경 폭이 작아질 수 있습니다.'+
      (v.randomBW?' 저장장치 속도를 바꾸면 랜덤 읽기 상한도 같은 비율로 변경됩니다.':'')+
      (v.curve?' fio 측정 범위 안에서는 측정 대역폭이 상한으로 적용됩니다.':'')));
 }
 function burst(v,r){
   const b=X.bursts(v,r); if(!b)return '';
   const sizes=b.events.map(e=>tr([e.kind==='ple-read'?'PLE':'Expert',num(e.requests),num(e.bytes/1000,3),num(e.qd),num(Math.min(v.randomBW||v.ssdBW,v.ssdBW,Hardware.effective(v).bw,e.measurement?.bw??Infinity),4),
     e.measurement?num(e.measurement.bytes/1024,2)+' KiB / QD '+e.measurement.qd:
       e.extrapolated?num(e.extrapolated.bytes/1024,2)+' KiB / QD '+e.extrapolated.qd+' · 외삽 제외':'가정값',
     ...['p95','p99','p999'].map(k=>num(e.measurement?.[k],2))])).join('');
   const period=b.period===1?'매 Decode':'첫 선택 포함 · '+b.period+'토큰 주기';
   return panel('순간 읽기 · Decode', '<small>'+period+'</small>',
     cards([['선택 횟수',num(b.count)+' 회'],['선택 1회당 읽기',num(b.mb,4)+' MB'],['한 번의 서비스',num(b.ms,3)+' ms'],
       ['최대 동시 명령 추정',num(b.qd)],...[1,10,100].map(w=>[w+' ms 최대 평균',num(b.peak[w],4)+' GB/s']),
       ['전송 구간 처리율',num(b.peakIOPS,1)+' IOPS']])+
     (b.period>1?info('관측된 가장 짧은 선택 간격 '+(b.minGap==null?'—':num(b.minGap,2)+' ms')+' · 다음 선택 전 필요한 선행 토큰 수 약 '+num(Math.ceil(b.ms/(b.normal?.mean||r.itl.mean)))+'개 (일반 간격 기준). 실제 사전 예측 가능 여부는 별도입니다.'):'')+
     (sizes?table(['종류','명령/회','평균 KB','QD 상한','적용 GB/s','fio 근접점','P95 µs','P99 µs','P99.9 µs'],sizes)+
      info('선택 시점부터 서비스 시간에 걸쳐 균등하게 전송한다고 가정한 이동 구간 최대값입니다. QD는 동시 명령 수의 상한입니다. 지연 백분위는 fio 호스트 완료 지연이며 NAND 내부 실측값은 제공하지 않습니다.'):''));
 }
 function tails(v,r){
   const b=X.bursts(v,r);if(!b)return '';
   const row=(label,s)=>s?tr([label,num(s.count),num(s.p50,3),num(s.p95,3),num(s.p99,3),num(s.max,3)]):'';
   return panel('토큰 지연 분포','<small>분석 ITL · ms</small>',
     table(['구간','표본','P50','P95','P99','Max'],row('전체',r.itl)+(b.period>1?row('유지',b.normal)+row('첫 선택·재선택',b.refresh):''))+
     (r.itl.count<1000 || b.count<10?'<p class="attention">표본 주의 · P99 위쪽에 최대 '+Math.floor(r.itl.count/100)+'개 간격만 남습니다. 드문 지연은 Max와 선택 구간에서 함께 확인하세요.</p>':'')+
     '<div class="tools"><button id="stress">합성 지연 32회 반복</button><small>기준 seed '+v.seed+' · '+v.shockPct+'% 확률로 '+v.shockMs+' ms 추가</small></div><div id="stress-report" role="status"></div>');
 }
 function transfer(v,r,action){
   const a=X.bridge(v,r);
   return panel('SSD Serving · 이동 전 확인',action,
     table(['정책','통합 모델','Colibri 기본 정책'],[
       tr(['Expert 캐시 GB',num(r.cache,3),num(a.altCache,3)]),
       tr(['PLE 상주 GB',num(r.table*(1-r.tableMiss),3),num(r.table,3)]),
       tr(['예약 및 런타임 GB',num(v.workspace),num(v.workspace+3.8)]),
       tr(['Expert 교체',v.model==='custom'?v.repick+' tok · '+v.predictor+'M':'토큰 단위','독립 라우팅 · Predictor 제외']),
       tr(['Prefill 읽기','청크별 미상주 합집합','반복 miss 재적재']),
       tr(['연산',num(Hardware.effective(v).peak)+' '+Hardware.unit(v),'토큰·Expert별 시간'])].join(''))+
     (a.blocked?'<p class="attention">Colibri 용량 부족 예상 · KV 제외 고정 '+num(a.fixed,2)+' GB / 장착 '+v.memory+' GB. 통합 모델을 유지하거나 메모리를 늘리세요.</p>':'')+
     ((a.min>v.memory&&a.min<=4096)?'<button data-cap="'+a.min+'">Colibri 기본 예산 기준 '+a.min+' GB 적용</button>':'')+
     info('Colibri는 메모리의 80% 내에서 캐시를 배정합니다. 표의 캐시 추정값은 KV와 예약 용량을 차감한 값입니다. SSD Serving을 열면 통합 모델의 고정 배치·Repick·I/O 설정을 그대로 씁니다. Colibri를 따로 실행하면 배치를 동시 요청 수로 해석합니다.'));
 }
 function advice(a,v){
   if(!a)return '';
   const rows=a.floors.map(x=>tr([fieldName(x.key,v),x.na?'해당 없음':x.value==null?'미충족':num(x.value,3),
     x.na?(x.key==='hitPct'?'Expert 전체 상주':v.curve?'fio 곡선 사용 시 지연 역산 생략':'전송 없음'):'<details><summary>'+x.candidates.length+'개 후보</summary>'+x.candidates.map(n=>num(n,3)).join(', ')+'</details>'])).join('');
   const base=a.changes[0].per;
   const ranked=a.changes.slice(1).sort((x,y)=>(y.per||0)-(x.per||0)||(x.first??Infinity)-(y.first??Infinity));
   return '<div class="advice"><h3>목표를 만족하는 조건별 한계</h3>'+
     info('기준 '+v.memory+' GB · '+v.ssdBW+' GB/s · '+v.peak+' '+Hardware.unit(v)+'. 다른 값은 고정하고 한 항목만 바꾼 후보 중 최소값입니다. 지연은 허용 최대값입니다. 각 행을 동시에 적용하면 성능이 달라집니다.')+
     table(['항목','조건별 한계','탐색 범위'],rows)+
     info('지연 상한은 매 처리 차수에 같은 지연을 적용한 후보 중 최대값입니다. 실제 P99는 분포 측정이 필요합니다. '+(a.lead==null?'':('목표 속도 기준 선행 거리 '+num(a.lead)+'토큰. '))+(v.model==='custom'?'Repick은 품질 평가 없이 목표를 만족하는 가장 짧은 주기입니다.':'')+'')+
     '<h3>개선 효과 순위</h3>'+table(['변경','요청당 tok/s','개선율','TTFT · s','목표'],[a.changes[0],...ranked].map(x=>tr([x.name,num(x.per),base&&x.per?num((x.per/base-1)*100,1)+'%':'—',num(x.first,3),x.ok?'충족':'미충족'])).join(''))+
     info('저장장치 교체 행은 사용자 fio 측정값을 제외한 예시입니다. '+ranked.filter(x=>x.patch.ssdBW).map(x=>x.name+' · '+x.patch.ssdBW+' GB/s, '+x.patch.lat+' µs, QD '+x.patch.qd+', '+x.patch.readKB+' KB').join(' / '))+'</div>';
 }
 return {sensitivity,burst,tails,transfer,advice};
}
