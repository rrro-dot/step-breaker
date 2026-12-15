#!/usr/bin/env python3
"""slice_motion_sheet.py — 한 장에 모아 그린 모션 그리드를 모션별 원본 스트립으로 분리.

입력: 이미지 생성기가 만든 "행 = 모션, 열 = 프레임" 그리드 (단색 크로마 또는 투명 배경)
출력: assets/raw/<prefix>_<모션>.png — 프레임 칸을 가로 한 줄로 이어 붙인 고해상도 원본
      → 이어서 quantize_sprites.py가 96px·32색 시트로 변환

규칙
  * 모든 모션·프레임에 같은 배율 적용 (첫 행의 가장 큰 키 = 칸 높이의 --fill 비율)
  * 프레임 위치는 원본 열 중심 기준 오프셋을 그대로 유지 (펀치·킥에서 몸이 밀리지 않음)
  * 세로는 행마다 가장 낮은 발끝을 바닥선으로 맞춤 → 같은 모션 안의 점프 높이 차이는 유지
  * 배경 위 작은 얼룩(워터마크 등)은 --min-area 미만 덩어리로 보고 제거

사용법 (꼬마 도사 예시)
  python3 tools/slice_motion_sheet.py src.png --cols 4 \\
      --rows idle:4,jump:3,punch:4,kick:4,hit:2,dying:4,props:4 \\
      --cell props=64 --chroma "#FF00FF"
"""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import Dict, List, Tuple

from PIL import Image

ROOT_DIR = Path(__file__).resolve().parent.parent


def parse_hex(hx: str) -> Tuple[int, int, int]:
    hx = hx.lstrip("#")
    return int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16)


def to_alpha(img: Image.Image, chroma, tol: int) -> Image.Image:
    rgba = img.convert("RGBA")
    if chroma is None:
        return rgba
    kr, kg, kb = chroma
    tol2 = tol * tol
    px = list(rgba.get_flattened_data()) if hasattr(rgba, "get_flattened_data") else list(rgba.getdata())
    cache: Dict[Tuple[int, int, int], bool] = {}
    out = []
    for r, g, b, a in px:
        k = (r, g, b)
        hit = cache.get(k)
        if hit is None:
            hit = (r - kr) ** 2 + (g - kg) ** 2 + (b - kb) ** 2 <= tol2
            cache[k] = hit
        out.append((0, 0, 0, 0) if hit else (r, g, b, a))
    rgba.putdata(out)
    return rgba


def row_bands(alpha: Image.Image, min_gap: int = 8) -> List[Tuple[int, int]]:
    w, h = alpha.size
    data = alpha.load()
    filled = [any(data[x, y] >= 128 for x in range(0, w, 2)) for y in range(h)]
    bands, start, gap = [], None, 0
    for y, f in enumerate(filled):
        if f:
            if start is None:
                start = y
            gap = 0
        elif start is not None:
            gap += 1
            if gap >= min_gap:
                bands.append((start, y - gap + 1))
                start, gap = None, 0
    if start is not None:
        bands.append((start, h))
    return [b for b in bands if b[1] - b[0] > 12]


def drop_specks(cell: Image.Image, min_area: int) -> Image.Image:
    """작은 고립 덩어리(워터마크·먼지) 제거: 4방향 연결 성분 중 면적이 min_area 미만인 것."""
    w, h = cell.size
    a = cell.getchannel("A").load()
    seen = [[False] * w for _ in range(h)]
    keep = cell.copy()
    kp = keep.load()
    for y in range(h):
        for x in range(w):
            if seen[y][x] or a[x, y] < 128:
                continue
            stack, comp = [(x, y)], []
            seen[y][x] = True
            while stack:
                cx, cy = stack.pop()
                comp.append((cx, cy))
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if 0 <= nx < w and 0 <= ny < h and not seen[ny][nx] and a[nx, ny] >= 128:
                        seen[ny][nx] = True
                        stack.append((nx, ny))
            if len(comp) < min_area:
                for cx, cy in comp:
                    kp[cx, cy] = (0, 0, 0, 0)
    return keep


