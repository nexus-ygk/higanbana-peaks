// Higanbana Peaks v1.0: crash ragdoll. A Verlet body of 12 points joined by sticks, thrown with the rider's speed,
// tumbling on the terrain with friction until it settles. Pure (no rendering).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./terrain.js'));
  else root.HPRag = factory(root.HPTerrain);
})(typeof self !== 'undefined' ? self : this, function (TR) {
'use strict';
// rest pose in body space: x right, y up, z forward
const PTS = { head: [0, 1.72, 0], neck: [0, 1.5, 0], pelvis: [0, 0.98, 0], lsh: [0.2, 1.45, 0], rsh: [-0.2, 1.45, 0], lha: [0.3, 0.95, 0.1], rha: [-0.3, 0.95, 0.1], lhip: [0.12, 0.92, 0], rhip: [-0.12, 0.92, 0], lkn: [0.13, 0.5, 0.05], rkn: [-0.13, 0.5, 0.05], lft: [0.13, 0.06, 0], rft: [-0.13, 0.06, 0] };
const NAMES = Object.keys(PTS);
const STICKS = [['head', 'neck'], ['neck', 'pelvis'], ['neck', 'lsh'], ['neck', 'rsh'], ['lsh', 'rsh'], ['lsh', 'lha'], ['rsh', 'rha'], ['pelvis', 'lhip'], ['pelvis', 'rhip'], ['lhip', 'rhip'], ['lhip', 'lkn'], ['rhip', 'rkn'], ['lkn', 'lft'], ['rkn', 'rft'], ['lsh', 'pelvis'], ['rsh', 'pelvis'], ['head', 'lsh'], ['head', 'rsh']];
// limbs drawn as boxes between two points: [a, b, thickness]
const LIMBS = [['head', 'neck', 0.24], ['neck', 'pelvis', 0.32], ['lsh', 'lha', 0.1], ['rsh', 'rha', 0.1], ['lhip', 'lkn', 0.14], ['rhip', 'rkn', 0.14], ['lkn', 'lft', 0.12], ['rkn', 'rft', 0.12]];
const IDX = {}; NAMES.forEach((n, i) => { IDX[n] = i; });
function create(x, y, z, yaw, vx, vy, vz, seed) {
  const c = Math.cos(yaw), s = Math.sin(yaw); const p = [], o = []; let k = seed || 1;
  const rnd = () => { k = (k * 16807) % 2147483647; return k / 2147483647 - 0.5; };
  for (const n of NAMES) { const q = PTS[n]; const wx = x + q[0] * c + q[2] * s, wy = y + q[1], wz = z - q[0] * s + q[2] * c; p.push([wx, wy, wz]); const tumble = (q[1] - 0.9) * 0.08; o.push([wx - (vx + rnd() * 2) / 60 + tumble * s, wy - (vy + 1.5 + rnd()) / 60, wz - (vz + rnd() * 2) / 60 + tumble * c]); }
  const len = STICKS.map(([a, b]) => { const A = PTS[a], B = PTS[b]; return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); });
  return { p, o, len, t: 0, still: 0, settled: false };
}
function step(R, dt) {
  const g = 9.81 * dt * dt; R.t += dt; let move = 0;
  for (let i = 0; i < R.p.length; i++) {
    const p = R.p[i], o = R.o[i]; const vx = (p[0] - o[0]) * 0.995, vy = (p[1] - o[1]) * 0.995, vz = (p[2] - o[2]) * 0.995;
    o[0] = p[0]; o[1] = p[1]; o[2] = p[2]; p[0] += vx; p[1] += vy - g; p[2] += vz; move += Math.abs(vx) + Math.abs(vy) + Math.abs(vz);
  }
  for (let it = 0; it < 6; it++) {
    for (let j = 0; j < STICKS.length; j++) {
      const a = R.p[IDX[STICKS[j][0]]], b = R.p[IDX[STICKS[j][1]]]; const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const d = Math.hypot(dx, dy, dz) || 1e-6; const k = ((d - R.len[j]) / d) * 0.5;
      a[0] += dx * k; a[1] += dy * k; a[2] += dz * k; b[0] -= dx * k; b[1] -= dy * k; b[2] -= dz * k;
    }
    for (let i = 0; i < R.p.length; i++) {
      const p = R.p[i], o = R.o[i]; const h = TR.height(p[0], p[2]) + 0.06;
      if (p[1] < h) { p[1] = h; const f = 0.35; o[0] = p[0] - (p[0] - o[0]) * (1 - f); o[2] = p[2] - (p[2] - o[2]) * (1 - f); if (o[1] < p[1]) o[1] = p[1] + (p[1] - o[1]) * 0.25; }
    }
  }
  R.still = move / R.p.length < 0.004 ? R.still + dt : 0; if (R.still > 0.5) R.settled = true;
  return R;
}
const at = (R, name) => R.p[IDX[name]];
const centre = (R) => at(R, 'pelvis');
return { NAMES, STICKS, LIMBS, IDX, create, step, at, centre };
});
