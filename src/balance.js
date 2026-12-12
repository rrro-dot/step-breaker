// balance.js — 이언 슈라이더 수식(D(n), R(c)), 스킬 풀, 지오메트리·타임스텝 상수
import { S } from './game.js';

// 이벤트 주기 (층) — 보스 100층마다, 일반 상점·갈림길은 보스 사이 중간에 배치
const BOSS_INTERVAL = 100;            // 100F 철갑 거인 → 200F 슬라임 킹 → 300F 거인 …
const SHOP_FIRST = 50, SHOP_INTERVAL = 100;   // 50·150·250F 안전 지대 상점 (보스 처치 시 보스 상점은 별도)
const FORK_OFFSET = 25, FORK_INTERVAL = 50;   // 25·75·125F … 갈림길

// n번째 보스 층 기준: 홀수 번째 철갑 거인, 짝수 번째 슬라임 킹
function getBossTypeAt(bossFloor) {
  return (Math.round(bossFloor / BOSS_INTERVAL) % 2 === 0) ? 'slime_king' : 'iron_giant';
}

// 계단 지오메트리 · 고정 타임스텝 · 붕괴 제한 시간
const STEP_X = 36, STEP_Y = 24, STAIR_W = 44, STAIR_H = 14;
const FIXED_DT = 1 / 60;
const CRUMBLE_LIMIT = 0.8;

// =====================================================================
// 5. BALANCE & ROGUELIKE SKILLS
// =====================================================================
const balance = { D0: 11.0, base: 1.0045, R0: 4.2, Rmax: 9.0 };

const SKILL_POOL = [
  { id: 'lightning', icon: '⚡', name: '번개 돌진', desc: (lv) => `10콤보마다 전방 ${4 + lv * 2}칸 연쇄 돌진 + 보스전 10타 낙뢰` },
  { id: 'shield', icon: '🛡️', name: '수호 방패', desc: () => '방패 +2스택 (실수 방어 시 10칸 황금계단화 + 보스전 반격)' },
  { id: 'shockwave', icon: '💥', name: '충격파 정화', desc: (lv) => `7걸음마다 전방 붕괴 함정 정화 + 피버 충전 ${2 + lv}배` },
  { id: 'steelBoots', icon: '👢', name: '강철 구두', desc: (lv) => `1-Hit 적 1타 원킬 돌파 + 보스전 데미지 +${(lv + 1) * 50}%` },
  { id: 'bowlingKick', icon: '🎳', name: '볼링 킥', desc: (lv) => `날아간 적이 전방 ${3 + lv * 2}칸 안의 적과 붕괴 함정 연쇄 격파` },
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

export { BOSS_INTERVAL, FORK_INTERVAL, FORK_OFFSET, SHOP_FIRST, SHOP_INTERVAL, getBossTypeAt, CRUMBLE_LIMIT, FIXED_DT, SKILL_POOL, STEP_X, STEP_Y, balance, getDrainPerSec, getGoldMult, getRecoveryPerStep, getWarpSteps };
