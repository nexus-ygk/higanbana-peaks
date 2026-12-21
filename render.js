// Higanbana Peaks v1.0: three.js side. PS2-era look: low-poly shapes, vertex-coloured ground with a tiny nearest-filtered
// detail texture, fog, and an optional 480p dithered pass (in game.js). Streams the terrain in 256 m chunks with four
// levels of detail (rebuilt as you move, a few per frame), instanced pines near you, kickers, the lake, the sky,
// checkpoint gates and rings, rider models for every sport with simple posing, ragdoll bodies, ghosts and spray.
// Exposes window.HPGfx.
(function () {
'use strict';
const TR = window.HPTerrain, D = window.HPData, RG = window.HPRag, PH = window.HPPhys;
let T = null, scene = null;
const G = window.HPGfx = {};
const C = (hex) => new T.Color(hex);
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.magFilter = T.NearestFilter; t.minFilter = T.NearestFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; return t;
}
function mergeGeos(parts) {
  let n = 0; const list = [];
  for (const p of parts) { let g = p.g.index ? p.g.toNonIndexed() : p.g.clone(); if (p.m) g.applyMatrix4(p.m); list.push([g, p.c instanceof T.Color ? p.c : C(p.c)]); n += g.attributes.position.count; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const [g, c] of list) { const P = g.attributes.position, N = g.attributes.normal; pos.set(P.array, o * 3); if (N) nor.set(N.array, o * 3); for (let i = 0; i < P.count; i++) { col[(o + i) * 3] = c.r; col[(o + i) * 3 + 1] = c.g; col[(o + i) * 3 + 2] = c.b; } o += P.count; g.dispose(); }
  const out = new T.BufferGeometry(); out.setAttribute('position', new T.BufferAttribute(pos, 3)); out.setAttribute('normal', new T.BufferAttribute(nor, 3)); out.setAttribute('color', new T.BufferAttribute(col, 3)); out.computeBoundingSphere(); return out;
}
const M4 = (x, y, z, rx, ry, rz, s) => { const m = new T.Matrix4(); m.compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)), new T.Vector3(s || 1, s || 1, s || 1)); return m; };

let MAT = {};
G.init = function (three, sc, opts) {
  T = three; scene = sc; opts = opts || {};
  const detail = canvasTex(32, 32, (g, w, h) => { const id = g.createImageData(w, h); for (let i = 0; i < w * h; i++) { const v = 200 + Math.random() * 55; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; } g.putImageData(id, 0, 0); });
  MAT.ground = new T.MeshLambertMaterial({ vertexColors: true, map: detail });
  MAT.flat = new T.MeshLambertMaterial({ vertexColors: true });
  MAT.tree = new T.MeshLambertMaterial({ vertexColors: true });
  MAT.water = new T.MeshLambertMaterial({ color: 0x2a5a8a, transparent: true, opacity: 0.82 });
  MAT.ghost = new T.MeshBasicMaterial({ color: 0x7ff0ff, transparent: true, opacity: 0.35, depthWrite: false });
  MAT.beam = new T.MeshBasicMaterial({ color: 0xff4060, transparent: true, opacity: 0.22, depthWrite: false, side: T.DoubleSide });
  buildSky(); buildWater(); buildKickers(); buildTreeGeo(); initSpray();
};

