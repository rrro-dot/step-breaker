// game.js — 공유 런 상태(S), 계단 생성, 전투, 상점, 고정 스텝 업데이트, 입력, 메인 루프 (엔트리)
import { H, MIN_H, MOBILE_W_MAX, PAL, VIEW, W, canvas, ctx, detectViewportMode, rect, resetRenderTransform, resizeLogicalCanvas } from './palette.js';
import {
  BOSS_APPROACH_STEPS,
  BOSS_INTERVAL,
  BREAK_CFG,
  CRACKED_STAIR_CHANCE,
  CRACKED_STAIR_DURATION,
  CRACKED_STAIR_MIN_FLOOR,
  CRUMBLE_LIMIT,
  DYING_CFG,
  FEVER_DURATION,
  FEVER_MISTAKE_PENALTY,
  FEVER_STAGGER_DURATION,
  FIXED_DT,
  FORK_INTERVAL,
  FORK_OFFSET,
  HAPTIC_CFG,
  LIGHTNING_CFG,
  NORMAL_STAIR_HIT,
  PATTERN_CHUNK_CFG,
  SHIELD_SAVE_CFG,
  SHOP_FIRST,
  SHOP_INTERVAL,
  SKILL_POOL,
  STAIR_H,
  STAIR_W,
  STEP_X,
  STEP_Y,
  VIEWPORT_CFG,
  balance,
  getBossTypeForFloor,
  getDrainPerSec,
  getGoldMult,
  getPatternChunkChance,
  getRecoveryPerStep,
  getWarpSteps,
  isBossApproachFloor,
  pickPatternChunk,
  minionY,
} from './balance.js';
import { SFX, ensureAudio, toggleMute } from './audio.js';
import { Lighting, bakeSheetFrame, drawLitSprite } from './lighting.js';
import { BulletImpactFX, LightningDashFX, ParryFX, PixelFX, drawBackground, drawBannerAndBorder, drawRaymanHero, drawStair, drawStairEnemies } from './pixelfx.js';
import { boss, drawWaitingMiniBoss, exitBossToStairs, getBossLayout, handleBossInput, renderBossArena, shouldShowWaitingMiniBoss, startBossStage, updateBossFight } from './boss.js';
import { computeCardUILayout, hitTestCardUI, renderCardUI, syncCardUILayout, updateCardUI } from './cards.js';

// ---------------------------------------------------------------------
// 공유 런 상태(S) — 여러 모듈이 읽고 쓰는 런 상태. 아래 6. GAME STATE에서 원래 순서대로 초기화됨
// ---------------------------------------------------------------------
export const S = {};

const workspaceEl = document.getElementById('workspace');
const cabinetEl = document.getElementById('cabinet');
const viewportWrap = document.getElementById('viewportWrap');
const controlsRow = document.getElementById('controlsRow');
const topBar = document.getElementById('topBar');
const btnDevMenu = document.getElementById('btnDevMenu');
const safeAreaProbe = document.getElementById('safeAreaProbe');
const startOverlay = document.getElementById('startOverlay');
const shopOverlay = document.getElementById('shopOverlay');
const gameOverOverlay = document.getElementById('gameOverOverlay');
const balancePanel = document.getElementById('balancePanel');

const btnStart = document.getElementById('btnStart');
const btnRestart = document.getElementById('btnRestart');
const btnLeft = document.getElementById('btnLeft');
const btnRight = document.getElementById('btnRight');
const btnLightning = document.getElementById('btnLightning');
const lightningFill = document.getElementById('lightningFill');
const lightningLabel = document.getElementById('lightningLabel');
const btnShopRefill = document.getElementById('btnShopRefill');
const btnGrayscale = document.getElementById('btnGrayscale');
const btnMute = document.getElementById('btnMute');
const btnVib = document.getElementById('btnVib');
const btnLight = document.getElementById('btnLight');
const btnTogglePanel = document.getElementById('btnTogglePanel');
const btnTestBoss0 = document.getElementById('btnTestBoss0');
const btnTestBoss1 = document.getElementById('btnTestBoss1');
const btnTestBoss2 = document.getElementById('btnTestBoss2');
const btnTestBoss3 = document.getElementById('btnTestBoss3');
const btnTestForkCard = document.getElementById('btnTestForkCard');
const btnTestBossShop = document.getElementById('btnTestBossShop');
const traitCards = Array.from(document.querySelectorAll('.trait-card'));

// =====================================================================
// 5B. RUNTIME PAL 32-COLOR SPRITE LOADER (SAFE PROCEDURAL FALLBACK)
// =====================================================================
const Sprites = {
  manifestUrl: './assets/sprites/manifest.json',
  loading: false,
  ready: false,
  sheets: {},

  registerSheet(key, img, meta = {}) {
    if (!key || !img) return;
    const cols = Math.max(1, Math.round(meta.cols || 1));
    const rows = Math.max(1, Math.round(meta.rows || 1));
    const frameW = Math.max(1, Math.round(meta.frameW || (img.width ? img.width / cols : 32)));
    const frameH = Math.max(1, Math.round(meta.frameH || (img.height ? img.height / rows : 32)));
    const res = Math.max(1, Number(meta.res) || 1);
    this.sheets[key] = { img, cols, rows, frameW, frameH, res, loaded: true };
  },

  clear() {
    this.sheets = {};
    this.ready = false;
  },
};

function initSprites() {
  if (Sprites.loading) return Promise.resolve(Sprites.sheets);
  if (typeof fetch !== 'function' || typeof Image === 'undefined') {
    Sprites.ready = true;
    return Promise.resolve(Sprites.sheets);
  }
  Sprites.loading = true;
  return fetch(Sprites.manifestUrl, { cache: 'no-cache' })
    .then((res) => (res && res.ok ? res.json() : null))
    .then((manifest) => {
      const sheetDefs = (manifest && manifest.sheets) || {};
      const entries = Object.entries(sheetDefs);
      if (entries.length === 0) {
        Sprites.ready = true;
        Sprites.loading = false;
        return Sprites.sheets;
      }
      return Promise.all(entries.map(([key, meta]) => new Promise((resolve) => {
        if (!meta || !meta.src) { resolve(); return; }
        const img = new Image();
        const entry = {
          img,
          cols: Math.max(1, Math.round(meta.cols || 1)),
          rows: Math.max(1, Math.round(meta.rows || 1)),
          frameW: Math.max(1, Math.round(meta.frameW || 32)),
          frameH: Math.max(1, Math.round(meta.frameH || 32)),
          res: Math.max(1, Number(meta.res) || 1), // 시트 픽셀 ÷ 논리 픽셀 (고해상도 시트는 2 이상)
          loaded: false,
        };
        Sprites.sheets[key] = entry;
        img.onload = () => { entry.loaded = true; resolve(); };
        img.onerror = () => { entry.loaded = false; resolve(); };
        img.src = meta.src;
      }))).then(() => {
        Sprites.ready = true;
        Sprites.loading = false;
        return Sprites.sheets;
      });
    })
    .catch(() => {
      Sprites.ready = true;
      Sprites.loading = false;
      return Sprites.sheets;
    });
}

function drawSpriteFrame(sheetKey, frameIdx, cx, bottomY, opts = {}) {
  const entry = Sprites.sheets[sheetKey];
  if (!entry || !entry.loaded || !entry.img || typeof ctx.drawImage !== 'function') return false;
  const total = entry.cols * entry.rows;
  if (frameIdx < 0 || frameIdx >= total) return false;

  const fw = entry.frameW;
  const cropTop = Math.min(entry.frameH - 1, Math.max(0, Math.round(Number(opts.cropTop) || 0))); // 시트 px 단위 상단 잘라내기 (청사초롱 끈 제거 등)
  const fh = entry.frameH - cropTop;
  const sx = (frameIdx % entry.cols) * fw;
  const sy = Math.floor(frameIdx / entry.cols) * entry.frameH + cropTop;

  // 논리 크기 = 시트 픽셀 × scale ÷ res (res 2 시트는 720×1280 캔버스에 1:1 디바이스 픽셀로 찍힘)
  const scale = Math.max(0.25, Number(opts.scale) || 1);
  const res = entry.res || 1;
  const dw = Math.max(1, Math.round(opts.w || (fw * scale) / res));
  const dh = Math.max(1, Math.round(opts.h || (fh * scale) / res));

  // 실시간 2D 노말 맵 광원이 활성화된 경우 시트 프레임 1회 베이킹 후 drawLitSprite로 출력
  // 회전 출력 (격파 적 비행 등): 프레임 중심 기준 save/translate/rotate/restore만 사용 (setTransform 금지 규칙 준수)
  if (opts.angle) {
    ctx.imageSmoothingEnabled = false;
    ctx.save();
    ctx.translate(Math.round(cx), Math.round(bottomY - dh / 2));
    ctx.rotate(opts.angle);
    if (opts.flipX) ctx.scale(-1, 1);
    ctx.drawImage(entry.img, sx, sy, fw, fh, -Math.round(dw / 2), -Math.round(dh / 2), dw, dh);
    ctx.restore();
    return true;
  }

  if (opts.lit !== false && sheetKey !== 'tiles') {
    const cacheKey = `sheet_${sheetKey}_${frameIdx}_${fw}x${fh}`;
    const baked = bakeSheetFrame(cacheKey, entry.img, sx, sy, fw, fh);
    if (baked && drawLitSprite(baked, cx, bottomY, { ...opts, w: dw, h: dh })) return true;
  }

  const dx = Math.round(cx - dw / 2);
  const dy = Math.round(bottomY - dh);

  ctx.imageSmoothingEnabled = false;
  if (opts.flipX || opts.flipY) {
    ctx.save();
    ctx.translate(opts.flipX ? dx + dw : dx, opts.flipY ? dy + dh : dy);
    ctx.scale(opts.flipX ? -1 : 1, opts.flipY ? -1 : 1);
    ctx.drawImage(entry.img, sx, sy, fw, fh, 0, 0, dw, dh);
    ctx.restore();
  } else {
    ctx.drawImage(entry.img, sx, sy, fw, fh, dx, dy, dw, dh);
  }
  return true;
}

// =====================================================================
// 6. GAME STATE
// =====================================================================
function createEmptyDying() {
  return {
    kind: 'fall', phase: 'hang', reason: '', elapsed: 0, dir: 1,
    vx: 0, vy: 0, rot: 0, rotDir: 1, flashFrames: 0,
    bounced: false, bottomDustDone: false, shoeLost: false,
    landed: false, squashTimer: 0, wallBounces: 0, originY: 0,
  };
}

function createEmptyCardUI() {
  return {
    active: false,
    mode: 'shop',
    title: '',
    subtitle: '',
    cards: [],
    selectedIdx: 0,
    pickedIdx: -1,
    confirmTimer: 0,
    elapsed: 0,
    forkStairIdx: -1,
    refillRect: null,
  };
}

S.state = 'START';
// START | PLAYING | AUTO_MOVE | FORK_CHOICE | SHOP | BOSS_INTRO | BOSS_FIGHT | BOSS_OUTRO | DYING | GAMEOVER
S.cardUI = createEmptyCardUI();
S.selectedTrait = 'guardian';
S.bestFloor = 0;
try { S.bestFloor = parseInt(localStorage.getItem('step_breaker_v91_best') || '0', 10) || 0; } catch (e) {}
S.vibEnabled = true;
try {
  const savedVib = localStorage.getItem(HAPTIC_CFG.storageKey);
  if (savedVib === '0' || savedVib === 'false') S.vibEnabled = false;
} catch (e) {}

S.stairs = [];
S.stairChunk = null;
S.chunkCooldown = 0;
S.floor = 0;
S.combo = 0;
S.maxCombo = 0;
S.gold = 0;
S.kickKOs = 0;
S.bossKOs = 0;
S.timeGauge = 100;
S.feverGauge = 0;
S.feverTimer = 0;
S.feverStaggerTimer = 0;
S.lightningGauge = 0;
S.lightningReadyNotified = false;
S.lastBossCountdown = 0;
S.hasStartedClimbing = false;
S.targetFlagFloor = S.bestFloor > 0 ? S.bestFloor : 20;
S.flagPassed = false;
S.gameOverLockout = 0;
S.dying = createEmptyDying();
S.bulletImpacts = [];
S.breakCount = 0;
S.breakSets = 0;
S.nextBreakFloor = BREAK_CFG.firstFloor;
S.breakSpawnedIdx = 0;
S.breakCompleteFlash = 0;

S.builds = { lightning: 0, shieldUpgrade: 0, shockwave: 0, steelBoots: 0, vampKick: 0 };
S.shieldStacks = 0;
S.hadShield = false;
S.shieldBreakTimer = 0;
S.shieldBreakSlot = -1;
S.shieldShards = [];
S.shockwaveSteps = 0;
S.forkRiskFloors = 0;
S.forkSafeFloors = 0;
S.nextShopFloor = SHOP_FIRST;
S.nextBossFloor = BOSS_INTERVAL;
S.nextHourglassFloor = 22;
S.shopRefillUsed = false;
S.isBossShop = false;
S.currentShopOffers = [];

S.crumbleTimer = 0;
S.crackedTimer = 0;
S.landingInputGrace = 0;
S.landingTimerGrace = 0;
S.showNextArrowHighlight = false;
S.autoMove = { remaining: 0, interval: 0.055, timer: 0, stepIdx: 0 };
S.lightningFlashFrames = 0;
S.lightningBolt = { timer: 0, x: 0, y: 0, offsets: [] };
S.afterimages = [];
S.borderFlash = { color: PAL.cyanMid, timer: 0, max: 0.3 };
S.banner = { text: '', sub: '', bg: PAL.cyanMid, fg: PAL.void, timer: 0 };

S.player = { x: 0, y: 0, dir: 1, animState: 'IDLE', animTimer: 0, stepParity: 0, hitFlash: 0, lungeX: 0 };
S.cam = { x: 0, y: 0, shake: 0, punchX: 0, punchY: 0 };
S.hitStopTimer = 0;
S.tickCount = 0;

function vibrate(pattern) {
  if (!S.vibEnabled) return false;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
      return true;
    }
  } catch (e) {}
  return false;
}

function updateVibButtonUI() {
  if (!btnVib) return;
  btnVib.classList.toggle('active', S.vibEnabled);
  btnVib.setAttribute('aria-pressed', S.vibEnabled ? 'true' : 'false');
  btnVib.textContent = S.vibEnabled ? '📳 VIB: ON' : '📴 VIB: OFF';
}

function toggleVibration() {
  S.vibEnabled = !S.vibEnabled;
  try { localStorage.setItem(HAPTIC_CFG.storageKey, S.vibEnabled ? '1' : '0'); } catch (e) {}
  updateVibButtonUI();
  if (S.vibEnabled) vibrate(HAPTIC_CFG.light);
  return S.vibEnabled;
}

Lighting.loadPref();

function updateLightButtonUI() {
  if (!btnLight) return;
  btnLight.classList.toggle('active', Lighting.enabled);
  btnLight.setAttribute('aria-pressed', Lighting.enabled ? 'true' : 'false');
  btnLight.textContent = Lighting.enabled ? '💡 광원: ON' : '🌑 광원: OFF';
}

function toggleLighting() {
  Lighting.setEnabled(!Lighting.enabled);
  updateLightButtonUI();
  return Lighting.enabled;
}

// 80ms 동시 입력(◀+▶) 버퍼 (번개 게이지 100%일 때만 활성화해 오입력 실수 판정 차단)
let pendingDir = 0;
let pendingDirTimer = null;
let pendingDirTime = 0;
const heldDirs = { left: false, right: false };

function clearPendingDir() {
  if (pendingDirTimer !== null) {
    clearTimeout(pendingDirTimer);
    pendingDirTimer = null;
  }
  pendingDir = 0;
  pendingDirTime = 0;
}

// =====================================================================
// 7. HELPERS & STAIR GENERATION (PATTERN CHUNKS + BOSS APPROACH CARPET)
// =====================================================================
function showBanner(text, sub, bg, fg, dur = 1.2) {
  S.banner.text = text; S.banner.sub = sub || ''; S.banner.bg = bg; S.banner.fg = fg; S.banner.timer = dur;
}
function flashBorder(color, dur = 0.28) {
  S.borderFlash.color = color; S.borderFlash.timer = dur; S.borderFlash.max = dur;
}

function makeEnemy(kind, hp) {
  const melted = S.feverTimer > 0 && hp >= 2;
  return { kind, hp: melted ? 1 : hp, maxHp: hp, meltedByFever: melted, whiteFlash: 0, hurtTimer: 0, recoilX: 0 };
}

function getActiveStepY() {
  return VIEW.isPC ? VIEWPORT_CFG.pcStepY : (VIEWPORT_CFG.mobileStepY || STEP_Y);
}

function getWorldZoom() {
  if (VIEW.isPC) return VIEWPORT_CFG.pcZoom || 1.5;
  // 세로 모드가 폴드·세로 태블릿에서 폭 360→600으로 넓어지면 도사·계단이 상대적으로 작아지지 않게 줌도 완만히 키움 (√ 비례, 최대 1.4배)
  const widen = Math.min(1.4, Math.max(1, Math.sqrt(W / 360)));
  return (VIEWPORT_CFG.mobileZoom || 1.5) * widen;
}

