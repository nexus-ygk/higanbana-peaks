// Higanbana Peaks v1.0: trick naming and scoring. Pure functions over the landing events physics.js emits.
// A jump's tricks: spins (to the nearest 180, or 360 on a bike), flips (whole turns), grabs held long enough, and air time.
// Tricks from jumps landed one after another (back in the air within the combo window) chain into a combo; the combo
// score is the sum times the number of jumps in it. A sloppy landing halves that jump; a crash loses the whole combo.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HPTricks = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const PI = Math.PI;
const GRABS = {
  bike: ['No-Hander', 'Superman', 'Can-Can'],
  ski: ['Mute', 'Safety', 'Japan'],
  snowboard: ['Indy', 'Method', 'Melon'],
};
const COMBO_WINDOW = 2.5; // seconds on the ground before a combo is banked
const PTS = { per180: 120, flip: 500, grabBase: 150, grabPerSec: 220, airPerSec: 60, prox: 90 };

function spinDegrees(sport, rad) {
  const a = Math.abs(rad) * 180 / PI;
  if (sport === 'bike') { const n = Math.round(a / 360) * 360; return a >= 300 ? n : 0; }
  const n = Math.round(a / 180) * 180; return a >= 150 ? n : 0;
}
function flipCount(rad) { const a = Math.abs(rad); return a >= PI * 1.65 ? Math.round(a / (2 * PI)) : 0; }
const multi = (n) => (n === 1 ? '' : n === 2 ? 'Double ' : n === 3 ? 'Triple ' : n + 'x ');

// turn one landing into its tricks: [{ name, pts }]
function judge(e) {
  const out = []; if (!e || e.t !== 'land') return out;
  const sport = e.sport, deg = spinDegrees(sport, e.spin), flips = flipCount(e.flip);
  if (flips) {
    const back = e.flip < 0; let name = multi(flips) + (back ? 'Backflip' : 'Frontflip');
    if (deg) name = (back ? 'Back ' : 'Front ') + 'Cork ' + deg + (flips > 1 ? ' x' + flips : '');
    out.push({ name, pts: flips * PTS.flip + (deg / 180) * PTS.per180 * 1.25 });
  } else if (deg) {
    out.push({ name: (e.spin > 0 ? 'Left ' : 'Right ') + deg, pts: (deg / 180) * PTS.per180 });
  }
  const names = GRABS[sport] || [];
  for (const g of e.grabs || []) { if (g.t < 0.25) continue; const nm = names[(g.g - 1) % names.length] || 'Grab'; out.push({ name: nm + (g.t > 1.2 ? ' (held)' : ''), pts: Math.round(PTS.grabBase + PTS.grabPerSec * Math.min(g.t, 3)) }); }
  if (e.air > 1.2 && out.length) out.push({ name: 'Air ' + e.air.toFixed(1) + 's', pts: Math.round(PTS.airPerSec * e.air) });
  else if (e.air > 2 && !out.length) out.push({ name: 'Big Air', pts: Math.round(PTS.airPerSec * e.air) });
  if (e.switched && out.length && sport !== 'bike') out[0].name = 'Switch ' + out[0].name;
  for (const t of out) t.pts = Math.round(t.pts);
  return out;
}
const jumpPoints = (tricks) => tricks.reduce((s, t) => s + t.pts, 0);

// a running combo
function Combo() { this.reset(); this.banked = 0; this.best = 0; this.history = []; }
Combo.prototype.reset = function () { this.tricks = []; this.jumps = 0; this.raw = 0; this.ground = 0; this.open = false; };
Combo.prototype.mult = function () { return Math.max(1, this.jumps); };
Combo.prototype.value = function () { return Math.round(this.raw * this.mult()); };
// feed a landing event; returns { tricks, points, quality }
Combo.prototype.land = function (e) {
  const tricks = judge(e); let pts = jumpPoints(tricks);
  if (e.q === 'crash') { const lost = this.value(); this.reset(); return { tricks, points: 0, quality: 'crash', lost }; }
  if (e.q === 'sloppy') pts = Math.round(pts * 0.5);
  if (tricks.length) { this.tricks.push(...tricks); this.jumps++; this.raw += pts; this.open = true; }
  this.ground = 0;
  return { tricks, points: pts, quality: e.q };
};
Combo.prototype.prox = function (secs) { const p = Math.round(PTS.prox * secs); this.tricks.push({ name: 'Proximity ' + secs.toFixed(1) + 's', pts: p }); this.raw += p; this.jumps++; this.open = true; this.ground = 0; return p; };
// time on the ground; when the window runs out the combo is banked. Returns banked points (0 if none).
Combo.prototype.tick = function (dt, onGround) {
  if (!this.open) return 0;
  if (onGround) this.ground += dt; else this.ground = 0;
  if (this.ground >= COMBO_WINDOW) return this.bank();
  return 0;
};
Combo.prototype.bank = function () { if (!this.open) return 0; const v = this.value(); this.banked += v; this.best = Math.max(this.best, v); this.history.push({ v, n: this.tricks.length }); this.reset(); return v; };
Combo.prototype.crash = function () { const lost = this.value(); this.reset(); return lost; };

return { GRABS, COMBO_WINDOW, PTS, judge, jumpPoints, spinDegrees, flipCount, Combo };
});
