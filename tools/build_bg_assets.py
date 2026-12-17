#!/usr/bin/env python3
"""배경(방식 B: 0층 바닥 1장 + 공중 패럴랙스 파츠) 에셋 빌더.

입력 (assets/raw/):
  bg_parts_src.png   검정 배경 위 파츠 6개 (3열×2행: 구름 · 학 · 산봉우리 / 소나무 가지 · 도깨비불 · 청사초롱)
  bg_ground_src.png  0층 바닥용 한옥 마을 일러스트 (세로형, 아래쪽 지붕 구간을 잘라 씀)

출력 (assets/sprites/):
  bg_parts.png      6칸 × 160px (res 2 → 논리 80px), 32색, 알파 이진
  bg_parts_dim.png  같은 배치, 각 색을 더 어두운 PAL 색으로 치환한 원경용
  bg_ground.png     960px 폭 (res 2 → 논리 480px), 위쪽 하늘은 투명, 32색
  manifest.json     bg_parts · bg_parts_dim · bg_ground 항목 병합

사용: python3 tools/build_bg_assets.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
import quantize_sprites as qs  # noqa: E402

RAW = ROOT / 'assets' / 'raw'
OUT = ROOT / 'assets' / 'sprites'
PART_NAMES = ['cloud', 'crane', 'mountain', 'pine', 'ghostfire', 'lantern']
CELL = 160
GROUND_W = 960


def load_pal() -> np.ndarray:
    pal = [rgb for _, _, rgb in qs.load_palette_from_js(ROOT / 'src' / 'palette.js')][:32]
    return np.array(pal, dtype=np.int32)


def to_pal(rgb: np.ndarray, pal: np.ndarray) -> np.ndarray:
    """(H,W,3) → 최근접 PAL 인덱스 (H,W)."""
    flat = rgb.reshape(-1, 3).astype(np.int32)
    d = ((flat[:, None, :] - pal[None, :, :]) ** 2).sum(2)
    return d.argmin(1).reshape(rgb.shape[:2])


def quantize_rgba(img: Image.Image, size: tuple[int, int], pal: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """프리멀티플라이드 BOX 축소 → 알파 이진화 → PAL 인덱스."""
    small = img.convert('RGBa').resize(size, Image.Resampling.BOX).convert('RGBA')
    # 약한 언샤프 마스크: 양자화 전 기와·창살 윤곽 복원 (뭉개짐 방지)
    from PIL import ImageFilter
    small = small.filter(ImageFilter.UnsharpMask(radius=1.2, percent=60, threshold=2))
    a = np.array(small)
    alpha = a[..., 3] >= 128
    idx = to_pal(a[..., :3], pal)
    return idx, alpha


def render(idx: np.ndarray, alpha: np.ndarray, pal: np.ndarray) -> Image.Image:
    out = np.zeros(idx.shape + (4,), np.uint8)
    out[..., :3] = pal[idx]
    out[..., 3] = np.where(alpha, 255, 0)
    return Image.fromarray(out, 'RGBA')


def dim_map(pal: np.ndarray, k: float = 0.55) -> np.ndarray:
    """각 PAL 색 → 명도 약 k배에 가장 가까운 PAL 색 (원경 톤다운용)."""
    target = (pal * k).astype(np.int32)
    d = ((target[:, None, :] - pal[None, :, :]) ** 2).sum(2)
    return d.argmin(1)


def build_parts(pal: np.ndarray):
    src = np.array(Image.open(RAW / 'bg_parts_src.png').convert('RGB')).astype(np.int32)
    h, w = src.shape[:2]
    mx = src.max(2)
    sheet_idx = np.zeros((CELL, CELL * 6), np.int32)
    sheet_a = np.zeros((CELL, CELL * 6), bool)
    for i, name in enumerate(PART_NAMES):
        r, c = divmod(i, 3)
        y0, y1, x0, x1 = r * h // 2, (r + 1) * h // 2, c * w // 3, (c + 1) * w // 3
        thr = 120 if name == 'ghostfire' else 34  # 도깨비불은 번짐(글로우) 제외
        m = mx[y0:y1, x0:x1] > thr
        if name == 'lantern':
            m[int(h * 0.92) - y0:, int(w * 0.92) - x0:] = False  # 오른쪽 아래 워터마크
        lab, n = ndimage.label(m)
        sizes = ndimage.sum(m, lab, range(1, n + 1))
        keep = np.isin(lab, [k + 1 for k, s in enumerate(sizes) if s >= 60])
        if name != 'ghostfire':
            keep = ndimage.binary_fill_holes(keep) & (mx[y0:y1, x0:x1] > 14)
        ys, xs = np.nonzero(keep)
        bb = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
        rgba = np.dstack([src[y0:y1, x0:x1].astype(np.uint8), np.where(keep, 255, 0).astype(np.uint8)])
        part = Image.fromarray(rgba, 'RGBA').crop(bb)
        sc = (CELL * 0.96) / max(part.size)
        size = (max(1, round(part.width * sc)), max(1, round(part.height * sc)))
        idx, alpha = quantize_rgba(part, size, pal)
        ox = (CELL - size[0]) // 2
        oy = (CELL - size[1]) // 2 if name in ('crane', 'cloud', 'ghostfire') else CELL - size[1]
        if name == 'lantern':
            oy = 0  # 줄이 위로 이어지게 칸 위쪽에 붙임
        sheet_idx[oy:oy + size[1], i * CELL + ox:i * CELL + ox + size[0]] = idx
        sheet_a[oy:oy + size[1], i * CELL + ox:i * CELL + ox + size[0]] = alpha
        print(f'[parts] {name}: {size[0]}x{size[1]}')
    render(sheet_idx, sheet_a, pal).save(OUT / 'bg_parts.png')
    render(dim_map(pal)[sheet_idx], sheet_a, pal).save(OUT / 'bg_parts_dim.png')


def build_ground(pal: np.ndarray):
    img = Image.open(RAW / 'bg_ground_src.png').convert('RGB')
    w, h = img.size
    a = np.array(img).astype(np.int32)
    # 워터마크(오른쪽 아래 반짝이) 지우기: 바로 왼쪽 조각을 복사
    wy, wx, s = int(h * 0.935), int(w * 0.89), int(w * 0.06)
    a[wy:wy + s, wx:wx + s] = a[wy:wy + s, wx - s:wx]
    top = int(h * 0.63)
    crop = a[top:]
    # 위쪽 하늘(밤하늘 남색) 영역: 맨 윗줄과 연결된 하늘색 근접 픽셀 → 투명
    sky = np.median(crop[:6].reshape(-1, 3), 0)
    near = ((crop - sky) ** 2).sum(2) < 32 ** 2
    lab, _ = ndimage.label(near)
    top_labels = set(np.unique(lab[0])) - {0}
    skym = np.isin(lab, list(top_labels))
    alpha = (~skym).astype(np.uint8) * 255
    rgba = Image.fromarray(np.dstack([crop.astype(np.uint8), alpha]), 'RGBA')
    gh = round(rgba.height * GROUND_W / rgba.width)
    idx, al = quantize_rgba(rgba, (GROUND_W, gh), pal)
    # 지평선 들쭉날쭉 정리: 각 열에서 첫 불투명 이후는 모두 불투명
    al = np.maximum.accumulate(al, axis=0)
    render(dim_map(pal, 0.72)[idx], al, pal).save(OUT / 'bg_ground.png')  # 게임 오브젝트보다 한 톤 어둡게
    print(f'[ground] {GROUND_W}x{gh}')
    return gh


def main():
    pal = load_pal()
    build_parts(pal)
    gh = build_ground(pal)
    mpath = OUT / 'manifest.json'
    man = json.loads(mpath.read_text(encoding='utf-8'))
    man['sheets']['bg_parts'] = {'src': './assets/sprites/bg_parts.png', 'cols': 6, 'rows': 1, 'frameW': CELL, 'frameH': CELL, 'res': 2}
    man['sheets']['bg_parts_dim'] = {'src': './assets/sprites/bg_parts_dim.png', 'cols': 6, 'rows': 1, 'frameW': CELL, 'frameH': CELL, 'res': 2}
    man['sheets']['bg_ground'] = {'src': './assets/sprites/bg_ground.png', 'cols': 1, 'rows': 1, 'frameW': GROUND_W, 'frameH': gh, 'res': 2}
    mpath.write_text(json.dumps(man, ensure_ascii=False, indent=2), encoding='utf-8')
    print('[DONE] manifest 갱신')


if __name__ == '__main__':
    main()
