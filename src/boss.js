// boss.js — 독립 2버튼 보스 스테이지 로직 & 보스 아레나 렌더러 (100F 4종 순환: 철갑 해태·구미호·불방망이 도깨비 대왕·금두꺼비 요괴 · 32색 단청 팔레트)
import { H, PAL, VIEW, W, ctx, rect } from './palette.js';
import {
  BOSS_CUTIN_DUR,
  BOSS_CYCLE,
  BOSS_INTERVAL,
  BOMB_LORD_CFG,
  GOLDEN_TOAD_CFG,
  IRON_GIANT_CFG,
  SANGUN_CFG,
  VIEWPORT_CFG,
  getBossLoopForFloor,
  getGoldMult,
} from './balance.js';
import { SFX, ensureAudio } from './audio.js';
import { Lighting, bakeProceduralSprite, drawLitSprite } from './lighting.js';
import { BulletImpactFX, CritHitFX, LightningDashFX, PixelFX, drawBannerAndBorder, drawRaymanHero, drawWithPose } from './pixelfx.js';
import { S, Sprites, clearPendingDir, drawFeverFrame, drawShieldShards, drawSpriteFrame, flashBorder, gameOverOverlay, notifyShieldBroken, openShop, shopOverlay, showBanner, startGame, startOverlay, updatePanel, requestInterpSnap } from './game.js';

function getBossLayout() {
  const isPC = VIEW.isPC;
  const hudTop = VIEW.hudTop || 0;
  const hudH = isPC ? 54 : 72;
  const hudBottom = hudTop + hudH + 2;
  const floorY = isPC
    ? Math.round(H * 0.80) // PC 480×360: 하단 ~20% 지점 고정 (상단 보스 공간 확보)
    : Math.round(H * (1 - VIEWPORT_CFG.playerBottomRatio)); // 모바일: 화면 하단에서 ~27% 지점
  const heroY = floorY - 1;
  const arenaSpan = Math.max(180, floorY - hudBottom);
  const bossY = Math.round(hudBottom + arenaSpan * (isPC ? 0.45 : 0.42));
  const zoneY = floorY - (isPC ? 32 : 46);
  const spawnY = bossY + (isPC ? 6 : 12);
  const faceY = bossY - (isPC ? 16 : 24);
  const bannerY = hudBottom + (isPC ? 6 : 24);
  const cutinH = isPC ? 88 : 112;
  const cutinY = Math.round(hudBottom + arenaSpan * 0.44 - cutinH / 2);
  const speedScale = Math.max(0.55, (zoneY - spawnY) / 143); // PC/모바일 높이 변화에도 불구슬 반응 시간 일정 유지
  const heroScale = isPC ? 1.2 : 1.45;
  const bossSize = isPC ? 116 : 136;
  const lightScale = isPC ? 1.15 : 1.28;
  return {
    isPC, hudTop, hudH, hudBottom, floorY, heroY, bossY, zoneY, spawnY, faceY,
    bannerY, cutinH, cutinY, speedScale, heroScale, bossSize, lightScale,
  };
}

function resolveBossSprite(bossType) {
  if (bossType === 'haetae' && Sprites.sheets.boss_haetae && Sprites.sheets.boss_haetae.loaded) {
    return { sheet: 'boss_haetae', slot: 0 };
  }
  if (bossType === 'gumiho' && Sprites.sheets.boss_gumiho && Sprites.sheets.boss_gumiho.loaded) {
    return { sheet: 'boss_gumiho', slot: 0 };
  }
  if (bossType === 'golden_toad' && Sprites.sheets.boss_golden_toad && Sprites.sheets.boss_golden_toad.loaded) {
    return { sheet: 'boss_golden_toad', slot: 0 };
  }
  const sheet = Sprites.sheets.boss;
  if (!sheet || !sheet.loaded) return null;
  const total = (sheet.cols || 1) * (sheet.rows || 1);
  if (total === 1) return bossType === 'bomb_lord' ? { sheet: 'boss', slot: 0 } : null;
  if (bossType === 'iron_giant') return { sheet: 'boss', slot: 0 };
  if (bossType === 'slime_king') return { sheet: 'boss', slot: 1 };
  if (bossType === 'bomb_lord') return { sheet: 'boss', slot: 2 };
  return null;
}

function isGuardBoss(type) { return type === 'iron_giant' || type === 'haetae'; }
function isParryBoss(type) { return type === 'slime_king' || type === 'gumiho'; }

let boss = {
  type: 'haetae', loop: 0, name: '', introSub: '', hp: 28, maxHp: 28, timeLeft: 11, maxTime: 11,
  introTimer: 0, outroTimer: 0, outroResult: null, dropY: -180,
  hitCount: 0, lastInputDir: 0, stunTimer: 0, whiteFlash: 0, hurtShake: 0, lightningBoltTimer: 0,
  // 철갑 해태(100F) & 불방망이 도깨비 대왕(300F) 방어 상태
  guardSide: 0, guardTimer: 0, guardWarnSide: 0, guardWarnTimer: 0, guardCooldown: 2.6, armorStage: 0,
  guardFlipPending: false, guardFlipWarnTimer: 0, guardFlipped: false,
  // 구미호(200F) & 산군 호랑이 패링·템포 상태
  phase: 'PARRY', attackDir: -1, telegraphTimer: 0, telegraphMax: 0.85, attackPauseTimer: 0.5,
  parryCount: 0, groggyTimer: 0, strikeTempo: 'normal', loop2VariantUsed: false, parryFlashTimer: 0,
  // 금두꺼비 요괴(400F) 탄성 배 부풀리기 & 엽전 연타 상태
  puffSide: 0, puffTimer: 0, puffWarnSide: 0, puffWarnTimer: 0, puffCooldown: 2.4,
  puffFlipPending: false, puffFlipWarnTimer: 0, puffFlipped: false, bellyCombo: 0,
  // 이무기(호환 유지) 여의주 불구슬 킥백 상태
  bombs: [], enraged: false, throwCooldown: 0.25, queuedThrow: null,
  kickStreak: 0, throwAnimDir: 0, throwAnimTimer: 0, lastThrowLane: 0, doubleToggle: true,
  zoneFlashL: 0, zoneFlashR: 0,
  engagedGateFloor: 0,
};

function rollGuardCooldown(loop = boss.loop) {
  const min = loop >= 1 ? IRON_GIANT_CFG.loop2CooldownMin : IRON_GIANT_CFG.guardCooldownMin;
  const max = loop >= 1 ? IRON_GIANT_CFG.loop2CooldownMax : IRON_GIANT_CFG.guardCooldownMax;
  return min + Math.random() * (max - min);
}

function rollPuffCooldown(loop = boss.loop) {
  const min = loop >= 1 ? GOLDEN_TOAD_CFG.loop2CooldownMin : GOLDEN_TOAD_CFG.puffCooldownMin;
  const max = loop >= 1 ? GOLDEN_TOAD_CFG.loop2CooldownMax : GOLDEN_TOAD_CFG.puffCooldownMax;
  return min + Math.random() * (max - min);
}

function getSangunTempoTiming(tempo) {
  if (tempo === 'fast') {
    return { pause: SANGUN_CFG.loop2FastPause, telegraph: SANGUN_CFG.loop2FastTelegraph };
  }
  if (tempo === 'delay') {
    return { pause: SANGUN_CFG.loop2DelayPause, telegraph: SANGUN_CFG.loop2DelayTelegraph };
  }
  if (boss.loop >= 1) {
    return { pause: SANGUN_CFG.loop2NormalPause, telegraph: SANGUN_CFG.loop2NormalTelegraph };
  }
  return { pause: SANGUN_CFG.pauseDur, telegraph: SANGUN_CFG.telegraphDur };
}

function queueNextSangunStrike(afterMiss = false) {
  if (boss.loop < 1) {
    boss.strikeTempo = 'normal';
    boss.telegraphMax = SANGUN_CFG.telegraphDur;
    boss.attackPauseTimer = afterMiss ? 0.55 : SANGUN_CFG.pauseDur;
    return;
  }
  // 2바퀴: 3회 패링 세트 안에 빠른 연타(fast) 또는 엇박(delay)을 최소 1회 자연스럽게 혼합
  let nextTempo = 'normal';
  if (!boss.loop2VariantUsed && boss.parryCount >= 1) {
    nextTempo = Math.random() < 0.5 ? 'fast' : 'delay';
    boss.loop2VariantUsed = true;
  } else {
    const r = Math.random();
    if (r < 0.36) { nextTempo = 'fast'; boss.loop2VariantUsed = true; }
    else if (r < 0.68) { nextTempo = 'delay'; boss.loop2VariantUsed = true; }
  }
  const t = getSangunTempoTiming(nextTempo);
  boss.strikeTempo = nextTempo;
  boss.telegraphMax = t.telegraph;
  boss.attackPauseTimer = afterMiss ? Math.max(t.pause, 0.46) : t.pause;
}

function getImugiOrbSpeed(L) {
  const mult = boss.loop >= 1
    ? BOMB_LORD_CFG.loop2SpeedMult
    : (boss.enraged ? BOMB_LORD_CFG.enrageSpeedMult : 1.0);
  return BOMB_LORD_CFG.bombSpeed * L.speedScale * mult;
}

function getBombZoneHalf() {
  const mult = S.feverTimer > 0 ? BOMB_LORD_CFG.feverZoneMult : 1.0;
  return {
    goodHalf: Math.round(BOMB_LORD_CFG.goodHalf * mult),
    perfectHalf: Math.round(BOMB_LORD_CFG.perfectHalf * mult),
  };
}

// =====================================================================
// 11. INDEPENDENT 2-BUTTON BOSS STAGE (100F 철갑 해태 · 200F 구미호 · 300F 불방망이 도깨비 대왕 · 400F 금두꺼비 요괴)
// =====================================================================
function startBossStage(bossType, loopOverride = null) {
  ensureAudio();
  clearPendingDir();
  if (S.state === 'START' || S.state === 'GAMEOVER') startGame();
  startOverlay.classList.add('hidden');
  shopOverlay.classList.add('hidden');
  gameOverOverlay.classList.add('hidden');

  const computedLoop = getBossLoopForFloor(S.floor);
  const bossLoop = typeof loopOverride === 'number' && loopOverride >= 0 ? loopOverride : computedLoop;
  const baseTier = Math.max(1, Math.floor(S.floor / BOSS_INTERVAL)); // n번째 보스 = n단계 (테스트 버튼은 1단계)
  const cycleIdx = Math.max(0, BOSS_CYCLE.indexOf(bossType));
  const tier = typeof loopOverride === 'number' && loopOverride > 0
    ? Math.max(baseTier, loopOverride * BOSS_CYCLE.length + cycleIdx + 1)
    : baseTier;

  boss.type = bossType;
  boss.loop = bossLoop;
  if (bossType === 'haetae') {
    boss.name = bossLoop >= 1 ? `철갑 해태 [${bossLoop + 1}바퀴]` : '철갑 해태 HAETAE';
    boss.introSub = bossLoop >= 1
      ? '철갑 고속 전환 주의 · 열린 측면 약점 난타!'
      : '철갑 방어 회피 · 열린 측면 약점(1.2x) 난타!';
    boss.maxHp = 26 + (tier - 1) * 8;
    boss.maxTime = 11.5;
  } else if (bossType === 'gumiho') {
    boss.name = bossLoop >= 1 ? `구미호 [${bossLoop + 1}바퀴]` : '구미호 GUMIHO';
    boss.introSub = bossLoop >= 1
      ? '기습·엇박 여우불 3회 패링 → 그로기 극딜!'
      : '여우불 발톱 3회 패링 → 그로기 극딜!';
    boss.maxHp = 24 + (tier - 1) * 8;
    boss.maxTime = 14.0;
  } else if (bossType === 'iron_giant') {
    boss.name = bossLoop >= 1 ? `불방망이 도깨비 대왕 [${bossLoop + 1}바퀴]` : '불방망이 도깨비 대왕';
    boss.introSub = bossLoop >= 1
      ? '불방망이 고속 전환 주의 · 열린 약점 난타!'
      : '불방망이 방어 회피 · 열린 약점(1.2x) 난타!';
    boss.maxHp = 28 + (tier - 1) * 9;
    boss.maxTime = 11.5;
  } else if (bossType === 'golden_toad') {
    boss.name = bossLoop >= 1 ? `금두꺼비 요괴 [${bossLoop + 1}바퀴]` : '금두꺼비 요괴 GOLDEN TOAD';
    boss.introSub = bossLoop >= 1
      ? '황금 배 고속 굴리기! 열린 복부 탱탱 연타!'
      : '배 부풀리기 회피 · 열린 복부 연타(+5G)!';
    boss.maxHp = GOLDEN_TOAD_CFG.baseHp + (tier - 1) * GOLDEN_TOAD_CFG.hpPerTier;
    boss.maxTime = GOLDEN_TOAD_CFG.maxTime;
  } else if (bossType === 'bomb_lord') {
    boss.name = bossLoop >= 1 ? `폭주 이무기 [${bossLoop + 1}바퀴]` : '이무기 IMUGI';
    boss.introSub = bossLoop >= 1
      ? '개전 즉시 분노! 고속 여의주 불구슬 킥백!'
      : '타겟 존 ◀ / ▶ 여의주 불구슬 킥백 반사!';
    boss.maxHp = BOMB_LORD_CFG.baseHp + (tier - 1) * BOMB_LORD_CFG.hpPerTier;
    boss.maxTime = BOMB_LORD_CFG.maxTime;
  } else {
    boss.name = bossLoop >= 1 ? `산군 호랑이 [${bossLoop + 1}바퀴]` : '산군 호랑이 SANGUN TIGER';
    boss.introSub = bossLoop >= 1
      ? '기습·엇박 발톱 3회 패링 → 그로기 극딜!'
      : '호랑이 발톱 3회 패링 → 그로기 극딜!';
    boss.maxHp = 24 + (tier - 1) * 8;
    boss.maxTime = 14.0;
  }

  boss.hp = boss.maxHp;
  boss.timeLeft = boss.maxTime;
  boss.introTimer = BOSS_CUTIN_DUR; boss.outroTimer = 0; boss.outroResult = null; boss.dropY = -160;
  boss.hitCount = 0; boss.lastInputDir = 0; boss.stunTimer = 0; boss.whiteFlash = 0; boss.hurtShake = 0; boss.lightningBoltTimer = 0;
  boss.guardSide = 0; boss.guardTimer = 0; boss.guardWarnSide = 0; boss.guardWarnTimer = 0;
  boss.guardCooldown = rollGuardCooldown(bossLoop); boss.armorStage = 0;
  boss.guardFlipPending = false; boss.guardFlipWarnTimer = 0; boss.guardFlipped = false;
  boss.phase = 'PARRY'; boss.attackDir = Math.random() < 0.5 ? -1 : 1;
  boss.telegraphTimer = 0; boss.telegraphMax = SANGUN_CFG.telegraphDur; boss.attackPauseTimer = 0.5;
  boss.parryCount = 0; boss.groggyTimer = 0; boss.strikeTempo = 'normal'; boss.loop2VariantUsed = false; boss.parryFlashTimer = 0;
  boss.puffSide = 0; boss.puffTimer = 0; boss.puffWarnSide = 0; boss.puffWarnTimer = 0;
  boss.puffCooldown = rollPuffCooldown(bossLoop); boss.puffFlipPending = false; boss.puffFlipWarnTimer = 0; boss.puffFlipped = false;
  boss.bellyCombo = 0;
  boss.bombs = [];
  boss.enraged = bossType === 'bomb_lord' && bossLoop >= 1;
  boss.throwCooldown = boss.enraged ? 0.18 : 0.25;
  boss.queuedThrow = null;
  boss.kickStreak = 0; boss.throwAnimDir = 0; boss.throwAnimTimer = 0; boss.lastThrowLane = 0;
  boss.doubleToggle = true; boss.zoneFlashL = 0; boss.zoneFlashR = 0;
  boss.engagedGateFloor = S.floor;
  resetBossMotion();

  S.autoMove.remaining = 0; S.crumbleTimer = 0; S.crackedTimer = 0; S.hitStopTimer = 0; S.banner.timer = 0; PixelFX.clear(); Lighting.clearFlashes();
  S.state = 'BOSS_INTRO';
  requestInterpSnap(); // 보스 진입 스냅 (S.bossMotion 포함)
  SFX.bossWarn();
  flashBorder(PAL.redMid, BOSS_CUTIN_DUR);
  updatePanel();
}

function checkBombLordEnrage() {
  if (boss.type !== 'bomb_lord' || boss.enraged || boss.hp <= 0) return;
  if (boss.hp <= boss.maxHp * BOMB_LORD_CFG.enrageHpRatio) {
    boss.enraged = true;
    boss.doubleToggle = true;
    const L = getBossLayout();
    const enragedSpeed = getImugiOrbSpeed(L);
    boss.bombs.forEach((b) => { if (b.state === 'incoming') b.vy = enragedSpeed; });
    SFX.bossWarn();
    flashBorder(PAL.redBright, 0.35);
    S.cam.shake = 7;
    showBanner('🔥 이무기 분노!', '여의주 불구슬 가속 · 좌-우 2연속 투척!', PAL.redMid, PAL.flash, 1.15);
  }
}

