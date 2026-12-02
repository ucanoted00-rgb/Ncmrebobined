// character.js — sistema de personagens do editor (Objetos → Personagens).
//
// Cada personagem é um Group (raiz selecionável na Hierarquia) com um rig de ossos (rig.js) e peças
// penduradas nos ossos. A configuração (`cfg`) é a fonte da verdade: mexer nela reconstrói só as PEÇAS
// (os ossos, a pose e a seleção permanecem). As reconstruções são agrupadas: no máximo uma por quadro.
//
// Um "kit" descreve um tipo de personagem: { label, defaults, presets, dims(cfg), build(cfg, rig) }.
// O TCU é o primeiro; o humanoide entra depois só registrando outro kit aqui.
import * as THREE from 'three';
import { Rig, LIMBS } from './rig.js';
import { TCU_DEFAULT, TCU_PRESETS, tcuDims, buildTcu } from './tcu.js';
import { FABRICS } from './cloth.js';

export const KITS = {
  tcu: { label: 'TCU', defaults: TCU_DEFAULT, presets: TCU_PRESETS, dims: tcuDims, build: buildTcu }
};

function disposeTree(node) {
  node.traverse((n) => {
    if (!n.isMesh) return;
    n.geometry?.dispose();
    const mats = Array.isArray(n.material) ? n.material : [n.material];
    mats.forEach((m) => m?.dispose());
  });
}

export class CharacterSystem {
  // register(root) -> root | coloca na cena/Hierarquia; onParts(root): peças novas (contornos, sombras);
  // onRig(root): a lista de ossos mudou (IK ligado/desligado) e o auxiliar de ossos precisa ser refeito.
  // cloth (opcional): o ClothSystem do editor (meshcloth.js). Com ele, o casaco de pano (cfg.coatCloth) é simulado.
  constructor({ register, onParts, onRig, cloth = null }) {
    Object.assign(this, { register, onParts, onRig, cloth });
    this.items = new Map(); // raiz -> { kind, cfg, rig, mats, dirty }
  }

  attachCloth(cloth) { this.cloth = cloth; for (const [root, st] of this.items) { st.dirty = true; void root; } }
  has(root) { return this.items.has(root); }
  kind(root) { return this.items.get(root)?.kind || null; }
  rig(root) { return this.items.get(root)?.rig || null; }
  params(root) { const s = this.items.get(root); return s ? { ...s.cfg } : null; }
  defaults(kind) { return { ...KITS[kind].defaults }; }
  presets(kind) { return KITS[kind].presets; }
  eligible(obj) { return this.items.has(obj); }

  create(kind, cfg = null) {
    const kit = KITS[kind];
    if (!kit) throw new Error('Tipo de personagem desconhecido: ' + kind);
    const root = new THREE.Group();
    root.userData.isCharacter = true;
    root.userData.charKind = kind;
    const rig = new Rig(root);
    // O preset precisa entrar na configuração já na criação. Antes, create() usava apenas defaults,
    // então um personagem recém-criado podia ignorar o patch visual do Protótipo A/B/Titan.
    const incoming = cfg || {};
    const presetName = incoming.preset || kit.defaults.preset;
    const presetPatch = kit.presets?.[presetName]?.patch || {};
    const st = { kind, cfg: { ...kit.defaults, ...presetPatch, ...incoming, preset: presetName }, rig, mats: [], dirty: false };
    this.items.set(root, st);
    this._build(root, st, false); // ainda não está na cena: o registro já prepara contornos e sombras
    const out = this.register ? this.register(root) : root;
    this._applyCloth(root, st); // contornos prontos: agora o pano
    return out;
  }

  _build(root, st, notify = true) {
    const kit = KITS[st.kind];
    if (st.coatRoot) { this.cloth?.forget(st.coatRoot); st.coatRoot = null; }
    for (const g of Object.values(st.rig.parts)) {
      for (const child of [...g.children]) { g.remove(child); disposeTree(child); }
    }
    st.mats.forEach((m) => m.dispose());
    st.rig.layout(kit.dims(st.cfg));
    const out = kit.build(st.cfg, st.rig);
    st.mats = out.materials;
    root.scale.setScalar(st.cfg.scale || 1);
    root.updateMatrixWorld(true);
    st.coatPending = out.coatCloth || null; // o pano só entra DEPOIS dos contornos (onParts / register), que o pano estiliza
    st.dirty = false;
    if (notify) { this.onParts?.(root); this._applyCloth(root, st); }
  }

