# 주인공 「꼬마 도사」 6포즈 시트 생성 프롬프트

나노바나나(Gemini 이미지)·Higgsfield 등 이미지 생성기용. **참고 이미지로 기존 꼬마 도사 시안을 함께 첨부**하면 일관성이 크게 올라간다.

## 1. 메인 프롬프트 (그대로 복사)

```
Pixel art sprite sheet of ONE game character, the exact same character in 6 poses.

LAYOUT (strict):
- Canvas 3072x2048 px, 3 columns x 2 rows, 6 equal square cells of 1024x1024.
- Background: one flat solid color #FF00FF (pure magenta) everywhere. No gradient, no floor, no shadow, no grid lines, no borders, no text, no labels, no numbers.
- One pose per cell, centered horizontally, generous empty margin around each figure. Nothing crosses into a neighboring cell.
- Same scale in every cell: in the standing pose the character is about 85% of the cell height.
- Feet rest on the same invisible baseline near the bottom of each cell (except JUMP and DYING).
- Character faces RIGHT in all 6 cells.

ORDER (left to right, top row then bottom row):
1. IDLE - relaxed ready stance, knees slightly bent, talisman held at chest.
2. JUMP - hopping up and to the right onto a higher step, knees tucked, robe and scarf flying downward.
3. PUNCH - forward palm strike to the right, the glowing paper talisman thrust out in front, small zigzag lightning sparks.
4. KICK - high kick to the right with one sneaker at head height, arms back for balance.
5. HIT - knocked back to the left, eyes squeezed shut as two "> <" shapes, hat tilted, scarf whipping.
6. DYING - comic fall: flailing in mid-air, the black hat flying off above the head, one sneaker flying off.

CHARACTER (identical in every cell):
- Chibi "little Taoist exorcist" boy, 2.5 heads tall, big head.
- Huge traditional Korean black gat hat. The hat is OPAQUE solid black (not see-through), with a 1-pixel bright gold rim line along the brim edge so it reads against a dark night sky.
- Black eye mask, two glowing yellow eyes, small calm mouth.
- Long yellow talisman scarf with red brush-script marks, trailing behind.
- Slate blue-grey traditional robe (dopo) with red cuffs and hem trim, red sash belt tied at the waist, dark trousers.
- White sneakers with red accents.
- Holds a yellow paper talisman crackling with pale-blue pixel lightning in the right hand.

PIXEL ART STYLE (strict):
- Crisp hard-edged pixel art, as if drawn on a 96x96 grid per cell and scaled up. Uniform pixel size.
- 1-pixel dark outline #0B0B14 around the whole silhouette.
- Flat cel shading with 2-3 tones per material. No gradients, no soft shading, no anti-aliasing, no blur, no glow halos, no semi-transparency. Lightning and sparks are solid pixel zigzags.
- Use ONLY these colors:
  outline #0B0B14, hat #181E38 #3A4158, hat rim #F2B632,
  robe #1C346E #40607A #A3AABA, trims & sash #6B1A20 #C42E24 #F0643C,
  scarf & talisman #B07A1E #F2B632 #FFF282, skin #C47E62 #EBB088 #F8D9BC,
  sneakers #DDD7C5 #FFFBF0 #C42E24, lightning #5E9BE0 #9AD4F5 #FFFBF0, eyes #FFF282.

Do not change the character design between cells. Do not add any other characters, objects, or background elements.
```

## 2. 결과가 어긋날 때 쓰는 수정 프롬프트

- 특정 칸만 다시: `Keep every cell exactly the same except cell 4 (KICK). Redraw only cell 4: high kick to the right, sneaker at head height, same character, same scale, same baseline.`
- 갓이 배경에 비칠 때: `Make the gat hat fully opaque solid black in all cells, keep the 1-pixel gold rim on the brim edge. Change nothing else.`
- 크기가 칸마다 다를 때: `Make the character the same size in all 6 cells, matching cell 1. Keep poses and design unchanged.`
- 배경에 그라데이션·그림자가 생길 때: `Replace the entire background with flat solid #FF00FF, remove all shadows and floor. Change nothing else.`

## 3. 게임에 넣기

1. 결과를 `assets/raw/hero_sheet.png`로 저장 (3×2 칸 그대로)
2. 변환:
   ```
   python3 tools/quantize_sprites.py --chroma "#FF00FF" --align-feet
   ```
   → 마젠타 배경 제거 → 칸마다 발끝 정렬(같은 배율) → 96×96 칸으로 BOX 축소 → 32색 단색화 → `assets/sprites/hero_sheet.png` + `manifest.json`(res 2)
3. 변환 후 손질: 갓 금테 1px, 눈 2px, 외곽선 끊긴 곳만 도트 툴로 보정 (96×96 원본 기준)

## 4. 생성 기록

- 2026-12-15 · Higgsfield **Nano Banana 3** (3:2, 2k, PNG, background `transparent`, thinking `high`) · 2장 생성 중 A안 채택
  - 투명 배경 옵션을 쓰면 마젠타 크로마 없이 바로 변환 가능: `python3 tools/quantize_sprites.py --align-feet`
  - 결과: `assets/sprites/hero_sheet.png` (288×192, 3×2 @ 96×96, res 2, 32색 중 25색 사용)
  - 원본 job: `eb374dd7-0ed8-4c83-bb7e-25ec875c5cff` (B안: `e26fd566-cab4-4170-9229-4c2d8382c749`)
  - 남은 손질: 갓 테두리 외곽선 끊김(점선), 금테 1px 연결