// ---------------------------------------------------------------- sky and light
G.buildLights = function () {
  const hemi = new T.HemisphereLight(0xcfe4ff, 0x4a5a3a, 0.95); scene.add(hemi);
  const sun = new T.DirectionalLight(0xfff2dc, 1.5); sun.position.set(-0.5, 0.8, 0.35).multiplyScalar(100); scene.add(sun);
  scene.fog = new T.FogExp2(0xc4d4e6, 0.0007); scene.background = C(0xc4d4e6);
  G.sun = sun; G.hemi = hemi;
};
let sky = null;
function buildSky() {
  const g = new T.SphereGeometry(3500, 16, 10); const col = []; const P = g.attributes.position; const top = C(0x3a6ac0), hor = C(0xc4d4e6), low = C(0xc4d4e6);
  for (let i = 0; i < P.count; i++) { const y = P.getY(i) / 3500; const c = y > 0 ? hor.clone().lerp(top, Math.pow(y, 0.6)) : hor.clone().lerp(low, Math.min(1, -y * 4)); col.push(c.r, c.g, c.b); }
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  sky = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false, depthTest: false })); sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
  // sun disc and a few flat clouds
  const sunD = new T.Mesh(new T.CircleGeometry(90, 12), new T.MeshBasicMaterial({ color: 0xfff6d0, fog: false, depthTest: false, depthWrite: false })); sunD.renderOrder = -9; sunD.position.set(-1400, 2200, 1000); sunD.lookAt(0, 0, 0); sky.add(sunD);
  const ctex = canvasTex(64, 32, (g, w, h) => { for (let i = 0; i < 9; i++) { const x = 10 + Math.random() * 44, y = 12 + Math.random() * 10, r = 6 + Math.random() * 8; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); } });
  ctex.wrapS = ctex.wrapT = T.ClampToEdgeWrapping;
  const cm = new T.MeshBasicMaterial({ map: ctex, transparent: true, opacity: 0.85, fog: false, depthWrite: false, depthTest: false, side: T.DoubleSide });
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2 + TR.hash2(i, 1, 9), r = 2600 + TR.hash2(i, 2, 9) * 500; const c = new T.Mesh(new T.PlaneGeometry(900 + TR.hash2(i, 3, 9) * 600, 260), cm); c.position.set(Math.cos(a) * r, 900 + TR.hash2(i, 4, 9) * 700, Math.sin(a) * r); c.lookAt(0, c.position.y, 0); c.renderOrder = -9; sky.add(c); }
}
function buildWater() {
  const g = new T.CircleGeometry(1, 40); const m = new T.Mesh(g, MAT.water); m.rotation.x = -Math.PI / 2; m.scale.set(TR.LAKE.rx * 1.3, TR.LAKE.rz * 1.3, 1); m.position.set(TR.LAKE.x, TR.WATER, TR.LAKE.z); scene.add(m);
}

