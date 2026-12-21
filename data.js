// Higanbana Peaks v1.0: game data. Events (races, trick events, the mass start), trails and kickers on the mountain,
// gear and outfits, the career (stars and unlocks), the in-game credit economy, settings defaults and save checks.
// All currency is in-game credits: nothing can be bought with real money and nothing can be cashed out.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./terrain.js'));
  else root.HPData = factory(root.HPTerrain);
})(typeof self !== 'undefined' ? self : this, function (TR) {
'use strict';
const VERSION = '1.0.0';
const SPORT_NAMES = { bike: 'Mountain bike', ski: 'Ski', snowboard: 'Snowboard', wingsuit: 'Wingsuit', paraglider: 'Paraglider', rocketwing: 'Rocket wing' };
const SPAWN = { x: 262, z: 760, yaw: Math.PI };

// ---------------------------------------------------------------- events
// cp: checkpoints { x, z, r (radius), sport (the stretch that ends here), agl (air ring: height above ground) or y }
// stars: [bronze, silver, gold]: times in seconds for races, points for trick events, finishing place for the mass start
const EVENTS = [
  { id: 'lakeside', name: 'Lakeside Sprint', kind: 'race', sport: 'bike', req: 0, reward: 300, stars: [150, 125, 112], bots: 5,
    desc: 'Pedal the east shore of Akane Lake from Base Camp to the lily fields.',
    cp: [{ x: 300, z: 800 }, { x: 470, z: 1040 }, { x: 440, z: 1380 }, { x: 180, z: 1620 }, { x: -160, z: 1690 }] },
  { id: 'redcanyon', name: 'Red Canyon Run', kind: 'race', sport: 'bike', req: 2, reward: 450, stars: [190, 160, 145], bots: 7,
    desc: 'Downhill through the red walls of the canyon, all the way to the lake.',
    cp: [{ x: -520, z: -780 }, { x: -555, z: -520 }, { x: -480, z: -230 }, { x: -515, z: 90 }, { x: -440, z: 390 }, { x: -340, z: 680 }] },
  { id: 'couloir', name: 'Summit Couloir', kind: 'race', sport: 'ski', req: 3, reward: 500, stars: [75, 62, 55], bots: 6,
    desc: 'Gates down the south face of Higanbana Peak. Carve, do not skid.',
    cp: [{ x: 0, z: -1250 }, { x: -60, z: -1120 }, { x: 40, z: -1000 }, { x: -40, z: -900 }, { x: 25, z: -800 }, { x: 0, z: -700 }] },
  { id: 'kurogane', name: 'Kurogane Kicker Park', kind: 'trick', sport: 'snowboard', req: 4, reward: 450, stars: [2500, 6000, 11000], limit: 80,
    desc: 'Six kickers down the Kurogane snowfield. Chain tricks into combos before the clock runs out.',
    cp: [{ x: -1150, z: -1150 }, { x: -1150, z: -650 }],
    kickers: [{ x: -1150, z: -1060 }, { x: -1140, z: -990 }, { x: -1155, z: -920 }, { x: -1145, z: -850 }, { x: -1150, z: -780 }, { x: -1145, z: -715 }] },
  { id: 'kasa', name: 'Kasa Gorge Descent', kind: 'race', sport: 'bike', req: 6, reward: 600, stars: [200, 170, 152], bots: 7,
    desc: 'The narrow gorge from the snowline to the valley. Tight walls, fast floor.',
    cp: [{ x: 560, z: -800 }, { x: 605, z: -520 }, { x: 485, z: -225 }, { x: 420, z: 95 }, { x: 300, z: 415 }, { x: 125, z: 750 }] },
  { id: 'shiro', name: 'Shiro Slalom', kind: 'race', sport: 'snowboard', req: 8, reward: 650, stars: [70, 58, 51], bots: 6,
    desc: 'Snowboard gates on the broad face of Shiro Dome.',
    cp: [{ x: 1100, z: -1110 }, { x: 1040, z: -1030 }, { x: 1140, z: -950 }, { x: 1050, z: -850 }, { x: 1120, z: -750 }, { x: 1080, z: -650 }] },
  { id: 'pinejumps', name: 'Pine Jumps', kind: 'trick', sport: 'bike', req: 10, reward: 600, stars: [2000, 5000, 9000], limit: 75,
    desc: 'A dirt line through the trees on Tsuki Knoll with five kickers.',
    cp: [{ x: 880, z: 80 }, { x: 560, z: 520 }],
    kickers: [{ x: 830, z: 150 }, { x: 780, z: 225 }, { x: 725, z: 300 }, { x: 670, z: 375 }, { x: 615, z: 450 }] },
  { id: 'peakdrop', name: 'Peak Drop', kind: 'race', sport: 'wingsuit', req: 12, reward: 750, stars: [58, 50, 45], bots: 6,
    desc: 'Jump off the summit and fly the rings down the south face. Land on the meadow.',
    cp: [{ x: 0, z: -1350, sport: 'wingsuit', agl: 40 }, { x: 0, z: -1050, agl: 70, sport: 'wingsuit', r: 26 }, { x: 40, z: -760, agl: 60, sport: 'wingsuit', r: 26 }, { x: 0, z: -470, agl: 45, sport: 'wingsuit', r: 26 }, { x: -40, z: -200, agl: 30, sport: 'wingsuit', r: 28 }, { x: -60, z: 60, sport: 'bike', r: 30 }] },
  { id: 'thermals', name: 'Thermal Tour', kind: 'race', sport: 'paraglider', req: 14, reward: 750, stars: [170, 140, 125], bots: 5,
    desc: 'Launch above Tsuki Knoll and glide the rings to the finish over Base Camp. Thermals lift you if you run low.',
    cp: [{ x: 920, z: 60, sport: 'paraglider', y: 400 }, { x: 760, z: 160, y: 375, sport: 'paraglider', r: 32 }, { x: 640, z: 0, y: 345, sport: 'paraglider', r: 32 }, { x: 520, z: 220, y: 310, sport: 'paraglider', r: 32 }, { x: 420, z: 470, y: 270, sport: 'paraglider', r: 32 }, { x: 300, z: 680, y: 225, sport: 'paraglider', r: 34 }] },
  { id: 'mass', name: 'Summit Mass Start', kind: 'mass', sport: 'ski', req: 5, reward: 900, stars: [10, 5, 1], bots: 20,
    desc: 'Twenty riders and you, from the summit to the lake: ski the snowfield, wingsuit off the ledge, bike to the shore.',
    cp: [{ x: 0, z: -1300 }, { x: -30, z: -1120, sport: 'ski' }, { x: 20, z: -960, sport: 'ski', r: 22 }, { x: 0, z: -880, sport: 'ski', r: 22 },
      { x: 20, z: -620, agl: 55, sport: 'wingsuit', r: 30 }, { x: 0, z: -330, agl: 30, sport: 'wingsuit', r: 32 }, { x: -20, z: -80, sport: 'bike', r: 30 }, { x: -60, z: 300, sport: 'bike' }, { x: -120, z: 700, sport: 'bike' }, { x: -190, z: 880, sport: 'bike' }] },
  { id: 'rocketline', name: 'Rocket Line', kind: 'race', sport: 'rocketwing', req: 20, reward: 1000, stars: [80, 68, 60], bots: 5,
    desc: 'Boost from the valley up over Higanbana Peak and across to Shiro Dome. Fuel refills while you glide.',
    cp: [{ x: 200, z: 420, sport: 'rocketwing', agl: 60 }, { x: 150, z: 100, agl: 140, sport: 'rocketwing', r: 30 }, { x: 60, z: -400, agl: 220, sport: 'rocketwing', r: 32 }, { x: 0, z: -900, agl: 150, sport: 'rocketwing', r: 32 }, { x: 0, z: -1400, agl: 70, sport: 'rocketwing', r: 34 }, { x: 250, z: -1650, agl: 100, sport: 'rocketwing', r: 34 }, { x: 700, z: -1550, agl: 100, sport: 'rocketwing', r: 34 }, { x: 1000, z: -1150, agl: 110, sport: 'rocketwing', r: 60 }] },
];
const EV = {}; for (const e of EVENTS) EV[e.id] = e;

// free-roam kickers (on top of the ones events bring)
const KICKERS = [
  { x: 330, z: 690 }, { x: 360, z: 640 }, { x: 200, z: 640 },  // Base Camp bike park
  { x: 30, z: -1180 }, { x: -20, z: -1060 }, { x: 60, z: -960 }, // summit snow
  { x: 1080, z: -1050 }, { x: -1050, z: -1000 }, { x: -480, z: -350 }, { x: 470, z: -100 },
];

// a trail for every ground course (cleared of trees), plus two free-roam trails
const TRAILS = { basecamp: { pts: [[262, 760], [330, 690], [420, 560], [560, 520]] }, valley: { pts: [[262, 760], [100, 500], [0, 200], [-100, -100]] } };
function courseCps(e) { return e.cp.map((c, i) => { const y = c.y != null ? c.y : c.agl != null ? TR.height(c.x, c.z) + c.agl : null; return Object.assign({ r: c.r || (y != null ? 26 : 18), i }, c, { y, sport: c.sport || e.sport }); }); }
// the same Catmull-Rom curve the bots ride (bots.js buildLine), so the cleared trail matches their line
function smoothPts(pts, step) {
  const out = [], P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2), n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3); out.push([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])]); }
  }
  out.push(pts[pts.length - 1]); return out;
}
let applied = false;
function applyWorld() {
  if (applied) return; applied = true;
  const t = Object.assign({}, TRAILS);
  for (const e of EVENTS) { const pts = e.cp.filter((c) => c.agl == null && c.y == null).map((c) => [c.x, c.z]); if (pts.length > 1) t['ev_' + e.id] = { pts: smoothPts(pts, 16) }; }
  TR.setTrails(t);
  const k = KICKERS.slice(); for (const e of EVENTS) if (e.kickers) k.push(...e.kickers);
  TR.addKickers(k);
}

