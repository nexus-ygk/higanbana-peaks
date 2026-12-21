// Higanbana Peaks v1.0: bot riders and ghosts. A bot rides the same physics as you and follows a line (a dense polyline
// through the course with the sport for each stretch), steering toward a point ahead, holding a target speed that drops
// before turns, flaring to land from a wingsuit, and switching sport where the line says. Crashed bots rewind.
// Ghosts replay a recorded run (position, heading, sport) and need no physics.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./terrain.js'), require('./physics.js'));
  else root.HPBots = factory(root.HPTerrain, root.HPPhys);
})(typeof self !== 'undefined' ? self : this, function (TR, PH) {
'use strict';
const clamp = PH.clamp, wrap = PH.wrap;
// top speeds a bot aims for by sport (m/s), scaled by its skill
const CAP = { bike: 17, ski: 24, snowboard: 22, wingsuit: 60, paraglider: 14, rocketwing: 70 };
const NAMES = ['Aiko', 'Bram', 'Chiara', 'Dev', 'Elif', 'Finn', 'Gus', 'Hana', 'Ivo', 'Juno', 'Kai', 'Lena', 'Milo', 'Nadia', 'Oren', 'Pia', 'Quin', 'Rosa', 'Sami', 'Tove', 'Uma', 'Vik', 'Wren', 'Yuki'];

// course -> line: checkpoints densified every `step` m with a gentle Catmull-Rom curve. Each point keeps its stretch's sport
// and, for air checkpoints, a height.
function buildLine(cps, step) {
  step = step || 8; const out = [];
  const P = (i) => cps[clamp(i, 0, cps.length - 1)];
  for (let i = 0; i < cps.length - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const len = Math.hypot(p2.x - p1.x, p2.z - p1.z), n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      const x = cr(p0.x, p1.x, p2.x, p3.x), z = cr(p0.z, p1.z, p2.z, p3.z);
      let y = null; if (p1.y != null && p2.y != null) y = p1.y + (p2.y - p1.y) * t; else if (k === 0) y = p1.y;
      out.push({ x, z, y, sport: p2.sport || p1.sport, cp: i + 1, air: p2.air });
    }
  }
  const last = cps[cps.length - 1]; out.push({ x: last.x, z: last.z, y: last.y == null ? null : last.y, sport: last.sport, cp: cps.length - 1, air: last.air });
  return out;
}

function newBot(i, line, opts) {
  opts = opts || {};
  const p0 = line[0], p1 = line[Math.min(line.length - 1, 3)];
  const yaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);
  const off = opts.offset != null ? opts.offset : ((i % 5) - 2) * 2.2, row = Math.floor(i / 5) * 3.5;
  const rx = -Math.cos(yaw), rz = Math.sin(yaw);
  const x = p0.x + rx * off - Math.sin(yaw) * row, z = p0.z + rz * off - Math.cos(yaw) * row;
  const r = PH.newRider(p0.sport || 'bike', x, z, yaw);
  if (PH.FLY[r.sport]) { r.ground = false; r.y = (p0.y != null ? p0.y : TR.height(x, z) + 40); const v = CAP[r.sport] * 0.6; r.vx = Math.sin(yaw) * v; r.vz = Math.cos(yaw) * v; }
  r.mods = { push: 0.9 + (opts.skill != null ? opts.skill : 0.86 + ((i * 37) % 17) / 100) * 0.12, drag: 1.06 - ((i * 37) % 17) / 160 };
  return { id: 'bot' + i, name: opts.name || NAMES[i % NAMES.length], r, line, i: 0, off: off * 0.6, skill: opts.skill != null ? opts.skill : 0.86 + ((i * 37) % 17) / 100, rw: new PH.Rewind(8, 0.25), crashT: 0, done: false, cp: 0, t: 0, finishT: null, trick: (i * 13) % 4 === 0, color: opts.color, ghost: !!opts.ghost, loop: !!opts.loop };
}