// ---------------------------------------------------------------- terrain chunks with LOD
const CH = 256, NCH = TR.SIZE / CH, LOD_SEGS = [48, 24, 12, 6];
const chunks = new Map(); let queue = [], remaining = 1;
const BIOME = { snow: [0.9, 0.92, 0.97], rock: [0.47, 0.45, 0.44], dirt: [0.62, 0.34, 0.22], grass: [0.4, 0.56, 0.24], forest: [0.22, 0.36, 0.17], lily: [0.66, 0.2, 0.15], water: [0.36, 0.42, 0.32] };
function lodFor(d, draw) { if (d < 280) return 0; if (d < 650) return 1; if (d < Math.min(1250, draw * 0.8)) return 2; return 3; }
function buildChunk(ci, cj, lod) {
  const segs = LOD_SEGS[lod], step = CH / segs, x0 = -TR.HALF + ci * CH, z0 = -TR.HALF + cj * CH, n = segs + 1;
  const H = new Float32Array((n + 2) * (n + 2));
  for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) H[(j + 1) * (n + 2) + (i + 1)] = TR.groundNoKick(x0 + i * step, z0 + j * step);
  const hAt = (i, j) => H[(j + 1) * (n + 2) + (i + 1)];
  const nv = n * n + 4 * n; const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  let v = 0;
  const put = (x, y, z, nx, ny, nz, c) => { pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z; nor[v * 3] = nx; nor[v * 3 + 1] = ny; nor[v * 3 + 2] = nz; col[v * 3] = c[0]; col[v * 3 + 1] = c[1]; col[v * 3 + 2] = c[2]; uv[v * 2] = x / 7; uv[v * 2 + 1] = z / 7; return v++; };
  const cols = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + i * step, z = z0 + j * step, h = hAt(i, j);
    let nx = hAt(i - 1, j) - hAt(i + 1, j), ny = 2 * step, nz = hAt(i, j - 1) - hAt(i, j + 1); const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const b = TR.biome(x, z, h, [nx, ny, nz]); const base = BIOME[b] || BIOME.grass; const jit = 0.9 + TR.hash2(Math.round(x), Math.round(z), 7) * 0.18;
    let c = [base[0] * jit, base[1] * jit, base[2] * jit];
    if (b === 'grass' || b === 'forest') { const a = TR.sstep(150, 420, h); c = [c[0] * (1 - a * 0.25), c[1] * (1 - a * 0.15), c[2] * (1 - a * 0.1)]; }
    if (b === 'snow' && ny < 0.85) c = [c[0] * 0.9, c[1] * 0.92, c[2] * 0.97];
    cols.push(c); put(x, h, z, nx, ny, nz, c);
  }
  // skirts hide cracks between chunks at different detail
  const sk = step * 1.5 + 4; const edge = [];
  for (let i = 0; i < n; i++) edge.push([i, 0], [i, n - 1], [0, i], [n - 1, i]);
  const skIdx = new Map();
  for (const [i, j] of edge) { const k = j * n + i; if (skIdx.has(k)) continue; skIdx.set(k, put(pos[k * 3], pos[k * 3 + 1] - sk, pos[k * 3 + 2], nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2], cols[k])); }
  const idx = [];
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx.push(a, c, b, b, c, d); }
  const strip = (list) => { for (let q = 0; q < list.length - 1; q++) { const a = list[q], b = list[q + 1], sa = skIdx.get(a), sb = skIdx.get(b); idx.push(a, sa, b, b, sa, sb, a, b, sa, b, sb, sa); } };
  const top = [], bot = [], lef = [], rig = []; for (let i = 0; i < n; i++) { top.push(i); bot.push((n - 1) * n + i); lef.push(i * n); rig.push(i * n + n - 1); }
  strip(top); strip(bot); strip(lef); strip(rig);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos.subarray(0, v * 3), 3)); g.setAttribute('normal', new T.BufferAttribute(nor.subarray(0, v * 3), 3)); g.setAttribute('color', new T.BufferAttribute(col.subarray(0, v * 3), 3)); g.setAttribute('uv', new T.BufferAttribute(uv.subarray(0, v * 2), 2));
  g.setIndex(idx); g.computeBoundingSphere();
  const m = new T.Mesh(g, MAT.ground); m.matrixAutoUpdate = false; return m;
}
// pines for one chunk as an instanced mesh
let treeGeo = null;
function buildTreeGeo() {
  treeGeo = mergeGeos([
    { g: new T.CylinderGeometry(0.22, 0.32, 2.4, 5), c: 0x5a3a22, m: M4(0, 1.2, 0) },
    { g: new T.ConeGeometry(2.3, 4.6, 6), c: 0x24502a, m: M4(0, 4.2, 0) },
    { g: new T.ConeGeometry(1.7, 3.6, 6), c: 0x2a5a30, m: M4(0, 6.4, 0, 0, 0.5, 0) },
    { g: new T.ConeGeometry(1.0, 2.4, 6), c: 0x306836, m: M4(0, 8.2, 0, 0, 1, 0) },
  ]);
}
function buildTrees(ci, cj, density) {
  const list = []; const per = CH / 64;
  for (let a = 0; a < per; a++) for (let b = 0; b < per; b++) { const cx = Math.floor((-TR.HALF + ci * CH) / 64) + a, cz = Math.floor((-TR.HALF + cj * CH) / 64) + b; for (const t of TR.cellTrees(cx, cz)) if (density >= 1 || TR.hash2(Math.round(t.x), Math.round(t.z), 12) < density) list.push(t); }
  if (!list.length) return null;
  const im = new T.InstancedMesh(treeGeo, MAT.tree, list.length); const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), s = new T.Vector3(), p = new T.Vector3(), col = new T.Color();
  list.forEach((t, i) => { e.set(0, t.x * 0.37, 0); q.setFromEuler(e); s.set(t.s, t.s * (0.9 + (t.s % 0.2)), t.s); p.set(t.x, t.y - 0.2, t.z); m.compose(p, q, s); im.setMatrixAt(i, m); const sn = TR.sstep(TR.snowline(t.x, t.z) - 120, TR.snowline(t.x, t.z), t.y); col.setRGB(1 + sn * 1.6, 1 + sn * 1.4, 1 + sn * 1.6); im.setColorAt(i, col); });
  im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; im.computeBoundingSphere && im.computeBoundingSphere(); return im;
}
G.chunkStats = () => { let n = 0, lods = [0, 0, 0, 0], trees = 0; for (const c of chunks.values()) { if (c.mesh) { n++; lods[c.lod]++; } if (c.trees) trees += c.trees.count; } return { n, lods, trees, queue: queue.length }; };
// call each frame: picks the detail per chunk around (x, z) and rebuilds the most urgent ones within a time budget
G.updateTerrain = function (x, z, settings, budgetMs) {
  const draw = settings.draw || 1600, treeR = Math.min(900, draw * 0.6), dens = settings.trees == null ? 1 : settings.trees;
  queue = [];
  for (let cj = 0; cj < NCH; cj++) for (let ci = 0; ci < NCH; ci++) {
    const cx = -TR.HALF + (ci + 0.5) * CH, cz = -TR.HALF + (cj + 0.5) * CH; const d = Math.max(0, Math.hypot(cx - x, cz - z) - CH * 0.7);
    const key = ci * 100 + cj; let c = chunks.get(key); if (!c) { c = { ci, cj, lod: -1, mesh: null, trees: null, treeDens: -1 }; chunks.set(key, c); }
    const want = lodFor(d, draw); const wantTrees = dens > 0 && d < treeR;
    if (c.lod !== want) queue.push({ c, d, want, kind: 'ground' });
    else if (wantTrees !== !!c.trees || (wantTrees && c.treeDens !== dens)) queue.push({ c, d, kind: 'trees', wantTrees });
  }
  queue.sort((a, b) => a.d - b.d);
  const t0 = performance.now(); let done = 0;
  for (const q of queue) {
    if (done && performance.now() - t0 > (budgetMs || 6)) break;
    const c = q.c;
    if (q.kind === 'ground') { const m = buildChunk(c.ci, c.cj, q.want); if (c.mesh) { scene.remove(c.mesh); c.mesh.geometry.dispose(); } c.mesh = m; m.updateMatrix(); scene.add(m); c.lod = q.want; }
    else { if (c.trees) { scene.remove(c.trees); c.trees.dispose(); c.trees = null; } if (q.wantTrees) { c.trees = buildTrees(c.ci, c.cj, dens); if (c.trees) scene.add(c.trees); } c.treeDens = dens; }
    done++;
  }
  remaining = queue.length - done;
  return done;
};
G.terrainReady = () => remaining === 0;
G.resetTrees = () => { for (const c of chunks.values()) if (c.trees) { scene.remove(c.trees); c.trees.dispose(); c.trees = null; c.treeDens = -1; } };

