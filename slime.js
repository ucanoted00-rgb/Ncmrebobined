// slime.js — simulação de gosma: movimentação, espalhação, pingos, revestimento de objetos e absorção
import * as THREE from 'three';

const rnd = (a, b) => a + Math.random() * (b - a);
const _bx2 = new THREE.Box3(), _box = new THREE.Box3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion();
const _qinv = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const MEMBERS = ['head', 'armL', 'armR', 'legL', 'legR'];
const MAX_DROPS = 64, MAX_PUDDLES = 320, N_BUB = 12;
const GOO_T = { value: 0 }; // tempo compartilhado (ondulação da superfície)
const SLN = 'float slN(vec3 p){ return 0.5 + 0.25*sin(p.x*7.0 + sin(p.z*5.0)) + 0.25*sin(p.y*9.0 + p.x*4.0); }';
const PROJ_WP = `#include <project_vertex>
vec4 wp_ = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
wp_ = instanceMatrix * wp_;
#endif
vWP = (modelMatrix * wp_).xyz;`;

// Superfície de gosma: relevo ondulante (normal perturbada), brilho de borda (fresnel) e opacidade que cresce na borda.
function gooFrag(src) {
  return src
    .replace('#include <common>', `#include <common>
varying vec3 vWP; uniform float uTime;
float gn(vec3 p){ return sin(p.x*3.0 + uTime*0.8 + sin(p.z*2.0)) * sin(p.y*2.6 - uTime*0.6) * sin(p.z*3.2 + uTime*0.5); }`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 e = vec3(0.06, 0.0, 0.0), q = vWP * 3.0;
  vec3 g = vec3(gn(q+e.xyy)-gn(q-e.xyy), gn(q+e.yxy)-gn(q-e.yxy), gn(q+e.yyx)-gn(q-e.yyx));
  normal = normalize(normal + 0.28 * (viewMatrix * vec4(g, 0.0)).xyz); }`)
    .replace('#include <opaque_fragment>', `float fr = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 2.5);
outgoingLight += diffuse * fr * 0.3;
diffuseColor.a = clamp(diffuseColor.a * (0.9 + 0.2 * fr), 0.0, 1.0);
#include <opaque_fragment>`);
}

function gooMaterial(color, extra = {}) {
  return new THREE.MeshPhysicalMaterial(Object.assign({
    color, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.03, ior: 1.45, transparent: true, opacity: 0.9,
    emissive: color, emissiveIntensity: 0.06, envMapIntensity: 1.0
  }, extra));
}

function gooBase() {
  const m = gooMaterial('#6bd44a');
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = GOO_T;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <project_vertex>', PROJ_WP);
    sh.fragmentShader = gooFrag(sh.fragmentShader);
  };
  return m;
}

// Glóbulos reais: geometria 3D (cúpulas, fios e bulbos) grudada na superfície do objeto, em espaço local da malha.
const _Y = new THREE.Vector3(0, 1, 0), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3();
const _sc = new THREE.Vector3(), _ps = new THREE.Vector3(), _ws = new THREE.Vector3(), _wq = new THREE.Quaternion();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
let _globGeo = null, _threadGeo = null;
function globGeos() {
  if (!_globGeo) {
    _globGeo = new THREE.SphereGeometry(1, 14, 10);
    _threadGeo = new THREE.CylinderGeometry(0.75, 1, 1, 8, 1, true); // fio: a ponta (+Y, depois de orientado para baixo) é mais fina
    _threadGeo.translate(0, 0.5, 0); // base na origem, cresce para +Y
  }
  return [_globGeo, _threadGeo];
}

// Sorteia pontos na superfície da malha (ponderado pela área). Devolve { pos, nrm } em espaço local.
function sampleSurface(geo, n) {
  const P = geo.attributes.position; if (!P || n < 1) return [];
  const idx = geo.index, tri = idx ? idx.count / 3 : P.count / 3;
  if (tri < 1) return [];
  const at = (k) => (idx ? idx.getX(k) : k);
  const cdf = new Float32Array(tri); let tot = 0;
  for (let t = 0; t < tri; t++) {
    _a.fromBufferAttribute(P, at(t * 3)); _b.fromBufferAttribute(P, at(t * 3 + 1)); _c.fromBufferAttribute(P, at(t * 3 + 2));
    tot += _n.crossVectors(_b.clone().sub(_a), _c.clone().sub(_a)).length() * 0.5; cdf[t] = tot;
  }
  if (tot <= 0) return [];
  const out = [];
  for (let k = 0; k < n; k++) {
    const r = Math.random() * tot; let lo = 0, hi = tri - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cdf[mid] < r) lo = mid + 1; else hi = mid; }
    const A = new THREE.Vector3().fromBufferAttribute(P, at(lo * 3)), B = new THREE.Vector3().fromBufferAttribute(P, at(lo * 3 + 1)), C = new THREE.Vector3().fromBufferAttribute(P, at(lo * 3 + 2));
    let u = Math.random(), v = Math.random(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const pos = A.clone().multiplyScalar(1 - u - v).addScaledVector(B, u).addScaledVector(C, v);
    const nrm = B.clone().sub(A).cross(C.clone().sub(A)).normalize();
    if (!isFinite(nrm.x + nrm.y + nrm.z)) continue;
    out.push({ pos, nrm });
  }
  return out;
}