def main() -> int:
    p = argparse.ArgumentParser(description="모션 그리드 → 모션별 원본 스트립")
    p.add_argument("src", type=Path)
    p.add_argument("--cols", type=int, required=True, help="그리드 열 수")
    p.add_argument("--rows", required=True, help="행 순서대로 모션:프레임수 (예: idle:4,jump:3)")
    p.add_argument("--prefix", default="hero")
    p.add_argument("--frame", type=int, default=96, help="최종 프레임 크기(px) 기본 96")
    p.add_argument("--cell", default="", help="모션별 최종 프레임 크기 예외 (예: props=64)")
    p.add_argument("--fill", type=float, default=0.83, help="첫 행 최대 키 / 칸 높이 (기본 0.83)")
    p.add_argument("--chroma", default=None, help='단색 배경 (예: "#FF00FF")')
    p.add_argument("--chroma-tol", type=int, default=110)
    p.add_argument("--min-area", type=int, default=400, help="원본 해상도 기준 제거할 얼룩 최대 면적")
    p.add_argument("--out-dir", type=Path, default=ROOT_DIR / "assets" / "raw")
    a = p.parse_args()

    motions = [(n.split(":")[0], int(n.split(":")[1])) for n in a.rows.split(",")]
    cell_over = {k: int(v) for k, v in (s.split("=") for s in a.cell.split(",") if s)}
    img = to_alpha(Image.open(a.src), parse_hex(a.chroma) if a.chroma else None, a.chroma_tol)
    W, H = img.size
    bands = row_bands(img.getchannel("A"))
    if len(bands) != len(motions):
        raise SystemExit(f"행 수 불일치: 그림에서 {len(bands)}행 감지, --rows는 {len(motions)}행 {bands}")
    col_w = W / a.cols

    # 1) 프레임 추출 (행 띠 × 열 칸) + 얼룩 제거 + bbox
    rows: List[List[Tuple[Image.Image, Tuple[int, int, int, int], float]]] = []
    for (y0, y1), (name, count) in zip(bands, motions):
        frames = []
        for c in range(count):
            x0, x1 = round(c * col_w), round((c + 1) * col_w)
            cell = drop_specks(img.crop((x0, y0, x1, y1)), a.min_area)
            bb = cell.getchannel("A").point(lambda v: 255 if v >= 128 else 0).getbbox()
            if not bb:
                raise SystemExit(f"{name} {c + 1}번째 프레임이 비어 있습니다.")
            frames.append((cell, bb, (x1 - x0) / 2))
        rows.append(frames)

    # 2) 공통 배율: 첫 행(대기 포즈) 최대 키가 칸의 fill 비율
    ref_h = max(bb[3] - bb[1] for _, bb, _ in rows[0])
    scale_src_per_out = ref_h / (a.frame * a.fill)  # 원본 px / 최종 px

    a.out_dir.mkdir(parents=True, exist_ok=True)
    for (name, count), frames in zip(motions, rows):
        out_px = cell_over.get(name, a.frame)
        cell_src = round(out_px * scale_src_per_out)
        strip = Image.new("RGBA", (cell_src * count, cell_src), (0, 0, 0, 0))
        base = max(bb[3] for _, bb, _ in frames)  # 행 바닥선
        margin = round(cell_src * 0.04)
        for i, (cell, bb, half) in enumerate(frames):
            part = cell.crop(bb)
            if part.width > cell_src or part.height > cell_src - margin:
                k = min(cell_src / part.width, (cell_src - margin) / part.height)
                part = part.resize((max(1, int(part.width * k)), max(1, int(part.height * k))), Image.Resampling.LANCZOS)
                print(f"[WARN] {name} {i + 1}: 칸보다 커서 {k:.2f}배 축소")
            dx = round(cell_src / 2 + (bb[0] - half))
            dx = max(0, min(dx, cell_src - part.width))
            dy = cell_src - margin - (base - bb[1])
            dy = max(0, min(dy, cell_src - part.height))
            strip.alpha_composite(part, (i * cell_src + dx, dy))
        dst = a.out_dir / f"{a.prefix}_{name}.png"
        strip.save(dst)
        print(f"[OK] {dst.name}: {count}프레임 · 칸 {cell_src}px (최종 {out_px}px)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
