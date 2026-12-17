// lighting.js — 2D 노말 맵 실시간 픽셀 광원 시스템 (PAL 32색 5단계 램프 · Zero-GC 120Hz Uint32Array 셰이더)
import { PAL, PAL_KEYS, ctx } from './palette.js';

const PAL_N = PAL_KEYS.length; // 32

// =====================================================================
// 1. 32-COLOR PAL INDEX TABLE & PORTABLE UINT32 PACKING (ZERO ALPHA BLEND)
// =====================================================================
// 32색 본체 키는 palette.js의 PAL_KEYS (인덱스 0..31). 별칭 키는 같은 색 값이라 인덱스 조회에 영향 없음.

const PAL_HEX = PAL_KEYS.map((k) => PAL[k].toLowerCase());
const HEX_TO_IDX = new Map(PAL_HEX.map((hx, idx) => [hx, idx]));

const PAL_RGB = new Uint8Array(PAL_N * 3);
const PAL_LUMA = new Float32Array(PAL_N);
const _packBuf = new ArrayBuffer(PAL_N * 4);
const _packU8 = new Uint8ClampedArray(_packBuf);
const PAL_U32 = new Uint32Array(_packBuf);

for (let i = 0; i < PAL_N; i++) {
  const hx = PAL_HEX[i];
  const r = parseInt(hx.slice(1, 3), 16);
  const g = parseInt(hx.slice(3, 5), 16);
  const b = parseInt(hx.slice(5, 7), 16);
  PAL_RGB[i * 3] = r;
  PAL_RGB[i * 3 + 1] = g;
  PAL_RGB[i * 3 + 2] = b;
  PAL_LUMA[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  _packU8[i * 4] = r;
  _packU8[i * 4 + 1] = g;
  _packU8[i * 4 + 2] = b;
  _packU8[i * 4 + 3] = 255;
}

const TRANSPARENT = 255;
const OUTLINE_IDX = 0; // PAL.ink (외곽선)

function palIndexOf(color) {
  if (typeof color === 'number') return color >= 0 && color < PAL_N ? color : 0;
  const idx = HEX_TO_IDX.get(String(color).toLowerCase());
  return idx !== undefined ? idx : 0;
}

function nearestPalIndex(r, g, b) {
  let best = 0;
  let bestDist = 1 << 30;
  for (let i = 0; i < PAL_N; i++) {
    const dr = r - PAL_RGB[i * 3];
    const dg = g - PAL_RGB[i * 3 + 1];
    const db = b - PAL_RGB[i * 3 + 2];
    const dist = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
      if (dist === 0) break;
    }
  }
  return best;
}

