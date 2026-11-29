// perf.js — culling avançado e nível de detalhe (LOD) por distância.
//
// Culling (por objeto, antes do three fazer o dele por malha):
//  • fora do campo de visão da câmera (esfera envolvente com histerese);
//  • pequeno demais na tela (raio em pixels abaixo do mínimo);
//  • esqueletos usam os ossos para calcular a esfera (a esfera da malha só vale para a pose original);
//  • camadas de gelo, corpo da gosma e esferas dos ossos são cortados com os mesmos critérios.
//  O corte usa `layers` das malhas (não mexe em `visible`, que é do usuário). Objetos selecionados ou sob o mouse nunca são cortados,
//  e, com sombras ligadas, objetos que projetam sombra só são cortados pelo three (o corte por camada cortaria a sombra deles).
//
// LOD: malhas pesadas e não esqueléticas trocam a geometria por versões simplificadas (SimplifyModifier, sob demanda e uma por vez)
//  conforme o tamanho na tela; a gosma reduz a atualização da malha; o gelo some quando pequeno demais.
import * as THREE from 'three';
import { SimplifyModifier } from 'three/addons/modifiers/SimplifyModifier.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const LOD_RATIOS = [0.5, 0.2];      // fração de vértices mantida nos níveis 1 e 2
const LOD_PX = [120, 45];           // raio em pixels abaixo do qual entra o nível 1 / 2 (dividido por lodScale)
const MAX_SIMPLIFY_TRIS = 24000;    // acima disso a simplificação trava a interface: a malha fica sem LOD
const _sph = new THREE.Sphere(), _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _v = new THREE.Vector3(), _b = new THREE.Box3(), _b2 = new THREE.Box3();

const isDrawable = (n) => (n.isMesh || n.isLine || n.isPoints || n.isSprite) && !n.userData.isIce;
const triCount = (g) => (g?.index ? g.index.count : g?.attributes?.position?.count || 0) / 3;

export class PerfManager {
  constructor({ scene, camera, renderer, getObjects, isPinned, ice, slime, settings }) {
    Object.assign(this, { scene, camera, renderer, getObjects, isPinned, ice, slime });
    this.s = Object.assign({ culling: true, lod: true, lodScale: 1, minPixels: 2, lodMinTriangles: 2500 }, settings);
    this.recs = new Map();            // objeto raiz -> registro
    this.meshState = new WeakMap();   // malha -> { hi, level }
    this.geoCache = new WeakMap();    // geometria original -> { low: [g1, g2], refs, failed: [bool, bool] }
    this.queue = []; this.frame = 0; this.statT = 0;
    this.stats = { objects: 0, visible: 0, lodMeshes: 0, triangles: 0, queued: 0 };
    this.modifier = new SimplifyModifier();
  }

  set(k, v) {
    this.s[k] = v;
    if (k === 'culling' && !v) { for (const r of this.recs.values()) if (r.culled) this._setCulled(r, false); this._showIce(true); }
    if (k === 'lod' && !v) this.restoreAll();
  }

  isCulled(obj) { return !!this.recs.get(obj)?.culled; }

  // ---------- geometria / LOD ----------
  restoreMesh(mesh) {
    const st = this.meshState.get(mesh);
    if (st && st.level !== 0) { mesh.geometry = st.hi; st.level = 0; }
  }
  restoreObject(root) { root.traverse((n) => { if (n.isMesh) this.restoreMesh(n); }); }
  restoreAll() { for (const r of this.recs.values()) this.restoreObject(r.root); }

  // Chamado ao apagar uma malha: devolve a geometria e libera as versões simplificadas quando ninguém mais usa a original.
  disposeMesh(mesh) {
    const st = this.meshState.get(mesh);
    if (!st) return;
    mesh.geometry = st.hi; this.meshState.delete(mesh);
    const c = this.geoCache.get(st.hi);
    if (c && --c.refs <= 0) { c.low.forEach((g) => g?.dispose()); this.geoCache.delete(st.hi); }
  }

  _eligible(m) {
    return m.isMesh && !m.isSkinnedMesh && !m.isInstancedMesh && !m.userData.isOutline && !m.userData.isSlime && !m.userData.isIce && !m.userData.isCloth
      && !m.userData.originalGeometry && m.geometry?.attributes?.position
      && !m.geometry.morphAttributes?.position && triCount(m.geometry) >= this.s.lodMinTriangles && triCount(m.geometry) <= MAX_SIMPLIFY_TRIS;
  }

