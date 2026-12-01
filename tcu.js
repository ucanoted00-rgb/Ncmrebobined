// tcu.js — kit "TCU": titãs modelados no estilo dos morphs do TCU Recode (Roblox).
//
// Cada morph (Protótipo A, Protótipo B, Titan Câmera, Titan TV) é montado com meshes chanfrados
// (placas com bisel, troncos de pirâmide, cilindros, lâminas) seguindo as proporções das fotos de referência:
//   • cabeça pequena (A) ou larga com "orelhas" (B / Câmera) ou TV paisagem (TV);
//   • torso curto, BRAÇOS em laje enormes e pernas de "calça" grossas e longas;
//   • núcleos de luz em encaixes escuros, pinos/ombreiras, canhões, rachaduras e lâminas brilhantes.
//
// Cada peça fica num osso do rig (rig.js), então o corpo inteiro obedece à pose FK/IK.
// `buildTcu` apaga e recria as peças a partir da configuração; os ossos não mudam.
import * as THREE from 'three';

export const TCU_DEFAULT = {
  preset: 'protoA', scale: 1,
  // cabeça
  headType: 'camera', headColor: '#1d1e21', headW: 1.25, headH: 0.95,
  headGlow: false, lenses: 1, antennas: 0, antennaStyle: 'spike', topLight: true, ears: false,
  // torso
  torsoColor: '#2b2d31', torsoW: 2.7, torsoH: 2.3, torsoD: 1.45, waist: 0.9,
  chestPlate: false, bellyPlate: false, backPanels: false, belt: false, coat: false, coatLen: 2.4,
  cores: 2, coreSize: 1, bellyLights: false, strips: 0,
  // ombros
  shoulderStyle: 'cylinder', shoulderSize: 1,
  // braços
  armStyle: 'slab', armColor: '#25272b', armLen: 4.2, armW: 1.8, armD: 1.35, armTiers: 2,
  cannons: false, claws: 0, cracks: false, crackDensity: 0.6, crackSeed: 3,
  // pernas
  legColor: '#232528', legLen: 4.2, legW: 1.5, legD: 1.5, legTiers: 2,
  kneePlates: false, bootColor: '#15161a', bootLights: false,
  // detalhes procedurais
  detail: 0.3, detailSeed: 7,
  // brilho
  glowColor: '#19e6ff', glowIntensity: 2.5, halo: true, screenColor: '#ffffff'
};

// Uma predefinição lista TUDO que define o morph (assim trocar de um para outro não herda nada do anterior).
const full = (p) => { const { preset, scale, ...rest } = { ...TCU_DEFAULT, ...p }; void preset; void scale; return rest; };

export const TCU_PRESETS = {
  protoA: { label: 'Protótipo A', patch: full({}) },
  protoB: {
    label: 'Protótipo B',
    patch: full({
      headW: 2.2, headH: 1.15, ears: true, antennas: 2, antennaStyle: 'blade', topLight: false,
      torsoColor: '#2a2c30', torsoW: 2.9, torsoH: 2.5, torsoD: 1.6, chestPlate: true, cores: 1, coreSize: 1.6, strips: 3,
      backPanels: true, shoulderStyle: 'pad', shoulderSize: 1.15,
      armColor: '#232529', armW: 1.9, armD: 1.5, armLen: 4.3,
      legLen: 4.1, legW: 1.6, legD: 1.6, legColor: '#222427', detail: 0.55, glowColor: '#1f6bff'
    })
  },
  titanCamera: {
    label: 'Titan Câmera',
    patch: full({
      headW: 2.7, headH: 1.2, headGlow: true, ears: true, antennas: 4, antennaStyle: 'spike', topLight: false,
      torsoColor: '#2a2c31', torsoW: 3.1, torsoH: 2.5, torsoD: 1.9, chestPlate: true, bellyPlate: true, backPanels: true,
      cores: 1, coreSize: 1.9, bellyLights: true, shoulderStyle: 'both', shoulderSize: 1.2,
      armStyle: 'armor', armColor: '#2a2c31', armW: 2.0, armD: 1.7, armLen: 4.4, cannons: true,
      legLen: 4.2, legW: 1.7, legD: 1.8, legColor: '#222428', kneePlates: true, bootLights: true, bootColor: '#17181b',
      detail: 0.9, glowColor: '#2a8bff'
    })
  },
  titanTv: {
    label: 'Titan TV',
    patch: full({
      headType: 'tv', headW: 2.6, headH: 1.55, headColor: '#17181a', topLight: false,
      torsoColor: '#202125', torsoW: 2.8, torsoH: 2.4, torsoD: 1.4, belt: true, coat: true, coatLen: 2.6, cores: 1, coreSize: 0.9,
      shoulderStyle: 'pad', shoulderSize: 1.1,
      armColor: '#2c2d31', armW: 1.8, armD: 1.3, armLen: 4.4, cracks: true, crackDensity: 0.85, claws: 1,
      legLen: 4.2, legW: 1.5, legD: 1.4, legColor: '#1f2023', bootColor: '#141517', detail: 0.25,
      glowColor: '#ff8a1a', glowIntensity: 2.8
    })
  }
};

export const TCU_ARM_PARTS = ['Cabeça', 'Torso', 'Ombros', 'Braços', 'Pernas', 'Detalhes', 'Brilho'];

// Medidas do rig a partir da configuração.
export function tcuDims(c) {
  return {
    legLen: c.legLen, footH: 0.45, pelvisH: 0.6, torsoW: c.torsoW, torsoH: c.torsoH, torsoD: c.torsoD,
    neckLen: 0.25, armLen: c.armLen, armThick: c.armW, armD: c.armD, legThick: c.legW, legD: c.legD,
    legX: c.legW / 2 + 0.04
  };
}