// pick the bot's controls for this step
function think(b) {
  const r = b.r, L = b.line; const inp = { steer: 0, throttle: 0, brake: 0, jump: false, grab: 0, boost: false };
  // advance along the line: the nearest point not behind us
  let best = b.i, bd = Infinity; for (let k = b.i; k < Math.min(L.length, b.i + 30); k++) { const d = Math.hypot(L[k].x - r.x, L[k].z - r.z); if (d < bd) { bd = d; best = k; } }
  b.i = best;
  const sp = r.speed; const look = clamp(sp * 0.9, 7, PH.FLY[r.sport] ? 120 : 26);
  let j = b.i, acc = 0; while (j < L.length - 1 && acc < look) { acc += Math.hypot(L[j + 1].x - L[j].x, L[j + 1].z - L[j].z); j++; }
  let tp = L[j]; const seg = L[Math.min(L.length - 1, j + 1)];
  // flying: aim straight at the next ring (the line's corners are for the ground)
  if (PH.FLY[r.sport]) { let k = b.i; while (k < L.length - 1 && L[k + 1].cp === L[b.i].cp) k++; const ring = L[Math.min(L.length - 1, k + 1)]; if (Math.hypot(ring.x - r.x, ring.z - r.z) > 25) tp = ring; }
  const lx = -(seg.z - tp.z), lz = seg.x - tp.x, ll = Math.hypot(lx, lz) || 1; const ox = (lx / ll) * b.off, oz = (lz / ll) * b.off;
  const dx = tp.x + ox - r.x, dz = tp.z + oz - r.z; const want = Math.atan2(dx, dz);
  const err = wrap(want - r.yaw);
  // switch sport where the line says (but a flying stretch only starts once there is air under you)
  const here = L[b.i];
  if (here.sport && here.sport !== r.sport && r.switchT <= 0) {
    if (PH.FLY[here.sport]) PH.switchSport(r, here.sport);
    else if (!PH.FLY[r.sport] && r.ground) PH.switchSport(r, here.sport);
  }
  if (PH.FLY[r.sport]) {
    inp.steer = clamp(-err * 1.6, -1, 1);
    const agl = r.y - TR.height(r.x, r.z); const ahead = r.y - TR.height(r.x + r.vx * 2.5, r.z + r.vz * 2.5);
    const landing = L.slice(b.i, b.i + 12).some((p) => p.sport && !PH.FLY[p.sport]);
    const hd = Math.max(8, Math.hypot(dx, dz));
    if (tp.y != null) inp.gamma = Math.atan2(tp.y - r.y, hd);
    else inp.gamma = landing ? (agl < 12 ? 0.05 : -0.3) : -0.3;
    if (ahead < 30 || agl < 20) inp.gamma = Math.max(inp.gamma, landing ? 0.05 : 0.2);
    inp.boost = r.sport === 'rocketwing' && inp.gamma > -0.1;
    return inp;
  }
  if (!r.ground) {
    // in the air: a trick bot spins on longer jumps, everyone else keeps it straight
    if (b.trick && r.air < 0.5 && r.vy > 3) b.spinPlan = 1; if (r.vy < -2 && r.air > 0.2) b.spinPlan = 0;
    inp.spin = b.spinPlan && Math.abs(r.spinAcc) < Math.PI * 1.9 ? 1 : 0;
    return inp;
  }
  inp.steer = clamp(-err * 2.4, -1, 1);
  // target speed: slower before a bend in the line
  let turn = 0; { const a = L[b.i], c = L[Math.min(L.length - 1, j + 3)]; const h1 = Math.atan2(tp.x - a.x, tp.z - a.z), h2 = Math.atan2(c.x - tp.x, c.z - tp.z); turn = Math.abs(wrap(h2 - h1)); }
  let vT = CAP[r.sport] * b.skill * (1 - Math.min(0.55, turn * 0.7)) * (Math.abs(err) > 0.6 ? 0.55 : 1);
  if (r.surf === 'water') vT = 4;
  if (sp < vT) { inp.throttle = 1; } else if (sp > vT + 2) { inp.brake = clamp((sp - vT) / 6, 0, 1); }
  return inp;
}

// one bot step; checkpoint progress is the caller's (events.js) job via onCp
function stepBot(b, dt, ctx) {
  if (b.done) return;
  const r = b.r; b.t += dt;
  if (r.crashed) {
    b.crashT += dt;
    if (b.crashT > 1.6) { const s = b.rw.safe(1.5); if (s) PH.restore(r, s); else { const p = b.line[Math.max(0, b.i - 5)]; Object.assign(r, PH.newRider(p.sport || r.lastGround, p.x, p.z, r.yaw)); } r.vx *= 0.5; r.vz *= 0.5; r.vy = Math.min(r.vy, 0); b.crashT = 0; b.crashes = (b.crashes || 0) + 1; }
    return;
  }
  const inp = think(b);
  PH.step(r, inp, dt); r.events.length = 0;
  b.rw.record(r, dt);
  if (b.i >= b.line.length - 2) { if (b.loop) { b.i = 0; const p = b.line[0], q = b.line[3]; Object.assign(r, PH.newRider(p.sport || 'bike', p.x, p.z, Math.atan2(q.x - p.x, q.z - p.z))); b.rw.clear(); } else if (ctx && ctx.endAtLine) { b.done = true; b.finishT = b.t; } }
}

// ---------------------------------------------------------------- ghosts: record [t, x, y, z, yaw, pitch, roll, sportIndex] at 10 Hz
function GhostRec() { this.f = []; this.acc = 0; this.t = 0; }
GhostRec.prototype.add = function (r, dt) { this.t += dt; this.acc += dt; if (this.acc < 0.1 && this.f.length) return; this.acc = 0; this.f.push([+this.t.toFixed(2), +r.x.toFixed(1), +r.y.toFixed(1), +r.z.toFixed(1), +r.yaw.toFixed(2), +r.pitch.toFixed(2), +(r.lean || r.roll || 0).toFixed(2), PH.SPORTS.indexOf(r.sport)]); };
// sample a recorded ghost at time t
function ghostAt(frames, t) {
  if (!frames || !frames.length) return null; if (t <= frames[0][0]) return frames[0];
  let lo = 0, hi = frames.length - 1; if (t >= frames[hi][0]) return frames[hi];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (frames[m][0] <= t) lo = m; else hi = m; }
  const a = frames[lo], b = frames[hi], k = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
  return [t, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k, a[4] + wrap(b[4] - a[4]) * k, a[5] + (b[5] - a[5]) * k, a[6] + (b[6] - a[6]) * k, a[7]];
}
function sanitizeGhost(g) { if (!Array.isArray(g) || g.length > 20000) return null; const out = []; for (const f of g) { if (!Array.isArray(f) || f.length !== 8 || !f.every((v) => typeof v === 'number' && isFinite(v))) return null; out.push(f); } return out; }

return { CAP, NAMES, buildLine, newBot, think, stepBot, GhostRec, ghostAt, sanitizeGhost };
});
