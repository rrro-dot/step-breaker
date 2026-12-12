// game.js — 공유 런 상태(S), 계단 생성, 전투, 상점, 고정 스텝 업데이트, 입력, 메인 루프 (엔트리)
import { H, PAL, W, ctx, rect } from './palette.js';
import { BOSS_INTERVAL, FORK_INTERVAL, FORK_OFFSET, SHOP_FIRST, SHOP_INTERVAL, getBossTypeAt, CRUMBLE_LIMIT, FIXED_DT, SKILL_POOL, STEP_X, STEP_Y, balance, getDrainPerSec, getGoldMult, getRecoveryPerStep, getWarpSteps } from './balance.js';
import { SFX, ensureAudio, toggleMute } from './audio.js';
import { PixelFX, drawBackground, drawBannerAndBorder, drawRaymanHero, drawStair } from './pixelfx.js';
import { boss, exitBossToStairs, finishBossStage, handleBossInput, renderBossArena, startBossStage } from './boss.js';

// ---------------------------------------------------------------------
// 공유 런 상태(S) — 여러 모듈이 읽고 쓰는 런 상태. 아래 6. GAME STATE에서 원래 순서대로 초기화됨
// ---------------------------------------------------------------------
export const S = {};

const viewportWrap = document.getElementById('viewportWrap');
const startOverlay = document.getElementById('startOverlay');
const shopOverlay = document.getElementById('shopOverlay');
const gameOverOverlay = document.getElementById('gameOverOverlay');
const balancePanel = document.getElementById('balancePanel');

const btnStart = document.getElementById('btnStart');
const btnRestart = document.getElementById('btnRestart');
const btnLeft = document.getElementById('btnLeft');
const btnRight = document.getElementById('btnRight');
const btnShopRefill = document.getElementById('btnShopRefill');
const btnGrayscale = document.getElementById('btnGrayscale');
const btnMute = document.getElementById('btnMute');
const btnTogglePanel = document.getElementById('btnTogglePanel');
const btnTestBoss1 = document.getElementById('btnTestBoss1');
const btnTestBoss2 = document.getElementById('btnTestBoss2');
const traitCards = Array.from(document.querySelectorAll('.trait-card'));

// =====================================================================
// 6. GAME STATE
// =====================================================================
S.state = 'START';
// START | PLAYING | AUTO_MOVE | SHOP | BOSS_INTRO | BOSS_FIGHT | BOSS_OUTRO | GAMEOVER
S.selectedTrait = 'guardian';
S.bestFloor = 0;
try { S.bestFloor = parseInt(localStorage.getItem('step_breaker_v91_best') || '0', 10) || 0; } catch (e) {}

S.stairs = [];
S.floor = 0;
S.combo = 0;
S.maxCombo = 0;
S.gold = 0;
S.kickKOs = 0;
S.bossKOs = 0;
S.timeGauge = 100;
S.feverGauge = 0;
S.feverTimer = 0;
S.hasStartedClimbing = false;
S.targetFlagFloor = S.bestFloor > 0 ? S.bestFloor : 20;
S.flagPassed = false;
S.gameOverLockout = 0;

S.builds = { lightning: 0, shieldUpgrade: 0, shockwave: 0, steelBoots: 0, bowlingKick: 0, vampKick: 0 };
S.shieldStacks = 0;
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
S.landingInputGrace = 0;
S.landingTimerGrace = 0;
S.showNextArrowHighlight = false;
S.autoMove = { remaining: 0, interval: 0.055, timer: 0, stepIdx: 0 };
S.afterimages = [];
S.borderFlash = { color: PAL.cyanMid, timer: 0, max: 0.3 };
S.banner = { text: '', sub: '', bg: PAL.cyanMid, fg: PAL.void, timer: 0 };

S.player = { x: 0, y: 0, dir: 1, animState: 'IDLE', animTimer: 0, stepParity: 0, hitFlash: 0, lungeX: 0 };
S.cam = { x: 0, y: 0, shake: 0, punchX: 0, punchY: 0 };
S.hitStopTimer = 0;
S.tickCount = 0;

// =====================================================================
// 7. HELPERS & STAIR GENERATION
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

