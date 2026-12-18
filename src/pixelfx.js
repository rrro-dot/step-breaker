// pixelfx.js — 프로시저럴 이펙트 + 스프라이트/폴백 배경·계단·레이맨 히어로·적 렌더러
import { H, PAL, VIEW, W, ctx, rect } from './palette.js';
import { MINION_SCALE, STAIR_H, STAIR_W, VIEWPORT_CFG, minionY } from './balance.js';
import { bakeProceduralSprite, drawLitSprite } from './lighting.js';
import { S, Sprites, drawSpriteFrame } from './game.js';
import { createFrame, clearFrame, createFx, createAct, composite } from './vendor/pixelfx/core/index.js';
import * as thunderclapFx from './vendor/pixelfx/fx/lightning/thunderclap.js';
import * as lightningStrikeFx from './vendor/pixelfx/fx/lightning/lightning-strike.js';
import * as electrifiedFx from './vendor/pixelfx/fx/lightning/electrified.js';
import * as bulletImpact from './vendor/pixelfx/fx/impacts/bullet-impact.js';
import * as critHit from './vendor/pixelfx/fx/impacts/crit-hit.js';
import * as parryFx from './vendor/pixelfx/fx/impacts/parry.js';
import * as burningFx from './vendor/pixelfx/fx/status/burning.js';

