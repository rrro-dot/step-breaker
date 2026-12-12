// boss.js — 독립 2버튼 보스 스테이지 로직 & 보스 아레나 렌더러
import { H, PAL, W, ctx, rect } from './palette.js';
import { BOSS_INTERVAL, getGoldMult } from './balance.js';
import { SFX, ensureAudio } from './audio.js';
import { PixelFX, drawBannerAndBorder, drawRaymanHero } from './pixelfx.js';
import { S, flashBorder, gameOverOverlay, openShop, shopOverlay, showBanner, startGame, startOverlay, updatePanel } from './game.js';

let boss = {
  type: 'iron_giant', name: '', hp: 28, maxHp: 28, timeLeft: 11, maxTime: 11,
  introTimer: 0, outroTimer: 0, outroResult: null, dropY: -180,
  hitCount: 0, lastInputDir: 0, stunTimer: 0, whiteFlash: 0, hurtShake: 0, lightningBoltTimer: 0,
  guardSide: 0, guardTimer: 0, guardCooldown: 2.5, armorStage: 0,
  phase: 'PARRY', attackDir: -1, telegraphTimer: 0, telegraphMax: 0.85, attackPauseTimer: 0.5,
  parryCount: 0, groggyTimer: 0,
};

// =====================================================================
// 11. INDEPENDENT 2-BUTTON BOSS STAGE (IRON GIANT & TWIN SLIME KING)
// =====================================================================
function startBossStage(bossType) {
  ensureAudio();
  if (S.state === 'START' || S.state === 'GAMEOVER') startGame();
  startOverlay.classList.add('hidden');
  shopOverlay.classList.add('hidden');
  gameOverOverlay.classList.add('hidden');

  const tier = Math.max(1, Math.floor(S.floor / BOSS_INTERVAL)); // n번째 보스 = n단계 (테스트 버튼은 1단계)
  const isGiant = bossType === 'iron_giant';

  boss.type = bossType;
  boss.name = isGiant ? '철갑 거인 IRON GIANT' : '쌍두 슬라임 킹 SLIME KING';
  boss.maxHp = isGiant ? (28 + (tier - 1) * 10) : (24 + (tier - 1) * 8);
  boss.hp = boss.maxHp;
  boss.maxTime = isGiant ? 11.0 : 14.0;
  boss.timeLeft = boss.maxTime;
  boss.introTimer = 1.0; boss.outroTimer = 0; boss.outroResult = null; boss.dropY = -160;
  boss.hitCount = 0; boss.lastInputDir = 0; boss.stunTimer = 0; boss.whiteFlash = 0; boss.hurtShake = 0; boss.lightningBoltTimer = 0;
  boss.guardSide = 0; boss.guardTimer = 0; boss.guardCooldown = 2.5; boss.armorStage = 0;
  boss.phase = 'PARRY'; boss.attackDir = Math.random() < 0.5 ? -1 : 1;
  boss.telegraphTimer = 0; boss.telegraphMax = 0.85; boss.attackPauseTimer = 0.5;
  boss.parryCount = 0; boss.groggyTimer = 0;

  S.autoMove.remaining = 0; S.crumbleTimer = 0; PixelFX.clear();
  S.state = 'BOSS_INTRO';
  SFX.bossWarn();
  flashBorder(PAL.trapMid, 0.4);
  showBanner('⚠ BOSS APPROACHING!', isGiant ? '철갑 거인: 좌/우 광속 난타!' : '슬라임 킹: 3회 패링 → 그로기 극딜!', PAL.trapMid, PAL.white, 1.1);
  updatePanel();
}

