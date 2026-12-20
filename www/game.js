import * as THREE from 'three';

const $ = id => document.getElementById(id);
const V3 = THREE.Vector3;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const rnd = mulberry32(20260);   // map generation (fixed map)
const rr = Math.random;          // gameplay randomness

/* ---------------- renderer / scene ---------------- */
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcdeedd, 25, 85);
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 150);
camera.rotation.order = 'YXZ';
scene.add(camera);
function resize(){ renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

scene.add(new THREE.HemisphereLight(0xdff7ff, 0x4a7a3a, 1.1));
const sun = new THREE.DirectionalLight(0xfff0cc, 2.2); sun.position.set(30, 50, 20); scene.add(sun);

const gm = new THREE.DataTexture(new Uint8Array([90, 175, 255]), 3, 1, THREE.RedFormat);
gm.minFilter = gm.magFilter = THREE.NearestFilter; gm.needsUpdate = true;
const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: gm, ...extra });

function canvasTex(w, h, draw){ const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
const glowTex = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32,32,0,32,32,32); r.addColorStop(0,'rgba(255,255,255,1)'); r.addColorStop(.35,'rgba(255,255,255,.5)'); r.addColorStop(1,'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0,0,64,64); });
const streakTex = canvasTex(256, 64, (g) => { g.translate(128,32); g.scale(1,.18); const r = g.createRadialGradient(0,0,0,0,0,128); r.addColorStop(0,'rgba(255,255,255,1)'); r.addColorStop(.5,'rgba(255,255,255,.55)'); r.addColorStop(1,'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(-128,-180,256,360); });

/* ---------------- ground + scenery ---------------- */
const HALF = 38;
{
  const t = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#5aa84a'; g.fillRect(0,0,w,h);
    for (let i = 0; i < 260; i++) { g.fillStyle = ['#4c9a3f','#6dbb55','#63b04e'][i % 3]; g.beginPath(); g.arc(rnd()*w, rnd()*h, 4 + rnd()*14, 0, 7); g.fill(); }
    for (let i = 0; i < 40; i++) { g.fillStyle = ['#ffe27a','#ffffff','#ff9ad5'][i % 3]; g.fillRect(rnd()*w, rnd()*h, 3, 3); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(14, 14);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(130, 130), toon(0xffffff, { map: t }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const hill = new THREE.Mesh(new THREE.ConeGeometry(14 + rnd()*8, 14 + rnd()*10, 7), toon(i % 2 ? 0x4f9a45 : 0x5fae55));
    hill.position.set(Math.cos(a) * 64, 5, Math.sin(a) * 64); scene.add(hill);
  }
}

/* ---------------- destructible bricks ---------------- */
const MAX = 4200;
const bm = new THREE.InstancedMesh(new THREE.BoxGeometry(.97, .97, .97), toon(0xffffff), MAX);
bm.frustumCulled = false; scene.add(bm);
const bricks = [], sMap = new Map(), dyn = [];
const M4 = new THREE.Matrix4(), ONE = new V3(1, 1, 1);
const key = (x, y, z) => (x + 128) | (y << 8) | ((z + 128) << 16);
function addBrick(gx, gy, gz, c){
  if (bricks.length >= MAX) return;
  const b = { i: bricks.length, gx, gy, gz, st: 0, p: new V3(gx, gy + .5, gz), q: new THREE.Quaternion(), v: new V3(), w: new V3(), c };
  bricks.push(b); sMap.set(key(gx, gy, gz), b);
  bm.setColorAt(b.i, c); M4.compose(b.p, b.q, ONE); bm.setMatrixAt(b.i, M4);
}
const STONE = [0xd6cfbd, 0xc2bba6, 0xaaa48f, 0xe0d8c4].map(c => new THREE.Color(c));
const MOSS = new THREE.Color(0x5fa14a);
function brickColor(y, h){ const c = STONE[(rnd() * 4) | 0].clone(); if (rnd() < .18 + .4 * (1 - y / h)) c.lerp(MOSS, .4 + rnd() * .6); return c; }

const blocked = []; // footprints for scenery avoidance
function building(cx, cz, w, d, h){
  const x0 = cx - (w >> 1), z0 = cz - (d >> 1);
  blocked.push([cx, cz, Math.max(w, d) / 2 + 2]);
  for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) {
    if (!(x === 0 || z === 0 || x === w - 1 || z === d - 1)) continue;
    const corner = (x === 0 || x === w - 1) && (z === 0 || z === d - 1);
    const k = Math.sin(x * .9 + cx) + Math.cos(z * .8 + cz);
    const hh = Math.max(3, Math.round(h - (k + 2) * h * .13 - rnd() * 2));
    for (let y = 0; y < hh; y++) {
      if (z === 0 && Math.abs(x - (w - 1) / 2) < 1.2 && y < 3) continue;                 // doorway
      if (!corner && y >= 1 && y % 4 >= 1 && y % 4 <= 2 && (x + z) % 3 === 0) continue;  // windows
      addBrick(x0 + x, y, z0 + z, brickColor(y, h));
    }
  }
}
function pillar(x, z, h){ blocked.push([x, z, 2]); for (let y = 0; y < h; y++) addBrick(x, y, z, brickColor(y, h)); }
function lowWall(x, z, len, h, alongX){ blocked.push([x, z, len / 2 + 1]); for (let i = 0; i < len; i++) { const hh = Math.max(1, h - ((rnd() * 2) | 0)); for (let y = 0; y < hh; y++) addBrick(alongX ? x + i : x, y, alongX ? z : z + i, brickColor(y, h)); } }

[[-12,-15,8,7,12],[11,-17,9,8,14],[-25,-2,7,9,10],[24,-3,8,8,11],[0,-30,10,7,15],[-14,18,8,8,12],[15,20,9,7,10],[-28,-24,7,7,9],[27,-26,7,8,10]].forEach(a => building(...a));
[[-4,-8,6],[5,-9,8],[-6,-22,7],[7,-24,5],[-20,10,6],[20,10,7],[0,14,6],[-30,12,5],[31,14,6]].forEach(([x,z,h]) => pillar(x, z, h));
lowWall(-8, -4, 6, 3, true); lowWall(8, -5, 7, 2, false); lowWall(-3, 10, 8, 3, true); lowWall(18, -12, 6, 2, true); lowWall(-18, -12, 7, 3, false);
bm.count = bricks.length; bm.instanceMatrix.needsUpdate = true; bm.instanceColor.needsUpdate = true;

function free(x, z){ if (Math.hypot(x, z - 6) < 5) return false; for (const [bx, bz, r] of blocked) if (Math.hypot(x - bx, z - bz) < r) return false; return true; }
function scatter(n, margin = 2){ const out = []; let guard = 0; while (out.length < n && guard++ < n * 40) { const x = (rnd() * 2 - 1) * (HALF - margin), z = (rnd() * 2 - 1) * (HALF - margin); if (free(x, z)) out.push([x, z]); } return out; }

{ // trees
  const pts = scatter(70, 3);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.18, .28, 2.4, 6), toon(0x7a5538), pts.length);
  const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.7, 0), toon(0xffffff), pts.length * 2);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new V3(), s = new V3(), c = new THREE.Color();
  pts.forEach(([x, z], i) => {
    const k = .8 + rnd() * .9;
    p.set(x, 1.2 * k, z); s.set(k, k, k); m.compose(p, q, s); trunks.setMatrixAt(i, m);
    for (let j = 0; j < 2; j++) { p.set(x, (2.8 + j * 1.3) * k, z); const sc = k * (1 - j * .3); s.set(sc, sc, sc); m.compose(p, q, s); crowns.setMatrixAt(i * 2 + j, m); c.setHSL(.27 + rnd() * .08, .55, .38 + rnd() * .12); crowns.setColorAt(i * 2 + j, c); }
  });
  scene.add(trunks, crowns);
}
{ // grass + flowers
  const g = scatter(520, 1), gm2 = new THREE.InstancedMesh(new THREE.ConeGeometry(.14, .7, 4), toon(0xffffff), g.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new V3(), s = new V3(1, 1, 1), c = new THREE.Color();
  g.forEach(([x, z], i) => { const k = .6 + rnd() * 1.1; p.set(x, .3 * k, z); s.set(k, k, k); m.compose(p, q, s); gm2.setMatrixAt(i, m); c.setHSL(.25 + rnd() * .1, .6, .35 + rnd() * .15); gm2.setColorAt(i, c); });
  const f = scatter(90, 1), fm = new THREE.InstancedMesh(new THREE.SphereGeometry(.12, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffffff }), f.length);
  s.set(1, 1, 1); f.forEach(([x, z], i) => { p.set(x, .35, z); m.compose(p, q, s); fm.setMatrixAt(i, m); c.set([0xffe27a, 0xff9ad5, 0xffffff, 0x9ad7ff][i % 4]); fm.setColorAt(i, c); });
  scene.add(gm2, fm);
  const cr = scatter(14, 4), cm = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.5), new THREE.MeshBasicMaterial({ color: 0x66f0ff }), cr.length);
  cr.forEach(([x, z], i) => { const k = .8 + rnd(); p.set(x, 1 * k, z); s.set(k * .7, k * 2, k * .7); m.compose(p, q, s); cm.setMatrixAt(i, m); });
  scene.add(cm);
}
// fireflies / magic motes
const FF = 140, ffPos = new Float32Array(FF * 3), ffSeed = [];
for (let i = 0; i < FF; i++) { ffPos[i*3] = (rnd()*2-1)*HALF; ffPos[i*3+1] = .5 + rnd()*7; ffPos[i*3+2] = (rnd()*2-1)*HALF; ffSeed.push(rnd() * 6.28); }
const ffGeo = new THREE.BufferGeometry(); ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
const ff = new THREE.Points(ffGeo, new THREE.PointsMaterial({ map: glowTex, color: 0xfff2a0, size: .5, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
ff.frustumCulled = false; scene.add(ff);

/* ---------------- first-person rig: hands + legs ---------------- */
const skin = new THREE.MeshToonMaterial({ color: 0xffd2b0, gradientMap: gm, depthTest: false });
const sleeve = new THREE.MeshToonMaterial({ color: 0x23325c, gradientMap: gm, depthTest: false });
const pants = new THREE.MeshToonMaterial({ color: 0x2a2f4a, gradientMap: gm, depthTest: false });
const boot = new THREE.MeshToonMaterial({ color: 0xeceaf5, gradientMap: gm, depthTest: false });
const _u = new V3(0, 1, 0), _d = new V3();
function between(m, a, b, r){ m.position.copy(a).add(b).multiplyScalar(.5); _d.copy(b).sub(a); const l = _d.length() || 1e-3; m.quaternion.setFromUnitVectors(_u, _d.multiplyScalar(1 / l)); m.scale.set(r, l, r); }
function handLocal(nx, ny, d, out){ const hh = d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)); out.set(nx * hh * camera.aspect, ny * hh, -d); }

const TRAIL = 22;
function makeHand(color, side){
  const col = new THREE.Color(color);
  const grp = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.SphereGeometry(.07, 10, 8), skin); palm.scale.set(1, .8, 1.3); palm.renderOrder = 10;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false })); glow.scale.set(.6, .6, 1); glow.renderOrder = 12;
  grp.add(palm, glow); camera.add(grp);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(1, .35, 1, 8), sleeve); arm.renderOrder = 9; camera.add(arm);
  const tp = new Float32Array(TRAIL * 3), tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(tp, 3));
  const trail = new THREE.Points(tg, new THREE.PointsMaterial({ map: glowTex, color, size: 26, sizeAttenuation: false, transparent: true, opacity: .8, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
  trail.frustumCulled = false; trail.renderOrder = 11; camera.add(trail);
  const rest = { x: side * .5, y: -.8, d: 1.2 };
  return { side, col, color, grp, arm, glow, tp, tg, rest, tgt: { ...rest }, cur: { ...rest }, hist: [], cd: 0, local: new V3() };
}
const hands = [makeHand(0xff5ce1, -1), makeHand(0x45e6ff, 1)]; // [left, right]

const legs = [-1, 1].map(side => {
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(.8, 1, 1, 8), pants); leg.renderOrder = 8;
  const foot = new THREE.Mesh(new THREE.BoxGeometry(.13, .09, .3), boot); foot.renderOrder = 8;
  camera.add(leg, foot); return { side, leg, foot };
});

// slash streak effects
const fx = [];
for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: streakTex, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: 0 })); m.renderOrder = 13; camera.add(m); fx.push({ m, life: 0 }); }
function spawnFx(a, b, color){
  const f = fx.find(e => e.life <= 0) || fx[0];
  const la = new V3(), lb = new V3(); handLocal(a.x, a.y, 2.5, la); handLocal(b.x, b.y, 2.5, lb);
  f.m.position.copy(la).add(lb).multiplyScalar(.5);
  f.m.rotation.set(0, 0, Math.atan2(lb.y - la.y, lb.x - la.x));
  f.m.scale.set(la.distanceTo(lb) * 1.6 + .6, .7, 1);
  f.m.material.color.set(color); f.life = .35;
}