// =====================================================================
// 2. 32-COLOR PAL 5-STEP SHADING RAMP TABLE (0: 최암 ~ 4: 최명/하이라이트)
//    neutral / warm(횃불·폭탄·피버) / cool(번개·타격 섬광)
//    모든 항목은 0..31 PAL 인덱스 전용 (PAL 외 색상·반투명 절대 생성 불가)
// =====================================================================
const PAL_RAMP = {
  neutral: [
    [ 0,  0,  0,  0,  0], //  0 ink         ink → ink → ink → ink → ink
    [ 0,  0,  1,  2,  3], //  1 night       ink → ink → night → stoneDark → stoneMid
    [ 0,  1,  2,  3,  4], //  2 stoneDark   ink → night → stoneDark → stoneMid → stoneLight
    [ 1,  2,  3,  4,  5], //  3 stoneMid    night → stoneDark → stoneMid → stoneLight → hanji
    [ 2,  3,  4,  5,  6], //  4 stoneLight  stoneDark → stoneMid → stoneLight → hanji → flash
    [ 3,  4,  5,  6,  6], //  5 hanji       stoneMid → stoneLight → hanji → flash → flash
    [ 4,  5,  6,  6,  6], //  6 flash       stoneLight → hanji → flash → flash → flash
    [10, 10,  7,  8,  9], //  7 redDark     woodDark → woodDark → redDark → redMid → redBright
    [10,  7,  8,  9, 17], //  8 redMid      woodDark → redDark → redMid → redBright → goldMid
    [ 7,  8,  9, 17, 18], //  9 redBright   redDark → redMid → redBright → goldMid → goldBright
    [ 0,  0, 10, 11, 12], // 10 woodDark    ink → ink → woodDark → woodMid → tan
    [ 0, 10, 11, 12,  5], // 11 woodMid     ink → woodDark → woodMid → tan → hanji
    [10, 11, 12,  5,  6], // 12 tan         woodDark → woodMid → tan → hanji → flash
    [10, 11, 13, 14, 15], // 13 skinShadow  woodDark → woodMid → skinShadow → skin → skinLight
    [11, 13, 14, 15,  6], // 14 skin        woodMid → skinShadow → skin → skinLight → flash
    [13, 14, 15,  6,  6], // 15 skinLight   skinShadow → skin → skinLight → flash → flash
    [10, 11, 16, 17, 18], // 16 goldDark    woodDark → woodMid → goldDark → goldMid → goldBright
    [11, 16, 17, 18,  6], // 17 goldMid     woodMid → goldDark → goldMid → goldBright → flash
    [16, 17, 18,  6,  6], // 18 goldBright  goldDark → goldMid → goldBright → flash → flash
    [ 0,  1, 19, 20, 21], // 19 greenDark   ink → night → greenDark → greenMid → greenLight
    [ 1, 19, 20, 21, 22], // 20 greenMid    night → greenDark → greenMid → greenLight → greenBright
    [19, 20, 21, 22,  6], // 21 greenLight  greenDark → greenMid → greenLight → greenBright → flash
    [20, 21, 22,  6,  6], // 22 greenBright greenMid → greenLight → greenBright → flash → flash
    [ 0,  1, 23, 25, 26], // 23 blueDark    ink → night → blueDark → blueMid → blueLight
    [ 1, 23, 24,  4,  5], // 24 slate       night → blueDark → slate → stoneLight → hanji
    [ 1, 23, 25, 26, 27], // 25 blueMid     night → blueDark → blueMid → blueLight → blueBright
    [23, 25, 26, 27,  6], // 26 blueLight   blueDark → blueMid → blueLight → blueBright → flash
    [25, 26, 27,  6,  6], // 27 blueBright  blueMid → blueLight → blueBright → flash → flash
    [ 0,  1, 28, 30, 31], // 28 violetDark  ink → night → violetDark → violetMid → pink
    [ 0,  7, 29, 31, 15], // 29 plum        ink → redDark → plum → pink → skinLight
    [ 1, 28, 30, 31, 15], // 30 violetMid   night → violetDark → violetMid → pink → skinLight
    [28, 30, 31, 15,  6], // 31 pink        violetDark → violetMid → pink → skinLight → flash
  ],
  warm: [
    [ 0,  0,  0,  0,  0], //  0 ink         ink → ink → ink → ink → ink
    [ 0,  0,  1, 12, 18], //  1 night       ink → ink → night → tan → goldBright
    [ 0,  1,  2, 12, 18], //  2 stoneDark   ink → night → stoneDark → tan → goldBright
    [10,  2,  3, 12, 18], //  3 stoneMid    woodDark → stoneDark → stoneMid → tan → goldBright
    [10,  3,  4, 12, 18], //  4 stoneLight  woodDark → stoneMid → stoneLight → tan → goldBright
    [ 3,  4,  5, 18,  6], //  5 hanji       stoneMid → stoneLight → hanji → goldBright → flash
    [ 4,  5,  6,  6,  6], //  6 flash       stoneLight → hanji → flash → flash → flash
    [10, 10,  7,  8,  9], //  7 redDark     woodDark → woodDark → redDark → redMid → redBright
    [10,  7,  8,  9, 17], //  8 redMid      woodDark → redDark → redMid → redBright → goldMid
    [ 7,  8,  9, 17, 18], //  9 redBright   redDark → redMid → redBright → goldMid → goldBright
    [ 0,  0, 10, 11, 12], // 10 woodDark    ink → ink → woodDark → woodMid → tan
    [ 0, 10, 11, 12,  5], // 11 woodMid     ink → woodDark → woodMid → tan → hanji
    [10, 11, 12,  5,  6], // 12 tan         woodDark → woodMid → tan → hanji → flash
    [10, 11, 13, 14, 15], // 13 skinShadow  woodDark → woodMid → skinShadow → skin → skinLight
    [11, 13, 14, 15,  6], // 14 skin        woodMid → skinShadow → skin → skinLight → flash
    [13, 14, 15,  6,  6], // 15 skinLight   skinShadow → skin → skinLight → flash → flash
    [10, 11, 16, 17, 18], // 16 goldDark    woodDark → woodMid → goldDark → goldMid → goldBright
    [11, 16, 17, 18,  6], // 17 goldMid     woodMid → goldDark → goldMid → goldBright → flash
    [16, 17, 18,  6,  6], // 18 goldBright  goldDark → goldMid → goldBright → flash → flash
    [ 0,  1, 19, 20, 18], // 19 greenDark   ink → night → greenDark → greenMid → goldBright
    [10, 19, 20, 21, 18], // 20 greenMid    woodDark → greenDark → greenMid → greenLight → goldBright
    [10, 20, 21, 22, 18], // 21 greenLight  woodDark → greenMid → greenLight → greenBright → goldBright
    [20, 21, 22, 18,  6], // 22 greenBright greenMid → greenLight → greenBright → goldBright → flash
    [ 0,  1, 23, 25, 18], // 23 blueDark    ink → night → blueDark → blueMid → goldBright
    [10, 23, 24, 12, 18], // 24 slate       woodDark → blueDark → slate → tan → goldBright
    [10, 23, 25, 26, 18], // 25 blueMid     woodDark → blueDark → blueMid → blueLight → goldBright
    [10, 25, 26, 27, 18], // 26 blueLight   woodDark → blueMid → blueLight → blueBright → goldBright
    [25, 26, 27, 18,  6], // 27 blueBright  blueMid → blueLight → blueBright → goldBright → flash
    [ 0,  1, 28, 30, 18], // 28 violetDark  ink → night → violetDark → violetMid → goldBright
    [ 0,  7, 29, 31, 15], // 29 plum        ink → redDark → plum → pink → skinLight
    [ 7, 28, 30, 31, 18], // 30 violetMid   redDark → violetDark → violetMid → pink → goldBright
    [ 7, 30, 31, 15, 18], // 31 pink        redDark → violetMid → pink → skinLight → goldBright
  ],
  cool: [
    [ 0,  0,  0,  0,  0], //  0 ink         ink → ink → ink → ink → ink
    [ 0,  0,  1,  4, 27], //  1 night       ink → ink → night → stoneLight → blueBright
    [ 0,  1,  2,  4, 27], //  2 stoneDark   ink → night → stoneDark → stoneLight → blueBright
    [ 1,  2,  3,  4, 27], //  3 stoneMid    night → stoneDark → stoneMid → stoneLight → blueBright
    [ 2,  3,  4,  4, 27], //  4 stoneLight  stoneDark → stoneMid → stoneLight → stoneLight → blueBright
    [ 3,  4,  5,  6,  6], //  5 hanji       stoneMid → stoneLight → hanji → flash → flash
    [ 4,  5,  6,  6,  6], //  6 flash       stoneLight → hanji → flash → flash → flash
    [ 0, 28,  7,  8, 31], //  7 redDark     ink → violetDark → redDark → redMid → pink
    [28,  7,  8,  9, 31], //  8 redMid      violetDark → redDark → redMid → redBright → pink
    [29,  8,  9, 31,  6], //  9 redBright   plum → redMid → redBright → pink → flash
    [ 0,  1, 10,  3,  4], // 10 woodDark    ink → night → woodDark → stoneMid → stoneLight
    [ 1, 10, 11, 12,  4], // 11 woodMid     night → woodDark → woodMid → tan → stoneLight
    [ 1, 11, 12, 12,  4], // 12 tan         night → woodMid → tan → tan → stoneLight
    [10, 11, 13, 14, 27], // 13 skinShadow  woodDark → woodMid → skinShadow → skin → blueBright
    [11, 13, 14, 15,  6], // 14 skin        woodMid → skinShadow → skin → skinLight → flash
    [13, 14, 15,  6,  6], // 15 skinLight   skinShadow → skin → skinLight → flash → flash
    [11, 11, 16, 17,  6], // 16 goldDark    woodMid → woodMid → goldDark → goldMid → flash
    [11, 16, 17, 18,  6], // 17 goldMid     woodMid → goldDark → goldMid → goldBright → flash
    [11, 17, 18,  6,  6], // 18 goldBright  woodMid → goldMid → goldBright → flash → flash
    [ 0,  1, 19, 20, 21], // 19 greenDark   ink → night → greenDark → greenMid → greenLight
    [ 1, 19, 20, 21, 22], // 20 greenMid    night → greenDark → greenMid → greenLight → greenBright
    [19, 20, 21, 22,  6], // 21 greenLight  greenDark → greenMid → greenLight → greenBright → flash
    [20, 21, 22,  6,  6], // 22 greenBright greenMid → greenLight → greenBright → flash → flash
    [ 0,  1, 23, 25, 26], // 23 blueDark    ink → night → blueDark → blueMid → blueLight
    [ 1, 23, 24,  4,  5], // 24 slate       night → blueDark → slate → stoneLight → hanji
    [ 1, 23, 25, 26, 27], // 25 blueMid     night → blueDark → blueMid → blueLight → blueBright
    [23, 25, 26, 27,  6], // 26 blueLight   blueDark → blueMid → blueLight → blueBright → flash
    [25, 26, 27,  6,  6], // 27 blueBright  blueMid → blueLight → blueBright → flash → flash
    [ 0,  1, 28, 30, 31], // 28 violetDark  ink → night → violetDark → violetMid → pink
    [28,  7, 29, 31, 27], // 29 plum        violetDark → redDark → plum → pink → blueBright
    [ 1, 28, 30, 31, 15], // 30 violetMid   night → violetDark → violetMid → pink → skinLight
    [28, 30, 31, 15,  6], // 31 pink        violetDark → violetMid → pink → skinLight → flash
  ],
};

