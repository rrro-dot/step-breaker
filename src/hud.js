// hud.js — HUD 보조 위젯 (100층 단위 진행 바)
// 규칙: 32색 단청 팔레트(PAL)만 사용, 반투명(rgba/globalAlpha) 금지,
// ctx.setTransform 금지, 정수 픽셀 정렬.
import { PAL } from './palette.js';

/**
 * 100층 단위 진행 바: 현재 구간(예: 200~300F) 진행률 + 우측 보스 층 마커.
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} S 공유 런 상태 (floor, nextBossFloor, tickCount 사용)
 * @param {number} x @param {number} y @param {number} width @param {number} height
 */
export function drawHundredFloorProgressBar(ctx, S, x, y, width, height = 8) {
  const ix = Math.round(x), iy = Math.round(y), iw = Math.round(width), ih = Math.round(height);
  const segStart = Math.floor(S.floor / 100) * 100;
  const ratio = Math.max(0, Math.min(1, (S.floor - segStart) / 100));
  const fill = (fx, fy, fw, fh, col) => { ctx.fillStyle = col; ctx.fillRect(Math.round(fx), Math.round(fy), Math.round(fw), Math.round(fh)); };

  fill(ix - 1, iy - 1, iw + 2, ih + 2, PAL.stoneDark); // 프레임
  fill(ix, iy, iw, ih, PAL.bgDark);
  const fillW = Math.round(ratio * iw);
  if (fillW > 0) {
    fill(ix, iy, fillW, ih, PAL.blueMid);
    fill(ix, iy, fillW, 2, PAL.blueBright); // 상단 하이라이트
  }
  for (let q = 1; q < 4; q++) fill(ix + Math.round((iw * q) / 4), iy, 1, ih, PAL.void); // 25층 눈금
  // 현재 위치 마커
  fill(ix + Math.max(0, fillW - 1), iy - 2, 2, ih + 4, PAL.white);
  // 우측 보스 층 마커 (다음 보스 층수 표기, 근접 시 점멸)
  const bossFloor = S.nextBossFloor || segStart + 100;
  const near = bossFloor - S.floor <= 10;
  const markerCol = near && S.tickCount % 12 < 6 ? PAL.trapMid : PAL.goldMid;
  fill(ix + iw - 3, iy - 2, 4, ih + 4, PAL.void);
  fill(ix + iw - 2, iy - 1, 2, ih + 2, markerCol);
  ctx.font = "10px 'SBEmoji12', 'DazelDS15', monospace";
  ctx.textAlign = 'right';
  ctx.fillStyle = PAL.ink;
  ctx.fillText(`👹${bossFloor}F`, ix + iw - 6 + 1, iy + ih + 11);
  ctx.fillStyle = markerCol;
  ctx.fillText(`👹${bossFloor}F`, ix + iw - 6, iy + ih + 10);
}