/* ---------------- audio ---------------- */
let ac = null;
function initAudio(){ try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
function sfx(big){
  if (!ac) return; const t = ac.currentTime;
  const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(1400, t); o.frequency.exponentialRampToValueAtTime(180, t + .25);
  g.gain.setValueAtTime(.1, t); g.gain.exponentialRampToValueAtTime(.001, t + .3);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .32);
  if (big) { const len = ac.sampleRate * .45, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const s = ac.createBufferSource(), g2 = ac.createGain(); s.buffer = buf; g2.gain.value = .25; s.connect(g2).connect(ac.destination); s.start(t + .05); }
}

/* ---------------- slicing ---------------- */
let score = 0, THR = 3.0;
const _rel = new V3(), _n = new V3(), _mid = new V3(), _rA = new V3(), _rB = new V3(), _dir = new V3(), _cp = new V3();
function ray(nx, ny, out){ out.set(nx, ny, .5).unproject(camera).sub(_cp).normalize(); }
function detach(b, v){
  b.st = 1; sMap.delete(key(b.gx, b.gy, b.gz)); dyn.push(b); b.v.copy(v);
  b.w.set(rr() - .5, rr() - .5, rr() - .5).multiplyScalar(6); score++;
}
function doSlice(a, b, H){
  camera.updateMatrixWorld(true); _cp.setFromMatrixPosition(camera.matrixWorld);
  ray(a.x, a.y, _rA); ray(b.x, b.y, _rB);
  _n.crossVectors(_rA, _rB); if (_n.lengthSq() < 1e-6) return; _n.normalize(); if (_n.y < 0) _n.negate();
  _mid.addVectors(_rA, _rB).normalize();
  const cosH = Math.cos(Math.acos(Math.min(1, _rA.dot(_rB))) / 2 + .22);
  _dir.subVectors(_rB, _rA).normalize();
  const reach = 10 + H.cur.d * 6;
  spawnFx(a, b, H.color);
  const hit = [];
  for (const br of bricks) {
    if (br.st) continue;
    _rel.copy(br.p).sub(_cp); const dist = _rel.length();
    if (dist > reach || dist < 1.2) continue;
    if (_rel.dot(_mid) / dist < cosH) continue;
    if (Math.abs(_rel.dot(_n)) < .6) hit.push(br);
  }
  sfx(hit.length > 0);
  if (!hit.length) return;
  const v = new V3();
  for (const br of hit) {
    v.set(rr() - .5, rr() * .8, rr() - .5).multiplyScalar(4).addScaledVector(_mid, 3 + rr() * 4).addScaledVector(_dir, (rr() - .5) * 6);
    br.c.lerp(H.col, .55); bm.setColorAt(br.i, br.c); detach(br, v);
  }
  bm.instanceColor.needsUpdate = true;
  // anything resting on a removed brick loses support and slides off along the cut
  const q = hit.slice();
  while (q.length) {
    const r = q.pop(), up = sMap.get(key(r.gx, r.gy + 1, r.gz));
    if (!up) continue;
    _rel.copy(up.p).sub(_cp); const side = Math.sign(_rel.dot(_n)) || 1;
    v.copy(_dir).multiplyScalar(side * (2 + rr() * 3)).add(new V3(rr() - .5, 0, rr() - .5)); detach(up, v); q.push(up);
  }
  $('score').textContent = 'Sliced: ' + score;
}

