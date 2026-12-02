// CINDER LOOP — drawing.
// render.js: everything the player sees. A pre-rendered desert background,
// the asphalt circuit with red/white curbs, the chequered finish line and
// nitro pads, the cars, dust and skid marks, and the HUD (lap, position,
// speed, time, minimap) plus the title, countdown and results screens.
// It only draws; the race state lives in cars.js.

import { RACE, TRACK } from './config.js';
import { mulberry32, range } from './random.js';
import { TRACK_BOUNDS, TRACK_LENGTH, finishLine, pointAt } from './track.js';
import { formatMs, speedKmh } from './cars.js';

const SAMPLES = 720;

// ---- track geometry, sampled once ---------------------------------------

const centre = [];
const leftEdge = [];
const rightEdge = [];
for (let i = 0; i < SAMPLES; i++) {
  const s = i / SAMPLES;
  const p = pointAt(s);
  centre.push([p.x, p.y]);
  const nx = -Math.sin(p.heading);
  const ny = Math.cos(p.heading);
  const hw = TRACK.roadHalfWidth;
  leftEdge.push([p.x + nx * hw, p.y + ny * hw]);
  rightEdge.push([p.x - nx * hw, p.y - ny * hw]);
}

function strokePolyline(ctx, pts, close = true) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  if (close) ctx.closePath();
  ctx.stroke();
}

// ---- background: desert, pre-rendered once -------------------------------

let background = null;

export function buildBackground(seed = 7) {
  const rng = mulberry32(seed);
  const w = Math.ceil(TRACK_BOUNDS.maxX - TRACK_BOUNDS.minX);
  const h = Math.ceil(TRACK_BOUNDS.maxY - TRACK_BOUNDS.minY);
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d');
  const grad = g.createLinearGradient(0, 0, w * 0.4, h);
  grad.addColorStop(0, '#c98f4e');
  grad.addColorStop(0.55, '#bd8342');
  grad.addColorStop(1, '#a9713a');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  // Sand speckles.
  for (let i = 0; i < 5200; i++) {
    const x = range(rng, 0, w);
    const y = range(rng, 0, h);
    g.fillStyle = rng() > 0.5 ? 'rgba(255,220,160,0.10)' : 'rgba(90,50,20,0.10)';
    g.fillRect(x, y, range(rng, 1, 3), range(rng, 1, 3));
  }
  // Dune swells: big soft arcs that never touch the road.
  for (let i = 0; i < 26; i++) {
    const x = range(rng, 0, w);
    const y = range(rng, 0, h);
    const r = range(rng, 90, 260);
    g.strokeStyle = 'rgba(140,90,40,0.16)';
    g.lineWidth = range(rng, 18, 46);
    g.beginPath();
    g.arc(x, y, r, range(rng, 0, 3), range(rng, 3, 6.2));
    g.stroke();
  }
  // Cacti, rocks and tyre stacks scattered away from the asphalt.
  const ox = -TRACK_BOUNDS.minX;
  const oy = -TRACK_BOUNDS.minY;
  for (let i = 0; i < 90; i++) {
    const x = range(rng, 40, w - 40);
    const y = range(rng, 40, h - 40);
    if (nearRoad(x + TRACK_BOUNDS.minX, y + TRACK_BOUNDS.minY)) continue;
    const kind = rng();
    if (kind < 0.4) drawCactus(g, x, y, range(rng, 0.7, 1.3));
    else if (kind < 0.75) drawRock(g, x, y, range(rng, 6, 16));
    else drawTyres(g, x, y);
  }
  // Grandstand beside the start straight.
  const start = pointAt(0);
  const gx = start.x + ox + 40;
  const gy = start.y + oy - 190;
  g.save();
  g.translate(gx, gy);
  g.fillStyle = '#5b3a1e';
  g.fillRect(-110, -10, 220, 60);
  g.fillStyle = '#e8e4da';
  for (let r = 0; r < 3; r++) {
    g.fillRect(-100 + r * 4, -34 + r * 12, 200 - r * 8, 10);
  }
  for (let i = 0; i < 24; i++) {
    g.fillStyle = ['#e5484d', '#3e9bff', '#f5c542', '#7ee787', '#e8e4da'][i % 5];
    g.fillRect(-96 + (i % 12) * 16, -30 + Math.floor(i / 12) * 12, 8, 8);
  }
  g.restore();
  background = { canvas: cv, ox, oy };
  return background;
}

