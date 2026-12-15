// boss.js — 독립 2버튼 보스 스테이지 로직 & 보스 아레나 렌더러
import { H, PAL, VIEW, W, ctx, rect } from './palette.js';
import { BOSS_CUTIN_DUR, BOSS_INTERVAL, BOMB_LORD_CFG, IRON_GIANT_CFG, VIEWPORT_CFG, getGoldMult } from './balance.js';
import { SFX, ensureAudio } from './audio.js';
import { Lighting, bakeProceduralSprite, drawLitSprite } from './lighting.js';
import { PixelFX, drawBannerAndBorder, drawRaymanHero } from './pixelfx.js';
import { S, Sprites, clearPendingDir, drawFeverFrame, drawShieldShards, drawSpriteFrame, flashBorder, gameOverOverlay, notifyShieldBroken, openShop, shopOverlay, showBanner, startGame, startOverlay, updatePanel, requestInterpSnap } from './game.js';

function getBossLayout() {
  const isPC = VIEW.isPC;
  const hudTop = VIEW.hudTop || 0;
  const hudH = isPC ? 54 : 72;
  const hudBottom = hudTop + hudH + 2;
  const floorY = isPC
    ? Math.round(H * 0.80) // PC 480×360: 하단 ~20% 지점 고정 (상단 보스 공간 확보)
    : Math.round(H * (1 - VIEWPORT_CFG.playerBottomRatio)); // 모바일: 화면 하단에서 ~33% 지점
  const heroY = floorY - 1;
  const arenaSpan = Math.max(180, floorY - hudBottom);
  const bossY = Math.round(hudBottom + arenaSpan * (isPC ? 0.45 : 0.44));
  const zoneY = floorY - (isPC ? 32 : 38);
  const spawnY = bossY + 6;
  const faceY = bossY - (isPC ? 16 : 22);
  const bannerY = hudBottom + (isPC ? 6 : 30);
  const cutinH = isPC ? 88 : 112;
  const cutinY = Math.round(hudBottom + arenaSpan * 0.44 - cutinH / 2);
  const speedScale = Math.max(0.55, (zoneY - spawnY) / 143); // PC/모바일 높이 변화에도 폭탄 반응 시간 일정 유지
  return { isPC, hudTop, hudH, hudBottom, floorY, heroY, bossY, zoneY, spawnY, faceY, bannerY, cutinH, cutinY, speedScale };
}

function resolveBossSpriteSlot(bossType) {
  const sheet = Sprites.sheets.boss;
  if (!sheet || !sheet.loaded) return -1;
  const total = (sheet.cols || 1) * (sheet.rows || 1);
  if (total === 1) return bossType === 'bomb_lord' ? 0 : -1;
  if (bossType === 'iron_giant') return 0;
  if (bossType === 'slime_king') return 1;
  return 2;
}

let boss = {
  type: 'iron_giant', name: '', introSub: '', hp: 28, maxHp: 28, timeLeft: 11, maxTime: 11,
  introTimer: 0, outroTimer: 0, outroResult: null, dropY: -180,
  hitCount: 0, lastInputDir: 0, stunTimer: 0, whiteFlash: 0, hurtShake: 0, lightningBoltTimer: 0,
  // Iron Giant shield state
  guardSide: 0, guardTimer: 0, guardWarnSide: 0, guardWarnTimer: 0, guardCooldown: 2.6, armorStage: 0,
  // Twin Slime King parry state
  phase: 'PARRY', attackDir: -1, telegraphTimer: 0, telegraphMax: 0.85, attackPauseTimer: 0.5,
  parryCount: 0, groggyTimer: 0,
  // Bomb Goblin Lord kickback state
  bombs: [], enraged: false, throwCooldown: 0.25, queuedThrow: null,
  kickStreak: 0, throwAnimDir: 0, throwAnimTimer: 0, lastThrowLane: 0, doubleToggle: true,
  zoneFlashL: 0, zoneFlashR: 0,
  engagedGateFloor: 0,
};

function rollGuardCooldown() {
  const span = IRON_GIANT_CFG.guardCooldownMax - IRON_GIANT_CFG.guardCooldownMin;
  return IRON_GIANT_CFG.guardCooldownMin + Math.random() * span;
}

function getBombZoneHalf() {
  const mult = S.feverTimer > 0 ? BOMB_LORD_CFG.feverZoneMult : 1.0;
  return {
    goodHalf: Math.round(BOMB_LORD_CFG.goodHalf * mult),
    perfectHalf: Math.round(BOMB_LORD_CFG.perfectHalf * mult),
  };
}

// =====================================================================
// 11. INDEPENDENT 2-BUTTON BOSS STAGE (IRON GIANT / SLIME KING / BOMB LORD)
// =====================================================================
function startBossStage(bossType) {
  ensureAudio();
  clearPendingDir();
  if (S.state === 'START' || S.state === 'GAMEOVER') startGame();
  startOverlay.classList.add('hidden');
  shopOverlay.classList.add('hidden');
  gameOverOverlay.classList.add('hidden');

  const tier = Math.max(1, Math.floor(S.floor / BOSS_INTERVAL)); // n번째 보스 = n단계 (테스트 버튼은 1단계)
  const isGiant = bossType === 'iron_giant';
  const isBomb = bossType === 'bomb_lord';

  boss.type = bossType;
  if (isGiant) {
    boss.name = '도깨비 대왕 DOKKAEBI KING';
    boss.introSub = '불방망이 방어 회피 · 열린 약점 난타!';
    boss.maxHp = 28 + (tier - 1) * 10;
    boss.maxTime = 11.0;
  } else if (isBomb) {
    boss.name = '이무기 IMUGI';
    boss.introSub = '타겟 존 ◀ / ▶ 불구슬 킥백 반사!';
    boss.maxHp = BOMB_LORD_CFG.baseHp + (tier - 1) * BOMB_LORD_CFG.hpPerTier;
    boss.maxTime = BOMB_LORD_CFG.maxTime;
  } else {
    boss.name = '산군 호랑이 SANGUN TIGER';
    boss.introSub = '3회 패링 → 그로기 극딜!';
    boss.maxHp = 24 + (tier - 1) * 8;
    boss.maxTime = 14.0;
  }
  boss.hp = boss.maxHp;
  boss.timeLeft = boss.maxTime;
  boss.introTimer = BOSS_CUTIN_DUR; boss.outroTimer = 0; boss.outroResult = null; boss.dropY = -160;
  boss.hitCount = 0; boss.lastInputDir = 0; boss.stunTimer = 0; boss.whiteFlash = 0; boss.hurtShake = 0; boss.lightningBoltTimer = 0;
  boss.guardSide = 0; boss.guardTimer = 0; boss.guardWarnSide = 0; boss.guardWarnTimer = 0;
  boss.guardCooldown = rollGuardCooldown(); boss.armorStage = 0;
  boss.phase = 'PARRY'; boss.attackDir = Math.random() < 0.5 ? -1 : 1;
  boss.telegraphTimer = 0; boss.telegraphMax = 0.85; boss.attackPauseTimer = 0.5;
  boss.parryCount = 0; boss.groggyTimer = 0;
  boss.bombs = []; boss.enraged = false; boss.throwCooldown = 0.25; boss.queuedThrow = null;
  boss.kickStreak = 0; boss.throwAnimDir = 0; boss.throwAnimTimer = 0; boss.lastThrowLane = 0;
  boss.doubleToggle = true; boss.zoneFlashL = 0; boss.zoneFlashR = 0;
  boss.engagedGateFloor = S.floor;

  S.autoMove.remaining = 0; S.crumbleTimer = 0; S.crackedTimer = 0; S.hitStopTimer = 0; S.banner.timer = 0; PixelFX.clear(); Lighting.clearFlashes();
  S.state = 'BOSS_INTRO';
  requestInterpSnap(); // 보스 진입
  SFX.bossWarn();
  flashBorder(PAL.trapMid, BOSS_CUTIN_DUR);
  updatePanel();
}

function checkBombLordEnrage() {
  if (boss.type !== 'bomb_lord' || boss.enraged || boss.hp <= 0) return;
  if (boss.hp <= boss.maxHp * BOMB_LORD_CFG.enrageHpRatio) {
    boss.enraged = true;
    boss.doubleToggle = true;
    const L = getBossLayout();
    const enragedSpeed = BOMB_LORD_CFG.bombSpeed * L.speedScale * BOMB_LORD_CFG.enrageSpeedMult;
    boss.bombs.forEach((b) => { if (b.state === 'incoming') b.vy = enragedSpeed; });
    SFX.bossWarn();
    flashBorder(PAL.flameMid, 0.35);
    S.cam.shake = 7;
    showBanner('🔥 이무기 분노!', '속도 1.25배 · 0.28초 좌-우 2연속 투척!', PAL.trapMid, PAL.white, 1.15);
  }
}

