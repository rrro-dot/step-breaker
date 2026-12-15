// palette.js — 단청 오방색 32색 고정 팔레트(PAL), 720×1280 캔버스(논리 360×640), 정수 픽셀 드로잉 유틸

// =====================================================================
// 1. 32-COLOR FIXED PALETTE (단청 오방색 · PIXEL-PERFECT · ZERO ALPHA BLENDING)
//    순서 = lighting.js 인덱스 순서. 색을 추가·삭제하지 말고 값만 조정할 것.
// =====================================================================
const PAL = {
  ink:         '#0B0B14', //  0 먹 — 외곽선 고정
  night:       '#181E38', //  1 쪽먹 — 밤하늘 원경
  stoneDark:   '#3A4158', //  2 기와회
  stoneMid:    '#6A7388', //  3 화강석 — 계단 옆면
  stoneLight:  '#A3AABA', //  4 백회
  hanji:       '#DDD7C5', //  5 한지 — 계단 윗면
  flash:       '#FFFBF0', //  6 순백 — 섬광
  redDark:     '#6B1A20', //  7 석간주
  redMid:      '#C42E24', //  8 주홍 — 위험
  redBright:   '#F0643C', //  9 연지 — 불꽃
  woodDark:    '#3E2216', // 10 흙갈
  woodMid:     '#8C5232', // 11 황토
  tan:         '#C9A46A', // 12 짚
  skinShadow:  '#C47E62', // 13 살구 그늘
  skin:        '#EBB088', // 14 살구
  skinLight:   '#F8D9BC', // 15 살구 빛
  goldDark:    '#B07A1E', // 16 황토금
  goldMid:     '#F2B632', // 17 금황 — 부적·골드
  goldBright:  '#FFF282', // 18 벼락황
  greenDark:   '#153D36', // 19 청록암
  greenMid:    '#2E856E', // 20 뇌록
  greenLight:  '#4DB08C', // 21 석록
  greenBright: '#8FE3BE', // 22 비취
  blueDark:    '#1C346E', // 23 쪽빛
  slate:       '#40607A', // 24 청회 — 도포
  blueMid:     '#3268BF', // 25 청화
  blueLight:   '#5E9BE0', // 26 하늘청
  blueBright:  '#9AD4F5', // 27 하늘빛 — 번개
  violetDark:  '#3B2766', // 28 도깨비 보라
  plum:        '#8A2F5C', // 29 자주
  violetMid:   '#7E56C2', // 30 도깨비불
  pink:        '#E88FA8', // 31 진달래
};

// 이전 네온 20색 키 → 새 키 별칭 (기존 코드 호환용 · 같은 색 값을 가리킴). 새 코드는 위 32색 키만 사용.
const PAL_ALIAS = {
  void:      'ink',
  bgDark:    'night',
  bgMid:     'blueDark',
  bgLight:   'stoneDark',
  stairMid:  'stoneMid',
  stairTop:  'hanji',
  white:     'flash',
  goldHi:    'goldBright',
  goldBot:   'goldDark',
  limeHi:    'greenBright',
  limeMid:   'greenLight',
  mintMid:   'greenBright',
  flameHi:   'goldMid',
  flameMid:  'redBright',
  trapMid:   'redMid',
  trapBot:   'redDark',
  cyanMid:   'blueBright',
  steelMid:  'stoneLight',
};
for (const [oldKey, newKey] of Object.entries(PAL_ALIAS)) PAL[oldKey] = PAL[newKey];
const PAL_KEYS = Object.keys(PAL).slice(0, 32); // 인덱스 0..31 = 32색 본체

// =====================================================================
// 2. CANVAS — 논리 좌표 360×640, 실제 캔버스 720×1280 (RES 2배)
// 게임 로직·procedural 도형은 모두 논리 좌표(360×640)로 그리고, 기본 변환으로 2배 확대.
// 고해상도 스프라이트(시트 res > 1)는 1:1 디바이스 픽셀로 찍혀 디테일이 살아남.
// =====================================================================
const W = 360, H = 640;
const RES = 2;

const canvas = document.getElementById('gameCanvas');
canvas.width = W * RES;
canvas.height = H * RES;
const ctx = canvas.getContext('2d', { alpha: false });
ctx.setTransform(RES, 0, 0, RES, 0, 0); // 기본 변환 — 다른 코드에서 setTransform/resetTransform 금지 (save/restore만 사용)
ctx.imageSmoothingEnabled = false;

// 캔버스 픽셀 폰트 미리 불러오기 (갈무리 · SIL OFL 1.1). 실패해도 monospace/sans-serif로 표시됨
try {
  if (document.fonts && document.fonts.load) {
    ['12px Galmuri11', 'bold 12px Galmuri11', '8px Galmuri7'].forEach((f) => document.fonts.load(f).catch(() => {}));
  }
} catch (e) {}

function rect(x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); // 논리 격자 고정 → 모든 도트·스프라이트가 같은 격자로 이동
}

export { H, PAL, PAL_ALIAS, PAL_KEYS, RES, W, ctx, rect };