function enterSangunGroggy() {
  const L = getBossLayout();
  boss.phase = 'GROGGY';
  boss.groggyTimer = SANGUN_CFG.groggyDur;
  boss.parryCount = 0;
  boss.loop2VariantUsed = false;
  boss.strikeTempo = 'normal';
  SFX.fever();
  PixelFX.ring(W / 2, L.bossY - 12, 52, [PAL.goldBright, PAL.blueBright]);
  PixelFX.burst(W / 2, L.bossY - 20, 18, [PAL.goldBright, PAL.flash, PAL.blueBright], -2.0);
  const label = boss.type === 'gumiho' ? '💫 구미호 그로기!! 양쪽 광속 연타!' : '💫 산군 그로기!! 양쪽 광속 연타!';
  showBanner(label, `${SANGUN_CFG.groggyDur.toFixed(1)}초간 극딜 찬스!`, PAL.goldMid, PAL.ink, 1.2);
}

// =====================================================================
// BOSS MOTION — S.bossMotion 공유 상태 기반 60Hz 탄성 스프링 + 120Hz forEachInterpObject() 보간
// 그리기는 pixelfx.drawWithPose (save/translate/rotate/scale/restore)만 사용.
// =====================================================================
const BOSS_MOTION_CFG = {
  // k/c(위치·회전 스프링), sk/sc(스쿼시·스트레치 스프링), sqX/sqY(피격 스쿼시 충격), lift(피격 튐)
  haetae:      { k: 95,  c: 11,  kick: 135, twist: 0.85, follow: 10, sk: 150, sc: 14,  sqX: 1.2, sqY: -1.4, lift: -48  },
  gumiho:      { k: 310, c: 24,  kick: 225, twist: 1.5,  follow: 16, sk: 220, sc: 18,  sqX: 1.4, sqY: -1.5, lift: -55  },
  iron_giant:  { k: 70,  c: 9,   kick: 150, twist: 0.9,  follow: 9,  sk: 130, sc: 13,  sqX: 1.1, sqY: -1.2, lift: -40  },
  golden_toad: { k: 140, c: 9.5, kick: 195, twist: 1.35, follow: 13, sk: 215, sc: 9.5, sqX: 4.0, sqY: -4.6, lift: -155 },
  slime_king:  { k: 330, c: 26,  kick: 240, twist: 1.6,  follow: 16, sk: 220, sc: 18,  sqX: 1.4, sqY: -1.5, lift: -50  },
  bomb_lord:   { k: 120, c: 5,   kick: 90,  twist: 3.2,  follow: 7,  sk: 130, sc: 12,  sqX: 0.9, sqY: -0.9, lift: -30  },
};

function ensureBossMotion() {
  if (!S.bossMotion) {
    S.bossMotion = {
      t: 0,
      x: 0, y: 0, prevX: 0, prevY: 0,
      sx: 1, sy: 1, prevSx: 1, prevSy: 1,
      rot: 0, prevRot: 0,
      vx: 0, vy: 0, vsx: 0, vsy: 0, vr: 0,
      dx: 0, dy: 0, baseRot: 0, baseSx: 1, baseSy: 1,
      smash: 0, leap: 0, lunge: 0, stiff: 0, boing: 0,
      prevGuard: 0, prevTele: 0, prevParry: 0, prevThrow: 0, prevPuff: 0,
    };
  }
  boss.mot = S.bossMotion;
  return S.bossMotion;
}

function resetBossMotion() {
  const m = ensureBossMotion();
  m.t = 0;
  m.x = 0; m.y = 0; m.prevX = 0; m.prevY = 0;
  m.sx = 1; m.sy = 1; m.prevSx = 1; m.prevSy = 1;
  m.rot = 0; m.prevRot = 0;
  m.vx = 0; m.vy = 0; m.vsx = 0; m.vsy = 0; m.vr = 0;
  m.dx = 0; m.dy = 0; m.baseRot = 0; m.baseSx = 1; m.baseSy = 1;
  m.smash = 0; m.leap = 0; m.lunge = 0; m.stiff = 0; m.boing = 0;
  m.prevGuard = 0; m.prevTele = 0; m.prevParry = 0; m.prevThrow = 0; m.prevPuff = 0;
  boss.mot = m;
}

/** 피격 반동: dir(타격 방향), power 1 기준 — 넉백(x,y) + 탄성 스쿼시/스트레치(sx,sy) + 회전(rot) */
function bossMotionHit(dir, power = 1) {
  const m = ensureBossMotion();
  const cfg = BOSS_MOTION_CFG[boss.type] || BOSS_MOTION_CFG.iron_giant;
  const p = Math.max(0.6, Math.min(2.2, power));
  const d = dir === 0 ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(dir);
  m.vx += d * cfg.kick * p;
  m.vy += cfg.lift * p;
  m.vr += d * cfg.twist * p;
  m.vsx += cfg.sqX * p;
  m.vsy += cfg.sqY * p;
  if (isParryBoss(boss.type)) m.stiff = 0.12;
  if (boss.type === 'golden_toad') m.boing = 0.28; // 금두꺼비 배 탱탱 눌림→튀어오름 강조
}

function updateBossMotion(dt) {
  const m = ensureBossMotion();
  const cfg = BOSS_MOTION_CFG[boss.type] || BOSS_MOTION_CFG.iron_giant;
  m.t += dt;

  // 1) 넉백 오프셋(x, y) · 회전(rot) · 탄성 스쿼시/스트레치(sx, sy) 스프링 적분 (60Hz 고정 스텝)
  m.vx += (-cfg.k * m.x - cfg.c * m.vx) * dt;
  m.x = Math.max(-26, Math.min(26, m.x + m.vx * dt));
  m.vy += (-cfg.k * m.y - cfg.c * m.vy) * dt;
  m.y = Math.max(-22, Math.min(16, m.y + m.vy * dt));
  m.vr += (-cfg.k * m.rot - cfg.c * m.vr) * dt;
  m.rot = Math.max(-0.35, Math.min(0.35, m.rot + m.vr * dt));

  m.vsx += (-cfg.sk * (m.sx - 1) - cfg.sc * m.vsx) * dt;
  m.sx = Math.max(0.74, Math.min(1.36, m.sx + m.vsx * dt));
  m.vsy += (-cfg.sk * (m.sy - 1) - cfg.sc * m.vsy) * dt;
  m.sy = Math.max(0.68, Math.min(1.32, m.sy + m.vsy * dt));

  for (const key of ['smash', 'leap', 'lunge', 'stiff', 'boing']) {
    if (m[key] > 0) m[key] = Math.max(0, m[key] - dt);
  }

  // 2) 동작 시작 감지
  if (isGuardBoss(boss.type)) {
    if (boss.guardSide !== 0 && m.prevGuard === 0) m.smash = 0.26;
    m.prevGuard = boss.guardSide;
  } else if (isParryBoss(boss.type)) {
    if (m.prevTele > 0 && boss.telegraphTimer <= 0 && boss.phase !== 'GROGGY') m.leap = 0.3;
    if (boss.parryFlashTimer > m.prevParry) bossMotionHit(-boss.attackDir, 1.1);
    m.prevTele = boss.telegraphTimer; m.prevParry = boss.parryFlashTimer;
  } else if (boss.type === 'golden_toad') {
    if (boss.puffSide !== 0 && m.prevPuff === 0) {
      // 배 부풀리기 전개 시 탱탱 팽창 임펄스
      m.vsx += 2.6; m.vsy -= 2.2; m.boing = 0.26;
    }
    m.prevPuff = boss.puffSide;
  } else if (boss.type === 'bomb_lord') {
    if (boss.throwAnimTimer > 0 && m.prevThrow <= 0) m.lunge = 0.3;
    m.prevThrow = boss.throwAnimTimer;
  }

  // 3) 보스별 아이들/공격 목표 자세
  const t = m.t;
  let dx = 0, dy = 0, rot = 0, sx = 1, sy = 1;
  if (isGuardBoss(boss.type)) {
    sy = 1 + Math.sin(t * 3.0) * 0.018; sx = 1 - Math.sin(t * 3.0) * 0.012;
    if (boss.guardWarnTimer > 0 && boss.guardWarnSide !== 0) {
      rot = -boss.guardWarnSide * 0.11; dy = -6; sy = 1.04; sx = 0.97;
    }
    if (boss.guardSide !== 0) {
      const u = m.smash > 0 ? 1 - m.smash / 0.26 : 1;
      const hit = Math.sin(Math.min(1, u) * Math.PI);
      rot = boss.guardSide * (0.05 + 0.12 * hit); dy = 3 + 5 * hit; sx = 1 + 0.07 * hit; sy = 1 - 0.07 * hit;
      dx = boss.guardSide * 6 * hit;
    }
    if (boss.stunTimer > 0) { rot = Math.sin(t * 9) * 0.05; dy = 4; }
  } else if (isParryBoss(boss.type)) {
    rot = Math.sin(t * 2.2) * 0.02; sy = 1 + Math.sin(t * 4) * 0.015;
    if (boss.phase === 'GROGGY') {
      rot = Math.sin(t * 6) * 0.09; dy = 6; sy = 0.92; sx = 1.05;
    } else if (boss.telegraphTimer > 0) {
      const u = 1 - boss.telegraphTimer / Math.max(0.01, boss.telegraphMax);
      sy = 1 - 0.12 * u; sx = 1 + 0.08 * u; dy = 5 * u; rot = boss.attackDir * 0.07 * u;
      dx = Math.sin(t * 40) * 1.2 * u;
    }
    if (m.leap > 0) {
      const u = 1 - m.leap / 0.3, arc = Math.sin(u * Math.PI);
      dy = -24 * arc; dx = boss.attackDir * 16 * arc; rot = boss.attackDir * 0.2 * (1 - u); sy = 1 + 0.08 * arc; sx = 1 - 0.05 * arc;
    }
    if (m.stiff > 0) { dx = (m.stiff * 60) % 2 < 1 ? 1 : -1; }
  } else if (boss.type === 'golden_toad') {
    // 금두꺼비 요괴: 탱탱한 뱃살 호흡 + 부풀리기 시 가로 팽창·세로 눌림 + 반동 시 튕겨오름
    const breathe = Math.sin(t * 3.8);
    sx = 1 + breathe * 0.045;
    sy = 1 - breathe * 0.04;
    dy = Math.abs(breathe) * -3;
    if (boss.puffWarnTimer > 0 && boss.puffWarnSide !== 0) {
      const u = 1 - boss.puffWarnTimer / Math.max(0.01, boss.loop >= 1 ? GOLDEN_TOAD_CFG.loop2WarnDur : GOLDEN_TOAD_CFG.puffWarnDur);
      sx = 1 + 0.16 * u;
      sy = 1 - 0.12 * u;
      dy = 4 * u;
      rot = -boss.puffWarnSide * 0.08 * u;
      dx = Math.sin(t * 44) * 1.5 * u;
    } else if (boss.puffSide !== 0) {
      const pulse = Math.sin(t * 14) * 0.03;
      sx = 1.15 + pulse;
      sy = 0.88 - pulse;
      dx = boss.puffSide * 8;
      rot = boss.puffSide * 0.09;
      dy = 3;
    }
    if (boss.stunTimer > 0) { sx = 1.18; sy = 0.85; dy = -4; }
  } else if (boss.type === 'bomb_lord') {
    const spd = boss.enraged ? 1.6 : 1;
    rot = Math.sin(t * 1.6 * spd) * 0.05; dy = Math.sin(t * 2.2 * spd) * 4; dx = Math.sin(t * 1.1 * spd) * 3;
    sy = 1 + Math.sin(t * 2.2 * spd + 1) * 0.02;
    if (m.lunge > 0) {
      const u = 1 - m.lunge / 0.3, k = Math.sin(u * Math.PI);
      dy += 12 * k; rot += (boss.throwAnimDir || 0) * 0.12 * k; sx = 1 + 0.06 * k; sy = 1 + 0.06 * k;
      dx += (boss.throwAnimDir || 0) * 8 * k;
    }
    if (boss.stunTimer > 0) dy -= 4;
  }

  // 부드럽게 따라감 (프레임과 무관한 지수 감쇠)
  const a = 1 - Math.exp(-cfg.follow * dt);
  m.dx += (dx - m.dx) * a; m.dy += (dy - m.dy) * a;
  m.baseRot += (rot - m.baseRot) * a;
  m.baseSx += (sx - m.baseSx) * a; m.baseSy += (sy - m.baseSy) * a;
}

/** 렌더용 최종 자세 (목표 자세 + 120Hz 보간된 S.bossMotion 넉백·스쿼시/스트레치) */
function getBossPose() {
  const m = S.bossMotion || boss.mot;
  if (!m) return null;
  return {
    dx: m.dx + m.x,
    dy: m.dy + m.y,
    rot: m.baseRot + m.rot,
    sx: Math.max(0.65, Math.min(1.45, m.baseSx * m.sx)),
    sy: Math.max(0.62, Math.min(1.42, m.baseSy * m.sy)),
  };
}

function dealBossDamage(dmg, dx, label, col) {
  boss.hp = Math.max(0, boss.hp - dmg);
  boss.whiteFlash = 3; boss.hurtShake = 6; boss.hitCount++;
  bossMotionHit(dx, dmg / 1.5);
  const L = getBossLayout();
  const bx = W / 2, by = L.bossY;
  PixelFX.impact(bx + dx * 24, by + 16);
  PixelFX.hitSpark(bx + dx * 24, by + 16, dmg >= 2.5);
  if (boss.hp > 0) {
    BulletImpactFX.spawnScreen(bx + dx * 24, by + 16, dx, { cool: boss.type === 'haetae' || boss.type === 'gumiho' });
  }
  if (boss.type === 'golden_toad') PixelFX.coinBurst(bx + dx * 20, by + 12, dx, dmg >= 2.5);
  Lighting.addFlash(bx + dx * 24, by + 10, 160, 1.95, (boss.type === 'golden_toad' || dmg >= 2.5) ? 'warm' : 'cool', 0.08, false);
  PixelFX.text(bx + (Math.random() - 0.5) * 60, by - 26, label, col, true);

  if (boss.type !== 'bomb_lord') {
    if (S.builds.vampKick > 0) boss.timeLeft = Math.min(boss.maxTime, boss.timeLeft + 0.18);
    if (S.builds.lightning > 0 && boss.hitCount % 10 === 0 && boss.hp > 0) {
      boss.hp = Math.max(0, boss.hp - (4 + S.builds.lightning * 2));
      boss.lightningBoltTimer = 10; S.cam.shake = 8; SFX.thunder();
      PixelFX.lightningStrike(bx, by + 10, L.hudBottom);
      Lighting.addFlash(bx, by, 185, 2.1, 'cool', 0.08, false);
      PixelFX.text(bx, by - 64, '⚡ 벼락 강타!', PAL.blueBright, true);
    }
  }
  if (isGuardBoss(boss.type)) {
    const r = boss.hp / boss.maxHp;
    if (boss.armorStage === 0 && r < 0.65) { boss.armorStage = 1; SFX.clang(); PixelFX.fireClubBurst(bx, by, dx); Lighting.addFlash(bx, by, 170, 2.0, 'warm', 0.08, false); }
    else if (boss.armorStage === 1 && r < 0.30) { boss.armorStage = 2; SFX.clang(); PixelFX.fireClubBurst(bx, by, -dx); Lighting.addFlash(bx, by, 170, 2.0, 'warm', 0.08, false); }
  }
  if (boss.type === 'bomb_lord') checkBombLordEnrage();
  if (boss.hp <= 0) finishBossStage('WIN', dx);
}

// ----- 이무기 여의주 불구슬 헬퍼 -----
function spawnLordBomb(lane) {
  const L = getBossLayout();
  // 동시 투척 금지 안전 장치: 방금 투척된 불구슬이 스폰 지점에 있으면 생성 스킵
  const tooClose = boss.bombs.some((b) => b.state === 'incoming' && b.y < L.spawnY + 18);
  if (tooClose) return;
  const isGold = S.feverTimer > 0 || Math.random() < BOMB_LORD_CFG.goldChance;
  const speed = getImugiOrbSpeed(L);
  const lx = W / 2 + lane * BOMB_LORD_CFG.laneOffset;
  boss.bombs.push({
    lane, x: lx, y: L.spawnY, vx: 0, vy: speed,
    isGold, state: 'incoming', dmg: 0, judge: '', trail: [],
  });
  boss.throwAnimDir = lane;
  boss.throwAnimTimer = 0.18;
  boss.lastThrowLane = lane;
  SFX.bombThrow();
  PixelFX.burst(
    lx, L.spawnY, 5,
    isGold ? [PAL.flash, PAL.goldBright, PAL.blueBright] : [PAL.goldBright, PAL.redBright, PAL.redMid],
    -0.8
  );
}

