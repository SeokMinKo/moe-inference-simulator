# 통합 판단과 알고리즘 리뷰 · 2026-12-12

## 어느 쪽을 남기는가

|기준|[moe-inference-simulator · c47ddac](https://github.com/SeokMinKo/moe-inference-simulator/tree/c47ddacf6df716fa12de1883d0effdcbb204ee82)|[MoE_SSD_Serving_Simulator · ef424cb](https://github.com/SeokMinKo/MoE_SSD_Serving_Simulator/tree/ef424cb49d7fe75425d016e6ff2008b3daed56d5)|
|---|---|---|
|강점|model.js의 배치별 expert 합집합, 독립 KV 양자화, 단계별 Roofline, sweep의 고정 축|core.js의 대기열과 공유 자원, Colibri 계층 배치, AFM 창 단위 로딩, BigMoEEdge CPU 경로, replay와 출처 검증|
|한계|1,000개 출력 고정, IFP 가정, 임의 품질 점수, 실제 캐시와 엔진 부재|프리셋의 토폴로지만 바꾸면 expert 크기와 커널 시간이 이전 값에 머묾. 상세 설정이 많고 동시 요청과 동기 배치의 의미가 다름|
|통합|일반적인 이름과 기존 Pages 경로를 유지하고 모델 계산 모듈에서 expertUnion과 calculateKV를 공유|serving 하위에 코드·데이터·테스트를 포함하고 StorageResource를 통합 계산에서 직접 사용|

별도 저장소 실행이나 네트워크 의존성 없이 한 커밋으로 실행된다. 두 번째 저장소의 스냅샷을 포함했으며 원래 커밋 이력과 옛 릴리스는 원본 저장소에 남는다. 출처가 다른 저장 시나리오는 기존 재현 검사를 그대로 받는다. [Linear](https://linear.app/)의 고정 내비게이션, 낮은 대비의 패널과 간결한 표를 참고해 설정과 결과를 분리했다.

## ERRC

|조치|변경 내용|검증 지점|
|---|---|---|
|Eliminate 제거|임의 quality 점수를 통합 화면에서 제거. PLE 전체를 매 토큰 읽거나 loop마다 모델을 추가 적재하는 계산을 배제|GLM 용량, Qwen 파일 용량과 random read 테스트|
|Reduce 축소|일반 진단에 필요한 설정을 좌측에 모으고 SSD 세부 제어는 접음. Prefill은 토큰별 반복 대신 합집합으로 계산|배치 1과 64, RAM 1–4,096 GB 경계|
|Raise 강화|입력 토큰과 출력 토큰 처리량, 물리 상한과 보정값, 요청당 시간과 합산 TPS를 분리. 메모리가 부족하면 속도 출력 중단 또는 SSD 비용 표시|원래 테스트 전체와 Worker, 수치 보존 및 범위 검사|
|Create 추가|두 단계의 적합성 지도, 엔진별 보간과 홀드아웃 표, 선택 조건 링크, Colibri 설정 전달|손계산, 외부 수치 대조, 모바일 브라우저|

## 물리 모델

[RooflineDiag v5 §2, 식 1–8](https://arxiv.org/html/2602.11506v5)에 맞춰 각 단계에서 W를 Gop, Q를 십진 GB, T를 초로 둔다. OI = W/Q, P = W/(1000T) TOPS, Ridge = 1000 × peak TOPS / BW이며 상한은 min(peak, BW × OI / 1000)이다. Hmem = max(0, 1 − OI/Ridge), Hcomp = max(0, 1 − P/peak)이다. 논문에서 T는 실측이다. 여기서는 T를 추정하므로 Hcomp는 실측 개선 여력이 아니다. 원시 물리 모델에서 계산된 점이 지붕 위에 놓이는 것은 식의 결과다.

가로축 C = OI/Ridge, 세로축 M = 선택한 메모리 수요 / 장치 메모리. Weights와 KV를 따로 선택할 수 있다. 기본 Total은 가중치에 KV와 예약 영역을 합산한 확장이다. C ≥ 1과 M ≤ 1을 각 경계의 적합 방향으로 선택했다. 두 조건을 만족하면 Good match, C만 낮으면 Bandwidth-bound, M만 높으면 Memory-limited, 두 제약이 겹치면 Offload-required다. 이 분류는 화면에서 선택한 메모리 항목의 위치만 뜻한다. 실행성은 항상 총량을 따진다.

아래의 독립 단계와 Warm 가정은 Benchmark 기준이다. 기본 End-to-End의 길이 누적, Cold 적재, 토큰 예산과 배치 스케줄링은 [워크로드 계산](workloads.md)에서 정의한다.

- W ≈ 2 × 활성 파라미터 × 처리 토큰 수. GLM에는 반복 계수를 적용한다. attention score와 softmax, 라우터·변환·멀티모달 커널은 별도 산정하지 않는다. 혼합 정밀도 장치 간 TOPS 환산은 시나리오 가정이다.
- 공통 부분과 routed bank를 총량 및 활성 크기에서 역산한다. E개 중 k개를 고르는 N개 독립 선택의 합집합은 ceil(E × (1 − (1 − k/E)^N)). Prefill은 N = prompt × batch, Decode는 N = batch다. KV depth는 각 독립 실험의 시작점이다. KV 용량에는 두 실험 중 더 긴 길이를 쓴다. Decode는 각 step에서 읽기와 쓰기, 연산 및 전송 시간을 계산한 뒤 평균한다. 두 측정값을 합쳐 TTFT를 만들지 않는다.
- Trunk, KV/state와 reserve, expert bank, PLE 순으로 배치한다. 공통 부분과 expert 하나를 확보하지 못하면 속도는 null이다. 균등 선택과 warm cache를 가정해 선택량 × 비상주율로 miss를 추정한다. PLE는 16개 조회별 4 KiB 읽기를 가정한다. SSD service = ceil(requests / QD) × latency + bytes / min(SSD BW, DRAM BW). 두 종류의 I/O가 같은 자원을 쓴다. 총 시간은 max(연산, DRAM) + SSD service. SSD landing은 전송에 포함한다. 실제 페이지 병합, DMA 중첩, PCIe와 콜드 스타트는 이 근사식에 없다.
- Storage 탭은 모든 배치에 동일한 물리식을 쓴다. Colibri에는 단일 요청, 평균 KV, 별도 모델의 3% packing을 뺀 expert 크기와 PLE 상주 가정을 전달한다. 원래 앱의 OS 예약·cold 설정과 커널 시간은 별도다. 이 때문에 두 경로의 TPS 일치는 검증 목표가 아니다. 0 depth는 Colibri가 받지 않아 전환을 막는다.

## 모델 및 장치 근거

|항목|확인값과 가정|
|---|---|
|[Qwen4 config](https://huggingface.co/Qwen/Qwen4-35B-A3B/blob/main/config.json) · [HF 설명](https://huggingface.co/blog/qwen4)|35B 본체 + 약 20.5B PLE. 모델명의 3B는 반올림 표기이며 연산에는 HF의 약 3.8B를 사용했다. GDN 30개 FP32 state, QSA 10개, KV 2×256 및 4개당 128차원 index key. PLE는 두 번째 층의 2,048차원 출력이다.|
|[Q4](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF/tree/main/UD-Q4_K_XL) · [Q8](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF/tree/main/UD-Q8_K_XL)|파일 합계 36.2 / 62.3 GB, 두 번째 shard 11.5 / 21.8 GB를 테이블 용량 근사치로 사용. Gufo가 보고한 AR weight read 3.14 / 4.3 GB를 적용. 실제 상주량, MTP 블록과 padding 분리는 미측정.|
|[Inkling](https://thinkingmachines.ai/inkling/) · [config](https://huggingface.co/thinkingmachines/Inkling/blob/main/config.json)|975B / 41B, 6/256. 66개 중 55개 local 512토큰, 11개 global. local KV 헤드는 config의 16을 사용했다.|
|[GLM-5.4](https://z.ai/blog/glm-5.4?lang=en) · [GLM-5 config](https://huggingface.co/zai-org/GLM-5/blob/main/config.json)|750B 규모, 28층 2회, global KV 공유. GLM-5에서 가져온 40B와 78층, 8/256 및 MLA 근사치를 적용했다. 1 + 28/78 비용과 추가 512-token local KV는 추정이다. 공식 5.4 체크포인트 형상으로 검증하지 못했다.|
|[MiniMax-M4](https://arxiv.org/html/2612.11484v1) · [발표](https://www.minimax.io/blog/m4)|2.74T / 66B, 68층 중 64 MoE, 4/384. MSA2의 공유 KV 256, 4개당 index key 128, 조회 2,048개. MFlashKV 오프로딩은 모델링하지 않는다.|
|[MiniMax-M3.1-Flash](https://huggingface.co/MiniMaxAI/MiniMax-M3.1-Flash/blob/main/README.md) · [config](https://huggingface.co/MiniMaxAI/MiniMax-M3.1-Flash/blob/main/config.json)|428B / 23B, 4/128. 60층의 KV 4×128을 전부 읽는 보수적 근사.|
|[Strix Halo](https://www.amd.com/en/products/processors/desktops/ryzen/ryzen-ai-halo/ryzen-ai-max-plus-395.html) · [DGX Spark](https://docs.nvidia.com/dgx/dgx-spark/hardware.html)|각 128 GB, 256 / 273 GB/s. Halo의 60은 FP16 peak TFLOPS에서 가져왔다. Spark의 100 TOPS와 Mobile, Unified 512 설정은 수정할 수 있는 가정이다.|

## 엔진 보정과 반례

[Gufo 공개 표](https://github.com/gufo-org/gufo/blob/main/docs/internal/models/qwen4-35b-a3b/BENCHMARKS.md) 2026-12-04~07, Strix Halo 128 GB, ROCm 10.1, Gufo release 및 llama.cpp 59b71652, 단일 AR. Q4 첫 표의 양자화는 같은 문서의 Q4 설명과 traffic에 따라 UD-Q4_K_XL로 해석했다. Q8 표는 UD-Q8_K_XL 명시. KV 정밀도는 독립 계측값이 아니며 기본 FP16 시나리오에서만 매칭한다.

16개 끝점과 8개 중간점의 역할을 고정한다. 양자화 2 × 엔진 2 × 단계 2마다 f = depth/32768, 예측 TPS = 1 / ((1−f)/TPS₀ + f/TPS₃₂₇₆₈). 예를 들어 Gufo Q4 decode는 1/(0.75/60.3 + 0.25/57.5) = 59.57 tok/s이고 실측 57.8 대비 오차는 3.07%다. 오차 = |예측−실측| / 실측 × 100, 각 행의 가중치는 같다. 보간값은 물리 상한 및 용량 검사 후에만 사용하며 단계 시간도 해당 처리량으로 다시 계산한다. 이 방식은 범위 안에서 경험적 지연을 추정한다. 물리 모델의 오차를 5%로 검증한 결과로 해석할 수 없다.

[RTX 3070 Laptop 사용자 실험](https://www.reddit.com/r/LowEndLocalAI/comments/1yewiro/)의 짧은 입력에서는 llama.cpp 39.3, Strata 71 tok/s였다. [다른 Halo 사용자](https://www.reddit.com/r/StrixHalo/comments/1ycvq4o/)의 Q8_0 41.7 tok/s는 MTP 사용값이다. 서로 다른 경로를 같은 계수로 학습시키면 오프로딩, 추측 수락률, 커널 변경이 한 항에 섞인다. 이 값들은 비교 전용이다.

다음 검증은 장비·작성자·실행 버전 단위로 통째로 분리하고, 같은 quant 파일 hash, 전력 모드, backend, KV 형식, batch, pp/tg, depth, MTP 상태를 기록한다. 각 반복의 지연과 처리량을 저장하고 고정한 계수로 외부 세트를 평가한다. 지원 범위 밖 비율과 단계별 MAPE, 최악 오차를 함께 공개한다. 현재 독립 장비 성능, SSD 오프로딩, TTFT의 95% 달성은 미검증이다.
