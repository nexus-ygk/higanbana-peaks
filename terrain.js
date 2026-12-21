// Higanbana Peaks v1.0: the mountain. One 4 km x 4 km map described by pure functions, so the renderer, the physics,
// the bots and the tests all read the same ground: height, normal, surface, trees, kickers, water and named areas.
// North is -z. Runs in the browser (window.HPTerrain) and in node (require).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HPTerrain = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const SIZE = 4096, HALF = SIZE / 2, WATER = 55;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- noise
function hash2(ix, iz, seed) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296;
}
function vnoise(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), w = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed), c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), w);
}
function fbm(x, z, oct, seed) { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, z * f, seed + i * 17); n += a; a *= 0.5; f *= 2.03; } return s / n; }
function ridged(x, z, oct, seed) { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { const v = 1 - Math.abs(vnoise(x * f, z * f, seed + i * 31) * 2 - 1); s += a * v * v; n += a; a *= 0.5; f *= 2.1; } return s / n; }

// ---------------------------------------------------------------- big shapes
const PEAKS = [
  { id: 'higanbana', name: 'Higanbana Peak', x: 0, z: -1400, h: 700, r: 1250 },
  { id: 'kurogane', name: 'Kurogane', x: -1150, z: -1100, h: 520, r: 950 },
  { id: 'shiro', name: 'Shiro Dome', x: 1100, z: -1200, h: 560, r: 1000 },
  { id: 'tsuki', name: 'Tsuki Knoll', x: 900, z: 150, h: 250, r: 520 },
  { id: 'kaede', name: 'Kaede Ridge', x: -1100, z: 250, h: 230, r: 560 },
];
// canyons: polylines with a floor height at each point (always falling toward the lake) and a half width
const CANYONS = [
  { id: 'red', name: 'Red Canyon', w: 42, depth: 45, pts: [[-520, -800], [-560, -520], [-470, -220], [-520, 100], [-430, 400], [-330, 700], [-280, 950]] },
  { id: 'kasa', name: 'Kasa Gorge', w: 36, depth: 40, pts: [[560, -820], [610, -520], [480, -220], [420, 100], [300, 420], [120, 760], [-40, 1000]] },
];
const LAKE = { x: -250, z: 1250, rx: 560, rz: 340 };
const lakeE = (x, z) => Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz; let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = clamp(t, 0, 1);
  const cx = ax + dx * t, cz = az + dz * t; return { d: Math.hypot(px - cx, pz - cz), t };
}
function polyNearest(px, pz, pts) {
  let best = { d: Infinity, i: 0, t: 0 };
  for (let i = 0; i < pts.length - 1; i++) { const r = segDist(px, pz, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]); if (r.d < best.d) best = { d: r.d, i, t: r.t }; }
  return best;
}

function baseHeight(x, z) {
  // regional tilt: the south is a low valley, the north rises into the range
  let h = 62 + 150 * sstep(900, -1700, z);
  for (const p of PEAKS) { const s = Math.hypot(x - p.x, z - p.z) / p.r; if (s < 1) { const k = 1 - s; h += p.h * k * k * (3 - 2 * k); } }
  // rugged detail grows with altitude; soft rolls in the valley
  const rough = ridged(x / 340, z / 340, 5, 11);
  h += (rough - 0.35) * (10 + 0.08 * h) + (fbm(x / 90, z / 90, 3, 5) - 0.5) * 8;
  // edge of the map climbs so nobody rides off it
  const e = Math.max(Math.abs(x), Math.abs(z)); h += 260 * sstep(HALF - 260, HALF, e);
  return h;
}
// canyon floors: below the ground by depth at each point and always falling toward the lake (set once at load)
let floorsSet = false;
function setFloors() {
  floorsSet = true;
  for (const c of CANYONS) { let prev = Infinity; c.pts.forEach((p, i) => { const last = i === c.pts.length - 1; let f = baseHeight(p[0], p[1]) - c.depth * (1 - 0.5 * i / (c.pts.length - 1)); if (last) f = Math.min(f, WATER - 3); f = Math.min(f, prev - 12); if (!last) f = Math.max(f, WATER + 2 + (c.pts.length - 1 - i) * 3); p[2] = f; prev = f; });
    for (let i = c.pts.length - 2; i >= 0; i--) { const a = c.pts[i], b = c.pts[i + 1]; a[2] = Math.min(a[2], b[2] + 0.3 * Math.hypot(b[0] - a[0], b[1] - a[1])); } }
}
function carve(x, z, h) {
  if (!floorsSet) setFloors();
  for (const c of CANYONS) {
    const n = polyNearest(x, z, c.pts); if (n.d > c.w * 1.25) continue;
    const a = c.pts[n.i], b = c.pts[n.i + 1], floor = lerp(a[2], b[2], n.t);
    const prof = 1 - sstep(0.45, 1.25, n.d / c.w);
    if (h > floor) h = floor + (h - floor) * (1 - prof);
  }
  const e = lakeE(x, z);
  if (e < 1.35) { const bed = WATER - 22 * (1 - Math.min(1, e) * Math.min(1, e)); h = lerp(bed, Math.max(h, WATER + 2), sstep(0.88, 1.35, e)); }
  return h;
}