const _dq = new THREE.Quaternion(), _wn = new V3(), _e = new THREE.Euler();
function updateDebris(dt){
  if (!dyn.length) return;
  for (let k = dyn.length - 1; k >= 0; k--) {
    const b = dyn[k];
    b.v.y -= 20 * dt; b.p.addScaledVector(b.v, dt);
    const ang = b.w.length();
    if (ang > 1e-3) { _dq.setFromAxisAngle(_wn.copy(b.w).multiplyScalar(1 / ang), ang * dt); b.q.premultiply(_dq); }
    let settle = Math.abs(b.p.x) > 70 || Math.abs(b.p.z) > 70;
    if (b.p.y < .5) {
      b.p.y = .5;
      if (b.v.y < -3) { b.v.y *= -.28; b.v.x *= .65; b.v.z *= .65; b.w.multiplyScalar(.6); }
      else { b.v.y = 0; const f = Math.exp(-4 * dt); b.v.x *= f; b.v.z *= f; b.w.multiplyScalar(f); if (b.v.x * b.v.x + b.v.z * b.v.z < .4) settle = true; }
    }
    if (settle) { b.st = 2; b.p.y = .5; b.q.setFromEuler(_e.set(0, rr() * 6.28, 0)); dyn[k] = dyn[dyn.length - 1]; dyn.pop(); }
    M4.compose(b.p, b.q, ONE); bm.setMatrixAt(b.i, M4);
  }
  bm.instanceMatrix.needsUpdate = true;
}