function createStair(idx) {
  if (idx === 0) return { index: 0, x: 0, y: 0, dirFromPrev: 1, type: 'normal', crack: 0, enemy: null, hourglass: false, breakLetter: null, pattern: null };
  const prev = S.stairs[idx - 1];
  const stepY = getActiveStepY();

  // 갈림길 (패턴 청크 중단)
  if (idx % FORK_INTERVAL === FORK_OFFSET) {
    S.stairChunk = null;
    return {
      index: idx, x: prev.x - STEP_X, leftX: prev.x - STEP_X, rightX: prev.x + STEP_X,
      y: prev.y - stepY, dirFromPrev: -1, type: 'fork', chosen: null, crack: 0, enemy: null, hourglass: false, breakLetter: null, pattern: null,
    };
  }

  // 보스 5계단 전 특수 계단 (어두운 철제 프레임 + 붉은 카펫, 적·붕괴·알파벳 없음)
  if (isBossApproachFloor(idx)) {
    S.stairChunk = null;
    let dir = prev.dirFromPrev;
    if (Math.random() < 0.35) dir = -dir;
    if (prev.x > STEP_X * 3) dir = -1;
    if (prev.x < -STEP_X * 3) dir = 1;
    return {
      index: idx, x: prev.x + dir * STEP_X, y: prev.y - stepY, dirFromPrev: dir,
      type: 'boss_carpet', crack: 0, enemy: null, hourglass: false, breakLetter: null, pattern: null,
    };
  }

  const isShopFloor = idx >= SHOP_FIRST && (idx - SHOP_FIRST) % SHOP_INTERVAL === 0;
  if (isShopFloor) S.stairChunk = null;

  // 패턴 청크 생성기 (좌/우 직선 질주, 지그재그, 더블 스텝, 몬스터 러시)
  let patternKind = null;
  let dir = prev.dirFromPrev;
  let chunkForceEnemy = false;

  if (!isShopFloor && idx >= PATTERN_CHUNK_CFG.startFloor && prev.type !== 'fork') {
    if (!S.stairChunk) {
      if (S.chunkCooldown > 0) {
        S.chunkCooldown--;
      } else if (Math.random() < getPatternChunkChance(idx)) {
        const picked = pickPatternChunk(idx);
        const inwardDir = prev.x >= STEP_X ? -1 : (prev.x <= -STEP_X ? 1 : (Math.random() < 0.5 ? -1 : 1));
        S.stairChunk = { kind: picked.kind, total: picked.len, step: 0, dir: inwardDir };
      }
    }

    if (S.stairChunk) {
      const ch = S.stairChunk;
      patternKind = ch.kind;
      const k = ch.step;
      if (ch.kind === 'straight') {
        dir = ch.dir;
      } else if (ch.kind === 'zigzag') {
        dir = k % 2 === 0 ? ch.dir : -ch.dir;
      } else if (ch.kind === 'double') {
        dir = Math.floor(k / 2) % 2 === 0 ? ch.dir : -ch.dir;
      } else if (ch.kind === 'rush') {
        if (Math.random() < 0.38) dir = -dir;
        if (prev.x > STEP_X * 4) dir = -1;
        if (prev.x < -STEP_X * 4) dir = 1;
        chunkForceEnemy = true;
      }
      ch.step++;
      if (ch.step >= ch.total) {
        S.stairChunk = null;
        const span = PATTERN_CHUNK_CFG.maxCooldown - PATTERN_CHUNK_CFG.minCooldown + 1;
        S.chunkCooldown = PATTERN_CHUNK_CFG.minCooldown + Math.floor(Math.random() * span);
      }
    }
  }

  // 일반 랜덤 구간 방향 결정 및 좌우 경계 보정
  if (!patternKind) {
    if (Math.random() < (idx < 6 ? 0.34 : 0.46)) dir = -dir;
    if (prev.x > STEP_X * 4) dir = -1;
    if (prev.x < -STEP_X * 4) dir = 1;
  }

  let type = 'normal';
  if (isShopFloor) type = 'gold'; // 상점 층 황금 계단
  else if (!chunkForceEnemy && idx !== 4 && idx !== 7 && idx !== 11 && prev.type !== 'fork') {
    const r = Math.random();
    const crumbleP = S.forkSafeFloors > 0 ? 0 : (idx >= 16 ? 0.12 : 0);
    if (r < crumbleP) type = 'crumble';
    else if (r < crumbleP + 0.12) type = 'gold';
  }

  let enemy = null;
  if (idx === 4) enemy = makeEnemy('crate', 1);
  else if (idx === 7) enemy = makeEnemy('slime', 1);
  else if (idx === 11) enemy = makeEnemy('goblin', 2);
  else if (chunkForceEnemy) {
    // 몬스터 러시: 3~5계단 연속 적 배치 (초반 1-Hit 위주, 고층은 2-Hit 혼합)
    const heavyP = idx < PATTERN_CHUNK_CFG.highFloorHeavyThreshold
      ? (idx >= 14 ? 0.12 : 0)
      : Math.min(0.55, 0.30 + (idx - PATTERN_CHUNK_CFG.highFloorHeavyThreshold) * 0.0035);
    if (Math.random() < heavyP) enemy = makeEnemy('goblin', 2);
    else enemy = makeEnemy(Math.random() < 0.5 ? 'slime' : 'crate', 1);
  } else if (idx >= 14 && type === 'normal' && prev.type !== 'fork' && !prev.enemy) {
    const er = Math.random();
    if (er < 0.09) enemy = makeEnemy('goblin', 2);
    else if (er < 0.18) enemy = makeEnemy('slime', 1);
    else if (er < 0.25) enemy = makeEnemy('crate', 1);
  }

  const isBossWarnFloor = (idx % BOSS_INTERVAL) === (BOSS_INTERVAL - BOSS_APPROACH_STEPS);
  // 금 간 계단 (30F+ 일반 계단, 적·보스 예고 구간·직전 2연속 금 간 계단 제외)
  const prev2 = idx >= 2 ? S.stairs[idx - 2] : null;
  const twoConsecCracked = prev.type === 'cracked' && prev2 && prev2.type === 'cracked';
  if (
    idx >= CRACKED_STAIR_MIN_FLOOR &&
    type === 'normal' &&
    !enemy &&
    !isShopFloor &&
    !isBossWarnFloor &&
    prev.type !== 'fork' &&
    !twoConsecCracked &&
    S.forkSafeFloors <= 0 &&
    Math.random() < CRACKED_STAIR_CHANCE
  ) {
    type = 'cracked';
  }

  let hourglass = false;
  if (idx === 9 || idx === 12) hourglass = true;
  else if (idx >= S.nextHourglassFloor && !enemy && type !== 'fork') {
    hourglass = true;
    S.nextHourglassFloor = idx + 10 + Math.floor(Math.random() * 5);
  }

  // B-R-E-A-K 알파벳 스폰 (보스 5계단 전 경고 구간 및 보스전 중 제외)
  let breakLetter = null;
  const inBossState = S.state === 'BOSS_INTRO' || S.state === 'BOSS_FIGHT' || S.state === 'BOSS_OUTRO';
  if (!inBossState && !isBossWarnFloor && !isShopFloor && !enemy && !hourglass && idx >= S.nextBreakFloor) {
    breakLetter = BREAK_CFG.letters[S.breakSpawnedIdx];
    S.breakSpawnedIdx = (S.breakSpawnedIdx + 1) % BREAK_CFG.letters.length;
    const span = BREAK_CFG.maxInterval - BREAK_CFG.minInterval + 1;
    S.nextBreakFloor = idx + BREAK_CFG.minInterval + Math.floor(Math.random() * span);
  }

  return { index: idx, x: prev.x + dir * STEP_X, y: prev.y - stepY, dirFromPrev: dir, type, crack: 0, collapsed: false, enemy, hourglass, breakLetter, pattern: patternKind };
}

function ensureStairs() {
  while (S.stairs.length <= S.floor + 45) S.stairs.push(createStair(S.stairs.length));
}

function reanchorAfterFork(forkIdx, chosenX) {
  S.stairs[forkIdx].x = chosenX;
  for (let i = forkIdx + 1; i < S.stairs.length; i++) {
    const prev = S.stairs[i - 1], cur = S.stairs[i];
    if (cur.type === 'fork') {
      cur.leftX = prev.x - STEP_X; cur.rightX = prev.x + STEP_X; cur.x = cur.leftX;
    } else {
      let dir = cur.dirFromPrev;
      if (!cur.pattern) {
        if (prev.x > STEP_X * 4) dir = -1;
        if (prev.x < -STEP_X * 4) dir = 1;
      }
      cur.dirFromPrev = dir; cur.x = prev.x + dir * STEP_X;
    }
  }
}

// =====================================================================
// 8. START / RESTART GAME
// =====================================================================
function startGame() {
  ensureAudio();
  clearPendingDir();
  heldDirs.left = false; heldDirs.right = false;
  S.stairs = [];
  S.stairChunk = null; S.chunkCooldown = 0;
  S.floor = 0; S.combo = 0; S.maxCombo = 0; S.kickKOs = 0; S.bossKOs = 0;
  S.gold = S.selectedTrait === 'midas' ? 50 : 0;
  S.timeGauge = 100;
  S.feverGauge = S.selectedTrait === 'speed' ? 40 : 0;
  S.feverTimer = 0;
  S.feverStaggerTimer = 0;
  S.lightningGauge = 0;
  S.lightningReadyNotified = false;
  S.lastBossCountdown = 0;
  S.hasStartedClimbing = false;

  S.builds = { lightning: 0, shieldUpgrade: 0, shockwave: 0, steelBoots: 0, vampKick: 0 };
  S.shieldStacks = S.selectedTrait === 'guardian' ? 2 : 0;
  S.hadShield = S.shieldStacks > 0;
  S.shieldBreakTimer = 0; S.shieldBreakSlot = -1; S.shieldShards = [];
  S.shockwaveSteps = 0;
  S.forkRiskFloors = 0; S.forkSafeFloors = 0;
  S.nextShopFloor = SHOP_FIRST; S.nextBossFloor = BOSS_INTERVAL; S.nextHourglassFloor = 22;
  S.shopRefillUsed = false; S.isBossShop = false;

  S.targetFlagFloor = S.bestFloor > 0 ? S.bestFloor : 20;
  S.flagPassed = false;
  S.gameOverLockout = 0;
  S.dying = createEmptyDying();
  S.bulletImpacts = [];
  S.cardUI = createEmptyCardUI();
  S.breakCount = 0;
  S.breakSets = 0;
  S.nextBreakFloor = BREAK_CFG.firstFloor;
  S.breakSpawnedIdx = 0;
  S.breakCompleteFlash = 0;
  S.crumbleTimer = 0; S.crackedTimer = 0; S.landingInputGrace = 0; S.landingTimerGrace = 0; S.showNextArrowHighlight = false;
  boss.engagedGateFloor = 0;
  S.autoMove.remaining = 0; S.lightningFlashFrames = 0; S.lightningBolt = { timer: 0, x: 0, y: 0, offsets: [] }; S.afterimages = [];
  S.borderFlash.timer = 0; S.banner.timer = 0; S.hitStopTimer = 0;
  PixelFX.clear();
  Lighting.clearFlashes();

  ensureStairs();
  S.player = { x: S.stairs[0].x, y: S.stairs[0].y, dir: S.stairs[1].dirFromPrev, animState: 'IDLE', animTimer: 0, stepParity: 0, hitFlash: 0, lungeX: 0 };
  S.cam = { x: S.player.x, y: S.player.y, shake: 0, punchX: 0, punchY: 0 };
  requestInterpSnap(); // 재시작

  S.state = 'PLAYING';
  startOverlay.classList.add('hidden');
  shopOverlay.classList.add('hidden');
  gameOverOverlay.classList.add('hidden');
  updatePanel();
}

// =====================================================================
// 9. COMBAT (1-HIT NAKED vs 2-HIT ARMORED + 4 HIT REACTIONS)
// =====================================================================
function addLightningCharge(amount) {
  if (S.state === 'AUTO_MOVE' || S.lightningGauge >= LIGHTNING_CFG.chargeMax) return;
  const mult = 1 + S.builds.lightning * 0.25;
  const prev = S.lightningGauge;
  S.lightningGauge = Math.min(LIGHTNING_CFG.chargeMax, S.lightningGauge + amount * mult);
  if (prev < LIGHTNING_CFG.chargeMax && S.lightningGauge >= LIGHTNING_CFG.chargeMax) {
    S.lightningReadyNotified = true;
    SFX.lightningReady();
    flashBorder(PAL.goldHi, 0.22);
    PixelFX.text(S.player.x, S.player.y - 46, '⚡ READY!', PAL.goldHi, true);
  }
  updateLightningButtonUI();
}

function triggerManualLightningDash() {
  if (S.state !== 'PLAYING' || S.lightningGauge < LIGHTNING_CFG.chargeMax) return false;
  clearPendingDir();
  S.lightningGauge = 0;
  S.lightningReadyNotified = false;
  S.crumbleTimer = 0;
  S.crackedTimer = 0;
  S.feverStaggerTimer = 0;
  S.showNextArrowHighlight = false;
  S.state = 'AUTO_MOVE';
  requestInterpSnap(); // 번개 돌진 시작
  LightningDashFX.startDash(S.player.x, S.player.y, S.player.dir); // pixelfx thunderclap act
  S.autoMove.remaining = getWarpSteps();
  S.autoMove.timer = 0.02; S.autoMove.stepIdx = 0;
  S.hitStopTimer = LIGHTNING_CFG.startHitStop;
  S.lightningFlashFrames = LIGHTNING_CFG.startFlashFrames;
  S.lightningBolt = {
    timer: LIGHTNING_CFG.boltFrames,
    x: S.player.x,
    y: S.player.y - 14,
    offsets: [-18, 16, -14, 18, -10, 12, -6, 0],
  };
  S.cam.shake = 10;
  SFX.thunder();
  vibrate(HAPTIC_CFG.heavy);
  flashBorder(PAL.goldHi, 0.30);
  Lighting.addFlash(S.player.x, S.player.y - 18, 175, 2.0, 'cool', 0.08, true);
  PixelFX.burst(S.player.x, S.player.y - 16, 18, [PAL.white, PAL.goldHi, PAL.cyanMid], -2.2);
  PixelFX.ring(S.player.x, S.player.y - 16, 64, [PAL.white, PAL.goldHi]);
  PixelFX.text(S.player.x, S.player.y - 44, '⚡ THUNDER DASH!', PAL.goldHi, true);
  showBanner('⚡ THUNDER DASH!', `전방 ${S.autoMove.remaining}칸 연쇄 번개 돌진!`, PAL.goldHi, PAL.void, 0.95);
  ensureStairs();
  updatePanel();
  return true;
}

function grantEnemyKORewards(kind, x, y, dx, wasHeavy) {
  S.kickKOs++;
  vibrate(wasHeavy ? HAPTIC_CFG.heavy : HAPTIC_CFG.light);
  const gGain = Math.round((wasHeavy ? 25 : 10) * getGoldMult());
  S.gold += gGain;
  let tBonus = wasHeavy ? 18 : 6;
  let fBonus = wasHeavy ? 16 : 8;
  if (S.builds.vampKick > 0) {
    tBonus += 14 + (S.builds.vampKick - 1) * 6;
    fBonus += 14 + (S.builds.vampKick - 1) * 6;
  }
  S.timeGauge = Math.min(100, S.timeGauge + tBonus);
  if (S.feverTimer <= 0) S.feverGauge = Math.min(100, S.feverGauge + fBonus);
  addLightningCharge(wasHeavy ? LIGHTNING_CFG.chargePerHeavyKill : LIGHTNING_CFG.chargePerKill);

  PixelFX.flyEnemy(x, y, dx, kind);
  if (S.state === 'AUTO_MOVE') LightningDashFX.strike(x, y); // 대시 관통 낙뢰
  PixelFX.burst(x, y - minionY(14), 14, [PAL.white, PAL.goldHi, PAL.flameMid], -2.2);
  PixelFX.text(x, y - minionY(36), wasHeavy ? `⏳ +${tBonus}% TIME!` : `+${gGain}G`, wasHeavy ? PAL.cyanMid : PAL.goldHi, wasHeavy);
}

function performRaymanAttack(targetStair, dx) {
  const e = targetStair.enemy;
  S.player.dir = dx;
  S.hitStopTimer = 0.07;
  S.cam.punchX = dx * 4; S.cam.punchY = -2; S.cam.shake = 5;
  S.player.lungeX = dx * 9;

  // 비피버 일반 타격: 공격력 스킬과 무관하게 항상 1HIT씩만 정상 차감 (1타 격파는 피버 한정)
  e.hp -= NORMAL_STAIR_HIT;
  if (e.hp > 0) {
    e.whiteFlash = 4; e.hurtTimer = 14; e.recoilX = dx * 6;
    S.player.animState = 'PUNCH'; S.player.animTimer = 8;
    SFX.clang();
    vibrate(HAPTIC_CFG.light);
    PixelFX.crescentSlash(S.player.x + dx * 12, S.player.y - 18, dx, false);
    PixelFX.impact(targetStair.x, targetStair.y - minionY(14));
    ParryFX.spawnWorld(targetStair.x, targetStair.y - minionY(14), dx);
    PixelFX.shieldBreakDebris(targetStair.x, targetStair.y, dx);
    Lighting.addFlash(targetStair.x, targetStair.y - minionY(16), 140, 2.0, 'cool', 0.08, true);
    PixelFX.text(targetStair.x, targetStair.y - minionY(38), 'CLANG!', PAL.white, true);
    return;
  }

  // 1-Hit or Broken Armor KO -> High Kick (or alternating)
  const wasHeavy = e.maxHp >= 2;
  const kind = e.kind;
  const useKick = wasHeavy || (S.kickKOs % 2 === 1);
  S.player.animState = useKick ? 'KICK' : 'PUNCH';
  S.player.animTimer = 8;

  targetStair.enemy = null;
  SFX[wasHeavy ? 'ko' : 'hit']();
  PixelFX.crescentSlash(S.player.x + dx * 12, S.player.y - 16, dx, useKick);
  PixelFX.impact(targetStair.x, targetStair.y - minionY(12));
  PixelFX.hitSpark(targetStair.x, targetStair.y - minionY(12), wasHeavy);
  BulletImpactFX.spawnWorld(targetStair.x, targetStair.y - minionY(12), dx, { cool: false });
  Lighting.addFlash(targetStair.x, targetStair.y - minionY(14), 125, 1.85, wasHeavy ? 'warm' : 'cool', 0.08, true);
  PixelFX.text(targetStair.x, targetStair.y - 34, wasHeavy ? 'KO!!' : (kind === 'crate' ? 'CRACK!' : 'POW!'), PAL.goldHi, true);
  grantEnemyKORewards(kind, targetStair.x, targetStair.y, dx, wasHeavy);

  // Steel Boots: 1-Hit 적(maxHp===1) 격파 시 즉시 등반 (2-Hit 적 타수는 유지)
  if (S.builds.steelBoots > 0 && !wasHeavy) {
    advanceOneStep(targetStair, false);
  }
  updatePanel();
}

