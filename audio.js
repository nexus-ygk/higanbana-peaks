// Higanbana Peaks v1.0: all sound is synthesized with WebAudio (no audio files). Wind that rises with speed, tyre roll and
// snow hiss that follow the surface and the carve, a freewheel tick, landings, crashes, checkpoint and trick chimes, the
// countdown, rocket thrust, and a slow generated music loop. Exposes window.HPAudio.
(function () {
'use strict';
let AC = null, master = null, sfx = null, mus = null, NB = null, loops = null, musicT = 0, musicOn = false, step = 0;
const vol = { master: 0.8, sfx: 1, music: 0.5 };
function init() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return true; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    const comp = AC.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    master = AC.createGain(); master.connect(comp); comp.connect(AC.destination);
    sfx = AC.createGain(); sfx.connect(master); mus = AC.createGain(); mus.connect(master);
    NB = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate); const d = NB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // continuous layers: wind, roll (tyres), hiss (snow), thrust
    const mk = (type, f, q) => { const s = AC.createBufferSource(); s.buffer = NB; s.loop = true; const fl = AC.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = AC.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(sfx); s.start(); return { fl, g }; };
    loops = { wind: mk('bandpass', 500, 0.6), roll: mk('lowpass', 300, 1), hiss: mk('highpass', 2500, 0.7), thrust: mk('lowpass', 700, 1.5) };
    applyVol(); return true;
  } catch (e) { AC = null; return false; }
}
function applyVol() { if (!AC) return; master.gain.value = vol.master; sfx.gain.value = vol.sfx; mus.gain.value = vol.music * 0.35; }
function setVolumes(m, s, mu) { vol.master = m; vol.sfx = s; vol.music = mu; applyVol(); }
function env(g, t, peak, a, d) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function nz(t, dur, type, f, q, peak, f2, bus) { const s = AC.createBufferSource(); s.buffer = NB; const fl = AC.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur); fl.Q.value = q; const g = AC.createGain(); env(g, t, peak, 0.004, dur); s.connect(fl); fl.connect(g); g.connect(bus || sfx); s.start(t, Math.random()); s.stop(t + dur + 0.1); }
function tone(t, type, f0, f1, dur, peak, bus, a) { const o = AC.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur); const g = AC.createGain(); env(g, t, peak, a || 0.005, dur); o.connect(g); g.connect(bus || sfx); o.start(t); o.stop(t + dur + 0.1); }
const FX = {
  land: (t, k) => { nz(t, 0.18, 'lowpass', 600, 1, 0.5 * k, 120); tone(t, 'sine', 110, 50, 0.15, 0.6 * k); },
  landSnow: (t, k) => { nz(t, 0.3, 'bandpass', 1800, 0.6, 0.6 * k, 500); tone(t, 'sine', 90, 45, 0.15, 0.4 * k); },
  crash: (t) => { nz(t, 0.6, 'lowpass', 1200, 0.8, 1, 90); tone(t, 'sine', 80, 30, 0.4, 0.9); nz(t + 0.15, 0.35, 'bandpass', 700, 1, 0.5, 200); },
  cp: (t) => { tone(t, 'triangle', 880, 0, 0.12, 0.35); tone(t + 0.09, 'triangle', 1320, 0, 0.2, 0.35); },
  trick: (t, k) => { tone(t, 'square', 660 * (k || 1), 0, 0.08, 0.12); tone(t + 0.07, 'square', 990 * (k || 1), 0, 0.12, 0.12); },
  bank: (t) => { [523, 659, 784, 1046].forEach((f, i) => tone(t + i * 0.07, 'triangle', f, 0, 0.18, 0.25)); },
  sloppy: (t) => { tone(t, 'sawtooth', 220, 160, 0.2, 0.15); },
  count: (t) => { tone(t, 'square', 440, 0, 0.15, 0.25); },
  go: (t) => { tone(t, 'square', 880, 0, 0.4, 0.3); },
  finish: (t) => { [392, 523, 659, 784].forEach((f, i) => tone(t + i * 0.12, 'triangle', f, 0, 0.35, 0.3)); },
  switchS: (t) => { nz(t, 0.25, 'bandpass', 900, 1.2, 0.4, 2600); },
  jump: (t) => { nz(t, 0.12, 'bandpass', 700, 1, 0.3, 300); },
  rewind: (t) => { tone(t, 'sine', 600, 200, 0.25, 0.2); },
  ui: (t) => { tone(t, 'triangle', 1200, 0, 0.05, 0.12); },
  buy: (t) => { tone(t, 'triangle', 988, 0, 0.1, 0.25); tone(t + 0.08, 'triangle', 1318, 0, 0.18, 0.25); },
  freewheel: (t) => { tone(t, 'square', 3200, 0, 0.012, 0.04); },
};
function play(name, k) { if (!AC || !FX[name]) return; try { FX[name](AC.currentTime + 0.005, k == null ? 1 : k); } catch (e) { /* ignore */ } }
// called every frame with the rider: speed, surface, sport, ground, skid, carve, boosting
let tick = 0;
function update(dt, r, opts) {
  if (!AC || !loops) return; const now = AC.currentTime, sp = r ? r.speed : 0; const tc = 0.08;
  const on = r && !r.crashed && !(opts && opts.paused);
  const wind = on ? Math.min(1, sp / 45) : 0; loops.wind.g.gain.setTargetAtTime(0.02 + wind * 0.32, now, tc); loops.wind.fl.frequency.setTargetAtTime(350 + wind * 900, now, tc);
  const g = on && r.ground; const snow = g && (r.sport === 'ski' || r.sport === 'snowboard') && r.surf === 'snow';
  loops.hiss.g.gain.setTargetAtTime(snow ? Math.min(0.35, sp / 50 + r.skid * 0.3 + Math.abs(r.lean) * 0.08) : g && r.surf !== 'snow' && r.sport !== 'bike' ? Math.min(0.2, sp / 40) : 0, now, tc);
  loops.hiss.fl.frequency.setTargetAtTime(snow ? 1800 + r.skid * 1600 : 900, now, tc);
  loops.roll.g.gain.setTargetAtTime(g && r.sport === 'bike' ? Math.min(0.45, sp / 25) : 0, now, tc); loops.roll.fl.frequency.setTargetAtTime(150 + sp * 18, now, tc);
  loops.thrust.g.gain.setTargetAtTime(on && r.boosting ? 0.5 : 0, now, 0.05);
  if (on && r.sport === 'bike' && g && sp > 2 && !(opts && opts.pedal)) { tick += dt * sp * 1.4; if (tick > 1) { tick = 0; play('freewheel'); } }
  if (musicOn) music(dt);
}
// slow pentatonic pad and pluck, generated
const SC = [0, 2, 4, 7, 9, 12, 14, 16];
function music(dt) {
  musicT -= dt; if (musicT > 0) return; musicT = 0.42; const t = AC.currentTime + 0.05; step++;
  const root = [196, 174.6, 220, 164.8][Math.floor(step / 16) % 4];
  if (step % 16 === 0) [0, 7, 16].forEach((s) => tone(t, 'triangle', root * Math.pow(2, s / 12) / 2, 0, 6, 0.09, mus, 1.2));
  if (Math.random() < 0.55) { const n = SC[(step * 5 + Math.floor(Math.random() * 3)) % SC.length]; tone(t, 'sine', root * 2 * Math.pow(2, n / 12), 0, 0.7, 0.08, mus); }
}
function setMusic(on) { musicOn = !!on; }
window.HPAudio = { init, play, update, setVolumes, setMusic, get ctx() { return AC; } };
})();