// =====================================================================
// 4. PROCEDURAL PIXELFX SYSTEM (PAL 32-COLOR OPAQUE RECT OVERLAYS)
// =====================================================================
const PixelFX = {
  particles: [],
  rings: [],
  smears: [],
  impacts: [],
  sparks: [],
  bolts: [],
  texts: [],
  projectiles: [],

  clear() {
    LightningDashFX.clear();
    BulletImpactFX.clear();
    this.particles.length = 0;
    this.rings.length = 0;
    this.smears.length = 0;
    this.impacts.length = 0;
    this.sparks.length = 0;
    this.bolts.length = 0;
    this.texts.length = 0;
    this.projectiles.length = 0;
  },
  burst(x, y, count, colors, upBias = -1.6) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 3.4;
      this.particles.push({
        x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd + upBias,
        size: Math.random() < 0.5 ? 4 : 3, life: 16 + Math.floor(Math.random() * 14),
        maxLife: 30, colors,
      });
    }
  },
  spark(x, y) {
    const ox = (Math.random() - 0.5) * 34;
    const oy = -6 - Math.random() * 30;
    const ang = Math.random() * Math.PI * 2;
    const spd = 1.0 + Math.random() * 2.2;
    const life = 8 + Math.floor(Math.random() * 6);
    this.particles.push({
      x: x + ox, y: y + oy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 0.4,
      size: Math.random() < 0.5 ? 3 : 2, life, maxLife: life,
      colors: [PAL.white, PAL.goldHi, PAL.cyanMid], grav: 0.04,
    });
  },
  hitSpark(x, y, heavy = false) {
    const count = heavy ? 10 : 6;
    const cols = heavy
      ? [PAL.white, PAL.goldHi, PAL.flameHi, PAL.flameMid]
      : [PAL.white, PAL.goldHi, PAL.cyanMid];
    for (let i = 0; i < count; i++) {
      const ang = (i * Math.PI * 2) / count + (Math.random() - 0.5) * 0.45;
      const spd = (heavy ? 3.2 : 2.2) + Math.random() * 2.4;
      const maxLife = (heavy ? 11 : 8) + Math.floor(Math.random() * 4);
      this.sparks.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        dx: Math.cos(ang),
        dy: Math.sin(ang),
        len: heavy ? 7 : 5,
        life: maxLife,
        maxLife,
        colors: cols,
      });
    }
  },
  smoke(x, y) {
    const life = 16 + Math.floor(Math.random() * 10);
    this.particles.push({
      x: x + (Math.random() - 0.5) * 14, y,
      vx: (Math.random() - 0.5) * 0.7, vy: -0.9 - Math.random() * 0.6,
      size: Math.random() < 0.5 ? 4 : 3, life, maxLife: life,
      colors: [PAL.stairTop, PAL.white, PAL.stairMid], grav: -0.02,
    });
  },
  sweat(x, y) {
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const life = 12 + Math.floor(Math.random() * 6);
      this.particles.push({
        x: x + side * (10 + Math.random() * 6),
        y: y - 34 + (Math.random() - 0.5) * 6,
        vx: side * (1.5 + Math.random() * 1.4),
        vy: -1.8 - Math.random() * 1.1,
        size: 3, life, maxLife: life,
        colors: [PAL.white, PAL.cyanMid], grav: 0.22,
      });
    }
  },
  ring(x, y, maxR, colors) {
    this.rings.push({ x, y, r: 8, maxR, colors, life: 16, maxLife: 16 });
  },
  crescentSlash(x, y, dir, isKick = false) {
    this.smears.push({ x, y, dir: dir >= 0 ? 1 : -1, isKick: !!isKick, life: 6, maxLife: 6 });
  },
  smear(x, y, dir, isKick) {
    this.crescentSlash(x, y, dir, isKick);
  },
  impact(x, y) {
    this.impacts.push({ x, y, life: 6, maxLife: 6 });
    this.hitSpark(x, y, false);
  },
  text(x, y, str, color, big = false) {
    this.texts.push({ x, y, str, color, big, life: big ? 38 : 32 });
  },
  shieldBreakDebris(x, y, dir) {
    const d = dir >= 0 ? 1 : -1;
    for (let i = 0; i < 7; i++) {
      const spread = (i - 3) * 0.65;
      this.projectiles.push({
        x: x + (Math.random() - 0.5) * 10,
        y: y - 14 + (Math.random() - 0.5) * 8,
        vx: d * (2.2 + Math.random() * 3.0) + spread,
        vy: -3.6 - Math.random() * 2.8,
        rot: i % 4,
        kind: 'shield_frag',
        accent: i % 2 === 0 ? PAL.cyanMid : PAL.goldMid,
        life: 32 + Math.floor(Math.random() * 8),
      });
    }
    this.hitSpark(x, y - 14, true);
    this.ring(x, y - 14, 38, [PAL.white, PAL.cyanMid]);
  },
  armorShatter(x, y, dir) {
    this.shieldBreakDebris(x, y, dir);
  },
  // 산군 호랑이 패링 성공: 금빛(goldBright)·청광(blueBright) 반격 섬광 + 이중 충격 링
  parryFlash(x, y, dir) {
    const d = dir >= 0 ? 1 : -1;
    this.impacts.push({ x, y, life: 8, maxLife: 8 });
    this.ring(x, y, 42, [PAL.goldBright, PAL.blueBright]);
    this.ring(x, y, 26, [PAL.flash, PAL.goldMid]);
    this.crescentSlash(x + d * 8, y, d, true);
    const cols = [PAL.flash, PAL.goldBright, PAL.blueBright, PAL.blueMid, PAL.goldMid];
    for (let i = 0; i < 12; i++) {
      const ang = (i * Math.PI * 2) / 12 + (Math.random() - 0.5) * 0.3;
      const spd = 2.8 + Math.random() * 2.6;
      const maxLife = 10 + Math.floor(Math.random() * 5);
      this.sparks.push({
        x, y,
        vx: Math.cos(ang) * spd + d * 0.9,
        vy: Math.sin(ang) * spd,
        dx: Math.cos(ang),
        dy: Math.sin(ang),
        len: i % 2 === 0 ? 8 : 5,
        life: maxLife,
        maxLife,
        colors: cols,
      });
    }
    this.burst(x, y, 10, [PAL.goldBright, PAL.blueBright, PAL.flash], -1.8);
  },
  // 도깨비 대왕 불방망이 전개/격파 화염 불꽃 파편
  fireClubBurst(x, y, dir) {
    const d = dir >= 0 ? 1 : -1;
    const cols = [PAL.goldBright, PAL.redBright, PAL.redMid, PAL.goldMid, PAL.woodMid];
    this.ring(x, y, 34, [PAL.goldBright, PAL.redBright]);
    for (let i = 0; i < 10; i++) {
      const ang = (i * Math.PI * 2) / 10 + (Math.random() - 0.5) * 0.4;
      const spd = 2.2 + Math.random() * 2.6;
      const maxLife = 9 + Math.floor(Math.random() * 5);
      this.sparks.push({
        x, y,
        vx: Math.cos(ang) * spd + d * 0.7,
        vy: Math.sin(ang) * spd - 0.8,
        dx: Math.cos(ang),
        dy: Math.sin(ang),
        len: 6,
        life: maxLife,
        maxLife,
        colors: cols,
      });
    }
    this.burst(x, y, 10, cols, -1.6);
  },
  // 400F 금두꺼비 요괴 배 타격·반격 시 튀는 황금 엽전 스파크 (32색 PAL 전용)
  coinBurst(x, y, dir, heavy = false) {
    const d = dir >= 0 ? 1 : -1;
    const cols = [PAL.goldBright, PAL.goldMid, PAL.flash, PAL.goldDark, PAL.greenLight];
    const count = heavy ? 14 : 7;
    if (heavy) this.ring(x, y, 40, [PAL.goldBright, PAL.goldMid]);
    for (let i = 0; i < count; i++) {
      const ang = (i * Math.PI * 2) / count + (Math.random() - 0.5) * 0.4;
      const spd = (heavy ? 2.8 : 2.0) + Math.random() * 2.4;
      const maxLife = (heavy ? 12 : 9) + Math.floor(Math.random() * 5);
      this.sparks.push({
        x, y,
        vx: Math.cos(ang) * spd + d * 0.8,
        vy: Math.sin(ang) * spd - 1.1,
        dx: Math.cos(ang),
        dy: Math.sin(ang),
        len: heavy ? 7 : 5,
        life: maxLife,
        maxLife,
        colors: cols,
      });
    }
    this.burst(x, y, heavy ? 14 : 8, cols, -2.0);
  },
  /** 낙뢰 (기존 지그재그 사각형 번개 대체): pixelfx lightning-strike 하나만 — LightningDashFX.strike로 위임. topY는 호환용 */
  lightningStrike(x, y, topY = y - 280) { // eslint-disable-line no-unused-vars
    LightningDashFX.strike(x, y + 4);
    this.hitSpark(x, y - 6, true);
  },
  // 격파 적 비행: enemies 시트 스프라이트가 회전하며 포물선으로 날아감 (crate 0 · slime 1 · 중갑병은 갑옷 파쇄 3번 칸)
  flyEnemy(x, y, dir, kind) {
    const vxBase = 4.6 + Math.random() * 1.6;
    this.projectiles.push({
      x, y: y - minionY(12), vx: dir * vxBase, vy: -6.2 - Math.random() * 1.4, rot: 0, kind, life: 46, maxLife: 46,
      enemyFly: true, angle: 0, spin: dir * (0.34 + Math.random() * 0.12), dir,
    });
  },
  // 사망 소품 비행 (hero_props 시트: 0 갓 옆 · 1 갓 뒤집힘 · 2 운동화 · 3 부적). 시트가 없으면 그리지 않음
  flyProp(x, y, dir, propIdx, vx = 3.2, vy = -7.2, life = 70) {
    this.projectiles.push({ x, y, vx: dir * vx, vy, rot: 0, kind: 'prop', propIdx, life });
  },
  flyShoe(x, y, dir, steel = false) {
    this.projectiles.push({
      x, y: y - 6, vx: dir * 3.8, vy: -6.4, rot: 0, kind: 'shoe', steel, life: 58,
    });
  },
  stoneDebris(x, y) {
    const cols = [PAL.woodDark, PAL.steelMid, PAL.bgMid];
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? -1 : 1;
      this.projectiles.push({
        x: x + (i - 2.5) * 6,
        y: y + 4 + (i % 2) * 3,
        vx: side * (0.7 + Math.random() * 1.4),
        vy: -1.6 - Math.random() * 1.8,
        rot: i % 4,
        kind: 'stone',
        col: cols[i % cols.length],
        life: 32 + Math.floor(Math.random() * 10),
      });
    }
    this.burst(x, y + 6, 8, [PAL.steelMid, PAL.woodDark, PAL.bgMid], -0.8);
  },
  update() {
    LightningDashFX.update();
    BulletImpactFX.update(PFX_STEP);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx; p.y += p.vy; p.vy += (p.grav !== undefined ? p.grav : 0.18); p.life--;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.x += sp.vx; sp.y += sp.vy;
      sp.vx *= 0.86; sp.vy *= 0.86;
      if (--sp.life <= 0) this.sparks.splice(i, 1);
    }
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      if (--this.bolts[i].life <= 0) this.bolts.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.r += (r.maxR - r.r) * 0.25; r.life--;
      if (r.life <= 0) this.rings.splice(i, 1);
    }
    for (let i = this.smears.length - 1; i >= 0; i--) {
      if (--this.smears[i].life <= 0) this.smears.splice(i, 1);
    }
    for (let i = this.impacts.length - 1; i >= 0; i--) {
      if (--this.impacts[i].life <= 0) this.impacts.splice(i, 1);
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      this.texts[i].y -= 0.7;
      if (--this.texts[i].life <= 0) this.texts.splice(i, 1);
    }
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.x += pr.vx; pr.y += pr.vy; pr.vy += 0.26;
      if (pr.life % 4 === 0) pr.rot = (pr.rot + 1) % 4;
      if (pr.enemyFly) {
        pr.angle += pr.spin;
        // 꼬리 별가루 (불투명 PAL 도트)
        if (pr.life % 3 === 0) {
          this.particles.push({
            x: pr.x - pr.vx * 0.6 + (Math.random() - 0.5) * 8, y: pr.y + 8 + (Math.random() - 0.5) * 8,
            vx: -pr.vx * 0.15, vy: -0.4, life: 14, maxLife: 14, size: 3, grav: 0.02,
            colors: [PAL.white, PAL.goldHi, PAL.flameMid],
          });
        }
      }
      if (--pr.life <= 0) this.projectiles.splice(i, 1);
    }
  },
  render(ox, oy) {
    this.rings.forEach((r) => {
      const c = r.life > r.maxLife / 2 ? r.colors[0] : r.colors[1];
      ctx.strokeStyle = c; ctx.lineWidth = 3;
      ctx.strokeRect(Math.round(ox + r.x - r.r), Math.round(oy + r.y - r.r), Math.round(r.r * 2), Math.round(r.r * 2));
    });

    // 지그재그 번개 돌진 낙뢰 (PAL 32색 불투명 사각형 계단 스트로브)
    this.bolts.forEach((b) => {
      const bx = Math.round(ox + b.x);
      const y0 = Math.round(oy + b.topY);
      const y1 = Math.round(oy + b.y);
      const segs = b.offsets.length - 1;
      const segH = Math.max(8, Math.round((y1 - y0) / segs));
      const ratio = b.life / b.maxLife;
      const outerW = ratio > 0.65 ? 14 : (ratio > 0.3 ? 10 : 6);
      const coreW = Math.max(2, outerW - 6);
      const outerCol = (b.life & 1) ? PAL.cyanMid : PAL.goldMid;
      const coreCol = (b.life & 1) ? PAL.white : PAL.goldHi;

      for (let i = 0; i < segs; i++) {
        const sx0 = bx + b.offsets[i];
        const sx1 = bx + b.offsets[i + 1];
        const sy0 = y0 + i * segH;
        const midY = sy0 + Math.floor(segH / 2);
        // 수직 상단 세그먼트
        rect(sx0 - Math.floor(outerW / 2) - 2, sy0, outerW + 4, Math.floor(segH / 2) + 2, PAL.void);
        rect(sx0 - Math.floor(outerW / 2), sy0, outerW, Math.floor(segH / 2) + 2, outerCol);
        rect(sx0 - Math.floor(coreW / 2), sy0, coreW, Math.floor(segH / 2) + 2, coreCol);
        // 지그재그 수평 꺾임 브릿지
        const minX = Math.min(sx0, sx1);
        const spanW = Math.abs(sx1 - sx0) + outerW;
        rect(minX - Math.floor(outerW / 2) - 2, midY - 3, spanW + 4, 8, PAL.void);
        rect(minX - Math.floor(outerW / 2), midY - 2, spanW, 6, outerCol);
        rect(minX - Math.floor(coreW / 2), midY - 1, Math.abs(sx1 - sx0) + coreW, 4, coreCol);
        // 수직 하단 세그먼트
        rect(sx1 - Math.floor(outerW / 2) - 2, midY, outerW + 4, segH - Math.floor(segH / 2) + 2, PAL.void);
        rect(sx1 - Math.floor(outerW / 2), midY, outerW, segH - Math.floor(segH / 2) + 2, outerCol);
        rect(sx1 - Math.floor(coreW / 2), midY, coreW, segH - Math.floor(segH / 2) + 2, coreCol);
      }
      // 분기 낙뢰 가지
      if (ratio > 0.35 && b.forks) {
        b.forks.forEach((fk) => {
          const fx = bx + (b.offsets[fk.seg] || 0);
          const fy = y0 + fk.seg * segH;
          const step = Math.floor(fk.len / 3);
          for (let k = 0; k < 3; k++) {
            const kx = fx + fk.dir * k * step;
            const ky = fy + k * 8;
            rect(kx, ky, step + 2, 4, outerCol);
            rect(kx + fk.dir * 2, ky + 1, Math.max(2, step - 2), 2, PAL.white);
          }
        });
      }
      // 지면 착탄 다이아몬드 섬광
      const gw = ratio > 0.5 ? 26 : 16;
      rect(bx - Math.floor(gw / 2), y1 - 4, gw, 8, outerCol);
      rect(bx - Math.floor(gw / 3), y1 - 8, Math.floor((gw * 2) / 3), 16, coreCol);
      rect(bx - 4, y1 - 4, 8, 8, PAL.white);
    });

    // 초승달 베기 잔상 (PAL 32색 불투명 픽셀 아크 애니메이션)
    this.smears.forEach((s) => {
      const d = s.dir;
      const age = (s.maxLife || 6) - s.life; // 0..5
      const sx = Math.round(ox + s.x + d * age * 2);
      const sy = Math.round(oy + s.y);
      const trailCol = s.isKick ? PAL.flameMid : PAL.cyanMid;
      const midCol = s.isKick ? PAL.goldHi : PAL.goldHi;
      const leadCol = s.life > 3 ? PAL.white : midCol;
      const thick = s.life > 4 ? 6 : (s.life > 2 ? 4 : 2);
      const arcPts = s.isKick
        ? [
          { dx: 2, dy: -22, w: 12, h: 4 },
          { dx: 10, dy: -16, w: 12, h: 6 },
          { dx: 16, dy: -8, w: 10, h: 8 },
          { dx: 16, dy: 0, w: 10, h: 8 },
          { dx: 10, dy: 8, w: 12, h: 6 },
          { dx: 2, dy: 14, w: 12, h: 4 },
        ]
        : [
          { dx: 4, dy: -16, w: 10, h: 4 },
          { dx: 12, dy: -10, w: 10, h: 6 },
          { dx: 16, dy: -3, w: 10, h: 8 },
          { dx: 12, dy: 5, w: 10, h: 6 },
          { dx: 4, dy: 11, w: 10, h: 4 },
        ];
      arcPts.forEach((pt, idx) => {
        const px = d === 1 ? sx + pt.dx : sx - pt.dx - pt.w;
        const py = sy + pt.dy;
        // 외곽 트레일 잔상
        const tx = d === 1 ? px - 4 : px + 4;
        rect(tx, py, pt.w, pt.h, trailCol);
        // 중앙 밝은 호
        rect(px, py, Math.max(4, pt.w - 2), pt.h, midCol);
        // 날카로운 흰색 선단 에지
        const ex = d === 1 ? px + pt.w - thick : px;
        if (idx > 0 && idx < arcPts.length - 1) {
          rect(ex, py, thick, pt.h, leadCol);
        }
      });
    });

    // 타격 임팩트 십자 스타버스트 (스프라이트 위 겹침)
    this.impacts.forEach((im) => {
      const ix = Math.round(ox + im.x), iy = Math.round(oy + im.y);
      const expand = (im.maxLife || 6) - im.life;
      const arm = 12 + expand * 3;
      const core = Math.max(4, 14 - expand * 2);
      const col = im.life > 3 ? PAL.white : PAL.goldHi;
      rect(ix - arm, iy - 2, arm * 2, 4, col);
      rect(ix - 2, iy - arm, 4, arm * 2, col);
      rect(ix - Math.floor(core / 2), iy - Math.floor(core / 2), core, core, PAL.goldHi);
      rect(ix - 3, iy - 3, 6, 6, PAL.white);
      // 대각선 픽셀 스파크 코너
      const dg = Math.round(arm * 0.55);
      rect(ix - dg - 2, iy - dg - 2, 4, 4, PAL.white);
      rect(ix + dg - 2, iy - dg - 2, 4, 4, PAL.white);
      rect(ix - dg - 2, iy + dg - 2, 4, 4, PAL.goldHi);
      rect(ix + dg - 2, iy + dg - 2, 4, 4, PAL.goldHi);
    });

    // 방사형 픽셀 타격 스파크 (2~3단계 도트 선분)
    this.sparks.forEach((sp) => {
      const idx = Math.min(sp.colors.length - 1, Math.floor((1 - sp.life / sp.maxLife) * sp.colors.length));
      const col = sp.colors[idx];
      const steps = sp.life > sp.maxLife * 0.5 ? 3 : 2;
      const sz = sp.life > sp.maxLife * 0.6 ? 3 : 2;
      for (let k = 0; k < steps; k++) {
        const px = ox + sp.x - sp.dx * k * 3;
        const py = oy + sp.y - sp.dy * k * 3;
        rect(px, py, sz, sz, k === 0 ? PAL.white : col);
      }
    });

    this.projectiles.forEach((pr) => {
      const px = ox + pr.x, py = oy + pr.y;
      if (pr.kind === 'shield_frag') {
        // 2HIT 방패/투구 파쇄 파편 (90도 회전 + 외곽선 + 시안/골드 리벳 + 흰색 광택)
        const horiz = pr.rot % 2 === 0;
        const w = horiz ? 12 : 7;
        const h = horiz ? 7 : 12;
        rect(px - w / 2 - 1, py - h / 2 - 1, w + 2, h + 2, PAL.void);
        rect(px - w / 2, py - h / 2, w, h, PAL.steelMid);
        rect(px - w / 2 + 1, py - h / 2 + 1, Math.max(2, w - 4), 2, PAL.white);
        rect(px - 1, py - 1, 3, 3, pr.accent || PAL.cyanMid);
      } else if (pr.kind === 'shard') {
        const w = pr.rot % 2 === 0 ? 10 : 6;
        const h = pr.rot % 2 === 0 ? 6 : 10;
        rect(px - w / 2 - 1, py - h / 2 - 1, w + 2, h + 2, PAL.void);
        rect(px - w / 2, py - h / 2, w, h, PAL.steelMid);
      } else if (pr.kind === 'stone') {
        const w = pr.rot % 2 === 0 ? 8 : 6;
        const h = pr.rot % 2 === 0 ? 6 : 8;
        rect(px - w / 2 - 1, py - h / 2 - 1, w + 2, h + 2, PAL.void);
        rect(px - w / 2, py - h / 2, w, h, pr.col || PAL.woodDark);
      } else if (pr.kind === 'prop') {
        // 0·1 갓은 회전 단계마다 옆모습/뒤집힘 교대, 운동화·부적은 좌우·상하 뒤집기로 회전 표현
        const idx = pr.propIdx <= 1 ? (pr.rot % 2) : pr.propIdx;
        drawSpriteFrame('hero_props', idx, px, py + 16, { flipX: pr.rot === 1 || pr.rot === 2, flipY: pr.propIdx > 1 && (pr.rot === 2 || pr.rot === 3) });
      } else if (pr.kind === 'shoe' && !pr.steel && drawSpriteFrame('hero_props', 2, px, py + 16, { flipX: pr.rot === 1 || pr.rot === 2, flipY: pr.rot === 2 || pr.rot === 3 })) {
        // 운동화 스프라이트 (강철 부츠 빌드는 아래 시안 도형 유지)
      } else if (pr.kind === 'shoe') {
        const horiz = pr.rot % 2 === 0;
        const w = horiz ? 12 : 7;
        const h = horiz ? 7 : 12;
        const col = pr.steel ? PAL.cyanMid : PAL.trapMid;
        rect(px - w / 2 - 1, py - h / 2 - 1, w + 2, h + 2, PAL.void);
        rect(px - w / 2, py - h / 2, w, h, col);
        if (horiz) rect(px - w / 2, pr.rot === 0 ? py + 1 : py - h / 2, w, 2, PAL.white);
        else rect(pr.rot === 1 ? px + 1 : px - w / 2, py - h / 2, 2, h, PAL.white);
      } else if (pr.enemyFly && drawSpriteFrame('enemies', pr.kind === 'crate' ? 0 : pr.kind === 'slime' ? 1 : 3, px, py + minionY(20), {
        angle: pr.angle, flipX: pr.dir === -1, whiteFlash: pr.life > pr.maxLife - 4, scale: MINION_SCALE,
      })) {
        // 스프라이트 회전 비행 (졸개 1.5배 크기 그대로 날아감 · 시트 미로드 시 아래 도형 폴백)
        if (pr.life > pr.maxLife - 4) {
          rect(px - minionY(14), py - 2, minionY(28), 4, PAL.white);
          rect(px - 2, py - minionY(14), 4, minionY(28), PAL.white);
        }
      } else {
        const col = pr.kind === 'crate' ? PAL.goldBot : pr.kind === 'slime' ? PAL.limeMid : PAL.mintMid;
        const w = pr.rot % 2 === 0 ? 20 : 14;
        const h = pr.rot % 2 === 0 ? 14 : 20;
        rect(px - w / 2 - 2, py - h / 2 - 2, w + 4, h + 4, PAL.void);
        rect(px - w / 2, py - h / 2, w, h, col);
      }
    });
    this.particles.forEach((p) => {
      const idx = Math.min(p.colors.length - 1, Math.floor((1 - p.life / p.maxLife) * p.colors.length));
      rect(ox + p.x, oy + p.y, p.size, p.size, p.colors[idx]);
    });
    this.texts.forEach((t) => {
      ctx.font = t.big ? "15px 'SBEmoji12', 'DazelDS15', monospace" : "12px 'SBEmoji12', 'DazelDS15', monospace";
      ctx.textAlign = 'center';
      ctx.fillStyle = PAL.void;
      ctx.fillText(t.str, Math.round(ox + t.x) + 1, Math.round(oy + t.y) + 1);
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, Math.round(ox + t.x), Math.round(oy + t.y));
    });
  },
};


