// Higanbana Peaks v1.0: rider physics for every sport. One rider state, one step function; the sport picks the model.
// Ground sports (bike, ski, snowboard) slide on the terrain's tangent plane: gravity along the slope, grip-limited carving,
// rolling/snow friction and air drag, a bike suspension and lean, ski/board edge angle and skids. In the air you control
// spins and flips; the landing is judged against the ground (clean, sloppy, crash). Flying sports (wingsuit, paraglider,
// rocket wing) use lift and drag from angle of attack, with bank to turn.
// Coordinates: y up, yaw 0 faces +z, positive steer turns right (yaw goes down).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./terrain.js'));
  else root.HPPhys = factory(root.HPTerrain);
})(typeof self !== 'undefined' ? self : this, function (TR) {
'use strict';
const G = 9.81, PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; };
const approach = (v, t, r) => (v < t ? Math.min(t, v + r) : Math.max(t, v - r));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const SPORTS = ['bike', 'ski', 'snowboard', 'wingsuit', 'paraglider', 'rocketwing'];
const GROUND = { bike: 1, ski: 1, snowboard: 1 };
const FLY = { wingsuit: 1, paraglider: 1, rocketwing: 1 };
// per-sport tuning. crr: rolling or snow friction by surface; mu: lateral grip by surface
const P = {
  bike: { mass: 92, drag: 0.0042, tuck: 0.0034, crr: { dirt: 0.012, grass: 0.022, rock: 0.016, snow: 0.07, water: 0.6 }, mu: { dirt: 0.85, grass: 0.75, rock: 0.95, snow: 0.38, water: 0.2 },
    push: 3.8, pushMax: 14, brake: 6.5, pop: [3.4, 5.6], absorb: 7.5, hard: 10.5, spin: 6.5, flip: 6.2, wheelbase: 1.12, yawMod: TAU },
  ski: { mass: 80, drag: 0.0046, tuck: 0.0024, crr: { snow: 0.034, dirt: 0.32, grass: 0.38, rock: 0.45, water: 0.6 }, mu: { snow: 0.92, dirt: 0.55, grass: 0.5, rock: 0.4, water: 0.2 },
    push: 2.3, pushMax: 7, brake: 4.6, pop: [3.0, 5.0], absorb: 9, hard: 12.5, spin: 8.2, flip: 6.4, sidecut: 15, yawMod: PI },
  snowboard: { mass: 78, drag: 0.0048, tuck: 0.0029, crr: { snow: 0.04, dirt: 0.34, grass: 0.4, rock: 0.48, water: 0.6 }, mu: { snow: 0.88, dirt: 0.5, grass: 0.45, rock: 0.38, water: 0.2 },
    push: 1.8, pushMax: 6, brake: 4.2, pop: [3.2, 5.2], absorb: 9, hard: 12.5, spin: 8.6, flip: 6.6, sidecut: 8.5, yawMod: PI },
  wingsuit: { kL: 0.0046, kD: 0.0018, cd0: 0.5, k2: 0.5, trim: -0.36, dive: 0.6, flare: 0.55, clmax: 1.7, rollMax: 1.05, thrust: 0, land: 45, landVn: 14 },
  paraglider: { kL: 0.08, kD: 0.0105, cd0: 0.55, k2: 0.45, trim: -0.12, dive: 0.3, flare: 0.1, clmax: 1.35, rollMax: 0.6, thrust: 0, land: 16, landVn: 5 },
  rocketwing: { kL: 0.0052, kD: 0.0017, cd0: 0.45, k2: 0.5, trim: -0.3, dive: 0.6, flare: 0.6, clmax: 1.8, rollMax: 1.1, thrust: 15, fuel: 7, land: 45, landVn: 14 },
};
// thermals for the paraglider: rising air in a column
const THERMALS = [{ x: 250, z: -520, r: 70, w: 3.2 }, { x: -760, z: -380, r: 70, w: 3 }, { x: 780, z: -420, r: 65, w: 3 }, { x: -60, z: 220, r: 80, w: 2.6 }, { x: 900, z: 150, r: 70, w: 2.8 }, { x: -1100, z: 250, r: 70, w: 2.8 }];
function thermalAt(x, z, y) { let w = 0; for (const t of THERMALS) { const d = Math.hypot(x - t.x, z - t.z); if (d < t.r) w += t.w * (1 - (d / t.r) ** 2) * (y < 1400 ? 1 : 0); } return w; }

function newRider(sport, x, z, yaw, opts) {
  const y = TR.height(x, z);
  return Object.assign({ sport: sport || 'bike', lastGround: GROUND[sport] ? sport : 'bike', x, y, z, vx: 0, vy: 0, vz: 0, yaw: yaw || 0, pitch: 0, roll: 0,
    ground: true, gn: [0, 1, 0], surf: 'grass', surfT: 0, air: 0, airMaxH: 0, spinAcc: 0, flipAcc: 0, spinRate: 0, flipRate: 0, grab: 0, grabT: 0, grabs: [],
    susp: 0, suspV: 0, lean: 0, steerS: 0, edge: 0, skid: 0, crouch: 0, charge: 0, tuck: 0, aoa: 0.25, fuel: P.rocketwing.fuel, boosting: false,
    crashed: false, crashWhy: '', speed: 0, mods: null, events: [], switchT: 0, landT: 9, prox: 0, groundT: 0 }, opts || {});
}
const speedOf = (r) => Math.hypot(r.vx, r.vy, r.vz);
function mod(r, k, d) { return r.mods && r.mods[k] != null ? r.mods[k] : d; }
function emit(r, e) { r.events.push(e); }

// switch sport instantly; velocity is kept. Switching to a flying sport on the ground gives a hop so it can open up.
function switchSport(r, sport) {
  if (!P[sport] || r.sport === sport || r.crashed) return false;
  const was = r.sport; r.sport = sport; r.switchT = 0.35; r.grab = 0;
  if (GROUND[sport]) { r.lastGround = sport; r.pitch = r.ground ? 0 : r.pitch; r.roll = 0; }
  if (FLY[sport]) {
    const v = speedOf(r);
    if (r.ground) { const f = [Math.sin(r.yaw), 0, Math.cos(r.yaw)]; const need = sport === 'paraglider' ? 9 : 14; if (v < need) { r.vx += f[0] * (need - v); r.vz += f[2] * (need - v); } r.vy = Math.max(r.vy, sport === 'paraglider' ? 3 : 4); r.y += 0.6; r.ground = false; }
    r.aoa = 0.25; r.pitch = 0; r.spinAcc = 0; r.flipAcc = 0;
  }
  emit(r, { t: 'switch', from: was, to: sport }); return true;
}

function frame(r, n) {
  const f = [Math.sin(r.yaw), 0, Math.cos(r.yaw)], rt = [-Math.cos(r.yaw), 0, Math.sin(r.yaw)];
  const ft = norm([f[0] - dot(f, n) * n[0], f[1] - dot(f, n) * n[1], f[2] - dot(f, n) * n[2]]);
  const rr = norm([rt[0] - dot(rt, n) * n[0], rt[1] - dot(rt, n) * n[1], rt[2] - dot(rt, n) * n[2]]);
  return { ft, rr };
}

// ---------------------------------------------------------------- ground
function groundStep(r, inp, dt) {
  const S = P[r.sport], n = TR.normal(r.x, r.z); r.gn = n;
  if ((r.surfT -= dt) <= 0) { r.surf = TR.surface(r.x, r.z, null, n); r.surfT = 0.12; }
  const surf = r.surf, mu = S.mu[surf] * mod(r, 'grip', 1), ny = n[1];
  let v = [r.vx, r.vy, r.vz];
  let { ft, rr } = frame(r, n);
  let vf = dot(v, ft); const sp = Math.hypot(v[0], v[1], v[2]);
  const steer = clamp(inp.steer || 0, -1, 1);
  // ---- steering
  let yawRate = 0; const gripW = (mu * G * ny * 0.97) / Math.max(Math.abs(vf), 1);
  if (r.sport === 'bike') {
    const maxSteer = 0.5 / (1 + Math.abs(vf) * 0.22); r.steerS = approach(r.steerS, steer * maxSteer, dt * 3.5);
    yawRate = (vf * Math.tan(r.steerS)) / S.wheelbase; if (Math.abs(vf) < 1.5) yawRate += steer * 0.9 * (1 - Math.abs(vf) / 1.5);
    yawRate = clamp(yawRate, -gripW * 1.15 - 0.4, gripW * 1.15 + 0.4);
    r.lean = approach(r.lean, clamp(Math.atan((vf * yawRate) / G), -0.95, 0.95), dt * 4);
  } else {
    const maxEdge = 1.0; r.edge = approach(r.edge, steer * maxEdge, dt * 4.5);
    const R = S.sidecut * mod(r, 'sidecut', 1) / Math.max(Math.abs(Math.sin(r.edge)), 0.06);
    yawRate = (Math.abs(vf) / R) * Math.sign(r.edge) * Math.sign(vf || 1);
    if (Math.abs(vf) < 5) yawRate += r.edge * (r.sport === 'snowboard' ? 1.6 : 1.3) * (1 - Math.abs(vf) / 5);
    yawRate = clamp(yawRate, -gripW * 1.1 - 0.5, gripW * 1.1 + 0.5);
    r.lean = approach(r.lean, r.edge * clamp(Math.abs(vf) / 12, 0.2, 1), dt * 5);
  }
  r.yaw = wrap(r.yaw - yawRate * dt);
  ({ ft, rr } = frame(r, n));
  // ---- carve: rotate the tangent velocity toward the heading, limited by grip; the rest is a skid
  const vt = [v[0] - dot(v, n) * n[0], v[1] - dot(v, n) * n[1], v[2] - dot(v, n) * n[2]]; const vtl = Math.hypot(vt[0], vt[1], vt[2]);
  let skid = 0;
  if (vtl > 0.05) {
    let dir = ft; const fwd = dot(vt, ft) >= 0; if (!fwd) dir = [-ft[0], -ft[1], -ft[2]];
    if (!fwd && r.sport !== 'bike') r.switch = !r.switch, r.yaw = wrap(r.yaw + PI), ({ ft, rr } = frame(r, n)), dir = ft;
    const vh = [vt[0] / vtl, vt[1] / vtl, vt[2] / vtl]; const ang = Math.acos(clamp(dot(vh, dir), -1, 1));
    const wMax = ((mu * G * ny) / Math.max(vtl, 1)) * dt + (vtl < 2 ? dt * 3 : 0);
    let nv;
    if (ang <= wMax) nv = [dir[0] * vtl, dir[1] * vtl, dir[2] * vtl];
    else {
      const k = wMax / ang; const mix = norm([vh[0] + (dir[0] - vh[0]) * k, vh[1] + (dir[1] - vh[1]) * k, vh[2] + (dir[2] - vh[2]) * k]);
      skid = Math.sin(Math.min(ang, PI / 2)); const lose = Math.min(vtl, mu * G * ny * 0.55 * skid * dt);
      nv = [mix[0] * (vtl - lose), mix[1] * (vtl - lose), mix[2] * (vtl - lose)];
    }
    v = nv;
  }
  // ---- forces along the path
  const vl = Math.hypot(v[0], v[1], v[2]); const vhat = vl > 1e-4 ? [v[0] / vl, v[1] / vl, v[2] / vl] : ft;
  const a = [G * ny * n[0], G * ny * n[1] - G, G * ny * n[2]]; // gravity along the slope
  const tuck = (inp.throttle || 0) > 0.5 && r.sport !== 'bike' && vl > 6;
  r.tuck = approach(r.tuck, tuck ? 1 : 0, dt * 4);
  const kd = (r.tuck > 0.5 ? S.tuck : S.drag) * mod(r, 'drag', 1);
  let dec = S.crr[surf] * G * ny + kd * vl * vl;
  const brake = clamp(inp.brake || 0, 0, 1);
  if (brake > 0) { dec += S.brake * brake * Math.min(1, mu / 0.6); if (r.sport !== 'bike') skid = Math.max(skid, brake * 0.9); }
  if (vl > 0.02) { const d = Math.min(dec * dt, vl); v = [v[0] - vhat[0] * d, v[1] - vhat[1] * d, v[2] - vhat[2] * d]; }
  // pedal / skate / push
  const th = clamp(inp.throttle || 0, 0, 1);
  if (th > 0 && !tuck && brake === 0) { const vmax = S.pushMax * mod(r, 'push', 1), cur = dot(v, ft); if (cur < vmax) { const k = S.push * th * (1 - Math.max(0, cur) / vmax) * mod(r, 'push', 1); a[0] += ft[0] * k; a[1] += ft[1] * k; a[2] += ft[2] * k; } }
  if (surf === 'water') { const d = Math.min(vl, 6 * dt); v = [v[0] - vhat[0] * d, v[1] - vhat[1] * d, v[2] - vhat[2] * d]; }
  v[0] += a[0] * dt; v[1] += a[1] * dt; v[2] += a[2] * dt;
  r.skid = approach(r.skid, skid, dt * 6);
  // ---- jump: hold to crouch and charge, release to pop off the ground
  if (inp.jump) { r.charge = Math.min(1, r.charge + dt / 0.45); r.crouch = approach(r.crouch, 1, dt * 5); }
  else r.crouch = approach(r.crouch, r.tuck * 0.6, dt * 5);
  let popped = false;
  if (!inp.jump && r.charge > 0) { const p = S.pop[0] + (S.pop[1] - S.pop[0]) * r.charge; v = [v[0] + n[0] * p, v[1] + n[1] * p, v[2] + n[2] * p]; r.charge = 0; popped = true; }
  // ---- move and follow the ground
  const ox = r.x, oz = r.z;
  r.x += v[0] * dt; r.y += v[1] * dt; r.z += v[2] * dt;
  const h2 = TR.height(r.x, r.z);
  const lift = popped ? -1 : 0.1 + Math.min(0.25, vl * 0.006);
  if (r.y > h2 + lift || popped) { takeoff(r, v); return; }
  const n2 = TR.normal(r.x, r.z); const vn = dot(v, n2);
  if (vn < 0) {
    v = [v[0] - vn * n2[0], v[1] - vn * n2[1], v[2] - vn * n2[2]];
    if (-vn > S.hard * 1.15 && GROUND[r.sport]) { r.y = h2; setV(r, v); return crash(r, 'wall', -vn); }
    if (r.sport === 'bike') r.suspV += -vn * 1.4;
  }
  r.y = h2; setV(r, v); r.gn = n2;
  r.groundT += dt; r.landT += dt;
  if (r.sport === 'bike') suspStep(r, dt);
  if (r.surf === 'water' && TR.isWater(r.x, r.z) && vl < 3) return crash(r, 'water', 0);
  treeCheck(r, ox, oz);
}
function suspStep(r, dt) { r.suspV += (-140 * r.susp - 14 * r.suspV) * dt; r.susp = clamp(r.susp + r.suspV * dt, -0.2, 1); }
function setV(r, v) { r.vx = v[0]; r.vy = v[1]; r.vz = v[2]; r.speed = Math.hypot(v[0], v[1], v[2]); }
function treeCheck(r, ox, oz) {
  const t = TR.treeHit(r.x, r.y, r.z, 0.35); if (!t) return;
  const s = speedOf(r);
  if (s > 6.5) return crash(r, 'tree', s);
  // slow bump: push out
  const d = Math.hypot(r.x - t.x, r.z - t.z) || 1; r.x = t.x + ((r.x - t.x) / d) * (t.r + 0.4); r.z = t.z + ((r.z - t.z) / d) * (t.r + 0.4); r.vx *= 0.3; r.vz *= 0.3;
}
function takeoff(r, v) {
  setV(r, v); r.ground = false; r.air = 0; r.spinAcc = 0; r.flipAcc = 0; r.spinRate = 0; r.flipRate = 0; r.grab = 0; r.grabT = 0; r.grabs = []; r.airMaxH = 0;
  r.startY = r.y; r.pitch = groundPitch(r, v); r.prox = 0; r.spinArm = false; r.flipArm = false;
  emit(r, { t: 'takeoff', speed: r.speed });
}
// the slope's pitch along the direction of travel (negative = downhill)
function groundPitch(r, v) {
  const hx = v ? v[0] : r.vx, hz = v ? v[2] : r.vz, l = Math.hypot(hx, hz); if (l < 0.3) return 0;
  const dx = hx / l, dz = hz / l, e = 1.5; const dh = TR.height(r.x + dx * e, r.z + dz * e) - TR.height(r.x - dx * e, r.z - dz * e);
  return Math.atan2(dh, 2 * e);
}

// ---------------------------------------------------------------- air (ground sports in the air)
function airStep(r, inp, dt) {
  const S = P[r.sport];
  r.air += dt;
  // rotation: steer spins, throttle/brake flips (W = front flip, S = back flip). Released input keeps a little momentum.
  // input still held from the ground (steering a carve, holding a tuck) only counts once you let go and press it again
  // in the air, so bumps and long jumps taken in a tuck never turn into accidental flips
  let spinIn = clamp(inp.spin != null ? inp.spin : inp.steer || 0, -1, 1);
  let flipIn = clamp(inp.flip != null ? inp.flip : (inp.throttle || 0) - (inp.brake || 0), -1, 1);
  if (!spinIn) r.spinArm = true; if (!flipIn) r.flipArm = true;
  if (!r.spinArm) spinIn = 0; if (!r.flipArm) flipIn = 0;
  const spinMax = S.spin * mod(r, 'spin', 1), flipMax = S.flip * mod(r, 'spin', 1);
  // with the stick released, the rider finishes the rotation toward the nearest orientation that lands (within 100 degrees),
  // otherwise the rotation dies away; held input spins and flips at the sport's rate
  const hsA = Math.hypot(r.vx, r.vz), velYaw = Math.atan2(r.vx, r.vz), yMod = S.yawMod;
  if (spinIn) r.spinRate = approach(r.spinRate, -spinIn * spinMax, dt * 22);
  else if (hsA > 2) { let rem = wrap(velYaw - r.yaw); if (yMod === PI && Math.abs(rem) > PI / 2) rem = wrap(rem + PI); r.spinRate = Math.abs(rem) < 1.75 ? clamp(rem * 7, -spinMax, spinMax) : approach(r.spinRate, 0, dt * 9); }
  else r.spinRate = approach(r.spinRate, 0, dt * 9);
  if (flipIn) r.flipRate = approach(r.flipRate, flipIn * flipMax, dt * 18);
  else { const gp = groundPitch(r); const rem = wrap(gp - r.pitch); r.flipRate = Math.abs(rem) < 1.75 ? clamp(rem * 5, -flipMax, flipMax) : approach(r.flipRate, 0, dt * 6); }
  r.yaw = wrap(r.yaw + r.spinRate * dt); r.pitch += r.flipRate * dt; r.spinAcc += r.spinRate * dt; r.flipAcc += r.flipRate * dt;
  r.roll = approach(r.roll, 0, dt * 2); r.lean = approach(r.lean, 0, dt * 3);
  // grabs
  if (inp.grab) { if (!r.grab) { r.grab = inp.grab; r.grabT = 0; } r.grabT += dt; }
  else if (r.grab) { r.grabs.push({ g: r.grab, t: r.grabT }); r.grab = 0; r.grabT = 0; }
  r.crouch = approach(r.crouch, r.grab ? 1 : 0.3, dt * 6);
  // ballistic flight with drag
  const vl = speedOf(r), kd = P[r.sport].drag * mod(r, 'drag', 1);
  r.vx -= r.vx * kd * vl * dt; r.vz -= r.vz * kd * vl * dt; r.vy -= (G + r.vy * kd * vl) * dt;
  const ox = r.x, oz = r.z; r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt;
  const h = TR.height(r.x, r.z); r.airMaxH = Math.max(r.airMaxH, r.y - h);
  if (r.y <= h) { r.y = h; land(r); return; }
  treeCheck(r, ox, oz);
  if (r.sport === 'bike') suspStep(r, dt);
}
// landing judge: body against the ground and the direction of travel, and how hard it hit
function land(r) {
  const S = P[r.sport], n = TR.normal(r.x, r.z), v = [r.vx, r.vy, r.vz]; const vn = -dot(v, n);
  const velYaw = Math.atan2(r.vx, r.vz), hs = Math.hypot(r.vx, r.vz);
  let yawErr = Math.abs(wrap(r.yaw - velYaw)); let switched = false;
  if (S.yawMod === PI && yawErr > PI / 2) { yawErr = PI - yawErr; switched = true; }
  if (hs < 2) yawErr = 0;
  const gp = groundPitch(r); const pitchErr = Math.abs(wrap(r.pitch - gp));
  const rollErr = Math.abs(wrap(r.roll));
  const ang = Math.max(yawErr, pitchErr * 0.9, rollErr);
  const deg = (ang * 180) / PI;
  let q = 'clean', why = '';
  const absorb = S.absorb * mod(r, 'absorb', 1), hard = S.hard * mod(r, 'absorb', 1);
  if (deg > 62) { q = 'crash'; why = pitchErr > yawErr ? 'over-rotated' : 'sideways'; }
  else if (vn > hard) { q = 'crash'; why = 'too hard'; }
  else if (deg > 27 || vn > absorb || r.grab) { q = 'sloppy'; why = r.grab ? 'still grabbing' : deg > 27 ? 'off angle' : 'hard landing'; }
  if (r.surf === 'water' || TR.isWater(r.x, r.z)) { q = 'crash'; why = 'water'; }
  if (r.grab) { r.grabs.push({ g: r.grab, t: r.grabT }); r.grab = 0; }
  const res = { t: 'land', q, why, sport: r.sport, air: r.air, height: r.airMaxH, spin: r.spinAcc, flip: r.flipAcc, grabs: r.grabs.slice(), impact: vn, angle: deg, switched };
  // velocity: remove the into-ground part; sloppy costs speed; clean landings from real air keep it all
  let nv = [v[0] + vn * n[0], v[1] + vn * n[1], v[2] + vn * n[2]];
  if (q === 'sloppy') nv = nv.map((c) => c * 0.65);
  setV(r, nv); r.ground = true; r.gn = n; r.groundT = 0; r.landT = 0; r.charge = 0;
  if (switched) r.yaw = wrap(r.yaw + PI);
  r.yaw = Math.abs(wrap(r.yaw - velYaw)) < PI / 2 || hs < 2 ? (hs > 2 ? velYaw : r.yaw) : r.yaw;
  r.pitch = 0; r.roll = 0; r.spinRate = 0; r.flipRate = 0;
  if (r.sport === 'bike') r.suspV += Math.min(vn, 12) * 1.6;
  r.surf = TR.surface(r.x, r.z, null, n); r.surfT = 0.12;
  emit(r, res);
  if (q === 'crash') crash(r, why, vn);
}

// ---------------------------------------------------------------- flying sports
function flyStep(r, inp, dt) {
  const S = P[r.sport];
  r.air += dt;
  let v = [r.vx, r.vy, r.vz]; let V = Math.hypot(v[0], v[1], v[2]); if (V < 0.5) { v = [Math.sin(r.yaw) * 0.5, -0.1, Math.cos(r.yaw) * 0.5]; V = 0.5; }
  const vh = [v[0] / V, v[1] / V, v[2] / V];
  // pitch input picks the glide path: W dives, S flares (climbs while you have speed); the wing finds the lift for it.
  const pin = clamp((inp.throttle || 0) - (inp.brake || 0), -1, 1);
  r.roll = approach(r.roll, clamp(inp.steer || 0, -1, 1) * S.rollMax, dt * (r.sport === 'paraglider' ? 1.2 : 2.6));
  let gT = S.trim + (pin > 0 ? -pin * S.dive : -pin * S.flare) * mod(r, 'glide', 1);
  if (S.thrust && inp.boost && r.fuel > 0) gT += 0.6;
  if (inp.gamma != null) gT = clamp(inp.gamma, S.trim - S.dive, S.trim + S.flare + (S.thrust && inp.boost && r.fuel > 0 ? 0.6 : 0)); // bots ask for a path angle directly
  const gam = Math.asin(clamp(vh[1], -1, 1));
  const an = (G * Math.cos(gam)) / Math.max(0.35, Math.cos(r.roll)) + 1.6 * (gT - gam) * V;
  const CLmax = S.clmax * mod(r, 'lift', 1);
  let CL = clamp(an / Math.max(1, S.kL * V * V), 0, CLmax);
  r.aoa = approach(r.aoa, CL * 0.25, dt * 3); r.stall = CL >= CLmax * 0.999 && gam < gT - 0.1;
  const aL = S.kL * CL * V * V, aD = S.kD * (S.cd0 + S.k2 * CL * CL) * mod(r, 'drag', 1) * V * V;
  // lift direction: perpendicular to travel, tilted by bank
  let up0 = [-vh[0] * vh[1], 1 - vh[1] * vh[1], -vh[2] * vh[1]]; if (Math.hypot(up0[0], up0[1], up0[2]) < 0.05) up0 = [-Math.sin(r.yaw), 0, -Math.cos(r.yaw)]; up0 = norm(up0);
  const side = norm(cross(vh, up0)); // points right of travel
  const c = Math.cos(r.roll), s = Math.sin(r.roll); const ld = [up0[0] * c + side[0] * s, up0[1] * c + side[1] * s, up0[2] * c + side[2] * s];
  const a = [ld[0] * aL - vh[0] * aD, ld[1] * aL - vh[1] * aD - G, ld[2] * aL - vh[2] * aD];
  // rocket wing: thrust along the body while boost is held and fuel lasts
  r.boosting = false;
  if (S.thrust) { if (inp.boost && r.fuel > 0) { r.fuel = Math.max(0, r.fuel - dt); r.boosting = true; const th = S.thrust * mod(r, 'thrust', 1); a[0] += vh[0] * th; a[1] += vh[1] * th + 2.5; a[2] += vh[2] * th; } else r.fuel = Math.min(S.fuel, r.fuel + dt * 0.35); }
  if (r.sport === 'paraglider') a[1] += thermalAt(r.x, r.z, r.y) * 1.8 * Math.max(0, 1 - Math.abs(r.vy - thermalAt(r.x, r.z, r.y)) / 6);
  v = [v[0] + a[0] * dt, v[1] + a[1] * dt, v[2] + a[2] * dt];
  if (r.sport === 'paraglider') { const th = thermalAt(r.x, r.z, r.y); if (th) v[1] += (th * 0.9 - 0) * dt * 0.8; }
  setV(r, v);
  const hs = Math.hypot(v[0], v[2]); if (hs > 0.3) r.yaw = Math.atan2(v[0], v[2]);
  r.pitch = Math.atan2(v[1], hs) + (r.sport === 'paraglider' ? 0 : r.aoa * 0.5);
  const ox = r.x, oz = r.z; r.x += v[0] * dt; r.y += v[1] * dt; r.z += v[2] * dt;
  const h = TR.height(r.x, r.z), agl = r.y - h;
  // proximity flying (close to the ground at speed) is worth points
  if (agl < 18 && V > 25 && r.sport !== 'paraglider') { r.prox += dt; } else if (r.prox > 0 && agl >= 18) { if (r.prox > 0.6) emit(r, { t: 'prox', secs: r.prox }); r.prox = 0; }
  if (agl <= 0.3) {
    r.y = h + 0.05; const n = TR.normal(r.x, r.z); const vn = -dot(v, n);
    if (TR.isWater(r.x, r.z)) return crash(r, 'water', vn);
    if (V < S.land && vn < S.landVn) { // touch down: back to the last ground sport
      const to = r.surf === 'snow' || TR.surface(r.x, r.z) === 'snow' ? (r.lastGround === 'bike' ? 'ski' : r.lastGround) : 'bike';
      r.sport = to; r.ground = true; r.pitch = 0; r.roll = 0; { const tv = [v[0] + vn * n[0], v[1] + vn * n[1], v[2] + vn * n[2]], tl = Math.hypot(tv[0], tv[1], tv[2]) || 1, k = Math.min(tl * 0.6, 18) / tl; setV(r, tv.map((q) => q * k)); } r.landT = 0; r.groundT = 0;
      r.lastGround = to; emit(r, { t: 'touchdown', to, speed: V }); return;
    }
    return crash(r, 'terrain', V);
  }
  const t = TR.treeHit(r.x, r.y, r.z, 0.6); if (t) return crash(r, 'tree', V);
}

function crash(r, why, impact) {
  if (r.crashed) return; r.crashed = true; r.crashWhy = why; r.ground = false;
  emit(r, { t: 'crash', why, impact: impact || 0, sport: r.sport, x: r.x, y: r.y, z: r.z, vx: r.vx, vy: r.vy, vz: r.vz });
}

// one fixed step for a rider. inp: { steer, throttle, brake, jump, grab (0..3), boost, spin, flip }
function step(r, inp, dt) {
  if (r.crashed) return;
  inp = inp || {}; if (r.switchT > 0) r.switchT -= dt;
  if (FLY[r.sport]) flyStep(r, inp, dt);
  else if (r.ground) groundStep(r, inp, dt);
  else airStep(r, inp, dt);
  // keep inside the map
  const lim = TR.HALF - 30; if (Math.abs(r.x) > lim) { r.x = clamp(r.x, -lim, lim); r.vx *= -0.3; } if (Math.abs(r.z) > lim) { r.z = clamp(r.z, -lim, lim); r.vz *= -0.3; }
  r.speed = speedOf(r);
}

// state copies for rewind and the network
const KEYS = ['sport', 'lastGround', 'x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'pitch', 'roll', 'ground', 'air', 'spinAcc', 'flipAcc', 'spinRate', 'flipRate', 'susp', 'suspV', 'lean', 'edge', 'aoa', 'fuel', 'switch', 'tuck', 'crouch', 'groundT', 'landT', 'airMaxH', 'startY'];
function snapshot(r) { const s = {}; for (const k of KEYS) s[k] = r[k]; s.grabs = r.grabs ? r.grabs.slice() : []; return s; }
function restore(r, s) { for (const k of KEYS) r[k] = s[k]; r.grabs = s.grabs ? s.grabs.slice() : []; r.crashed = false; r.crashWhy = ''; r.grab = 0; r.grabT = 0; r.charge = 0; r.events = []; r.prox = 0; r.surfT = 0; return r; }
// a ring buffer of snapshots: push every interval, rewind walks back through it
function Rewind(secs, every) { this.every = every || 0.1; this.max = Math.ceil((secs || 12) / this.every); this.buf = []; this.acc = 0; }
Rewind.prototype.record = function (r, dt) { this.acc += dt; if (this.acc < this.every) return; this.acc = 0; if (r.crashed) return; this.buf.push(snapshot(r)); if (this.buf.length > this.max) this.buf.shift(); };
// step back n snapshots (keeps at least one); returns the snapshot now at the end
Rewind.prototype.back = function (n) { const k = Math.max(1, this.buf.length - (n || 1)); this.buf.length = k; return this.buf[k - 1] || null; };
// the most recent snapshot at least `secs` old where the rider was safe (on the ground, or flying high enough)
Rewind.prototype.safe = function (secs) { const skip = Math.ceil((secs || 1) / this.every); for (let i = this.buf.length - 1 - skip; i >= 0; i--) { const s = this.buf[i]; if (s.ground || (FLY[s.sport] && s.y - TR.height(s.x, s.z) > 25)) { this.buf.length = i + 1; return s; } } return this.buf[0] || null; };
Rewind.prototype.clear = function () { this.buf = []; this.acc = 0; };

return { G, SPORTS, GROUND, FLY, P, THERMALS, thermalAt, newRider, step, switchSport, snapshot, restore, Rewind, speedOf, wrap, clamp, approach, groundPitch, land, crash };
});