function dealBossDamage(dmg, dx, label, col) {
  boss.hp = Math.max(0, boss.hp - dmg);
  boss.whiteFlash = 3; boss.hurtShake = 6; boss.hitCount++;
  const L = getBossLayout();
  const bx = W / 2, by = L.bossY;
  PixelFX.impact(bx + dx * 24, by + 16);
  PixelFX.hitSpark(bx + dx * 24, by + 16, dmg >= 2.5);
  Lighting.addFlash(bx + dx * 24, by + 10, 160, 1.95, dmg >= 2.5 ? 'warm' : 'cool', 0.08, false);
  PixelFX.text(bx + (Math.random() - 0.5) * 60, by - 26, label, col, true);

  if (boss.type !== 'bomb_lord') {
    if (S.builds.vampKick > 0) boss.timeLeft = Math.min(boss.maxTime, boss.timeLeft + 0.18);
    if (S.builds.lightning > 0 && boss.hitCount % 10 === 0 && boss.hp > 0) {
      boss.hp = Math.max(0, boss.hp - (4 + S.builds.lightning * 2));
      boss.lightningBoltTimer = 10; S.cam.shake = 8; SFX.thunder();
      PixelFX.lightningStrike(bx, by + 10, L.hudBottom);
      Lighting.addFlash(bx, by, 185, 2.1, 'cool', 0.08, false);
      PixelFX.text(bx, by - 64, '⚡ THUNDER SMITE!', PAL.cyanMid, true);
    }
  }
  if (boss.type === 'iron_giant') {
    const r = boss.hp / boss.maxHp;
    if (boss.armorStage === 0 && r < 0.65) { boss.armorStage = 1; SFX.clang(); PixelFX.armorShatter(bx, by, dx); Lighting.addFlash(bx, by, 170, 2.0, 'cool', 0.08, false); }
    else if (boss.armorStage === 1 && r < 0.30) { boss.armorStage = 2; SFX.clang(); PixelFX.armorShatter(bx, by, -dx); Lighting.addFlash(bx, by, 170, 2.0, 'cool', 0.08, false); }
  }
  if (boss.type === 'bomb_lord') checkBombLordEnrage();
  if (boss.hp <= 0) finishBossStage('WIN');
}

