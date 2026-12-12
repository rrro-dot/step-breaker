// audio.js — Web Audio API 8비트 신디사이저 (모든 호출 try/catch 보호)

// =====================================================================
// 3. SAFE WEB AUDIO SYNTHESIZER (ALL CALLS IN TRY/CATCH)
// =====================================================================
let audioCtx = null;
let isMuted = false;
const PENTA = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];

function ensureAudio() {
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  } catch (e) {}
}

function tone(freq, type, dur, vol, slideTo) {
  if (isMuted || !audioCtx) return;
  try {
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    const now = audioCtx.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + dur);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + dur);
  } catch (e) {}
}

const SFX = {
  step(c) { const f = PENTA[Math.max(0, c - 1) % PENTA.length]; tone(f, 'square', 0.05, 0.055, f * 1.04); },
  hit() { tone(180, 'sawtooth', 0.09, 0.12, 60); tone(460, 'square', 0.04, 0.07, 130); },
  clang() { tone(1200, 'square', 0.11, 0.10, 720); tone(1800, 'triangle', 0.13, 0.09, 1200); },
  ko() { tone(135, 'triangle', 0.15, 0.16, 42); setTimeout(() => tone(720, 'square', 0.07, 0.08, 1140), 40); },
  hourglass() { tone(1046, 'triangle', 0.08, 0.08, 1318); setTimeout(() => tone(1568, 'triangle', 0.1, 0.08, 2093), 50); },
  shield() { tone(980, 'square', 0.09, 0.10, 420); tone(1480, 'triangle', 0.13, 0.08, 880); },
  fever() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 'square', 0.07, 0.08), i * 40)); },
  best() { [523, 659, 784, 1046, 1318].forEach((f, i) => setTimeout(() => tone(f, 'square', 0.10, 0.08), i * 50)); },
  bossWarn() { [220, 165, 220, 165].forEach((f, i) => setTimeout(() => tone(f, 'sawtooth', 0.11, 0.10, f * 0.85), i * 140)); },
  parry() { tone(784, 'square', 0.08, 0.11, 1568); setTimeout(() => tone(1174, 'triangle', 0.10, 0.09, 1760), 35); },
  thunder() { tone(1500, 'sawtooth', 0.13, 0.11, 220); tone(110, 'triangle', 0.18, 0.14, 42); },
  shieldWarn() { tone(920, 'square', 0.06, 0.07, 1380); setTimeout(() => tone(1380, 'square', 0.06, 0.07, 1100), 90); },
  bombThrow() { tone(360, 'triangle', 0.08, 0.07, 210); },
  bombKick() { tone(260, 'square', 0.07, 0.11, 520); tone(140, 'triangle', 0.08, 0.10, 70); },
  bombPerfect() { tone(587, 'square', 0.07, 0.11, 1174); setTimeout(() => tone(1174, 'triangle', 0.09, 0.10, 1760), 30); },
  bombExplode() { tone(130, 'sawtooth', 0.16, 0.14, 42); tone(90, 'square', 0.14, 0.10, 40); },
  goldBomb() { tone(1046, 'square', 0.06, 0.08, 1568); setTimeout(() => tone(1568, 'triangle', 0.08, 0.08, 2093), 40); },
  gameOver() { tone(240, 'sawtooth', 0.14, 0.09, 130); setTimeout(() => tone(130, 'sawtooth', 0.22, 0.09, 55), 120); },
};

// 음소거 토글 (모듈 밖에서는 isMuted를 직접 대입할 수 없으므로 함수로 제공)
function toggleMute() {
  isMuted = !isMuted;
  return isMuted;
}

export { SFX, ensureAudio, toggleMute };