function reflectBomb(bomb, judge, judgeMult) {
  const L = getBossLayout();
  const effectiveGold = bomb.isGold || S.feverTimer > 0;
  bomb.isGold = effectiveGold;
  bomb.state = 'reflected';
  bomb.judge = judge;

  const tx = W / 2, ty = L.faceY;
  const dist = Math.hypot(tx - bomb.x, ty - bomb.y) || 1;
  bomb.vx = ((tx - bomb.x) / dist) * BOMB_LORD_CFG.reflectSpeed;
  bomb.vy = ((ty - bomb.y) / dist) * BOMB_LORD_CFG.reflectSpeed;

  const bombMult = effectiveGold ? BOMB_LORD_CFG.goldDmgMult : 1.0;
  const steelMult = 1 + S.builds.steelBoots * 0.5;
  bomb.dmg = BOMB_LORD_CFG.baseDmg * bombMult * judgeMult * steelMult;

  S.player.dir = bomb.lane;
  S.player.animState = 'KICK';
  S.player.animTimer = 8;
  S.player.lungeX = bomb.lane * 10;
  if (bomb.lane === -1) boss.zoneFlashL = 6;
  else boss.zoneFlashR = 6;

  PixelFX.crescentSlash(W / 2 + bomb.lane * 14, L.heroY - 32, bomb.lane, true);
  PixelFX.impact(bomb.x, bomb.y);
  BulletImpactFX.spawnScreen(bomb.x, bomb.y, bomb.lane, { cool: effectiveGold });
  Lighting.addFlash(bomb.x, bomb.y, 135, 1.85, effectiveGold ? 'cool' : 'warm', 0.08, false);

  if (judge === 'PERFECT') {
    S.hitStopTimer = BOMB_LORD_CFG.perfectHitStop;
    S.cam.shake = 5;
    SFX.bombPerfect();
    PixelFX.ring(bomb.x, bomb.y, 34, [PAL.flash, PAL.goldBright]);
    PixelFX.text(bomb.x, bomb.y - 24, effectiveGold ? '★ 여의주 PERFECT!' : 'PERFECT! 1.4x', PAL.goldBright, true);
  } else if (judge === 'AUTO') {
    S.hitStopTimer = BOMB_LORD_CFG.perfectHitStop;
    S.cam.shake = 6;
    SFX.shield();
    PixelFX.ring(bomb.x, bomb.y, 40, [PAL.flash, PAL.blueBright]);
    PixelFX.text(bomb.x, bomb.y - 24, '🛡️ AUTO 1.5x!', PAL.blueBright, true);
  } else {
    S.cam.shake = 3;
    SFX.bombKick();
    PixelFX.text(bomb.x, bomb.y - 22, effectiveGold ? '★ GOOD!' : 'GOOD!', PAL.blueBright, false);
  }

  if (effectiveGold) {
    const gGain = Math.round(BOMB_LORD_CFG.goldReward * getGoldMult());
    S.gold += gGain;
    SFX.goldBomb();
    PixelFX.text(bomb.x, bomb.y - 42, `+${gGain}G`, PAL.goldMid, false);
  }

  if (S.builds.vampKick > 0) {
    boss.timeLeft = Math.min(boss.maxTime, boss.timeLeft + BOMB_LORD_CFG.vampTimeGain);
    PixelFX.text(W / 2, L.heroY - 72, `🩸 +${BOMB_LORD_CFG.vampTimeGain.toFixed(2)}s`, PAL.greenBright, false);
  }

  boss.kickStreak++;
  if (S.builds.lightning > 0 && boss.kickStreak % BOMB_LORD_CFG.lightningStreak === 0 && boss.hp > 0) {
    boss.hp = Math.max(0, boss.hp - (4 + S.builds.lightning * 2));
    boss.whiteFlash = 4; boss.hurtShake = 6;
    bossMotionHit(0, 2);
    boss.lightningBoltTimer = 10; S.cam.shake = 8; SFX.thunder();
    PixelFX.lightningStrike(W / 2, L.faceY + 12, L.hudBottom);
    Lighting.addFlash(W / 2, L.faceY, 185, 2.1, 'cool', 0.08, false);
    PixelFX.text(W / 2, L.faceY - 50, `⚡ ${boss.kickStreak}연속 낙뢰!`, PAL.blueBright, true);
    checkBombLordEnrage();
    if (boss.hp <= 0) finishBossStage('WIN');
  }
  updatePanel();
}

function triggerBombLordMiss(sourceBomb, missX) {
  const L = getBossLayout();
  if (S.shieldStacks > 0) {
    let target = sourceBomb;
    if (!target) {
      let bestY = -1;
      for (const b of boss.bombs) {
        if (b.state === 'incoming' && b.y > bestY) { bestY = b.y; target = b; }
      }
    }
    if (target) {
      S.shieldStacks--;
      notifyShieldBroken(W / 2, L.heroY - 20);
      flashBorder(PAL.blueBright, 0.28);
      showBanner(`🛡️ 수호 방패! (남은 방패: ${S.shieldStacks})`, 'MISS 1회 방어 + 여의주 1.5배 반사!', PAL.blueBright, PAL.ink, 0.9);
      reflectBomb(target, 'AUTO', BOMB_LORD_CFG.shieldAutoMult);
      return;
    }
  }

  if (sourceBomb) {
    const idx = boss.bombs.indexOf(sourceBomb);
    if (idx !== -1) boss.bombs.splice(idx, 1);
  }
  boss.kickStreak = 0;
  boss.stunTimer = BOMB_LORD_CFG.missStun;
  boss.timeLeft = Math.max(0, boss.timeLeft - BOMB_LORD_CFG.missTimePenalty);
  S.player.hitFlash = 8;
  S.cam.shake = 8;
  SFX.bombExplode();
  flashBorder(PAL.redMid, 0.25);
  PixelFX.burst(missX, L.zoneY, 14, [PAL.flash, PAL.redMid, PAL.redBright], -1.6);
  PixelFX.text(missX, L.zoneY - 22, `MISS! -${BOMB_LORD_CFG.missTimePenalty.toFixed(1)}s`, PAL.redMid, true);
}

function handleBossInput(dx) {
  if (S.state !== 'BOSS_FIGHT' || boss.stunTimer > 0) return;
  const L = getBossLayout();
  const steelMult = 1 + S.builds.steelBoots * 0.5;
  const feverMult = S.feverTimer > 0 ? 2.0 : 1.0;

  // 1) 방어형 보스 — 100F 철갑 해태(haetae) · 300F 불방망이 도깨비 대왕(iron_giant)
  if (isGuardBoss(boss.type)) {
    const isHaetae = boss.type === 'haetae';
    if (boss.guardSide !== 0 && boss.guardSide === dx) {
      if (S.shieldStacks > 0) {
        S.shieldStacks--;
        boss.guardSide = 0; boss.guardTimer = 0; boss.guardFlipPending = false; boss.guardFlipWarnTimer = 0;
        boss.guardCooldown = rollGuardCooldown();
        notifyShieldBroken(W / 2, L.heroY - 20);
        S.player.dir = dx; S.player.animState = 'KICK'; S.player.animTimer = 8; S.player.lungeX = dx * 10;
        SFX.shield(); flashBorder(PAL.blueBright, 0.28);
        if (isHaetae) PixelFX.shieldShatter(W / 2 + dx * 74, L.bossY, -dx);
        else PixelFX.fireClubBurst(W / 2 + dx * 76, L.bossY, -dx);
        showBanner(
          `🛡️ 수호 방패! (남은 방패: ${S.shieldStacks})`,
          isHaetae ? '철갑 파쇄 + 자동 반격!' : '불방망이 격파 + 자동 반격!',
          PAL.blueBright, PAL.ink, 0.9
        );
        dealBossDamage(3.0 * steelMult * feverMult, dx, 'COUNTER!', PAL.blueBright);
        updatePanel(); return;
      }
      boss.stunTimer = IRON_GIANT_CFG.stunDur;
      S.player.dir = dx; S.player.lungeX = -dx * 6; S.player.hitFlash = 6;
      S.cam.shake = 6; SFX.clang(); flashBorder(PAL.redMid, 0.2);
      if (isHaetae) PixelFX.shieldShatter(W / 2 + dx * 74, L.bossY, dx);
      else PixelFX.fireClubBurst(W / 2 + dx * 74, L.bossY, dx);
      PixelFX.text(
        W / 2 + dx * 42, L.bossY,
        isHaetae ? '🛡️ 철갑 방어 막힘!' : '🔥 불방망이 막힘!',
        isHaetae ? PAL.blueBright : PAL.redBright, true
      );
      return;
    }

    const isOpenWeak = boss.guardSide !== 0 && boss.guardSide !== dx;
    const isAlt = boss.guardSide === 0 && boss.lastInputDir !== 0 && boss.lastInputDir !== dx;
    boss.lastInputDir = dx;
    S.player.dir = dx; S.player.animState = boss.hitCount % 2 === 0 ? 'PUNCH' : 'KICK';
    S.player.animTimer = 6; S.player.lungeX = dx * 8; S.cam.punchX = dx * 3; S.cam.shake = isOpenWeak ? 4 : 3;
    PixelFX.smear(W / 2 + dx * 10, L.heroY - 29, dx, S.player.animState === 'KICK');
    SFX.step(boss.hitCount + 2);

    const hitMult = isOpenWeak ? IRON_GIANT_CFG.weakMult : (isAlt ? IRON_GIANT_CFG.altCritMult : 1.0);
    const hitLabel = isOpenWeak ? 'WEAK! 1.2x' : (isAlt ? 'CRIT! 1.3x' : 'HIT!');
    const hitCol = isOpenWeak ? PAL.greenBright : (isAlt ? PAL.goldBright : PAL.flash);
    dealBossDamage(1.0 * hitMult * steelMult * feverMult, dx, hitLabel, hitCol);
    return;
  }

  // 2) 400F 금두꺼비 요괴(golden_toad): 탄성 배 스쿼시/스트레치 연타 + 황금 배 부풀리기 반동
  if (boss.type === 'golden_toad') {
    if (boss.puffSide !== 0 && boss.puffSide === dx) {
      if (S.shieldStacks > 0) {
        S.shieldStacks--;
        boss.puffSide = 0; boss.puffTimer = 0; boss.puffFlipPending = false; boss.puffFlipWarnTimer = 0;
        boss.puffCooldown = rollPuffCooldown();
        const bonusG = Math.round(GOLDEN_TOAD_CFG.counterBonusGold * getGoldMult());
        S.gold += bonusG;
        notifyShieldBroken(W / 2, L.heroY - 20);
        S.player.dir = dx; S.player.animState = 'KICK'; S.player.animTimer = 8; S.player.lungeX = dx * 10;
        SFX.shield(); SFX.goldBomb(); flashBorder(PAL.goldBright, 0.30);
        PixelFX.coinBurst(W / 2 + dx * 48, L.bossY + 6, -dx, true);
        showBanner(`🛡️ 수호 방패! (남은 방패: ${S.shieldStacks})`, `황금 배 터뜨림 + 엽전 +${bonusG}G!`, PAL.goldMid, PAL.ink, 0.95);
        dealBossDamage(3.5 * steelMult * feverMult, dx, `💰 COUNTER! +${bonusG}G`, PAL.goldBright);
        updatePanel(); return;
      }
      // 부풀린 황금 배에 맞으면 탱탱 탄성 반동 + 짧은 경직
      boss.stunTimer = GOLDEN_TOAD_CFG.stunDur;
      boss.bellyCombo = 0;
      const m = ensureBossMotion();
      m.vsx += 3.4; m.vsy -= 2.8; m.vx -= dx * 120; m.boing = 0.30;
      S.player.dir = dx; S.player.lungeX = -dx * 10; S.player.hitFlash = 6;
      S.cam.shake = 6; SFX.deathBoing(); flashBorder(PAL.goldMid, 0.22);
      PixelFX.ring(W / 2 + dx * 68, L.bossY + 6, 44, [PAL.goldBright, PAL.flash]);
      PixelFX.coinBurst(W / 2 + dx * 56, L.bossY + 8, -dx, false);
      PixelFX.text(W / 2 + dx * 40, L.bossY - 6, '🐸 탱탱 반동!', PAL.goldBright, true);
      return;
    }

    const isOpenWeak = boss.puffSide !== 0 && boss.puffSide !== dx;
    const isAlt = boss.puffSide === 0 && boss.lastInputDir !== 0 && boss.lastInputDir !== dx;
    boss.lastInputDir = dx;
    boss.bellyCombo++;
    S.player.dir = dx; S.player.animState = boss.hitCount % 2 === 0 ? 'PUNCH' : 'KICK';
    S.player.animTimer = 6; S.player.lungeX = dx * 9; S.cam.punchX = dx * 3; S.cam.shake = isOpenWeak ? 5 : 3;
    PixelFX.smear(W / 2 + dx * 10, L.heroY - 29, dx, S.player.animState === 'KICK');
    SFX.step(boss.hitCount + 2);

    let goldTag = '';
    if (isOpenWeak) {
      const gGain = Math.round(GOLDEN_TOAD_CFG.weakBonusGold * getGoldMult());
      S.gold += gGain;
      goldTag = ` +${gGain}G`;
      if (boss.bellyCombo % 3 === 0) SFX.goldBomb();
    }
    const hitMult = isOpenWeak ? GOLDEN_TOAD_CFG.weakMult : (isAlt ? GOLDEN_TOAD_CFG.altCritMult : 1.0);
    const hitLabel = isOpenWeak
      ? `탱탱 약점! 1.35x${goldTag}`
      : (isAlt ? '탄성 CRIT! 1.3x' : 'BOING!');
    const hitCol = isOpenWeak ? PAL.goldBright : (isAlt ? PAL.greenBright : PAL.flash);
    dealBossDamage(1.0 * hitMult * steelMult * feverMult, dx, hitLabel, hitCol);
    if (isOpenWeak) updatePanel();
    return;
  }

  // 3) 이무기(호환 유지): 타겟 존 여의주 불구슬 킥백
  if (boss.type === 'bomb_lord') {
    const { goodHalf, perfectHalf } = getBombZoneHalf();
    let bestBomb = null;
    let bestDist = Infinity;
    for (const b of boss.bombs) {
      if (b.state === 'incoming' && b.lane === dx) {
        const d = Math.abs(b.y - L.zoneY);
        if (d <= goodHalf && d < bestDist) { bestDist = d; bestBomb = b; }
      }
    }
    if (bestBomb) {
      const isPerfect = bestDist <= perfectHalf;
      reflectBomb(
        bestBomb,
        isPerfect ? 'PERFECT' : 'GOOD',
        isPerfect ? BOMB_LORD_CFG.perfectMult : BOMB_LORD_CFG.goodMult
      );
      return;
    }

    // 타겟 존 밖 입력 처리: 날아오는 불구슬이 없으면 헛발차기만(억울한 경직 방지), 있으면 MISS 판정
    const incoming = boss.bombs.filter((b) => b.state === 'incoming');
    if (incoming.length === 0) {
      S.player.dir = dx; S.player.animState = 'KICK'; S.player.animTimer = 5; S.player.lungeX = dx * 6;
      return;
    }
    // 반대편 타겟 존 근처에 있던 불구슬을 오입력으로 놓친 경우 해당 불구슬을 소비해 중복 MISS 방지
    let nearBomb = null;
    let minNearDist = Infinity;
    for (const b of incoming) {
      const d = Math.abs(b.y - L.zoneY);
      if (d <= goodHalf + 20 && d < minNearDist) { minNearDist = d; nearBomb = b; }
    }
    S.player.dir = dx;
    triggerBombLordMiss(nearBomb, W / 2 + dx * BOMB_LORD_CFG.laneOffset);
    return;
  }

  // 4) 패링형 보스 — 200F 구미호(gumiho) · 산군 호랑이(slime_king): 3회 패링 → 그로기 극딜
  const isGumiho = boss.type === 'gumiho';
  if (boss.phase === 'PARRY') {
    if (boss.telegraphTimer > 0) {
      if (dx === boss.attackDir) {
        boss.telegraphTimer = 0; boss.parryCount++; boss.parryFlashTimer = 8;
        S.player.dir = dx; S.player.animState = 'KICK'; S.player.animTimer = 8; S.player.lungeX = dx * 10;
        S.hitStopTimer = 0.07; S.cam.shake = 6; SFX.parry(); flashBorder(PAL.goldBright, 0.22);
        PixelFX.smear(W / 2 + dx * 12, L.heroY - 29, dx, true);
        PixelFX.parryFlash(W / 2 + dx * 48, L.bossY + 6, dx);
        Lighting.addFlash(W / 2 + dx * 48, L.bossY + 6, 175, 2.05, 'cool', 0.08, false);
        const rem = Math.max(0, 3 - boss.parryCount);
        const pLabel = rem > 0 ? `⚡ PARRY ${boss.parryCount}/3 (남은 ${rem})` : '⚡ PARRY 3/3 · 그로기!';
        dealBossDamage(2.5 * steelMult * feverMult, dx, pLabel, rem > 0 ? PAL.blueBright : PAL.goldBright);
        if (boss.hp > 0 && boss.parryCount >= 3) {
          enterSangunGroggy();
        } else {
          queueNextSangunStrike(false);
        }
      } else if (S.shieldStacks > 0) {
        S.shieldStacks--; boss.telegraphTimer = 0; boss.parryCount++; boss.parryFlashTimer = 8;
        notifyShieldBroken(W / 2, L.heroY - 20);
        SFX.shield(); flashBorder(PAL.blueBright, 0.28);
        PixelFX.parryFlash(W / 2 + boss.attackDir * 48, L.bossY + 6, boss.attackDir);
        const rem = Math.max(0, 3 - boss.parryCount);
        showBanner(
          `🛡️ 수호 방패! (남은 방패: ${S.shieldStacks})`,
          isGumiho ? '실수 무효화 + 자동 여우불 패링!' : '실수 무효화 + 자동 발톱 패링!',
          PAL.blueBright, PAL.ink, 0.9
        );
        dealBossDamage(2.5 * steelMult * feverMult, boss.attackDir, rem > 0 ? `🛡️ PARRY ${boss.parryCount}/3` : '🛡️ PARRY 3/3!', PAL.goldBright);
        if (boss.hp > 0 && boss.parryCount >= 3) {
          enterSangunGroggy();
        } else {
          queueNextSangunStrike(false);
        }
        updatePanel();
      } else {
        boss.telegraphTimer = 0; boss.timeLeft = Math.max(0, boss.timeLeft - 1.5);
        queueNextSangunStrike(true);
        S.cam.shake = 8; SFX.hit(); flashBorder(PAL.redMid, 0.28);
        PixelFX.text(W / 2, L.heroY - 54, isGumiho ? '여우불 피격! -1.5s' : '발톱 피격! -1.5s', PAL.redMid, true);
      }
    }
  } else {
    const isAlt = boss.lastInputDir !== 0 && boss.lastInputDir !== dx;
    boss.lastInputDir = dx;
    S.player.dir = dx; S.player.animState = boss.hitCount % 2 === 0 ? 'PUNCH' : 'KICK';
    S.player.animTimer = 6; S.player.lungeX = dx * 8; S.cam.shake = 3;
    PixelFX.smear(W / 2 + dx * 10, L.heroY - 29, dx, S.player.animState === 'KICK');
    SFX.step(boss.hitCount + 4);
    dealBossDamage(1.2 * (isAlt ? 1.3 : 1.0) * steelMult * feverMult, dx, isAlt ? '극딜! 1.3x' : '강타!', PAL.goldBright);
  }
}

