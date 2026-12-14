// pixelfx.js — 프로시저럴 이펙트 + 배경·계단·레이맨 히어로·적 렌더러
import { H, PAL, W, ctx, rect } from './palette.js';
import { S } from './game.js';

// =====================================================================
// 4. PROCEDURAL PIXELFX SYSTEM (ZERO EXTERNAL ASSETS)
// =====================================================================
const PixelFX = {
  particles: [],
  rings: [],
  smears: [],
  impacts: [],
  texts: [],
  projectiles: [],

  clear() {
    this.particles.length = 0;
    this.rings.length = 0;
    this.smears.length = 0;
    this.impacts.length = 0;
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
  smear(x, y, dir, isKick) {
    this.smears.push({ x, y, dir, isKick, life: 5 });
  },
  impact(x, y) {
    this.impacts.push({ x, y, life: 5 });
  },
  text(x, y, str, color, big = false) {
    this.texts.push({ x, y, str, color, big, life: big ? 38 : 32 });
  },
  armorShatter(x, y, dir) {
    for (let i = 0; i < 5; i++) {
      this.projectiles.push({
        x, y: y - 14, vx: dir * (2.4 + Math.random() * 2.6) + (Math.random() - 0.5) * 2,
        vy: -3.2 - Math.random() * 2.4, rot: i % 4, kind: 'shard', life: 30,
      });
    }
  },
  flyEnemy(x, y, dir, kind) {
    this.projectiles.push({
      x, y: y - 12, vx: dir * 5.2, vy: -4.8, rot: 0, kind, life: 34,
    });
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
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx; p.y += p.vy; p.vy += (p.grav !== undefined ? p.grav : 0.18); p.life--;
      if (p.life <= 0) this.particles.splice(i, 1);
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
      if (--pr.life <= 0) this.projectiles.splice(i, 1);
    }
  },
  render(ox, oy) {
    this.rings.forEach((r) => {
      const c = r.life > r.maxLife / 2 ? r.colors[0] : r.colors[1];
      ctx.strokeStyle = c; ctx.lineWidth = 3;
      ctx.strokeRect(Math.round(ox + r.x - r.r), Math.round(oy + r.y - r.r), Math.round(r.r * 2), Math.round(r.r * 2));
    });
    this.smears.forEach((s) => {
      const sx = ox + s.x, sy = oy + s.y;
      if (s.isKick) {
        rect(sx + s.dir * 8, sy - 14, 14, 6, PAL.white);
        rect(sx + s.dir * 16, sy - 8, 12, 10, PAL.goldHi);
        rect(sx + s.dir * 10, sy + 2, 10, 6, PAL.flameMid);
      } else {
        rect(sx + s.dir * 8, sy - 6, 22, 8, PAL.white);
        rect(sx + s.dir * 14, sy - 4, 16, 4, PAL.goldHi);
      }
    });
    this.impacts.forEach((im) => {
      const ix = ox + im.x, iy = oy + im.y;
      rect(ix - 14, iy - 3, 28, 6, PAL.white);
      rect(ix - 3, iy - 14, 6, 28, PAL.white);
      rect(ix - 8, iy - 8, 16, 16, PAL.goldHi);
    });
    this.projectiles.forEach((pr) => {
      const px = ox + pr.x, py = oy + pr.y;
      if (pr.kind === 'shard') {
        const w = pr.rot % 2 === 0 ? 10 : 6;
        const h = pr.rot % 2 === 0 ? 6 : 10;
        rect(px - w / 2 - 1, py - h / 2 - 1, w + 2, h + 2, PAL.void);
        rect(px - w / 2, py - h / 2, w, h, PAL.steelMid);
      } else if (pr.kind === 'stone') {
        const w = pr.rot % 2 === 0 ? 8 : 6;
        const h = pr.rot % 2 === 0 ? 6 : 8;
        rect(px - w / 2 - 1, py - h / 2 - 1, w + 2, h + 2, PAL.void);
        rect(px - w / 2, py - h / 2, w, h, pr.col || PAL.woodDark);
      } else if (pr.kind === 'shoe') {
        const horiz = pr.rot % 2 === 0;
        const w = horiz ? 12 : 7;
        const h = horiz ? 7 : 12;
        const col = pr.steel ? PAL.cyanMid : PAL.trapMid;
        rect(px - w / 2 - 1, py - h / 2 - 1, w + 2, h + 2, PAL.void);
        rect(px - w / 2, py - h / 2, w, h, col);
        if (horiz) rect(px - w / 2, pr.rot === 0 ? py + 1 : py - h / 2, w, 2, PAL.white);
        else rect(pr.rot === 1 ? px + 1 : px - w / 2, py - h / 2, 2, h, PAL.white);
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
      ctx.font = t.big ? "900 15px 'Galmuri11', monospace" : "bold 12px 'Galmuri11', monospace";
      ctx.textAlign = 'center';
      ctx.fillStyle = PAL.void;
      ctx.fillText(t.str, Math.round(ox + t.x) + 1, Math.round(oy + t.y) + 1);
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, Math.round(ox + t.x), Math.round(oy + t.y));
    });
  },
};

