// rig.js — esqueleto humanoide (ossos reais do three) com FK e IK de dois ossos.
//
// Serve a qualquer criador de personagem (TCU agora, humano depois): o criador só diz as medidas (`dims`)
// e pendura as peças nos ossos (cada osso tem um grupo `parts`). A pose (FK) fica nos ossos e sobrevive
// a mudanças de medidas; o IK move uma "mira" (alvo) que é um osso extra, selecionável como os demais.
//
// Convenções: o personagem olha para +Z, Y é para cima e "esquerda" do personagem é +X.
// Os membros apontam para -Y (eixo local do osso) na pose de descanso, com rotação zero em todos os ossos.
import * as THREE from 'three';

export const LIMBS = {
  armL: { label: 'Braço E', side: 1, keys: ['armL_up', 'armL_lo', 'armL_hand'], pole: [0, 0, -1], sign: 1 },
  armR: { label: 'Braço D', side: -1, keys: ['armR_up', 'armR_lo', 'armR_hand'], pole: [0, 0, -1], sign: 1 },
  legL: { label: 'Perna E', side: 1, keys: ['legL_up', 'legL_lo', 'legL_foot'], pole: [0, 0, 1], sign: -1 },
  legR: { label: 'Perna D', side: -1, keys: ['legR_up', 'legR_lo', 'legR_foot'], pole: [0, 0, 1], sign: -1 }
};

// Ossos (chave -> rótulo). A ordem é a da hierarquia.
export const BONE_LABELS = {
  hips: 'Quadril', spine: 'Tronco', neck: 'Pescoço', head: 'Cabeça',
  armL_up: 'Ombro E', armL_lo: 'Cotovelo E', armL_hand: 'Mão E',
  armR_up: 'Ombro D', armR_lo: 'Cotovelo D', armR_hand: 'Mão D',
  legL_up: 'Quadril E', legL_lo: 'Joelho E', legL_foot: 'Pé E',
  legR_up: 'Quadril D', legR_lo: 'Joelho D', legR_foot: 'Pé D'
};

export const DEFAULT_DIMS = {
  legLen: 2.3, footH: 0.4, pelvisH: 0.55, torsoW: 2, torsoH: 2, torsoD: 1,
  neckLen: 0.3, armLen: 2.2, armThick: 0.8, legThick: 0.9
};

// Poses prontas (graus, ordem XYZ). Braço E (+X) gira +Z para abrir; o D gira -Z.
export const POSES = {
  rest: { label: 'Neutra', bones: {} },
  tpose: { label: 'Pose T', bones: { armL_up: [0, 0, 90], armR_up: [0, 0, -90] } },
  apose: { label: 'Pose A', bones: { armL_up: [0, 0, 35], armR_up: [0, 0, -35] } },
  relaxed: {
    label: 'Relaxada',
    bones: {
      armL_up: [6, 0, 8], armR_up: [-6, 0, -8], armL_lo: [-18, 0, 0], armR_lo: [-18, 0, 0],
      legL_up: [-3, 0, 2], legR_up: [3, 0, -2], spine: [2, 0, 0], head: [-3, 0, 0]
    }
  }
};

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _u = new THREE.Vector3();
const _pp = new THREE.Vector3(), _n = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _rq = new THREE.Quaternion();
const _B = new THREE.Vector3(), _E = new THREE.Vector3();

export class Rig {
  constructor(root) {
    this.root = root;
    this.bones = {};   // chave -> THREE.Bone
    this.parts = {};   // chave -> THREE.Group (peças do osso)
    this.ik = {};      // limb -> { on, target, twist }
    const make = (key, parent) => {
      const bone = new THREE.Bone();
      bone.name = key;
      bone.userData.boneKey = key;
      const parts = new THREE.Group();
      parts.name = key + '_parts';
      parts.userData.isParts = true;
      bone.add(parts);
      parent.add(bone);
      this.bones[key] = bone;
      this.parts[key] = parts;
      return bone;
    };
    const hips = make('hips', root);
    const spine = make('spine', hips);
    const neck = make('neck', spine);
    make('head', neck);
    for (const [limb, def] of Object.entries(LIMBS)) {
      const isArm = limb.startsWith('arm');
      const parent = isArm ? spine : hips;
      const [up, lo, end] = def.keys;
      make(end, make(lo, make(up, parent)));
      this.ik[limb] = { on: false, target: null, twist: 0 };
    }
    this.dims = { ...DEFAULT_DIMS };
    this.layout(this.dims);
  }