// ---------------------------------------------------------------- trails (cleared paths the events and bots use)
// Each trail is a polyline [x, z]; trees are cleared within TRAIL_CLEAR m and the ground shows a track.
const TRAILS = {};
const TRAIL_CLEAR = 9;
function setTrails(obj) { for (const k in obj) TRAILS[k] = obj[k]; treeCache.clear(); }
function trailDist(x, z) {
  let d = Infinity;
  for (const k in TRAILS) { const p = TRAILS[k]; if (!p.bb) p.bb = bbox(p.pts, 30); const b = p.bb; if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue; const n = polyNearest(x, z, p.pts); if (n.d < d) d = n.d; }
  return d;
}
function bbox(pts, pad) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of pts) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); } return [a - pad, b - pad, c + pad, d + pad]; }

// ---------------------------------------------------------------- kickers (jumps). Added on top of the ground.
// { x, z, yaw (direction you ride, radians; omitted = straight down the fall line), len, h, w }
const KICKERS = [];
function addKickers(list) {
  for (const k of list) {
    const q = Object.assign({ len: 11, h: 2.6, w: 4.5 }, k);
    if (q.yaw == null) { const e = 2, gx = groundNoKick(q.x + e, q.z) - groundNoKick(q.x - e, q.z), gz = groundNoKick(q.x, q.z + e) - groundNoKick(q.x, q.z - e); q.yaw = Math.atan2(-gx, -gz); }
    q.fx = Math.sin(q.yaw); q.fz = Math.cos(q.yaw); q.r = Math.hypot(q.len, q.w) + 2; KICKERS.push(q);
  }
  treeCache.clear();
}
function kickerBump(x, z, cont) {
  let add = 0;
  for (const k of KICKERS) {
    const dx = x - k.x, dz = z - k.z; if (dx * dx + dz * dz > k.r * k.r) continue;
    const u = dx * k.fx + dz * k.fz + k.len, v = Math.abs(dx * k.fz - dz * k.fx); // u: 0 at the start, len at the lip (the kicker's x,z)
    if (u < 0 || u > k.len + (cont ? 2 : 0) || v > k.w) continue;
    const s = u / k.len; add = Math.max(add, k.h * s * s * sstep(k.w, k.w - 1.2, v));
  }
  return add;
}

// ---------------------------------------------------------------- height, normal, surface
function groundNoKick(x, z) { return carve(x, z, baseHeight(x, z)); }
function height(x, z) { return groundNoKick(x, z) + (KICKERS.length ? kickerBump(x, z) : 0); }
// on a kicker the slope is taken from the ramp continued past its lip, so the lip itself is never read as a wall
const hCont = (x, z) => groundNoKick(x, z) + kickerBump(x, z, true);
function normal(x, z, e) {
  const kick = KICKERS.length && kickerBump(x, z, true) > 0; e = e || (kick ? 0.5 : 1.5); const hf = kick ? hCont : height;
  const hx = hf(x + e, z) - hf(x - e, z), hz = hf(x, z + e) - hf(x, z - e);
  const nx = -hx, ny = 2 * e, nz = -hz, l = Math.hypot(nx, ny, nz); return [nx / l, ny / l, nz / l];
}
const slopeOf = (n) => Math.acos(clamp(n[1], -1, 1)); // radians from flat
function snowline(x, z) { return 470 + (fbm(x / 300, z / 300, 2, 71) - 0.5) * 110; }
function treeline(x, z) { return 430 + (fbm(x / 250, z / 250, 2, 73) - 0.5) * 90; }
function inCanyon(x, z) { for (const c of CANYONS) { const n = polyNearest(x, z, c.pts); if (n.d < c.w * 0.9) return c; } return null; }
function isWater(x, z) { return lakeE(x, z) < 1.1 && height(x, z) < WATER; }
// surface the sports care about: snow, dirt, rock, grass, water
function surface(x, z, h, n) {
  h = h == null ? height(x, z) : h;
  if (h < WATER - 0.05 && lakeE(x, z) < 1.2) return 'water';
  n = n || normal(x, z); const sl = slopeOf(n);
  if (h > snowline(x, z) - 25 * (1 - sl)) return sl > 0.95 ? 'rock' : 'snow';
  if (sl > 0.8) return 'rock';
  if (inCanyon(x, z) || trailDist(x, z) < 3.5) return 'dirt';
  return 'grass';
}
// biome for colouring the ground
function biome(x, z, h, n) {
  const s = surface(x, z, h, n);
  if (s !== 'grass') return s;
  if (forestDensity(x, z, h) > 0.35) return 'forest';
  const e = lakeE(x, z); if (e > 1.12 && e < 1.7 && fbm(x / 30, z / 30, 2, 91) > 0.62) return 'lily';
  return 'grass';
}
function forestDensity(x, z, h) {
  h = h == null ? height(x, z) : h; const tl = treeline(x, z);
  if (h > tl || h < WATER + 4) return 0;
  const f = fbm(x / 220, z / 220, 3, 41);
  return clamp((f - 0.36) * 2.6, 0, 1) * sstep(tl, tl - 60, h);
}