function createStair(idx) {
  if (idx === 0) return { index: 0, x: 0, y: 0, dirFromPrev: 1, type: 'normal', crack: 0, enemy: null, hourglass: false };
  const prev = S.stairs[idx - 1];

  if (idx % FORK_INTERVAL === FORK_OFFSET) {
    return {
      index: idx, x: prev.x - STEP_X, leftX: prev.x - STEP_X, rightX: prev.x + STEP_X,
      y: prev.y - STEP_Y, dirFromPrev: -1, type: 'fork', chosen: null, crack: 0, enemy: null, hourglass: false,
    };
  }

  let dir = prev.dirFromPrev;
  if (Math.random() < (idx < 6 ? 0.34 : 0.46)) dir = -dir;
  if (prev.x > STEP_X * 4) dir = -1;
  if (prev.x < -STEP_X * 4) dir = 1;

  let type = 'normal';
  if (idx >= SHOP_FIRST && (idx - SHOP_FIRST) % SHOP_INTERVAL === 0) type = 'gold'; // 상점 층 황금 계단
  else if (idx !== 4 && idx !== 7 && idx !== 11 && prev.type !== 'fork') {
    const r = Math.random();
    const crumbleP = S.forkSafeFloors > 0 ? 0 : (idx >= 16 ? 0.12 : 0);
    if (r < crumbleP) type = 'crumble';
    else if (r < crumbleP + 0.12) type = 'gold';
  }

  let enemy = null;
  if (idx === 4) enemy = makeEnemy('crate', 1);
  else if (idx === 7) enemy = makeEnemy('slime', 1);
  else if (idx === 11) enemy = makeEnemy('goblin', 2);
  else if (idx >= 14 && type === 'normal' && prev.type !== 'fork' && !prev.enemy) {
    const er = Math.random();
    if (er < 0.09) enemy = makeEnemy('goblin', 2);
    else if (er < 0.18) enemy = makeEnemy('slime', 1);
    else if (er < 0.25) enemy = makeEnemy('crate', 1);
  }

  let hourglass = false;
  if (idx === 9 || idx === 12) hourglass = true;
  else if (idx >= S.nextHourglassFloor && !enemy && type !== 'fork') {
    hourglass = true;
    S.nextHourglassFloor = idx + 10 + Math.floor(Math.random() * 5);
  }

  return { index: idx, x: prev.x + dir * STEP_X, y: prev.y - STEP_Y, dirFromPrev: dir, type, crack: 0, enemy, hourglass };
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
      if (prev.x > STEP_X * 4) dir = -1;
      if (prev.x < -STEP_X * 4) dir = 1;
      cur.dirFromPrev = dir; cur.x = prev.x + dir * STEP_X;
    }
  }
}

// =====================================================================
// 8. START / RESTART GAME
// =====================================================================
function startGame() {
  ensureAudio();
  S.stairs = [];
  S.floor = 0; S.combo = 0; S.maxCombo = 0; S.kickKOs = 0; S.bossKOs = 0;
  S.gold = S.selectedTrait === 'midas' ? 50 : 0;
  S.timeGauge = 100;
  S.feverGauge = S.selectedTrait === 'speed' ? 40 : 0;
  S.feverTimer = 0;
  S.hasStartedClimbing = false;

  S.builds = { lightning: 0, shieldUpgrade: 0, shockwave: 0, steelBoots: 0, bowlingKick: 0, vampKick: 0 };
  S.shieldStacks = S.selectedTrait === 'guardian' ? 2 : 0;
  S.shockwaveSteps = 0;
  S.forkRiskFloors = 0; S.forkSafeFloors = 0;
  S.nextShopFloor = SHOP_FIRST; S.nextBossFloor = BOSS_INTERVAL; S.nextHourglassFloor = 22;
  S.shopRefillUsed = false; S.isBossShop = false;

  S.targetFlagFloor = S.bestFloor > 0 ? S.bestFloor : 20;
  S.flagPassed = false;
  S.gameOverLockout = 0;
  S.crumbleTimer = 0; S.landingInputGrace = 0; S.landingTimerGrace = 0; S.showNextArrowHighlight = false;
  S.autoMove.remaining = 0; S.afterimages = [];
  S.borderFlash.timer = 0; S.banner.timer = 0; S.hitStopTimer = 0;
  PixelFX.clear();

  ensureStairs();
  S.player = { x: S.stairs[0].x, y: S.stairs[0].y, dir: S.stairs[1].dirFromPrev, animState: 'IDLE', animTimer: 0, stepParity: 0, hitFlash: 0, lungeX: 0 };
  S.cam = { x: S.player.x, y: S.player.y, shake: 0, punchX: 0, punchY: 0 };

  S.state = 'PLAYING';
  startOverlay.classList.add('hidden');
  shopOverlay.classList.add('hidden');
  gameOverOverlay.classList.add('hidden');
  updatePanel();
}

