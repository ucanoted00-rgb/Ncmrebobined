// tcu.js — kit "TCU": personagens blocados no estilo dos morphs do TCU Recode (Roblox).
//
// Cada peça é uma caixa/cilindro/esfera pendurada num osso do rig (rig.js), então o corpo inteiro
// obedece à pose FK/IK. `buildTcu` apaga e recria as peças a partir da configuração; os ossos não mudam.
import * as THREE from 'three';

export const TCU_DEFAULT = {
  preset: 'protoA', scale: 1,
  // cabeça
  headType: 'camera', headColor: '#2b2d31', headW: 1.3, headH: 1.1,
  antennas: 0, antennaStyle: 'spike', topLight: true, ears: false,
  // torso
  torsoColor: '#303338', torsoW: 2, torsoH: 2, torsoD: 1,
  chestPlate: false, bellyPlate: false, belt: false, coat: false, coatLen: 1.5,
  cores: 2, coreSize: 1, bellyLights: false,
  // ombros
  shoulderStyle: 'cylinder', shoulderSize: 1,
  // braços
  armColor: '#2b2d31', armLen: 2.2, armThick: 0.8, cannons: false, claws: 0, cracks: false, crackDensity: 0.6, crackSeed: 3,
  // pernas
  legColor: '#25272b', legLen: 2.3, legThick: 0.9, kneePlates: false, bootColor: '#1d1e21',
  // brilho
  glowColor: '#19e6ff', glowIntensity: 2.5, screenColor: '#ffffff'
};

// Predefinições baseadas nas imagens de referência (só o que difere do padrão).
export const TCU_PRESETS = {
  protoA: { label: 'Protótipo A', patch: {} },
  protoB: {
    label: 'Protótipo B',
    patch: {
      headW: 1.4, antennas: 2, antennaStyle: 'blade', topLight: false, ears: false,
      chestPlate: true, cores: 1, coreSize: 1.45, shoulderStyle: 'pad', shoulderSize: 1.25,
      glowColor: '#1f6bff', torsoW: 2.3, armThick: 0.95, legThick: 1
    }
  },
  titanCamera: {
    label: 'Titan Câmera',
    patch: {
      headW: 1.5, headH: 1.2, antennas: 2, antennaStyle: 'spike', topLight: false, ears: true,
      torsoW: 2.5, torsoH: 2.1, chestPlate: true, bellyPlate: true, cores: 1, coreSize: 1.3, bellyLights: true,
      shoulderStyle: 'both', shoulderSize: 1.3, armThick: 1, cannons: true, legThick: 1.05, kneePlates: true,
      bootColor: '#15161a', glowColor: '#2a8bff', armColor: '#26282c', torsoColor: '#2c2e33'
    }
  },
  titanTv: {
    label: 'Titan TV',
    patch: {
      headType: 'tv', headW: 1.35, headH: 1.15, topLight: false, antennas: 0,
      torsoColor: '#1f2024', armColor: '#232428', legColor: '#1c1d20', bootColor: '#141517', headColor: '#1c1d20',
      belt: true, coat: true, coatLen: 1.7, cracks: true, crackDensity: 0.75, cores: 1, coreSize: 0.65,
      shoulderStyle: 'pad', shoulderSize: 1.15, claws: 3, torsoW: 2.2, armThick: 0.9,
      glowColor: '#ff8a1a', glowIntensity: 2.8, kneePlates: false
    }
  }
};

export const TCU_ARM_PARTS = ['Cabeça', 'Torso', 'Ombros', 'Braços', 'Pernas', 'Brilho'];

