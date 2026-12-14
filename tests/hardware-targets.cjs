// Approved dense and sparse peaks, in FP16/BF16, FP8, INT8, INT4/FP4 order.
const targets = {
  x2extreme:[64,228,'int8',[null,null,80,null]],
  qualcomm80:[64,152,'int8',[null,null,80,null]],
  halo:[128,256,'fp16',[60,null,50,null]],
  panther:[64,153.6,'int8',[null,null,120,null]],
  lunar:[32,136.5,'int8',[null,null,67,null]],
  m5max:[128,614,'fp16',[null,null,null,null]],
  sm8850:[16,84.8,'int8',[null,null,89.4,null]],
  sm8750:[16,84.8,'int8',[null,null,65.25,null]],
  dimensity9500:[16,85.3,'int8',[null,null,100,null]],
  a19pro:[12,75.8,'int8',[null,null,35,null]],
  m3ultra:[512,819,'fp16',[null,null,null,null]],
  spark:[128,273,'int4',[null,null,null,500],[null,null,null,1000]],
  rtx5090:[32,1792,'fp16',[209.5,419,838,1676],[419,838,1676,3352]],
  rtxpro6000:[96,1792,'int4',[null,null,null,2000],[null,null,null,4000]],
  r9700:[32,640,'fp16',[191,383,383,766],[383,766,766,1531]],
  w7900:[48,864,'fp16',[123,null,123,245]],
  thor:[128,273,'int4',[258.5,517,517.5,1035],[517,1035,1035,2070]]
};
module.exports=targets;