// =====================================================================
// 9. COMBAT (1-HIT NAKED vs 2-HIT ARMORED + 4 HIT REACTIONS)
// =====================================================================
function grantEnemyKORewards(kind, x, y, dx, wasHeavy) {
  S.kickKOs++;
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

  PixelFX.flyEnemy(x, y, dx, kind);
  PixelFX.burst(x, y - 14, 14, [PAL.white, PAL.goldHi, PAL.flameMid], -2.2);
  PixelFX.text(x, y - 36, wasHeavy ? `⏳ +${tBonus}% TIME!` : `+${gGain}G`, wasHeavy ? PAL.cyanMid : PAL.goldHi, wasHeavy);

  // Bowling Kick Synergy
  if (S.builds.bowlingKick > 0) {
    const range = 3 + (S.builds.bowlingKick - 1) * 2;
    let chained = 0;
    for (let i = S.floor + 2; i <= S.floor + 1 + range; i++) {
      const st = S.stairs[i];
      if (!st) break;
      if (st.enemy && st.enemy.hp > 0) {
        const ck = st.enemy.kind;
        st.enemy = null; S.kickKOs++; chained++;
        PixelFX.flyEnemy(st.x, st.y, dx, ck);
        PixelFX.impact(st.x, st.y - 12);
      }
      if (st.type === 'crumble') { st.type = 'gold'; chained++; }
    }
    if (chained > 0) PixelFX.text(x, y - 54, `🎳 볼링 ${chained}연쇄!`, PAL.cyanMid, true);
  }
}