// ----- Bomb Goblin Lord Helpers -----
function spawnLordBomb(lane) {
  const L = getBossLayout();
  // 동시 투척 금지 안전 장치: 방금 투척된 폭탄이 스폰 지점에 있으면 생성 스킵
  const tooClose = boss.bombs.some((b) => b.state === 'incoming' && b.y < L.spawnY + 18);
  if (tooClose) return;
  const isGold = S.feverTimer > 0 || Math.random() < BOMB_LORD_CFG.goldChance;
  const speed = BOMB_LORD_CFG.bombSpeed * L.speedScale * (boss.enraged ? BOMB_LORD_CFG.enrageSpeedMult : 1.0);
  const lx = W / 2 + lane * BOMB_LORD_CFG.laneOffset;
  boss.bombs.push({
    lane, x: lx, y: L.spawnY, vx: 0, vy: speed,
    isGold, state: 'incoming', dmg: 0, judge: '', trail: [],
  });
  boss.throwAnimDir = lane;
  boss.throwAnimTimer = 0.18;
  boss.lastThrowLane = lane;
  SFX.bombThrow();
  PixelFX.burst(lx, L.spawnY, 5, isGold ? [PAL.white, PAL.goldHi] : [PAL.flameHi, PAL.flameMid], -0.8);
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
  Lighting.addFlash(bomb.x, bomb.y, 135, 1.85, effectiveGold ? 'warm' : 'cool', 0.08, false);

  if (judge === 'PERFECT') {
    S.hitStopTimer = BOMB_LORD_CFG.perfectHitStop;
    S.cam.shake = 5;
    SFX.bombPerfect();
    PixelFX.ring(bomb.x, bomb.y, 34, [PAL.white, PAL.goldHi]);
    PixelFX.text(bomb.x, bomb.y - 24, effectiveGold ? '★ PERFECT!' : 'PERFECT! 1.4x', PAL.goldHi, true);
  } else if (judge === 'AUTO') {
    S.hitStopTimer = BOMB_LORD_CFG.perfectHitStop;
    S.cam.shake = 6;
    SFX.shield();
    PixelFX.ring(bomb.x, bomb.y, 40, [PAL.white, PAL.cyanMid]);
    PixelFX.text(bomb.x, bomb.y - 24, '🛡️ AUTO 1.5x!', PAL.cyanMid, true);
  } else {
    S.cam.shake = 3;
    SFX.bombKick();
    PixelFX.text(bomb.x, bomb.y - 22, effectiveGold ? '★ GOOD!' : 'GOOD!', PAL.cyanMid, false);
  }

  if (effectiveGold) {
    const gGain = Math.round(BOMB_LORD_CFG.goldReward * getGoldMult());
    S.gold += gGain;
    SFX.goldBomb();
    PixelFX.text(bomb.x, bomb.y - 42, `+${gGain}G`, PAL.goldMid, false);
  }

  if (S.builds.vampKick > 0) {
    boss.timeLeft = Math.min(boss.maxTime, boss.timeLeft + BOMB_LORD_CFG.vampTimeGain);
    PixelFX.text(W / 2, L.heroY - 72, `🩸 +${BOMB_LORD_CFG.vampTimeGain.toFixed(2)}s`, PAL.mintMid, false);
  }

  boss.kickStreak++;
  if (S.builds.lightning > 0 && boss.kickStreak % BOMB_LORD_CFG.lightningStreak === 0 && boss.hp > 0) {
    boss.hp = Math.max(0, boss.hp - (4 + S.builds.lightning * 2));
    boss.whiteFlash = 4; boss.hurtShake = 6;
    boss.lightningBoltTimer = 10; S.cam.shake = 8; SFX.thunder();
    PixelFX.lightningStrike(W / 2, L.faceY + 12, L.hudBottom);
    Lighting.addFlash(W / 2, L.faceY, 185, 2.1, 'cool', 0.08, false);
    PixelFX.text(W / 2, L.faceY - 50, `⚡ ${boss.kickStreak}연속 낙뢰!`, PAL.cyanMid, true);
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
      flashBorder(PAL.cyanMid, 0.28);
      showBanner(`🛡️ SHIELD SAVED! (남은 방패: ${S.shieldStacks})`, 'MISS 1회 방어 + 1.5배 자동 반사!', PAL.cyanMid, PAL.void, 0.9);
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
  flashBorder(PAL.trapMid, 0.25);
  PixelFX.burst(missX, L.zoneY, 14, [PAL.white, PAL.trapMid, PAL.flameMid], -1.6);
  PixelFX.text(missX, L.zoneY - 22, `MISS! -${BOMB_LORD_CFG.missTimePenalty.toFixed(1)}s`, PAL.trapMid, true);
}

function handleBossInput(dx) {
  if (S.state !== 'BOSS_FIGHT' || boss.stunTimer > 0) return;
  const L = getBossLayout();
  const steelMult = 1 + S.builds.steelBoots * 0.5;
  const feverMult = S.feverTimer > 0 ? 2.0 : 1.0;

  // 1) Iron Giant: 강철 방패(막힘 0dmg+경직 / 수호방패 반격 / 열린쪽 1.2x / 무방패 교대 1.3x)
  if (boss.type === 'iron_giant') {
    if (boss.guardSide !== 0 && boss.guardSide === dx) {
      if (S.shieldStacks > 0) {
        S.shieldStacks--; boss.guardSide = 0; boss.guardTimer = 0; boss.guardCooldown = rollGuardCooldown();
        notifyShieldBroken(W / 2, L.heroY - 20);
        S.player.dir = dx; S.player.animState = 'KICK'; S.player.animTimer = 8; S.player.lungeX = dx * 10;
        SFX.shield(); flashBorder(PAL.cyanMid, 0.28);
        PixelFX.armorShatter(W / 2 + dx * 76, L.bossY, -dx);
        showBanner(`🛡️ SHIELD SAVED! (남은 방패: ${S.shieldStacks})`, '강철 방패 분쇄 + 자동 반격!', PAL.cyanMid, PAL.void, 0.9);
        dealBossDamage(3.0 * steelMult * feverMult, dx, 'COUNTER!', PAL.cyanMid);
        updatePanel(); return;
      }
      boss.stunTimer = IRON_GIANT_CFG.stunDur;
      S.player.dir = dx; S.player.lungeX = -dx * 6; S.player.hitFlash = 6;
      S.cam.shake = 6; SFX.clang(); flashBorder(PAL.trapMid, 0.2);
      PixelFX.burst(W / 2 + dx * 74, L.bossY, 10, [PAL.white, PAL.steelMid, PAL.goldHi], -1.4);
      PixelFX.text(W / 2 + dx * 42, L.bossY, 'CLANG! 0 DMG', PAL.steelMid, true);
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
    const hitCol = isOpenWeak ? PAL.limeHi : (isAlt ? PAL.goldHi : PAL.white);
    dealBossDamage(1.0 * hitMult * steelMult * feverMult, dx, hitLabel, hitCol);
    return;
  }

  // 3) Bomb Goblin Lord: 타겟 존 폭탄 킥백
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

    // 타겟 존 밖 입력 처리: 날아오는 폭탄이 없으면 헛발차기만(억울한 경직 방지), 있으면 MISS 판정
    const incoming = boss.bombs.filter((b) => b.state === 'incoming');
    if (incoming.length === 0) {
      S.player.dir = dx; S.player.animState = 'KICK'; S.player.animTimer = 5; S.player.lungeX = dx * 6;
      return;
    }
    // 반대편 타겟 존 근처에 있던 폭탄을 오입력으로 놓친 경우 해당 폭탄을 소비해 중복 MISS 방지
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

  // 2) Twin Slime King
  if (boss.phase === 'PARRY') {
    if (boss.telegraphTimer > 0) {
      if (dx === boss.attackDir) {
        boss.telegraphTimer = 0; boss.attackPauseTimer = 0.45; boss.parryCount++;
        S.player.dir = dx; S.player.animState = 'KICK'; S.player.animTimer = 8; S.player.lungeX = dx * 10;
        S.hitStopTimer = 0.07; S.cam.shake = 6; SFX.parry(); flashBorder(PAL.cyanMid, 0.2);
        PixelFX.smear(W / 2 + dx * 12, L.heroY - 29, dx, true);
        dealBossDamage(2.5 * steelMult * feverMult, dx, `⚡ PARRY ${boss.parryCount}/3!`, PAL.cyanMid);
        if (boss.hp > 0 && boss.parryCount >= 3) {
          boss.phase = 'GROGGY'; boss.groggyTimer = 3.2; boss.parryCount = 0;
          SFX.fever(); showBanner('💫 GROGGY!! 양쪽 광속 연타!', '3.2초간 극딜 찬스!', PAL.goldMid, PAL.void, 1.2);
        }
      } else if (S.shieldStacks > 0) {
        S.shieldStacks--; boss.telegraphTimer = 0; boss.attackPauseTimer = 0.45; boss.parryCount++;
        notifyShieldBroken(W / 2, L.heroY - 20);
        SFX.shield(); flashBorder(PAL.cyanMid, 0.28);
        showBanner(`🛡️ SHIELD SAVED! (남은 방패: ${S.shieldStacks})`, '실수 무효화 + 자동 패링!', PAL.cyanMid, PAL.void, 0.9);
        dealBossDamage(2.5 * steelMult * feverMult, boss.attackDir, `🛡️ PARRY ${boss.parryCount}/3!`, PAL.cyanMid);
        if (boss.hp > 0 && boss.parryCount >= 3) { boss.phase = 'GROGGY'; boss.groggyTimer = 3.2; boss.parryCount = 0; }
        updatePanel();
      } else {
        boss.telegraphTimer = 0; boss.attackPauseTimer = 0.55; boss.timeLeft = Math.max(0, boss.timeLeft - 1.5);
        S.cam.shake = 8; SFX.hit(); flashBorder(PAL.trapMid, 0.28);
        PixelFX.text(W / 2, L.heroY - 54, '피격! -1.5s', PAL.trapMid, true);
      }
    }
  } else {
    const isAlt = boss.lastInputDir !== 0 && boss.lastInputDir !== dx;
    boss.lastInputDir = dx;
    S.player.dir = dx; S.player.animState = boss.hitCount % 2 === 0 ? 'PUNCH' : 'KICK';
    S.player.animTimer = 6; S.player.lungeX = dx * 8; S.cam.shake = 3;
    PixelFX.smear(W / 2 + dx * 10, L.heroY - 29, dx, S.player.animState === 'KICK');
    SFX.step(boss.hitCount + 4);
    dealBossDamage(1.2 * (isAlt ? 1.3 : 1.0) * steelMult * feverMult, dx, 'ORA!!', PAL.goldHi);
  }
}

function updateBossFight(dt) {
  const L = getBossLayout();
  boss.timeLeft -= dt;
  if (boss.stunTimer > 0) boss.stunTimer = Math.max(0, boss.stunTimer - dt);
  if (boss.whiteFlash > 0) boss.whiteFlash--;
  if (boss.hurtShake > 0) boss.hurtShake--;
  if (boss.lightningBoltTimer > 0) boss.lightningBoltTimer--;
  if (S.feverTimer > 0) S.feverTimer = Math.max(0, S.feverTimer - dt);

  if (boss.type === 'iron_giant') {
    if (boss.guardTimer > 0) {
      boss.guardTimer -= dt;
      if (boss.guardTimer <= 0) {
        boss.guardSide = 0; boss.guardTimer = 0; boss.guardCooldown = rollGuardCooldown();
      }
    } else if (boss.guardWarnTimer > 0) {
      boss.guardWarnTimer -= dt;
      if (boss.guardWarnTimer <= 0) {
        boss.guardSide = boss.guardWarnSide;
        boss.guardWarnSide = 0;
        boss.guardWarnTimer = 0;
        boss.guardTimer = IRON_GIANT_CFG.guardDur;
        SFX.clang();
        S.cam.shake = Math.max(S.cam.shake, 4);
        PixelFX.burst(W / 2 + boss.guardSide * 76, L.bossY - 5, 10, [PAL.white, PAL.steelMid, PAL.cyanMid], -1.0);
      }
    } else {
      boss.guardCooldown -= dt;
      if (boss.guardCooldown <= 0) {
        boss.guardWarnSide = Math.random() < 0.5 ? -1 : 1;
        boss.guardWarnTimer = IRON_GIANT_CFG.guardWarnDur;
        SFX.shieldWarn();
      }
    }
  } else if (boss.type === 'bomb_lord') {
    if (boss.throwAnimTimer > 0) boss.throwAnimTimer = Math.max(0, boss.throwAnimTimer - dt);
    if (boss.zoneFlashL > 0) boss.zoneFlashL--;
    if (boss.zoneFlashR > 0) boss.zoneFlashR--;

    if (boss.queuedThrow) {
      boss.queuedThrow.delay -= dt;
      if (boss.queuedThrow.delay <= 0) {
        const nextLane = boss.queuedThrow.lane;
        boss.queuedThrow = null;
        spawnLordBomb(nextLane);
        boss.throwCooldown = BOMB_LORD_CFG.throwIntervalAfterDouble;
      }
    } else {
      boss.throwCooldown -= dt;
      if (boss.throwCooldown <= 0) {
        const lane = Math.random() < 0.5 ? -1 : 1;
        if (boss.enraged && boss.doubleToggle) {
          boss.doubleToggle = Math.random() < 0.65;
          spawnLordBomb(lane);
          boss.queuedThrow = { lane: -lane, delay: BOMB_LORD_CFG.doubleThrowGap };
        } else {
          if (boss.enraged) boss.doubleToggle = true;
          spawnLordBomb(lane);
          boss.throwCooldown = boss.enraged ? BOMB_LORD_CFG.throwIntervalEnrage : BOMB_LORD_CFG.throwIntervalNormal;
        }
      }
    }

    const { goodHalf } = getBombZoneHalf();
    for (let i = boss.bombs.length - 1; i >= 0; i--) {
      const b = boss.bombs[i];
      if (!b) continue;
      if (S.tickCount % 2 === 0) {
        b.trail.push({ x: Math.round(b.x), y: Math.round(b.y) });
        if (b.trail.length > 4) b.trail.shift();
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
            ? [PAL.white, PAL.goldHi, PAL.goldMid, PAL.flameMid]
            : [PAL.white, PAL.flameHi, PAL.flameMid, PAL.trapMid];
          PixelFX.burst(W / 2, L.faceY, b.isGold ? 20 : 14, cols, -1.8);
          dealBossDamage(b.dmg, b.lane, b.isGold ? '💥 GOLD BOOM!' : '💥 BOOM!', b.isGold ? PAL.goldHi : PAL.flameHi);
          if (boss.hp <= 0) break;
        }
      }
    }
  } else {
    // Twin Slime King
    if (boss.phase === 'PARRY') {
      if (boss.telegraphTimer > 0) {
        boss.telegraphTimer -= dt;
        if (boss.telegraphTimer <= 0) {
          if (S.shieldStacks > 0) {
            S.shieldStacks--; boss.parryCount++; boss.attackPauseTimer = 0.45; notifyShieldBroken(W / 2, L.heroY - 20); SFX.shield();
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
  if (S.player.hitFlash > 0) S.player.hitFlash--;
  S.cam.punchX *= 0.6; S.cam.punchY *= 0.6;
  if (S.cam.shake > 0) S.cam.shake = Math.max(0, S.cam.shake - 0.6);
  PixelFX.update();
  if (boss.timeLeft <= 0 && boss.hp > 0) finishBossStage('ESCAPE');
}

function finishBossStage(result) {
  const L = getBossLayout();
  S.state = 'BOSS_OUTRO';
  boss.outroResult = result;
  boss.outroTimer = result === 'WIN' ? 1.1 : 0.9;
  boss.bombs.length = 0;
  boss.queuedThrow = null;
  if (result === 'WIN') {
    S.bossKOs++; S.hitStopTimer = 0.25; S.cam.shake = 12; SFX.best(); flashBorder(PAL.goldMid, 0.45);
    PixelFX.burst(W / 2, L.bossY, 30, [PAL.white, PAL.goldHi, PAL.flameMid, PAL.cyanMid], -2.8);
    showBanner('👑 BOSS KO!!', '시간 100% 완충 + 150G + 보스 스킬 상점!', PAL.goldMid, PAL.void, 1.3);
  } else {
    SFX.gameOver(); flashBorder(PAL.trapMid, 0.35);
    showBanner('💨 BOSS ESCAPED!', '보스 도주 · 시간 30%로 등반 재개', PAL.trapMid, PAL.white, 1.1);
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

function drawBombSprite(b, ox, oy) {
  const bx = Math.round(b.x + ox);
  const by = Math.round(b.y + oy);
  const isGold = b.isGold || S.feverTimer > 0;
  const isRef = b.state === 'reflected';

  // 픽셀 궤적 (반투명 금지 -> 팔레트 단계 색상으로 표현)
  b.trail.forEach((pt, idx) => {
    const sz = idx < 2 ? 4 : 6;
    const tc = isRef
      ? (isGold ? PAL.goldHi : PAL.flameHi)
      : (isGold ? PAL.goldMid : PAL.bgLight);
    rect(pt.x + ox - sz / 2, pt.y + oy - sz / 2, sz, sz, tc);
  });

  // 폭탄 본체 (18x18 픽셀 원형 실루엣, 32색 PAL 엄수)
  rect(bx - 10, by - 8, 20, 16, PAL.void);
  rect(bx - 8, by - 10, 16, 20, PAL.void);

  const mainCol = isGold ? PAL.goldMid : PAL.bgMid;
  const shadeCol = isGold ? PAL.goldBot : PAL.bgDark;
  const hiCol = isGold ? PAL.white : PAL.steelMid;
  rect(bx - 8, by - 8, 16, 16, mainCol);
  rect(bx - 8, by + 2, 16, 6, shadeCol);
  rect(bx - 5, by - 6, 4, 4, hiCol);

  // 중앙 마크 (황금 폭탄은 밝은 다이아/별, 일반 폭탄은 위험 마크 -> 흑백 명도 검수에서도 구분)
  if (isGold) {
    rect(bx - 2, by - 2, 4, 6, PAL.goldHi);
    rect(bx - 4, by, 8, 2, PAL.goldHi);
  } else {
    rect(bx - 4, by - 1, 8, 4, PAL.trapMid);
    rect(bx - 2, by - 3, 4, 8, PAL.trapMid);
  }

  // 도화선 캡 + 점멸 불꽃
  rect(bx - 3, by - 13, 6, 4, PAL.goldBot);
  const sparkCol = S.tickCount % 4 < 2 ? PAL.white : (isGold ? PAL.cyanMid : PAL.flameMid);
  rect(bx - 1, by - 17, 4, 4, sparkCol);
  if (isRef) {
    // 반사 중 고속 불꽃 테두리 강조
    rect(bx - 11, by - 2, 3, 6, PAL.white);
    rect(bx + 8, by - 2, 3, 6, PAL.white);
  }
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
    rect(lx - 20, railTop, 40, railH, PAL.bgDark);
    const railCol = hasIncoming ? (boss.enraged ? PAL.flameMid : PAL.goldMid) : PAL.bgLight;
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
      ? PAL.white
      : inZone
        ? (blinkOn ? PAL.limeHi : PAL.white)
        : S.feverTimer > 0
          ? (blinkOn ? PAL.goldHi : PAL.flameMid)
          : (blinkOn ? PAL.cyanMid : PAL.bgLight);

    rect(zx - 3, zy - 3, zw + 6, zh + 6, borderCol);
    rect(zx, zy, zw, zh, flash ? PAL.goldMid : PAL.bgDark);

    // PERFECT 중앙 밴드
    const ph = perfectHalf * 2;
    const py = zoneY - perfectHalf;
    rect(zx + 2, py, zw - 4, ph, inZone ? PAL.bgMid : PAL.void);
    rect(zx + 2, zoneY - 2, zw - 4, 4, S.feverTimer > 0 ? PAL.goldHi : (inZone ? PAL.limeHi : PAL.goldMid));
    // PERFECT 코너 브래킷
    rect(zx + 2, py, 8, 2, PAL.goldHi);
    rect(zx + zw - 10, py, 8, 2, PAL.goldHi);
    rect(zx + 2, py + ph - 2, 8, 2, PAL.goldHi);
    rect(zx + zw - 10, py + ph - 2, 8, 2, PAL.goldHi);

    // 하단 방향 키 표시 (바닥 금색 라인 아래 깔끔하게 배치)
    ctx.font = "bold 12px 'Galmuri11', monospace";
    ctx.textAlign = 'center';
    ctx.fillStyle = inZone ? PAL.limeHi : PAL.stairTop;
    ctx.fillText(lane === -1 ? '◀' : '▶', lx, Math.max(L.floorY + 18 + oy, zy + zh + 16));
  });

  // 2) 폭탄 고블린 군주 스프라이트 (boss_sheet.png 또는 노말 맵 베이킹 프로시저럴 보스 우선)
  const skin = wf ? PAL.white : (boss.enraged ? PAL.flameMid : PAL.limeMid);
  const skinShade = wf ? PAL.white : (boss.enraged ? PAL.trapMid : PAL.mintMid);
  const vest = wf ? PAL.white : PAL.woodDark;

  // 분노 오라 스파크
  if (boss.enraged && !wf) {
    const aCol = S.tickCount % 6 < 3 ? PAL.trapMid : PAL.flameHi;
    rect(bx - 64, by - 76, 128, 6, aCol);
    rect(bx - 70, by - 56, 6, 44, aCol);
    rect(bx + 64, by - 56, 6, 44, aCol);
  }

  const bombSlot = resolveBossSpriteSlot('bomb_lord');
  let drewBombSprite = bombSlot >= 0 && drawSpriteFrame('boss', bombSlot, bx, by + 36, { scale: 2, whiteFlash: wf, lit: wf }); // 이무기 원화 색 보존 (난색 램프 재채색 제외, 피격 섬광만 라이팅 경로)

  // 외부 시트 미로드 시 노말 맵 베이킹 프로시저럴 폭탄 군주 + 실시간 폭탄 광원 반사
  if (!drewBombSprite) {
    const bakedBombLord = bakeProceduralSprite(
      boss.enraged ? 'proc_boss_bomb_lord_enraged' : 'proc_boss_bomb_lord',
      76, 68,
      (pRect) => {
        const cx = 38, cy = 50;
        const sk = boss.enraged ? PAL.flameMid : PAL.limeMid;
        const sh = boss.enraged ? PAL.trapMid : PAL.mintMid;
        // 귀
        pRect(cx - 37, cy - 28, 11, 8, PAL.void);
        pRect(cx - 35, cy - 26, 9, 5, sk);
        pRect(cx + 26, cy - 28, 11, 8, PAL.void);
        pRect(cx + 26, cy - 26, 9, 5, sk);
        // 몸통 & 갑옷 조끼 + 탄띠
        pRect(cx - 28, cy - 13, 56, 31, PAL.void);
        pRect(cx - 26, cy - 11, 52, 27, PAL.woodDark);
        pRect(cx - 24, cy + 1, 48, 5, PAL.goldBot);
        pRect(cx - 17, cy, 6, 7, PAL.bgLight);
        pRect(cx - 3, cy, 6, 7, PAL.goldMid);
        pRect(cx + 11, cy, 6, 7, PAL.bgLight);
        // 머리
        pRect(cx - 23, cy - 35, 46, 26, PAL.void);
        pRect(cx - 21, cy - 33, 42, 22, sk);
        pRect(cx - 21, cy - 17, 42, 6, sh);
        // 황금 왕관
        pRect(cx - 17, cy - 45, 34, 11, PAL.void);
        pRect(cx - 15, cy - 43, 30, 8, PAL.goldMid);
        pRect(cx - 15, cy - 47, 6, 5, PAL.goldHi);
        pRect(cx - 3, cy - 49, 6, 7, PAL.goldHi);
        pRect(cx + 9, cy - 47, 6, 5, PAL.goldHi);
        pRect(cx - 2, cy - 41, 4, 4, PAL.trapMid);
        // 눈 & 눈썹 & 이빨
        pRect(cx - 14, cy - 27, 9, 6, PAL.void);
        pRect(cx + 5, cy - 27, 9, 6, PAL.void);
        const eyeC = boss.enraged ? PAL.trapMid : PAL.goldHi;
        pRect(cx - 11, cy - 25, 4, 3, eyeC);
        pRect(cx + 7, cy - 25, 4, 3, eyeC);
        pRect(cx - 15, cy - 29, 11, 2, PAL.void);
        pRect(cx + 4, cy - 29, 11, 2, PAL.void);
        pRect(cx - 12, cy - 17, 24, 5, PAL.void);
        pRect(cx - 10, cy - 17, 4, 3, PAL.white);
        pRect(cx - 2, cy - 17, 4, 2, PAL.white);
        pRect(cx + 6, cy - 17, 4, 3, PAL.white);
      }
    );
    drewBombSprite = drawLitSprite(bakedBombLord, bx, by + 36, { scale: 2, whiteFlash: wf });
    if (drewBombSprite) {
      // 투척 시 들리는 좌/우 손 + 들고 있는 폭탄 광원 디테일
      const lLift = boss.throwAnimTimer > 0 && boss.throwAnimDir === -1 ? -14 : 0;
      const rLift = boss.throwAnimTimer > 0 && boss.throwAnimDir === 1 ? -14 : 0;
      rect(bx - 84, by - 10 + lLift, 32, 32, PAL.void);
      rect(bx - 80, by - 6 + lLift, 24, 24, lLift < 0 ? PAL.flameHi : skin);
      rect(bx + 52, by - 10 + rLift, 32, 32, PAL.void);
      rect(bx + 56, by - 6 + rLift, 24, 24, rLift < 0 ? PAL.flameHi : skin);
    }
  } else if (wf) {
    rect(bx - 48, by - 30, 96, 8, PAL.white);
    rect(bx - 6, by - 70, 12, 88, PAL.white);
  }

  if (!drewBombSprite) {
    // 뾰족 고블린 귀
    rect(bx - 74, by - 56, 22, 16, PAL.void);
    rect(bx - 70, by - 52, 18, 10, skin);
    rect(bx + 52, by - 56, 22, 16, PAL.void);
    rect(bx + 52, by - 52, 18, 10, skin);

    // 몸통 & 갑옷 조끼
    rect(bx - 56, by - 26, 112, 62, PAL.void);
    rect(bx - 52, by - 22, 104, 54, vest);
    rect(bx - 48, by + 2, 96, 10, PAL.goldBot); // 탄띠 벨트
    rect(bx - 34, by, 12, 14, PAL.bgLight);     // 탄띠 폭탄 1
    rect(bx - 6, by, 12, 14, PAL.goldMid);      // 중앙 버클
    rect(bx + 22, by, 12, 14, PAL.bgLight);     // 탄띠 폭탄 2

    // 머리 (얼굴 — 직선 반사 타격 지점)
    rect(bx - 46, by - 70, 92, 52, PAL.void);
    rect(bx - 42, by - 66, 84, 44, skin);
    rect(bx - 42, by - 34, 84, 12, skinShade);

    // 황금 왕관
    rect(bx - 34, by - 90, 68, 22, PAL.void);
    rect(bx - 30, by - 86, 60, 16, PAL.goldMid);
    rect(bx - 30, by - 94, 12, 10, PAL.goldHi);
    rect(bx - 6, by - 98, 12, 14, PAL.goldHi);
    rect(bx + 18, by - 94, 12, 10, PAL.goldHi);
    rect(bx - 4, by - 82, 8, 8, PAL.trapMid);

    // 눈 & 이빨 (분노 시 붉은 눈)
    if (!wf) {
      rect(bx - 28, by - 54, 18, 12, PAL.void);
      rect(bx + 10, by - 54, 18, 12, PAL.void);
      const eyeCol = boss.enraged ? PAL.trapMid : PAL.goldHi;
      rect(bx - 22, by - 50, 8, 6, eyeCol);
      rect(bx + 14, by - 50, 8, 6, eyeCol);
      // 찌푸린 눈썹
      rect(bx - 30, by - 58, 22, 4, PAL.void);
      rect(bx + 8, by - 58, 22, 4, PAL.void);
      // 악동 미소 & 송곳니
      rect(bx - 24, by - 34, 48, 10, PAL.void);
      rect(bx - 20, by - 34, 8, 6, PAL.white);
      rect(bx - 4, by - 34, 8, 4, PAL.white);
      rect(bx + 12, by - 34, 8, 6, PAL.white);
    }

    // 좌/우 폭탄 투척 손 (투척 시 들어올림 + 발광)
    const lLift = boss.throwAnimTimer > 0 && boss.throwAnimDir === -1 ? -14 : 0;
    const rLift = boss.throwAnimTimer > 0 && boss.throwAnimDir === 1 ? -14 : 0;
    rect(bx - 84, by - 10 + lLift, 32, 32, PAL.void);
    rect(bx - 80, by - 6 + lLift, 24, 24, lLift < 0 ? PAL.flameHi : skin);
    rect(bx + 52, by - 10 + rLift, 32, 32, PAL.void);
    rect(bx + 56, by - 6 + rLift, 24, 24, rLift < 0 ? PAL.flameHi : skin);
  }

  // 3) 날아오는 & 반사되는 폭탄들
  boss.bombs.forEach((b) => drawBombSprite(b, ox, oy));

  // 4) 상단 안내 바
  const barBg = S.feverTimer > 0 ? PAL.flameMid : (boss.enraged ? PAL.trapMid : PAL.goldMid);
  const barFg = (S.feverTimer > 0 || boss.enraged) ? PAL.white : PAL.void;
  const barText = S.feverTimer > 0
    ? '🌟 피버! 전 폭탄 황금화 · 타겟 존 1.3배!'
    : boss.enraged
      ? '🔥 분노 1.25x! 2연속 폭탄 ◀ / ▶ 킥백!'
      : '💣 타겟 존에 맞춰 ◀ / ▶ 얼굴로 킥백!';
  rect(20, L.bannerY, W - 40, 24, PAL.void);
  rect(22, L.bannerY + 2, W - 44, 20, barBg);
  ctx.font = "bold 11px 'Galmuri11', sans-serif";
  ctx.textAlign = 'center';
  ctx.fillStyle = barFg;
  ctx.fillText(barText, W / 2, L.bannerY + 16);
}

function renderBossArena() {
  const L = getBossLayout();
  const ox = Math.round(S.cam.punchX + (S.cam.shake > 0 ? (Math.random() - 0.5) * S.cam.shake : 0));
  const oy = Math.round(S.cam.punchY + (S.cam.shake > 0 ? (Math.random() - 0.5) * S.cam.shake : 0));

  rect(0, 0, W, H, PAL.void);
  rect(0, L.floorY, W, H - L.floorY, PAL.bgMid);
  rect(0, L.floorY - 2, W, 4, PAL.goldMid);

  const bx = W / 2 + ox + (boss.hurtShake > 0 ? (S.tickCount % 2 === 0 ? 4 : -4) : 0);
  const by = Math.round(boss.dropY) + oy;
  const wf = boss.whiteFlash > 0;

  // 보스 아레나 실시간 2D 점광원 수집 (광원 2: 폭탄 보스/투사체, 광원 3: 피버/낙뢰, 광원 4: 타격 섬광)
  Lighting.beginFrame();
  if (boss.type === 'bomb_lord') {
    const flicker = ((S.tickCount >> 2) & 1) ? 0.18 : 0;
    // 보스가 들고 있는 폭탄·분노 난색 광원
    Lighting.addLight(bx, by - 20, boss.enraged ? 185 : 135, (boss.enraged ? 1.45 : 0.92) + flicker, 'warm', 44);
    if (boss.throwAnimTimer > 0 && boss.throwAnimDir !== 0) {
      Lighting.addLight(bx + boss.throwAnimDir * 68, by - 16, 125, 1.5, 'warm', 36);
    }
    // 날아오는 & 반사되는 폭탄 투사체 이동 난색 광원 (보스와 주인공을 실시간 조명)
    for (let i = 0; i < boss.bombs.length; i++) {
      const b = boss.bombs[i];
      Lighting.addLight(
        b.x + ox, b.y + oy - 10,
        b.isGold ? 150 : 120,
        (b.isGold ? 1.7 : 1.35) + flicker,
        'warm', 36
      );
    }
  } else if (boss.type === 'iron_giant') {
    if (boss.guardSide !== 0) {
      Lighting.addLight(bx + boss.guardSide * 78, by - 16, 130, 1.1, 'cool', 38);
    } else if (boss.guardWarnTimer > 0 && boss.guardWarnSide !== 0) {
      Lighting.addLight(bx + boss.guardWarnSide * 78, by - 16, 120, 1.3, 'warm', 38);
    }
  } else if (boss.phase === 'GROGGY') {
    Lighting.addLight(bx, by - 20, 150, 1.15, 'warm', 42);
  } else if (boss.telegraphTimer > 0) {
    Lighting.addLight(bx + boss.attackDir * 90, by - 28, 130, 1.3, 'warm', 38);
  }
  if (S.feverTimer > 0) {
    Lighting.addLight(W / 2 + ox, L.heroY - 24 + oy, 180, 1.65, 'warm', 44);
  }
  if (boss.lightningBoltTimer > 0) {
    Lighting.addLight(bx, by - 16, 210, 2.1, 'cool', 46);
  }
  Lighting.applyFlashes(ox, oy, false);

  if (boss.type === 'iron_giant') {
    const giantSlot = resolveBossSpriteSlot('iron_giant');
    let drewGiant = giantSlot >= 0 && drawSpriteFrame('boss', giantSlot, bx, by + 36, { scale: 2, whiteFlash: wf });
    if (!drewGiant) {
      const cracked = boss.armorStage >= 2 ? 1 : 0;
      const bakedGiant = bakeProceduralSprite(`proc_boss_iron_giant_${cracked}`, 68, 72, (pRect) => {
        const bodyC = cracked ? PAL.trapMid : PAL.steelMid;
        pRect(0, 16, 68, 56, PAL.void);
        pRect(2, 18, 64, 52, bodyC);
        pRect(18, 1, 32, 17, bodyC);
        pRect(24, 8, 20, 4, PAL.void);
        pRect(27, 9, 4, 2, PAL.trapMid);
        pRect(37, 9, 4, 2, PAL.trapMid);
      });
      drewGiant = drawLitSprite(bakedGiant, bx, by + 36, { scale: 2, whiteFlash: wf });
    } else if (wf) {
      rect(bx - 52, by - 34, 104, 8, PAL.white);
      rect(bx - 6, by - 76, 12, 92, PAL.white);
    }
    if (!drewGiant) {
      const bc = wf ? PAL.white : boss.armorStage >= 2 ? PAL.trapMid : PAL.steelMid;
      rect(bx - 68, by - 76, 136, 112, PAL.void);
      rect(bx - 64, by - 72, 128, 104, bc);
      rect(bx - 32, by - 106, 64, 34, bc);
      rect(bx - 20, by - 92, 40, 8, PAL.void);
      rect(bx - 14, by - 90, 8, 4, PAL.trapMid); rect(bx + 6, by - 90, 8, 4, PAL.trapMid);
    }

    // 0.4초 거대 강철 방패 전개 예고 번쩍임
    if (boss.guardWarnTimer > 0 && boss.guardWarnSide !== 0) {
      const wx = bx + boss.guardWarnSide * 78;
      const blink = S.tickCount % 6 < 3;
      const wCol = blink ? PAL.white : PAL.goldHi;
      rect(wx - 24, by - 70, 48, 110, PAL.void);
      rect(wx - 21, by - 67, 42, 104, blink ? PAL.trapMid : PAL.flameMid);
      rect(wx - 17, by - 63, 34, 96, wCol);
      ctx.font = "bold 18px 'Galmuri11', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.void;
      ctx.fillText('!', wx, by - 8);
      rect(24, L.bannerY + 2, W - 48, 24, PAL.flameMid);
      ctx.font = "bold 12px 'Galmuri11', sans-serif"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.white;
      ctx.fillText(boss.guardWarnSide === -1 ? '⚠ 왼쪽 강철 방패 예고!' : '⚠ 오른쪽 강철 방패 예고!', W / 2, L.bannerY + 18);
    }

    // 전개된 거대 강철 방패 + 열린 약점 방향 표시
    if (boss.guardSide !== 0) {
      const gx = bx + boss.guardSide * 78;
      // 거대 강철 방패 (32색 PAL: void 외곽 + steelMid 몸체 + white 하이라이트 + cyanMid 코어)
      rect(gx - 25, by - 72, 50, 114, PAL.void);
      rect(gx - 21, by - 68, 42, 106, PAL.steelMid);
      rect(gx - 21, by - 68, 42, 8, PAL.white);
      rect(gx - 15, by - 54, 30, 78, PAL.bgLight);
      rect(gx - 9, by - 46, 18, 62, PAL.cyanMid);
      rect(gx - 3, by - 36, 6, 42, PAL.white);
      // 방패 리벳
      rect(gx - 19, by - 56, 4, 4, PAL.goldMid); rect(gx + 15, by - 56, 4, 4, PAL.goldMid);
      rect(gx - 19, by + 26, 4, 4, PAL.goldMid); rect(gx + 15, by + 26, 4, 4, PAL.goldMid);

      // 열린 약점 방향 1.2x 하이라이트
      const openX = bx - boss.guardSide * 86;
      const pulseCol = S.tickCount % 8 < 4 ? PAL.limeHi : PAL.goldHi;
      rect(openX - 24, by - 26, 48, 22, PAL.void);
      rect(openX - 22, by - 24, 44, 18, pulseCol);
      ctx.font = "bold 10px 'Galmuri11', sans-serif"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.void;
      ctx.fillText(boss.guardSide === -1 ? '약점 ▶' : '◀ 약점', openX, by - 11);

      rect(20, L.bannerY + 2, W - 40, 24, PAL.goldMid);
      ctx.font = "bold 11px 'Galmuri11', sans-serif"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.void;
      ctx.fillText(boss.guardSide === -1 ? '🛡️ 왼쪽 강철 방패! ▶ 오른쪽 약점(1.2x)!' : '🛡️ 오른쪽 강철 방패! ◀ 왼쪽 약점(1.2x)!', W / 2, L.bannerY + 18);
    }
  } else if (boss.type === 'bomb_lord') {
    renderBombLordArena(bx, by, wf, ox, oy);
  } else {
    const isG = boss.phase === 'GROGGY';
    const bc = wf ? PAL.white : isG ? PAL.flameHi : PAL.limeMid;
    const slimeSlot = resolveBossSpriteSlot('slime_king');
    let drewSlime = slimeSlot >= 0 && drawSpriteFrame('boss', slimeSlot, bx, by + 34, { scale: 2, whiteFlash: wf });
    if (!drewSlime) {
      const bakedSlime = bakeProceduralSprite(isG ? 'proc_boss_slime_groggy' : 'proc_boss_slime', 64, 60, (pRect) => {
        const bodyC = isG ? PAL.flameHi : PAL.limeMid;
        pRect(20, 0, 24, 13, PAL.goldMid);
        pRect(0, 12, 64, 47, PAL.void);
        pRect(2, 14, 60, 43, bodyC);
        pRect(19, 30, 6, 6, PAL.void);
        pRect(39, 30, 6, 6, PAL.void);
      });
      drewSlime = drawLitSprite(bakedSlime, bx, by + 34, { scale: 2, whiteFlash: wf });
    } else if (wf) {
      rect(bx - 48, by - 28, 96, 8, PAL.white);
      rect(bx - 6, by - 68, 12, 84, PAL.white);
    }
    if (!drewSlime) {
      rect(bx - 64, by - 60, 128, 94, PAL.void);
      rect(bx - 60, by - 56, 120, 86, bc);
      rect(bx - 24, by - 84, 48, 26, PAL.goldMid);
      rect(bx - 26, by - 24, 12, 12, PAL.void); rect(bx + 14, by - 24, 12, 12, PAL.void);
    }

    const lLift = (boss.phase === 'PARRY' && boss.telegraphTimer > 0 && boss.attackDir === -1) ? -40 : 0;
    const rLift = (boss.phase === 'PARRY' && boss.telegraphTimer > 0 && boss.attackDir === 1) ? -40 : 0;
    rect(bx - 108, by - 12 + lLift, 38, 38, lLift < 0 ? PAL.trapMid : bc);
    rect(bx + 70, by - 12 + rLift, 38, 38, rLift < 0 ? PAL.trapMid : bc);

    if (boss.phase === 'PARRY' && boss.telegraphTimer > 0) {
      const rad = Math.round(18 + (boss.telegraphTimer / boss.telegraphMax) * 32);
      ctx.strokeStyle = PAL.goldHi; ctx.lineWidth = 4;
      ctx.strokeRect(bx + boss.attackDir * 90 - rad, by - 30 - rad, rad * 2, rad * 2);
      rect(24, L.bannerY + 2, W - 48, 24, PAL.trapMid);
      ctx.font = "bold 12px 'Galmuri11', sans-serif"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.white;
      ctx.fillText(boss.attackDir === -1 ? '! ◀ 왼쪽 패링! (← / A)' : '! ▶ 오른쪽 패링! (→ / D)', W / 2, L.bannerY + 18);
    } else if (isG) {
      rect(24, L.bannerY + 2, W - 48, 24, PAL.goldMid);
      ctx.font = "bold 12px 'Galmuri11', sans-serif"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.void;
      ctx.fillText(`💫 GROGGY ${boss.groggyTimer.toFixed(1)}s · 양쪽 광속 연타!`, W / 2, L.bannerY + 18);
    }
  }

  if (boss.lightningBoltTimer > 0) rect(bx - 10, L.hudBottom, 20, Math.max(40, by - L.hudBottom + 24), PAL.cyanMid);
  drawRaymanHero(W / 2 + ox, L.heroY + oy);
  if (boss.stunTimer > 0) {
    const sx = W / 2 + ox + (S.tickCount % 4 < 2 ? -3 : 3);
    const stunY = L.heroY - 52 + oy;
    rect(sx - 26, stunY, 52, 14, PAL.void);
    rect(sx - 24, stunY + 2, 48, 10, PAL.trapMid);
    ctx.font = "bold 9px 'Galmuri7', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.white;
    ctx.fillText('STUN!', sx, stunY + 10);
  }
  drawShieldShards(ox, oy);
  PixelFX.render(ox, oy);

  // Boss HUD (Safe Area 상단 여백 + PC 480×360 컴팩트 바 대응)
  const ht = L.hudTop;
  const pc = L.isPC;
  if (ht > 0) rect(0, 0, W, ht, PAL.void);
  rect(0, ht, W, L.hudH, PAL.void); rect(0, ht + L.hudH, W, 2, PAL.trapMid);
  ctx.font = pc ? "bold 10px 'Galmuri11', monospace" : "bold 11px 'Galmuri11', monospace";
  ctx.textAlign = 'left'; ctx.fillStyle = PAL.goldHi;
  ctx.fillText(`👹 ${boss.name}`, 12, ht + (pc ? 13 : 16));
  ctx.textAlign = 'right'; ctx.fillText(`HP ${Math.ceil(boss.hp)}/${boss.maxHp}`, W - 12, ht + (pc ? 13 : 16));
  const hpY = ht + (pc ? 17 : 22), hpH = pc ? 10 : 14;
  const tmY = ht + (pc ? 30 : 42), tmH = pc ? 6 : 9;
  const infoY = ht + (pc ? 49 : 65);
  rect(12, hpY, W - 24, hpH, PAL.bgDark);
  rect(12, hpY, Math.max(0, Math.round((boss.hp / boss.maxHp) * (W - 24))), hpH, PAL.trapMid);
  rect(12, tmY, W - 24, tmH, PAL.bgDark);
  rect(12, tmY, Math.max(0, Math.round((Math.max(0, boss.timeLeft) / boss.maxTime) * (W - 24))), tmH, PAL.cyanMid);
  ctx.textAlign = 'left'; ctx.fillStyle = PAL.white; ctx.fillText(`⏱ ${Math.max(0, boss.timeLeft).toFixed(1)}s`, 12, infoY);
  const shieldBreaking = S.shieldBreakTimer > 0;
  const shieldLabel = S.shieldStacks === 0 && (S.hadShield || shieldBreaking)
    ? '🛡️0 소진!'
    : `🛡️${S.shieldStacks}`;
  ctx.textAlign = 'right';
  ctx.fillStyle = shieldBreaking ? (S.tickCount % 6 < 3 ? PAL.white : PAL.trapMid) : (S.shieldStacks === 0 ? PAL.stairMid : PAL.cyanMid);
  const rightHud = boss.type === 'bomb_lord'
    ? `${shieldLabel} · 킥백 ${boss.kickStreak}연속`
    : `${shieldLabel} · HITS ${boss.hitCount}`;
  ctx.fillText(rightHud, W - 12, infoY);

  if (pc) {
    // PC 전용 하단 모서리 초소형 픽셀 키 가이드
    const ky = H - 18;
    rect(8, ky, 134, 13, PAL.void);
    rect(9, ky + 1, 132, 11, PAL.bgDark);
    ctx.font = "bold 8px 'Galmuri7', monospace";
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
    rect(0, bandY - 10, W, bandH + 20, PAL.void);
    const shift = (S.tickCount * 4) % 24;
    for (let sx = -24; sx < W + 24; sx += 24) {
      rect(sx + shift, bandY - 8, 12, 6, PAL.goldMid);
      rect(sx - shift + 24, bandY + bandH + 2, 12, 6, PAL.goldMid);
    }
    rect(0, bandY, W, bandH, blink ? PAL.trapMid : PAL.trapBot);
    rect(0, bandY + 4, W, 3, blink ? PAL.white : PAL.goldHi);
    rect(0, bandY + bandH - 7, W, 3, blink ? PAL.white : PAL.goldHi);

    // 굵은 WARNING!! + 보스 이름 픽셀 컷인
    ctx.font = pc ? "900 18px 'Galmuri11', monospace" : "900 22px 'Galmuri11', monospace";
    ctx.textAlign = 'center';
    ctx.fillStyle = PAL.void;
    ctx.fillText('⚠ WARNING!!', W / 2 + 2, bandY + (pc ? 32 : 42));
    ctx.fillStyle = blink ? PAL.white : PAL.goldHi;
    ctx.fillText('⚠ WARNING!!', W / 2, bandY + (pc ? 30 : 40));

    ctx.font = pc ? "bold 13px 'Galmuri11', sans-serif" : "bold 15px 'Galmuri11', sans-serif";
    ctx.fillStyle = PAL.void;
    ctx.fillText(boss.name, W / 2 + 1, bandY + (pc ? 55 : 71));
    ctx.fillStyle = PAL.goldHi;
    ctx.fillText(boss.name, W / 2, bandY + (pc ? 54 : 70));

    if (boss.introSub) {
      ctx.font = pc ? "bold 10px 'Galmuri11', sans-serif" : "bold 11px 'Galmuri11', sans-serif";
      ctx.fillStyle = PAL.white;
      ctx.fillText(boss.introSub, W / 2, bandY + (pc ? 75 : 95));
    }
  }
  drawFeverFrame();
}

// =====================================================================
// 11B. 보스 문턱 대기용 미니 보스 외형 명세 및 2프레임 대기 렌더러 (32색 PAL)
// =====================================================================
const MINI_BOSS_SPECS = {
  iron_giant: { body: PAL.steelMid, accent: PAL.cyanMid, eye: PAL.trapMid, crown: PAL.steelMid },
  slime_king: { body: PAL.limeMid, accent: PAL.limeHi, eye: PAL.void, crown: PAL.goldMid },
  bomb_lord:  { body: PAL.limeMid, accent: PAL.woodDark, eye: PAL.goldHi, crown: PAL.goldMid },
};

function shouldShowWaitingMiniBoss(gateFloor) {
  if (!gateFloor || gateFloor <= 0) return false;
  if (S.state === 'BOSS_INTRO' || S.state === 'BOSS_FIGHT' || S.state === 'BOSS_OUTRO') return false;
  if (gateFloor < S.nextBossFloor) return false;
  if (boss.engagedGateFloor === gateFloor) return false;
  return S.floor < gateFloor;
}

function drawWaitingMiniBoss(bossType, sx, sy, tickCount = S.tickCount) {
  const f = (tickCount >> 4) & 1; // 2프레임 대기 모션 (통통 튀기 / 무기·방패 흔들기)
  const cx = Math.round(sx);
  const by = Math.round(sy - 1);
  const bossSlot = resolveBossSpriteSlot(bossType);
  if (bossSlot >= 0 && drawSpriteFrame('boss', bossSlot, cx, by + 2 + (f ? -2 : 0), { scale: 1 })) {
    return;
  }

  // 외부 시트 미로드 시 노말 맵 베이킹 미니 보스 + 던전 횃불 광원 실시간 반사
  const bakedMini = bakeProceduralSprite(`proc_mini_${bossType}_${f}`, 44, 42, (pRect) => {
    const mx = 22, my = 40;
    if (bossType === 'iron_giant') {
      const bob = f ? -2 : 0;
      const shieldLift = f ? -4 : 0;
      pRect(mx - 12, my - 22 + bob, 24, 22, PAL.void);
      pRect(mx - 10, my - 20 + bob, 20, 18, PAL.steelMid);
      pRect(mx - 8, my - 18 + bob, 16, 4, PAL.white);
      pRect(mx - 8, my - 29 + bob, 16, 9, PAL.void);
      pRect(mx - 6, my - 27 + bob, 12, 7, PAL.steelMid);
      pRect(mx - 5, my - 25 + bob, 10, 3, PAL.void);
      pRect(mx - 4, my - 24 + bob, 3, 2, PAL.trapMid);
      pRect(mx + 1, my - 24 + bob, 3, 2, PAL.trapMid);
      pRect(mx + 9, my - 20 + shieldLift, 9, 16, PAL.void);
      pRect(mx + 10, my - 19 + shieldLift, 7, 14, PAL.steelMid);
      pRect(mx + 12, my - 16 + shieldLift, 3, 8, PAL.cyanMid);
      pRect(mx + 13, my - 14 + shieldLift, 1, 4, PAL.white);
      pRect(mx - 16, my - 14 - bob, 6, 7, PAL.void);
      pRect(mx - 15, my - 13 - bob, 4, 5, PAL.steelMid);
    } else if (bossType === 'bomb_lord') {
      const bob = f ? -2 : 0;
      const armLift = f ? -5 : 0;
      pRect(mx - 15, my - 23 + bob, 6, 5, PAL.void);
      pRect(mx - 14, my - 22 + bob, 5, 3, PAL.limeMid);
      pRect(mx + 9, my - 23 + bob, 6, 5, PAL.void);
      pRect(mx + 9, my - 22 + bob, 5, 3, PAL.limeMid);
      pRect(mx - 11, my - 14 + bob, 22, 14, PAL.void);
      pRect(mx - 9, my - 12 + bob, 18, 10, PAL.woodDark);
      pRect(mx - 8, my - 7 + bob, 16, 3, PAL.goldBot);
      pRect(mx - 2, my - 7 + bob, 4, 3, PAL.goldMid);
      pRect(mx - 10, my - 26 + bob, 20, 14, PAL.void);
      pRect(mx - 8, my - 24 + bob, 16, 10, PAL.limeMid);
      pRect(mx - 8, my - 17 + bob, 16, 3, PAL.mintMid);
      pRect(mx - 6, my - 22 + bob, 4, 3, PAL.void);
      pRect(mx + 2, my - 22 + bob, 4, 3, PAL.void);
      pRect(mx - 5, my - 21 + bob, 2, 2, PAL.goldHi);
      pRect(mx + 3, my - 21 + bob, 2, 2, PAL.goldHi);
      pRect(mx - 7, my - 32 + bob, 14, 7, PAL.void);
      pRect(mx - 6, my - 30 + bob, 12, 4, PAL.goldMid);
      pRect(mx - 6, my - 33 + bob, 3, 3, PAL.goldHi);
      pRect(mx - 1, my - 34 + bob, 3, 4, PAL.goldHi);
      pRect(mx + 3, my - 33 + bob, 3, 3, PAL.goldHi);
      const bbx = mx + 12, bby = my - 22 + armLift;
      pRect(bbx - 5, bby - 5, 10, 10, PAL.void);
      pRect(bbx - 4, bby - 4, 8, 8, PAL.bgLight);
      pRect(bbx - 2, bby - 2, 2, 2, PAL.white);
      pRect(bbx - 1, bby - 8, 2, 3, PAL.goldMid);
      pRect(bbx - 2, bby - 10, 4, 3, f ? PAL.flameMid : PAL.goldHi);
    } else {
      const bob = f ? -3 : 0;
      const w = f ? 22 : 26;
      const h = f ? 18 : 15;
      const halfW = Math.floor(w / 2);
      pRect(mx - halfW - 2, my - h - 2 + bob, w + 4, h + 4, PAL.void);
      pRect(mx - halfW, my - h + bob, w, h, PAL.limeMid);
      pRect(mx - halfW + 2, my - h + 2 + bob, w - 4, 4, PAL.limeHi);
      pRect(mx - 6, my - h + 6 + bob, 3, 4, PAL.void);
      pRect(mx + 3, my - h + 6 + bob, 3, 4, PAL.void);
      pRect(mx - 7, my - h - 8 + bob, 14, 7, PAL.void);
      pRect(mx - 6, my - h - 6 + bob, 12, 5, PAL.goldMid);
      pRect(mx - 6, my - h - 9 + bob, 3, 3, PAL.goldHi);
      pRect(mx - 1, my - h - 10 + bob, 3, 4, PAL.goldHi);
      pRect(mx + 3, my - h - 9 + bob, 3, 3, PAL.goldHi);
      const lY = my - 10 + (f ? -4 : 1);
      const rY = my - 10 + (f ? 1 : -4);
      pRect(mx - halfW - 7, lY - 3, 7, 7, PAL.void);
      pRect(mx - halfW - 6, lY - 2, 5, 5, PAL.limeMid);
      pRect(mx + halfW, rY - 3, 7, 7, PAL.void);
      pRect(mx + halfW + 1, rY - 2, 5, 5, PAL.limeMid);
    }
  });
  if (drawLitSprite(bakedMini, cx, by + 2, { scale: 1 })) return;

  if (bossType === 'iron_giant') {
    const bob = f ? -2 : 0;
    const shieldLift = f ? -4 : 0;
    // 강철 거인 미니 몸통 & 투구
    rect(cx - 12, by - 22 + bob, 24, 22, PAL.void);
    rect(cx - 10, by - 20 + bob, 20, 18, PAL.steelMid);
    rect(cx - 8, by - 18 + bob, 16, 4, PAL.white);
    rect(cx - 8, by - 29 + bob, 16, 9, PAL.void);
    rect(cx - 6, by - 27 + bob, 12, 7, PAL.steelMid);
    rect(cx - 5, by - 25 + bob, 10, 3, PAL.void);
    rect(cx - 4, by - 24 + bob, 3, 2, PAL.trapMid);
    rect(cx + 1, by - 24 + bob, 3, 2, PAL.trapMid);
    // 오른쪽 소형 강철 방패 흔들기 (2프레임)
    rect(cx + 9, by - 20 + shieldLift, 9, 16, PAL.void);
    rect(cx + 10, by - 19 + shieldLift, 7, 14, PAL.steelMid);
    rect(cx + 12, by - 16 + shieldLift, 3, 8, PAL.cyanMid);
    rect(cx + 13, by - 14 + shieldLift, 1, 4, PAL.white);
    // 왼쪽 주먹
    rect(cx - 16, by - 14 - bob, 6, 7, PAL.void);
    rect(cx - 15, by - 13 - bob, 4, 5, PAL.steelMid);
    return;
  }

  if (bossType === 'bomb_lord') {
    const bob = f ? -2 : 0;
    const armLift = f ? -5 : 0;
    // 뾰족 고블린 귀
    rect(cx - 15, by - 23 + bob, 6, 5, PAL.void);
    rect(cx - 14, by - 22 + bob, 5, 3, PAL.limeMid);
    rect(cx + 9, by - 23 + bob, 6, 5, PAL.void);
    rect(cx + 9, by - 22 + bob, 5, 3, PAL.limeMid);
    // 갑옷 조끼 몸통
    rect(cx - 11, by - 14 + bob, 22, 14, PAL.void);
    rect(cx - 9, by - 12 + bob, 18, 10, PAL.woodDark);
    rect(cx - 8, by - 7 + bob, 16, 3, PAL.goldBot);
    rect(cx - 2, by - 7 + bob, 4, 3, PAL.goldMid);
    // 고블린 머리 + 왕관
    rect(cx - 10, by - 26 + bob, 20, 14, PAL.void);
    rect(cx - 8, by - 24 + bob, 16, 10, PAL.limeMid);
    rect(cx - 8, by - 17 + bob, 16, 3, PAL.mintMid);
    rect(cx - 6, by - 22 + bob, 4, 3, PAL.void);
    rect(cx + 2, by - 22 + bob, 4, 3, PAL.void);
    rect(cx - 5, by - 21 + bob, 2, 2, PAL.goldHi);
    rect(cx + 3, by - 21 + bob, 2, 2, PAL.goldHi);
    rect(cx - 7, by - 32 + bob, 14, 7, PAL.void);
    rect(cx - 6, by - 30 + bob, 12, 4, PAL.goldMid);
    rect(cx - 6, by - 33 + bob, 3, 3, PAL.goldHi);
    rect(cx - 1, by - 34 + bob, 3, 4, PAL.goldHi);
    rect(cx + 3, by - 33 + bob, 3, 3, PAL.goldHi);
    // 머리 위로 흔드는 미니 폭탄 + 심지 불꽃 (2프레임)
    const bx = cx + 12, bby = by - 22 + armLift;
    rect(bx - 5, bby - 5, 10, 10, PAL.void);
    rect(bx - 4, bby - 4, 8, 8, PAL.bgLight);
    rect(bx - 2, bby - 2, 2, 2, PAL.white);
    rect(bx - 1, bby - 8, 2, 3, PAL.goldMid);
    rect(bx - 2, bby - 10, 4, 3, f ? PAL.flameMid : PAL.goldHi);
    return;
  }

  // 쌍두 슬라임 킹: 통통 튀는 슬라임 본체 + 왕관 + 양 주먹 2프레임 교대
  const bob = f ? -3 : 0;
  const w = f ? 22 : 26;
  const h = f ? 18 : 15;
  const halfW = Math.floor(w / 2);
  rect(cx - halfW - 2, by - h - 2 + bob, w + 4, h + 4, PAL.void);
  rect(cx - halfW, by - h + bob, w, h, PAL.limeMid);
  rect(cx - halfW + 2, by - h + 2 + bob, w - 4, 4, PAL.limeHi);
  // 눈
  rect(cx - 6, by - h + 6 + bob, 3, 4, PAL.void);
  rect(cx + 3, by - h + 6 + bob, 3, 4, PAL.void);
  // 황금 왕관
  rect(cx - 7, by - h - 8 + bob, 14, 7, PAL.void);
  rect(cx - 6, by - h - 6 + bob, 12, 5, PAL.goldMid);
  rect(cx - 6, by - h - 9 + bob, 3, 3, PAL.goldHi);
  rect(cx - 1, by - h - 10 + bob, 3, 4, PAL.goldHi);
  rect(cx + 3, by - h - 9 + bob, 3, 3, PAL.goldHi);
  // 양 주먹 교대 흔들기
  const lY = by - 10 + (f ? -4 : 1);
  const rY = by - 10 + (f ? 1 : -4);
  rect(cx - halfW - 7, lY - 3, 7, 7, PAL.void);
  rect(cx - halfW - 6, lY - 2, 5, 5, PAL.limeMid);
  rect(cx + halfW, rY - 3, 7, 7, PAL.void);
  rect(cx + halfW + 1, rY - 2, 5, 5, PAL.limeMid);
}

export {
  MINI_BOSS_SPECS,
  boss,
  drawWaitingMiniBoss,
  exitBossToStairs,
  finishBossStage,
  getBossLayout,
  handleBossInput,
  renderBossArena,
  shouldShowWaitingMiniBoss,
  startBossStage,
  updateBossFight,
};
