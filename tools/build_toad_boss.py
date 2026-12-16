#!/usr/bin/env python3
"""build_toad_boss.py — 호환 래퍼. 실제 빌드는 tools/build_boss.py --boss toad."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_boss import build  # noqa: E402

if __name__ == "__main__":
    raise SystemExit(build("toad"))