// ---------------------------------------------------------------- stars, rewards, career
// a result's stars: races and the mass start want a smaller number, trick events a bigger one
function starsFor(e, v) {
  if (v == null || !isFinite(v)) return 0; const s = e.stars; let n = 0;
  if (e.kind === 'trick') { for (let i = 0; i < 3; i++) if (v >= s[i]) n = i + 1; }
  else for (let i = 0; i < 3; i++) if (v <= s[i]) n = i + 1;
  return n;
}
// credits for a finished event: a base for finishing plus a share per star, extra the first time a star is earned
function rewardFor(e, stars, prevStars) { const base = Math.round(e.reward * 0.3), per = Math.round(e.reward * 0.25); return base + per * stars + Math.max(0, stars - (prevStars || 0)) * per; }
const totalStars = (save) => Object.values(save.stars || {}).reduce((a, b) => a + (b | 0), 0);
const MAX_STARS = EVENTS.length * 3;
const unlocked = (save, e) => totalStars(save) >= e.req;
const RANKS = [[0, 'Rookie'], [6, 'Local'], [12, 'Regular'], [18, 'Pro'], [26, 'Legend']];
const rankOf = (stars) => { let r = RANKS[0][1]; for (const [n, name] of RANKS) if (stars >= n) r = name; return r; };
const sportUnlocked = (save, s) => s !== 'rocketwing' || totalStars(save) >= 18;