function nearRoad(wx, wy) {
  // True when a world point is within 130 of the centreline.
  for (let i = 0; i < SAMPLES; i += 6) {
    const dx = centre[i][0] - wx;
    const dy = centre[i][1] - wy;
    if (dx * dx + dy * dy < 130 * 130) return true;
  }
  return false;
}

function drawCactus(g, x, y, s) {
  g.strokeStyle = '#3f7a34';
  g.lineWidth = 7 * s;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x, y - 34 * s);
  g.moveTo(x, y - 16 * s);
  g.lineTo(x - 12 * s, y - 16 * s);
  g.lineTo(x - 12 * s, y - 26 * s);
  g.moveTo(x, y - 22 * s);
  g.lineTo(x + 12 * s, y - 22 * s);
  g.lineTo(x + 12 * s, y - 32 * s);
  g.stroke();
}

function drawRock(g, x, y, r) {
  g.fillStyle = '#8a6a4a';
  g.beginPath();
  g.ellipse(x, y, r, r * 0.7, r, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255,230,190,0.25)';
  g.beginPath();
  g.ellipse(x - r * 0.25, y - r * 0.25, r * 0.5, r * 0.3, 0, 0, Math.PI * 2);
  g.fill();
}

function drawTyres(g, x, y) {
  for (let i = 0; i < 3; i++) {
    g.fillStyle = '#22242a';
    g.beginPath();
    g.arc(x + i * 4 - 4, y - i * 7, 9, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#3a3d46';
    g.beginPath();
    g.arc(x + i * 4 - 4, y - i * 7, 4, 0, Math.PI * 2);
    g.fill();
  }
}

// ---- particles and skid marks -------------------------------------------

const particles = [];
const skids = [];

export function addDust(x, y, n = 1) {
  for (let i = 0; i < n; i++) {
    particles.push({
      kind: 'dust', x: x + (Math.random() - 0.5) * 14, y: y + (Math.random() - 0.5) * 14,
      vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30,
      r: 3 + Math.random() * 5, life: 0.7, max: 0.7,
    });
  }
  if (particles.length > 320) particles.splice(0, particles.length - 320);
}

export function addSmoke(x, y) {
  particles.push({
    kind: 'smoke', x, y,
    vx: (Math.random() - 0.5) * 24, vy: (Math.random() - 0.5) * 24,
    r: 4 + Math.random() * 4, life: 0.9, max: 0.9,
  });
}

export function addSpark(x, y) {
  particles.push({
    kind: 'spark', x, y,
    vx: (Math.random() - 0.5) * 260, vy: (Math.random() - 0.5) * 260,
    r: 2, life: 0.3, max: 0.3,
  });
}

export function addSkid(x, y, angle) {
  skids.push({ x, y, angle, life: 5 });
  if (skids.length > 420) skids.shift();
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.r += dt * 9;
    if (p.life <= 0) particles.splice(i, 1);
  }
  for (let i = skids.length - 1; i >= 0; i--) {
    skids[i].life -= dt;
    if (skids[i].life <= 0) skids.splice(i, 1);
  }
}

// ---- the frame ------------------------------------------------------------