// =====================================================================
// 13-B. LIGHTNING DASH FX — pixelfx(MIT, src/vendor/pixelfx) 번개 이펙트 래퍼
//   · 번개 대시 본체: fx/lightning/thunderclap + createAct → act 타이밍(준비·공격·정지)에 도사 모션·히트스톱을 맞춤
//   · 착지/관통 낙뢰: fx/lightning/lightning-strike + createFx (충전 구간을 건너뛰고 바로 내리꽂힘)
//   pixelfx는 자체 RGB·반투명·발광을 그리므로, 캔버스에 올리기 전에 매 프레임
//   ① 알파 이진화(임계 PFX_ALPHA_CUT) ② 32색 PAL 최근접 스냅을 거친 뒤 drawImage 한다 (반투명 합성·색 문자열 미사용).
//   좌표는 논리 px = 이펙트 px 1:1, 기준점(발끝)은 월드 좌표 anchor {x,y}로 두고 forEachInterpObject()에 등록해 보간·스냅.
// =====================================================================
const PFX_ALPHA_CUT = 140;
const PFX_STEP = 1 / 60;
const PFX_MAX_STRIKES = 1;        // 낙뢰는 화면에 하나만 — 새 낙뢰가 오면 이전 것을 즉시 교체 (중첩 금지)
const PFX_STRIKE_HOLD = 0.32;      // 낙뢰 유지 후 페이드 시작 (잔상 짧게)
const PFX_STRIKE_GAP = 0.1;        // 0.1초 안의 연속 요청은 하나로 합침
const PFX_DASH_TAIL = 0.35;        // 대시가 끝난 뒤 손뼉 벼락 잔상 유지 시간
// pixelfx 램프를 처음부터 32색 PAL 값으로 넘김 (어두움 → 밝음)
const PFX_VOLT = () => [PAL.ink, PAL.night, PAL.blueDark, PAL.blueMid, PAL.blueLight, PAL.blueBright, PAL.flash, PAL.flash];
const PFX_SPARKS = () => [PAL.flash, PAL.goldBright, PAL.blueBright, PAL.blueLight];
const PFX_FIRE = () => [PAL.redDark, PAL.redDark, PAL.redMid, PAL.redMid, PAL.redBright, PAL.goldDark, PAL.goldMid, PAL.goldBright, PAL.flash];

const pfxPalCache = new Map();
let pfxPalRgb = null;
function pfxNearestPal(r, g, b) {
  const key = (r << 16) | (g << 8) | b;
  let v = pfxPalCache.get(key);
  if (v !== undefined) return v;
  if (!pfxPalRgb) {
    const seen = new Set();
    pfxPalRgb = [];
    for (const hexStr of Object.values(PAL)) {
      if (typeof hexStr !== 'string' || hexStr[0] !== '#' || seen.has(hexStr)) continue;
      seen.add(hexStr);
      const n = parseInt(hexStr.slice(1, 7), 16);
      pfxPalRgb.push([(n >> 16) & 255, (n >> 8) & 255, n & 255]);
    }
  }
  let best = 0, bd = Infinity;
  for (let i = 0; i < pfxPalRgb.length; i++) {
    const c = pfxPalRgb[i], d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  const c = pfxPalRgb[best];
  v = (c[0] << 16) | (c[1] << 8) | c[2];
  pfxPalCache.set(key, v);
  return v;
}

/** pixelfx 프레임 하나를 담는 레이어: 합성 → 알파 이진화 → PAL 스냅 → 오프스크린 캔버스 */
function makePfxLayer(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d');
  return { w, h, frame: createFrame(w, h), canvas, g, img: g.createImageData(w, h) };
}
function blitPfxLayer(L, sx, sy, flip, cut = PFX_ALPHA_CUT) {
  const d = L.img.data;
  composite(L.frame, d, null);
  const u32 = new Uint32Array(d.buffer, d.byteOffset, d.length >> 2);
  for (let i = 0; i < u32.length; i++) {
    const px = u32[i];
    if ((px >>> 24) < cut) { u32[i] = 0; continue; }
    const v = pfxNearestPal(px & 255, (px >> 8) & 255, (px >> 16) & 255);
    u32[i] = 0xff000000 | ((v & 255) << 16) | (v & 0xff00) | ((v >> 16) & 255);
  }
  L.g.putImageData(L.img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  if (flip) {
    ctx.save();
    ctx.translate(Math.round(sx) + L.w, Math.round(sy));
    ctx.scale(-1, 1);
    ctx.drawImage(L.canvas, 0, 0);
    ctx.restore();
  } else {
    ctx.drawImage(L.canvas, Math.round(sx), Math.round(sy));
  }
}

const LightningDashFX = {
  dash: null,      // { act, layer, anchor, dir, following }
  strikes: [],     // { fx, layer, anchor, age, stopAt }
  /** 번개 대시 발동: thunderclap act를 준비 동작 중간(WIDE 포즈)부터 시작해 발동 직후 곧바로 벼락이 터지게 함 */
  startDash(x, y, dir) {
    const [w, h] = thunderclapFx.meta.size, [ox, oy] = thunderclapFx.meta.origin;
    const act = createAct(thunderclapFx, {
      x: ox, y: oy, flip: dir === -1, seed: (S.tickCount & 1023) + 1,
      reach: 72, palette: PFX_VOLT(), sparks: PFX_SPARKS(),
    });
    act.onHit = (hit) => {
      // act의 '정지(freeze)'와 '흔들림'을 게임 히트스톱·카메라 셰이크에 맞춤
      if (hit.stop) S.hitStopTimer = Math.max(S.hitStopTimer, hit.stop);
      if (hit.shake) S.cam.shake = Math.max(S.cam.shake, (hit.amp || 2) * 3);
    };
    act.update(Math.max(0, -thunderclapFx.act.poses[0][0] - 0.18)); // -0.46 → -0.18 (WIDE)
    const anchor = { x, y, prevX: x, prevY: y };
    this.dash = { act, layer: this.dash?.layer || makePfxLayer(w, h), anchor, dir, ox, oy, following: true };
  },
  /** 착지·관통 낙뢰: 충전 시그질·암전 구간(0~0.76s)을 건너뛰고 첫 낙뢰 직후부터 재생 */
  strike(x, y) {
    const last = this.strikes[this.strikes.length - 1];
    if (last && last.age < PFX_STRIKE_GAP) { last.anchor.x = x; last.anchor.y = y; last.anchor.prevX = x; last.anchor.prevY = y; return; }
    while (this.strikes.length >= PFX_MAX_STRIKES) this.strikes.shift();
    const [w, h] = lightningStrikeFx.meta.size, [ox, oy] = lightningStrikeFx.meta.origin;
    const fx = createFx(lightningStrikeFx, { x: ox, y: oy, seed: (S.tickCount * 7 + this.strikes.length) & 1023, palette: PFX_VOLT(), sparks: PFX_SPARKS() });
    fx.update(0.78);
    this.strikes.push({ fx, layer: makePfxLayer(w, h), anchor: { x, y, prevX: x, prevY: y }, ox, oy, age: 0 });
  },
  /** 고정 60Hz 로직 틱에서 호출 (PixelFX.update) */
  update() {
    this.updateAura(S.state === 'PLAYING' && S.lightningGauge >= 100 && S.feverTimer <= 0); // 피버 burning과 겹치면 지저분 — 피버 우선, 충전 아우라는 피버 끝나면 복귀
    this.updateBurn(S.feverTimer > 0 && (S.state === 'PLAYING' || S.state === 'AUTO_MOVE'));
    const D = this.dash;
    if (D) {
      if (D.following && S.state === 'AUTO_MOVE') { D.anchor.x = S.player.x; D.anchor.y = S.player.y; D.dir = S.player.dir; }
      else if (D.following) { D.following = false; D.tail = PFX_DASH_TAIL; }
      D.act.update(PFX_STEP);
      if (!D.following && (D.tail -= PFX_STEP) <= 0) D.act.stop(); // 착지 후 잔상 짧게 끊음 (0.3초 페이드)
      if (D.act.done()) this.dash = null;
    }
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const k = this.strikes[i];
      k.age += PFX_STEP;
      k.fx.update(PFX_STEP);
      if (k.age > PFX_STRIKE_HOLD) k.fx.stop();
      if (k.fx.done()) this.strikes.splice(i, 1);
    }
  },
  /** 대시 중 도사 모션: act 포즈 구간에 맞춘 시트 프레임 (없으면 null → 기본 모션) */
  heroPose() {
    const D = this.dash;
    if (!D || !D.following) return null;
    const t = D.act.t;
    if (t < 0.08) return { sheet: 'hero_punch', frame: 0 };          // 준비 (WIDE)
    if (t < 0.12) return { sheet: 'hero_punch', frame: 1 };          // 손뼉 직전
    if (D.act.frozen || t < 0.55) return { sheet: 'hero_kick', frame: 2 }; // 공격·정지 (CLAP)
    return { sheet: 'hero_jump', frame: 1 };                          // 연쇄 이동
  },
  // ---- 번개 게이지 100% 충전 아우라: pixelfx fx/lightning/electrified + createAct (기존 사각 스파크 대체) ----
  aura: null,      // { act, back, front, anchor, dir, joltWins }
  auraMasks: null, // { r: actor, l: actor } 도사 대기 실루엣(논리 48px) 마스크
  /** 도사 대기 프레임 알파로 실루엣 마스크 생성 (시트가 아직 없으면 null) */
  buildAuraMasks() {
    if (this.auraMasks) return this.auraMasks;
    const e = Sprites.sheets.hero_idle || Sprites.sheets.hero;
    if (!e || !e.loaded) return null;
    const lw = Math.round(e.frameW / e.res), lh = Math.round(e.frameH / e.res);
    const c = document.createElement('canvas'); c.width = lw; c.height = lh;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    g.drawImage(e.img, 0, 0, e.frameW, e.frameH, 0, 0, lw, lh);
    const px = g.getImageData(0, 0, lw, lh).data;
    const mk = (mirror) => {
      const data = new Uint8Array(lw * lh), pixels = new Uint32Array(lw * lh);
      for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) {
        const j = (y * lw + (mirror ? lw - 1 - x : x)) * 4;
        if (px[j + 3] < 128) continue;
        data[y * lw + x] = 1;
        pixels[y * lw + x] = ((255 << 24) | (px[j + 2] << 16) | (px[j + 1] << 8) | px[j]) >>> 0; // pixelfx 색 형식(ABGR)
      }
      // 발끝(기준점) = 칸 아래 중앙, 도사 그림은 발끝 +2px 아래에 바닥선 (drawRaymanHero와 동일)
      const ax = -Math.floor(lw / 2), ay = -lh + 2;
      return { mask: { w: lw, h: lh, data }, pixels, x: ax, y: ay, w: lw, h: lh, k: 2, head: [0, ay], chest: [0, ay + Math.round(lh * 0.45)] };
    };
    this.auraMasks = { r: mk(false), l: mk(true) };
    return this.auraMasks;
  },
  /** 로직 틱: 게이지 100% + 플레이 중이면 아우라를 켜고, 아니면 0.3초 페이드로 끔 */
  updateAura(ready) {
    const A = this.aura;
    if (ready && !A) {
      const masks = this.buildAuraMasks();
      if (!masks) return;
      const [w, h] = electrifiedFx.meta.size, [ox, oy] = electrifiedFx.meta.origin;
      const dir = S.player.dir === -1 ? -1 : 1;
      const act = createAct(electrifiedFx, { x: ox, y: oy, seed: 7, palette: PFX_VOLT(), sparks: PFX_SPARKS(), actor: dir === -1 ? masks.l : masks.r });
      // act의 '공격(jolt)' 포즈 구간: 첫 포즈(TENSE)와 다른 snap 키 → 도사 몸 떨림 타이밍
      const keys = electrifiedFx.act.poses, rest = keys[0][1], joltWins = [];
      for (let i = 0; i < keys.length - 1; i++) if (keys[i][1] !== rest && keys[i + 1][0] > keys[i][0]) joltWins.push([keys[i][0], keys[i + 1][0]]);
      const x = S.player.x, y = S.player.y;
      this.aura = { act, back: makePfxLayer(w, h), front: makePfxLayer(w, h), anchor: { x, y, prevX: x, prevY: y }, ox, oy, dir, joltWins, fading: false };
      return;
    }
    if (!A) return;
    if (!ready && !A.fading) { A.fading = true; A.act.stop(); }
    if (ready && A.fading) { this.aura = null; this.updateAura(true); return; }
    A.anchor.x = S.player.x; A.anchor.y = S.player.y;
    const dir = S.player.dir === -1 ? -1 : 1;
    if (dir !== A.dir && this.auraMasks) { A.dir = dir; A.act.fx.options.actor = dir === -1 ? this.auraMasks.l : this.auraMasks.r; }
    A.act.update(PFX_STEP);
    if (A.act.done()) this.aura = null;
  },
  // ---- 피버 주인공 불붙음: pixelfx fx/status/burning + createAct (기존 불꽃 잔상 대체) ----
  burn: null,      // { act, back, front, anchor, ox, oy, dir, fading }
  /** 로직 틱: 피버 중이면 burning을 켜고, 끝나면 0.3초 페이드로 끔 */
  updateBurn(active) {
    const B = this.burn;
    if (active && !B) {
      const masks = this.buildAuraMasks();
      if (!masks) return;
      const [w, h] = burningFx.meta.size, [ox, oy] = burningFx.meta.origin;
      const dir = S.player.dir === -1 ? -1 : 1;
      const act = createAct(burningFx, { x: ox, y: oy, seed: 3, palette: PFX_FIRE(), char: [PAL.ink, PAL.woodDark, PAL.redDark], smoke: PAL.stoneMid, actor: dir === -1 ? masks.l : masks.r });
      const x = S.player.x, y = S.player.y;
      this.burn = { act, back: makePfxLayer(w, h), front: makePfxLayer(w, h), anchor: { x, y, prevX: x, prevY: y }, ox, oy, dir, fading: false };
      return;
    }
    if (!B) return;
    if (!active && !B.fading) { B.fading = true; B.act.stop(); }
    if (active && B.fading) { this.burn = null; this.updateBurn(true); return; }
    B.anchor.x = S.player.x; B.anchor.y = S.player.y;
    const dir = S.player.dir === -1 ? -1 : 1;
    if (dir !== B.dir && this.auraMasks) { B.dir = dir; B.act.fx.options.actor = dir === -1 ? this.auraMasks.l : this.auraMasks.r; }
    B.act.update(PFX_STEP);
    if (B.act.done()) this.burn = null;
  },
  /** layer: 'back'(도사 뒤) · 'front'(도사 위) */
  drawBurn(ox, oy, layer, scale = 1) {
    const B = this.burn;
    if (!B) return;
    const L = layer === 'back' ? B.back : B.front;
    clearFrame(L.frame);
    B.act.fx.draw(L.frame, layer);
    L.frame.light.fill(0); // 발광 버퍼는 알파 이진화 후 사각 박스로 남음 — 색상 버퍼만 사용
    const fx = ox + B.anchor.x, fy = oy + B.anchor.y;
    drawWithPose(fx, fy, scale !== 1 ? { sx: scale, sy: scale } : null, () => blitPfxLayer(L, fx - B.ox, fy - B.oy, false, 250)); // 반투명 음영(shade)은 박스로 남음 — 불투명 픽셀만
  },

  /** act 공격(jolt) 구간이면 도사를 1px 떨게 할 오프셋 */
  auraJolt() {
    const A = this.aura;
    if (!A || A.fading) return 0;
    const t = A.act.t % electrifiedFx.meta.duration;
    for (const [a, b] of A.joltWins) if (t >= a && t < b) return (Math.floor(t * 30) & 1) ? 1 : -1;
    return 0;
  },
  /** layer: 'back'(도사 뒤) · 'front'(도사 위) */
  drawAura(ox, oy, layer, scale = 1) {
    const A = this.aura;
    if (!A) return;
    const L = layer === 'back' ? A.back : A.front;
    clearFrame(L.frame);
    A.act.fx.draw(L.frame, layer);
    // 도사 표시 배율과 같게 발끝 기준으로 확대 (save/translate/scale/restore)
    const fx = ox + A.anchor.x, fy = oy + A.anchor.y;
    drawWithPose(fx, fy, scale !== 1 ? { sx: scale, sy: scale } : null, () => blitPfxLayer(L, fx - A.ox, fy - A.oy, false));
  },

  /** 낙뢰·벼락 위치의 점광원 (기존 PixelFX.bolts 광원 대체) */
  lights() {
    const out = [];
    for (const k of this.strikes) if (k.age < PFX_STRIKE_HOLD) out.push(k.anchor);
    if (this.dash && this.dash.act.t < 0.5) out.push(this.dash.anchor);
    return out;
  },
  interpObjects() {
    const out = [];
    if (this.aura) out.push(this.aura.anchor);
    if (this.burn) out.push(this.burn.anchor);
    if (this.dash) out.push(this.dash.anchor);
    for (const k of this.strikes) out.push(k.anchor);
    return out;
  },
  /** 계단·주인공 위(앞)에 그림. ox/oy = 렌더 카메라 오프셋(보간 적용된 값) */
  draw(ox, oy) {
    for (const k of this.strikes) {
      clearFrame(k.layer.frame);
      k.fx.draw(k.layer.frame);
      blitPfxLayer(k.layer, ox + k.anchor.x - k.ox, oy + k.anchor.y - k.oy, false);
    }
    const D = this.dash;
    if (D) {
      clearFrame(D.layer.frame);
      D.act.draw(D.layer.frame, { body: false, target: false });
      // 좌우 반전은 act가 프레임 안에서 원점 기준으로 처리 → 원점(발끝)만 anchor에 맞춤
      blitPfxLayer(D.layer, ox + D.anchor.x - D.ox, oy + D.anchor.y - D.oy, false);
    }
  },
  clear() { this.dash = null; this.strikes.length = 0; this.aura = null; this.burn = null; },
};