function updateBossFight(dt) {
  const L = getBossLayout();
  updateBossMotion(dt);
  boss.timeLeft -= dt;
  if (boss.stunTimer > 0) boss.stunTimer = Math.max(0, boss.stunTimer - dt);
  if (boss.whiteFlash > 0) boss.whiteFlash--;
  if (boss.hurtShake > 0) boss.hurtShake--;
  if (boss.lightningBoltTimer > 0) boss.lightningBoltTimer--;
  if (boss.parryFlashTimer > 0) boss.parryFlashTimer--;
  if (S.feverTimer > 0) S.feverTimer = Math.max(0, S.feverTimer - dt);

  if (isGuardBoss(boss.type)) {
    const isHaetae = boss.type === 'haetae';
    if (boss.guardTimer > 0) {
      boss.guardTimer -= dt;
      // 2바퀴(500F+): 방어 전개 중간에 주기적 빠른 반대 전환 예고 → 전환
      if (boss.loop >= 1 && boss.guardFlipPending && boss.guardFlipWarnTimer <= 0 &&
          boss.guardTimer <= IRON_GIANT_CFG.guardDur * IRON_GIANT_CFG.loop2FlipAtRatio) {
        boss.guardFlipWarnTimer = IRON_GIANT_CFG.loop2FlipWarnDur;
        SFX.shieldWarn();
      }
      if (boss.guardFlipWarnTimer > 0) {
        boss.guardFlipWarnTimer -= dt;
        if (boss.guardFlipWarnTimer <= 0 && boss.guardSide !== 0) {
          boss.guardFlipPending = false;
          boss.guardFlipped = true;
          boss.guardSide = -boss.guardSide;
          SFX.clang();
          S.cam.shake = Math.max(S.cam.shake, 5);
          if (isHaetae) PixelFX.shieldShatter(W / 2 + boss.guardSide * 74, L.bossY - 5, boss.guardSide);
          else PixelFX.fireClubBurst(W / 2 + boss.guardSide * 76, L.bossY - 5, boss.guardSide);
        }
      }
      if (boss.guardTimer <= 0) {
        boss.guardSide = 0; boss.guardTimer = 0;
        boss.guardFlipPending = false; boss.guardFlipWarnTimer = 0; boss.guardFlipped = false;
        boss.guardCooldown = rollGuardCooldown();
      }
    } else if (boss.guardWarnTimer > 0) {
      boss.guardWarnTimer -= dt;
      if (boss.guardWarnTimer <= 0) {
        boss.guardSide = boss.guardWarnSide;
        boss.guardWarnSide = 0;
        boss.guardWarnTimer = 0;
        boss.guardTimer = IRON_GIANT_CFG.guardDur;
        boss.guardFlipPending = boss.loop >= 1 && Math.random() < IRON_GIANT_CFG.loop2FlipChance;
        boss.guardFlipWarnTimer = 0;
        boss.guardFlipped = false;
        SFX.clang();
        S.cam.shake = Math.max(S.cam.shake, 4);
        if (isHaetae) PixelFX.shieldShatter(W / 2 + boss.guardSide * 74, L.bossY - 5, boss.guardSide);
        else PixelFX.fireClubBurst(W / 2 + boss.guardSide * 76, L.bossY - 5, boss.guardSide);
      }
    } else {
      boss.guardCooldown -= dt;
      if (boss.guardCooldown <= 0) {
        boss.guardWarnSide = Math.random() < 0.5 ? -1 : 1;
        boss.guardWarnTimer = boss.loop >= 1 ? IRON_GIANT_CFG.loop2WarnDur : IRON_GIANT_CFG.guardWarnDur;
        SFX.shieldWarn();
      }
    }
  } else if (boss.type === 'golden_toad') {
    if (boss.puffTimer > 0) {
      boss.puffTimer -= dt;
      if (boss.loop >= 1 && boss.puffFlipPending && boss.puffFlipWarnTimer <= 0 &&
          boss.puffTimer <= GOLDEN_TOAD_CFG.puffDur * GOLDEN_TOAD_CFG.loop2FlipAtRatio) {
        boss.puffFlipWarnTimer = GOLDEN_TOAD_CFG.loop2FlipWarnDur;
        SFX.shieldWarn();
      }
      if (boss.puffFlipWarnTimer > 0) {
        boss.puffFlipWarnTimer -= dt;
        if (boss.puffFlipWarnTimer <= 0 && boss.puffSide !== 0) {
          boss.puffFlipPending = false;
          boss.puffFlipped = true;
          boss.puffSide = -boss.puffSide;
          const m = ensureBossMotion();
          m.vsx += 2.8; m.vsy -= 2.4; m.vx += boss.puffSide * 110; m.boing = 0.26;
          SFX.deathBoing();
          S.cam.shake = Math.max(S.cam.shake, 5);
          PixelFX.coinBurst(W / 2 + boss.puffSide * 64, L.bossY + 6, boss.puffSide, false);
        }
      }
      if (boss.puffTimer <= 0) {
        boss.puffSide = 0; boss.puffTimer = 0;
        boss.puffFlipPending = false; boss.puffFlipWarnTimer = 0; boss.puffFlipped = false;
        boss.puffCooldown = rollPuffCooldown();
      }
    } else if (boss.puffWarnTimer > 0) {
      boss.puffWarnTimer -= dt;
      if (boss.puffWarnTimer <= 0) {
        boss.puffSide = boss.puffWarnSide;
        boss.puffWarnSide = 0;
        boss.puffWarnTimer = 0;
        boss.puffTimer = GOLDEN_TOAD_CFG.puffDur;
        boss.puffFlipPending = boss.loop >= 1 && Math.random() < GOLDEN_TOAD_CFG.loop2FlipChance;
        boss.puffFlipWarnTimer = 0;
        boss.puffFlipped = false;
        SFX.deathBoing();
        S.cam.shake = Math.max(S.cam.shake, 4);
        PixelFX.coinBurst(W / 2 + boss.puffSide * 64, L.bossY + 6, boss.puffSide, false);
      }
    } else {
      boss.puffCooldown -= dt;
      if (boss.puffCooldown <= 0) {
        boss.puffWarnSide = Math.random() < 0.5 ? -1 : 1;
        boss.puffWarnTimer = boss.loop >= 1 ? GOLDEN_TOAD_CFG.loop2WarnDur : GOLDEN_TOAD_CFG.puffWarnDur;
        SFX.shieldWarn();
      }
    }
  } else if (boss.type === 'bomb_lord') {
    if (boss.throwAnimTimer > 0) boss.throwAnimTimer = Math.max(0, boss.throwAnimTimer - dt);
    if (boss.zoneFlashL > 0) boss.zoneFlashL--;
    if (boss.zoneFlashR > 0) boss.zoneFlashR--;

    const isLoop2 = boss.loop >= 1;
    const afterDoubleCD = isLoop2 ? BOMB_LORD_CFG.loop2ThrowIntervalAfterDouble : BOMB_LORD_CFG.throwIntervalAfterDouble;
    const doubleGap = isLoop2 ? BOMB_LORD_CFG.loop2DoubleThrowGap : BOMB_LORD_CFG.doubleThrowGap;
    const singleCD = isLoop2
      ? BOMB_LORD_CFG.loop2ThrowInterval
      : (boss.enraged ? BOMB_LORD_CFG.throwIntervalEnrage : BOMB_LORD_CFG.throwIntervalNormal);

    if (boss.queuedThrow) {
      boss.queuedThrow.delay -= dt;
      if (boss.queuedThrow.delay <= 0) {
        const nextLane = boss.queuedThrow.lane;
        boss.queuedThrow = null;
        spawnLordBomb(nextLane);
        boss.throwCooldown = afterDoubleCD;
      }
    } else {
      boss.throwCooldown -= dt;
      if (boss.throwCooldown <= 0) {
        const lane = Math.random() < 0.5 ? -1 : 1;
        if (boss.enraged && boss.doubleToggle) {
          boss.doubleToggle = Math.random() < (isLoop2 ? 0.78 : 0.65);
          spawnLordBomb(lane);
          boss.queuedThrow = { lane: -lane, delay: doubleGap };
        } else {
          if (boss.enraged) boss.doubleToggle = true;
          spawnLordBomb(lane);
          boss.throwCooldown = singleCD;
        }
      }
    }

    const { goodHalf } = getBombZoneHalf();
    for (let i = boss.bombs.length - 1; i >= 0; i--) {
      const b = boss.bombs[i];
      if (!b) continue;
      if (S.tickCount % 2 === 0) {
        b.trail.push({ x: Math.round(b.x), y: Math.round(b.y) });
        if (b.trail.length > 5) b.trail.shift();
      }
      if (b.state === 'incoming') {
        if (S.feverTimer > 0 && !b.isGold) b.isGold = true;
        b.y += b.vy * dt;
        if (b.y > L.zoneY + goodHalf + 8) {
          triggerBombLordMiss(b, b.x);
          if (boss.hp <= 0) break;
        }
      } else {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.y <= L.faceY + 10) {
          boss.bombs.splice(i, 1);
          SFX.ko();
          S.cam.punchY = -4;
          S.cam.shake = Math.max(S.cam.shake, b.judge === 'PERFECT' ? 8 : 5);
          const cols = b.isGold
            ? [PAL.flash, PAL.goldBright, PAL.blueBright, PAL.blueMid]
            : [PAL.flash, PAL.goldBright, PAL.redBright, PAL.redMid];
          PixelFX.burst(W / 2, L.faceY, b.isGold ? 20 : 14, cols, -1.8);
          dealBossDamage(b.dmg, b.lane, b.isGold ? '💥 여의주 폭렬!' : '💥 불구슬 반사!', b.isGold ? PAL.blueBright : PAL.goldBright);
          if (boss.hp <= 0) break;
        }
      }
    }
  } else {
    // 패링형 보스 — 구미호(200F) / 산군 호랑이
    const isGumiho = boss.type === 'gumiho';
    if (boss.phase === 'PARRY') {
      if (boss.telegraphTimer > 0) {
        boss.telegraphTimer -= dt;
        if (boss.telegraphTimer <= 0) {
          if (S.shieldStacks > 0) {
            S.shieldStacks--; boss.parryCount++; boss.parryFlashTimer = 8;
            notifyShieldBroken(W / 2, L.heroY - 20); SFX.shield();
            PixelFX.parryFlash(W / 2 + boss.attackDir * 48, L.bossY + 6, boss.attackDir);
            if (boss.parryCount >= 3) enterSangunGroggy();
            else queueNextSangunStrike(false);
            updatePanel();
          } else {
            boss.timeLeft = Math.max(0, boss.timeLeft - 1.5);
            queueNextSangunStrike(true);
            S.cam.shake = 8; SFX.hit(); flashBorder(PAL.redMid, 0.25);
            PixelFX.text(W / 2, L.heroY - 54, isGumiho ? '여우불 피격! -1.5s' : '발톱 피격! -1.5s', PAL.redMid, true);
          }
        }
      } else {
        boss.attackPauseTimer -= dt;
        if (boss.attackPauseTimer <= 0) {
          boss.attackDir = Math.random() < 0.5 ? -1 : 1;
          boss.telegraphTimer = boss.telegraphMax;
        }
      }
    } else {
      boss.groggyTimer -= dt;
      if (boss.groggyTimer <= 0) {
        boss.phase = 'PARRY';
        boss.loop2VariantUsed = false;
        queueNextSangunStrike(false);
      }
    }
  }

  if (S.player.lungeX !== 0) S.player.lungeX *= 0.65;
  if (S.player.animTimer > 0 && --S.player.animTimer === 0) S.player.animState = 'IDLE';
  if (S.player.hitFlash > 0) S.player.hitFlash--;
  S.cam.punchX *= 0.6; S.cam.punchY *= 0.6;
  if (S.cam.shake > 0) S.cam.shake = Math.max(0, S.cam.shake - 0.6);
  PixelFX.update();
  if (boss.timeLeft <= 0 && boss.hp > 0) finishBossStage('ESCAPE');
}

function finishBossStage(result, finishDir = 1) {
  const L = getBossLayout();
  S.state = 'BOSS_OUTRO';
  boss.outroResult = result;
  boss.outroTimer = result === 'WIN' ? 1.1 : 0.9;
  boss.bombs.length = 0;
  boss.queuedThrow = null;
  if (result === 'WIN') {
    S.bossKOs++; S.hitStopTimer = 0.25; S.cam.shake = 12; SFX.best(); flashBorder(PAL.goldMid, 0.45);
    CritHitFX.spawn(W / 2, L.bossY, finishDir || S.player.dir || 1);
    Lighting.addFlash(W / 2, L.bossY, 220, 2.2, 'warm', 0.14, false);
    PixelFX.burst(W / 2, L.bossY, 30, [PAL.flash, PAL.goldBright, PAL.redBright, PAL.blueBright], -2.8);
    showBanner('👑 BOSS KO!!', '시간 100% 완충 + 150G + 보스 스킬 상점!', PAL.goldMid, PAL.ink, 1.3);
  } else {
    SFX.gameOver(); flashBorder(PAL.redMid, 0.35);
    showBanner('💨 보스 도주!', '시간 30%로 등반 재개', PAL.redMid, PAL.flash, 1.1);
  }
  updatePanel();
}

function exitBossToStairs() {
  requestInterpSnap(); // 보스 → 계단 복귀
  while (S.nextBossFloor <= S.floor) S.nextBossFloor += BOSS_INTERVAL;
  PixelFX.clear();
  S.landingInputGrace = 0.5; S.landingTimerGrace = 0.5; S.showNextArrowHighlight = true;
  if (boss.outroResult === 'WIN') {
    S.timeGauge = 100; S.gold += Math.round(150 * getGoldMult());
    S.isBossShop = true; openShop();
  } else {
    S.timeGauge = 30; S.state = 'PLAYING';
  }
  updatePanel();
}