/* ---------------- hands update ---------------- */
function updateHand(H, dt, now){
  const k = 1 - Math.exp(-16 * dt);
  H.cur.x += (H.tgt.x - H.cur.x) * k; H.cur.y += (H.tgt.y - H.cur.y) * k; H.cur.d += (H.tgt.d - H.cur.d) * k;
  handLocal(H.cur.x, H.cur.y, H.cur.d, H.local);
  const s = H.cur.d * 1.2;
  H.grp.position.copy(H.local); H.grp.scale.setScalar(s);
  between(H.arm, new V3(H.side * .28, -.55, -.3), H.local, .07 * s);
  H.glow.material.opacity = .75 + Math.sin(now * 9 + H.side) * .2;
  for (let i = TRAIL - 1; i > 0; i--) { H.tp[i*3] = H.tp[(i-1)*3]; H.tp[i*3+1] = H.tp[(i-1)*3+1]; H.tp[i*3+2] = H.tp[(i-1)*3+2]; }
  H.tp[0] = H.local.x; H.tp[1] = H.local.y; H.tp[2] = H.local.z; H.tg.attributes.position.needsUpdate = true;
  // slash detection: fast, long sweep in screen space
  H.hist.push({ t: now, x: H.cur.x, y: H.cur.y });
  while (H.hist.length && now - H.hist[0].t > .22) H.hist.shift();
  H.cd -= dt;
  if (H.cd <= 0 && H.hist.length > 3) {
    const a = H.hist[0], dtt = now - a.t, dist = Math.hypot(H.cur.x - a.x, H.cur.y - a.y);
    if (dtt > .07 && dist > .4 && dist / dtt > THR) { H.cd = .35; doSlice(a, H.cur, H); H.hist.length = 0; }
  }
}

