# Inference Lab 검증 결과 · 2026-12-27

**55 → 95 / 100**. [고정 평가표](rubric-v1.md)의 20개 항목 중 11개에서 19개로 증가했다. 95점은 통합 앱의 동작과 증거에 부여한 점수다. 별도 Serving의 이전 UI 점수와는 범위가 다르다. 실제 장비에서 성능을 95% 정확도로 예측한다는 의미는 없다.

|영역|수정 전|수정 후|새로 통과한 조건|
|---|---:|---:|---|
|계산 A1–A5|20 / 25|25 / 25|A4 문맥 위치에 따른 causal attention|
|스토리지 B1–B4|10 / 20|20 / 20|B2 fio 단위와 입력, B3 단계별 대역폭 적용 범위|
|검증 근거 C1–C4|5 / 20|15 / 20|C2 반복 실측 대조, C3 동일 표본의 상한과 보간 오차|
|사용성과 재현 D1–D4|10 / 20|20 / 20|D2 키보드 이동, D3 입력란과 오류 연결|
|회귀와 빌드 E1–E3|10 / 15|15 / 15|E2 개발 의존성 검사와 빌드 무결성|
|합계|55|95|C4 미확인|

## 검증 대상과 재현 절차

- [원본](https://github.com/SeokMinKo/moe-inference-simulator/commit/2d4afb9541ca7ada1d84f5accc6b5f513c1fecc1)에서 [평가표를 먼저 고정](https://github.com/SeokMinKo/moe-inference-simulator/commit/31d917864b137c9e3bc51a03c8f4aba2e2b1fdb9)했다. [실행기 고정본](https://github.com/SeokMinKo/moe-inference-simulator/commit/3a6095e673bd0b4da1e21b20c5a6e37aee39dea8)의 SHA-256은 `7fee1e99e2cf63447f35af59edb5d3e19d552ef7be8e7f208e7705ae49132777`이다.
- [수정된 코드](https://github.com/SeokMinKo/moe-inference-simulator/commit/28a97551c01123be6e11766f2f65880dc75360a6)와 검증한 로컬 커밋의 Git 트리는 모두 `9bb9e303b671955ab40aa408e1e813434a941df3`이다. 이후 문서에서 결과를 정리했다.
- Node 24.24.0, npm 11.21.3, Python 3.12.16, Linux Chromium 158.0.8127.0. Playwright 1.62.1은 lock 파일 기준이다. 시스템 브라우저 실행 파일이 없고 기본 다운로드가 실패해 두 평가 모두 같은 외부 Chromium을 사용했다. 제품 의존성에는 추가하지 않았다.
- 아래 명령은 원본 코드를 두 번째 작업 트리에 그대로 두고 실행기만 공유한다. 루트는 깨끗한 개선 브랜치로 준비한다. Playwright로 Chromium을 설치한 경우 CHROME을 생략할 수 있다. 검사는 각 트리의 node_modules를 다시 설치한다. 원본은 실패 항목으로 종료값 1이 예상된다.

```sh
git worktree add --detach ../baseline 2d4afb9541ca7ada1d84f5accc6b5f513c1fecc1
runner="$PWD/scripts/quality.cjs"
(cd ../baseline && node "$runner")
node "$runner"
```

일부 항목만 확인하려면 `node scripts/quality.cjs --only A4,B2,B3`처럼 실행한다. 전체 실행에는 설치와 감사용 npm 레지스트리 접근이 필요하다. 이후 보안 권고에 따라 감사 결과가 달라질 수 있다. C4는 자동 합산하지 않으며 추가 장비의 원자료와 실험 조건을 별도로 검토해야 한다.

## 실행 기록

|순서|조건|명령 또는 직접 검사|결과|범위|
|---|---|---|---|---|
|1|전체|원본에서 `CHROME=/tmp/chromium node ../lab/scripts/quality.cjs`|종료 1, 55점|A4, B2, B3, C2, C3, D2, D3, E2 실패. C4 보류. 기존 단위 시험 129+387 통과|
|2|E2|`node scripts/quality.cjs --only E2`, `node --test tests/*.test.cjs`|종료 0, 129개 통과|개발용 linkedom의 htmlparser2를 11.0.0으로 한정하고 domutils 4.1.2로 통합. 변경 그래프와 무결성 값을 확인하고 잠금 파일 검사값 갱신|
|3|B2, B3|`node --test tests/quality.test.cjs tests/dashboard-hardware.test.cjs`|수정 후 15개 통과|4KiB 오독, 측정 범위 혼합, 비균등 청크, 출력 1개, Cold 적재|
|4|A1–A5, B1–B4, C1|`node scripts/quality.cjs --only A1,A2,A3,A4,A5,B1,B2,B3,B4,C1`|종료 0, 50/50|단일 요청, 배치 및 청크, prefix와 기존 문맥, 고정 보간 조건|
|5|C1–C3, D1, D4|`CHROME=/tmp/chromium node scripts/quality.cjs --only C1,C2,C3,D1,D4`|종료 0, 25/25|실제 파일 다운로드와 업로드, 미측정값 분리, 320·375·1024·1440 px|
|6|D2, D3|`CHROME=/tmp/chromium node scripts/quality.cjs --only D2,D3`|종료 0, 10/10|Tab, Enter, Esc, 입력 오류·복구|
|7|전체|`CHROME=/tmp/chromium node scripts/quality.cjs`|종료 1, 90점|첫 통합 회귀에서 목표 탐색 첫 입력 후 두 번째 필드가 사라져 E3 실패|
|8|D2, E3, B3|`node --test --test-name-pattern='sub-percent\|B3 storage\|D2 / E3' tests/dashboard-hardware.test.cjs`|종료 0, 3개 통과|키보드 대상과 탐색 결과 영역의 중복 ID를 분리. 모바일에서 0.019%가 0%로 반올림되던 문제 수정|
|9|전체|`CHROME=/tmp/chromium node scripts/quality.cjs`|종료 0, 95점|루트 141/141, Serving 387/387, 양쪽 npm audit 0건. 독립 HTML, stage, 커밋 일치, Chromium 1440·1024·375 모두 통과|

## 결과 해석과 반례

- **긴 문맥**. 기본 Custom MoE에 128K 입력, 출력 128, Batch 1, Warm, 60 TOPS, 256 GB/s, 메모리 128 GB를 사용했다. Q 폭 0에서 첫 토큰은 16.384초다. Q 폭 4,096과 32개 full attention 층을 가정하면 4,503,633.987 GOP가 추가되어 91.445초가 된다. Decode는 두 조건에서 각각 약 9.46 tok/s로 DRAM 제한이 유지된다. 설정에 따른 민감도를 보여 주는 계산 예다.
- **fio 적용 범위**. Qwen4 기본 LISO, 메모리 16 GB, Cold, 4,096 B·QD 16의 2 GB/s 한 점만 사용한 합성 예에서 적용률은 Prefill 2.414%, Decode 0.019%, 요청 전체 0.407%다. 측정점을 넣어도 나머지 구간은 가정이다.
- **원시 상한과 보간**. [Gufo 12월 4~7일 표](https://github.com/gufo-org/gufo/blob/112e3e87e620f0131d31c6538cbf8b550e067e46/docs/internal/models/qwen4-35b-a3b/BENCHMARKS.md) 깊이 8,192의 8개 관측값에 대해 이상적 상한의 평균 절대 백분율 오차(MAPE)는 240.7693%, 보간은 1.7709%다. E2E 기본 화면은 이 보간을 쓰지 않는다.
- **버전 변화**. [2026-12-24 Gufo HTTP 표](https://github.com/gufo-org/gufo/blob/b2825c1c0bfa3d2424f0560aa952eeb1f6abb229/docs/internal/models/qwen4-35b-a3b/BENCHMARKS.md)에서 Q4와 Q8, pp2048과 tg128, 깊이 8,192·12,288·16,384의 12점을 대조했다. 양 끝 4,096과 32,768만 사용하는 새 보간은 1.1419%, 기존 Gufo 보간은 13.4769%다. 구간 내 평가점은 보간에 넣지 않았다. 같은 장비와 같은 문서 안의 비교이고 빌드와 실행 방식이 함께 변했다.
- **남은 검증**. C2는 합성 반복값으로 측정 파일 대조 기능만 검사한다. C4에 필요한 독립 장비의 동일 조건 E2E 측정 자료는 확보되지 않았다. 추가 장비에서 워크로드 2종을 각각 5회 이상 측정하고 TTFT와 TPOT 각각의 MAPE가 15% 이내인지 확인해야 한다. 검증 전에는 구매·배포 용량을 확정하는 근거로 사용할 수 없다.