/* ---------------- rachaduras brilhantes (raios) ---------------- */
function rng(seed) {
  let a = (Math.floor(seed) * 2654435761) >>> 0 || 1;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Segmentos [x1, y1, x2, y2, largura] de rachaduras que descem de cima para baixo, dentro do retângulo.
export function crackSegments(rect, seed, density) {
  const rand = rng(seed), segs = [];
  const { x0, x1, y0, y1 } = rect;
  const roots = Math.max(1, Math.round(2 + 5 * density));
  const inside = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  const walk = (x, y, ang, steps, w, depth) => {
    for (let i = 0; i < steps; i++) {
      const len = 0.12 + rand() * 0.16;
      ang += (rand() - 0.5) * 1.1;
      const nx = x + Math.cos(ang) * len, ny = y + Math.sin(ang) * len;
      if (!inside(nx, ny)) return;
      segs.push([x, y, nx, ny, w]);
      x = nx; y = ny; w *= 0.93;
      if (depth < 2 && rand() < 0.22 * (0.5 + density)) walk(x, y, ang + (rand() < 0.5 ? -1 : 1) * (0.6 + rand() * 0.6), 2 + Math.floor(rand() * 4), w * 0.75, depth + 1);
    }
  };
  for (let i = 0; i < roots; i++) {
    const sx = x0 + (x1 - x0) * ((i + 0.3 + rand() * 0.4) / roots);
    walk(sx, y1, -Math.PI / 2 + (rand() - 0.5) * 0.8, 4 + Math.floor(rand() * 6 * (0.5 + density)), 0.075, 0);
  }
  return segs;
}

// Geometria única (quadrados achatados) para todas as rachaduras de um retângulo, no plano z = 0.
export function crackGeometry(segs) {
  const pos = [], nor = [];
  for (const [x1, y1, x2, y2, w] of segs) {
    const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1;
    const nx = (-dy / l) * w / 2, ny = (dx / l) * w / 2;
    const A = [x1 + nx, y1 + ny], B = [x1 - nx, y1 - ny], C = [x2 - nx, y2 - ny], D = [x2 + nx, y2 + ny];
    for (const p of [A, B, C, A, C, D]) { pos.push(p[0], p[1], 0); nor.push(0, 0, 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/* ---------------- geometrias modeladas ---------------- */
// Caixa com bisel (chanfro) nas arestas: w×h×d no total. Dá o brilho de "placa" que a caixa lisa não tem.
function bevelGeo(w, h, d, b) {
  b = Math.min(b, w * 0.45, h * 0.45, d * 0.45);
  const sw = Math.max(0.001, w - 2 * b), sh = Math.max(0.001, h - 2 * b), dp = Math.max(0.001, d - 2 * b);
  const s = new THREE.Shape();
  s.moveTo(-sw / 2, -sh / 2); s.lineTo(sw / 2, -sh / 2); s.lineTo(sw / 2, sh / 2); s.lineTo(-sw / 2, sh / 2); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: dp, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: 0, bevelSegments: 1, steps: 1, curveSegments: 1 });
  g.translate(0, 0, -dp / 2);
  return g;
}

// Tronco de pirâmide retangular (topo wt×dt, base wb×db), centrado; faces planas.
function frustumGeo(wt, dt, wb, db, h) {
  const y1 = h / 2, y0 = -h / 2;
  const T = [[-wt / 2, y1, -dt / 2], [wt / 2, y1, -dt / 2], [wt / 2, y1, dt / 2], [-wt / 2, y1, dt / 2]];
  const B = [[-wb / 2, y0, -db / 2], [wb / 2, y0, -db / 2], [wb / 2, y0, db / 2], [-wb / 2, y0, db / 2]];
  const quads = [[T[0], T[1], T[2], T[3]], [B[3], B[2], B[1], B[0]], [T[3], T[2], B[2], B[3]], [T[1], T[0], B[0], B[1]], [T[2], T[1], B[1], B[2]], [T[0], T[3], B[3], B[0]]];
  const pos = [];
  for (const q of quads) {
    const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4, cz = (q[0][2] + q[1][2] + q[2][2] + q[3][2]) / 4;
    const u = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], v = [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const out = n[0] * cx + n[1] * cy + n[2] * cz; // o centro do sólido é a origem
    const o = out >= 0 ? [q[0], q[1], q[2], q[3]] : [q[3], q[2], q[1], q[0]];
    for (const i of [0, 1, 2, 0, 2, 3]) pos.push(...o[i]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// Lâmina curva (pende para -Y, a ponta se abre para +X), no plano XY, com espessura em Z.
function bladeGeo(len, wid, bend, thick) {
  const N = 10, L = [], R = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, y = -len * t, x = bend * t * t, w = wid * 0.5 * (1 - Math.pow(t, 1.6)) + 0.012;
    L.push([x - w, y]); R.push([x + w * 0.35, y]);
  }
  const s = new THREE.Shape();
  s.moveTo(L[0][0], L[0][1]);
  for (let i = 1; i <= N; i++) s.lineTo(L[i][0], L[i][1]);
  for (let i = N; i >= 0; i--) s.lineTo(R[i][0], R[i][1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, steps: 1 });
  g.translate(0, 0, -thick / 2);
  return g;
}

let haloTex = null;
function getHaloTex() {
  if (haloTex || typeof document === 'undefined') return haloTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.28, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  haloTex = new THREE.CanvasTexture(cv);
  return haloTex;
}

/* ---------------- construtor das peças ---------------- */
export function buildTcu(cfg, rig) {
  const c = { ...TCU_DEFAULT, ...cfg };
  const d = rig.dims;
  const mats = new Map(), geos = new Map();
  const PI = Math.PI;
  const r3 = (n) => Math.round(n * 1000) / 1000;
  const G = (key, make) => { if (!geos.has(key)) geos.set(key, make()); return geos.get(key); };

  const body = (color, k = 1) => {
    const key = 'b' + color + k;
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(k), roughness: 0.5, metalness: 0.32 }));
    return mats.get(key);
  };
  const glow = (color = c.glowColor, k = 1) => {
    const key = 'g' + color + k;
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.25), emissive: new THREE.Color(color), emissiveIntensity: c.glowIntensity * k, roughness: 0.4, metalness: 0, side: THREE.DoubleSide }));
    return mats.get(key);
  };
  const screen = () => glow(c.screenColor, 0.7);
  const trim = () => body('#8c929b');
  const steel = () => body('#5b5f67');
  const dark = () => body('#08090a');

  const meshes = [];
  const add = (key, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.scale.set(sx, sy, sz);
    m.userData.part = true;
    rig.parts[key].add(m);
    meshes.push(m);
    return m;
  };
  const box = (key, w, h, dd, mat, x, y, z, rx, ry, rz) => add(key, G('x' + [w, h, dd].map(r3), () => new THREE.BoxGeometry(w, h, dd)), mat, x, y, z, rx, ry, rz);
  // placa com bisel
  const pb = (key, w, h, dd, mat, x, y, z, b = 0.07, rx, ry, rz) => add(key, G('p' + [w, h, dd, b].map(r3), () => bevelGeo(w, h, dd, b)), mat, x, y, z, rx, ry, rz);
  const fr = (key, wt, dt, wb, db, h, mat, x, y, z, rx, ry, rz) => add(key, G('f' + [wt, dt, wb, db, h].map(r3), () => frustumGeo(wt, dt, wb, db, h)), mat, x, y, z, rx, ry, rz);
  const cyl = (key, rt, rb, h, mat, x, y, z, rx, ry, rz, seg = 20) => add(key, G('c' + [rt, rb, h, seg].map(r3), () => new THREE.CylinderGeometry(rt, rb, h, seg)), mat, x, y, z, rx, ry, rz);
  const orb = (key, r, mat, x, y, z, sx = 1, sy = 1, sz = 1) => add(key, G('o' + r3(r), () => new THREE.SphereGeometry(r, 20, 14)), mat, x, y, z, 0, 0, 0, sx, sy, sz);
  const ring = (key, R, t, mat, x, y, z, rx, ry, rz) => add(key, G('r' + [R, t].map(r3), () => new THREE.TorusGeometry(R, t, 8, 28)), mat, x, y, z, rx, ry, rz);
  const blade = (key, len, wid, bend, thick, mat, x, y, z, rx, ry, rz, sx = 1) => {
    const m = add(key, G('bl' + [len, wid, bend, thick].map(r3), () => bladeGeo(len, wid, bend, thick)), mat, x, y, z, rx, ry, rz);
    m.scale.x = sx;
    return m;
  };

  // halo: brilho suave (sprite aditivo com degradê) — não entra em contornos nem na seleção
  const halo = (key, r, x, y, z) => {
    const tex = c.halo ? getHaloTex() : null;
    if (!tex) return;
    const k = 'h' + c.glowColor;
    if (!mats.has(k)) mats.set(k, new THREE.SpriteMaterial({ map: tex, color: c.glowColor, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
    const m = new THREE.Sprite(mats.get(k));
    m.position.set(x, y, z);
    m.scale.set(r * 2.6, r * 2.6, 1);
    m.userData.halo = true;
    m.raycast = () => {};
    rig.parts[key].add(m);
  };
  // orbe de luz num encaixe escuro com aro (círculo virado para +Z)
  const core = (key, r, x, y, z) => {
    cyl(key, r * 1.42, r * 1.55, 0.16, dark(), x, y, z - 0.03, PI / 2, 0, 0, 28);
    ring(key, r * 1.28, 0.045, body('#383b41'), x, y, z + 0.06);
    orb(key, r, glow(), x, y, z + 0.04, 1, 1, 0.55);
    halo(key, r * 1.9, x, y, z + 0.14);
  };
  // pilha de placas (camadas chanfradas com frestas escuras), de yTop para baixo
  const KINDS = [1, 0.86, 1.08, 0.92], WTS = [1.2, 0.85, 1, 0.9, 1.1];
  const plates = (key, cx, yTop, w, h, dd, n, color, { z = 0, flare = 0, b = 0.07 } = {}) => {
    n = Math.max(1, Math.round(n));
    const ws = Array.from({ length: n }, (_, i) => WTS[i % WTS.length]), sum = ws.reduce((a, v) => a + v, 0);
    box(key, w * 0.9, h * 0.98, dd * 0.9, dark(), cx, yTop - h / 2, z);
    let y = yTop;
    for (let i = 0; i < n; i++) {
      const bh = h * ws[i] / sum, gap = Math.min(0.035, bh * 0.12), g = flare * (n > 1 ? i / (n - 1) : 0);
      pb(key, w * (1 + g), bh - gap, dd * (1 + g * 0.6), body(color, KINDS[i % KINDS.length]), cx, y - bh / 2, z, b);
      y -= bh;
    }
  };
  // detalhes procedurais numa face: aletas, placas e (se houver faixas) pequenos traços de luz
  const greeble = (key, axis, sign, a0, a1, b0, b1, off, n, seed, color) => {
    if (c.detail <= 0.02 || a1 <= a0 || b1 <= b0) return;
    const rand = rng(seed), count = Math.round(n * c.detail);
    for (let i = 0; i < count; i++) {
      const u = a0 + (a1 - a0) * rand(), v = b0 + (b1 - b0) * rand(), kind = rand();
      const put = (wa, hb, t, mat, uu = u, vv = v) => {
        if (axis === 'z') box(key, wa, hb, t, mat, uu, vv, sign * (off + t / 2));
        else box(key, t, hb, wa, mat, sign * (off + t / 2), vv, uu);
      };
      if (kind < 0.3) {
        const w = 0.26 + rand() * 0.2;
        for (let j = -1; j <= 1; j++) put(w, 0.035, 0.05, dark(), u, v + j * 0.08);
      } else if (kind < 0.92 || c.strips <= 0) {
        put(0.15 + rand() * 0.35, 0.08 + rand() * 0.18, 0.04 + rand() * 0.06, body(color, 0.7 + rand() * 0.7));
      } else {
        put(0.22 + rand() * 0.18, 0.045, 0.05, glow());
      }
    }
  };
  const crack = (key, rect, z, seedOff) => {
    const segs = crackSegments(rect, c.crackSeed + seedOff, c.crackDensity);
    if (!segs.length) return;
    add(key, crackGeometry(segs), glow(), 0, 0, z);
  };

  const { torsoW: W, torsoH: H, torsoD: D } = d;
  const AW = c.armW, AD = c.armD, aw1 = AW * 0.97;
  const LW = c.legW, LD = c.legD, LX = d.legX, PW = 2 * LX + LW;
  const sd = c.detailSeed;
  const armored = c.armStyle === 'armor';
  const tv = c.headType === 'tv';
  const fChest = D * (c.chestPlate ? 0.57 : 0.5);

  /* ---------- quadril (calça larga que sobe até o peito) ---------- */
  const hipH = d.pelvisH + 0.6;
  pb('hips', PW * 0.99, hipH, Math.max(D, LD) * 0.98, body(c.legColor, 1.05), 0, hipH / 2 - 0.3, 0, 0.09);
  if (armored) {
    for (const s of [1, -1]) {
      pb('hips', 0.32, 0.9, Math.max(D, LD) * 0.9, body('#34373d'), s * (PW / 2 + 0.05), 0.1, 0, 0.07);
      pb('hips', LW * 0.7, 0.34, 0.2, body('#34373d'), s * LX, d.pelvisH + 0.05, Math.max(D, LD) * 0.5 + 0.04, 0.05);
    }
  }
  if (c.coat) {
    const len = c.coatLen, zf = Math.max(D, LD) * 0.5 + 0.1, top = d.pelvisH - 0.2;
    for (const s of [1, -1]) {
      pb('hips', PW * 0.46, len, 0.14, body('#2a2b2f', 0.95), s * PW * 0.25, top - len / 2, zf, 0.04);
      pb('hips', PW * 0.46, 0.09, 0.18, body('#3a3c41'), s * PW * 0.25, top - len + 0.045, zf, 0.03);
      box('hips', 0.03, len * 0.9, 0.16, dark(), s * PW * 0.25, top - len / 2, zf);
    }
    pb('hips', PW * 0.95, len, 0.14, body('#232427'), 0, top - len / 2, -zf, 0.04);
  }

  /* ---------- torso ---------- */
  const chestH = H * 0.62, absH = H * 0.46;
  const lowerCol = armored ? c.torsoColor : c.legColor;
  pb('spine', W * c.waist, absH, D * 0.92, body(lowerCol, armored ? 0.85 : 1.0), 0, absH / 2, 0, 0.07);
  pb('spine', W, chestH, D, body(c.torsoColor), 0, H - chestH / 2, 0, 0.1);
  pb('spine', W * 1.01, 0.2, D * 1.02, body(c.torsoColor, 1.15), 0, H - 0.1, 0, 0.06);
  if (tv) {
    // peitoral estreito com frestas laterais e encaixe octogonal do núcleo
    for (const s of [1, -1]) box('spine', 0.05, H * 0.62, 0.04, dark(), s * W * 0.2, H * 0.62, D * 0.5 + 0.005);
    cyl('spine', 0.62, 0.7, 0.16, dark(), 0, H * 0.78, fChest - 0.03, PI / 2, PI / 8, 0, 8);
    box('spine', 0.03, 0.55, 0.04, glow(), 0, H * 0.78 + 0.62, fChest + 0.02);
  } else if (c.chestPlate) {
    // carcaça central do peito, mais alta que o resto (núcleo grande e faixas)
    pb('spine', W * 0.74, H * 0.5, D * 1.1, body(c.torsoColor, 0.78), 0, H * 0.68, 0, 0.09);
    pb('spine', W * 0.6, H * 0.18, D * 1.12, body(c.torsoColor, 1.05), 0, H * 0.3, 0, 0.07);
    cyl('spine', W * 0.2, W * 0.22, 0.2, dark(), 0, H * 0.74, D * 0.55 - 0.03, PI / 2, 0, 0, 28);
  } else {
    // Protótipo A: placa escura de gola onde ficam os orbes
    pb('spine', W * 0.62, H * 0.34, D * 1.05, body('#141517'), 0.05 * W, H * 0.78, 0, 0.07);
    for (const s of [1, -1]) box('spine', 0.05, H * 0.45, 0.04, dark(), s * W * 0.31, H * 0.42, D * 0.5 + 0.005);
  }
  if (c.bellyPlate) pb('spine', W * c.waist * 0.82, H * 0.32, D * 1.0, body('#202226'), 0, H * 0.22, 0, 0.07);
  // ombreiras de placa verde-oliva no topo do peito (Titan Câmera)
  if (armored) {
    for (const s of [1, -1]) {
      pb('spine', W * 0.36, 0.14, D * 0.92, body('#454c36'), s * W * 0.3, H + 0.05, 0, 0.05, 0, 0, -s * 0.1);
      pb('spine', W * 0.22, 0.1, D * 0.6, body('#555d44'), s * W * 0.34, H + 0.17, 0, 0.04, 0, 0, -s * 0.1);
    }
  }

  const spots = tv ? [[0, 0.78, 1]] : c.cores >= 2 ? [[0, 0.88, 0.85], [0.07, 0.6, 1.1], [0.2, 0.34, 0.4]] : [[0, 0.74, 1]];
  for (let i = 0; i < Math.min(spots.length, Math.max(0, Math.round(c.cores))); i++) {
    const [fx, fy, k] = spots[i];
    core('spine', 0.3 * c.coreSize * k, fx * W * 0.5, H * fy, fChest);
  }
  if (c.cores >= 2 && !tv && !c.chestPlate) box('spine', 0.1, 0.08, 0.08, glow(), W * 0.5 * 0.3, H * 0.62, fChest + 0.04); // faísca ao lado do 2º orbe
  if (c.bellyLights) for (const s of [1, -1]) {
    pb('spine', 0.55, 0.16, 0.12, dark(), s * W * 0.27, H * 0.16, D * 0.5 * 0.92 + 0.04, 0.03);
    box('spine', 0.42, 0.07, 0.08, glow(), s * W * 0.27, H * 0.16, D * 0.5 * 0.92 + 0.1);
  }
  // faixas de luz no peito: Protótipo B (barras horizontais sob o núcleo) ou laterais
  const stripN = Math.round(c.strips);
  if (c.chestPlate && !armored) {
    for (let i = 0; i < stripN; i++) box('spine', W * 0.26, 0.04, 0.05, glow('#cfe0ff', 0.9), 0, H * 0.5 - i * 0.1, D * 0.55 + 0.03);
    pb('spine', W * 0.3, H * 0.14, 0.1, body('#8d9096'), 0, H * 0.26, D * 0.5 + 0.07, 0.03);
  } else {
    for (let i = 0; i < stripN; i++) for (const s of [1, -1]) box('spine', 0.3, 0.06, 0.06, glow(), s * W * 0.38, H * 0.86 - i * 0.18, fChest + 0.02);
  }
  if (c.belt) {
    pb('spine', W * c.waist * 1.04, 0.24, D * 0.96, body('#101113'), 0, 0.22, 0, 0.04);
    pb('spine', 0.46, 0.34, 0.1, trim(), 0, 0.22, D * 0.5 + 0.02, 0.03);
    for (const x of [-0.08, 0.08]) box('spine', 0.04, 0.2, 0.04, dark(), x, 0.22, D * 0.5 + 0.075);
  }
  if (c.cracks) {
    const y0 = H * 0.3, y1 = H - 0.2;
    crack('spine', { x0: 0.3, x1: W / 2 - 0.1, y0, y1 }, fChest + 0.02, 0);
    crack('spine', { x0: -(W / 2 - 0.1), x1: -0.3, y0, y1 }, fChest + 0.02, 17);
  }
  if (c.backPanels) {
    for (const s of [1, -1]) {
      pb('spine', W * 0.36, H * 0.85, 0.16, body(c.torsoColor, 0.8), s * W * 0.3, H * 0.52, -D * 0.5 - 0.12, 0.05, 0, s * 0.3, 0);
      pb('spine', W * 0.18, H * 0.5, 0.12, body(c.torsoColor, 1.1), s * W * 0.4, H * 0.55, -D * 0.5 - 0.24, 0.04, 0, s * 0.3, 0);
    }
  }
  // detalhes nas laterais do peito e da barriga
  const sideA = W * 0.2, sideB = W / 2 - 0.1;
  const yLow = c.chestPlate ? H * 0.06 : H * 0.1, yHigh = c.chestPlate ? H * 0.4 : H * 0.62;
  for (const s of [1, -1]) {
    const lo = s > 0 ? sideA : -sideB, hi = s > 0 ? sideB : -sideA;
    greeble('spine', 'z', 1, lo, hi, yLow, yHigh, D * 0.46, 5, sd + (s > 0 ? 0 : 11), c.torsoColor);
    greeble('spine', 'z', -1, lo, hi, H * 0.15, H * 0.85, D * 0.5, 5, sd + 41 + (s > 0 ? 0 : 5), c.torsoColor);
  }

  /* ---------- ombros (fixos no torso) ---------- */
  const sh = c.shoulderStyle, ss = c.shoulderSize;
  if (sh !== 'none') {
    for (const s of [1, -1]) {
      if (sh === 'pad' || sh === 'both') {
        const x = s * (W / 2 + AW / 2);
        pb('spine', AW * 1.28 * ss, 0.32 * ss, AD * 1.16 * ss, body(c.torsoColor, 1.1), x + s * AW * 0.06, H + 0.1, 0, 0.09, 0, 0, -s * 0.12);
        pb('spine', AW * 0.95 * ss, 0.16 * ss, AD * 0.86 * ss, body(c.torsoColor, 0.85), x + s * AW * 0.02, H + 0.33 * ss, 0, 0.05, 0, 0, -s * 0.12);
      }
      if (sh === 'cylinder' || sh === 'both') {
        // pino com cúpula, no terço interno do topo do braço (como nas fotos)
        const x = s * (W / 2 + AW * (sh === 'both' ? 0.7 : 0.26));
        const y0 = H + (sh === 'both' ? 0.32 * ss : 0.02);
        cyl('spine', 0.4 * ss, 0.44 * ss, 0.34 * ss, body(c.armColor, 0.9), x, y0 + 0.17 * ss, 0, 0, 0, 0, 24);
        cyl('spine', 0.44 * ss, 0.44 * ss, 0.07, body('#0d0e10'), x, y0 + 0.2 * ss, 0, 0, 0, 0, 24);
        orb('spine', 0.4 * ss, body(c.armColor, 1.25), x, y0 + 0.34 * ss, 0, 1, 0.55, 1);
      }
    }
  }
  // cápsulas de canhão atrás/ao lado dos ombros (Titan Câmera): colunas altas com bandas e topo entalhado
  if (c.cannons) {
    for (const s of [1, -1]) {
      const x = s * (W / 2 + AW + 0.32), r = 0.46, top = H + 1.5, bot = H - 2.6, h = top - bot;
      cyl('spine', r, r * 1.05, h, body('#1b1c20'), x, bot + h / 2, -0.1, 0, 0, 0, 16);
      for (const f of [0.1, 0.35, 0.6, 0.86]) cyl('spine', r * 1.14, r * 1.14, 0.16, body('#34373d'), x, bot + h * f, -0.1, 0, 0, 0, 16);
      for (const sx of [-1, 1]) pb('spine', 0.26, 0.55, r * 1.5, body('#17181b'), x + sx * 0.28, top + 0.2, -0.1, 0.04);
      for (let i = 0; i < 2; i++) pb('spine', 0.22, 0.18, 0.1, body('#d6a200'), x - s * 0.1, bot + 0.8 + i * 0.3, r + 0.0 - 0.1 + 0.08, 0.03, 0, 0, s * 0.5);
    }
  }

  /* ---------- pescoço e cabeça ---------- */
  cyl('neck', 0.3, 0.38, d.neckLen + 0.25, body('#131416'), 0, d.neckLen / 2, 0);
  buildHead(c, d, { pb, box, cyl, orb, ring, add, body, glow, screen, trim, steel, dark, halo, blade });

  /* ---------- braços ---------- */
  const ovh = AW * 0.5, rHinge = Math.min(AW, AD) * 0.38;
  for (const [limb, s] of [['armL', 1], ['armR', -1]]) {
    const [kUp, kLo, kHand] = [limb + '_up', limb + '_lo', limb + '_hand'];
    const upH = d.upper + ovh, foH = d.fore;
    if (!armored) {
      // braço em LAJE: bloco único chanfrado por segmento, com frestas e um ressalto leve no topo
      pb(kUp, aw1, upH - 0.05, AD, body(c.armColor), 0, ovh - upH / 2 - 0.0, 0, 0.1);
      pb(kUp, aw1 * 1.02, 0.22, AD * 1.02, body(c.armColor, 1.18), 0, ovh - 0.11, 0, 0.06);
      for (const f of [0.34, 0.66]) box(kUp, aw1 * 1.005, 0.035, AD * 1.005, dark(), 0, ovh - upH * f, 0);
      cyl(kLo, rHinge, rHinge, aw1 * 1.03, body('#101113'), 0, 0, 0, 0, 0, PI / 2);
      fr(kLo, aw1 * 1.02, AD * 1.02, aw1 * 1.07, AD * 1.08, foH, body(c.armColor, 0.96), 0, -foH / 2 - 0.02, 0);
      for (const f of [0.38, 0.7]) box(kLo, aw1 * 1.07, 0.035, AD * 1.08, dark(), 0, -foH * f, 0);
      pb(kLo, aw1 * 1.09, 0.16, AD * 1.1, body(c.armColor, 1.25), 0, -foH + 0.06, 0, 0.05);
    } else {
      // braço BLINDADO (Titan Câmera): laje + placas cinza, ventilações hexagonais e pistões
      pb(kUp, aw1, upH - 0.05, AD, body(c.armColor, 0.95), 0, ovh - upH / 2, 0, 0.1);
      for (let i = 0; i < 3; i++) pb(kUp, aw1 * 0.94, 0.5, 0.26, body('#5a5e66', 1 - i * 0.12), 0, ovh - 0.5 - i * 0.62, AD * 0.5 + 0.07, 0.07);
      pb(kUp, aw1 * 1.0, 0.3, AD * 1.08, body('#454950'), 0, ovh - 0.15, 0, 0.07);
      for (const x of [-0.45, 0.45]) { box(kUp, 0.2, 0.05, 0.06, glow(), s * 0.0 + x, ovh - 0.05, AD * 0.5 + 0.12); }
      cyl(kLo, rHinge * 1.1, rHinge * 1.1, aw1 * 1.05, body('#17181b'), 0, 0, 0, 0, 0, PI / 2);
      fr(kLo, aw1 * 1.0, AD * 1.0, aw1 * 1.08, AD * 1.1, foH, body(c.armColor, 0.9), 0, -foH / 2 - 0.02, 0);
      for (const [gx, gy] of [[-0.36, 0.55], [0.36, 0.55], [-0.36, 1.4], [0.36, 1.4]]) {
        pb(kLo, 0.5, 0.62, 0.14, dark(), gx * aw1 / 0.8 * 0.8, -gy - 0.1, AD * 0.55 + 0.04, 0.04);
        pb(kLo, 0.34, 0.42, 0.1, body('#2e3036'), gx * aw1 / 0.8 * 0.8, -gy - 0.1, AD * 0.55 + 0.11, 0.03);
      }
      for (const sx of [-1, 1]) {
        cyl(kLo, 0.07, 0.07, foH * 0.8, body('#aab0ba'), sx * (aw1 / 2 + 0.1), -foH * 0.45, 0, 0, 0, 0, 10);
        orb(kLo, 0.11, body('#aab0ba'), sx * (aw1 / 2 + 0.1), -foH * 0.88, 0);
      }
      pb(kLo, aw1 * 1.1, 0.18, AD * 1.12, body('#454950'), 0, -foH + 0.06, 0, 0.05);
    }
    if (c.cracks) {
      crack(kUp, { x0: -aw1 / 2 + 0.1, x1: aw1 / 2 - 0.1, y0: -d.upper + 0.15, y1: ovh - 0.25 }, AD / 2 + 0.015, s < 0 ? 17 : 5);
      crack(kLo, { x0: -aw1 / 2 + 0.1, x1: aw1 / 2 - 0.1, y0: -d.fore + 0.2, y1: -0.1 }, AD * 0.54 + 0.015, s < 0 ? 29 : 23);
    }
    greeble(kUp, 'x', s, -AD * 0.36, AD * 0.36, -d.upper + 0.25, ovh - 0.3, aw1 / 2, 5, sd + 70 + (s > 0 ? 0 : 7), c.armColor);
    greeble(kLo, 'x', s, -AD * 0.36, AD * 0.36, -d.fore + 0.2, -0.2, aw1 * 0.52, 4, sd + 90 + (s > 0 ? 0 : 7), c.armColor);
    // mão: punho de bloco com a borda clara
    pb(kHand, aw1 * 0.88, AW * 0.62, AD * 0.88, body('#121316'), 0, -AW * 0.31, 0, 0.07);
    pb(kHand, aw1 * 0.92, 0.1, AD * 0.92, body(c.armColor, 1.2), 0, -0.02, 0, 0.03);
    // lâminas brilhantes curvas no lado de fora da mão (Titan TV)
    const n = Math.min(3, Math.max(0, Math.round(c.claws)));
    for (let i = 0; i < n; i++) {
      const zo = (i - (n - 1) / 2) * 0.32;
      pb(kHand, 0.2, 0.46, 0.34, body('#17181a'), s * (aw1 / 2 + 0.16), 0.02, zo, 0.04);
      ring(kHand, 0.1, 0.03, body('#2c2e33'), s * (aw1 / 2 + 0.3), 0.04, zo, 0, PI / 2, 0);
      blade(kHand, 3.0, 0.55, s * 0.4, 0.09, body('#26272b'), s * (aw1 / 2 + 0.3), 0.15, zo, 0, 0, 0, s);
      blade(kHand, 2.9, 0.12, s * 0.4, 0.1, glow(), s * (aw1 / 2 + 0.3) + s * 0.04, 0.13, zo, 0, 0, 0, s);
    }
  }

  /* ---------- pernas ---------- */
  const rKnee = Math.min(LW, LD) * 0.36;
  for (const [limb, s] of [['legL', 1], ['legR', -1]]) {
    const [kUp, kLo, kFoot] = [limb + '_up', limb + '_lo', limb + '_foot'];
    // coxa: bloco grosso de "calça" com vinco central; canela alarga para baixo
    pb(kUp, LW, d.thigh + 0.25, LD, body(c.legColor), 0, 0.25 / 2 - (d.thigh + 0.25) / 2 + 0.0, 0, 0.09);
    box(kUp, 0.03, d.thigh * 0.85, 0.02, dark(), 0, -d.thigh * 0.5, LD * 0.5 + 0.005);
    box(kUp, 0.03, d.thigh * 0.85, 0.02, dark(), 0, -d.thigh * 0.5, -LD * 0.5 - 0.005);
    cyl(kLo, rKnee, rKnee, LW * 1.03, body('#101113'), 0, 0, 0, 0, 0, PI / 2);
    fr(kLo, LW * 0.99, LD * 0.99, LW * 1.1, LD * 1.1, d.shin, body(c.legColor, 0.96), 0, -d.shin / 2 + 0.02, 0);
    pb(kLo, LW * 1.0, 0.1, LD * 1.0, body('#0d0e10'), 0, -0.05, 0, 0.02);
    if (c.kneePlates) {
      // joelheira grande em cunha + pistões brancos nas laterais
      pb(kLo, LW * 0.96, 0.95, 0.34, body('#3a3d43'), 0, 0.06, LD * 0.5 + 0.08, 0.1);
      pb(kLo, LW * 0.7, 0.2, 0.4, body('#5a5e66'), 0, 0.42, LD * 0.5 + 0.1, 0.05);
      for (const sx of [-1, 1]) {
        cyl(kLo, 0.06, 0.06, 1.7, body('#b7bdc7'), sx * (LW * 0.5 + 0.1), -0.55, LD * 0.2, 0, 0, 0, 10);
        orb(kLo, 0.11, body('#b7bdc7'), sx * (LW * 0.5 + 0.1), -1.42, LD * 0.2);
      }
    }
    if (c.bootLights) for (const x of [-LW * 0.2, LW * 0.2]) add(kLo, G('cone', () => new THREE.ConeGeometry(0.07, 0.12, 3)), glow('#ffffff'), x, -d.shin + 0.55, LD * 0.55 + 0.02, PI, 0, 0);
    greeble(kUp, 'z', 1, -LW * 0.34, LW * 0.34, -d.thigh + 0.2, -0.15, LD / 2, 4, sd + 130 + (s > 0 ? 0 : 9), c.legColor);
    pb(kFoot, LW * 1.1, d.footH, LD * 1.55, body(c.bootColor), 0, -d.footH / 2, LD * 0.28, 0.07);
    pb(kFoot, LW * 1.0, d.footH * 0.55, 0.3, body(c.bootColor, 1.3), 0, -d.footH * 0.72, LD * 1.0, 0.05);
  }
  rig.root.updateMatrixWorld(true);
  return { materials: [...mats.values()], meshes, deg: PI / 180 };
}

/* ---------------- cabeças ---------------- */
function buildHead(c, d, k) {
  const { pb, box, cyl, orb, ring, add, body, glow, screen, trim, steel, dark, halo, blade } = k;
  const PI = Math.PI;
  const hw = c.headW, hh = c.headH, hc = body(c.headColor);

  if (c.headType === 'tv') {
    // TV paisagem: moldura escura, tela branca, barras laterais brilhantes e base grossa
    const tvW = hw, tvH = hh, dep = 0.8;
    pb('head', tvW, tvH, dep, hc, 0, tvH / 2, 0, 0.1);
    pb('head', tvW * 0.62, tvH * 0.7, 0.5, body(c.headColor, 0.8), 0, tvH * 0.5, -dep / 2 - 0.2, 0.08);
    pb('head', tvW - 0.58, tvH * 0.7, 0.08, screen(), 0, tvH * 0.55, dep / 2 + 0.01, 0.06);
    pb('head', tvW * 0.96, tvH * 0.16, 0.14, body(c.headColor, 1.3), 0, tvH * 0.1, dep / 2 + 0.02, 0.04);
    for (const s of [1, -1]) pb('head', 0.26, tvH * 1.02, 0.34, glow(), s * (tvW / 2 - 0.13), tvH * 0.5, 0.02, 0.07);
    pb('head', tvW * 0.98, 0.14, 0.3, body(c.headColor, 1.2), 0, tvH - 0.03, 0.0, 0.04);
    halo('head', tvW * 0.7, 0, tvH * 0.55, dep / 2 + 0.2);
    return;
  }
  if (c.headType === 'speaker') {
    const sh = hh * 1.3, sw = hw * 1.2;
    pb('head', sw, sh, hw, hc, 0, sh / 2, 0, 0.08);
    cyl('head', sw * 0.34, sw * 0.28, 0.12, body('#0d0e10'), 0, sh * 0.34, hw / 2 + 0.04, PI / 2, 0, 0, 28);
    ring('head', sw * 0.36, 0.05, glow(), 0, sh * 0.34, hw / 2 + 0.06);
    cyl('head', sw * 0.18, sw * 0.14, 0.1, body('#0d0e10'), 0, sh * 0.78, hw / 2 + 0.03, PI / 2, 0, 0, 24);
    ring('head', sw * 0.2, 0.04, glow(), 0, sh * 0.78, hw / 2 + 0.05);
    return;
  }

  // câmera
  const hd = Math.min(Math.max(hw * 0.85, 1.0), 1.5);
  const cw = c.ears ? hw * 0.5 : hw; // largura do bloco central
  pb('head', cw, hh * (c.ears ? 1.1 : 1), hd, hc, 0, (hh * (c.ears ? 1.1 : 1)) / 2, 0, 0.08);
  pb('head', cw * 0.84, hh * 0.84, hd * 0.5, body(c.headColor, 0.8), 0, hh * 0.5, -hd / 2 - hd * 0.18, 0.06);
  pb('head', cw * 1.04, 0.12, hd * 1.04, body(c.headColor, 1.25), 0, hh * (c.ears ? 1.1 : 1) - 0.06, 0, 0.04);
  if (c.ears) {
    const ew = (hw - cw) / 2;
    for (const s of [1, -1]) {
      pb('head', ew, hh * 0.82, hd * 0.92, body(c.headColor, 0.95), s * (cw / 2 + ew / 2), hh * 0.42, 0, 0.07);
      pb('head', ew * 0.78, hh * 0.5, 0.08, body('#030303'), s * (cw / 2 + ew / 2), hh * 0.47, hd * 0.46 + 0.02, 0.03);
      pb('head', ew * 0.4, hh * 0.9, hd * 0.55, body('#1b1c1f'), s * (hw / 2 + ew * 0.1), hh * 0.46, -0.05, 0.05);
    }
  }
  if (c.headGlow) {
    // Titan Câmera: tela quadrada com orbe azul e aro claro, na face frontal alta
    pb('head', cw * 0.92, hh * 0.86, 0.22, body('#0a0b0d'), 0, hh * 0.62, hd / 2 + 0.08, 0.05);
    ring('head', cw * 0.25, 0.03, trim(), 0, hh * 0.62, hd / 2 + 0.2);
    orb('head', cw * 0.2, glow(), 0, hh * 0.62, hd / 2 + 0.2, 1, 1, 0.5);
    halo('head', cw * 0.5, 0, hh * 0.62, hd / 2 + 0.3);
  } else {
    // lente apagada: cano escuro com aro e vidro
    const lr = Math.min(cw * 0.22, 0.32);
    pb('head', cw * 0.74, hh * 0.72, 0.2, body('#121316'), 0, hh * 0.46, hd / 2 + 0.09, 0.05);
    cyl('head', lr, lr * 1.1, 0.34, body('#0b0c0e'), 0, hh * 0.46, hd / 2 + 0.3, PI / 2, 0, 0, 28);
    ring('head', lr * 1.08, 0.04, trim(), 0, hh * 0.46, hd / 2 + 0.47);
    cyl('head', lr * 0.8, lr * 0.8, 0.04, body('#05080c', 1), 0, hh * 0.46, hd / 2 + 0.48, PI / 2, 0, 0, 28);
    if (!c.ears) pb('head', cw * 0.34, hh * 0.42, hd * 0.5, body('#17181b'), cw * 0.38, hh * 0.5, hd * 0.16, 0.04); // caixa lateral do visor
  }
  if (c.topLight) {
    box('head', 0.1, 0.26, 0.1, body('#17181b'), -cw * 0.24, hh + 0.13, 0);
    pb('head', 0.52, 0.52, 0.07, screen(), -cw * 0.24, hh + 0.5, 0, 0.02, -0.3, 0.2, 0);
  }
  const n = Math.min(4, Math.max(0, Math.round(c.antennas)));
  if (c.antennaStyle === 'blade' && n > 0) {
    cyl('head', 0.28, 0.32, 0.5, body('#111214'), 0, hh * 1.1 + 0.25, -hd * 0.15, 0, 0, 0, 14); // "chapéu" central
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? -1 : 1, L = 1.9 - (i > 1 ? 0.5 : 0);
      pb('head', 0.12, L, 0.34, body('#cfd6df'), s * (cw * 0.5 + 0.2), hh * 1.05 + L * 0.42, -0.2, 0.03, -0.35, 0, -s * (0.45 + 0.15 * Math.floor(i / 2)));
    }
  } else if (n > 0) {
    // Titan Câmera: hastes finas abertas para trás e pequeno cilindro no topo
    const L = [2.0, 2.0, 1.2, 1.2];
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? -1 : 1, pair = Math.floor(i / 2), len = L[i];
      const tilt = (62 - pair * 38) * PI / 180, back = 0.18 + pair * 0.12;
      const bx = s * cw * (0.36 - pair * 0.14), bz = -0.05 - pair * 0.2, by = hh * 1.1 - 0.02;
      const cx = bx + s * Math.sin(tilt) * len / 2, cy = by + Math.cos(tilt) * len / 2, cz = bz - Math.sin(back) * len / 2;
      add('head', new THREE.CylinderGeometry(0.035, 0.07, len, 8), body('#131416'), cx, cy, cz, -back, 0, -s * tilt);
    }
    cyl('head', 0.14, 0.17, 0.5, body('#17181b'), cw * 0.34, hh * 1.1 + 0.25, -0.1, 0, 0, 0, 12);
  }
}