// =====================================================================
// 10. CORE CLIMBING & FEVER MELT
// =====================================================================
function restoreUnreachedMeltedEnemies() {
  for (let i = S.floor + 1; i < S.stairs.length; i++) {
    const e = S.stairs[i].enemy;
    if (e && e.meltedByFever) {
      e.hp = e.maxHp;
      e.meltedByFever = false;
    }
  }
}

function spawnShieldShatter(cx, cy) {
  for (let i = 0; i < 10; i++) {
    const ang = (Math.PI * 2 * i) / 10 + (Math.random() - 0.5) * 0.35;
    const spd = 2.4 + Math.random() * 2.8;
    S.shieldShards.push({
      x: cx, y: cy,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 1.6,
      rot: i % 4, life: 28 + Math.floor(Math.random() * 10),
      col: i % 2 === 0 ? PAL.cyanMid : PAL.white,
    });
  }
  PixelFX.burst(cx, cy, 20, [PAL.white, PAL.cyanMid, PAL.stairTop], -2.0);
  PixelFX.ring(cx, cy, 68, [PAL.white, PAL.cyanMid]);
}

function notifyShieldBroken(cx, cy) {
  S.shieldBreakSlot = S.shieldStacks;
  S.shieldBreakTimer = SHIELD_SAVE_CFG.breakFxDur;
  vibrate(HAPTIC_CFG.impact);
  if (typeof cx === 'number' && typeof cy === 'number') spawnShieldShatter(cx, cy);
}

function activateFever() {
  S.feverGauge = 0;
  S.feverTimer = FEVER_DURATION;
  S.feverStaggerTimer = 0;
  S.timeGauge = Math.min(100, S.timeGauge + 10);
  S.cam.shake = 8;
  SFX.fever();
  let melted = 0;
  for (let i = S.floor + 1; i < S.stairs.length; i++) {
    const st = S.stairs[i];
    if (st.enemy && st.enemy.hp >= 2) {
      st.enemy.hp = 1; st.enemy.meltedByFever = true; st.enemy.whiteFlash = 5; melted++;
    }
  }
  PixelFX.ring(S.player.x, S.player.y - 14, 150, [PAL.flameMid, PAL.goldHi]);
  PixelFX.burst(S.player.x, S.player.y - 14, 22, [PAL.white, PAL.goldHi, PAL.flameMid, PAL.trapMid], -2.2);
  showBanner('🔥 FEVER!! +10% & TIME FREEZE', melted > 0 ? `전방 중갑 ${melted}마리 1-HIT 용해!` : '피버 중 모든 적 1타 돌파!', PAL.flameMid, PAL.white, 1.5);
}

function triggerShieldSave(fromCrumble) {
  S.shieldStacks--;
  notifyShieldBroken(S.player.x, S.player.y - 16);
  S.hitStopTimer = SHIELD_SAVE_CFG.hitStop;
  S.landingTimerGrace = SHIELD_SAVE_CFG.landingTimerGrace;
  S.showNextArrowHighlight = true;
  S.player.hitFlash = 10;
  S.cam.shake = SHIELD_SAVE_CFG.shake;
  SFX.shield();
  flashBorder(PAL.cyanMid, 0.38);
  PixelFX.text(S.player.x, S.player.y - 44, 'SHIELD SAVED!', PAL.cyanMid, true);
  let sub = fromCrumble ? '붕괴 계단 방어!' : '실수 1회 방어 · 다음 화살표 확인!';
  if (S.builds.shieldUpgrade > 0) {
    for (let i = S.floor + 1; i <= S.floor + 10; i++) {
      if (S.stairs[i] && S.stairs[i].type !== 'fork') S.stairs[i].type = 'gold';
    }
    sub = '✨ 전방 10칸 황금 계단화!';
  }
  showBanner('🛡️ SHIELD SAVED!', `남은 방패: ${S.shieldStacks} · ${sub}`, PAL.cyanMid, PAL.void, 1.35);
  updatePanel();
}

function handleStepInput(dx) {
  ensureAudio();
  if (S.state === 'START') { startGame(); return; }
  if (S.state === 'DYING') { trySkipDying(); return; }
  if (S.state === 'GAMEOVER') { if (S.gameOverLockout <= 0) startGame(); return; }
  if (S.state === 'BOSS_FIGHT') {
    const prevHits = boss.hitCount;
    handleBossInput(dx);
    if (boss.hitCount > prevHits) vibrate(HAPTIC_CFG.heavy);
    return;
  }
  if (S.state !== 'PLAYING') return;
  if (S.feverStaggerTimer > 0) return;

  S.hasStartedClimbing = true;
  ensureStairs();

  const curStair = S.stairs[S.floor];
  const nextStair = S.stairs[S.floor + 1];

  // Fork Stair (50·150·250F 갈림길 단청 선택 카드 UI 오픈)
  if (nextStair.type === 'fork') {
    if (curStair && curStair.type === 'crumble' && S.crumbleTimer > 0) {
      S.gold += Math.round(15 * getGoldMult());
    }
    S.crumbleTimer = 0; S.showNextArrowHighlight = false; S.landingInputGrace = 0; S.landingTimerGrace = 0;
    openForkChoice(nextStair, dx === -1 ? 0 : 1);
    return;
  }

  const neededDir = nextStair.dirFromPrev;

  // Wrong Direction
  if (dx !== neededDir) {
    if (S.feverTimer > 0) {
      // 피버 오입력: 즉사(DYING) 면제 + 전체 피버 게이지 28% 즉시 차감 + 0.10초 삐끗 경직 + MISS!
      S.feverTimer = Math.max(0, S.feverTimer - FEVER_DURATION * FEVER_MISTAKE_PENALTY);
      S.feverStaggerTimer = FEVER_STAGGER_DURATION;
      S.player.hitFlash = 6;
      S.player.lungeX = -dx * 4;
      S.cam.shake = 5;
      S.cam.punchX = -dx * 2;
      SFX.feverMistake();
      vibrate(HAPTIC_CFG.light);
      flashBorder(PAL.trapMid, 0.18);
      PixelFX.burst(S.player.x, S.player.y - 16, 6, [PAL.white, PAL.trapMid], -1.2);
      PixelFX.text(S.player.x, S.player.y - 42, 'MISS!', PAL.trapMid, true);
      if (S.feverTimer <= 0) {
        S.feverTimer = 0;
        S.feverGauge = 0;
        restoreUnreachedMeltedEnemies();
        PixelFX.text(S.player.x, S.player.y - 26, 'FEVER END!', PAL.white, false);
      } else {
        PixelFX.text(S.player.x, S.player.y - 26, '-28% FEVER', PAL.white, false);
      }
      updatePanel();
      return;
    }
    if (S.landingInputGrace > 0) {
      S.player.hitFlash = 6;
      flashBorder(PAL.goldMid, 0.22);
      showBanner('⚡ 착지 보정!', '착지 직후 실수 무시', PAL.goldMid, PAL.void, 0.85);
      return;
    }
    if (S.shieldStacks > 0) { triggerShieldSave(false); return; }
    S.player.dir = dx;
    triggerGameOver('잘못된 방향을 눌렀습니다!', 'fall', dx);
    return;
  }

  // Correct Direction -> Enemy Check
  if (nextStair.enemy && nextStair.enemy.hp > 0) {
    if (S.feverTimer > 0) {
      const wasHeavy = nextStair.enemy.maxHp >= 2;
      const k = nextStair.enemy.kind; nextStair.enemy = null;
      S.player.dir = dx; S.player.animState = 'KICK'; S.player.animTimer = 7;
      SFX.feverHit(S.combo); PixelFX.crescentSlash(S.player.x + dx * 12, S.player.y - 16, dx, true);
      PixelFX.impact(nextStair.x, nextStair.y - minionY(12));
      BulletImpactFX.spawnWorld(nextStair.x, nextStair.y - minionY(12), dx, { cool: false });
      Lighting.addFlash(nextStair.x, nextStair.y - minionY(14), 130, 1.85, 'warm', 0.08, true);
      grantEnemyKORewards(k, nextStair.x, nextStair.y, dx, wasHeavy);
      advanceOneStep(nextStair, false);
      return;
    }
    performRaymanAttack(nextStair, dx);
    return;
  }

  // Clear Stair -> Climb
  if (curStair && curStair.type === 'crumble' && S.crumbleTimer > 0) {
    const eg = Math.round(15 * getGoldMult());
    S.gold += eg;
    PixelFX.text(S.player.x, S.player.y - 30, `+${eg}G 탈출!`, PAL.goldHi);
  }
  S.crumbleTimer = 0; S.showNextArrowHighlight = false; S.landingInputGrace = 0; S.landingTimerGrace = 0;
  S.player.dir = dx;
  advanceOneStep(nextStair, false);
}

function advanceOneStep(stair, isFork) {
  const prevX = S.player.x, prevY = S.player.y;
  const prevStair = S.stairs[S.floor];
  if (prevStair && prevStair.type === 'cracked' && !prevStair.collapsed) {
    prevStair.collapsed = true;
    prevStair.crack = 1;
    SFX.crackedCollapse();
    PixelFX.stoneDebris(prevStair.x, prevStair.y);
  }
  S.crackedTimer = 0;

  if (S.feverTimer > 0) {
    S.afterimages.push({ x: prevX, y: prevY, life: 12, kind: 'fever' });
    PixelFX.burst(prevX, prevY - 12, 4, [PAL.white, PAL.goldHi, PAL.flameMid, PAL.trapMid], -1.2);
  }

  S.floor = stair.index;
  S.player.x = stair.x; S.player.y = stair.y;
  S.player.stepParity = 1 - S.player.stepParity;
  S.player.animState = 'JUMP'; S.player.animTimer = 6;

  if (stair.type === 'cracked' && !stair.collapsed && S.feverTimer <= 0) {
    stair.crackedSounded = true;
    SFX.crack();
    PixelFX.burst(stair.x, stair.y + 4, 4, [PAL.steelMid, PAL.woodDark, PAL.bgMid], 0.4);
  }

  S.combo++;
  if (S.combo > S.maxCombo) S.maxCombo = S.combo;
  if (S.forkRiskFloors > 0) S.forkRiskFloors--;
  if (S.forkSafeFloors > 0) S.forkSafeFloors--;

  if (!S.flagPassed && S.floor >= S.targetFlagFloor) {
    S.flagPassed = true; S.hitStopTimer = 0.15; S.cam.shake = 6;
    SFX.best();
    showBanner('👑 NEW BEST!', `${S.floor}F 최고 기록 돌파!`, PAL.goldMid, PAL.void, 1.6);
    PixelFX.burst(S.player.x, S.player.y - 20, 24, [PAL.white, PAL.goldHi, PAL.cyanMid, PAL.trapMid], -2.6);
  }

  let rec = getRecoveryPerStep();
  if (!isFork) {
    if (stair.type === 'gold') {
      rec *= 1.3;
      const g = Math.round(12 * getGoldMult());
      S.gold += g;
      PixelFX.text(S.player.x, S.player.y - 26, `+${g}G`, PAL.goldHi);
    } else {
      S.gold += Math.round(1 * getGoldMult());
    }
    if (S.feverTimer > 0) SFX.feverStep(S.combo);
    else SFX.step(S.combo);
  }
  S.timeGauge = Math.min(100, S.timeGauge + rec);

  // Hourglass Pickup
  if (stair.hourglass) {
    stair.hourglass = false;
    S.timeGauge = Math.min(100, S.timeGauge + 15);
    SFX.hourglass();
    PixelFX.burst(S.player.x, S.player.y - 12, 12, [PAL.white, PAL.cyanMid, PAL.goldHi]);
    PixelFX.text(S.player.x, S.player.y - 42, '⏳ +15% TIME!', PAL.cyanMid, true);
  }

  // B-R-E-A-K 알파벳 수집
  collectBreakLetter(stair);

  // Fever Gauge
  if (S.feverTimer <= 0) {
    S.feverGauge += 4 * (1 + S.builds.shockwave);
    if (S.feverGauge >= 100) activateFever();
  }

  // Shockwave Purification
  if (S.builds.shockwave > 0 && ++S.shockwaveSteps >= 7) {
    S.shockwaveSteps = 0;
    for (let i = S.floor + 1; i <= S.floor + 6 + S.builds.shockwave * 2; i++) {
      if (S.stairs[i] && S.stairs[i].type === 'crumble') S.stairs[i].type = 'gold';
    }
    PixelFX.ring(S.player.x, S.player.y - 12, 60, [PAL.cyanMid, PAL.white]);
  }

  // Lightning Gauge Charge (수동 발동 전용 — 20콤보 자동 발동 제거)
  addLightningCharge(LIGHTNING_CFG.chargePerStep);

  // 보스 5계단 전 카운트다운 경고 비프 (BOSS IN 5 → 1)
  const remBoss = S.nextBossFloor - S.floor;
  if (remBoss >= 1 && remBoss <= BOSS_APPROACH_STEPS && remBoss !== S.lastBossCountdown) {
    S.lastBossCountdown = remBoss;
    SFX.bossStepWarn(remBoss);
    flashBorder(PAL.trapMid, 0.16);
  }

  // Boss Floor Reached (금두꺼비 → 도깨비 대왕 → 산군 호랑이 → 이무기 순환, 0.6초 WARNING!! 컷인 후 시작)
  if (S.floor >= S.nextBossFloor) {
    clearPendingDir();
    S.lastBossCountdown = 0;
    const bType = getBossTypeForFloor(S.nextBossFloor);
    S.nextBossFloor += BOSS_INTERVAL;
    ensureStairs();
    startBossStage(bType);
    return;
  }

  // Safe Zone Shop
  if (S.floor >= S.nextShopFloor) {
    S.nextShopFloor += SHOP_INTERVAL;
    S.isBossShop = false;
    openShop();
  }

  ensureStairs();
  updatePanel();
}

function collectBreakLetter(stair) {
  if (!stair || !stair.breakLetter) return false;
  const ch = stair.breakLetter;
  stair.breakLetter = null;
  const idx = S.breakCount;
  S.breakCount++;
  const letterG = Math.round(BREAK_CFG.letterGold * getGoldMult());
  S.gold += letterG;
  vibrate(HAPTIC_CFG.light);

  if (S.breakCount >= BREAK_CFG.letters.length) {
    S.breakCount = 0;
    S.breakSets++;
    S.breakCompleteFlash = 24;
    const bonusG = Math.round(BREAK_CFG.completeGold * getGoldMult());
    S.gold += bonusG;
    SFX.breakComplete();
    vibrate(HAPTIC_CFG.heavy);

    let subText;
    if (S.lightningGauge < LIGHTNING_CFG.chargeMax) {
      S.lightningGauge = LIGHTNING_CFG.chargeMax;
      S.lightningReadyNotified = true;
      subText = `+${bonusG}G · ⚡ 번개 대시 100% 즉시 충전!`;
    } else {
      if (S.feverTimer <= 0) {
        S.feverGauge = Math.min(100, S.feverGauge + BREAK_CFG.completeFeverBonus);
        if (S.feverGauge >= 100) activateFever();
      } else {
        S.feverTimer = Math.min(6.0, S.feverTimer + 2.0);
      }
      subText = `+${bonusG}G · 🔥 피버 게이지 대폭 충전!`;
    }
    flashBorder(PAL.goldHi, 0.42);
    S.cam.shake = 7;
    PixelFX.ring(S.player.x, S.player.y - 16, 84, [PAL.white, PAL.goldHi]);
    PixelFX.burst(S.player.x, S.player.y - 18, 22, [PAL.white, PAL.goldHi, PAL.goldMid, PAL.cyanMid], -2.6);
    PixelFX.text(S.player.x, S.player.y - 46, '★ BREAK COMPLETE! ★', PAL.goldHi, true);
    showBanner('★ BREAK COMPLETE! ★', subText, PAL.goldMid, PAL.void, 1.5);
    updateLightningButtonUI();
    return true;
  }

  SFX.breakLetter(idx);
  PixelFX.burst(S.player.x, S.player.y - 14, 10, [PAL.white, PAL.goldHi, PAL.goldMid], -1.8);
  PixelFX.text(S.player.x, S.player.y - 38, `[${ch}] +${letterG}G`, PAL.goldHi, true);
  return true;
}

// =====================================================================
// 12. SHOP & GAME OVER
// =====================================================================
function updateShopRefillUI() {
  document.getElementById('shopGold').textContent = `${S.gold} G`;
  document.getElementById('shopTimeInfo').textContent = `현재 시간 ${Math.round(S.timeGauge)}%`;
  btnShopRefill.classList.remove('done');
  if (S.shopRefillUsed) {
    btnShopRefill.disabled = true; btnShopRefill.classList.add('done');
    btnShopRefill.textContent = '✅ 충전 완료 (+40% TIME 적용됨)';
  } else if (S.gold < 50) {
    btnShopRefill.disabled = true;
    btnShopRefill.textContent = '🪙 50G 필요 — 골드 부족';
  } else {
    btnShopRefill.disabled = false;
    btnShopRefill.textContent = '🪙 50G → ⏳ 시간 +40% 충전';
  }
}