// ----- 이무기 여의주 불구슬 렌더러 (32색 단청 PAL 전용 · 반투명 금지) -----
function drawBombSprite(b, ox, oy) {
  const bx = Math.round(b.x + ox);
  const by = Math.round(b.y + oy);
  const isGold = b.isGold || S.feverTimer > 0;
  const isRef = b.state === 'reflected';
  const f = (S.tickCount >> 2) & 1;

  // 1) 낙하/반사 불꽃 꼬리 (오브 궤적 + 불꽃 혀)
  const auraOuter = isGold ? PAL.blueMid : PAL.redMid;
  const auraInner = isGold ? PAL.blueBright : PAL.redBright;
  const tailDirY = isRef ? 1 : -1; // 낙하 중엔 위로, 반사 중엔 아래로 불꽃 꼬리
  b.trail.forEach((pt, idx) => {
    const px = Math.round(pt.x + ox);
    const py = Math.round(pt.y + oy);
    const sz = idx < 2 ? 4 : (idx < 4 ? 6 : 8);
    const tc = idx < 2 ? auraOuter : (idx < 4 ? auraInner : PAL.goldBright);
    rect(px - Math.floor(sz / 2) - 1, py - Math.floor(sz / 2) - 1, sz + 2, sz + 2, PAL.ink);
    rect(px - Math.floor(sz / 2), py - Math.floor(sz / 2), sz, sz, tc);
  });
  // 오브 바로 뒤 불꽃 혀 3가닥 (낙하 불꽃 꼬리 강조)
  const flameBaseY = by + tailDirY * 10;
  rect(bx - 5, flameBaseY + (tailDirY < 0 ? -6 : 0), 10, 6, PAL.ink);
  rect(bx - 4, flameBaseY + (tailDirY < 0 ? -5 : 0), 8, 5, auraOuter);
  rect(bx - 2, flameBaseY + (tailDirY < 0 ? -9 - f * 2 : 2), 4, 7 + f * 2, auraInner);
  rect(bx - 1, flameBaseY + (tailDirY < 0 ? -5 : 1), 2, 4, PAL.goldBright);
  rect(bx - 6 + f * 2, flameBaseY + (tailDirY < 0 ? -4 : 1), 2, 3, auraInner);
  rect(bx + 4 - f * 2, flameBaseY + (tailDirY < 0 ? -4 : 1), 2, 3, auraInner);

  // 2) ink 외곽선 + 2프레임 오라 링 (redBright/redMid 또는 blueBright/blueMid)
  rect(bx - 11, by - 7, 22, 14, PAL.ink);
  rect(bx - 7, by - 11, 14, 22, PAL.ink);
  rect(bx - 9, by - 9, 18, 18, PAL.ink);

  rect(bx - 9, by - 6, 18, 12, auraOuter);
  rect(bx - 6, by - 9, 12, 18, auraOuter);
  rect(bx - 7, by - 7, 14, 14, f ? auraInner : auraOuter);
  rect(bx - 6, by - 6, 12, 12, auraInner);

  // 3) 여의주 내부 금빛·순백 코어 (goldBright / flash)
  rect(bx - 4, by - 4, 8, 8, PAL.goldMid);
  rect(bx - 3, by - 3, 6, 6, PAL.goldBright);
  rect(bx - 2, by - 2, 4, 4, PAL.flash);
  // 4방향 여의주 광채 스파크 (2프레임 교차)
  const spOff = f ? 11 : 10;
  rect(bx - spOff, by - 1, 2, 2, PAL.goldBright);
  rect(bx + spOff - 2, by - 1, 2, 2, PAL.goldBright);
  if (isGold) {
    rect(bx - 1, by - spOff, 2, 2, PAL.flash);
    rect(bx - 1, by + spOff - 2, 2, 2, PAL.flash);
  }

  // 4) 킥백 반사 중 고속 영력 날개 강조
  if (isRef) {
    rect(bx - 13, by - 3, 3, 6, PAL.flash);
    rect(bx + 10, by - 3, 3, 6, PAL.flash);
    rect(bx - 11, by - 5, 2, 10, PAL.goldBright);
    rect(bx + 9, by - 5, 2, 10, PAL.goldBright);
  }
}

// ----- 도깨비 대왕 가시 불방망이 & 화염 예고 도형 (32색 단청 PAL 전용) -----
function drawDokkaebiFireClubWarn(wx, by, isFlip) {
  const f = (S.tickCount >> 1) & 1;
  // 화염 기둥 + 불방망이 솟아오름 예고 실루엣
  rect(wx - 24, by - 72, 48, 114, PAL.ink);
  rect(wx - 21, by - 69, 42, 108, f ? PAL.redMid : PAL.redDark);
  rect(wx - 17, by - 64, 34, 98, f ? PAL.redBright : PAL.redMid);
  // 예고 불꽃 혀 상단
  rect(wx - 14, by - 78 - f * 4, 8, 12, PAL.redBright);
  rect(wx - 4, by - 84 - f * 4, 8, 18, PAL.goldBright);
  rect(wx + 6, by - 76 - f * 4, 8, 10, PAL.redBright);
  // 내부 예고 방망이 윤곽
  rect(wx - 11, by - 54, 22, 62, PAL.woodDark);
  rect(wx - 6, by + 8, 12, 24, PAL.woodDark);
  rect(wx - 9, by - 50, 18, 54, f ? PAL.goldBright : PAL.goldMid);
  ctx.font = "18px 'SBEmoji12', 'DazelDS15', monospace";
  ctx.textAlign = 'center';
  ctx.fillStyle = PAL.ink;
  ctx.fillText(isFlip ? '⚡' : '!', wx, by - 14);
}

function drawDokkaebiFireClub(gx, by, side) {
  const f = (S.tickCount >> 2) & 1;
  // 1) 뒤쪽 화염 아우라 (redMid / redBright / goldBright 2프레임 일렁임)
  rect(gx - 22, by - 78 - f * 4, 44, 20 + f * 4, PAL.redMid);
  rect(gx - 16, by - 86 - f * 4, 12, 18, PAL.redBright);
  rect(gx + 4, by - 82 - (1 - f) * 4, 12, 16, PAL.redBright);
  rect(gx - 6, by - 90 - f * 4, 12, 20, PAL.goldBright);
  // 좌우 불꽃 스파크
  rect(gx - 26, by - 48 + f * 6, 6, 12, PAL.redBright);
  rect(gx + 20, by - 42 - f * 6, 6, 12, PAL.redBright);
  rect(gx - 24, by - 22 - f * 4, 4, 8, PAL.goldBright);
  rect(gx + 20, by - 18 + f * 4, 4, 8, PAL.goldBright);

  // 2) 방망이 손잡이 (하단) + 황금 띠
  rect(gx - 8, by + 8, 16, 36, PAL.ink);
  rect(gx - 6, by + 10, 12, 32, PAL.woodDark);
  rect(gx - 4, by + 10, 5, 32, PAL.woodMid);
  rect(gx - 7, by + 16, 14, 4, PAL.goldMid);
  rect(gx - 7, by + 32, 14, 5, PAL.goldMid);
  rect(gx - 5, by + 33, 10, 2, PAL.goldBright);

  // 3) 거대 가시 불방망이 머리 본체 (ink 외곽 + woodDark/woodMid 나무결 + goldMid 띠)
  rect(gx - 19, by - 66, 38, 76, PAL.ink);
  rect(gx - 16, by - 63, 32, 70, PAL.woodDark);
  rect(gx - 13, by - 61, 18, 66, PAL.woodMid);
  // 방망이 황금 띠 3단
  rect(gx - 16, by - 56, 32, 5, PAL.goldMid);
  rect(gx - 16, by - 32, 32, 5, PAL.goldMid);
  rect(gx - 16, by - 8, 32, 5, PAL.goldMid);
  rect(gx - 14, by - 55, 16, 2, PAL.goldBright);
  rect(gx - 14, by - 31, 16, 2, PAL.goldBright);

  // 4) 돌출 철/황금 가시 (좌·우 4쌍 + 상단 3개)
  const spikeYs = [-58, -42, -26, -10];
  for (let i = 0; i < spikeYs.length; i++) {
    const sy = by + spikeYs[i];
    // 왼쪽 가시
    rect(gx - 26, sy - 3, 9, 8, PAL.ink);
    rect(gx - 24, sy - 2, 7, 6, PAL.goldMid);
    rect(gx - 24, sy - 1, 3, 3, PAL.goldBright);
    // 오른쪽 가시
    rect(gx + 17, sy - 3, 9, 8, PAL.ink);
    rect(gx + 17, sy - 2, 7, 6, PAL.goldMid);
    rect(gx + 21, sy - 1, 3, 3, PAL.goldBright);
  }
  // 상단 돌기 가시 3개
  for (const oxSpike of [-12, -2, 8]) {
    rect(gx + oxSpike - 1, by - 73, 6, 8, PAL.ink);
    rect(gx + oxSpike, by - 72, 4, 6, PAL.goldMid);
    rect(gx + oxSpike + 1, by - 72, 2, 3, PAL.goldBright);
  }
  // 중앙 타오르는 화염 코어 (전개 중 불타는 질감)
  const flameShift = side * 2;
  rect(gx - 8 + flameShift, by - 48, 16, 14, PAL.redMid);
  rect(gx - 6 + flameShift, by - 46, 12, 10, PAL.redBright);
  rect(gx - 3 + flameShift, by - 44 + (f ? -2 : 0), 6, 6, PAL.goldBright);
}

// ----- 산군 호랑이 공격 예고 (발톱 + 포효 파동), 패링 3칸 배지, 그로기 어지럼 별 -----
function drawSangunParryPips(bx, topY) {
  const filled = boss.phase === 'GROGGY' ? 3 : boss.parryCount;
  const pipW = 16, pipH = 10, gap = 6;
  const totalW = 3 * pipW + 2 * gap;
  const startX = Math.round(bx - totalW / 2);
  rect(startX - 5, topY - 3, totalW + 10, pipH + 6, PAL.ink);
  rect(startX - 3, topY - 1, totalW + 6, pipH + 2, PAL.night);
  for (let i = 0; i < 3; i++) {
    const px = startX + i * (pipW + gap);
    const active = i < filled;
    rect(px, topY, pipW, pipH, active ? (boss.phase === 'GROGGY' ? PAL.goldBright : PAL.blueBright) : PAL.stoneDark);
    if (active) {
      rect(px + 2, topY + 2, pipW - 4, 3, PAL.flash);
      rect(px + 2, topY + pipH - 3, pipW - 4, 2, PAL.goldMid);
    } else {
      rect(px + 2, topY + 2, pipW - 4, 2, PAL.stoneMid);
    }
  }
}

function drawSangunClawTelegraph(bx, by, dir, progress) {
  const cx = Math.round(bx + dir * 82);
  const cy = Math.round(by - 22 - Math.round(progress * 10));
  const f = (S.tickCount >> 1) & 1;
  const isFast = boss.strikeTempo === 'fast';
  const isDelay = boss.strikeTempo === 'delay';

  // 1) 포효 파동 (수축/팽창하는 단색 픽셀 충격파 링, 알파 금지)
  const radOuter = Math.round(18 + (1 - progress) * 30);
  const radInner = Math.max(10, radOuter - 10);
  const ringCol = isFast ? (f ? PAL.blueBright : PAL.goldBright) : (f ? PAL.goldBright : PAL.redBright);
  ctx.strokeStyle = PAL.ink; ctx.lineWidth = 6;
  ctx.strokeRect(cx - radOuter, cy - radOuter, radOuter * 2, radOuter * 2);
  ctx.strokeStyle = ringCol; ctx.lineWidth = 3;
  ctx.strokeRect(cx - radOuter, cy - radOuter, radOuter * 2, radOuter * 2);
  ctx.strokeStyle = isFast ? PAL.blueMid : PAL.redMid; ctx.lineWidth = 2;
  ctx.strokeRect(cx - radInner, cy - radInner, radInner * 2, radInner * 2);

  // 2) 호랑이 앞발 + 3가닥 날카로운 발톱 예고 궤적
  const pawX = cx - 18, pawY = cy - 16;
  rect(pawX - 2, pawY - 2, 40, 32, PAL.ink);
  rect(pawX, pawY, 36, 28, isFast ? PAL.goldBright : PAL.goldMid);
  rect(pawX + 2, pawY + 2, 32, 6, PAL.goldBright);
  // 호랑이 줄무늬 (ink)
  rect(pawX + 6, pawY + 9, 24, 3, PAL.ink);
  rect(pawX + 10, pawY + 16, 18, 3, PAL.ink);

  // 3가닥 발톱 할퀴기 아크 (공격 방향 안쪽으로 대각선 돌출)
  for (let i = 0; i < 3; i++) {
    const clX = cx - 12 + i * 11;
    const clY = cy + 12 + (i === 1 ? 4 : 0);
    const slashLen = 14 + Math.round(progress * 10);
    for (let s = 0; s < 3; s++) {
      const sx = clX - dir * s * 4;
      const sy = clY + s * Math.round(slashLen / 3);
      rect(sx - 2, sy - 1, 7, 7, PAL.ink);
      rect(sx - 1, sy, 5, 5, s === 0 ? PAL.flash : (f ? PAL.goldBright : PAL.redBright));
    }
  }

  // 2바퀴 템포 변주 예고 배지 (기습 / 엇박)
  if (isFast || isDelay) {
    const tagText = isFast ? '⚡ 기습!' : '⏳ 엇박!';
    const tagBg = isFast ? PAL.blueMid : PAL.redMid;
    rect(cx - 26, cy - 36, 52, 15, PAL.ink);
    rect(cx - 24, cy - 34, 48, 11, tagBg);
    ctx.font = "11px 'SBEmoji12', 'DazelDS15', monospace";
    ctx.textAlign = 'center';
    ctx.fillStyle = PAL.goldBright;
    ctx.fillText(tagText, cx, cy - 25);
  }
}

function drawSangunDizzyStars(bx, by) {
  const t = S.tickCount * 0.16;
  const headY = by - 76;
  // 타원 궤도 위 어지럼 픽셀 별 3개 (goldBright / flash / blueBright + ink 외곽선)
  const starCols = [PAL.goldBright, PAL.flash, PAL.blueBright];
  for (let i = 0; i < 3; i++) {
    const ang = t + (i * Math.PI * 2) / 3;
    const sx = Math.round(bx + Math.cos(ang) * 34);
    const sy = Math.round(headY + Math.sin(ang) * 9);
    const col = starCols[(i + ((S.tickCount >> 3) & 1)) % starCols.length];
    rect(sx - 5, sy - 2, 10, 4, PAL.ink);
    rect(sx - 2, sy - 5, 4, 10, PAL.ink);
    rect(sx - 4, sy - 1, 8, 2, col);
    rect(sx - 1, sy - 4, 2, 8, col);
    rect(sx - 1, sy - 1, 2, 2, PAL.flash);
  }
  // 양옆 어지럼 땀방울 픽셀 틱
  const bob = ((S.tickCount >> 2) & 1) ? -2 : 2;
  rect(bx - 48, headY + 12 + bob, 4, 6, PAL.ink);
  rect(bx - 47, headY + 13 + bob, 2, 4, PAL.blueBright);
  rect(bx + 44, headY + 12 - bob, 4, 6, PAL.ink);
  rect(bx + 45, headY + 13 - bob, 2, 4, PAL.blueBright);
}

// ----- 100F 철갑 해태: 철갑 방패 예고 & 전개 도형 (32색 단청 PAL 전용) -----
function drawHaetaeIronGuardWarn(wx, by, isFlip) {
  const f = (S.tickCount >> 1) & 1;
  rect(wx - 22, by - 66, 44, 102, PAL.ink);
  rect(wx - 19, by - 63, 38, 96, f ? PAL.blueMid : PAL.blueDark);
  rect(wx - 15, by - 58, 30, 86, f ? PAL.blueBright : PAL.stoneMid);
  rect(wx - 10, by - 46, 20, 62, PAL.stoneDark);
  rect(wx - 8, by - 42, 16, 54, f ? PAL.goldBright : PAL.stoneLight);
  ctx.font = "18px 'SBEmoji12', 'DazelDS15', monospace";
  ctx.textAlign = 'center';
  ctx.fillStyle = PAL.ink;
  ctx.fillText(isFlip ? '⚡' : '!', wx, by - 10);
}

function drawHaetaeIronGuard(gx, by, side) {
  const f = (S.tickCount >> 2) & 1;
  // 청철갑 해태 방패 본체 (stoneDark / stoneMid / stoneLight / blueBright + goldMid 문양)
  rect(gx - 22, by - 64, 44, 98, PAL.ink);
  rect(gx - 19, by - 61, 38, 92, PAL.stoneDark);
  rect(gx - 16, by - 58, 32, 86, PAL.stoneMid);
  rect(gx - 14, by - 56, 14, 82, PAL.stoneLight);
  // 상·하 금황 테두리 & 중앙 해태 비늘 문양
  rect(gx - 19, by - 61, 38, 6, PAL.goldMid);
  rect(gx - 19, by + 25, 38, 6, PAL.goldMid);
  rect(gx - 16, by - 59, 16, 2, PAL.goldBright);
  // 청광 방어 파동 테두리
  const edgeX = side === -1 ? gx - 24 : gx + 20;
  rect(edgeX, by - 54 + f * 4, 4, 74, f ? PAL.blueBright : PAL.blueMid);
  // 중앙 황금 태극·구름 인장
  rect(gx - 10, by - 26, 20, 22, PAL.ink);
  rect(gx - 8, by - 24, 16, 18, PAL.goldMid);
  rect(gx - 5, by - 21, 10, 12, f ? PAL.goldBright : PAL.blueBright);
  rect(gx - 2, by - 18, 4, 6, PAL.flash);
}

