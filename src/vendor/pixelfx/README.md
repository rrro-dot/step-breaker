# vendor/pixelfx

[pixelfx](https://github.com/patch-gg/pixelfx) (MIT, Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo Duprez) 원본 그대로 복사.
버전은 `VERSION` 파일의 커밋 해시. 수정 금지 — 게임 쪽 연동·32색 스냅은 `src/pixelfx.js`의 `LightningDashFX` 래퍼에서 처리.

- `core/` 엔진 전체 (createFx · createAct · composite …)
- `fx/lightning/thunderclap.js` 번개 대시 본체 (act 포함)
- `fx/lightning/lightning-strike.js` 착지/관통 낙뢰
- `fx/lightning/electrified.js` 충전 완료 전기 아우라
- `fx/lightning/_lib.js` 번개 공용 함수
- `fx/impacts/bullet-impact.js` 적·보스 피격 타격 이펙트
- `fx/impacts/crit-hit.js` 보스 막타 전용 크리티컬 이펙트
- `fx/impacts/parry.js` 2히트 적 첫 타격 갑옷 벗김 이펙트
- `fx/impacts/_lib.js` 타격 이펙트 공용 함수

업데이트: 원본 저장소에서 같은 경로의 파일을 덮어쓰고 `VERSION`을 갱신.
