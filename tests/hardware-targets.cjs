// Capacity (GB), shipping and maximum GB/s, representative device, default precision,
// approved dense and sparse peaks, in FP16/BF16, FP8, INT8, INT4/FP4 order.
const targets = {
  x2extreme:[64,228,228,"ASUS Zenbook A16 (UX3607 · X2E-94/96-100)",'int8',[null,null,80,null]],
  qualcomm80:[64,152,152,"ASUS Zenbook A14 (UX3704NA · X2E-88-100)",'int8',[null,null,80,null]],
  halo:[128,256,256,"ASUS ROG Flow Z13 (2025) / HP ZBook Ultra G1a",'fp16',[60,null,50,null]],
  panther:[64,153.6,153.6,"ASUS Zenbook Duo (UX8407) / Lenovo Yoga Slim 7i Ultra (Core Ultra X9 388H)",'int8',[null,null,120,null]],
  lunar:[32,136.5,136.5,"ASUS Zenbook S 14 (UX5406 · Core Ultra 9 288V)",'int8',[null,null,67,null]],
  m5max:[128,614,614,"MacBook Pro 14\"/16\" (M5 Max · 40-core GPU · 128 GB)",'fp16',[null,null,null,null]],
  sm8850:[16,84.8,84.8,"OnePlus 15 (16 GB · LPDDR5X Ultra+)",'int8',[null,null,89.4,null]],
  sm8750:[16,76.8,84.8,"Samsung Galaxy S25 Ultra (LPDDR5X-9600 · 기기별 구성 가정)",'int8',[null,null,65.25,null]],
  dimensity9500:[16,76.8,85.3,"vivo X300 Pro (표준 16 GB · LPDDR5X Ultra)",'int8',[null,null,100,null]],
  a19pro:[12,76.8,76.8,"iPhone 17 Pro / 17 Pro Max (12 GB)",'int8',[null,null,35,null]],
  m3ultra:[512,819,819,"Mac Studio (M3 Ultra · 80-core GPU · 512 GB)",'fp16',[null,null,null,null]],
  spark:[128,273,273,"NVIDIA DGX Spark (GB10 · 128 GB)",'int4',[null,null,null,500],[null,null,null,1000]],
  rtx5090:[32,1792,1792,"NVIDIA GeForce RTX 5090 (32 GB)",'fp16',[209.5,419,838,1676],[419,838,1676,3352]],
  rtxpro6000:[96,1792,1792,"NVIDIA RTX PRO 6000 Blackwell Workstation (600W · 96 GB)",'int4',[503.8,1007.6,1007.6,2015.2],[1007.6,2015.2,2015.2,4030.4]],
  r9700:[32,640,640,"AMD Radeon AI PRO R9700 (32 GB)",'fp16',[191,383,383,766],[383,766,766,1531]],
  w7900:[48,864,864,"AMD Radeon PRO W7900 (48 GB)",'fp16',[123,null,123,245]],
  thor:[128,273,273,"NVIDIA Jetson AGX Thor Developer Kit (T5000 · MAXN 130W · 128 GB)",'int4',[null,517,517,1035],[null,1035,1035,2070]]
};
module.exports=targets;