/* ---------------- input: keyboard / touch / pointer ---------------- */
const kb = {}; addEventListener('keydown', e => kb[e.code] = true); addEventListener('keyup', e => kb[e.code] = false);
const joy = { x: 0, y: 0 }, tbtn = { l: false, r: false };
{
  const el = $('joy'), st = $('stick'); let id = null;
  const mv = e => { const r = el.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } joy.x = x; joy.y = y; st.style.transform = `translate(${x * 35}px,${y * 35}px)`; };
  el.addEventListener('pointerdown', e => { id = e.pointerId; el.setPointerCapture(id); mv(e); });
  el.addEventListener('pointermove', e => { if (e.pointerId === id) mv(e); });
  const up = e => { if (e.pointerId === id) { id = null; joy.x = joy.y = 0; st.style.transform = ''; } };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  for (const [id2, k2] of [['tl', 'l'], ['tr', 'r']]) { const b = $(id2); b.addEventListener('pointerdown', () => tbtn[k2] = true); b.addEventListener('pointerup', () => tbtn[k2] = false); b.addEventListener('pointercancel', () => tbtn[k2] = false); b.addEventListener('pointerleave', () => tbtn[k2] = false); }
}
const ptr = { down: false, x: 0, y: 0 };
const setPtr = e => { ptr.x = clamp(e.clientX / innerWidth * 2 - 1, -1.1, 1.1); ptr.y = clamp(-(e.clientY / innerHeight * 2 - 1), -1.1, 1.1); };
canvas.addEventListener('pointerdown', e => { ptr.down = true; setPtr(e); });
canvas.addEventListener('pointermove', e => { if (ptr.down) setPtr(e); });
addEventListener('pointerup', () => ptr.down = false);