// Medidas do rig a partir da configuração.
export function tcuDims(c) {
  return {
    legLen: c.legLen, footH: 0.4, pelvisH: 0.55, torsoW: c.torsoW, torsoH: c.torsoH, torsoD: c.torsoD,
    neckLen: 0.3, armLen: c.armLen, armThick: c.armThick, legThick: c.legThick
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
    walk(sx, y1, -Math.PI / 2 + (rand() - 0.5) * 0.8, 4 + Math.floor(rand() * 6 * (0.5 + density)), 0.05, 0);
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
  const body = (color) => {
    const key = 'b' + color;
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.35 }));
    return mats.get(key);
  };
  const glow = (color = c.glowColor, k = 1) => {
    const key = 'g' + color + k;
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.25), emissive: new THREE.Color(color), emissiveIntensity: c.glowIntensity * k, roughness: 0.4, metalness: 0, side: THREE.DoubleSide }));
    return mats.get(key);
  };
  const screen = () => glow(c.screenColor, 0.7);
  const trim = () => body('#8c929b');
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
  const crack = (key, rect, z, mirror) => {
    const segs = crackSegments(rect, c.crackSeed + (mirror ? 17 : 0), c.crackDensity);
    if (!segs.length) return;
    add(key, crackGeometry(segs), glow(), 0, 0, z);
  };

  const { torsoW: W, torsoH: H, torsoD: D, armThick: T, legThick: LT } = d;
  const front = D * (c.chestPlate ? 0.56 : 0.5);
  const deg = Math.PI / 180;

  /* quadril */
  box('hips', W * 0.95, d.pelvisH + 0.2, D * 0.9, body(c.legColor), 0, (d.pelvisH - 0.2) / 2, 0);
  if (c.belt) {
    box('hips', W * 1.03, 0.2, D * 1.03, body('#111214'), 0, d.pelvisH - 0.08, 0);
    box('hips', 0.34, 0.26, 0.08, trim(), 0, d.pelvisH - 0.08, D * 0.52);
  }
  if (c.coat) {
    const len = c.coatLen;
    box('hips', W * 0.82, len, 0.1, body(c.torsoColor), 0, d.pelvisH - 0.1 - len / 2, D * 0.5 + 0.08);
    box('hips', W * 0.82, len, 0.1, body(c.torsoColor), 0, d.pelvisH - 0.1 - len / 2, -D * 0.5 - 0.08);
  }

  /* torso */
  box('spine', W, H, D, body(c.torsoColor), 0, H / 2, 0);
  if (c.chestPlate) box('spine', W * 0.92, H * 0.45, D * 1.12, body(c.torsoColor), 0, H * 0.72, 0);
  if (c.bellyPlate) box('spine', W * 0.7, H * 0.28, D * 1.08, body('#222428'), 0, H * 0.22, 0);
  const coreSpots = [[0, 0.74, 1], [0.12, 0.4, 0.75], [-0.12, 0.2, 0.6]];
  for (let i = 0; i < Math.min(3, Math.max(0, Math.round(c.cores))); i++) {
    const [fx, fy, k] = coreSpots[i], r = 0.3 * c.coreSize * k;
    orb('spine', r, glow(), fx * W * 0.5, H * fy, front, 1, 1, 0.5);
  }
  if (c.bellyLights) for (const s of [1, -1]) box('spine', 0.3, 0.1, 0.08, glow(), s * W * 0.28, H * 0.3, D * 0.56 + (c.bellyPlate ? 0.02 : 0));
  if (c.cracks) {
    const y0 = H * 0.38, y1 = H - 0.15;
    crack('spine', { x0: 0.18, x1: W / 2 - 0.12, y0, y1 }, front + 0.015, false);
    crack('spine', { x0: -(W / 2 - 0.12), x1: -0.18, y0, y1 }, front + 0.015, true);
  }
  /* ombros (peças fixas no torso) */
  const sh = c.shoulderStyle, ss = c.shoulderSize;
  if (sh !== 'none') {
    for (const s of [1, -1]) {
      const x = s * (W / 2 + T / 2);
      if (sh === 'pad' || sh === 'both') box('spine', T * 1.5 * ss, T * 0.55 * ss, D * 1.1 * ss, body(c.torsoColor), x, H - T * 0.12, 0);
      if (sh === 'cylinder' || sh === 'both') cyl('spine', T * 0.34 * ss, T * 0.34 * ss, 0.32 * ss, body(c.armColor), x, H + (sh === 'both' ? T * 0.3 * ss : 0.02) + 0.12 * ss, 0);
    }
  }
  /* pescoço e cabeça */
  cyl('neck', 0.22, 0.26, d.neckLen + 0.15, body('#17181b'), 0, d.neckLen / 2, 0);
  buildHead(c, d, { box, cyl, orb, body, glow, screen, trim, add });

  /* braços */
  for (const [limb, s] of [['armL', 1], ['armR', -1]]) {
    const [kUp, kLo, kHand] = [limb + '_up', limb + '_lo', limb + '_hand'];
    box(kUp, T, d.upper, T, body(c.armColor), 0, -d.upper / 2, 0);
    orb(kUp, T * 0.58, body(c.armColor), 0, 0, 0);
    if (c.cracks) crack(kUp, { x0: -T / 2 + 0.1, x1: T / 2 - 0.1, y0: -d.upper + 0.12, y1: -0.1 }, T / 2 + 0.012, s < 0);
    box(kLo, T * 0.95, d.fore, T * 0.95, body(c.armColor), 0, -d.fore / 2, 0);
    orb(kLo, T * 0.5, body(c.armColor), 0, 0, 0);
    if (c.cannons) {
      cyl(kLo, T * 0.26, T * 0.3, d.fore * 0.92, body('#17181b'), s * T * 0.66, -d.fore * 0.5, 0);
      cyl(kLo, T * 0.2, T * 0.2, 0.06, glow(), s * T * 0.66, -d.fore * 0.97, 0);
    }
    box(kHand, T * 0.95, T * 0.8, T * 0.95, body(c.armColor), 0, -T * 0.4, 0);
    const n = Math.min(4, Math.max(0, Math.round(c.claws)));
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2);
      add(kHand, new THREE.ConeGeometry(0.09, 1.15, 4), glow(), off * 0.2, -T * 0.8 - 0.55, 0.05, Math.PI + 0.18, 0, -s * off * 0.16 + s * 0.1);
    }
  }

  /* pernas */
  for (const [limb, s] of [['legL', 1], ['legR', -1]]) {
    const [kUp, kLo, kFoot] = [limb + '_up', limb + '_lo', limb + '_foot'];
    box(kUp, LT, d.thigh, LT, body(c.legColor), 0, -d.thigh / 2, 0);
    orb(kUp, LT * 0.56, body(c.legColor), 0, 0, 0);
    box(kLo, LT * 0.95, d.shin, LT * 0.95, body(c.legColor), 0, -d.shin / 2, 0);
    orb(kLo, LT * 0.5, body(c.legColor), 0, 0, 0);
    if (c.kneePlates) box(kLo, LT * 0.82, 0.5, 0.22, body('#202226'), 0, 0.02, LT * 0.5 + 0.06);
    box(kFoot, LT * 1.05, d.footH, LT * 1.5, body(c.bootColor), 0, -d.footH / 2, LT * 0.25);
  }
  rig.root.updateMatrixWorld(true);
  return { materials: [...mats.values()], meshes, deg };
}