function openForkChoice(forkStair, initialIdx = 0) {
  clearPendingDir();
  S.state = 'FORK_CHOICE';
  shopOverlay.classList.add('hidden');
  startOverlay.classList.add('hidden');
  gameOverOverlay.classList.add('hidden');

  const fg = Math.round(80 * getGoldMult());
  const floorLabel = forkStair ? forkStair.index : (S.floor + 1);
  const defs = [
    {
      id: 'safe',
      frame: 'plum',
      iconId: 'safe',
      keyHint: '◀ [1]',
      grade: '안전',
      gradeTone: 'safe',
      title: '안전 길',
      statText: '+35% TIME',
      desc: '시간 게이지를 즉시 회복하고 6칸 동안 붕괴·금 간 계단 없음',
      subBadge: '6칸 함정 면제',
    },
    {
      id: 'risk',
      frame: 'crane',
      iconId: 'risk',
      keyHint: '▶ [2]',
      grade: '특수',
      gradeTone: 'risk',
      title: '위험 길',
      statText: `+${fg}G · 피버+35%`,
      desc: '대량 골드와 피버 충전 대신 6칸 동안 시간 감소 1.35배 가속',
      subBadge: '고위험 · 고보상',
    },
  ];
  const layout = computeCardUILayout('fork', defs.length);
  const cards = defs.map((def, i) => {
    const sl = layout.slots[i];
    const startY = sl.y + 92;
    return {
      ...def,
      x: sl.x,
      y: startY,
      prevX: sl.x,
      prevY: startY,
      targetX: sl.x,
      targetY: sl.y,
      w: sl.w,
      h: sl.h,
      flip: 0,
      revealDelay: 0.06 + i * 0.12,
    };
  });

  S.cardUI = {
    active: true,
    mode: 'fork',
    title: `${floorLabel}F 갈림길 선택`,
    subtitle: 'FORK CHOICE // TIME PAUSED',
    cards,
    selectedIdx: initialIdx === 1 ? 1 : 0,
    pickedIdx: -1,
    confirmTimer: 0,
    elapsed: 0,
    forkStairIdx: forkStair ? forkStair.index : -1,
    refillRect: null,
  };
  requestInterpSnap();
  updateLightningButtonUI();
}

function openShop() {
  clearPendingDir();
  S.state = 'SHOP';
  S.shopRefillUsed = false;
  shopOverlay.classList.add('hidden');
  startOverlay.classList.add('hidden');
  gameOverOverlay.classList.add('hidden');
  updateShopRefillUI();

  const pool = SKILL_POOL.slice().sort(() => Math.random() - 0.5);
  S.currentShopOffers = pool.slice(0, 3);

  const layout = computeCardUILayout('shop', S.currentShopOffers.length);
  const cards = S.currentShopOffers.map((sk, idx) => {
    const curLv = sk.id === 'shield' ? S.shieldStacks : S.builds[sk.id];
    const lvText = sk.id === 'shield' ? `${curLv}→${curLv + 2}스택` : `Lv.${curLv}→${curLv + 1}`;
    // 보스 처치 보상 상점(isBossShop)에서는 3번 슬롯을 적금 학 희귀·특수 카드로 승격
    const isRare = S.isBossShop && idx === 2;
    const sl = layout.slots[idx];
    const startY = sl.y + 92;
    return {
      id: sk.id,
      frame: isRare ? 'crane' : 'plum',
      iconId: sk.id,
      keyHint: `[${idx + 1}]`,
      grade: isRare ? '희귀' : '일반',
      gradeTone: isRare ? 'rare' : 'normal',
      title: sk.name,
      statText: lvText,
      desc: sk.desc(curLv),
      subBadge: isRare ? '특전 +25G · 시간+35%' : '획득 시 시간 +25%',
      isRareBonus: isRare,
      x: sl.x,
      y: startY,
      prevX: sl.x,
      prevY: startY,
      targetX: sl.x,
      targetY: sl.y,
      w: sl.w,
      h: sl.h,
      flip: 0,
      revealDelay: 0.06 + idx * 0.11,
    };
  });

  S.cardUI = {
    active: true,
    mode: 'shop',
    title: S.isBossShop ? `보스 격파 상점 (${S.floor}F)` : `${S.floor}F 안전 지대`,
    subtitle: S.isBossShop ? 'BOSS REWARD // TIME PAUSED' : 'SAFE ZONE // TIME PAUSED',
    cards,
    selectedIdx: S.isBossShop ? 2 : 0,
    pickedIdx: -1,
    confirmTimer: 0,
    elapsed: 0,
    forkStairIdx: -1,
    refillRect: layout.refillRect,
  };
  requestInterpSnap();
  updateLightningButtonUI();
}

function buyShopRefill() {
  if (S.state !== 'SHOP' || S.shopRefillUsed || S.gold < 50) return false;
  ensureAudio();
  S.gold -= 50;
  S.timeGauge = Math.min(100, S.timeGauge + 40);
  S.shopRefillUsed = true;
  SFX.hourglass();
  updateShopRefillUI();
  updatePanel();
  return true;
}

function selectCardUIIndex(idx) {
  const ui = S.cardUI;
  if (!ui || !ui.active || ui.pickedIdx >= 0) return false;
  if (idx < 0 || idx >= ui.cards.length) return false;
  ensureAudio();
  ui.selectedIdx = idx;
  ui.pickedIdx = idx;
  ui.confirmTimer = 0.20;
  const c = ui.cards[idx];
  c.flip = 1; // 아직 뒤집히는 중이면 즉시 앞면 공개
  SFX.hourglass();
  vibrate(HAPTIC_CFG.light);
  PixelFX.burst(c.x + c.w / 2, c.y + c.h / 2, 14, [PAL.goldBright, PAL.goldMid, PAL.flash, PAL.redBright], -1.4);
  return true;
}

function confirmCardUIChoice(picked) {
  const ui = S.cardUI;
  if (!ui || !ui.active || !picked) return;
  if (ui.mode === 'fork') {
    const forkStair = ui.forkStairIdx >= 0 ? S.stairs[ui.forkStairIdx] : null;
    S.cardUI = createEmptyCardUI();
    S.state = 'PLAYING';
    if (forkStair && !forkStair.chosen) {
      if (picked.id === 'safe') {
        S.player.dir = -1;
        forkStair.chosen = 'safe';
        reanchorAfterFork(forkStair.index, forkStair.leftX);
        S.timeGauge = Math.min(100, S.timeGauge + 35);
        S.forkSafeFloors = 6;
        SFX.hourglass();
        PixelFX.text(forkStair.x, forkStair.y - 34, '안전 +35% TIME', PAL.greenBright, true);
      } else {
        S.player.dir = 1;
        forkStair.chosen = 'risk';
        reanchorAfterFork(forkStair.index, forkStair.rightX);
        const fg = Math.round(80 * getGoldMult());
        S.gold += fg;
        S.feverGauge = Math.min(100, S.feverGauge + 35);
        S.forkRiskFloors = 6;
        SFX.ko();
        PixelFX.text(forkStair.x, forkStair.y - 34, `위험 +${fg}G`, PAL.goldBright, true);
      }
      advanceOneStep(forkStair, true);
    }
    S.landingTimerGrace = 0.30;
    S.landingInputGrace = 0.15;
    S.showNextArrowHighlight = true;
    requestInterpSnap();
    updatePanel();
    return;
  }
  pickSkill(picked.id, !!picked.isRareBonus);
}

function pickSkill(id, rareBonus = false) {
  if (S.state !== 'SHOP') return;
  if (id === 'shield') { S.shieldStacks += 2; S.builds.shieldUpgrade++; S.hadShield = true; }
  else S.builds[id]++;
  if (rareBonus) {
    S.gold += Math.round(25 * getGoldMult());
    S.timeGauge = Math.min(100, S.timeGauge + 35);
  } else {
    S.timeGauge = Math.min(100, S.timeGauge + 25);
  }
  S.cardUI = createEmptyCardUI();
  shopOverlay.classList.add('hidden');
  S.state = 'PLAYING';
  S.landingTimerGrace = 0.30;
  S.landingInputGrace = 0.15;
  S.showNextArrowHighlight = true;
  requestInterpSnap();
  updatePanel();
}

function finalizeGameOver() {
  if (S.state !== 'DYING' && S.state !== 'GAMEOVER') return;
  clearPendingDir();
  S.state = 'GAMEOVER';
  S.gameOverLockout = 0.2;
  requestInterpSnap();
  SFX.gameOver();
  if (S.floor > S.bestFloor) {
    S.bestFloor = S.floor;
    try { localStorage.setItem('step_breaker_v91_best', String(S.bestFloor)); } catch (e) {}
  }
  document.getElementById('goReason').textContent = S.dying.reason || '등반 종료';
  document.getElementById('goFloor').textContent = `${S.floor} F`;
  document.getElementById('goBest').textContent = `${S.bestFloor} F`;
  document.getElementById('goKickKO').textContent = `${S.kickKOs} KO`;
  document.getElementById('goBossKO').textContent = `${S.bossKOs} 처치`;
  document.getElementById('goGold').textContent = `${S.gold} G`;
  gameOverOverlay.classList.remove('hidden');
  updatePanel();
}

function trySkipDying() {
  if (S.state !== 'DYING' || S.dying.elapsed < DYING_CFG.skipAfter) return false;
  finalizeGameOver();
  return true;
}

function triggerGameOver(reason, kind = 'fall', dir = S.player.dir) {
  if (S.state === 'DYING' || S.state === 'GAMEOVER') return;
  clearPendingDir();
  heldDirs.left = false;
  heldDirs.right = false;
  S.state = 'DYING';
  S.hitStopTimer = DYING_CFG.hitStop;
  S.cam.shake = 10;
  S.player.hitFlash = 14;
  S.player.lungeX = 0;
  const moveDir = dir === -1 ? -1 : 1;
  const isKnock = kind === 'knockback';
  if (!isKnock) S.player.x += moveDir * 22; // 허공으로 한 발 헛디딘 위치에서 정지
  S.dying = {
    kind: isKnock ? 'knockback' : 'fall',
    phase: isKnock ? 'pinball' : 'hang',
    reason,
    elapsed: 0,
    dir: moveDir,
    vx: isKnock ? moveDir * 7.4 : 0,
    vy: isKnock ? -9.6 : 0,
    rot: 0,
    rotDir: moveDir,
    flashFrames: DYING_CFG.flashFrames,
    bounced: false,
    bottomDustDone: false,
    shoeLost: false,
    landed: false,
    squashTimer: 0,
    wallBounces: 0,
    originY: S.player.y,
  };
  flashBorder(PAL.trapMid, 0.35);
  vibrate(HAPTIC_CFG.impact);
  if (isKnock) {
    SFX.deathKnockback();
    PixelFX.burst(S.player.x, S.player.y - 18, 14, [PAL.goldHi, PAL.trapMid, PAL.white], -2.2);
    PixelFX.flyProp(S.player.x, S.player.y - 40, -moveDir, 0, 2.6, -8.2, 80); // 갓 날아감
    PixelFX.flyProp(S.player.x + moveDir * 10, S.player.y - 26, moveDir, 3, 1.6, -6.0, 70); // 부적 떨어뜨림
    PixelFX.text(S.player.x, S.player.y - 44, reason.includes('시간') ? 'TIME UP!' : 'KO...', PAL.trapMid, true);
  } else {
    SFX.deathBlink();
    PixelFX.sweat(S.player.x, S.player.y);
    PixelFX.flyProp(S.player.x, S.player.y - 40, -moveDir, 0, 1.4, -7.6, 90); // 놀라서 갓이 튀어 오름
    PixelFX.flyProp(S.player.x + moveDir * 10, S.player.y - 26, moveDir, 3, 0.8, -4.6, 80); // 부적 놓침
  }
  requestInterpSnap(); // DYING 진입 순간만 prev = curr 스냅 (이후 프레임은 120Hz 부드러운 보간)
  updatePanel();
}