// ----- 400F 금두꺼비 요괴: 황금 배 부풀리기 예고 & 탄성 방어막 (32색 단청 PAL 전용) -----
function drawGoldenToadPuffWarn(wx, by, isFlip) {
  const f = (S.tickCount >> 1) & 1;
  rect(wx - 24, by - 56, 48, 86, PAL.ink);
  rect(wx - 21, by - 53, 42, 80, f ? PAL.goldMid : PAL.goldDark);
  rect(wx - 17, by - 48, 34, 70, f ? PAL.goldBright : PAL.goldMid);
  rect(wx - 11, by - 36, 22, 46, PAL.hanji);
  ctx.font = "18px 'SBEmoji12', 'DazelDS15', monospace";
  ctx.textAlign = 'center';
  ctx.fillStyle = PAL.ink;
  ctx.fillText(isFlip ? '⚡' : '!', wx, by - 8);
}

function drawGoldenToadBellyPuff(gx, by, side) {
  const f = (S.tickCount >> 2) & 1;
  const swell = f ? 3 : 0;
  // 탱탱하게 부푼 황금 탄성 파동 아크 + 엽전 문양
  rect(gx - 24 - swell, by - 46, 48 + swell * 2, 74, PAL.ink);
  rect(gx - 20 - swell, by - 52, 40 + swell * 2, 86, PAL.ink);
  rect(gx - 21 - swell, by - 43, 42 + swell * 2, 68, PAL.goldDark);
  rect(gx - 17 - swell, by - 49, 34 + swell * 2, 80, PAL.goldMid);
  rect(gx - 13 - swell, by - 44, 26 + swell * 2, 66, PAL.goldBright);
  rect(gx - 8, by - 36, 16, 48, PAL.hanji);
  // 중앙 황금 엽전 (사각 구멍)
  rect(gx - 9, by - 22, 18, 18, PAL.ink);
  rect(gx - 7, by - 20, 14, 14, f ? PAL.flash : PAL.goldBright);
  rect(gx - 3, by - 16, 6, 6, PAL.ink);
  // 탄성 반동 파동선
  const waveX = gx + side * (26 + swell);
  rect(waveX - 2, by - 34, 4, 48, f ? PAL.flash : PAL.goldBright);
  rect(waveX + side * 4 - 1, by - 24, 3, 28, PAL.goldMid);
}

function renderBombLordArena(bx, by, wf, ox, oy) {
  const L = getBossLayout();
  const { goodHalf, perfectHalf } = getBombZoneHalf();
  const leftX = Math.round(W / 2 - BOMB_LORD_CFG.laneOffset + ox);
  const rightX = Math.round(W / 2 + BOMB_LORD_CFG.laneOffset + ox);
  const zoneY = Math.round(L.zoneY + oy);
  const railTop = Math.round(L.spawnY + 8 + oy);
  const blinkOn = S.tickCount % 10 < 5;

  // 1) 좌/우 투척 레인 레일 + 점멸 타겟 존
  [-1, 1].forEach((lane) => {
    const lx = lane === -1 ? leftX : rightX;
    const hasIncoming = boss.bombs.some((b) => b.state === 'incoming' && b.lane === lane);
    const inZone = boss.bombs.some(
      (b) => b.state === 'incoming' && b.lane === lane && Math.abs(b.y - L.zoneY) <= goodHalf
    );
    const flash = lane === -1 ? boss.zoneFlashL > 0 : boss.zoneFlashR > 0;

    // 수직 레인 가이드 (단색 + 점선 틱, 반투명 없음)
    const railH = Math.max(24, zoneY - railTop - goodHalf);
    rect(lx - 20, railTop, 40, railH, PAL.night);
    const railCol = hasIncoming ? (boss.enraged ? PAL.redBright : PAL.goldMid) : PAL.stoneDark;
    for (let y = railTop + 6; y < zoneY - goodHalf; y += 14) {
      rect(lx - 20, y, 2, 6, railCol);
      rect(lx + 18, y, 2, 6, railCol);
    }

    // 타겟 존 본체
    const zw = 56;
    const zh = goodHalf * 2;
    const zx = lx - zw / 2;
    const zy = zoneY - goodHalf;
    const borderCol = flash
      ? PAL.flash
      : inZone
        ? (blinkOn ? PAL.greenBright : PAL.flash)
        : S.feverTimer > 0
          ? (blinkOn ? PAL.goldBright : PAL.redBright)
          : (blinkOn ? PAL.blueBright : PAL.stoneDark);

    rect(zx - 3, zy - 3, zw + 6, zh + 6, borderCol);
    rect(zx, zy, zw, zh, flash ? PAL.goldMid : PAL.night);

    // PERFECT 중앙 밴드
    const ph = perfectHalf * 2;
    const py = zoneY - perfectHalf;
    rect(zx + 2, py, zw - 4, ph, inZone ? PAL.blueDark : PAL.ink);
    rect(zx + 2, zoneY - 2, zw - 4, 4, S.feverTimer > 0 ? PAL.goldBright : (inZone ? PAL.greenBright : PAL.goldMid));
    // PERFECT 코너 브래킷
    rect(zx + 2, py, 8, 2, PAL.goldBright);
    rect(zx + zw - 10, py, 8, 2, PAL.goldBright);
    rect(zx + 2, py + ph - 2, 8, 2, PAL.goldBright);
    rect(zx + zw - 10, py + ph - 2, 8, 2, PAL.goldBright);

    // 하단 방향 키 표시 (바닥 금색 라인 아래 깔끔하게 배치)
    ctx.font = "12px 'SBEmoji12', 'DazelDS15', monospace";
    ctx.textAlign = 'center';
    ctx.fillStyle = inZone ? PAL.greenBright : PAL.hanji;
    ctx.fillText(lane === -1 ? '◀' : '▶', lx, Math.max(L.floorY + 18 + oy, zy + zh + 16));
  });

  // 2) 이무기 스프라이트 (본체 lit: false 유지, 피격 섬광 wf만 라이팅)
  const skin = wf ? PAL.flash : (boss.enraged ? PAL.redBright : PAL.greenLight);
  const skinShade = wf ? PAL.flash : (boss.enraged ? PAL.redMid : PAL.greenMid);
  const vest = wf ? PAL.flash : PAL.woodDark;

  // 분노 오라 스파크 (2바퀴 개전 즉시 분노 시 화염 아우라 한층 강화)
  if (boss.enraged && !wf) {
    const f = (S.tickCount >> 2) & 1;
    const aCol = f ? PAL.redMid : PAL.redBright;
    const aCore = f ? PAL.goldBright : PAL.goldMid;
    rect(bx - 68, by - 78, 136, 6, aCol);
    rect(bx - 74, by - 60, 6, 48, aCol);
    rect(bx + 68, by - 60, 6, 48, aCol);
    // 솟아오르는 분노 화염 스파크
    for (let i = 0; i < 4; i++) {
      const sx = bx - 54 + i * 36 + (f ? 2 : -2);
      const sy = by - 84 - ((S.tickCount + i * 7) % 14);
      rect(sx - 2, sy, 4, 8, i % 2 === 0 ? aCore : aCol);
    }
    if (boss.loop >= 1) {
      rect(bx - 78, by - 46 + (f ? -4 : 4), 4, 24, aCore);
      rect(bx + 74, by - 46 + (f ? 4 : -4), 4, 24, aCore);
    }
  }

  const bombSp = resolveBossSprite('bomb_lord');
  const bossBottomOff = L.isPC ? 36 : 44;
  let drewBombSprite = !!(bombSp && drawWithPose(bx, by + bossBottomOff, getBossPose(), () => drawSpriteFrame(bombSp.sheet, bombSp.slot, bx, by + bossBottomOff, { w: L.bossSize, h: L.bossSize, whiteFlash: wf, lit: wf }))); // 이무기 본체 lit: false 유지 (피격 섬광만 라이팅)

  // 외부 시트 미로드 시 프로시저럴 이무기 폴백
  if (!drewBombSprite) {
    const bakedBombLord = bakeProceduralSprite(
      boss.enraged ? 'proc_boss_bomb_lord_enraged' : 'proc_boss_bomb_lord',
      76, 68,
      (pRect) => {
        const cx = 38, cy = 50;
        const sk = boss.enraged ? PAL.redBright : PAL.greenLight;
        const sh = boss.enraged ? PAL.redMid : PAL.greenMid;
        // 뿔
        pRect(cx - 32, cy - 44, 10, 14, PAL.ink);
        pRect(cx - 30, cy - 42, 6, 10, PAL.goldMid);
        pRect(cx + 22, cy - 44, 10, 14, PAL.ink);
        pRect(cx + 24, cy - 42, 6, 10, PAL.goldMid);
        // 몸통 & 비늘
        pRect(cx - 28, cy - 13, 56, 31, PAL.ink);
        pRect(cx - 26, cy - 11, 52, 27, PAL.woodDark);
        pRect(cx - 24, cy + 1, 48, 5, PAL.goldDark);
        pRect(cx - 3, cy, 6, 7, PAL.goldMid);
        // 머리
        pRect(cx - 23, cy - 35, 46, 26, PAL.ink);
        pRect(cx - 21, cy - 33, 42, 22, sk);
        pRect(cx - 21, cy - 17, 42, 6, sh);
        // 눈 & 이빨
        pRect(cx - 14, cy - 27, 9, 6, PAL.ink);
        pRect(cx + 5, cy - 27, 9, 6, PAL.ink);
        const eyeC = boss.enraged ? PAL.redMid : PAL.goldBright;
        pRect(cx - 11, cy - 25, 4, 3, eyeC);
        pRect(cx + 7, cy - 25, 4, 3, eyeC);
        pRect(cx - 12, cy - 17, 24, 5, PAL.ink);
        pRect(cx - 10, cy - 17, 4, 3, PAL.flash);
        pRect(cx + 6, cy - 17, 4, 3, PAL.flash);
      }
    );
    drewBombSprite = drawLitSprite(bakedBombLord, bx, by + 36, { scale: 2, whiteFlash: wf });
  } else if (wf) {
    rect(bx - 48, by - 30, 96, 8, PAL.flash);
    rect(bx - 6, by - 70, 12, 88, PAL.flash);
  }

  if (!drewBombSprite) {
    rect(bx - 56, by - 26, 112, 62, PAL.ink);
    rect(bx - 52, by - 22, 104, 54, vest);
    rect(bx - 46, by - 70, 92, 52, PAL.ink);
    rect(bx - 42, by - 66, 84, 44, skin);
    rect(bx - 42, by - 34, 84, 12, skinShade);
  }

  // 3) 날아오는 & 반사되는 여의주 불구슬들
  boss.bombs.forEach((b) => drawBombSprite(b, ox, oy));

  // 4) 상단 안내 바 (한국 설화 문구 통일)
  const barBg = S.feverTimer > 0 ? PAL.redBright : (boss.enraged ? PAL.redMid : PAL.goldMid);
  const barFg = (S.feverTimer > 0 || boss.enraged) ? PAL.flash : PAL.ink;
  const barText = S.feverTimer > 0
    ? '🌟 피버! 전 불구슬 영력화 · 타겟 존 1.3배!'
    : boss.enraged
      ? (boss.loop >= 1 ? '🔥 폭주 이무기! 고속 여의주 ◀ / ▶ 킥백!' : '🔥 이무기 분노! 2연속 불구슬 ◀ / ▶ 킥백!')
      : '🐉 타겟 존에 맞춰 ◀ / ▶ 여의주 불구슬 킥백!';
  rect(20, L.bannerY, W - 40, 24, PAL.ink);
  rect(22, L.bannerY + 2, W - 44, 20, barBg);
  ctx.font = "11px 'SBEmoji12', 'DazelDS15', monospace";
  ctx.textAlign = 'center';
  ctx.fillStyle = barFg;
  ctx.fillText(barText, W / 2, L.bannerY + 16);
}

function drawBossArenaBackdrop(L) {
  // 보스 아레나 전폭·전고 풀블리드 단청 전각 야경 배경 (32색 PAL · 어두운 명도 대역으로 보스/플레이어 가독성 유지)
  const skyMidY = Math.round(L.hudBottom + (L.floorY - L.hudBottom) * 0.44);
  const skyLowY = Math.round(L.hudBottom + (L.floorY - L.hudBottom) * 0.78);
  rect(0, 0, W, skyMidY, PAL.ink);
  rect(0, skyMidY, W, skyLowY - skyMidY, PAL.night);
  rect(0, skyLowY, W, Math.max(0, L.floorY - skyLowY), PAL.blueDark);
  // 경계 2px 픽셀 체커 디더 (반투명 없이 자연스러운 단청 야경 그라데이션)
  for (let x = 0; x < W; x += 4) {
    rect(x, skyMidY - 2, 2, 2, PAL.night);
    rect(x + 2, skyMidY, 2, 2, PAL.ink);
    rect(x, skyLowY - 2, 2, 2, PAL.blueDark);
    rect(x + 2, skyLowY, 2, 2, PAL.night);
  }
  // 좌우 전각 기둥 프레임 (전투 중앙 레인을 가리지 않는 양 끝 12px)
  const pillarW = L.isPC ? 14 : 10;
  const pTop = L.hudBottom;
  const pH = Math.max(0, L.floorY - pTop);
  for (const side of [0, 1]) {
    const px = side === 0 ? 0 : W - pillarW;
    rect(px, pTop, pillarW, pH, PAL.woodDark);
    rect(px + (side === 0 ? pillarW - 3 : 1), pTop, 2, pH, PAL.redDark);
    rect(px, pTop, pillarW, 6, PAL.stoneDark);
    rect(px, pTop + 6, pillarW, 2, PAL.goldDark);
    rect(px, L.floorY - 12, pillarW, 12, PAL.stoneDark);
    rect(px, L.floorY - 14, pillarW, 2, PAL.goldDark);
  }
  // 바닥 전폭 석재 타일 + 금황 테두리
  rect(0, L.floorY, W, H - L.floorY, PAL.blueDark);
  for (let y = L.floorY + 12; y < H; y += 16) {
    rect(0, y, W, 2, PAL.night);
  }
  for (let x = 24; x < W; x += 48) {
    rect(x, L.floorY + 2, 2, H - L.floorY - 2, PAL.night);
  }
  rect(0, L.floorY - 2, W, 4, PAL.goldMid);
  rect(0, L.floorY + 2, W, 2, PAL.goldDark);
}