// ---------------------------------------------------------------- kickers (fine meshes; the ground mesh does not carry them)
const kickerMeshes = [];
function buildKickers() {
  for (const m of kickerMeshes) scene.remove(m); kickerMeshes.length = 0;
  for (const k of TR.KICKERS) {
    const U = 10, V = 4, pos = [], col = [], idx = []; const snow = TR.surface(k.x, k.z) === 'snow';
    const top = snow ? [0.95, 0.97, 1] : [0.58, 0.4, 0.26], side = snow ? [0.75, 0.8, 0.9] : [0.42, 0.28, 0.18], lip = [0.85, 0.2, 0.2];
    const P = (u, v) => { const x = k.x - k.fx * (k.len - u) + k.fz * v, z = k.z - k.fz * (k.len - u) - k.fx * v; return [x, z]; };
    for (let a = 0; a <= U; a++) for (let b = 0; b <= V; b++) { const u = (a / U) * k.len, v = (b / V - 0.5) * 2 * (k.w - 0.6); const [x, z] = P(u, v); pos.push(x, TR.height(x, z) + 0.04, z); const c = a === U ? lip : top; col.push(c[0], c[1], c[2]); }
    for (let a = 0; a < U; a++) for (let b = 0; b < V; b++) { const i = a * (V + 1) + b; idx.push(i, i + 1, i + V + 1, i + 1, i + V + 2, i + V + 1); }
    // lip face
    const base = pos.length / 3; for (let b = 0; b <= V; b++) { const v = (b / V - 0.5) * 2 * (k.w - 0.6); const [x, z] = P(k.len, v); pos.push(x, TR.height(x, z) + 0.04, z, x + k.fx * 0.05, TR.groundNoKick(x, z) - 0.2, z + k.fz * 0.05); col.push(...side, ...side); }
    for (let b = 0; b < V; b++) { const i = base + b * 2; idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })); scene.add(m); kickerMeshes.push(m);
  }
}
G.buildKickers = buildKickers;

// ---------------------------------------------------------------- course: gates, rings and a beam on the next one
let course = null;
G.setCourse = function (cps) {
  if (course) { scene.remove(course.group); course = null; } if (!cps) return;
  const group = new T.Group(); const items = [];
  const poleM = new T.MeshLambertMaterial({ color: 0xeeeeee }), flagA = new T.MeshLambertMaterial({ color: 0xd8283a, emissive: 0x400000 }), flagB = new T.MeshLambertMaterial({ color: 0x404850 });
  cps.forEach((c, i) => {
    if (i === 0) { items.push(null); return; }
    const nx = cps[Math.min(cps.length - 1, i + 1)], pv = cps[i - 1]; const dx = (i < cps.length - 1 ? nx.x - pv.x : c.x - pv.x), dz = (i < cps.length - 1 ? nx.z - pv.z : c.z - pv.z); const yaw = Math.atan2(dx, dz);
    const g = new T.Group(); g.position.set(c.x, c.y != null ? c.y : TR.height(c.x, c.z), c.z); g.rotation.y = yaw;
    const fin = i === cps.length - 1;
    if (c.y != null) { const ring = new T.Mesh(new T.TorusGeometry(c.r * 0.92, 0.9, 6, 28), fin ? flagB.clone() : flagA.clone()); g.add(ring); g.userData.ring = ring; }
    else {
      const w = c.r * 0.9; for (const s of [-1, 1]) { const p = new T.Mesh(new T.CylinderGeometry(0.18, 0.18, 7, 5), poleM); p.position.set(s * w, 3.5, 0); g.add(p); }
      const ban = new T.Mesh(new T.BoxGeometry(w * 2, 1.4, 0.15), fin ? flagB.clone() : flagA.clone()); ban.position.y = 6.3; g.add(ban); g.userData.ring = ban;
    }
    group.add(g); items.push(g);
  });
  const beam = new T.Mesh(new T.CylinderGeometry(3, 3, 400, 8, 1, true), MAT.beam); group.add(beam);
  scene.add(group); course = { group, items, beam, cps };
};
G.updateCourse = function (next, t) {
  if (!course) return;
  course.items.forEach((g, i) => { if (!g) return; g.visible = i >= next; const m = g.userData.ring.material; if (i === next) { m.emissive && m.emissive.setHex(Math.sin(t * 6) > 0 ? 0xa02030 : 0x601020); } else if (m.emissive) m.emissive.setHex(0x200000); });
  const c = course.cps[next]; course.beam.visible = !!c; if (c) course.beam.position.set(c.x, (c.y != null ? c.y : TR.height(c.x, c.z)) + 200, c.z);
};

