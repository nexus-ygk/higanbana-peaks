// Higanbana Peaks v1.0: online rooms over PeerJS (WebRTC). One player hosts a room code; up to 7 friends join with the
// code or a ?join=CODE link. Everyone rides their own physics and sends their state about 10 times a second; the host
// relays it. Remote riders are drawn 120 ms in the past, interpolated between packets. The host can start a race:
// everyone gets the same event and countdown, checkpoint progress is shared, and the standings include everyone.
(function () {
'use strict';
const HP = window.HP, D = HP.D, G = HP.G, N = window.HPNet;
const MAX = 8, COLS = ['#7ff0ff', '#ff6ab0', '#ffd060', '#80ff80', '#c080ff', '#ff9040', '#ffffff', '#40a0ff'];
let active = false, code = '', status = '', myId = null, hostId = null, sendT = 0, lookT = 0;
const roster = new Map(); // id -> { name, col, look, buf, m, s, t }
const O = HP.online = {};
O.active = () => active; O.status = () => status; O.code = () => code; O.isHost = () => N.role === 'host';
O.roster = () => { const me = { name: HP.save.name, col: COLS[0], me: true, host: N.role === 'host', where: HP.rider ? HP.TR.areaAt(HP.rider.x, HP.rider.z) : '' }; return [me].concat([...roster.values()].map((r) => ({ name: r.name, col: r.col, host: r.id === hostId, where: r.s ? HP.TR.areaAt(r.s.x, r.s.z) : '' }))); };
O.remotes = () => [...roster.values()].filter((r) => r.s).map((r) => ({ x: r.s.x, z: r.s.z, col: r.col }));
const handlers = { msg: onMsg, open: () => {}, close: (pid) => drop(pid), error: (e) => { status = 'Connection problem: ' + (e && (e.type || e.message) || e); HP.ui.refreshOnline(); } };
O.host = () => N.host(handlers).then((c) => { code = c; myId = N.id; hostId = myId; active = true; HP.net.active = true; status = 'Hosting. Share the code; friends join from Online.'; if (HP.mode === 'title') HP.ride(); return c; });
O.join = (c) => N.join(c, handlers).then((hid) => { code = N.cleanCode(c); hostId = hid; active = true; HP.net.active = true; status = 'Connected.'; N.toHost({ t: 'hello', name: HP.save.name, look: HP.save.outfit }); if (HP.mode === 'title') HP.ride(); return hid; });
O.leave = () => { N.leave(); for (const id of [...roster.keys()]) drop(id, true); active = false; HP.net.active = false; code = ''; status = 'Left the room.'; };
function colFor() { const used = new Set([...roster.values()].map((r) => r.col)); return COLS.find((c, i) => i > 0 && !used.has(c)) || COLS[1]; }
function ensure(id, name, look) {
  let r = roster.get(id); if (!r) { r = { id, name: name || 'Rider', col: colFor(), buf: [], m: null }; roster.set(id, r); }
  if (name) r.name = String(name).replace(/[^\w .\-']/g, '').slice(0, 16) || 'Rider';
  if (look && JSON.stringify(look) !== r.lookKey) { r.lookKey = JSON.stringify(look); r.look = D.sanitizeSave({ v: 1, outfit: look, owned: D.OUTFITS.map((o) => o.id) }).outfit; if (r.m) G.removeRider(r.m); r.m = null; }
  if (!r.m && HP.scene) r.m = G.makeRider(r.look || {}, { label: r.name, labelColor: r.col });
  return r;
}
function drop(id, quiet) { const r = roster.get(id); if (!r) return; if (r.m) G.removeRider(r.m); roster.delete(id); if (HP.ev && HP.ev.s.remote) HP.ev.s.remote.delete(id); if (!quiet) HP.toast(r.name + ' left.'); HP.ui.refreshOnline(); }
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
function cleanState(s) {
  if (!s || typeof s !== 'object') return null;
  const o = { x: num(s.x), y: num(s.y), z: num(s.z), yaw: num(s.yaw), pitch: num(s.pitch), lean: num(s.lean), roll: num(s.roll), speed: num(s.speed), susp: num(s.susp), crouch: num(s.crouch), tuck: num(s.tuck), grab: num(s.grab) | 0, ground: !!s.ground, cr: !!s.cr, boosting: !!s.b };
  o.sport = HP.PH.SPORTS.includes(s.sport) ? s.sport : 'bike';
  if (s.rc && typeof s.rc === 'object' && D.EV[s.rc.ev]) o.rc = { ev: s.rc.ev, cp: num(s.rc.cp) | 0, d: num(s.rc.d), fin: s.rc.fin == null ? null : num(s.rc.fin) };
  return o;
}
function apply(id, raw, name) {
  if (id === myId) return; const s = cleanState(raw); if (!s) return; const r = ensure(id, name, raw.look);
  r.s = s; r.t = performance.now(); r.buf.push({ t: r.t, s }); if (r.buf.length > 20) r.buf.shift();
  if (s.rc && HP.ev && HP.ev.online && HP.ev.e.id === s.rc.ev) HP.ev.s.remote.set(id, { name: r.name, cp: s.rc.cp, d: s.rc.d, finishT: s.rc.fin });
}
function onMsg(from, m) {
  if (!m || typeof m !== 'object') return;
  if (N.role === 'host') {
    if (m.t === 'hello') { if (roster.size + 1 >= MAX) { N.send(from, { t: 'full' }); N.kick(from); return; } ensure(from, m.name, m.look); N.send(from, { t: 'welcome', id: from, host: myId, names: [[myId, HP.save.name]].concat([...roster.values()].filter((r) => r.id !== from).map((r) => [r.id, r.name])) }); N.broadcast({ t: 'join', id: from, name: m.name }); HP.toast((m.name || 'A rider') + ' joined.'); HP.ui.refreshOnline(); lookT = 0; return; }
    if (m.t === 'st') { apply(from, m.s); for (const pid of N.peers) if (pid !== from) N.send(pid, { t: 'st', id: from, s: m.s, n: roster.get(from) && roster.get(from).name }); return; }
    return;
  }
  if (m.t === 'welcome') { myId = m.id; hostId = m.host; for (const [id, n] of m.names || []) if (id !== myId) ensure(id, n); HP.ui.refreshOnline(); return; }
  if (m.t === 'full') { status = 'That room is full.'; HP.ui.refreshOnline(); return; }
  if (m.t === 'join') { if (m.id !== myId) { ensure(m.id, m.name); HP.toast((m.name || 'A rider') + ' joined.'); HP.ui.refreshOnline(); } return; }
  if (m.t === 'st') { apply(m.id || from, m.s, m.id === hostId ? null : m.n); return; }
  if (m.t === 'race' && D.EV[m.ev]) { HP.startEvent(m.ev, { online: true }); HP.toast('Race started by the host.'); return; }
}
O.startRace = (id) => { if (N.role !== 'host' || !D.EV[id]) return; N.broadcast({ t: 'race', ev: id }); HP.startEvent(id, { online: true }); };
O.finished = () => { sendT = 0; };
function myState() {
  const r = HP.rider; if (!r) return null;
  const s = { n: HP.save.name, x: +r.x.toFixed(2), y: +r.y.toFixed(2), z: +r.z.toFixed(2), yaw: +r.yaw.toFixed(3), pitch: +r.pitch.toFixed(3), lean: +(r.lean || 0).toFixed(3), roll: +(r.roll || 0).toFixed(3), speed: +r.speed.toFixed(1), susp: +(r.susp || 0).toFixed(2), crouch: +(r.crouch || 0).toFixed(2), tuck: +(r.tuck || 0).toFixed(2), grab: r.grab || 0, ground: r.ground, sport: r.sport, cr: !!r.crashed, b: !!r.boosting };
  if ((lookT -= 1) <= 0) { s.look = HP.save.outfit; lookT = 30; }
  if (HP.ev && HP.ev.online) { const ev = HP.ev.s, nx = ev.cps[Math.min(ev.me.cp, ev.cps.length - 1)]; s.rc = { ev: HP.ev.e.id, cp: ev.me.cp, d: +Math.hypot(nx.x - r.x, nx.z - r.z).toFixed(1), fin: ev.me.finishT }; }
  return s;
}
function sample(buf, t) {
  if (!buf.length) return null; for (let i = buf.length - 1; i > 0; i--) { const a = buf[i - 1], b = buf[i]; if (a.t <= t && t <= b.t) { const k = (t - a.t) / Math.max(1, b.t - a.t); const o = Object.assign({}, k < 0.5 ? a.s : b.s); for (const f of ['x', 'y', 'z', 'pitch', 'lean', 'roll', 'speed']) o[f] = a.s[f] + (b.s[f] - a.s[f]) * k; o.yaw = a.s.yaw + HP.PH.wrap(b.s.yaw - a.s.yaw) * k; return o; } }
  return buf[buf.length - 1].s;
}
O.update = (dt) => {
  if (!active) return;
  sendT -= dt; if (sendT <= 0) { sendT = 0.1; const s = myState(); if (s) { if (N.role === 'host') N.broadcast({ t: 'st', id: myId, s }); else N.toHost({ t: 'st', s }); } }
  const now = performance.now();
  for (const r of roster.values()) { if (!r.m || !r.s) continue; const s = sample(r.buf, now - 120) || r.s; r.m.root.visible = !s.cr; G.poseRider(r.m, Object.assign({}, s, { pedal: s.ground && s.sport === 'bike' }), dt); }
};
// ?join=CODE in the address bar joins straight away
const jq = new URLSearchParams(location.search).get('join');
if (jq) { const go = () => { if (!HP.ready) return setTimeout(go, 300); O.join(jq).catch((e) => HP.toast("Couldn't join: " + (e && e.message || e))); }; setTimeout(go, 500); }
})();
