# Inference Lab · MoE Inference Simulator

모델과 시스템을 고르면 **Prefill과 Decode의 Roofline, 배포 적합성 지도, 메모리 배치, SSD 전송량**을 함께 계산합니다. 계산은 로컬 브라우저에서 실행됩니다. 이 앱은 추정과 민감도 분석용이며 모델 답변 품질이나 서비스 SLA를 예측하지 않습니다.

[평가표 v1](docs/quality/rubric-v1.md) · [개선 전후 검증 결과와 재현 방법](docs/quality/evidence.md) · [이전 계산 정합성 검토](docs/unification/audit.md)

[UI·UX 평가표](docs/quality/ux-rubric-v1.md) · [화면 전후 비교와 실행 기록](docs/quality/ux-evidence.md)

## 기준과 비교하기

1. 개요에서 **기준 저장**을 누릅니다. 기본 배치 1의 요청당 Decode와 전체 Decode가 기준이 됩니다.
2. 설정의 **입출력**에서 Batch를 4로 바꿉니다. 휴대폰은 설정 하단에 바뀐 요청당 속도와 TTFT가 표시됩니다. **결과 보기**를 눌러 여섯 지표의 변화를 비교합니다.
3. 병목 표시 옆의 **대역폭 조정** 또는 **연산 조정**을 누르면 해당 설정으로 이동합니다. **기준 복원**으로 이전 조건을 불러올 수 있습니다. Benchmark와 End-to-End는 계산 단위가 달라 모드를 바꾸면 변화율을 생략합니다.

## 하드웨어 조합

- Inference Lab의 System에서 기존 시스템 또는 Roofline Lab의 가속기를 고릅니다. H200과 B200은 각각 대응하는 HBM3E를 불러옵니다. 나머지 가속기는 현재 메모리를 유지합니다. Jalapeño는 연산 Peak를 입력해야 합니다.
- Memory는 LPDDR5X·LPDDR6·HBM3E의 용량과 대역폭을, Storage는 UFS·PCIe·HBF의 읽기 상한을 설정합니다. 저장장치 용량은 DRAM에 추가되지 않습니다. 지연 및 QD는 별도 가정입니다.
- Hardware에서 메모리와 연산 효율을 각각 조정합니다. 기존 실험은 100%를 유지하고 Roofline 버튼은 70%와 35%를 적용합니다. 임의 조합은 실측이나 실제 제품의 호환성을 의미하지 않습니다.
- Roofline Lab에서 선택한 연산 장치와 데이터 공급 계층을 Inference Lab으로 적용할 수 있습니다. 비교용 기준 장치는 가져오지 않습니다. 원래 실험 복원 링크는 기존 설정을 그대로 유지합니다.
- 공통 목록은 `hardware.js`에 있습니다. 수정 후 `node scripts/build.cjs`로 독립 실행형 HTML을 갱신하세요.

## 실행