// ---------------------------------------------------------------- gear (stat changes) and outfits (looks only)
// mods: drag, grip, absorb, spin, push, sidecut, lift, glide, thrust (multipliers on the physics)
const GEAR = [
  { id: 'bike_trail', sport: 'bike', name: 'Trail Hardtail', price: 0, req: 0, mods: {}, desc: 'All-round bike.' },
  { id: 'bike_jump', sport: 'bike', name: 'Dirt Jumper', price: 1800, req: 4, mods: { spin: 1.15, absorb: 0.92, push: 1.05 }, desc: 'Spins faster, lands harder.' },
  { id: 'bike_enduro', sport: 'bike', name: 'Enduro 160', price: 2600, req: 8, mods: { absorb: 1.2, grip: 1.06, drag: 0.97 }, desc: 'More travel and grip.' },
  { id: 'bike_dh', sport: 'bike', name: 'Downhill 200', price: 4200, req: 15, mods: { absorb: 1.35, grip: 1.08, drag: 0.92, push: 0.9 }, desc: 'Fast and planted downhill, slow to pedal.' },
  { id: 'ski_all', sport: 'ski', name: 'All-Mountain 172', price: 0, req: 0, mods: {}, desc: 'All-round skis.' },
  { id: 'ski_free', sport: 'ski', name: 'Twin Tip 168', price: 1600, req: 3, mods: { spin: 1.15, absorb: 1.05 }, desc: 'For the park.' },
  { id: 'ski_race', sport: 'ski', name: 'GS Race 185', price: 3200, req: 9, mods: { drag: 0.9, grip: 1.1, sidecut: 1.25 }, desc: 'Long carves, high speed.' },
  { id: 'board_free', sport: 'snowboard', name: 'Freeride 156', price: 0, req: 0, mods: {}, desc: 'All-round board.' },
  { id: 'board_park', sport: 'snowboard', name: 'Park 152', price: 1600, req: 4, mods: { spin: 1.18, absorb: 1.05 }, desc: 'Soft and spinny.' },
  { id: 'board_carve', sport: 'snowboard', name: 'Carver 162', price: 3000, req: 10, mods: { grip: 1.12, drag: 0.93 }, desc: 'Holds an edge at speed.' },
  { id: 'wing_std', sport: 'wingsuit', name: 'Glide Suit', price: 0, req: 0, mods: {}, desc: 'Stable wingsuit.' },
  { id: 'wing_speed', sport: 'wingsuit', name: 'Speed Suit', price: 3500, req: 12, mods: { drag: 0.88, lift: 0.97 }, desc: 'Faster, drops quicker.' },
  { id: 'para_school', sport: 'paraglider', name: 'School Wing', price: 0, req: 0, mods: {}, desc: 'Forgiving wing.' },
  { id: 'para_xc', sport: 'paraglider', name: 'Cross-Country Wing', price: 3000, req: 10, mods: { drag: 0.86, lift: 1.05 }, desc: 'Better glide.' },
  { id: 'rocket_mk1', sport: 'rocketwing', name: 'Rocket Wing Mk1', price: 0, req: 18, mods: {}, desc: 'Unlocks at 18 stars.' },
  { id: 'rocket_mk2', sport: 'rocketwing', name: 'Rocket Wing Mk2', price: 5000, req: 24, mods: { thrust: 1.2, drag: 0.95 }, desc: 'More thrust.' },
];
const GEARS = {}; for (const g of GEAR) GEARS[g.id] = g;
const COLORS = { red: '#d8283a', white: '#eeeeee', black: '#22222a', teal: '#1aa6a0', orange: '#ee7a20', yellow: '#e8c82a', blue: '#2a5ad8', pink: '#ee6aa8', green: '#3a9a3a', purple: '#7a3ac8' };
const OUTFITS = [
  { id: 'jacket_red', slot: 'jacket', name: 'Red Jacket', color: 'red', price: 0, req: 0 }, { id: 'jacket_teal', slot: 'jacket', name: 'Teal Jacket', color: 'teal', price: 0, req: 0 },
  { id: 'jacket_white', slot: 'jacket', name: 'White Jacket', color: 'white', price: 400, req: 2 }, { id: 'jacket_orange', slot: 'jacket', name: 'Orange Jacket', color: 'orange', price: 500, req: 4 },
  { id: 'jacket_black', slot: 'jacket', name: 'Black Jacket', color: 'black', price: 700, req: 8 }, { id: 'jacket_lily', slot: 'jacket', name: 'Higanbana Jacket', color: 'red', pattern: 'lily', price: 1800, req: 20 },
  { id: 'pants_black', slot: 'pants', name: 'Black Pants', color: 'black', price: 0, req: 0 }, { id: 'pants_blue', slot: 'pants', name: 'Blue Pants', color: 'blue', price: 300, req: 1 },
  { id: 'pants_white', slot: 'pants', name: 'White Pants', color: 'white', price: 450, req: 6 }, { id: 'pants_green', slot: 'pants', name: 'Green Pants', color: 'green', price: 450, req: 10 },
  { id: 'helmet_white', slot: 'helmet', name: 'White Helmet', color: 'white', price: 0, req: 0 }, { id: 'helmet_yellow', slot: 'helmet', name: 'Yellow Helmet', color: 'yellow', price: 350, req: 3 },
  { id: 'helmet_pink', slot: 'helmet', name: 'Pink Helmet', color: 'pink', price: 500, req: 7 }, { id: 'helmet_purple', slot: 'helmet', name: 'Purple Helmet', color: 'purple', price: 800, req: 14 },
  { id: 'helmet_gold', slot: 'helmet', name: 'Gold Helmet', color: 'yellow', pattern: 'shine', price: 2500, req: MAX_STARS },
];
const OUTFIT = {}; for (const o of OUTFITS) OUTFIT[o.id] = o;
const ECON = { startCredits: 250 };
// in-game credits only. Returns the new save or null when it can't be bought.
function buy(save, id) {
  const it = GEARS[id] || OUTFIT[id]; if (!it) return null;
  const owned = save.owned || []; if (owned.includes(id)) return null;
  if (totalStars(save) < it.req || !canAfford(save.credits, it.price)) return null;
  return Object.assign({}, save, { credits: save.credits - it.price, owned: owned.concat([id]) });
}
const canAfford = (cash, price) => typeof cash === 'number' && isFinite(cash) && cash >= 0 && price >= 0 && cash >= price;
function modsFor(save, sport) { const id = (save.gear || {})[sport]; const g = GEARS[id]; return g && g.sport === sport ? g.mods : {}; }

