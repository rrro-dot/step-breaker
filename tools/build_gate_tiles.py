#!/usr/bin/env python3
"""홍살문(보스 입구) + 계단 타일 4종 빌더.

입력 (assets/raw/):
  gate_hongsalmun_src.png  검정 배경 홍살문
  tiles_src.png            검정 배경 계단 4줄 (위부터 일반 · 황금 · 금 간 · 무너지는)
출력 (assets/sprites/):
  gate.png         256×256 (res 2 → 논리 128), 32색
  tiles_sheet.png  88×32 × 4칸 (게임 슬롯 순서: 0 일반 · 1 황금 · 2 무너지는(crumble) · 3 금 간(cracked))
  manifest.json    gate · tiles 항목 병합

계단 원본은 가로:세로 약 5:1이라 88×32(2.75:1)에 맞추려고 왼쪽 끝 · 가운데 · 오른쪽 끝 세 조각을 이어 붙임
(양 끝 외곽선과 가운데 무늬·균열을 살리고 중간 반복 돌만 생략).
"""
from __future__ import annotations
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage
import build_bg_assets as bb

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / 'assets' / 'raw', ROOT / 'assets' / 'sprites'


def mask_of(a, thr=30):
    m = a.max(2) > thr
    h, w = m.shape
    m[int(h * 0.9):, int(w * 0.9):] = False  # 워터마크
    lab, n = ndimage.label(m)
    sizes = ndimage.sum(m, lab, range(1, n + 1))
    keep = np.isin(lab, [k + 1 for k, s in enumerate(sizes) if s >= 80])
    return ndimage.binary_fill_holes(keep) & (a.max(2) > 10)


def build_gate(pal):
    a = np.array(Image.open(RAW / 'gate_hongsalmun_src.png').convert('RGB')).astype(np.int32)
    m = mask_of(a)
    # 문 안쪽(기둥 사이 아래쪽) 검정은 fill_holes로 막히지 않게 원래 밝기 기준 재적용
    m &= a.max(2) > 30
    ys, xs = np.nonzero(m)
    box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
    rgba = Image.fromarray(np.dstack([a.astype(np.uint8), (m * 255).astype(np.uint8)]), 'RGBA').crop(box)
    sc = 256 * 0.98 / max(rgba.size)
    size = (round(rgba.width * sc), round(rgba.height * sc))
    idx, al = bb.quantize_rgba(rgba, size, pal)
    sheet_i = np.zeros((256, 256), np.int32); sheet_a = np.zeros((256, 256), bool)
    ox, oy = (256 - size[0]) // 2, 256 - size[1]
    sheet_i[oy:oy + size[1], ox:ox + size[0]] = idx; sheet_a[oy:oy + size[1], ox:ox + size[0]] = al
    bb.render(sheet_i, sheet_a, pal).save(OUT / 'gate.png')
    print('[gate]', size)


def build_tiles(pal):
    a = np.array(Image.open(RAW / 'tiles_src.png').convert('RGB')).astype(np.int32)
    m = mask_of(a)
    rows = np.nonzero(m.any(1))[0]
    groups, start, prev = [], rows[0], rows[0]
    for r in rows[1:]:
        if r - prev > 20:
            groups.append((start, prev)); start = r
        prev = r
    groups.append((start, prev))
    assert len(groups) == 4, groups
    src_order = ['normal', 'gold', 'cracked', 'crumble']
    slot_of = {'normal': 0, 'gold': 1, 'crumble': 2, 'cracked': 3}
    sheet_i = np.zeros((32, 88 * 4), np.int32); sheet_a = np.zeros((32, 88 * 4), bool)
    for name, (y0, y1) in zip(src_order, groups):
        sub_m = m[y0:y1 + 1]
        cols = np.nonzero(sub_m.any(0))[0]
        x0, x1 = cols.min(), cols.max() + 1
        rgba = np.dstack([a[y0:y1 + 1, x0:x1].astype(np.uint8), (sub_m[:, x0:x1] * 255).astype(np.uint8)])
        slab_h = min(rgba.shape[0], 360)  # 무너지는 계단 아래 파편은 제외
        rgba = rgba[:slab_h]
        w = rgba.shape[1]
        target_w = round(slab_h * 88 / 32)
        side = round(target_w * 0.32); mid = target_w - 2 * side
        cx = w // 2
        joined = np.concatenate([rgba[:, :side], rgba[:, cx - mid // 2: cx - mid // 2 + mid], rgba[:, w - side:]], axis=1)
        idx, al = bb.quantize_rgba(Image.fromarray(joined, 'RGBA'), (88, 32), pal)
        s = slot_of[name]
        sheet_i[:, s * 88:(s + 1) * 88] = idx; sheet_a[:, s * 88:(s + 1) * 88] = al
        print('[tile]', name, '→ slot', s)
    bb.render(sheet_i, sheet_a, pal).save(OUT / 'tiles_sheet.png')


def main():
    pal = bb.load_pal()
    build_gate(pal); build_tiles(pal)
    mp = OUT / 'manifest.json'
    man = json.loads(mp.read_text(encoding='utf-8'))
    man['sheets']['gate'] = {'src': './assets/sprites/gate.png', 'cols': 1, 'rows': 1, 'frameW': 256, 'frameH': 256, 'res': 2}
    man['sheets']['tiles'] = {'src': './assets/sprites/tiles_sheet.png', 'cols': 4, 'rows': 1, 'frameW': 88, 'frameH': 32, 'res': 2}
    mp.write_text(json.dumps(man, ensure_ascii=False, indent=2), encoding='utf-8')
    print('[DONE]')


if __name__ == '__main__':
    main()