// =====================================================================
// 13-C. IMPACT FX — pixelfx/fx/impacts/{bullet-impact, crit-hit, parry} (320×180 공용 프레임)
//   · createFrame(320, 180) 1장 재사용 + 일반 피격 createFx(bulletImpact, { x, y }) / 보스 막타 createFx(critHit, { x, y }) / 2히트 갑옷 벗김 createFx(parryFx, { x, y })
//   · 60Hz 고정 스텝 fx.update(dt) 및 fx.done() 완료 인스턴스 자동 정리
//   · 렌더 시 fx.draw(frame) → composite(frame, imageData.data, null) → 이진 알파·32색 PAL 스냅 → drawImage
//   · 활성 목록은 S.bulletImpacts 공유 상태로 관리하고 각 anchor를 forEachInterpObject()에 등록해 120Hz 보간
// =====================================================================
const IMPACT_FX_W = 320;
const IMPACT_FX_H = 180;
const IMPACT_MAX = 12;
const IMPACT_HEIGHT = 18;
const IMPACT_CRIT_HEIGHT = 24;
const IMPACT_PARRY_HEIGHT = 22;
const IMPACT_SCREEN_CY_RATIO = 0.47;
const PFX_IMPACT_WARM = () => [PAL.redDark, PAL.redMid, PAL.redBright, PAL.goldDark, PAL.goldMid, PAL.goldBright, PAL.flash];
const PFX_IMPACT_COOL = () => [PAL.blueDark, PAL.blueMid, PAL.blueLight, PAL.blueBright, PAL.goldMid, PAL.goldBright, PAL.flash];
const PFX_CRIT_PAL = () => [PAL.ink, PAL.redDark, PAL.redMid, PAL.redBright, PAL.goldDark, PAL.goldMid, PAL.goldBright, PAL.flash];
const PFX_PARRY_PAL = () => [PAL.ink, PAL.woodDark, PAL.goldDark, PAL.goldMid, PAL.goldBright, PAL.hanji, PAL.flash];

function ensureImpactList() {
  if (!Array.isArray(S.bulletImpacts)) S.bulletImpacts = [];
  return S.bulletImpacts;
}

const BulletImpactFX = {
  width: IMPACT_FX_W,
  height: IMPACT_FX_H,
  layer: null, // { w: 320, h: 180, frame, canvas, g, img }
  seedSeq: 1,

  ensureLayer() {
    if (!this.layer) {
      const canvas = document.createElement('canvas');
      canvas.width = IMPACT_FX_W;
      canvas.height = IMPACT_FX_H;
      const g = canvas.getContext('2d');
      this.layer = {
        w: IMPACT_FX_W,
        h: IMPACT_FX_H,
        frame: createFrame(IMPACT_FX_W, IMPACT_FX_H),
        canvas,
        g,
        img: g.createImageData(IMPACT_FX_W, IMPACT_FX_H),
      };
    }
    return this.layer;
  },

  /** 320×180 프레임을 정수 정사각 픽셀(2×)로 논리 캔버스(W×H)에 투영하는 영역 계산 */
  getViewportRect(centerY = H * 0.5) {
    const scale = 2;
    const drawW = IMPACT_FX_W * scale;
    const drawH = IMPACT_FX_H * scale;
    const left = Math.round((W - drawW) * 0.5);
    const minCy = drawH * 0.5;
    const maxCy = Math.max(minCy, H - drawH * 0.5);
    const clampedCy = Math.max(minCy, Math.min(maxCy, centerY));
    const top = Math.round(clampedCy - drawH * 0.5);
    return { left, top, drawW, drawH, scale };
  },

  /** 논리 화면 좌표 (sx, sy) → 320×180 이펙트 프레임 좌표 { x, y } */
  toEffectCoords(sx, sy, vp = this.getViewportRect()) {
    return {
      x: Math.round((sx - vp.left) / vp.scale),
      y: Math.round((sy - vp.top) / vp.scale),
    };
  },

  /** 계단 월드 좌표 → 현재 카메라 기준 논리 화면 좌표 */
  worldToScreen(wx, wy, ox, oy, anchorX, anchorY, zoom) {
    return {
      sx: anchorX + (ox + wx) * zoom,
      sy: anchorY + (oy + wy) * zoom,
    };
  },

  _push(space, anchorX, anchorY, fxX, fxY, dx = 1, opts = {}) {
    const list = ensureImpactList();
    while (list.length >= IMPACT_MAX) list.shift();
    const kind = opts.kind === 'crit' ? 'crit' : (opts.kind === 'parry' ? 'parry' : 'bullet');
    const defaultH = kind === 'crit' ? IMPACT_CRIT_HEIGHT : (kind === 'parry' ? IMPACT_PARRY_HEIGHT : IMPACT_HEIGHT);
    const height = typeof opts.height === 'number' ? opts.height : defaultH;
    const flip = dx < 0;
    const seed = ((S.tickCount * 13 + this.seedSeq++) & 4095) + 1;
    const fx = kind === 'crit'
      ? createFx(critHit, {
        x: fxX,
        y: fxY + height,
        flip,
        height,
        aim: 0.12,
        palette: PFX_CRIT_PAL(),
        seed,
      })
      : kind === 'parry'
        ? createFx(parryFx, {
          x: fxX,
          y: fxY + height,
          flip,
          height,
          palette: PFX_PARRY_PAL(),
          seed,
        })
        : createFx(bulletImpact, {
          x: fxX,
          y: fxY + height,
          flip,
          height,
          palette: opts.cool ? PFX_IMPACT_COOL() : PFX_IMPACT_WARM(),
          stone: opts.cool ? PAL.stoneLight : PAL.stoneMid,
          seed,
        });
    const entry = {
      fx,
      kind,
      space,
      height,
      anchor: { x: anchorX, y: anchorY, prevX: anchorX, prevY: anchorY },
    };
    list.push(entry);
    return entry;
  },

  /** 보스 아레나 등 논리 화면 좌표 (sx, sy) 일반 피격 시 320×180 좌표 변환 후 생성 */
  spawnScreen(sx, sy, dx = 1, opts = {}) {
    const vp = this.getViewportRect(H * IMPACT_SCREEN_CY_RATIO);
    const pt = this.toEffectCoords(sx, sy, vp);
    return this._push('screen', sx, sy, pt.x, pt.y, dx, opts);
  },

  /** 보스 막타(HP 0 처치) 전용 crit-hit 이펙트: 보스 좌표를 320×180 좌표로 변환해 생성 */
  spawnCrit(sx, sy, dx = 1, opts = {}) {
    const vp = this.getViewportRect(H * IMPACT_SCREEN_CY_RATIO);
    const pt = this.toEffectCoords(sx, sy, vp);
    return this._push('screen', sx, sy, pt.x, pt.y, dx, { ...opts, kind: 'crit' });
  },

  /** 2히트 적 첫 타격 갑옷 벗김 전용 parry 이펙트: 월드 좌표를 320×180 좌표로 변환해 생성 */
  spawnParryWorld(wx, wy, dx = 1, opts = {}) {
    return this.spawnWorld(wx, wy, dx, { ...opts, kind: 'parry' });
  },

  /** 화면 좌표 parry 이펙트 (필요 시 보스/UI 연동용) */
  spawnParryScreen(sx, sy, dx = 1, opts = {}) {
    return this.spawnScreen(sx, sy, dx, { ...opts, kind: 'parry' });
  },

  /** 계단 등반 월드 좌표 (wx, wy) 적 피격 시 320×180 좌표 변환 후 생성 */
  spawnWorld(wx, wy, dx = 1, opts = {}) {
    const zoom = VIEW.isPC ? VIEWPORT_CFG.pcZoom : VIEWPORT_CFG.mobileZoom;
    const anchorRatio = VIEW.isPC ? VIEWPORT_CFG.pcPlayerAnchorY : (1 - VIEWPORT_CFG.playerBottomRatio);
    const anchorX = Math.round(W * 0.5);
    const anchorY = Math.round(H * anchorRatio);
    const ox = Math.round(-S.cam.x + S.cam.punchX);
    const oy = Math.round(-S.cam.y + S.cam.punchY);
    const scr = this.worldToScreen(wx, wy, ox, oy, anchorX, anchorY, zoom);
    const vp = this.getViewportRect(anchorY - 40);
    const pt = this.toEffectCoords(scr.sx, scr.sy, vp);
    return this._push('world', wx, wy, pt.x, pt.y, dx, opts);
  },

  /** 고정 60Hz 틱 업데이트 + 종료된 이펙트 인스턴스 정리 */
  update(dt = PFX_STEP) {
    const list = S.bulletImpacts;
    if (!Array.isArray(list) || list.length === 0) return;
    for (let i = list.length - 1; i >= 0; i--) {
      const item = list[i];
      item.fx.update(dt);
      if (item.fx.done()) list.splice(i, 1);
    }
  },

  /** 120Hz 보간 대상 anchor 목록 (forEachInterpObject 등록용) */
  interpObjects() {
    const list = S.bulletImpacts;
    if (!Array.isArray(list) || list.length === 0) return [];
    const out = [];
    for (let i = 0; i < list.length; i++) out.push(list[i].anchor);
    return out;
  },

  /** 공용 320×180 프레임 합성 → 알파 이진화·32색 PAL 스냅 → 논리 캔버스 출력 */
  _compositeAndBlit(vp) {
    const L = this.ensureLayer();
    const d = L.img.data;
    composite(L.frame, d, null);
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < PFX_ALPHA_CUT) { d[i + 3] = 0; continue; }
      const v = pfxNearestPal(d[i], d[i + 1], d[i + 2]);
      d[i] = (v >> 16) & 255;
      d[i + 1] = (v >> 8) & 255;
      d[i + 2] = v & 255;
      d[i + 3] = 255;
    }
    L.g.putImageData(L.img, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(L.canvas, vp.left, vp.top, vp.drawW, vp.drawH);
    ctx.restore();
  },

  /** 보스 아레나 화면 공간 타격·막타 이펙트 렌더 */
  drawScreen(ox = 0, oy = 0, centerY = H * IMPACT_SCREEN_CY_RATIO) {
    const list = S.bulletImpacts;
    if (!Array.isArray(list) || list.length === 0) return;
    let drawn = false;
    const vp = this.getViewportRect(centerY);
    const L = this.ensureLayer();
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (item.space !== 'screen') continue;
      if (!drawn) { clearFrame(L.frame); drawn = true; }
      const pt = this.toEffectCoords(item.anchor.x + ox, item.anchor.y + oy, vp);
      item.fx.options.x = pt.x;
      item.fx.options.y = pt.y + item.height;
      item.fx.draw(L.frame);
    }
    if (drawn) this._compositeAndBlit(vp);
  },

  /** 계단 등반 월드 공간 적 타격·갑옷 벗김 이펙트 렌더 (카메라 보간과 연동) */
  drawWorld(ox, oy, anchorX, anchorY, zoom) {
    const list = S.bulletImpacts;
    if (!Array.isArray(list) || list.length === 0) return;
    let drawn = false;
    const vp = this.getViewportRect(anchorY - 40);
    const L = this.ensureLayer();
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (item.space !== 'world') continue;
      if (!drawn) { clearFrame(L.frame); drawn = true; }
      const scr = this.worldToScreen(item.anchor.x, item.anchor.y, ox, oy, anchorX, anchorY, zoom);
      const pt = this.toEffectCoords(scr.sx, scr.sy, vp);
      item.fx.options.x = pt.x;
      item.fx.options.y = pt.y + item.height;
      item.fx.draw(L.frame);
    }
    if (drawn) this._compositeAndBlit(vp);
  },

  clear() {
    if (Array.isArray(S.bulletImpacts)) S.bulletImpacts.length = 0;
  },
};