// 평탄화된 Uint32 LUT (인덱스 * 5 + 레벨 -> 즉시 ABGR Uint32 픽셀값 조회, 0-GC 고속 셰이더용)
const RAMP_U32_NEUTRAL = new Uint32Array(PAL_N * 5);
const RAMP_U32_WARM = new Uint32Array(PAL_N * 5);
const RAMP_U32_COOL = new Uint32Array(PAL_N * 5);

for (let i = 0; i < PAL_N; i++) {
  for (let lv = 0; lv < 5; lv++) {
    RAMP_U32_NEUTRAL[i * 5 + lv] = PAL_U32[PAL_RAMP.neutral[i][lv]];
    RAMP_U32_WARM[i * 5 + lv] = PAL_U32[PAL_RAMP.warm[i][lv]];
    RAMP_U32_COOL[i * 5 + lv] = PAL_U32[PAL_RAMP.cool[i][lv]];
  }
}

// =====================================================================
// 3. AUTOMATIC 2D NORMAL MAP BAKER (BEVEL DISTANCE + LUMINANCE -> 3D NORMAL)
// =====================================================================
const _bakedCache = new Map();
let _extractCanvas = null;
let _extractCtx = null;

function getExtractCtx(w, h) {
  if (!_extractCanvas) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    _extractCanvas = document.createElement('canvas');
    _extractCtx = _extractCanvas.getContext ? _extractCanvas.getContext('2d', { willReadFrequently: true }) : null;
  }
  if (!_extractCanvas || !_extractCtx) return null;
  if (_extractCanvas.width !== w) _extractCanvas.width = w;
  if (_extractCanvas.height !== h) _extractCanvas.height = h;
  _extractCtx.imageSmoothingEnabled = false;
  return _extractCtx;
}

