// meshcloth.js — simulação de pano em malhas existentes do editor (com subdivisão).
//
// Ao aplicar o pano a um objeto, cada malha dele (exceto esqueléticas/instanciadas) ganha:
//  • uma cópia subdividida da geometria (cada nível divide cada triângulo em 4);
//  • partículas nos vértices (vértices de costura de UV na mesma posição viram uma só partícula);
//  • restrições de aresta e de flexão, pontos fixos (que acompanham o objeto quando ele é movido), vento, gravidade
//    e colisão com o chão e com os outros objetos (caixa ou esfera envolvente).
// A simulação roda no espaço do MUNDO e a geometria é escrita de volta no espaço local da malha, então mover/girar/escalar o
// objeto com o gizmo continua funcionando. "Remover pano" devolve a geometria e o material originais.
import * as THREE from 'three';
import { MeshCloth, FABRICS, GRAVITY, subdivideMesh, weldPositions, selectPins } from './cloth.js';

export const MAX_VERTS = 4500;
const ATTRS = ['position', 'normal', 'uv', 'uv1', 'color'];
// Realce de seleção/hover do pano. O contorno do editor é uma "casca" do mesmo mesh escalada a partir da origem do objeto,
// o que só funciona em malha rígida: com o pano deformado a casca fica deslocada e cobre o tecido. Aqui a casca é empurrada
// ao longo da normal (acompanha a deformação) e as bordas abertas (um plano não tem "lado de trás") ganham uma linha.
const OUTLINE_PUSH = 0.02;
const pushHook = (shader) => { shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n  transformed += normalize(normal) * ${OUTLINE_PUSH.toFixed(3)};`); };
const noHook = () => {};
const REBUILD_KEYS = new Set(['subdiv', 'pin', 'pinArea']);
export const PIN_MODES = ['none', 'top', 'side', 'corners', 'center'];

export function defaultClothParams() {
  return {
    subdiv: 4, fabric: 'cotton', weight: FABRICS.cotton.weight, stiffness: FABRICS.cotton.stiffness,
    pin: 'top', pinArea: 0.12, gravity: 1,
    windOn: false, wind: 4, dir: 0, gust: 0.35, turb: 0.4,
    collideGround: true, collideObjects: true,
    active: true, timeScale: 1
  };
}

const toFloat = (attr) => {
  if (attr.array instanceof Float32Array && !attr.isInterleavedBufferAttribute) return new Float32Array(attr.array);
  const out = new Float32Array(attr.count * attr.itemSize);
  for (let i = 0; i < attr.count; i++) {
    out[i * attr.itemSize] = attr.getX(i);
    if (attr.itemSize > 1) out[i * attr.itemSize + 1] = attr.getY(i);
    if (attr.itemSize > 2) out[i * attr.itemSize + 2] = attr.getZ(i);
    if (attr.itemSize > 3) out[i * attr.itemSize + 3] = attr.getW(i);
  }
  return out;
};

const eligibleMesh = (m) => m.isMesh && !m.isSkinnedMesh && !m.isInstancedMesh && !m.userData.isOutline && !m.userData.isIce && !m.userData.isSlime && m.geometry?.attributes?.position;
const eligibleRoot = (o) => !!o && !o.userData.isFlag && !o.userData.isEditorLight && !o.userData.isGlobalLight && !o.userData.isSlimeBody;
function meshesOf(root) { const out = []; root.traverse((n) => { if (eligibleMesh(n)) out.push(n); }); return out; }

export class ClothSystem {
  // getObjects(): objetos do editor (para as colisões). isCulled(root): pula a simulação fora da tela.
  // prepare(mesh): devolve a geometria completa (desfaz o LOD) antes de capturar a original.
  constructor({ getObjects, isCulled, prepare }) {
    Object.assign(this, { getObjects, isCulled, prepare });
    this.entries = new Map(); // objeto raiz -> { root, p, recs: [] }
    this.colTime = 1e9; this.boxes = []; this.spheres = [];
  }

  eligible(root) { return eligibleRoot(root) && meshesOf(root).length > 0; }
  has(root) { return this.entries.has(root); }
  params(root) { return this.entries.get(root)?.p || null; }
  get count() { return this.entries.size; }

  // Quantos vértices/triângulos o objeto teria com `level` subdivisões (respeitando o limite).
  estimate(root, level) {
    let vertices = 0, triangles = 0, meshes = 0, applied = level;
    for (const m of meshesOf(root)) {
      const g = m.userData.clothOriginal || m.geometry;
      let V = g.attributes.position.count, T = (g.index ? g.index.count : V) / 3;
      let E = 0;
      const seen = new Set(); const idx = g.index?.array;
      for (let t = 0; t < T; t++) for (let e = 0; e < 3; e++) {
        const a = idx ? idx[t * 3 + e] : t * 3 + e, b = idx ? idx[t * 3 + (e + 1) % 3] : t * 3 + (e + 1) % 3;
        seen.add(a < b ? a * V + b : b * V + a);
      }
      E = seen.size;
      let l = 0;
      for (; l < level; l++) { if (V + E > MAX_VERTS) break; V += E; E = 2 * E + 3 * T; T *= 4; }
      applied = Math.min(applied, l); vertices += V; triangles += T; meshes++;
    }
    return { vertices, triangles, meshes, level: applied };
  }

  info(root) {
    const e = this.entries.get(root); if (!e) return null;
    let vertices = 0, particles = 0, triangles = 0, pinned = 0, levels = Infinity;
    for (const r of e.recs) { vertices += r.vertices; particles += r.sim.n; triangles += r.sim.tris.length / 3; pinned += r.sim.pinned.length; levels = Math.min(levels, r.levels); }
    return { meshes: e.recs.length, vertices, particles, triangles, pinned, levels: levels === Infinity ? 0 : levels };
  }

  /* ---------- aplicar / remover ---------- */
  apply(root, params = {}) {
    if (!eligibleRoot(root)) return 0;
    if (this.entries.has(root)) this.restore(root);
    const p = { ...defaultClothParams(), ...params };
    const entry = { root, p, recs: [] };
    root.updateWorldMatrix(true, true);
    for (const mesh of meshesOf(root)) { const rec = this._build(mesh, p, entry); if (rec) entry.recs.push(rec); }
    if (!entry.recs.length) return 0;
    this.entries.set(root, entry);
    root.userData.hasCloth = true;
    return entry.recs.length;
  }

  _build(mesh, p, entry) {
    const prev = [...this.entries.values()].flatMap((e) => e.recs).find((r) => r.mesh === mesh);
    if (!prev) this.prepare?.(mesh);
    const original = mesh.userData.clothOriginal || mesh.geometry;
    const A = {};
    for (const n of ATTRS) if (original.attributes[n]) A[n] = { array: toFloat(original.attributes[n]), itemSize: original.attributes[n].itemSize };
    const nv0 = original.attributes.position.count;
    const index = original.index ? Uint32Array.from(original.index.array) : Uint32Array.from({ length: nv0 }, (_, i) => i);
    const sub = subdivideMesh(A, index, p.subdiv, MAX_VERTS);
    const local = sub.attrs.position.array, nv = sub.vertices;
    mesh.updateWorldMatrix(true, false);
    const M = mesh.matrixWorld, v = new THREE.Vector3(), world = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) { v.set(local[i * 3], local[i * 3 + 1], local[i * 3 + 2]).applyMatrix4(M); world[i * 3] = v.x; world[i * 3 + 1] = v.y; world[i * 3 + 2] = v.z; }
    const weld = weldPositions(world);
    const tris = new Uint32Array(sub.index.length); for (let i = 0; i < tris.length; i++) tris[i] = weld.map[sub.index[i]];
    const pinned = selectPins(weld.pos, p.pin, p.pinArea);
    const sim = new MeshCloth({ pos: weld.pos, tris, pinned });
    // posição local de repouso de cada ponto fixo: é ela que acompanha o objeto
    const firstOf = new Int32Array(sim.n).fill(-1);
    for (let i = 0; i < nv; i++) if (firstOf[weld.map[i]] < 0) firstOf[weld.map[i]] = i;
    const pinLocal = new Float32Array(pinned.length * 3);
    pinned.forEach((pid, k) => { const r = firstOf[pid]; pinLocal[k * 3] = local[r * 3]; pinLocal[k * 3 + 1] = local[r * 3 + 1]; pinLocal[k * 3 + 2] = local[r * 3 + 2]; });

    const geo = new THREE.BufferGeometry();
    for (const n of Object.keys(sub.attrs)) geo.setAttribute(n, new THREE.BufferAttribute(sub.attrs[n].array, sub.attrs[n].itemSize));
    geo.attributes.position.setUsage(THREE.DynamicDrawUsage);
    geo.setIndex(new THREE.BufferAttribute(sub.index, 1));
    const f = Math.pow(4, sub.levels);
    for (const g of original.groups || []) geo.addGroup(g.start * f, g.count * f, g.materialIndex);
    if (!geo.attributes.normal) geo.computeVertexNormals();

    // material de duas faces (o pano precisa aparecer dos dois lados)
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const sides = prev ? prev.sides : mats.map((m) => [m, m.side]);
    for (const m of mats) { m.side = THREE.DoubleSide; m.needsUpdate = true; }

    if (prev) { prev.geo.dispose(); }
    mesh.userData.clothOriginal = original;
    mesh.userData.isCloth = true; // sem LOD
    mesh.geometry = geo;
    if (prev) this._dropOutline(prev);
    this._setOutlineGeometry(mesh, geo);
    const rec = { root: entry.root, mesh, original, geo, sim, map: weld.map, nv, vertices: nv, levels: sub.levels, pinLocal, pinTargets: new Float32Array(pinned.length * 3), sides };
    sim.setPinTargets(rec.pinTargets);
    this._styleOutline(rec, firstOf);
    this._pins(rec);
    this._writeBack(rec);
    return rec;
  }

  _styleOutline(rec, firstOf) {
    const { mesh, geo, sim, root } = rec;
    let visible = false, color = 0xffffff;
    for (const c of mesh.children) {
      if (!(c.isMesh && c.userData.isOutline)) continue;
      if (c.userData.clothScale === undefined) c.userData.clothScale = c.scale.x;
      c.scale.setScalar(1);
      c.material.onBeforeCompile = pushHook; c.material.needsUpdate = true;
      visible = c.visible; color = c.material.color.getHex();
    }
    // arestas que pertencem a um só triângulo = borda aberta
    const count = new Map(), n = sim.n, t = sim.tris;
    for (let i = 0; i < t.length; i += 3) for (let e = 0; e < 3; e++) {
      const a = t[i + e], b = t[i + (e + 1) % 3]; if (a === b) continue;
      const k = a < b ? a * n + b : b * n + a, v = count.get(k);
      count.set(k, v ? { a: v.a, b: v.b, c: v.c + 1 } : { a: Math.min(a, b), b: Math.max(a, b), c: 1 });
    }
    const pairs = [];
    for (const { a, b, c } of count.values()) if (c === 1) pairs.push(firstOf[a], firstOf[b]);
    if (!pairs.length) return;
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', geo.attributes.position); // compartilha o buffer: acompanha o pano sem custo
    lg.setIndex(new THREE.BufferAttribute(Uint32Array.from(pairs), 1));
    const line = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color, transparent: true }));
    line.visible = visible; line.frustumCulled = false; line.raycast = () => {}; line.userData.isOutline = true;
    mesh.add(line);
    (root.userData.outlines ||= []).push(line);
    rec.line = line;
  }

  // Desfaz o estilo do contorno (ao remover o pano ou reconstruir).
  _dropOutline(rec) {
    for (const c of rec.mesh.children) {
      if (!(c.isMesh && c.userData.isOutline)) continue;
      c.scale.setScalar(c.userData.clothScale ?? 1.045); delete c.userData.clothScale;
      c.material.onBeforeCompile = noHook; c.material.needsUpdate = true;
    }
    if (rec.line) {
      const outs = rec.root.userData.outlines, k = outs ? outs.indexOf(rec.line) : -1; if (k >= 0) outs.splice(k, 1);
      rec.line.removeFromParent(); rec.line.geometry.dispose(); rec.line.material.dispose(); rec.line = null;
    }
  }

  _setOutlineGeometry(mesh, geo) { for (const c of mesh.children) if (c.isMesh && c.userData.isOutline) c.geometry = geo; }

  restore(root) {
    const e = this.entries.get(root); if (!e) return;
    for (const r of e.recs) {
      this._dropOutline(r);
      r.mesh.geometry = r.original; this._setOutlineGeometry(r.mesh, r.original);
      for (const [m, side] of r.sides) { m.side = side; m.needsUpdate = true; }
      r.geo.dispose();
      delete r.mesh.userData.clothOriginal; delete r.mesh.userData.isCloth;
    }
    this.entries.delete(root);
    root.userData.hasCloth = false;
  }

  // Objeto apagado: libera a geometria simulada e a original (que o editor já não usa).
  forget(root) {
    const e = this.entries.get(root); if (!e) return;
    for (const r of e.recs) { this._dropOutline(r); r.geo.dispose(); r.original.dispose(); }
    this.entries.delete(root);
  }
  reset() { for (const root of [...this.entries.keys()]) this.forget(root); }

  // Copia o pano de `src` para `copy` (um clone recém-criado, cuja geometria é a cópia deformada).
  cloneInto(src, copy) {
    const e = this.entries.get(src); if (!e) return 0;
    const sm = meshesOf(src), cm = meshesOf(copy);
    sm.forEach((m, i) => {
      const rec = e.recs.find((r) => r.mesh === m), c = cm[i]; if (!rec || !c) return;
      c.geometry.dispose?.();
      c.geometry = rec.original.clone();
      this._setOutlineGeometry(c, c.geometry);
      const mats = Array.isArray(c.material) ? c.material : [c.material];
      mats.forEach((mt, k) => { if (rec.sides[k]) mt.side = rec.sides[k][1]; });
      delete c.userData.clothOriginal; delete c.userData.isCloth;
    });
    const n = this.apply(copy, { ...e.p });
    copy.userData.hasCloth = this.entries.has(copy);
    return n;
  }

  /* ---------- parâmetros ---------- */
  set(root, key, value) { this.setMany(root, { [key]: value }); }
  setMany(root, patch) {
    const e = this.entries.get(root); if (!e) return null;
    const p = e.p; let rebuild = false;
    for (const [k, v] of Object.entries(patch)) {
      p[k] = v;
      if (k === 'fabric' && FABRICS[v] && !('weight' in patch)) { p.weight = FABRICS[v].weight; p.stiffness = FABRICS[v].stiffness; }
      if (REBUILD_KEYS.has(k)) rebuild = true;
    }
    if (rebuild) {
      root.updateWorldMatrix(true, true);
      e.recs = e.recs.map((r) => this._build(r.mesh, p, e));
    }
    return p;
  }

  // Reinicia o pano: refaz a simulação a partir da geometria original, na pose ATUAL do objeto.
  resetSim(root) {
    const e = this.entries.get(root); if (!e) return;
    root.updateWorldMatrix(true, true);
    e.recs = e.recs.map((r) => this._build(r.mesh, e.p, e));
  }

  /* ---------- simulação ---------- */
  _pins(rec) {
    const M = rec.mesh.matrixWorld, v = new THREE.Vector3(), t = rec.pinTargets, L = rec.pinLocal;
    for (let k = 0; k < t.length; k += 3) { v.set(L[k], L[k + 1], L[k + 2]).applyMatrix4(M); t[k] = v.x; t[k + 1] = v.y; t[k + 2] = v.z; }
  }

  _writeBack(rec) {
    const { mesh, sim, map, nv, geo } = rec;
    const e = new THREE.Matrix4().copy(mesh.matrixWorld).invert().elements, pos = geo.attributes.position, a = pos.array, sp = sim.pos;
    for (let i = 0; i < nv; i++) {
      const k = map[i] * 3, x = sp[k], y = sp[k + 1], z = sp[k + 2];
      a[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
      a[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      a[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals(); geo.computeBoundingBox(); geo.computeBoundingSphere();
  }

  // Caixas/esferas dos outros objetos (atualizadas poucas vezes por segundo).
  _colliders(dt) {
    this.colTime += dt;
    if (this.colTime < 0.15) return;
    this.colTime = 0;
    const boxes = [], spheres = [], b = new THREE.Box3(), size = new THREE.Vector3(), cen = new THREE.Vector3();
    for (const o of this.getObjects()) {
      if (!o.visible || !eligibleRoot(o) || this.entries.has(o) || o.userData.isIce) continue;
      b.setFromObject(o); if (b.isEmpty()) continue;
      b.getSize(size); b.getCenter(cen);
      if (o.isMesh && o.geometry?.type === 'SphereGeometry') spheres.push({ c: [cen.x, cen.y, cen.z], r: (size.x + size.y + size.z) / 6 });
      else boxes.push({ min: [b.min.x, b.min.y, b.min.z], max: [b.max.x, b.max.y, b.max.z] });
    }
    this.boxes = boxes; this.spheres = spheres;
  }

  update(dt) {
    dt = Math.min(dt, 0.05);
    if (!this.entries.size) return;
    this._colliders(dt);
    for (const [root, e] of this.entries) {
      const p = e.p;
      if (!p.active || !root.visible || this.isCulled?.(root)) continue;
      const dts = dt * p.timeScale; if (dts <= 0) continue;
      const a = THREE.MathUtils.degToRad(p.dir), speed = p.windOn ? p.wind : 0;
      for (const r of e.recs) {
        r.mesh.updateWorldMatrix(true, false);
        this._pins(r);
        const ctl = {
          wx: Math.cos(a) * speed, wy: 0, wz: Math.sin(a) * speed, gx: 0, gy: -GRAVITY * p.gravity, gz: 0,
          weight: p.weight, stiffness: p.stiffness, turb: p.turb, gust: p.gust, wind: p.windOn && speed > 0,
          ground: p.collideGround, boxes: p.collideObjects ? this.boxes : null, spheres: p.collideObjects ? this.spheres : null
        };
        if (r.sim.advance(dts, ctl) > 0) this._writeBack(r);
      }
    }
  }
}
