// ice.js — gelo pintado com o dedo/mouse: cristais, espinhos, placas e blocos instanciados, que crescem quando se passa de novo no mesmo lugar.
import * as THREE from 'three';

const rnd = (a, b) => a + Math.random() * (b - a);
const CAP = 3500, CAP_OBJ = 1500; // instâncias por tipo (chão / por objeto)
export const ICE_TYPES = ['crystal', 'spike', 'slab', 'block'];
// Dimensões base por tipo (multiplicadas por "tamanho"/"altura"): raio [min,max] e altura [min,max].
const SPEC = {
  crystal: { r: [0.07, 0.15], h: [0.3, 0.9] },
  spike: { r: [0.05, 0.1], h: [0.5, 1.3] },
  slab: { r: [0.22, 0.42], h: [0.035, 0.08] },
  block: { r: [0.11, 0.22], h: [0.12, 0.3] }
};
const MIX = [['crystal', 0.4], ['spike', 0.3], ['block', 0.2], ['slab', 0.1]];

// Altura normalizada (0 na base, 1 na ponta) por vértice: a base fica fosca/branca e a ponta, transparente.
function withH(geo) {
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox, p = geo.attributes.position, h = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) h[i] = (p.getY(i) - min.y) / (max.y - min.y || 1);
  geo.setAttribute('aH', new THREE.BufferAttribute(h, 1));
  return geo;
}
const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

function makeGeometries() {
  const block = new THREE.IcosahedronGeometry(1, 0); // faces separadas: deforma pelos cantos para ficar irregular
  const off = new Map(), P = block.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const key = [P.getX(i), P.getY(i), P.getZ(i)].map((v) => v.toFixed(3)).join();
    if (!off.has(key)) off.set(key, [rnd(-0.22, 0.22), rnd(-0.18, 0.18), rnd(-0.22, 0.22)]);
    const o = off.get(key); P.setXYZ(i, P.getX(i) + o[0], P.getY(i) + o[1], P.getZ(i) + o[2]);
  }
  block.scale(0.9, 0.5, 0.9); block.translate(0, 0.5, 0);
  return {
    crystal: withH(lathe([[0, 0], [1, 0], [1, 0.62], [0, 1]], 6)),            // prisma hexagonal com ponta
    spike: withH(lathe([[0, 0], [1, 0], [0.6, 0.3], [0.28, 0.62], [0, 1]], 5)), // espinho afilado
    slab: withH(lathe([[0, 0], [1, 0], [1, 0.5], [0.86, 1], [0, 1]], 8)),        // placa de gelo
    block: withH(block)                                                           // bloco irregular
  };
}

function iceMaterial(color) {
  const m = new THREE.MeshPhysicalMaterial({
    color, roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, ior: 1.31,
    transparent: true, opacity: 0.82, depthWrite: false, flatShading: true,
    emissive: color, emissiveIntensity: 0.08, envMapIntensity: 1.6
  });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aH; varying float vH;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = aH;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vH;')
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb = mix(vec3(1.0), diffuseColor.rgb, 0.35 + 0.65 * smoothstep(0.0, 0.8, vH));`)
      .replace('#include <opaque_fragment>', `float fr = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 2.2);
outgoingLight += vec3(0.7, 0.92, 1.0) * fr * 0.55 + vec3(0.5, 0.8, 1.0) * 0.12 * (1.0 - vH);
diffuseColor.a = clamp(diffuseColor.a * (0.75 + 0.25 * vH) + fr * 0.45, 0.0, 1.0);
#include <opaque_fragment>`);
  };
  return m;
}

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3();
const _inv = new THREE.Matrix4(), _lp = new THREE.Vector3(), _ln = new THREE.Vector3(), _sp = new THREE.Vector3(), _d = new THREE.Vector3(), _ax = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();
const _qa = new THREE.Quaternion(), _qt = new THREE.Quaternion(), _qs = new THREE.Quaternion(), _qz = new THREE.Vector3(0, 0, 1);