// ---------------------------------------------------------------- riders
const SKIN = 0xd8a888;
function part(w, h, d, color, y) { const g = new T.BoxGeometry(w, h, d); g.translate(0, -h / 2 + (y || 0), 0); return new T.Mesh(g, new T.MeshLambertMaterial({ color })); }
function pivot(parent, x, y, z) { const o = new T.Object3D(); o.position.set(x, y, z); parent.add(o); return o; }
G.makeRider = function (look, opts) {
  opts = opts || {}; look = look || {};
  const col = (slot, d) => { const o = D.OUTFIT[look[slot]]; return o ? D.COLORS[o.color] : d; };
  const jacket = opts.ghost ? 0x7ff0ff : col('jacket', '#d8283a'), pants = opts.ghost ? 0x7ff0ff : col('pants', '#22222a'), helmet = opts.ghost ? 0x7ff0ff : col('helmet', '#eeeeee');
  const root = new T.Group(), lean = new T.Group(), pitch = new T.Group(), body = new T.Group();
  root.add(lean); lean.add(pitch); pitch.add(body);
  const P = {};
  P.hip = pivot(body, 0, 0.98, 0);
  P.torso = pivot(P.hip, 0, 0, 0); const torso = part(0.42, 0.56, 0.24, jacket, 0.56); P.torso.add(torso);
  if (look.jacket === 'jacket_lily' && !opts.ghost) { const st = part(0.43, 0.08, 0.25, 0xffffff, 0.3); P.torso.add(st); }
  P.head = pivot(P.torso, 0, 0.6, 0); P.head.add(part(0.2, 0.22, 0.2, SKIN, 0.2)); const hel = part(0.25, 0.16, 0.26, helmet, 0.26); P.head.add(hel); const gog = part(0.21, 0.06, 0.05, 0x101418, 0.17); gog.position.z = 0.11; P.head.add(gog);
  for (const s of [1, -1]) {
    const sh = pivot(P.torso, 0.27 * s, 0.53, 0); const up = part(0.11, 0.3, 0.11, jacket); sh.add(up); const el = pivot(sh, 0, -0.3, 0); el.add(part(0.1, 0.28, 0.1, jacket)); const hand = part(0.09, 0.09, 0.09, 0x222222, -0.27); el.add(hand);
    const hp = pivot(P.hip, 0.12 * s, 0, 0); hp.add(part(0.15, 0.44, 0.16, pants)); const kn = pivot(hp, 0, -0.44, 0); kn.add(part(0.13, 0.44, 0.14, pants)); const boot = part(0.14, 0.1, 0.26, 0x222226, -0.42); boot.position.z = 0.04; kn.add(boot);
    P[s > 0 ? 'lsh' : 'rsh'] = sh; P[s > 0 ? 'lel' : 'rel'] = el; P[s > 0 ? 'lhip' : 'rhip'] = hp; P[s > 0 ? 'lkn' : 'rkn'] = kn;
  }
  if (opts.ghost) root.traverse((o) => { if (o.isMesh) o.material = MAT.ghost; });
  const R = { root, lean, pitch, body, P, gear: {}, sport: null, ghost: !!opts.ghost, phase: 0 };
  root.userData.rider = R; scene.add(root);
  if (opts.label) { R.label = makeLabel(opts.label, opts.labelColor); R.label.position.y = 2.4; root.add(R.label); }
  return R;
};
function makeLabel(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 48; const g = c.getContext('2d'); g.font = 'bold 26px system-ui,sans-serif'; g.textAlign = 'center'; g.lineWidth = 5; g.strokeStyle = '#000'; g.strokeText(text, 128, 34); g.fillStyle = color || '#fff'; g.fillText(text, 128, 34);
  const t = new T.CanvasTexture(c); t.minFilter = T.LinearFilter; const s = new T.Sprite(new T.SpriteMaterial({ map: t, depthTest: true, transparent: true })); s.scale.set(3.2, 0.6, 1); return s;
}
function gearFor(R, sport) {
  if (R.gear[sport]) return R.gear[sport];
  const g = new T.Group(); const gm = R.ghost ? MAT.ghost : null; const L = (c) => gm || new T.MeshLambertMaterial({ color: c });
  const box = (w, h, d, c, x, y, z, rx, ry, rz) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), L(c)); m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, rz || 0); g.add(m); return m; };
  if (sport === 'bike') {
    const wheel = (z) => { const w = new T.Mesh(new T.TorusGeometry(0.34, 0.05, 4, 14), L(0x18181c)); w.position.set(0, 0.36, z); w.rotation.y = Math.PI / 2; g.add(w); const hub = box(0.06, 0.08, 0.08, 0x888888, 0, 0.36, z); return w; };
    g.userData.rear = wheel(-0.55); g.userData.front = wheel(0.58);
    box(0.06, 0.06, 0.95, 0xe8c82a, 0, 0.72, 0.02, -0.08); box(0.06, 0.55, 0.06, 0xe8c82a, 0, 0.6, -0.22, 0.35); box(0.06, 0.5, 0.06, 0xe8c82a, 0, 0.55, 0.45, -0.3);
    box(0.06, 0.06, 0.62, 0xe8c82a, 0, 0.42, -0.25, 0.6); box(0.2, 0.05, 0.28, 0x222222, 0, 0.92, -0.3);
    const fork = new T.Group(); fork.position.set(0, 0.95, 0.52); g.add(fork); const bar = new T.Mesh(new T.BoxGeometry(0.7, 0.04, 0.04), L(0x222222)); fork.add(bar); g.userData.fork = fork;
  } else if (sport === 'ski') { for (const s of [1, -1]) { const k = box(0.09, 0.03, 1.75, 0x1aa6a0, 0.12 * s, 0.02, 0.1); k.userData.ski = s; } }
  else if (sport === 'snowboard') { box(0.3, 0.04, 1.5, 0xee7a20, 0, 0.02, 0); }
  else if (sport === 'wingsuit') {
    const mem = new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([0, 1.45, 0, 0.75, 1.3, 0, 0, 0.6, 0, 0, 1.45, 0, 0, 0.6, 0, -0.75, 1.3, 0, -0.14, 0.95, 0, 0.14, 0.95, 0, 0, 0.1, 0], 3)), gm || new T.MeshLambertMaterial({ color: 0xd8283a, side: T.DoubleSide }));
    mem.geometry.computeVertexNormals(); g.add(mem);
  } else if (sport === 'paraglider') {
    const canopy = new T.Group(); canopy.position.y = 7.5; g.add(canopy); g.userData.canopy = canopy;
    for (let i = -4; i <= 4; i++) { const a = i * 0.16; const c = box(1.05, 0.25, 2.2, i % 2 ? 0xe8c82a : 0xd8283a, Math.sin(a) * 6.2, Math.cos(a) * 6.2 - 6.2, 0, 0, 0, -a); canopy.add(c); }
    const lm = gm || new T.LineBasicMaterial({ color: 0x333333 }); const lp = []; for (const i of [-4, -2, 2, 4]) { const a = i * 0.16; lp.push(0, 1.4, 0, Math.sin(a) * 6.2, 7.5 + Math.cos(a) * 6.2 - 6.2, 0); }
    g.add(new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(lp, 3)), lm));
    box(0.5, 0.08, 0.5, 0x333333, 0, 0.85, -0.05);
  } else if (sport === 'rocketwing') {
    box(2.6, 0.06, 0.55, 0x404850, 0, 1.25, -0.05); for (const s of [1, -1]) { box(0.16, 0.16, 0.6, 0x888888, 0.45 * s, 1.05, -0.4); const f = new T.Mesh(new T.ConeGeometry(0.12, 0.9, 6), gm || new T.MeshBasicMaterial({ color: 0xffa030 })); f.rotation.x = -Math.PI / 2; f.position.set(0.45 * s, 1.05, -1.0); g.add(f); (g.userData.flames || (g.userData.flames = [])).push(f); }
  }
  R.body.add(g); R.gear[sport] = g; return g;
}
const lerpA = (o, k, t, a) => { o[k] += (t - o[k]) * a; };
// pose a rider model from a physics state (or a ghost / network frame)
G.poseRider = function (R, s, dt) {
  const sport = s.sport;
  if (R.sport !== sport) { for (const k in R.gear) R.gear[k].visible = false; gearFor(R, sport).visible = true; R.sport = sport; }
  const g = R.gear[sport]; const P = R.P; const a = Math.min(1, (dt || 0.016) * 12);
  R.root.position.set(s.x, s.y, s.z); R.root.rotation.set(0, s.yaw, 0);
  const fly = sport === 'wingsuit' || sport === 'rocketwing'; const grab = s.grab || 0, crouch = s.crouch || 0, tuck = s.tuck || 0;
  let lean = s.lean || 0, pitch = s.ground ? 0 : (s.pitch || 0);
  if (fly) { lean = s.roll || 0; pitch = -(s.pitch || 0); } else if (sport === 'paraglider') { lean = (s.roll || 0) * 0.6; pitch = 0; } else pitch = -pitch;
  lerpA(R.lean.rotation, 'z', lean, a); R.pitch.rotation.x = pitch;
  // reset limbs
  const set = (o, x, y, z) => { lerpA(o.rotation, 'x', x, a); lerpA(o.rotation, 'y', y || 0, a); lerpA(o.rotation, 'z', z || 0, a); };
  R.body.rotation.y = 0; R.body.position.y = 0; R.body.rotation.x = 0;
  if (sport === 'bike') {
    R.phase += (s.ground ? (s.pedal ? s.speed * 0.9 : 0) : 0) * (dt || 0.016);
    const ph = R.phase, sus = s.susp || 0;
    R.body.position.y = 0.32 - sus * 0.12; set(P.torso, 0.55 + crouch * 0.25, 0, 0); set(P.head, -0.4); P.hip.position.y = 0.98 - sus * 0.05;
    set(P.lsh, -1.15, 0, 0.12); set(P.rsh, -1.15, 0, -0.12); set(P.lel, -0.35); set(P.rel, -0.35);
    set(P.lhip, -1.2 + Math.sin(ph) * 0.45, 0, 0); set(P.rhip, -1.2 - Math.sin(ph) * 0.45, 0, 0); set(P.lkn, 1.3 + Math.cos(ph) * 0.35); set(P.rkn, 1.3 - Math.cos(ph) * 0.35);
    if (g.userData.front) { g.userData.front.rotation.x += (s.speed || 0) * (dt || 0.016) * 2.9; g.userData.rear.rotation.x = g.userData.front.rotation.x; g.userData.fork.rotation.y = -(s.steer || 0) * 0.4; }
    if (grab === 1) { set(P.lsh, -0.2, 0, 1.3); set(P.rsh, -0.2, 0, -1.3); }
    else if (grab === 2) { set(P.lhip, 0.4, 0, 0.1); set(P.rhip, 0.4, 0, -0.1); set(P.lkn, 0.1); set(P.rkn, 0.1); }
    else if (grab === 3) { set(P.lhip, -1.4, 0, -0.9); }
    g.position.y = 0; g.rotation.x = 0;
  } else if (sport === 'ski' || sport === 'snowboard') {
    const board = sport === 'snowboard'; const bend = 0.35 + crouch * 0.6 + tuck * 0.4;
    R.body.rotation.y = board ? Math.PI / 2 * 0.85 : 0; R.body.position.y = -bend * 0.2;
    set(P.torso, (board ? 0.15 : 0.25) + tuck * 0.7 + crouch * 0.2, board ? -0.9 : 0, 0); set(P.head, board ? -0.1 : -0.3 - tuck * 0.4, board ? -0.9 : 0, 0);
    set(P.lhip, -bend, 0, 0.05); set(P.rhip, -bend, 0, -0.05); set(P.lkn, bend * 1.8); set(P.rkn, bend * 1.8);
    set(P.lsh, -0.3 - tuck * 0.8, 0, 0.45 - tuck * 0.3); set(P.rsh, -0.3 - tuck * 0.8, 0, -0.45 + tuck * 0.3); set(P.lel, -0.5); set(P.rel, -0.5);
    if (grab) { set(P.lhip, -1.5, 0, 0.05); set(P.rhip, -1.5, 0, -0.05); set(P.lkn, 2.2); set(P.rkn, 2.2); set(grab === 2 ? P.lsh : P.rsh, -0.6, 0, 0); set(grab === 2 ? P.lel : P.rel, -1.4); }
    g.rotation.y = (s.skid || 0) * (board ? 0.2 : 0.7) * Math.sign(lean || 1) + (board ? 0 : 0);
    g.position.y = 0;
  } else if (fly) {
    R.body.rotation.x = Math.PI / 2; R.body.position.y = 1.1; R.body.position.z = -0.9;
    set(P.torso, 0); set(P.head, -1.1); set(P.lsh, 0, 0, 1.45); set(P.rsh, 0, 0, -1.45); set(P.lel, 0); set(P.rel, 0); set(P.lhip, 0, 0, 0.25); set(P.rhip, 0, 0, -0.25); set(P.lkn, 0); set(P.rkn, 0);
    if (g.userData.flames) for (const f of g.userData.flames) { f.visible = !!s.boosting; f.scale.set(1, 0.7 + Math.random() * 0.6, 1); }
  } else if (sport === 'paraglider') {
    R.body.position.y = 0.2; set(P.torso, -0.25); set(P.head, 0.1); set(P.lhip, -1.4, 0, 0.05); set(P.rhip, -1.4, 0, -0.05); set(P.lkn, 0.4); set(P.rkn, 0.4);
    const br = s.brake || 0; set(P.lsh, -2.7 + br * 0.9, 0, 0.3); set(P.rsh, -2.7 + br * 0.9, 0, -0.3); set(P.lel, -0.2); set(P.rel, -0.2);
    if (g.userData.canopy) g.userData.canopy.rotation.z = -(s.roll || 0) * 0.5;
  }
  if (R.label) R.label.visible = true;
};
G.removeRider = (R) => { if (R && R.root) scene.remove(R.root); };

