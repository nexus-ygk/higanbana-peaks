// Higanbana Peaks v1.0: running an event. A Session holds the course, the clock, the bots and everyone's checkpoint
// progress; trick events keep the combo score against a time limit. Pure logic (no rendering), so it runs in tests.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./terrain.js'), require('./physics.js'), require('./tricks.js'), require('./bots.js'), require('./data.js'));
  else root.HPEvents = factory(root.HPTerrain, root.HPPhys, root.HPTricks, root.HPBots, root.HPData);
})(typeof self !== 'undefined' ? self : this, function (TR, PH, TK, BOTS, D) {
'use strict';
const COUNTDOWN = 3;
// did a rider moving from a to b pass through checkpoint c? Ground gates are vertical cylinders, air rings are spheres.
function hitCp(c, ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, l2 = dx * dx + dy * dy + dz * dz; let t = l2 ? ((c.x - ax) * dx + ((c.y == null ? by : c.y) - ay) * dy + (c.z - az) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t));
  const px = ax + dx * t, py = ay + dy * t, pz = az + dz * t;
  if (c.y == null) return Math.hypot(px - c.x, pz - c.z) < c.r && Math.abs(py - TR.height(c.x, c.z)) < 60;
  return Math.hypot(px - c.x, py - c.y, pz - c.z) < c.r;
}
function Session(e, opts) {
  opts = opts || {};
  this.e = e; this.kind = e.kind; this.cps = D.courseCps(e); this.line = BOTS.buildLine(this.cps, 8);
  this.t = -COUNTDOWN; this.state = 'countdown'; this.results = []; this.combo = new TK.Combo(); this.score = 0;
  this.me = { id: 'me', name: opts.name || 'You', cp: 1, finishT: null, lx: null };
  this.bots = [];
  const nb = opts.bots != null ? opts.bots : e.bots || 0;
  for (let i = 0; i < nb; i++) { const b = BOTS.newBot(i + 1, this.line, { skill: opts.skill ? opts.skill(i) : undefined }); b.cp = 1; this.bots.push(b); }
  this.limit = e.limit || null; this.remote = new Map(); // online racers: id -> { name, cp, finishT }
}
// start position for the player (back of the grid for races with bots)
Session.prototype.startPos = function () {
  const c0 = this.cps[0], c1 = this.cps[1]; const yaw = Math.atan2(c1.x - c0.x, c1.z - c0.z);
  const back = this.bots.length ? Math.ceil(this.bots.length / 5) * 3.5 + 3.5 : 0;
  return { x: c0.x - Math.sin(yaw) * back, z: c0.z - Math.cos(yaw) * back, y: c0.y, yaw, sport: c0.sport || this.e.sport };
};
// advance the clock and the bots; feed the player's position. Returns a list of things that happened this step.
Session.prototype.step = function (dt, r) {
  const out = [];
  if (this.state === 'done') return out;
  const prev = this.t; this.t += dt;
  if (this.state === 'countdown') { if (Math.ceil(-prev) !== Math.ceil(-this.t) && this.t < 0) out.push({ t: 'count', n: Math.ceil(-this.t) }); if (this.t >= 0) { this.state = 'run'; out.push({ t: 'go' }); } else { if (r) this.me.lx = [r.x, r.y, r.z]; return out; } }
  // bots
  for (const b of this.bots) {
    if (b.finishT != null) continue;
    const ox = b.r.x, oy = b.r.y, oz = b.r.z; BOTS.stepBot(b, dt);
    const c = this.cps[b.cp]; if (c && hitCp(c, ox, oy, oz, b.r.x, b.r.y, b.r.z)) { b.cp++; if (b.cp >= this.cps.length) { b.finishT = this.t; b.done = true; this.results.push({ id: b.id, name: b.name, t: this.t }); } }
  }
  // player
  if (r && this.me.finishT == null) {
    const c = this.cps[this.me.cp]; const l = this.me.lx || [r.x, r.y, r.z];
    if (c && !r.crashed && hitCp(c, l[0], l[1], l[2], r.x, r.y, r.z)) {
      this.me.cp++;
      if (this.kind !== 'trick' && this.me.cp >= this.cps.length) { this.me.finishT = this.t; this.results.push({ id: 'me', name: this.me.name, t: this.t }); out.push({ t: 'finish', time: this.t, place: this.place() }); this.finish(); }
      else out.push({ t: 'cp', n: this.me.cp - 1, of: this.cps.length - 1, next: this.cps[this.me.cp] });
    }
    this.me.lx = [r.x, r.y, r.z];
  }
  if (this.kind === 'trick') {
    const banked = this.combo.tick(dt, r && r.ground); if (banked) { this.score += banked; out.push({ t: 'bank', pts: banked }); }
    if (this.t >= this.limit || (this.me.cp >= this.cps.length)) { const b2 = this.combo.bank(); if (b2) this.score += b2; out.push({ t: 'finish', score: this.score }); this.finish(); }
  }
  return out;
};
Session.prototype.finish = function () { this.state = 'done'; };
// trick events: feed physics events (land, prox, crash)
Session.prototype.feed = function (ev) {
  if (this.kind !== 'trick' || this.state !== 'run') return null;
  if (ev.t === 'land') return this.combo.land(ev);
  if (ev.t === 'prox') { this.combo.prox(ev.secs); return null; }
  if (ev.t === 'crash') { this.combo.crash(); return null; }
  return null;
};
// the value the stars and the best list use
Session.prototype.result = function () { if (this.kind === 'trick') return this.score; if (this.kind === 'mass') return this.me.finishT == null ? null : this.place(); return this.me.finishT; };
Session.prototype.resultTime = function () { return this.me.finishT; };
// race standings: finished first (by time), then by checkpoints passed and distance to the next one
Session.prototype.standings = function (r) {
  const list = [];
  const dist = (cp, x, z) => { const c = this.cps[Math.min(cp, this.cps.length - 1)]; return Math.hypot(c.x - x, c.z - z); };
  if (r) list.push({ id: 'me', name: this.me.name, cp: this.me.cp, d: dist(this.me.cp, r.x, r.z), t: this.me.finishT });
  for (const b of this.bots) list.push({ id: b.id, name: b.name, cp: b.cp, d: dist(b.cp, b.r.x, b.r.z), t: b.finishT });
  for (const [id, q] of this.remote) list.push({ id, name: q.name, cp: q.cp, d: q.d || 0, t: q.finishT });
  list.sort((a, b) => (a.t != null && b.t != null ? a.t - b.t : a.t != null ? -1 : b.t != null ? 1 : b.cp - a.cp || a.d - b.d));
  return list;
};
Session.prototype.place = function (r) { const s = this.standings(r || { x: this.me.lx ? this.me.lx[0] : 0, z: this.me.lx ? this.me.lx[2] : 0 }); return s.findIndex((q) => q.id === 'me') + 1; };

return { Session, hitCp, COUNTDOWN };
});
