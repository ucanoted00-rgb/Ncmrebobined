// slime.js — simulação de gosma: movimentação, espalhação, pingos, revestimento de objetos e absorção
import * as THREE from 'three';

const rnd = (a, b) => a + Math.random() * (b - a);
const _box = new THREE.Box3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion();
const _p = new THREE.Vector3(), _s = new THREE.Vector3();
const MAX_DROPS = 64, MAX_PUDDLES = 120;

// Casca de gosma colada na malha do objeto: cresce a partir do ponto de contato (uCover) com borda irregular.
function coatMaterial(color) {
  const m = new THREE.MeshPhysicalMaterial({
    color, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.9,
    emissive: color, emissiveIntensity: 0.12, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  });
  const u = { uContact: { value: new THREE.Vector3() }, uCover: { value: 0 }, uReach: { value: 1 }, uThick: { value: 0.014 } };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSW;\nuniform float uThick;')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\ntransformed += normalize(objectNormal) * uThick;\nvSW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSW;\nuniform vec3 uContact;\nuniform float uCover, uReach;')
      .replace('void main() {', `void main() {
        float sn = 0.5 + 0.25 * sin(vSW.x * 7.0 + sin(vSW.z * 5.0)) + 0.25 * sin(vSW.y * 9.0 + vSW.x * 4.0);
        if (distance(vSW, uContact) / uReach > uCover + (sn - 0.5) * 0.4) discard;`);
  };
  return m;
}

export class SlimeSystem {
  constructor({ scene, getObjects }) {
    this.scene = scene; this.getObjects = getObjects;
    this.p = { color: '#6bd44a', speed: 0.5, spread: 0.5, drip: 0.4, trail: true, absorb: false, active: true };
    this.blob = null; this.coats = new Map(); this.eat = new Map();
    this.drops = []; this.puddles = []; this.pIdx = 0; this.acc = 0; this.t = 0;
    this.mass = 1; this.lift = 0; this.fp = 1; this.h = 1; this.goal = null;
    this.vel = new THREE.Vector3();
  }

  get exists() { return !!this.blob; }

