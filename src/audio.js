// audio.js — plinkfx (CC0 프리셋 + MIT 플레이어, src/vendor/plinkfx/) 기반 SFX
// 기존 SFX/ensureAudio/toggleMute 시그니처 유지 — 호출부(game/boss/cards) 무변경.
import { play, unlockAudio, muted } from './vendor/plinkfx/core.js';
import * as P from './vendor/plinkfx/sounds.js';

let isMuted = false;

// 첫 터치/클릭에서 오디오 언락 (모바일 정책)
try {
  const unlock = () => { try { unlockAudio(); } catch (e) {} };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('touchstart', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
} catch (e) {}

function ensureAudio() {
  try { unlockAudio(); } catch (e) {}
}

// 동일 사운드 최소 쿨다운 35ms (plinkfx take 변주는 플레이어 내장)
function sfx(sound, opts = {}) {
  if (isMuted) return;
  try { play(sound, { cooldown: 0.035, ...opts }); } catch (e) {}
}
const later = (ms, fn) => { try { setTimeout(fn, ms); } catch (e) {} };

const SFX = {
  step() { sfx(P.stepStone, { volume: 0.5 }); },
  hit() { sfx(P.punch); },
  clang() { sfx(P.metalClang); },
  ko() { sfx(P.hitHeavy); later(40, () => sfx(P.coin, { volume: 0.6 })); },
  hourglass() { sfx(P.sparkle); },
  shield() { sfx(P.shieldOn); later(60, () => sfx(P.block)); },
  fever() { sfx(P.powerup); },
  feverStep() { sfx(P.stepStone, { volume: 0.55 }); },
  feverHit() { sfx(P.hit); },
  feverMistake() { sfx(P.hurt, { volume: 0.7 }); },
  best() { sfx(P.victory); },
  bossWarn() { sfx(P.warning); later(300, () => sfx(P.bossIntro, { volume: 0.8 })); },
  parry() { sfx(P.block); later(35, () => sfx(P.metalClang, { volume: 0.7 })); },
  thunder() { sfx(P.lightning); },
  lightningReady() { sfx(P.chargeUp); },
  bossStepWarn() { sfx(P.warning, { volume: 0.55 }); },
  dashEnd() { sfx(P.zap, { volume: 0.7 }); },
  shieldWarn() { sfx(P.shieldOff, { volume: 0.8 }); },
  bombThrow() { sfx(P.jump, { volume: 0.5 }); },
  bombKick() { sfx(P.punch, { volume: 0.8 }); },
  bombPerfect() { sfx(P.comboChain); },
  bombExplode() { sfx(P.explosionRetro); },
  goldBomb() { sfx(P.coin); later(40, () => sfx(P.chestOpen, { volume: 0.7 })); },
  deathBlink() { sfx(P.click, { volume: 0.6 }); },
  deathWhistle() { sfx(P.hurt); },
  deathBoing() { sfx(P.jump); },
  deathFall() { SFX.deathWhistle(); },
  deathKnockback() { sfx(P.hitHeavy, { volume: 0.8 }); },
  deathLand() { sfx(P.hitHeavy, { volume: 0.9 }); },
  crack() { sfx(P.metalClang, { volume: 0.5 }); },
  crackedCollapse() { sfx(P.explosionRetro, { volume: 0.6 }); },
  gameOver() { sfx(P.gameOver); },
  // UI/보상 (신규 호출용)
  coin() { sfx(P.coin); },
  chestOpen() { sfx(P.chestOpen); },
  cardFlip() { sfx(P.cardFlip); },
  crit() { sfx(P.crit); },
  click() { sfx(P.click); },
  pause() { sfx(P.toggleOff); },
  unpause() { sfx(P.toggleOn); },
};

function toggleMute() {
  isMuted = !isMuted;
  try { muted(isMuted); } catch (e) {}
  return isMuted;
}

export { SFX, ensureAudio, toggleMute };