// =====================================================================
// 13. FIXED UPDATE LOOP (60Hz)
// =====================================================================
function updateFixed(dt) {
  S.tickCount++;
  Lighting.update(dt);
  if (S.gameOverLockout > 0) S.gameOverLockout = Math.max(0, S.gameOverLockout - dt);
  if (S.borderFlash.timer > 0) S.borderFlash.timer = Math.max(0, S.borderFlash.timer - dt);
  if (S.banner.timer > 0) S.banner.timer = Math.max(0, S.banner.timer - dt);
  if (S.shieldBreakTimer > 0) S.shieldBreakTimer = Math.max(0, S.shieldBreakTimer - dt);
  if (S.breakCompleteFlash > 0) S.breakCompleteFlash--;
  if (S.state === 'DYING') S.dying.elapsed += dt;
  if (S.hitStopTimer > 0) {
    S.hitStopTimer = Math.max(0, S.hitStopTimer - dt);
    return;
  }
  if (S.lightningBolt.timer > 0) S.lightningBolt.timer--;

  for (let i = S.shieldShards.length - 1; i >= 0; i--) {
    const sh = S.shieldShards[i];
    sh.x += sh.vx; sh.y += sh.vy; sh.vy += 0.22;
    if (sh.life % 4 === 0) sh.rot = (sh.rot + 1) % 4;
    if (--sh.life <= 0) S.shieldShards.splice(i, 1);
  }

  if (S.state === 'DYING') {
    const dy = S.dying;
    if (dy.kind === 'fall') {
      if (dy.phase === 'hang') {
        // 1단계 (0.0~0.35초): 중력 없이 허공 정지 + 땀방울 비산
        if (S.tickCount % 3 === 0) PixelFX.sweat(S.player.x, S.player.y);
        if (dy.elapsed >= DYING_CFG.hangTime) {
          dy.phase = 'fall';
          dy.vx = dy.dir * 1.7;
          dy.vy = 1.0;
          dy.shoeLost = true;
          SFX.deathWhistle();
          PixelFX.flyShoe(S.player.x, S.player.y, -dy.dir, S.builds.steelBoots > 0);
          PixelFX.burst(S.player.x, S.player.y - 12, 10, [PAL.white, PAL.cyanMid, PAL.stairTop], -1.8);
        }
      } else {
        // 2단계 (0.35~1.85초): 고속 회전 추락 + 하단 1회 코믹 바운스(boing) + 먼지 구름
        dy.vy += 0.34;
        S.player.x += dy.vx;
        S.player.y += dy.vy;
        if (S.tickCount % 3 === 0) dy.rot = (dy.rot + (dy.rotDir > 0 ? 1 : 3)) & 3;
        const zoom = getWorldZoom();
        const bounceRelY = Math.round((H * 0.24) / zoom);
        const dustRelY = Math.round((H * 0.31) / zoom);
        if (!dy.bounced && (S.player.y - S.cam.y) >= bounceRelY && dy.vy > 0) {
          dy.bounced = true;
          S.player.y = S.cam.y + bounceRelY;
          dy.vy = -8.4;
          dy.vx = -dy.vx * 0.72;
          dy.rotDir = -dy.rotDir;
          S.cam.shake = 7;
          SFX.deathBoing();
          vibrate(HAPTIC_CFG.impact);
          PixelFX.burst(S.player.x, S.player.y - 4, 16, [PAL.flash, PAL.hanji, PAL.goldBright], -2.6);
          PixelFX.smoke(S.player.x - 10, S.player.y - 4);
          PixelFX.smoke(S.player.x + 10, S.player.y - 4);
          PixelFX.text(S.player.x, S.player.y - 26, '으악!', PAL.goldBright, true);
        } else if (dy.bounced && !dy.bottomDustDone && (S.player.y - S.cam.y) >= dustRelY && dy.vy > 0) {
          dy.bottomDustDone = true;
          SFX.deathLand();
          PixelFX.burst(S.player.x, S.cam.y + bounceRelY + 14, 14, [PAL.flash, PAL.hanji, PAL.blueBright], -2.4);
          PixelFX.smoke(S.player.x, S.cam.y + bounceRelY + 12);
        }
      }
    } else {
      // 시간 초과 / 보스 패배: 핀볼 벽 튕김 + 착지 납작 스쿼시 + 뻗기 (1.85초 비율 맞춤)
      if (!dy.landed) {
        dy.vy += 0.26;
        S.player.x += dy.vx;
        S.player.y += dy.vy;
        if (S.tickCount % 3 === 0) dy.rot = (dy.rot + (dy.rotDir > 0 ? 1 : 3)) & 3;
        const zoom = getWorldZoom();
        const wallLimit = Math.max(48, Math.round((W / 2) / zoom) - 20);
        const relX = S.player.x - S.cam.x;
        if (relX <= -wallLimit && dy.vx < 0) {
          S.player.x = S.cam.x - wallLimit;
          dy.vx = -dy.vx * 0.78;
          dy.rotDir = -dy.rotDir;
          dy.wallBounces++;
          S.cam.shake = 8;
          SFX.deathBoing();
          vibrate(HAPTIC_CFG.impact);
          PixelFX.impact(S.player.x, S.player.y - 16);
          PixelFX.burst(S.player.x, S.player.y - 16, 12, [PAL.white, PAL.goldHi, PAL.trapMid], -1.2);
        } else if (relX >= wallLimit && dy.vx > 0) {
          S.player.x = S.cam.x + wallLimit;
          dy.vx = -dy.vx * 0.78;
          dy.rotDir = -dy.rotDir;
          dy.wallBounces++;
          S.cam.shake = 8;
          SFX.deathBoing();
          vibrate(HAPTIC_CFG.impact);
          PixelFX.impact(S.player.x, S.player.y - 16);
          PixelFX.burst(S.player.x, S.player.y - 16, 12, [PAL.white, PAL.goldHi, PAL.trapMid], -1.2);
        }
        if (S.player.y >= dy.originY && dy.vy > 0) {
          S.player.y = dy.originY;
          dy.vx = 0;
          dy.vy = 0;
          dy.landed = true;
          dy.squashTimer = 14;
          S.cam.shake = 7;
          SFX.deathLand();
          PixelFX.burst(S.player.x, S.player.y - 4, 14, [PAL.stairTop, PAL.white, PAL.goldHi], -1.8);
        }
      } else {
        if (dy.squashTimer > 0) dy.squashTimer--;
        if (S.tickCount % 6 === 0) PixelFX.smoke(S.player.x + dy.dir * 14, S.player.y - 22);
      }
    }
    if (S.player.hitFlash > 0) S.player.hitFlash--;
    S.cam.punchX *= 0.6; S.cam.punchY *= 0.6;
    if (S.cam.shake > 0) S.cam.shake = Math.max(0, S.cam.shake - 0.55);
    for (let i = S.afterimages.length - 1; i >= 0; i--) {
      if (--S.afterimages[i].life <= 0) S.afterimages.splice(i, 1);
    }
    PixelFX.update();
    if (dy.elapsed >= DYING_CFG.duration) finalizeGameOver();
    return;
  }

  if (S.state === 'BOSS_INTRO') {
    const targetBossY = getBossLayout().bossY;
    boss.introTimer -= dt;
    boss.dropY += (targetBossY - boss.dropY) * 0.22;
    if (boss.introTimer <= 0) { boss.dropY = targetBossY; S.state = 'BOSS_FIGHT'; S.cam.shake = 8; SFX.hit(); }
    PixelFX.update(); return;
  }
  if (S.state === 'BOSS_OUTRO') {
    boss.outroTimer -= dt;
    if (S.cam.shake > 0) S.cam.shake = Math.max(0, S.cam.shake - 0.5);
    PixelFX.update();
    if (boss.outroTimer <= 0) exitBossToStairs();
    return;
  }
  if (S.state === 'BOSS_FIGHT') {
    const prevHits = boss.hitCount;
    updateBossFight(dt);
    if (boss.hitCount > prevHits) vibrate(HAPTIC_CFG.heavy);
    return;
  }

  if (S.state === 'AUTO_MOVE') {
    S.crackedTimer = 0;
    S.autoMove.timer -= dt;
    if (S.autoMove.timer <= 0) {
      S.autoMove.timer = S.autoMove.interval;
      ensureStairs();
      const prevStair = S.stairs[S.floor];
      if (prevStair && prevStair.type === 'cracked' && !prevStair.collapsed) {
        prevStair.collapsed = true;
        prevStair.crack = 1;
        PixelFX.stoneDebris(prevStair.x, prevStair.y);
      }
      const target = S.stairs[S.floor + 1];
      if (target) {
        if (target.type === 'fork') { target.chosen = 'risk'; reanchorAfterFork(target.index, target.rightX); }
        if (target.enemy && target.enemy.hp > 0) {
          const wasHeavy = target.enemy.maxHp >= 2;
          const k = target.enemy.kind; target.enemy = null;
          PixelFX.hitSpark(target.x, target.y - minionY(12), wasHeavy);
          BulletImpactFX.spawnWorld(target.x, target.y - minionY(12), target.dirFromPrev, { cool: true });
          PixelFX.lightningStrike(target.x, target.y - 4, target.y - 240);
          Lighting.addFlash(target.x, target.y - minionY(14), 135, 1.9, 'cool', 0.08, true);
          grantEnemyKORewards(k, target.x, target.y, target.dirFromPrev, wasHeavy);
        }
        S.afterimages.push({ x: S.player.x, y: S.player.y, life: 10, kind: 'lightning' });
        S.floor = target.index; S.player.x = target.x; S.player.y = target.y; S.player.dir = target.dirFromPrev;
        collectBreakLetter(target);
        requestInterpSnap(); // 번개 돌진 한 칸 이동
        SFX.step(S.combo + S.autoMove.stepIdx);
        S.autoMove.stepIdx++; S.autoMove.remaining--;
        if (S.floor >= S.nextBossFloor) S.autoMove.remaining = 0; // 보스 문턱에서 돌진 정지 후 보스전 진입 (#26)
      } else S.autoMove.remaining = 0;

      if (S.autoMove.remaining <= 0) {
        S.state = 'PLAYING';
        S.landingInputGrace = LIGHTNING_CFG.endGraceInput;
        S.landingTimerGrace = LIGHTNING_CFG.endGraceTimer;
        S.showNextArrowHighlight = true;
        S.hitStopTimer = LIGHTNING_CFG.endHitStop;
        S.cam.shake = 7;
        SFX.dashEnd();
        flashBorder(PAL.cyanMid, 0.22);
        PixelFX.ring(S.player.x, S.player.y - 8, 72, [PAL.white, PAL.cyanMid]);
        PixelFX.ring(S.player.x, S.player.y - 8, 44, [PAL.goldHi, PAL.cyanMid]);
        PixelFX.burst(S.player.x, S.player.y - 6, 16, [PAL.white, PAL.cyanMid, PAL.goldHi], -1.8);
        PixelFX.text(S.player.x, S.player.y - 46, '⚡ DASH END', PAL.goldHi, true);
        LightningDashFX.strike(S.player.x, S.player.y); // 착지 낙뢰
        showBanner('⚡ DASH END!', '다음 방향 화살표 확인 (0.25s 착지 보호)', PAL.cyanMid, PAL.void, 0.75);

        if (S.floor >= S.nextBossFloor) {
          const bt = getBossTypeForFloor(S.nextBossFloor);
          S.nextBossFloor += BOSS_INTERVAL; startBossStage(bt);
        } else if (S.floor >= S.nextShopFloor) {
          S.nextShopFloor += SHOP_INTERVAL; S.isBossShop = false; openShop();
        }
      }
      updatePanel();
    }
  } else if (S.state === 'PLAYING') {
    if (S.landingInputGrace > 0) S.landingInputGrace = Math.max(0, S.landingInputGrace - dt);
    if (S.landingTimerGrace > 0) S.landingTimerGrace = Math.max(0, S.landingTimerGrace - dt);
    if (S.feverStaggerTimer > 0) S.feverStaggerTimer = Math.max(0, S.feverStaggerTimer - dt);

    // 번개 게이지 100% READY 시 캐릭터 주변 간헐적 전기 스파크 파티클 (노랑/흰색/시안 PAL)
    // (READY 스파크 파티클은 pixelfx electrified 아우라로 대체 — LightningDashFX.updateAura)

    if (S.feverTimer > 0) {
      S.crackedTimer = 0;
    } else if (S.hasStartedClimbing && S.landingTimerGrace <= 0) {
      S.timeGauge -= getDrainPerSec() * dt;
      if (S.timeGauge <= 0) { S.timeGauge = 0; triggerGameOver('시간 게이지가 소진되었습니다!', 'knockback', -S.player.dir); return; }
      const cur = S.stairs[S.floor];
      if (cur && cur.type === 'crumble') {
        S.crumbleTimer += dt; cur.crack = Math.min(1, S.crumbleTimer / CRUMBLE_LIMIT);
        if (S.crumbleTimer >= CRUMBLE_LIMIT) {
          if (S.shieldStacks > 0) { cur.type = 'gold'; cur.crack = 0; S.crumbleTimer = 0; triggerShieldSave(true); }
          else { triggerGameOver('붕괴 계단이 무너졌습니다!', 'fall', S.player.dir); return; }
        }
      } else if (cur && cur.type === 'cracked' && !cur.collapsed) {
        if (!cur.crackedSounded) {
          cur.crackedSounded = true;
          SFX.crack();
        }
        S.crackedTimer += dt;
        cur.crack = Math.min(1, S.crackedTimer / CRACKED_STAIR_DURATION);
        if (S.crackedTimer >= CRACKED_STAIR_DURATION) {
          cur.collapsed = true;
          S.crackedTimer = 0;
          SFX.crackedCollapse();
          PixelFX.stoneDebris(cur.x, cur.y);
          triggerGameOver('금 간 계단이 무너졌습니다!', 'fall', S.player.dir);
          return;
        }
      }
    }
    if (S.feverTimer > 0) {
      S.feverTimer = Math.max(0, S.feverTimer - dt);
      if (S.feverTimer === 0) restoreUnreachedMeltedEnemies();
    }
  } else if (S.state === 'SHOP' || S.state === 'FORK_CHOICE') {
    updateCardUI(dt, confirmCardUIChoice);
    PixelFX.update();
    return;
  } else {
    return;
  }

  for (let i = Math.max(0, S.floor); i < Math.min(S.stairs.length, S.floor + 10); i++) {
    const e = S.stairs[i].enemy;
    if (e) {
      if (e.whiteFlash > 0) e.whiteFlash--;
      if (e.hurtTimer > 0) e.hurtTimer--;
      if (e.recoilX !== 0) e.recoilX *= 0.72;
    }
  }
  if (S.player.lungeX !== 0) S.player.lungeX *= 0.65;
  if (S.player.animTimer > 0 && --S.player.animTimer === 0) S.player.animState = 'IDLE';
  if (S.player.hitFlash > 0) S.player.hitFlash--;

  S.cam.x += (S.player.x - S.cam.x) * 0.24;
  S.cam.y += (S.player.y - S.cam.y) * 0.24;
  S.cam.punchX *= 0.6; S.cam.punchY *= 0.6;
  if (S.cam.shake > 0) S.cam.shake = Math.max(0, S.cam.shake - 0.6);
  for (let i = S.afterimages.length - 1; i >= 0; i--) {
    if (--S.afterimages[i].life <= 0) S.afterimages.splice(i, 1);
  }
  PixelFX.update();
}

// =====================================================================
// 14B. FEVER / SHIELD / LIGHTNING PIXEL OVERLAY RENDERERS (32-COLOR PAL)
// =====================================================================
function drawFeverBackdrop() {
  // 피버 전용 어두운 석간주 톤 풀블리드 + 전폭 수직 픽셀 속도선 (32색 PAL · 배경 < 계단 < 플레이어 명도 분리 유지)
  const isPC = VIEW.isPC;
  rect(0, 0, W, H, PAL.ink);
  const midY = Math.round(H * 0.42);
  rect(0, midY, W, H - midY, PAL.night);
  rect(0, H - (isPC ? 148 : Math.round(H * 0.36)), W, isPC ? 148 : Math.round(H * 0.36), PAL.redDark);
  const farH = isPC ? 94 : Math.round(H * 0.22);
  const farStep = 96;
  const farSpan = Math.ceil((W + farStep * 2) / farStep) * farStep;
  const farOffset = ((Math.floor(-S.cam.x * 0.14) % farSpan) + farSpan) % farSpan;
  for (let x = 0; x < farSpan; x += farStep) {
    const bx = ((x + farOffset) % farSpan) - farStep;
    rect(bx, H - farH, 68, farH, PAL.woodDark);
  }
  const lineCols = [PAL.redBright, PAL.goldMid, PAL.redMid];
  const lineCount = isPC ? 14 : 10;
  for (let i = 0; i < lineCount; i++) {
    const sx = Math.round(((i + 0.5) / lineCount) * W);
    const sy = ((i * 97 + S.tickCount * 14) % (H + 96)) - 64;
    const sh = 28 + (i % 3) * 12;
    rect(sx, sy, 2, sh, lineCols[(i + (S.tickCount >> 2)) % lineCols.length]);
  }
}

function drawFeverFrame() {
  if (S.feverTimer <= 0) return;
  const cols = [PAL.goldBright, PAL.goldMid, PAL.redBright, PAL.redMid];
  const outer = cols[(S.tickCount >> 2) % cols.length];
  const inner = (S.tickCount >> 2) % 2 === 0 ? PAL.goldBright : PAL.flash;
  // 굵은 6px 외곽 + 2px 밝은 내곽 픽셀 점멸 프레임
  rect(0, 0, W, 6, outer); rect(0, H - 6, W, 6, outer);
  rect(0, 0, 6, H, outer); rect(W - 6, 0, 6, H, outer);
  rect(6, 6, W - 12, 2, inner); rect(6, H - 8, W - 12, 2, inner);
  rect(6, 6, 2, H - 12, inner); rect(W - 8, 6, 2, H - 12, inner);
  // 4개 모서리 픽셀 코너 블록
  rect(0, 0, 12, 12, inner); rect(W - 12, 0, 12, 12, inner);
  rect(0, H - 12, 12, 12, inner); rect(W - 12, H - 12, 12, 12, inner);
}

function drawFeverBanner() {
  if (S.feverTimer <= 0) return;
  const pulse = S.tickCount % 12 < 6;
  const bw = pulse ? 228 : 216;
  const bx = Math.round((W - bw) / 2);
  const by = VIEW.hudTop + (VIEW.isPC ? 50 : 92);
  const bh = VIEW.isPC ? 20 : 24;
  rect(bx - 3, by - 3, bw + 6, bh + 6, PAL.ink);
  rect(bx, by, bw, bh, pulse ? PAL.redBright : PAL.redMid);
  rect(bx + 2, by + 2, bw - 4, 2, pulse ? PAL.flash : PAL.goldBright);
  rect(bx + 2, by + bh - 4, bw - 4, 2, PAL.goldMid);
  ctx.font = VIEW.isPC ? "11px 'SBEmoji12', 'DazelDS15', monospace" : "13px 'SBEmoji12', 'DazelDS15', monospace";
  ctx.textAlign = 'center';
  ctx.fillStyle = PAL.ink;
  ctx.fillText(`🔥 FEVER!! ${S.feverTimer.toFixed(1)}s`, W / 2 + 1, by + (VIEW.isPC ? 15 : 18));
  ctx.fillStyle = pulse ? PAL.flash : PAL.goldBright;
  ctx.fillText(`🔥 FEVER!! ${S.feverTimer.toFixed(1)}s`, W / 2, by + (VIEW.isPC ? 14 : 17));
}

function drawShieldShards(ox, oy) {
  S.shieldShards.forEach((sh) => {
    const sx = Math.round(ox + sh.x), sy = Math.round(oy + sh.y);
    const w = sh.rot % 2 === 0 ? 10 : 6;
    const h = sh.rot % 2 === 0 ? 6 : 10;
    rect(sx - w / 2 - 1, sy - h / 2 - 1, w + 2, h + 2, PAL.ink);
    rect(sx - w / 2, sy - h / 2, w, h, sh.col);
    rect(sx - 1, sy - 1, 2, 2, PAL.flash);
  });
}

function drawLightningBolt(ox, oy, topYOverride) {
  if (S.lightningBolt.timer <= 0) return;
  const tx = Math.round(ox + S.lightningBolt.x);
  const ty = Math.round(oy + S.lightningBolt.y);
  const segs = S.lightningBolt.offsets;
  const topY = topYOverride !== undefined ? topYOverride : (VIEW.hudTop + (VIEW.isPC ? 44 : 62));
  const stepY = (ty - topY) / segs.length;
  const flash = S.tickCount % 4 < 2;
  const midCol = flash ? PAL.goldBright : PAL.blueBright;
  let prevX = tx + segs[0];
  let prevY = topY;
  for (let i = 0; i < segs.length; i++) {
    const nx = tx + segs[i];
    const ny = Math.round(topY + (i + 1) * stepY);
    const minX = Math.min(prevX, nx);
    const spanX = Math.abs(nx - prevX) + 10;
    // 수평 꺾임 연결 + 수직 굵은 지그재그 본체
    rect(minX - 6, prevY - 5, spanX + 2, 10, PAL.ink);
    rect(minX - 4, prevY - 3, spanX - 2, 6, midCol);
    rect(minX - 2, prevY - 1, spanX - 6, 2, PAL.flash);
    const segH = Math.max(4, ny - prevY + 4);
    rect(nx - 6, prevY, 12, segH, PAL.ink);
    rect(nx - 4, prevY, 8, segH, midCol);
    rect(nx - 2, prevY, 4, segH, PAL.flash);
    prevX = nx; prevY = ny;
  }
}

function drawShieldHUD() {
  const baseY = VIEW.hudTop + (VIEW.isPC ? 47 : 66);
  const intact = Math.min(S.shieldStacks, 8);
  for (let i = 0; i < intact; i++) {
    const ix = 12 + i * 16;
    rect(ix, baseY, 12, 11, PAL.void);
    rect(ix + 2, baseY + 11, 8, 3, PAL.void);
    rect(ix + 1, baseY + 1, 10, 9, PAL.cyanMid);
    rect(ix + 3, baseY + 10, 6, 3, PAL.cyanMid);
    rect(ix + 2, baseY + 2, 4, 3, PAL.white);
  }
  // 방금 깨진 방패 슬롯 파쇄 애니메이션
  if (S.shieldBreakTimer > 0 && S.shieldBreakSlot >= 0 && S.shieldBreakSlot < 8) {
    const prog = 1 - S.shieldBreakTimer / SHIELD_SAVE_CFG.breakFxDur;
    const split = Math.round(prog * 7);
    const ix = 12 + S.shieldBreakSlot * 16;
    const col = S.tickCount % 4 < 2 ? PAL.white : (prog < 0.45 ? PAL.cyanMid : PAL.trapMid);
    rect(ix - split, baseY + Math.round(prog * 3), 5, 10, PAL.void);
    rect(ix + 1 - split, baseY + 1 + Math.round(prog * 3), 4, 8, col);
    rect(ix + 7 + split, baseY + Math.round(prog * 4), 5, 10, PAL.void);
    rect(ix + 7 + split, baseY + 1 + Math.round(prog * 4), 4, 8, col);
  }
  // 방패 소진 즉시 표시
  if (S.shieldStacks === 0 && (S.hadShield || S.shieldBreakTimer > 0)) {
    const breaking = S.shieldBreakTimer > 0;
    const blink = S.tickCount % 8 < 4;
    const bx = breaking ? 34 : 12;
    rect(bx, baseY, 64, 14, PAL.void);
    rect(bx + 1, baseY + 1, 62, 12, breaking ? (blink ? PAL.trapMid : PAL.flameMid) : PAL.bgDark);
    ctx.font = "11px 'SBEmoji12', 'DazelDS15', monospace";
    ctx.textAlign = 'left';
    ctx.fillStyle = breaking ? PAL.white : PAL.stairMid;
    ctx.fillText(breaking ? '🛡️0 소진!' : '🛡️0 소진', bx + 5, baseY + 10);
  }
}

