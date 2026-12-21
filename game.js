// Higanbana Peaks v1.0: the game core. Renderer with the 480p PS2 pass, input (keyboard, mouse, gamepad, remappable keys),
// the rider loop (fixed 120 Hz physics, instant sport switching, tricks and combos, crashes with a ragdoll, rewind),
// events (races, trick events, the mass start, personal-best ghosts), free-roam trail riders, the chase camera, the HUD
// and the minimap. Menus live in ui.js, online play in online.js. Exposes window.HP (and window.__hp with ?debug=1).
(function () {
'use strict';
const T = window.THREE, TR = window.HPTerrain, PH = window.HPPhys, TK = window.HPTricks, BOTS = window.HPBots, EV = window.HPEvents, D = window.HPData, RG = window.HPRag, A = window.HPAudio, G = window.HPGfx;
const Q = new URLSearchParams(location.search);
const HP = window.HP = { T, TR, PH, TK, BOTS, EV, D, RG, A, G, debug: Q.has('debug'), speed: Math.max(0.1, Math.min(8, +(Q.get('fast') || 1))), frame: 0, mode: 'title', paused: false, fps: 0, net: { active: false } };
if (HP.debug) window.__hp = HP;
const $ = (id) => document.getElementById(id);
const clamp = PH.clamp;

// ---------------------------------------------------------------- saves and settings (in-game credits only)
const SKEY = 'hpeaks.save.v1', SETKEY = 'hpeaks.settings.v1', GKEY = (id) => 'hpeaks.ghost.' + id;
function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
HP.save = D.sanitizeSave(loadJSON(SKEY));
HP.settings = D.sanitizeSettings(loadJSON(SETKEY));
HP.writeSave = () => { try { localStorage.setItem(SKEY, JSON.stringify(HP.save)); } catch (e) { /* storage full or blocked */ } };
HP.writeSettings = () => { try { localStorage.setItem(SETKEY, JSON.stringify(HP.settings)); } catch (e) { /* */ } };
HP.loadGhost = (id) => BOTS.sanitizeGhost(loadJSON(GKEY(id)));
HP.storeGhost = (id, frames) => { try { localStorage.setItem(GKEY(id), JSON.stringify(frames)); } catch (e) { /* */ } };
HP.resetSave = () => { HP.save = D.defaultSave(); HP.writeSave(); for (const e of D.EVENTS) try { localStorage.removeItem(GKEY(e.id)); } catch (x) { /* */ } applyLook(); };

D.applyWorld();

// ---------------------------------------------------------------- renderer + PS2 pass (480 lines, nearest upscale, dither, 15-bit colour)
let renderer = null, scene = null, camera = null, PS = null;
const canvas = $('c');
function initRenderer() {
  try { renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }
  catch (e) { const m = document.createElement('div'); m.className = 'nogl'; m.textContent = 'WebGL is not available in this browser, so the game cannot start.'; document.body.appendChild(m); return false; }
  renderer.outputColorSpace = T.SRGBColorSpace;
  camera = new T.PerspectiveCamera(70, 16 / 9, 0.3, 4000);
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, res: { value: new T.Vector2(640, 480) } }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 res; varying vec2 vUv;
      float bayer(vec2 p){ int x = int(mod(p.x, 4.0)), y = int(mod(p.y, 4.0)); int i = x + y * 4;
        float m[16]; m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
        for (int k = 0; k < 16; k++) if (k == i) return m[k] / 16.0; return 0.0; }
      void main(){ vec2 px = floor(vUv * res); vec4 c = texture2D(tDiffuse, (px + 0.5) / res);
        vec3 s = pow(max(c.rgb, 0.0), vec3(1.0 / 2.2)); float d = bayer(px) - 0.5; s = floor(s * 31.0 + 0.5 + d * 0.9) / 31.0;
        gl_FragColor = vec4(pow(clamp(s, 0.0, 1.0), vec3(2.2)), 1.0);
        #include <colorspace_fragment>
      }` }));
  quad.frustumCulled = false;
  PS = { rt: null, scene: new T.Scene(), cam: new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad, h: 480 };
  PS.scene.add(quad);
  onResize(); window.addEventListener('resize', onResize);
  return true;
}
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  if (renderer) {
    if (HP.settings.ps2) { renderer.setPixelRatio(1); renderer.setSize(w, h, false); const ih = Math.min(PS.h, h), iw = Math.round((ih * w) / h); if (PS.rt) PS.rt.dispose(); PS.rt = new T.WebGLRenderTarget(iw, ih, { minFilter: T.NearestFilter, magFilter: T.NearestFilter, depthBuffer: true }); PS.quad.material.uniforms.tDiffuse.value = PS.rt.texture; PS.quad.material.uniforms.res.value.set(iw, ih); }
    else { renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); renderer.setSize(w, h, false); }
  }
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
}
HP.applySettings = () => {
  const s = HP.settings; onResize(); if (camera) { camera.far = 4600; camera.updateProjectionMatrix(); }
  if (scene && scene.fog) scene.fog.density = 0.85 / s.draw;
  A.setVolumes(s.master, s.sfx, s.music); HP.writeSettings();
};
function renderFrame() {
  if (HP.settings.ps2) { renderer.setRenderTarget(PS.rt); renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.render(PS.scene, PS.cam); }
  else renderer.render(scene, camera);
}

// ---------------------------------------------------------------- input
const keys = Object.create(null); let pressed = Object.create(null);
let codeToAct = {}; HP.rebuildKeys = () => { codeToAct = {}; for (const a in HP.settings.keys) codeToAct[HP.settings.keys[a]] = a; };
HP.rebuildKeys();
HP.keyCapture = null; // ui.js sets this while waiting for a key to rebind
window.addEventListener('keydown', (e) => {
  if (HP.keyCapture) { e.preventDefault(); HP.keyCapture(e.code); return; }
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
  const a = codeToAct[e.code]; if (a || e.code === 'Escape' || e.code === 'Tab') e.preventDefault();
  if (!keys[e.code]) pressed[e.code] = true; keys[e.code] = true;
  if (e.code === 'Escape') HP.ui && HP.ui.escape();
  A.init();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
const act = (a) => !!keys[HP.settings.keys[a]];
const actPressed = (a) => !!pressed[HP.settings.keys[a]];
// mouse look (pointer lock while riding)
const look = { yaw: 0, pitch: 0, idle: 9 };
canvas.addEventListener('click', () => { A.init(); if (HP.mode === 'play' && !HP.paused && canvas.requestPointerLock) try { canvas.requestPointerLock(); } catch (e) { /* */ } });
document.addEventListener('mousemove', (e) => { if (document.pointerLockElement !== canvas) return; const s = 0.0025 * HP.settings.sens; look.yaw -= e.movementX * s; look.pitch = clamp(look.pitch + e.movementY * s * (HP.settings.invertY ? -1 : 1), -0.6, 1.1); look.idle = 0; });
// gamepad (standard mapping)
const pad = { on: false, steer: 0, flip: 0, thr: 0, brk: 0, lx: 0, ly: 0, rx: 0, ry: 0, b: [], prev: [] };
function pollPad() {
  const gps = navigator.getGamepads ? navigator.getGamepads() : []; let gp = null; for (const g of gps || []) if (g && g.connected) { gp = g; break; }
  pad.prev = pad.b; pad.on = !!gp; if (!gp) { pad.b = []; return; }
  const dz = HP.settings.deadzone; const ax = (v) => { const a = Math.abs(v); return a < dz ? 0 : Math.sign(v) * Math.pow((a - dz) / (1 - dz), 1.4); };
  pad.lx = ax(gp.axes[0] || 0); pad.ly = ax(gp.axes[1] || 0); pad.rx = ax(gp.axes[2] || 0); pad.ry = ax(gp.axes[3] || 0);
  pad.b = gp.buttons.map((b) => b.pressed || b.value > 0.5); pad.thr = gp.buttons[7] ? gp.buttons[7].value : 0; pad.brk = gp.buttons[6] ? gp.buttons[6].value : 0;
  if (Math.abs(pad.rx) + Math.abs(pad.ry) > 0) { const s = 2.6 * HP.settings.padSens; look.yaw -= pad.rx * s * 0.016; look.pitch = clamp(look.pitch + pad.ry * s * 0.016 * (HP.settings.invertY ? -1 : 1), -0.6, 1.1); look.idle = 0; }
}
const padDown = (i) => !!pad.b[i], padHit = (i) => !!pad.b[i] && !pad.prev[i];
HP.forceInput = null; // tests and bots can drive the player
let steerK = 0, grabKind = 0;
function readInput(dt) {
  if (HP.forceInput) return Object.assign({ steer: 0, throttle: 0, brake: 0 }, HP.forceInput);
  const r = HP.rider; const fly = PH.FLY[r.sport];
  let st = (act('right') ? 1 : 0) - (act('left') ? 1 : 0);
  steerK = PH.approach(steerK, st, dt * (st ? (r.ground ? 4.5 : 9) : 8));
  let steer = Math.abs(pad.lx) > Math.abs(steerK) ? pad.lx : steerK;
  let thr = Math.max(act('forward') ? 1 : 0, pad.thr, !r.ground || fly ? Math.max(0, -pad.ly) : 0), brk = Math.max(act('back') ? 1 : 0, pad.brk, !r.ground || fly ? Math.max(0, pad.ly) : 0);
  const jump = act('jump') || padDown(0);
  const grabHeld = act('grab') || padDown(2);
  if (grabHeld && !grabKind) grabKind = Math.abs(steer) > 0.4 ? 2 : brk > 0.4 ? 3 : 1; else if (!grabHeld) grabKind = 0;
  const boost = act('boost') || padDown(1);
  return { steer, throttle: thr, brake: brk, jump, grab: grabKind, boost };
}

// ---------------------------------------------------------------- world, player, models
let rider = null, model = null, rag = null, ragBody = null, rw = null, combo = null;
HP.applyLook = applyLook;
function applyLook() {
  if (!scene) return; if (model) G.removeRider(model); model = G.makeRider(HP.save.outfit);
  if (ragBody) scene.remove(ragBody.grp); ragBody = G.makeRagBody(HP.save.outfit);
  if (rider) rider.mods = D.modsFor(HP.save, rider.sport);
}
function newPlayer(x, z, yaw, sport, y) {
  rider = HP.rider = PH.newRider(sport || 'bike', x, z, yaw);
  if (PH.FLY[rider.sport]) { rider.ground = false; rider.y = y != null ? y : TR.height(x, z) + 60; const v = rider.sport === 'paraglider' ? 10 : 34; rider.vx = Math.sin(yaw) * v; rider.vz = Math.cos(yaw) * v; }
  rider.mods = D.modsFor(HP.save, rider.sport); rw = HP.rw = new PH.Rewind(12, 0.1); combo = HP.combo = new TK.Combo(); rag = null; HP.crash = null; if (ragBody) ragBody.grp.visible = false;
  cam.reset = true; if (HP.ready) HP.hudSport();
}
HP.teleport = (x, z, yaw, sport, y) => { newPlayer(x, z, yaw == null ? rider.yaw : yaw, sport || rider.sport, y); };

// ---------------------------------------------------------------- sport switching
HP.switchSport = (s) => {
  if (!rider || rider.crashed || HP.rewinding) return false;
  if (!D.sportUnlocked(HP.save, s)) { HP.toast('The rocket wing unlocks at 18 stars.'); return false; }
  const ok = PH.switchSport(rider, s); if (ok) { rider.mods = D.modsFor(HP.save, s); A.play('switchS'); HP.hudSport(); } return ok;
};

// ---------------------------------------------------------------- events
HP.ev = null;
let botModels = [], ghost = null, ghostModel = null, rec = null, evAcc = 0;
HP.startEvent = (id, opts) => {
  opts = opts || {}; const e = D.EV[id]; if (!e) return false;
  HP.endEvent(true);
  const s = new EV.Session(e, { name: HP.save.name, bots: opts.online ? 0 : e.bots });
  const sp = s.startPos(); newPlayer(sp.x, sp.z, sp.yaw, sp.sport, sp.y);
  for (const b of s.bots) { const m = G.makeRider(botLook(b), { label: b.name }); botModels.push(m); }
  ghost = HP.loadGhost(id); if (ghost && !opts.online) ghostModel = G.makeRider(HP.save.outfit, { ghost: true });
  rec = new BOTS.GhostRec(); evAcc = 0;
  G.setCourse(s.cps.slice());
  HP.ev = { s, e, online: !!opts.online, done: false };
  HP.ambient(false); HP.setMode('play'); HP.ui && HP.ui.closeAll(); HP.hudEvent(true);
  if (e.kind === 'trick') HP.toast(`${e.name}: ${e.limit} s. Chain tricks into combos.`); else HP.toast(e.name + ': ' + e.desc);
  return true;
};
function botLook(b) { const js = ['jacket_teal', 'jacket_white', 'jacket_orange', 'jacket_black', 'jacket_red']; const ps = ['pants_black', 'pants_blue', 'pants_white', 'pants_green']; const hs = ['helmet_white', 'helmet_yellow', 'helmet_pink', 'helmet_purple']; const n = +b.id.replace(/\D/g, '') || 0; return { jacket: js[n % js.length], pants: ps[(n >> 1) % ps.length], helmet: hs[(n >> 2) % hs.length] }; }
HP.endEvent = (silent) => {
  if (!HP.ev) return; for (const m of botModels) G.removeRider(m); botModels = []; if (ghostModel) G.removeRider(ghostModel); ghostModel = null; ghost = null; G.setCourse(null); HP.ev = null; HP.hudEvent(false);
  if (!silent) HP.ambient(true);
};
HP.restartEvent = () => { if (HP.ev) { const id = HP.ev.e.id, on = HP.ev.online; HP.startEvent(id, { online: on }); } };
function finishEvent() {
  const ev = HP.ev, e = ev.e, s = ev.s; ev.done = true;
  const val = s.result(); const prev = HP.save.stars[e.id] || 0; const stars = D.starsFor(e, val);
  const credits = val == null ? 0 : D.rewardFor(e, stars, prev);
  const better = val != null && (HP.save.best[e.id] == null || (e.kind === 'trick' ? val > HP.save.best[e.id] : val < HP.save.best[e.id]));
  if (val != null && !ev.online) { HP.save.credits += credits; HP.save.stars[e.id] = Math.max(prev, stars); if (better) HP.save.best[e.id] = val; if (e.kind !== 'trick' && s.me.finishT != null && (better || !HP.loadGhost(e.id))) { const pb = HP.save.best[e.id] === val || !HP.loadGhost(e.id); if (pb) HP.storeGhost(e.id, rec.f); } HP.writeSave(); }
  A.play('finish');
  const res = { e, val, stars, prevStars: prev, credits: ev.online ? 0 : credits, better, time: s.me.finishT, place: e.kind !== 'trick' ? s.place(rider) : null, score: s.score, standings: s.standings(rider).slice(0, 10), online: ev.online };
  HP.lastResult = res; HP.ui && HP.ui.results(res);
  if (HP.online && ev.online) HP.online.finished(res);
}

// ---------------------------------------------------------------- free-roam trail riders (ambient bots that loop event lines)
let ambient = []; const AMB = ['redcanyon', 'couloir', 'kasa', 'shiro', 'lakeside', 'redcanyon', 'couloir', 'kasa'];
HP.ambient = (on) => {
  for (const a of ambient) G.removeRider(a.m); ambient = [];
  if (!on) return;
  AMB.forEach((id, i) => { const e = D.EV[id]; const cps = D.courseCps(e); const line = BOTS.buildLine(cps, 8); const b = BOTS.newBot(i + 30, line, { loop: true, offset: (i % 3 - 1) * 2, skill: 0.85 + (i % 4) * 0.04 }); b.name = BOTS.NAMES[(i + 7) % BOTS.NAMES.length];
    // spread them along their line
    const k = Math.floor(line.length * ((i * 0.37) % 1)); const p = line[k], q = line[Math.min(line.length - 1, k + 3)]; Object.assign(b.r, PH.newRider(p.sport || e.sport, p.x, p.z, Math.atan2(q.x - p.x, q.z - p.z))); b.i = k;
    ambient.push({ b, m: G.makeRider(botLook(b), { label: b.name }) }); });
};

// ---------------------------------------------------------------- crash, ragdoll, rewind
HP.crash = null; HP.rewinding = false;
function onCrash(e) {
  if (!rag) rag = RG.create(rider.x, rider.y, rider.z, rider.yaw, rider.vx, rider.vy, rider.vz, (Math.random() * 1e6) | 1);
  HP.crash = { t: 0, why: e.why };
  const lost = combo.crash(); if (HP.ev && HP.ev.s.kind === 'trick') HP.ev.s.feed(e);
  HP.save.stats.crashes++; A.play('crash'); HP.landing('CRASH', e.why ? e.why : '', '#ff5050'); if (lost) HP.toast('Combo lost (' + lost + ')');
  if (HP.settings.shake) cam.shake = 0.6;
}
function endRagdoll() { rag = null; HP.crash = null; if (ragBody) ragBody.grp.visible = false; }
function rewindTo(s) { if (!s) return false; PH.restore(rider, s); rider.mods = D.modsFor(HP.save, rider.sport); endRagdoll(); return true; }
HP.autoRecover = () => { const s = rw.safe(1.2); if (!rewindTo(s)) { const p = D.SPAWN; newPlayer(p.x, p.z, p.yaw, rider.lastGround || 'bike'); } rider.vx *= 0.6; rider.vz *= 0.6; rider.vy = Math.min(rider.vy, 0); A.play('rewind'); };

// ---------------------------------------------------------------- camera
const cam = { yaw: 0, pitch: 0.25, dist: 6, pos: null, reset: true, shake: 0, view: 0, fov: 70 };
function updateCamera(dt) {
  const r = rider; let tx = r.x, ty = r.y + 1.3, tz = r.z;
  if (rag) { const c = RG.centre(rag); tx = c[0]; ty = c[1] + 0.6; tz = c[2]; }
  const hs = Math.hypot(r.vx, r.vz); const velYaw = hs > 2 ? Math.atan2(r.vx, r.vz) : r.yaw;
  const sport = r.sport; const base = sport === 'paraglider' ? 13 : PH.FLY[sport] ? 8 : sport === 'bike' ? 4.8 : 5.2;
  const dist = cam.view === 1 ? base * 1.9 : base; const hgt = sport === 'paraglider' ? 0.35 : 0.22;
  look.idle += dt; if (look.idle > 1.6) { look.yaw *= Math.max(0, 1 - dt * 2.5); look.pitch += (0 - look.pitch) * Math.min(1, dt * 2.5); }
  const want = (rag ? cam.yaw : velYaw) + look.yaw;
  if (cam.reset) { cam.yaw = want; cam.reset = false; cam.pos = null; }
  cam.yaw += PH.wrap(want - cam.yaw) * Math.min(1, dt * (rag ? 1 : 4.5));
  const pitch = clamp(hgt + look.pitch + (PH.FLY[sport] ? -r.pitch * 0.3 : 0), -0.5, 1.2);
  if (cam.view === 2 && !rag) { // helmet cam
    camera.position.set(r.x + Math.sin(r.yaw) * 0.3, r.y + (PH.FLY[sport] ? 1.0 : 1.65), r.z + Math.cos(r.yaw) * 0.3);
    camera.lookAt(r.x + Math.sin(r.yaw + look.yaw) * 20, r.y + 1.4 - look.pitch * 15 + (PH.FLY[sport] ? Math.sin(r.pitch) * 20 : 0), r.z + Math.cos(r.yaw + look.yaw) * 20);
  } else {
    let cx = tx - Math.sin(cam.yaw) * Math.cos(pitch) * dist, cy = ty + Math.sin(pitch) * dist, cz = tz - Math.cos(cam.yaw) * Math.cos(pitch) * dist;
    const gh = TR.height(cx, cz) + 1.2; if (cy < gh) cy = gh;
    if (!cam.pos) cam.pos = new T.Vector3(cx, cy, cz); else { const k = Math.min(1, dt * 10); cam.pos.x += (cx - cam.pos.x) * k; cam.pos.y += (cy - cam.pos.y) * k; cam.pos.z += (cz - cam.pos.z) * k; }
    camera.position.copy(cam.pos);
    if (cam.shake > 0) { cam.shake -= dt; const s = cam.shake * 0.25; camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; }
    camera.lookAt(tx, ty + 0.2, tz);
  }
  const f = HP.settings.fov + Math.min(14, Math.max(0, r.speed - 12) * 0.35); cam.fov += (f - cam.fov) * Math.min(1, dt * 3); if (Math.abs(camera.fov - cam.fov) > 0.05) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
}
// title screen: a slow orbit around the summit
let titleT = 0;
function titleCamera(dt) { titleT += dt * 0.03; const a = 0.5 + Math.sin(titleT) * 0.6; camera.position.set(Math.sin(a) * 1500, 520, 300 + Math.cos(a) * 900); camera.lookAt(0, 520, -1100); }

// ---------------------------------------------------------------- HUD
const hud = { t: 0, feed: [] };
HP.toast = (msg) => { const n = $('notes'); const d = document.createElement('div'); d.className = 'note'; d.textContent = msg; n.appendChild(d); setTimeout(() => d.remove(), 4200); while (n.children.length > 4) n.firstChild.remove(); };
HP.landing = (label, small, color) => { const el = $('land'); el.innerHTML = `<b style="color:${color}">${label}</b><small>${small || ''}</small>`; el.style.opacity = 1; clearTimeout(el._t); el._t = setTimeout(() => { el.style.opacity = 0; }, 1300); };
HP.big = (txt, sub, color, ms) => { const el = $('big'); el.innerHTML = `<b style="color:${color || '#fff'}">${txt}</b><small>${sub || ''}</small>`; el.style.opacity = 1; clearTimeout(el._t); el._t = setTimeout(() => { el.style.opacity = 0; }, ms || 1200); };
HP.hudSport = () => { const el = $('sports'); el.innerHTML = PH.SPORTS.map((s, i) => `<span class="sp${rider && rider.sport === s ? ' on' : ''}${D.sportUnlocked(HP.save, s) ? '' : ' lock'}">${i + 1} ${D.SPORT_NAMES[s]}</span>`).join(''); };
HP.hudEvent = (on) => { $('evbox').style.display = on ? 'block' : 'none'; };
function speedStr(ms) { return HP.settings.units === 'mph' ? Math.round(ms * 2.237) + ' mph' : Math.round(ms * 3.6) + ' km/h'; }
function updateHud(dt) {
  hud.t -= dt; if (hud.t > 0) return; hud.t = 1 / 15; const r = rider;
  $('spd').textContent = speedStr(r.speed);
  $('alt').textContent = Math.round(r.y) + ' m' + (PH.FLY[r.sport] ? ' · ' + Math.round(r.y - TR.height(r.x, r.z)) + ' m above ground' : '');
  $('area').textContent = TR.areaAt(r.x, r.z);
  $('fuel').style.display = r.sport === 'rocketwing' ? 'block' : 'none'; $('fuel').firstChild.style.width = (r.fuel / PH.P.rocketwing.fuel) * 100 + '%';
  const cv = combo.value(); const cb = HP.ev && HP.ev.s.kind === 'trick' ? HP.ev.s.combo : combo;
  const cval = cb.value();
  $('combo').innerHTML = cb.open ? `<b>${cval}</b> <small>x${cb.mult()} · ${cb.tricks.slice(-3).map((t) => t.name).join(' + ')}</small>` : (cv ? '' : '');
  $('combo').style.opacity = cb.open ? 1 : 0;
  let hint = '';
  if (HP.crash) hint = `Hold <b>${keyName('rewind')}</b> to rewind${HP.crash.t > 0.4 ? '' : ''}`;
  else if (HP.rewinding) hint = 'Rewinding... let go to ride';
  else if (PH.FLY[r.sport] && r.y - TR.height(r.x, r.z) < 30 && r.sport !== 'paraglider') hint = `Low: hold <b>${keyName('back')}</b> to flare and touch down gently`;
  $('hint').innerHTML = hint;
  if (HP.ev) {
    const s = HP.ev.s; const e = HP.ev.e; let html = `<div class="evn">${e.name}</div>`;
    if (s.kind === 'trick') html += `<div class="evt">${D.fmtTime(Math.max(0, (e.limit || 0) - Math.max(0, s.t)))}</div><div>Score <b>${s.score}</b>${s.combo.open ? ' + ' + s.combo.value() : ''}</div><div class="evs">Stars at ${e.stars.join(' / ')}</div>`;
    else {
      html += `<div class="evt">${s.t < 0 ? 'Ready' : D.fmtTime(s.me.finishT != null ? s.me.finishT : s.t)}</div><div>Checkpoint ${Math.min(s.me.cp, s.cps.length - 1)}/${s.cps.length - 1}${s.bots.length || s.remote.size ? ' · Place ' + s.place(r) + '/' + (s.bots.length + s.remote.size + 1) : ''}</div>`;
      const nx = s.cps[s.me.cp]; if (nx) { const d = Math.hypot(nx.x - r.x, nx.z - r.z); html += `<div class="evs">Next: ${Math.round(d)} m${nx.sport && nx.sport !== r.sport ? ' · ' + D.SPORT_NAMES[nx.sport] : ''}</div>`; }
      if (HP.save.best[e.id] != null && e.kind !== 'mass') html += `<div class="evs">Best ${D.fmtTime(HP.save.best[e.id])}</div>`;
    }
    $('evbox').innerHTML = html;
  }
  $('cred').textContent = HP.save.credits + ' credits · ' + D.totalStars(HP.save) + '★';
  drawMinimap();
}
const keyName = (a) => { const c = HP.settings.keys[a] || ''; return c.replace(/^Key/, '').replace(/^Digit/, '').replace('ShiftLeft', 'Shift').replace('Space', 'Space'); };
HP.keyName = keyName;

// minimap: the map coloured once into an image, then markers on top
let mapImg = null, mapGen = 0; const MAPN = 160;
function genMap(rows) {
  if (!mapImg) { mapImg = document.createElement('canvas'); mapImg.width = mapImg.height = MAPN; mapImg.getContext('2d').fillStyle = '#334'; mapImg.getContext('2d').fillRect(0, 0, MAPN, MAPN); }
  const g = mapImg.getContext('2d'); const BC = { snow: [235, 238, 245], rock: [125, 120, 115], dirt: [170, 95, 60], grass: [105, 145, 70], forest: [50, 85, 45], lily: [190, 40, 40], water: [45, 90, 150] };
  for (let n = 0; n < rows && mapGen < MAPN; n++, mapGen++) { const j = mapGen; const id = g.createImageData(MAPN, 1); for (let i = 0; i < MAPN; i++) { const x = -TR.HALF + (i + 0.5) * (TR.SIZE / MAPN), z = -TR.HALF + (j + 0.5) * (TR.SIZE / MAPN); const h = TR.groundNoKick(x, z); const b = TR.biome(x, z, h); const c = BC[b] || BC.grass; const sh = 0.75 + 0.25 * Math.min(1, h / 900); id.data[i * 4] = c[0] * sh; id.data[i * 4 + 1] = c[1] * sh; id.data[i * 4 + 2] = c[2] * sh; id.data[i * 4 + 3] = 255; } g.putImageData(id, 0, j); }
}
HP.mapImage = () => { while (mapGen < MAPN) genMap(MAPN); return mapImg; };
function drawMinimap() {
  if (mapGen < MAPN) genMap(8);
  const c = $('mini'), g = c.getContext('2d'), W = c.width, r = rider; const span = 700; // metres across
  g.save(); g.clearRect(0, 0, W, W); g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 2, 0, Math.PI * 2); g.clip();
  const sc = W / span, px = (x) => W / 2 + (x - r.x) * sc, pz = (z) => W / 2 + (z - r.z) * sc;
  g.imageSmoothingEnabled = false; const m = TR.SIZE * sc; g.drawImage(mapImg, px(-TR.HALF), pz(-TR.HALF), m, m);
  if (HP.ev) { const s = HP.ev.s; g.strokeStyle = 'rgba(255,60,90,.9)'; g.lineWidth = 2; g.beginPath(); s.cps.forEach((cp, i) => { if (i === 0) g.moveTo(px(cp.x), pz(cp.z)); else g.lineTo(px(cp.x), pz(cp.z)); }); g.stroke(); const nx = s.cps[s.me.cp]; if (nx) { g.fillStyle = '#ffd040'; g.beginPath(); g.arc(clamp(px(nx.x), 6, W - 6), clamp(pz(nx.z), 6, W - 6), 5, 0, 7); g.fill(); } for (const b of s.bots) { g.fillStyle = '#fff'; g.fillRect(px(b.r.x) - 2, pz(b.r.z) - 2, 4, 4); } }
  for (const a of ambient) { g.fillStyle = '#9cf'; g.fillRect(px(a.b.r.x) - 1.5, pz(a.b.r.z) - 1.5, 3, 3); }
  if (HP.online) for (const q of HP.online.remotes()) { g.fillStyle = q.col; g.beginPath(); g.arc(px(q.x), pz(q.z), 4, 0, 7); g.fill(); }
  g.translate(W / 2, W / 2); g.rotate(-r.yaw + Math.PI); g.fillStyle = '#ff3a5a'; g.beginPath(); g.moveTo(0, -8); g.lineTo(5, 6); g.lineTo(-5, 6); g.closePath(); g.fill(); g.restore();
  g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 2; g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 2, 0, Math.PI * 2); g.stroke();
}

// ---------------------------------------------------------------- events from physics
function handleRiderEvents() {
  for (const e of rider.events) {
    if (e.t === 'land') {
      const isTrickEv = HP.ev && HP.ev.s.kind === 'trick';
      const res = isTrickEv ? HP.ev.s.feed(e) : combo.land(e);
      const r = res || { tricks: TK.judge(e), points: 0, quality: e.q };
      if (e.q === 'clean') { if (e.air > 0.35) HP.landing('CLEAN', r.tricks.length ? r.tricks.map((t) => t.name).join(' + ') + ' · ' + r.points : '', '#6aff8a'); A.play(rider.surf === 'snow' ? 'landSnow' : 'land', Math.min(1, e.impact / 8 + 0.3)); if (r.tricks.length) A.play('trick', 1 + Math.min(1, r.tricks.length * 0.15)); }
      else if (e.q === 'sloppy') { HP.landing('SLOPPY', e.why + (r.tricks.length ? ' · ' + r.points : ''), '#ffd040'); A.play('sloppy'); A.play('land', 1); }
      if (r.tricks.length && e.q !== 'crash') HP.save.stats.tricks += r.tricks.length;
    } else if (e.t === 'crash') onCrash(e);
    else if (e.t === 'prox') { if (HP.ev && HP.ev.s.kind === 'trick') HP.ev.s.feed(e); else combo.prox(e.secs); HP.toast('Proximity ' + e.secs.toFixed(1) + ' s'); }
    else if (e.t === 'touchdown') { HP.toast('Touched down: ' + D.SPORT_NAMES[e.to]); rider.mods = D.modsFor(HP.save, rider.sport); HP.hudSport(); }
    else if (e.t === 'takeoff') { /* */ }
  }
  rider.events.length = 0;
}

// ---------------------------------------------------------------- main loop
const STEP = 1 / 120; let acc = 0, last = performance.now(), fpsN = 0, fpsT = 0, rwT = 0;
function tick(rdt) {
  const dt = Math.min(0.1, rdt) * HP.speed;
  pollPad();
  if (HP.mode !== 'play' || HP.paused) { if (HP.mode === 'title') titleCamera(rdt); A.update(rdt, null, { paused: true }); pressed = Object.create(null); return; }
  // sport keys and toggles
  for (let i = 0; i < 6; i++) if (actPressed('s' + (i + 1))) HP.switchSport(PH.SPORTS[i]);
  const cur = PH.SPORTS.indexOf(rider.sport);
  if (actPressed('next') || padHit(5)) { let k = cur; for (let n = 0; n < 6; n++) { k = (k + 1) % 6; if (D.sportUnlocked(HP.save, PH.SPORTS[k])) break; } HP.switchSport(PH.SPORTS[k]); }
  if (actPressed('prev') || padHit(4)) { let k = cur; for (let n = 0; n < 6; n++) { k = (k + 5) % 6; if (D.sportUnlocked(HP.save, PH.SPORTS[k])) break; } HP.switchSport(PH.SPORTS[k]); }
  if (actPressed('camera') || padHit(3)) cam.view = (cam.view + 1) % 3;
  if (actPressed('map') || padHit(12)) HP.ui && HP.ui.map();
  if (actPressed('restart') && HP.ev) HP.restartEvent();
  if (padHit(9)) HP.ui && HP.ui.pause();
  const wantRewind = act('rewind') || padDown(13);
  // rewind: step back through the snapshots three times faster than real time
  if (wantRewind && rw.buf.length > 1) {
    if (!HP.rewinding) { HP.rewinding = true; A.play('rewind'); }
    rwT += rdt; while (rwT > 1 / 30) { rwT -= 1 / 30; rewindTo(rw.back(1)); }
    if (HP.ev) { const evs = HP.ev.s.step(dt, null); handleEvOut(evs); }
  } else {
    if (HP.rewinding) { HP.rewinding = false; rider.events.length = 0; }
    const inp = readInput(dt); HP.lastInput = inp;
    const frozen = HP.ev && HP.ev.s.state === 'countdown';
    acc += dt; let n = 0;
    while (acc >= STEP && n < 40) {
      acc -= STEP; n++;
      if (!frozen) {
        if (rag) { RG.step(rag, STEP); HP.crash.t += STEP; }
        else { PH.step(rider, inp, STEP); rw.record(rider, STEP); if (rider.events.length) handleRiderEvents(); }
        const banked = combo.tick(STEP, rider.ground); if (banked) bankFree(banked);
        if (rec && HP.ev && HP.ev.s.state === 'run' && HP.ev.s.me.finishT == null) rec.add(rider, STEP);
      }
      evAcc += STEP;
      if (evAcc >= 1 / 60) { evAcc -= 1 / 60; if (HP.ev && !HP.ev.done) handleEvOut(HP.ev.s.step(1 / 60, rag ? null : rider)); stepAmbient(1 / 60); }
    }
    if (acc > STEP * 40) acc = 0;
    if (HP.crash && !HP.holdCrash && (HP.crash.t > 2.4 || (rag && rag.settled && HP.crash.t > 1.2))) HP.autoRecover();
  }
  // visuals
  const r = rider; const pedal = r.ground && r.sport === 'bike' && HP.lastInput && HP.lastInput.throttle > 0;
  if (rag) { model.root.visible = false; G.poseRag(ragBody, rag); }
  else { model.root.visible = true; if (ragBody.grp.visible) ragBody.grp.visible = false; G.poseRider(model, Object.assign({}, r, { grab: r.grab, pedal, steer: HP.lastInput ? HP.lastInput.steer : 0, brake: HP.lastInput ? HP.lastInput.brake : 0 }), rdt); }
  if (HP.ev) {
    const s = HP.ev.s; s.bots.forEach((b, i) => { const m = botModels[i]; if (!m) return; m.root.visible = !b.r.crashed; G.poseRider(m, Object.assign({}, b.r, { pedal: b.r.ground && b.r.speed < 13 }), rdt); });
    if (ghost && ghostModel) { const f = BOTS.ghostAt(ghost, Math.max(0, s.t)); ghostModel.root.visible = s.t >= 0; if (f) G.poseRider(ghostModel, { x: f[1], y: f[2], z: f[3], yaw: f[4], pitch: f[5], lean: f[6], roll: f[6], sport: PH.SPORTS[f[7]] || 'bike', ground: true, speed: 10 }, rdt); }
    G.updateCourse(s.me.cp, performance.now() / 1000);
  }
  for (const a of ambient) { const d = Math.hypot(a.b.r.x - r.x, a.b.r.z - r.z); a.m.root.visible = d < 900 && !a.b.r.crashed; if (a.m.root.visible) G.poseRider(a.m, Object.assign({}, a.b.r, { pedal: a.b.r.ground }), rdt); }
  if (HP.online) HP.online.update(rdt);
  // spray from the skis, board or tyres
  if (!rag && r.ground && r.speed > 6 && (r.skid > 0.2 || Math.abs(r.lean) > 0.5) && HP.frame % 2 === 0) { const snow = r.surf === 'snow'; G.emit(r.x, r.y + 0.1, r.z, -r.vx * 0.15, 1, -r.vz * 0.15, snow ? 3 : 2, snow ? 0xf4f8ff : 0x8a6a4a); }
  if (!rag && r.boosting) G.emit(r.x - Math.sin(r.yaw) * 1.2, r.y + 1, r.z - Math.cos(r.yaw) * 1.2, -r.vx * 0.3, 0, -r.vz * 0.3, 2, 0xffa040);
  G.updateSpray(rdt);
  updateCamera(rdt);
  A.update(rdt, rag ? null : r, { pedal });
  updateHud(rdt);
  HP.save.stats.km += (r.speed * dt) / 1000;
  pressed = Object.create(null);
}
function bankFree(pts) { const cr = Math.floor(pts / 100); HP.save.credits += cr; HP.save.stats.bestCombo = Math.max(HP.save.stats.bestCombo, pts); A.play('bank'); HP.big('+' + pts, cr ? '+' + cr + ' credits' : '', '#ffd040', 1300); }
function stepAmbient(dt) { for (const a of ambient) { const d = Math.hypot(a.b.r.x - rider.x, a.b.r.z - rider.z); if (d < 1300) BOTS.stepBot(a.b, dt); } }
function handleEvOut(list) {
  for (const o of list) {
    if (o.t === 'count') { HP.big(String(o.n), '', '#fff', 800); A.play('count'); }
    else if (o.t === 'go') { HP.big('GO', '', '#6aff8a', 900); A.play('go'); if (HP.ev.s.kind !== 'trick') rec = new BOTS.GhostRec(); }
    else if (o.t === 'cp') { A.play('cp'); const nx = o.next; if (nx && nx.sport && nx.sport !== rider.sport) HP.toast('Next stretch: ' + D.SPORT_NAMES[nx.sport] + ' (' + (PH.SPORTS.indexOf(nx.sport) + 1) + ')'); }
    else if (o.t === 'bank') { A.play('bank'); HP.big('+' + o.pts, 'combo banked', '#ffd040', 1200); }
    else if (o.t === 'finish') finishEvent();
  }
}

function loop() {
  requestAnimationFrame(loop);
  const now = performance.now(); const rdt = Math.min(0.1, (now - last) / 1000); last = now; HP.frame++;
  fpsN++; fpsT += rdt; if (fpsT > 1) { HP.fps = Math.round(fpsN / fpsT); fpsN = 0; fpsT = 0; }
  const t0 = performance.now();
  try { tick(rdt); } catch (e) { console.error(e); if (HP.debug) throw e; }
  const t1 = performance.now();
  const p = HP.mode === 'title' ? camera.position : (rider ? { x: rider.x, z: rider.z } : camera.position);
  G.updateTerrain(p.x, p.z, HP.settings, HP.loading ? 200 : 5);
  G.skyFollow(camera);
  const t2 = performance.now();
  renderFrame();
  const t3 = performance.now(); const pf = HP.prof || (HP.prof = { tick: 0, terrain: 0, render: 0 }); pf.tick += (t1 - t0 - pf.tick) * 0.2; pf.terrain += (t2 - t1 - pf.terrain) * 0.2; pf.render += (t3 - t2 - pf.render) * 0.2;
}

HP.setMode = (m) => { HP.mode = m; $('hud').style.display = m === 'play' ? 'block' : 'none'; $('title').style.display = m === 'title' ? 'flex' : 'none'; $('ver').style.display = m === 'title' ? 'block' : 'none'; if (m === 'play') { cam.reset = true; HP.hudSport(); A.setMusic(true); } };
HP.ride = () => { HP.endEvent(true); if (!rider || HP.mode === 'title') { const p = D.SPAWN; newPlayer(p.x, p.z, p.yaw, 'bike'); } HP.ambient(true); HP.setMode('play'); HP.ui && HP.ui.closeAll(); };

// ---------------------------------------------------------------- boot
function boot() {
  if (!T) { $('loading').textContent = "Couldn't load three.js."; return; }
  if (!initRenderer()) return;
  scene = HP.scene = new T.Scene(); HP.camera = camera;
  G.init(T, scene); G.buildLights(); HP.applySettings();
  const p = D.SPAWN; newPlayer(p.x, p.z, p.yaw, 'bike'); applyLook();
  HP.loading = true; titleCamera(0);
  // first build: everything around the title view, then normal streaming
  let guard = 0; while (!G.terrainReady() && guard++ < 6) G.updateTerrain(camera.position.x, camera.position.z, HP.settings, 3000);
  HP.loading = false;
  $('loading').style.display = 'none';
  HP.ui && HP.ui.init();
  HP.setMode('title');
  HP.ready = true;
  if (Q.get('event') && D.EV[Q.get('event')]) HP.startEvent(Q.get('event')); else if (Q.has('ride')) HP.ride();
  requestAnimationFrame(loop);
}
HP.boot = boot;
})();
