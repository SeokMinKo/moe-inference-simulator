# Workload와 Batch 확장 Δ2 · 2026-12-12

L3 | DESIGN_FIRST | EPHEMERAL · CONFIRMED-AUTO. fccebc1에서 통합 브랜치를 확장한다. 원본 저장소 삭제와 운영 배포는 제외한다.

|작업|계약과 검증|
|---|---|
|W1 요청 경계|기본 UI는 E2E, 기존 쿼리는 Benchmark. 논문 4종과 응용 4종, Custom. 첫 출력은 Prefill 종료 시 생성하며 O−1회 Decode 후 마지막 KV 위치는 C+P+O−1이다. 1개 출력은 별도 Decode가 없다.|
|W2 메모리·스토리지|Warm, Cold, Prefix hit, Multi-turn을 구별한다. Prefix는 입력에 포함되며 이전 대화는 별도다. 전체 요청의 KV, 단계별 DRAM, SSD 양과 TTFT, TPOT, 총 시간을 보존한다. 메모리가 부족한 경우 속도를 숨긴다.|
|W3 스케줄링|고정 batch와 동시 요청 수, iteration당 토큰 예산을 분리한다. 각 요청은 정확히 한 번 완료한다. batch 1 단일 요청은 같은 예산의 동기 모델과 일치한다.|
|W4 화면·인계|고정 축 Workload Map, Batch와 Storage sweep, 보정 범위 표시, 이전 링크 복원, Colibri 제약을 검증한다. 모바일 375px 포함 실제 Chromium에서 동작해야 한다.|

W1 → W2 → W3은 tests/workloads.test.cjs에서 물리 계산을 검증한다. W4는 scripts/browser.cjs로 검증한다. serving 하위의 독립 실행 및 replay 한도는 보존한다. 수치 근거와 확인 결과는 아래에 기록한다.

W5는 독립 실측 계획이다. 네 가지 입력·출력 조합에서 장비당 640개의 고유 조건·반복을 생성하고 실제 관측 열을 비워 둔다. 측정한 값을 넣기 전 정확도 계산에 사용하지 않는다.

## 실험 조건과 해석