  // Casaco de pano: aplica a simulação (meshcloth.js) à malha do casaco; weight/stiffness vêm do tecido escolhido.
  // As linhas de borda do pano entram na lista de contornos do personagem, então acompanham seleção/hover.
  _applyCloth(root, st) {
    const cc = st.coatPending; st.coatPending = null;
    if (!cc || !this.cloth) return;
    const p = { ...cc.params }, f = FABRICS[p.fabric];
    if (f) { p.weight = f.weight; p.stiffness = f.stiffness; }
    if (!this.cloth.apply(cc.root, p)) return;
    st.coatRoot = cc.root;
    const lines = cc.root.userData.outlines;
    if (lines?.length) (root.userData.outlines ||= []).push(...lines);
  }

  // Aplica mudanças de configuração; a reconstrução acontece em update() (ou já, com flush()).
  setMany(root, patch) {
    const st = this.items.get(root);
    if (!st) return false;
    Object.assign(st.cfg, patch);
    if ('scale' in patch) root.scale.setScalar(st.cfg.scale || 1);
    const onlyScale = Object.keys(patch).every((k) => k === 'scale');
    if (!onlyScale) st.dirty = true;
    return true;
  }
  flush(root) {
    const st = this.items.get(root);
    if (st?.dirty) this._build(root, st);
  }
  applyPreset(root, name) {
    const st = this.items.get(root), p = st && KITS[st.kind].presets[name];
    if (!p) return false;
    const keep = { scale: st.cfg.scale };
    st.cfg = { ...KITS[st.kind].defaults, ...p.patch, ...keep, preset: name };
    st.dirty = true;
    return true;
  }

  /* ---------- pose ---------- */
  setPose(root, name) { return !!this.items.get(root)?.rig.applyPose(name); }
  // Mãos: modo das poses ('auto' | 'open' | 'relaxed' | 'closed') e fechamento de cada mão (0 aberta … 1 fechada).
  handMode(root) { return this.items.get(root)?.rig.handMode || 'auto'; }
  setHandMode(root, mode) { const rig = this.rig(root); return rig ? rig.setHandMode(mode) : null; }
  handCurl(root, limb) { return this.items.get(root)?.rig.handCurl?.[limb] ?? 0; }
  setHand(root, which, amount) { const rig = this.rig(root); if (!rig) return false; rig.setHand(which, amount); return true; }
  resetPose(root) {
    const rig = this.rig(root);
    if (!rig) return;
    rig.resetPose();
    for (const limb of Object.keys(LIMBS)) if (rig.isIk(limb)) rig.placeTarget(limb);
  }
  setIk(root, limb, on) {
    const rig = this.rig(root);
    if (!rig) return false;
    const changed = rig.setIk(limb, on);
    if (changed) this.onRig?.(root);
    return changed;
  }

  /* ---------- clonar / apagar ---------- */
  clone(root) {
    const st = this.items.get(root);
    if (!st) return null;
    this.flush(root);
    const copy = this.create(st.kind, st.cfg);
    const cst = this.items.get(copy);
    cst.rig.restore(st.rig.snapshot());
    cst.rig.handMode = st.rig.handMode; cst.rig.handCurl = { ...st.rig.handCurl };
    for (const limb of Object.keys(LIMBS)) {
      if (!st.rig.isIk(limb)) continue;
      this.setIk(copy, limb, true);
      const a = st.rig.target(limb), b = cst.rig.target(limb);
      b.position.copy(a.position); b.quaternion.copy(a.quaternion);
      cst.rig.setTwist(limb, st.rig.ik[limb].twist);
    }
    return copy;
  }
  forget(root) {
    const st = this.items.get(root);
    if (!st) return;
    this.items.delete(root);
    if (st.coatRoot) this.cloth?.forget(st.coatRoot);
    st.mats.forEach((m) => m.dispose());
  }
  reset() { for (const st of this.items.values()) if (st.coatRoot) this.cloth?.forget(st.coatRoot); this.items.clear(); }

  // A cada quadro: reconstrói o que mudou e resolve o IK.
  update() {
    for (const [root, st] of this.items) {
      if (st.dirty) this._build(root, st);
      if (root.visible) st.rig.solve();
    }
  }
}
