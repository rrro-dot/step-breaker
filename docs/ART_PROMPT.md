# 스텝 브레이커 이미지 생성 규칙

이미지 AI(Gemini, Higgsfield, Sprite Fusion 등)로 스프라이트를 만들 때 프롬프트 끝에 붙이는 규칙이다.
이 규칙대로 받은 그림은 `tools/build_toad_boss.py` 방식(검은 배경 제거 → 프레임 분리 → 발 맞춤 → 32색 스냅)으로 손질 없이 처리된다.

## 1. 공통 규칙 (그대로 복사해서 붙이기)

```
Pixel art game sprite for "Step Breaker" (Korean folklore, dancheong colors).
- Background: solid pure black #000000 only, no gradient, no floor, no shadow.
- Outlines: dark navy/ink (not pure black), 1-2px, clean.
- Flat cel shading, limited palette (red, gold, jade green, navy, cream, wood brown, stone gray). No glow, no blur, no semi-transparent effects, no soft gradients.
- Full body visible, never cropped. Feet/bottom aligned on the same baseline in every frame.
- Same character scale and same camera angle in every frame.
- Frames in ONE horizontal row, evenly spaced, wide empty gaps between frames. Effects (sparks, dust) must stay inside each frame's own space.
- NO text, NO numbers, NO titles, NO labels, NO watermark, NO logo.
- Side or 3/4 front view facing the viewer, readable silhouette at small size.
```

## 2. 종류별 추가 한 줄

| 종류 | 붙일 문장 |
| --- | --- |
| 보스 모션 | `6 frames: idle, hit, big hit, guard, stunned, KO` (동작 이름을 칸 순서대로) |
| 졸개 1장 | `single character, 1 frame` |
| 졸개 갑옷 2단계 | `2 frames: armored, armor broken` |
| 배경·바닥 타일 | `seamless horizontal tile` |
| 소품·오브젝트 | `isolated object, no ground` |

## 3. 사람이 매번 정해서 적을 것

1. **바라보는 방향** (정면 / 왼쪽 / 오른쪽)
2. **프레임 수**
3. **동작 순서** (칸 순서 = 코드의 프레임 번호, 예: `boss.js`의 `TOAD_FRAME`)

이 셋이 바뀌면 코드에서 칸 번호를 다시 맞춰야 하므로 같은 캐릭터는 같은 값으로 유지한다.

## 4. 왜 이 규칙인가 (변환 도구 기준)

- **순흑 배경:** 밝기 10 이하 배경만 투명 처리한다. 외곽선이 순흑이면 배경과 함께 지워진다 → 외곽선은 남색.
- **반투명·빛번짐 금지:** 알파를 0/255로 이진화하고 32색 팔레트로 스냅한다. 부드러운 빛은 얼룩이 된다.
- **같은 배율·같은 바닥선:** 프레임마다 크기가 다르면 게임에서 캐릭터가 커졌다 작아졌다 한다.
- **글자·번호 금지:** 프레임 분리 때 덩어리로 잡혀 섞인다.
- **효과는 자기 칸 안에:** 불꽃이 옆 칸까지 튀면 다른 프레임에 파편이 남는다.