  _state(mesh) {
    let st = this.meshState.get(mesh);
    if (!st) {
      st = { hi: mesh.geometry, level: 0 };
      this.meshState.set(mesh, st);
      let c = this.geoCache.get(st.hi);
      if (!c) { c = { low: [null, null], refs: 0, failed: [false, false] }; this.geoCache.set(st.hi, c); }
      c.refs++;
    }
    return st;
  }

  _simplify(hi, ratio) {
    const merged = mergeVertices(hi.clone());
    const remove = Math.floor(merged.attributes.position.count * (1 - ratio));
    if (remove < 8) return null;
    const g = this.modifier.modify(merged, remove);
    if (!g?.attributes?.position?.count) return null;
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }

  // Gera, no máximo, uma geometria simplificada por chamada (cada uma é síncrona e pode demorar).
  _pump() {
    while (this.queue.length) {
      const { st, level } = this.queue.shift();
      const c = this.geoCache.get(st.hi); if (!c || c.low[level - 1] || c.failed[level - 1]) continue;
      try { c.low[level - 1] = this._simplify(st.hi, LOD_RATIOS[level - 1]); } catch (e) { console.warn('LOD: não foi possível simplificar a malha.', e); }
      if (!c.low[level - 1]) c.failed[level - 1] = true;
      return;
    }
  }

  _lodMesh(m, pinned) {
    const st = this._state(m), c = this.geoCache.get(st.hi);
    let want = 0;
    if (!pinned && this.s.lod) {
      const bs = (m.geometry.boundingSphere || (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere));
      _v.copy(bs.center).applyMatrix4(m.matrixWorld);
      const r = bs.radius * m.matrixWorld.getMaxScaleOnAxis(), d = Math.max(1e-3, _v.distanceTo(this.camera.position));
      const rpx = r / (d * this.tanHalf) * this.halfH, k = this.s.lodScale;
      const up = (lvl) => LOD_PX[lvl - 1] / k; // limite de entrada no nível
      want = st.level;
      if (rpx < up(2) * (st.level >= 2 ? 1.2 : 1)) want = 2;
      else if (rpx < up(1) * (st.level >= 1 ? 1.2 : 1)) want = 1;
      else want = 0;
    }
    // sem a versão pronta: pede e segue com a atual; níveis falhos caem para o anterior
    while (want > 0 && c.failed[want - 1]) want--;
    if (want > 0 && !c.low[want - 1]) {
      if (!this.queue.some((q) => q.st === st && q.level === want)) this.queue.push({ st, level: want });
      return;
    }
    if (want !== st.level) { m.geometry = want === 0 ? st.hi : c.low[want - 1]; st.level = want; }
  }

  // ---------- culling ----------
  _rec(obj) {
    let r = this.recs.get(obj);
    if (!r) {
      r = { root: obj, culled: false, c: new THREE.Vector3(), rl: 1, sphere: new THREE.Sphere(), skinned: false, bones: [], meshes: [], t: -1e9, rpx: 0, casts: false };
      this.recs.set(obj, r);
    }
    return r;
  }

  _refresh(r, force) {
    const obj = r.root;
    if (!force && this.time - r.t < 1.5) return;
    r.t = this.time;
    obj.updateWorldMatrix(true, true);
    r.meshes.length = 0; r.bones.length = 0; r.casts = false; r.skinned = false;
    _b.makeEmpty();
    obj.traverse((n) => {
      if (n.isBone) r.bones.push(n);
      if (!isDrawable(n)) return;
      if (n.castShadow) r.casts = true;
      if (n.isMesh && !n.userData.isOutline && !n.userData.isSlime) {
        r.meshes.push(n);
        if (n.isSkinnedMesh) r.skinned = true;
        if (!n.geometry.boundingBox) n.geometry.computeBoundingBox();
        _b2.copy(n.geometry.boundingBox).applyMatrix4(n.matrixWorld); _b.union(_b2);
      }
    });
    if (_b.isEmpty()) { r.empty = true; return; }
    r.empty = false;
    if (r.skinned && r.bones.length) { // pose atual: ossos + malha original, com folga
      for (const bn of r.bones) { bn.getWorldPosition(_v); _b.expandByPoint(_v); }
    }
    _b.getBoundingSphere(_sph);
    r.c.copy(_sph.center); obj.worldToLocal(r.c);
    r.rl = _sph.radius / Math.max(1e-4, obj.matrixWorld.getMaxScaleOnAxis()) * (r.skinned ? 1.6 : 1.05);
  }

  _setCulled(r, v) {
    r.culled = v;
    const mask = v ? 2 : 1; // camada 1 não é desenhada pela câmera (que só vê a camada 0)
    r.root.traverse((n) => { if (isDrawable(n)) n.layers.mask = mask; });
  }