/* ---------------- pose tracking (MediaPipe, runs in the browser) ---------------- */
const cam = $('cam'), sk = $('sk'), skc = sk.getContext('2d');
const trk = { on: false, mz: 0, mx: 0, turn: 0, base: null, calibAt: 0, seen: 0 };
let landmarker = null, lastVT = -1, lastDet = 0;
const TASKS = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

async function startTracking(){
  const msg = t => $('menuMsg').textContent = t;
  msg('Asking for camera…');
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
  cam.srcObject = stream; await cam.play();
  msg('Loading pose model (needs internet)…');
  const mod = await import(TASKS); const vision = mod.default ?? mod;
  const fileset = await vision.FilesetResolver.forVisionTasks(TASKS + '/wasm');
  const make = delegate => vision.PoseLandmarker.createFromOptions(fileset, { baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numPoses: 1 });
  try { landmarker = await make('GPU'); } catch (e) { landmarker = await make('CPU'); }
  trk.on = true; document.body.classList.add('tracking');
  sk.width = cam.videoWidth; sk.height = cam.videoHeight;
  startCalibration();
}
function startCalibration(){ trk.base = null; trk.calibAt = performance.now() + 3000; }

const BONES = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28]];
function drawSkeleton(lm){
  skc.clearRect(0, 0, sk.width, sk.height); skc.strokeStyle = '#45e6ff'; skc.lineWidth = 3; skc.fillStyle = '#ff5ce1';
  for (const [a, b] of BONES) { skc.beginPath(); skc.moveTo(lm[a].x * sk.width, lm[a].y * sk.height); skc.lineTo(lm[b].x * sk.width, lm[b].y * sk.height); skc.stroke(); }
  for (const i of [15, 16]) { skc.beginPath(); skc.arc(lm[i].x * sk.width, lm[i].y * sk.height, 6, 0, 7); skc.fill(); }
}
function setHand(H, w, idx){
  if ((w.visibility ?? 1) < .35) { Object.assign(H.tgt, H.rest); return; }
  const x = w.x * .6 + idx.x * .4, y = w.y * .6 + idx.y * .4;
  H.tgt.x = clamp((.5 - x) * 2.4, -1.1, 1.1);   // mirrored: your right hand = right side of screen
  H.tgt.y = clamp((.45 - y) * 2.2, -1.1, 1.1);
  H.tgt.d = clamp(1.4 - w.z * 3, .8, 3.2);        // reaching toward the phone pushes the hand deeper into the world
}
function usePose(res){
  const lm = res.landmarks && res.landmarks[0], wl = res.worldLandmarks && res.worldLandmarks[0];
  if (!lm) { trk.mz = trk.mx = trk.turn = 0; hands.forEach(h => Object.assign(h.tgt, h.rest)); return; }
  drawSkeleton(lm);
  const vis = i => lm[i].visibility ?? 1, now = performance.now(), asp = cam.videoWidth / cam.videoHeight;
  if (vis(11) > .5 && vis(12) > .5 && vis(23) > .5 && vis(24) > .5) {
    const shx = (lm[11].x + lm[12].x) / 2, shy = (lm[11].y + lm[12].y) / 2, hx = (lm[23].x + lm[24].x) / 2, hy = (lm[23].y + lm[24].y) / 2;
    const cur = { hx, torso: Math.hypot((shx - hx) * asp, shy - hy), yaw: Math.atan2(wl[12].z - wl[11].z, Math.abs(wl[12].x - wl[11].x)) };
    if (trk.calibAt && now >= trk.calibAt) { trk.base = cur; trk.calibAt = 0; flash('Calibrated ✓ — step to move, swipe to slice'); }
    if (trk.base) {
      const f = cur.torso / trk.base.torso - 1, fd = Math.abs(f) < .07 ? 0 : f - Math.sign(f) * .07;
      const s = trk.base.hx - cur.hx, sd = Math.abs(s) < .035 ? 0 : s - Math.sign(s) * .035;
      const t = cur.yaw - trk.base.yaw, td = Math.abs(t) < .22 ? 0 : t - Math.sign(t) * .22;
      trk.mz = clamp(fd * 16, -4, 5); trk.mx = clamp(sd * 20, -4, 4); trk.turn = clamp(td * 2.5, -1.8, 1.8);
    }
  } else { trk.mz = trk.mx = trk.turn = 0; if (!trk.calibAt) flash('Step back — show your whole body'); }
  setHand(hands[0], lm[15], lm[19]); setHand(hands[1], lm[16], lm[20]);
}