/** 보스 막타(HP 0 처치) 전용 crit-hit 이펙트 핸들 (BulletImpactFX 320×180 공용 프레임 사용) */
const CritHitFX = {
  spawn(sx, sy, dx = 1, opts = {}) { return BulletImpactFX.spawnCrit(sx, sy, dx, opts); },
  update(dt = PFX_STEP) { BulletImpactFX.update(dt); },
  draw(ox = 0, oy = 0) { BulletImpactFX.drawScreen(ox, oy); },
  clear() { BulletImpactFX.clear(); },
};

/** 2히트 적 첫 타격 갑옷 벗김 전용 parry 이펙트 핸들 (BulletImpactFX 320×180 공용 프레임 사용) */
const ParryFX = {
  spawnWorld(wx, wy, dx = 1, opts = {}) { return BulletImpactFX.spawnParryWorld(wx, wy, dx, opts); },
  spawnScreen(sx, sy, dx = 1, opts = {}) { return BulletImpactFX.spawnParryScreen(sx, sy, dx, opts); },
  update(dt = PFX_STEP) { BulletImpactFX.update(dt); },
  drawWorld(ox, oy, anchorX, anchorY, zoom) { BulletImpactFX.drawWorld(ox, oy, anchorX, anchorY, zoom); },
  clear() { BulletImpactFX.clear(); },
};


/**
 * 보스·캐릭터 모션용 변형 그리기: 기준점(발밑) 고정 이동·회전·스케일. save/translate/rotate/scale/restore만 사용.
 * pose = { dx, dy, rot, sx, sy } (논리 px · 라디안 · 배율)
 */
function drawWithPose(pivotX, pivotY, pose, fn) {
  if (!pose) return fn();
  ctx.save();
  ctx.translate(Math.round(pivotX + (pose.dx || 0)), Math.round(pivotY + (pose.dy || 0)));
  if (pose.rot) ctx.rotate(pose.rot);
  if ((pose.sx && pose.sx !== 1) || (pose.sy && pose.sy !== 1)) ctx.scale(pose.sx || 1, pose.sy || 1);
  ctx.translate(-Math.round(pivotX), -Math.round(pivotY));
  ctx.imageSmoothingEnabled = false;
  const r = fn();
  ctx.restore();
  return r;
}

// =====================================================================
// 14. RENDERER (5-LAYER PARALLAX + RAYMAN HERO + BOSS ARENA)
// =====================================================================
// ---------------------------------------------------------------------
// 배경 (방식 B): 0층 바닥 1장 + 25층마다 바뀌는 하늘색(코드) + 공중 패럴랙스 파츠 무한 스폰
//   bg_parts 칸: 0 구름 · 1 학 · 2 산봉우리 · 3 소나무 가지 · 4 도깨비불 · 5 청사초롱
//   bg_parts_dim = 같은 배치의 어두운 원경 톤. 모두 lit:false(광원 재채색 없음), 반투명 없음.
// ---------------------------------------------------------------------
const BG_ZONE_LEN = 25;
const BG_P = { CLOUD: 0, CRANE: 1, MOUNTAIN: 2, PINE: 3, FIRE: 4, LANTERN: 5 };
// 구간: 0 한옥 밤하늘 → 1 단청 궁궐 → 2 일월오봉도 산수 → 3 도깨비불 궁궐 → 반복
const BG_ZONES = [
  { sky: ['ink', 'night', 'blueDark'], stars: true, moon: true, sun: false,
    layers: [
      { p: 0.10, cell: 150, dim: true, parts: [[BG_P.CLOUD, 3]], fill: 0.8 },
      { p: 0.25, cell: 170, dim: false, parts: [[BG_P.CLOUD, 2], [BG_P.CRANE, 2]], fill: 0.7 },
    ] },
  { sky: ['ink', 'night', 'greenDark'], stars: true, moon: false, sun: false,
    layers: [
      { p: 0.10, cell: 140, dim: true, parts: [[BG_P.CLOUD, 2], [BG_P.PINE, 1]], fill: 0.7 },
      { p: 0.40, cell: 190, dim: false, edge: true, parts: [[BG_P.LANTERN, 3], [BG_P.PINE, 2]], fill: 0.85 },
    ] },
  { sky: ['ink', 'night', 'blueDark'], stars: false, moon: true, sun: true,
    layers: [
      { p: 0.08, cell: 120, dim: true, scale: 2, parts: [[BG_P.MOUNTAIN, 1]], fill: 0.9 },
      { p: 0.22, cell: 150, dim: false, parts: [[BG_P.CLOUD, 2], [BG_P.CRANE, 2]], fill: 0.7 },
      { p: 0.45, cell: 220, dim: false, edge: true, parts: [[BG_P.PINE, 1]], fill: 0.7 },
    ] },
  { sky: ['ink', 'violetDark', 'night'], stars: false, moon: false, sun: false,
    layers: [
      { p: 0.10, cell: 150, dim: true, parts: [[BG_P.CLOUD, 2], [BG_P.PINE, 1]], fill: 0.7 },
      { p: 0.30, cell: 120, dim: false, parts: [[BG_P.FIRE, 1]], fill: 0.75 },
      { p: 0.55, cell: 230, dim: false, edge: true, parts: [[BG_P.FIRE, 1], [BG_P.PINE, 1]], fill: 0.6 },
    ] },
];