function computeNormalsFromIndices(indices, w, h) {
  const n = w * h;
  const dist = new Uint8Array(n);
  const maxBevel = 5;

  // 1패스: 좌상 -> 우하 거리장 (투명 또는 외곽선 #0f0c1d에서 거리 0)
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const p = row + x;
      const idx = indices[p];
      if (idx === TRANSPARENT || idx === OUTLINE_IDX) {
        dist[p] = 0;
        continue;
      }
      const up = y > 0 ? dist[p - w] : 0;
      const left = x > 0 ? dist[p - 1] : 0;
      const d = Math.min(up, left) + 1;
      dist[p] = d > maxBevel ? maxBevel : d;
    }
  }
  // 2패스: 우하 -> 좌상 거리장 보정
  for (let y = h - 1; y >= 0; y--) {
    const row = y * w;
    for (let x = w - 1; x >= 0; x--) {
      const p = row + x;
      if (dist[p] === 0) continue;
      const down = y < h - 1 ? dist[p + w] : 0;
      const right = x < w - 1 ? dist[p + 1] : 0;
      const d = Math.min(down, right) + 1;
      if (d < dist[p]) dist[p] = d;
    }
  }

  // 높이 맵 = 외곽 베벨 거리(72%) + PAL 픽셀 명도(28%)
  const height = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    const idx = indices[p];
    if (idx === TRANSPARENT) {
      height[p] = 0;
    } else if (idx === OUTLINE_IDX) {
      height[p] = 0.08;
    } else {
      height[p] = (dist[p] / maxBevel) * 0.72 + PAL_LUMA[idx] * 0.28;
    }
  }

  // 3x3 소벨 경사로 3D 단위 법선 벡터 (nx, ny, nz) 베이킹
  const normals = new Float32Array(n * 3);
  const strength = 2.6;
  for (let y = 0; y < h; y++) {
    const ym1 = y > 0 ? y - 1 : 0;
    const yp1 = y < h - 1 ? y + 1 : h - 1;
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const o = p * 3;
      const idx = indices[p];
      if (idx === TRANSPARENT || idx === OUTLINE_IDX) {
        normals[o] = 0;
        normals[o + 1] = 0;
        normals[o + 2] = 1;
        continue;
      }
      const xm1 = x > 0 ? x - 1 : 0;
      const xp1 = x < w - 1 ? x + 1 : w - 1;

      const tl = height[ym1 * w + xm1];
      const tc = height[ym1 * w + x];
      const tr = height[ym1 * w + xp1];
      const ml = height[y * w + xm1];
      const mr = height[y * w + xp1];
      const bl = height[yp1 * w + xm1];
      const bc = height[yp1 * w + x];
      const br = height[yp1 * w + xp1];

      const gx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const gy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
      const nx = -gx * strength;
      const ny = -gy * strength;
      const nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      normals[o] = nx * invLen;
      normals[o + 1] = ny * invLen;
      normals[o + 2] = nz * invLen;
    }
  }
  return normals;
}