// ---------------------------------------------------------------- trees (deterministic, cached per 64 m cell)
const TREE_GRID = 11, CELL = 64; const treeCache = new Map();
function cellTrees(ci, cj) {
  const key = ci * 100000 + cj; let t = treeCache.get(key); if (t) return t; t = [];
  const n = CELL / TREE_GRID;
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    const gi = Math.floor((ci * CELL) / TREE_GRID) + a, gj = Math.floor((cj * CELL) / TREE_GRID) + b;
    const x = (gi + 0.15 + hash2(gi, gj, 3) * 0.7) * TREE_GRID, z = (gj + 0.15 + hash2(gi, gj, 4) * 0.7) * TREE_GRID;
    if (Math.floor(x / CELL) !== ci || Math.floor(z / CELL) !== cj) continue;
    if (Math.abs(x) > HALF - 40 || Math.abs(z) > HALF - 40) continue;
    const h = groundNoKick(x, z), d = forestDensity(x, z, h);
    const lone = h < treeline(x, z) && h > WATER + 4 ? 0.04 : 0;
    if (hash2(gi, gj, 5) > Math.max(d * 0.85, lone)) continue;
    if (trailDist(x, z) < TRAIL_CLEAR || inCanyon(x, z) || kickerBump(x, z) > 0) continue;
    const nn = normal(x, z, 2); if (slopeOf(nn) > 0.75) continue;
    t.push({ x, z, y: h, s: 0.75 + hash2(gi, gj, 6) * 0.6, r: 0.35 });
  }
  if (treeCache.size > 4000) treeCache.clear();
  treeCache.set(key, t); return t;
}
function treesNear(x, z, r) {
  const out = [], c0 = Math.floor((x - r) / CELL), c1 = Math.floor((x + r) / CELL), d0 = Math.floor((z - r) / CELL), d1 = Math.floor((z + r) / CELL);
  for (let i = c0; i <= c1; i++) for (let j = d0; j <= d1; j++) for (const t of cellTrees(i, j)) if (Math.abs(t.x - x) <= r && Math.abs(t.z - z) <= r) out.push(t);
  return out;
}
// first tree trunk hit by a moving point this step (trunk radius r, trunk height ~ 9 m * scale)
function treeHit(x, y, z, rad) {
  for (const t of treesNear(x, z, 3)) { if (y > t.y + 9 * t.s) continue; const d = Math.hypot(t.x - x, t.z - z); if (d < t.r + rad) return t; }
  return null;
}

// ---------------------------------------------------------------- named areas
const AREAS = [
  { name: 'Higanbana Peak', x: 0, z: -1350, r: 420 }, { name: 'Kurogane', x: -1150, z: -1050, r: 380 }, { name: 'Shiro Dome', x: 1100, z: -1150, r: 400 },
  { name: 'Red Canyon', canyon: 'red' }, { name: 'Kasa Gorge', canyon: 'kasa' }, { name: 'Akane Lake', lake: true },
  { name: 'Tsuki Knoll', x: 900, z: 150, r: 300 }, { name: 'Kaede Ridge', x: -1100, z: 250, r: 330 },
  { name: 'Base Camp', x: 260, z: 780, r: 140 }, { name: 'Lily Meadows', x: 150, z: 1250, r: 300 }, { name: 'Cedar Forest', x: 0, z: -200, r: 700 },
];
function areaAt(x, z) {
  const c = inCanyon(x, z); if (c) return c.name;
  if (lakeE(x, z) < 1.05) return 'Akane Lake';
  let best = null, bd = Infinity;
  for (const a of AREAS) { if (a.canyon || a.lake) continue; const d = Math.hypot(x - a.x, z - a.z) / a.r; if (d < 1 && d < bd) { bd = d; best = a.name; } }
  if (best) return best; const h = height(x, z); return h > 520 ? 'The High Snowfields' : h > 250 ? 'The Pine Slopes' : 'The Valley';
}

// a downhill line between two points that stays off the steepest walls: sampled every step m, nudged toward lower,
// gentler ground. Used to lay out trails and bot lines.
function fallLine(x, z, steps, step) {
  const pts = [[x, z]]; let px = x, pz = z;
  for (let i = 0; i < steps; i++) { const n = normal(px, pz, 4); const l = Math.hypot(n[0], n[2]) || 1; px += (n[0] / l) * step; pz += (n[2] / l) * step; pts.push([px, pz]); }
  return pts;
}

return { SIZE, HALF, WATER, PEAKS, CANYONS, LAKE, AREAS, TRAILS, TRAIL_CLEAR, KICKERS, hash2, vnoise, fbm, ridged, clamp, lerp, sstep,
  baseHeight, groundNoKick, height, normal, slopeOf, surface, biome, forestDensity, snowline, treeline, inCanyon, isWater, lakeE,
  setTrails, trailDist, addKickers, kickerBump, treesNear, treeHit, cellTrees, areaAt, polyNearest, fallLine };
});