function dealBossDamage(dmg, dx, label, col) {
  boss.hp = Math.max(0, boss.hp - dmg);
  boss.whiteFlash = 3; boss.hurtShake = 6; boss.hitCount++;
  const bx = W / 2, by = 260;
  PixelFX.impact(bx + dx * 24, by + 16);
  PixelFX.text(bx + (Math.random() - 0.5) * 60, by - 26, label, col, true);

  if (S.builds.vampKick > 0) boss.timeLeft = Math.min(boss.maxTime, boss.timeLeft + 0.18);
  if (S.builds.lightning > 0 && boss.hitCount % 10 === 0 && boss.hp > 0) {
    boss.hp = Math.max(0, boss.hp - (4 + S.builds.lightning * 2));
    boss.lightningBoltTimer = 10; S.cam.shake = 8; SFX.thunder();
    PixelFX.text(bx, by - 64, '⚡ THUNDER SMITE!', PAL.cyanMid, true);
  }
  if (boss.type === 'iron_giant') {
    const r = boss.hp / boss.maxHp;
    if (boss.armorStage === 0 && r < 0.65) { boss.armorStage = 1; SFX.clang(); PixelFX.armorShatter(bx, by, dx); }
    else if (boss.armorStage === 1 && r < 0.30) { boss.armorStage = 2; SFX.clang(); PixelFX.armorShatter(bx, by, -dx); }
  }
  if (boss.hp <= 0) finishBossStage('WIN');
}

function handleBossInput(dx) {
  if (S.state !== 'BOSS_FIGHT' || boss.stunTimer > 0) return;
  const steelMult = 1 + S.builds.steelBoots * 0.5;
  const feverMult = S.feverTimer > 0 ? 2.0 : 1.0;

  if (boss.type === 'iron_giant') {
    if (boss.guardSide !== 0 && boss.guardSide === dx) {
      if (S.shieldStacks > 0) {
        S.shieldStacks--; boss.guardSide = 0; boss.guardTimer = 0;
        SFX.shield(); flashBorder(PAL.cyanMid, 0.28);
        showBanner(`🛡️ 방패 반격! (남은 방패: ${S.shieldStacks})`, '가드 분쇄 + 반격 데미지!', PAL.cyanMid, PAL.void, 0.9);
        dealBossDamage(3.0 * steelMult * feverMult, dx, 'COUNTER!', PAL.cyanMid);
        updatePanel(); return;
      }
      boss.stunTimer = 0.25; S.cam.shake = 6; SFX.clang(); flashBorder(PAL.trapMid, 0.2);
      PixelFX.text(W / 2 + dx * 40, 260, 'CLANG! 가드!', PAL.steelMid, true);
      return;
    }
    const isAlt = boss.lastInputDir !== 0 && boss.lastInputDir !== dx;
    boss.lastInputDir = dx;
    S.player.dir = dx; S.player.animState = boss.hitCount % 2 === 0 ? 'PUNCH' : 'KICK';
    S.player.animTimer = 6; S.player.lungeX = dx * 8; S.cam.punchX = dx * 3; S.cam.shake = 3;
    PixelFX.smear(W / 2 + dx * 10, 415, dx, S.player.animState === 'KICK');
    SFX.step(boss.hitCount + 2);
    dealBossDamage(1.0 * (isAlt ? 1.3 : 1.0) * steelMult * feverMult, dx, isAlt ? 'CRIT!' : 'HIT!', isAlt ? PAL.goldHi : PAL.white);
    return;
  }

  // Twin Slime King
  if (boss.phase === 'PARRY') {
    if (boss.telegraphTimer > 0) {
      if (dx === boss.attackDir) {
        boss.telegraphTimer = 0; boss.attackPauseTimer = 0.45; boss.parryCount++;
        S.player.dir = dx; S.player.animState = 'KICK'; S.player.animTimer = 8; S.player.lungeX = dx * 10;
        S.hitStopTimer = 0.07; S.cam.shake = 6; SFX.parry(); flashBorder(PAL.cyanMid, 0.2);
        PixelFX.smear(W / 2 + dx * 12, 415, dx, true);
        dealBossDamage(2.5 * steelMult * feverMult, dx, `⚡ PARRY ${boss.parryCount}/3!`, PAL.cyanMid);
        if (boss.hp > 0 && boss.parryCount >= 3) {
          boss.phase = 'GROGGY'; boss.groggyTimer = 3.2; boss.parryCount = 0;
          SFX.fever(); showBanner('💫 GROGGY!! 양쪽 광속 연타!', '3.2초간 극딜 찬스!', PAL.goldMid, PAL.void, 1.2);
        }
      } else if (S.shieldStacks > 0) {
        S.shieldStacks--; boss.telegraphTimer = 0; boss.attackPauseTimer = 0.45; boss.parryCount++;
        SFX.shield(); flashBorder(PAL.cyanMid, 0.28);
        showBanner(`🛡️ 방패 자동 패링! (남은 방패: ${S.shieldStacks})`, '실수 무효화 + 반격!', PAL.cyanMid, PAL.void, 0.9);
        dealBossDamage(2.5 * steelMult * feverMult, boss.attackDir, `🛡️ PARRY ${boss.parryCount}/3!`, PAL.cyanMid);
        if (boss.hp > 0 && boss.parryCount >= 3) { boss.phase = 'GROGGY'; boss.groggyTimer = 3.2; boss.parryCount = 0; }
        updatePanel();
      } else {
        boss.telegraphTimer = 0; boss.attackPauseTimer = 0.55; boss.timeLeft = Math.max(0, boss.timeLeft - 1.5);
        S.cam.shake = 8; SFX.hit(); flashBorder(PAL.trapMid, 0.28);
        PixelFX.text(W / 2, 390, '피격! -1.5s', PAL.trapMid, true);
      }
    }
  } else {
    const isAlt = boss.lastInputDir !== 0 && boss.lastInputDir !== dx;
    boss.lastInputDir = dx;
    S.player.dir = dx; S.player.animState = boss.hitCount % 2 === 0 ? 'PUNCH' : 'KICK';
    S.player.animTimer = 6; S.player.lungeX = dx * 8; S.cam.shake = 3;
    PixelFX.smear(W / 2 + dx * 10, 415, dx, S.player.animState === 'KICK');
    SFX.step(boss.hitCount + 4);
    dealBossDamage(1.2 * (isAlt ? 1.3 : 1.0) * steelMult * feverMult, dx, 'ORA!!', PAL.goldHi);
  }
}

