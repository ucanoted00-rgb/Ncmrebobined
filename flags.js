// flags.js — bandeiras simuladas: mastro + tecido (cloth.js), com vento, tecido, cor/estampa e imagem.
// Cada bandeira é um objeto da cena/hierarquia (grupo: mastro, base, ponteira, tecido e contorno de seleção).
import * as THREE from 'three';
import { Cloth, FABRICS, GRAVITY, gridFor } from './cloth.js';

export { FABRICS };
export const PATTERNS = ['solid', 'hstripes', 'vstripes', 'cross', 'diagonal', 'checker', 'circle', 'triangle'];

export function defaultFlagParams() {
  return {
    fabric: 'cotton', ...pickFabric('cotton'),
    // vento
    windOn: true, wind: 6, dir: 0, gust: 0.35, turb: 0.4, follow: true,
    // cor e estampa
    pattern: 'hstripes', stripes: 3, color1: '#d8262f', color2: '#ffffff', image: null, imageName: '',
    // tamanho e mastro
    width: 2, height: 1.3, poleHeight: 3.4, poleVisible: true, poleColor: '#c9ccd1', pin: 'edge',
    // simulação
    active: true, timeScale: 1
  };
}
const pickFabric = (name) => { const f = FABRICS[name]; return { weight: f.weight, stiffness: f.stiffness, shine: f.shine, weave: f.weave }; };

const REBUILD_KEYS = new Set(['width', 'height', 'poleHeight', 'poleVisible', 'pin']);
const PAINT_KEYS = new Set(['pattern', 'stripes', 'color1', 'color2', 'image', 'width', 'height']);
const POLE_R = 0.035;

/* ---------- textura da estampa (canvas) ---------- */
function paintFlag(canvas, p) {
  const w = canvas.width, h = canvas.height, g = canvas.getContext('2d');
  g.clearRect(0, 0, w, h);
  if (p.image) { // imagem importada: cobre toda a bandeira
    g.fillStyle = p.color1; g.fillRect(0, 0, w, h);
    const iw = p.image.naturalWidth || p.image.width, ih = p.image.naturalHeight || p.image.height;
    if (iw && ih) { const s = Math.max(w / iw, h / ih); g.drawImage(p.image, (w - iw * s) / 2, (h - ih * s) / 2, iw * s, ih * s); }
    return;
  }
  const c1 = p.color1, c2 = p.color2, n = Math.max(2, Math.round(p.stripes));
  g.fillStyle = c1; g.fillRect(0, 0, w, h);
  g.fillStyle = c2;
  switch (p.pattern) {
    case 'hstripes': for (let i = 1; i < n; i += 2) g.fillRect(0, (i * h) / n, w, h / n + 1); break;
    case 'vstripes': for (let i = 1; i < n; i += 2) g.fillRect((i * w) / n, 0, w / n + 1, h); break;
    case 'cross': { // cruz nórdica deslocada para o lado do mastro, com contorno na cor 1
      const cx = w * 0.36, t = h * 0.2, b = t * 0.42;
      g.fillRect(0, h / 2 - t / 2, w, t); g.fillRect(cx - t / 2, 0, t, h);
      g.fillStyle = c1; g.fillRect(0, h / 2 - b / 2, w, b); g.fillRect(cx - b / 2, 0, b, h);
      break;
    }
    case 'diagonal': { const bw = w * 0.22; g.beginPath(); g.moveTo(0, h); g.lineTo(bw, h); g.lineTo(w, 0); g.lineTo(w - bw, 0); g.closePath(); g.fill(); break; }
    case 'checker': {
      const cw = w / (n * 2), ch = h / n;
      for (let y = 0; y < n; y++) for (let x = 0; x < n * 2; x++) if ((x + y) % 2) g.fillRect(x * cw, y * ch, cw + 1, ch + 1);
      break;
    }
    case 'circle': g.beginPath(); g.arc(w / 2, h / 2, h * 0.3, 0, Math.PI * 2); g.fill(); break;
    case 'triangle': g.beginPath(); g.moveTo(0, 0); g.lineTo(w * 0.42, h / 2); g.lineTo(0, h); g.closePath(); g.fill(); break;
    default: break; // lisa
  }
}

