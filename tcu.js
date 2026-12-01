// tcu.js — kit "TCU": titãs blocados no estilo dos morphs do TCU Recode (Roblox).
//
// Proporções das referências: cabeça pequena, torso curto com cintura mais estreita, BRAÇOS em laje
// (quase metade da largura do torso, chegando às coxas), pernas grossas coladas, tudo feito de
// camadas de placas com frestas escuras, orbes de luz em encaixes escuros e detalhes procedurais
// (aletas, placas, faixas de luz) espalhados por uma semente.
//
// Cada peça fica num osso do rig (rig.js), então o corpo inteiro obedece à pose FK/IK.
// `buildTcu` apaga e recria as peças a partir da configuração; os ossos não mudam.
import * as THREE from 'three';

export const TCU_DEFAULT = {
  preset: 'protoA', scale: 1,
  // cabeça
  headType: 'camera', headColor: '#26282c', headW: 1.3, headH: 1.05,
  lenses: 1, antennas: 0, antennaStyle: 'spike', topLight: true, ears: false,
  // torso
  torsoColor: '#2e3136', torsoW: 2.3, torsoH: 2.1, torsoD: 1.2, waist: 0.86,
  chestPlate: false, bellyPlate: false, backPanels: false, belt: false, coat: false, coatLen: 1.6,
  cores: 2, coreSize: 1, bellyLights: false, strips: 0,
  // ombros
  shoulderStyle: 'cylinder', shoulderSize: 1,
  // braços
  armColor: '#2a2c30', armLen: 3.2, armW: 1.2, armD: 1.05, armTiers: 3,
  cannons: false, claws: 0, cracks: false, crackDensity: 0.6, crackSeed: 3,
  // pernas
  legColor: '#25272b', legLen: 2.7, legW: 1.0, legD: 1.05, legTiers: 2,
  kneePlates: false, bootColor: '#1b1c20', bootLights: false,
  // detalhes procedurais
  detail: 0.3, detailSeed: 7,
  // brilho
  glowColor: '#19e6ff', glowIntensity: 2.5, halo: true, screenColor: '#ffffff'
};

// Predefinições feitas a partir das imagens de referência (só o que difere do padrão = Protótipo A).
export const TCU_PRESETS = {
  protoA: { label: 'Protótipo A', patch: {} },
  protoB: {
    label: 'Protótipo B',
    patch: {
      headW: 1.4, headH: 1.1, antennas: 2, antennaStyle: 'blade', topLight: false, ears: true,
      torsoW: 2.6, torsoH: 2.2, chestPlate: true, cores: 1, coreSize: 1.5, backPanels: true,
      shoulderStyle: 'pad', shoulderSize: 1.2, armW: 1.35, armD: 1.15, armLen: 3.3,
      legW: 1.1, legD: 1.1, detail: 0.55, glowColor: '#1f6bff'
    }
  },
  titanCamera: {
    label: 'Titan Câmera',
    patch: {
      headW: 1.5, headH: 1.15, lenses: 2, antennas: 4, antennaStyle: 'spike', topLight: false, ears: true,
      torsoW: 2.9, torsoH: 2.3, torsoD: 1.4, chestPlate: true, bellyPlate: true, backPanels: true,
      cores: 1, coreSize: 1.35, bellyLights: true, strips: 2,
      shoulderStyle: 'both', shoulderSize: 1.3,
      armW: 1.5, armD: 1.3, armLen: 3.4, cannons: true,
      legLen: 2.9, legW: 1.25, legD: 1.2, kneePlates: true, bootLights: true, bootColor: '#141518',
      detail: 0.9, glowColor: '#2a8bff', armColor: '#26282c', torsoColor: '#2c2e33'
    }
  },
  titanTv: {
    label: 'Titan TV',
    patch: {
      headType: 'tv', headW: 1.5, headH: 1.3, topLight: false,
      torsoColor: '#202125', armColor: '#26272b', legColor: '#1d1e21', bootColor: '#141517', headColor: '#1d1e21',
      torsoW: 2.6, torsoH: 2.2, belt: true, coat: true, coatLen: 1.9,
      cracks: true, crackDensity: 0.8, cores: 1, coreSize: 0.6,
      shoulderStyle: 'pad', shoulderSize: 1.1, armW: 1.35, armD: 1.15, armLen: 3.3, claws: 2,
      legW: 1.1, detail: 0.35, glowColor: '#ff8a1a', glowIntensity: 2.8
    }
  }
};

