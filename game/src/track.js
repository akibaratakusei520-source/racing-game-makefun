// CINDER LOOP — the circuit itself.
// track.js: turns the control points into a smooth closed loop (Catmull-Rom
// spline), samples it into an arc-length table, and answers every geometric
// question the race needs: where a car at progress `s` sits, which way the
// road points, how far off the centreline a point is, and what the road
// curves like ahead. Pure math, no DOM, so Node can test it headlessly.

import { TRACK, TRACK_POINTS } from './config.js';
import { clamp, lerp, wrapAngle } from './random.js';

// Number of samples around the loop. 720 gives a sample about every
// 8 world units on a ~5,800 unit lap: smooth enough for steering and
// for the minimap, cheap enough to rebuild every frame if needed.
const SAMPLES = 720;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildSamples() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const per = Math.max(4, Math.floor(SAMPLES / n));
    for (let k = 0; k < per; k++) {
      raw.push(catmullRom(p0, p1, p2, p3, k / per));
    }
  }
  // Arc-length table: cumulative distance at each sample.
  const cum = [0];
  for (let i = 1; i <= raw.length; i++) {
    const a = raw[i - 1];
    const b = raw[i % raw.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cum[raw.length];
  // Resample to exactly SAMPLES evenly spaced points by arc length.
  const points = [];
  const headings = [];
  let j = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const target = (i / SAMPLES) * length;
    while (j < raw.length - 1 && cum[j + 1] < target) j++;
    const segLen = cum[j + 1] - cum[j] || 1;
    const t = (target - cum[j]) / segLen;
    const a = raw[j];
    const b = raw[(j + 1) % raw.length];
    points.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]);
    headings.push(0); // filled in below
  }
  for (let i = 0; i < SAMPLES; i++) {
    const a = points[(i - 1 + SAMPLES) % SAMPLES];
    const b = points[(i + 1) % SAMPLES];
    headings[i] = Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  return { points, headings, length };
}

const { points, headings, length } = buildSamples();

/** Total lap length in world units. */
export const TRACK_LENGTH = length;

/** World bounds of the whole circuit, for the background and camera. */
export const TRACK_BOUNDS = (() => {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const pad = TRACK.roadHalfWidth + 260;
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
})();

/** Centreline point at progress `s` (0..1 around the lap), plus heading. */
export function pointAt(s, out = {}) {
  const f = ((s % 1) + 1) % 1;
  const fi = f * SAMPLES;
  const i = Math.floor(fi) % SAMPLES;
  const t = fi - Math.floor(fi);
  const a = points[i];
  const b = points[(i + 1) % SAMPLES];
  out.x = lerp(a[0], b[0], t);
  out.y = lerp(a[1], b[1], t);
  const ha = headings[i];
  const hb = headings[(i + 1) % SAMPLES];
  out.heading = ha + wrapAngle(hb - ha) * t;
  return out;
}

/** Curvature ahead: the signed turn rate (radians per unit) `dist` ahead. */
export function curvatureAt(s, dist) {
  const ahead = pointAt(s + dist / TRACK_LENGTH);
  const now = pointAt(s);
  return wrapAngle(ahead.heading - now.heading) / Math.max(1, dist);
}

/**
 * Nearest point on the centreline to (x, y): returns progress `s`,
 * lateral offset `lat` (positive = left of the driving direction) and
 * the distance to the centreline. The search starts from a hint so a
 * car that moved a little since last frame is found in a few steps.
 */
export function nearestOnTrack(x, y, hintS = 0) {
  // Coarse pass: scan every 8th sample around the hint's neighbourhood.
  let bestI = 0;
  let bestD = Infinity;
  const hint = Math.floor((((hintS % 1) + 1) % 1) * SAMPLES);
  for (let k = -SAMPLES / 2; k < SAMPLES / 2; k += 4) {
    const i = (hint + k + SAMPLES) % SAMPLES;
    const dx = points[i][0] - x;
    const dy = points[i][1] - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      bestI = i;
    }
  }
  // Fine pass: walk to the local minimum one sample at a time.
  for (let step = 0; step < 6; step++) {
    const prev = (bestI - 1 + SAMPLES) % SAMPLES;
    const next = (bestI + 1) % SAMPLES;
    const dp = (points[prev][0] - x) ** 2 + (points[prev][1] - y) ** 2;
    const dn = (points[next][0] - x) ** 2 + (points[next][1] - y) ** 2;
    if (dp < bestD && dp <= dn) {
      bestD = dp;
      bestI = prev;
    } else if (dn < bestD) {
      bestD = dn;
      bestI = next;
    } else {
      break;
    }
  }
  const h = headings[bestI];
  const dx = x - points[bestI][0];
  const dy = y - points[bestI][1];
  // Lateral offset: cross product of heading and the offset vector.
  const lat = -Math.sin(h) * dx + Math.cos(h) * dy;
  return { s: bestI / SAMPLES, lat, dist: Math.sqrt(bestD) };
}

/** Is (x, y) on the asphalt? `margin` widens the road a little. */
export function onRoad(x, y, hintS, margin = 0) {
  const near = nearestOnTrack(x, y, hintS);
  return Math.abs(near.lat) <= TRACK.roadHalfWidth + margin;
}

/** Start pose: on the grid, just behind the finish line, facing the road. */
export function startPose(slot, totalSlots) {
  // Grid slots: two columns, staggered rows behind the line.
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const behind = 90 + row * 70;
  const s = 1 - behind / TRACK_LENGTH;
  const p = pointAt(s);
  const nx = -Math.sin(p.heading);
  const ny = Math.cos(p.heading);
  const lat = col === 0 ? -26 : 26;
  return {
    x: p.x + nx * lat,
    y: p.y + ny * lat,
    heading: p.heading,
    s,
  };
}

/** The finish-line segment, for drawing the chequered line. */
export function finishLine() {
  const p = pointAt(0);
  const nx = -Math.sin(p.heading);
  const ny = Math.cos(p.heading);
  const half = TRACK.roadHalfWidth;
  return {
    x1: p.x - nx * half, y1: p.y - ny * half,
    x2: p.x + nx * half, y2: p.y + ny * half,
    heading: p.heading,
  };
}