  // Posiciona os ossos de acordo com as medidas. Rotações (a pose) não são tocadas.
  layout(dims) {
    const d = this.dims = { ...DEFAULT_DIMS, ...dims };
    const B = this.bones;
    const seg = Math.max(0.2, (d.legLen - d.footH) / 2);
    d.thigh = seg; d.shin = seg;
    d.upper = Math.max(0.2, d.armLen / 2); d.fore = d.upper;
    B.hips.position.set(0, d.legLen, 0);
    B.spine.position.set(0, d.pelvisH, 0);
    B.neck.position.set(0, d.torsoH, 0);
    B.head.position.set(0, d.neckLen, 0);
    for (const [limb, def] of Object.entries(LIMBS)) {
      const [up, lo, end] = def.keys, s = def.side;
      if (limb.startsWith('arm')) {
        B[up].position.set(s * (d.torsoW / 2 + d.armThick / 2), d.torsoH - d.armThick * 0.5, 0);
        B[lo].position.set(0, -d.upper, 0);
        B[end].position.set(0, -d.fore, 0);
      } else {
        B[up].position.set(s * (d.legX ?? d.torsoW * 0.25), 0, 0);
        B[lo].position.set(0, -d.thigh, 0);
        B[end].position.set(0, -d.shin, 0);
      }
    }
    this.root.updateMatrixWorld(true);
    return d;
  }

  boneList() { return Object.values(this.bones); }

  /* ---------------- FK ---------------- */
  getEuler(key) {
    const e = new THREE.Euler().setFromQuaternion(this.bones[key].quaternion, 'XYZ');
    return [e.x, e.y, e.z].map((r) => THREE.MathUtils.radToDeg(r));
  }
  setEuler(key, x, y, z) {
    const r = THREE.MathUtils.degToRad;
    this.bones[key].quaternion.setFromEuler(new THREE.Euler(r(x), r(y), r(z), 'XYZ'));
    this.bones[key].updateMatrixWorld(true);
  }
  // Pose guardada: { chave: [x, y, z] } em graus (só ossos fora da posição zero).
  snapshot() {
    const out = {};
    for (const key of Object.keys(this.bones)) {
      const q = this.bones[key].quaternion;
      if (Math.abs(q.x) + Math.abs(q.y) + Math.abs(q.z) > 1e-6) out[key] = this.getEuler(key);
    }
    return out;
  }
  restore(snap) {
    this.resetPose();
    for (const [key, e] of Object.entries(snap || {})) if (this.bones[key]) this.setEuler(key, e[0], e[1], e[2]);
  }
  resetPose() { for (const bone of this.boneList()) bone.quaternion.identity(); this.root.updateMatrixWorld(true); }
  applyPose(name) {
    const pose = POSES[name];
    if (!pose) return false;
    this.resetPose();
    for (const [key, e] of Object.entries(pose.bones)) this.setEuler(key, e[0], e[1], e[2]);
    // membros em IK seguem a nova pose: a mira vai para onde a mão/pé ficou
    for (const limb of Object.keys(LIMBS)) if (this.ik[limb].on) this.placeTarget(limb);
    return true;
  }

  /* ---------------- IK ---------------- */
  isIk(limb) { return !!this.ik[limb]?.on; }
  target(limb) { return this.ik[limb]?.target || null; }

  // Coloca a mira onde a ponta do membro está agora (posição e orientação), sem estalo.
  placeTarget(limb) {
    const st = this.ik[limb], end = this.bones[LIMBS[limb].keys[2]];
    if (!st.target) return;
    this.root.updateMatrixWorld(true);
    end.getWorldPosition(_a);
    st.target.position.copy(this.root.worldToLocal(_a));
    this.root.getWorldQuaternion(_rq);
    end.getWorldQuaternion(_q);
    st.target.quaternion.copy(_rq.invert().multiply(_q));
    st.target.updateMatrixWorld(true);
  }