export const TCU_ARM_PARTS = ['Cabeça', 'Torso', 'Ombros', 'Braços', 'Pernas', 'Detalhes', 'Brilho'];

// Medidas do rig a partir da configuração.
export function tcuDims(c) {
  return {
    legLen: c.legLen, footH: 0.45, pelvisH: 0.6, torsoW: c.torsoW, torsoH: c.torsoH, torsoD: c.torsoD,
    neckLen: 0.3, armLen: c.armLen, armThick: c.armW, armD: c.armD, legThick: c.legW, legD: c.legD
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

/* ---------------- construtor das peças ---------------- */
export function buildTcu(cfg, rig) {
  const c = { ...TCU_DEFAULT, ...cfg };
  const d = rig.dims;
  const mats = new Map();
  const PI = Math.PI;

  const body = (color, k = 1) => {
    const key = 'b' + color + k;
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(k), roughness: 0.55, metalness: 0.28 }));
    return mats.get(key);
  };
  const glow = (color = c.glowColor, k = 1) => {
    const key = 'g' + color + k;
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.25), emissive: new THREE.Color(color), emissiveIntensity: c.glowIntensity * k, roughness: 0.4, metalness: 0, side: THREE.DoubleSide }));
    return mats.get(key);
  };
  const screen = () => glow(c.screenColor, 0.7);
  const trim = () => body('#8c929b');
  const dark = () => body('#0c0d0f');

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
  const box = (key, w, h, dd, mat, x, y, z, rx, ry, rz) => add(key, new THREE.BoxGeometry(w, h, dd), mat, x, y, z, rx, ry, rz);
  const cyl = (key, rt, rb, h, mat, x, y, z, rx, ry, rz, seg = 20) => add(key, new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z, rx, ry, rz);
  const orb = (key, r, mat, x, y, z, sx = 1, sy = 1, sz = 1) => add(key, new THREE.SphereGeometry(r, 20, 14), mat, x, y, z, 0, 0, 0, sx, sy, sz);

  // halo: esfera aditiva translúcida (não entra em contornos nem na seleção)
  const halo = (key, r, x, y, z) => {
    if (!c.halo) return;
    const k = 'h' + c.glowColor;
    if (!mats.has(k)) mats.set(k, new THREE.MeshBasicMaterial({ color: c.glowColor, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }));
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mats.get(k));
    m.position.set(x, y, z);
    m.userData.halo = true;
    m.castShadow = false; m.receiveShadow = false;
    m.raycast = () => {};
    rig.parts[key].add(m);
  };
  // orbe de luz num encaixe escuro (círculo virado para +Z)
  const core = (key, r, x, y, z) => {
    cyl(key, r * 1.4, r * 1.55, 0.14, dark(), x, y, z - 0.03, PI / 2, 0, 0, 28);
    orb(key, r, glow(), x, y, z + 0.03, 1, 1, 0.55);
    halo(key, r * 2.3, x, y, z + 0.1);
  };
  // pilha de placas (camadas com frestas escuras), de yTop para baixo
  const KINDS = [1, 0.84, 1.08, 0.9];
  const stack = (key, cx, yTop, w, h, dd, n, color, { z = 0, flare = 0 } = {}) => {
    n = Math.max(1, Math.round(n));
    const bh = h / n, gap = Math.min(0.03, bh * 0.14);
    box(key, w * 0.9, h * 0.98, dd * 0.9, dark(), cx, yTop - h / 2, z);
    for (let i = 0; i < n; i++) {
      const g = flare * (n > 1 ? i / (n - 1) : 0);
      box(key, w * (1 + g), bh - gap, dd * (1 + g * 0.6), body(color, KINDS[i % KINDS.length]), cx, yTop - bh * (i + 0.5), z);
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
  const AW = c.armW, AD = c.armD;
  const LW = Math.min(c.legW, W * 0.5 - 0.03), LD = c.legD;
  const aw1 = AW * 0.96;
  const sd = c.detailSeed;
  const fChest = D * (c.chestPlate ? 0.58 : 0.5);

  /* ---------- quadril ---------- */
  box('hips', W * 0.96, d.pelvisH + 0.3, D * 0.92, body(c.legColor, 1.05), 0, (d.pelvisH - 0.3) / 2, 0);
  for (const s of [1, -1]) box('hips', 0.16, 0.55, D * 0.8, body(c.legColor, 0.8), s * (W * 0.48 + 0.03), 0.05, 0);
  if (c.belt) {
    box('hips', W * 1.0, 0.22, D * 0.98, body('#111214'), 0, d.pelvisH - 0.1, 0);
    box('hips', 0.42, 0.3, 0.09, trim(), 0, d.pelvisH - 0.1, D * 0.5 + 0.02);
    for (const x of [-0.1, 0, 0.1]) box('hips', 0.035, 0.16, 0.04, dark(), x, d.pelvisH - 0.1, D * 0.5 + 0.075);
  }
  if (c.coat) {
    const len = c.coatLen, zf = Math.max(D, LD) * 0.5 + 0.1, top = d.pelvisH - 0.15;
    for (const s of [1, -1]) {
      box('hips', W * 0.4, len, 0.1, body(c.torsoColor, 0.95), s * W * 0.24, top - len / 2, zf);
      box('hips', W * 0.4, 0.07, 0.13, trim(), s * W * 0.24, top - len + 0.035, zf);
    }
    box('hips', W * 0.9, len, 0.1, body(c.torsoColor, 0.9), 0, top - len / 2, -zf);
  }

  /* ---------- torso ---------- */
  const chestH = H * 0.64, absH = H * 0.44;
  box('spine', W, chestH, D, body(c.torsoColor), 0, H - chestH / 2, 0);
  box('spine', W * c.waist, absH, D * 0.9, body(c.torsoColor, 0.85), 0, absH / 2, 0);
  box('spine', W * 1.01, 0.18, D * 1.02, body(c.torsoColor, 1.15), 0, H - 0.09, 0);
  if (c.chestPlate) {
    box('spine', W * 0.92, H * 0.34, D * 1.14, body(c.torsoColor, 1.05), 0, H * 0.76, 0);
    box('spine', W * 0.72, H * 0.2, D * 1.18, body(c.torsoColor, 0.9), 0, H * 0.5, 0);
  } else {
    for (const s of [1, -1]) box('spine', 0.05, H * 0.7, 0.04, dark(), s * W * 0.17, H * 0.55, D * 0.5 + 0.005);
  }
  if (c.bellyPlate) box('spine', W * c.waist * 0.82, H * 0.3, D * 1.0, body('#222428'), 0, H * 0.2, 0);

  const spots = c.headType === 'tv' ? [[0, 0.9, 1]] : [[0, 0.8, 1], [0, 0.44, 0.74], [0.2, 0.26, 0.4]];
  for (let i = 0; i < Math.min(spots.length, Math.max(0, Math.round(c.cores))); i++) {
    const [fx, fy, k] = spots[i];
    core('spine', 0.3 * c.coreSize * k, fx * W * 0.5, H * fy, fChest);
  }
  if (c.bellyLights) for (const s of [1, -1]) box('spine', 0.34, 0.1, 0.08, glow(), s * W * 0.27, H * 0.26, D * 0.5 + 0.06);
  for (let i = 0; i < Math.round(c.strips); i++) {
    for (const s of [1, -1]) box('spine', 0.3, 0.06, 0.06, glow(), s * W * 0.38, H * 0.86 - i * 0.18, fChest + 0.02);
  }
  if (c.cracks) {
    const y0 = H * 0.36, y1 = H - 0.2;
    crack('spine', { x0: 0.2, x1: W / 2 - 0.1, y0, y1 }, fChest + 0.02, 0);
    crack('spine', { x0: -(W / 2 - 0.1), x1: -0.2, y0, y1 }, fChest + 0.02, 17);
  }
  if (c.backPanels) {
    for (const s of [1, -1]) {
      box('spine', W * 0.36, H * 0.85, 0.14, body(c.torsoColor, 0.8), s * W * 0.3, H * 0.52, -D * 0.5 - 0.12, 0, s * 0.3, 0);
      box('spine', W * 0.18, H * 0.5, 0.1, body(c.torsoColor, 1.1), s * W * 0.4, H * 0.55, -D * 0.5 - 0.22, 0, s * 0.3, 0);
    }
  }
  // detalhes nas laterais do peito e da barriga
  const sideA = W * 0.2, sideB = W / 2 - 0.1;
  const yLow = c.chestPlate ? H * 0.06 : H * 0.1;
  const yHigh = c.chestPlate ? H * 0.4 : H * 0.62;
  for (const s of [1, -1]) {
    const lo = s > 0 ? sideA : -sideB, hi = s > 0 ? sideB : -sideA;
    greeble('spine', 'z', 1, lo, hi, yLow, yHigh, D * 0.46, 5, sd + (s > 0 ? 0 : 11), c.torsoColor);
    greeble('spine', 'z', -1, lo, hi, H * 0.15, H * 0.85, D * 0.5, 5, sd + 41 + (s > 0 ? 0 : 5), c.torsoColor);
  }

  /* ---------- ombros (fixos no torso) ---------- */
  const sh = c.shoulderStyle, ss = c.shoulderSize;
  if (sh !== 'none') {
    for (const s of [1, -1]) {
      const x = s * (W / 2 + AW / 2);
      if (sh === 'pad' || sh === 'both') {
        box('spine', AW * 1.32 * ss, AW * 0.3 * ss, AD * 1.2 * ss, body(c.torsoColor, 1.1), x + s * AW * 0.1, H + AW * 0.06, 0, 0, 0, -s * 0.12);
        box('spine', AW * 1.0 * ss, AW * 0.16 * ss, AD * 0.9 * ss, body(c.torsoColor, 0.85), x + s * AW * 0.05, H + AW * 0.26 * ss, 0, 0, 0, -s * 0.12);
      }
      if (sh === 'cylinder' || sh === 'both') {
        const y0 = H + (sh === 'both' ? AW * 0.3 * ss : 0.02);
        cyl('spine', AW * 0.3 * ss, AW * 0.34 * ss, 0.34 * ss, body(c.armColor, 0.9), x, y0 + 0.17 * ss, 0);
        cyl('spine', AW * 0.2 * ss, AW * 0.24 * ss, 0.18 * ss, body(c.armColor, 1.25), x, y0 + 0.43 * ss, 0);
      }
    }
  }

  /* ---------- pescoço e cabeça ---------- */
  cyl('neck', 0.26, 0.32, d.neckLen + 0.2, body('#17181b'), 0, d.neckLen / 2, 0);
  buildHead(c, d, { box, cyl, orb, add, body, glow, screen, trim, dark, halo });

  /* ---------- braços ---------- */
  const ovh = AW * 0.5, rHinge = Math.min(AW, AD) * 0.4;
  for (const [limb, s] of [['armL', 1], ['armR', -1]]) {
    const [kUp, kLo, kHand] = [limb + '_up', limb + '_lo', limb + '_hand'];
    stack(kUp, 0, ovh, aw1, d.upper + ovh, AD, c.armTiers, c.armColor);
    cyl(kLo, rHinge, rHinge, aw1 * 1.03, body('#17181b'), 0, 0, 0, 0, 0, PI / 2);
    stack(kLo, 0, 0.05, aw1 * 1.04, d.fore + 0.05, AD * 1.04, c.armTiers, c.armColor, { flare: 0.06 });
    if (c.cracks) {
      crack(kUp, { x0: -aw1 / 2 + 0.1, x1: aw1 / 2 - 0.1, y0: -d.upper + 0.15, y1: ovh - 0.2 }, AD / 2 + 0.015, s < 0 ? 17 : 5);
      crack(kLo, { x0: -aw1 / 2 + 0.1, x1: aw1 / 2 - 0.1, y0: -d.fore + 0.15, y1: -0.05 }, AD * 0.52 + 0.015, s < 0 ? 29 : 23);
    }
    if (c.cannons) {
      cyl(kLo, AW * 0.17, AW * 0.2, d.fore * 0.95, body('#17181b'), s * aw1 * 0.6, -d.fore * 0.5, 0);
      cyl(kLo, AW * 0.15, AW * 0.15, 0.06, glow(), s * aw1 * 0.6, -d.fore * 0.98, 0);
    }
    const sx = s * (aw1 / 2);
    greeble(kUp, 'x', s, -AD * 0.36, AD * 0.36, -d.upper + 0.25, ovh - 0.3, aw1 / 2, 5, sd + 70 + (s > 0 ? 0 : 7), c.armColor);
    greeble(kLo, 'x', s, -AD * 0.36, AD * 0.36, -d.fore + 0.2, -0.2, aw1 * 0.52, 4, sd + 90 + (s > 0 ? 0 : 7), c.armColor);
    box(kHand, aw1 * 0.86, AW * 0.6, AD * 0.86, body('#17181b'), 0, -AW * 0.3, 0);
    box(kHand, aw1 * 0.9, 0.1, AD * 0.9, body(c.armColor, 1.2), 0, -0.02, 0);
    const n = Math.min(4, Math.max(0, Math.round(c.claws)));
    for (let i = 0; i < n; i++) {
      const off = i - (n - 1) / 2;
      add(kHand, new THREE.ConeGeometry(0.1, 1.1, 4), glow(), s * aw1 * 0.34, -AW * 0.6 - 0.45, off * 0.34, PI, 0, s * 0.14, 0.7, 1, 1);
    }
    void sx;
  }

  /* ---------- pernas ---------- */
  const rKnee = Math.min(LW, LD) * 0.4;
  for (const [limb, s] of [['legL', 1], ['legR', -1]]) {
    const [kUp, kLo, kFoot] = [limb + '_up', limb + '_lo', limb + '_foot'];
    stack(kUp, 0, 0.06, LW, d.thigh + 0.06, LD, c.legTiers, c.legColor);
    cyl(kLo, rKnee, rKnee, LW * 1.02, body('#17181b'), 0, 0, 0, 0, 0, PI / 2);
    stack(kLo, 0, 0.04, LW * 0.97, d.shin + 0.04, LD * 0.97, 3, c.legColor, { flare: 0.08 });
    if (c.kneePlates) {
      box(kLo, LW * 0.86, 0.55, 0.24, body('#202226'), 0, 0.02, LD * 0.5 + 0.05);
      box(kLo, LW * 0.6, 0.14, 0.3, body('#2a2c31'), 0, 0.34, LD * 0.5 + 0.05);
    }
    if (c.bootLights) for (const x of [-LW * 0.22, LW * 0.22]) box(kLo, 0.1, 0.07, 0.06, glow('#ffffff'), x, -d.shin + 0.28, LD * 0.52 + 0.02);
    greeble(kUp, 'z', 1, -LW * 0.34, LW * 0.34, -d.thigh + 0.2, -0.15, LD / 2, 4, sd + 130 + (s > 0 ? 0 : 9), c.legColor);
    box(kFoot, LW * 1.08, d.footH, LD * 1.55, body(c.bootColor), 0, -d.footH / 2, LD * 0.28);
    box(kFoot, LW * 1.0, d.footH * 0.55, 0.3, body(c.bootColor, 1.3), 0, -d.footH * 0.72, LD * 1.0);
  }
  rig.root.updateMatrixWorld(true);
  return { materials: [...mats.values()], meshes, deg: PI / 180 };
}

/* ---------------- cabeças ---------------- */
function buildHead(c, d, k) {
  const { box, cyl, orb, add, body, glow, screen, trim, dark, halo } = k;
  const PI = Math.PI;
  const hw = c.headW, hh = c.headH, hd = hw, hc = body(c.headColor);

  if (c.headType === 'tv') {
    const tvW = hw * 1.1, tvH = hh * 1.7, depth = 0.7;
    box('head', tvW, tvH, depth, hc, 0, tvH / 2, 0);
    box('head', tvW * 0.8, tvH * 0.7, 0.06, screen(), 0, tvH * 0.62, depth / 2 + 0.02);
    box('head', tvW * 0.86, tvH * 0.2, 0.1, body(c.headColor, 1.25), 0, tvH * 0.1, depth / 2 + 0.02);
    for (const s of [1, -1]) box('head', 0.17, tvH * 1.04, 0.26, glow(), s * (tvW / 2 - 0.02), tvH * 0.52, 0.02);
    box('head', tvW + 0.28, 0.17, 0.26, glow(), 0, tvH + 0.02, 0.02);
    box('head', tvW * 0.7, hh * 0.3, depth * 0.7, body(c.headColor, 0.8), 0, tvH * 0.4, -depth / 2 - 0.15);
    return;
  }
  if (c.headType === 'speaker') {
    const sh = hh * 1.3, sw = hw * 1.2;
    box('head', sw, sh, hw, hc, 0, sh / 2, 0);
    cyl('head', sw * 0.34, sw * 0.28, 0.12, body('#0d0e10'), 0, sh * 0.34, hw / 2 + 0.04, PI / 2, 0, 0, 28);
    add('head', new THREE.TorusGeometry(sw * 0.36, 0.05, 10, 32), glow(), 0, sh * 0.34, hw / 2 + 0.06);
    cyl('head', sw * 0.18, sw * 0.14, 0.1, body('#0d0e10'), 0, sh * 0.78, hw / 2 + 0.03, PI / 2, 0, 0, 24);
    add('head', new THREE.TorusGeometry(sw * 0.2, 0.04, 8, 24), glow(), 0, sh * 0.78, hw / 2 + 0.05);
    return;
  }

  // câmera
  box('head', hw, hh, hd, hc, 0, hh / 2, 0);
  box('head', hw * 0.86, hh * 0.86, hd * 0.5, body(c.headColor, 0.8), 0, hh * 0.52, -hd / 2 - hd * 0.18);
  box('head', hw * 1.04, 0.12, hd * 1.04, body(c.headColor, 1.25), 0, hh - 0.06, 0);
  box('head', hw * 0.72, hh * 0.7, 0.2, body('#17181b'), 0, hh * 0.46, hd / 2 + 0.08);
  cyl('head', hw * 0.24, hw * 0.27, 0.3, body('#0e0f11'), 0, hh * 0.46, hd / 2 + 0.28, PI / 2, 0, 0, 28);
  add('head', new THREE.TorusGeometry(hw * 0.26, 0.035, 8, 28), trim(), 0, hh * 0.46, hd / 2 + 0.43);
  cyl('head', hw * 0.19, hw * 0.19, 0.05, glow(), 0, hh * 0.46, hd / 2 + 0.45, PI / 2, 0, 0, 28);
  halo('head', hw * 0.5, 0, hh * 0.46, hd / 2 + 0.5);
  if (c.lenses >= 2) {
    orb('head', hw * 0.07, glow(), 0, hh * 0.86, hd / 2 + 0.01, 1, 1, 0.6);
    halo('head', hw * 0.2, 0, hh * 0.86, hd / 2 + 0.06);
  }
  if (c.ears) for (const s of [1, -1]) {
    box('head', 0.26, hh * 0.62, hd * 0.55, body('#1b1c1f'), s * (hw / 2 + 0.13), hh * 0.48, 0);
    box('head', 0.08, hh * 0.3, hd * 0.3, body('#2c2e33'), s * (hw / 2 + 0.3), hh * 0.5, 0);
  }
  if (c.topLight) {
    box('head', 0.1, 0.2, 0.1, body('#17181b'), -hw * 0.22, hh + 0.1, 0);
    box('head', 0.5, 0.5, 0.08, screen(), -hw * 0.22, hh + 0.4, 0, -0.3);
  }
  const n = Math.min(4, Math.max(0, Math.round(c.antennas)));
  const L = 1.5;
  for (let i = 0; i < n; i++) {
    const s = i % 2 ? -1 : 1, pair = Math.floor(i / 2);
    const tilt = (26 + pair * 20) * PI / 180, back = 0.12 + pair * 0.14;
    const bx = s * hw * 0.3, bz = -0.05 - pair * 0.3;
    const cx = bx + s * Math.sin(tilt) * L / 2, cy = hh + Math.cos(tilt) * L / 2, cz = bz - Math.sin(back) * L / 2;
    if (c.antennaStyle === 'blade') box('head', 0.12, L, 0.34, body('#cfd6df'), cx, cy, cz, -back, 0, -s * tilt);
    else add('head', new THREE.ConeGeometry(0.08, L, 8), body('#17181b'), cx, cy, cz, -back, 0, -s * tilt);
  }
}