/**
 * PAL 인덱스 그리드 또는 오프스크린 ImageData로부터 노말 맵을 1회 베이킹해 캐싱.
 * @param {string} key 캐시 키
 * @param {{ width: number, height: number, indices?: Uint8Array, data?: Uint8ClampedArray }} source
 */
function bakeLitSprite(key, source) {
  if (key && _bakedCache.has(key)) return _bakedCache.get(key);
  const w = Math.max(1, Math.round(source.width || source.w || 1));
  const h = Math.max(1, Math.round(source.height || source.h || 1));
  let indices;

  if (source.indices instanceof Uint8Array && source.indices.length === w * h) {
    indices = source.indices;
  } else if (source.data && source.data.length >= w * h * 4) {
    indices = new Uint8Array(w * h);
    const d = source.data;
    for (let p = 0; p < w * h; p++) {
      const a = d[p * 4 + 3];
      indices[p] = a < 128 ? TRANSPARENT : nearestPalIndex(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]);
    }
  } else {
    indices = new Uint8Array(w * h);
    indices.fill(TRANSPARENT);
  }

  const normals = computeNormalsFromIndices(indices, w, h);
  const baked = { key: key || '', w, h, indices, normals };
  if (key) _bakedCache.set(key, baked);
  return baked;
}

/**
 * 프로시저럴 픽셀 그리드를 1회 베이킹해 캐싱 (브라우저·Node.js 공용, 0 런타임 재계산).
 */
function bakeProceduralSprite(key, w, h, painter) {
  if (_bakedCache.has(key)) return _bakedCache.get(key);
  const iw = Math.max(1, Math.round(w));
  const ih = Math.max(1, Math.round(h));
  const indices = new Uint8Array(iw * ih);
  indices.fill(TRANSPARENT);

  const pxRect = (x, y, rw, rh, color) => {
    const idx = palIndexOf(color);
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(iw, Math.round(x + rw));
    const y1 = Math.min(ih, Math.round(y + rh));
    for (let py = y0; py < y1; py++) {
      const row = py * iw;
      for (let px = x0; px < x1; px++) indices[row + px] = idx;
    }
  };
  painter(pxRect);
  return bakeLitSprite(key, { width: iw, height: ih, indices });
}

/**
 * 로드된 스프라이트 시트(HTMLImageElement)의 특정 프레임을 1회 노말 베이킹해 캐싱.
 */
function bakeSheetFrame(cacheKey, img, sx, sy, sw, sh) {
  if (_bakedCache.has(cacheKey)) return _bakedCache.get(cacheKey);
  const ectx = getExtractCtx(sw, sh);
  if (!ectx || typeof ectx.drawImage !== 'function' || typeof ectx.getImageData !== 'function') {
    return null;
  }
  try {
    ectx.clearRect(0, 0, sw, sh);
    ectx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    const imgData = ectx.getImageData(0, 0, sw, sh);
    return bakeLitSprite(cacheKey, imgData);
  } catch (e) {
    return null;
  }
}

