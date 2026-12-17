#!/usr/bin/env python3
"""build_boss.py — 보스 원본(검은 배경 모션 시트)을 32색 PAL 보스 시트로 변환하는 공용 빌더.

사용법: python3 tools/build_boss.py --boss <toad|dokkaebi|sangun|imugi>

공통 규격 (assets/raw/<boss>/):
  <boss>_idle.png        대기 1장
  <boss>_attack_seq.png  공격 6프레임
  <boss>_guard_seq.png   방어 6프레임
  <boss>_hit_seq.png     피격 6프레임
  <boss>_ko_seq.png      KO 6프레임
(toad는 기존 소스명 유지: toad_idle/hit_seq/hit_3/guard_seq/ko_seq)

출력: assets/sprites/boss_<boss>.png (224×224 칸, 7열×2행, res 4) + manifest.json 항목.
toad 설정은 기존 tools/build_toad_boss.py와 동일 파라미터라 같은 결과가 나온다.

처리: 검은 배경 제거 → 제목·번호 제외 crop → 프레임 분리 → 같은 배율·발끝 정렬
      → 프리멀티플라이드 BOX 축소 → 알파 이진화(140) → 32색 PAL 최근접 매핑.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from quantize_sprites import load_palette_from_js, nearest_pal_rgb  # noqa: E402

MANIFEST = ROOT / "assets" / "sprites" / "manifest.json"
CELL = 224
COLS, ROWS = 7, 2
BOTTOM_PAD = 6
WORK = 4

SIX = [238, 658, 1078, 1497, 1916, 2336]  # 6프레임 시트 번호 라벨 x = 칸 중심 (toad 규격)

# 보스별 설정: sources {키: (파일명, 세로 crop, 칸 중심 목록)}, layout 시트 칸 순서,
# scale_ref 배율 기준 시퀀스 키, height_ratio 칸 대비 키 비율
CONFIGS = {
    "toad": {
        "sources": {
            "idle": ("toad_idle.png", (200, 1900), None),
            "hit": ("toad_hit_seq.png", (430, 990), SIX),
            "hit3": ("toad_hit_3.png", (620, 1330), [345, 970, 1570]),
            "guard": ("toad_guard_seq.png", (500, 960), SIX),
            "ko": ("toad_ko_seq.png", (500, 975), SIX),
        },
        "layout": [("idle", 0), ("hit3", 0), ("hit", 1), ("hit3", 2), ("hit", 5),
                   ("guard", 0), ("guard", 1), ("guard", 2), ("guard", 3),
                   ("ko", 0), ("ko", 2), ("ko", 4), ("ko", 5), ("hit", 2)],
        "scale_ref": "guard",
        "height_ratio": 0.80,
        "norm_extra": {"hit3": "first"},  # hit3는 첫 프레임 키 기준 정규화
    },
    # dokkaebi/imugi: 원본 시트가 toad 규격(같은 해상도·라벨 위치)으로 들어오면 crop만 조정
    "dokkaebi": {
        "sources": {
            "idle": ("dokkaebi_idle.png", (200, 1900), None),
            "attack": ("dokkaebi_attack_seq.png", (430, 990), SIX),
            "guard": ("dokkaebi_guard_seq.png", (500, 960), SIX),
            "hit": ("dokkaebi_hit_seq.png", (430, 990), SIX),
            "ko": ("dokkaebi_ko_seq.png", (500, 975), SIX),
        },
        "layout": [("idle", 0), ("hit", 0), ("hit", 1), ("hit", 2), ("hit", 5),
                   ("attack", 0), ("attack", 2), ("guard", 1), ("guard", 3),
                   ("ko", 0), ("ko", 2), ("ko", 4), ("ko", 5), ("attack", 5)],
        "scale_ref": "guard",
        "height_ratio": 0.92,
        "norm_extra": {},
    },
    "imugi": {
        "sources": {
            "idle": ("imugi_idle.png", (200, 1900), None),
            "attack": ("imugi_attack_seq.png", (430, 990), SIX),
            "guard": ("imugi_guard_seq.png", (500, 960), SIX),
            "hit": ("imugi_hit_seq.png", (430, 990), SIX),
            "ko": ("imugi_ko_seq.png", (500, 975), SIX),
        },
        "layout": [("idle", 0), ("hit", 0), ("hit", 1), ("hit", 2), ("hit", 5),
                   ("attack", 0), ("attack", 2), ("guard", 1), ("guard", 3),
                   ("ko", 0), ("ko", 2), ("ko", 4), ("ko", 5), ("attack", 5)],
        "scale_ref": "guard",
        "height_ratio": 0.92,
        "norm_extra": {},
    },
    "sangun": {
        "sources": {
            "idle": ("sangun_idle.png", (200, 1900), None),
            "attack": ("sangun_attack_seq.png", (430, 990), SIX),
            "guard": ("sangun_guard_seq.png", (500, 960), SIX),
            "hit": ("sangun_hit_seq.png", (430, 990), SIX),
            "ko": ("sangun_ko_seq.png", (500, 975), SIX),
        },
        "layout": [("idle", 0), ("hit", 0), ("hit", 1), ("hit", 2), ("hit", 5),
                   ("attack", 0), ("attack", 2), ("guard", 1), ("guard", 3),
                   ("ko", 0), ("ko", 2), ("ko", 4), ("ko", 5), ("attack", 5)],
        "scale_ref": "guard",
        "height_ratio": 0.92,
        "norm_extra": {},
    },
}


def key_out_black(rgb: np.ndarray) -> np.ndarray:
    """테두리에 닿은 순흑 배경 + 큰 순흑 구멍 → 알파 0."""
    mx = rgb.max(axis=2)
    dark = mx <= 10
    lab, n = ndimage.label(dark)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
    border.discard(0)
    sizes = ndimage.sum(np.ones_like(lab), lab, index=np.arange(1, n + 1))
    bg = np.zeros(n + 1, dtype=bool)
    for i in border:
        bg[i] = True
    # 몸 안쪽 순흑 구멍 (팔·다리 사이 틈): 아주 검고 충분히 큰 것만
    deep = mx <= 4
    for i in range(1, n + 1):
        if not bg[i] and sizes[i - 1] > 1500:
            bg[i] = True
    alpha = np.where(bg[lab], 0, 255).astype(np.uint8)
    # 순흑이 아니어도 테두리 쪽 잔 노이즈 정리
    alpha[deep & bg[lab]] = 0
    return alpha


def split_frames(alpha: np.ndarray, min_area: int, centers=None):
    """작은 덩어리 제거 후 프레임 bbox 목록.
    centers가 있으면 덩어리 무게중심이 가장 가까운 칸 중심에 배정 (불꽃이 이웃 칸과 붙어도 분리)."""
    if centers:
        lab, n = ndimage.label(alpha > 0)
        sizes = ndimage.sum(np.ones_like(lab), lab, index=np.arange(1, n + 1))
        coms = ndimage.center_of_mass(alpha > 0, lab, index=np.arange(1, n + 1))
        owner = np.full(n + 1, -1)
        for i in range(1, n + 1):
            if sizes[i - 1] >= min_area:
                d = [abs(coms[i - 1][1] - c) for c in centers]
                k = int(np.argmin(d))
                # 작은 파편(먼지·효과선)이 칸 경계 근처에 떠 있으면 버림
                if sizes[i - 1] < 4000 and d[k] > 170:
                    continue
                owner[i] = k
        own = owner[lab]
        masks, boxes = [], []
        for k in range(len(centers)):
            m = own == k
            ys, xs = np.where(m)
            masks.append(m)
            boxes.append((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
        return masks, boxes
    lab, n = ndimage.label(alpha > 0)
    sizes = ndimage.sum(np.ones_like(lab), lab, index=np.arange(1, n + 1))
    keep = np.zeros(n + 1, dtype=bool)
    keep[1:] = sizes >= min_area
    mask = keep[lab]
    cols = mask.any(axis=0)
    frames, start = [], None
    gap = 0
    for x, on in enumerate(cols):
        if on:
            if start is None:
                start = x
            gap = 0
        elif start is not None:
            gap += 1
            if gap > 18:
                frames.append((start, x - gap + 1))
                start, gap = None, 0
    if start is not None:
        frames.append((start, len(cols)))
    out = []
    for x0, x1 in frames:
        sub = mask[:, x0:x1]
        rows = np.where(sub.any(axis=1))[0]
        out.append((x0, rows[0], x1, rows[-1] + 1))
    return mask, out


def build(boss: str) -> int:
    cfg = CONFIGS[boss]
    raw = ROOT / "assets" / "raw" / boss
    out_path = ROOT / "assets" / "sprites" / f"boss_{boss}.png"
    missing = [f for f, _, _ in cfg["sources"].values() if not (raw / f).exists()]
    if missing:
        print(f"[{boss}] 원본 없음: {raw}에 {missing} 필요 (assets/raw/{boss}/README.md 참고)")
        return 1
    pal = [rgb for _, _, rgb in load_palette_from_js(ROOT / "src" / "palette.js")]
    parts = {}
    for key, (fname, (y0, y1), centers) in cfg["sources"].items():
        im = Image.open(raw / fname).convert("RGB")
        rgb = np.array(im)[y0:y1]
        alpha = key_out_black(rgb)
        res = split_frames(alpha, min_area=60 if centers else 20000, centers=centers)
        masks, boxes = res if centers else ([res[0]] * len(res[1]), res[1])
        parts[key] = []
        for m, b in zip(masks, boxes):
            rgba = np.dstack([rgb, np.where(m, 255, 0).astype(np.uint8)])
            parts[key].append(Image.fromarray(rgba[b[1]:b[3], b[0]:b[2]], "RGBA"))
        print(key, len(boxes), [(b[2] - b[0], b[3] - b[1]) for b in boxes])

    seq_h = np.median([p.height for p in parts[cfg["scale_ref"]]])
    idle = parts["idle"][0]
    idle_scale_to_seq = seq_h / idle.height
    target_h = CELL * WORK * cfg["height_ratio"]
    base = target_h / seq_h

    sheet = Image.new("RGBA", (COLS * CELL * WORK, ROWS * CELL * WORK), (0, 0, 0, 0))
    for slot, (key, idx) in enumerate(cfg["layout"]):
        part = parts[key][idx]
        if key == "idle":
            norm = idle_scale_to_seq
        elif cfg["norm_extra"].get(key) == "first":
            norm = seq_h / parts[key][0].height
        else:
            norm = 1.0
        s = base * norm
        w, h = part.width * s, part.height * s
        fit = min(1.0, (CELL * WORK - 8) / w, (CELL * WORK - 8) / h)
        s *= fit
        part = part.resize((max(1, round(part.width * s)), max(1, round(part.height * s))), Image.Resampling.LANCZOS)
        cx = (slot % COLS) * CELL * WORK + (CELL * WORK - part.width) // 2
        cy = (slot // COLS) * CELL * WORK + CELL * WORK - BOTTOM_PAD * WORK - part.height
        sheet.alpha_composite(part, (cx, max((slot // COLS) * CELL * WORK, cy)))

    small = sheet.convert("RGBa").resize((COLS * CELL, ROWS * CELL), Image.Resampling.BOX).convert("RGBA")
    a = np.array(small)
    # numpy 벡터화: 고유 색상만 PAL 매핑 후 룩업 (픽셀 이중 루프 제거)
    rgb = a[..., :3].reshape(-1, 3)
    alpha = a[..., 3].reshape(-1)
    uniq, inverse = np.unique(rgb, axis=0, return_inverse=True)
    lut = np.array([nearest_pal_rgb(tuple(int(v) for v in c), pal) for c in uniq], dtype=np.uint8)
    out = np.zeros_like(a)
    out[..., :3] = lut[inverse].reshape(a.shape[0], a.shape[1], 3)
    out[..., 3] = np.where(alpha >= 140, 255, 0).reshape(a.shape[0], a.shape[1])
    out[out[..., 3] == 0] = 0
    used = {tuple(int(v) for v in c) for c in np.unique(out[out[..., 3] == 255][:, :3], axis=0)} if (out[..., 3] == 255).any() else set()
    pal_set = set(pal)
    assert set(np.unique(out[..., 3])) <= {0, 255}
    assert used <= pal_set
    out_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(out, "RGBA").save(out_path)
    print("saved", out_path, out.shape, "colors", len(used))

    man = json.loads(MANIFEST.read_text(encoding="utf-8"))
    man["sheets"][f"boss_{boss}"] = {
        "src": f"./assets/sprites/boss_{boss}.png",
        "cols": COLS, "rows": ROWS, "frameW": CELL, "frameH": CELL, "res": 4,
    }
    MANIFEST.write_text(json.dumps(man, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0


def main() -> int:
    args = sys.argv[1:]
    boss = None
    if len(args) == 2 and args[0] == "--boss":
        boss = args[1]
    elif len(args) == 1 and not args[0].startswith("-"):
        boss = args[0]  # 위치 인자도 허용
    if boss not in CONFIGS:
        print(__doc__)
        print("사용법: python3 tools/build_boss.py --boss <" + "|".join(CONFIGS) + ">")
        return 2
    return build(boss)


if __name__ == "__main__":
    raise SystemExit(main())