function performRaymanAttack(targetStair, dx) {
  const e = targetStair.enemy;
  S.player.dir = dx;
  S.hitStopTimer = 0.07;
  S.cam.punchX = dx * 4; S.cam.punchY = -2; S.cam.shake = 5;
  S.player.lungeX = dx * 6;

  // 2-Hit Armored 1st Hit -> Flying Punch + Armor Shatter
  if (e.hp >= 2) {
    e.hp--;
    e.whiteFlash = 4; e.hurtTimer = 14; e.recoilX = dx * 6;
    S.player.animState = 'PUNCH'; S.player.animTimer = 8;
    SFX.clang();
    PixelFX.smear(S.player.x + dx * 12, S.player.y - 18, dx, false);
    PixelFX.impact(targetStair.x, targetStair.y - 14);
    PixelFX.armorShatter(targetStair.x, targetStair.y, dx);
    PixelFX.text(targetStair.x, targetStair.y - 38, 'CLANG!', PAL.white, true);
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
  PixelFX.smear(S.player.x + dx * 12, S.player.y - 16, dx, useKick);
  PixelFX.impact(targetStair.x, targetStair.y - 12);
  PixelFX.text(targetStair.x, targetStair.y - 34, wasHeavy ? 'KO!!' : (kind === 'crate' ? 'CRACK!' : 'POW!'), PAL.goldHi, true);
  grantEnemyKORewards(kind, targetStair.x, targetStair.y, dx, wasHeavy);

  // Steel Boots: 1-Hit instant climb!
  if (S.builds.steelBoots > 0 && !wasHeavy) {
    advanceOneStep(targetStair, false);
  }
  updatePanel();
}

// =====================================================================
// 10. CORE CLIMBING & FEVER MELT
// =====================================================================
function activateFever() {
  S.feverGauge = 0;
  S.feverTimer = 4.5;
  S.timeGauge = Math.min(100, S.timeGauge + 10);
  S.cam.shake = 6;
  SFX.fever();
  let melted = 0;
  for (let i = S.floor + 1; i < S.stairs.length; i++) {
    const st = S.stairs[i];
    if (st.enemy && st.enemy.hp >= 2) {
      st.enemy.hp = 1; st.enemy.meltedByFever = true; st.enemy.whiteFlash = 5; melted++;
    }
  }
  PixelFX.ring(S.player.x, S.player.y - 14, 150, [PAL.flameMid, PAL.goldHi]);
  showBanner('🔥 FEVER! +10% & TIME FREEZE', melted > 0 ? `전방 중갑 ${melted}마리 1-HIT 용해!` : '피버 중 모든 적 1타 돌파!', PAL.flameMid, PAL.white, 1.5);
}

function triggerShieldSave(fromCrumble) {
  S.shieldStacks--;
  S.hitStopTimer = 0.14;
  S.landingTimerGrace = 0.35;
  S.showNextArrowHighlight = true;
  S.player.hitFlash = 10;
  S.cam.shake = 6;
  SFX.shield();
  flashBorder(PAL.cyanMid, 0.35);
  PixelFX.ring(S.player.x, S.player.y - 16, 52, [PAL.white, PAL.cyanMid]);
  let sub = fromCrumble ? '붕괴 계단 방어!' : '현재 계단 유지 · 다음 화살표 확인!';
  if (S.builds.shieldUpgrade > 0) {
    for (let i = S.floor + 1; i <= S.floor + 10; i++) {
      if (S.stairs[i] && S.stairs[i].type !== 'fork') S.stairs[i].type = 'gold';
    }
    sub = '✨ 전방 10칸 황금 계단화!';
  }
  showBanner(`🛡️ 방패 발동! (남은 방패: ${S.shieldStacks})`, sub, PAL.cyanMid, PAL.void, 1.2);
  updatePanel();
}

function handleStepInput(dx) {
  ensureAudio();
  if (S.state === 'START') { startGame(); return; }
  if (S.state === 'GAMEOVER') { if (S.gameOverLockout <= 0) startGame(); return; }
  if (S.state === 'BOSS_FIGHT') { handleBossInput(dx); return; }
  if (S.state !== 'PLAYING') return;

  S.hasStartedClimbing = true;
  ensureStairs();

  const curStair = S.stairs[S.floor];
  const nextStair = S.stairs[S.floor + 1];

  // Fork Stair
  if (nextStair.type === 'fork') {
    if (curStair && curStair.type === 'crumble' && S.crumbleTimer > 0) {
      S.gold += Math.round(15 * getGoldMult());
    }
    S.crumbleTimer = 0; S.showNextArrowHighlight = false; S.landingInputGrace = 0; S.landingTimerGrace = 0;
    S.player.dir = dx;
    if (dx === -1) {
      nextStair.chosen = 'safe';
      reanchorAfterFork(nextStair.index, nextStair.leftX);
      S.timeGauge = Math.min(100, S.timeGauge + 35);
      S.forkSafeFloors = 6;
      SFX.hourglass();
      PixelFX.text(nextStair.x, nextStair.y - 34, '💚 안전 +35% TIME', PAL.mintMid, true);
    } else {
      nextStair.chosen = 'risk';
      reanchorAfterFork(nextStair.index, nextStair.rightX);
      const fg = Math.round(80 * getGoldMult());
      S.gold += fg;
      S.feverGauge = Math.min(100, S.feverGauge + 35);
      S.forkRiskFloors = 6;
      SFX.ko();
      PixelFX.text(nextStair.x, nextStair.y - 34, `💰 위험 +${fg}G`, PAL.goldHi, true);
    }
    advanceOneStep(nextStair, true);
    return;
  }

  const neededDir = nextStair.dirFromPrev;

  // Wrong Direction
  if (dx !== neededDir) {
    if (S.feverTimer > 0) {
      S.crumbleTimer = 0; S.showNextArrowHighlight = false; S.player.dir = neededDir;
      flashBorder(PAL.flameMid, 0.22);
      showBanner('🔥 피버 자동보정!', '오입력 자동 돌파', PAL.flameMid, PAL.white, 0.75);
      if (nextStair.enemy && nextStair.enemy.hp > 0) {
        const k = nextStair.enemy.kind; nextStair.enemy = null;
        SFX.ko(); grantEnemyKORewards(k, nextStair.x, nextStair.y, neededDir, false);
      }
      advanceOneStep(nextStair, false);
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
    triggerGameOver('잘못된 방향을 눌렀습니다!');
    return;
  }

  // Correct Direction -> Enemy Check
  if (nextStair.enemy && nextStair.enemy.hp > 0) {
    if (S.feverTimer > 0) {
      const k = nextStair.enemy.kind; nextStair.enemy = null;
      S.player.dir = dx; S.player.animState = 'KICK'; S.player.animTimer = 7;
      SFX.ko(); PixelFX.smear(S.player.x + dx * 12, S.player.y - 16, dx, true);
      grantEnemyKORewards(k, nextStair.x, nextStair.y, dx, false);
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
  S.floor = stair.index;
  S.player.x = stair.x; S.player.y = stair.y;
  S.player.stepParity = 1 - S.player.stepParity;
  S.player.animState = 'JUMP'; S.player.animTimer = 6;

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
    SFX.step(S.combo);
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

  // Lightning Dash (every 10 combo)
  if (S.builds.lightning > 0 && S.combo > 0 && S.combo % 10 === 0) {
    S.state = 'AUTO_MOVE';
    S.autoMove.remaining = getWarpSteps();
    S.autoMove.timer = 0.01; S.autoMove.stepIdx = 0;
    PixelFX.text(S.player.x, S.player.y - 40, '⚡ 번개 돌진!', PAL.cyanMid, true);
    ensureStairs(); updatePanel(); return;
  }

  // 100F Independent Boss Stage
  if (S.floor >= S.nextBossFloor) {
    const bType = getBossTypeAt(S.nextBossFloor);
    S.nextBossFloor += BOSS_INTERVAL;
    ensureStairs();
    startBossStage(bType);
    return;
  }

  // 50·150·250F Safe Zone Shop
  if (S.floor >= S.nextShopFloor) {
    S.nextShopFloor += SHOP_INTERVAL;
    S.isBossShop = false;
    openShop();
  }

  ensureStairs();
  updatePanel();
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

function openShop() {
  S.state = 'SHOP'; S.shopRefillUsed = false;
  document.getElementById('shopTitle').textContent = S.isBossShop ? `👑 보스 격파 보상 상점 (${S.floor}F)` : `${S.floor}층 안전 지대`;
  updateShopRefillUI();

  const pool = SKILL_POOL.slice().sort(() => Math.random() - 0.5);
  S.currentShopOffers = pool.slice(0, 3);
  const cardsEl = document.getElementById('shopCards');
  cardsEl.innerHTML = '';

  S.currentShopOffers.forEach((sk, idx) => {
    const curLv = sk.id === 'shield' ? S.shieldStacks : S.builds[sk.id];
    const lvText = sk.id === 'shield' ? `${curLv}→${curLv + 2}스택` : `Lv.${curLv}→${curLv + 1}`;
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'shop-card';
    btn.innerHTML = `
      <div class="shop-icon">${sk.icon}</div>
      <div style="flex:1;">
        <div class="shop-card-title"><span>[${idx + 1}] ${sk.name}</span><span class="mono" style="color:#ffd952;">${lvText}</span></div>
        <div class="shop-card-desc">${sk.desc(curLv)}</div>
      </div>
    `;
    btn.addEventListener('click', () => pickSkill(sk.id));
    cardsEl.appendChild(btn);
  });
  shopOverlay.classList.remove('hidden');
}

function pickSkill(id) {
  if (S.state !== 'SHOP') return;
  if (id === 'shield') { S.shieldStacks += 2; S.builds.shieldUpgrade++; }
  else S.builds[id]++;
  S.timeGauge = Math.min(100, S.timeGauge + 25);
  shopOverlay.classList.add('hidden');
  S.state = 'PLAYING';
  updatePanel();
}

function triggerGameOver(reason) {
  S.state = 'GAMEOVER'; S.gameOverLockout = 0.25; SFX.gameOver();
  if (S.floor > S.bestFloor) {
    S.bestFloor = S.floor;
    try { localStorage.setItem('step_breaker_v91_best', String(S.bestFloor)); } catch (e) {}
  }
  document.getElementById('goReason').textContent = reason;
  document.getElementById('goFloor').textContent = `${S.floor} F`;
  document.getElementById('goBest').textContent = `${S.bestFloor} F`;
  document.getElementById('goKickKO').textContent = `${S.kickKOs} KO`;
  document.getElementById('goBossKO').textContent = `${S.bossKOs} 처치`;
  document.getElementById('goGold').textContent = `${S.gold} G`;
  gameOverOverlay.classList.remove('hidden');
  updatePanel();
}

// =====================================================================
// 13. FIXED UPDATE LOOP (60Hz)
// =====================================================================
function updateFixed(dt) {
  S.tickCount++;
  if (S.gameOverLockout > 0) S.gameOverLockout = Math.max(0, S.gameOverLockout - dt);
  if (S.borderFlash.timer > 0) S.borderFlash.timer = Math.max(0, S.borderFlash.timer - dt);
  if (S.banner.timer > 0) S.banner.timer = Math.max(0, S.banner.timer - dt);
  if (S.hitStopTimer > 0) { S.hitStopTimer = Math.max(0, S.hitStopTimer - dt); return; }

  if (S.state === 'BOSS_INTRO') {
    boss.introTimer -= dt;
    boss.dropY += (260 - boss.dropY) * 0.22;
    if (boss.introTimer <= 0) { boss.dropY = 260; S.state = 'BOSS_FIGHT'; S.cam.shake = 8; SFX.hit(); }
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
    boss.timeLeft -= dt;
    if (boss.stunTimer > 0) boss.stunTimer = Math.max(0, boss.stunTimer - dt);
    if (boss.whiteFlash > 0) boss.whiteFlash--;
    if (boss.hurtShake > 0) boss.hurtShake--;
    if (boss.lightningBoltTimer > 0) boss.lightningBoltTimer--;
    if (S.feverTimer > 0) S.feverTimer = Math.max(0, S.feverTimer - dt);

    if (boss.type === 'iron_giant') {
      if (boss.guardTimer > 0) {
        boss.guardTimer -= dt;
        if (boss.guardTimer <= 0) { boss.guardSide = 0; boss.guardCooldown = 2.5; }
      } else {
        boss.guardCooldown -= dt;
        if (boss.guardCooldown <= 0) { boss.guardSide = Math.random() < 0.5 ? -1 : 1; boss.guardTimer = 2.2; SFX.clang(); }
      }
    } else {
      if (boss.phase === 'PARRY') {
        if (boss.telegraphTimer > 0) {
          boss.telegraphTimer -= dt;
          if (boss.telegraphTimer <= 0) {
            if (S.shieldStacks > 0) {
              S.shieldStacks--; boss.parryCount++; boss.attackPauseTimer = 0.45; SFX.shield();
              if (boss.parryCount >= 3) { boss.phase = 'GROGGY'; boss.groggyTimer = 3.2; boss.parryCount = 0; }
              updatePanel();
            } else {
              boss.timeLeft = Math.max(0, boss.timeLeft - 1.5); boss.attackPauseTimer = 0.55;
              S.cam.shake = 8; SFX.hit(); flashBorder(PAL.trapMid, 0.25);
            }
          }
        } else {
          boss.attackPauseTimer -= dt;
          if (boss.attackPauseTimer <= 0) { boss.attackDir = Math.random() < 0.5 ? -1 : 1; boss.telegraphTimer = boss.telegraphMax; }
        }
      } else {
        boss.groggyTimer -= dt;
        if (boss.groggyTimer <= 0) { boss.phase = 'PARRY'; boss.attackPauseTimer = 0.5; }
      }
    }

    if (S.player.lungeX !== 0) S.player.lungeX *= 0.65;
    if (S.player.animTimer > 0 && --S.player.animTimer === 0) S.player.animState = 'IDLE';
    S.cam.punchX *= 0.6; S.cam.punchY *= 0.6;
    if (S.cam.shake > 0) S.cam.shake = Math.max(0, S.cam.shake - 0.6);
    PixelFX.update();
    if (boss.timeLeft <= 0 && boss.hp > 0) finishBossStage('ESCAPE');
    return;
  }

  if (S.state === 'AUTO_MOVE') {
    S.autoMove.timer -= dt;
    if (S.autoMove.timer <= 0) {
      S.autoMove.timer = S.autoMove.interval;
      ensureStairs();
      const target = S.stairs[S.floor + 1];
      if (target) {
        if (target.type === 'fork') { target.chosen = 'risk'; reanchorAfterFork(target.index, target.rightX); }
        if (target.enemy && target.enemy.hp > 0) {
          const k = target.enemy.kind; target.enemy = null;
          grantEnemyKORewards(k, target.x, target.y, target.dirFromPrev, false);
        }
        S.afterimages.push({ x: S.player.x, y: S.player.y, life: 10 });
        S.floor = target.index; S.player.x = target.x; S.player.y = target.y; S.player.dir = target.dirFromPrev;
        SFX.step(S.combo + S.autoMove.stepIdx);
        S.autoMove.stepIdx++; S.autoMove.remaining--;
      } else S.autoMove.remaining = 0;

      if (S.autoMove.remaining <= 0) {
        S.state = 'PLAYING'; S.landingInputGrace = 0.25; S.landingTimerGrace = 0.30; S.showNextArrowHighlight = true;
        if (S.floor >= S.nextBossFloor) {
          const bt = getBossTypeAt(S.nextBossFloor);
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

    if (S.hasStartedClimbing && S.feverTimer <= 0 && S.landingTimerGrace <= 0) {
      S.timeGauge -= getDrainPerSec() * dt;
      if (S.timeGauge <= 0) { S.timeGauge = 0; triggerGameOver('시간 게이지가 소진되었습니다!'); return; }
      const cur = S.stairs[S.floor];
      if (cur && cur.type === 'crumble') {
        S.crumbleTimer += dt; cur.crack = Math.min(1, S.crumbleTimer / CRUMBLE_LIMIT);
        if (S.crumbleTimer >= CRUMBLE_LIMIT) {
          if (S.shieldStacks > 0) { cur.type = 'gold'; cur.crack = 0; S.crumbleTimer = 0; triggerShieldSave(true); }
          else { triggerGameOver('붕괴 계단이 무너졌습니다!'); return; }
        }
      }
    }
    if (S.feverTimer > 0) S.feverTimer = Math.max(0, S.feverTimer - dt);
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

function render() {
  if (S.state === 'BOSS_INTRO' || S.state === 'BOSS_FIGHT' || S.state === 'BOSS_OUTRO') {
    renderBossArena(); return;
  }
  drawBackground();
  const ox = Math.round(W / 2 - S.cam.x + S.cam.punchX + (S.cam.shake > 0 ? (Math.random() - 0.5) * S.cam.shake : 0));
  const oy = Math.round(H * 0.68 - S.cam.y + S.cam.punchY + (S.cam.shake > 0 ? (Math.random() - 0.5) * S.cam.shake : 0));

  const isTele = S.builds.lightning > 0 && S.state === 'PLAYING' && (S.combo % 10 === 9);
  const wSteps = S.builds.lightning > 0 ? getWarpSteps() : 0;
  for (let i = Math.max(0, S.floor - 10); i <= Math.min(S.stairs.length - 1, S.floor + 22); i++) {
    drawStair(S.stairs[i], ox, oy, i === S.floor + 1, isTele && i > S.floor && i <= S.floor + wSteps);
  }
  S.afterimages.forEach((img) => rect(ox + img.x - 8, oy + img.y - 30, 16, 28, PAL.goldMid));
  drawRaymanHero(ox + S.player.x, oy + S.player.y);
  PixelFX.render(ox, oy);

  // HUD
  rect(0, 0, W, 60, PAL.void); rect(0, 60, W, 2, PAL.bgLight);
  rect(12, 10, W - 24, 14, PAL.bgDark);
  rect(12, 10, Math.max(0, Math.round((S.timeGauge / 100) * (W - 24))), 14, S.feverTimer > 0 ? PAL.flameMid : S.timeGauge < 25 ? PAL.trapMid : PAL.goldMid);
  if (S.feverTimer > 0) {
    ctx.font = "bold 10px 'Galmuri11', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.white;
    ctx.fillText('🔥 TIME FREEZE', W / 2, 21);
  }
  rect(12, 28, W - 24, 6, PAL.bgDark);
  rect(12, 28, Math.round(Math.min(1, S.feverTimer > 0 ? S.feverTimer / 4.5 : S.feverGauge / 100) * (W - 24)), 6, PAL.cyanMid);

  ctx.font = "bold 13px 'Galmuri11', monospace"; ctx.textAlign = 'left'; ctx.fillStyle = PAL.white;
  ctx.fillText(`${S.floor}F`, 12, 51);
  ctx.fillStyle = PAL.flameMid; ctx.fillText(`🥊${S.kickKOs}`, 66, 51);
  ctx.textAlign = 'center'; ctx.fillStyle = PAL.stairTop; ctx.fillText(`${S.combo} COMBO`, W / 2 + 10, 51);
  ctx.textAlign = 'right'; ctx.fillStyle = PAL.goldMid; ctx.fillText(`${S.gold}G`, W - 12, 51);

  for (let i = 0; i < Math.min(S.shieldStacks, 8); i++) {
    rect(12 + i * 14, 68, 10, 10, PAL.cyanMid);
  }
  drawBannerAndBorder();
}

// =====================================================================
// 15. PANEL & INPUT WIRING
// =====================================================================
function updatePanel() {
  document.getElementById('readDrain').textContent = `${getDrainPerSec().toFixed(2)} /s`;
  document.getElementById('readRecover').textContent = `+${getRecoveryPerStep().toFixed(2)}`;
  document.getElementById('readKickKO').textContent = `${S.kickKOs} KO`;
  document.getElementById('readBossBest').textContent = `${S.bossKOs} / ${S.bestFloor}F`;
}

function selectTrait(id) {
  S.selectedTrait = id;
  traitCards.forEach((c) => c.classList.toggle('selected', c.dataset.trait === id));
}
traitCards.forEach((c) => c.addEventListener('click', () => { ensureAudio(); selectTrait(c.dataset.trait); }));

btnStart.addEventListener('click', (e) => { e.preventDefault(); startGame(); });
btnRestart.addEventListener('click', (e) => { e.preventDefault(); startGame(); });
btnTestBoss1.addEventListener('click', () => startBossStage('iron_giant'));
btnTestBoss2.addEventListener('click', () => startBossStage('slime_king'));

function bindDir(el, dx) {
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.classList.add('pressed'); handleStepInput(dx); });
  const up = () => el.classList.remove('pressed');
  el.addEventListener('pointerup', up); el.addEventListener('pointerleave', up); el.addEventListener('pointercancel', up);
}
bindDir(btnLeft, -1);
bindDir(btnRight, 1);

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
  if (S.state === 'GAMEOVER') {
    if (S.gameOverLockout <= 0 && ['Space', 'Enter', 'KeyR', 'ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'KeyJ', 'KeyL'].includes(code)) startGame();
    return;
  }
  if (S.state === 'SHOP') {
    if (code === 'Digit1' && S.currentShopOffers[0]) pickSkill(S.currentShopOffers[0].id);
    else if (code === 'Digit2' && S.currentShopOffers[1]) pickSkill(S.currentShopOffers[1].id);
    else if (code === 'Digit3' && S.currentShopOffers[2]) pickSkill(S.currentShopOffers[2].id);
    return;
  }
  if (S.state === 'PLAYING' || S.state === 'BOSS_FIGHT') {
    if (code === 'ArrowLeft' || code === 'KeyA' || code === 'KeyJ') {
      btnLeft.classList.add('pressed'); handleStepInput(-1); setTimeout(() => btnLeft.classList.remove('pressed'), 60);
    } else if (code === 'ArrowRight' || code === 'KeyD' || code === 'KeyL') {
      btnRight.classList.add('pressed'); handleStepInput(1); setTimeout(() => btnRight.classList.remove('pressed'), 60);
    } else if (code === 'KeyR') {
      startGame();
    }
  }
});

btnShopRefill.addEventListener('click', () => {
  if (S.state !== 'SHOP' || S.shopRefillUsed || S.gold < 50) return;
  ensureAudio(); S.gold -= 50; S.timeGauge = Math.min(100, S.timeGauge + 40); S.shopRefillUsed = true;
  SFX.hourglass(); updateShopRefillUI(); updatePanel();
});

btnGrayscale.addEventListener('click', () => {
  const on = viewportWrap.classList.toggle('grayscale-on');
  btnGrayscale.classList.toggle('active', on);
  btnGrayscale.textContent = on ? '👁️ 흑백 명도 검수: ON' : '👁️ 흑백 명도 검수: OFF';
});
btnMute.addEventListener('click', () => {
  const muted = toggleMute(); btnMute.textContent = muted ? '🔇 사운드: OFF' : '🔊 사운드: ON';
});
btnTogglePanel.addEventListener('click', () => balancePanel.classList.toggle('collapsed'));

const slD0 = document.getElementById('slD0'), slBase = document.getElementById('slBase'),
      slR0 = document.getElementById('slR0'), slRmax = document.getElementById('slRmax');
function syncSliders() {
  balance.D0 = parseFloat(slD0.value); balance.base = parseFloat(slBase.value);
  balance.R0 = parseFloat(slR0.value); balance.Rmax = parseFloat(slRmax.value);
  document.getElementById('valD0').textContent = balance.D0.toFixed(1);
  document.getElementById('valBase').textContent = balance.base.toFixed(4);
  document.getElementById('valR0').textContent = balance.R0.toFixed(1);
  document.getElementById('valRmax').textContent = balance.Rmax.toFixed(1);
  updatePanel();
}
[slD0, slBase, slR0, slRmax].forEach((s) => s.addEventListener('input', syncSliders));
document.getElementById('btnResetBalance').addEventListener('click', () => {
  slD0.value = '11'; slBase.value = '1.0045'; slR0.value = '4.2'; slRmax.value = '9.0'; syncSliders();
});

// =====================================================================
// 16. MAIN LOOP
// =====================================================================
let lastTime = 0, acc = 0;
function loop(ts) {
  if (!lastTime) lastTime = ts;
  let dt = Math.min(0.1, (ts - lastTime) / 1000);
  lastTime = ts;
  acc += dt;
  while (acc >= FIXED_DT) { updateFixed(FIXED_DT); acc -= FIXED_DT; }
  render();
  requestAnimationFrame(loop);
}

ensureStairs();
S.player.x = S.stairs[0].x;
S.player.y = S.stairs[0].y;
S.player.dir = S.stairs[1].dirFromPrev;
S.cam.x = S.player.x;
S.cam.y = S.player.y;
updatePanel();
requestAnimationFrame(loop);

export { flashBorder, gameOverOverlay, openShop, shopOverlay, showBanner, startGame, startOverlay, updatePanel };
