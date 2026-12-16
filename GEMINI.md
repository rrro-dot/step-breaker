# GEMINI.md — 스텝 브레이커 에이전트 안내 (AGENTS.md와 같은 내용)

이 저장소에서 작업하는 모든 AI 에이전트(Claude, Gemini, Antigravity, Muse 등)는 작업 전에 **`docs/HANDOFF.md`(현재 상태)와 `RULES.md`를 처음부터 끝까지 읽고** 따를 것.

특히 자주 어긋나는 규칙:

- **보스 구성 고정:** 100F 금두꺼비(`gold_toad`) → 200F 도깨비 대왕(`iron_giant`) → 300F 산군 호랑이(`slime_king`) → 400F 이무기(`bomb_lord`), 100층 간격 4종 순환. 기획자가 직접 요청하지 않으면 순서·종류·간격을 바꾸지 말 것 (`RULES.md` 5장 5번).
- **충돌 방지:** 작업 시작 전·PR 열기 전에 최신 `main`을 받아 맞추고, 열린 PR과 겹치는 파일이 있으면 PR 본문에 적을 것 (`RULES.md` 5장 6번).
- **그래픽:** 32색 단청 팔레트만, 반투명 금지(`rgba`·`globalAlpha` 금지), `ctx.setTransform` 금지(`palette.js`의 `resetRenderTransform`만 예외).
- **상태·보간:** 공유 상태는 `S`에, 움직이는 오브젝트는 `forEachInterpObject()` 등록, 순간이동 시 `requestInterpSnap()`.
- **옛 PR 이식 금지 방식:** 오래된 브랜치(예: #25)의 파일을 통째로 복사해 덮어쓰지 말 것. 그 PR이 바꾼 부분(diff)만 최신 `main` 파일에 옮겨 적을 것. 통째로 덮으면 그 사이 병합된 기능이 사라진다 (#34에서 화면 줌·졸개 1.5배·이펙트·폰트가 되돌아가 게임이 멈춘 사례).
- **이미지 생성:** 스프라이트를 새로 만들 때는 `docs/ART_PROMPT.md` 규칙을 프롬프트에 붙일 것.
- **브랜치:** `main` 직접 푸시 금지. 새 브랜치 → PR → 기획자 승인 후 병합.
