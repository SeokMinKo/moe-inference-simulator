'use strict';
// One catalog for Inference Lab, its worker and the standalone Roofline build.
const Hardware = (() => {
const MEM = {
 ufs5:{name:'UFS 5.0',family:'flash',bw:10.8,capacity:512,kind:'STORAGE · STREAM',note:'삼성 발표 최대 순차 읽기 10.8 GB/s. Random/실효 스트림은 더 낮을 수 있음.',source:'Samsung Semiconductor (Jun 2026)'},
 pcie5:{name:'PCIe 5.0',family:'flash',bw:63.0,capacity:1024,kind:'INTERCONNECT · x16',note:'PCIe 5.0 ×16 대역폭 약 63 GB/s(단방향), 저장장치 실효 속도와 구별.',source:'PCI-SIG theoretical'},
 pcie6:{name:'PCIe 6.0',family:'flash',bw:126.0,capacity:1024,kind:'INTERCONNECT · x16',note:'PCIe 6.0 ×16 약 126 GB/s(단방향), FEC/프로토콜/SSD 속도는 별도.',source:'PCI-SIG theoretical'},
 lp5x4:{name:'LPDDR5X · 4ch',family:'dram',bw:68.3,capacity:64,kind:'DRAM · 4 × 16bit',note:'8.533 Gb/s/pin × 16bit × 4ch / 8 ≈ 68.3 GB/s. 구성 가정.',source:'LPDDR5X model assumption'},
 lp5x6:{name:'LPDDR5X · 6ch',family:'dram',bw:102.4,capacity:96,kind:'DRAM · 6 × 16bit',note:'8.533 Gb/s/pin × 16bit × 6ch / 8 ≈ 102.4 GB/s. 구성 가정.',source:'LPDDR5X model assumption'},
 lp64:{name:'LPDDR6 · 4ch',family:'dram',bw:113.8,capacity:96,kind:'DRAM · 4 × 24bit',note:'10.667 Gb/s/pin × 24bit × 4ch × 8/9 payload / 8 ≈ 113.8 GB/s. 초기 속도 가정.',source:'Micron LPDDR6 + payload ratio'},
 lp66:{name:'LPDDR6 · 6ch',family:'dram',bw:170.7,capacity:128,kind:'DRAM · 6 × 24bit',note:'10.667 Gb/s/pin × 24bit × 6ch × 8/9 payload / 8 ≈ 170.7 GB/s. 초기 속도 가정.',source:'Micron LPDDR6 + payload ratio'},
 hbm:{name:'HBM3E',family:'dram',bw:4800,capacity:141,kind:'ON-DEVICE · HBM',note:'H200 SXM 단일 GPU HBM3E: 4.8 TB/s, 141 GB. HBM 일반 표준값 아님.',source:'NVIDIA H200'},
 hbmB:{name:'HBM3E · B200',family:'dram',bw:8000,capacity:180,kind:'ON-DEVICE · HBM',note:'B200 단일 GPU 예시: 약 8 TB/s, 180 GB. HBM 실측 sustained BW 아님.',source:'NVIDIA Blackwell'},
 hbf1:{name:'HBF · Grade 1',family:'hbf',bw:384,capacity:512,kind:'FLASH · UCIe',note:'OCP HBF Grade 1: 최대 0.384 TB/s / Cube. 상용화·실효 BW는 별도.',source:'OCP HBF draft 2026'},
 hbf3:{name:'HBF · Grade 3',family:'hbf',bw:3072,capacity:512,kind:'FLASH · UCIe',note:'OCP HBF Grade 3: 최대 3.072 TB/s / Cube. NAND 지연·페이지 패턴 주의.',source:'OCP HBF draft 2026'}
};
const COMPUTE = {
 qualcomm80:{name:'Qualcomm Snapdragon X2 Elite · Hexagon',peak:80,prec:'INT8 TOPS',note:'80 TOPS (X2 Elite 제품군 공개값); 선택 메모리와 실물 결합을 뜻하지 않음.',source:'Qualcomm',group:'Qualcomm NPU'},
 qualcomm45:{name:'Qualcomm Snapdragon X Elite · Hexagon',peak:45,prec:'INT8 TOPS',note:'45 TOPS (X Elite). LLM decode 전용 실측 아님.',source:'Qualcomm',group:'Qualcomm NPU'},
 mtk48:{name:'MediaTek Genio 1200 · AI NPU',peak:4.8,prec:'INT8-class TOPS',note:'MediaTek 공식 최대 AI acceleration 4.8 TOPS, LLM 실측 아님.',source:'MediaTek',group:'MediaTek NPU'},
 mtk40:{name:'MediaTek Genio 700 · AI NPU',peak:4.0,prec:'INT8-class TOPS',note:'MediaTek 공식 최대 AI acceleration 4.0 TOPS.',source:'MediaTek',group:'MediaTek NPU'},
 h200:{name:'NVIDIA H200 SXM · 1 GPU',peak:989.5,prec:'BF16 dense TFLOPS',note:'NVIDIA BF16 sparse 1,979 TFLOPS ÷2 = 989.5 dense (단일 GPU).',source:'NVIDIA',group:'NVIDIA GPU'},
 b200:{name:'NVIDIA B200 SXM · 1 GPU',peak:2250,prec:'BF16 dense TFLOPS',note:'NVIDIA BF16 4.5 PFLOPS sparse ÷2 = 2.25 PFLOPS dense (단일 GPU).',source:'NVIDIA',group:'NVIDIA GPU'},
 tpu6:{name:'Google TPU v6e · 1 chip',peak:918,prec:'BF16 TFLOPS',note:'Google Cloud 공식 BF16 peak per chip 918 TFLOPS.',source:'Google Cloud',group:'Google TPU'},
 tpu7:{name:'Google TPU7x Ironwood · 1 chip',peak:2307,prec:'BF16 TFLOPS',note:'Google Cloud 공식 BF16 peak per chip 2,307 TFLOPS.',source:'Google Cloud',group:'Google TPU'},
 jalapeno:{name:'OpenAI / Broadcom Jalapeño · 수동 값',peak:0,prec:'수치 미공개',note:'Jalapeño는 공식 발표되었지만 공개 검증 가능한 TOPS 수치를 이 모델에 넣지 않았음. 고급 설정에서 수동 입력 필요.',source:'OpenAI / Broadcom',group:'OpenAI'},
 custom:{name:'Custom accelerator · 수동 값',peak:0,prec:'USER INPUT',note:'고급 설정에서 Compute peak TOPS를 직접 입력하세요.',source:'user',group:'Custom'}
};
  const systems = {
    halo: { name: 'AMD Strix Halo', memory: 128, bw: 256, peak: 60 },
    spark: { name: 'NVIDIA DGX Spark', memory: 128, bw: 273, peak: 100 },
    edge: { name: 'Mobile · 16 GB', memory: 16, bw: 85, peak: 45 },
    large: { name: 'Unified · 512 GB', memory: 512, bw: 800, peak: 120 },
  };
  const names = {
    qualcomm80:'Snapdragon X2 Elite',qualcomm45:'Snapdragon X Elite',
    mtk48:'Genio 1200',mtk40:'Genio 700',h200:'NVIDIA H200 SXM',b200:'NVIDIA B200 SXM',
    tpu6:'Google TPU v6e',tpu7:'TPU7x Ironwood',jalapeno:'Jalapeño',custom:'Custom · Unified'
  };
  const ramIDs=Object.keys(MEM).filter(k=>MEM[k].family==='dram');
  const flashIDs=Object.keys(MEM).filter(k=>MEM[k].family!=='dram');
  const mobile=id=>id==='edge'||COMPUTE[id]?.group?.endsWith('NPU');
  const unit=v=>COMPUTE[v.system]?.prec.includes('TFLOPS')?'TFLOPS':'TOPS';
  function device(v){
    if(v.offload==='ufs5')return 'UFS';
    if(MEM[v.offload]?.family==='hbf')return 'HBF';
    if(v.offload==='pcie5'||v.offload==='pcie6')return 'PCIe';
    return mobile(v.system)?'UFS':'SSD';
  }
  // Resolve presets before applying manual overrides, including those in shared URLs.
  function configure(base,patch){
    const v={...base},id=patch.system;
    if(Object.hasOwn(systems,id)){
      const {memory,bw,peak}=systems[id];
      Object.assign(v,{memory,bw,peak,ram:'auto'});
    }else if(Object.hasOwn(COMPUTE,id)&&id!=='custom'){
      v.peak=COMPUTE[id].peak||'';
      if(id==='h200'||id==='b200')v.ram=id==='h200'?'hbm':'hbmB';
    }
    const ram=patch.ram??(id==='h200'||id==='b200'?v.ram:null);
    if(ramIDs.includes(ram))Object.assign(v,{memory:MEM[ram].capacity,bw:MEM[ram].bw});
    if(flashIDs.includes(patch.offload)){
      Object.assign(v,{ssdBW:MEM[patch.offload].bw,randomBW:0,curve:''});
    }
    return {...v,...patch};
  }
  function effective(v){
    return {...v,peak:v.peak*(v.computeEff/100),bw:v.bw*(v.bwEff/100),computeEff:100,bwEff:100};
  }
  function roof(v){
    const compute=Object.hasOwn(COMPUTE,v.system)?v.system:'custom';
    const memory=ramIDs.includes(v.ram)?v.ram:undefined;
    const baseline=flashIDs.includes(v.offload)?v.offload:undefined;
    return {compute,...(memory?{memory}:{}),...(baseline?{baseline}:{}),
      bwEff:v.bwEff,computeEff:v.computeEff,
      ...(MEM[memory]?.capacity===v.memory?{}:{capOverride:v.memory}),
      ...(MEM[memory]?.bw===v.bw?{}:{bwOverride:v.bw}),
      ...(COMPUTE[compute].peak===v.peak?{}:{peakOverride:v.peak})};
  }
  function fromRoof(state,original){
    const c=COMPUTE[state.compute],m=MEM[state.memory],peak=state.peakOverride??c.peak;
    if(!peak)return null;
    const system=state.compute==='custom'&&Object.hasOwn(systems,original.system)&&Number(original.peak)===peak
      ?original.system:state.compute;
    const values={system,peak,computeEff:state.computeEff};
    const memory=state.capOverride??m.capacity,bw=state.bwOverride??m.bw;
    if(m.family==='dram'){
      const same=original.ram==='auto'&&state.capOverride!=null&&state.bwOverride!=null&&
        memory===Number(original.memory)&&bw===Number(original.bw);
      Object.assign(values,{ram:same?'auto':state.memory,memory,bw,bwEff:state.bwEff});
    }else{
      Object.assign(values,{offload:state.memory,ssdBW:bw*state.bwEff/100,randomBW:0,curve:''});
    }
    return values;
  }
  return {MEM,COMPUTE,systems,names,ramIDs,flashIDs,mobile,unit,device,configure,effective,roof,fromRoof};
})();
if(typeof module!=='undefined')module.exports=Hardware;