function drawBossDungeonArch(s, ox, oy) {
  const sx = Math.round(ox + s.x);
  const sy = Math.round(oy + s.y);
  const f = (S.tickCount >> 3) & 1; // 2프레임 교차 횃불 점멸

  // 홍살문 스프라이트 (논리 128×128, 원화 색 유지) + 양쪽 청사초롱 난색 광원. 시트가 없으면 아래 procedural 아치
  if (drawSpriteFrame('gate', 0, sx, sy + 4, { lit: false })) {
    rect(sx - 16, sy - 8, 32, 10, PAL.redDark);
    rect(sx - 11, sy - 8, 22, 10, PAL.redMid);
    rect(sx - 16, sy - 8, 2, 10, PAL.goldMid);
    rect(sx + 14, sy - 8, 2, 10, PAL.goldMid);
    for (const side of [-1, 1]) {
      Lighting.addLight(sx + side * 52, sy - 48, 120, f === (side === -1 ? 0 : 1) ? 1.35 : 1.15, 'warm', 30);
    }
    return;
  }

  // 아치 외곽 윤곽 (#0f0c1d) — 계단·플레이어 뒤쪽 배경 레이어에 배치
  rect(sx - 44, sy - 64, 88, 68, PAL.void);
  rect(sx - 38, sy - 72, 76, 10, PAL.void);
  rect(sx - 28, sy - 78, 56, 8, PAL.void);

  // 아치 상부 석재/철제 크라운 (#1a1433 · #2a2052 · #433575)
  rect(sx - 42, sy - 62, 84, 64, PAL.bgDark);
  rect(sx - 36, sy - 70, 72, 10, PAL.bgDark);
  rect(sx - 26, sy - 76, 52, 8, PAL.bgMid);
  // 아치 상부 키스톤 & 철제 테두리 하이라이트
  rect(sx - 24, sy - 74, 48, 3, PAL.bgLight);
  rect(sx - 34, sy - 68, 68, 3, PAL.bgMid);
  rect(sx - 7, sy - 76, 14, 14, PAL.bgMid);
  rect(sx - 5, sy - 74, 10, 10, PAL.bgLight);
  rect(sx - 3, sy - 72, 6, 4, PAL.bgMid);

  // 좌우 석재 기둥 벽돌 디테일 (#1a1433 · #2a2052 · #433575)
  for (const side of [-1, 1]) {
    const px = side === -1 ? sx - 42 : sx + 24;
    rect(px, sy - 62, 18, 64, PAL.bgDark);
    for (let row = 0; row < 5; row++) {
      const by = sy - 58 + row * 12;
      rect(px + 2, by, 14, 10, row % 2 === 0 ? PAL.bgMid : PAL.bgDark);
      rect(px + 2, by, 14, 2, PAL.bgLight);
      rect(px + (row % 2 === 0 ? 8 : 5), by + 2, 2, 8, PAL.void);
    }
    // 아치 안쪽 베벨 테두리
    const innerX = side === -1 ? sx - 26 : sx + 24;
    rect(innerX, sy - 56, 2, 58, PAL.bgLight);
  }

  // 어두운 던전 입구 개구부 (#0f0c1d + 안쪽 깊이 톤 #1a1433)
  rect(sx - 24, sy - 54, 48, 56, PAL.void);
  rect(sx - 20, sy - 60, 40, 8, PAL.void);
  rect(sx - 14, sy - 64, 28, 6, PAL.void);
  rect(sx - 18, sy - 50, 36, 50, PAL.bgDark);
  rect(sx - 14, sy - 46, 28, 46, PAL.void);

  // 철제 창살(Portcullis) 상단 이빨 디테일
  for (let gx = -18; gx <= 18; gx += 9) {
    rect(sx + gx - 1, sy - 56, 3, 10, PAL.bgLight);
    rect(sx + gx, sy - 46, 1, 3, PAL.bgMid);
  }
  rect(sx - 20, sy - 52, 40, 2, PAL.bgMid);

  // 던전 입구 안쪽으로 이어지는 레드카펫 바닥 연장
  rect(sx - 16, sy - 8, 32, 10, PAL.trapBot);
  rect(sx - 11, sy - 8, 22, 10, PAL.trapMid);
  rect(sx - 16, sy - 8, 2, 10, PAL.goldMid);
  rect(sx + 14, sy - 8, 2, 10, PAL.goldMid);

  // 양쪽 기둥 픽셀 횃불 2개 (#ff7a29 / #ffd952 / #fff3a1 2프레임 교차 점멸)
  for (const side of [-1, 1]) {
    const tx = sx + side * 33;
    const ty = sy - 38;
    // 철제 브래킷 & 나무 손잡이
    rect(tx - 3, ty + 2, 6, 10, PAL.void);
    rect(tx - 2, ty + 3, 4, 8, PAL.woodDark);
    rect(tx - 4, ty, 8, 4, PAL.bgLight);
    rect(tx - 3, ty + 1, 6, 2, PAL.bgMid);
    // 2프레임 불꽃 교차 점멸 (좌/우 횃불은 반대로 위상 차를 두어 생동감 강화)
    const phase = side === -1 ? f : 1 - f;
    if (phase === 0) {
      rect(tx - 5, ty - 8, 10, 8, PAL.flameMid);
      rect(tx - 3, ty - 12, 6, 6, PAL.flameMid);
      rect(tx - 3, ty - 7, 6, 6, PAL.goldMid);
      rect(tx - 2, ty - 10, 4, 4, PAL.goldHi);
      rect(tx - 1, ty - 5, 2, 3, PAL.goldHi);
    } else {
      rect(tx - 6, ty - 7, 12, 7, PAL.flameMid);
      rect(tx - 2, ty - 13, 6, 7, PAL.goldMid);
      rect(tx - 4, ty - 6, 8, 5, PAL.goldMid);
      rect(tx - 1, ty - 11, 4, 5, PAL.goldHi);
      rect(tx + 2, ty - 15, 2, 2, PAL.goldHi);
    }
    // 기둥 가장자리 반사 픽셀 틱 (알파 없이 팔레트 색 교체)
    rect(tx - side * 7, ty - 4, 2, 6, phase === 0 ? PAL.flameMid : PAL.goldMid);
    // 광원 1: 던전 입구 양옆 횃불 일렁이는 난색(warm) 점광원 등록
    Lighting.addLight(tx, ty - 6, 145, phase === 0 ? 1.55 : 1.18, 'warm', 36);
  }
}

function drawBossCarpetConnector(prev, cur, ox, oy) {
  const px = Math.round(ox + prev.x);
  const py = Math.round(oy + prev.y);
  const sx = Math.round(ox + cur.x);
  const sy = Math.round(oy + cur.y);
  // 직전 보스 계단(px, py)에서 현재 계단(sx, sy)까지 단차를 잇는 연속 픽셀 레드카펫 + 금색 사이드 라인
  const slices = 9;
  for (let k = 0; k <= slices; k++) {
    const t = k / slices;
    const rx = Math.round(sx + (px - sx) * t);
    const ry = Math.round(sy + 4 + (py - sy) * t);
    rect(rx - 22, ry, 44, 5, PAL.ink);
    rect(rx - 20, ry, 40, 4, PAL.redDark);
    rect(rx - 14, ry, 28, 4, PAL.redMid);
    rect(rx - 20, ry, 2, 4, PAL.goldMid);
    rect(rx - 18, ry, 2, 4, PAL.goldDark);
    rect(rx + 18, ry, 2, 4, PAL.goldMid);
    rect(rx + 16, ry, 2, 4, PAL.goldDark);
  }
}

function drawBossCarpetStair(s, ox, oy, isNext) {
  const sx = Math.round(ox + s.x);
  const sy = Math.round(oy + s.y);
  const hw = Math.floor(STAIR_W / 2);
  const sh = STAIR_H;
  const isBossGate = s.index > 0 && s.index % BOSS_INTERVAL === 0;
  const prev = s.index > 0 ? S.stairs[s.index - 1] : null;
  const isFirstCarpet = !prev || prev.type !== 'boss_carpet';

  // 어두운 철제 프레임 + 리벳 브래킷 (좌우 가장자리)
  rect(sx - hw - 3, sy - 2, STAIR_W + 6, sh + 5, isNext ? PAL.goldBright : PAL.ink);
  rect(sx - hw - 1, sy, STAIR_W + 2, sh + 1, PAL.night);
  rect(sx - hw - 1, sy + sh - 4, STAIR_W + 2, 5, PAL.ink);
  rect(sx - hw - 1, sy, 5, sh + 1, PAL.blueDark);
  rect(sx + hw - 4, sy, 5, sh + 1, PAL.blueDark);
  rect(sx - hw, sy + 2, 3, 3, PAL.stoneLight);
  rect(sx + hw - 3, sy + 2, 3, 3, PAL.stoneLight);
  rect(sx - hw, sy + sh - 4, 3, 3, PAL.stoneLight);
  rect(sx + hw - 3, sy + sh - 4, 3, 3, PAL.stoneLight);

  // 연속 레드카펫 상판 (석간주 바탕 + 주홍 중앙 + 금색 테두리)
  const cw = STAIR_W - 10;
  const chw = Math.floor(cw / 2);
  rect(sx - chw, sy - 1, cw, sh, PAL.redDark);
  rect(sx - chw + 6, sy - 1, cw - 12, sh - 2, PAL.redMid);
  rect(sx - chw, sy - 1, 2, sh, PAL.goldMid);
  rect(sx - chw + 2, sy - 1, 2, sh, PAL.goldDark);
  rect(sx + chw - 2, sy - 1, 2, sh, PAL.goldMid);
  rect(sx + chw - 4, sy - 1, 2, sh, PAL.goldDark);
  // 계단 모서리 하이라이트 라인 (단차 입체감)
  rect(sx - chw + 4, sy, cw - 8, 2, PAL.redMid);
  rect(sx - chw + 2, sy + sh - 5, cw - 4, 2, PAL.redDark);
  if (isFirstCarpet) {
    rect(sx - chw, sy + sh - 3, cw, 2, PAL.goldMid);
    rect(sx - chw + 2, sy + sh - 1, cw - 4, 2, PAL.goldDark);
  }

  // 보스 층 도달 마지막 발판: 금색 술(Tassel) 픽셀 디테일로 보스 입구 강조
  if (isBossGate) {
    const twinkle = (S.tickCount >> 3) % 2 === 0;
    rect(sx - chw, sy - 3, cw, 3, PAL.goldMid);
    rect(sx - chw + 2, sy - 2, cw - 4, 1, twinkle ? PAL.goldBright : PAL.goldDark);
    rect(sx - chw, sy + sh - 4, cw, 2, PAL.goldMid);
    for (let tx = -18; tx <= 18; tx += 6) {
      const tipCol = ((tx + (twinkle ? 6 : 0)) % 12 === 0) ? PAL.goldBright : PAL.goldMid;
      rect(sx + tx - 1, sy + sh - 2, 3, 6, PAL.ink);
      rect(sx + tx - 1, sy + sh - 2, 2, 2, PAL.goldDark);
      rect(sx + tx - 1, sy + sh, 2, 3, tipCol);
    }
    rect(sx - chw - 2, sy - 4, 4, 4, PAL.goldBright);
    rect(sx + chw - 2, sy - 4, 4, 4, PAL.goldBright);
  }

  if (s.index === S.targetFlagFloor) {
    rect(sx + hw - 4, sy - 28, 2, 28, PAL.flash);
    rect(sx + hw - 2, sy - 28, 22, 12, PAL.redMid);
    ctx.font = "10px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.goldBright;
    ctx.fillText(S.bestFloor > 0 ? `👑 BEST ${S.targetFlagFloor}F` : `👑 GOAL ${S.targetFlagFloor}F`, sx, sy - 33);
  }
  if (isNext) {
    const arrow = s.dirFromPrev === -1 ? '◀' : '▶';
    const ay = sy - 8;
    if (S.showNextArrowHighlight) {
      rect(sx - 14, ay - 18, 28, 20, PAL.goldMid);
      ctx.font = "14px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.ink; ctx.fillText(arrow, sx, ay - 3);
    } else {
      ctx.font = "12px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.goldBright; ctx.fillText(arrow, sx, ay);
    }
  }
}

function drawBossCountdownBanner() {
  if (S.state !== 'PLAYING' && S.state !== 'AUTO_MOVE') return;
  const rem = S.nextBossFloor - S.floor;
  if (rem < 1 || rem > BOSS_APPROACH_STEPS) return;
  const blink = S.tickCount % 10 < 5;
  const bw = VIEW.isPC ? 210 : 228;
  const bx = Math.round((W - bw) / 2);
  const by = VIEW.hudTop + (VIEW.isPC ? (S.feverTimer > 0 ? 74 : 50) : (S.feverTimer > 0 ? 124 : 94));
  const bh = VIEW.isPC ? 20 : 24;
  rect(bx - 3, by - 3, bw + 6, bh + 6, PAL.void);
  rect(bx, by, bw, bh, blink ? PAL.trapMid : PAL.trapBot);
  rect(bx + 2, by + 2, bw - 4, 2, blink ? PAL.white : PAL.goldHi);
  rect(bx + 2, by + bh - 4, bw - 4, 2, PAL.goldMid);
  ctx.font = VIEW.isPC ? "11px 'SBEmoji12', 'DazelDS15', monospace" : "13px 'SBEmoji12', 'DazelDS15', monospace";
  ctx.textAlign = 'center';
  ctx.fillStyle = PAL.void;
  ctx.fillText(`⚠ BOSS IN ${rem}`, W / 2 + 1, by + (VIEW.isPC ? 15 : 18));
  ctx.fillStyle = blink ? PAL.white : PAL.goldHi;
  ctx.fillText(`⚠ BOSS IN ${rem}`, W / 2, by + (VIEW.isPC ? 14 : 17));
}

function drawBreakLetterItem(s, ox, oy) {
  if (!s.breakLetter) return;
  const bob = Math.round(Math.sin(S.tickCount * 0.14 + s.index) * 2);
  const bx = Math.round(ox + s.x);
  const by = Math.round(oy + s.y - 18 + bob);
  const gleam = (S.tickCount >> 3) % 2 === 0;
  // PAL 골드/밝은 노랑/흰색 픽셀 배지
  rect(bx - 9, by - 9, 18, 18, PAL.void);
  rect(bx - 7, by - 7, 14, 14, PAL.goldMid);
  rect(bx - 7, by - 7, 14, 3, PAL.goldHi);
  rect(bx - 7, by - 7, 3, 14, PAL.goldHi);
  rect(bx - 6, by - 6, 2, 2, gleam ? PAL.white : PAL.goldHi);
  rect(bx + 5, by + 5, 2, 2, gleam ? PAL.goldHi : PAL.white);
  ctx.font = "11px 'SBEmoji12', 'DazelDS15', monospace";
  ctx.textAlign = 'center';
  ctx.fillStyle = PAL.void;
  ctx.fillText(s.breakLetter, bx + 1, by + 4);
  ctx.fillStyle = PAL.white;
  ctx.fillText(s.breakLetter, bx, by + 3);
}

function drawBreakHUD() {
  const letters = BREAK_CFG.letters;
  const slotW = VIEW.isPC ? 14 : 16, slotH = VIEW.isPC ? 14 : 16, gap = 2;
  const totalW = letters.length * slotW + (letters.length - 1) * gap;
  const startX = W - 12 - totalW;
  const baseY = VIEW.hudTop + (VIEW.isPC ? 47 : 65);
  const flashAll = S.breakCompleteFlash > 0 && (S.tickCount % 6 < 3);

  for (let i = 0; i < letters.length; i++) {
    const sx = startX + i * (slotW + gap);
    const lit = flashAll || i < S.breakCount;
    rect(sx - 1, baseY - 1, slotW + 2, slotH + 2, PAL.void);
    if (lit) {
      rect(sx, baseY, slotW, slotH, flashAll ? PAL.goldHi : PAL.goldMid);
      rect(sx, baseY, slotW, 2, PAL.white);
      rect(sx, baseY, 2, 2, PAL.white);
      ctx.font = VIEW.isPC ? "11px 'SBEmoji12', 'DazelDS15', monospace" : "10px 'SBEmoji12', 'DazelDS15', monospace";
      ctx.textAlign = 'center';
      ctx.fillStyle = PAL.void;
      ctx.fillText(letters[i], sx + slotW / 2, baseY + (VIEW.isPC ? 10 : 12));
    } else {
      rect(sx, baseY, slotW, slotH, PAL.bgMid);
      rect(sx, baseY, slotW, 2, PAL.bgLight);
      ctx.font = VIEW.isPC ? "11px 'SBEmoji12', 'DazelDS15', monospace" : "10px 'SBEmoji12', 'DazelDS15', monospace";
      ctx.textAlign = 'center';
      ctx.fillStyle = PAL.stairMid;
      ctx.fillText(letters[i], sx + slotW / 2, baseY + (VIEW.isPC ? 10 : 12));
    }
  }
}

function drawPCKeyGuide() {
  // PC 모드에서도 하단 DOM 조작 버튼(◀ · ⚡ · ▶)이 항상 보이므로 캔버스 키 가이드는 그리지 않음 (버튼에 키 안내 포함)
  if (!VIEW.isPC || VIEWPORT_CFG.pcCanvasKeyGuide !== true) return;
  const y = H - 20;
  // 좌하단: 초소형 키보드 이동/공격 가이드
  rect(8, y, 108, 14, PAL.void);
  rect(9, y + 1, 106, 12, PAL.bgDark);
  rect(10, y + 2, 104, 1, PAL.bgLight);
  ctx.font = "10px 'SBEmoji12', 'DazelDS15', monospace";
  ctx.textAlign = 'left';
  ctx.fillStyle = PAL.stoneLight;
  ctx.fillText('◀/▶ · A/D  STEP', 14, y + 10);

  // 우하단: 번개 돌진 게이지 + [SPACE/SHIFT] 키 가이드 (하단 터치 버튼 숨김 대체)
  const pct = Math.max(0, Math.min(100, Math.floor((S.lightningGauge / LIGHTNING_CFG.chargeMax) * 100)));
  const ready = S.state === 'PLAYING' && S.lightningGauge >= LIGHTNING_CFG.chargeMax;
  const bw = 136, bx = W - bw - 8;
  const blinkPhase = (S.tickCount >> 2) & 3;
  const bgCol = ready
    ? (blinkPhase === 0 ? PAL.goldMid : blinkPhase === 1 ? PAL.goldHi : blinkPhase === 2 ? PAL.white : PAL.cyanMid)
    : PAL.bgDark;
  const borderCol = ready ? (blinkPhase % 2 === 0 ? PAL.white : PAL.goldHi) : PAL.void;
  rect(bx - 1, y - 1, bw + 2, 16, borderCol);
  rect(bx, y, bw, 14, bgCol);
  if (!ready && pct > 0) {
    const fw = Math.round((bw - 2) * (pct / 100));
    rect(bx + 1, y + 1, fw, 12, PAL.bgMid);
    rect(bx + 1, y + 1, fw, 2, PAL.cyanMid);
  }
  ctx.font = "10px 'SBEmoji12', 'DazelDS15', monospace";
  ctx.textAlign = 'center';
  ctx.fillStyle = ready ? PAL.void : PAL.hanji;
  ctx.fillText(ready ? '⚡ READY [SPACE/SHIFT]' : `⚡ ${pct}% [SPACE/SHIFT]`, bx + bw / 2, y + 10);
}