저장소 루트에서 다음 명령을 실행하고 [통합 화면](http://127.0.0.1:8000/)을 엽니다. 정적 파일만으로 실행되며 아래의 npm 설치는 개발·검증용입니다.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

|경로|사용 목적|
|---|---|
|[index.html](index.html) · 개요|모델·시스템과 요청을 선택해 첫 토큰 시간(TTFT), 토큰 간 시간(TPOT), 총 시간과 단계별 Roofline을 확인합니다.|
|워크로드 · 모바일 부하|SISO, SILO, LISO, LILO의 적합성 지도를 같은 축에서 비교합니다. 각 카드의 버튼으로 조건을 적용합니다.|
|배치|배치 크기에 따른 전체·요청별 Decode 속도, TPOT, SSD 읽기 속도와 병목을 비교합니다. 하단에서는 동시 요청의 대기 시간을 추정합니다.|
|스토리지 · 모바일 I/O|공통 가중치·expert·PLE·KV 용량과 SSD 전송량, 대기 시간을 비교합니다. Colibri에는 새 입력이 있으면 시작 KV가 0인 요청도 전달할 수 있습니다. 출력은 최대 1,024토큰입니다.|
|비교|기준 저장 또는 이름을 붙여 저장한 최대 50개 실험을 현재 설정과 비교하고 CSV로 내보냅니다.|
|목표 탐색 · 모바일 탐색|단일 변수 비교 또는 요청당 Decode와 첫 토큰 시간에 맞춘 DRAM·저장장치·연산 후보 탐색을 실행합니다.|
|보정|Gufo·llama.cpp의 물리 상한과 보간 오차를 비교합니다. 현재 설정의 E2E 실측 대조용 JSON과 별도 640회 계획 CSV를 제공합니다.|
|[batch.html](batch.html) · [사용법](docs/BATCH.md)|기존 동기 배치, IFP 재선택, 자동 sweep. 기존 단일 HTML은 이 화면 전용입니다.|
|[serving/](serving/README.md)|Colibri, AFM 3, BigMoEEdge의 이벤트 재생과 캐시 정책. Worker는 HTTP에서 실행하세요.|
|[roofline-lab/](roofline-lab/README.md)|기본 모델 Qwen4-35B-A3B, DeepSeek V4.1 Flash, Qwen3.8 Flash Next의 하드웨어 비교, 단계별 sweep, SVG 내보내기.|

### 실험 저장과 결과 해석

- **기준 저장 → 설정 변경 → 비교**에서 바뀐 입력과 기준 대비 요청당 Decode 증감률을 확인합니다. 전체 Decode는 고정 배치의 합산 처리율입니다. E2E 전체는 첫 토큰 대기를 포함한 전체 출력 토큰 수를 경과 시간으로 나눕니다. Undo는 현재 탭에서 최근 입력을 취소합니다.
- 저장한 조건은 브라우저에 남습니다. 링크 복사는 활성 실험을 공유하고 목표 탐색에서는 목표·후보·실행 기준도 복원합니다. 비교 링크는 저장된 실험 이름과 조건, 선택 지표를 포함합니다. 공유하기 전에 측정값과 실험 이름을 확인하세요.
- **실험 JSON 저장**은 계산 버전과 빌드, 결과 요약, 비교 기준, 마지막 탐색의 전체 후보와 결과를 보존합니다. JSON 열기는 기존 실험을 덮어쓰지 않고 사본에서 재계산합니다. 버전이 다르면 저장 당시 결과와 비교하세요. 공유 링크는 현재 코드로 다시 계산합니다.
- 목표 탐색은 입력한 조합만 비교해 DRAM 용량, 저장장치 GB/s, TOPS 순으로 작은 후보를 먼저 표시합니다. 기본 모바일 예시는 150개 조합에서 요청당 15 tok/s 이상, TTFT 2초 이하를 검사합니다. 추천은 가격, 전력, 실제 지원 여부를 고려하지 않습니다. 역산은 추천 조건에서 한 축씩 변경한 이산 후보의 한계입니다. 실패 시 현재 조건을 사용합니다. 비교 표의 에너지 추정은 직접 입력한 평균 W에 전체 경과 초를 곱한 J입니다.
- Custom MoE는 공통 파라미터와 균등한 Expert를 가정합니다. 공개 구조는 가능한 경우에만 활성량에서 공통 파라미터를 역산합니다. KV는 사용자가 확인해야 합니다. Predictor 용량은 총 파라미터와 별도입니다. Decode에서 선택한 Expert 집합을 Repick 주기만큼 유지하며 반복 경계에서만 갱신합니다.
- Storage의 요청 크기는 십진 KB입니다. 랜덤 대역폭은 장치 대역폭을 넘지 않습니다. 겹침 시간은 연산·DRAM 시간과 I/O 시간 중 작은 값에 overlap 비율과 적시 도착률을 곱합니다. 이벤트 모드는 읽기가 있는 단계에 시드 기반 추가 지연을 넣어 꼬리 지연을 시험합니다. 이 P99는 실측 분포가 아니며 분석 요약 수치에는 더하지 않습니다.
- 고급 화면 상단의 원래 실험 복원 링크로 돌아갑니다. IFP는 PLE를 상주시킨 뒤 Expert 캐시를 다시 배분하고 기존 KV를 예약합니다. SSD Serving의 첫 화면은 통합 계산을 재사용합니다. 별도로 여는 Colibri는 평균 KV, 추가 런타임, PLE 상주, 독립 요청 및 miss 재적재를 사용합니다. 통합 화면의 Repick과 fio는 이 별도 계산에 적용되지 않습니다. Roofline Lab은 공통 하드웨어와 워크로드를 자체 모델 3종에 적용합니다. 이들 결과는 하나의 엔진에서 나온 동일 조건의 수치로 해석할 수 없습니다.

### 저장장치 분석과 재현

- 통합 모델은 연산·DRAM·저장장치의 전체 서비스 시간을 비교해 시간 비중이 가장 큰 자원을 병목으로 판정합니다. 노출된 대기는 연산·DRAM과 겹치지 않고 남은 I/O 시간을 보여 주는 보조 지표입니다. Overview의 +10% 표는 한 자원만 바꿔 다시 계산합니다. 연속 배칭은 요청마다 첫 Decode와 Repick 경계의 Predictor와 Expert 교체를 반영합니다.
- Storage에서 선택당 전송량, 1·10·100 ms 이동 구간의 최대 평균 GB/s와 발행 명령을 확인합니다. 서비스 중 균일 전송을 가정합니다. ITL은 첫 토큰 이후 간격입니다. 32회 합성 지연 반복의 95% 구간은 시드를 바꿔 계산한 P99 평균의 정규 근사입니다. 장치 P99나 실제 예측 오차를 보장하지 않습니다.
- 저장장치 설정에서 fio의 고정 블록 크기 읽기 JSON 파일을 최대 128개 측정점까지 불러올 수 있습니다. 예를 들어 별도 측정한 read 또는 randread 결과에 `bs=128k`, `iodepth=16`, `numjobs=1`을 기록합니다. 여러 작업은 group_reporting=1로 합칩니다. [fio 단위 규칙](https://fio.readthedocs.io/en/latest/fio_doc.html#units)에 따라 기본 kb_base=1024에서 4k는 4,096 B, 4KiB는 4,000 B입니다. kb_base=1000에서는 반대로 해석합니다. JSON 출력의 bw는 1,024 B/s 단위이며 bw_bytes가 있으면 우선합니다. BS와 QD가 같은 중복점은 제거한 뒤 불러오세요.
- Expert·PLE 전송마다 log₂(BS), log₂(QD) 평면의 최근접 측정 대역폭에 하드웨어 상한을 적용합니다. BS 또는 QD가 근접점의 ¼~4배 범위를 벗어나면 설정 대역폭과 지연을 씁니다. 범위 안에서는 지연을 중복 가산하지 않습니다. 시작 적재는 별도의 순차 대역폭 가정입니다. Storage의 **fio 대역폭 적용 범위** 표에서 시작·Prefill·Decode 전송량 중 이 곡선을 사용한 비율을 확인할 수 있습니다. 전송량 자체는 모델 추정값입니다. fio clat P95·P99·P99.9는 호스트 완료 지연입니다. NAND 내부 지연은 역산하지 않습니다. 장치 세대와 I/O 경로는 편집 가능한 예시이며 경로는 QD만 설정합니다.

### 긴 문맥의 연산량을 포함하는 방법

Custom MoE에서 **Q 폭**에 층당 query head 수 × head 차원을, **Attention 층 수**에 full attention을 수행하는 층 수를 입력합니다. 예를 들어 32개 head와 128차원이라면 Q 폭은 4,096입니다. Q 폭 0은 기존 계산을 유지합니다. 공개 구조를 새로 불러오면 0으로 돌아갑니다. 이 입력은 KV 크기를 바꾸지 않습니다. KV는 별도로 입력해야 합니다.

기존 문맥이 `p`토큰, 새 토큰이 `n`개이면 causal attention의 쌍 수는 `n × p + n × (n + 1) / 2`입니다. 각 쌍의 연산 수는 `4 × Q 폭 × Attention 층 수`입니다. QKᵀ와 AV의 곱셈과 덧셈을 세고, 가중치 투영은 기존 활성 파라미터 연산에 둡니다. 고정 배치는 요청 수를 곱하고 연속 배칭은 각 요청의 기존 문맥으로 계산합니다. Overview에서 추가 연산의 비중을 확인하세요. softmax, sparse attention, GDN의 추가 비용 및 실제 커널 효율은 별도입니다. 프리셋과 고급 앱에는 이 방식의 full attention을 자동 적용하지 않습니다.

### 내 장비에서 측정한 값과 대조하기

1. End-to-End에서 장비·모델·입출력·배치·캐시 조건을 맞춥니다. 출력은 최소 2토큰입니다. Calibration → **실측 양식 저장**을 누릅니다. 실험 JSON도 따로 저장하면 같은 설정을 복원할 수 있습니다.
2. JSON의 `metadata`에 장비, 엔진과 버전, 백엔드, 모델 식별자와 양자화 정보를 기록합니다. `runs`에 실행별 양의 정수 `id`, 첫 토큰까지의 시간 `ttft_ms`, 첫 토큰 이후 시간 ÷ (출력 수 − 1)인 `tpot_ms`를 넣습니다. 시간은 ms이고 동기 배치에서는 동일한 길이 요청의 평균입니다. 같은 설정을 5회 이상 측정하는 것을 권장합니다. Cold 적재 포함 여부와 네트워크·대기 시간 제외 여부를 일치시키세요.
3. 같은 빌드와 설정에서 **기록 불러오기**를 누릅니다. 지표마다 100 × (예측 − 실측) ÷ 실측을 구하고 그 절댓값의 평균(MAPE), 부호를 유지한 평균(편향), 최대 절대 오차를 표시합니다. 음수 편향은 시간을 짧게 추정한 경우입니다. 비교 결과도 JSON으로 받을 수 있습니다.
4. 2 MB, 1,000회까지 허용합니다. 잘못된 표본이 있으면 파일 전체를 거부합니다. 측정 파일은 브라우저에서 처리하며 모델을 자동으로 보정하지 않습니다. 앱은 실제 장비가 기록과 일치하는지 독립적으로 확인할 수 없습니다. 양식에는 fio 측정점이 포함될 수 있으므로 외부 공유 전 내용을 확인하세요.

### 장문 LISO와 병목 분석

1. **Workloads → LISO · 4K–256K**에서 4K, 8K, 128K, 256K 입력과 128토큰 출력을 같은 축에서 비교합니다. 원하는 카드에서 적용을 누릅니다.
2. **Overview → System architecture**에서 Prefill과 Decode를 전환합니다. Compute, DRAM, SSD 또는 UFS 순으로 시간 비율을 표시합니다. 가중치 읽기, KV 읽기·쓰기, 저장장치 적재 중 하나를 선택하면 해당 경로와 전송량을 확인할 수 있습니다. 비율은 70% 이상 빨강, 30% 이상 70% 미만 노랑, 0% 초과 30% 미만 파랑, 미사용 회색입니다. 각 자원은 시간상 겹칠 수 있습니다.
3. **Inter-token latency**에서 토큰 간격과 P50·P95·P99를 확인합니다. CSV에는 127개 간격과 누적 시각이 들어갑니다. Batch의 연속 배칭 표에는 여러 요청의 간격을 합친 P95와 P99를 표시합니다.

[장문 입력, ITL, 블록도 계산 근거](docs/unification/flow.md) · [로컬 서버에서 16 GB, 256K 예시 열기](http://127.0.0.1:8000/?mode=e2e&system=edge&prompt=262144&output=128)

### 결과 해석

기본값은 Strix Halo 128 GB와 Qwen4-35B-A3B UD-Q4_K_XL, End-to-End, LISO(4,096 → 128), Warm start, Batch 1입니다. Prefill에서 첫 출력 토큰을 만들고 127회 Decode합니다. Copy link로 조건을 공유할 수 있습니다. 메모리를 16 GB로 바꾸면 SSD 대기가 처리량에 미치는 영향을 비교할 수 있습니다.

**Batch 실험 순서**는 단일 요청의 응답 시간 확인 → 고정 Batch별 처리량과 TPOT 비교 → Batch 탭에서 Concurrency와 Token budget을 바꾸며 대기 시간 확인입니다. 예를 들어 Batch 4, Concurrency 8은 동시에 도착한 8건을 최대 4건씩 실행합니다. 한 번에 처리하는 토큰 수는 Token budget으로 제한합니다. [워크로드와 검증 방법](docs/unification/workloads.md)에 가정과 단위를 정리했습니다.

- **Benchmark · PP / TG**는 깊이 8,192에서 독립적인 pp2048과 tg128로 시작합니다. **Engine fit**은 각 단계의 Gufo 또는 llama.cpp 공개 측정점 사이의 보간입니다. End-to-End, Workloads, Batch는 물리 모델을 사용합니다.
- **Roofline bound**는 이상적인 연산·대역폭 한계입니다. **SSD estimate**는 균등 라우팅 가정에 노출된 I/O 대기 시간을 추가한 값입니다.
- [12월 4~7일 원자료](https://github.com/gufo-org/gufo/blob/112e3e87e620f0131d31c6538cbf8b550e067e46/docs/internal/models/qwen4-35b-a3b/BENCHMARKS.md)의 깊이 8,192 관측 8점에서 물리 상한의 MAPE는 240.77%, 엔진별 보간은 1.77%입니다. 물리 상한은 이상적인 한계입니다. 두 수치로 E2E 예측 정확도를 판단할 수 없습니다.
- [12월 24일 Gufo HTTP](https://github.com/gufo-org/gufo/blob/b2825c1c0bfa3d2424f0560aa952eeb1f6abb229/docs/internal/models/qwen4-35b-a3b/BENCHMARKS.md) 프로필은 별도 선택합니다. 캐시 깊이 4,096과 32,768에서 측정한 토큰당 시간을 선형 보간합니다. 사이의 세 깊이 12점에서 기존 Gufo 보간 MAPE는 13.48%, HTTP 전용 보간은 1.14%입니다. 같은 장비에서 빌드와 실행 방식이 함께 바뀌었습니다. 범위 밖에서는 물리 모델로 돌아갑니다.
- 원본 두 앱의 고급 기능은 유지했습니다. 구형 IFP 학습용 quality 값은 통합 성능 진단이나 정확도 평가에 사용하지 않습니다.

[알고리즘·ERRC·출처](docs/unification/review.md) · [검증 기록](docs/unification/evidence.md) · [요구사항](docs/unification/spec.md)

## 개발 및 배포 검증

깨끗한 작업 트리에서 `npm run quality`로 고정 평가를 실행합니다. Node.js 22 이상, npm, Python 3, Chromium이 필요합니다. Playwright 브라우저가 없으면 `CHROME`에 호환되는 Chromium 실행 경로를 지정하세요. 명령은 `npm ci`로 개발 의존성을 다시 설치하고 기존 빌드·시험·감사와 추가 평가를 실행합니다. 자동 검증할 수 없는 외부 장비 항목은 별도 심사로 남습니다.

통합 화면의 원본은 저장소 루트에 있습니다. 블록도는 `silicon.js`와 `silicon.css`, 단계별 전송량 계산은 `diagnosis.js`에 있습니다. Sites용 정적 파일도 `npm run stage`로 만든 `_site/`를 사용합니다. GitHub에 커밋하면 Sites가 자동으로 갱신되지는 않습니다.

Node.js 22 이상에서 실행합니다. stage는 깨끗한 Git 커밋에서만 동작합니다. GitHub Pages는 main에 병합하면 통합된 `_site/`를 게시합니다. SSD 릴리스 매니페스트는 같은 커밋을 참조합니다.

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run benchmark
npm audit --audit-level=high
node scripts/build.cjs
git diff --exit-code -- moe-inference-simulator.html
npm run stage
npx playwright install chromium
python3 -m http.server 8844 --bind 127.0.0.1 -d _site &
server=$!
node scripts/browser.cjs
kill "$server"
```

외부 Chromium을 사용하려면 CHROME 환경 변수로 실행 파일을 지정합니다. 향후 기기별 보정은 [검증 설계](docs/unification/review.md)의 독립 실험 조건을 따릅니다.