// =====================================================================
// 14. RENDERER (5-LAYER PARALLAX + RAYMAN HERO + BOSS ARENA)
// =====================================================================
function drawBackground() {
  const isClouds = S.floor >= 25 && S.floor < 50;
  const isSpace = S.floor >= 50;
  rect(0, 0, W, H, isSpace ? PAL.void : isClouds ? PAL.trapBot : PAL.bgDark);
  if (isClouds) rect(0, H - 220, W, 110, PAL.goldBot);

  // Stars & Moon
  for (let i = 0; i < 20; i++) {
    rect((i * 73 + 19) % W, ((i * 97 + Math.floor(S.floor * 0.8)) % (H - 120)) + 40, 2, 2, isSpace ? PAL.white : PAL.stairMid);
  }
  rect(270, 108, 36, 36, isClouds ? PAL.goldMid : PAL.bgLight);
  rect(278, 116, 20, 20, isClouds ? PAL.goldHi : PAL.stairMid);

  // Far & Mid Parallax
  const farX = Math.floor(-S.cam.x * 0.12);
  for (let i = -2; i < 6; i++) {
    const bx = ((i * 110 + farX) % (W + 220)) - 80;
    rect(bx, H - 170, 84, 170, isClouds ? PAL.goldBot : PAL.bgMid);
  }
  const midX = Math.floor(-S.cam.x * 0.28);
  for (let i = -2; i < 7; i++) {
    const bx = ((i * 84 + midX) % (W + 168)) - 60;
    rect(bx, H - 100, 56, 100, isClouds ? PAL.flameMid : PAL.bgLight);
  }
}