function render() {
  resetRenderTransform();
  if (S.state === 'SHOP' || S.state === 'FORK_CHOICE') {
    renderCardUI();
    PixelFX.render(0, 0);
    return;
  }
  if (S.state === 'BOSS_INTRO' || S.state === 'BOSS_FIGHT' || S.state === 'BOSS_OUTRO') {
    renderBossArena(); return;
  }
  if (S.feverTimer > 0) drawFeverBackdrop();
  else drawBackground();

  // PC(480×360): 상단 77% 지점 · 모바일(360×H): 하단 27% 지점 고정 + 1.5배 카메라 줌 (save/translate/scale/restore만 사용)
  const zoom = getWorldZoom();
  const anchorRatio = VIEW.isPC ? VIEWPORT_CFG.pcPlayerAnchorY : (1 - VIEWPORT_CFG.playerBottomRatio);
  const anchorX = Math.round(W / 2);
  const anchorY = Math.round(H * anchorRatio);
  const shakeX = S.cam.shake > 0 ? (Math.random() - 0.5) * S.cam.shake : 0;
  const shakeY = S.cam.shake > 0 ? (Math.random() - 0.5) * S.cam.shake : 0;
  const ox = Math.round(-S.cam.x + S.cam.punchX + shakeX);
  const oy = Math.round(-S.cam.y + S.cam.punchY + shakeY);
  const hudBottomScreen = VIEW.hudTop + (VIEW.isPC ? 44 : 62);
  const worldTopY = Math.round((hudBottomScreen - anchorY) / zoom);

  // 실시간 2D 점광원 수집 시작 (확대된 계단 간격·발판 폭에 맞춰 worldLightScale 적용)
  Lighting.beginFrame(VIEWPORT_CFG.worldLightScale || 1.25);
  if (S.state === 'AUTO_MOVE' || S.lightningBolt.timer > 0) {
    Lighting.addLight(ox + S.player.x, oy + S.player.y - 22, 185, 1.95, 'cool', 42);
  }
  // (충전 완료 시 도사를 파랗게 물들이던 청색 점광원 펄스는 제거 — 충전 아우라는 pixelfx electrified 하나로 표현)
  for (const a of LightningDashFX.lights()) {
    Lighting.addLight(ox + a.x, oy + a.y - 18, 150, 1.7, 'cool', 42);
  }
  if (S.feverTimer > 0) {
    Lighting.addLight(ox + S.player.x, oy + S.player.y - 22, 175, 1.65, 'warm', 44);
  }
  Lighting.applyFlashes(ox, oy, true);

  ctx.save();
  ctx.translate(anchorX, anchorY);
  ctx.scale(zoom, zoom);

  const isTele = S.state === 'PLAYING' && S.lightningGauge >= LIGHTNING_CFG.chargeMax;
  const wSteps = getWarpSteps();
  const minI = Math.max(0, S.floor - 10);
  const maxI = Math.min(S.stairs.length - 1, S.floor + 24);
  // 0패스: 보스 층 도달 발판 뒤쪽 던전 아치 입구 & 횃불 (계단·플레이어를 가리지 않는 배경 레이어)
  for (let i = minI; i <= maxI; i++) {
    const st = S.stairs[i];
    if (st.type === 'boss_carpet' && st.index > 0 && st.index % BOSS_INTERVAL === 0) {
      drawBossDungeonArch(st, ox, oy);
    }
  }
  // 1패스: 연속 보스 레드카펫 단차 연결부 먼저 렌더해 끊김 없이 이어지도록 처리
  for (let i = minI; i <= maxI; i++) {
    const st = S.stairs[i];
    if (st.type === 'boss_carpet' && i > 0 && S.stairs[i - 1].type === 'boss_carpet') {
      drawBossCarpetConnector(S.stairs[i - 1], st, ox, oy);
    }
  }
  // 2패스: 각 계단 상판 + 알파벳 아이템 + 문턱 대기 미니 보스 렌더
  for (let i = minI; i <= maxI; i++) {
    const st = S.stairs[i];
    if (st.type === 'boss_carpet') {
      drawBossCarpetStair(st, ox, oy, i === S.floor + 1);
      if (st.index > 0 && st.index % BOSS_INTERVAL === 0 && shouldShowWaitingMiniBoss(st.index)) {
        drawWaitingMiniBoss(getBossTypeForFloor(st.index), Math.round(ox + st.x), Math.round(oy + st.y), S.tickCount);
      }
    } else {
      drawStair(st, ox, oy, i === S.floor + 1, isTele && i > S.floor && i <= S.floor + wSteps);
    }
    if (st.breakLetter) drawBreakLetterItem(st, ox, oy);
  }
  // 3패스: 졸개 (1.5배 · 위 계단부터 아래로 = 화면 아래 졸개가 앞)
  drawStairEnemies(S.stairs, minI, maxI, ox, oy, S.floor + 1);
  S.afterimages.forEach((img) => {
    const ax = ox + img.x, ay = oy + img.y;
    if (img.kind === 'fever') {
      // 픽셀 불꽃 잔상 (팔레트 단계 교체, 알파 금지)
      const outer = img.life > 8 ? PAL.redBright : PAL.redMid;
      const core = img.life > 8 ? PAL.goldBright : (img.life > 4 ? PAL.goldMid : PAL.redBright);
      const h = img.life > 4 ? 28 : 18;
      rect(ax - 9, ay - h - 2, 18, h, outer);
      rect(ax - 5, ay - h + 4, 10, Math.max(6, h - 8), core);
      rect(ax - 3, ay - h - 6, 6, 4, PAL.goldBright);
    } else {
      const col = img.life > 5 ? PAL.blueBright : PAL.goldMid;
      rect(ax - 8, ay - 30, 16, 28, col);
      rect(ax - 4, ay - 26, 8, 20, PAL.flash);
    }
  });
  const heroScale = VIEWPORT_CFG.heroScale || 1; // 도사는 계단보다 한 단계 크게 (발밑 기준 확대, 판정 좌표 불변)
  LightningDashFX.drawAura(ox, oy, 'back', heroScale);
  drawRaymanHero(ox + S.player.x, oy + S.player.y, heroScale);
  LightningDashFX.drawAura(ox, oy, 'front', heroScale);
  // (기존 지그재그 사각형 번개 drawLightningBolt는 pixelfx thunderclap/lightning-strike로 대체되어 그리지 않음)
  drawShieldShards(ox, oy);
  PixelFX.render(ox, oy);
  LightningDashFX.draw(ox, oy);

  ctx.restore();
  BulletImpactFX.drawWorld(ox, oy, anchorX, anchorY, zoom);

  // HUD (PC 480×360 컴팩트 42px 바 / 모바일 360×H Safe Area + 60px 바)
  const ht = VIEW.hudTop;
  const isPC = VIEW.isPC;
  if (ht > 0) rect(0, 0, W, ht, PAL.void);
  const hudH = isPC ? 42 : 60;
  rect(0, ht, W, hudH, PAL.void); rect(0, ht + hudH, W, 2, S.feverTimer > 0 ? PAL.goldMid : PAL.bgLight);

  const tBarY = ht + (isPC ? 6 : 10), tBarH = isPC ? 10 : 14;
  const fBarY = ht + (isPC ? 18 : 28), fBarH = isPC ? 4 : 6;
  const textY = ht + (isPC ? 36 : 51);
  rect(12, tBarY, W - 24, tBarH, PAL.bgDark);
  rect(12, tBarY, Math.max(0, Math.round((S.timeGauge / 100) * (W - 24))), tBarH, S.feverTimer > 0 ? PAL.flameMid : S.timeGauge < 25 ? PAL.trapMid : PAL.goldMid);
  if (S.feverTimer > 0) {
    ctx.font = isPC ? "10px 'SBEmoji12', 'DazelDS15', monospace" : "10px 'SBEmoji12', 'DazelDS15', monospace";
    ctx.textAlign = 'center'; ctx.fillStyle = PAL.white;
    ctx.fillText('🔥 TIME FREEZE', W / 2, tBarY + (isPC ? 8 : 11));
  }
  rect(12, fBarY, W - 24, fBarH, PAL.bgDark);
  rect(12, fBarY, Math.round(Math.min(1, S.feverTimer > 0 ? S.feverTimer / FEVER_DURATION : S.feverGauge / 100) * (W - 24)), fBarH, S.feverTimer > 0 ? PAL.goldHi : PAL.cyanMid);

  ctx.font = isPC ? "11px 'SBEmoji12', 'DazelDS15', monospace" : "13px 'SBEmoji12', 'DazelDS15', monospace";
  ctx.textAlign = 'left'; ctx.fillStyle = PAL.white;
  ctx.fillText(`${S.floor}F`, 12, textY);
  ctx.fillStyle = PAL.flameMid; ctx.fillText(`🥊${S.kickKOs}`, isPC ? 74 : 66, textY);
  ctx.textAlign = 'center'; ctx.fillStyle = PAL.stairTop; ctx.fillText(`${S.combo} COMBO`, W / 2 + (isPC ? 0 : 10), textY);
  ctx.textAlign = 'right'; ctx.fillStyle = PAL.goldMid; ctx.fillText(`${S.gold}G`, W - 12, textY);

  drawShieldHUD();
  drawBreakHUD();
  drawFeverBanner();
  drawBossCountdownBanner();
  drawBannerAndBorder();
  drawPCKeyGuide();
  drawFeverFrame();

  // 번개 돌진 시작 1프레임 번개 플래시 (PAL 밝은 노랑/흰색, 정확히 1프레임)
  if (S.lightningFlashFrames > 0) {
    rect(0, 0, W, H, PAL.goldHi);
    rect(24, 0, W - 48, H, PAL.white);
    S.lightningFlashFrames--;
  }

  // 사망 피격 1~2프레임 붉은/흰색 플래시 (PAL 단색, 알파 금지)
  if (S.state === 'DYING' && S.dying.flashFrames > 0) {
    rect(0, 0, W, H, S.dying.flashFrames === 2 ? PAL.white : PAL.trapMid);
    S.dying.flashFrames--;
  }
}

// =====================================================================
// 15. PANEL & INPUT WIRING (80ms CHORD PRIORITY FOR MANUAL LIGHTNING)
// =====================================================================
function updateLightningButtonUI() {
  if (!btnLightning || !lightningFill || !lightningLabel) return;
  const pct = Math.max(0, Math.min(100, Math.floor((S.lightningGauge / LIGHTNING_CFG.chargeMax) * 100)));
  const ready = S.state === 'PLAYING' && S.lightningGauge >= LIGHTNING_CFG.chargeMax;
  btnLightning.classList.toggle('ready', ready);
  btnLightning.setAttribute('aria-disabled', ready ? 'false' : 'true');
  lightningFill.style.height = `${pct}%`;
  lightningFill.classList.toggle('empty', pct <= 0);
  lightningLabel.textContent = ready ? 'DASH' : `${pct}%`;
}

function updatePanel() {
  document.getElementById('readDrain').textContent = `${getDrainPerSec().toFixed(2)} /s`;
  document.getElementById('readRecover').textContent = `+${getRecoveryPerStep().toFixed(2)}`;
  document.getElementById('readKickKO').textContent = `${S.kickKOs} KO`;
  document.getElementById('readBossBest').textContent = `${S.bossKOs} / ${S.bestFloor}F`;
  updateLightningButtonUI();
}

function selectTrait(id) {
  S.selectedTrait = id;
  traitCards.forEach((c) => c.classList.toggle('selected', c.dataset.trait === id));
}
traitCards.forEach((c) => c.addEventListener('click', () => { ensureAudio(); selectTrait(c.dataset.trait); }));

btnStart.addEventListener('click', (e) => { e.preventDefault(); startGame(); });
btnRestart.addEventListener('click', (e) => { e.preventDefault(); startGame(); });
const launchBossTest = (type) => {
  if (typeof window !== 'undefined' && window.innerWidth <= 820 && balancePanel) balancePanel.classList.add('collapsed');
  S.cardUI = createEmptyCardUI();
  startBossStage(type);
};
if (btnTestBoss0) btnTestBoss0.addEventListener('click', () => launchBossTest('gold_toad'));
btnTestBoss1.addEventListener('click', () => launchBossTest('iron_giant'));
btnTestBoss2.addEventListener('click', () => launchBossTest('slime_king'));
btnTestBoss3.addEventListener('click', () => launchBossTest('bomb_lord'));

if (btnTestForkCard) {
  btnTestForkCard.addEventListener('click', () => {
    ensureAudio();
    if (balancePanel) balancePanel.classList.add('collapsed');
    if (S.state === 'START' || S.state === 'GAMEOVER') startGame();
    // 첫 갈림길(FORK_OFFSET) 계단까지 미리 생성해 직전 층에서 갈림길 카드 UI를 즉시 시연
    while (S.stairs.length <= FORK_OFFSET + 6) S.stairs.push(createStair(S.stairs.length));
    S.floor = FORK_OFFSET - 1;
    const cur = S.stairs[S.floor];
    const forkStair = S.stairs[FORK_OFFSET];
    if (cur && forkStair) {
      forkStair.chosen = null;
      S.player.x = cur.x; S.player.y = cur.y; S.cam.x = cur.x; S.cam.y = cur.y;
      openForkChoice(forkStair, 0);
    }
  });
}
if (btnTestBossShop) {
  btnTestBossShop.addEventListener('click', () => {
    ensureAudio();
    if (balancePanel) balancePanel.classList.add('collapsed');
    if (S.state === 'START' || S.state === 'GAMEOVER') startGame();
    S.floor = Math.max(S.floor, BOSS_INTERVAL);
    S.gold = Math.max(S.gold, 120);
    S.timeGauge = Math.min(S.timeGauge, 65);
    S.isBossShop = true;
    openShop();
  });
}

function flushPendingDir() {
  const d = pendingDir;
  clearPendingDir();
  if (d !== 0 && S.state === 'PLAYING') handleStepInput(d);
}

// ◀ + ▶ 동시 입력(80ms 이내) 우선 판정: 번개 돌진 발동 시 일반 이동 실수로 판정되지 않도록 분리
function dispatchDirInput(dx, nowMs = (typeof performance !== 'undefined' ? performance.now() : Date.now())) {
  ensureAudio();
  if (dx === -1) heldDirs.left = true;
  else if (dx === 1) heldDirs.right = true;

  if (S.state === 'FORK_CHOICE') {
    clearPendingDir();
    selectCardUIIndex(dx === -1 ? 0 : 1);
    return;
  }
  if (S.state === 'SHOP') {
    clearPendingDir();
    const len = S.cardUI.cards.length;
    if (len > 0 && S.cardUI.pickedIdx < 0) {
      S.cardUI.selectedIdx = (S.cardUI.selectedIdx + (dx < 0 ? len - 1 : 1)) % len;
      SFX.step(2);
    }
    return;
  }

  if (S.state === 'PLAYING' && S.lightningGauge >= LIGHTNING_CFG.chargeMax) {
    const oppHeld = (dx === -1 && heldDirs.right) || (dx === 1 && heldDirs.left);
    const oppPending = pendingDir === -dx && (nowMs - pendingDirTime) <= LIGHTNING_CFG.chordWindowMs;
    if (oppHeld || oppPending) {
      clearPendingDir();
      triggerManualLightningDash();
      return;
    }
    if (pendingDir === dx) {
      flushPendingDir();
      if (S.state !== 'PLAYING' || S.lightningGauge < LIGHTNING_CFG.chargeMax) {
        if (S.state === 'PLAYING') handleStepInput(dx);
        return;
      }
    }
    pendingDir = dx;
    pendingDirTime = nowMs;
    pendingDirTimer = setTimeout(flushPendingDir, LIGHTNING_CFG.chordWindowMs);
    return;
  }

  clearPendingDir();
  handleStepInput(dx);
}

function releaseDirInput(dx) {
  if (dx === -1) heldDirs.left = false;
  else if (dx === 1) heldDirs.right = false;
}

function bindDir(el, dx) {
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.classList.add('pressed'); dispatchDirInput(dx); });
  const up = () => { el.classList.remove('pressed'); releaseDirInput(dx); };
  el.addEventListener('pointerup', up); el.addEventListener('pointerleave', up); el.addEventListener('pointercancel', up);
}
bindDir(btnLeft, -1);
bindDir(btnRight, 1);

// 하단 중앙 ⚡ 번개 버튼 터치/클릭 발동 (좌/우 방향 버튼과 완전 분리, 충전 중 터치는 무반응)
if (btnLightning) {
  btnLightning.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (S.state === 'DYING') { trySkipDying(); return; }
    if (S.state === 'SHOP' || S.state === 'FORK_CHOICE') {
      selectCardUIIndex(S.cardUI.selectedIdx);
      return;
    }
    if (S.state !== 'PLAYING' || S.lightningGauge < LIGHTNING_CFG.chargeMax) return;
    btnLightning.classList.add('pressed');
    ensureAudio();
    triggerManualLightningDash();
  });
  const upLightning = () => btnLightning.classList.remove('pressed');
  btnLightning.addEventListener('pointerup', upLightning);
  btnLightning.addEventListener('pointerleave', upLightning);
  btnLightning.addEventListener('pointercancel', upLightning);
}