function bgHash(a, b) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// 하늘 띠는 구간·화면 크기가 바뀔 때만 오프스크린 캔버스에 다시 그림 (매 프레임 수천 번 fillRect 방지)
const skyCache = { key: '', canvas: null };
function drawSkyBands(keys) {
  const key = `${keys.join(',')}|${W}x${H}`;
  if (skyCache.key !== key) {
    const c = skyCache.canvas || document.createElement('canvas');
    c.width = W; c.height = H; // 논리 해상도 1:1 (2px 단위 디더라 RES 확대해도 픽셀 정렬 유지)
    const g = c.getContext('2d');
    const fill = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    // 위 45% · 30% · 나머지 비율의 띠 + 경계마다 12px 3단계 체커 디더 (25%·50%·75%)
    const stops = [0, 0.45, 0.75, 1];
    for (let i = 0; i < keys.length; i++) {
      const y0 = Math.round(H * stops[i]), y1 = Math.round(H * stops[i + 1]);
      fill(0, y0, W, y1 - y0 + 1, PAL[keys[i]]);
    }
    for (let i = 1; i < keys.length; i++) {
      const yb = Math.round(H * stops[i]);
      const up = PAL[keys[i]], down = PAL[keys[i - 1]];
      for (let r = 0; r < 6; r++) {
        const lvlA = r < 2 ? 1 : r < 4 ? 2 : 3; // 경계 위: 아래 색이 25%→75% 스며듦
        const lvlB = r < 2 ? 3 : r < 4 ? 2 : 1; // 경계 아래: 위 색이 75%→25%
        for (let x = 0; x < W; x += 2) {
          const cc = ((x >> 1) + r) & 3;
          if (cc < lvlA) fill(x, yb - 12 + r * 2, 2, 2, up);
          if (cc < lvlB) fill(x, yb + r * 2, 2, 2, down);
        }
      }
    }
    skyCache.canvas = c; skyCache.key = key;
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(skyCache.canvas, 0, 0, W, H);
}

function drawPixelDisc(cx, cy, r, col, rimCol) {
  for (let dy = -r; dy <= r; dy++) {
    const hw = Math.floor(Math.sqrt(r * r - dy * dy));
    rect(cx - hw, cy + dy, hw * 2 + 1, 1, rimCol && Math.abs(dy) > r - 2 ? rimCol : col);
  }
  if (rimCol) {
    for (let dy = -r + 2; dy <= r - 2; dy++) {
      const hw = Math.floor(Math.sqrt(r * r - dy * dy));
      rect(cx - hw, cy + dy, 1, 1, rimCol); rect(cx + hw, cy + dy, 1, 1, rimCol);
    }
  }
}

function drawBackground() {
  const isPC = VIEW.isPC;
  if (S.floor === 0 || S.bgStartY === undefined) S.bgStartY = S.cam.y;
  const rise = Math.max(0, S.bgStartY - S.cam.y); // 시작점 대비 올라간 높이(논리 px)
  const zoneIdx = Math.floor(S.floor / BG_ZONE_LEN) % BG_ZONES.length;
  const zone = BG_ZONES[zoneIdx];

  const feverBg = S.feverTimer > 0;
  drawSkyBands(feverBg ? ['ink', 'redDark', 'redMid'] : zone.sky); // 피버 동안 하늘만 붉게
  if (feverBg) { // 속도감 세로선 (결정적 해시, PAL 불투명)
    for (let i = 0; i < 14; i++) {
      const x = (i * 61 + 17) % W, len = 18 + (i % 4) * 10;
      const y = ((i * 137 + S.tickCount * 6) % (H + 60)) - 30;
      rect(x, y, 2, len, i % 3 === 0 ? PAL.goldMid : PAL.redBright);
    }
  }

  // 별 (캔버스 전체 풀블리드 · 아주 느린 패럴랙스)
  if (zone.stars) {
    const starCount = isPC ? 36 : 32;
    const span = Math.max(120, H);
    for (let i = 0; i < starCount; i++) {
      const y = ((i * 97 + Math.floor(rise * 0.04)) % span);
      rect((i * 73 + 19) % W, y, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1, i % 3 === 0 ? PAL.hanji : PAL.stoneLight);
    }
  }
  // 해·달 (화면 고정 원경)
  const discTop = VIEW.hudTop + (isPC ? 62 : 102);
  if (zone.moon) drawPixelDisc(Math.round(W * (zone.sun ? 0.22 : 0.76)), discTop, isPC ? 16 : 20, PAL.hanji, PAL.stoneLight);
  if (zone.sun) drawPixelDisc(Math.round(W * 0.78), discTop + 6, isPC ? 17 : 22, PAL.redMid, PAL.redBright);

  // 공중 파츠 레이어 (층 높이에 따라 전폭 풀블리드 무한 스폰 · 1.5배 줌 전경에 맞춰 파츠 스케일 상향)
  const t = S.tickCount;
  const partBaseScale = 1; // bg_parts 160px res2 = 논리 80px 1:1
  zone.layers.forEach((L, li) => {
    const sheetFor = (part) => (L.dim || (part !== BG_P.FIRE && part !== BG_P.LANTERN) ? 'bg_parts_dim' : 'bg_parts'); // 광원(도깨비불·초롱)만 원색
    const scale = (L.scale || 1) * partBaseScale;
    const partH = Math.round(80 * scale), partW = Math.round(80 * scale);
    const shift = rise * L.p;
    const k0 = Math.floor((shift - partH) / L.cell) - 1;
    const k1 = Math.ceil((shift + H + partH) / L.cell) + 1;
    const totalW = L.parts.reduce((a, q) => a + q[1], 0);
    const camShiftX = -S.cam.x * L.p * 0.5;
    const wrapW = W + partW * 2;
    for (let k = k0; k <= k1; k++) {
      const seed = zoneIdx * 1000 + li * 100;
      if (bgHash(k, seed + 1) > L.fill) continue;
      let pick = bgHash(k, seed + 2) * totalW, part = L.parts[0][0];
      for (const [pi, w] of L.parts) { if (pick < w) { part = pi; break; } pick -= w; }
      const rx = bgHash(k, seed + 3);
      let x;
      let flip = rx < 0.5;
      if (L.edge || part === BG_P.LANTERN) {
        const left = bgHash(k, seed + 4) < 0.5;
        x = left ? partW * 0.25 : W - partW * 0.25;
        flip = part === BG_P.PINE ? !left : false; // 소나무 가지는 화면 안쪽을 향하게
      } else {
        x = rx * wrapW + camShiftX;
        if (part === BG_P.CRANE) x += (t * (0.25 + rx * 0.35)) * (flip ? 1 : -1); // 학은 천천히 날아감
        x = ((x % wrapW) + wrapW) % wrapW - partW;
      }
      let bottom = H - (k * L.cell - shift) + (part === BG_P.MOUNTAIN ? 0 : (bgHash(k, seed + 5) - 0.5) * 30);
      if (part === BG_P.FIRE) bottom += Math.round(Math.sin(t * 0.05 + k) * 4);
      drawSpriteFrame(sheetFor(part), part, Math.round(x), Math.round(bottom), { scale, flipX: flip, lit: false, cropTop: part === BG_P.LANTERN ? 44 : 0 }); // 청사초롱은 떠다니는 배경 요소라 매달린 끈(상단 44px)을 잘라냄
    }
  });

  // 0층 바닥 (한옥 마을): 좌우 여유 풀블리드 채움 + 시작 시 하단 풍성하게 노출 후 등반에 따라 자연스럽게 하강
  const groundW = 480; // bg_ground 960px res2 = 논리 480px 1:1 고정
  const groundH = Math.round(groundW * (632 / 960));
  const groundDrop = rise * 0.45 + (isPC ? 84 : 28);
  if (groundDrop < groundH + 40) {
    const gx = Math.round(W / 2 + Math.max(-44, Math.min(44, -S.cam.x * 0.08)));
    drawSpriteFrame('bg_ground', 0, gx, Math.round(H + groundDrop), { w: groundW, h: groundH, lit: false });
  }
}

function drawDyingSpeechBubble(cx, cy) {
  const bx = cx - 17, by = cy - 66;
  rect(bx - 2, by - 2, 38, 22, PAL.void);
  rect(bx, by, 34, 18, PAL.white);
  rect(bx + 2, by + 2, 30, 14, PAL.goldHi);
  rect(cx - 3, by + 18, 6, 4, PAL.void);
  rect(cx - 2, by + 18, 4, 3, PAL.white);
  rect(cx - 1, by + 21, 2, 3, PAL.void);
  ctx.font = "12px 'SBEmoji12', 'DazelDS15', monospace";
  ctx.textAlign = 'center';
  ctx.fillStyle = PAL.trapMid;
  ctx.fillText('?!', cx + 1, by + 14);
}

function drawDizzyStars(orbitCx, orbitCy) {
  for (let i = 0; i < 3; i++) {
    const ang = S.tickCount * 0.28 + (i * Math.PI * 2) / 3;
    const ox = Math.round(orbitCx + Math.cos(ang) * 13);
    const oy = Math.round(orbitCy + Math.sin(ang) * 4);
    const outer = i % 2 === 0 ? PAL.goldMid : PAL.goldHi;
    rect(ox - 1, oy - 3, 2, 6, outer);
    rect(ox - 3, oy - 1, 6, 2, outer);
    rect(ox - 1, oy - 1, 2, 2, PAL.white);
  }
}

function drawDyingRaymanHero(sx, sy) {
  const dy = S.dying;
  const cx = Math.round(sx), cy = Math.round(sy);
  const flash = S.player.hitFlash > 0 && S.tickCount % 4 < 2;
  const torsoCol = flash ? PAL.white : PAL.cyanMid;
  const headCol = flash ? PAL.trapMid : PAL.flameHi;
  const shoeCol = S.builds.steelBoots > 0 ? PAL.cyanMid : PAL.trapMid;

  // 모션 시트 hero_dying (0 놀람 · 1·2 허우적 · 3 엎어짐) 우선, 없으면 6포즈 시트 슬롯 5, 그것도 없으면 프로시저럴
  const flailFrame = 1 + ((S.tickCount >> 2) & 1);
  if (dy.kind === 'fall' && dy.phase === 'hang') {
    const flail = (S.tickCount >> 1) & 1;
    const jitterX = (S.tickCount & 1) ? 1 : -1;
    if (drawSpriteFrame('hero_dying', 0, cx + jitterX, cy + 2, { flipX: dy.dir === -1 })
      || drawSpriteFrame('hero', 5, cx + jitterX, cy + 2, { flipX: !!flail })) {
      drawDyingSpeechBubble(cx, cy);
      return;
    }
  } else if (dy.kind === 'knockback' && dy.landed) {
    const dir = dy.dir || -1;
    const squashed = dy.squashTimer > 0;
    const drew = drawSpriteFrame('hero_dying', 3, cx, cy + 2, { flipX: dir === -1, h: squashed ? 40 : undefined })
      || drawSpriteFrame('hero', 5, cx, cy + 2, {
        flipX: dir === -1,
        w: squashed ? 44 : 38,
        h: squashed ? 18 : 24,
      });
    if (drew) {
      drawDizzyStars(cx + dir * 10, cy - (squashed ? 22 : 28));
      return;
    }
  } else {
    const rot = dy.rot & 3;
    const flips = { flipX: rot === 1 || rot === 2, flipY: rot === 2 || rot === 3 };
    if (drawSpriteFrame('hero_dying', flailFrame, cx, cy + 2, flips) || drawSpriteFrame('hero', 5, cx, cy + 2, flips)) {
      return;
    }
  }

  // 1) 방향 실수 1단계: 만화식 허공 정지 (다리 고속 허우적 + 머리 위 픽셀 말풍선 ?!)
  if (dy.kind === 'fall' && dy.phase === 'hang') {
    const flail = (S.tickCount >> 1) & 1; // 2틱마다 고속 좌우 교대
    const jitterX = (S.tickCount & 1) ? 1 : -1;
    // 허우적거리는 신발 2개 (좌우 고속 교대)
    const lx = cx - 10 + (flail ? -4 : 4), ly = cy - (flail ? 12 : 4);
    const rx = cx + 10 + (flail ? 4 : -4), ry = cy - (flail ? 4 : 12);
    rect(lx - 6, ly - 1, 12, 8, PAL.void);
    rect(lx - 5, ly, 10, 4, PAL.trapMid);
    rect(lx - 5, ly + 4, 10, 2, PAL.white);
    rect(rx - 6, ry - 1, 12, 8, PAL.void);
    rect(rx - 5, ry, 10, 4, shoeCol);
    rect(rx - 5, ry + 4, 10, 2, PAL.white);
    // 몸통
    rect(cx - 9 + jitterX, cy - 25, 18, 15, PAL.void);
    rect(cx - 7 + jitterX, cy - 23, 14, 11, torsoCol);
    rect(cx - 5 + jitterX, cy - 21, 10, 4, PAL.white);
    // 놀란 머리 (큰 흰 눈 + O 입)
    const hx = cx - 7 + jitterX, hy = cy - 40;
    rect(hx - 2, hy - 2, 18, 15, PAL.void);
    rect(hx, hy, 14, 11, headCol);
    rect(hx, hy, 14, 3, PAL.trapMid);
    rect(hx + 2, hy + 4, 4, 4, PAL.white);
    rect(hx + 8, hy + 4, 4, 4, PAL.white);
    rect(hx + 3, hy + 5, 2, 2, PAL.void);
    rect(hx + 9, hy + 5, 2, 2, PAL.void);
    rect(hx + 5, hy + 9, 4, 2, PAL.void);
    // 머리 옆에서 허둥대는 흰 장갑 2개
    const gxOff = flail ? 2 : -2;
    rect(cx - 20, cy - 28 + gxOff, 10, 10, PAL.void);
    rect(cx - 19, cy - 27 + gxOff, 8, 8, PAL.white);
    rect(cx + 10, cy - 28 - gxOff, 10, 10, PAL.void);
    rect(cx + 11, cy - 27 - gxOff, 8, 8, PAL.white);
    drawDyingSpeechBubble(cx, cy);
    return;
  }

  // 2) 시간 초과/패배 착지 후: 픽셀 스쿼시(납작 찌그러짐) → 뻗기 + 노랑/흰색 빙글 별
  if (dy.kind === 'knockback' && dy.landed) {
    const dir = dy.dir || -1;
    const squashed = dy.squashTimer > 0;
    if (squashed) {
      // 납작하게 찌그러진 픽셀 스쿼시 프레임 (가로 확대 · 세로 축소)
      rect(cx - 15, cy - 8, 30, 9, PAL.void);
      rect(cx - 13, cy - 6, 26, 5, torsoCol);
      rect(cx - 9, cy - 5, 12, 2, PAL.white);
      const hx = cx + dir * 18;
      rect(hx - 10, cy - 9, 20, 10, PAL.void);
      rect(hx - 8, cy - 7, 16, 6, headCol);
      rect(hx - 8, cy - 7, 16, 2, PAL.trapMid);
      rect(hx - 3, cy - 4, 2, 2, PAL.void);
      rect(hx + 2, cy - 4, 2, 2, PAL.void);
      // 좌우로 쭉 밀려난 신발/장갑
      rect(cx - dir * 20 - 6, cy - 7, 14, 7, PAL.void);
      rect(cx - dir * 20 - 5, cy - 6, 12, 3, shoeCol);
      rect(cx - dir * 20 - 5, cy - 3, 12, 2, PAL.white);
      rect(cx - 12, cy - 13, 10, 6, PAL.void);
      rect(cx - 11, cy - 12, 8, 4, PAL.white);
      rect(cx + 4, cy - 13, 10, 6, PAL.void);
      rect(cx + 5, cy - 12, 8, 4, PAL.white);
    } else {
      // 스쿼시 후 바닥에 뻗은 포즈
      rect(cx - 9, cy - 11, 17, 12, PAL.void);
      rect(cx - 7, cy - 9, 13, 8, torsoCol);
      rect(cx - 5, cy - 7, 6, 3, PAL.white);
      const hx = cx + dir * 14;
      rect(hx - 8, cy - 12, 16, 13, PAL.void);
      rect(hx - 6, cy - 10, 12, 9, headCol);
      rect(hx - 6, cy - 10, 12, 3, PAL.trapMid);
      rect(hx - 3, cy - 5, 2, 2, PAL.void);
      rect(hx + 1, cy - 5, 2, 2, PAL.void);
      const sx1 = cx - dir * 14;
      rect(sx1 - 5, cy - 9, 11, 8, PAL.void);
      rect(sx1 - 4, cy - 8, 9, 4, shoeCol);
      rect(sx1 - 4, cy - 4, 9, 2, PAL.white);
      rect(cx - 4, cy - 18, 9, 8, PAL.void);
      rect(cx - 3, cy - 17, 7, 6, PAL.white);
      rect(cx + dir * 5, cy - 5, 9, 7, PAL.void);
      rect(cx + dir * 6, cy - 4, 7, 5, PAL.white);
    }
    drawDizzyStars(cx + dir * (squashed ? 18 : 14), cy - (squashed ? 19 : 23));
    return;
  }

  // 3) 추락 2단계 또는 핀볼 벽 튕김 공중: 90도 단위 고속 픽셀 회전
  const rot = dy.rot & 3;
  const py = cy - 18;
  // 중심 기준 상대 좌표를 90도 단위 정수 회전: 0=(x,y), 1=(-y,x), 2=(-x,-y), 3=(y,-x)
  const rotPt = (lx, ly) => {
    if (rot === 0) return [cx + lx, py + ly];
    if (rot === 1) return [cx - ly, py + lx];
    if (rot === 2) return [cx - lx, py - ly];
    return [cx + ly, py - lx];
  };
  const drawBox = (lx, ly, w, h, borderCol, fillCol) => {
    const [px, py2] = rotPt(lx, ly);
    const rw = (rot & 1) ? h : w;
    const rh = (rot & 1) ? w : h;
    rect(px - Math.floor(rw / 2) - 2, py2 - Math.floor(rh / 2) - 2, rw + 4, rh + 4, borderCol);
    rect(px - Math.floor(rw / 2), py2 - Math.floor(rh / 2), rw, rh, fillCol);
  };

  // 신발 (추락 시 1짝이 날아갔으면 반대쪽 1짝만 표시)
  drawBox(-9, 12, 10, 6, PAL.void, PAL.trapMid);
  if (!dy.shoeLost) drawBox(10, 10, 10, 6, PAL.void, shoeCol);
  // 몸통
  drawBox(0, 0, 14, 11, PAL.void, torsoCol);
  // 머리
  drawBox(0, -14, 14, 10, PAL.void, headCol);
  const [ex, ey] = rotPt(0, -14);
  rect(ex - 4, ey - 1, 2, 2, PAL.void);
  rect(ex + 2, ey - 1, 2, 2, PAL.void);
  rect(ex - 1, ey + 2, 3, 2, PAL.void);
  // 허우적거리는 흰 장갑 2개
  drawBox(-15, -5, 8, 8, PAL.void, PAL.white);
  drawBox(15, -7, 9, 9, PAL.void, PAL.white);
}

// ---------------------------------------------------------------------
// 주인공 모션 시트 프레임 선택 (hero_idle 4 · hero_jump 3 · hero_punch 4 · hero_kick 4 · hero_hit 2)
// 동작 타이머(animTimer)가 처음 설정된 값을 기억해 진행률(0→1)로 프레임을 고름. 시트가 없으면 null.
// ---------------------------------------------------------------------
const HERO_IDLE_SEQ = [0, 1, 0, 1, 0, 1, 2, 3]; // 숨쉬기 3회 후 부적 스파크 1회
const HERO_IDLE_TICKS = 9;                      // 프레임당 9틱 (60Hz 기준 약 0.15초)

function heroMotionFrame() {
  const pl = S.player;
  const dashPose = S.state === 'AUTO_MOVE' ? LightningDashFX.heroPose() : null;
  if (dashPose) return dashPose;
  if (pl.hitFlash > 0) return { sheet: 'hero_hit', frame: (S.tickCount >> 2) & 1 };
  const st = pl.animState;
  if (st === 'JUMP' || st === 'PUNCH' || st === 'KICK') {
    if (pl._animSeen !== st || pl.animTimer > (pl._animMax || 0)) { pl._animSeen = st; pl._animMax = Math.max(1, pl.animTimer); }
    const p = 1 - pl.animTimer / pl._animMax; // 0: 막 시작 → 1: 끝
    if (st === 'JUMP') return { sheet: 'hero_jump', frame: p < 0.34 ? 0 : p < 0.67 ? 1 : 2 };
    // 펀치·킥: 준비(짧게) → 타격 → 마무리 → 복귀
    const f = p < 0.18 ? 0 : p < 0.55 ? 1 : p < 0.82 ? 2 : 3;
    return { sheet: st === 'PUNCH' ? 'hero_punch' : 'hero_kick', frame: f };
  }
  pl._animSeen = st;
  return { sheet: 'hero_idle', frame: HERO_IDLE_SEQ[Math.floor(S.tickCount / HERO_IDLE_TICKS) % HERO_IDLE_SEQ.length] };
}

function drawRaymanHero(sx, sy, scale = 1) {
  // 게임오버 화면에서도 사망 마지막 자세 유지 (갓이 날아간 뒤 다시 서 있는 모습으로 돌아가지 않게)
  if (S.state === 'DYING' || (S.state === 'GAMEOVER' && S.dying)) {
    drawDyingRaymanHero(sx, sy);
    return;
  }
  const d = S.player.dir;
  const sc = Math.max(0.5, Number(scale) || 1);
  const cx = Math.round(sx + S.player.lungeX + LightningDashFX.auraJolt()), cy = Math.round(sy); // 충전 아우라 jolt 때 1px 떨림
  const bob = Math.round(Math.sin(S.tickCount * 0.16) * 1.5);
  const isPunch = S.player.animState === 'PUNCH';
  const isKick = S.player.animState === 'KICK';
  const isJump = S.player.animState === 'JUMP';
  const motion = heroMotionFrame();
  const hasMotion = !!motion;
  // 모션 시트는 발끝이 칸 바닥선에 맞춰져 있어 킥 들썩임·대기 흔들림을 그림 자체가 표현 (점프만 띄움)
  const yOff = isJump ? -7 : hasMotion ? 0 : isKick ? -4 : bob;

  // 발밑 접지 그림자: 납작한 픽셀 타원 + 가장자리 1px 디더링 (PAL 어두운 음영만, 점프 시 축소)
  const shW = Math.round((isJump ? 22 : 34) * sc);
  const shRows = [0.62, 0.92, 1, 0.72]; // 행별 폭 비율 (양끝 둥글게)
  shRows.forEach((ratio, r) => {
    const w = Math.round(shW * ratio);
    const x0 = cx - Math.round(w / 2), y = cy + r + (S.player.hopArc || 0); // 그림자는 계단 바닥 고정
    rect(x0, y, w, 1, r === 1 || r === 2 ? PAL.void : PAL.bgDark);
    // 가장자리 디더링: 양끝 3px 체크무늬로 반투명 없이 번짐 표현
    for (let i = 0; i < 3; i++) {
      if ((i + r) % 2 === 0) { rect(x0 - 3 + i, y, 1, 1, PAL.bgDark); rect(x0 + w + i, y, 1, 1, PAL.bgDark); }
    }
  });

  // 피버 주인공 불붙음은 pixelfx burning (drawBurn) — 기존 사각 박스 제거

  // 주인공 6포즈 스프라이트 시트 우선 렌더링 (0:IDLE, 1:JUMP, 2:PUNCH, 3:KICK, 4:HIT, 5:DYING)
  const poseIdx = S.player.hitFlash > 0 ? 4 : isPunch ? 2 : isKick ? 3 : isJump ? 1 : 0;
  // 피버 중 본체는 광원 제외(lit:false)해 원래 색 유지 — 금색 광원은 적·배경에만 적용, 본체는 외곽선만 점멸
  const spriteOpts = { flipX: d === -1, ...(sc !== 1 ? { scale: sc } : {}), ...(S.feverTimer > 0 ? { lit: false } : {}) };
  if (S.feverTimer > 0) spriteOpts.lit = false; // 피버 중 본체는 원래 색 (금색 광원 미적용, 외곽선만 점멸)
  // 피버: 본체 발광 대신 1px 픽셀 외곽선만 점멸 (PAL 밝은 색 5프레임 간격 교대)
  if (S.feverTimer > 0) {
    const outlineCols = [PAL.goldBright, PAL.white, PAL.flameMid];
    const oc = outlineCols[Math.floor(S.tickCount / 5) % outlineCols.length];
    const sheet = hasMotion ? motion.sheet : 'hero';
    const frame = hasMotion ? motion.frame : poseIdx;
    [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dx, dy]) => {
      drawSpriteFrame(sheet, frame, cx + dx, cy + yOff + 2 + dy, { ...spriteOpts, silhouette: oc });
    });
  }
  let drewSprite = (hasMotion && drawSpriteFrame(motion.sheet, motion.frame, cx, cy + yOff + 2, spriteOpts))
    || drawSpriteFrame('hero', poseIdx, cx, cy + yOff + 2, spriteOpts);

  // 외부 시트 미로드 시에도 노말 맵 실시간 픽셀 광원 적용 (프로시저럴 레이맨 히어로 1회 베이킹 캐시)
  if (!drewSprite) {
    const steel = S.builds.steelBoots > 0 ? 1 : 0;
    const hit = S.player.hitFlash > 0 ? 1 : 0;
    const key = `proc_hero_${poseIdx}_${steel}_${hit}`;
    const baked = bakeProceduralSprite(key, 70, 44, (pRect) => {
      const bx = 35, by = 42;
      // 뒤쪽 운동화
      pRect(bx - 15, by - 8, 12, 8, PAL.ink);
      pRect(bx - 14, by - 7, 10, 4, PAL.redMid);
      pRect(bx - 14, by - 3, 10, 2, PAL.flash);
      // 앞쪽 운동화 (하이킥 시 전방 확장)
      const fsx = isKick ? bx + 24 : bx + 8;
      const fsy = isKick ? by - 19 : by - 7;
      pRect(fsx - 7, fsy - 2, 14, 9, PAL.ink);
      pRect(fsx - 6, fsy - 1, 12, 5, steel ? PAL.blueBright : PAL.redMid);
      pRect(fsx - 6, fsy + 4, 12, 2, PAL.flash);
      // 몸통
      pRect(bx - 9, by - 24, 18, 15, PAL.ink);
      pRect(bx - 7, by - 22, 14, 11, hit ? PAL.flash : PAL.blueBright);
      pRect(bx - 5, by - 20, 10, 4, PAL.flash);
      // 머리
      const hx = bx - 7 + (isPunch ? 2 : 0), hy = by - 37;
      pRect(hx - 2, hy - 2, 18, 14, PAL.ink);
      pRect(hx, hy, 14, 10, PAL.goldMid);
      pRect(hx, hy, 14, 3, PAL.redMid);
      pRect(hx + 7, hy + 4, 2, 4, PAL.ink);
      pRect(hx + 10, hy + 4, 2, 4, PAL.ink);
      // 뒤쪽 흰 장갑 주먹
      pRect(bx - 18, by - 22, 10, 10, PAL.ink);
      pRect(bx - 17, by - 21, 8, 8, PAL.flash);
      // 앞쪽 흰 장갑 주먹 (펀치 시 전방 돌진)
      const ffx = isPunch ? bx + 27 : bx + 13;
      pRect(ffx - 6, by - 23, 12, 12, PAL.ink);
      pRect(ffx - 5, by - 22, 10, 10, PAL.flash);
    });
    drewSprite = drawLitSprite(baked, cx, cy + yOff + 2, { flipX: d === -1, whiteFlash: false, scale: sc });
  }

  if (!drewSprite) {
    // 2 Floating Red Sneakers (No Legs!)
    const backSX = cx - d * 9, backSY = cy - 7;
    rect(backSX - 6, backSY - 1, 12, 8, PAL.void);
    rect(backSX - 5, backSY, 10, 4, PAL.trapMid);
    rect(backSX - 5, backSY + 4, 10, 2, PAL.white);

    const frontSX = isKick ? cx + d * 24 : cx + d * 8;
    const frontSY = isKick ? cy - 19 : cy - 7;
    rect(frontSX - 7, frontSY - 2, 14, 9, PAL.void);
    rect(frontSX - 6, frontSY - 1, 12, 5, S.builds.steelBoots > 0 ? PAL.cyanMid : PAL.trapMid);
    rect(frontSX - 6, frontSY + 4, 12, 2, PAL.white);

    // Floating Torso
    const tx = cx - 7, ty = cy - 22 + yOff;
    rect(tx - 2, ty - 2, 18, 15, PAL.void);
    rect(tx, ty, 14, 11, S.player.hitFlash > 0 ? PAL.white : PAL.cyanMid);
    rect(tx + 2, ty + 2, 10, 4, PAL.white);

    // Floating Head
    const hx = cx - 7 + (isPunch ? d * 2 : 0), hy = cy - 37 + yOff;
    rect(hx - 2, hy - 2, 18, 14, PAL.void);
    rect(hx, hy, 14, 10, PAL.flameHi);
    rect(hx, hy, 14, 3, PAL.trapMid);
    const ex = d === 1 ? hx + 7 : hx + 2;
    rect(ex, hy + 4, 2, 4, PAL.void); rect(ex + 3, hy + 4, 2, 4, PAL.void);

    // 2 Floating White-Gloved Fists (No Arms!)
    const bfx = cx - d * 13, bfy = cy - 17 + yOff;
    rect(bfx - 5, bfy - 5, 10, 10, PAL.void);
    rect(bfx - 4, bfy - 4, 8, 8, PAL.white);

    const ffx = isPunch ? cx + d * 27 : cx + d * 13;
    const ffy = cy - 17 + yOff;
    rect(ffx - 6, ffy - 6, 12, 12, PAL.void);
    rect(ffx - 5, ffy - 5, 10, 10, PAL.white);
  }

  // 번개 게이지 100% READY 아우라는 LightningDashFX.drawAura(electrified)로 대체 (render에서 도사 앞뒤로 그림)
}

