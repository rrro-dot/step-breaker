// palette.js — 20색 고정 팔레트(PAL), 360×640 캔버스, 정수 픽셀 드로잉 유틸

// =====================================================================
// 1. 20-COLOR FIXED PALETTE (PIXEL-PERFECT, ZERO ALPHA BLENDING)
// =====================================================================
const PAL = {
  void: '#0f0c1d',      // 1
  bgDark: '#1a1433',    // 2
  bgMid: '#2a2052',     // 3
  bgLight: '#433575',   // 4
  stairMid: '#8a82b8',  // 5
  stairTop: '#d8d3f5',  // 6
  white: '#ffffff',     // 7
  goldHi: '#fff3a1',    // 8
  goldMid: '#ffd952',   // 9
  goldBot: '#c9881a',   // 10
  woodDark: '#6e3d19',  // 11
  limeHi: '#d4ff33',    // 12
  limeMid: '#7acc14',   // 13
  mintMid: '#3ee89e',   // 14
  flameHi: '#ffb84d',   // 15
  flameMid: '#ff7a29',  // 16
  trapMid: '#ff3b6b',   // 17
  trapBot: '#8f173c',   // 18
  cyanMid: '#38e4ec',   // 19
  steelMid: '#9fb4c7',  // 20
};

// =====================================================================
// 2. CANVAS (360×640 단일 격자)
// =====================================================================
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d', { alpha: false });
ctx.imageSmoothingEnabled = false;

const W = 360, H = 640;

// 캔버스 픽셀 폰트 미리 불러오기 (갈무리 · SIL OFL 1.1). 실패해도 monospace/sans-serif로 표시됨
try {
  if (document.fonts && document.fonts.load) {
    ['12px Galmuri11', 'bold 12px Galmuri11', '8px Galmuri7'].forEach((f) => document.fonts.load(f).catch(() => {}));
  }
} catch (e) {}

function rect(x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export { H, PAL, W, ctx, rect };
