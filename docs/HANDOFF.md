# 스텝 브레이커 인계 문서

기준: `main` 17a3575 (PR #31 병합 직후, 2026-12-16). 다음 작업자(뮤즈 등)는 이 문서 → `AGENTS.md` → `RULES.md` 순서로 읽고 시작한다.

## 1. 게임 한 줄 요약

2버튼(◀ ▶) 픽셀 계단 오르기 로그라이크. 무한의 계단식 진행에 한국 설화 졸개·보스, 번개 대시, 피버, 갈림길, 보스 처치 상점이 붙어 있다.

- 저장소: https://github.com/rrro-dot/step-breaker (공개)
- 배포: https://rrro-dot.github.io/step-breaker/ (`main` 병합 시 GitHub Pages 자동 배포)
- 빌드 없음. 바닐라 JS ES 모듈을 `index.html`이 바로 불러온다.

## 2. 현재 확정된 설계 (바꾸려면 기획자 요청 필요)

| 항목 | 값 | 위치 |
| --- | --- | --- |
| 보스 | 100층 간격 4종 순환: 100F 금두꺼비 → 200F 도깨비 대왕 → 300F 산군 호랑이 → 400F 이무기, 500F부터 2바퀴 | `balance.js` `BOSS_INTERVAL`, `BOSS_CYCLE` |
| 보스 체력 | 기존 3종은 금두꺼비를 뺀 단계(`hpTier`)로 계산해 이전 곡선 유지 | `boss.js` `startBossStage` |
| 상점 | 보스 처치 시에만 | `SHOP_FIRST = Infinity` |
| 갈림길 | 50·150·250F… (보스 사이 중간) | `FORK_OFFSET 50`, `FORK_INTERVAL 100` |
| 게이지 | D0 18, base 1.0026, 500F 이후 증가율 1.0005 | `balance.js` `balance` |
| 화면 | 월드 줌 1.5, 도사 1.3배, 졸개 1.5배(`MINION_SCALE`) | `VIEWPORT_CFG`, `MINION_SCALE` |
| 뷰포트 | PC 논리 폭 480~640, 모바일 360~600 × 640~820, 가로·세로 전환은 히스테리시스 | `palette.js` |
| 폰트 | 본문 다젤DS15, 이모지 Mona12 서브셋(`SBEmoji12`), 둘 다 OFL, `assets/fonts` 자체 호스팅 | `index.html` |
| 이펙트 | pixelfx(MIT) 벤더링: 번개 대시·낙뢰·충전 아우라·타격·패링·크리티컬 | `src/vendor/pixelfx`, `pixelfx.js` |

보관만 하고 쓰지 않는 것: `boss_haetae.png`, `boss_gumiho.png`, `boss_golden_toad.png` (PR #26). 금두꺼비는 `boss_toad.png`(14칸 모션 시트)를 쓴다.

## 3. 파일 지도

- `src/game.js`: 메인 루프(60Hz 고정 로직 + 렌더 보간), 공유 상태 `S`, 입력, 계단 생성, 졸개 타격, 렌더 패스(배경 → 계단 → 졸개 패스 → 도사)
- `src/boss.js`: 보스 4종 로직·아레나 렌더, 보스 모션(`BOSS_MOTION_CFG`, `getBossPose`), 금두꺼비 항아리 방어(`GOLD_TOAD_CFG`, `TOAD_FRAME`)
- `src/balance.js`: 수치 전부. 밸런스 조정은 여기서만
- `src/pixelfx.js`: 이펙트, 배경 패럴랙스, 계단·졸개 그리기(`drawStair`, `drawStairEnemies`)
- `src/palette.js`: 32색 `PAL`, 캔버스·뷰포트, `resetRenderTransform`(setTransform 허용 유일 지점)
- `src/lighting.js`: 2D 조명, 노멀맵 스프라이트
- `src/audio.js`: 효과음
- `assets/sprites/manifest.json`: 스프라이트 시트 등록(칸 수·크기·res)
- `tools/*.py`: 원본 그림 → 32색 시트 변환 스크립트 (`build_toad_boss.py`가 최신 예시)
- `assets/raw/`: 원본 그림 보관

## 4. 작업 순서 (매번)

1. 최신 `main`을 기준으로 새 브랜치를 만든다. `main` 직접 푸시 금지.
2. 열린 PR을 확인한다. 같은 파일(`boss.js`·`balance.js`·`game.js`)을 고치는 PR이 있으면 PR 본문에 번호를 적는다.
3. 구현 후 검증
   - `node --check src/*.js` 전부 통과
   - `src/`에서 `rgba(`·`globalAlpha`·`setTransform(`·`resetTransform(` 검색 결과 0 (`palette.js`만 예외)
   - 로컬 서버(`python3 -m http.server`)로 띄우고 헤드리스 크롬에서 콘솔 에러 0. 최소 휴대폰 세로 390×844, 가로 844×390, PC 1280×800
   - 보스 관련 작업이면 설정 패널의 보스 테스트 버튼(🐸 0번~)으로 직접 싸워 보기
4. PR을 열고 기획자에게 "PR #N(…)을 main에 병합할까요?"라고 물은 뒤, 승인받으면 병합한다.
5. 병합 뒤 GitHub Actions의 Pages 배포 성공을 확인한다.

## 5. 파일 단위로 받는 환경(clone 불가)일 때 주의

- 고칠 파일은 작업 직전에 `main`에서 새로 받는다. 오래된 사본을 고쳐 올리면 다른 AI의 변경을 지운다.
- 한 PR에 여러 파일을 올릴 때는 같은 브랜치에 차례로 커밋한다.
- PNG 같은 바이너리는 커넥터로 올라가는지 먼저 작은 파일로 시험한다. 안 되면 이미지 작업은 기획자에게 알린다.

## 6. 남은 일 / 참고

- 열린 PR #25(갈림길·상점 단청 카드 UI)는 갈림길을 75·225·375F로 가정하고 만들어졌다. 지금 갈림길은 50·150·250F라서, 병합하려면 최신 `main`에 맞춰 다시 확인해야 한다.
- 졸개 1.5배는 원본 시트 80px를 비정수 배율로 키운 것이라 픽셀 두께가 고르지 않을 수 있다. 거슬린다는 피드백이 오면 시트를 120px로 다시 뽑는다.
- 새 그림은 `docs/ART_PROMPT.md` 규칙으로 생성한다. 원본 그림을 받으면 `tools/build_toad_boss.py` 방식으로 처리한다: 검은 배경 제거 → 프레임 분리 → 같은 배율로 발 맞춤 → 32색 스냅·알파 이진화 → `manifest.json` 등록.
- 기획 판단(밸런스, 보스 난이도)은 이언 슈라이버(Ian Schreiber)의 게임 밸런스 원칙을 따른다: 첫 보스는 기믹을 가르치는 입문용, 난이도 곡선은 플레이어 성장(상점 보상)과 함께 오른다.