function buildHead(c, d, k) {
  const { box, cyl, orb, body, glow, screen, add } = k;
  const hw = c.headW, hh = c.headH, hd = hw * 1.05, hc = body(c.headColor);
  if (c.headType === 'tv') {
    const tvH = hh * 1.35, depth = 0.8;
    box('head', hw, tvH, depth, hc, 0, tvH / 2, 0);
    box('head', hw * 0.82, tvH * 0.82, 0.06, screen(), 0, tvH / 2, depth / 2 + 0.02);
    for (const s of [1, -1]) box('head', 0.18, tvH * 1.3, 0.34, glow(), s * (hw / 2 + 0.09), tvH * 0.5 - 0.1, 0.04);
    box('head', hw + 0.36, 0.18, 0.34, glow(), 0, tvH + 0.0, 0.04);
    return;
  }
  if (c.headType === 'speaker') {
    const sh = hh * 1.3, sw = hw * 1.2;
    box('head', sw, sh, hw, hc, 0, sh / 2, 0);
    cyl('head', sw * 0.34, sw * 0.28, 0.12, body('#0d0e10'), 0, sh * 0.34, hw / 2 + 0.04, Math.PI / 2, 0, 0, 28);
    add('head', new THREE.TorusGeometry(sw * 0.36, 0.05, 10, 32), glow(), 0, sh * 0.34, hw / 2 + 0.06);
    cyl('head', sw * 0.18, sw * 0.14, 0.1, body('#0d0e10'), 0, sh * 0.78, hw / 2 + 0.03, Math.PI / 2, 0, 0, 24);
    add('head', new THREE.TorusGeometry(sw * 0.2, 0.04, 8, 24), glow(), 0, sh * 0.78, hw / 2 + 0.05);
    return;
  }
  // câmera
  box('head', hw, hh, hd, hc, 0, hh / 2, 0);
  cyl('head', hw * 0.22, hw * 0.24, 0.36, body('#121316'), 0, hh * 0.5, hd / 2 + 0.12, Math.PI / 2, 0, 0, 24);
  cyl('head', hw * 0.17, hw * 0.17, 0.05, glow(), 0, hh * 0.5, hd / 2 + 0.31, Math.PI / 2, 0, 0, 24);
  if (c.ears) for (const s of [1, -1]) box('head', 0.2, hh * 0.5, 0.32, body('#1b1c1f'), s * (hw / 2 + 0.1), hh * 0.5, 0);
  if (c.topLight) {
    box('head', 0.1, 0.18, 0.1, body('#17181b'), -hw * 0.22, hh + 0.09, 0);
    box('head', 0.5, 0.5, 0.1, k.screen(), -hw * 0.22, hh + 0.36, 0, -0.3);
  }
  const n = Math.min(4, Math.max(0, Math.round(c.antennas)));
  for (let i = 0; i < n; i++) {
    const s = i % 2 ? -1 : 1, pair = Math.floor(i / 2), tilt = (28 + pair * 18) * Math.PI / 180;
    const x = s * hw * 0.3, z = -pair * 0.25 - 0.1;
    if (c.antennaStyle === 'blade') box('head', 0.06, 1.15, 0.32, body('#cfd6df'), x + s * 0.28, hh + 0.5, z, 0, 0, -s * tilt);
    else add('head', new THREE.ConeGeometry(0.07, 1.1, 8), body('#17181b'), x + s * 0.26, hh + 0.5, z, 0, 0, -s * tilt);
  }
}
