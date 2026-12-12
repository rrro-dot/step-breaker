// balance.js — 이언 슈라이더 수식(D(n), R(c)), 스킬 풀, 지오메트리·타임스텝 상수
import { S } from './game.js';

// 계단 지오메트리 · 고정 타임스텝 · 붕괴 제한 시간 · 비피버 일반 타수
const STEP_X = 36, STEP_Y = 24, STAIR_W = 44, STAIR_H = 14;
const FIXED_DT = 1 / 60;
const CRUMBLE_LIMIT = 0.8;
const NORMAL_STAIR_HIT = 1;
const LIGHTNING_COMBO_STEP = 20;

const LIGHTNING_CFG = {
  comboInterval: LIGHTNING_COMBO_STEP,
  startHitStop: 0.08,
  startFlashFrames: 1,
  boltFrames: 14,
  endHitStop: 0.05,
  endGraceInput: 0.25,
  endGraceTimer: 0.30,
};

const SHIELD_SAVE_CFG = {
  hitStop: 0.08,
  shake: 12,
  breakFxDur: 0.75,
  landingTimerGrace: 0.35,
};

// =====================================================================
// 5. BALANCE & ROGUELIKE SKILLS
// =====================================================================
const balance = { D0: 11.0, base: 1.0045, R0: 4.2, Rmax: 9.0 };

const SKILL_POOL = [
  { id: 'lightning', icon: '⚡', name: '번개 돌진', desc: (lv) => `${LIGHTNING_COMBO_STEP}콤보마다 전방 ${4 + lv * 2}칸 연쇄 돌진 + 보스전 낙뢰` },
  { id: 'shield', icon: '🛡️', name: '수호 방패', desc: () => '방패 +2스택 (실수 방어 시 10칸 황금계단화 + 보스전 반격)' },
  { id: 'shockwave', icon: '💥', name: '충격파 정화', desc: (lv) => `7걸음마다 전방 붕괴 함정 정화 + 피버 충전 ${2 + lv}배` },
  { id: 'steelBoots', icon: '👢', name: '강철 구두', desc: (lv) => `1-Hit 적 격파 즉시 등반 + 보스전 데미지 +${(lv + 1) * 50}%` },
  { id: 'vampKick', icon: '🩸', name: '흡혈 발차기', desc: (lv) => `적 격파 시 시간/피버 +${14 + lv * 6}% + 보스전 시간 연장` },
];

function getDrainPerSec() {
  const riskMult = S.forkRiskFloors > 0 ? 1.35 : 1.0;
  return balance.D0 * Math.pow(balance.base, S.floor) * riskMult;
}
function getRecoveryPerStep() {
  const speedMult = S.selectedTrait === 'speed' ? 1.2 : 1.0;
  return Math.min((balance.R0 + 0.05 * S.combo) * speedMult, balance.Rmax);
}
function getGoldMult() {
  let m = S.selectedTrait === 'midas' ? 2.0 : 1.0;
  if (S.feverTimer > 0) m *= 2.0;
  return m;
}
function getWarpSteps() { return 4 + Math.max(0, S.builds.lightning - 1) * 2; }

// 보스 순환(100F마다 철갑 거인 → 슬라임 킹 → 폭탄 군주) 및 보스 패턴 상수
// 이벤트 주기 (층) — 보스 100층마다, 일반 상점·갈림길은 보스 사이 중간에 배치
const BOSS_INTERVAL = 100;                    // 100F → 200F → 300F … (BOSS_CYCLE 순서대로)
const SHOP_FIRST = 50, SHOP_INTERVAL = 100;   // 50·150·250F 안전 지대 상점 (보스 처치 시 보스 상점은 별도)
const FORK_OFFSET = 25, FORK_INTERVAL = 50;   // 25·75·125F … 갈림길

const BOSS_CYCLE = ['iron_giant', 'slime_king', 'bomb_lord'];
function getBossTypeForFloor(floor) {
  const idx = Math.max(0, Math.floor(floor / BOSS_INTERVAL) - 1) % BOSS_CYCLE.length;
  return BOSS_CYCLE[idx];
}

const IRON_GIANT_CFG = {
  guardCooldownMin: 2.5,
  guardCooldownMax: 3.0,
  guardWarnDur: 0.4,
  guardDur: 2.2,
  stunDur: 0.25,
  weakMult: 1.2,
  altCritMult: 1.3,
};

const BOMB_LORD_CFG = {
  maxTime: 12.0,
  baseHp: 22,
  hpPerTier: 6,
  baseDmg: 2.0,
  goldChance: 0.25,
  goldDmgMult: 2.0,
  goldReward: 25,
  perfectMult: 1.4,
  perfectHitStop: 0.04,
  goodMult: 1.0,
  missStun: 0.3,
  missTimePenalty: 1.2,
  shieldAutoMult: 1.5,
  vampTimeGain: 0.35,
  lightningStreak: 3,
  feverZoneMult: 1.3,
  enrageHpRatio: 0.5,
  enrageSpeedMult: 1.25,
  doubleThrowGap: 0.28,
  bombSpeed: 190,
  reflectSpeed: 760,
  laneOffset: 68,
  spawnY: 265,
  zoneY: 408,
  faceY: 238,
  goodHalf: 28,
  perfectHalf: 11,
  throwIntervalNormal: 0.88,
  throwIntervalEnrage: 0.70,
  throwIntervalAfterDouble: 0.84,
};

export {
  BOMB_LORD_CFG,
  BOSS_CYCLE,
  CRUMBLE_LIMIT,
  FIXED_DT,
  IRON_GIANT_CFG,
  LIGHTNING_CFG,
  LIGHTNING_COMBO_STEP,
  NORMAL_STAIR_HIT,
  SHIELD_SAVE_CFG,
  SKILL_POOL,
  STEP_X,
  STEP_Y,
  balance,
  BOSS_INTERVAL,
  FORK_INTERVAL,
  FORK_OFFSET,
  SHOP_FIRST,
  SHOP_INTERVAL,
  getBossTypeForFloor,
  getDrainPerSec,
  getGoldMult,
  getRecoveryPerStep,
  getWarpSteps,
};
