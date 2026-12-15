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
  const formats={fp16:'FP16 / BF16',fp8:'FP8',int8:'INT8',int4:'INT4 / FP4'};
  const COMPUTE={}, names={}, systems={};
  const ai='AI PC', phone='Mobile AP', workstation='Workstation / Edge';
  const qualcomm='https://www.qualcomm.com/laptops/products/snapdragon-x2-elite';
  const snapdragon='https://www.qualcomm.com/products/mobile/snapdragon/smartphones/snapdragon-8-series-mobile-platforms/';
  const amd='https://www.amd.com/en/products/graphics/workstations/';
  const nvidia='https://www.nvidia.com/en-us/';
  // Vendor product pages and the evidence for numerical estimates are distinct.
  const evidence={
    x2extreme:{
      evidenceUrls:["https://www.notebookcheck.net/Qualcomm-Snapdragon-X2-Elite-Extreme-Analysis-Benchmarks-Efficiency-Serious-rival-for-Apple-and-a-problem-for-AMD-Intel.1266974.0.html"],
      evidenceLabels:["Notebookcheck · Zenbook A16 · LPDDR5X-9523"],
      bandwidthNote:'Zenbook A16 48 GB 리뷰 · LPDDR5X 9523 MT/s · 192-bit · 228 GB/s · 프리셋은 중상위 용량 64 GB 가정 (Snapdragon X2 최대 128 GB)'
    },
    qualcomm80:{
      evidenceUrls:["https://www.notebookcheck.net/Qualcomm-Snapdragon-X2-Elite-Extreme-Analysis-Benchmarks-Efficiency-Serious-rival-for-Apple-and-a-problem-for-AMD-Intel.1266974.0.html"],
      evidenceLabels:["Notebookcheck · Zenbook A14 · LPDDR5X-9523"],
      bandwidthNote:'Zenbook A14 32 GB 리뷰 · LPDDR5X 9523 MT/s · 128-bit · 152 GB/s · 프리셋은 중상위 용량 64 GB 가정 (Snapdragon X2 최대 128 GB)'
    },
    panther:{
      evidenceUrls:["https://www.notebookcheck.net/Intel-Panther-Lake-Core-Ultra-X9-388H-performance-analysis-Outpaces-Arrow-Lake-and-exceeds-Zen-5-in-efficiency.1212583.0.html"],
      evidenceLabels:["Notebookcheck · Core Ultra X9 388H"],
      bandwidthNote:'Zenbook Duo UX8407 32 GB 리뷰 · LPDDR5X 9600 MT/s · 128-bit · 153.6 GB/s · 프리셋은 중상위 용량 64 GB 가정 (Panther Lake X 최대 96 GB)'
    },
    lunar:{
      evidenceUrls:["https://www.notebookcheck.net/Intel-Core-Ultra-9-288V-Processor-Benchmarks-and-Specs.856335.0.html"],
      evidenceLabels:["Notebookcheck · Core Ultra 9 288V"],
      bandwidthNote:'LPDDR5X-8533 · 128-bit · 136.5 GB/s'
    },
    sm8850:{
      evidenceUrls:["https://arxiv.org/html/2606.13740v1", "https://www.notebookcheck.net/OnePlus-15-Top-tier-variant-has-a-hidden-RAM-speed-boost.1163436.0.html", "https://www.notebookcheck.net/Qualcomm-Snapdragon-8-Elite-Gen-5-for-Galaxy-Processor-Benchmarks-and-Specs.1271123.0.html"],
      evidenceLabels:["arXiv:2606.13740 · SM8850 Hexagon NPU profiling", "Notebookcheck · OnePlus 15 16 GB LPDDR5X Ultra+ 10667 Mbps", "Notebookcheck · SM8850 64-bit 5300 MHz"],
      bandwidthNote:'89.4 INT8 TOPS · OnePlus 15 16 GB (LPDDR5X Ultra+ 10667 Mbps) · SM8850 4×16-bit 5300 MHz 버스 상한 84.8 GB/s (이론 최대 84.8 GB/s; 12 GB 모델 LPDDR5X Ultra 9600 Mbps = 76.8 GB/s)'
    },
    sm8750:{
      evidenceUrls:["https://arxiv.org/html/2606.13740v1", "https://www.notebookcheck.net/Qualcomm-Snapdragon-8-Elite-for-Galaxy-Processor-Benchmarks-and-Specs.961308.0.html", "https://www.notebookcheck.net/Samsung-confirms-Galaxy-S25-series-uses-Micron-RAM-and-storage.966354.0.html"],
      evidenceLabels:["arXiv:2606.13740 · SM8750 Hexagon NPU profiling", "Notebookcheck · Snapdragon 8 Elite for Galaxy 4×16-bit LPDDR5X-4800", "Notebookcheck · Galaxy S25 Micron LPDDR5X"],
      bandwidthNote:'65.25 INT8 TOPS · Galaxy S25 Ultra (Snapdragon 8 Elite for Galaxy 4×16-bit LPDDR5X-9600 / 4800 MHz 기준 기기별 구성 가정 · 제조사 표 MT/s 미기재) 76.8 GB/s (이론 최대 84.8 GB/s · SM8750 5300 MHz)'
    },
    dimensity9500:{
      evidenceUrls:["https://www.techinsights.com/blog/dimensity-9500-debuts-arm-c1-cores-and-dual-npu", "https://www.vivo.com/en/products/param/x300-pro", "https://www.notebookcheck.net/OnePlus-15-Top-tier-variant-has-a-hidden-RAM-speed-boost.1163436.0.html"],
      evidenceLabels:["TechInsights · Dimensity 9500 NPU 990 100 TOPS", "vivo X300 Pro · 16 GB LPDDR5X Ultra", "Notebookcheck · LPDDR5X Ultra 9600 / Ultra+ 10667 Mbps"],
      bandwidthNote:'100 INT8 TOPS · vivo X300 Pro 표준 16 GB (LPDDR5X Ultra 4×16-bit · 9600 Mbps 등급 매핑 가정, 공식 표 Mbps 미기재) 76.8 GB/s (이론 최대 85.3 GB/s · LPDDR5X-10667 / 포토그래퍼 에디션 Ultra Pro)'
    },
    a19pro:{
      evidenceUrls:["https://en.wikipedia.org/wiki/Apple_A19", "https://www.notebookcheck.net/Apple-A19-Pro-Processor-Benchmarks-and-Specs.1126974.0.html"],
      evidenceLabels:["Wikipedia · Apple A19", "Notebookcheck · Apple A19 Pro"],
      bandwidthNote:'35 INT8 TOPS · iPhone 17 Pro 12 GB · LPDDR5X 9600 MT/s × 64-bit ÷ 8 = 76.8 GB/s (제3자 추정치)'
    },
    m3ultra:{
      sourceLabel:"Apple Support · 819 GB/s",
      evidenceUrls:["https://www.apple.com/newsroom/2025/03/apple-reveals-m3-ultra-taking-apple-silicon-to-a-new-extreme/"],
      evidenceLabels:["Apple Newsroom · M3 Ultra 512 GB"],
      bandwidthNote:'512 GB 통합 메모리 · 819 GB/s (이론 최대 819 GB/s)'
    },
    rtx5090:{
      evidenceUrls:["https://images.nvidia.com/aem-dam/Solutions/geforce/blackwell/nvidia-rtx-blackwell-gpu-architecture.pdf"],
      evidenceLabels:["NVIDIA RTX Blackwell Whitepaper · Appendix A (PDF)"],
      bandwidthNote:'GDDR7 512-bit · 1792 GB/s'
    },
    spark:{
      evidenceUrls:["https://docs.nvidia.com/dgx/dgx-spark/hardware.html"],
      evidenceLabels:["NVIDIA DGX Spark · Hardware"],
      bandwidthNote:'128 GB · LPDDR5X 256-bit · 273 GB/s · 1 PFLOP FP4 sparse'
    },
    thor:{
      evidenceUrls:["https://developer.nvidia.com/downloads/assets/embedded/secure/jetson/thor/docs/jetson-thor-series-modules-datasheet_ds-11945-001.pdf"],
      evidenceLabels:["NVIDIA Jetson Thor DS-11945-001 (PDF)"],
      bandwidthNote:'Jetson T5000 MAXN 130W · 128 GB · 273 GB/s · 각주 5에 따라 FP8 TFLOPS = INT8 TOPS'
    },
    rtxpro6000:{
      evidenceUrls:["https://www.nvidia.com/content/dam/en-zz/Solutions/design-visualization/quadro-product-literature/pdf/NVIDIA-RTX-Blackwell-PRO-GPU-Architecture-v1_1.pdf"],
      evidenceLabels:["NVIDIA RTX Blackwell PRO GPU Architecture · Table 4, pp. 46–47 (PDF)"],
      bandwidthNote:'GDDR7 ECC 512-bit · 1792 GB/s'
    }
  };
  function formatBandwidth(bw,theoreticalBw){
    return bw+' GB/s'+(theoreticalBw==null?'':' (이론 최대 '+theoreticalBw+' GB/s)');
  }
  const PEAK_MIN=0.01, PEAK_MAX=100000;
  const validPeak=value=>Number.isFinite(value)&&value>=PEAK_MIN&&value<=PEAK_MAX;
  function normalizePrecision(system,key){
    if(typeof key==='string'&&Object.hasOwn(formats,key))return key;
    return Object.hasOwn(COMPUTE,system)?COMPUTE[system].defaultPrecision:COMPUTE.custom.defaultPrecision;
  }
  // Specify dense and sparse independently. No precision inherits a rate from another.
  function add(id,name,group,source,sourceUrl,defaultPrecision,rates,note,memory,bw,bus,servingId,device,theoreticalBw=servingId?bw:undefined,arch=servingId?'unified':undefined){
    const platform=Boolean(servingId), estimated=group===phone;
    const confidence=estimated?'third-party':'official';
    const refs=evidence[id]||{};
    const precisions={};
    for(const key of Object.keys(formats)){
      const [value=null,sparsePeak=null,detail=note]=rates[key]||[];
      const modelPeak=group==='Systems'?value:null;
      const peak=modelPeak===null?value:null;
      const fp4=key==='int4'&&source.startsWith('NVIDIA')&&peak!=null;
      const unit=key.startsWith('fp')||fp4?'TFLOPS':'TOPS';
      const label=fp4?'FP4':key==='int4'&&peak?'INT4':formats[key];
      precisions[key]={peak,modelPeak,unit,label,mode:'dense',sparsePeak,source,sourceUrl,...refs,
        confidence:peak==null?'unknown':confidence,
        note:value==null?'미공개(수동 입력) · 이 정밀도의 Peak를 직접 입력하세요.':detail};
    }
    const p=precisions[defaultPrecision];
    const ram=platform?'ram-'+id:id==='h200'?'hbm':id==='b200'?'hbmB':undefined;
    if(platform)MEM[ram]={name:bus+' · '+memory+' GB',family:'dram',kind:'ON-DEVICE · '+bus,
      capacity:memory,bw,theoreticalBw,device,source,sourceUrl,confidence,platform:id,...refs,
      note:device+' · '+bus+' · '+memory+' GB / '+formatBandwidth(bw,theoreticalBw)+(estimated?' · 제3자 추정치':'')};
    names[id]=name;
    COMPUTE[id]={name,group,source,sourceUrl,defaultPrecision,precisions,ram,servingId,arch,device,theoreticalBw,...refs,
      peak:rate(p),prec:p.label+' '+p.unit,note,confidence:p.confidence,
      memory:memory??MEM[ram]?.capacity,bw:bw??MEM[ram]?.bw};
    if(['halo','spark','edge','large'].includes(id))systems[id]={name,memory,bw,peak:rate(p)};
  }
  add('x2extreme','Snapdragon X2 Elite Extreme',ai,'Qualcomm',qualcomm,'int8',{int8:[80]},
    'Hexagon NPU · LPDDR5X-9523',64,228,'LPDDR5X 192-bit','snapdragon-x2-elite-extreme',
    "ASUS Zenbook A16 (UX3607 · X2E-94/96-100)");
  add('qualcomm80','Snapdragon X2 Elite',ai,'Qualcomm',qualcomm,'int8',{int8:[80]},
    'Hexagon NPU · LPDDR5X-9523',64,152,'LPDDR5X 128-bit','snapdragon-x2-elite',
    "ASUS Zenbook A14 (UX3704NA · X2E-88-100)");
  add('halo','AMD Ryzen AI Max+ 395 · Strix Halo',ai,'AMD',
    'https://www.amd.com/en/products/processors/laptop/ryzen/ai-300-series/amd-ryzen-ai-max-plus-395.html',
    'fp16',{fp16:[60],int8:[50,null,'XDNA 2 NPU · 플랫폼 합산 수치 제외']},
    'Radeon 8060S · FP16 · 40 CU',128,256,'LPDDR5X 256-bit','amd-ryzen-ai-max-plus-395',
    "ASUS ROG Flow Z13 (2025) / HP ZBook Ultra G1a");
  add('panther','Intel Core Ultra Series 3 (Panther Lake)',ai,'Intel',
    'https://www.intel.com/content/www/us/en/products/details/processors/core-ultra.html','int8',{int8:[120]},
    'Arc Xe3 XMX GPU · 대역폭은 9600 MT/s × 128-bit 기준',64,153.6,'LPDDR5X 128-bit','intel-panther-lake',
    "ASUS Zenbook Duo (UX8407) / Lenovo Yoga Slim 7i Ultra (Core Ultra X9 388H)");
  add('lunar','Intel Core Ultra Series 2 (Lunar Lake)',ai,'Intel',
    'https://www.intel.com/content/www/us/en/products/details/processors/core-ultra/series-2.html','int8',{int8:[67]},
    '288V Arc Xe2 XMX GPU · 대역폭은 8533 MT/s × 128-bit 기준',32,136.5,'LPDDR5X 128-bit','intel-lunar-lake',
    "ASUS Zenbook S 14 (UX5406 · Core Ultra 9 288V)");
  add('m5max','Apple M5 Max (128 GB)',ai,'Apple','https://support.apple.com/en-us/126318',
    'fp16',{},'40-core GPU · Neural Engine · Peak 미공개',128,614,'LPDDR5X','apple-macbook-pro-m5-max-128',
    "MacBook Pro 14\"/16\" (M5 Max · 40-core GPU · 128 GB)");

  add('sm8850','Snapdragon 8 Elite Gen 5',phone,'Qualcomm',snapdragon+'snapdragon-8-elite-gen-5',
    'int8',{int8:[89.4]},'Hexagon NPU · 공식 자료는 세대 간 개선율만 공개',16,84.8,'LPDDR5X 64-bit','snapdragon-8-elite-gen-5',
    "OnePlus 15 (16 GB · LPDDR5X Ultra+)");
  add('sm8750','Snapdragon 8 Elite',phone,'Qualcomm',snapdragon+'snapdragon-8-elite-mobile-platform',
    'int8',{int8:[65.25]},'Hexagon NPU · 공식 자료는 세대 간 개선율만 공개',16,76.8,'LPDDR5X 64-bit','snapdragon-8-elite',
    "Samsung Galaxy S25 Ultra (LPDDR5X-9600 · 기기별 구성 가정)",84.8);
  add('dimensity9500','MediaTek Dimensity 9500',phone,'MediaTek','https://www.mediatek.com/products/smartphones/mediatek-dimensity-9500',
    'int8',{int8:[100]},'NPU 990 · 공식 자료는 구조와 세대 간 개선율만 공개',16,76.8,'LPDDR5X 64-bit','mediatek-dimensity-9500',
    "vivo X300 Pro (표준 16 GB · LPDDR5X Ultra)",85.3);
  add('a19pro','Apple A19 Pro',phone,'Apple','https://www.apple.com/iphone-17-pro/specs/',
    'int8',{int8:[35]},'iPhone 17 Pro · 16-core Neural Engine · 공식 Peak 미공개',12,76.8,'LPDDR5X-9600','apple-a19-pro',
    "iPhone 17 Pro / 17 Pro Max (12 GB)");

  add('m3ultra','Apple M3 Ultra (512 GB)',workstation,'Apple','https://support.apple.com/en-us/122211',
    'fp16',{},'80-core GPU · Neural Engine · Peak 미공개',512,819,'LPDDR5','apple-mac-studio-m3-ultra-512',
    "Mac Studio (M3 Ultra · 80-core GPU · 512 GB)");
  add('spark','NVIDIA DGX Spark (GB10)',workstation,'NVIDIA',nvidia+'products/workstations/dgx-spark/',
    'int4',{int4:[500,1000]},'GB10 · FP4 Tensor',128,273,'LPDDR5X 256-bit','nvidia-dgx-spark-128',
    "NVIDIA DGX Spark (GB10 · 128 GB)");
  add('rtx5090','NVIDIA GeForce RTX 5090 (32 GB)',workstation,'NVIDIA',
    nvidia+'geforce/graphics-cards/50-series/rtx-5090/','fp16',
    {fp16:[209.5,419],fp8:[419,838],int8:[838,1676,'Tensor · INT32 누적'],int4:[1676,3352,'FP4 Tensor']},
    'Tensor · FP32 누적',32,1792,'GDDR7 512-bit','nvidia-rtx-5090-32',
    "NVIDIA GeForce RTX 5090 (32 GB)",undefined,'discrete');
  add('rtxpro6000','NVIDIA RTX PRO 6000 Blackwell Workstation (96 GB)',workstation,'NVIDIA',
    nvidia+'products/workstations/professional-desktop-gpus/rtx-pro-6000/','int4',
    {fp16:[503.8,1007.6],fp8:[1007.6,2015.2],int8:[1007.6,2015.2],
      int4:[2015.2,4030.4,'600W Workstation Edition · FP4 Tensor · 제품 페이지 반올림 표기 4,000 TOPS sparse']},
    '600W Workstation Edition · Tensor · Appendix A, Table 4',96,1792,'GDDR7 ECC 512-bit','nvidia-rtx-pro-6000-96',
    "NVIDIA RTX PRO 6000 Blackwell Workstation (600W · 96 GB)",undefined,'discrete');
  add('r9700','AMD Radeon AI PRO R9700 (32 GB)',workstation,'AMD',amd+'radeon-ai-pro/ai-9000-series/amd-radeon-ai-pro-r9700.html',
    'fp16',{fp16:[191,383],fp8:[383,766],int8:[383,766],int4:[766,1531]},'RDNA 4 Matrix',32,640,'GDDR6 256-bit','amd-radeon-ai-pro-r9700-32',
    "AMD Radeon AI PRO R9700 (32 GB)",undefined,'discrete');
  add('w7900','AMD Radeon PRO W7900 (48 GB)',workstation,'AMD',amd+'radeon-pro/w7900.html',
    'fp16',{fp16:[123],int8:[123],int4:[245]},'RDNA 3 Matrix',48,864,'GDDR6 ECC','amd-radeon-pro-w7900-48',
    "AMD Radeon PRO W7900 (48 GB)",undefined,'discrete');
  add('thor','NVIDIA Jetson AGX Thor (128 GB)',workstation,'NVIDIA',nvidia+'autonomous-machines/embedded-systems/jetson-thor/',
    'int4',{fp8:[517,1035],int8:[517,1035,'DS-11945-001 각주 5 · FP8 TFLOPS = INT8 TOPS'],int4:[1035,2070]},
    'Jetson T5000 · MAXN 130W',128,273,'LPDDR5X 256-bit','nvidia-jetson-agx-thor-128',
    "NVIDIA Jetson AGX Thor Developer Kit (T5000 · MAXN 130W · 128 GB)");

  add('edge','Mobile · 16 GB','Systems','Lab model',null,'int8',{int8:[45]},'기존 가상 시스템 가정',16,85);
  add('large','Unified · 512 GB','Systems','Lab model',null,'int8',{int8:[120]},'기존 가상 시스템 가정',512,800);
  add('qualcomm45','Snapdragon X Elite','Qualcomm NPU','Qualcomm','https://www.qualcomm.com/laptops/products/snapdragon-x-elite','int8',{int8:[45]},'Hexagon NPU');
  add('mtk48','Genio 1200','MediaTek NPU','MediaTek','https://www.mediatek.com/iot/products/genio-1200','int8',{int8:[4.8]},'INT8-class AI acceleration');
  add('mtk40','Genio 700','MediaTek NPU','MediaTek','https://www.mediatek.com/iot/products/genio-700','int8',{int8:[4]},'INT8-class AI acceleration');
  add('h200','NVIDIA H200 SXM','NVIDIA GPU','NVIDIA',nvidia+'data-center/h200/','fp16',
    {fp16:[989.5,1979],fp8:[1979,3958],int8:[1979,3958]},'H200 SXM · 1 GPU');
  add('b200','NVIDIA B200 SXM','NVIDIA GPU','NVIDIA',nvidia+'data-center/technologies/blackwell-architecture/','fp16',
    {fp16:[2250,4500],fp8:[4500,9000],int8:[4500,9000],int4:[9000,18000]},'B200 SXM · 1 GPU');
  add('tpu6','Google TPU v6e','Google TPU','Google Cloud','https://cloud.google.com/tpu/docs/v6e','fp16',{fp16:[918]},'BF16 · 1 chip');
  add('tpu7','TPU7x Ironwood','Google TPU','Google Cloud','https://cloud.google.com/tpu/docs/tpu7x','fp16',{fp16:[2307]},'BF16 · 1 chip');
  add('jalapeno','Jalapeño','OpenAI','OpenAI / Broadcom',null,'int8',{},'Peak 미공개');
  add('custom','Custom · Unified','Custom','User input',null,'int8',{},'사용자 입력');

  const ramIDs=Object.keys(MEM).filter(k=>MEM[k].family==='dram');
  const flashIDs=Object.keys(MEM).filter(k=>MEM[k].family!=='dram');
  const mobile=id=>id==='edge'||COMPUTE[id]?.group===phone;
  // Only the two legacy, hypothetical systems have explicit model assumptions.
  function rate(p){return p.peak??p.modelPeak;}
  function precisionFor(system,key){
    const c=Object.hasOwn(COMPUTE,system)?COMPUTE[system]:COMPUTE.custom;
    return c.precisions[normalizePrecision(system,key)];
  }
  const unit=v=>precisionFor(v.system,v.precision).unit;
  function describe(system,key,peak){
    const p=precisionFor(system,key);
    const warning=COMPUTE[system]?.group===phone?'제3자 추정치 (third-party) · 벤더는 절대 TOPS를 공개하지 않았습니다. 메모리와 INT8 Peak는 추정값입니다.':'';
    const manual=Number(peak)>0&&Number(peak)!==rate(p);
    const status=rate(p)==null?'미공개(수동 입력)':p.modelPeak!=null?'모델 가정':p.confidence==='official'?'공식 사양':'';
    return [warning,status,manual?'수동 Peak 적용':'',p.label,
      rate(p)!=null?'Dense '+rate(p)+' '+p.unit:'',
      p.sparsePeak!=null?'2:4 Sparse '+p.sparsePeak+' '+p.unit+' (참고)':''].filter(Boolean).join(' · ');
  }
  function sourceLink(link,source,url){
    link.textContent=source;
    if(typeof url==='string'&&/^https:\/\/[^\s"'<>]+$/.test(url))link.setAttribute('href',url);
    else link.removeAttribute('href');
  }
  function renderSources(product,extra,entry){
    sourceLink(product,entry.sourceUrl?entry.sourceLabel||entry.source+' 제품 정보':entry.source,entry.sourceUrl);
    extra.replaceChildren();
    if(!entry.evidenceUrls)return;
    extra.append(' · '+entry.bandwidthNote);
    entry.evidenceUrls.forEach((url,i)=>{
      const link=extra.ownerDocument.createElement('a');
      sourceLink(link,entry.evidenceLabels[i],url);
      if(!link.hasAttribute('href'))return;
      link.setAttribute('target','_blank');
      link.setAttribute('rel','noopener noreferrer');
      extra.append(' · ',link);
    });
  }
  function precisionOptions(select,system){
    for(const option of select.options){
      const p=precisionFor(system,option.value);
      option.textContent=p.label+' · '+(rate(p)==null?'미공개(수동 입력)':rate(p)+' '+p.unit);
    }
  }
  function device(v){
    if(v.offload==='ufs5')return 'UFS';
    if(MEM[v.offload]?.family==='hbf')return 'HBF';
    if(v.offload==='pcie5'||v.offload==='pcie6')return 'PCIe';
    return mobile(v.system)?'UFS':'SSD';
  }
  // Resolve presets before applying manual overrides, including those in shared URLs.
  function configure(base,patch){
    const v={...base},id=patch.system??base.system;
    const c=Object.hasOwn(COMPUTE,id)?COMPUTE[id]:null;
    if(c&&patch.system!=null&&c.memory!=null){
      Object.assign(v,{memory:c.memory,bw:c.bw,ram:systems[id]?'auto':c.ram});
    }
    if(c&&(patch.system!=null||Object.hasOwn(patch,'precision'))){
      const precision=normalizePrecision(id,patch.precision);
      patch={...patch,precision};
      v.peak=rate(precisionFor(id,precision))??'';
    }
    if(ramIDs.includes(patch.ram))Object.assign(v,{memory:MEM[patch.ram].capacity,bw:MEM[patch.ram].bw});
    if(flashIDs.includes(patch.offload)){
      Object.assign(v,{ssdBW:MEM[patch.offload].bw,randomBW:0,curve:''});
    }
    return {...v,...patch};
  }
  // Experiments written before compute precision still carry explicit numeric overrides.
  function restoreInputs(defaults,input){
    const system=input.system??defaults.system;
    const precision=normalizePrecision(system,input.precision);
    const base=configure(defaults,{system,precision});
    return Object.fromEntries(Object.keys(defaults).map(key=>[key,key==='precision'?precision:input[key]??base[key]]));
  }
  function effective(v){
    return {...v,peak:v.peak*(v.computeEff/100),bw:v.bw*(v.bwEff/100),computeEff:100,bwEff:100};
  }
  function roof(v){
    const compute=Object.hasOwn(COMPUTE,v.system)?v.system:'custom';
    const precision=normalizePrecision(compute,v.precision);
    const memory=ramIDs.includes(v.ram)?v.ram:COMPUTE[compute].ram||'lp5x6';
    const baseline=flashIDs.includes(v.offload)?v.offload:undefined;
    return {compute,precision,memory,...(baseline?{baseline}:{}),
      bwEff:v.bwEff,computeEff:v.computeEff,
      ...(MEM[memory].capacity===v.memory?{}:{capOverride:v.memory}),
      ...(MEM[memory].bw===v.bw?{}:{bwOverride:v.bw}),
      ...(rate(precisionFor(compute,precision))===v.peak||!(v.peak>0)?{}:{peakOverride:v.peak})};
  }
  const labRanges={memory:[1,4096],bw:[1,100000],ssdBW:[.05,3072],bwEff:[10,100],computeEff:[5,100]};
  function fromRoof(state,original={}){
    if(!Object.hasOwn(COMPUTE,state.compute)||!Object.hasOwn(MEM,state.memory))return null;
    const m=MEM[state.memory],precision=state.precision??COMPUTE[state.compute].defaultPrecision;
    if(!Object.hasOwn(formats,precision))return null;
    const peak=state.peakOverride??rate(precisionFor(state.compute,precision));
    if(!validPeak(peak))return null;
    const legacy=state.compute==='custom'&&!state.precision&&Object.hasOwn(systems,original.system)&&Number(original.peak)===peak;
    const system=legacy?original.system:state.compute;
    const values={system,precision:legacy?COMPUTE[system].defaultPrecision:precision,peak,computeEff:state.computeEff};
    const memory=state.capOverride??m.capacity,bw=state.bwOverride??m.bw;
    const platform=COMPUTE[system];
    if(m.family==='dram'){
      const same=system===original.system&&original.ram==='auto'&&memory===Number(original.memory)&&bw===Number(original.bw);
      Object.assign(values,{ram:same?'auto':state.memory,memory,bw,bwEff:state.bwEff});
    }else{
      if(system!==original.system&&platform.memory!=null){
        const ram=platform.ram||'auto';
        Object.assign(values,{ram:systems[system]?'auto':ram,memory:platform.memory,
          bw:platform.bw,bwEff:100});
      }
      Object.assign(values,{offload:state.memory,ssdBW:bw*(state.bwEff??100)/100,randomBW:0,curve:''});
    }
    for(const [key,[lo,hi]] of Object.entries(labRanges)){
      if(!Object.hasOwn(values,key))continue;
      const n=values[key]??100;
      if(!Number.isFinite(n))return null;
      values[key]=Math.max(lo,Math.min(hi,key.endsWith('Eff')?Math.round(n):n));
      if(values[key]!==n)console.warn('roofline.labRange',{key,input:n,applied:values[key]});
    }
    return values;
  }
  return {labRanges,PEAK_MIN,PEAK_MAX,validPeak,normalizePrecision,formatBandwidth,renderSources,MEM,COMPUTE,systems,names,formats,precisionFor,rate,describe,sourceLink,precisionOptions,ramIDs,flashIDs,mobile,unit,device,configure,restoreInputs,effective,roof,fromRoof};
})();
if(typeof module!=='undefined')module.exports=Hardware;