/* ---------------- ui ---------------- */
let flashT = 0;
function flash(t, ms = 2200){ const s = $('status'); s.textContent = t; s.classList.add('on'); clearTimeout(flashT); flashT = setTimeout(() => s.classList.remove('on'), ms); }
function enter(){ document.body.classList.add('playing'); initAudio(); }
$('startCam').onclick = async () => { try { initAudio(); await startTracking(); enter(); } catch (e) { $('menuMsg').textContent = 'Camera/model failed: ' + (e.message || e) + ' — you can still play without camera.'; } };
$('startPlain').onclick = enter;
$('calib').onclick = () => { if (trk.on) startCalibration(); else flash('Calibration is only for camera mode'); };
$('sens').oninput = e => THR = 3.0 / parseFloat(e.target.value);
$('reset').onclick = () => location.reload();

/* ---------------- main loop ---------------- */
const P = { x: 0, z: 6, yaw: 0, phase: 0, speed: 0 };
const sm = { mz: 0, mx: 0, turn: 0 };
const hipA = new V3(), ftA = new V3();
const solid = (x, z) => sMap.has(key(Math.round(x), 0, Math.round(z))) || sMap.has(key(Math.round(x), 1, Math.round(z)));
let last = performance.now();
function frame(){
  requestAnimationFrame(frame);
  const nowMs = performance.now(), dt = Math.min(.05, (nowMs - last) / 1000); last = nowMs; const now = nowMs / 1000;

  if (trk.on && landmarker && cam.readyState >= 2 && nowMs - lastDet > 33 && cam.currentTime !== lastVT) {
    lastVT = cam.currentTime; lastDet = nowMs;
    try { usePose(landmarker.detectForVideo(cam, nowMs)); } catch (e) {}
  }
  if (trk.calibAt) flash('Stand still… calibrating in ' + Math.max(1, Math.ceil((trk.calibAt - nowMs) / 1000)), 400);

  // pointer drives the right hand when there is no camera
  if (!trk.on) {
    const R = hands[1];
    if (ptr.down) { R.tgt.x = ptr.x; R.tgt.y = ptr.y; R.tgt.d = 1.6; } else Object.assign(R.tgt, R.rest);
    Object.assign(hands[0].tgt, hands[0].rest);
  }

  let mz = 0, mx = 0, turn = 0;
  if (kb.KeyW) mz += 4; if (kb.KeyS) mz -= 4; if (kb.KeyA) mx -= 4; if (kb.KeyD) mx += 4;
  if (kb.ArrowRight || tbtn.r) turn += 1.4; if (kb.ArrowLeft || tbtn.l) turn -= 1.4;
  mx += joy.x * 4; mz += -joy.y * 4;
  const flip = $('flip').checked ? -1 : 1;
  mz += trk.mz; mx += trk.mx; turn += trk.turn * flip;
  const k = 1 - Math.exp(-8 * dt); sm.mz += (mz - sm.mz) * k; sm.mx += (mx - sm.mx) * k; sm.turn += (turn - sm.turn) * k;

  P.yaw -= sm.turn * dt;
  const fx_ = -Math.sin(P.yaw), fz_ = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
  const vx = fx_ * sm.mz + rx * sm.mx, vz = fz_ * sm.mz + rz * sm.mx;
  const nx = clamp(P.x + vx * dt, -HALF + 1, HALF - 1), nz = clamp(P.z + vz * dt, -HALF + 1, HALF - 1);
  if (!solid(nx + Math.sign(vx) * .35, P.z)) P.x = nx;
  if (!solid(P.x, nz + Math.sign(vz) * .35)) P.z = nz;
  P.speed = Math.hypot(sm.mz, sm.mx); P.phase += P.speed * dt * 2.2;

  camera.position.set(P.x, 1.6 + Math.sin(P.phase * 2) * .035 * Math.min(1, P.speed / 3), P.z);
  camera.rotation.set(0, P.yaw, 0); camera.updateMatrixWorld(true);

  const sw = Math.sin(P.phase) * .28 * Math.min(1, P.speed / 3);
  legs.forEach((L, i) => {
    const s = i ? -sw : sw; hipA.set(L.side * .15, -.05, -.15);
    ftA.set(L.side * .17, -.62 + Math.max(0, Math.cos(P.phase + (i ? Math.PI : 0))) * .05 * Math.min(1, P.speed / 3), -1 + s);
    L.foot.position.copy(ftA); between(L.leg, hipA, ftA, .09);
  });
  hands.forEach(H => updateHand(H, dt, now));
  fx.forEach(f => { if (f.life > 0) { f.life -= dt; f.m.material.opacity = clamp(f.life / .35, 0, 1); } else f.m.material.opacity = 0; });
  updateDebris(dt);

  for (let i = 0; i < FF; i++) { ffPos[i*3+1] += Math.sin(now + ffSeed[i]) * .004; ffPos[i*3] += Math.cos(now * .5 + ffSeed[i]) * .004; }
  ffGeo.attributes.position.needsUpdate = true;

  renderer.render(scene, camera);
}
frame();