// =====================================================================
// 4. ZERO-GC DYNAMIC LIGHT MANAGER & REUSABLE PIXEL SHADER BUFFERS
// =====================================================================
const MAX_LIGHTS = 24;
const MAX_FLASHES = 12;

const TINT_NEUTRAL = 0;
const TINT_WARM = 1;
const TINT_COOL = 2;

function parseTint(tint) {
  if (tint === TINT_WARM || tint === 'warm') return TINT_WARM;
  if (tint === TINT_COOL || tint === 'cool') return TINT_COOL;
  return TINT_NEUTRAL;
}

const _lightPool = Array.from({ length: MAX_LIGHTS }, () => ({
  x: 0, y: 0, z: 44, radius: 120, r2: 14400, invR: 1 / 120, intensity: 1, tint: TINT_WARM,
}));
const _flashPool = Array.from({ length: MAX_FLASHES }, () => ({
  active: false, x: 0, y: 0, z: 42, radius: 100, intensity: 1.5, tint: TINT_COOL,
  timer: 0, maxTimer: 0.08, worldSpace: true,
}));
const _culledIdx = new Int32Array(MAX_LIGHTS);
const _scratchBuffers = new Map();

function getScratchBuffer(w, h) {
  const key = (w << 12) | h;
  let buf = _scratchBuffers.get(key);
  if (buf) return buf;

  let canvas = null;
  let bctx = null;
  let imgData = null;
  let u32 = null;

  if (typeof document !== 'undefined' && document.createElement) {
    canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    bctx = canvas.getContext ? canvas.getContext('2d') : null;
    if (bctx && typeof bctx.createImageData === 'function') {
      bctx.imageSmoothingEnabled = false;
      imgData = bctx.createImageData(w, h);
      u32 = new Uint32Array(imgData.data.buffer);
    }
  }
  if (!u32) {
    u32 = new Uint32Array(w * h);
  }
  buf = { w, h, canvas, ctx: bctx, imgData, u32 };
  _scratchBuffers.set(key, buf);
  return buf;
}

const Lighting = {
  enabled: true,
  storageKey: 'step_breaker_v91_light',
  // 기본 환경광을 살짝 어둡게(단계 1~2) 잡아 횃불·폭탄·번개·타격 광원 대비를 확 살림
  ambient: 0.28,
  dirX: -0.42,
  dirY: -0.62,
  dirZ: 0.66,
  dirIntensity: 0.42,
  rangeScale: 1,
  activeCount: 0,
  lastShadedPixels: 0,

  loadPref() {
    try {
      const saved = localStorage.getItem(this.storageKey);
      if (saved === '0' || saved === 'false') this.enabled = false;
      else if (saved === '1' || saved === 'true') this.enabled = true;
    } catch (e) {}
    return this.enabled;
  },

  setEnabled(flag) {
    this.enabled = !!flag;
    try { localStorage.setItem(this.storageKey, this.enabled ? '1' : '0'); } catch (e) {}
    return this.enabled;
  },

  beginFrame(rangeScale = 1) {
    this.activeCount = 0;
    this.lastShadedPixels = 0;
    this.rangeScale = Math.max(0.25, Number(rangeScale) || 1);
  },

  clearFlashes() {
    for (let i = 0; i < MAX_FLASHES; i++) _flashPool[i].active = false;
  },

  addLight(x, y, radius, intensity, tint = 'warm', z = 44) {
    if (this.activeCount >= MAX_LIGHTS || radius <= 1 || intensity <= 0) return;
    const sc = this.rangeScale;
    const effR = radius * sc;
    const effZ = z * sc;
    const L = _lightPool[this.activeCount++];
    L.x = x;
    L.y = y;
    L.z = effZ;
    L.radius = effR;
    L.r2 = effR * effR;
    L.invR = 1 / effR;
    L.intensity = intensity;
    L.tint = parseTint(tint);
  },

  addFlash(x, y, radius = 104, intensity = 1.7, tint = 'cool', duration = 0.08, worldSpace = true) {
    let slot = _flashPool[0];
    let minRem = Infinity;
    for (let i = 0; i < MAX_FLASHES; i++) {
      if (!_flashPool[i].active) { slot = _flashPool[i]; break; }
      if (_flashPool[i].timer < minRem) { minRem = _flashPool[i].timer; slot = _flashPool[i]; }
    }
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = 40;
    slot.radius = radius;
    slot.intensity = intensity;
    slot.tint = parseTint(tint);
    slot.timer = duration;
    slot.maxTimer = Math.max(0.01, duration);
    slot.worldSpace = !!worldSpace;
  },

  update(dt) {
    for (let i = 0; i < MAX_FLASHES; i++) {
      const fl = _flashPool[i];
      if (!fl.active) continue;
      fl.timer -= dt;
      if (fl.timer <= 0) fl.active = false;
    }
  },

  applyFlashes(ox, oy, worldSpace = true) {
    for (let i = 0; i < MAX_FLASHES; i++) {
      const fl = _flashPool[i];
      if (!fl.active || fl.worldSpace !== worldSpace) continue;
      const fade = fl.timer / fl.maxTimer;
      const boost = fade > 0.45 ? 1.0 : 0.6;
      this.addLight(ox + fl.x, oy + fl.y, fl.radius, fl.intensity * boost, fl.tint, fl.z);
    }
  },

  getActiveLights() {
    return _lightPool.slice(0, this.activeCount);
  },
};