// ---------------------------------------------------------------- ragdoll bodies
G.makeRagBody = function (look) {
  const o = D.OUTFIT[(look || {}).jacket]; const jc = o ? D.COLORS[o.color] : '#d8283a'; const op = D.OUTFIT[(look || {}).pants]; const pc = op ? D.COLORS[op.color] : '#22222a';
  const grp = new T.Group(); const parts = RG.LIMBS.map(([a, b, th], i) => { const m = new T.Mesh(new T.BoxGeometry(th, 1, th), new T.MeshLambertMaterial({ color: i === 0 ? SKIN : i < 4 ? jc : pc })); grp.add(m); return m; });
  scene.add(grp); grp.visible = false; return { grp, parts };
};
const _a = { v: null }, up = { v: null };
G.poseRag = function (B, R) {
  if (!_a.v) { _a.v = new T.Vector3(); up.v = new T.Vector3(0, 1, 0); }
  B.grp.visible = true;
  RG.LIMBS.forEach(([a, b], i) => { const p = RG.at(R, a), q = RG.at(R, b); const m = B.parts[i]; m.position.set((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2); _a.v.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]); const l = _a.v.length() || 0.01; m.scale.set(1, l, 1); m.quaternion.setFromUnitVectors(up.v, _a.v.multiplyScalar(1 / l)); });
};

