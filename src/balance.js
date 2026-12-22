// balance.js — 이언 슈라이더 수식(D(n), R(c)), 스킬 풀, 지오메트리·타임스텝 상수
import { S } from './game.js';

// 계단 지오메트리 · 고정 타임스텝 · 붕괴 제한 시간 · 비피버 일반 타수
const STEP_X = 46, STEP_Y = 28, STAIR_W = 52, STAIR_H = 16;
// 졸개 적(일반 몬스터) 렌더 배율: enemies 시트 80px(res 2 → 논리 40) × 1.5 = 논리 60px (도사 62px와 같은 체급)
const MINION_SCALE = 1.5;
/** 졸개 기준(1배) 높이 오프셋 → 1.5배 몸통 기준 정수 오프셋 (피격 이펙트·배지·화살표 위치 동기화) */
function minionY(baseOff) { return Math.round(baseOff * MINION_SCALE); }
const FIXED_DT = 1 / 60;
const CRUMBLE_LIMIT = 0.8;
const CRACKED_STAIR_MIN_FLOOR = 100;
const ENEMY_1HIT_MIN_FLOOR = 150; // 1타 적(슬라임) 출연 시작 (이전은 보물상자만)
const ENEMY_2HIT_MIN_FLOOR = 250; // 2타 적(도깨비) 출연 시작
const CRACKED_STAIR_CHANCE = 0.16;
const CRACKED_STAIR_DURATION = 0.55;
const FEVER_DURATION = 4.5;
const FEVER_MISTAKE_PENALTY = 0.28;
const FEVER_STAGGER_DURATION = 0.10;
const DYING_CFG = { duration: 1.85, skipAfter: 0.60, hitStop: 0.07, flashFrames: 2, hangTime: 0.35 };
const NORMAL_STAIR_HIT = 1;