function drawDyingRaymanHero(sx, sy) {
  const dy = S.dying;
  const cx = Math.round(sx), cy = Math.round(sy);
  const flash = S.player.hitFlash > 0 && S.tickCount % 4 < 2;
  const torsoCol = flash ? PAL.white : PAL.cyanMid;
  const headCol = flash ? PAL.trapMid : PAL.flameHi;
  const shoeCol = S.builds.steelBoots > 0 ? PAL.cyanMid : PAL.trapMid;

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
    // 머리 위 픽셀 말풍선 ?!
    const bx = cx - 17, by = cy - 66;
    rect(bx - 2, by - 2, 38, 22, PAL.void);
    rect(bx, by, 34, 18, PAL.white);
    rect(bx + 2, by + 2, 30, 14, PAL.goldHi);
    rect(cx - 3, by + 18, 6, 4, PAL.void);
    rect(cx - 2, by + 18, 4, 3, PAL.white);
    rect(cx - 1, by + 21, 2, 3, PAL.void);
    ctx.font = "900 12px 'Galmuri11', monospace";
    ctx.textAlign = 'center';
    ctx.fillStyle = PAL.trapMid;
    ctx.fillText('?!', cx + 1, by + 14);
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
    // 머리 위 빙글빙글 도는 노랑/흰색(PAL) 픽셀 별 3개
    const orbitCx = cx + dir * (squashed ? 18 : 14);
    const orbitCy = cy - (squashed ? 19 : 23);
    for (let i = 0; i < 3; i++) {
      const ang = S.tickCount * 0.28 + (i * Math.PI * 2) / 3;
      const ox = Math.round(orbitCx + Math.cos(ang) * 13);
      const oy = Math.round(orbitCy + Math.sin(ang) * 4);
      const outer = i % 2 === 0 ? PAL.goldMid : PAL.goldHi;
      rect(ox - 1, oy - 3, 2, 6, outer);
      rect(ox - 3, oy - 1, 6, 2, outer);
      rect(ox - 1, oy - 1, 2, 2, PAL.white);
    }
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

function drawRaymanHero(sx, sy) {
  if (S.state === 'DYING') {
    drawDyingRaymanHero(sx, sy);
    return;
  }
  const d = S.player.dir;
  const cx = Math.round(sx + S.player.lungeX), cy = Math.round(sy);
  const bob = Math.round(Math.sin(S.tickCount * 0.16) * 1.5);
  const isPunch = S.player.animState === 'PUNCH';
  const isKick = S.player.animState === 'KICK';
  const isJump = S.player.animState === 'JUMP';
  const yOff = isJump ? -7 : isKick ? -4 : bob;

  if (S.feverTimer > 0) {
    rect(cx - 18, cy - 38 + yOff, 36, 38, PAL.flameMid);
    rect(cx - 14, cy - 34 + yOff, 28, 30, PAL.goldMid);
  }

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

  // 번개 게이지 100% READY 시 캐릭터 주변 픽셀 전기 스파크 표시 (시선을 아래로 내리지 않아도 인지 가능)
  if (S.state === 'PLAYING' && S.lightningGauge >= 100) {
    const phase = (S.tickCount >> 2) & 3;
    const spPts = [
      [-19, -34, PAL.goldHi], [17, -28, PAL.cyanMid],
      [19, -10, PAL.white], [-18, -14, PAL.cyanMid],
    ];
    const [ax, ay, ac] = spPts[phase];
    const [bx, by, bc] = spPts[(phase + 2) & 3];
    rect(cx + ax, cy + ay + yOff, 4, 2, ac);
    rect(cx + ax + 2, cy + ay + 2 + yOff, 2, 4, PAL.white);
    rect(cx + bx, cy + by + yOff, 2, 4, bc);
    rect(cx + bx - 2, cy + by + 2 + yOff, 4, 2, PAL.goldHi);
  }
}

function drawEnemy(e, sx, sy) {
  const rx = sx + Math.round(e.recoilX) + (e.hurtTimer > 0 ? (S.tickCount % 2 === 0 ? 2 : -2) : 0);
  const wFlash = e.whiteFlash > 0;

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
      rect(rx - 14, y - 19, 28, 12, PAL.void); rect(rx - 13, y - 18, 26, 10, PAL.steelMid);
      ctx.font = "bold 9px 'Galmuri7', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.void;
      ctx.fillText('🛡️2', rx, y - 10);
    }
  } else if (e.meltedByFever) {
    const x = rx - 10, y = sy - 20;
    rect(x - 2, y - 2, 24, 24, PAL.flameMid);
    rect(x, y, 20, 20, wFlash ? PAL.white : PAL.flameHi);
    rect(rx - 18, y - 17, 36, 11, PAL.void); rect(rx - 17, y - 16, 34, 9, PAL.flameMid);
    ctx.font = "bold 8px 'Galmuri7', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.white;
    ctx.fillText('🔥1HIT', rx, y - 9);
  } else {
    // Armor Broken -> Naked Trembling Goblin
    const sh = S.tickCount % 4 < 2 ? 1 : -1;
    const x = rx + sh - 9, y = sy - 20;
    rect(x - 2, y - 2, 22, 24, wFlash ? PAL.white : PAL.void);
    rect(x, y, 18, 20, wFlash ? PAL.white : PAL.mintMid);
    if (!wFlash) {
      rect(x + 3, y + 4, 3, 3, PAL.void); rect(x + 12, y + 4, 3, 3, PAL.void);
      ctx.font = "bold 10px 'Galmuri11', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.trapMid;
      ctx.fillText('♥', rx, y - 5);
    }
  }
}

