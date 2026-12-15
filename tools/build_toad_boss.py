#!/usr/bin/env python3
"""build_toad_boss.py — 금두꺼비 보스 원본(검은 배경 모션 시트 5장)을 32색 PAL 보스 시트로 변환.

입력 (assets/raw/toad/):
  toad_idle.png        대기 1장
  toad_hit_seq.png     피격 6프레임 (01~06, 위 제목·아래 번호 포함)
  toad_hit_3.png       피격 3프레임 (작은 흠칫 → 크게 밀림)
  toad_guard_seq.png   항아리 막기 6프레임
  toad_ko_seq.png      KO 6프레임 (06 = 혼 빠짐)

출력: assets/sprites/boss_toad.png (224×224 칸, 7열×2행, res 4) + manifest.json "boss_toad"

처리
  1. 검은 배경 제거: 테두리에 닿은 순흑(max ≤ 10) 영역 + 몸 안쪽의 큰 순흑 구멍을 투명으로
     (외곽선은 어두운 남색 20~30이라 보존됨)
  2. 제목·번호·워터마크 제외: 소스별 세로 범위로 자른 뒤 작은 덩어리 제거
  3. 열 투영의 빈 틈으로 프레임 분리
  4. 모든 프레임을 같은 배율로(대기 두꺼비 키 기준), 발끝을 칸 바닥선에 맞춰 배치
  5. 프리멀티플라이드 BOX 축소 → 알파 이진화 → 32색 PAL 최근접 매핑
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

RAW = ROOT / "assets" / "raw" / "toad"
OUT = ROOT / "assets" / "sprites" / "boss_toad.png"
MANIFEST = ROOT / "assets" / "sprites" / "manifest.json"
CELL = 224
COLS, ROWS = 7, 2
BOTTOM_PAD = 6          # 칸 바닥선 (원본 해상도 기준이 아니라 출력 224칸 기준 px)
WORK = 4                # 작업 해상도 = 출력 × WORK (BOX 축소 품질)

# 소스별 세로 자르기 범위 (제목·번호 제외)
SIX = [238, 658, 1078, 1497, 1916, 2336]   # 번호 라벨 x 위치 = 칸 중심
SOURCES = {
    "idle": ("toad_idle.png", (200, 1900), None),
    "hit": ("toad_hit_seq.png", (430, 990), SIX),
    "hit3": ("toad_hit_3.png", (620, 1330), [345, 970, 1570]),
    "guard": ("toad_guard_seq.png", (500, 960), SIX),
    "ko": ("toad_ko_seq.png", (500, 975), SIX),
}

# 시트 칸 순서 (boss.js TOAD_FRAME와 일치)
LAYOUT = [
    ("idle", 0),   # 0 대기
    ("hit3", 0),   # 1 흠칫 (작은 피격)
    ("hit", 1),    # 2 움찔 찡그림
    ("hit3", 2),   # 3 크게 밀림 (강타)
    ("hit", 5),    # 4 어질 (경직)
    ("guard", 0),  # 5 항아리 치켜듦 (예고)
    ("guard", 1),  # 6 항아리 방어
    ("guard", 2),  # 7 항아리 막힘 (타격 반사)
    ("guard", 3),  # 8 항아리 버티기
    ("ko", 0),     # 9 KO 1
    ("ko", 2),     # 10 KO 2 (나뒹굴기)
    ("ko", 4),     # 11 KO 3 (뻗음)
    ("ko", 5),     # 12 KO 4 (혼 빠짐)
    ("hit", 2),    # 13 만세 비명 (분노·도발)
]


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


def main() -> int:
    pal = [rgb for _, _, rgb in load_palette_from_js(ROOT / "src" / "palette.js")]
    parts = {}
    for key, (fname, (y0, y1), centers) in SOURCES.items():
        im = Image.open(RAW / fname).convert("RGB")
        rgb = np.array(im)[y0:y1]
        alpha = key_out_black(rgb)
        res = split_frames(alpha, min_area=60 if centers else 20000, centers=centers)
        masks, boxes = res if centers else ([res[0]] * len(res[1]), res[1])
        parts[key] = []
        for m, b in zip(masks, boxes):
            rgba = np.dstack([rgb, np.where(m, 255, 0).astype(np.uint8)])
            parts[key].append(Image.fromarray(rgba[b[1]:b[3], b[0]:b[2]], "RGBA"))
        print(key, len(boxes), [(b[2] - b[0], b[3] - b[1]) for b in boxes])

    # 배율: 대기 두꺼비(정면 앉음)와 막기 마지막 프레임 없이 — 시퀀스 프레임 키 기준으로 통일
    seq_h = np.median([p.height for p in parts["guard"]])
    idle = parts["idle"][0]
    idle_scale_to_seq = seq_h / idle.height          # 대기 원본을 시퀀스 해상도로 맞춤
    target_h = CELL * WORK * 0.80                    # 앉은 두꺼비 키 = 칸의 80%
    base = target_h / seq_h

    sheet = Image.new("RGBA", (COLS * CELL * WORK, ROWS * CELL * WORK), (0, 0, 0, 0))
    for slot, (key, idx) in enumerate(LAYOUT):
        part = parts[key][idx]
        norm = {"idle": idle_scale_to_seq, "hit3": seq_h / parts["hit3"][0].height}.get(key, 1.0)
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
    out = np.zeros_like(a)
    cache = {}
    used = set()
    for y in range(a.shape[0]):
        for x in range(a.shape[1]):
            r, g, b, al = a[y, x]
            if al < 140:
                continue
            k = (int(r), int(g), int(b))
            m = cache.get(k)
            if m is None:
                m = cache[k] = nearest_pal_rgb(k, pal)
            used.add(m)
            out[y, x] = (*m, 255)
    pal_set = set(pal)
    assert set(np.unique(out[..., 3])) <= {0, 255}
    for px in out[out[..., 3] == 255][:, :3]:
        assert tuple(int(v) for v in px) in pal_set
    OUT.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(out, "RGBA").save(OUT)
    print("saved", OUT, out.shape, "colors", len(used))

    man = json.loads(MANIFEST.read_text(encoding="utf-8"))
    man["sheets"]["boss_toad"] = {
        "src": "./assets/sprites/boss_toad.png",
        "cols": COLS, "rows": ROWS, "frameW": CELL, "frameH": CELL, "res": 4,
    }
    MANIFEST.write_text(json.dumps(man, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