  ensure() {
    if (this.blob) return;
    const c = this.p.color;
    this.mat = new THREE.MeshPhysicalMaterial({
      color: c, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.9,
      emissive: c, emissiveIntensity: 0.12, envMapIntensity: 1.2
    });
    this.matFlat = this.mat.clone();
    Object.assign(this.matFlat, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false });
    const geo = new THREE.SphereGeometry(1, 36, 22);
    this.base = geo.attributes.position.array.slice();
    this.blob = new THREE.Mesh(geo, this.mat);
    this.blob.position.set(-4, 0, 2);
    this.drop = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), this.mat, MAX_DROPS);
    this.pud = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), this.matFlat, MAX_PUDDLES);
    this.parts = [this.blob, this.drop, this.pud];
    for (const o of this.parts) {
      o.frustumCulled = false; o.raycast = () => {};
      o.userData.isSlime = true; o.userData.isOutline = true; // fora da seleção por clique
      o.castShadow = false; this.scene.add(o);
    }
    this.drop.count = 0; this.pud.count = 0;
    this._shape(0);
  }

  set(k, v) {
    this.p[k] = v;
    if (k === 'color') {
      const all = [this.mat, this.matFlat, ...[...this.coats.values()].map((c) => c.mat)];
      for (const m of all) if (m) { m.color.set(v); m.emissive.set(v); }
    }
  }

  // Restaura objetos absorvidos, remove revestimentos e a gosma.
  reset() {
    for (const [o, a] of this.eat) { o.position.copy(a.pos); o.scale.copy(a.scale); o.visible = a.vis; delete o.userData._slDone; delete o.userData._slA; }
    this.eat.clear();
    for (const c of this.coats.values()) this._dropCoat(c);
    this.coats.clear();
    if (this.blob) {
      for (const o of this.parts) { this.scene.remove(o); o.geometry.dispose(); }
      this.mat.dispose(); this.matFlat.dispose();
    }
    this.blob = null; this.drops = []; this.puddles = []; this.pIdx = 0;
    this.mass = 1; this.lift = 0; this.goal = null; this.vel.set(0, 0, 0);
  }

  _dropCoat(c) { c.meshes.forEach((k) => k.parent?.remove(k)); c.mat.dispose(); }

  _info(o) {
    let i = o.userData._sl;
    if (i && (o.userData._slA || this.t - i.t < 0.3)) return i;
    if (!i) i = o.userData._sl = { c: new THREE.Vector3(), size: new THREE.Vector3(), min: new THREE.Vector3(), r: 1, t: 0 };
    _box.setFromObject(o); _box.getCenter(i.c); _box.getSize(i.size); i.min.copy(_box.min);
    i.r = Math.max(i.size.x, i.size.z) / 2; i.t = this.t;
    return i;
  }

  _candidates() {
    return this.getObjects().filter((o) => o.visible && !o.userData.isEditorLight && !o.userData.isSlime && !o.userData._slDone);
  }

  update(dt) {
    if (!this.blob || !this.p.active) return;
    dt = Math.min(dt, 0.05); this.t += dt;
    this._steer(dt); this._shape(dt); this._objects(dt); this._drips(dt); this._fx(dt);
  }

  _steer(dt) {
    const b = this.blob.position, p = this.p;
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
    b.addScaledVector(this.vel, dt); b.y = 0;
  }

  _shape(dt) {
    const sp = this.p.spread, t = this.t;
    const R = Math.min(3.6, Math.cbrt(this.mass) * 0.9);
    this.lift += ((this.eat.size && [...this.eat.values()].some((a) => a.p < 1) ? 0.3 : 0) - this.lift) * Math.min(1, dt * 3);
    const h = R * (1.1 - 0.7 * sp) * (1 + this.lift), w = R * (1 + 0.9 * sp);
    this.fp = w; this.h = h;
    const sn = Math.min(1, this.vel.length() / 2.2), vl = this.vel.length() || 1;
    const dx = this.vel.x / vl, dz = this.vel.z / vl, k = 0.35 * sn;
    const arr = this.blob.geometry.attributes.position.array, bs = this.base;
    for (let i = 0; i < arr.length; i += 3) {
      const x = bs[i], y = bs[i + 1], z = bs[i + 2];
      const wob = 1 + 0.07 * Math.sin(t * 2.1 + x * 3 + z * 2) + 0.05 * Math.sin(t * 3.3 + y * 4 + x * 2);
      let px = x * w * wob, pz = z * w * wob;
      const py = y > 0 ? y * h * wob : y * 0.05 * h;
      if (y <= 0) { px *= 1 + 0.15 * sp; pz *= 1 + 0.15 * sp; }
      const al = px * dx + pz * dz;
      arr[i] = px + dx * al * k; arr[i + 1] = py; arr[i + 2] = pz + dz * al * k;
    }
    this.blob.geometry.attributes.position.needsUpdate = true;
    this.blob.geometry.computeVertexNormals();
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
      c.mat.userData.u.uReach.value = Math.max(i.size.x, i.size.y, i.size.z) * 1.4 + 0.5;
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
      this.coats.set(o, c);
    }
    c.cover = Math.min(1.15, c.cover + dt * (0.12 + 0.4 * this.p.spread));
    c.mat.userData.u.uCover.value = c.cover;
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
      this.drops.push({ x: i.min.x + Math.random() * i.size.x, y: i.min.y + 0.05 + Math.random() * i.size.y * 0.25, z: i.min.z + Math.random() * i.size.z, vy: 0, r });
    } else {
      const a = Math.random() * 6.283, d = this.fp * rnd(0.6, 0.95);
      this.drops.push({ x: b.x + Math.cos(a) * d, y: rnd(0.15, Math.max(0.2, this.h * 0.6)), z: b.z + Math.sin(a) * d, vy: 0, r });
    }
  }

  _drips(dt) {
    this.acc += this.p.drip * 7 * dt;
    while (this.acc >= 1) { this.acc -= 1; this._spawnDrop(); }
    for (let n = this.drops.length - 1; n >= 0; n--) {
      const d = this.drops[n];
      d.vy -= 9.8 * dt; d.y += d.vy * dt;
      if (d.y <= d.r * 0.6) {
        this.drops.splice(n, 1);
        const pd = { x: d.x, z: d.z, r: 0.02, rMax: rnd(0.12, 0.3) * (0.6 + this.p.spread) };
        if (this.puddles.length < MAX_PUDDLES) this.puddles.push(pd); else { this.puddles[this.pIdx] = pd; this.pIdx = (this.pIdx + 1) % MAX_PUDDLES; }
      }
    }
  }

  _fx(dt) {
    this.drops.forEach((d, i) => {
      _p.set(d.x, d.y, d.z); const st = 1 + Math.min(2, Math.abs(d.vy) * 0.15);
      this.drop.setMatrixAt(i, _m.compose(_p, _q, _s.set(d.r, d.r * st, d.r)));
    });
    this.drop.count = this.drops.length; this.drop.instanceMatrix.needsUpdate = true;
    this.puddles.forEach((d, i) => {
      d.r += (d.rMax - d.r) * Math.min(1, dt * 4);
      this.pud.setMatrixAt(i, _m.compose(_p.set(d.x, 0.02, d.z), _q, _s.set(d.r, 1, d.r)));
    });
    this.pud.count = this.puddles.length; this.pud.instanceMatrix.needsUpdate = true;
  }
}
