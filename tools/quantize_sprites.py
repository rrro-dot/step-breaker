#!/usr/bin/env python3
"""quantize_sprites.py — 나노바나나 3 투명 배경 PNG를 스텝 브레이커 32색 PAL 도트 스프라이트로 변환.

규칙 (RULES.md):
  1. src/palette.js의 32색 고정 팔레트(PAL) 외 색상 0% (가장 가까운 PAL 단색으로 매핑)
  2. 알파 채널은 임계값(기본 128) 기준으로 0(완전 투명) 또는 255(완전 불투명)으로 이진화 (반투명 0%)
  3. 고해상도 도트 규격(주인공 96x96, 일반 적 80x80, 보스 224x224, 타일 88x32)으로 영역 평균(BOX) 축소
     — AI가 그린 고해상도 원본은 Nearest로 줄이면 노이즈가 심해서 기본값을 BOX로 둠 (--resample nearest로 변경 가능)
     — res = 시트 픽셀 ÷ 논리 픽셀 (캔버스 RES 2배 기준). 그릴 때 논리 크기 = frameW × scale ÷ res
  4. 변환된 PNG를 assets/sprites/에 저장하고 런타임 로더용 assets/sprites/manifest.json 갱신

사용법:
  python3 tools/quantize_sprites.py
  python3 tools/quantize_sprites.py --raw-dir assets/raw --out-dir assets/sprites --threshold 128
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Dict, List, Tuple

try:
    from PIL import Image
except ImportError as exc:
    sys.stderr.write("Pillow가 필요합니다: pip install pillow\n")
    raise SystemExit(1) from exc


ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_PALETTE_JS = ROOT_DIR / "src" / "palette.js"
DEFAULT_RAW_DIR = ROOT_DIR / "assets" / "raw"
DEFAULT_OUT_DIR = ROOT_DIR / "assets" / "sprites"

# 각 시트 기본 규격: (키, 기본 열, 기본 행, 프레임 폭, 프레임 높이)
SHEET_SPECS: Dict[str, Dict[str, object]] = {
    "hero_sheet.png": {
        "key": "hero",
        "cols": 6,      # IDLE, JUMP, PUNCH, KICK, HIT, DYING
        "rows": 1,
        "frameW": 96,
        "frameH": 96,
        "res": 2,       # 논리 48x48 (720x1280 캔버스에서 1:1 디바이스 픽셀)
    },
    "enemies_sheet.png": {
        "key": "enemies",
        "cols": 4,      # crate(1HIT), slime(1HIT), goblin_armored(2HIT), goblin_broken(1HP)
        "rows": 1,
        "frameW": 80,
        "frameH": 80,
        "res": 2,       # 논리 40x40
    },
    "boss_sheet.png": {
        "key": "boss",
        "cols": 3,      # iron_giant, slime_king, bomb_lord (1x1 단일 보스 이미지도 자동 지원)
        "rows": 1,
        "frameW": 224,
        "frameH": 224,
        "res": 4,       # 논리 56x56, 보스 아레나에서 scale 2로 그려 112x112 논리 = 224 디바이스 픽셀 1:1
    },
    "tiles_sheet.png": {
        "key": "tiles",
        "cols": 4,      # normal, gold, crumble, cracked
        "rows": 1,
        "frameW": 88,
        "frameH": 32,
        "res": 2,       # 논리 44x16 (계단 STAIR_W와 동일)
    },
}

RGB = Tuple[int, int, int]
PAL_SIZE = 32  # src/palette.js 단청 오방색 32색


def load_palette_from_js(palette_js: Path) -> List[Tuple[str, str, RGB]]:
    """src/palette.js의 PAL 객체에서 32색 헥스 코드를 직접 파싱 (별칭 PAL_ALIAS는 제외)."""
    text = palette_js.read_text(encoding="utf-8")
    m = re.search(r"const\s+PAL\s*=\s*\{([\s\S]*?)\};", text)
    if not m:
        raise ValueError(f"PAL 정의를 찾을 수 없습니다: {palette_js}")
    body = m.group(1)
    entries: List[Tuple[str, str, RGB]] = []
    for name, hx in re.findall(r"(\w+)\s*:\s*['\"](#[0-9a-fA-F]{6})['\"]", body):
        hx_low = hx.lower()
        rgb = (int(hx_low[1:3], 16), int(hx_low[3:5], 16), int(hx_low[5:7], 16))
        entries.append((name, hx_low, rgb))
    if len(entries) != PAL_SIZE:
        raise ValueError(f"PAL 색상은 정확히 {PAL_SIZE}개여야 합니다 (발견: {len(entries)}개)")
    return entries


def nearest_pal_rgb(rgb: RGB, pal_rgbs: List[RGB]) -> RGB:
    """인간 시각 가중 유클리드 거리(2R, 4G, 3B)로 가장 가까운 PAL 32색 반환."""
    r, g, b = rgb
    best = pal_rgbs[0]
    best_dist = 1 << 30
    for pr, pg, pb in pal_rgbs:
        dr = r - pr
        dg = g - pg
        db = b - pb
        dist = 2 * dr * dr + 4 * dg * dg + 3 * db * db
        if dist < best_dist:
            best_dist = dist
            best = (pr, pg, pb)
            if dist == 0:
                break
    return best


def infer_grid(
    img_w: int,
    img_h: int,
    default_cols: int,
    default_rows: int,
    frame_w: int,
    frame_h: int,
) -> Tuple[int, int]:
    """원본 시트 비율을 보고 기본 시트(cols x rows), 2줄 그리드(3x2/2x2), 또는 단일 스프라이트(1x1)를 판별."""
    if default_cols == 1 and default_rows == 1:
        return 1, 1
    aspect = img_w / max(1, img_h)
    candidates: List[Tuple[int, int]] = [(default_cols, default_rows)]
    if default_cols == 6 and default_rows == 1:
        candidates.append((3, 2))
    elif default_cols == 4 and default_rows == 1:
        candidates.append((2, 2))
    elif default_cols == 3 and default_rows == 1:
        candidates.append((1, 1))

    best_grid = (default_cols, default_rows)
    best_err = float("inf")
    for c, r in candidates:
        expected_aspect = (c * frame_w) / max(1, r * frame_h)
        err = abs(aspect - expected_aspect) / max(0.01, expected_aspect)
        if err < best_err:
            best_err = err
            best_grid = (c, r)
    return best_grid


def quantize_image(
    src_path: Path,
    dst_path: Path,
    pal_rgbs: List[RGB],
    cols: int,
    rows: int,
    frame_w: int,
    frame_h: int,
    alpha_threshold: int = 128,
    resample: str = "box",
) -> Dict[str, object]:
    """투명 배경 PNG를 이진 알파 + 영역 평균(또는 Nearest) 축소 + 고정 PAL로 양자화해 저장."""
    with Image.open(src_path) as im:
        rgba = im.convert("RGBA")
        orig_w, orig_h = rgba.size

    eff_cols, eff_rows = infer_grid(orig_w, orig_h, cols, rows, frame_w, frame_h)
    target_w = eff_cols * frame_w
    target_h = eff_rows * frame_h

    # 1) 축소: BOX는 프리멀티플라이드 알파로 평균해 배경색 번짐 방지 (이후 2)에서 알파 이진화·PAL 단색화)
    if resample == "nearest":
        resized = rgba.resize((target_w, target_h), resample=Image.Resampling.NEAREST)
    else:
        resized = rgba.convert("RGBa").resize((target_w, target_h), resample=Image.Resampling.BOX).convert("RGBA")

    # 2) 알파 이진화 (0 또는 255) + 32색 PAL 최근접 단색 매핑
    get_px = lambda im_obj: list(im_obj.get_flattened_data()) if hasattr(im_obj, "get_flattened_data") else list(im_obj.getdata())
    cache: Dict[RGB, RGB] = {}
    used_colors = set()
    semi_alpha_fixed = 0
    src_pixels = get_px(resized)
    out_pixels = []
    for r, g, b, a in src_pixels:
        if 0 < a < 255:
            semi_alpha_fixed += 1
        if a < alpha_threshold:
            out_pixels.append((0, 0, 0, 0))
        else:
            key = (r, g, b)
            mapped = cache.get(key)
            if mapped is None:
                mapped = nearest_pal_rgb(key, pal_rgbs)
                cache[key] = mapped
            used_colors.add(mapped)
            out_pixels.append((mapped[0], mapped[1], mapped[2], 255))

    out_img = Image.new("RGBA", (target_w, target_h))
    out_img.putdata(out_pixels)

    # 3) 출력 무결성 자가 검증 (32색 PAL 100%, 반투명 픽셀 0개)
    pal_set = set(pal_rgbs)
    for r, g, b, a in get_px(out_img):
        assert a in (0, 255), f"반투명 픽셀 잔존: alpha={a}"
        if a == 255:
            assert (r, g, b) in pal_set, f"PAL 외 색상 잔존: {(r, g, b)}"

    dst_path.parent.mkdir(parents=True, exist_ok=True)
    out_img.save(dst_path, format="PNG", optimize=True)

    return {
        "origSize": [orig_w, orig_h],
        "size": [target_w, target_h],
        "cols": eff_cols,
        "rows": eff_rows,
        "frameW": frame_w,
        "frameH": frame_h,
        "colorsUsed": len(used_colors),
        "semiAlphaFixed": semi_alpha_fixed,
    }


def build_sprites(
    raw_dir: Path,
    out_dir: Path,
    palette_js: Path,
    alpha_threshold: int = 128,
    resample: str = "box",
) -> Dict[str, object]:
    pal_entries = load_palette_from_js(palette_js)
    pal_rgbs = [rgb for _, _, rgb in pal_entries]
    out_dir.mkdir(parents=True, exist_ok=True)

    manifest_sheets: Dict[str, object] = {}
    converted_count = 0

    for filename, spec in SHEET_SPECS.items():
        src_path = raw_dir / filename
        if not src_path.is_file():
            continue
        dst_path = out_dir / filename
        info = quantize_image(
            src_path=src_path,
            dst_path=dst_path,
            pal_rgbs=pal_rgbs,
            cols=int(spec["cols"]),
            rows=int(spec["rows"]),
            frame_w=int(spec["frameW"]),
            frame_h=int(spec["frameH"]),
            alpha_threshold=alpha_threshold,
            resample=resample,
        )
        sheet_key = str(spec["key"])
        manifest_sheets[sheet_key] = {
            "src": f"./assets/sprites/{filename}",
            "cols": info["cols"],
            "rows": info["rows"],
            "frameW": info["frameW"],
            "frameH": info["frameH"],
            "res": spec.get("res", 1),
        }
        converted_count += 1
        print(
            f"[OK] {filename}: {info['origSize'][0]}x{info['origSize'][1]} -> "
            f"{info['size'][0]}x{info['size'][1]} ({info['cols']}x{info['rows']} @ "
            f"{info['frameW']}x{info['frameH']}, res {spec.get('res', 1)}), PAL {info['colorsUsed']}/{len(pal_entries)}색, "
            f"반투명 정리 {info['semiAlphaFixed']}px"
        )

    manifest = {
        "paletteSize": len(pal_entries),
        "alphaThreshold": alpha_threshold,
        "sheets": manifest_sheets,
    }
    manifest_path = out_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    if converted_count == 0:
        print(f"[INFO] {raw_dir}에 변환할 원본 PNG가 없습니다. (폴백 모드 manifest.json 갱신 완료)")
    else:
        print(f"[DONE] 총 {converted_count}개 시트 변환 및 {manifest_path} 갱신 완료")
    return manifest


def parse_args(argv: List[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="나노바나나 3 투명 배경 PNG → 32색 PAL 도트 스프라이트 양자화")
    p.add_argument("--raw-dir", type=Path, default=DEFAULT_RAW_DIR, help="원본 PNG 폴더 (기본: assets/raw)")
    p.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR, help="변환 결과 폴더 (기본: assets/sprites)")
    p.add_argument("--palette", type=Path, default=DEFAULT_PALETTE_JS, help="PAL 정의 JS (기본: src/palette.js)")
    p.add_argument("--threshold", type=int, default=128, help="알파 이진화 임계값 0~255 (기본: 128)")
    p.add_argument("--resample", choices=["box", "nearest"], default="box", help="축소 방식 (기본: box 영역 평균)")
    return p.parse_args(argv)


def main(argv: List[str] | None = None) -> int:
    args = parse_args(argv)
    if not (0 <= args.threshold <= 255):
        raise SystemExit("--threshold는 0~255 사이여야 합니다.")
    build_sprites(args.raw_dir, args.out_dir, args.palette, args.threshold, args.resample)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
