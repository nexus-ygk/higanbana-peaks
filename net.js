// Higanbana Peaks v1.0: peer-to-peer networking over WebRTC data channels, using PeerJS (vendored in vendor/, loaded only when you go online).
// The host's browser runs the match; friends connect straight to it. PeerJS's free public broker (0.peerjs.com) only introduces the
// browsers to each other; it doesn't carry game traffic. No game server exists. Exposes window.HPNet.
(function () {
'use strict';
const PEERJS_URL = 'vendor/peerjs.min.js';
const PREFIX = 'hgpeaks1-';
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const q = new URLSearchParams(location.search);
// test / self-hosting hooks: ?peerhost=localhost&peerport=9000 points PeerJS at another broker (for example a local peerjs-server)
const brokerOpts = () => { const o = { debug: 0 }; if (q.get('peerhost')) { o.host = q.get('peerhost'); o.port = +(q.get('peerport') || 9000); o.path = q.get('peerpath') || '/'; o.secure = q.get('peersecure') === '1'; } return o; };
let peer = null, role = null, hostConn = null; const conns = new Map();
let H = { msg() {}, open() {}, close() {}, error() {} };
function load() {
  if (window.Peer) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = PEERJS_URL; s.async = true;
    s.onload = () => (window.Peer ? res() : rej(new Error('PeerJS did not load')));
    s.onerror = () => rej(new Error("Couldn't load PeerJS"));
    document.head.appendChild(s);
  });
}
function makeCode() { let c = ''; for (let i = 0; i < 5; i++) c += ALPHA[Math.floor(Math.random() * ALPHA.length)]; return c; }
const cleanCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
function wire(conn) {
  conn.on('data', (d) => { try { H.msg(conn.peer, d); } catch (e) { console.error(e); } });
  conn.on('close', () => { if (conns.get(conn.peer) === conn) conns.delete(conn.peer); if (hostConn === conn) hostConn = null; H.close(conn.peer); });
  conn.on('error', () => { /* close follows */ });
}
// host: register the room id on the broker and accept connections
function host(handlers, tries) {
  H = Object.assign(H, handlers || {}); tries = tries || 0;
  return load().then(() => new Promise((res, rej) => {
    const code = makeCode(); const p = new window.Peer(PREFIX + code, brokerOpts()); let done = false;
    p.on('open', () => { done = true; peer = p; role = 'host'; res(code); });
    p.on('connection', (conn) => { conn.on('open', () => { conns.set(conn.peer, conn); wire(conn); H.open(conn.peer); }); });
    p.on('error', (e) => { if (!done) { p.destroy(); if (e && e.type === 'unavailable-id' && tries < 4) host(handlers, tries + 1).then(res, rej); else rej(e); } else H.error(e); });
    p.on('disconnected', () => { try { if (!p.destroyed) p.reconnect(); } catch (e) { /* ignore */ } });
    setTimeout(() => { if (!done) { done = true; p.destroy(); rej(new Error("Couldn't reach the PeerJS broker")); } }, 15000);
  }));
}
// client: connect to the host's room id
function join(code, handlers) {
  H = Object.assign(H, handlers || {}); code = cleanCode(code);
  return load().then(() => new Promise((res, rej) => {
    const p = new window.Peer(brokerOpts()); let done = false;
    const fail = (e) => { if (done) return; done = true; try { p.destroy(); } catch (x) { /* */ } rej(e); };
    p.on('open', () => {
      const c = p.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      c.on('open', () => { if (done) return; done = true; peer = p; role = 'client'; hostConn = c; conns.set(c.peer, c); wire(c); res(c.peer); });
      c.on('error', fail);
    });
    p.on('error', (e) => { if (!done) fail(e && e.type === 'peer-unavailable' ? new Error('No game with that code (or the host left)') : e); else H.error(e); });
    setTimeout(() => fail(new Error("Couldn't connect to the host (timed out). Some networks block direct connections.")), 20000);
  }));
}
function send(pid, msg) { const c = conns.get(pid); if (c && c.open) try { c.send(msg); } catch (e) { /* closed */ } }
function toHost(msg) { if (hostConn && hostConn.open) try { hostConn.send(msg); } catch (e) { /* closed */ } }
function broadcast(msg) { for (const c of conns.values()) if (c.open) try { c.send(msg); } catch (e) { /* closed */ } }
function kick(pid) { const c = conns.get(pid); if (c) { conns.delete(pid); setTimeout(() => { try { c.close(); } catch (e) { /* */ } }, 300); } }
function leave() { try { if (peer) peer.destroy(); } catch (e) { /* */ } peer = null; role = null; hostConn = null; conns.clear(); H = { msg() {}, open() {}, close() {}, error() {} }; }
window.HPNet = { load, host, join, send, toHost, broadcast, kick, leave, makeCode, cleanCode, get role() { return role; }, get id() { return peer && peer.id; }, get peers() { return [...conns.keys()]; }, PEERJS_URL };
})();
