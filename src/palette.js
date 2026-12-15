// palette.js — 단청 오방색 32색 고정 팔레트(PAL), 720×(Adaptive H×2) 캔버스(논리 360×640~820), 정수 픽셀 드로잉 유틸 (리프 모듈)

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
// 2. CANVAS — PC(480~640×360, 창 비율 가변) / 모바일(360×Adaptive H 640~820) 자동 전환 (실제 버퍼 RES 2배)
// 게임 로직·procedural 도형은 모두 논리 좌표(W×H)로 그리고, 기본 변환으로 2배 확대.
// 고해상도 스프라이트(시트 res > 1)는 1:1 디바이스 픽셀로 찍혀 디테일이 살아남.
// =====================================================================
const PC_W = 480;      // PC 최소 논리 폭 (4:3)
const PC_W_MAX = 640;  // PC 최대 논리 폭 (16:9) — 창 비율에 맞춰 480~640 사이로 넓혀 좌우 검정 여백 제거
const PC_H = 360;
const MOBILE_W = 360;      // 세로 모드 최소 논리 폭
const MOBILE_W_MAX = 600;  // 세로 모드 최대 논리 폭 — 폴드 펼침·세로 태블릿처럼 덜 길쭉한 화면에서 좌우 여백 대신 폭을 넓힘
const MIN_H = 640;
const MAX_H = 820;
const RES = 2;
let W = MOBILE_W;
let H = 780;

const VIEW = {
  mode: 'mobile', // 'pc' | 'mobile'
  isPC: false,
  w: W,
  h: H,
  hudTop: 0,
  safeBottom: 0,
  intScale: 0,
  cssW: W,
  cssH: H,
};

const canvas = document.getElementById('gameCanvas');
canvas.width = W * RES;
canvas.height = H * RES;
const ctx = canvas.getContext('2d', { alpha: false });
ctx.setTransform(RES, 0, 0, RES, 0, 0); // 기본 변환 — 다른 코드에서 setTransform/resetTransform 금지 (save/restore만 사용)
ctx.imageSmoothingEnabled = false;

// 모드 판정 (히스테리시스): 가로/세로 비율 1.2 이상 → PC(가로), 1.05 이하 → 세로, 그 사이(폴드 펼침 등 거의 정사각형)는 직전 모드 유지
// 주소창·키보드로 높이가 조금 바뀌어도 모드가 왔다 갔다 하지 않게 함. 첫 판정의 애매한 구간은 세로 모드.
const MODE_PC_ASPECT = 1.2;
const MODE_MOBILE_ASPECT = 1.05;
function detectViewportMode(winW, winH, prevMode = null) {
  if (!winW || !winH) return prevMode || 'mobile';
  const aspect = winW / winH;
  if (aspect >= MODE_PC_ASPECT) return 'pc';
  if (aspect <= MODE_MOBILE_ASPECT) return 'mobile';
  return prevMode || 'mobile';
}

/** 세로 모드 논리 크기: 길쭉하면 폭 360 + 높이 640~820, 덜 길쭉하면 높이 640 + 폭 360~600 */
function computeMobileLogicalSize(vw, vh) {
  if (!vw || !vh || vw <= 0 || vh <= 0) return { w: MOBILE_W, h: 780 };
  const ratio = vh / vw;
  if (ratio >= MIN_H / MOBILE_W) {
    return { w: MOBILE_W, h: Math.max(MIN_H, Math.min(MAX_H, Math.round((MOBILE_W * ratio) / 2) * 2)) };
  }
  return { w: Math.max(MOBILE_W, Math.min(MOBILE_W_MAX, Math.round((MIN_H / ratio) / 2) * 2)), h: MIN_H };
}

function computePCLogicalWidth(availW, availH) {
  if (!availW || !availH) return PC_W;
  const even = Math.round((PC_H * (availW / availH)) / 2) * 2;
  return Math.max(PC_W, Math.min(PC_W_MAX, even));
}