function renderBossArena() {
  const L = getBossLayout();
  const ox = Math.round(S.cam.punchX + (S.cam.shake > 0 ? (Math.random() - 0.5) * S.cam.shake : 0));
  const oy = Math.round(S.cam.punchY + (S.cam.shake > 0 ? (Math.random() - 0.5) * S.cam.shake : 0));

  drawBossArenaBackdrop(L);

  const bx = W / 2 + ox + (boss.hurtShake > 0 ? (S.tickCount % 2 === 0 ? 4 : -4) : 0);
  const by = Math.round(boss.dropY) + oy;
  const wf = boss.whiteFlash > 0;
  const bossBottomOff = L.isPC ? 36 : 44;
  const pose = getBossPose();

  // 보스 아레나 실시간 2D 점광원 수집 (확대된 아레나·보스·히어로 스케일에 맞춰 lightScale 반영)
  Lighting.beginFrame(L.lightScale);
  if (boss.type === 'bomb_lord') {
    const flicker = ((S.tickCount >> 2) & 1) ? 0.18 : 0;
    Lighting.addLight(bx, by - 20, boss.enraged ? 185 : 135, (boss.enraged ? 1.45 : 0.92) + flicker, 'warm', 44);
    if (boss.throwAnimTimer > 0 && boss.throwAnimDir !== 0) {
      Lighting.addLight(bx + boss.throwAnimDir * 68, by - 16, 125, 1.5, 'warm', 36);
    }
    for (let i = 0; i < boss.bombs.length; i++) {
      const b = boss.bombs[i];
      Lighting.addLight(
        b.x + ox, b.y + oy - 10,
        b.isGold ? 150 : 120,
        (b.isGold ? 1.7 : 1.35) + flicker,
        b.isGold ? 'cool' : 'warm', 36
      );
    }
  } else if (isGuardBoss(boss.type)) {
    const tint = boss.type === 'haetae' ? 'cool' : 'warm';
    if (boss.guardSide !== 0) {
      Lighting.addLight(bx + boss.guardSide * 78, by - 16, 150, 1.45, tint, 38);
    } else if (boss.guardWarnTimer > 0 && boss.guardWarnSide !== 0) {
      Lighting.addLight(bx + boss.guardWarnSide * 78, by - 16, 130, 1.35, tint, 38);
    }
  } else if (boss.type === 'golden_toad') {
    const flicker = ((S.tickCount >> 2) & 1) ? 0.16 : 0;
    Lighting.addLight(bx, by - 14, 155, 1.05 + flicker, 'warm', 42);
    if (boss.puffSide !== 0) {
      Lighting.addLight(bx + boss.puffSide * 78, by - 12, 160, 1.55 + flicker, 'warm', 38);
    } else if (boss.puffWarnTimer > 0 && boss.puffWarnSide !== 0) {
      Lighting.addLight(bx + boss.puffWarnSide * 78, by - 12, 135, 1.35, 'warm', 38);
    }
  } else if (boss.phase === 'GROGGY') {
    Lighting.addLight(bx, by - 20, 155, 1.2, 'warm', 42);
  } else if (boss.telegraphTimer > 0) {
    Lighting.addLight(bx + boss.attackDir * 86, by - 24, 135, 1.35, (boss.type === 'gumiho' || boss.strikeTempo === 'fast') ? 'cool' : 'warm', 38);
  }
  if (S.feverTimer > 0) {
    Lighting.addLight(W / 2 + ox, L.heroY - 24 + oy, 180, 1.65, 'warm', 44);
  }
  if (boss.lightningBoltTimer > 0) {
    Lighting.addLight(bx, by - 16, 210, 2.1, 'cool', 46);
  }
  Lighting.applyFlashes(ox, oy, false);

  if (isGuardBoss(boss.type)) {
    const isHaetae = boss.type === 'haetae';
    const guardSp = resolveBossSprite(boss.type);
    let drewGuard = !!(guardSp && drawWithPose(bx, by + bossBottomOff, pose, () => drawSpriteFrame(guardSp.sheet, guardSp.slot, bx, by + bossBottomOff, { w: L.bossSize, h: L.bossSize, whiteFlash: wf })));
    if (!drewGuard) {
      const cracked = boss.armorStage >= 2 ? 1 : 0;
      const bakedGuard = bakeProceduralSprite(`proc_boss_${boss.type}_${cracked}`, 68, 72, (pRect) => {
        const bodyC = isHaetae
          ? (cracked ? PAL.blueMid : PAL.stoneLight)
          : (cracked ? PAL.redMid : PAL.stoneLight);
        const accentC = isHaetae ? PAL.goldMid : PAL.redMid;
        pRect(0, 16, 68, 56, PAL.ink);
        pRect(2, 18, 64, 52, bodyC);
        pRect(18, 1, 32, 17, bodyC);
        pRect(16, 16, 36, 4, accentC);
        pRect(24, 8, 20, 4, PAL.ink);
        pRect(27, 9, 4, 2, isHaetae ? PAL.goldBright : PAL.redMid);
        pRect(37, 9, 4, 2, isHaetae ? PAL.goldBright : PAL.redMid);
      });
      drewGuard = drawWithPose(bx, by + bossBottomOff, pose, () => drawLitSprite(bakedGuard, bx, by + bossBottomOff, { scale: 2, whiteFlash: wf }));
    } else if (wf) {
      rect(bx - 52, by - 34, 104, 8, PAL.flash);
      rect(bx - 6, by - 76, 12, 92, PAL.flash);
    }
    if (!drewGuard) {
      const bc = wf ? PAL.flash : (isHaetae ? PAL.stoneLight : (boss.armorStage >= 2 ? PAL.redMid : PAL.stoneLight));
      rect(bx - 68, by - 76, 136, 112, PAL.ink);
      rect(bx - 64, by - 72, 128, 104, bc);
      rect(bx - 32, by - 106, 64, 34, bc);
      rect(bx - 20, by - 92, 40, 8, PAL.ink);
      rect(bx - 14, by - 90, 8, 4, isHaetae ? PAL.goldBright : PAL.redMid);
      rect(bx + 6, by - 90, 8, 4, isHaetae ? PAL.goldBright : PAL.redMid);
    }

    // 방어 예고 (해태: 철갑 방패 / 도깨비: 가시 불방망이)
    if (boss.guardWarnTimer > 0 && boss.guardWarnSide !== 0) {
      const wx = bx + boss.guardWarnSide * 78;
      if (isHaetae) drawHaetaeIronGuardWarn(wx, by, false);
      else drawDokkaebiFireClubWarn(wx, by, false);
      rect(24, L.bannerY + 2, W - 48, 24, isHaetae ? PAL.blueMid : PAL.redBright);
      ctx.font = "12px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.flash;
      const warnTxt = isHaetae
        ? (boss.guardWarnSide === -1 ? '⚠ 왼쪽 철갑 방어 예고!' : '⚠ 오른쪽 철갑 방어 예고!')
        : (boss.guardWarnSide === -1 ? '⚠ 왼쪽 불방망이 예고!' : '⚠ 오른쪽 불방망이 예고!');
      ctx.fillText(warnTxt, W / 2, L.bannerY + 18);
    }

    // 전개된 방어 + 2바퀴 반대 전환 예고 + 열린 약점 방향 표시
    if (boss.guardSide !== 0) {
      const gx = bx + boss.guardSide * 78;
      if (isHaetae) drawHaetaeIronGuard(gx, by, boss.guardSide);
      else drawDokkaebiFireClub(gx, by, boss.guardSide);

      if (boss.guardFlipWarnTimer > 0) {
        const flipX = bx - boss.guardSide * 78;
        if (isHaetae) drawHaetaeIronGuardWarn(flipX, by, true);
        else drawDokkaebiFireClubWarn(flipX, by, true);
        rect(20, L.bannerY + 2, W - 40, 24, isHaetae ? PAL.blueDark : PAL.redMid);
        ctx.font = "11px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.goldBright;
        ctx.fillText(isHaetae ? '🛡️ 철갑 기습 반대 전환 예고!' : '🔥 불방망이 기습 반대 전환 예고!', W / 2, L.bannerY + 18);
      } else {
        const openX = bx - boss.guardSide * 86;
        const pulseCol = S.tickCount % 8 < 4 ? PAL.greenBright : PAL.goldBright;
        rect(openX - 24, by - 26, 48, 22, PAL.ink);
        rect(openX - 22, by - 24, 44, 18, pulseCol);
        ctx.font = "10px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.ink;
        ctx.fillText(boss.guardSide === -1 ? '약점 ▶' : '◀ 약점', openX, by - 11);

        rect(20, L.bannerY + 2, W - 40, 24, PAL.goldMid);
        ctx.font = "11px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.ink;
        const guardBanner = isHaetae
          ? (boss.guardSide === -1 ? '🛡️ 왼쪽 철갑! ▶ 오른쪽 약점(1.2x)!' : '🛡️ 오른쪽 철갑! ◀ 왼쪽 약점(1.2x)!')
          : (boss.guardSide === -1 ? '🔥 왼쪽 불방망이! ▶ 오른쪽 약점(1.2x)!' : '🔥 오른쪽 불방망이! ◀ 왼쪽 약점(1.2x)!');
        ctx.fillText(guardBanner, W / 2, L.bannerY + 18);
      }
    }
  } else if (boss.type === 'golden_toad') {
    // 400F 금두꺼비 요괴: 32색 스프라이트 + 탄성 스쿼시/스트레치 & 넉백(S.bossMotion)
    const toadSp = resolveBossSprite('golden_toad');
    let drewToad = !!(toadSp && drawWithPose(bx, by + bossBottomOff, pose, () => drawSpriteFrame(toadSp.sheet, toadSp.slot, bx, by + bossBottomOff, { w: L.bossSize, h: L.bossSize, whiteFlash: wf })));
    if (!drewToad) {
      const bakedToad = bakeProceduralSprite('proc_boss_golden_toad', 72, 62, (pRect) => {
        // 32색 단청 황금 두꺼비 폴백
        pRect(8, 16, 56, 44, PAL.ink);
        pRect(10, 18, 52, 40, PAL.goldMid);
        pRect(14, 28, 44, 26, PAL.goldBright);
        pRect(20, 34, 32, 16, PAL.hanji);
        // 왕관 & 눈
        pRect(16, 8, 14, 12, PAL.ink);
        pRect(18, 10, 10, 8, PAL.goldBright);
        pRect(21, 12, 4, 4, PAL.redMid);
        pRect(42, 8, 14, 12, PAL.ink);
        pRect(44, 10, 10, 8, PAL.goldBright);
        pRect(47, 12, 4, 4, PAL.redMid);
        // 입에 문 황금 엽전
        pRect(28, 22, 16, 10, PAL.ink);
        pRect(30, 24, 12, 6, PAL.flash);
        pRect(34, 26, 4, 2, PAL.ink);
      });
      drewToad = drawWithPose(bx, by + bossBottomOff, pose, () => drawLitSprite(bakedToad, bx, by + bossBottomOff, { scale: 2, whiteFlash: wf }));
    } else if (wf) {
      rect(bx - 52, by - 26, 104, 8, PAL.flash);
      rect(bx - 6, by - 66, 12, 84, PAL.flash);
    }
    if (!drewToad) {
      drawWithPose(bx, by + bossBottomOff, pose, () => {
        rect(bx - 62, by - 58, 124, 92, PAL.ink);
        rect(bx - 58, by - 54, 116, 84, wf ? PAL.flash : PAL.goldMid);
        rect(bx - 42, by - 24, 84, 44, wf ? PAL.flash : PAL.goldBright);
      });
    }

    // 황금 배 부풀리기 예고
    if (boss.puffWarnTimer > 0 && boss.puffWarnSide !== 0) {
      const wx = bx + boss.puffWarnSide * 78;
      drawGoldenToadPuffWarn(wx, by, false);
      rect(22, L.bannerY + 2, W - 44, 24, PAL.goldMid);
      ctx.font = "11px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.ink;
      ctx.fillText(
        boss.puffWarnSide === -1 ? '⚠ 왼쪽 황금 배 부풀리기 예고!' : '⚠ 오른쪽 황금 배 부풀리기 예고!',
        W / 2, L.bannerY + 18
      );
    }

    // 부풀린 황금 배 탄성 방어막 + 2바퀴 반대 굴리기 예고 + 열린 복부 약점 표시
    if (boss.puffSide !== 0) {
      const gx = bx + boss.puffSide * 78;
      drawGoldenToadBellyPuff(gx, by, boss.puffSide);

      if (boss.puffFlipWarnTimer > 0) {
        const flipX = bx - boss.puffSide * 78;
        drawGoldenToadPuffWarn(flipX, by, true);
        rect(20, L.bannerY + 2, W - 40, 24, PAL.redMid);
        ctx.font = "11px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.goldBright;
        ctx.fillText('🐸 황금 배 반대편 굴리기 예고!', W / 2, L.bannerY + 18);
      } else {
        const openX = bx - boss.puffSide * 86;
        const pulseCol = S.tickCount % 8 < 4 ? PAL.greenBright : PAL.goldBright;
        rect(openX - 28, by - 26, 56, 22, PAL.ink);
        rect(openX - 26, by - 24, 52, 18, pulseCol);
        ctx.font = "10px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.ink;
        ctx.fillText(boss.puffSide === -1 ? '+5G ▶' : '◀ +5G', openX, by - 11);

        rect(18, L.bannerY + 2, W - 36, 24, PAL.goldMid);
        ctx.font = "11px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.ink;
        ctx.fillText(
          boss.puffSide === -1 ? '🐸 왼쪽 탄성 배! ▶ 오른쪽 약점(1.35x+5G)!' : '🐸 오른쪽 탄성 배! ◀ 왼쪽 약점(1.35x+5G)!',
          W / 2, L.bannerY + 18
        );
      }
    } else if (boss.puffWarnTimer <= 0) {
      rect(22, L.bannerY + 2, W - 44, 24, PAL.ink);
      rect(24, L.bannerY + 4, W - 48, 20, PAL.goldDark);
      ctx.font = "11px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.goldBright;
      ctx.fillText('🐸 좌·우 교대 연타(1.3x) · 황금 배 부풀리기 주의!', W / 2, L.bannerY + 18);
    }
  } else if (boss.type === 'bomb_lord') {
    renderBombLordArena(bx, by, wf, ox, oy);
  } else {
    // 패링형 보스 — 200F 구미호(gumiho) · 산군 호랑이(slime_king)
    const isGumiho = boss.type === 'gumiho';
    const isG = boss.phase === 'GROGGY';
    const bc = wf ? PAL.flash : (isGumiho ? (isG ? PAL.pinkMid : PAL.hanji) : (isG ? PAL.goldMid : PAL.goldDark));
    const parrySp = resolveBossSprite(boss.type);
    let drewParry = !!(parrySp && drawWithPose(bx, by + bossBottomOff - 2, pose, () => drawSpriteFrame(parrySp.sheet, parrySp.slot, bx, by + bossBottomOff - 2, { w: L.bossSize, h: L.bossSize, whiteFlash: wf })));
    if (!drewParry) {
      const bakedParry = bakeProceduralSprite(`proc_boss_${boss.type}_${isG ? 'g' : 'n'}`, 64, 60, (pRect) => {
        const bodyC = isGumiho ? (isG ? PAL.pinkMid : PAL.hanji) : (isG ? PAL.goldBright : PAL.goldMid);
        pRect(14, 0, 12, 14, isGumiho ? PAL.redMid : PAL.goldDark);
        pRect(38, 0, 12, 14, isGumiho ? PAL.redMid : PAL.goldDark);
        pRect(0, 12, 64, 47, PAL.ink);
        pRect(2, 14, 60, 43, bodyC);
        pRect(19, 30, 6, 6, isGumiho ? PAL.blueBright : PAL.ink);
        pRect(39, 30, 6, 6, isGumiho ? PAL.blueBright : PAL.ink);
      });
      drewParry = drawWithPose(bx, by + bossBottomOff - 2, pose, () => drawLitSprite(bakedParry, bx, by + bossBottomOff - 2, { scale: 2, whiteFlash: wf }));
    } else if (wf) {
      rect(bx - 48, by - 28, 96, 8, PAL.flash);
      rect(bx - 6, by - 68, 12, 84, PAL.flash);
    }
    if (!drewParry) {
      rect(bx - 64, by - 60, 128, 94, PAL.ink);
      rect(bx - 60, by - 56, 120, 86, bc);
      rect(bx - 26, by - 24, 12, 12, PAL.ink); rect(bx + 14, by - 24, 12, 12, PAL.ink);
    }

    // 패링 3칸 진행 배지 (상단 안내 바 바로 아래 배치)
    drawSangunParryPips(W / 2, L.bannerY + 30);

    // 패링 성공 시 금빛·청광 반격 십자 섬광 오버레이
    if (boss.parryFlashTimer > 0) {
      const pfCol = (boss.parryFlashTimer & 1) ? PAL.goldBright : PAL.blueBright;
      const pfLen = 28 + boss.parryFlashTimer * 4;
      rect(bx - pfLen, by - 14, pfLen * 2, 4, pfCol);
      rect(bx - 2, by - 14 - Math.round(pfLen * 0.6), 4, Math.round(pfLen * 1.2), PAL.flash);
    }

    if (boss.phase === 'PARRY' && boss.telegraphTimer > 0) {
      const progress = Math.max(0, Math.min(1, 1 - boss.telegraphTimer / Math.max(0.01, boss.telegraphMax)));
      drawSangunClawTelegraph(bx, by, boss.attackDir, progress);
      const rem = Math.max(1, 3 - boss.parryCount);
      const icon = isGumiho ? '🦊 ' : '🐯 ';
      const attackWord = isGumiho ? '여우불 패링!' : '발톱 패링!';
      const tempoPrefix = boss.strikeTempo === 'fast' ? '⚡기습! ' : (boss.strikeTempo === 'delay' ? '⏳엇박! ' : icon);
      const bannerBg = boss.strikeTempo === 'fast' ? PAL.blueMid : PAL.redMid;
      rect(20, L.bannerY + 2, W - 40, 24, PAL.ink);
      rect(22, L.bannerY + 4, W - 44, 20, bannerBg);
      ctx.font = "11px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.flash;
      ctx.fillText(
        boss.attackDir === -1 ? `${tempoPrefix}◀ 왼쪽 ${attackWord} (남은 ${rem}회)` : `${tempoPrefix}▶ 오른쪽 ${attackWord} (남은 ${rem}회)`,
        W / 2, L.bannerY + 18
      );
    } else if (isG) {
      drawSangunDizzyStars(bx, by);
      rect(20, L.bannerY + 2, W - 40, 24, PAL.ink);
      rect(22, L.bannerY + 4, W - 44, 20, PAL.goldMid);
      ctx.font = "11px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.ink;
      ctx.fillText(`💫 ${isGumiho ? '구미호' : '산군'} 그로기 ${boss.groggyTimer.toFixed(1)}s · 양쪽 광속 연타!`, W / 2, L.bannerY + 18);
    } else {
      const rem = Math.max(1, 3 - boss.parryCount);
      rect(24, L.bannerY + 2, W - 48, 24, PAL.ink);
      rect(26, L.bannerY + 4, W - 52, 20, PAL.stoneDark);
      ctx.font = "11px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.goldBright;
      ctx.fillText(
        isGumiho ? `🦊 여우불 기습 대기 · 그로기까지 패링 ${rem}회` : `🐯 호랑이 발톱 대기 · 그로기까지 패링 ${rem}회`,
        W / 2, L.bannerY + 18
      );
    }
  }

  if (boss.lightningBoltTimer > 0) rect(bx - 10, L.hudBottom, 20, Math.max(40, by - L.hudBottom + 24), PAL.blueBright);
  drawRaymanHero(W / 2 + ox, L.heroY + oy, L.heroScale);
  if (boss.stunTimer > 0) {
    const sx = W / 2 + ox + (S.tickCount % 4 < 2 ? -3 : 3);
    const stunY = L.heroY - Math.round(52 * L.heroScale) + oy;
    rect(sx - 26, stunY, 52, 14, PAL.ink);
    rect(sx - 24, stunY + 2, 48, 10, PAL.redMid);
    ctx.font = "11px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.flash;
    ctx.fillText('STUN!', sx, stunY + 10);
  }
  drawShieldShards(ox, oy);
  PixelFX.render(ox, oy);
  LightningDashFX.draw(ox, oy);
  BulletImpactFX.drawScreen(ox, oy);

  // Boss HUD (Safe Area 상단 여백 + PC 480×360 컴팩트 바 대응)
  const ht = L.hudTop;
  const pc = L.isPC;
  if (ht > 0) rect(0, 0, W, ht, PAL.ink);
  rect(0, ht, W, L.hudH, PAL.ink); rect(0, ht + L.hudH, W, 2, PAL.redMid);
  ctx.font = pc ? "10px 'SBEmoji12', 'DazelDS15', monospace" : "11px 'SBEmoji12', 'DazelDS15', monospace";
  ctx.textAlign = 'left'; ctx.fillStyle = PAL.goldBright;
  ctx.fillText(`👹 ${boss.name}`, 12, ht + (pc ? 13 : 16));
  ctx.textAlign = 'right'; ctx.fillText(`HP ${Math.ceil(boss.hp)}/${boss.maxHp}`, W - 12, ht + (pc ? 13 : 16));
  const hpY = ht + (pc ? 17 : 22), hpH = pc ? 10 : 14;
  const tmY = ht + (pc ? 30 : 42), tmH = pc ? 6 : 9;
  const infoY = ht + (pc ? 49 : 65);
  rect(12, hpY, W - 24, hpH, PAL.night);
  rect(12, hpY, Math.max(0, Math.round((boss.hp / boss.maxHp) * (W - 24))), hpH, PAL.redMid);
  rect(12, tmY, W - 24, tmH, PAL.night);
  rect(12, tmY, Math.max(0, Math.round((Math.max(0, boss.timeLeft) / boss.maxTime) * (W - 24))), tmH, PAL.blueBright);
  ctx.textAlign = 'left'; ctx.fillStyle = PAL.flash; ctx.fillText(`⏱ ${Math.max(0, boss.timeLeft).toFixed(1)}s`, 12, infoY);
  const shieldBreaking = S.shieldBreakTimer > 0;
  const shieldLabel = S.shieldStacks === 0 && (S.hadShield || shieldBreaking)
    ? '🛡️0 소진!'
    : `🛡️${S.shieldStacks}`;
  ctx.textAlign = 'right';
  ctx.fillStyle = shieldBreaking ? (S.tickCount % 6 < 3 ? PAL.flash : PAL.redMid) : (S.shieldStacks === 0 ? PAL.stoneMid : PAL.blueBright);
  const rightHud = boss.type === 'bomb_lord'
    ? `${shieldLabel} · 킥백 ${boss.kickStreak}연속`
    : isParryBoss(boss.type)
      ? `${shieldLabel} · 패링 ${boss.phase === 'GROGGY' ? '3/3' : `${boss.parryCount}/3`}`
      : boss.type === 'golden_toad'
        ? `${shieldLabel} · 탄성 ${boss.bellyCombo}연타`
        : `${shieldLabel} · HITS ${boss.hitCount}`;
  ctx.fillText(rightHud, W - 12, infoY);

  if (pc) {
    // PC 전용 하단 모서리 초소형 픽셀 키 가이드
    const ky = H - 18;
    rect(8, ky, 134, 13, PAL.ink);
    rect(9, ky + 1, 132, 11, PAL.night);
    ctx.font = "10px 'SBEmoji12', 'DazelDS15', monospace";
    ctx.textAlign = 'left';
    ctx.fillStyle = PAL.stoneLight;
    ctx.fillText('◀/▶ · A/D  ATTACK / PARRY', 13, ky + 9);
  }
  drawBannerAndBorder();
  if (S.state === 'BOSS_INTRO') {
    const blink = S.tickCount % 6 < 3;
    const bandY = L.cutinY;
    const bandH = L.cutinH;
    // 외곽 픽셀 테두리 + 상/하 스크롤 경고 스트라이프 (32색 PAL 엄수)
    rect(0, bandY - 10, W, bandH + 20, PAL.ink);
    const shift = (S.tickCount * 4) % 24;
    for (let sx = -24; sx < W + 24; sx += 24) {
      rect(sx + shift, bandY - 8, 12, 6, PAL.goldMid);
      rect(sx - shift + 24, bandY + bandH + 2, 12, 6, PAL.goldMid);
    }
    rect(0, bandY, W, bandH, blink ? PAL.redMid : PAL.redDark);
    rect(0, bandY + 4, W, 3, blink ? PAL.flash : PAL.goldBright);
    rect(0, bandY + bandH - 7, W, 3, blink ? PAL.flash : PAL.goldBright);

    // 굵은 WARNING!! + 보스 이름 픽셀 컷인
    ctx.font = pc ? "18px 'SBEmoji12', 'DazelDS15', monospace" : "22px 'SBEmoji12', 'DazelDS15', monospace";
    ctx.textAlign = 'center';
    ctx.fillStyle = PAL.ink;
    ctx.fillText('⚠ WARNING!!', W / 2 + 2, bandY + (pc ? 32 : 42));
    ctx.fillStyle = blink ? PAL.flash : PAL.goldBright;
    ctx.fillText('⚠ WARNING!!', W / 2, bandY + (pc ? 30 : 40));

    ctx.font = pc ? "13px 'SBEmoji12', 'DazelDS15', monospace" : "15px 'SBEmoji12', 'DazelDS15', monospace";
    ctx.fillStyle = PAL.ink;
    ctx.fillText(boss.name, W / 2 + 1, bandY + (pc ? 55 : 71));
    ctx.fillStyle = PAL.goldBright;
    ctx.fillText(boss.name, W / 2, bandY + (pc ? 54 : 70));

    if (boss.introSub) {
      ctx.font = pc ? "10px 'SBEmoji12', 'DazelDS15', monospace" : "11px 'SBEmoji12', 'DazelDS15', monospace";
      ctx.fillStyle = PAL.flash;
      ctx.fillText(boss.introSub, W / 2, bandY + (pc ? 75 : 95));
    }
  }
  drawFeverFrame();
}