// 캔버스 논리 좌표 변환 및 단청 카드 UI 포인터 호버/터치 선택
function clientToCanvasLogical(e) {
  if (!canvas || typeof canvas.getBoundingClientRect !== 'function') return null;
  const r = canvas.getBoundingClientRect();
  if (!r || r.width <= 0 || r.height <= 0) return null;
  return {
    x: ((e.clientX - r.left) / r.width) * W,
    y: ((e.clientY - r.top) / r.height) * H,
  };
}
if (canvas) {
  canvas.addEventListener('pointermove', (e) => {
    if ((S.state !== 'SHOP' && S.state !== 'FORK_CHOICE') || S.cardUI.pickedIdx >= 0) return;
    const pt = clientToCanvasLogical(e);
    if (!pt) return;
    const hit = hitTestCardUI(pt.x, pt.y);
    if (hit && hit.kind === 'card') S.cardUI.selectedIdx = hit.index;
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (S.state !== 'SHOP' && S.state !== 'FORK_CHOICE') return;
    const pt = clientToCanvasLogical(e);
    if (!pt) return;
    const hit = hitTestCardUI(pt.x, pt.y);
    if (!hit) return;
    e.preventDefault();
    if (hit.kind === 'refill') buyShopRefill();
    else if (hit.kind === 'card') selectCardUIIndex(hit.index);
  });
}

// 사망 연출(DYING) 중 0.60초 이후 게임 화면 터치 시 즉시 게임오버 창으로 스킵
if (viewportWrap) {
  viewportWrap.addEventListener('pointerdown', (e) => {
    if (S.state === 'DYING' && trySkipDying()) e.preventDefault();
  });
}

window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) e.preventDefault();
  if (e.repeat) return;

  if (S.state === 'START') {
    if (code === 'Digit1') { selectTrait('guardian'); return; }
    if (code === 'Digit2') { selectTrait('speed'); return; }
    if (code === 'Digit3') { selectTrait('midas'); return; }
    if (['Space', 'Enter', 'ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'KeyJ', 'KeyL'].includes(code)) startGame();
    return;
  }
  if (S.state === 'DYING') {
    if (['Space', 'Enter', 'KeyR', 'ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'KeyJ', 'KeyL'].includes(code)) trySkipDying();
    return;
  }
  if (S.state === 'GAMEOVER') {
    if (S.gameOverLockout <= 0 && ['Space', 'Enter', 'KeyR', 'ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'KeyJ', 'KeyL'].includes(code)) startGame();
    return;
  }
  if (S.state === 'FORK_CHOICE') {
    if (code === 'Digit1' || code === 'ArrowLeft' || code === 'KeyA' || code === 'KeyJ') selectCardUIIndex(0);
    else if (code === 'Digit2' || code === 'ArrowRight' || code === 'KeyD' || code === 'KeyL') selectCardUIIndex(1);
    else if (code === 'Space' || code === 'Enter') selectCardUIIndex(S.cardUI.selectedIdx);
    return;
  }
  if (S.state === 'SHOP') {
    if (code === 'Digit1' && S.cardUI.cards[0]) selectCardUIIndex(0);
    else if (code === 'Digit2' && S.cardUI.cards[1]) selectCardUIIndex(1);
    else if (code === 'Digit3' && S.cardUI.cards[2]) selectCardUIIndex(2);
    else if (code === 'ArrowLeft' || code === 'KeyA' || code === 'KeyJ') {
      const len = S.cardUI.cards.length;
      if (len > 0 && S.cardUI.pickedIdx < 0) S.cardUI.selectedIdx = (S.cardUI.selectedIdx + len - 1) % len;
    } else if (code === 'ArrowRight' || code === 'KeyD' || code === 'KeyL') {
      const len = S.cardUI.cards.length;
      if (len > 0 && S.cardUI.pickedIdx < 0) S.cardUI.selectedIdx = (S.cardUI.selectedIdx + 1) % len;
    } else if (code === 'Space' || code === 'Enter') {
      selectCardUIIndex(S.cardUI.selectedIdx);
    } else if (code === 'KeyR') {
      buyShopRefill();
    }
    return;
  }
  if (S.state === 'PLAYING' && (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') && S.lightningGauge >= LIGHTNING_CFG.chargeMax) {
    ensureAudio();
    triggerManualLightningDash();
    return;
  }
  if (S.state === 'PLAYING' || S.state === 'BOSS_FIGHT') {
    if (code === 'ArrowLeft' || code === 'KeyA' || code === 'KeyJ') {
      btnLeft.classList.add('pressed'); dispatchDirInput(-1);
    } else if (code === 'ArrowRight' || code === 'KeyD' || code === 'KeyL') {
      btnRight.classList.add('pressed'); dispatchDirInput(1);
    } else if (code === 'KeyR') {
      startGame();
    }
  }
});

window.addEventListener('keyup', (e) => {
  const code = e.code;
  if (code === 'ArrowLeft' || code === 'KeyA' || code === 'KeyJ') {
    btnLeft.classList.remove('pressed'); releaseDirInput(-1);
  } else if (code === 'ArrowRight' || code === 'KeyD' || code === 'KeyL') {
    btnRight.classList.remove('pressed'); releaseDirInput(1);
  }
});

btnShopRefill.addEventListener('click', () => { buyShopRefill(); });

btnGrayscale.addEventListener('click', () => {
  const on = viewportWrap.classList.toggle('grayscale-on');
  btnGrayscale.classList.toggle('active', on);
  btnGrayscale.textContent = on ? '👁️ 흑백 명도 검수: ON' : '👁️ 흑백 명도 검수: OFF';
});
btnMute.addEventListener('click', () => {
  const muted = toggleMute(); btnMute.textContent = muted ? '🔇 사운드: OFF' : '🔊 사운드: ON';
});
if (btnVib) {
  btnVib.addEventListener('click', () => { toggleVibration(); });
}
if (btnLight) {
  btnLight.addEventListener('click', () => { toggleLighting(); });
}
if (btnDevMenu && topBar) {
  btnDevMenu.addEventListener('click', () => {
    const open = topBar.classList.toggle('expanded');
    btnDevMenu.setAttribute('aria-expanded', open ? 'true' : 'false');
    btnDevMenu.classList.toggle('active', open);
    syncViewport();
  });
}
btnTogglePanel.addEventListener('click', () => balancePanel.classList.toggle('collapsed'));

const slD0 = document.getElementById('slD0'), slBase = document.getElementById('slBase'),
      slR0 = document.getElementById('slR0'), slRmax = document.getElementById('slRmax'),
      slLate = document.getElementById('slLate');
function syncSliders() {
  balance.D0 = parseFloat(slD0.value); balance.base = parseFloat(slBase.value);
  balance.R0 = parseFloat(slR0.value); balance.Rmax = parseFloat(slRmax.value);
  balance.lateBase = parseFloat(slLate.value);
  document.getElementById('valD0').textContent = balance.D0.toFixed(1);
  document.getElementById('valBase').textContent = balance.base.toFixed(4);
  document.getElementById('valR0').textContent = balance.R0.toFixed(1);
  document.getElementById('valRmax').textContent = balance.Rmax.toFixed(1);
  document.getElementById('valLate').textContent = balance.lateBase.toFixed(4);
  updatePanel();
}
[slD0, slBase, slR0, slRmax, slLate].forEach((s) => s.addEventListener('input', syncSliders));
document.getElementById('btnResetBalance').addEventListener('click', () => {
  slD0.value = '18'; slBase.value = '1.0026'; slR0.value = '4.2'; slRmax.value = '9.0'; slLate.value = '1.0005'; syncSliders();
});

// =====================================================================
// 16. MAIN LOOP
// =====================================================================
// ---------------------------------------------------------------------
// 렌더 보간 — 로직은 고정 60Hz, 그리기는 화면 주사율(90·120·144Hz)에 맞춰
// 직전 스텝(prev)과 현재 스텝(curr) 사이를 선형 보간해서 끊김을 없앤다.
// 대상: 플레이어, 카메라, 보스 폭탄(boss.bombs), 이펙트 투사체(PixelFX.projectiles)
// 위치가 급변하는 순간(재시작·보스 진입/복귀·번개 돌진)은 requestInterpSnap()으로 prev = curr 스냅.
// ---------------------------------------------------------------------
const INTERP_SNAP_DIST = STEP_X * 3; // 한 고정 스텝에 이보다 크게 움직이면 순간이동으로 보고 보간하지 않음
const interp = { snap: true, px: 0, py: 0, cx: 0, cy: 0 };

function requestInterpSnap() { interp.snap = true; }

function forEachInterpObject(fn) {
  for (const b of boss.bombs) fn(b);
  for (const pr of PixelFX.projectiles) fn(pr);
  for (const o of LightningDashFX.interpObjects()) fn(o);
  for (const o of BulletImpactFX.interpObjects()) fn(o);
  if (S.cardUI && S.cardUI.active && S.cardUI.cards) {
    for (const c of S.cardUI.cards) fn(c);
  }
}

function captureInterpPrev() {
  interp.px = S.player.x; interp.py = S.player.y;
  interp.cx = S.cam.x; interp.cy = S.cam.y;
  forEachInterpObject((o) => { o.prevX = o.x; o.prevY = o.y; });
}

function lerpOrSnap(prev, curr, a) {
  return Math.abs(curr - prev) > INTERP_SNAP_DIST ? curr : prev + (curr - prev) * a;
}

function renderInterpolated(a) {
  const p = S.player, c = S.cam;
  const px = p.x, py = p.y, cx = c.x, cy = c.y;
  p.x = lerpOrSnap(interp.px, px, a); p.y = lerpOrSnap(interp.py, py, a);
  c.x = lerpOrSnap(interp.cx, cx, a); c.y = lerpOrSnap(interp.cy, cy, a);
  const saved = [];
  forEachInterpObject((o) => {
    if (o.prevX === undefined) return; // 이번 스텝에 새로 생긴 객체는 현재 위치 그대로
    saved.push(o, o.x, o.y);
    o.x = lerpOrSnap(o.prevX, o.x, a); o.y = lerpOrSnap(o.prevY, o.y, a);
  });
  try {
    render();
  } finally {
    p.x = px; p.y = py; c.x = cx; c.y = cy;
    for (let i = 0; i < saved.length; i += 3) { saved[i].x = saved[i + 1]; saved[i].y = saved[i + 2]; }
  }
}

let lastTime = 0, acc = 0;
function loop(ts) {
  if (!lastTime) lastTime = ts;
  let dt = Math.min(0.1, (ts - lastTime) / 1000);
  lastTime = ts;
  acc += dt;
  while (acc >= FIXED_DT) { captureInterpPrev(); updateFixed(FIXED_DT); acc -= FIXED_DT; }
  if (interp.snap) { captureInterpPrev(); interp.snap = false; }
  renderInterpolated(acc / FIXED_DT);
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------------
// 가로(PC 480×360 4:3 정수 배율) / 세로(모바일·태블릿 Flex Column 360×Adaptive H) 자동 전환 동기화
// ---------------------------------------------------------------------
let _panelAutoCollapsed = false;
let _viewportModeInit = false;

function readSafeAreaInsets() {
  let top = 0, bottom = 0;
  try {
    if (safeAreaProbe && typeof window.getComputedStyle === 'function') {
      const cs = window.getComputedStyle(safeAreaProbe);
      top = parseFloat(cs.paddingTop) || 0;
      bottom = parseFloat(cs.paddingBottom) || 0;
    }
  } catch (e) {}
  return { top, bottom };
}

function syncViewport() {
  const prevW = W;
  const prevH = H;
  const prevIsPC = VIEW.isPC;
  const winW = (typeof window !== 'undefined' && window.innerWidth) || 360;
  const winH = (typeof window !== 'undefined' && window.innerHeight) || 800;
  const mode = detectViewportMode(winW, winH, _viewportModeInit ? VIEW.mode : null);
  _viewportModeInit = true;
  const isPC = mode === 'pc';

  try {
    if (document.body && document.body.classList) {
      document.body.classList.toggle('mode-pc', isPC);
      document.body.classList.toggle('mode-mobile', !isPC);
    }
  } catch (e) {}

  // 최초 로드 시 밸런스 패널을 접어 게임 화면 시야를 가리지 않음
  if (!_panelAutoCollapsed && balancePanel) {
    balancePanel.classList.add('collapsed');
    _panelAutoCollapsed = true;
  }

  let res;
  if (isPC) {
    // 가로 화면(innerWidth > innerHeight): 480×360 (4:3) 정수 배율 우선 중앙 정렬
    res = resizeLogicalCanvas(winW, winH, 0, 0, 'pc');
    if (cabinetEl && cabinetEl.style) {
      const nextW = `${res.cssW}px`;
      const nextH = `${res.cssH}px`;
      if (cabinetEl.style.width !== nextW) cabinetEl.style.width = nextW;
      if (cabinetEl.style.height !== nextH) cabinetEl.style.height = nextH;
    }
  } else {
    // 세로 화면(innerHeight >= innerWidth): Flex Column으로 상단 툴바·하단 조작부를 캔버스 밖으로 완전 분리
    // 1) 세로 태블릿(예: 800×1000)처럼 캔버스 영역 종횡비가 360:640보다 넓으면 캐비닛 폭을 9:16에 맞춰 비율 왜곡·내부 여백 0px 유지
    let availW = winW;
    let availH = winH;
    let ctrlH = 0;
    try {
      if (workspaceEl && typeof workspaceEl.getBoundingClientRect === 'function') {
        const wr = workspaceEl.getBoundingClientRect();
        if (wr && wr.width > 10 && wr.height > 10) {
          availW = wr.width;
          availH = wr.height;
        }
      }
      if (controlsRow && typeof controlsRow.getBoundingClientRect === 'function') {
        const cr = controlsRow.getBoundingClientRect();
        if (cr && cr.height > 0) ctrlH = cr.height;
      }
    } catch (e) {}

    const estCanvasH = Math.max(200, availH - ctrlH);
    // 세로 모드 논리 폭은 360~600 가변(palette.js computeMobileLogicalSize) → 캐비닛 최대 폭도 MOBILE_W_MAX:640 비율까지 허용
    const maxPortraitW = Math.floor(estCanvasH * (MOBILE_W_MAX / MIN_H));
    if (cabinetEl && cabinetEl.style) {
      if (availW > maxPortraitW + 1) {
        const nextW = `${maxPortraitW}px`;
        if (cabinetEl.style.width !== nextW) cabinetEl.style.width = nextW;
        if (cabinetEl.style.height !== '100%') cabinetEl.style.height = '100%';
      } else {
        if (cabinetEl.style.width) cabinetEl.style.width = '';
        if (cabinetEl.style.height) cabinetEl.style.height = '';
      }
    }

    // 2) 실제 캔버스 표시 영역(viewportWrap)의 종횡비(rect.height / rect.width)에 맞춰 H = 360 × (vh / vw) (640~820 클램프)
    let vw = Math.min(availW, maxPortraitW);
    let vh = estCanvasH;
    try {
      if (viewportWrap && typeof viewportWrap.getBoundingClientRect === 'function') {
        const r = viewportWrap.getBoundingClientRect();
        if (r && r.width > 10 && r.height > 10) {
          vw = r.width;
          vh = r.height;
        }
      }
    } catch (e) {}

    const safe = readSafeAreaInsets();
    // Flex Column 상단 툴바와 Safe Area padding-top이 .app-shell에서 분리되므로 캔버스 내부 hudTop = 0
    res = resizeLogicalCanvas(vw, vh, 0, safe.bottom, 'mobile');
  }

  // 가로↔세로 전환 시 기존 생성된 계단의 수직 간격(STEP_Y)도 함께 보정
  if (prevIsPC !== res.isPC && S.stairs && S.stairs.length > 0) {
    const sy = getActiveStepY();
    for (let i = 0; i < S.stairs.length; i++) S.stairs[i].y = -i * sy;
    const cur = S.stairs[S.floor];
    if (cur && S.state !== 'DYING') {
      S.player.y = cur.y;
      S.cam.y = cur.y;
    }
  }
  if (res.w !== prevW || res.h !== prevH || prevIsPC !== res.isPC) {
    if (S.cardUI && S.cardUI.active) syncCardUILayout(true);
    requestInterpSnap();
  }
  return res;
}

try {
  const scheduleSync = () => {
    syncViewport();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => syncViewport());
  };
  // 리사이즈·회전·주소창 변화: 즉시 1회 + 다음 프레임 1회 + 레이아웃 안정 후(180ms) 1회 → 중간 크기로 찌그러진 채 남지 않게
  let settleTimer = 0;
  const scheduleSettled = () => {
    scheduleSync();
    if (settleTimer) clearTimeout(settleTimer);
    settleTimer = setTimeout(() => { settleTimer = 0; syncViewport(); }, 180);
  };
  window.addEventListener('resize', scheduleSettled);
  window.addEventListener('orientationchange', scheduleSettled);
  if (typeof window !== 'undefined' && window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
    window.visualViewport.addEventListener('resize', scheduleSettled);
  }
} catch (e) {}

syncViewport();
ensureStairs();
S.player.x = S.stairs[0].x;
S.player.y = S.stairs[0].y;
S.player.dir = S.stairs[1].dirFromPrev;
S.cam.x = S.player.x;
S.cam.y = S.player.y;
updateVibButtonUI();
updateLightButtonUI();
updatePanel();
initSprites();
requestAnimationFrame(loop);

export {
  DYING_CFG,
  Lighting,
  Sprites,
  buyShopRefill,
  requestInterpSnap,
  clearPendingDir,
  collectBreakLetter,
  dispatchDirInput,
  drawBossDungeonArch,
  drawBreakHUD,
  drawFeverFrame,
  drawShieldShards,
  drawSpriteFrame,
  finalizeGameOver,
  flashBorder,
  gameOverOverlay,
  getWorldZoom,
  handleStepInput,
  initSprites,
  notifyShieldBroken,
  openForkChoice,
  openShop,
  releaseDirInput,
  render,
  selectCardUIIndex,
  shopOverlay,
  showBanner,
  startGame,
  startOverlay,
  syncViewport,
  toggleLighting,
  toggleVibration,
  triggerGameOver,
  triggerManualLightningDash,
  trySkipDying,
  updateFixed,
  updateLightningButtonUI,
  updatePanel,
  vibrate,
};