function finishBossStage(result) {
  S.state = 'BOSS_OUTRO';
  boss.outroResult = result;
  boss.outroTimer = result === 'WIN' ? 1.1 : 0.9;
  if (result === 'WIN') {
    S.bossKOs++; S.hitStopTimer = 0.25; S.cam.shake = 12; SFX.best(); flashBorder(PAL.goldMid, 0.45);
    PixelFX.burst(W / 2, 260, 30, [PAL.white, PAL.goldHi, PAL.flameMid, PAL.cyanMid], -2.8);
    showBanner('👑 BOSS KO!!', '시간 100% 완충 + 150G + 보스 스킬 상점!', PAL.goldMid, PAL.void, 1.3);
  } else {
    SFX.gameOver(); flashBorder(PAL.trapMid, 0.35);
    showBanner('💨 BOSS ESCAPED!', '보스 도주 · 시간 30%로 등반 재개', PAL.trapMid, PAL.white, 1.1);
  }
  updatePanel();
}

function exitBossToStairs() {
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

function renderBossArena() {
  const ox = Math.round(S.cam.punchX + (S.cam.shake > 0 ? (Math.random() - 0.5) * S.cam.shake : 0));
  const oy = Math.round(S.cam.punchY + (S.cam.shake > 0 ? (Math.random() - 0.5) * S.cam.shake : 0));

  rect(0, 0, W, H, PAL.void);
  rect(0, 445, W, H - 445, PAL.bgMid);
  rect(0, 443, W, 4, PAL.goldMid);

  const bx = W / 2 + ox + (boss.hurtShake > 0 ? (S.tickCount % 2 === 0 ? 4 : -4) : 0);
  const by = Math.round(boss.dropY) + oy;
  const wf = boss.whiteFlash > 0;

  if (boss.type === 'iron_giant') {
    const bc = wf ? PAL.white : boss.armorStage >= 2 ? PAL.trapMid : PAL.steelMid;
    rect(bx - 68, by - 76, 136, 112, PAL.void);
    rect(bx - 64, by - 72, 128, 104, bc);
    rect(bx - 32, by - 106, 64, 34, bc);
    rect(bx - 20, by - 92, 40, 8, PAL.void);
    rect(bx - 14, by - 90, 8, 4, PAL.trapMid); rect(bx + 6, by - 90, 8, 4, PAL.trapMid);
    if (boss.guardSide !== 0) {
      const gx = bx + boss.guardSide * 76;
      rect(gx - 20, by - 66, 40, 102, PAL.void);
      rect(gx - 16, by - 62, 32, 94, PAL.cyanMid);
      rect(24, 106, W - 48, 24, PAL.goldMid);
      ctx.font = "bold 12px 'Galmuri11', sans-serif"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.void;
      ctx.fillText(boss.guardSide === -1 ? '🛡️ 왼쪽 가드! ▶ 오른쪽 연타!' : '🛡️ 오른쪽 가드! ◀ 왼쪽 연타!', W / 2, 122);
    }
  } else {
    const isG = boss.phase === 'GROGGY';
    const bc = wf ? PAL.white : isG ? PAL.flameHi : PAL.limeMid;
    rect(bx - 64, by - 60, 128, 94, PAL.void);
    rect(bx - 60, by - 56, 120, 86, bc);
    rect(bx - 24, by - 84, 48, 26, PAL.goldMid);
    rect(bx - 26, by - 24, 12, 12, PAL.void); rect(bx + 14, by - 24, 12, 12, PAL.void);

    const lLift = (boss.phase === 'PARRY' && boss.telegraphTimer > 0 && boss.attackDir === -1) ? -40 : 0;
    const rLift = (boss.phase === 'PARRY' && boss.telegraphTimer > 0 && boss.attackDir === 1) ? -40 : 0;
    rect(bx - 108, by - 12 + lLift, 38, 38, lLift < 0 ? PAL.trapMid : bc);
    rect(bx + 70, by - 12 + rLift, 38, 38, rLift < 0 ? PAL.trapMid : bc);

    if (boss.phase === 'PARRY' && boss.telegraphTimer > 0) {
      const rad = Math.round(18 + (boss.telegraphTimer / boss.telegraphMax) * 32);
      ctx.strokeStyle = PAL.goldHi; ctx.lineWidth = 4;
      ctx.strokeRect(bx + boss.attackDir * 90 - rad, by - 30 - rad, rad * 2, rad * 2);
      rect(24, 106, W - 48, 24, PAL.trapMid);
      ctx.font = "bold 12px 'Galmuri11', sans-serif"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.white;
      ctx.fillText(boss.attackDir === -1 ? '! ◀ 왼쪽 패링! (← / A)' : '! ▶ 오른쪽 패링! (→ / D)', W / 2, 122);
    } else if (isG) {
      rect(24, 106, W - 48, 24, PAL.goldMid);
      ctx.font = "bold 12px 'Galmuri11', sans-serif"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.void;
      ctx.fillText(`💫 GROGGY ${boss.groggyTimer.toFixed(1)}s · 양쪽 광속 연타!`, W / 2, 122);
    }
  }

  if (boss.lightningBoltTimer > 0) rect(bx - 10, 64, 20, by - 40, PAL.cyanMid);
  drawRaymanHero(W / 2 + ox, 444 + oy);
  PixelFX.render(ox, oy);

  // Boss HUD
  rect(0, 0, W, 72, PAL.void); rect(0, 72, W, 2, PAL.trapMid);
  ctx.font = "bold 11px 'Galmuri11', monospace"; ctx.textAlign = 'left'; ctx.fillStyle = PAL.goldHi;
  ctx.fillText(`👹 ${boss.name}`, 12, 16);
  ctx.textAlign = 'right'; ctx.fillText(`HP ${Math.ceil(boss.hp)}/${boss.maxHp}`, W - 12, 16);
  rect(12, 22, W - 24, 14, PAL.bgDark);
  rect(12, 22, Math.max(0, Math.round((boss.hp / boss.maxHp) * (W - 24))), 14, PAL.trapMid);
  rect(12, 42, W - 24, 9, PAL.bgDark);
  rect(12, 42, Math.max(0, Math.round((Math.max(0, boss.timeLeft) / boss.maxTime) * (W - 24))), 9, PAL.cyanMid);
  ctx.textAlign = 'left'; ctx.fillStyle = PAL.white; ctx.fillText(`⏱ ${Math.max(0, boss.timeLeft).toFixed(1)}s`, 12, 65);
  ctx.textAlign = 'right'; ctx.fillStyle = PAL.cyanMid; ctx.fillText(`🛡️${S.shieldStacks} · HITS ${boss.hitCount}`, W - 12, 65);
  drawBannerAndBorder();
}

export { boss, exitBossToStairs, finishBossStage, handleBossInput, renderBossArena, startBossStage };