function drawStair(s, ox, oy, isNext, isTele) {
  const sy = oy + s.y;
  if (s.type === 'fork') {
    const lx = ox + s.leftX, rx = ox + s.rightX;
    if (!s.chosen || s.chosen === 'safe') {
      rect(lx - 24, sy - 2, 48, 18, PAL.void); rect(lx - 22, sy, 44, 14, PAL.mintMid);
      if (isNext) { ctx.font = "bold 10px 'Galmuri11', sans-serif"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.mintMid; ctx.fillText('💚 안전', lx, sy - 6); }
    }
    if (!s.chosen || s.chosen === 'risk') {
      rect(rx - 24, sy - 2, 48, 18, PAL.void); rect(rx - 22, sy, 44, 14, PAL.goldMid);
      if (isNext) { ctx.font = "bold 10px 'Galmuri11', sans-serif"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.goldHi; ctx.fillText('💰 위험', rx, sy - 6); }
    }
    return;
  }

  if (s.type === 'cracked') {
    const baseSx = Math.round(ox + s.x);
    if (s.collapsed) {
      // 붕괴된 금 간 계단: 양쪽 부서진 작은 돌 조각 잔해만 표시
      rect(baseSx - 22, sy + 2, 7, 6, PAL.void);
      rect(baseSx - 21, sy + 3, 5, 4, PAL.bgMid);
      rect(baseSx + 15, sy + 3, 7, 6, PAL.void);
      rect(baseSx + 16, sy + 4, 5, 4, PAL.woodDark);
      return;
    }
    const activeCrack = (s.index === S.floor && S.crackedTimer > 0 && S.feverTimer <= 0 && S.state === 'PLAYING') || s.crack > 0;
    const shakeX = activeCrack ? (S.tickCount % 2 === 0 ? 2 : -2) : 0;
    const sx = baseSx + shakeX;
    const crackCol = activeCrack
      ? (S.tickCount % 6 < 3 ? PAL.flameMid : PAL.trapMid)
      : PAL.void;
    // 갈라진 석재/목재 톤 (#9fb4c7 상판 · #6e3d19 중판 · #2a2052 하단 그림자)
    rect(sx - 24, sy - 2, 48, 18, isTele ? PAL.goldMid : (isNext ? PAL.cyanMid : PAL.void));
    rect(sx - 22, sy, 44, 5, isTele ? PAL.white : PAL.steelMid);
    rect(sx - 22, sy + 5, 44, 6, PAL.woodDark);
    rect(sx - 22, sy + 11, 44, 3, PAL.bgMid);
    // 상판 양쪽 석재/목재 결 디테일
    rect(sx - 18, sy + 2, 8, 2, PAL.woodDark);
    rect(sx + 10, sy + 2, 8, 2, PAL.bgMid);
    // 중앙 지그재그 픽셀 균열선 (#0f0c1d → 착지 시 #ff7a29 / #ff3b6b 고속 점멸)
    rect(sx - 2, sy, 4, 3, crackCol);
    rect(sx, sy + 3, 4, 3, crackCol);
    rect(sx - 3, sy + 6, 5, 3, crackCol);
    rect(sx - 1, sy + 9, 4, 3, crackCol);
    rect(sx - 4, sy + 12, 4, 2, crackCol);
    rect(sx - 8, sy + 2, 4, 2, crackCol);
    rect(sx + 5, sy + 6, 4, 2, crackCol);

    if (s.crack > 0) {
      rect(sx - 22, sy + 17, 44, 5, PAL.void);
      rect(sx - 21, sy + 18, Math.round(42 * (1 - s.crack)), 3, crackCol);
    }
    if (s.hourglass) {
      const hy = sy - 14 + Math.round(Math.sin(S.tickCount * 0.16) * 2);
      rect(sx - 8, hy - 8, 16, 16, PAL.void);
      rect(sx - 6, hy - 6, 12, 3, PAL.goldMid); rect(sx - 6, hy + 3, 12, 3, PAL.goldMid);
      rect(sx - 4, hy - 3, 8, 6, PAL.cyanMid);
    }
    if (s.index === S.targetFlagFloor) {
      rect(sx + 18, sy - 28, 2, 28, PAL.white);
      rect(sx + 20, sy - 28, 22, 12, PAL.trapMid);
      ctx.font = "bold 10px 'Galmuri11', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.goldHi;
      ctx.fillText(S.bestFloor > 0 ? `👑 BEST ${S.targetFlagFloor}F` : `👑 GOAL ${S.targetFlagFloor}F`, sx, sy - 33);
    }
    if (isNext) {
      const arrow = s.dirFromPrev === -1 ? '◀' : '▶';
      const ay = sy - 8;
      if (S.showNextArrowHighlight) {
        rect(sx - 14, ay - 18, 28, 20, PAL.goldMid);
        ctx.font = "bold 14px 'Galmuri11', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.void; ctx.fillText(arrow, sx, ay - 3);
      } else {
        ctx.font = "bold 12px 'Galmuri11', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.cyanMid; ctx.fillText(arrow, sx, ay);
      }
    }
    return;
  }

  const sx = ox + s.x + (s.type === 'crumble' && s.crack > 0 ? Math.round((Math.random() - 0.5) * 4) : 0);
  let topC = PAL.stairTop, midC = PAL.stairMid;
  if (isTele) { topC = PAL.white; midC = PAL.goldMid; }
  else if (s.type === 'gold') { topC = PAL.goldHi; midC = PAL.goldMid; }
  else if (s.type === 'crumble') { topC = PAL.flameHi; midC = PAL.flameMid; }

  rect(sx - 24, sy - 2, 48, 18, isNext ? PAL.cyanMid : PAL.void);
  rect(sx - 22, sy, 44, 5, topC);
  rect(sx - 22, sy + 5, 44, 9, midC);

  if (s.type === 'crumble' && s.crack > 0) {
    rect(sx - 22, sy + 17, 44, 5, PAL.void);
    rect(sx - 21, sy + 18, Math.round(42 * (1 - s.crack)), 3, PAL.trapMid);
  }
  if (s.enemy && s.enemy.hp > 0) drawEnemy(s.enemy, sx, sy);

  if (s.hourglass) {
    const hy = sy - 14 + Math.round(Math.sin(S.tickCount * 0.16) * 2);
    rect(sx - 8, hy - 8, 16, 16, PAL.void);
    rect(sx - 6, hy - 6, 12, 3, PAL.goldMid); rect(sx - 6, hy + 3, 12, 3, PAL.goldMid);
    rect(sx - 4, hy - 3, 8, 6, PAL.cyanMid);
  }
  if (s.index === S.targetFlagFloor) {
    rect(sx + 18, sy - 28, 2, 28, PAL.white);
    rect(sx + 20, sy - 28, 22, 12, PAL.trapMid);
    ctx.font = "bold 10px 'Galmuri11', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.goldHi;
    ctx.fillText(S.bestFloor > 0 ? `👑 BEST ${S.targetFlagFloor}F` : `👑 GOAL ${S.targetFlagFloor}F`, sx, sy - 33);
  }
  if (isNext) {
    const arrow = s.dirFromPrev === -1 ? '◀' : '▶';
    const ay = (s.enemy && s.enemy.hp > 0) ? sy - 46 : sy - 8;
    if (S.showNextArrowHighlight) {
      rect(sx - 14, ay - 18, 28, 20, PAL.goldMid);
      ctx.font = "bold 14px 'Galmuri11', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.void; ctx.fillText(arrow, sx, ay - 3);
    } else {
      ctx.font = "bold 12px 'Galmuri11', monospace"; ctx.textAlign = 'center'; ctx.fillStyle = PAL.cyanMid; ctx.fillText(arrow, sx, ay);
    }
  }
}

function drawBannerAndBorder() {
  if (S.banner.timer > 0) {
    const bh = S.banner.sub ? 42 : 26;
    rect(10, 134, W - 20, bh + 4, PAL.void);
    rect(12, 136, W - 24, bh, S.banner.bg);
    ctx.font = "bold 12px 'Galmuri11', sans-serif"; ctx.textAlign = 'center'; ctx.fillStyle = S.banner.fg;
    ctx.fillText(S.banner.text, W / 2, 154);
    if (S.banner.sub) { ctx.font = "bold 11px 'Galmuri11', sans-serif"; ctx.fillText(S.banner.sub, W / 2, 171); }
  }
  if (S.borderFlash.timer > 0) {
    const t = 6;
    rect(0, 0, W, t, S.borderFlash.color); rect(0, H - t, W, t, S.borderFlash.color);
    rect(0, 0, t, H, S.borderFlash.color); rect(W - t, 0, t, H, S.borderFlash.color);
  }
}

export { PixelFX, drawBackground, drawBannerAndBorder, drawRaymanHero, drawStair };