[RooflineDiag 논문](https://arxiv.org/html/2602.11506v5)과 [저자 코드](https://github.com/HuzhouNLP/RooflineDiag)의 p_tokens_list, n_tokens_list를 조합한다. 128과 4,096은 비교를 위한 고정 실험점이다. 실서비스 요청에서 장단을 판정하는 임계값으로 쓰지 않는다.

|프로필|입력 P|출력 O|이전 KV 0일 때 최종 KV 길이|우선 볼 값|
|---|---:|---:|---:|---|
|SISO · Short In, Short Out|128|128|255|초기 로드와 첫 응답 시간|
|SILO · Short In, Long Out|128|4,096|4,223|토큰 간 시간, 누적 SSD 읽기|
|LISO · Long In, Short Out|4,096|128|4,223|Prefill 분할 수와 첫 응답 시간|
|LILO · Long In, Long Out|4,096|4,096|8,191|최대 메모리, 총 시간|

Agent(16,384 → 512), Coding(32,768 → 4,096), Long RAG(65,536 → 512), Long Reasoning(8,192 → 16,384)은 적용 예시다. Custom에서 직접 입력할 수 있다. 모델별로 실제 지원되는 컨텍스트의 최대 길이는 런타임에서 별도 확인해야 한다. 합산 1,048,576과 출력 65,536은 계산기 입력 한도다.

### End-to-End

- 이전 대화 길이를 C, 입력에 이미 포함된 캐시 적중 길이를 H로 둔다. Warm은 가중치가 상주 가능한 만큼 적재된 상태다. Cold는 같은 상주량을 실행 시작에 한 번 읽는다. Prefix hit에서는 H = floor(P × 적중률)이고 최소 한 토큰을 새로 처리한다. Multi-turn에서만 별도 C를 받는다. 둘 다 시작 KV가 이미 메모리에 있다고 가정한다. 요청 간 물리적 페이지 공유는 제외한다.
- Prefill은 C+H에서 P−H개를 처리한다. 첫 출력은 Prefill 종료 시 생성되고, 나머지 O−1회는 매번 KV를 읽고 1토큰만큼 기록한다. 실제 예약량은 C+P+O−1 기준이다. Qwen4와 M4의 sparse 조회는 주 KV 2,048개로 제한하고 전체 저장량 및 index는 따로 센다. 이 한도는 근사치다. Inkling의 512-token window는 저장량과 조회량이 포화된 뒤에도 새 토큰을 기록한다.
- TTFT(Time To First Token)는 시작 적재+Prefill 시간이다. TPOT(Time Per Output Token)는 첫 토큰을 제외한 평균 생성 간격이다. 총 시간은 TTFT + (O−1) × TPOT로 계산한다. O=1이면 총 시간은 TTFT이고 TPOT는 정의하지 않는다. End-to-End 처리량은 B × O / 총 시간이다. 총 SSD GB에는 최초 적재, 모든 Prefill chunk, 모든 Decode step의 읽기가 포함된다. Cold 적재 시간은 네트워크 다운로드나 런타임 초기화를 포함하지 않는다.
- Benchmark에서는 PP와 TG가 같은 초기 깊이에서 독립적으로 시작한다. PP는 Prefill 처리량, TG는 생성 처리량이다. 총 지연을 합성하지 않는다. 공개 보간은 이 모드에서만 사용하며 과거 depth 쿼리는 이 모드로 열린다.

### Batch

고정 Batch B에서 한 번에 각 요청에 할당되는 Prefill 길이는 최대 floor(Token budget / B)이다. 매번 expert 합집합과 이전 KV를 다시 계산한다. 표의 Union은 층당 Decode에서 접근하는 서로 다른 expert 수다. 합산 Decode tok/s = B / 평균 step 시간(초), 요청별 tok/s = 1 / 평균 step 시간이다. SSD GB/s는 같은 Decode 시간 구간의 읽기 속도다. 대기 비율이 50%를 넘으면 SSD로 표시하고 그 외에는 OI와 ridge의 상대 위치를 표시한다. 이 분류는 진단 규칙이다.

기본 B=1, 비교점은 2의 거듭제곱으로 Mobile 4, Halo 16, Spark 32, Unified 64까지이며 선택한 B도 포함한다. 장비별 상한은 화면 비교용이다. 동시 요청 수(Concurrency)는 한꺼번에 도착한 요청의 수, 슬롯(Batch)은 활성 요청의 상한, Token budget은 한 step의 전체 처리 토큰 상한이다. 세 값은 각각 설정한다.

Continuous batching은 [vLLM의 chunked prefill 정책](https://docs.vllm.ai/en/stable/configuration/optimization/#chunked-prefill)을 참고한다. 동시 도착한 같은 길이의 유한 요청 집합에서 이미 생성 중인 요청을 먼저 처리하고 남는 예산에 도착 순서로 입력을 채운다. 한 step에 Prefill을 끝낸 요청은 다음 step부터 Decode한다. 빈 슬롯에 대기 중인 요청을 넣는다. Max queue는 최초 슬롯 배정까지의 최댓값이며, Mean TTFT는 대기와 적재를 포함한 전체 요청 평균이다. 혼합 step은 독립 라우팅으로 하나의 합집합을 적용한다. 예산과 슬롯이 충분하면 혼합 step이 없을 수도 있다. 실제 엔진의 선점, 임의 도착 분포, 병렬 통신 및 p99를 재현하지 않는다. 과도한 이벤트 계산은 사유와 함께 생략한다.

### 실측 계획

Calibration 탭에서 CSV를 내려받는다. Qwen4-35B-A3B, FP16 KV, 추측 디코딩 비활성, Token budget 8,192를 기준으로 워크로드 4종 × Batch 1·2·4·8 × 엔진 2종 × Q4·Q8 × Cold·Warm × 5회 = 장비당 640행이다. 지원하지 않는 조합은 상태에 사유를 적고 측정값은 비운다. 장치, 엔진 버전, 백엔드, 전력 모드, 모델 파일 해시를 기록한다. Cold에서 실제 읽힌 바이트와 페이지 캐시 상태를 확인한다. 반복마다 첫 토큰 시간(ms), 평균 토큰 간 시간(ms), 전체 출력 처리량(tok/s), 총 SSD 읽기(GB)를 수집한다.

엔진과 장비를 통째로 분리해 외부 검증하고 5회 반복의 중앙값을 조건별로 집계한다. 95% 목표를 각 양수 지표의 평균 절대 백분율 오차(MAPE) ≤ 5%로 해석한다. 실측 SSD 읽기가 0인 경우에는 GB 절대 오차를 별도 보고한다. 결측·미지원 비율은 분리해 기록한다. 현재 이 계획의 측정값은 0건이며 기존 Benchmark 보간 8건은 검증 모수가 다르다.

## 검증 기록

2026-12-12, Linux, Node.js 24.24.0. W1~W3은 연결 길이, 시작 적재, prefix, 예산 분할과 스케줄링 검사를 추가해 구현 전 불일치를 확인한 후 수정했다. W4는 4개 지도와 TPOT 전환이 빠진 상태에서 브라우저 실패를 확인했다. W5는 CSV 미구현 오류를 재현하고 640행의 고유성과 관측 열 공백을 검사했다.

- npm ci --ignore-scripts, npm run check, npm test 실행. 루트 39/39와 SSD 332/332가 통과했다. 모델의 단위 및 보존 검증과 기존 시뮬레이터 회귀를 포함한다.
- scripts/browser.cjs는 Chromium 1440, 1024, 375px에서 프로필·배치·TPOT 그래프·모드 전환·링크 복원·오류 처리·CSV 다운로드와 기존 SSD Worker를 점검한다. 세 화면에서 모두 통과했다.
- npm run benchmark에서 단일 장비 중간 깊이의 Prefill MAPE 1.9698%, Decode 1.5719%, 합산 1.7709%를 재확인했다. 기존 단일 HTML 재빌드 결과도 동일했다.