function getBakedProcEnemy(kind, hp, meltedByFever) {
  if (kind === 'crate') {
    return bakeProceduralSprite('proc_enemy_crate', 26, 24, (pRect) => {
      pRect(0, 0, 26, 24, PAL.void);
      pRect(2, 2, 22, 20, PAL.goldBot);
      pRect(4, 4, 18, 16, PAL.woodDark);
      pRect(4, 10, 18, 4, PAL.goldMid);
    });
  }
  if (kind === 'slime') {
    return bakeProceduralSprite('proc_enemy_slime', 26, 19, (pRect) => {
      pRect(0, 0, 26, 19, PAL.void);
      pRect(2, 2, 22, 15, PAL.limeMid);
      pRect(4, 4, 16, 4, PAL.limeHi);
      pRect(7, 7, 3, 4, PAL.void);
      pRect(16, 7, 3, 4, PAL.void);
    });
  }
  if (hp >= 2) {
    return bakeProceduralSprite('proc_enemy_goblin_armored', 34, 38, (pRect) => {
      pRect(0, 0, 4, 6, PAL.white);
      pRect(30, 0, 4, 6, PAL.white);
      pRect(2, 6, 30, 32, PAL.void);
      pRect(4, 8, 26, 28, PAL.steelMid);
      pRect(8, 13, 18, 4, PAL.void);
      pRect(10, 14, 3, 2, PAL.trapMid);
      pRect(21, 14, 3, 2, PAL.trapMid);
    });
  }
  if (meltedByFever) {
    return bakeProceduralSprite('proc_enemy_goblin_fever', 24, 24, (pRect) => {
      pRect(0, 0, 24, 24, PAL.flameMid);
      pRect(2, 2, 20, 20, PAL.flameHi);
    });
  }
  return bakeProceduralSprite('proc_enemy_goblin_broken', 22, 24, (pRect) => {
    pRect(0, 0, 22, 24, PAL.void);
    pRect(2, 2, 18, 20, PAL.mintMid);
    pRect(5, 6, 3, 3, PAL.void);
    pRect(14, 6, 3, 3, PAL.void);
  });
}

function drawEnemyBadge(e, rx, sy, topOff) {
  if (e.kind === 'crate' || e.kind === 'slime') return;
  if (e.hp >= 2) {
    rect(rx - 14, sy - topOff - 19, 28, 12, PAL.void); rect(rx - 13, sy - topOff - 18, 26, 10, PAL.steelMid);
    ctx.font = "11px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.void;
    ctx.fillText('🛡️2', rx, sy - topOff - 10);
  } else if (e.meltedByFever) {
    rect(rx - 18, sy - topOff - 17, 36, 11, PAL.void); rect(rx - 17, sy - topOff - 16, 34, 9, PAL.flameMid);
    ctx.font = "10px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.white;
    ctx.fillText('🔥1HIT', rx, sy - topOff - 9);
  } else {
    ctx.font = "10px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.trapMid;
    ctx.fillText('♥', rx, sy - topOff - 5);
  }
}