  _showIce(all) {
    if (!this.ice?.layers) return;
    for (const L of this.ice.layers.values()) for (const t in L.meshes) L.meshes[t].visible = true;
  }

  _cullIce() {
    const ice = this.ice; if (!ice?.layers) return;
    for (const L of ice.layers.values()) {
      let vis = true;
      if (this.s.culling && L.bounds && !L.bounds.isEmpty()) {
        _b.copy(L.bounds); const par = L.owner || this.scene; par.updateWorldMatrix(true, false);
        _b.applyMatrix4(par.matrixWorld); _b.getBoundingSphere(_sph);
        _sph.radius += (L.reach || 0.5) * (par.matrixWorld.getMaxScaleOnAxis());
        const d = Math.max(1e-3, _sph.center.distanceTo(this.camera.position)), rpx = _sph.radius / (d * this.tanHalf) * this.halfH;
        vis = _fr.intersectsSphere(_sph) && rpx >= this.s.minPixels;
      }
      for (const t in L.meshes) L.meshes[t].visible = vis;
    }
  }

  update(dt) {
    this.frame++; this.time = (this.time || 0) + dt;
    const cam = this.camera, el = this.renderer.domElement;
    cam.updateMatrixWorld();
    _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm);
    this.tanHalf = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2); this.halfH = (el.clientHeight || innerHeight) / 2;
    const shadows = this.renderer.shadowMap.enabled;
    const live = new Set(this.getObjects());
    for (const o of this.recs.keys()) if (!live.has(o)) this.recs.delete(o);

    for (const obj of live) {
      if (obj.userData.isEditorLight || obj.userData.isGlobalLight) continue;
      const r = this._rec(obj);
      const pinned = this.isPinned?.(obj);
      let have = false;
      if (obj.userData.isSlimeBody && this.slime?.boundSphere) {
        have = this.slime.boundSphere(_sph);
      } else {
        this._refresh(r, false);
        if (r.skinned && this.frame % 12 === 0) this._refresh(r, true); // esqueleto: recalcula a pose
        if (!r.empty) { _sph.center.copy(r.c).applyMatrix4(obj.matrixWorld); _sph.radius = r.rl * obj.matrixWorld.getMaxScaleOnAxis(); have = true; }
      }
      if (!have) continue;
      const d = Math.max(1e-3, _sph.center.distanceTo(cam.position));
      r.rpx = _sph.radius / d / this.tanHalf * this.halfH;
      const was = r.culled, grow = was ? 1.08 : 1; // histerese
      _sph.radius *= grow;
      const inView = _fr.intersectsSphere(_sph), small = r.rpx < this.s.minPixels * (was ? 1.4 : 1);
      const culled = this.s.culling && !pinned && obj.visible && (!inView || small) && !(shadows && r.casts);
      if (culled !== r.culled) this._setCulled(r, culled);
      else if (culled && this.frame % 90 === 0) this._setCulled(r, true); // pega filhos novos
      if (obj.userData.isSlimeBody) this.slime.applyLod?.(culled, this.s.lod ? (r.rpx > 200 ? 0 : r.rpx > 80 ? 1 : 2) : 0);
      // LOD de geometria: só objetos desenhados
      if (!culled) {
        for (const m of r.meshes) {
          const st = this.meshState.get(m);
          if (m.userData.originalGeometry) { if (st) this.restoreMesh(m); continue; } // suavização do material usa a original
          if (st || (this.s.lod && this._eligible(m))) this._lodMesh(m, pinned);
        }
      }
    }
    this._cullIce();
    if (this.frame % 4 === 0) this._pump();
    if ((this.statT += dt) > 0.5) { this.statT = 0; this._stats(live); }
  }

  _stats(live) {
    let objects = 0, visible = 0, lod = 0, tris = 0;
    for (const r of this.recs.values()) {
      if (r.empty) continue;
      objects++;
      if (r.culled) continue;
      visible++;
      for (const m of r.meshes) {
        const st = this.meshState.get(m); if (st && st.level) lod++;
        tris += triCount(m.geometry) * (m.isInstancedMesh ? m.count : 1);
      }
    }
    if (this.ice?.layers) for (const L of this.ice.layers.values()) for (const t in L.meshes) if (L.meshes[t].visible) tris += L.meshes[t].count * triCount(L.meshes[t].geometry);
    this.stats = { objects, visible, lodMeshes: lod, triangles: Math.round(tris), queued: this.queue.length };
  }
}