export class IceSystem {
  constructor({ scene }) {
    this.scene = scene;
    this.p = { type: 'crystal', brush: 0.7, size: 1, height: 1, density: 1, grow: 0.6, opacity: 0.82, color: '#bfe8ff', base: true };
    this.built = false; this.layers = new Map(); // dono (objeto ou null = chão) -> camada
    this.active = new Set();
    this.down = false; this.last = null; this.holdT = 0; this.hold = null;
  }

  ensure() {
    if (this.built) return;
    this.built = true;
    this.mat = iceMaterial(this.p.color); this.mat.opacity = this.p.opacity;
    this.geos = makeGeometries();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 64), new THREE.MeshBasicMaterial({ color: '#9fdcff', transparent: true, opacity: 0.85, depthTest: false, side: THREE.DoubleSide }));
    ring.visible = false; ring.renderOrder = 999; ring.raycast = () => {}; ring.userData.isIce = true; ring.userData.isOutline = true;
    this.ring = ring; this.scene.add(ring);
  }

  // Camada de gelo de um dono. O gelo de um objeto é filho dele: acompanha quando ele é movido, girado ou escalado.
  _layer(owner) {
    let L = this.layers.get(owner || null);
    if (L) return L;
    const cap = owner ? CAP_OBJ : CAP;
    L = { owner: owner || null, cells: new Map(), items: {}, meshes: {}, bounds: new THREE.Box3(), reach: 0.3 };
    for (const t of ICE_TYPES) {
      const im = new THREE.InstancedMesh(this.geos[t], this.mat, cap);
      im.count = 0; im.frustumCulled = false; im.raycast = () => {}; im.renderOrder = 5;
      im.userData.isIce = true; im.userData.isOutline = true; // fora da seleção e da exportação
      im.setColorAt(0, _c.setRGB(1, 1, 1)); // cria o buffer de cores por instância
      (owner || this.scene).add(im);
      L.meshes[t] = im; L.items[t] = []; L.cap = cap;
    }
    this.layers.set(owner || null, L);
    return L;
  }

  _removeLayer(L, keepGround = true) {
    for (const t of ICE_TYPES) {
      for (const s of L.items[t]) this.active.delete(s);
      const im = L.meshes[t];
      if (L.owner || !keepGround) { im.parent?.remove(im); im.dispose?.(); } else { L.items[t].length = 0; im.count = 0; im.instanceMatrix.needsUpdate = true; }
    }
    L.cells.clear(); L.bounds.makeEmpty(); L.reach = 0.3;
    if (L.owner || !keepGround) this.layers.delete(L.owner);
  }

  set(k, v) {
    this.p[k] = v;
    if (!this.built) return;
    if (k === 'color') { this.mat.color.set(v); this.mat.emissive.set(v); }
    if (k === 'opacity') this.mat.opacity = v;
  }

  // Apaga todo o gelo, só o dos objetos, ou só o de um objeto.
  clear() { this.clearObjects(); const g = this.layers.get(null); if (g) this._removeLayer(g); this.last = null; this.down = false; this.ring && (this.ring.visible = false); }
  clearObjects() { for (const L of [...this.layers.values()]) if (L.owner) this._removeLayer(L); }
  clearObject(obj) { const L = this.layers.get(obj); if (L) this._removeLayer(L); }
  hasIce(obj) { return !!this.layers.get(obj)?.items.crystal && ICE_TYPES.some((t) => this.layers.get(obj).items[t].length); }

  get count() { let n = 0; for (const L of this.layers.values()) for (const t of ICE_TYPES) n += L.items[t].length; return n; }

  showCursor(p, n) {
    if (!this.built) return;
    this.ring.visible = true; this.ring.position.copy(p).addScaledVector(n, 0.02);
    this.ring.quaternion.setFromUnitVectors(_qz, n); this.ring.scale.setScalar(this.p.brush);
  }
  hideCursor() { if (this.ring) this.ring.visible = false; }

  begin(p, n, owner) { this.ensure(); this.down = true; this.last = null; this.holdT = 0; this.stroke(p, n, owner); }

  // Traço: carimba ao longo do segmento, para o gelo não ficar com falhas em movimentos rápidos.
  stroke(p, n, owner) {
    if (!this.down) return;
    const pt = p.clone(), nr = n.clone();
    if (this.last && this.last.owner === (owner || null)) {
      const dist = this.last.p.distanceTo(pt), steps = Math.max(1, Math.ceil(dist / (this.p.brush * 0.3)));
      for (let k = 1; k <= steps; k++) this.stamp(_sp.copy(this.last.p).lerp(pt, k / steps), nr, 0.5, owner);
    } else this.stamp(pt, nr, 1, owner);
    this.last = { p: pt, n: nr, owner: owner || null }; this.hold = this.last; this.holdT = 0;
  }
  end() { this.down = false; this.last = null; this.hold = null; }

  _pickType() {
    if (this.p.type !== 'mix') return this.p.type;
    let r = Math.random();
    for (const [t, w] of MIX) { if ((r -= w) <= 0) return t; }
    return 'crystal';
  }

  // Um carimbo (em coordenadas do mundo). Para um objeto, converte para o espaço local dele:
  // mais passadas = mais gelo e mais alto; as formações ficam presas ao objeto.
  stamp(posW, nW, amount, owner) {
    const P = this.p, L = this._layer(owner);
    let pos = posW, nrm = nW, k = 1;
    if (owner) {
      owner.updateWorldMatrix(true, false);
      pos = _lp.copy(posW); owner.worldToLocal(pos);
      _inv.copy(owner.matrixWorld).invert(); nrm = _ln.copy(nW).transformDirection(_inv);
      k = 1 / Math.max(1e-4, owner.matrixWorld.getMaxScaleOnAxis()); // o tamanho do gelo continua em unidades do mundo
    }
    const R = P.brush * k, cs = Math.max(0.12 * k, R * 0.45), r = Math.ceil(R / cs) + 1;
    _n.copy(nrm).normalize();
    const ix0 = Math.round(pos.x / cs), iy0 = Math.round(pos.y / cs), iz0 = Math.round(pos.z / cs);
    for (let ix = ix0 - r; ix <= ix0 + r; ix++) for (let iy = iy0 - r; iy <= iy0 + r; iy++) for (let iz = iz0 - r; iz <= iz0 + r; iz++) {
      _d.set(ix * cs - pos.x, iy * cs - pos.y, iz * cs - pos.z);
      const off = _d.dot(_n);
      if (Math.abs(off) > cs * 0.6) continue; // só células perto do plano da superfície
      _d.addScaledVector(_n, -off); // projeta o centro da célula no plano
      const dist = _d.length(); if (dist > R) continue;
      const w = 1 - dist / R, key = ix + ',' + iy + ',' + iz;
      let c = L.cells.get(key);
      if (!c) { c = { level: 0, shards: [] }; L.cells.set(key, c); }
      c.level += w * amount * 0.55;
      const want = Math.ceil(5 * P.density * (1 - Math.exp(-c.level * 0.9)));
      const cx = pos.x + _d.x, cy = pos.y + _d.y, cz = pos.z + _d.z;
      let guard = 0;
      while (c.shards.length < want && guard++ < 6) {
        const s = this._spawn(L, cx, cy, cz, _d, _n, w, cs, k, c.shards.length === 0 && P.base);
        if (!s) break;
        c.shards.push(s);
      }
      const g = Math.min(3.2, 1 + c.level * P.grow * 0.9); // passar de novo no lugar: cresce
      for (const s of c.shards) if (g > s.g) { s.g = g; s.tgt = g; this.active.add(s); }
    }
  }

  _spawn(L, cx, cy, cz, d, n, w, cs, k, sheet) {
    const type = sheet ? 'slab' : this._pickType(), items = L.items[type], idx = items.length;
    if (idx >= L.cap) return null;
    const sp = SPEC[type], P = this.p;
    const ang = rnd(0, 6.283), jr = rnd(0, cs * 0.5);
    // espalha pelo plano tangente
    _ax.set(1, 0, 0).addScaledVector(n, -n.x); if (_ax.lengthSq() < 1e-4) _ax.set(0, 0, 1).addScaledVector(n, -n.z);
    _ax.normalize(); const bt = _p.crossVectors(n, _ax);
    const px = cx + (_ax.x * Math.cos(ang) + bt.x * Math.sin(ang)) * jr, py = cy + (_ax.y * Math.cos(ang) + bt.y * Math.sin(ang)) * jr, pz = cz + (_ax.z * Math.cos(ang) + bt.z * Math.sin(ang)) * jr;
    const fall = 0.55 + 0.45 * w;
    const rad = rnd(sp.r[0], sp.r[1]) * P.size * fall * (sheet ? cs * 3.2 / k : 1) * k;
    const hgt = (sheet ? 0.03 : rnd(sp.h[0], sp.h[1]) * P.height * P.size * fall) * k;
    // inclinação: os cristais abrem para fora do centro do pincel
    const dl = d.length();
    _qa.setFromUnitVectors(_up, n);
    _qs.setFromAxisAngle(_up, rnd(0, 6.283));
    if (dl > 1e-4 && type !== 'slab') {
      _ax.crossVectors(n, d).normalize();
      _qt.setFromAxisAngle(_ax, rnd(0.0, 0.5) * (1 - w * 0.55) + (type === 'spike' ? 0.1 : 0));
    } else _qt.identity();
    const q = new THREE.Quaternion().copy(_qt).multiply(_qa).multiply(_qs);
    const s = { L, type, idx, pos: new THREE.Vector3(px - n.x * 0.015 * k, py - n.y * 0.015 * k, pz - n.z * 0.015 * k), q, rad, hgt, cur: 0, vel: 0, g: 1, tgt: 1, sheet };
    items.push(s); L.meshes[type].count = items.length;
    L.bounds.expandByPoint(s.pos); L.reach = Math.max(L.reach, (rad + hgt * 3.5) * 1.2); // alcance do cristal ao crescer
    const v = rnd(0.86, 1);
    L.meshes[type].setColorAt(idx, _c.setRGB(v, Math.min(1, v + 0.04), 1));
    L.meshes[type].instanceColor.needsUpdate = true;
    this._write(s);
    this.active.add(s);
    return s;
  }

  _write(s) {
    const k = Math.max(0, s.cur), im = s.L.meshes[s.type];
    const rk = s.sheet ? Math.min(k, 1.6) : Math.pow(k, 0.8), hk = s.sheet ? Math.min(k, 1.3) : Math.pow(k, 1.25); // altura cresce mais que a largura
    im.setMatrixAt(s.idx, _m.compose(s.pos, s.q, _s.set(s.rad * rk, s.hgt * hk, s.rad * rk)));
    im.instanceMatrix.needsUpdate = true;
  }

  update(dt) {
    if (!this.built) return;
    dt = Math.min(dt, 0.05);
    for (const [owner, L] of [...this.layers]) if (owner && !owner.parent) this._removeLayer(L); // objeto apagado: leva o gelo junto
    if (this.down && this.hold && (this.holdT += dt) > 0.14) { this.holdT = 0; this.stamp(this.hold.p, this.hold.n, 0.45, this.hold.owner); } // segurar no lugar também faz crescer
    for (const s of this.active) {
      s.vel += (s.tgt - s.cur) * 70 * dt; s.vel *= Math.exp(-9 * dt); s.cur += s.vel * dt; // mola com leve overshoot
      this._write(s);
      if (Math.abs(s.tgt - s.cur) < 0.003 && Math.abs(s.vel) < 0.02) { s.cur = s.tgt; this._write(s); this.active.delete(s); }
    }
  }
}
