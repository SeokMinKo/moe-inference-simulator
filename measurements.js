'use strict';
// The measurement file is an observation, never a set of model overrides.
const Measurements = (() => {
  const lab = typeof module === 'undefined' ? Lab : require('./diagnosis');
  const experiments = typeof module === 'undefined' ? Experiments : require('./experiments');
  const schema = 'inference-lab/measurements-v1';
  const fields = ['device','engine','backend','model'];
  function prediction(inputs) {
    const r = lab.diagnose(inputs,false);
    if (!r.connected || !r.feasible || !r.steps)
      throw Error('실행 가능한 E2E 설정과 출력 2토큰 이상이 필요합니다.');
    return {ttft:r.ttft*1000, tpot:r.decode.seconds*1000};
  }
  function template(inputs,build) {
    prediction(inputs);
    return {schema,build,version:experiments.version,inputs:{...inputs},
      metadata:Object.fromEntries(fields.map(key=>[key,''])),
      runs:[{id:1,ttft_ms:null,tpot_ms:null}]};
  }
  function summary(predicted,values) {
    const errors=values.map(value=>100*(predicted/value-1));
    const mean=xs=>xs.reduce((sum,x)=>sum+x,0)/xs.length;
    return {predicted,measured:mean(values),mape:mean(errors.map(Math.abs)),
      bias:mean(errors),worst:Math.max(...errors.map(Math.abs))};
  }
  function evaluate(inputs,build,data) {
    if (data?.schema!==schema || data.version!==experiments.version || data.build!==build)
      throw Error('양식 또는 계산 버전이 다릅니다. 이 빌드에서 새 양식을 받으세요.');
    if (!data.inputs || Object.keys(data.inputs).length!==Object.keys(inputs).length ||
        Object.keys(inputs).some(key=>!Object.hasOwn(data.inputs,key) || data.inputs[key]!==inputs[key]))
      throw Error('저장한 조건이 현재 설정과 다릅니다. 원래 실험을 복원하세요.');
    for (const key of fields) {
      const text=data.metadata?.[key];
      if (typeof text!=='string' || !text.trim() || text.length>256)
        throw Error('metadata.'+key+' 항목을 1~256자로 작성하세요.');
    }
    const runs=data.runs;
    if (!Array.isArray(runs) || runs.length<1 || runs.length>1000)
      throw Error('반복 측정은 1~1,000개까지 가능합니다.');
    const ids=new Set();
    for (const [i,row] of runs.entries()) {
      if (!Number.isSafeInteger(row?.id) || row.id<1 || ids.has(row.id))
        throw Error((i+1)+'번째 측정의 id는 중복 없는 양의 정수여야 합니다.');
      ids.add(row.id);
      for (const key of ['ttft_ms','tpot_ms']) {
        const value=row[key];
        if (!Number.isFinite(value) || value<1e-6 || value>1e12)
          throw Error((i+1)+'번째 측정의 '+key+' 값을 확인하세요. 허용 범위는 10⁻⁶~10¹² ms입니다.');
      }
    }
    const predicted=prediction(inputs);
    return {count:runs.length,ttft:summary(predicted.ttft,runs.map(r=>r.ttft_ms)),
      tpot:summary(predicted.tpot,runs.map(r=>r.tpot_ms))};
  }
  return {template,evaluate};
})();
if (typeof module !== 'undefined') module.exports = Measurements;
