# Inference Lab · MoE Inference Simulator

모델과 시스템을 고르면 **Prefill과 Decode의 Roofline, 배포 적합성 지도, 메모리 배치, SSD 전송량**을 함께 계산합니다. 계산은 로컬 브라우저에서 실행됩니다. 이 앱은 추정과 민감도 분석용이며 모델 답변 품질이나 서비스 SLA를 예측하지 않습니다.

[계산 및 재현성 변경 사항과 검증 범위](docs/unification/audit.md)

## 실행

저장소 루트에서 다음 명령을 실행하고 [통합 화면](http://127.0.0.1:8000/)을 엽니다. 정적 파일만으로 실행되며 아래의 npm 설치는 개발·검증용입니다.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

|경로|사용 목적|
|---|---|
|[index.html](index.html) · Overview|모델·시스템과 요청을 선택해 첫 토큰 시간(TTFT), 토큰 간 시간(TPOT), 총 시간과 단계별 Roofline을 확인합니다.|
|Workloads|SISO, SILO, LISO, LILO의 적합성 지도를 같은 축에서 비교합니다. 각 카드의 버튼으로 조건을 적용합니다.|
|Batch|배치 크기에 따른 전체·요청별 Decode 속도, TPOT, SSD 읽기 속도와 병목을 비교합니다. 하단에서는 동시 요청의 대기 시간을 추정합니다.|
|Storage|공통 가중치·expert·PLE·KV 용량과 SSD 전송량, 대기 시간을 비교합니다. Colibri에 전달하려면 시작 KV가 1 이상이고 출력이 1,024 이하여야 합니다.|
|Calibration|고정된 엔진 보간 실험의 예측 오차를 표시합니다. 새 E2E 실험 계획을 별도의 CSV로 받을 수 있습니다.|
|[batch.html](batch.html) · [사용법](docs/BATCH.md)|기존 동기 배치, IFP 재선택, 자동 sweep. 기존 단일 HTML은 이 화면 전용입니다.|
|[serving/](serving/README.md)|Colibri, AFM 3, BigMoEEdge의 이벤트 재생과 캐시 정책. Worker는 HTTP에서 실행하세요.|
|[roofline-lab/](roofline-lab/README.md)|기존 하드웨어 부품 비교, 단계별 sweep, SVG 내보내기.|

### 장문 LISO와 병목 분석

1. **Workloads → LISO · 4K–256K**에서 4K, 8K, 128K, 256K 입력과 128토큰 출력을 같은 축에서 비교합니다. 원하는 카드에서 적용을 누릅니다.
2. **Overview → System architecture**에서 Prefill과 Decode를 전환합니다. Compute, DRAM, SSD 또는 UFS 순으로 시간 비율을 표시합니다. 가중치 읽기, KV 읽기·쓰기, 저장장치 적재 중 하나를 선택하면 해당 경로와 전송량을 확인할 수 있습니다. 비율은 70% 이상 빨강, 30% 이상 70% 미만 노랑, 0% 초과 30% 미만 파랑, 미사용 회색입니다. 각 자원은 시간상 겹칠 수 있습니다.
3. **Inter-token latency**에서 토큰 간격과 P50·P95·P99를 확인합니다. CSV에는 127개 간격과 누적 시각이 들어갑니다. Batch의 연속 배칭 표에는 여러 요청의 간격을 합친 P95와 P99를 표시합니다.

[장문 입력, ITL, 블록도 계산 근거](docs/unification/flow.md) · [로컬 서버에서 16 GB, 256K 예시 열기](http://127.0.0.1:8000/?mode=e2e&system=edge&prompt=262144&output=128)

### 결과 해석

기본값은 Strix Halo 128 GB와 Qwen4-35B-A3B UD-Q4_K_XL, End-to-End, LISO(4,096 → 128), Warm start, Batch 1입니다. Prefill에서 첫 출력 토큰을 만들고 127회 Decode합니다. Copy link로 조건을 공유할 수 있습니다. 메모리를 16 GB로 바꾸면 SSD 대기가 처리량에 미치는 영향을 비교할 수 있습니다.

**Batch 실험 순서**는 단일 요청의 응답 시간 확인 → 고정 Batch별 처리량과 TPOT 비교 → Batch 탭에서 Concurrency와 Token budget을 바꾸며 대기 시간 확인입니다. 예를 들어 Batch 4, Concurrency 8은 동시에 도착한 8건을 최대 4건씩 실행합니다. 한 번에 처리하는 토큰 수는 Token budget으로 제한합니다. [워크로드와 검증 방법](docs/unification/workloads.md)에 가정과 단위를 정리했습니다.

- **Benchmark · PP / TG**는 깊이 8,192에서 독립적인 pp2048과 tg128로 시작합니다. **Engine fit**은 각 단계의 Gufo 또는 llama.cpp 공개 측정점 사이의 보간입니다. End-to-End, Workloads, Batch는 물리 모델을 사용합니다.
- **Roofline bound**는 이상적인 연산·대역폭 한계입니다. **SSD estimate**는 균등 라우팅 가정에 직렬 I/O 시간을 추가한 값입니다.
- 95% 목표를 100 − MAPE ≥ 95로 해석했습니다. [공개 표](https://github.com/gufo-org/gufo/blob/main/docs/internal/models/qwen4-35b-a3b/BENCHMARKS.md)의 8,192 깊이 8개 관측값에서 MAPE는 1.77%였습니다. **같은 기기·같은 출처의 보간 검증**입니다. 다른 환경에서의 정확도는 검증 전입니다.
- 원본 두 앱의 고급 기능은 유지했습니다. 구형 IFP 학습용 quality 값은 통합 성능 진단이나 정확도 평가에 사용하지 않습니다.

[알고리즘·ERRC·출처](docs/unification/review.md) · [검증 기록](docs/unification/evidence.md) · [요구사항](docs/unification/spec.md)

## 개발 및 배포 검증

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