// Gosma grossa sobre o objeto: casca com espessura (mais grossa embaixo, afina na borda) que cresce a partir do contato.
function coatMaterial(color) {
  const m = gooMaterial(color, { opacity: 0.93, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const u = {
    uContact: { value: new THREE.Vector3() }, uCover: { value: 0 }, uReach: { value: 1 },
    uThick: { value: 0.05 }, uTop: { value: 1 }, uSpan: { value: 1 }
  };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, { uTime: GOO_T });
    const head = 'uniform vec3 uContact; uniform float uCover, uReach;\n' + SLN;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vWP; uniform float uThick, uTop, uSpan;\n${head}`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
vec3 w0 = (modelMatrix * vec4(transformed, 1.0)).xyz;
float sn = slN(w0);
float edge = smoothstep(0.0, 0.3, uCover - distance(w0, uContact) / uReach + (sn - 0.5) * 0.4);
float sag = clamp((uTop - w0.y) / uSpan, 0.0, 1.0);
transformed += normalize(objectNormal) * uThick * edge * (0.5 + 0.7 * sn + 0.9 * sag);`)
      .replace('#include <project_vertex>', `#include <project_vertex>
vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = gooFrag(sh.fragmentShader)
      .replace('#include <common>', `#include <common>\n${head}`)
      .replace('void main() {', `void main() {
        if (distance(vWP, uContact) / uReach > uCover + (slN(vWP) - 0.5) * 0.4) discard;`);
  };
  return m;
}

export class SlimeSystem {
  constructor({ scene, getObjects, register, unregister }) {
    this.scene = scene; this.getObjects = getObjects; this.register = register; this.unregister = unregister;
    this.p = { color: '#6bd44a', speed: 0.5, spread: 0.5, drip: 0.4, trail: true, absorb: false, globSize: 1, body: false, active: true, format: 'blob', mode: 'auto' };
    // Corpo: cada membro tem configurações próprias (ligado, comprimento, espessura, balanço, pingar).
    this.members = {};
    for (const k of MEMBERS) this.members[k] = { on: true, len: 1, thick: 1, sway: 0.5, drip: 0.3, acc: 0 };
    this.yaw = 0;
    this.culled = false; this.lodLevel = 0; this._lodN = 0; this._lodAcc = 0; // culling/LOD (perf.js)
    this.blob = null; this.coats = new Map(); this.eat = new Map();
    this.drops = []; this.puddles = []; this.pIdx = 0; this.acc = 0; this.t = 0;
    this.mass = 1; this.lift = 0; this.fp = 1; this.h = 1; this.goal = null;
    this.vel = new THREE.Vector3(); this.last = new THREE.Vector3();
  }

  get exists() { return !!this.blob; }

  // Esfera que envolve o corpo (inclui membros), para o culling.
  boundSphere(out) {
    if (!this.blob) return false;
    const reach = this.p.body ? this.fp * (1 + 1.1 * 2.5) : this.fp * 1.4;
    out.center.set(this.blob.position.x, this.blob.position.y + this.h * 0.5, this.blob.position.z);
    out.radius = Math.max(reach, this.h) + 0.3;
    return true;
  }
  // Chamado por perf.js: fora de vista a malha não é recalculada; longe, é recalculada menos vezes e sem bolhas.
  applyLod(culled, level) {
    this.culled = culled; this.lodLevel = level;
    if (this.bub) this.bub.visible = !culled && level < 2;
  }