// ---------------------------------------------------------------- settings and saves
const ACTIONS = [
  ['forward', 'Pedal / tuck / dive', 'KeyW'], ['back', 'Brake / flare', 'KeyS'], ['left', 'Steer left', 'KeyA'], ['right', 'Steer right', 'KeyD'],
  ['jump', 'Jump (hold to charge)', 'Space'], ['grab', 'Grab', 'ShiftLeft'], ['boost', 'Rocket boost', 'KeyF'], ['rewind', 'Rewind (hold)', 'KeyR'],
  ['prev', 'Previous sport', 'KeyQ'], ['next', 'Next sport', 'KeyE'], ['camera', 'Camera view', 'KeyC'], ['map', 'Map', 'KeyM'], ['restart', 'Restart event', 'Backspace'],
  ['s1', 'Mountain bike', 'Digit1'], ['s2', 'Ski', 'Digit2'], ['s3', 'Snowboard', 'Digit3'], ['s4', 'Wingsuit', 'Digit4'], ['s5', 'Paraglider', 'Digit5'], ['s6', 'Rocket wing', 'Digit6'],
];
const DEFAULT_SETTINGS = { ps2: true, draw: 1600, trees: 1, fov: 70, sens: 1, padSens: 1, invertY: false, deadzone: 0.18, master: 0.8, sfx: 1, music: 0.5, shake: true, units: 'kmh', keys: {} };
for (const a of ACTIONS) DEFAULT_SETTINGS.keys[a[0]] = a[2];
function sanitizeSettings(s) {
  const d = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)); if (!s || typeof s !== 'object') return d;
  const num = (k, a, b) => { if (typeof s[k] === 'number' && isFinite(s[k])) d[k] = Math.min(b, Math.max(a, s[k])); };
  num('draw', 600, 2400); num('trees', 0, 1.5); num('fov', 55, 95); num('sens', 0.2, 3); num('padSens', 0.2, 3); num('deadzone', 0.05, 0.5); num('master', 0, 1); num('sfx', 0, 1); num('music', 0, 1);
  for (const k of ['ps2', 'invertY', 'shake']) if (typeof s[k] === 'boolean') d[k] = s[k];
  if (s.units === 'kmh' || s.units === 'mph') d.units = s.units;
  if (s.keys && typeof s.keys === 'object') for (const a of ACTIONS) { const v = s.keys[a[0]]; if (typeof v === 'string' && /^[A-Za-z0-9]{1,24}$/.test(v)) d.keys[a[0]] = v; }
  return d;
}
// rebind one action; a key already used by another action swaps with it
function rebind(keys, action, code) { const k = Object.assign({}, keys); const other = Object.keys(k).find((a) => k[a] === code && a !== action); if (other) k[other] = k[action]; k[action] = code; return k; }
function defaultSave() { return { v: 1, name: 'Rider', credits: ECON.startCredits, stars: {}, best: {}, owned: GEAR.filter((g) => g.price === 0 && g.req === 0).map((g) => g.id).concat(OUTFITS.filter((o) => o.price === 0).map((o) => o.id)), gear: { bike: 'bike_trail', ski: 'ski_all', snowboard: 'board_free', wingsuit: 'wing_std', paraglider: 'para_school', rocketwing: 'rocket_mk1' }, outfit: { jacket: 'jacket_red', pants: 'pants_black', helmet: 'helmet_white' }, stats: { tricks: 0, bestCombo: 0, crashes: 0, km: 0 } }; }
function sanitizeSave(s) {
  const d = defaultSave(); if (!s || typeof s !== 'object' || s.v !== 1) return d;
  if (typeof s.name === 'string') d.name = s.name.replace(/[^\w .\-']/g, '').slice(0, 16) || 'Rider';
  if (typeof s.credits === 'number' && isFinite(s.credits)) d.credits = Math.max(0, Math.min(1e7, Math.floor(s.credits)));
  for (const e of EVENTS) { const n = s.stars && s.stars[e.id]; if (Number.isInteger(n) && n >= 0 && n <= 3) d.stars[e.id] = n; const b = s.best && s.best[e.id]; if (typeof b === 'number' && isFinite(b) && b > 0) d.best[e.id] = b; }
  if (Array.isArray(s.owned)) for (const id of s.owned) if ((GEARS[id] || OUTFIT[id]) && !d.owned.includes(id)) d.owned.push(id);
  if (s.gear) for (const sp in d.gear) { const g = GEARS[s.gear[sp]]; if (g && g.sport === sp && d.owned.concat(['rocket_mk1']).includes(g.id)) d.gear[sp] = g.id; }
  if (s.outfit) for (const sl in d.outfit) { const o = OUTFIT[s.outfit[sl]]; if (o && o.slot === sl && d.owned.includes(o.id)) d.outfit[sl] = o.id; }
  if (s.stats) for (const k in d.stats) if (typeof s.stats[k] === 'number' && isFinite(s.stats[k])) d.stats[k] = Math.max(0, s.stats[k]);
  return d;
}
const fmtTime = (s) => { if (s == null || !isFinite(s)) return '--:--.-'; const m = Math.floor(s / 60), r = s - m * 60; return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1); };

return { VERSION, SPORT_NAMES, SPAWN, EVENTS, EV, KICKERS, TRAILS, courseCps, applyWorld, starsFor, rewardFor, totalStars, MAX_STARS, unlocked, RANKS, rankOf, sportUnlocked,
  GEAR, GEARS, COLORS, OUTFITS, OUTFIT, ECON, buy, canAfford, modsFor, ACTIONS, DEFAULT_SETTINGS, sanitizeSettings, rebind, defaultSave, sanitizeSave, fmtTime };
});
