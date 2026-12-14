'use strict';
// Editable teaching scenarios, not device ratings or vendor measurements.
// GB/s, microseconds per wave, outstanding command cap, decimal KB.
const IoProfile=(()=>{
 const drives={
  'UFS 3.1':[2,100,8,128],'UFS 4.0':[3.5,90,16,128],'UFS 4.1':[4,80,16,128],'UFS 5.0':[8,80,16,128],
  'Client PCIe 3':[3,95,16,128],'Client PCIe 4':[6,85,32,128],'Client PCIe 5':[12,75,32,128],
  'Enterprise PCIe 4':[7,80,64,128],'Enterprise PCIe 5':[13,70,64,128],'Enterprise PCIe 6':[24,65,128,128]
 };
 const paths={mmap:1,O_DIRECT:8,io_uring:32};
 function check(points){
  if(!Array.isArray(points)||!points.length||points.length>128||points.some(p=>!p||
   !Number.isSafeInteger(p.bytes)||p.bytes<1||p.bytes>2**32||!Number.isInteger(p.qd)||p.qd<1||p.qd>65536||
   !Number.isFinite(p.bw)||p.bw<.000001||p.bw>1000||
   ['p95','p99','p999'].some(k=>p[k]!=null&&(!Number.isFinite(p[k])||p[k]<0||p[k]>1e10))))
   throw Error('fio 읽기 데이터는 1–128개의 유효한 BS·QD·BW 측정점이 필요합니다.');
  return points;
 }
 function decode(s){
  if(!s)return null;
  if(typeof s!=='string'||s.length>30000)throw Error('fio 데이터 크기 초과');
  return check(JSON.parse(s));
 }
 function parse(files){
  const rows=[];
  for(const file of files){
   if(!Array.isArray(file?.jobs))throw Error('fio JSON의 jobs를 찾을 수 없습니다.');
   for(const j of file.jobs){
    const o={...file['global options'],...j['job options']};
    const m=/^(\d+)\s*([kmgt]?)(?:i?b)?$/i.exec(String(o.bs??o.blocksize??'').trim());
    if(!m||!['read','randread'].includes(o.rw??o.readwrite??'read')||!j.read||o.bsrange||o.bssplit||o.kb_base==1000)
     throw Error('고정 BS, 기본 kb_base, read 또는 randread 단일 조건의 fio JSON이 필요합니다.');
    const bytes=Number(m[1])*1024**['','k','m','g','t'].indexOf(m[2].toLowerCase());
    const qd=Number(o.iodepth??1)*Number(o.numjobs??1);
    if(Number(o.numjobs)>1 && ![1,'1',true].includes(o.group_reporting))
     throw Error('numjobs > 1은 group_reporting=1로 통합한 파일이 필요합니다.');
    const bw=Number(j.read.bw_bytes??j.read.bw*1024)/1e9;
    const values=j.read.clat_ns?.percentile||j.read.clat_us?.percentile||{};
    const percentile=n=>{
     const k=Object.keys(values).find(x=>Number(x)===n);
     return k==null?null:Number(values[k])/(j.read.clat_ns?.percentile?1000:1);
    };
    if(rows.some(p=>p.bytes===bytes&&p.qd===qd))throw Error('동일한 BS·QD가 중복됩니다. 조건별 대표 측정점만 선택하세요.');
    rows.push({bytes,qd,bw,p95:percentile(95),p99:percentile(99),p999:percentile(99.9)});
   }
  }
  return check(rows).sort((a,b)=>a.bytes-b.bytes||a.qd-b.qd);
 }
 function closest(points,bytes,qd){
  const d=p=>Math.log2(bytes/p.bytes)**2+Math.log2(qd/p.qd)**2;
  return points.reduce((a,b)=>d(a)<=d(b)?a:b);
 }
 // Limit nearest-neighbour reuse to two octaves on each measured axis.
 const inRange=(p,bytes,qd)=>Math.max(Math.abs(Math.log2(bytes/p.bytes)),Math.abs(Math.log2(qd/p.qd)))<=2;
 return {drives,paths,decode,parse,closest,inRange};
})();
if(typeof module!=='undefined')module.exports=IoProfile;