// Trama do tecido: relevo fino (bump) repetido.
let weaveCanvas = null;
function weaveTexture() {
  if (!weaveCanvas) {
    weaveCanvas = document.createElement('canvas'); weaveCanvas.width = weaveCanvas.height = 32;
    const g = weaveCanvas.getContext('2d');
    for (let y = 0; y < 32; y += 4) for (let x = 0; x < 32; x += 4) {
      const over = ((x + y) / 4) % 2 === 0;
      const grad = over ? g.createLinearGradient(x, y, x + 4, y) : g.createLinearGradient(x, y, x, y + 4);
      grad.addColorStop(0, '#303030'); grad.addColorStop(0.5, '#f0f0f0'); grad.addColorStop(1, '#303030');
      g.fillStyle = grad; g.fillRect(x, y, 4, 4);
    }
  }
  const t = new THREE.CanvasTexture(weaveCanvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _s = new THREE.Vector3();
const normAngle = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export class FlagSystem {
  // register(root, label) coloca o grupo na cena/hierarquia; unregister(root) o remove; isCulled(root) pula a simulação fora da tela.
  constructor({ scene, register, unregister, isCulled }) {
    Object.assign(this, { scene, register, unregister, isCulled });
    this.flags = new Map(); // grupo raiz -> registro
    this.time = 0;
  }

  get count() { return this.flags.size; }
  params(root) { return this.flags.get(root)?.p || null; }
  has(root) { return this.flags.has(root); }

  create(params = {}) {
    const p = { ...defaultFlagParams(), ...params };
    const root = new THREE.Group();
    root.userData.isFlag = true;
    const rec = { root, p, cloth: null, yaw: 0, canvas: document.createElement('canvas'), tex: null, bump: null };
    // mastro: geometrias unitárias escaladas (assim o contorno de seleção, filho de cada malha, acompanha)
    const poleMat = new THREE.MeshStandardMaterial({ color: p.poleColor, metalness: 0.65, roughness: 0.32 });
    rec.poleMat = poleMat;
    rec.pole = new THREE.Mesh(new THREE.CylinderGeometry(POLE_R, POLE_R * 1.15, 1, 20), poleMat);
    rec.base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.06, 28), poleMat);
    rec.base.position.y = 0.03;
    rec.finial = new THREE.Mesh(new THREE.SphereGeometry(POLE_R * 2.1, 20, 14), new THREE.MeshStandardMaterial({ color: '#d4af37', metalness: 0.9, roughness: 0.25 }));
    root.add(rec.pole, rec.base, rec.finial);
    // tecido
    rec.mat = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, color: '#ffffff', metalness: 0 });
    rec.tex = new THREE.CanvasTexture(rec.canvas); rec.tex.colorSpace = THREE.SRGBColorSpace; rec.tex.anisotropy = 4;
    rec.bump = weaveTexture();
    rec.mat.map = rec.tex; rec.mat.bumpMap = rec.bump;
    this._applyMaterial(rec);
    this._rebuild(rec);
    this._paint(rec);
    this.flags.set(root, rec);
    this.register(root);
    // contorno do tecido (linha laranja/branca) entra no realce de seleção/hover do editor
    root.userData.outlines = root.userData.outlines || [];
    root.userData.outlines.push(rec.line);
    return root;
  }

  // ---------- construção ----------
  _rebuild(rec) {
    const { p } = rec;
    // altura mínima do mastro: o tecido (menos a folga) precisa caber nele
    const minPole = p.height + 0.25;
    if (p.poleHeight < minPole) p.poleHeight = minPole;
    const top = p.poleHeight - 0.08;
    rec.pole.scale.set(1, p.poleHeight, 1); rec.pole.position.y = p.poleHeight / 2;
    rec.finial.position.y = p.poleHeight + POLE_R * 1.2;
    rec.pole.visible = rec.base.visible = rec.finial.visible = p.poleVisible;
    rec.poleMat.color.set(p.poleColor);

    const { nx, ny } = gridFor(p.width, p.height);
    rec.cloth = new Cloth({ width: p.width, height: p.height, nx, ny, top, x0: p.poleVisible ? POLE_R + 0.004 : 0, pin: p.pin, poleRadius: POLE_R, poleHeight: p.poleHeight, hasPole: p.poleVisible });
    const c = rec.cloth;
    // malha
    if (rec.mesh) { rec.mesh.geometry.dispose(); rec.mesh.removeFromParent(); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(c.pos), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(c.n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const uv = new Float32Array(c.n * 2);
    for (let j = 0; j < c.rows; j++) for (let i = 0; i < c.cols; i++) { const k = c.idx(i, j) * 2; uv[k] = i / c.nx; uv[k + 1] = 1 - j / c.ny; }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(c.tris, 1));
    // caixa/esfera fixas e folgadas (o tecido se move): evita recortes errados no culling e no raycast
    const R = p.width * 1.2 + 0.2;
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(-R, 0, -R), new THREE.Vector3(R, p.poleHeight + 0.2, R));
    geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
    rec.mesh = new THREE.Mesh(geo, rec.mat);
    rec.mesh.userData.isCloth = true; rec.mesh.userData.noOutline = true; // sem contorno por casco (um plano não tem "lado de trás")
    rec.mesh.castShadow = true; rec.mesh.receiveShadow = true;
    rec.root.add(rec.mesh);
    if (rec.root.userData.selectableRoot) rec.mesh.userData.selectableRoot = rec.root.userData.selectableRoot;
    // contorno
    const old = rec.line;
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(c.ring.length * 3), 3).setUsage(THREE.DynamicDrawUsage));
    lg.boundingSphere = geo.boundingSphere.clone();
    rec.line = new THREE.LineLoop(lg, new THREE.LineBasicMaterial({ color: 0xff9f2e, depthTest: false, transparent: true }));
    rec.line.visible = old ? old.visible : false; rec.line.renderOrder = 10;
    rec.line.raycast = () => {}; rec.line.userData.isOutline = true; rec.line.frustumCulled = false;
    if (old) {
      rec.line.material.color.copy(old.material.color);
      const outs = rec.root.userData.outlines; const k = outs ? outs.indexOf(old) : -1; if (k >= 0) outs[k] = rec.line;
      old.geometry.dispose(); old.material.dispose(); old.removeFromParent();
    }
    rec.root.add(rec.line);
    this._pose(rec);
    // repetição da trama proporcional ao tamanho real do tecido
    rec.bump.repeat.set(p.width * 22, p.height * 22);
  }

  _paint(rec) {
    const { p } = rec;
    const cw = 512, ch = Math.max(128, Math.min(1024, Math.round(cw * p.height / p.width)));
    if (rec.canvas.width !== cw || rec.canvas.height !== ch) { rec.canvas.width = cw; rec.canvas.height = ch; }
    paintFlag(rec.canvas, p);
    rec.tex.needsUpdate = true;
    this._applyMaterial(rec);
  }

  _applyMaterial(rec) {
    const { p, mat } = rec;
    mat.roughness = 0.92 - 0.62 * p.shine;
    mat.sheen = p.shine; mat.sheenRoughness = 0.35;
    mat.sheenColor.set(p.color2 || '#ffffff').lerp(new THREE.Color('#ffffff'), 0.5);
    mat.bumpScale = 0.35 * p.weave;
    mat.envMapIntensity = 0.4 + 0.5 * p.shine;
    mat.needsUpdate = true;
  }

  // ---------- parâmetros ----------
  set(root, key, value) { this.setMany(root, { [key]: value }); }

  setMany(root, patch) {
    const rec = this.flags.get(root); if (!rec) return;
    const { p } = rec;
    let rebuild = false, paint = false, material = false;
    for (const [k, v] of Object.entries(patch)) {
      p[k] = v;
      if (k === 'fabric' && FABRICS[v] && !('weight' in patch)) Object.assign(p, pickFabric(v));
      if (REBUILD_KEYS.has(k)) rebuild = true;
      if (PAINT_KEYS.has(k)) paint = true;
      if (['shine', 'weave', 'color2', 'fabric', 'weight', 'stiffness'].includes(k)) material = true;
      if (k === 'poleColor') rec.poleMat.color.set(v);
    }
    if (rebuild) { this._rebuild(rec); paint = true; }
    if (paint) this._paint(rec); else if (material) this._applyMaterial(rec);
    return p;
  }

  resetCloth(root) { const rec = this.flags.get(root); if (rec) { rec.cloth.reset(); this._pose(rec); } }

  // Copia a bandeira (mesma configuração e imagem), ao lado da original.
  clone(root) {
    const rec = this.flags.get(root); if (!rec) return null;
    return this.create({ ...rec.p });
  }

  // ---------- ciclo de vida ----------
  forget(root) {
    const rec = this.flags.get(root); if (!rec) return;
    rec.tex.dispose(); rec.bump.dispose(); rec.mat.dispose();
    this.flags.delete(root);
  }
  reset() { for (const root of [...this.flags.keys()]) this.forget(root); }

  // ---------- simulação ----------
  _pose(rec) {
    const c = rec.cloth, pos = rec.mesh.geometry.attributes.position, lp = rec.line.geometry.attributes.position;
    pos.array.set(c.pos); pos.needsUpdate = true;
    rec.mesh.geometry.computeVertexNormals();
    for (let k = 0; k < c.ring.length; k++) { const s = c.ring[k] * 3; lp.setXYZ(k, c.pos[s], c.pos[s + 1], c.pos[s + 2]); }
    lp.needsUpdate = true;
    rec.mesh.rotation.y = rec.line.rotation.y = rec.yaw;
  }

  update(dt) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    for (const [root, rec] of this.flags) {
      const p = rec.p;
      if (!p.active || !root.visible || this.isCulled?.(root)) continue;
      const dts = dt * p.timeScale; if (dts <= 0) continue;
      root.updateWorldMatrix(true, false);
      root.matrixWorld.decompose(_v, _q, _s);
      const sc = Math.max(1e-3, Math.max(_s.x, _s.y, _s.z));
      _qi.copy(_q).invert();
      // vento (mundo -> espaço local do mastro)
      const a = THREE.MathUtils.degToRad(p.dir);
      const wl = _v.set(Math.cos(a), 0, Math.sin(a)).applyQuaternion(_qi);
      const speed = p.windOn ? p.wind : 0;
      // a bandeira gira em torno do mastro até ficar a favor do vento
      if (p.follow && p.windOn && speed > 0.2) {
        const target = -Math.atan2(wl.z, wl.x);
        const rate = (1 - Math.exp(-dts * (0.8 + speed * 0.25) / Math.sqrt(p.weight)));
        rec.yaw = normAngle(rec.yaw + normAngle(target - rec.yaw) * rate);
      }
      // vento e gravidade no referencial do tecido (já girado pelo yaw)
      const cy = Math.cos(rec.yaw), sy = Math.sin(rec.yaw);
      const wx = wl.x * speed / sc, wz = wl.z * speed / sc;
      const g = _s.set(0, -GRAVITY, 0).applyQuaternion(_qi).multiplyScalar(1 / sc);
      const ctl = {
        wx: wx * cy - wz * sy, wy: 0, wz: wx * sy + wz * cy,
        gx: g.x * cy - g.z * sy, gy: g.y, gz: g.x * sy + g.z * cy,
        weight: p.weight, stiffness: p.stiffness, turb: p.turb, gust: p.gust, wind: p.windOn && speed > 0
      };
      if (rec.cloth.advance(dts, ctl) > 0) this._pose(rec);
      else rec.mesh.rotation.y = rec.line.rotation.y = rec.yaw;
    }
  }
}
