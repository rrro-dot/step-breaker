// cards.js — 50·150·250F 갈림길 & 보스 상점 단청 선택 카드 UI
// 적금 학 카드(뒷면/희귀·특수 프레임) + 적한지 뇌문 매화 카드(앞면/기본 프레임)
// 32색 단청 PAL 전용 · 완전 불투명 단색 렌더 · save/translate/scale/restore만 사용
import { H, PAL, VIEW, W, ctx, rect } from './palette.js';
import { S } from './game.js';

// =====================================================================
// 1. TEXT WRAPPING & PIXEL ICON HELPERS (32-COLOR PAL · 다젤DS15 + SBEmoji12 자체 호스팅 폰트)
// =====================================================================
function setFont(size, weight = 'bold') { // eslint-disable-line no-unused-vars
  // 다젤DS15는 단일 굵기 픽셀 폰트라 weight는 쓰지 않음 (가짜 굵게 방지)
  ctx.font = `${size}px 'SBEmoji12', 'DazelDS15', monospace`;
}

function wrapKoreanText(text, maxW, fontSize) {
  setFont(fontSize, 'bold');
  const measure = (s) => (typeof ctx.measureText === 'function' ? ctx.measureText(s).width : s.length * fontSize);
  const words = String(text || '').split(' ');
  const lines = [];
  let cur = '';
  for (const word of words) {
    const cand = cur ? `${cur} ${word}` : word;
    if (measure(cand) <= maxW) {
      cur = cand;
    } else {
      if (cur) lines.push(cur);
      // 단일 어절이 폭을 넘으면 글자 단위로 줄바꿈
      if (measure(word) > maxW) {
        let part = '';
        for (const ch of word) {
          if (measure(part + ch) <= maxW) part += ch;
          else { if (part) lines.push(part); part = ch; }
        }
        cur = part;
      } else {
        cur = word;
      }
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawCardIcon(iconId, cx, cy) {
  const x = Math.round(cx);
  const y = Math.round(cy);
  if (iconId === 'lightning') {
    // 벼락황·하늘빛 픽셀 번개 문양
    rect(x - 2, y - 14, 10, 6, PAL.ink);
    rect(x - 8, y - 8, 16, 8, PAL.ink);
    rect(x - 4, y, 12, 8, PAL.ink);
    rect(x - 6, y + 6, 8, 8, PAL.ink);
    rect(x, y - 12, 6, 6, PAL.goldBright);
    rect(x - 6, y - 6, 12, 5, PAL.goldMid);
    rect(x - 2, y - 1, 8, 5, PAL.blueBright);
    rect(x - 4, y + 4, 5, 8, PAL.flash);
    rect(x - 1, y - 8, 3, 4, PAL.flash);
    return;
  }
  if (iconId === 'shield') {
    // 청화·금황 수호 방패 문양
    rect(x - 12, y - 12, 24, 16, PAL.ink);
    rect(x - 9, y + 4, 18, 6, PAL.ink);
    rect(x - 5, y + 10, 10, 4, PAL.ink);
    rect(x - 10, y - 10, 20, 14, PAL.goldMid);
    rect(x - 7, y + 4, 14, 5, PAL.goldDark);
    rect(x - 3, y + 9, 6, 3, PAL.goldDark);
    rect(x - 8, y - 8, 16, 10, PAL.blueMid);
    rect(x - 5, y + 2, 10, 5, PAL.blueDark);
    rect(x - 6, y - 6, 6, 4, PAL.blueBright);
    rect(x - 2, y - 4, 4, 8, PAL.goldBright);
    rect(x - 5, y - 2, 10, 3, PAL.goldBright);
    return;
  }
  if (iconId === 'shockwave') {
    // 연지·금황 충격파 정화 문양
    rect(x - 13, y - 13, 26, 26, PAL.ink);
    rect(x - 11, y - 11, 22, 22, PAL.redDark);
    rect(x - 9, y - 9, 18, 18, PAL.redBright);
    rect(x - 6, y - 6, 12, 12, PAL.goldMid);
    rect(x - 3, y - 3, 6, 6, PAL.flash);
    rect(x - 15, y - 2, 30, 4, PAL.goldBright);
    rect(x - 2, y - 15, 4, 30, PAL.goldBright);
    return;
  }
  if (iconId === 'steelBoots') {
    // 백회·하늘청 강철 구두 문양
    rect(x - 10, y - 12, 14, 16, PAL.ink);
    rect(x - 10, y + 2, 24, 10, PAL.ink);
    rect(x - 8, y - 10, 10, 13, PAL.stoneMid);
    rect(x - 8, y + 3, 20, 7, PAL.stoneLight);
    rect(x - 6, y - 8, 4, 10, PAL.flash);
    rect(x + 2, y + 4, 8, 3, PAL.blueBright);
    rect(x - 8, y + 9, 20, 2, PAL.goldMid);
    return;
  }
  if (iconId === 'vampKick') {
    // 주홍·진달래 흡혈 발차기 문양
    rect(x - 4, y - 14, 8, 6, PAL.ink);
    rect(x - 9, y - 8, 18, 10, PAL.ink);
    rect(x - 11, y + 2, 22, 9, PAL.ink);
    rect(x - 7, y + 11, 14, 4, PAL.ink);
    rect(x - 2, y - 12, 4, 5, PAL.redBright);
    rect(x - 7, y - 6, 14, 8, PAL.redMid);
    rect(x - 9, y + 2, 18, 8, PAL.redMid);
    rect(x - 5, y + 10, 10, 3, PAL.redDark);
    rect(x - 5, y - 3, 4, 5, PAL.pink);
    rect(x - 4, y - 2, 2, 2, PAL.flash);
    return;
  }
  if (iconId === 'safe') {
    // 비취·석록 안전 부적(모래시계+녹옥) 문양
    rect(x - 11, y - 13, 22, 26, PAL.ink);
    rect(x - 9, y - 11, 18, 4, PAL.goldMid);
    rect(x - 9, y + 7, 18, 4, PAL.goldMid);
    rect(x - 7, y - 7, 14, 5, PAL.greenBright);
    rect(x - 3, y - 2, 6, 4, PAL.flash);
    rect(x - 7, y + 2, 14, 5, PAL.greenLight);
    rect(x - 5, y + 4, 10, 3, PAL.greenMid);
    return;
  }
  // 'risk' — 황금 엽전 & 불꽃 문양
  rect(x - 12, y - 12, 24, 24, PAL.ink);
  rect(x - 10, y - 10, 20, 20, PAL.goldMid);
  rect(x - 8, y - 8, 16, 16, PAL.goldBright);
  rect(x - 6, y - 6, 12, 12, PAL.goldMid);
  rect(x - 3, y - 3, 6, 6, PAL.ink);
  rect(x - 10, y - 14, 4, 4, PAL.redBright);
  rect(x + 6, y - 14, 4, 4, PAL.redBright);
  rect(x - 2, y - 16, 4, 5, PAL.goldBright);
}

// =====================================================================
// 2. DANCHEONG PIXEL MOTIFS: 적금 학(30574) & 적한지 뇌문 매화(30575)
// =====================================================================
function drawCraneEmblem(cx, cy, fullBack = false) {
  const x = Math.round(cx);
  const y = Math.round(cy);
  const wingHi = fullBack ? PAL.goldBright : PAL.goldDark;
  const wingMid = fullBack ? PAL.goldMid : PAL.redMid;
  const wingShade = fullBack ? PAL.goldDark : PAL.redDark;
  const bodyCol = fullBack ? PAL.hanji : PAL.goldDark;

  // 뒷면 원형 금박 후광 링
  if (fullBack) {
    rect(x - 26, y - 28, 52, 2, PAL.goldMid);
    rect(x - 26, y + 26, 52, 2, PAL.goldMid);
    rect(x - 28, y - 24, 2, 48, PAL.goldMid);
    rect(x + 26, y - 24, 2, 48, PAL.goldMid);
    rect(x - 22, y - 24, 44, 48, PAL.redMid);
    rect(x - 20, y - 22, 40, 44, PAL.redDark);
  }

  // 펼친 양 날개 (계단형 단청 픽셀 깃털)
  rect(x - 30, y - 12, 20, 5, wingHi);
  rect(x - 26, y - 7, 18, 4, wingMid);
  rect(x - 22, y - 3, 14, 3, wingShade);
  rect(x + 10, y - 12, 20, 5, wingHi);
  rect(x + 8, y - 7, 18, 4, wingMid);
  rect(x + 8, y - 3, 14, 3, wingShade);

  // 날개 끝 깃털 포인트
  rect(x - 34, y - 15, 6, 3, wingHi);
  rect(x + 28, y - 15, 6, 3, wingHi);

  // 학 몸통 & S자 목·부리·붉은 정수리(단정)
  rect(x - 6, y - 6, 12, 12, bodyCol);
  rect(x - 4, y - 14, 5, 10, bodyCol);
  rect(x - 5, y - 19, 7, 5, bodyCol);
  rect(x - 4, y - 21, 4, 2, fullBack ? PAL.redBright : PAL.goldMid);
  rect(x + 2, y - 18, 6, 2, PAL.goldMid); // 금부리

  // 꼬리 깃털
  rect(x - 7, y + 6, 14, 4, wingMid);
  rect(x - 4, y + 10, 8, 4, wingHi);
  rect(x - 2, y + 14, 4, 4, wingShade);

  // 하단 십장생 금구름(운문)
  if (fullBack) {
    rect(x - 28, y + 20, 16, 4, PAL.goldDark);
    rect(x - 24, y + 17, 10, 3, PAL.goldMid);
    rect(x + 12, y + 20, 16, 4, PAL.goldDark);
    rect(x + 14, y + 17, 10, 3, PAL.goldMid);
    rect(x - 10, y + 23, 20, 3, PAL.goldMid);
  }
}

function drawKeyFretBorder(x, y, w, h) {
  // 적한지 뇌문(雷紋) 픽셀 테두리: 한지 바탕 위에 석간주·주홍 계단식 뇌문 패턴
  const step = 12;
  for (let px = x + 6; px <= x + w - 16; px += step) {
    // 상단 뇌문
    rect(px, y + 4, 8, 2, PAL.redDark);
    rect(px + 6, y + 6, 2, 3, PAL.redDark);
    rect(px + 3, y + 7, 4, 2, PAL.redMid);
    // 하단 뇌문
    rect(px, y + h - 6, 8, 2, PAL.redDark);
    rect(px + 6, y + h - 9, 2, 3, PAL.redDark);
    rect(px + 3, y + h - 9, 4, 2, PAL.redMid);
  }
  for (let py = y + 14; py <= y + h - 22; py += step) {
    // 좌측 뇌문
    rect(x + 4, py, 2, 8, PAL.redDark);
    rect(x + 6, py + 6, 3, 2, PAL.redDark);
    rect(x + 7, py + 3, 2, 4, PAL.redMid);
    // 우측 뇌문
    rect(x + w - 6, py, 2, 8, PAL.redDark);
    rect(x + w - 9, py + 6, 3, 2, PAL.redDark);
    rect(x + w - 9, py + 3, 2, 4, PAL.redMid);
  }
}

function drawPlumBlossom(bx, by) {
  // 5잎 매화 픽셀 꽃잎 (연지·진달래·순백·금황 꽃술)
  const x = Math.round(bx);
  const y = Math.round(by);
  rect(x - 3, y - 5, 6, 3, PAL.pink);
  rect(x - 5, y - 2, 10, 4, PAL.redBright);
  rect(x - 3, y + 2, 6, 3, PAL.pink);
  rect(x - 2, y - 2, 4, 4, PAL.flash);
  rect(x - 1, y - 1, 2, 2, PAL.goldMid);
}

function drawPlumBranches(x, y, w, h) {
  // 좌측 중상단·우측 중하단 여백에 배치된 매화 가지 (중앙 아이콘·텍스트와 겹치지 않음)
  const ly = y + Math.round(h * 0.36);
  rect(x + 10, ly, 12, 2, PAL.woodDark);
  rect(x + 18, ly - 4, 6, 2, PAL.woodMid);
  rect(x + 14, ly + 2, 4, 3, PAL.woodDark);
  drawPlumBlossom(x + 16, ly - 5);
  drawPlumBlossom(x + 25, ly + 1);

  const ry = y + Math.round(h * 0.42);
  rect(x + w - 22, ry, 12, 2, PAL.woodDark);
  rect(x + w - 24, ry - 4, 6, 2, PAL.woodMid);
  drawPlumBlossom(x + w - 17, ry - 5);
  drawPlumBlossom(x + w - 25, ry + 2);
}

// =====================================================================
// 3. CARD BACK (적금 학) & CARD FRONTS (적금 학 특수 · 적한지 뇌문 매화)
// =====================================================================
function drawCraneBackFace(x, y, w, h, focused) {
  // 적금 학 카드 뒷면 (30574.png 톤)
  rect(x + 3, y + 4, w, h, PAL.ink);
  rect(x - 2, y - 2, w + 4, h + 4, focused ? PAL.goldBright : PAL.ink);
  rect(x, y, w, h, PAL.goldMid);
  rect(x + 2, y + 2, w - 4, h - 4, PAL.redDark);
  rect(x + 5, y + 5, w - 10, h - 10, PAL.goldDark);
  rect(x + 6, y + 6, w - 12, h - 12, PAL.redDark);

  // 모서리 금박 여의두 장식
  const cs = 10;
  rect(x + 4, y + 4, cs, 2, PAL.goldBright);
  rect(x + 4, y + 4, 2, cs, PAL.goldBright);
  rect(x + w - 4 - cs, y + 4, cs, 2, PAL.goldBright);
  rect(x + w - 6, y + 4, 2, cs, PAL.goldBright);
  rect(x + 4, y + h - 6, cs, 2, PAL.goldBright);
  rect(x + 4, y + h - 4 - cs, 2, cs, PAL.goldBright);
  rect(x + w - 4 - cs, y + h - 6, cs, 2, PAL.goldBright);
  rect(x + w - 6, y + h - 4 - cs, 2, cs, PAL.goldBright);

  // 상/하단 금선 장식
  rect(x + 14, y + 12, w - 28, 2, PAL.goldMid);
  rect(x + 14, y + h - 14, w - 28, 2, PAL.goldMid);

  // 중앙 금빛 학 문양
  drawCraneEmblem(x + w / 2, y + h / 2, true);
}

function drawCardFrontFace(card, x, y, w, h, focused, picked) {
  const isCrane = card.frame === 'crane'; // 적금 학(특수/희귀) vs 적한지 뇌문 매화(일반/기본)
  const pulse = (S.tickCount >> 3) & 1;

  // 1) 외곽 그림자 + 선택/확정 테두리
  rect(x + 3, y + 4, w, h, PAL.ink);
  const outerCol = picked
    ? (pulse ? PAL.flash : PAL.goldBright)
    : focused
      ? (pulse ? PAL.goldBright : PAL.goldMid)
      : PAL.ink;
  rect(x - 2, y - 2, w + 4, h + 4, outerCol);

  // 2) 프레임 본체 & 전통 문양
  if (isCrane) {
    // 적금 학 특수 카드 프레임 (30574.png 톤)
    rect(x, y, w, h, PAL.goldMid);
    rect(x + 2, y + 2, w - 4, h - 4, PAL.redDark);
    rect(x + 5, y + 5, w - 10, h - 10, PAL.goldDark);
    rect(x + 6, y + 6, w - 12, h - 12, PAL.redDark);
    // 금박 모서리 브래킷
    rect(x + 3, y + 3, 10, 2, PAL.goldBright);
    rect(x + 3, y + 3, 2, 10, PAL.goldBright);
    rect(x + w - 13, y + 3, 10, 2, PAL.goldBright);
    rect(x + w - 5, y + 3, 2, 10, PAL.goldBright);
    rect(x + 3, y + h - 5, 10, 2, PAL.goldBright);
    rect(x + 3, y + h - 13, 2, 10, PAL.goldBright);
    rect(x + w - 13, y + h - 5, 10, 2, PAL.goldBright);
    rect(x + w - 5, y + h - 13, 2, 10, PAL.goldBright);
    // 은은한 저대비 학 문양 (중앙 메달 뒤)
    drawCraneEmblem(x + w / 2, y + Math.round(h * 0.39), false);
  } else {
    // 적한지 뇌문 매화 기본 카드 프레임 (30575.png 톤)
    rect(x, y, w, h, PAL.redMid);
    rect(x + 3, y + 3, w - 6, h - 6, PAL.hanji);
    rect(x + 10, y + 10, w - 20, h - 20, PAL.flash);
    rect(x + 11, y + 11, w - 22, h - 22, PAL.hanji);
    drawKeyFretBorder(x, y, w, h);
    drawPlumBranches(x, y, w, h);
  }

  // 3) 상단 명칭 & 등급 헤더 플레이트 (문양 위 고대비 단색 받침)
  const pad = isCrane ? 10 : 12;
  const innerW = w - pad * 2;
  const headY = y + pad;
  const headH = h >= 250 ? 40 : 36;
  rect(x + pad - 1, headY - 1, innerW + 2, headH + 2, PAL.ink);
  rect(x + pad, headY, innerW, headH, isCrane ? PAL.night : PAL.redDark);
  rect(x + pad, headY, innerW, 2, isCrane ? PAL.goldBright : PAL.goldMid);

  // 키 배지([1]/[2]/[3] 또는 ◀/▶) + 등급 태그
  const keyText = card.keyHint;
  const gradeText = card.grade;
  setFont(8, 'bold');
  ctx.textAlign = 'left';
  ctx.fillStyle = isCrane ? PAL.goldBright : PAL.goldMid;
  ctx.fillText(keyText, x + pad + 4, headY + 11);

  ctx.textAlign = 'right';
  const gradeCol = card.gradeTone === 'rare'
    ? PAL.goldBright
    : card.gradeTone === 'safe'
      ? PAL.greenBright
      : card.gradeTone === 'risk'
        ? PAL.redBright
        : PAL.hanji;
  ctx.fillStyle = gradeCol;
  ctx.fillText(gradeText, x + pad + innerW - 4, headY + 11);

  // 카드 이름 (갈무리11 · 어두운 받침 위 순백/금황으로 확실한 가독성)
  const titleSize = w <= 144 ? 10 : 11;
  setFont(titleSize, '900');
  ctx.textAlign = 'center';
  ctx.fillStyle = PAL.ink;
  ctx.fillText(card.title, Math.round(x + w / 2) + 1, headY + headH - 7);
  ctx.fillStyle = isCrane ? PAL.goldBright : PAL.flash;
  ctx.fillText(card.title, Math.round(x + w / 2), headY + headH - 8);

  // 4) 중앙 아이콘 메달 (불투명 단색 프레임으로 배경 문양과 완전 분리)
  const medSize = h >= 250 ? 52 : 44;
  const medX = Math.round(x + (w - medSize) / 2);
  const medY = headY + headH + (h >= 250 ? 14 : 9);
  rect(medX - 3, medY - 3, medSize + 6, medSize + 6, PAL.ink);
  rect(medX - 2, medY - 2, medSize + 4, medSize + 4, isCrane ? PAL.goldBright : PAL.redMid);
  rect(medX, medY, medSize, medSize, isCrane ? PAL.night : PAL.redDark);
  rect(medX + 2, medY + 2, medSize - 4, medSize - 4, PAL.night);
  rect(medX + 2, medY + 2, medSize - 4, 2, isCrane ? PAL.goldMid : PAL.stoneDark);
  drawCardIcon(card.iconId, medX + medSize / 2, medY + medSize / 2);

  // 5) 하단 수치 + 효과 설명 플레이트 (고대비 단색 박스 + 여유 여백)
  const boxY = medY + medSize + (h >= 250 ? 14 : 10);
  const boxH = Math.max(58, (y + h - pad) - boxY);
  rect(x + pad - 1, boxY - 1, innerW + 2, boxH + 2, PAL.ink);
  rect(x + pad, boxY, innerW, boxH, isCrane ? PAL.night : PAL.flash);
  rect(x + pad, boxY, innerW, 2, isCrane ? PAL.goldMid : PAL.redDark);

  // 수치 배지 (예: Lv.0→1 / +35% TIME / +80G · +35% 피버)
  const statH = 18;
  const statY = boxY + 5;
  const statBg = isCrane
    ? PAL.redMid
    : card.gradeTone === 'safe'
      ? PAL.greenDark
      : PAL.redDark;
  rect(x + pad + 4, statY, innerW - 8, statH, statBg);
  rect(x + pad + 4, statY, innerW - 8, 2, isCrane ? PAL.goldMid : PAL.tan);
  setFont(w <= 144 ? 8 : 9, 'bold');
  ctx.textAlign = 'center';
  ctx.fillStyle = PAL.goldBright;
  ctx.fillText(card.statText, Math.round(x + w / 2), statY + 13);

  // 효과 설명 텍스트 (줄바꿈 & 여백 확보)
  const descFont = w <= 144 ? 8 : 9;
  const lineH = descFont + 4;
  const descLines = wrapKoreanText(card.desc, innerW - 10, descFont);
  const maxLines = Math.max(2, Math.floor((boxH - statH - 12) / lineH));
  const shown = descLines.slice(0, maxLines);
  setFont(descFont, 'bold');
  ctx.textAlign = 'center';
  ctx.fillStyle = isCrane ? PAL.hanji : PAL.ink;
  const descStartY = statY + statH + 12;
  for (let i = 0; i < shown.length; i++) {
    ctx.fillText(shown[i], Math.round(x + w / 2), descStartY + i * lineH);
  }

  // 하단 보너스/주의 태그 (보스 희귀 특전 또는 갈림길 부가효과)
  if (card.subBadge && boxH >= 78) {
    const subY = boxY + boxH - 16;
    rect(x + pad + 4, subY, innerW - 8, 13, isCrane ? PAL.woodDark : PAL.hanji);
    setFont(8, 'bold');
    ctx.textAlign = 'center';
    ctx.fillStyle = isCrane ? PAL.goldBright : PAL.redDark;
    ctx.fillText(card.subBadge, Math.round(x + w / 2), subY + 10);
  }

  // 선택 커서 표시 (상단 금황 화살표)
  if (focused && !picked) {
    const bob = pulse ? -2 : 0;
    const ax = Math.round(x + w / 2);
    const ay = y - 10 + bob;
    rect(ax - 7, ay - 2, 14, 4, PAL.ink);
    rect(ax - 5, ay - 1, 10, 3, PAL.goldBright);
    rect(ax - 3, ay + 2, 6, 3, PAL.ink);
    rect(ax - 2, ay + 2, 4, 2, PAL.goldMid);
  }
}

// =====================================================================
// 4. RESPONSIVE LAYOUT (MOBILE 360×640~820 · PC 480×360)
// =====================================================================
function computeCardUILayout(mode, count) {
  const isPC = VIEW.isPC;
  const ht = VIEW.hudTop || 0;
  const hasRefill = mode === 'shop';

  if (isPC) {
    // PC 480×360 (4:3): 가로 1줄 배치 (3장: 140×236, 2장: 196×250)
    const headerY = 8;
    const headerH = 34;
    const refillRect = hasRefill ? { x: 16, y: 46, w: W - 32, h: 24 } : null;
    const areaTop = hasRefill ? 78 : 54;
    const areaBottom = H - 24;
    const availH = areaBottom - areaTop;
    const slots = [];

    if (count === 2) {
      const cw = 196;
      const ch = Math.min(254, availH);
      const gap = 24;
      const startX = Math.round((W - (cw * 2 + gap)) / 2);
      const cy = Math.round(areaTop + (availH - ch) / 2);
      slots.push({ x: startX, y: cy, w: cw, h: ch });
      slots.push({ x: startX + cw + gap, y: cy, w: cw, h: ch });
    } else {
      const cw = 140;
      const ch = Math.min(238, availH);
      const gap = 12;
      const startX = Math.round((W - (cw * count + gap * (count - 1))) / 2);
      const cy = Math.round(areaTop + (availH - ch) / 2);
      for (let i = 0; i < count; i++) {
        slots.push({ x: startX + i * (cw + gap), y: cy, w: cw, h: ch });
      }
    }
    return { isPC, headerY, headerH, refillRect, slots, footerY: H - 16 };
  }

  // 모바일 360×640~820: 2장은 좌/우 나란히, 3장은 상단 2장 + 하단 중앙 1장(희귀 적금 학 강조)
  const headerY = ht + 10;
  const headerH = 42;
  const refillRect = hasRefill ? { x: 12, y: headerY + headerH + 6, w: W - 24, h: 32 } : null;
  const areaTop = hasRefill ? (refillRect.y + refillRect.h + 12) : (headerY + headerH + 18);
  const footerH = 26;
  const availH = Math.max(300, H - areaTop - footerH);
  const slots = [];

  if (count === 2) {
    const cw = 160;
    const ch = Math.min(300, Math.max(246, Math.round(availH * 0.62)));
    const gap = 12;
    const startX = Math.round((W - (cw * 2 + gap)) / 2);
    const cy = Math.round(areaTop + (availH - ch) / 2);
    slots.push({ x: startX, y: cy, w: cw, h: ch });
    slots.push({ x: startX + cw + gap, y: cy, w: cw, h: ch });
  } else {
    const gapX = 12;
    const gapY = 20;
    const cw = 160;
    const ch = Math.min(238, Math.max(204, Math.floor((availH - gapY) / 2)));
    const totalH = ch * 2 + gapY;
    const topY = Math.round(areaTop + Math.max(0, (availH - totalH) / 2));
    const leftX = Math.round((W - (cw * 2 + gapX)) / 2);
    slots.push({ x: leftX, y: topY, w: cw, h: ch });
    slots.push({ x: leftX + cw + gapX, y: topY, w: cw, h: ch });
    if (count >= 3) {
      const botW = 168;
      slots.push({ x: Math.round((W - botW) / 2), y: topY + ch + gapY, w: botW, h: ch });
    }
  }
  return { isPC, headerY, headerH, refillRect, slots, footerY: H - 14 };
}

function syncCardUILayout(snap = false) {
  const ui = S.cardUI;
  if (!ui || !ui.active || !ui.cards.length) return null;
  const layout = computeCardUILayout(ui.mode, ui.cards.length);
  ui.refillRect = layout.refillRect;
  ui.cards.forEach((c, i) => {
    const sl = layout.slots[i];
    if (!sl) return;
    c.w = sl.w;
    c.h = sl.h;
    c.targetX = sl.x;
    c.targetY = sl.y;
    if (snap) {
      c.x = sl.x;
      c.y = sl.y;
      c.prevX = sl.x;
      c.prevY = sl.y;
    }
  });
  return layout;
}

// =====================================================================
// 5. UPDATE & RENDER (120Hz INTERPOLATION + ZERO ALPHA BLENDING)
// =====================================================================
function updateCardUI(dt, onConfirm) {
  const ui = S.cardUI;
  if (!ui || !ui.active) return;
  ui.elapsed += dt;

  for (let i = 0; i < ui.cards.length; i++) {
    const c = ui.cards[i];
    const lift = (ui.selectedIdx === i && ui.pickedIdx < 0) ? -5 : (ui.pickedIdx === i ? -8 : 0);
    const ty = c.targetY + lift;
    c.x += (c.targetX - c.x) * 0.28;
    c.y += (ty - c.y) * 0.28;
    if (Math.abs(c.targetX - c.x) < 0.3) c.x = c.targetX;
    if (Math.abs(ty - c.y) < 0.3) c.y = ty;

    if (ui.elapsed >= c.revealDelay) {
      c.flip = Math.min(1, c.flip + dt * 4.2);
    }
  }

  if (ui.pickedIdx >= 0) {
    ui.confirmTimer -= dt;
    if (ui.confirmTimer <= 0 && typeof onConfirm === 'function') {
      const picked = ui.cards[ui.pickedIdx];
      onConfirm(picked, ui.pickedIdx);
    }
  }
}

function renderCardUI() {
  const ui = S.cardUI;
  if (!ui || !ui.active) return;
  const layout = computeCardUILayout(ui.mode, ui.cards.length);
  ui.refillRect = layout.refillRect;

  // 1) 단청 어두운 밤 배경 (PAL.ink + PAL.night 체커 띠 · 반투명 절대 금지)
  rect(0, 0, W, H, PAL.ink);
  const bandTop = layout.headerY + layout.headerH;
  rect(0, bandTop, W, H - bandTop, PAL.night);
  for (let px = 0; px < W; px += 8) {
    rect(px, bandTop, 4, 2, PAL.ink);
    rect(px + 4, H - 22, 4, 2, PAL.ink);
  }
  // 외곽 단청 이중 프레임
  rect(0, 0, W, 3, PAL.redDark);
  rect(0, H - 3, W, 3, PAL.redDark);
  rect(0, 0, 3, H, PAL.redDark);
  rect(W - 3, 0, 3, H, PAL.redDark);
  rect(3, 3, W - 6, 1, PAL.goldDark);
  rect(3, H - 4, W - 6, 1, PAL.goldDark);

  // 2) 상단 헤더 바
  const hx = 10, hy = layout.headerY, hw = W - 20, hh = layout.headerH;
  rect(hx - 1, hy - 1, hw + 2, hh + 2, PAL.ink);
  rect(hx, hy, hw, hh, PAL.redDark);
  rect(hx, hy, hw, 2, PAL.goldMid);
  rect(hx, hy + hh - 2, hw, 2, PAL.goldDark);

  setFont(layout.isPC ? 8 : 9, 'bold');
  ctx.textAlign = 'left';
  ctx.fillStyle = PAL.goldBright;
  ctx.fillText(ui.subtitle, hx + 8, hy + (layout.isPC ? 11 : 14));

  setFont(layout.isPC ? 11 : 13, '900');
  ctx.fillStyle = PAL.flash;
  ctx.fillText(ui.title, hx + 8, hy + (layout.isPC ? 27 : 33));

  // 우측 골드 · 시간 상태
  setFont(layout.isPC ? 9 : 10, 'bold');
  ctx.textAlign = 'right';
  ctx.fillStyle = PAL.goldBright;
  ctx.fillText(`${S.gold}G`, hx + hw - 8, hy + (layout.isPC ? 13 : 17));
  ctx.fillStyle = PAL.blueBright;
  ctx.fillText(`시간 ${Math.round(S.timeGauge)}%`, hx + hw - 8, hy + (layout.isPC ? 27 : 33));

  // 3) 보스 상점 긴급 시간 충전 바 (50G → +40% TIME)
  if (layout.refillRect) {
    const r = layout.refillRect;
    const canRefill = !S.shopRefillUsed && S.gold >= 50;
    rect(r.x - 1, r.y - 1, r.w + 2, r.h + 2, PAL.ink);
    rect(r.x, r.y, r.w, r.h, S.shopRefillUsed ? PAL.greenDark : (canRefill ? PAL.blueDark : PAL.stoneDark));
    rect(r.x, r.y, r.w, 2, S.shopRefillUsed ? PAL.greenBright : (canRefill ? PAL.blueBright : PAL.stoneMid));
    setFont(layout.isPC ? 9 : 10, 'bold');
    ctx.textAlign = 'center';
    ctx.fillStyle = S.shopRefillUsed ? PAL.greenBright : (canRefill ? PAL.flash : PAL.stoneLight);
    const label = S.shopRefillUsed
      ? '✅ 긴급 충전 완료 (+40% TIME 적용됨)'
      : canRefill
        ? '[R] 50G → 시간 +40% 긴급 충전 (상점 유지)'
        : '50G 필요 — 골드 부족 (긴급 시간 충전)';
    ctx.fillText(label, Math.round(r.x + r.w / 2), r.y + Math.round(r.h / 2) + 4);
  }

  // 4) 카드 2~3장 렌더링 (save/translate/scale/restore로 120Hz 플립 연출 · setTransform 금지)
  for (let i = 0; i < ui.cards.length; i++) {
    const c = ui.cards[i];
    const cx = Math.round(c.x + c.w / 2);
    const cy = Math.round(c.y + c.h / 2);
    const angle = c.flip * Math.PI;
    const scaleX = Math.max(0.06, Math.abs(Math.cos(angle)));
    const showFront = c.flip >= 0.5;
    const focused = ui.selectedIdx === i;
    const picked = ui.pickedIdx === i;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scaleX, 1);
    const lx = -Math.round(c.w / 2);
    const ly = -Math.round(c.h / 2);
    if (showFront) drawCardFrontFace(c, lx, ly, c.w, c.h, focused, picked);
    else drawCraneBackFace(lx, ly, c.w, c.h, focused);
    ctx.restore();
  }

  // 5) 하단 조작 가이드 바
  setFont(layout.isPC ? 8 : 9, 'bold');
  ctx.textAlign = 'center';
  ctx.fillStyle = PAL.hanji;
  const footerText = ui.mode === 'fork'
    ? (layout.isPC ? '◀ / [1] 안전 길   ·   ▶ / [2] 위험 길   ·   클릭 즉시 선택' : '카드 터치 또는 ◀ 안전 / 위험 ▶ 버튼으로 선택')
    : (layout.isPC ? '[1·2·3] 또는 클릭으로 선택   ·   ◀/▶ 이동 + Enter 확정   ·   [R] 충전' : '원하는 단청 카드를 터치해 즉시 획득 (1·2·3 키 지원)');
  ctx.fillText(footerText, Math.round(W / 2), layout.footerY);
}

// =====================================================================
// 6. HIT TESTING FOR POINTER / TOUCH
// =====================================================================
function hitTestCardUI(lx, ly) {
  const ui = S.cardUI;
  if (!ui || !ui.active) return null;
  if (ui.refillRect) {
    const r = ui.refillRect;
    if (lx >= r.x && lx <= r.x + r.w && ly >= r.y && ly <= r.y + r.h) {
      return { kind: 'refill' };
    }
  }
  for (let i = 0; i < ui.cards.length; i++) {
    const c = ui.cards[i];
    if (lx >= c.x - 4 && lx <= c.x + c.w + 4 && ly >= c.y - 4 && ly <= c.y + c.h + 4) {
      return { kind: 'card', index: i };
    }
  }
  return null;
}

export {
  computeCardUILayout,
  hitTestCardUI,
  renderCardUI,
  syncCardUILayout,
  updateCardUI,
};