  ensure() {
    if (this.blob) return;
    this.mat = gooBase(); this.mat.color.set(this.p.color); this.mat.emissive.set(this.p.color);
    this.bubMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.05, transparent: true, opacity: 0.4, depthWrite: false, envMapIntensity: 2 });
    const geo = new THREE.SphereGeometry(1, 112, 72); // malha densa: os membros são esticados dela mesma
    this.base = geo.attributes.position.array.slice();
    const body = new THREE.Mesh(geo, this.mat);
    body.position.set(-4, 0, 2);
    body.frustumCulled = false;
    body.userData.isSlime = true; body.userData.isSlimeBody = true;
    this.blob = this.register ? this.register(body) : (this.scene.add(body), body);
    this.last.copy(this.blob.position);
    this._dirs();
    this.drop = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), this.mat, MAX_DROPS);
    this.pud = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.mat, MAX_PUDDLES); // poça em domo (tem volume)
    this.bub = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), this.bubMat, N_BUB);
    this.bubs = Array.from({ length: N_BUB }, () => ({ a: rnd(0, 6.28), rad: rnd(0.1, 0.6), ph: Math.random(), v: rnd(0.12, 0.3), r: rnd(0.04, 0.1) }));
    this.parts = [this.drop, this.pud, this.bub];
    for (const o of this.parts) {
      o.frustumCulled = false; o.raycast = () => {};
      o.userData.isSlime = true; o.userData.isOutline = true; // fora da seleção por clique
      o.castShadow = false; this.scene.add(o);
    }
    this.drop.count = 0; this.pud.count = 0;
    this.mat.envMapIntensity = 1.0; // o registro na cena reduz o reflexo; a gosma precisa dele
    this._shape(0);
  }

  set(k, v) {
    this.p[k] = v;
    if (k === 'format' && this.blob) this._dirs();
    if (k === 'color') {
      const all = [this.mat, this.globMat, ...[...this.coats.values()].map((c) => c.mat)];
      for (const m of all) if (m) { m.color.set(v); m.emissive.set(v); }
    }
  }

  setMember(key, prop, v) { const m = this.members[key]; if (m) m[prop] = v; }
  getMember(key) { return this.members[key]; }

  // Restaura objetos absorvidos, remove revestimentos e a gosma.
  reset() {
    for (const [o, a] of this.eat) { o.position.copy(a.pos); o.scale.copy(a.scale); o.visible = a.vis; delete o.userData._slDone; delete o.userData._slA; }
    this.eat.clear();
    for (const c of this.coats.values()) this._dropCoat(c);
    this.coats.clear();
    const blob = this.blob; this.blob = null;
    if (blob) {
      for (const o of this.parts) { this.scene.remove(o); o.geometry.dispose(); }
      if (this.unregister) this.unregister(blob); else this.scene.remove(blob);
      blob.geometry.dispose(); this.mat.dispose(); this.bubMat.dispose();
      if (this.globMat) { this.globMat.dispose(); this.globMat = null; }
    } this.drops = []; this.puddles = []; this.pIdx = 0;
    this.mass = 1; this.lift = 0; this.goal = null; this.vel.set(0, 0, 0);
  }

  _dropCoat(c) {
    c.meshes.forEach((k) => k.parent?.remove(k)); c.mat.dispose();
    for (const L of c.layers || []) for (const im of [L.glob, L.thread, L.bulb]) { im.parent?.remove(im); im.dispose(); }
  }

  // Cria os glóbulos 3D (cúpulas grossas, fios pendurados e bulbos) como filhos da malha: acompanham o objeto.
  _makeGlobs(o, info, meshes, c) {
    if (!this.globMat) { this.globMat = gooBase(); this.globMat.opacity = 0.97; this.globMat.color.set(this.p.color); this.globMat.emissive.set(this.p.color); }
    const [gg, tg] = globGeos(), big = Math.max(info.size.x, info.size.y, info.size.z);
    const total = Math.min(110, Math.max(18, Math.round(10 + big * 14))), u = c.mat.userData.u;
    const rBase = Math.min(0.16, Math.max(0.03, big * 0.045));
    const layers = [];
    const areas = meshes.map((m) => { m.geometry.computeBoundingBox?.(); const s = m.geometry.boundingBox.getSize(_ps); return s.x * s.y + s.y * s.z + s.x * s.z + 1e-6; });
    const sum = areas.reduce((x, y) => x + y, 0);
    meshes.forEach((m, mi) => {
      if (m.isInstancedMesh) return;
      const n = Math.max(2, Math.round(total * areas[mi] / sum));
      const pts = sampleSurface(m.geometry, n); if (!pts.length) return;
      m.updateWorldMatrix(true, false);
      m.matrixWorld.decompose(_ps, _wq, _ws);
      const inv = 1 / Math.max(1e-4, (_ws.x + _ws.y + _ws.z) / 3), wInv = _wq.clone().invert();
      const down = new THREE.Vector3(0, -1, 0).applyQuaternion(wInv).normalize();
      const globs = pts.map((p) => {
        const wp = p.pos.clone().applyMatrix4(m.matrixWorld), wn = p.nrm.clone().transformDirection(m.matrixWorld);
        const d = Math.max(0, wp.distanceTo(u.uContact.value) / u.uReach.value + (Math.random() - 0.5) * 0.15);
        const big_ = Math.random() < 0.18, r = rBase * rnd(0.6, 1.3) * (big_ ? 1.9 : 1);
        const side = 1 - Math.abs(wn.y), hangs = wp.y > 0.12 && (wn.y < 0.5 ? Math.random() < 0.8 : Math.random() < 0.2);
        const q = new THREE.Quaternion().setFromUnitVectors(_Y, p.nrm);
        return { p: p.pos, n: p.nrm, q, d, r, h: r * rnd(0.45, 0.8), g: 0, ph: Math.random() * 6.28, side,
          tw: hangs ? { len: 0, max: Math.min(wp.y * 0.92, rnd(0.18, 0.6) * (0.5 + big * 0.35) + r * 2), T: rnd(3, 6), t: Math.random() * 3, st: 0, w: Math.random() * 2 } : null, wy: wp.y };
      }).sort((a, b) => a.d - b.d);
      const mk = (geo) => {
        const im = new THREE.InstancedMesh(geo, this.globMat, globs.length);
        im.frustumCulled = false; im.raycast = () => {}; im.castShadow = false;
        im.userData.isSlime = true; im.userData.isOutline = true;
        for (let k = 0; k < globs.length; k++) im.setMatrixAt(k, ZERO);
        m.add(im); return im;
      };
      layers.push({ m, globs, inv, down, glob: mk(gg), thread: mk(tg), bulb: mk(gg) });
    });
    return layers;
  }

  // Cresce e anima os glóbulos: cúpulas, fios que alongam e soltam gotas.
  _globs(c, dt) {
    const t = this.t, K = this.p.globSize, dr = 0.3 + this.p.drip * 2.2;
    for (const L of c.layers) {
      const { globs, inv, down } = L;
      for (let k = 0; k < globs.length; k++) {
        const g = globs[k];
        if (c.cover > g.d && g.g < 1) g.g = Math.min(1, g.g + dt * 0.9);
        if (g.g <= 0) continue;
        const e = 1 - Math.pow(1 - g.g, 3), wob = 1 + 0.04 * Math.sin(t * 2.4 + g.ph);
        const r = (g.r * K) * e * wob * inv, hh = (g.h * K) * e * inv;
        _ps.copy(g.p).addScaledVector(g.n, -hh * 0.25);
        L.glob.setMatrixAt(k, _m.compose(_ps, g.q, _sc.set(r, hh, r)));
        const w = g.tw;
        if (w && g.g > 0.8) { // fio pendurado
          w.t += dt * dr;
          if (w.st === 0) { // alonga, acelerando
            const f = Math.min(1, w.t / w.T); w.len = w.max * f * f * (0.4 + 0.6 * f) + (g.r * K) * 0.5 * f;
            if (f >= 1) { // solta uma gota
              w.st = 1; w.t = 0;
              _ps.copy(g.p).addScaledVector(down, w.len * inv).applyMatrix4(L.m.matrixWorld);
              if (this.drops.length < MAX_DROPS) { const dd = (g.r * K) * 0.55; this.drops.push({ x: _ps.x, y: _ps.y, z: _ps.z, vy: 0, r: dd, sy: dd }); }
            }
          } else { // recolhe e espera
            w.len = Math.max((g.r * K) * 0.5, w.len - dt * (0.6 + w.max)); if (w.t > 1.5) { w.st = 0; w.t = 0; w.T = rnd(3, 6); }
          }
          const tl = w.len * inv, tr = Math.max(0.012, (g.r * K) * 0.28 * (1 - 0.3 * Math.min(1, w.len / (w.max + 1e-4)))) * inv * e;
          _qa.setFromUnitVectors(_Y, down);
          _ps.copy(g.p).addScaledVector(g.n, hh * 0.1);
          L.thread.setMatrixAt(k, _m.compose(_ps, _qa, _sc.set(tr, tl, tr)));
          const br = tr * (1.5 + 0.8 * Math.min(1, w.len / (w.max + 1e-4))) * (w.st ? 0.7 : 1);
          _ps.addScaledVector(down, tl);
          L.bulb.setMatrixAt(k, _m.compose(_ps, _qb.identity(), _sc.set(br, br * 1.25, br)));
        }
      }
      L.glob.instanceMatrix.needsUpdate = true; L.thread.instanceMatrix.needsUpdate = true; L.bulb.instanceMatrix.needsUpdate = true;
    }
  }

  _info(o) {
    let i = o.userData._sl;
    if (i && (o.userData._slA || this.t - i.t < 0.3)) return i;
    if (!i) i = o.userData._sl = { c: new THREE.Vector3(), size: new THREE.Vector3(), min: new THREE.Vector3(), r: 1, t: 0 };
    _box.makeEmpty(); o.updateWorldMatrix(true, true);
    o.traverse((m) => {
      if (!m.isMesh || m.userData.isSlime || m.userData.isOutline) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      _bx2.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld); _box.union(_bx2);
    });
    if (_box.isEmpty()) _box.setFromObject(o);
    _box.getCenter(i.c); _box.getSize(i.size); i.min.copy(_box.min);
    i.r = Math.max(i.size.x, i.size.z) / 2; i.t = this.t;
    return i;
  }

  _candidates() {
    return this.getObjects().filter((o) => o.visible && !o.userData.isEditorLight && !o.userData.isSlime && !o.userData._slDone);
  }

  update(dt) {
    if (!this.blob || !this.p.active) return;
    dt = Math.min(dt, 0.05); this.t += dt; GOO_T.value = this.t;
    this._steer(dt);
    this._lodAcc += dt;
    const step = this.culled ? 8 : this.lodLevel === 2 ? 4 : this.lodLevel === 1 ? 2 : 1; // malha densa: atualizar menos longe
    if (++this._lodN % step === 0) { this._shape(this._lodAcc); this._lodAcc = 0; }
    this._trail(dt); this._objects(dt); this._drips(dt); this._fx(dt);
  }

  _steer(dt) {
    const b = this.blob.position, p = this.p;
    if (p.mode === 'manual') { // o usuário move com o gizmo; a velocidade só alimenta o esticar
      const k = 1 - Math.exp(-dt * 8), vx = (b.x - this.last.x) / Math.max(dt, 1e-3), vz = (b.z - this.last.z) / Math.max(dt, 1e-3);
      this.vel.set(this.vel.x + (vx - this.vel.x) * k, 0, this.vel.z + (vz - this.vel.z) * k);
      this.last.copy(b); return;
    }
    let tgt = null;
    if (p.absorb) {
      let best = 1e9;
      for (const o of this._candidates()) { const i = this._info(o), d = Math.hypot(i.c.x - b.x, i.c.z - b.z); if (d < best) { best = d; tgt = i.c; } }
    }
    if (!tgt) {
      if (!this.goal || Math.hypot(this.goal.x - b.x, this.goal.z - b.z) < 0.6) this.goal = new THREE.Vector3(rnd(-8, 8), 0, rnd(-8, 8));
      tgt = this.goal;
    }
    const dir = _p.set(tgt.x - b.x, 0, tgt.z - b.z), dist = dir.length();
    if (dist > 1e-3) dir.divideScalar(dist);
    const max = p.speed * 2.2 * (1.2 - 0.5 * p.spread);
    this.vel.lerp(dir.multiplyScalar(dist > 0.15 ? max : 0), 1 - Math.exp(-dt * 2.5));
    b.addScaledVector(this.vel, dt); this.last.copy(b);
  }

  // Membros: o próprio corpo da gosma é esticado até formar cabeça, braços e pernas.
  // Cada membro puxa a "calota" de vértices em volta de uma direção do corpo e a transforma num tubo ao longo de uma curva.
  _limbSetup(w, Ht, sp, sc, blobby, dt) {
    const t = this.t, out = [];
    if (!this.p.body) return out;
    const vl = Math.hypot(this.vel.x, this.vel.z), sn = Math.min(1, vl / 2.2);
    if (vl > 0.15) { // vira para onde anda (no espaço local do corpo)
      _p.set(this.vel.x, 0, this.vel.z).applyQuaternion(_qinv.copy(this.blob.quaternion).invert());
      const d0 = Math.atan2(_p.x, _p.z) - this.yaw; this.yaw += Math.atan2(Math.sin(d0), Math.cos(d0)) * Math.min(1, dt * 4);
    }
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = fz, rz = -fx;
    const surf = (a) => {
      const f = blobby ? (a.y > 0 ? a.y * Ht : a.y * 0.05 * Ht) : (a.y + 1) * Ht / 2;
      const k = blobby && a.y <= 0 ? 1 + 0.15 * sp : 1;
      return new THREE.Vector3(a.x * w * k, f, a.z * w * k);
    };
    const gy = -this.blob.position.y / Math.max(sc, 1e-4) + 0.01; // chão no espaço local
    for (const key of MEMBERS) {
      const m = this.members[key]; if (!m.on) continue;
      const side = key.endsWith('L') ? -1 : 1, isHead = key === 'head', isArm = key.startsWith('arm');
      const L = w * 1.1 * m.len, rT = w * (isHead ? 0.4 : 0.2) * m.thick;
      const ph = isHead ? 0 : (isArm ? (side > 0 ? 0 : Math.PI) + Math.PI : (side > 0 ? 0 : Math.PI));
      const sw = Math.sin(t * (2 + 3 * sn) + ph) * m.sway * (0.25 + 0.75 * sn);
      const e = isHead ? Math.PI / 2 : isArm ? 0.5 : -0.3;
      const a = isHead ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(rx * side * Math.cos(e), Math.sin(e), rz * side * Math.cos(e));
      const A = surf(a), T = new THREE.Vector3(), C = new THREE.Vector3();
      const theta = THREE.MathUtils.clamp(Math.asin(Math.min(0.95, 1.7 * rT / w)), 0.24, 0.55);
      if (isHead) {
        const lean = 0.3 + sw;
        T.set(A.x + fx * L * 0.3 * lean + rx * sw * L * 0.15, Ht + L * 0.85, A.z + fz * L * 0.3 * lean + rz * sw * L * 0.15);
        C.set(A.x, A.y + L * 0.45, A.z);
      } else if (isArm) {
        T.set(A.x + rx * side * L * 0.8 + fx * L * sw, Math.max(A.y - L * (0.25 - 0.15 * m.sway * Math.sin(t * 1.3 + ph)), gy + rT * 1.5 + Ht * 0.25), A.z + rz * side * L * 0.8 + fz * L * sw);
        C.set(A.x + rx * side * L * 0.6, A.y + L * 0.05, A.z + rz * side * L * 0.6);
      } else {
        const lift = Math.max(0, Math.cos(t * (2 + 3 * sn) + ph)) * sn * m.sway * L * 0.3;
        T.set(A.x + rx * side * L * 0.55 + fx * L * sw * 0.9, gy + rT * 0.9 + lift, A.z + rz * side * L * 0.55 + fz * L * sw * 0.9);
        C.set(A.x + rx * side * L * 0.3, Math.max(A.y, gy + rT), A.z + rz * side * L * 0.3);
      }
      T.y = Math.max(T.y, gy + (isHead ? 0 : rT * 0.5)); C.y = Math.max(C.y, gy);
      const ref = Math.abs(a.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      const u0 = ref.clone().addScaledVector(a, -ref.dot(a)).normalize(), v0 = new THREE.Vector3().crossVectors(a, u0);
      out.push({ a, u0, v0, A, C, T, theta, cosT: Math.cos(theta), rBase: w * Math.sin(theta) * 0.9, rT, bulge: isHead ? 0.15 : 0.3, gy, m, tip: T.clone() });
    }
    return out;
  }

  // Aplica os membros a um vértice (já na posição do corpo): devolve a nova posição em `o` (array [x,y,z]).
  _limbApply(lm, nx, ny, nz, o) {
    for (const L of lm) {
      const d = nx * L.a.x + ny * L.a.y + nz * L.a.z;
      if (d <= L.cosT) continue;
      const phi = Math.acos(Math.min(1, d)), th = L.theta;
      const k = phi < th * 0.7 ? 1 : 1 - THREE.MathUtils.smoothstep(phi, th * 0.7, th);
      if (k <= 0) continue;
      const s = 1 - phi / th, us = 1 - s;
      const px = nx - d * L.a.x, py = ny - d * L.a.y, pz = nz - d * L.a.z;
      let cu = px * L.u0.x + py * L.u0.y + pz * L.u0.z, cv = px * L.v0.x + py * L.v0.y + pz * L.v0.z;
      const cl = Math.hypot(cu, cv) || 1; cu /= cl; cv /= cl;
      const { A, C, T } = L;
      const bx = us * us * A.x + 2 * us * s * C.x + s * s * T.x, by = us * us * A.y + 2 * us * s * C.y + s * s * T.y, bz = us * us * A.z + 2 * us * s * C.z + s * s * T.z;
      let tx = 2 * us * (C.x - A.x) + 2 * s * (T.x - C.x), ty = 2 * us * (C.y - A.y) + 2 * s * (T.y - C.y), tz = 2 * us * (C.z - A.z) + 2 * s * (T.z - C.z);
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      const dd = L.u0.x * tx + L.u0.y * ty + L.u0.z * tz;
      let ux = L.u0.x - tx * dd, uy = L.u0.y - ty * dd, uz = L.u0.z - tz * dd; const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
      const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
      const sm = THREE.MathUtils.smoothstep(s, 0, 0.4);
      let r = L.rBase + (L.rT - L.rBase) * sm;
      if (s > 0.7) r *= 1 + L.bulge * Math.sin(Math.PI * Math.min(1, (s - 0.7) / 0.25));
      if (s > 0.93) { const q = (s - 0.93) / 0.07; r *= Math.sqrt(Math.max(0, 1 - q * q)); } // ponta arredondada
      let x = bx + r * (cu * ux + cv * vx), y = by + r * (cu * uy + cv * vy), z = bz + r * (cu * uz + cv * vz);
      if (y < L.gy) y = L.gy;
      o[0] += (x - o[0]) * k; o[1] += (y - o[1]) * k; o[2] += (z - o[2]) * k;
    }
  }

  // Direções do formato: a esfera unitária é deformada para cubo, cilindro ou cone.
  _dirs() {
    const f = this.p.format, b = this.base, d = this.dirs || (this.dirs = new Float32Array(b.length));
    for (let i = 0; i < b.length; i += 3) {
      let x = b[i], y = b[i + 1], z = b[i + 2];
      if (f === 'cube') { const k = Math.pow(x ** 8 + y ** 8 + z ** 8, 1 / 8) || 1; x /= k; y /= k; z /= k; }
      else if (f === 'cylinder') { const k = Math.pow(Math.hypot(x, z) ** 8 + y ** 8, 1 / 8) || 1; x /= k; y /= k; z /= k; }
      else if (f === 'cone') { const sc = Math.max(0.04, 1 - 0.92 * Math.pow((y + 1) / 2, 1.1)); x *= sc; z *= sc; }
      d[i] = x; d[i + 1] = y; d[i + 2] = z;
    }
    this.nd = b; // direções esféricas originais: definem quais vértices pertencem a cada membro
  }

  _shape(dt) {
    const sp = this.p.spread, t = this.t, f = this.p.format, blobby = f === 'blob';
    const R = Math.min(3.6, Math.cbrt(this.mass) * 0.9), sc = this.blob.scale.x;
    this.lift += ((this.eat.size && [...this.eat.values()].some((a) => a.p < 1) ? 0.3 : 0) - this.lift) * Math.min(1, dt * 3);
    const h = blobby ? R * (1.1 - 0.7 * sp) * (1 + this.lift) : R * (1 - 0.35 * sp) * (f === 'cone' ? 1.6 : 1) * (1 + this.lift);
    const w = blobby ? R * (1 + 0.9 * sp) : R * (1 + 0.5 * sp);
    this.fp = w * sc; this.h = (blobby ? h : 2 * h) * sc;
    const vl = Math.hypot(this.vel.x, this.vel.z), sn = Math.min(1, vl / 2.2);
    const dx = this.vel.x / (vl || 1), dz = this.vel.z / (vl || 1), k = 0.35 * sn;
    const g = this.blob.geometry, arr = g.attributes.position.array, bs = this.dirs, nd = this.nd, o = this._o || (this._o = [0, 0, 0]);
    const lm = this._lastLm = this._limbSetup(w, blobby ? h : 2 * h, sp, sc, blobby, dt);
    for (let i = 0; i < arr.length; i += 3) {
      const x = bs[i], y = bs[i + 1], z = bs[i + 2];
      const wob = 1 + 0.07 * Math.sin(t * 2.1 + x * 3 + z * 2) + 0.05 * Math.sin(t * 3.3 + y * 4 + x * 2);
      let px = x * w * wob, pz = z * w * wob, py;
      if (blobby) {
        py = y > 0 ? y * h * wob : y * 0.05 * h;
        if (y <= 0) { px *= 1 + 0.15 * sp; pz *= 1 + 0.15 * sp; }
      } else py = (y + 1) * h * wob;
      const al = px * dx + pz * dz;
      o[0] = px + dx * al * k; o[1] = py; o[2] = pz + dz * al * k;
      if (lm.length) this._limbApply(lm, nd[i], nd[i + 1], nd[i + 2], o);
      arr[i] = o[0]; arr[i + 1] = o[1]; arr[i + 2] = o[2];
    }
    g.attributes.position.needsUpdate = true;
    g.computeVertexNormals(); g.computeBoundingSphere(); // a esfera de colisão acompanha a forma (seleção por toque)
  }

  _objects(dt) {
    const b = this.blob.position, p = this.p;
    const live = new Set(this.getObjects());
    for (const [o, c] of this.coats) if (!live.has(o)) { this._dropCoat(c); this.coats.delete(o); }
    for (const o of this._candidates()) {
      const i = this._info(o), d = Math.hypot(i.c.x - b.x, i.c.z - b.z);
      if (p.trail && d < this.fp * 0.95 + i.r * 0.8) this._coat(o, i, dt);
      if (p.absorb && d < this.fp * 0.6) this._absorb(o, i, dt);
    }
  }

  _coat(o, i, dt) {
    let c = this.coats.get(o);
    if (!c) {
      c = { cover: 0, meshes: [], mat: coatMaterial(this.p.color) };
      c.mat.userData.u.uContact.value.set(this.blob.position.x, 0, this.blob.position.z);
      const u = c.mat.userData.u, big = Math.max(i.size.x, i.size.y, i.size.z);
      u.uReach.value = big * 1.4 + 0.5; u.uThick.value = Math.min(0.12, Math.max(0.03, big * 0.035));
      u.uTop.value = i.min.y + i.size.y; u.uSpan.value = Math.max(0.1, i.size.y);
      const list = [];
      o.traverse((m) => { if (m.isMesh && !m.userData.isOutline && !m.userData.isSlime) list.push(m); });
      for (const m of list) {
        try {
          const k = m.isSkinnedMesh ? new THREE.SkinnedMesh(m.geometry, c.mat) : new THREE.Mesh(m.geometry, c.mat);
          if (m.isSkinnedMesh) k.bind(m.skeleton, m.bindMatrix);
          k.frustumCulled = false; k.raycast = () => {};
          k.userData.isSlime = true; k.userData.isOutline = true;
          m.add(k); c.meshes.push(k);
        } catch (e) { /* malha sem suporte: ignora */ }
      }
      c.layers = this._makeGlobs(o, i, list, c);
      this.coats.set(o, c);
    }
    c.cover = Math.min(1.15, c.cover + dt * (0.12 + 0.4 * this.p.spread));
    c.mat.userData.u.uCover.value = c.cover;
    this._globs(c, dt);
    if (c.cover > 0.3 && i.min.y < 0.4) { // a gosma escorre e empoça no pé do objeto
      c.pt = (c.pt || 0) + dt;
      if (c.pt > 0.45) {
        c.pt = 0; const a = Math.random() * 6.283, d = i.r * rnd(0.7, 1.15);
        this._puddle(i.c.x + Math.cos(a) * d, i.c.z + Math.sin(a) * d, rnd(0.15, 0.35) * (0.7 + this.p.spread) * (0.5 + c.cover * 0.5));
      }
    }
  }

  _puddle(x, z, rMax) {
    const pd = { x, z, r: rMax * 0.4, rMax, hk: rnd(0.1, 0.18) };
    if (this.puddles.length < MAX_PUDDLES) this.puddles.push(pd); else { this.puddles[this.pIdx] = pd; this.pIdx = (this.pIdx + 1) % MAX_PUDDLES; }
  }

  // Rastro no chão: enquanto anda, deixa uma trilha de gosma com volume.
  _trail(dt) {
    const b = this.blob.position, sp = Math.hypot(this.vel.x, this.vel.z);
    if (!this.p.trail || b.y > 0.3 || sp < 0.12) return;
    this.trailD = (this.trailD || 0) + sp * dt;
    if (this.trailD < this.fp * 0.3) return;
    this.trailD = 0;
    const k = this.fp * 0.35 / sp, j = this.fp * 0.1;
    this._puddle(b.x - this.vel.x * k + rnd(-j, j), b.z - this.vel.z * k + rnd(-j, j), this.fp * rnd(0.5, 0.75) * (this.p.format === 'blob' ? 1 : 0.75));
  }

  _absorb(o, i, dt) {
    let a = this.eat.get(o);
    if (!a) {
      a = { p: 0, pos: o.position.clone(), scale: o.scale.clone(), vis: o.visible, gain: Math.min(1.5, i.size.x * i.size.y * i.size.z * 0.08) };
      this.eat.set(o, a); o.userData._slA = a;
      this._info(o);
    }
    const dp = Math.min(1 - a.p, dt * 0.22 * (0.5 + this.p.speed));
    a.p += dp; this.mass = Math.min(20, this.mass + a.gain * dp);
    const e = a.p * a.p * (3 - 2 * a.p), b = this.blob.position;
    o.position.set(a.pos.x + (b.x - a.pos.x) * e, a.pos.y - e * i.size.y * 0.9, a.pos.z + (b.z - a.pos.z) * e);
    o.scale.copy(a.scale).multiplyScalar(1 - 0.9 * e);
    if (a.p >= 1) { o.visible = false; o.userData._slDone = true; }
  }

  _spawnDrop() {
    if (this.drops.length >= MAX_DROPS) return;
    const b = this.blob.position, r = rnd(0.04, 0.09) * (0.6 + this.fp * 0.4);
    const coated = [...this.coats.entries()].filter(([, c]) => c.cover > 0.4);
    if (coated.length && Math.random() < 0.5) {
      const i = this._info(coated[Math.floor(Math.random() * coated.length)][0]);
      const y0 = i.min.y + 0.05 + Math.random() * i.size.y * 0.25;
      this.drops.push({ x: i.min.x + Math.random() * i.size.x, y: y0, z: i.min.z + Math.random() * i.size.z, vy: 0, r, sy: r, hang: { t: 0, T: rnd(0.5, 1.4), y0 } });
    } else {
      const a = Math.random() * 6.283, d = this.fp * rnd(0.6, 0.95) * (this.p.format === 'blob' ? 1 : 0.8);
      this.drops.push({ x: b.x + Math.cos(a) * d, y: b.y + rnd(0.15, Math.max(0.2, this.h * 0.6)), z: b.z + Math.sin(a) * d, vy: 0, r, sy: r });
    }
  }

  _limbDrips(dt) {
    if (!this.p.body || !this._lastLm) return;
    for (const L of this._lastLm) {
      const m = L.m; m.acc += m.drip * 2.5 * dt;
      if (m.acc < 1) continue;
      m.acc = 0;
      _p.copy(L.tip).multiplyScalar(this.blob.scale.x).applyQuaternion(this.blob.quaternion).add(this.blob.position);
      if (_p.y > 0.25 && this.drops.length < MAX_DROPS) { const dd = L.rT * this.blob.scale.x * 0.3; this.drops.push({ x: _p.x, y: _p.y - dd, z: _p.z, vy: 0, r: dd, sy: dd }); }
    }
  }

  _drips(dt) {
    this._limbDrips(dt);
    this.acc += this.p.drip * 7 * dt;
    while (this.acc >= 1) { this.acc -= 1; this._spawnDrop(); }
    for (let n = this.drops.length - 1; n >= 0; n--) {
      const d = this.drops[n];
      if (d.hang) { // gota pendurada: alonga presa ao objeto até se soltar
        const k = (d.hang.t += dt) / d.hang.T;
        d.sy = d.r * (1 + 4.5 * k); d.y = d.hang.y0 - (d.sy - d.r);
        if (k >= 1) d.hang = null;
        continue;
      }
      d.vy -= 9.8 * dt; d.y += d.vy * dt;
      if (d.y <= d.r * 0.6) {
        this.drops.splice(n, 1);
        this._puddle(d.x, d.z, rnd(0.12, 0.3) * (0.6 + this.p.spread));
      }
    }
  }

  _fx(dt) {
    this.drops.forEach((d, i) => {
      _p.set(d.x, d.y, d.z); const sy = d.hang ? d.sy : d.r * (1 + Math.min(2, Math.abs(d.vy) * 0.15));
      this.drop.setMatrixAt(i, _m.compose(_p, _q, _s.set(d.r, sy, d.r)));
    });
    this.drop.count = this.drops.length; this.drop.instanceMatrix.needsUpdate = true;
    this.puddles.forEach((d, i) => {
      d.r += (d.rMax - d.r) * Math.min(1, dt * 4);
      this.pud.setMatrixAt(i, _m.compose(_p.set(d.x, 0.004, d.z), _q, _s.set(d.r, d.r * d.hk, d.r)));
    });
    this.pud.count = this.puddles.length; this.pud.instanceMatrix.needsUpdate = true;
    // bolhas subindo por dentro da gosma (puladas fora de vista ou longe)
    if (this.culled || this.lodLevel >= 2) return;
    const b = this.blob.position;
    this.bubs.forEach((u, i) => {
      u.ph = (u.ph + u.v * dt) % 1;
      const k = Math.sin(Math.PI * u.ph), rr = u.r * k * (0.6 + this.fp * 0.4), a = u.a + this.t * 0.3;
      _p.set(b.x + Math.cos(a) * u.rad * this.fp, b.y + 0.1 + u.ph * this.h * 0.75, b.z + Math.sin(a) * u.rad * this.fp);
      this.bub.setMatrixAt(i, _m.compose(_p, _q, _s.set(rr, rr, rr)));
    });
    this.bub.instanceMatrix.needsUpdate = true;
  }
}