const LIGHTNING_CFG = {
  chargePerStep: 5,
  chargePerKill: 12,
  chargePerHeavyKill: 20,
  chargeMax: 100,
  chordWindowMs: 80,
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

// 계단 & 적 배치 리듬 변주 패턴 청크 설정 (층수가 오를수록 등장 비율 및 고난도 가중치 상승)
const PATTERN_CHUNK_CFG = {
  startFloor: 13,
  minCooldown: 2,
  maxCooldown: 4,
  baseChance: 0.36,
  chancePerFloor: 0.0045,
  maxChance: 0.82,
  highFloorHeavyThreshold: 30,
  chunks: {
    straight: { minLen: 4, maxLen: 6, baseWeight: 32, highWeight: 20 },
    zigzag:   { minLen: 5, maxLen: 7, baseWeight: 28, highWeight: 26 },
    double:   { minLen: 6, maxLen: 8, baseWeight: 22, highWeight: 28 },
    rush:     { minLen: 3, maxLen: 5, baseWeight: 18, highWeight: 28 },
  },
};

function getPatternChunkChance(floor) {
  if (floor < PATTERN_CHUNK_CFG.startFloor) return 0;
  return Math.min(
    PATTERN_CHUNK_CFG.maxChance,
    PATTERN_CHUNK_CFG.baseChance + (floor - PATTERN_CHUNK_CFG.startFloor) * PATTERN_CHUNK_CFG.chancePerFloor
  );
}

function pickPatternChunk(floor) {
  const t = Math.min(1, Math.max(0, (floor - 15) / 105));
  const entries = Object.entries(PATTERN_CHUNK_CFG.chunks).map(([kind, cfg]) => ({
    kind,
    cfg,
    weight: cfg.baseWeight + (cfg.highWeight - cfg.baseWeight) * t,
  }));
  const total = entries.reduce((sum, e) => sum + e.weight, 0);
  let r = Math.random() * total;
  let picked = entries[0];
  for (const e of entries) {
    r -= e.weight;
    if (r <= 0) { picked = e; break; }
  }
  const len = picked.cfg.minLen + Math.floor(Math.random() * (picked.cfg.maxLen - picked.cfg.minLen + 1));
  return { kind: picked.kind, len };
}

// =====================================================================
// 5. BALANCE & ROGUELIKE SKILLS
// =====================================================================
// 소모 = D0 × base^층 (0~softFloor층) → 이후 증가율을 lateBase로 낮춤 (완전 상한이면 초당 7.3계단 이상은 끝없이 버텨서 기록 경쟁이 깨짐)
// 기준 예상 도달층(회복 아이템 제외): 초당 7계단 ≈620F · 8 ≈880F · 9 ≈1110F · 10 ≈1320F
const balance = { D0: 18.0, base: 1.0026, R0: 4.2, Rmax: 9.0, softFloor: 500, lateBase: 1.0005 };

const SKILL_POOL = [
  { id: 'lightning', icon: '⚡', name: '번개 돌진', desc: (lv) => `게이지 100% 수동 발동 거리 ${4 + (lv + 1) * 2}칸 + 충전 가속 + 보스전 낙뢰` },
  { id: 'shield', icon: '🛡️', name: '수호 방패', desc: () => '방패 +2스택 (실수 방어 시 10칸 황금계단화 + 보스전 반격)' },
  { id: 'shockwave', icon: '💥', name: '충격파 정화', desc: (lv) => `7걸음마다 전방 붕괴 함정 정화 + 피버 충전 ${2 + lv}배` },
  { id: 'steelBoots', icon: '👢', name: '강철 구두', desc: (lv) => `1-Hit 적 격파 즉시 등반 + 보스전 데미지 +${(lv + 1) * 50}%` },
  { id: 'vampKick', icon: '🩸', name: '흡혈 발차기', desc: (lv) => `적 격파 시 시간/피버 +${14 + lv * 6}% + 보스전 시간 연장` },
];

function getDrainPerSec() {
  const riskMult = S.forkRiskFloors > 0 ? 1.35 : 1.0;
  const f = S.floor, sf = balance.softFloor;
  const curve = f <= sf
    ? Math.pow(balance.base, f)
    : Math.pow(balance.base, sf) * Math.pow(balance.lateBase, f - sf);
  return balance.D0 * curve * riskMult;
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
function getWarpSteps() { return 4 + S.builds.lightning * 2; }

// 보스 순환(BOSS_INTERVAL마다 금두꺼비 → 도깨비 대왕 → 산군 호랑이 → 이무기) 및 보스 진입 예고 상수
// 이벤트 주기 (층) — 보스 100층마다 (상점은 보스 처치 시에만), 갈림길은 보스 사이 중간에 배치
const BOSS_INTERVAL = 100;                    // 100F → 200F → 300F → 400F … (BOSS_CYCLE 순서대로)
const BOSS_APPROACH_STEPS = 5;                // 보스 층 5계단 전부터 특수 계단 + 카운트다운
const BOSS_CUTIN_DUR = 0.6;                   // 보스 층 도달 시 WARNING!! + 보스 이름 컷인 지속 시간(초)
// 일반(안전 지대) 상점 비활성: 상점은 보스 처치 보상으로만 열림 (boss.js isBossShop). 다시 켜려면 SHOP_FIRST를 숫자로
const SHOP_FIRST = Infinity, SHOP_INTERVAL = 200;
const FORK_OFFSET = 50, FORK_INTERVAL = 100;  // 50·150·250F … 갈림길 (보스 사이 중간)

// 100F 첫 보스 금두꺼비(입문) → 도깨비 → 호랑이 → 이무기, 4종 순환
const BOSS_CYCLE = ['gold_toad', 'iron_giant', 'slime_king', 'bomb_lord'];
function getBossTypeForFloor(floor) {
  const idx = Math.max(0, Math.floor(floor / BOSS_INTERVAL) - 1) % BOSS_CYCLE.length;
  return BOSS_CYCLE[idx];
}

// 보스 바퀴 수 (0 = 1바퀴 100·200·300·400F, 1 = 2바퀴 500·600·700·800F …)
function getBossLoopForFloor(floor) {
  const tierIdx = Math.max(0, Math.floor(floor / BOSS_INTERVAL) - 1);
  return Math.floor(tierIdx / BOSS_CYCLE.length);
}

function isBossApproachFloor(idx) {
  if (idx <= 0) return false;
  const rem = idx % BOSS_INTERVAL;
  return rem === 0 || rem > BOSS_INTERVAL - BOSS_APPROACH_STEPS;
}

// 금두꺼비 (gold_toad): 100F 입문 보스 — 좌우 번갈아 치기(1.3x) + 항아리 방어 예고 보고 손 멈추기
const GOLD_TOAD_CFG = {
  baseHp: 26,
  hpPerLoop: 22,          // 2바퀴(500F+) 체력 가산
  firstJarDelay: 1.0,     // 개전 후 첫 항아리 예고까지 (입문: 방어 기믹을 반드시 한 번은 보게)
  maxTime: 12.0,
  jarCooldownMin: 2.2,
  jarCooldownMax: 3.0,
  jarWarnDur: 0.55,       // 볼 부풀리며 항아리 치켜듦 (예고)
  jarGuardDur: 1.3,       // 항아리 방어 (타격 시 막힘 + 경직)
  blockStun: 0.3,
  altMult: 1.3,           // 좌우 번갈아 치기 보너스 (리듬 학습)
  shieldCounter: 3.0,     // 수호 방패로 항아리 깨기 반격 피해
  // 2바퀴(500F+) 강화: 방어 주기 단축 + 항아리를 내렸다가 기습 재방어
  loop2CooldownMin: 1.4,
  loop2CooldownMax: 1.9,
  loop2WarnDur: 0.42,
  loop2GuardDur: 1.5,
  loop2ReraiseChance: 0.5,
  loop2ReraiseGap: 0.4,   // 항아리를 내린 뒤 다시 들기까지 틈
  loop2ReraiseWarn: 0.26,
};

const IRON_GIANT_CFG = {
  guardCooldownMin: 2.5,
  guardCooldownMax: 3.0,
  guardWarnDur: 0.4,
  guardDur: 2.2,
  stunDur: 0.25,
  weakMult: 1.2,
  altCritMult: 1.3,
  // 2바퀴(600F+) 강화: 불방망이 전환 간격 단축 + 주기적 빠른 방향 전환
  loop2CooldownMin: 1.35,
  loop2CooldownMax: 1.75,
  loop2WarnDur: 0.34,
  loop2FlipChance: 0.60,
  loop2FlipAtRatio: 0.52,
  loop2FlipWarnDur: 0.24,
};

const SANGUN_CFG = {
  telegraphDur: 0.85,
  pauseDur: 0.45,
  groggyDur: 3.2,
  // 2바퀴(700F+) 강화: 패링 타이밍 템포 변주 (빠른 연타 / 엇박 1회 혼합)
  loop2NormalPause: 0.42,
  loop2NormalTelegraph: 0.78,
  loop2FastPause: 0.22,
  loop2FastTelegraph: 0.62,
  loop2DelayPause: 0.72,
  loop2DelayTelegraph: 0.96,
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
  // 2바퀴(800F+) 강화: 개전 즉시 분노 + 낙하 속도·투척 빈도 상승
  loop2SpeedMult: 1.38,
  loop2ThrowInterval: 0.58,
  loop2ThrowIntervalAfterDouble: 0.70,
  loop2DoubleThrowGap: 0.24,
};

// B-R-E-A-K 알파벳 수집 루프 상수 (일반 등반 구간 전용, 보스 경고·보스전 제외)

// 모바일 미세 햅틱 진동 설정 (ms)
const HAPTIC_CFG = {
  storageKey: 'step_breaker_v91_vib',
  light: 12,
  heavy: 25,
  impact: [35, 30, 50],
};

// PC(점프킹 스타일 480×360 4:3) + 모바일(바형 스마트폰 360×Adaptive H) 자동 전환 뷰포트 설정
const HOP_CFG = {
  durationMs: 65,   // 호핑 시각 보간 시간 (로직은 즉시 확정, 연타 시 즉시 캔슬)
  arcH: 8,          // 포물선 정점 높이 px
  poseUntil: 0.85,  // 이 진행률까지 hero_jump 포즈
};

const VIEWPORT_CFG = {
  pcWidth: 480,
  pcHeight: 360,
  pcMinWidth: 720,         // 가로형(landscape) PC 전환 기준 폭
  pcZoom: 1.5,             // PC 카메라 줌 (RES 2 × 1.5 = 정확히 3배 정수 캔버스 픽셀)
  mobileZoom: 1.5,         // 모바일 카메라 줌 (캐릭터·계단·적 비중 대폭 상향 + 3배 정수 캔버스 픽셀)
  heroScale: 1,            // 도사 표시 배율 1:1 (시트 96px res2 = 논리 48px, 비정수 배율 뭉개짐 방지)
  worldLightScale: 1.25,   // 확대된 계단 간격·발판 폭에 맞춘 월드 광원 반경 배율
  pcPlayerAnchorY: 0.77,   // PC: 화면 상단 77% 지점 고정 → 1.5배 줌 기준 위쪽 ~7칸·보스 입구 시야 확보
  pcStepY: 24,             // PC 360px 높이 맞춤 계단 수직 간격 (STAIR_H 16 대비 8px 쾌적한 간격)
  logicalWidth: 360,       // 모바일 고정 가로
  minHeight: 640,          // 모바일 16:9 하한
  maxHeight: 820,          // 모바일 20.5:9 상한
  defaultHeight: 780,      // 모바일 19.5:9 대표 기준 (360×780)
  playerBottomRatio: 0.27, // 모바일: Flex 하단 버튼 분리 기준 캔버스 하단 27% 지점 고정 (1.5배 줌 기준 10칸+ 시야)
  mobileStepY: 28,         // 모바일 계단 수직 간격 (STAIR_H 16 대비 12px 쾌적한 간격)
};

export {
  MINION_SCALE,
  minionY,
  BOMB_LORD_CFG,
  GOLD_TOAD_CFG,
  BOSS_APPROACH_STEPS,
  BOSS_CUTIN_DUR,
  BOSS_CYCLE,
  BOSS_INTERVAL,
  CRACKED_STAIR_CHANCE,
  CRACKED_STAIR_DURATION,
  CRACKED_STAIR_MIN_FLOOR,
  ENEMY_1HIT_MIN_FLOOR,
  ENEMY_2HIT_MIN_FLOOR,
  CRUMBLE_LIMIT,
  DYING_CFG,
  FEVER_DURATION,
  FEVER_MISTAKE_PENALTY,
  FEVER_STAGGER_DURATION,
  FIXED_DT,
  FORK_INTERVAL,
  FORK_OFFSET,
  HAPTIC_CFG,
  IRON_GIANT_CFG,
  LIGHTNING_CFG,
  NORMAL_STAIR_HIT,
  PATTERN_CHUNK_CFG,
  SANGUN_CFG,
  SHIELD_SAVE_CFG,
  SHOP_FIRST,
  SHOP_INTERVAL,
  SKILL_POOL,
  STAIR_H,
  STAIR_W,
  STEP_X,
  STEP_Y,
  HOP_CFG,
  VIEWPORT_CFG,
  balance,
  getBossLoopForFloor,
  getBossTypeForFloor,
  getDrainPerSec,
  getGoldMult,
  getPatternChunkChance,
  getRecoveryPerStep,
  getWarpSteps,
  isBossApproachFloor,
  pickPatternChunk,
};