export function drawWorld(ctx, race, camera, dt) {
  updateParticles(dt);
  if (!background) buildBackground(7);
  const { canvas, ox, oy } = background;
  ctx.drawImage(canvas, TRACK_BOUNDS.minX, TRACK_BOUNDS.minY);

  // Asphalt: wide dark stroke, then a narrower lighter one.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#33373f';
  ctx.lineWidth = TRACK.roadHalfWidth * 2 + 8;
  strokePolyline(ctx, centre);
  ctx.strokeStyle = '#434956';
  ctx.lineWidth = TRACK.roadHalfWidth * 2;
  strokePolyline(ctx, centre);
  // Centre dashes.
  ctx.strokeStyle = 'rgba(245,197,66,0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([30, 46]);
  strokePolyline(ctx, centre);
  ctx.setLineDash([]);
  // Curbs: alternating red and white dashes on both edges.
  for (const edge of [leftEdge, rightEdge]) {
    ctx.strokeStyle = '#d23b3b';
    ctx.lineWidth = TRACK.curbWidth;
    ctx.setLineDash([26, 26]);
    strokePolyline(ctx, edge);
    ctx.strokeStyle = '#f2ede2';
    ctx.setLineDash([26, 26]);
    ctx.lineDashOffset = 26;
    strokePolyline(ctx, edge);
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
  }
  // White edge lines just inside the curbs.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 3;
  for (const edge of [leftEdge, rightEdge]) strokePolyline(ctx, edge);

  drawNitroPads(ctx);
  drawFinishLine(ctx);

  // Skid marks, then particles, then the cars (player last, on top).
  for (const s of skids) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    ctx.fillStyle = `rgba(20,16,12,${0.35 * (s.life / 5)})`;
    ctx.fillRect(-9, -2, 18, 4);
    ctx.restore();
  }
  for (const p of particles) {
    const a = p.life / p.max;
    if (p.kind === 'dust') ctx.fillStyle = `rgba(214,178,128,${0.55 * a})`;
    else if (p.kind === 'smoke') ctx.fillStyle = `rgba(200,200,205,${0.5 * a})`;
    else ctx.fillStyle = `rgba(255,180,60,${a})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const order = [...race.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const car of order) drawCar(ctx, car);

  void camera;
}

function drawNitroPads(ctx) {
  const pads = [0.12, 0.46, 0.68, 0.88];
  for (const at of pads) {
    const p = pointAt(at);
    const nx = -Math.sin(p.heading);
    const ny = Math.cos(p.heading);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.heading);
    ctx.fillStyle = 'rgba(64,224,208,0.85)';
    ctx.beginPath();
    ctx.moveTo(-14, -30);
    ctx.lineTo(0, -14);
    ctx.lineTo(-14, 2);
    ctx.lineTo(-14, -30);
    ctx.moveTo(2, -30);
    ctx.lineTo(16, -14);
    ctx.lineTo(2, 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,60,60,0.9)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-40, -34, 80, 40);
    ctx.restore();
    void nx;
    void ny;
  }
}

function drawFinishLine(ctx) {
  const f = finishLine();
  const cols = 12;
  const rows = 2;
  const dx = (f.x2 - f.x1) / cols;
  const dy = (f.y2 - f.y1) / cols;
  const wx = -Math.sin(f.heading) * 7;
  const wy = Math.cos(f.heading) * 7;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const even = (r + c) % 2 === 0;
      ctx.fillStyle = even ? '#f5f2ea' : '#14161a';
      const x = f.x1 + dx * c + wx * r;
      const y = f.y1 + dy * c + wy * r;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx, y + dy);
      ctx.lineTo(x + dx + wx, y + dy + wy);
      ctx.lineTo(x + wx, y + wy);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(3, 5, 22, 12, car.heading, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(car.heading);
  // Wheels: the fronts turn with the steering.
  ctx.fillStyle = '#141519';
  const wy = 11;
  const wx = 11;
  for (const [x, y, turn] of [[wx, -wy, car.steerVisual], [wx, wy, car.steerVisual], [-wx, -wy, 0], [-wx, wy, 0]]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn * 0.4);
    ctx.fillRect(-6, -3.5, 12, 7);
    ctx.restore();
  }
  // Body.
  ctx.fillStyle = car.color;
  roundRect(ctx, -19, -10, 38, 20, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Nose stripe for the player, roof stripe for rivals.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  if (car.isPlayer) ctx.fillRect(8, -2, 10, 4);
  else ctx.fillRect(-4, -2, 8, 4);
  // Windshield and rear window.
  ctx.fillStyle = '#1d2733';
  roundRect(ctx, 5, -7, 8, 14, 2);
  ctx.fill();
  ctx.fillStyle = '#232a35';
  roundRect(ctx, -13, -7, 6, 14, 2);
  ctx.fill();
  // Spoiler.
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(-20, -11, 4, 22);
  // Nitro flame.
  if (car.nitro > 0) {
    ctx.fillStyle = '#40e0d0';
    ctx.beginPath();
    ctx.moveTo(-20, -6);
    ctx.lineTo(-20 - 12 - Math.random() * 10, 0);
    ctx.lineTo(-20, 6);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // Name tag above the car.
  ctx.save();
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillText(car.name, car.x + 1, car.y - 27);
  ctx.fillStyle = car.isPlayer ? '#ffffff' : '#ffe9c9';
  ctx.fillText(car.name, car.x, car.y - 28);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---- HUD ------------------------------------------------------------------

export function drawHUD(ctx, race, width, height) {
  const player = race.player;
  const pos = race.playerPosition();
  ctx.save();
  // Top bar.
  ctx.fillStyle = 'rgba(12,14,18,0.72)';
  ctx.fillRect(0, 0, width, 64);
  ctx.fillStyle = '#ff7a1a';
  ctx.fillRect(0, 64, width, 3);

  ctx.textBaseline = 'alphabetic';
  // Lap.
  ctx.fillStyle = '#8b93a3';
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('LAP', 20, 22);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`${Math.min(player.lap, TRACK.laps)}/${TRACK.laps}`, 20, 52);
  // Position.
  ctx.fillStyle = '#8b93a3';
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText('POSITION', 150, 22);
  ctx.fillStyle = pos === 1 ? '#ffd75e' : '#ffffff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`P${pos}`, 150, 52);
  ctx.fillStyle = '#8b93a3';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText(`/ ${race.cars.length}`, 205, 52);
  // Race time.
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8b93a3';
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText('TIME', width / 2, 22);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(formatMs(race.time * 1000), width / 2, 52);
  // Best lap.
  ctx.fillStyle = '#8b93a3';
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText('BEST LAP', width / 2 + 150, 22);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(player.bestLapMs ? formatMs(player.bestLapMs) : '--:--.---', width / 2 + 150, 50);
  // Speed.
  ctx.textAlign = 'right';
  ctx.fillStyle = '#8b93a3';
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText('SPEED', width - 20, 22);
  ctx.fillStyle = player.nitro > 0 ? '#40e0d0' : '#ffffff';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText(`${speedKmh(player)}`, width - 78, 54);
  ctx.fillStyle = '#8b93a3';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('km/h', width - 20, 52);
  if (player.nitro > 0) {
    ctx.fillStyle = '#40e0d0';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText('NITRO!', width - 20, 76);
  }

  // Race messages.
  const recent = race.events.filter((e) => race.time - e.at < 3.5);
  ctx.textAlign = 'center';
  ctx.font = 'bold 17px system-ui, sans-serif';
  recent.forEach((e, i) => {
    const y = 100 + i * 24;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    const w = ctx.measureText(e.text).width + 24;
    ctx.fillRect(width / 2 - w / 2, y - 17, w, 24);
    ctx.fillStyle = '#ffe9c9';
    ctx.fillText(e.text, width / 2, y);
  });

  drawMinimap(ctx, race, width, height);
  ctx.restore();
}

function drawMinimap(ctx, race, width, height) {
  const mw = 230;
  const mh = 150;
  const x0 = width - mw - 16;
  const y0 = height - mh - 16;
  ctx.save();
  ctx.fillStyle = 'rgba(12,14,18,0.72)';
  ctx.fillRect(x0 - 8, y0 - 8, mw + 16, mh + 16);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x0 - 8, y0 - 8, mw + 16, mh + 16);
  const bw = TRACK_BOUNDS.maxX - TRACK_BOUNDS.minX;
  const bh = TRACK_BOUNDS.maxY - TRACK_BOUNDS.minY;
  const scale = Math.min(mw / bw, mh / bh);
  const ox = x0 + (mw - bw * scale) / 2;
  const oy = y0 + (mh - bh * scale) / 2;
  ctx.strokeStyle = '#f2ede2';
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  centre.forEach(([x, y], i) => {
    const px = ox + (x - TRACK_BOUNDS.minX) * scale;
    const py = oy + (y - TRACK_BOUNDS.minY) * scale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.stroke();
  for (const car of race.cars) {
    const px = ox + (car.x - TRACK_BOUNDS.minX) * scale;
    const py = oy + (car.y - TRACK_BOUNDS.minY) * scale;
    ctx.fillStyle = car.isPlayer ? '#ff7a1a' : car.color;
    ctx.beginPath();
    ctx.arc(px, py, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ---- screens ---------------------------------------------------------------

export function drawTitle(ctx, race, width, height) {
  void race;
  ctx.save();
  ctx.fillStyle = 'rgba(10,8,6,0.62)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff7a1a';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('A DESERT CIRCUIT RACER  •  3 LAPS  •  6 CARS', width / 2, height / 2 - 118);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 92px system-ui, sans-serif';
  ctx.fillText('CINDER LOOP', width / 2, height / 2 - 30);
  ctx.fillStyle = '#ffd75e';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('Brake late. Drift the hairpin. Chase the line.', width / 2, height / 2 + 8);
  ctx.fillStyle = '#e8e4da';
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText('Arrows / WASD to drive  •  Space to drift  •  P to pause  •  R to restart', width / 2, height / 2 + 52);
  ctx.fillStyle = '#40e0d0';
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.fillText('Cyan chevrons are nitro pads — hit them for a boost', width / 2, height / 2 + 84);
  const blink = Math.floor(Date.now() / 500) % 2 === 0;
  if (blink) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('PRESS ENTER TO RACE', width / 2, height / 2 + 138);
  }
  ctx.restore();
}

export function drawCountdown(ctx, secondsLeft, width, height) {
  const n = Math.ceil(secondsLeft);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.arc(width / 2, height / 2 - 40, 74, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd75e';
  ctx.font = 'bold 110px system-ui, sans-serif';
  ctx.fillText(String(Math.max(1, n)), width / 2, height / 2 + 2);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('GET READY', width / 2, height / 2 + 96);
  ctx.restore();
}

export function drawFinished(ctx, race, width, height) {
  const order = race.positions;
  const playerPos = race.playerPosition();
  ctx.save();
  ctx.fillStyle = 'rgba(10,8,6,0.72)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd75e';
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.fillText(playerPos === 1 ? 'YOU WIN THE LOOP!' : 'RACE COMPLETE', width / 2, 150);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(`You finished P${playerPos} in ${formatMs(race.player.finishMs)}`, width / 2, 196);
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillStyle = '#e8e4da';
  ctx.fillText(`Best lap ${race.player.bestLapMs ? formatMs(race.player.bestLapMs) : '--:--.---'}  •  Winner: ${race.winner ? race.winner.name : '—'}`, width / 2, 228);
  // Results table.
  const x0 = width / 2 - 220;
  const y0 = 280;
  ctx.textAlign = 'left';
  ctx.font = 'bold 18px system-ui, sans-serif';
  order.forEach((car, i) => {
    const y = y0 + i * 36;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.03)';
    ctx.fillRect(x0, y - 24, 440, 32);
    ctx.fillStyle = car.isPlayer ? '#ff7a1a' : '#ffffff';
    ctx.fillText(`P${i + 1}`, x0 + 14, y);
    ctx.fillStyle = car.color;
    ctx.fillRect(x0 + 62, y - 14, 16, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(car.name, x0 + 92, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#e8e4da';
    ctx.fillText(car.finished ? formatMs(car.finishMs) : 'DNF', x0 + 426, y);
    ctx.textAlign = 'left';
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('Press R to race again', width / 2, y0 + order.length * 36 + 40);
  ctx.restore();
}

export function drawPaused(ctx, width, height) {
  ctx.save();
  ctx.fillStyle = 'rgba(10,8,6,0.6)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 48px system-ui, sans-serif';
  ctx.fillText('PAUSED', width / 2, height / 2);
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillStyle = '#e8e4da';
  ctx.fillText('P to resume  •  R to restart', width / 2, height / 2 + 40);
  ctx.restore();
}
