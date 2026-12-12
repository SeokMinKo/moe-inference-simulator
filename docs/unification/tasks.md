# 검증 순서 Δ1

단일 작업 흐름. 기존 26 + 332 테스트의 동작을 보존한다. 원본 저장소, 운영 배포는 변경하지 않는다.

|순서|대상|관찰할 실패 → 완료 조건|검증|
|---|---|---|---|
|T1 R1|serving, batch, build|통합 경로 없음 → 양쪽 실제 구현 로드, 기존 결과 보존|node --test tests/integration.test.cjs, npm test|
|T2 R2 ← T1|model, diagnosis|미구현 좌표 → 손계산, 경계, 용량과 I/O 단조성|node --test tests/diagnosis.test.cjs|
|T3 R3 ← T2|benchmarks|엔진별 예측 없음 → 원표, 누수 방지, 오차 산출|node --test tests/benchmarks.test.cjs|
|T4 R4 ← T3|dashboard, staging|루트 그래프 없음 → 실 브라우저 그래프·공유·모바일 전환·오류 복구|node scripts/browser.cjs, npm run stage|

단위 검증은 실제 계산이며 외부 서비스 대역이 없다. 검증 결과는 evidence.md에 남긴다.