/**
 * 실시간 2D 노말 맵 픽셀 셰이더 렌더링 (Zero-GC Uint32Array + PAL 32색 5단계 램프).
 * @param {object} baked bakeLitSprite / bakeProceduralSprite / bakeSheetFrame 결과
 * @param {number} cx 캔버스 기준 중앙 X (정수 반올림)
 * @param {number} bottomY 캔버스 기준 발바닥 하단 Y (정수 반올림)
 * @param {object} opts { scale, w, h, flipX, flipY, whiteFlash, ambient }
 */
function drawLitSprite(baked, cx, bottomY, opts = {}) {
  if (!baked || !baked.indices || !baked.normals) return false;
  const bw = baked.w;
  const bh = baked.h;
  const scale = Math.max(0.25, Number(opts.scale) || 1);
  const dw = Math.max(1, Math.round(opts.w || bw * scale));
  const dh = Math.max(1, Math.round(opts.h || bh * scale));
  const dx = Math.round(cx - dw / 2);
  const dy = Math.round(bottomY - dh);
  const flipX = !!opts.flipX;
  const flipY = !!opts.flipY;
  const whiteFlash = !!opts.whiteFlash;

  const buf = getScratchBuffer(bw, bh);
  const u32 = buf.u32;
  const indices = baked.indices;
  const normals = baked.normals;
  const whiteU32 = PAL_U32[PAL_KEYS.indexOf('flash')];
  const outlineU32 = PAL_U32[OUTLINE_IDX];

  if (!Lighting.enabled || whiteFlash) {
    for (let y = 0; y < bh; y++) {
      const sy = flipY ? bh - 1 - y : y;
      const srcRow = sy * bw;
      const dstRow = y * bw;
      for (let x = 0; x < bw; x++) {
        const sx = flipX ? bw - 1 - x : x;
        const idx = indices[srcRow + sx];
        if (idx === TRANSPARENT) u32[dstRow + x] = 0;
        else u32[dstRow + x] = whiteFlash ? whiteU32 : PAL_U32[idx];
      }
    }
  } else {
    // 스프라이트 영역과 겹치는 활성 점광원만 사전 컬링 (0-GC)
    let culledCount = 0;
    const xMin = dx, xMax = dx + dw;
    const yMin = dy, yMax = dy + dh;
    const totalLights = Lighting.activeCount;
    for (let i = 0; i < totalLights; i++) {
      const L = _lightPool[i];
      const r = L.radius;
      if (L.x + r < xMin || L.x - r > xMax || L.y + r < yMin || L.y - r > yMax) continue;
      _culledIdx[culledCount++] = i;
    }

    const amb = opts.ambient !== undefined ? opts.ambient : Lighting.ambient;
    const dirX = Lighting.dirX;
    const dirY = Lighting.dirY;
    const dirZ = Lighting.dirZ;
    const dirInt = Lighting.dirIntensity;
    const stepX = dw / bw;
    const stepY = dh / bh;
    const nxSign = flipX ? -1 : 1;
    const nySign = flipY ? -1 : 1;

    // 2x2 블록 단위 셰이딩 (시트 res 2~4라 논리 픽셀 손실 없음, 연산 1/4)
    for (let y = 0; y < bh; y += 2) {
      const sy = flipY ? bh - 1 - y : y;
      const srcRow = sy * bw;
      const dstRow = y * bw;
      const wy = dy + (y + 0.5) * stepY;

      for (let x = 0; x < bw; x += 2) {
        const sx = flipX ? bw - 1 - x : x;
        const srcP = srcRow + sx;
        const idx = indices[srcP];

        if (idx === TRANSPARENT) {
          u32[dstRow + x] = 0;
          if (x + 1 < bw) u32[dstRow + x + 1] = 0;
          if (y + 1 < bh) { u32[dstRow + bw + x] = 0; if (x + 1 < bw) u32[dstRow + bw + x + 1] = 0; }
          continue;
        }
        // 외곽선(#0f0c1d)은 라이팅에서 제외해 실루엣 선명도 유지
        if (idx === OUTLINE_IDX) {
          u32[dstRow + x] = outlineU32;
          if (x + 1 < bw) u32[dstRow + x + 1] = outlineU32;
          if (y + 1 < bh) { u32[dstRow + bw + x] = outlineU32; if (x + 1 < bw) u32[dstRow + bw + x + 1] = outlineU32; }
          continue;
        }

        const nOff = srcP * 3;
        const nx = normals[nOff] * nxSign;
        const ny = normals[nOff + 1] * nySign;
        const nz = normals[nOff + 2];

        // 기본 방향광 + 환경광
        let ndotlDir = nx * dirX + ny * dirY + nz * dirZ;
        if (ndotlDir < 0) ndotlDir = 0;
        let lightSum = amb + ndotlDir * dirInt;
        let warmSum = 0;
        let coolSum = 0;

        if (culledCount > 0) {
          const wx = dx + (x + 0.5) * stepX;
          for (let li = 0; li < culledCount; li++) {
            const L = _lightPool[_culledIdx[li]];
            const lx = L.x - wx;
            const ly = L.y - wy;
            const dist2 = lx * lx + ly * ly;
            if (dist2 >= L.r2) continue;
            const lz = L.z;
            const invLen = 1 / Math.sqrt(dist2 + lz * lz);
            const dot = (nx * lx + ny * ly + nz * lz) * invLen;
            if (dot <= 0) continue;
            const dist = Math.sqrt(dist2);
            const att = 1 - dist * L.invR;
            const contrib = dot * att * L.intensity;
            lightSum += contrib;
            if (L.tint === TINT_WARM) warmSum += contrib;
            else if (L.tint === TINT_COOL) coolSum += contrib;
          }
        }

        // 5단계 양자화 (0: 최암, 1: 어두운 환경, 2: 기본, 3: 밝음, 4: 최명 하이라이트)
        let level;
        if (lightSum < 0.24) level = 0;
        else if (lightSum < 0.50) level = 1;
        else if (lightSum < 0.80) level = 2;
        else if (lightSum < 1.18) level = 3;
        else level = 4;

        let rampU32;
        if (warmSum > 0.16 && warmSum >= coolSum) rampU32 = RAMP_U32_WARM;
        else if (coolSum > 0.16) rampU32 = RAMP_U32_COOL;
        else rampU32 = RAMP_U32_NEUTRAL;

        const shaded = rampU32[idx * 5 + level];
        u32[dstRow + x] = shaded;
        if (x + 1 < bw) u32[dstRow + x + 1] = shaded;
        if (y + 1 < bh) { u32[dstRow + bw + x] = shaded; if (x + 1 < bw) u32[dstRow + bw + x + 1] = shaded; }
      }
    }
  }

  Lighting.lastShadedPixels += bw * bh;

  if (buf.ctx && buf.imgData && typeof ctx.drawImage === 'function') {
    buf.ctx.putImageData(buf.imgData, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(buf.canvas, 0, 0, bw, bh, dx, dy, dw, dh);
    return true;
  }
  return false;
}

export {
  Lighting,
  PAL_HEX,
  PAL_KEYS,
  PAL_RAMP,
  PAL_U32,
  TINT_COOL,
  TINT_NEUTRAL,
  TINT_WARM,
  TRANSPARENT,
  bakeLitSprite,
  bakeProceduralSprite,
  bakeSheetFrame,
  drawLitSprite,
  nearestPalIndex,
  palIndexOf,
};