function computePCDisplaySize(availW, availH, pcW = PC_W) {
  const aw = Math.max(1, availW || pcW);
  const ah = Math.max(1, availH || PC_H);
  const intScale = Math.min(Math.floor(aw / pcW), Math.floor(ah / PC_H));
  if (intScale >= 1) {
    const fillW = (pcW * intScale) / aw;
    const fillH = (PC_H * intScale) / ah;
    // 정수 배율이 화면 한 축을 92% 이상 채우면(예: 1920×1080 3배, 1280×720 2배) 정수 배율 우선, 아니면 창 비율(가변 폭)로 꽉 채움
    if (Math.max(fillW, fillH) >= 0.92) {
      return { intScale, cssW: pcW * intScale, cssH: PC_H * intScale };
    }
  }
  const fit = Math.min(aw / pcW, ah / PC_H);
  return {
    intScale: 0,
    cssW: Math.max(1, Math.floor(pcW * fit)),
    cssH: Math.max(1, Math.floor(PC_H * fit)),
  };
}

function computeAdaptiveHeight(vw, vh) {
  if (!vw || !vh || vw <= 0 || vh <= 0) return 780;
  const raw = MOBILE_W * (vh / vw);
  const even = Math.round(raw / 2) * 2;
  return Math.max(MIN_H, Math.min(MAX_H, even));
}

function resetRenderTransform() {
  // 매 프레임 변환 행렬 누적·DPR 이중 스케일·단위행렬 리셋 방지 (단일 진실 공급원 RES 유지)
  ctx.setTransform(RES, 0, 0, RES, 0, 0);
  ctx.imageSmoothingEnabled = false;
}

function resizeLogicalCanvas(vw, vh, hudTopCss = 0, safeBottomCss = 0, mode = 'mobile') {
  const isPC = mode === 'pc';
  let nextW = MOBILE_W;
  let nextH = 780;
  let nextHudTop = 0;
  let nextSafeBottom = 0;
  let intScale = 0;
  let cssW = vw || MOBILE_W;
  let cssH = vh || 780;

  if (isPC) {
    nextW = computePCLogicalWidth(vw, vh);
    nextH = PC_H;
    const disp = computePCDisplaySize(vw, vh, nextW);
    intScale = disp.intScale;
    cssW = disp.cssW;
    cssH = disp.cssH;
  } else {
    const ms = computeMobileLogicalSize(vw, vh);
    nextW = ms.w;
    nextH = ms.h;
    const scale = vw > 0 ? nextW / vw : 1;
    nextHudTop = Math.max(0, Math.min(88, Math.round(hudTopCss * scale)));
    nextSafeBottom = Math.max(0, Math.min(88, Math.round(safeBottomCss * scale)));
  }

  W = nextW;
  H = nextH;
  VIEW.mode = isPC ? 'pc' : 'mobile';
  VIEW.isPC = isPC;
  VIEW.w = nextW;
  VIEW.h = nextH;
  VIEW.hudTop = nextHudTop;
  VIEW.safeBottom = nextSafeBottom;
  VIEW.intScale = intScale;
  VIEW.cssW = cssW;
  VIEW.cssH = cssH;

  const targetW = W * RES;
  const targetH = H * RES;
  if (canvas.width !== targetW) canvas.width = targetW;
  if (canvas.height !== targetH) canvas.height = targetH;
  resetRenderTransform();
  return { mode: VIEW.mode, isPC, w: W, h: H, hudTop: nextHudTop, safeBottom: nextSafeBottom, intScale, cssW, cssH };
}

// 캔버스 폰트 미리 불러오기 (SIL OFL 1.1): 주 폰트 다젤DS15 + 이모지 전용 SBEmoji12(Mona12 이모지 서브셋)
// 실패해도 monospace로 표시됨. 다젤은 15px 그리드 단일 굵기라 캔버스에서는 bold 지정을 쓰지 않음 (가짜 굵게 번짐 방지)
try {
  if (document.fonts && document.fonts.load) {
    ["15px 'DazelDS15'", "12px 'SBEmoji12'"].forEach((f) => document.fonts.load(f, '가A1⚡🔥').catch(() => {}));
  }
} catch (e) {}

function rect(x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); // 논리 격자 고정 → 모든 도트·스프라이트가 같은 격자로 이동
}

export {
  MOBILE_W_MAX,
  MIN_H,
  H,
  PAL,
  PAL_ALIAS,
  PAL_KEYS,
  RES,
  VIEW,
  W,
  canvas,
  computeAdaptiveHeight,
  computePCDisplaySize,
  ctx,
  detectViewportMode,
  rect,
  resetRenderTransform,
  resizeLogicalCanvas,
};