// =====================================================================
// 11B. 보스 문턱 대기용 미니 보스 외형 명세 및 2프레임 대기 렌더러 (32색 단청 PAL)
// =====================================================================
const MINI_BOSS_SPECS = {
  haetae:      { body: PAL.stoneLight, accent: PAL.blueBright, eye: PAL.goldBright, crown: PAL.goldMid },
  gumiho:      { body: PAL.hanji,      accent: PAL.redMid,     eye: PAL.blueBright, crown: PAL.pinkMid },
  iron_giant:  { body: PAL.redMid,     accent: PAL.goldMid,    eye: PAL.goldBright, crown: PAL.woodMid },
  golden_toad: { body: PAL.goldMid,    accent: PAL.goldBright, eye: PAL.redMid,     crown: PAL.flash },
  slime_king:  { body: PAL.goldMid,    accent: PAL.goldBright, eye: PAL.ink,        crown: PAL.goldDark },
  bomb_lord:   { body: PAL.greenLight, accent: PAL.woodDark,   eye: PAL.goldBright, crown: PAL.goldMid },
};

function shouldShowWaitingMiniBoss(gateFloor) {
  if (!gateFloor || gateFloor <= 0) return false;
  if (S.state === 'BOSS_INTRO' || S.state === 'BOSS_FIGHT' || S.state === 'BOSS_OUTRO') return false;
  if (gateFloor < S.nextBossFloor) return false;
  if (boss.engagedGateFloor === gateFloor) return false;
  return S.floor < gateFloor;
}

function drawWaitingMiniBoss(bossType, sx, sy, tickCount = S.tickCount) {
  const f = (tickCount >> 4) & 1; // 2프레임 대기 모션 (통통 튀기 / 무기·여우불·엽전 흔들기)
  const cx = Math.round(sx);
  const by = Math.round(sy - 1);
  const sp = resolveBossSprite(bossType);
  if (sp && drawSpriteFrame(sp.sheet, sp.slot, cx, by + 2 + (f ? -2 : 0), { scale: 1, lit: bossType !== 'bomb_lord' })) {
    return;
  }

  // 외부 시트 미로드 시 노말 맵 베이킹 미니 보스 + 던전 횃불 광원 실시간 반사
  const bakedMini = bakeProceduralSprite(`proc_mini_${bossType}_${f}`, 44, 42, (pRect) => {
    const mx = 22, my = 40;
    if (bossType === 'haetae') {
      const bob = f ? -2 : 0;
      pRect(mx - 12, my - 22 + bob, 24, 22, PAL.ink);
      pRect(mx - 10, my - 20 + bob, 20, 18, PAL.stoneLight);
      pRect(mx - 9, my - 26 + bob, 18, 9, PAL.ink);
      pRect(mx - 7, my - 24 + bob, 14, 7, PAL.stoneMid);
      pRect(mx - 2, my - 30 + bob, 4, 6, PAL.goldBright);
      pRect(mx - 5, my - 21 + bob, 3, 2, PAL.goldBright);
      pRect(mx + 2, my - 21 + bob, 3, 2, PAL.goldBright);
      pRect(mx + 10, my - 18 + (f ? -3 : 0), 7, 14, PAL.ink);
      pRect(mx + 11, my - 17 + (f ? -3 : 0), 5, 12, PAL.blueBright);
    } else if (bossType === 'gumiho') {
      const bob = f ? -3 : 0;
      pRect(mx - 14, my - 18 + bob, 28, 16, PAL.ink);
      pRect(mx - 12, my - 16 + bob, 24, 12, PAL.hanji);
      pRect(mx - 8, my - 26 + bob, 16, 12, PAL.ink);
      pRect(mx - 6, my - 24 + bob, 12, 10, PAL.hanji);
      pRect(mx - 8, my - 31 + bob, 5, 6, PAL.redMid);
      pRect(mx + 3, my - 31 + bob, 5, 6, PAL.redMid);
      pRect(mx - 4, my - 20 + bob, 3, 2, PAL.blueBright);
      pRect(mx + 1, my - 20 + bob, 3, 2, PAL.blueBright);
      // 여우불
      const fx = mx + 14, fy = my - 24 + (f ? -3 : 1);
      pRect(fx - 4, fy - 4, 8, 8, PAL.ink);
      pRect(fx - 3, fy - 3, 6, 6, f ? PAL.flash : PAL.blueBright);
    } else if (bossType === 'golden_toad') {
      const bob = f ? -3 : 0;
      const w = f ? 24 : 28;
      const h = f ? 19 : 16;
      const halfW = Math.floor(w / 2);
      pRect(mx - halfW - 2, my - h - 2 + bob, w + 4, h + 4, PAL.ink);
      pRect(mx - halfW, my - h + bob, w, h, PAL.goldMid);
      pRect(mx - halfW + 3, my - h + 6 + bob, w - 6, h - 8, PAL.goldBright);
      pRect(mx - 8, my - h - 4 + bob, 6, 5, PAL.ink);
      pRect(mx - 7, my - h - 3 + bob, 4, 3, PAL.redMid);
      pRect(mx + 2, my - h - 4 + bob, 6, 5, PAL.ink);
      pRect(mx + 3, my - h - 3 + bob, 4, 3, PAL.redMid);
      // 입에 문 황금 엽전
      pRect(mx - 4, my - h + 3 + bob, 8, 5, PAL.ink);
      pRect(mx - 3, my - h + 4 + bob, 6, 3, PAL.flash);
    } else if (bossType === 'iron_giant') {
      const bob = f ? -2 : 0;
      const clubLift = f ? -4 : 0;
      pRect(mx - 12, my - 22 + bob, 24, 22, PAL.ink);
      pRect(mx - 10, my - 20 + bob, 20, 18, PAL.redMid);
      pRect(mx - 8, my - 18 + bob, 16, 4, PAL.redBright);
      pRect(mx - 8, my - 29 + bob, 16, 9, PAL.ink);
      pRect(mx - 6, my - 27 + bob, 12, 7, PAL.redMid);
      pRect(mx - 4, my - 24 + bob, 3, 2, PAL.goldBright);
      pRect(mx + 1, my - 24 + bob, 3, 2, PAL.goldBright);
      // 소형 가시 불방망이
      pRect(mx + 9, my - 22 + clubLift, 9, 18, PAL.ink);
      pRect(mx + 10, my - 21 + clubLift, 7, 14, PAL.woodMid);
      pRect(mx + 11, my - 18 + clubLift, 5, 3, PAL.goldMid);
      pRect(mx + 11, my - 24 + clubLift, 5, 4, f ? PAL.goldBright : PAL.redBright);
      pRect(mx - 16, my - 14 - bob, 6, 7, PAL.ink);
      pRect(mx - 15, my - 13 - bob, 4, 5, PAL.redMid);
    } else if (bossType === 'bomb_lord') {
      const bob = f ? -2 : 0;
      const armLift = f ? -5 : 0;
      pRect(mx - 11, my - 14 + bob, 22, 14, PAL.ink);
      pRect(mx - 9, my - 12 + bob, 18, 10, PAL.woodDark);
      pRect(mx - 8, my - 7 + bob, 16, 3, PAL.goldDark);
      pRect(mx - 2, my - 7 + bob, 4, 3, PAL.goldMid);
      pRect(mx - 10, my - 26 + bob, 20, 14, PAL.ink);
      pRect(mx - 8, my - 24 + bob, 16, 10, PAL.greenLight);
      pRect(mx - 8, my - 17 + bob, 16, 3, PAL.greenMid);
      pRect(mx - 6, my - 22 + bob, 4, 3, PAL.ink);
      pRect(mx + 2, my - 22 + bob, 4, 3, PAL.ink);
      pRect(mx - 5, my - 21 + bob, 2, 2, PAL.goldBright);
      pRect(mx + 3, my - 21 + bob, 2, 2, PAL.goldBright);
      // 미니 여의주 불구슬
      const bbx = mx + 12, bby = my - 22 + armLift;
      pRect(bbx - 5, bby - 5, 10, 10, PAL.ink);
      pRect(bbx - 4, bby - 4, 8, 8, PAL.redBright);
      pRect(bbx - 2, bby - 2, 4, 4, f ? PAL.flash : PAL.goldBright);
    } else {
      const bob = f ? -3 : 0;
      const w = f ? 22 : 26;
      const h = f ? 18 : 15;
      const halfW = Math.floor(w / 2);
      pRect(mx - halfW - 2, my - h - 2 + bob, w + 4, h + 4, PAL.ink);
      pRect(mx - halfW, my - h + bob, w, h, PAL.goldMid);
      pRect(mx - halfW + 2, my - h + 2 + bob, w - 4, 4, PAL.goldBright);
      pRect(mx - 6, my - h + 6 + bob, 3, 4, PAL.ink);
      pRect(mx + 3, my - h + 6 + bob, 3, 4, PAL.ink);
      const lY = my - 10 + (f ? -4 : 1);
      const rY = my - 10 + (f ? 1 : -4);
      pRect(mx - halfW - 7, lY - 3, 7, 7, PAL.ink);
      pRect(mx - halfW - 6, lY - 2, 5, 5, PAL.goldMid);
      pRect(mx + halfW, rY - 3, 7, 7, PAL.ink);
      pRect(mx + halfW + 1, rY - 2, 5, 5, PAL.goldMid);
    }
  });
  if (drawLitSprite(bakedMini, cx, by + 2, { scale: 1 })) return;

  // 최후 도형 폴백
  const spec = MINI_BOSS_SPECS[bossType] || MINI_BOSS_SPECS.golden_toad;
  const bob = f ? -3 : 0;
  const w = f ? 22 : 26;
  const h = f ? 18 : 15;
  const halfW = Math.floor(w / 2);
  rect(cx - halfW - 2, by - h - 2 + bob, w + 4, h + 4, PAL.ink);
  rect(cx - halfW, by - h + bob, w, h, spec.body);
  rect(cx - halfW + 2, by - h + 2 + bob, w - 4, 4, spec.accent);
  rect(cx - 6, by - h + 6 + bob, 3, 4, spec.eye);
  rect(cx + 3, by - h + 6 + bob, 3, 4, spec.eye);
}

export {
  MINI_BOSS_SPECS,
  boss,
  bossMotionHit,
  drawWaitingMiniBoss,
  exitBossToStairs,
  finishBossStage,
  getBossLayout,
  getBossPose,
  handleBossInput,
  renderBossArena,
  shouldShowWaitingMiniBoss,
  startBossStage,
  updateBossFight,
};