  // Liga/desliga o IK de um membro. Devolve true se mudou (a lista de ossos muda junto com a mira).
  setIk(limb, on) {
    const st = this.ik[limb];
    if (!st || st.on === !!on) return false;
    st.on = !!on;
    if (on) {
      if (!st.target) {
        const t = new THREE.Bone();
        t.name = 'IK_' + limb;
        t.userData.boneKey = 'IK_' + limb;
        t.userData.isIkTarget = true;
        st.target = t;
      }
      this.root.add(st.target);
      this.placeTarget(limb);
    } else if (st.target) {
      this.root.remove(st.target);
    }
    return true;
  }
  setTwist(limb, deg) { this.ik[limb].twist = Number(deg) || 0; }

  // Resolve todos os membros em IK. Chamado a cada quadro.
  solve() {
    let any = false;
    for (const limb of Object.keys(LIMBS)) if (this.ik[limb].on) { this.solveLimb(limb); any = true; }
    return any;
  }

  solveLimb(limb) {
    const def = LIMBS[limb], st = this.ik[limb];
    const [kUp, kLo, kEnd] = def.keys;
    const up = this.bones[kUp], lo = this.bones[kLo], end = this.bones[kEnd], root = this.root;
    root.updateMatrixWorld(true);
    up.getWorldPosition(_a);                       // A: ombro/quadril
    const l1 = _a.distanceTo(lo.getWorldPosition(_b));        // comprimento do 1º osso (já com escala)
    const l2 = _b.distanceTo(end.getWorldPosition(_E));       // comprimento do 2º osso
    st.target.getWorldPosition(_c);                // C: alvo
    _u.subVectors(_c, _a);
    const dist = _u.length();
    if (dist < 1e-6 || l1 < 1e-6 || l2 < 1e-6) return false;
    _u.multiplyScalar(1 / dist);
    const reach = THREE.MathUtils.clamp(dist, Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);

    // Direção para onde o cotovelo/joelho aponta: polo do personagem girado pela torção em volta do eixo do membro.
    root.getWorldQuaternion(_rq);
    _pp.copy(V(def.pole)).applyQuaternion(_rq);
    if (st.twist) _pp.applyAxisAngle(_u, THREE.MathUtils.degToRad(st.twist));
    _pp.addScaledVector(_u, -_pp.dot(_u));
    if (_pp.lengthSq() < 1e-8) { // alvo exatamente na linha do polo: usa um eixo qualquer perpendicular
      _pp.set(1, 0, 0).applyQuaternion(_rq);
      _pp.addScaledVector(_u, -_pp.dot(_u));
    }
    _pp.normalize();

    const along = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach);
    const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    _B.copy(_a).addScaledVector(_u, along).addScaledVector(_pp, h);          // B: cotovelo/joelho
    _c.copy(_a).addScaledVector(_u, reach);                                  // C: ponta alcançável (limitada ao alcance)

    // Plano de dobra: eixo X dos dois ossos = normal do plano (sinal por membro mantém o pé/mão para a frente).
    _n.crossVectors(_u, _pp).multiplyScalar(def.sign).normalize();
    const aim = (bone, from, to) => {
      _y.subVectors(to, from).normalize().multiplyScalar(-1); // eixo -Y do osso aponta para a ponta
      _x.copy(_n).addScaledVector(_y, -_n.dot(_y)).normalize();
      _z.crossVectors(_x, _y);
      _m.makeBasis(_x, _y, _z);
      _q.setFromRotationMatrix(_m);
      bone.parent.getWorldQuaternion(_q2);
      bone.quaternion.copy(_q2.invert().multiply(_q));
      bone.updateMatrixWorld(true);
    };
    aim(up, _a, _B);
    aim(lo, _B, _c);
    // orientação da mão/pé = orientação da mira
    st.target.getWorldQuaternion(_q);
    end.parent.getWorldQuaternion(_q2);
    end.quaternion.copy(_q2.invert().multiply(_q));
    end.updateMatrixWorld(true);
    return true;
  }
}
