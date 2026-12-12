# Δ1 검증 기록

기준 2026-12-12 · Node 24.24.0 · Linux · 로컬 구현 커밋 27b1c72. 문서 보완 후 같은 명령으로 재검사한다. 원본 두 작업 트리는 시작 시 깨끗했다.

|순서|요구사항 및 확인|명령 / 관찰|결과|
|---|---|---|---|
|1|R1 기존 동작|각 checkout에서 npm test|26/26, 332/332 통과|
|2|T1 경로와 자원 공유|node --test tests/integration.test.cjs|batch.html과 serving 부재로 실패 후 통과. 1 GB / 2 GB/s + 2 × 100 µs = 500.2 ms|
|3|T1 CI|npm test|기존 workflow 경로 참조 1건 실패. 실제 통합 CI 대상으로 변경 후 27/27, 332/332 통과|
|4|T2 손계산과 용량|node --test tests/diagnosis.test.cjs|좌표 누락, Q4 36.2 GB 누락, M4 미지원 재현 후 4/4 통과. 5모델 × 3정밀도 × 5용량 × 2배치 보존 검사 포함|
|5|T3 엔진 보간|node --test tests/benchmarks.test.cjs, npm run benchmark|기대 보간식 불일치 재현 후 1/1 통과. 8개 MAPE 1.7709%, 최대 3.0705%|
|6|T4 화면|CHROME=/tmp/chromium LAB_URL=http://127.0.0.1:8822/ node scripts/browser.cjs|차트 0개 및 SSD 75층 잔존 재현. 수정 후 소스와 _site 모두 OK 1440, OK 1024, OK 375. Playwright의 실제 Chromium, 추가 콘솔 오류 없음|
|7|T4 배포 구성|npm run stage|깨끗한 Git HEAD 기반, 39개 Serving 명세 항목. 중첩 디렉터리의 Git 상대 경로를 사용한다.|

브라우저 검사는 두 SVG, KV/Weights 전환, 엔진 변경, 오입력, 16 GB, 벤치마크, URL 복원, Colibri 40층 · 256 expert, 실제 simulation-worker.js, 불완전한 쿼리 거부와 배치 회귀를 확인한다. 시스템 Chromium launcher에 실행 파일이 없어 별도 Chromium 바이너리를 지정했다. Node 테스트는 실제 하드웨어 실행을 포함하지 않는다. 공개 배포, 원격 CI, 독립 장비 실측은 이 기록의 검증 범위에 포함하지 않는다.

## 남은 차이

- R3 부분 충족. 95%는 특정 조건의 깊이 보간에서만 충족했다. 같은 기기에서 측정한 값들이므로 기기 간 일반화나 독립 반복 측정으로 취급하지 않는다.
- R2 근사. 일부 모델의 비공개 형상과 runtime overhead는 [검토 문서](review.md)에 분리했다.
- 재발 방지. SSD URL 전달은 전체 필드를 검증한 뒤에만 반영하고 Worker에서 실행해 검증한다. 앞으로 입력 스키마 변경 시 이 테스트를 함께 변경한다.