function drawEnemy(e, sx, sy) {
  sx = Math.round(sx); sy = Math.round(sy); // 정수 픽셀 정렬
  const rx = sx + Math.round(e.recoilX) + (e.hurtTimer > 0 ? (S.tickCount % 2 === 0 ? 2 : -2) : 0);
  const wFlash = e.whiteFlash > 0;

  // enemies_sheet.png 4슬롯 우선 렌더링 (0:crate 1HIT, 1:slime 1HIT, 2:2HIT 중갑병 투구/방패, 3:갑옷 파쇄 1HP)
  const isBrokenGoblin = e.kind !== 'crate' && e.kind !== 'slime' && e.hp < 2 && !e.meltedByFever;
  const trembleX = isBrokenGoblin ? (S.tickCount % 4 < 2 ? 1 : -1) : 0;
  const enemySlot = e.kind === 'crate' ? 0 : e.kind === 'slime' ? 1 : (e.hp >= 2 ? 2 : 3);
  // 발 기준(하단 중앙) 접지: bottomY = 계단 상판 + 1 고정 → 배율을 키워도 발끝은 계단 위, 머리만 위로 자람
  if (drawSpriteFrame('enemies', enemySlot, rx + trembleX, sy + 1, { whiteFlash: wFlash, scale: MINION_SCALE })) {
    if (wFlash) {
      // 피격 시 불투명 PAL.white 십자 플래시 스트립 (반투명 금지 · 1.5배 몸통 중심에 맞춤)
      rect(rx - minionY(14), sy - minionY(18), minionY(28), 4, PAL.white);
      rect(rx - 2, sy - minionY(30), 4, minionY(28), PAL.white);
    } else {
      drawEnemyBadge(e, rx, sy, minionY(28));
    }
    return;
  }

  // 외부 시트 미로드 시 노말 맵 베이킹 프로시저럴 적 + 실시간 광원 렌더링
  const bakedEnemy = getBakedProcEnemy(e.kind, e.hp, e.meltedByFever);
  if (drawLitSprite(bakedEnemy, rx + trembleX, sy + 2, { whiteFlash: wFlash, scale: MINION_SCALE })) {
    if (!wFlash) drawEnemyBadge(e, rx, sy, minionY(e.hp >= 2 ? 28 : 20));
    return;
  }

  if (e.kind === 'crate') {
    const x = rx - 11, y = sy - 20;
    rect(x - 2, y - 2, 26, 24, wFlash ? PAL.white : PAL.void);
    rect(x, y, 22, 20, wFlash ? PAL.white : PAL.goldBot);
    if (!wFlash) { rect(x + 2, y + 2, 18, 16, PAL.woodDark); rect(x + 2, y + 8, 18, 4, PAL.goldMid); }
    return;
  }
  if (e.kind === 'slime') {
    const x = rx - 11, y = sy - 15;
    rect(x - 2, y - 2, 26, 19, wFlash ? PAL.white : PAL.void);
    rect(x, y, 22, 15, wFlash ? PAL.white : PAL.limeMid);
    if (!wFlash) { rect(x + 2, y + 2, 16, 4, PAL.limeHi); rect(x + 5, y + 5, 3, 4, PAL.void); rect(x + 14, y + 5, 3, 4, PAL.void); }
    return;
  }
  if (e.hp >= 2) {
    // 2-Hit Armored Heavy Goblin
    const x = rx - 13, y = sy - 28;
    rect(x - 2, y - 2, 30, 32, wFlash ? PAL.white : PAL.void);
    rect(x, y, 26, 28, wFlash ? PAL.white : PAL.steelMid);
    if (!wFlash) {
      rect(x - 4, y - 6, 4, 6, PAL.white); rect(x + 26, y - 6, 4, 6, PAL.white);
      rect(x + 4, y + 5, 18, 4, PAL.void); rect(x + 6, y + 6, 3, 2, PAL.trapMid); rect(x + 17, y + 6, 3, 2, PAL.trapMid);
      drawEnemyBadge(e, rx, sy, 28);
    }
  } else if (e.meltedByFever) {
    const x = rx - 10, y = sy - 20;
    rect(x - 2, y - 2, 24, 24, PAL.flameMid);
    rect(x, y, 20, 20, wFlash ? PAL.white : PAL.flameHi);
    drawEnemyBadge(e, rx, sy, 20);
  } else {
    // Armor Broken -> Naked Trembling Goblin
    const sh = S.tickCount % 4 < 2 ? 1 : -1;
    const x = rx + sh - 9, y = sy - 20;
    rect(x - 2, y - 2, 22, 24, wFlash ? PAL.white : PAL.void);
    rect(x, y, 18, 20, wFlash ? PAL.white : PAL.mintMid);
    if (!wFlash) {
      rect(x + 3, y + 4, 3, 3, PAL.void); rect(x + 12, y + 4, 3, 3, PAL.void);
      drawEnemyBadge(e, rx, sy, 20);
    }
  }
}

function drawStair(s, ox, oy, isNext, isTele) {
  const sy = oy + s.y;
  const sw = STAIR_W;
  const hw = Math.floor(sw / 2);
  const sh = STAIR_H;
  if (s.type === 'fork') {
    const lx = ox + s.leftX, rx = ox + s.rightX;
    if (!s.chosen || s.chosen === 'safe') {
      rect(lx - hw - 2, sy - 2, sw + 4, sh + 4, PAL.ink);
      rect(lx - hw, sy, sw, sh, PAL.greenBright);
      rect(lx - hw, sy + 5, sw, sh - 5, PAL.greenMid);
      if (isNext) { ctx.font = "10px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.greenBright; ctx.fillText('💚 안전', lx, sy - 6); }
    }
    if (!s.chosen || s.chosen === 'risk') {
      rect(rx - hw - 2, sy - 2, sw + 4, sh + 4, PAL.ink);
      rect(rx - hw, sy, sw, sh, PAL.goldBright);
      rect(rx - hw, sy + 5, sw, sh - 5, PAL.goldMid);
      if (isNext) { ctx.font = "10px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.goldBright; ctx.fillText('💰 위험', rx, sy - 6); }
    }
    return;
  }

  if (s.type === 'cracked') {
    const baseSx = Math.round(ox + s.x);
    if (s.collapsed) {
      // 붕괴된 금 간 계단: 양쪽 부서진 작은 돌 조각 잔해만 표시
      rect(baseSx - hw, sy + 2, 8, 6, PAL.ink);
      rect(baseSx - hw + 1, sy + 3, 6, 4, PAL.blueDark);
      rect(baseSx + hw - 8, sy + 3, 8, 6, PAL.ink);
      rect(baseSx + hw - 7, sy + 4, 6, 4, PAL.woodDark);
      return;
    }
    const activeCrack = (s.index === S.floor && S.crackedTimer > 0 && S.feverTimer <= 0 && S.state === 'PLAYING') || s.crack > 0;
    const shakeX = activeCrack ? (S.tickCount % 2 === 0 ? 2 : -2) : 0;
    const sx = baseSx + shakeX;
    const crackCol = activeCrack
      ? (S.tickCount % 6 < 3 ? PAL.redBright : PAL.redMid)
      : PAL.ink;
    rect(sx - hw - 2, sy - 2, sw + 4, sh + 4, isTele ? PAL.goldMid : (isNext ? PAL.blueBright : PAL.ink));
    if (!drawSpriteFrame('tiles', 3, sx, sy + sh + 1, { w: sw, h: sh + 2 })) {
      rect(sx - hw, sy, sw, 5, isTele ? PAL.flash : PAL.stoneLight);
      rect(sx - hw, sy + 5, sw, 7, PAL.woodDark);
      rect(sx - hw, sy + 12, sw, sh - 12, PAL.blueDark);
      rect(sx - hw + 4, sy + 2, 9, 2, PAL.woodDark);
      rect(sx + hw - 13, sy + 2, 9, 2, PAL.blueDark);
    }
    // 중앙 지그재그 픽셀 균열선
    rect(sx - 2, sy, 4, 3, crackCol);
    rect(sx, sy + 3, 4, 3, crackCol);
    rect(sx - 3, sy + 6, 5, 3, crackCol);
    rect(sx - 1, sy + 9, 4, 3, crackCol);
    rect(sx - 4, sy + 12, 4, 3, crackCol);
    rect(sx - 9, sy + 2, 4, 2, crackCol);
    rect(sx + 6, sy + 6, 4, 2, crackCol);

    if (s.crack > 0) {
      rect(sx - hw, sy + sh + 3, sw, 5, PAL.ink);
      rect(sx - hw + 1, sy + sh + 4, Math.round((sw - 2) * (1 - s.crack)), 3, crackCol);
    }
    if (s.hourglass) {
      const hy = sy - 14 + Math.round(Math.sin(S.tickCount * 0.16) * 2);
      rect(sx - 8, hy - 8, 16, 16, PAL.ink);
      rect(sx - 6, hy - 6, 12, 3, PAL.goldMid); rect(sx - 6, hy + 3, 12, 3, PAL.goldMid);
      rect(sx - 4, hy - 3, 8, 6, PAL.blueBright);
    }
    if (s.index === S.targetFlagFloor) {
      rect(sx + hw - 4, sy - 28, 2, 28, PAL.flash);
      rect(sx + hw - 2, sy - 28, 22, 12, PAL.redMid);
      ctx.font = "10px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.goldBright;
      ctx.fillText(S.bestFloor > 0 ? `👑 BEST ${S.targetFlagFloor}F` : `👑 GOAL ${S.targetFlagFloor}F`, sx, sy - 33);
    }
    if (isNext) {
      const arrow = s.dirFromPrev === -1 ? '◀' : '▶';
      const ay = sy - 8;
      if (S.showNextArrowHighlight) {
        rect(sx - 14, ay - 18, 28, 20, PAL.goldMid);
        ctx.font = "14px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.ink; ctx.fillText(arrow, sx, ay - 3);
      } else {
        ctx.font = "12px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.blueBright; ctx.fillText(arrow, sx, ay);
      }
    }
    return;
  }

  const sx = ox + s.x + (s.type === 'crumble' && s.crack > 0 ? Math.round((Math.random() - 0.5) * 4) : 0);
  let topC = PAL.hanji, midC = PAL.stoneMid;
  if (isTele) { topC = PAL.flash; midC = PAL.goldMid; }
  else if (s.type === 'gold') { topC = PAL.goldBright; midC = PAL.goldMid; }
  else if (s.type === 'crumble') { topC = PAL.goldMid; midC = PAL.redBright; }

  rect(sx - hw - 2, sy - 2, sw + 4, sh + 4, isNext ? PAL.blueBright : PAL.ink);
  const tileSlot = s.type === 'gold' ? 1 : (s.type === 'crumble' ? 2 : 0);
  if (isTele || !drawSpriteFrame('tiles', tileSlot, sx, sy + sh + 1, { w: sw, h: sh + 2 })) {
    rect(sx - hw, sy, sw, 5, topC);
    rect(sx - hw, sy + 5, sw, sh - 5, midC);
    rect(sx - hw, sy + sh - 2, sw, 2, s.type === 'gold' ? PAL.goldDark : (s.type === 'crumble' ? PAL.redDark : PAL.stoneDark));
  }

  if (s.type === 'crumble' && s.crack > 0) {
    rect(sx - hw, sy + sh + 3, sw, 5, PAL.ink);
    rect(sx - hw + 1, sy + sh + 4, Math.round((sw - 2) * (1 - s.crack)), 3, PAL.redMid);
  }
  // 졸개는 drawStairEnemies() 별도 패스에서 그림 (1.5배 머리가 위 계단 상판에 가려지지 않게)

  if (s.hourglass) {
    const hy = sy - 14 + Math.round(Math.sin(S.tickCount * 0.16) * 2);
    rect(sx - 8, hy - 8, 16, 16, PAL.ink);
    rect(sx - 6, hy - 6, 12, 3, PAL.goldMid); rect(sx - 6, hy + 3, 12, 3, PAL.goldMid);
    rect(sx - 4, hy - 3, 8, 6, PAL.blueBright);
  }
  if (s.index === S.targetFlagFloor) {
    rect(sx + hw - 4, sy - 28, 2, 28, PAL.flash);
    rect(sx + hw - 2, sy - 28, 22, 12, PAL.redMid);
    ctx.font = "10px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.goldBright;
    ctx.fillText(S.bestFloor > 0 ? `👑 BEST ${S.targetFlagFloor}F` : `👑 GOAL ${S.targetFlagFloor}F`, sx, sy - 33);
  }
  if (isNext && !(s.enemy && s.enemy.hp > 0)) drawNextArrow(s, sx, sy);
}

/** 다음 계단 방향 화살표 (졸개가 있으면 1.5배 머리 위로 올림) */
function drawNextArrow(s, sx, sy) {
  {
    const arrow = s.dirFromPrev === -1 ? '◀' : '▶';
    const ay = (s.enemy && s.enemy.hp > 0) ? sy - minionY(40) - 6 : sy - 8;
    if (S.showNextArrowHighlight) {
      rect(sx - 14, ay - 18, 28, 20, PAL.goldMid);
      ctx.font = "14px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.ink; ctx.fillText(arrow, sx, ay - 3);
    } else {
      ctx.font = "12px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.blueBright; ctx.fillText(arrow, sx, ay);
    }
  }
}

/**
 * 졸개 패스: 모든 계단 상판을 그린 뒤 위쪽 계단부터 아래로 그려 앞(화면 아래) 졸개가 뒤 졸개를 덮음.
 * 몬스터 러시(연속 계단 졸개)에서 1.5배 몸이 서로·위 계단과 겹쳐도 깊이 순서가 자연스럽게 유지됨.
 */
function drawStairEnemies(stairs, minI, maxI, ox, oy, nextIdx) {
  for (let i = maxI; i >= minI; i--) {
    const s = stairs[i];
    if (!s || !s.enemy || s.enemy.hp <= 0 || s.type === 'fork' || s.type === 'boss_carpet') continue;
    const sx = Math.round(ox + s.x), sy = Math.round(oy + s.y);
    drawEnemy(s.enemy, sx, sy);
    if (i === nextIdx) drawNextArrow(s, sx, sy);
  }
}

function drawBannerAndBorder() {
  if (S.banner.timer > 0) {
    const bh = S.banner.sub ? 42 : 26;
    const by = VIEW.hudTop + (VIEW.isPC ? 74 : 134);
    rect(10, by, W - 20, bh + 4, PAL.void);
    rect(12, by + 2, W - 24, bh, S.banner.bg);
    ctx.font = "12px 'SBEmoji12', 'DazelDS15', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = S.banner.fg;
    ctx.fillText(S.banner.text, W / 2, by + 20);
    if (S.banner.sub) { ctx.font = "11px 'SBEmoji12', 'DazelDS15', monospace"; ctx.fillText(S.banner.sub, W / 2, by + 37); }
  }
  if (S.borderFlash.timer > 0) {
    const t = 6;
    rect(0, 0, W, t, S.borderFlash.color); rect(0, H - t, W, t, S.borderFlash.color);
    rect(0, 0, t, H, S.borderFlash.color); rect(W - t, 0, t, H, S.borderFlash.color);
  }
}

export { BulletImpactFX, CritHitFX, LightningDashFX, ParryFX, PixelFX, drawWithPose, drawBackground, drawBannerAndBorder, drawEnemy, drawRaymanHero, drawStair, drawStairEnemies };