// ---------------------------------------------------------------- spray (snow and dust)
let spray = null; const SP = 260;
function initSpray() {
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(SP * 3), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(SP * 3), 3));
  const pts = new T.Points(g, new T.PointsMaterial({ size: 0.35, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false })); pts.frustumCulled = false; scene.add(pts);
  spray = { pts, g, life: new Float32Array(SP), vel: new Float32Array(SP * 3), i: 0 };
  for (let i = 0; i < SP; i++) g.attributes.position.array[i * 3 + 1] = -9999;
}
G.emit = function (x, y, z, vx, vy, vz, n, color) {
  const c = C(color); const P = spray.g.attributes.position.array, CC = spray.g.attributes.color.array;
  for (let k = 0; k < n; k++) { const i = spray.i = (spray.i + 1) % SP; P[i * 3] = x + (Math.random() - 0.5) * 0.6; P[i * 3 + 1] = y + Math.random() * 0.3; P[i * 3 + 2] = z + (Math.random() - 0.5) * 0.6; spray.vel[i * 3] = vx + (Math.random() - 0.5) * 3; spray.vel[i * 3 + 1] = vy + Math.random() * 2.5; spray.vel[i * 3 + 2] = vz + (Math.random() - 0.5) * 3; spray.life[i] = 0.5 + Math.random() * 0.5; CC[i * 3] = c.r; CC[i * 3 + 1] = c.g; CC[i * 3 + 2] = c.b; }
};
G.updateSpray = function (dt) {
  const P = spray.g.attributes.position.array;
  for (let i = 0; i < SP; i++) { if (spray.life[i] <= 0) continue; spray.life[i] -= dt; if (spray.life[i] <= 0) { P[i * 3 + 1] = -9999; continue; } spray.vel[i * 3 + 1] -= 9 * dt; P[i * 3] += spray.vel[i * 3] * dt; P[i * 3 + 1] += spray.vel[i * 3 + 1] * dt; P[i * 3 + 2] += spray.vel[i * 3 + 2] * dt; }
  spray.g.attributes.position.needsUpdate = true; spray.g.attributes.color.needsUpdate = true;
};
G.skyFollow = (cam) => { if (sky) sky.position.copy(cam.position); };
G.MAT = MAT;
})();
