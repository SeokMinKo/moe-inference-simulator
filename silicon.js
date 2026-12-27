'use strict';
// System-level data paths, independent of the latency estimator.
// All capacities are decimal GB. Chip geometry is illustrative.
const Board=(()=>{
const hardware={
 halo:{pkg:'Ryzen AI Max+ 395',cpu:'Zen 5',cores:'16 cores',gpu:'Radeon 8060S',lanes:'RDNA 3.5 · 40 CU',aux:'XDNA 2',mem:'LPDDR5X',link:'PCIe 4.0',bus:'256-bit',media:'NVMe SSD',fabric:'SoC fabric',ref:'https://www.amd.com/en/products/processors/laptop/ryzen/ai-300-series/amd-ryzen-ai-max-plus-395.html'},
 spark:{pkg:'NVIDIA GB10',cpu:'Arm CPU',cores:'20 cores',gpu:'Blackwell GPU',lanes:'Tensor Cores · Gen 5',aux:'Arm host',mem:'LPDDR5X',link:'PCIe',bus:'256-bit',media:'NVMe SSD',fabric:'GB10 fabric',ref:'https://docs.nvidia.com/dgx/dgx-spark/hardware.html'},
 edge:{pkg:'Mobile SoC',cpu:'Host CPU',cores:'Control',gpu:'AI accelerator',lanes:'Matrix engine',aux:'Host',mem:'LPDDR',link:'UFS host',bus:'Shared',media:'UFS flash',fabric:'SoC fabric'},
 large:{pkg:'Unified processor',cpu:'Host CPU',cores:'Control',gpu:'AI accelerator',lanes:'Matrix engine',aux:'Host',mem:'DRAM',link:'PCIe',bus:'Shared',media:'NVMe SSD',fabric:'SoC fabric'}
};
const kinds={weight:'#80baff',kv:'#55d7c3',write:'#bc9afe',ssd:'#f6c472'};
const level={idle:'#8e9aab',low:'#78b6ff',medium:'#f7c769',high:'#ff8383'};
const nTimes=(n,draw)=>Array.from({length:n},(_,k)=>draw(k)).join('');
const box=(x,y,w,h,fill,stroke='none',r=3)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}"/>`;
const path=(d,c,width=1)=>`<path d="${d}" stroke="${c}" fill="none" stroke-width="${width}"/>`;
const txt=(x,y,value,size=16,fill='#e5e9f2',weight=500,anchor='start')=>`<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" font-weight="${weight}" fill="${fill}">${presetHtml(value)}</text>`;
const mid=(x,y,s,sz=15,c='#e2e6ec',wt=550)=>txt(x,y,s,sz,c,wt,'middle');
const move=(x,y,content)=>`<g transform="translate(${x},${y})">${content}</g>`;
const pin=(x,y)=>`<circle cx="${x}" cy="${y}" r="3.1" fill="#0d131c" stroke="#9a8865" stroke-width="1.4"/>`;
function defs(){
 const gradient=(id,a,b)=>`<linearGradient id="${id}" x1="0%" y1="0%" x2="100%" y2="90%"><stop stop-color="${a}"/><stop offset="100%" stop-color="${b}"/></linearGradient>`;
 return `<defs>
 ${gradient('substrate','#25404a','#102426')+gradient('silicon','#363d50','#171d27')+gradient('flash-die','#363b47','#141821')+gradient('accelerator','#253453','#171d32')+gradient('fabric','#31364b','#202435')+gradient('metal','#d8bc7d','#796341')+gradient('plate','#252934','#161923')}
 <pattern id="solder" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="1.15" fill="#97b4cb" opacity=".34"/></pattern>
 <pattern id="mesh" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 0H6V6" fill="none" stroke="#d0e6ff" opacity=".18"/></pattern>
 <pattern id="traces" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M0 1h9l6 6v13M0 5h7l4 4v11" fill="none" stroke="#7bd0bc" stroke-width=".65" opacity=".18"/></pattern>
 <pattern id="bank" width="7" height="11" patternUnits="userSpaceOnUse"><rect width="5.6" height="9.5" x=".5" y=".5" rx=".8" fill="#64728a" opacity=".65"/><path d="M1 3H5M1 5H5M1 7H5" stroke="#889bba" stroke-width=".5"/></pattern>
 <pattern id="slice" width="14" height="14" patternUnits="userSpaceOnUse"><path d="M1 1H7V7H1Z M9 1H13V13H9Z M1 9H7V13H1Z" fill="#daedff" opacity=".23"/></pattern>
 ${Object.entries(kinds).map(([k,c])=>`<marker id="end-${k}" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto" viewBox="0 0 6 6"><path d="M0 0L6 3L0 6L1.5 3Z" fill="${c}"/></marker>`).join('')}
 </defs>`;
}
function lane(kind,d,active=true){
 const color=kinds[kind];
 return `<g class="signal ${active?'energized':'empty'}" data-line="${kind}">
 <path d="${d}" stroke="${active?color:'#667081'}" fill="none" stroke-width="2.1" stroke-linejoin="round" opacity="${active?'.85':'.52'}" ${active?'marker-end="url(#end-'+kind+')"':'stroke-dasharray="4 5"'}/>
 ${active?`<path d="${d}" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-dasharray="6 56" class="packet"/>`:''}
 </g>`;
}
function chip(x,y,w,h,label,sub){
 return move(x,y,
 box(0,3,w,h,'#10151d','#070a0e',4)+box(0,0,w,h,'url(#flash-die)','#68768a',4)+
 box(4,4,w-8,h-8,'url(#mesh)','#3a4654',2)+
 `<circle cx="8" cy="8" r="2" fill="#929fb1"/>`+mid(w/2,h/2+1,label,15,'#f2f3fa',620)+mid(w/2,h/2+15,sub,11.5,'#9baaca',600)
 );
}
function flash(h,v,read,f,fmt){
 const mobile=Hardware.device(v)==='UFS';
 if(mobile){
  // Functional cutaway of a soldered flash package with stacked NAND.
  let b=box(0,80,260,158,'#070911','none',12)+box(0,76,260,158,'#192a35','#517286',12)+box(5,81,250,148,'url(#solder)','none',10);
  b+=box(11,87,238,136,'url(#substrate)','#608389',8)+box(13,89,234,132,'url(#traces)');
  b+=nTimes(6,j=>path('M135 '+(115+j*10)+'h-14l-15 12h-16','#75b4a8',1.5));
  b+=nTimes(4,j=>box(136-j*4,120-j*4,100,75,'url(#silicon)','#7686a1',4));
  b+=box(128,113,92,65,'url(#mesh)')+mid(174,142,'NAND',17,'#ecf3ff',650)+mid(174,163,'STACK',13,'#bac5d6',600);
  b+=nTimes(12,j=>box(30+j*6,116,3,84,'url(#metal)','none',1));
  b+=chip(28,122,75,70,'UFS','CTRL')+pin(19,95)+pin(240,95)+pin(240,215)+pin(19,215);
  b+=mid(179,213,'BGA',12,'#b8cccb');
  b+=read?lane('ssd','M27 158H1'):'';
  return txt(0,29,v.offload==='ufs5'?'UFS 5.0':'UFS package',21,'#eff4ff',620)+txt(258,29,fmt(f.ssd.share*100,1)+'%',18,level[f.ssd.level],620,'end')+
  txt(1,54,fmt(v.ssdBW)+' GB/s  ·  QD '+v.qd+'  ·  '+fmt(v.lat)+' µs',15,'#afbaca')+b;
 }
 let board=box(1,81,258,157,'#060b0f','none',9)+box(0,76,258,157,'url(#substrate)','#548276',8)+box(0,76,258,157,'url(#traces)','none',8);
 board+=nTimes(14,i=>box(1,87+i*10,22,6,'url(#metal)','none',.75));
 board+=nTimes(7,i=>path(`M147 ${91+i*6}h-14l-21 21h-12M147 ${213-i*6}h-14l-21 -21h-12M50 ${137+i*6}h-26`,'#579a89',1.45));
 board+=chip(142,89,100,57,'NAND','FLASH')+chip(142,161,100,57,'NAND','FLASH');
 board+=nTimes(14,i=>box(44+i*5,110,2.4,92,'#9a9582','#362d20',.7));
 board+=chip(38,116,78,80,Hardware.device(v)==='HBF'?'HBF':'NVMe','CTRL');
 board+=nTimes(5,i=>box(43+i*15,93,9,6,'#7c6956','#c4b89b',1)+box(43+i*15,209,9,6,'#7c6956','#c4b89b',1));
 board+=pin(250,84)+pin(250,224)+pin(33,84)+pin(33,224);
 return txt(1,29,h.media,21,'#eff4ff',620)+txt(258,29,fmt(f.ssd.share*100,1)+'%',18,level[f.ssd.level],620,'end')+
 txt(1,54,fmt(v.ssdBW)+' GB/s  ·  QD '+v.qd+'  ·  '+fmt(v.lat)+' µs',15,'#afbaca')+board+
 (read?lane('ssd','M37 158H1'): '');
}
function ram(h,v,f,fmt){
 let s=txt(0,29,h.mem,21,'#eff4ff',620)+txt(258,29,fmt(f.dram.share*100,1)+'%',18,level[f.dram.level],620,'end')+
 txt(0,54,fmt(v.memory)+' GB  ·  '+h.bus+'  ·  '+fmt(v.bw)+' GB/s',15,'#afbaca');
 s+= box(0,81,260,157,'#060b0f','none',8)+box(0,76,260,157,'url(#plate)','#485974',8)+box(4,81,252,148,'url(#solder)');
 for(let i=0;i<4;i++){
 const x=17+i*60;
 s+=box(x,88,48,132,'#0d1118','#616e85',4);
 s+=box(x+4,92,40,124,'url(#silicon)','#303644',3);
 s+=box(x+8,98,32,46,'url(#bank)','#44516d',1)+box(x+8,166,32,45,'url(#bank)','#44516d',1);
 s+=mid(x+24,160,'DRAM',11,'#dae8ff',600);
 s+=nTimes(8,k=>box(x+4+k*5,84,2,3,'#bda26e')+box(x+4+k*5,221,2,3,'#bda26e'));
 }
 return s;
}
function ledger(x,y,width,heading,rows,compact){
 const gap=compact?32:27;
 return move(x,y,txt(0,0,heading,compact?16:14,'#a5afc0',600)+
 rows.map(([k,s,c],i)=>{const cy=gap*(i+1);return path('M0 '+(cy-19)+'H'+width,'#2d3540')+txt(0,cy,k,compact?16:15,'#aeb9c9')+txt(width,cy,s,compact?16:15,c||'#e8edf8',550,'end')}).join(''));
}
function soc(h,v,r,f,fmt){
 let s=box(1,5,480,392,'#060910','#10151e',14)+box(0,0,480,392,'url(#substrate)','#5d8389',14)+box(6,6,468,380,'url(#solder)','#476174',9);
 s+=nTimes(42,i=>box(32+i*10,5,5,4,'url(#metal)','none',1)+box(32+i*10,383,5,4,'url(#metal)','none',1));
 s+=nTimes(33,i=>box(5,34+i*10,4,5,'url(#metal)','none',1)+box(471,34+i*10,4,5,'url(#metal)','none',1));
 s+=pin(15,15)+pin(465,15)+pin(15,377)+pin(465,377);
 s+=box(19,16,442,359,'#111722','#798896',8)+box(23,20,434,351,'url(#plate)','#343c49',6);
 s+=txt(34,45,h.pkg,20,'#edf0fe',650)+txt(445,45,'COMPUTE  '+fmt(f.compute.share*100,1)+'%',15,level[f.compute.level],600,'end');
 s+=box(33,59,414,61,'url(#silicon)','#50617b',4)+txt(45,83,h.cpu,17,'#d8e3ff',600)+txt(45,104,h.cores,14,'#b2c0d6');
 const count=v.system==='halo'?8:v.system==='spark'?10:6;
 const corePitch=214/count;
 s+=nTimes(count*2,i=>{
  const x=134+(i%count)*corePitch,y=66+Math.floor(i/count)*24;
  return box(x,y,corePitch-4,20,'#564337','#ae865a',1)+box(x+2,y+2,corePitch-8,16,'url(#slice)','none',1)
 });
 s+=box(353,66,85,46,'#242839','#5e6583',3)+mid(396,85,h.aux,14,'#e1dfeb')+mid(396,103,v.system==='halo'?'NPU':'Control',13,'#adb7ce');
 s+=nTimes(6,i=>path(`M${168+i*10} 121v15 M${268+i*10} 121v15`,'#8e98b0',1.2));
 s+=box(33,137,104,101,'#1a2a32','#4e6f75',4)+mid(85,160,h.link,15,'#ccdedf')+mid(85,186,'I/O · DMA',16,'#e7ffff',600)+mid(85,221,'Host port',13,'#9db5b8');
 s+=box(149,137,177,101,'url(#fabric)','#535c78',4)+mid(237,162,h.fabric,17,'#edeaff',600)+mid(237,221,'Shared memory',15,'#b5b5d4');
 s+=box(339,137,108,101,'#1b3038','#488685',4)+mid(393,160,'Memory',16,'#d0efeb',600)+mid(393,181,'controller',15,'#ccdadb')+mid(393,222,'PHY',13,'#9eccc8');
 s+=nTimes(7,i=>path(`M137 ${151+i*12}h12m177 0h13`,'#596579',1.6));
 s+=lane('ssd','M0 158H25L42 175V198H137L153 182H321L338 198H428V191H456L467 158H480',f.ssd.gb>0);
 s+=box(33,264,414,97,'url(#accelerator)','#616b95',4)+txt(45,290,h.gpu,17,'#e5eaff',620)+txt(45,314,h.lanes,14,'#bfc8e2')+txt(45,340,fmt(v.peak)+' '+Hardware.unit(v),16,'#e4ebff',600);
 s+=box(193,273,244,79,'#101828','#495785',3);
 const tiles=v.system==='halo'?10:v.system==='spark'?6:8;
 const pitch=232/tiles;
 s+=nTimes(tiles*4,i=>{
  const x=201+(i%tiles)*pitch,y=280+Math.floor(i/tiles)*17;
  return box(x,y,pitch-4,13,'#384f7b','#6787bc',1.2)+box(x+1,y+1,pitch-6,11,'url(#slice)','none',1.2)
 });
 return s;
}


function schematic(v,r,p,f,h,stats,format,compact){
 const {fmt,bytes}=format;
 const {flashGB,expert,ple,load}=stats;
 // Physical hierarchy: compute, memory, storage, left-to-right or top-to-bottom.
 const sx=compact?36:34, sy=14;
 const rx=compact?277:600, ry=compact?462:14;
 const fx=compact?36:952, fy=compact?742:14;
 const region=(key,x,y,contents)=>`<g tabindex="0" role="button" aria-label="${key} 상세" data-hardware="${key}" transform="translate(${x},${y})">${contents}</g>`;
 const proc=region('compute',sx,sy,soc(h,v,r,f,fmt));
 const mem=region('dram',rx,ry,ram(h,v,f,fmt));
 const media=region('storage',fx,fy,flash(h,v,flashGB>0,f,fmt));
 const residents=ledger(compact?30:rx,compact?508:292,compact?202:258,'RESIDENT DATA',[
  ['Experts',bytes(r.cache)],['PLE',bytes(r.table*(1-r.tableMiss))],['KV + state',bytes(r.kv)],['Trunk + reserve',bytes(r.trunk+v.workspace)]],compact);
 const reads=ledger(compact?317:fx,compact?792:292,compact?218:258,'STORAGE READS',[
  ['Experts',bytes(expert)],['PLE',bytes(ple)],['Initial load',bytes(load)],['Total',bytes(flashGB),level[f.ssd.level]]
 ],compact);
 // Use a separate return trace so no storage read is drawn as a direct DRAM bus transfer.
 const trace=(kind,d,b)=>lane(kind,d,b>0);
 const port=sy+158, exit=fy+158;
 const io=compact
  ? `M${fx} ${exit}H22Q12 ${exit} 12 ${exit-10}V${port+10}Q12 ${port} 22 ${port}H${sx}`
  : `M${fx} ${exit}H916Q906 ${exit} 906 ${exit+10}V426Q906 436 896 436H22Q12 436 12 426V${port+10}Q12 ${port} 22 ${port}H${sx}`;
 let routes=trace('ssd',io,flashGB);
 if(!compact){
  const tone=flashGB?kinds.ssd:'#8a94a6';
  routes+=mid(908,150,flashGB?'READ':'IDLE',13,tone);
  routes+=mid(557,144,'DRAM',13,'#a7b7c9')+mid(557,270,'BUS',13,'#a7b7c9');
  const caption=flashGB?`${h.link}  ·  DMA read   ${bytes(flashGB)}`:`${h.link}  ·  No storage reads`;
  routes+=`<g data-line="ssd" class="signal">${box(311,421,296,30,'#111720','#303b4b',6)}${mid(459,441,caption,15,tone,550)}${flashGB?path('M242 430l-10 6 10 6M677 430l-10 6 10 6',tone,2):''}</g>`;
 }else if(flashGB){
  routes+=`<g data-line="ssd" class="signal">${path('M6 464l6-10 6 10M6 738l6-10 6 10',kinds.ssd,2)}</g>`;
 }
 // All four DRAM tracks connect to the memory controller. Reads terminate
 // at the accelerator. KV writes and DMA fills terminate at memory.
 const wires=[
  ['ssd',158,flashGB,true],
  ['weight',182,p.weightGB,false],
  ['kv',206,p.kvReadGB,false],
  ['write',230,p.kvWriteGB,true]
 ];
 wires.forEach(([kind,y,amount,toDram],i)=>{
  const x0=sx+480,dx=543-i*7,my=448-i*9,lx=262-i*7;
  const points=compact?
    [[x0,sy+y],[dx,sy+y],[dx,my],[lx,my],[lx,ry+y],[rx,ry+y]] :
    [[x0,sy+y],[rx,ry+y]];
  if(!toDram)points.reverse();
  routes+=trace(kind,'M'+points.map(pair=>pair.join(' ')).join('L'),amount);
 });
 routes+=move(sx,sy,trace('weight','M480 182H451V243H272V264',p.weightGB)+
  trace('kv','M480 206H457V251H331V264',p.kvReadGB)+
  trace('write','M390 264V259H464V230H480',p.kvWriteGB));
 const label=`${compact?'위에서 아래로':'왼쪽에서 오른쪽으로'} ${h.pkg} 연산부, ${h.mem} 메모리, ${h.media} 저장장치가 있습니다. 저장장치 읽기는 I/O와 DMA를 거쳐 메모리로 들어갑니다.`;
 return `<svg class="floorplan" viewBox="0 0 ${compact?'552 994':'1240 462'}" role="group" aria-label="${presetHtml(label)}">
 ${defs()}${proc}${mem}${residents}${media}${reads}${routes}</svg>`;
}

const small=matchMedia('(max-width: 760px), (min-width: 850px) and (max-width: 1050px)');
let selected='all',expanded=false;
function render(v,r,phase,paused,format){
 const {bytes,fmt,duration,percentage,icon}=format;
 const h={...(hardware[v.system]||hardware.large)};
 const ramPreset=Hardware.MEM[v.ram],offload=Hardware.MEM[v.offload],compute=Hardware.COMPUTE[v.system];
 const device=Hardware.device(v),name=Lab.systemName(v);
 if(compute){
   const p=Hardware.precisionFor(v.system,v.precision);
   if(!hardware[v.system])Object.assign(h,{pkg:compute.name.split(' (')[0].slice(0,23),gpu:compute.group});
   if(v.system==='halo')h.gpu=v.precision==='int8'?'XDNA 2 NPU':'Radeon 8060S';
   h.lanes=p.label+(v.peak===Hardware.rate(p)?' · Dense':' · 수동');
 }
 if(ramPreset){
   const [mem,bus]=ramPreset.platform?ramPreset.name.split(' · ')[0].split(' '):ramPreset.name.split(' · ');
   Object.assign(h,{mem,bus:mem==='HBM3E'?'HBM':bus||'Unified'});
 }
 if(offload||device==='UFS')Object.assign(h,{
   media:offload?.name||'UFS flash',
   link:device==='HBF'?'UCIe':device==='UFS'?'UFS host':offload.name
 });
 if(offload||ramPreset)delete h.ref;
 v=Hardware.effective(v);
 const stage=r.decode.absent?'prefill':phase,p=r[stage],pp=stage==='prefill',f=Lab.flow(v,r,stage);
 const title=`<div class="row flow-title"><h2>${icon('flow')}System architecture</h2>
 <div class="flow-tools"><div class="segment">${['prefill','decode'].map(k=>`<button data-phase="${k}" aria-pressed="${stage===k}" ${r[k].absent?'disabled':''}>${k==='prefill'?'Prefill':'Decode'}</button>`).join('')}</div>
 <button id="motion" aria-pressed="${paused}" aria-label="흐름 일시정지" title="${paused?'재생':'일시정지'}" ${f?'':'disabled'}>${icon(paused?'play':'pause')}</button>
 <button id="expand-board" title="${expanded?'원래 크기':'전체 화면'}" aria-label="블록도 확대" aria-pressed="${expanded}"><svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="${expanded?'M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6':'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6'}"/></svg></button></div></div>`;
 const top=`<section id="system-flow" class="panel system-flow board ${paused?'paused':''} ${expanded?'expanded':''}" data-pick="${selected}">${title}`;
 if(!f)return top+'<p class="desc">메모리 용량이 부족합니다. 실행 가능한 조건에서만 데이터 흐름과 필요 시간을 표시합니다.</p></section>';
 const direct=kind=>p.events.find(e=>e.kind===kind)?.gb||0;
 const stats={flashGB:f.ssd.gb,expert:direct('expert-demand-read'),ple:direct('ple-read'),load:pp?r.startupGB:0};
 const sw=r.connected?'Fixed batch':p.calibrated?Bench.engines[v.engine]:'Roofline';
 const algo={qwen:'GDN + QSA',ink:'SWA + global',m4:'MSA2',mini:'MSA',glm:'MLA (추정)'}[v.model] || 'Custom KV';
 const step=pp?(r.startupGB?'Load + Prefill':'Prefill'):'Decode step';
 const labels={ssd:device,dram:'DRAM',compute:'Compute'};
 const pipeline=[
  ['Runtime',sw,`Batch ${v.batch} · ${fmt(pp?p.tokens:v.batch)} tok`],
  ['Attention',algo,'KV · '+v.kvFormat.toUpperCase()],
  ['MoE router','Top-'+r.m.active,`${fmt(p.union)} / ${r.m.experts} experts${pp?' peak':''}`],
  ['Expert FFN',v.bits+'-bit weights',bytes(p.weightGB)+' · weight traffic'],
  ['Output',pp?(r.connected?'First token':'Prompt'):fmt(p.tps/v.batch)+' tok/s',pp?duration(f.seconds):'per request']
 ];
 const items=[
  ['all','전체 경로','',`${step} 기준 · 선은 데이터 종류, 막대는 해당 단계의 자원별 필요 시간 비율입니다.`],
  ['weight','가중치 읽기',bytes(p.weightGB),`메모리 → 연산부. 공통 가중치, 선택된 expert와 임베딩을 합친 전송량입니다. 층당 ${pp?'최대 ':''}${p.union}개 expert에 접근합니다.`],
  ['kv','KV 읽기',bytes(p.kvReadGB),p.kvReadGB?`메모리 → Attention. 이번 ${step}에서 이전 KV와 인덱스를 읽습니다. 표시값은 접근한 바이트이며 KV와 상태의 전체 예약량은 ${bytes(r.kv)}입니다.`:'처음부터 처리하는 단일 Prefill 구간이라 이전 구간의 KV 읽기가 없습니다.'],
  ['write','KV 쓰기',bytes(p.kvWriteGB),`Attention → 메모리. 새로 계산한 KV와 인덱스의 기록량입니다. KV 형식은 ${v.kvFormat.toUpperCase()}이며 순환 캐시는 덮어쓰기도 계산합니다.`],
  ['ssd',labels.ssd+' 적재',bytes(f.ssd.gb),f.ssd.gb?`저장장치에서 I/O 컨트롤러와 DMA를 거쳐 공유 메모리로 적재합니다. Expert ${bytes(stats.expert)}, PLE ${bytes(stats.ple)}, 초기 적재 ${bytes(stats.load)}.`:'이 단계에서는 필요한 데이터가 메모리에 상주하여 저장장치에서 읽지 않습니다.'],
 ];
 const metric=k=>`<div data-level="${f[k].level}" class="board-meter" data-part="${k}"><div><span>${labels[k]}</span><strong>${duration(f[k].time)}</strong><b>${percentage(f[k].share)}</b></div><span class="meter"><i style="width:${f[k].share*100}%"></i></span></div>`;
 const spec=h.ref?.startsWith('https://')?`<a href="${presetHtml(h.ref)}" rel="noopener" target="_blank">기준 하드웨어 사양</a>`:'가상 장치 프리셋';
 const modelNote=compute||ramPreset||offload?'선택 조합에 효율을 적용한 추정입니다. 저장장치는 입력한 지연과 QD를 사용합니다.':v.system==='edge'?'모바일은 UFS와 공유 LPDDR을 가정하고 UFS 설정의 대역폭과 지연을 사용합니다.':v.system==='large'?'통합 메모리 시스템의 예시 구조입니다.':'패키지와 내부 연결은 기능별로 재구성했습니다.';
 return top+`
 <div class="flow-meta"><span>${presetHtml(name)}　/　${step} · ${duration(f.seconds)}</span><span class="bottleneck" data-level="${f[f.dominant].level}">시간 비중 · ${labels[f.dominant]} ${percentage(f[f.dominant].share)}</span></div>
 <div class="sw-sequence">${pipeline.map(([label,value,detail])=>`<div><span>${label}</span><strong>${value}</strong><small>${detail}</small></div>`).join('')}</div>
 <div class="die-window">${schematic(v,r,p,f,h,stats,format,small.matches)}</div>
 <div class="inspect-bar"><span>구성 요소 분석</span>${['compute','dram','ssd'].map(k=>`<button data-inspect="${k}">${labels[k]}</button>`).join('')}<small>그림의 부품을 선택해도 됩니다.</small></div>
 <div id="inspect-output" aria-live="polite" hidden></div>
 <div class="bus-filter"  role="group" aria-label="추적할 데이터 경로">${items.map(([k,name,val])=>`<button type="button" data-trace="${k}" aria-pressed="${selected===k}" style="--lane:${kinds[k]||'#ccc9ff'}">${k==='all'?'':'<i></i>'}${name}${val?` <b>${val}</b>`:''}</button>`).join('')}</div>
 <div class="bus-note" aria-live="polite">${items.map(([k,,,desc])=>`<p data-explain="${k}" ${k===selected?'':'hidden'}>${desc}</p>`).join('')}</div>
 <div class="board-meters">${['compute','dram','ssd'].map(metric).join('')}</div>
 <div class="flow-key"><span data-level="high">높음 ≥70%</span><span data-level="medium">중간 30–70% 미만</span><span data-level="low">낮음 &lt;30%</span><span data-level="idle">유휴</span>
 <details><summary>구조와 계산 근거</summary>
 <div>${spec} · ${modelNote} 칩과 배선은 설명용 도식입니다. 패키지의 실제 배치, 채널 수, 캐시 적중률과 소자별 사용률을 나타내지 않습니다. CPU와 제어부는 실행 경로를 설명하며 개별 지연을 부과하지 않습니다.</div>
 <div>${step} 시간은 ${duration(f.seconds)}입니다. 연산량 ${fmt(p.work/1000,4)} TOP, DRAM 전송 ${bytes(p.traffic)}, 저장장치 읽기 ${bytes(f.ssd.gb)}를 기준으로 자원별 시간을 계산합니다. 연산, DRAM, 저장장치 서비스가 겹쳐 합계가 100%를 넘을 수 있습니다. 저장장치 노출 대기는 ${duration(f.ssd.exposedSec)}입니다. DMA 적재 비용은 저장장치 시간에 포함합니다. ${p.calibrated?'단계 시간에는 엔진 보간을 적용했습니다.':''}</div>
 <div>${pp?'Prefill 전 구간을 합산했습니다.':'Decode 1회 평균입니다.'} 전송이 없는 선은 정지합니다. 빛의 이동 속도는 실제 지연을 나타내지 않습니다.</div></details></div></section>`;
}
function bind(){
 const board=document.getElementById('system-flow');
 if(!board)return;
 board.querySelectorAll('[data-trace]').forEach(b=>{
  b.onclick=()=>{
   selected=b.dataset.trace;
   board.dataset.pick=selected;
   for(const el of board.querySelectorAll('[data-trace]'))el.setAttribute('aria-pressed',String(el.dataset.trace===selected));
   for(const el of board.querySelectorAll('[data-explain]'))el.hidden=el.dataset.explain!==selected;
  }
 });
 const expand=board.querySelector('#expand-board');
 const toggle=()=>{
  expanded=!expanded;
  board.classList.toggle('expanded',expanded);
  document.body.classList.toggle('board-active',expanded);
  expand.setAttribute('aria-pressed',String(expanded));
  expand.title=expanded?'원래 크기':'전체 화면';
  expand.querySelector('path').setAttribute('d',expanded?'M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6':'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6');
  if(expanded)board.scrollTop=0;
  else {
    expand.focus({preventScroll:true});
    expand.scrollIntoView({block:'center'});
  }
 };
 expand.onclick=toggle;
}
function onLayout(render){
 small.addEventListener('change',render);
 document.addEventListener('keydown',e=>{
  if(!expanded)return;
  if(e.key==='Escape')document.getElementById('expand-board')?.click();
  if(e.key==='Tab'){
    const focusable=[...document.querySelectorAll('#system-flow button:not([disabled]),#system-flow summary,#system-flow a,#system-flow [tabindex="0"]')].filter(a=>a.getClientRects().length);
    const a=focusable[0],b=focusable.at(-1);
    if(e.shiftKey&&document.activeElement===a){e.preventDefault();b.focus()}
    else if(!e.shiftKey&&document.activeElement===b){e.preventDefault();a.focus()}
  }
 });
}
return {render,bind,onLayout,reset(){selected='all';expanded=false;document.body.classList.remove('board-active')}};
})();
