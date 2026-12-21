// Higanbana Peaks v1.0: menus. Title, pause, events list, results, career (gear and outfits bought with in-game credits),
// the map (start events, travel in free roam), settings (graphics, controls with key remapping and gamepad, audio) and
// the online panel. Exposes HP.ui.
(function () {
'use strict';
const HP = window.HP, D = HP.D, PH = HP.PH, A = HP.A, TR = HP.TR;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ui = HP.ui = {}; let open = null, back = null;
function modal(name, html, onBack) {
  const m = $('modal'); m.innerHTML = html; m.style.display = 'block'; open = name; back = onBack || null; HP.paused = HP.mode === 'play';
  if (document.exitPointerLock && document.pointerLockElement) document.exitPointerLock();
  m.querySelectorAll('[data-a]').forEach((el) => el.addEventListener('click', (e) => { A.init(); A.play('ui'); const f = ACT[el.dataset.a]; if (f) f(el.dataset.v, el, e); }));
}
ui.closeAll = () => { $('modal').style.display = 'none'; open = null; back = null; HP.paused = false; HP.keyCapture = null; };
ui.isOpen = () => open;
ui.escape = () => { if (HP.keyCapture) return; if (open) { if (open === 'results') return ACT.ride(); const b = back; ui.closeAll(); if (b) b(); else if (HP.mode === 'play') HP.paused = false; } else if (HP.mode === 'play') ui.pause(); };
const toTitleOrPause = () => (HP.mode === 'play' ? ui.pause() : null);
const stars = (n) => '<span class="st">' + '★'.repeat(n) + '<i>' + '★'.repeat(3 - n) + '</i></span>';

// ---------------------------------------------------------------- title
ui.init = () => {
  $('titleBtns').innerHTML = [['ride', 'Ride (free roam)'], ['events', 'Events'], ['career', 'Career & gear'], ['online', 'Online'], ['settings', 'Settings']].map(([a, t]) => `<button class="btn big" data-a="${a}">${t}</button>`).join('');
  $('titleBtns').querySelectorAll('[data-a]').forEach((el) => el.addEventListener('click', () => { A.init(); A.play('ui'); ACT[el.dataset.a](); }));
  titleInfo();
};
function titleInfo() { const s = HP.save; $('titleInfo').innerHTML = `${esc(s.name)} · ${D.rankOf(D.totalStars(s))} · ${D.totalStars(s)}/${D.MAX_STARS} stars · ${s.credits} credits<br>Credits are in-game only. Nothing in the game can be bought with real money or cashed out.`; }

// ---------------------------------------------------------------- pause
ui.pause = () => {
  const ev = HP.ev;
  modal('pause', `<h2>Paused</h2><div class="mb">
    <button class="btn" data-a="resume">Resume</button>
    ${ev ? '<button class="btn" data-a="restart">Restart event</button><button class="btn" data-a="leave">Leave event</button>' : ''}
    <button class="btn" data-a="events">Events</button><button class="btn" data-a="career">Career & gear</button><button class="btn" data-a="map">Map</button>
    <button class="btn" data-a="online">Online</button><button class="btn" data-a="settings">Settings</button><button class="btn" data-a="quit">Quit to title</button></div>
    <p class="small">${keysHelp()}</p>`);
};
function keysHelp() { const k = HP.keyName; return `${k('forward')}/${k('back')} pedal, tuck or dive / brake or flare · ${k('left')}/${k('right')} steer or spin · ${k('jump')} jump (hold to charge) · ${k('grab')} grab · 1-6, ${k('prev')}/${k('next')} switch sport · ${k('rewind')} rewind · ${k('boost')} rocket boost · ${k('camera')} camera · ${k('map')} map`; }

// ---------------------------------------------------------------- events
ui.events = () => {
  const s = HP.save, tot = D.totalStars(s);
  const rows = D.EVENTS.map((e) => {
    const un = D.unlocked(s, e), n = s.stars[e.id] || 0, b = s.best[e.id];
    const best = b == null ? '' : e.kind === 'trick' ? `best ${b}` : e.kind === 'mass' ? `best place ${b}` : `best ${D.fmtTime(b)}`;
    const target = e.kind === 'trick' ? `stars at ${e.stars.join(' / ')} pts` : e.kind === 'mass' ? `stars for top ${e.stars.join(' / ')}` : `stars under ${e.stars.map(D.fmtTime).join(' / ')}`;
    return `<div class="item${un ? '' : ' locked'}"><div><b>${esc(e.name)}</b> <small>${e.kind === 'trick' ? 'Trick event' : e.kind === 'mass' ? 'Mass start' : 'Race'} · ${D.SPORT_NAMES[e.sport]}${e.bots ? ' · ' + e.bots + ' bots' : ''}</small><br><small>${esc(e.desc)}</small><br><small>${target}${best ? ' · ' + best : ''}</small></div>
      <div class="r">${stars(n)}<br>${un ? `<button class="btn sm" data-a="start" data-v="${e.id}">Start</button>` : `<small>needs ${e.req}★</small>`}</div></div>`;
  }).join('');
  modal('events', `<h2>Events <small>${tot}/${D.MAX_STARS}★</small></h2><p class="small">Races and the mass start award stars for time or place, trick events for points. Your best run comes back as a ghost.</p>${rows}<div class="foot"><button class="btn" data-a="close">Back</button></div>`, toTitleOrPause);
};

// ---------------------------------------------------------------- results
ui.results = (r) => {
  const e = r.e; let main = '';
  if (e.kind === 'trick') main = `<div class="res">${r.score} points</div>`;
  else if (r.time == null) main = '<div class="res">Did not finish</div>';
  else main = `<div class="res">${D.fmtTime(r.time)}${r.place ? ' · ' + ordinal(r.place) + ' place' : ''}</div>`;
  const tbl = e.kind === 'trick' ? '' : `<table class="tb">${r.standings.map((q, i) => `<tr class="${q.id === 'me' ? 'me' : ''}"><td>${i + 1}</td><td>${esc(q.name)}</td><td>${q.t != null ? D.fmtTime(q.t) : 'riding'}</td></tr>`).join('')}</table>`;
  modal('results', `<h2>${esc(e.name)}</h2>${main}<div class="bigst">${stars(r.stars)}</div>
    <p>${r.online ? 'Online race: no credits or stars.' : `+${r.credits} credits${r.stars > r.prevStars ? ' · new stars' : ''}${r.better ? ' · personal best' : ''}`}</p>${tbl}
    <div class="foot"><button class="btn" data-a="retry">Retry</button><button class="btn" data-a="events">Events</button><button class="btn" data-a="ride">Free ride</button></div>`);
};
const ordinal = (n) => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');

// ---------------------------------------------------------------- career: gear and outfits
let careerTab = 'gear';
ui.career = () => {
  const s = HP.save, tot = D.totalStars(s); const owned = new Set(s.owned);
  let body = '';
  if (careerTab === 'gear') {
    for (const sp of PH.SPORTS) {
      body += `<h3>${D.SPORT_NAMES[sp]}</h3>`;
      for (const g of D.GEAR.filter((q) => q.sport === sp)) {
        const has = owned.has(g.id) || (g.id === 'rocket_mk1' && tot >= g.req), eq = s.gear[sp] === g.id, can = tot >= g.req;
        const mods = Object.entries(g.mods).map(([k, v]) => `${k} ${v > 1 ? '+' : ''}${Math.round((v - 1) * 100)}%`).join(', ');
        body += `<div class="item"><div><b>${esc(g.name)}</b><br><small>${esc(g.desc)}${mods ? ' · ' + mods : ''}</small></div><div class="r">${eq ? '<span class="owned">Equipped</span>' : has ? `<button class="btn sm" data-a="equip" data-v="${g.id}">Equip</button>` : can ? `<span class="price">${g.price} cr</span><button class="btn sm" data-a="buy" data-v="${g.id}" ${s.credits >= g.price ? '' : 'disabled'}>Buy</button>` : `<small>needs ${g.req}★</small>`}</div></div>`;
      }
    }
  } else {
    for (const slot of ['jacket', 'pants', 'helmet']) {
      body += `<h3>${slot[0].toUpperCase() + slot.slice(1)}</h3>`;
      for (const o of D.OUTFITS.filter((q) => q.slot === slot)) {
        const has = owned.has(o.id), eq = s.outfit[slot] === o.id, can = tot >= o.req;
        body += `<div class="item"><div><span class="sw" style="background:${D.COLORS[o.color]}"></span><b>${esc(o.name)}</b></div><div class="r">${eq ? '<span class="owned">Wearing</span>' : has ? `<button class="btn sm" data-a="wear" data-v="${o.id}">Wear</button>` : can ? `<span class="price">${o.price} cr</span><button class="btn sm" data-a="buy" data-v="${o.id}" ${s.credits >= o.price ? '' : 'disabled'}>Buy</button>` : `<small>needs ${o.req}★</small>`}</div></div>`;
      }
    }
  }
  const st = s.stats;
  modal('career', `<h2>Career</h2><div class="row"><span>${esc(s.name)} · ${D.rankOf(tot)}</span><span>${tot}/${D.MAX_STARS} stars · <b class="price">${s.credits} credits</b></span></div>
    <div class="row"><span>Name</span><input type="text" id="nameIn" maxlength="16" value="${esc(s.name)}"></div>
    <p class="small">Tricks landed ${st.tricks} · best combo ${st.bestCombo} · crashes ${st.crashes} · ${st.km.toFixed(1)} km ridden. Earn credits from events and banked combos. Credits are in-game only and can't be bought or cashed out.</p>
    <div class="tabs"><button class="btn sm ${careerTab === 'gear' ? 'on' : ''}" data-a="ctab" data-v="gear">Gear</button><button class="btn sm ${careerTab === 'outfits' ? 'on' : ''}" data-a="ctab" data-v="outfits">Outfits</button></div>${body}
    <div class="foot"><button class="btn" data-a="close">Back</button></div>`, toTitleOrPause);
  const ni = $('nameIn'); ni.addEventListener('change', () => { HP.save = D.sanitizeSave(Object.assign({}, HP.save, { name: ni.value })); HP.writeSave(); titleInfo(); });
};

// ---------------------------------------------------------------- map
ui.map = () => {
  modal('map', `<h2>Map</h2><p class="small">Click an event to start it${HP.ev ? '' : ', or anywhere else to travel there'}.</p><div class="mapwrap"><canvas id="bigmap" width="560" height="560"></canvas></div><div class="foot"><button class="btn" data-a="close">Back</button></div>`, toTitleOrPause);
  const c = $('bigmap'), g = c.getContext('2d'); const W = c.width, sc = W / TR.SIZE; const px = (x) => (x + TR.HALF) * sc;
  g.imageSmoothingEnabled = false; g.drawImage(HP.mapImage(), 0, 0, W, W);
  g.font = 'bold 11px system-ui'; g.textAlign = 'center';
  for (const a of TR.AREAS) if (a.x != null) { g.fillStyle = 'rgba(0,0,0,.6)'; g.fillText(a.name, px(a.x) + 1, px(a.z) + 1); g.fillStyle = '#fff'; g.fillText(a.name, px(a.x), px(a.z)); }
  const pins = D.EVENTS.map((e) => ({ e, x: px(e.cp[0].x), y: px(e.cp[0].z), un: D.unlocked(HP.save, e) }));
  for (const p of pins) { g.fillStyle = p.un ? '#ff3a5a' : '#777'; g.beginPath(); g.arc(p.x, p.y, 7, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#ffe'; g.fillText(p.e.name, p.x, p.y - 10); }
  if (HP.rider) { g.fillStyle = '#7ff0ff'; g.beginPath(); g.arc(px(HP.rider.x), px(HP.rider.z), 5, 0, 7); g.fill(); }
  c.addEventListener('click', (ev) => {
    const b = c.getBoundingClientRect(); const mx = ((ev.clientX - b.left) * W) / b.width, my = ((ev.clientY - b.top) * W) / b.height;
    const hit = pins.find((p) => Math.hypot(p.x - mx, p.y - my) < 10);
    if (hit) { if (hit.un) HP.startEvent(hit.e.id); else HP.toast('Needs ' + hit.e.req + ' stars.'); return; }
    if (HP.ev) return; const x = mx / sc - TR.HALF, z = my / sc - TR.HALF; if (TR.isWater(x, z)) { HP.toast('That is the lake.'); return; }
    if (HP.mode !== 'play') HP.ride(); HP.teleport(x, z, HP.rider.yaw, HP.rider.lastGround || 'bike'); ui.closeAll();
  });
};

// ---------------------------------------------------------------- settings
let setTab = 'graphics';
ui.settings = () => {
  const s = HP.settings; const tog = (k, l) => `<div class="row"><span>${l}</span><button class="btn sm ${s[k] ? 'on' : ''}" data-a="tog" data-v="${k}">${s[k] ? 'On' : 'Off'}</button></div>`;
  const sl = (k, l, a, b, st) => `<div class="row"><span>${l}</span><span><input type="range" class="sl" data-k="${k}" min="${a}" max="${b}" step="${st}" value="${s[k]}"> <small id="v_${k}">${s[k]}</small></span></div>`;
  let body = '';
  if (setTab === 'graphics') body = tog('ps2', '480p PS2 look (dithered)') + sl('draw', 'Draw distance (m)', 600, 2400, 100) + sl('trees', 'Tree density', 0, 1.5, 0.25) + sl('fov', 'Field of view', 55, 95, 1) + tog('shake', 'Camera shake on crashes') + `<div class="row"><span>Speed units</span><button class="btn sm" data-a="units">${s.units === 'mph' ? 'mph' : 'km/h'}</button></div>`;
  else if (setTab === 'controls') {
    body = sl('sens', 'Mouse sensitivity', 0.2, 3, 0.1) + sl('padSens', 'Gamepad look sensitivity', 0.2, 3, 0.1) + sl('deadzone', 'Gamepad dead zone', 0.05, 0.5, 0.01) + tog('invertY', 'Invert look Y');
    body += `<h3>Keys <small>click an action, then press a key</small></h3>` + D.ACTIONS.map(([a, l]) => `<div class="row"><span>${esc(l)}</span><button class="btn sm key" data-a="bind" data-v="${a}">${esc(HP.keyName(a))}</button></div>`).join('') + '<div class="row"><span></span><button class="btn sm" data-a="keysreset">Reset keys</button></div>';
    const gp = navigator.getGamepads ? [...navigator.getGamepads()].find((g) => g && g.connected) : null;
    body += `<h3>Gamepad</h3><p class="small">${gp ? 'Connected: ' + esc(gp.id) : 'No gamepad found. Press a button on it to wake it up.'}<br>Left stick steer and spin (up/down flips in the air) · RT pedal, tuck or dive · LT brake or flare · A jump · X grab · B rocket boost · Y camera · LB/RB switch sport · D-pad down rewind · D-pad up map · Start pause · right stick look.</p>`;
  } else body = sl('master', 'Master volume', 0, 1, 0.05) + sl('sfx', 'Effects', 0, 1, 0.05) + sl('music', 'Music', 0, 1, 0.05) + '<h3>Progress</h3><div class="row"><span>Erase stars, credits, gear and ghosts</span><button class="btn sm" data-a="wipe">Reset progress</button></div>';
  modal('settings', `<h2>Settings</h2><div class="tabs">${['graphics', 'controls', 'audio'].map((t) => `<button class="btn sm ${setTab === t ? 'on' : ''}" data-a="stab" data-v="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>${body}<div class="foot"><button class="btn" data-a="close">Back</button></div>`, toTitleOrPause);
  $('modal').querySelectorAll('input.sl').forEach((el) => el.addEventListener('input', () => { const k = el.dataset.k; HP.settings[k] = +el.value; $('v_' + k).textContent = el.value; HP.settings = D.sanitizeSettings(HP.settings); HP.applySettings(); if (k === 'trees') HP.G.resetTrees(); }));
};

// ---------------------------------------------------------------- online
ui.online = () => {
  const O = HP.online; const inRoom = O && O.active();
  let body = '';
  if (!inRoom) body = `<p class="small">Ride together over a direct browser-to-browser connection (PeerJS). One player hosts and shares the code; up to 7 friends join. The host can start a race for everyone.</p>
    <div class="row"><span>Your name</span><input type="text" id="onName" maxlength="16" value="${esc(HP.save.name)}"></div>
    <div class="row"><span>Host a room</span><button class="btn sm" data-a="host">Host</button></div>
    <div class="row"><span>Join with a code</span><span><input type="text" id="onCode" maxlength="8" size="8" placeholder="CODE"> <button class="btn sm" data-a="join">Join</button></span></div><p id="onStat" class="small">${esc(O ? O.status() : '')}</p>`;
  else {
    body = `<div class="row"><span>Room code</span><b class="code">${esc(O.code())}</b></div><p class="small">${esc(O.status())}</p><table class="tb">${O.roster().map((p) => `<tr><td style="color:${p.col}">●</td><td>${esc(p.name)}${p.me ? ' (you)' : ''}${p.host ? ' · host' : ''}</td><td>${esc(p.where || '')}</td></tr>`).join('')}</table>`;
    if (O.isHost()) body += `<h3>Start a race for everyone</h3><div class="row"><select id="onEv">${D.EVENTS.filter((e) => e.kind !== 'trick').map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select><button class="btn sm" data-a="onrace">Start race</button></div>`;
    body += '<div class="row"><span></span><button class="btn sm" data-a="leaveOn">Leave room</button></div>';
  }
  modal('online', `<h2>Online</h2>${body}<div class="foot"><button class="btn" data-a="close">Back</button></div>`, toTitleOrPause);
};
ui.refreshOnline = () => { if (open === 'online') ui.online(); };

// ---------------------------------------------------------------- actions
const ACT = {
  ride: () => { HP.ride(); }, resume: () => ui.closeAll(), close: () => ui.escape(),
  events: () => ui.events(), career: () => ui.career(), settings: () => ui.settings(), online: () => ui.online(), map: () => ui.map(),
  start: (id) => { HP.startEvent(id); },
  restart: () => { HP.restartEvent(); ui.closeAll(); }, retry: () => { HP.restartEvent(); ui.closeAll(); },
  leave: () => { HP.endEvent(); ui.closeAll(); },
  quit: () => { HP.endEvent(true); HP.ambient(false); ui.closeAll(); HP.setMode('title'); titleInfo(); },
  ctab: (v) => { careerTab = v; ui.career(); }, stab: (v) => { setTab = v; ui.settings(); },
  buy: (id) => { const n = D.buy(HP.save, id); if (!n) { HP.toast("Can't buy that yet."); return; } HP.save = n; A.play('buy'); const g = D.GEARS[id]; if (g) HP.save.gear[g.sport] = id; else { const o = D.OUTFIT[id]; HP.save.outfit[o.slot] = id; HP.applyLook(); } if (HP.rider) HP.rider.mods = D.modsFor(HP.save, HP.rider.sport); HP.writeSave(); ui.career(); titleInfo(); },
  equip: (id) => { const g = D.GEARS[id]; HP.save.gear[g.sport] = id; if (HP.rider) HP.rider.mods = D.modsFor(HP.save, HP.rider.sport); HP.writeSave(); ui.career(); },
  wear: (id) => { const o = D.OUTFIT[id]; HP.save.outfit[o.slot] = id; HP.writeSave(); HP.applyLook(); ui.career(); },
  tog: (k) => { HP.settings[k] = !HP.settings[k]; HP.applySettings(); ui.settings(); },
  units: () => { HP.settings.units = HP.settings.units === 'mph' ? 'kmh' : 'mph'; HP.applySettings(); ui.settings(); },
  bind: (a, el) => { el.textContent = 'press a key...'; HP.keyCapture = (code) => { HP.keyCapture = null; if (code !== 'Escape') { HP.settings.keys = D.rebind(HP.settings.keys, a, code); HP.rebuildKeys(); HP.applySettings(); } ui.settings(); }; },
  keysreset: () => { HP.settings.keys = Object.assign({}, D.DEFAULT_SETTINGS.keys); HP.rebuildKeys(); HP.applySettings(); ui.settings(); },
  wipe: (v, el) => { if (el.dataset.sure) { HP.resetSave(); HP.toast('Progress reset.'); ui.settings(); titleInfo(); } else { el.dataset.sure = 1; el.textContent = 'Click again to confirm'; } },
  host: () => { const n = $('onName').value; HP.save.name = D.sanitizeSave(Object.assign({}, HP.save, { name: n })).name; HP.writeSave(); $('onStat').textContent = 'Opening a room...'; HP.online.host().then(() => ui.online(), (e) => { $('onStat').textContent = 'Could not host: ' + (e && e.message || e); }); },
  join: () => { const n = $('onName').value; HP.save.name = D.sanitizeSave(Object.assign({}, HP.save, { name: n })).name; HP.writeSave(); $('onStat').textContent = 'Connecting...'; HP.online.join($('onCode').value).then(() => ui.online(), (e) => { $('onStat').textContent = 'Could not join: ' + (e && e.message || e); }); },
  onrace: () => { HP.online.startRace($('onEv').value); },
  leaveOn: () => { HP.online.leave(); ui.online(); },
};
ui.ACT = ACT;
})();
