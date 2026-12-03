// tcu.js — kit "TCU": titãs modelados no estilo dos morphs do TCU Recode (Roblox).
//
// Cada morph (Protótipo A, Protótipo B, Titan Câmera, Titan TV) combina armadura arredondada,
// volumes afunilados, articulações ovais, placas em camadas e detalhes mecânicos. As cabeças-câmera
// usam carcaça de filmadora, lente óptica profunda e, nos modelos maiores, câmeras auxiliares com lentes próprias.
// Núcleos, canhões, rachaduras, cabos e lâminas continuam presos aos ossos do rig.
//
// Cada peça fica num osso do rig (rig.js), então o corpo inteiro obedece à pose FK/IK.
// `buildTcu` apaga e recria as peças a partir da configuração; os ossos não mudam.
import * as THREE from 'three';
import { handDims } from './rig.js';

export const TCU_DEFAULT = {
  preset: 'protoA', scale: 1,
  // corpo: 'noob' = liso e arredondado, silhueta parruda estilo "Large Noob" (sem placas); 'armor' = armadura em camadas (antigo)
  bodyStyle: 'noob',
  // cabeça
  headType: 'camera', headColor: '#171c22', headW: 2.08, headH: 1.48,
  headGlow: false, lenses: 1, antennas: 1, antennaStyle: 'spike', topLight: false, ears: true, // duas câmeras de cinema laterais
  // torso
  torsoColor: '#252a32', torsoW: 3.12, torsoH: 3.55, torsoD: 1.82, waist: 0.8,
  chestPlate: false, bellyPlate: false, backPanels: false, belt: false,
  cores: 1, coreSize: 1.48, bellyLights: false, strips: 0,
  // roupas (ajustáveis): casaco que acompanha as pernas e calça com boca larga
  coat: true, coatColor: '#191e25', coatLen: 3.15, coatFlare: 0.48,
  // equipamentos estilo TCU Recode / Titan TV Man 2.0
  shoulderTv: false, backpack: false, backClaws: 0, wristSword: false, handPlates: false, beltTv: false, coreRing: false,
  cameraJetpack: true, armLaserPods: true, armCannons: false, shoulderCameras: false,
  headCrown: false, headTurbines: false, sideTvs: false,
  coatTorso: true, coatSleeves: true, coatOpen: 0.2, // casaco no tronco (com lapela e botões) e nas mangas; abertura frontal 0..1
  pantsReal: true, // calça de tecido (vinco, barra, bolsos, cinto) no lugar das placas de armadura nas pernas
  coatCloth: false, // casaco como pano simulado (meshcloth.js): o CharacterSystem aplica o pano a result.coatCloth.root
  clothFabric: 'cotton', clothSubdiv: 1, clothWind: false,
  handOpen: 0.0,   // só para rigs SEM ossos de dedo (0 = punho, 1 = aberta). Com o rig.js novo use rig.setHand / rig.setHandMode
  pantsOwn: false, pantsColor: '#232528', pantsFlare: 0.2,
  // ombros
  shoulderStyle: 'none', shoulderSize: 0.78, pauldronLayers: 2,
  // braços
  armStyle: 'slab', armColor: '#20252d', armLen: 4.35, armW: 1.48, armD: 1.32, armTiers: 2,
  cannons: false, claws: 0, cracks: false, crackDensity: 0.6, crackSeed: 3,
  // pernas
  legColor: '#1b2027', legLen: 5.55, legW: 1.48, legD: 1.48, legTiers: 2,
  kneePlates: false, bootColor: '#15161a', bootLights: false,
  // detalhes procedurais
  detail: 0.3, detailSeed: 7,
  // brilho
  glowColor: '#20e8c8', glowIntensity: 2.75, halo: false, screenColor: '#ffffff'
};

// Uma predefinição lista TUDO que define o morph (assim trocar de um para outro não herda nada do anterior).
// Configuração comum (Protótipo A, Protótipo B e Titan Câmera): torso, pernas e detalhes
const SHARED = {
  torsoColor: '#242832', torsoW: 3.18, torsoH: 3.65, torsoD: 1.86,
  legColor: '#1d222a', legLen: 5.55, legW: 1.48, legD: 1.5,
  detail: 0.64, detailSeed: 6
};

const full = (p) => { const { preset, scale, ...rest } = { ...TCU_DEFAULT, ...p }; void preset; void scale; return rest; };

export const TCU_PRESETS = {
  protoA: {
    label: 'Protótipo A',
    patch: full({
      ...SHARED,
      // Videotaper: CCTV preta, lente central turquesa, câmeras de cinema laterais, sobretudo e jetpack duplo.
      headW: 2.08, headH: 1.48, headColor: '#171c22', ears: true, lenses: 1,
      headGlow: false, antennas: 1, antennaStyle: 'spike', topLight: false,
      chestPlate: false, bellyPlate: false, cores: 1, coreSize: 1.48,
      coat: true, coatLen: 3.15, coatFlare: 0.48, coatColor: '#191e25',
      cameraJetpack: true, armLaserPods: true, armCannons: false, shoulderCameras: false,
      waist: 0.8, torsoColor: '#252a32', torsoW: 3.12, torsoH: 3.55, torsoD: 1.82,
      shoulderStyle: 'none', shoulderSize: 0.78, pauldronLayers: 2,
      armStyle: 'slab', armColor: '#20252d', armW: 1.48, armD: 1.32, armLen: 4.35, armTiers: 2,
      legColor: '#1b2027', legW: 1.48, legD: 1.48,
      glowColor: '#20e8c8', glowIntensity: 2.75, detail: 0.54
    })
  },
  protoB: {
    label: 'Protótipo B',
    patch: full({
      ...SHARED,
      // Brute: a mesma família de câmera/coat, porém mais largo, pesado e com canhões de antebraço.
      headW: 2.62, headH: 1.68, headColor: '#151a21', ears: true, lenses: 1,
      headGlow: false, antennas: 1, antennaStyle: 'blade', topLight: false,
      waist: 0.76, torsoColor: '#222832', torsoW: 3.62, torsoH: 3.82, torsoD: 2.02,
      chestPlate: true, bellyPlate: true, cores: 1, coreSize: 1.86, strips: 1,
      backPanels: true, shoulderStyle: 'pad', shoulderSize: 1.26, pauldronLayers: 3,
      armStyle: 'armor', armColor: '#1d2530', armW: 1.78, armD: 1.62, armLen: 4.72, armTiers: 3,
      coat: true, coatLen: 3.34, coatFlare: 0.46, coatColor: '#151b23',
      cameraJetpack: true, armLaserPods: false, armCannons: true, shoulderCameras: false,
      legColor: '#1c232c', legLen: 5.8, legW: 1.62, legD: 1.58,
      glowColor: '#299cff', glowIntensity: 2.85, detail: 0.68
    })
  },
  titanCamera: {
    label: 'Titan Câmera',
    patch: full({
      ...SHARED,
      // Titan Cameraman Soundwave: cabeça de camcorder + duas câmeras de cinema, CCTV nos ombros.
      headW: 3.18, headH: 1.98, headColor: '#101720', headGlow: true,
      ears: true, lenses: 1, antennas: 1, antennaStyle: 'spike', topLight: false,
      chestPlate: true, bellyPlate: true, backPanels: true, torsoColor: '#202a36', torsoW: 4.18, torsoH: 4.22, torsoD: 2.14,
      cores: 1, coreSize: 2.55, bellyLights: true,
      shoulderStyle: 'pad', shoulderSize: 1.38, pauldronLayers: 4,
      armStyle: 'armor', armColor: '#1c2632', armW: 1.98, armD: 1.84, armLen: 5.28,
      cannons: false, cameraJetpack: true, armLaserPods: false, armCannons: false, shoulderCameras: true,
      legLen: 6.15, legW: 1.88, legD: 1.82, kneePlates: true, bootLights: true, bootColor: '#101720',
      coat: true, coatLen: 3.62, coatFlare: 0.38, coatColor: '#131b25',
      glowColor: '#279dff', glowIntensity: 3.25, detail: 0.72
    })
  },
  titanTv: {
    label: 'Titan TV',
    patch: full({
      headType: 'tv', headW: 2.4, headH: 1.45, headColor: '#17181a', topLight: false,
      // torso (configuração do painel)
      torsoColor: '#2a2c31', torsoW: 3.25, torsoH: 3.5, torsoD: 2.05, waist: 0.86,
      chestPlate: true, bellyPlate: true, backPanels: true, cores: 1, coreSize: 1.55, bellyLights: true, strips: 3, belt: true,
      coat: true, coatLen: 2.9, coatFlare: 0.4, coatColor: '#26272b',
      shoulderStyle: 'pad', shoulderSize: 1.1, pauldronLayers: 3,
      armColor: '#2c2d31', armW: 1.55, armD: 1.3, armLen: 4.6, cracks: true, crackDensity: 0.85, claws: 1,
      legLen: 4.5, legW: 1.35, legD: 1.35, legColor: '#1f2023', bootColor: '#141517', detail: 0.25,
      glowColor: '#ff8a1a', glowIntensity: 2.8,
      // equipamentos extras do Titan TV Man 2.0: existem, mas vêm DESLIGADOS (ligue em Equipamentos / Cabeça no painel)
      shoulderTv: false, backpack: false, cameraJetpack: false, armLaserPods: false, armCannons: false, shoulderCameras: false,
      backClaws: 0, handPlates: false, beltTv: false, coreRing: false, headCrown: false, headTurbines: false, sideTvs: false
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

/* ---------------- mãos: pose dos dedos (rig) ---------------- */
// Sinal da dobra: -1 dobra os dedos para +Z (frente da mão). Se no seu rig a palma ficar do outro lado, troque para 1.
export const HAND_CURL_SIGN = -1;
// Atalhos para a opção "mão fechada / relaxada / aberta" das poses.
export const HAND_PRESETS = { closed: 0, relaxed: 0.38, open: 1 };
const CURL_CLOSED = [1.5, 1.75, 1.15], CURL_OPEN = [0.04, 0.03, 0.02];
const lerp = (a, b, t) => a + (b - a) * t;

// open: 0 (punho) … 1 (aberta); number | { left, right } | { L, R }. which: 'both' | 'left' | 'right'.
export function setHandPose(result, open = 0, which = 'both') {
  if (!result?.hands) return;
  const pick = (limb) => {
    if (typeof open === 'number') return open;
    const k = limb === 'armL' ? ['left', 'L'] : ['right', 'R'];
    return open[k[0]] ?? open[k[1]] ?? 0;
  };
  for (const [limb, { chain, s }] of Object.entries(result.hands)) {
    if (which === 'left' && limb !== 'armL') continue;
    if (which === 'right' && limb !== 'armR') continue;
    const o = Math.min(1, Math.max(0, pick(limb))), cl = 1 - o;
    chain.fingers.forEach((js, i) => {
      // na mão relaxada os dedos laterais dobram um pouco mais (mão natural)
      const k = o > 0.02 && o < 0.98 ? 1 + (i - 1.5) * 0.12 * Math.sin(o * Math.PI) : 1;
      js.forEach((j, n) => { j.rotation.x = HAND_CURL_SIGN * lerp(CURL_OPEN[n], CURL_CLOSED[n], cl) * k; });
    });
    if (chain.thumb) {
      const [t1, t2] = chain.thumb;
      t1.rotation.z = s * lerp(0.1, 0.35, o); // fechada: o polegar cruza a palma
      t1.rotation.x = HAND_CURL_SIGN * lerp(0.1, 0.85, cl);
      t2.rotation.x = HAND_CURL_SIGN * lerp(0.05, 0.95, cl);
    }
  }
}

/* ---------------- casaco de pano ---------------- */
// Parâmetros para passar ao ClothSystem (meshcloth.js): cloth.apply(result.coatCloth.root, coatClothParams()).
// collideObjects fica desligado porque a caixa do próprio personagem engloba o casaco.
export function coatClothParams(c = {}) {
  // fabric/weight/stiffness: o CharacterSystem completa weight e stiffness a partir de FABRICS (cloth.js)
  return { subdiv: c.clothSubdiv ?? 1, fabric: c.clothFabric ?? 'cotton', pin: 'top', pinArea: 0.1, gravity: 1, collideGround: true, collideObjects: false, windOn: !!c.clothWind };
}

// Saia aberta na frente (anel elíptico com abertura), pendurada na cintura; malha densa o bastante para o pano.
function coatSkirtGeo(rx, rz, len, flare, gap, N = 36, R = 12) {
  const pos = [], uv = [], idx = [];
  const a0 = gap / 2, span = Math.PI * 2 - gap;
  for (let j = 0; j <= R; j++) {
    const t = j / R, f = 1 + flare * t * t;
    for (let i = 0; i <= N; i++) {
      const u = i / N, th = a0 + span * u;
      pos.push(Math.sin(th) * rx * f, -t * len, Math.cos(th) * rz * f);
      uv.push(u, 1 - t);
    }
  }
  for (let j = 0; j < R; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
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
// Caixa ARREDONDADA: arestas e cantos viram arcos de raio r (normais suaves, UV por face). `b` é o "bisel" pedido pelas
// peças; ele vira o raio da curva (b * 1.9, limitado a ~45% da menor dimensão), então placas grandes ficam bem curvas
// e detalhes pequenos só ganham as pontas arredondadas.
function arcCoords(h, r, k) {
  // coordenadas pré-projeção ao longo de um eixo de meia-medida h: arco em tan(φ) dos dois lados + trecho reto no meio
  const a = h - r, out = [];
  for (let j = k; j >= 0; j--) out.push(-(a + r * Math.tan((j / k) * Math.PI / 4)));
  for (let j = 0; j <= k; j++) out.push(a + r * Math.tan((j / k) * Math.PI / 4));
  return out;
}
function bevelGeo(w, h, d, b) {
  const r = Math.max(0.004, Math.min(b * 1.9, w * 0.46, h * 0.46, d * 0.46));
  const k = r > 0.05 ? 4 : r > 0.02 ? 2 : 1;
  const H = [w / 2, h / 2, d / 2], A = H.map((v) => v - r);
  const C = H.map((v) => arcCoords(v, r, k));
  const pos = [], nor = [], uv = [], idx = [];
  const clampA = (v, a) => Math.max(-a, Math.min(a, v));
  // 6 faces: eixo normal e, eixos u,v da grade, sinal
  const faces = [[0, 2, 1, 1], [0, 2, 1, -1], [1, 0, 2, 1], [1, 0, 2, -1], [2, 0, 1, 1], [2, 0, 1, -1]];
  for (const [e, iu, iv, sg] of faces) {
    const base = pos.length / 3, nu = C[iu].length, nv = C[iv].length;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const p = [0, 0, 0]; p[e] = sg * H[e]; p[iu] = C[iu][i]; p[iv] = C[iv][j];
      const c = [clampA(p[0], A[0]), clampA(p[1], A[1]), clampA(p[2], A[2])];
      let n = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
      const l = Math.hypot(n[0], n[1], n[2]) || 1; n = [n[0] / l, n[1] / l, n[2] / l];
      const q = [c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r];
      pos.push(q[0], q[1], q[2]); nor.push(n[0], n[1], n[2]);
      uv.push(q[iu] * 0.55, q[iv] * 0.55);
    }
    // o sentido dos triângulos depende da paridade da face (garante que a frente aponta para fora)
    const flip = (sg > 0) !== ((iu - e + 3) % 3 === 1);
    for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu - 1; i++) {
      const q0 = base + j * nu + i, q1 = q0 + 1, q2 = q0 + nu, q3 = q2 + 1;
      if (flip) idx.push(q0, q2, q1, q1, q2, q3); else idx.push(q0, q1, q2, q1, q3, q2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// Placa com contorno livre (polígono no plano XY), espessura `depth` e bisel `b` — base das ombreiras.
function plateGeo(pts, depth, b) {
  b = Math.min(b, depth * 0.45);
  const sh = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  const dp = Math.max(0.001, depth - 2 * b);
  const g = new THREE.ExtrudeGeometry(sh, { depth: dp, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, steps: 1, curveSegments: 1 });
  g.translate(0, 0, -dp / 2);
  return g;
}

// Tronco de pirâmide retangular ARREDONDADO (topo wt×dt, base wb×db), centrado: caixa arredondada afunilada em Y.
function frustumGeo(wt, dt, wb, db, h) {
  const wm = Math.max(wt, wb), dm = Math.max(dt, db);
  const g = bevelGeo(wm, h, dm, Math.min(0.14, h * 0.22, wm * 0.2, dm * 0.2));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = (p.getY(i) + h / 2) / h; // 0 base … 1 topo
    p.setX(i, p.getX(i) * (wb + (wt - wb) * t) / wm);
    p.setZ(i, p.getZ(i) * (db + (dt - db) * t) / dm);
  }
  g.computeVertexNormals(); // a deformação altera a direção da superfície; recalcular evita brilho facetado
  return g;
}

// Lâmina curva (pende para -Y, a ponta se abre para +X), no plano XY, com espessura em Z.
function bladeGeo(len, wid, bend, thick) {
  const N = 18, L = [], R = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, y = -len * t, x = bend * t * t, w = wid * 0.5 * (1 - Math.pow(t, 1.6)) + 0.012;
    L.push([x - w, y]); R.push([x + w * 0.35, y]);
  }
  const s = new THREE.Shape();
  s.moveTo(L[0][0], L[0][1]);
  for (let i = 1; i <= N; i++) s.lineTo(L[i][0], L[i][1]);
  for (let i = N; i >= 0; i--) s.lineTo(R[i][0], R[i][1]);
  s.closePath();
  const bv = Math.min(0.025, thick * 0.3);
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, thick - 2 * bv), bevelEnabled: true, bevelThickness: bv, bevelSize: bv * 0.8, bevelSegments: 2, steps: 1, curveSegments: 1 });
  g.translate(0, 0, -(thick - 2 * bv) / 2);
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

/* ---------------- textura procedural de metal riscado ---------------- */
let panelTex = null;
function getPanelTex() {
  if (panelTex || typeof document === 'undefined') return panelTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  const rand = rng(99);
  g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 700; i++) { // granulado
    const v = 150 + Math.floor(rand() * 105);
    g.fillStyle = `rgba(${v},${v},${v},0.55)`;
    g.fillRect(rand() * 128, rand() * 128, 1 + rand() * 2, 1 + rand() * 2);
  }
  for (let i = 0; i < 26; i++) { // riscos
    g.strokeStyle = `rgba(${rand() < 0.5 ? 255 : 90},${rand() < 0.5 ? 255 : 90},${rand() < 0.5 ? 255 : 90},0.35)`;
    g.lineWidth = 0.6 + rand() * 0.6;
    const x = rand() * 128, y = rand() * 128, a = (rand() - 0.5) * 0.9;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * (8 + rand() * 24), y + Math.sin(a) * (8 + rand() * 24)); g.stroke();
  }
  panelTex = new THREE.CanvasTexture(cv);
  panelTex.wrapS = panelTex.wrapT = THREE.RepeatWrapping;
  if (THREE.SRGBColorSpace) panelTex.colorSpace = THREE.SRGBColorSpace;
  return panelTex;
}

/* ---------------- roupa: textura de tecido e superfícies paramétricas ---------------- */
let fabricTex = null;
function getFabricTex() {
  if (fabricTex || typeof document === 'undefined') return fabricTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const rand = rng(31);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { // sarja: diagonais finas + grão
    const v = Math.max(0, Math.min(255, 150 + 50 * Math.sin((x + y) * Math.PI / 2) + (rand() - 0.5) * 36));
    g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 1, 1);
  }
  fabricTex = new THREE.CanvasTexture(cv);
  fabricTex.wrapS = fabricTex.wrapT = THREE.RepeatWrapping;
  return fabricTex;
}

// Superfície paramétrica: f(u, v) -> [x, y, z], u e v em 0..1. closed=true une as normais da costura (tubos).
function paramGeo(nu, nv, f, closed = false, uvScale = [1, 1]) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const q = f(i / nu, j / nv);
    pos.push(q[0], q[1], q[2]); uv.push((i / nu) * uvScale[0], (j / nv) * uvScale[1]);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c2 = a + nu + 1, d2 = c2 + 1;
    idx.push(a, c2, b, b, c2, d2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.attributes.normal;
  if (closed && n && n.setXYZ) {
    for (let j = 0; j <= nv; j++) {
      const a = j * (nu + 1), b = a + nu;
      const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1;
      n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l);
    }
    n.needsUpdate = true;
  }
  return g;
}
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Expoente da seção dos tubos de pano: 4 = quadrada arredondada, ~2.5 = quase redonda. buildTcu ajusta conforme bodyStyle.
let CLOTH_N = 4;
// Tubo de seção "quadrada arredondada" (superelipse n=4): manga, perna de calça. Origem no topo, desce em -Y.
// part: { th0, span, off } recorta uma faixa (vinco, costura); bulge infla o meio (dobras de tecido).
function clothTube(rx0, rz0, rx1, rz1, len, { bulge = 0, th0 = 0, span = Math.PI * 2, off = 0, nu = 36, nv = 8, y0 = 0 } = {}) {
  const e = 2 / CLOTH_N;
  return paramGeo(nu, nv, (u, v) => {
    const th = th0 + u * span, sn = Math.sin(th), cs = Math.cos(th);
    const b = 1 + bulge * Math.sin(Math.PI * v);
    const rx = mix(rx0, rx1, v) * b + off, rz = mix(rz0, rz1, v) * b + off;
    return [rx * Math.sign(sn) * Math.pow(Math.abs(sn), e), y0 - v * len, rz * Math.sign(cs) * Math.pow(Math.abs(cs), e)];
  }, span > 6.2, [Math.max(rx0, rz0) * 2.4, len * 0.8]);
}


/* ---------------- corpo liso (estilo "Large Noob") ---------------- */
// interpolação suave entre pontos-chave [[posição, valor], ...] ordenados por posição
function keyLerp(keys, s) {
  if (s <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (s <= keys[i][0]) { const [a, va] = keys[i - 1], [b, vb] = keys[i]; return mix(va, vb, sstep(a, b, s)); }
  }
  return keys[keys.length - 1][1];
}
// Sólido liso por seções superelípticas (n≈2.5: cheio, porém sem quinas) com as duas pontas arredondadas.
// Origem em y0, desce em -Y por `len`. prof(t) -> [rx, rz, ox, oz] com t = 0 (topo) … 1 (base).
// capT/capB: fração do comprimento ocupada por cada ponta arredondada (altura da ponta ≈ raio para ficar redonda).
function softLoft(len, prof, { n = 2.5, capT = 0.1, capB = 0.1, nu = 40, nv = 28, y0 = 0 } = {}) {
  const e = 2 / n, TAU = Math.PI * 2;
  return paramGeo(nu, nv, (u, v) => {
    const t = (1 - Math.cos(v * Math.PI)) / 2; // pontos mais densos nas pontas
    const [rx, rz, ox = 0, oz = 0] = prof(t);
    let k = 1;
    if (capT > 0 && t < capT) { const a = 1 - t / capT; k = Math.sqrt(Math.max(0, 1 - a * a)); }
    else if (capB > 0 && t > 1 - capB) { const a = 1 - (1 - t) / capB; k = Math.sqrt(Math.max(0, 1 - a * a)); }
    const th = u * TAU, sn = Math.sin(th), cs = Math.cos(th);
    return [ox + rx * k * Math.sign(sn) * Math.pow(Math.abs(sn), e), y0 - t * len, oz + rz * k * Math.sign(cs) * Math.pow(Math.abs(cs), e)];
  }, true, [2.4, 2]);
}
// Cápsula (dedos): topo em y=0, desce `l`; seção elíptica w × dp; pontas semiesféricas.
function capsuleGeo(w, l, dp) {
  const ch = Math.min(l * 0.5, Math.min(w, dp) * 0.5), arc = 5, pts = [new THREE.Vector2(0.0001, -l)];
  for (let i = 1; i <= arc; i++) { const a = -Math.PI / 2 + (i / arc) * Math.PI / 2; pts.push(new THREE.Vector2(Math.cos(a), -l + ch + Math.sin(a) * ch)); }
  for (let i = 1; i <= arc; i++) { const a = (i / arc) * Math.PI / 2; pts.push(new THREE.Vector2(Math.cos(a), -ch + Math.sin(a) * ch)); }
  pts.push(new THREE.Vector2(0.0001, 0));
  const g = new THREE.LatheGeometry(pts, 16);
  g.scale(w / 2, 1, dp / 2);
  return g;
}

/* ---------------- construtor das peças ---------------- */
export function buildTcu(cfg, rig) {
  const c = { ...TCU_DEFAULT, ...cfg };
  const noob = c.bodyStyle !== 'armor'; // corpo liso estilo "Large Noob" (padrão) ou armadura em camadas
  CLOTH_N = noob ? 2.5 : 4;
  const PC = c.pantsOwn ? c.pantsColor : c.legColor; // cor da calça (própria ou a da perna)
  const d = rig.dims;
  const mats = new Map(), geos = new Map();
  const PI = Math.PI;
  const r3 = (n) => Math.round(n * 1000) / 1000;
  const G = (key, make) => { if (!geos.has(key)) geos.set(key, make()); return geos.get(key); };

  // casca de armadura: metal escuro riscado, com relevo
  const body = (color, k = 1) => {
    const key = 'b' + color + k;
    if (!mats.has(key)) {
      const tex = getPanelTex();
      const o = { color: new THREE.Color(color).multiplyScalar(k), roughness: 0.5, metalness: 0.48 };
      if (tex) { o.map = tex; o.bumpMap = tex; o.bumpScale = 0.34; }
      mats.set(key, new THREE.MeshStandardMaterial(o));
    }
    return mats.get(key);
  };
  // tecido de roupa: fosco, sem metal, com trama em relevo (bump); duas faces para as bordas abertas
  const fabric = (color, k = 1) => {
    const key = 'fab' + color + k;
    if (!mats.has(key)) {
      const tex = getFabricTex();
      const base = new THREE.Color(color).multiplyScalar(k * 1.9); // mais claro: tecido escuro lê como preto sob a luz do editor
      const o = { color: base, roughness: 0.88, metalness: 0, side: THREE.DoubleSide };
      if (tex) { o.bumpMap = tex; o.bumpScale = 0.55; }
      const Phys = THREE.MeshPhysicalMaterial;
      if (Phys) { // brilho de pano nas bordas (sheen) separa o casaco do metal da armadura
        Object.assign(o, { sheen: 1, sheenRoughness: 0.55, sheenColor: new THREE.Color(color).multiplyScalar(3.2) });
        mats.set(key, new Phys(o));
      } else mats.set(key, new THREE.MeshStandardMaterial(o));
    }
    return mats.get(key);
  };
  const leather = (color = '#2b1d14') => {
    const key = 'lea' + color;
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.52, metalness: 0.06 }));
    return mats.get(key);
  };
  const plastic = (color = '#0d0e10') => {
    const key = 'pla' + color;
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.15 }));
    return mats.get(key);
  };
  // metal polido (pistões, parafusos, aros)
  const metal = (color = '#aab0ba') => {
    const key = 'm' + color;
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.22, metalness: 0.9 }));
    return mats.get(key);
  };
  // borracha / cabos
  const rubber = () => {
    if (!mats.has('rub')) mats.set('rub', new THREE.MeshStandardMaterial({ color: '#0c0d0f', roughness: 0.85, metalness: 0.05 }));
    return mats.get('rub');
  };
  const glow = (color = c.glowColor, k = 1) => {
    const key = 'g' + color + k;
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.25), emissive: new THREE.Color(color), emissiveIntensity: c.glowIntensity * k, roughness: 0.4, metalness: 0, side: THREE.DoubleSide }));
    return mats.get(key);
  };
  const screen = () => glow(c.screenColor, 0.7);
  const trim = () => metal('#8c929b');
  const steel = () => body('#5b5f67', 1.1);
  const dark = () => body('#08090a');

  const meshes = [], handChains = {};
  let coatCloth = null;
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
  // Até os detalhes pequenos usam cantos macios: reduz a leitura de cubos sem apagar as linhas técnicas.
  const box = (key, w, h, dd, mat, x, y, z, rx, ry, rz) => {
    const soft = noob ? Math.min(0.11, Math.min(w, h, dd) * 0.42) : Math.min(0.055, Math.min(w, h, dd) * 0.28);
    return add(key, G('x' + [w, h, dd, soft].map(r3), () => bevelGeo(w, h, dd, soft)), mat, x, y, z, rx, ry, rz);
  };
  const pb = (key, w, h, dd, mat, x, y, z, b = 0.07, rx, ry, rz) => {
    const soft = noob ? Math.min(b * 2.3, Math.min(w, h, dd) * 0.5) : Math.min(b * 1.45, Math.min(w, h, dd) * 0.42);
    return add(key, G('p' + [w, h, dd, soft].map(r3), () => bevelGeo(w, h, dd, soft)), mat, x, y, z, rx, ry, rz);
  };
  const fr = (key, wt, dt, wb, db, h, mat, x, y, z, rx, ry, rz) => add(key, G('f' + [wt, dt, wb, db, h].map(r3), () => frustumGeo(wt, dt, wb, db, h)), mat, x, y, z, rx, ry, rz);
  // cilindro: com 12+ lados ganha bordas arredondadas (perfil de revolução); hexágonos/octógonos ficam facetados de propósito
  const roundCyl = (rt, rb, h, seg) => {
    const bv = Math.min(0.07, rt * 0.3, rb * 0.3, h * 0.28);
    if (seg < 12 || bv < 0.012 || !THREE.LatheGeometry) return new THREE.CylinderGeometry(rt, rb, h, seg);
    const pts = [new THREE.Vector2(0.0001, -h / 2)], arc = 3;
    for (let i = 0; i <= arc; i++) { const a = -Math.PI / 2 + (i / arc) * Math.PI / 2; pts.push(new THREE.Vector2(rb - bv + Math.cos(a) * bv, -h / 2 + bv + Math.sin(a) * bv)); }
    for (let i = 0; i <= arc; i++) { const a = (i / arc) * Math.PI / 2; pts.push(new THREE.Vector2(rt - bv + Math.cos(a) * bv, h / 2 - bv + Math.sin(a) * bv)); }
    pts.push(new THREE.Vector2(0.0001, h / 2));
    return new THREE.LatheGeometry(pts, seg);
  };
  const cyl = (key, rt, rb, h, mat, x, y, z, rx, ry, rz, seg = 20) => add(key, G('c' + [rt, rb, h, seg].map(r3), () => roundCyl(rt, rb, h, seg)), mat, x, y, z, rx, ry, rz);
  const orb = (key, r, mat, x, y, z, sx = 1, sy = 1, sz = 1) => add(key, G('o' + r3(r), () => new THREE.SphereGeometry(r, 32, 24)), mat, x, y, z, 0, 0, 0, sx, sy, sz);
  const ring = (key, R, t, mat, x, y, z, rx, ry, rz) => add(key, G('r' + [R, t].map(r3), () => new THREE.TorusGeometry(R, t, 8, 28)), mat, x, y, z, rx, ry, rz);
  const blade = (key, len, wid, bend, thick, mat, x, y, z, rx, ry, rz, sx = 1) => {
    const m = add(key, G('bl' + [len, wid, bend, thick].map(r3), () => bladeGeo(len, wid, bend, thick)), mat, x, y, z, rx, ry, rz);
    m.scale.x = sx;
    return m;
  };
  // lâmina de garra espelhada: para s=-1 espelha os vértices em X e inverte o enrolamento dos triângulos
  const clawBlade = (key, s, len, wid, bend, thick, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const kk = 'cl' + [s, len, wid, bend, thick].map(r3);
    const g = G(kk, () => {
      const g0 = bladeGeo(len, wid, bend, thick);
      if (s > 0) return g0;
      const pos = g0.attributes.position;
      for (let i = 0; i < pos.count; i++) pos.setX(i, -pos.getX(i));
      if (g0.index) { const ix = g0.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 2]; ix[i + 2] = t; } }
      else { for (let i = 0; i < pos.count; i += 3) { for (const f of ['X', 'Y', 'Z']) { const a = pos['get' + f](i), b = pos['get' + f](i + 2); pos['set' + f](i, b); pos['set' + f](i + 2, a); } } }
      g0.computeVertexNormals();
      return g0;
    });
    return add(key, g, mat, x, y, z, rx, ry, rz);
  };
  // cabo/mangueira passando por pontos [x,y,z] (no espaço do osso)
  const tube = (key, pts, r, mat) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    return add(key, new THREE.TubeGeometry(curve, 14, r, 8, false), mat, 0, 0, 0);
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

  /* --- peças de detalhe reutilizáveis --- */
  // parafuso: cabeça de cilindro baixa. axis 'z' (sai para ±Z) ou 'x' (sai para ±X)
  const bolt = (key, x, y, z, axis = 'z', sign = 1, r = 0.045) => {
    if (axis === 'z') cyl(key, r, r, 0.04, metal('#9aa0aa'), x, y, z + sign * 0.02, PI / 2, 0, 0, 8);
    else cyl(key, r, r, 0.04, metal('#9aa0aa'), x + sign * 0.02, y, z, 0, 0, PI / 2, 8);
  };
  const boltRow = (key, axis, sign, x, y, z, n, dx, dy, dz, r) => {
    for (let i = 0; i < n; i++) bolt(key, x + dx * i, y + dy * i, z + dz * i, axis, sign, r);
  };
  // grade de ventilação: fundo escuro + aletas inclinadas
  const vent = (key, w, h, x, y, z, n = 4, axis = 'z', sign = 1) => {
    const o = 0.03;
    if (axis === 'z') {
      pb(key, w, h, 0.08, dark(), x, y, z + sign * 0.03, 0.02);
      for (let i = 0; i < n; i++) box(key, w * 0.84, h / n * 0.4, 0.05, steel(), x, y + h / 2 - (i + 0.5) * h / n, z + sign * (0.06 + o), sign * 0.35);
    } else {
      pb(key, 0.08, h, w, dark(), x + sign * 0.03, y, z, 0.02);
      for (let i = 0; i < n; i++) box(key, 0.05, h / n * 0.4, w * 0.84, steel(), x + sign * (0.06 + o), y + h / 2 - (i + 0.5) * h / n, z, 0, 0, sign * 0.35);
    }
  };
  // luz fina embutida num sulco escuro
  const lightBar = (key, w, h, x, y, z, k = 1) => {
    pb(key, w + 0.06, h + 0.05, 0.07, dark(), x, y, z, 0.015);
    box(key, w, h, 0.07, glow(c.glowColor, k), x, y, z + 0.02);
  };
  // encaixe hexagonal escuro com tampa (respiro/válvula)
  const hexPort = (key, r, x, y, z, sign = 1) => {
    cyl(key, r, r * 1.08, 0.1, dark(), x, y, z + sign * 0.04, PI / 2, PI / 6, 0, 6);
    cyl(key, r * 0.7, r * 0.7, 0.06, body('#2a2c31'), x, y, z + sign * 0.09, PI / 2, PI / 6, 0, 6);
  };

  // orbe de luz num encaixe escuro com aros e parafusos
  const core = (key, r, x, y, z) => {
    cyl(key, r * 1.62, r * 1.72, 0.2, dark(), x, y, z - 0.04, PI / 2, PI / 8, 0, 8); // carcaça octogonal
    ring(key, r * 1.34, 0.055, body('#4a4d54', 1.3), x, y, z + 0.08);
    ring(key, r * 1.1, 0.03, metal('#c2c7cf'), x, y, z + 0.1);
    orb(key, r, glow(), x, y, z + 0.04, 1, 1, 0.55);
    orb(key, r * 0.45, glow('#ffffff', 0.9), x, y, z + 0.04 + r * 0.45, 1, 1, 0.4); // miolo mais claro
    for (let i = 0; i < 4; i++) { const a = PI / 4 + i * PI / 2; bolt(key, x + Math.cos(a) * r * 1.5, y + Math.sin(a) * r * 1.5, z + 0.04, 'z', 1, 0.035); }
    if (c.coreRing) {
      // anel externo com furos retangulares (gira ao contrário do núcleo) e 3 garras apontando para o centro (triângulo invertido)
      cyl(key, r * 2.5, r * 2.55, 0.1, dark(), x, y, z - 0.1, PI / 2, 0, 0, 40);
      for (let i = 0; i < 16; i++) { const a = i * PI / 8; box(key, 0.07, r * 0.28, 0.06, body('#2a2c31', 1.3), x + Math.cos(a) * r * 2.2, y + Math.sin(a) * r * 2.2, z - 0.03, 0, 0, a + PI / 2); }
      ring(key, r * 2.5, 0.05, metal('#7b818b'), x, y, z - 0.03);
      for (let i = 0; i < 3; i++) {
        const a = PI / 2 + i * PI * 2 / 3 + PI / 3; // pontas para baixo/lados: triângulo invertido
        const cx = x + Math.cos(a) * r * 1.75, cy = y + Math.sin(a) * r * 1.75;
        pb(key, r * 0.34, r * 1.1, 0.16, body('#17181b', 1.3), cx, cy, z + 0.12, 0.04, 0, 0, a + PI / 2);
        fr(key, r * 0.04, 0.05, r * 0.3, 0.12, r * 0.55, metal('#aab0ba'), x + Math.cos(a) * r * 1.2, y + Math.sin(a) * r * 1.2, z + 0.14, 0, 0, a - PI / 2);
      }
    }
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
    const rand = rng(seed), count = Math.round(n * (0.6 + c.detail * 1.4));
    for (let i = 0; i < count; i++) {
      const u = a0 + (a1 - a0) * rand(), v = b0 + (b1 - b0) * rand(), kind = rand();
      const put = (wa, hb, t, mat, uu = u, vv = v) => {
        if (axis === 'z') box(key, wa, hb, t, mat, uu, vv, sign * (off + t / 2));
        else box(key, t, hb, wa, mat, sign * (off + t / 2), vv, uu);
      };
      if (kind < 0.25) {
        const w = 0.26 + rand() * 0.2;
        for (let j = -1; j <= 1; j++) put(w, 0.035, 0.05, dark(), u, v + j * 0.08);
      } else if (kind < 0.4) {
        const pw = 0.22 + rand() * 0.2;
        put(pw, 0.12, 0.05, dark());
        put(pw * 0.7, 0.07, 0.07, body(color, 1.4), u, v);
      } else if (kind < 0.55) {
        if (axis === 'z') bolt(key, u, v, sign * off, 'z', sign, 0.04); else bolt(key, sign * off, v, u, 'x', sign, 0.04);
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
  const fChest = D * (c.chestPlate && !noob ? 0.57 : 0.5);
  const AT = Math.max(1, Math.round(c.armTiers)), LT = Math.max(1, Math.round(c.legTiers));

  /* ---------- quadril (calça larga que sobe até o peito) ---------- */
  const hipH = d.pelvisH + 0.6, HD = Math.max(D, LD);
  orb('hips', 1, body(PC, 1.05), 0, hipH / 2 - 0.3, 0, PW * 0.52, hipH * 0.5, HD * 0.5);
  // faixa superior do quadril + fivela
  if (!noob) {
  pb('hips', PW * 1.0, 0.16, HD * 1.0, body('#111214'), 0, hipH - 0.38, 0, 0.04);
  pb('hips', PW * 0.98, 0.07, HD * 1.02, body(PC, 1.4), 0, hipH - 0.5, 0, 0.02);
  }
  // plaquinha entre as pernas (virilha) e traseira
  if (!c.pantsReal) {
  pb('hips', LX * 0.9, 0.5, 0.16, body('#17181b'), 0, -0.02, HD * 0.5 + 0.03, 0.04);
  pb('hips', PW * 0.5, 0.42, 0.14, body('#1a1b1e'), 0, 0.05, -HD * 0.5 - 0.04, 0.04);
  }
  // bolsos frontais com abas e parafusos
  if (!c.pantsReal) for (const s of [1, -1]) {
    pb('hips', LW * 0.62, 0.34, 0.1, body(PC, 1.25), s * LX, 0.12, HD * 0.5 + 0.03, 0.04);
    box('hips', LW * 0.6, 0.03, 0.12, dark(), s * LX, 0.0, HD * 0.5 + 0.035);
    boltRow('hips', 'z', 1, s * LX - 0.18, 0.22, HD * 0.5 + 0.08, 2, 0.36, 0, 0, 0.035);
  }
  if (armored && !noob) {
    for (const s of [1, -1]) {
      pb('hips', 0.32, 0.9, HD * 0.9, body(c.torsoColor, 1.28), s * (PW / 2 + 0.05), 0.1, 0, 0.07);
      pb('hips', LW * 0.7, 0.34, 0.2, body(c.torsoColor, 1.42), s * LX, d.pelvisH + 0.05, HD * 0.5 + 0.04, 0.05);
      vent('hips', 0.22, 0.5, s * (PW / 2 + 0.22), 0.1, 0.0, 4, 'x', s);
      lightBar('hips', 0.04, 0.4, s * (PW / 2 + 0.1), 0.1, HD * 0.5 - 0.02, 0.9);
    }
  }
  if (c.coat) {
    // saia do casaco na cintura; as abas de baixo ficam nas pernas (veja o laço das pernas) e acompanham o movimento
    pb('hips', PW * 1.07, 0.36, HD * 1.14, fabric(c.coatColor, 1.1), 0, hipH - 0.5, 0, 0.06);
    pb('hips', PW * 1.09, 0.07, HD * 1.17, fabric(c.coatColor, 0.7), 0, hipH - 0.7, 0, 0.02);
    boltRow('hips', 'z', 1, -PW * 0.12, hipH - 0.5, HD * 0.57 + 0.02, 2, PW * 0.24, 0, 0, 0.045);
    if (c.coatCloth) {
      // casaco de pano: malha única presa na cintura (os pontos do topo seguem o quadril; o resto cai e balança)
      const len = Math.min(c.coatLen, d.thigh + d.shin * 0.85);
      const geo = coatSkirtGeo(PW * 0.55, HD * 0.6, len, c.coatFlare * 0.9, 0.55);
      const mesh = new THREE.Mesh(geo, fabric(c.coatColor, 1.0));
      mesh.position.set(0, hipH - 0.72, 0);
      mesh.userData.part = true; mesh.userData.isCoatCloth = true;
      const root = new THREE.Group();
      root.name = 'coatCloth'; root.userData.isCoatClothRoot = true;
      root.add(mesh);
      rig.parts.hips.add(root);
      meshes.push(mesh);
      coatCloth = { root, mesh, params: coatClothParams(c) };
    }
  }

  /* ---------- torso ---------- */
  const chestH = H * 0.62, absH = H * 0.46;
  const lowerCol = armored ? c.torsoColor : PC;
  if (noob) {
    // Torso liso estilo "Large Noob": peito largo e cheio, cintura grossa, ombros/topo arredondados — sem placas, costelas ou grades.
    const yT = H + 0.14, yB = -0.16, tl = yT - yB, ww = mix(c.waist, 1, 0.5);
    const rxK = [[-0.1, ww * 0.97], [0.2, ww], [0.5, 1.0], [0.7, 1.05], [0.9, 1.0], [1.1, 0.78]];
    const rzK = [[-0.1, 0.9], [0.2, 0.98], [0.5, 1.0], [0.7, 1.0], [0.9, 0.9], [1.1, 0.74]];
    add('spine', G('nbT' + [W, H, D, c.waist].map(r3).join('_'), () => softLoft(tl, (t) => {
      const s = (yT - t * tl) / H;
      return [W * 0.5 * keyLerp(rxK, s), D * 0.5 * keyLerp(rzK, s), 0, 0];
    }, { n: 2.5, capT: Math.min(0.4, 0.6 / tl), capB: Math.min(0.3, 0.3 / tl), nu: 48, nv: 32, y0: yT })), body(c.torsoColor), 0, 0, 0);
  } else {
  pb('spine', W * c.waist, absH, D * 0.92, body(lowerCol, armored ? 0.85 : 1.0), 0, absH / 2, 0, 0.07);
  // Casco principal elipsoidal: peito cheio, cintura estreita e ombros suavemente arredondados.
  orb('spine', 1, body(c.torsoColor), 0, H * 0.52, 0, W * 0.535, H * 0.53, D * 0.535);
  pb('spine', W * 1.01, 0.2, D * 1.02, body(c.torsoColor, 1.15), 0, H - 0.1, 0, 0.06);
  // barriga: costelas horizontais (abdômen segmentado)
  {
    const nR = 3, y0 = absH * 0.08, y1 = absH * 0.92, step = (y1 - y0) / nR;
    for (let i = 0; i < nR; i++) {
      pb('spine', W * c.waist * 0.8, step * 0.78, 0.1, body(lowerCol, 1.12 - i * 0.05), 0, y0 + step * (i + 0.5), D * 0.46 + 0.035, 0.035);
      box('spine', W * c.waist * 0.84, 0.025, 0.1, dark(), 0, y0 + step * i, D * 0.46 + 0.03);
    }
    // sulco central e laterais da barriga
    box('spine', 0.03, absH * 0.9, 0.08, dark(), 0, absH * 0.5, D * 0.46 + 0.06);
  }
  // gola/pescoço: anel e trapézios inclinados
  cyl('spine', 0.62, 0.74, 0.16, body('#111214'), 0, H + 0.02, 0, 0, 0, 0, 10);
  for (const s of [1, -1]) {
    pb('spine', W * 0.34, 0.16, D * 0.7, body(c.torsoColor, 1.2), s * W * 0.2, H + 0.1, -0.05, 0.05, 0, 0, -s * 0.28);
  }
  if (tv) {
    for (const s of [1, -1]) box('spine', 0.05, H * 0.62, 0.04, dark(), s * W * 0.2, H * 0.62, D * 0.5 + 0.005);
    cyl('spine', 0.62, 0.7, 0.16, dark(), 0, H * 0.78, fChest - 0.03, PI / 2, PI / 8, 0, 8);
    box('spine', 0.03, 0.55, 0.04, glow(), 0, H * 0.78 + 0.62, fChest + 0.02);
    // peitoral: placas em V + frestas + risca laranja
    for (const s of [1, -1]) {
      pb('spine', W * 0.3, H * 0.42, 0.1, body(c.torsoColor, 1.15), s * W * 0.3, H * 0.62, D * 0.5 + 0.045, 0.04, 0, 0, -s * 0.08);
      boltRow('spine', 'z', 1, s * W * 0.3 - 0.15, H * 0.4, D * 0.5 + 0.12, 2, 0.3, 0, 0, 0.035);
    }
  } else if (c.chestPlate) {
    pb('spine', W * 0.74, H * 0.5, D * 1.1, body(c.torsoColor, 0.78), 0, H * 0.68, 0, 0.09);
    pb('spine', W * 0.6, H * 0.18, D * 1.12, body(c.torsoColor, 1.05), 0, H * 0.3, 0, 0.07);
    cyl('spine', W * 0.2, W * 0.22, 0.2, dark(), 0, H * 0.74, D * 0.55 - 0.03, PI / 2, 0, 0, 28);
    // placas peitorais laterais em degrau + respiros
    for (const s of [1, -1]) {
      pb('spine', W * 0.2, H * 0.4, D * 1.04, body(c.torsoColor, 1.1), s * W * 0.42, H * 0.64, 0, 0.06);
      hexPort('spine', 0.13, s * W * 0.42, H * 0.46, D * 0.52);
      box('spine', W * 0.1, 0.03, 0.06, dark(), s * W * 0.22, H * 0.34, D * 0.55 + 0.03);
    }
    boltRow('spine', 'z', 1, -W * 0.28, H * 0.34, D * 0.56 + 0.05, 3, W * 0.28, 0, 0, 0.04);
  } else {
    pb('spine', W * 0.62, H * 0.34, D * 1.05, body('#141517'), 0.05 * W, H * 0.78, 0, 0.07);
    for (const s of [1, -1]) box('spine', 0.05, H * 0.45, 0.04, dark(), s * W * 0.31, H * 0.42, D * 0.5 + 0.005);
    // peitoral do Protótipo A: placas laterais, respiros e linhas
    for (const s of [1, -1]) {
      pb('spine', W * 0.18, H * 0.34, 0.1, body(c.torsoColor, 1.15), s * W * 0.4, H * 0.62, D * 0.5 + 0.04, 0.04);
      vent('spine', W * 0.12, 0.22, s * W * 0.4, H * 0.36, D * 0.5, 3, 'z', 1);
    }
  }
  if (c.bellyPlate) {
    pb('spine', W * c.waist * 0.82, H * 0.32, D * 1.0, body('#202226'), 0, H * 0.22, 0, 0.07);
    for (let i = 0; i < 3; i++) box('spine', W * c.waist * 0.6, 0.025, 0.06, dark(), 0, H * 0.14 + i * 0.16, D * 0.5 + 0.035);
  }
  if (armored) {
    for (const s of [1, -1]) {
      pb('spine', W * 0.36, 0.14, D * 0.92, body(c.torsoColor, 1.28), s * W * 0.3, H + 0.05, 0, 0.05, 0, 0, -s * 0.1);
      pb('spine', W * 0.22, 0.1, D * 0.6, body(c.torsoColor, 1.48), s * W * 0.34, H + 0.17, 0, 0.04, 0, 0, -s * 0.1);
      boltRow('spine', 'z', 1, s * W * 0.3 - 0.12, H + 0.07, D * 0.46 + 0.01, 2, 0.24, 0, 0, 0.03);
      // painéis inclinados nas costelas laterais
      pb('spine', 0.16, H * 0.55, D * 0.9, body(c.torsoColor, 1.34), s * (W / 2 + 0.03), H * 0.5, 0, 0.05);
      vent('spine', D * 0.5, 0.5, s * (W / 2 + 0.05), H * 0.45, 0, 4, 'x', s);
    }
  }
  } // fim do torso de armadura

  const spots = tv ? [[0, 0.78, 1]] : c.cores >= 2 ? [[0, 0.88, 0.85], [0.07, 0.6, 1.1], [0.2, 0.34, 0.4]] : [[0, 0.74, 1]];
  for (let i = 0; i < Math.min(spots.length, Math.max(0, Math.round(c.cores))); i++) {
    const [fx, fy, k] = spots[i];
    core('spine', 0.3 * c.coreSize * k, fx * W * 0.5, H * fy, fChest);
  }
  if (c.cores >= 2 && !tv && !c.chestPlate) box('spine', 0.1, 0.08, 0.08, glow(), W * 0.5 * 0.3, H * 0.62, fChest + 0.04);
  if (c.bellyLights && !noob) for (const s of [1, -1]) {
    pb('spine', 0.55, 0.16, 0.12, dark(), s * W * 0.27, H * 0.16, D * 0.5 * 0.92 + 0.04, 0.03);
    box('spine', 0.42, 0.07, 0.08, glow(), s * W * 0.27, H * 0.16, D * 0.5 * 0.92 + 0.1);
    lightBar('spine', 0.04, 0.45, s * W * 0.46, H * 0.3, D * 0.5 * 0.92 + 0.04, 0.85); // faixas verticais nas laterais
  }
  const stripN = noob ? 0 : Math.round(c.strips);
  if (c.chestPlate && !armored && !noob) {
    for (let i = 0; i < stripN; i++) box('spine', W * 0.26, 0.04, 0.05, glow('#cfe0ff', 0.9), 0, H * 0.5 - i * 0.1, D * 0.55 + 0.03);
    pb('spine', W * 0.3, H * 0.14, 0.1, body('#8d9096'), 0, H * 0.26, D * 0.5 + 0.07, 0.03);
  } else {
    for (let i = 0; i < stripN; i++) for (const s of [1, -1]) box('spine', 0.3, 0.06, 0.06, glow(), s * W * 0.38, H * 0.86 - i * 0.18, fChest + 0.02);
  }
  if (c.belt) {
    pb('spine', W * c.waist * 1.04, 0.24, D * 0.96, body('#101113'), 0, 0.22, 0, 0.04);
    pb('spine', 0.46, 0.34, 0.1, trim(), 0, 0.22, D * 0.5 + 0.02, 0.03);
    for (const x of [-0.08, 0.08]) box('spine', 0.04, 0.2, 0.04, dark(), x, 0.22, D * 0.5 + 0.075);
    for (const s of [1, -1]) boltRow('spine', 'z', 1, s * W * 0.2, 0.22, D * 0.5 + 0.03, 3, s * 0.2, 0, 0, 0.035);
  }
  if (c.beltTv && c.belt) {
    // mini TV no cinto: moldura grossa, tela branca e botões
    pb('spine', 0.95, 0.62, 0.26, body('#111214'), 0, 0.22, D * 0.5 + 0.1, 0.06);
    pb('spine', 0.78, 0.46, 0.06, screen(), 0, 0.23, D * 0.5 + 0.24, 0.04);
    for (let i = 0; i < 2; i++) cyl('spine', 0.035, 0.035, 0.05, metal('#8c929b'), 0.3 + i * 0.1, 0.0, D * 0.5 + 0.2, PI / 2, 0, 0, 10);
  }
  if (c.cracks) {
    const y0 = H * 0.3, y1 = H - 0.2;
    const cx1 = noob ? W * 0.3 : W / 2 - 0.1; // no corpo liso o peito curva: rachaduras mais perto do centro
    crack('spine', { x0: 0.3, x1: cx1, y0, y1 }, fChest + 0.02, 0);
    crack('spine', { x0: -cx1, x1: -0.3, y0, y1 }, fChest + 0.02, 17);
  }
  if (!noob) {
  // costas: coluna central, placas e escapes
  pb('spine', 0.4, H * 0.92, 0.14, body('#17181b'), 0, H * 0.5, -D * 0.5 - 0.05, 0.04);
  for (let i = 0; i < 4; i++) pb('spine', W * 0.62, 0.14, 0.1, body(c.torsoColor, 0.9 + i * 0.05), 0, H * (0.22 + i * 0.2), -D * 0.5 - 0.1, 0.03);
  if (c.backPanels) {
    for (const s of [1, -1]) {
      pb('spine', W * 0.36, H * 0.85, 0.16, body(c.torsoColor, 0.8), s * W * 0.3, H * 0.52, -D * 0.5 - 0.12, 0.05, 0, s * 0.3, 0);
      pb('spine', W * 0.18, H * 0.5, 0.12, body(c.torsoColor, 1.1), s * W * 0.4, H * 0.55, -D * 0.5 - 0.24, 0.04, 0, s * 0.3, 0);
      cyl('spine', 0.2, 0.24, 0.7, dark(), s * W * 0.18, H * 0.4, -D * 0.5 - 0.35, PI / 2, 0, 0, 12);
      ring('spine', 0.22, 0.04, metal('#7b818b'), s * W * 0.18, H * 0.4, -D * 0.5 - 0.7);
    }
  }
  // cabos de hidráulica do pescoço aos ombros
  for (const s of [1, -1]) tube('spine', [[s * 0.3, H + 0.02, -D * 0.2], [s * W * 0.3, H + 0.22, -D * 0.38], [s * (W / 2 + 0.1), H - 0.1, -D * 0.2]], 0.06, rubber());
  const sideA = W * 0.2, sideB = W / 2 - 0.1;
  const yLow = c.chestPlate ? H * 0.06 : H * 0.1, yHigh = c.chestPlate ? H * 0.4 : H * 0.62;
  for (const s of [1, -1]) {
    const lo = s > 0 ? sideA : -sideB, hi = s > 0 ? sideB : -sideA;
    greeble('spine', 'z', 1, lo, hi, yLow, yHigh, D * 0.46, 5, sd + (s > 0 ? 0 : 11), c.torsoColor);
    greeble('spine', 'z', -1, lo, hi, H * 0.15, H * 0.85, D * 0.5, 5, sd + 41 + (s > 0 ? 0 : 5), c.torsoColor);
  }
  } // fim dos detalhes de armadura das costas

  /* ---------- ombros (fixos no torso) ---------- */
  const sh = c.shoulderStyle, ss = c.shoulderSize, ss0 = ss;
  for (const s of [1, -1]) {
    if (noob) {
      // ombro em bola lisa (os morphs com ombreira ganham um ombro maior), da cor do braço
      const sR = AW * (0.56 + (sh !== 'none' ? 0.08 * Math.min(ss, 1.5) : 0));
      orb('spine', sR, body(c.armColor), s * (W / 2 + AW * 0.16), H - AW * 0.3, 0, 1.0, 0.95, (AD / AW) * 0.98);
      continue;
    }
    orb('spine', AW * 0.48, body(c.torsoColor, 1.16), s * (W / 2 + AW * 0.16), H - AW * 0.24, 0, 1.0, 0.82, 0.9);
    orb('spine', AW * 0.28, dark(), s * (W / 2 + AW * 0.2), H - AW * 0.24, AD * 0.28, 1.0, 0.9, 0.52);
  }
  if (sh !== 'none' && !noob) {
    for (const s of [1, -1]) {
      if (sh === 'pad' || sh === 'both') {
        // ombreira: lâminas inclinadas sobrepostas (como telhas) que cobrem o topo do braço e descem pelo lado de fora
        const x0 = s * (W / 2 + AW / 2), nL = Math.max(2, Math.min(5, Math.round(c.pauldronLayers))), kk = 0.8 + 0.2 * ss;
        for (let i = nL - 1; i >= 0; i--) {
          const w = AW * (1 + 0.12 * i) * kk, h = 0.5 * ss, dd = AD * (1.12 + 0.07 * i) * (0.85 + 0.15 * ss);
          const cx = x0 + s * AW * (0.04 + 0.07 * i), cy = H + 0.42 * ss - i * 0.34 * ss, rz = -s * (0.16 + 0.08 * i);
          pb('spine', w, h, dd, body(c.torsoColor, 1.3 - 0.12 * (i % 3)), cx, cy, 0, 0.07 * ss, 0, 0, rz);
          pb('spine', w * 0.96, 0.06, dd * 1.02, body(c.torsoColor, 1.9), cx, cy + h * 0.38, 0, 0.02, 0, 0, rz);
        }
        pb('spine', 0.16 * ss, 1.0 * ss, AD * 1.12 * ss, steel(), x0 + s * AW * 0.66 * kk, H - 0.42 * ss, 0, 0.04, 0, 0, -s * 0.08);
        fr('spine', AW * 0.45 * ss, AD * 0.5 * ss, AW * 0.8 * ss, AD * 0.85 * ss, 0.18 * ss, body(c.torsoColor, 1.5), x0 + s * AW * 0.02, H + 0.62 * ss, 0, 0, 0, -s * 0.12);
        lightBar('spine', AW * 0.32 * ss, 0.045, x0 + s * AW * 0.36, H + 0.05 * ss, AD * 0.62 * ss + 0.03, 0.9);
      }
      if (sh === 'cylinder' || sh === 'both') {
        const x = s * (W / 2 + AW * (sh === 'both' ? 0.7 : 0.26));
        const y0 = H + (sh === 'both' ? 0.7 * ss : 0.02);
        cyl('spine', 0.5 * ss, 0.54 * ss, 0.08, body('#0d0e10'), x, y0 + 0.04, 0, 0, 0, 0, 24); // base escura
        cyl('spine', 0.4 * ss, 0.44 * ss, 0.34 * ss, body(c.armColor, 0.9), x, y0 + 0.17 * ss, 0, 0, 0, 0, 24);
        for (let i = 0; i < 8; i++) { // ranhuras verticais no corpo do pino
          const a = i * PI / 4;
          box('spine', 0.03, 0.26 * ss, 0.03, dark(), x + Math.cos(a) * 0.42 * ss, y0 + 0.17 * ss, Math.sin(a) * 0.42 * ss, 0, -a, 0);
        }
        cyl('spine', 0.44 * ss, 0.44 * ss, 0.07, body('#0d0e10'), x, y0 + 0.2 * ss, 0, 0, 0, 0, 24);
        orb('spine', 0.4 * ss, body(c.armColor, 1.25), x, y0 + 0.34 * ss, 0, 1, 0.55, 1);
        ring('spine', 0.36 * ss, 0.025, metal('#8c929b'), x, y0 + 0.3 * ss, 0, PI / 2, 0, 0);
      }
    }
  }
  // cápsulas de canhão atrás/ao lado dos ombros (Titan Câmera)
  if (c.cannons) {
    for (const s of [1, -1]) {
      const x = s * (W / 2 + AW + 0.32), r = 0.46, top = H + 1.5, bot = H - 2.6, h = top - bot;
      cyl('spine', r, r * 1.05, h, body('#1b1c20'), x, bot + h / 2, -0.1, 0, 0, 0, 16);
      for (const f of [0.1, 0.35, 0.6, 0.86]) cyl('spine', r * 1.14, r * 1.14, 0.16, body('#34373d'), x, bot + h * f, -0.1, 0, 0, 0, 16);
      for (const sx of [-1, 1]) pb('spine', 0.26, 0.55, r * 1.5, body('#17181b'), x + sx * 0.28, top + 0.2, -0.1, 0.04);
      cyl('spine', 0.14, 0.18, 0.3, dark(), x, top + 0.1, -0.1, 0, 0, 0, 12); // boca do cano
      for (let i = 0; i < 2; i++) pb('spine', 0.22, 0.18, 0.1, body('#d6a200'), x - s * 0.1, bot + 0.8 + i * 0.3, r + 0.0 - 0.1 + 0.08, 0.03, 0, 0, s * 0.5);
      // pistões de apoio ligando a cápsula ao ombro
      for (const yy of [bot + h * 0.3, bot + h * 0.7]) cyl('spine', 0.05, 0.05, 0.7, metal(), x - s * 0.5, yy, -0.1, 0, 0, PI / 2, 8);
    }
  }

  // Propulsor duplo inspirado no jetpack do Videotaper / Titan Cameraman.
  if (c.cameraJetpack) {
    const packW = W * (c.preset === 'titanCamera' ? 0.56 : 0.48);
    const packH = H * (c.preset === 'titanCamera' ? 0.62 : 0.55);
    const packZ = -D * 0.5 - 0.42;
    const packY = H * 0.56;
    pb('spine', packW, packH, 0.58, body('#11161d'), 0, packY, packZ, 0.22);
    pb('spine', packW * 0.82, packH * 0.72, 0.12, body('#252d38', 1.1), 0, packY, packZ - 0.34, 0.12);
    for (const side of [-1, 1]) {
      const x = side * packW * 0.31, y = packY - packH * 0.04;
      // tanques laterais arredondados
      cyl('spine', 0.2, 0.24, packH * 0.74, body('#202832'), x, y, packZ - 0.12, 0, 0, 0, 24);
      ring('spine', 0.205, 0.035, metal('#788493'), x, packY + packH * 0.31, packZ - 0.12, PI / 2, 0, 0);
      // turbina principal: corpo curto, lábio metálico e núcleo emissivo voltado para trás
      cyl('spine', 0.34, 0.39, 0.68, body('#0a0e13'), side * packW * 0.22, packY - packH * 0.18, packZ - 0.55, PI / 2, 0, 0, 28);
      ring('spine', 0.34, 0.055, metal('#a6b0bd'), side * packW * 0.22, packY - packH * 0.18, packZ - 0.92);
      cyl('spine', 0.245, 0.245, 0.06, glow(c.glowColor, 0.72), side * packW * 0.22, packY - packH * 0.18, packZ - 0.93, PI / 2, 0, 0, 28);
      for (let i = 0; i < 5; i++) {
        const a = i * PI * 2 / 5;
        pb('spine', 0.07, 0.2, 0.06, metal('#687483'), side * packW * 0.22 + Math.cos(a) * 0.27, packY - packH * 0.18 + Math.sin(a) * 0.27, packZ - 0.96, 0.025);
      }
      tube('spine', [[side * W * 0.24, H * 0.74, -D * 0.38], [side * packW * 0.46, packY + packH * 0.22, packZ], [side * packW * 0.44, packY - packH * 0.24, packZ - 0.22]], 0.045, rubber());
    }
    for (const side of [-1, 1]) {
      pb('spine', 0.16, packH * 0.76, 0.24, body('#303946'), side * (packW * 0.5 + 0.03), packY, packZ + 0.03, 0.07, 0, 0, -side * 0.08);
    }
  }

  // Câmeras CCTV de ombro do Titan Câmera: módulos de vigilância independentes, não telas.
  if (c.shoulderCameras) {
    for (const side of [-1, 1]) {
      const x = side * (W * 0.5 + AW * 0.66), y = H + 1.02, z = 0.14;
      // Berço articulado e suporte em U: a CCTV fica claramente acima da ombreira, não fundida ao braço.
      orb('spine', 0.34, body('#090e15'), x, y - 0.52, z - 0.12, 1.15, 0.82, 1.0);
      ring('spine', 0.3, 0.045, metal('#68788a'), x, y - 0.42, z + 0.02, PI / 2, 0, 0);
      pb('spine', 0.22, 0.72, 0.24, body('#121b27'), x, y - 0.08, z - 0.24, 0.08, 0, 0, -side * 0.12);
      pb('spine', 1.02, 0.82, 1.0, body('#101923'), x, y + 0.18, z, 0.24, 0, -side * 0.11, 0);
      pb('spine', 0.78, 0.68, 0.1, body('#070d15'), x, y + 0.17, z + 0.52, 0.2);
      // lente frontal grande, com aro de aço e vidro azul profundo.
      cyl('spine', 0.31, 0.34, 0.42, body('#0a111a'), x, y + 0.17, z + 0.62, PI / 2, 0, 0, 32);
      ring('spine', 0.29, 0.045, metal('#8998aa'), x, y + 0.17, z + 0.84);
      cyl('spine', 0.235, 0.25, 0.1, body('#071321'), x, y + 0.17, z + 0.86, PI / 2, 0, 0, 32);
      orb('spine', 0.19, glow(c.glowColor, 0.92), x, y + 0.17, z + 0.91, 1, 1, 0.52);
      orb('spine', 0.055, glow('#e9f7ff', 0.8), x - side * 0.055, y + 0.24, z + 0.95, 1, 1, 0.4);
      for (const outer of [-1, 1]) {
        cyl('spine', 0.085, 0.085, 0.22, metal('#69798b'), x + outer * 0.52, y + 0.18, z + 0.06, 0, 0, PI / 2, 18);
        bolt('spine', x + outer * 0.43, y + 0.48, z + 0.47, 'z', 1, 0.04);
      }
      // tampa superior e sinalizador vermelho de gravação.
      pb('spine', 0.68, 0.1, 0.72, body('#263342'), x, y + 0.62, z - 0.02, 0.04);
      orb('spine', 0.065, glow('#ff3434', 0.75), x + side * 0.28, y + 0.65, z + 0.22, 1, 0.72, 0.72);
      vent('spine', 0.42, 0.22, x, y - 0.1, z - 0.51, 4, 'z', -1);
      tube('spine', [[x, y - 0.42, z - 0.28], [x, y - 0.72, z - 0.46], [side * (W * 0.5 + AW * 0.38), H + 0.12, -D * 0.22]], 0.055, rubber());
    }
  }

  // TVs nos ombros: monitor inclinado com tela, moldura grossa, placas segmentadas e mini-turbinas atrás
  if (c.shoulderTv) {
    for (const s of [1, -1]) {
      const x = s * (W / 2 + AW * 0.62), y = H + 1.15 * ss0, z = -0.05, tilt = -s * 0.2;
      pb('spine', 1.25, 0.95, 0.75, body('#121315'), x, y, z, 0.09, 0, -s * 0.18, tilt);
      pb('spine', 1.0, 0.72, 0.08, screen(), x + s * 0.02, y + 0.01, z + 0.42, 0.05, 0, -s * 0.18, tilt);
      pb('spine', 1.1, 0.12, 0.8, body('#2a2c31', 1.35), x, y + 0.52, z, 0.04, 0, -s * 0.18, tilt); // tampa
      for (let i = 0; i < 3; i++) pb('spine', 1.15 - i * 0.08, 0.1, 0.12, body('#34373d', 1.1 + i * 0.1), x + s * 0.03 * i, y - 0.26 - i * 0.14, z + 0.4, 0.03, 0, -s * 0.18, tilt); // placas segmentadas
      for (const tx of [-0.28, 0.28]) { // mini-turbinas
        cyl('spine', 0.2, 0.22, 0.5, body('#1b1c20'), x + tx, y + 0.05, z - 0.6, PI / 2, 0, 0, 20);
        cyl('spine', 0.14, 0.14, 0.06, glow(c.glowColor, 0.8), x + tx, y + 0.05, z - 0.86, PI / 2, 0, 0, 20);
        ring('spine', 0.22, 0.03, metal('#8c929b'), x + tx, y + 0.05, z - 0.4);
        for (let i = 0; i < 6; i++) { const a = i * PI / 3; box('spine', 0.03, 0.12, 0.05, metal('#9aa0aa'), x + tx + Math.cos(a) * 0.08, y + 0.05 + Math.sin(a) * 0.08, z - 0.84, 0, 0, a); }
      }
      pb('spine', 0.5, 0.5, 0.5, body('#0d0e10'), x - s * 0.3, y - 0.45, z - 0.1, 0.05); // suporte no ombro
      halo('spine', 0.9, x, y, z + 0.5);
    }
  }
  // mochila com propulsor central e garras de três lâminas em braços articulados (Titan TV Man 2.0)
  if (c.backpack) {
    const bz = -D / 2 - 0.85, bw = W * 0.6, bhh = H * 0.8;
    pb('spine', bw, bhh, 0.95, body('#101113'), 0, H * 0.52, bz, 0.12);
    pb('spine', bw * 0.9, 0.14, 1.0, body('#2a2c31', 1.3), 0, H * 0.52 + bhh / 2 - 0.1, bz, 0.04);
    vent('spine', bw * 0.55, bhh * 0.3, 0, H * 0.62, bz - 0.48, 5, 'z', -1);
    for (const s of [1, -1]) lightBar('spine', 0.05, bhh * 0.5, s * bw * 0.42, H * 0.5, bz - 0.48, 0.8);
    // propulsor: bocal com aro, aletas em garra apontando para baixo e fogo
    cyl('spine', 0.42, 0.34, 0.45, body('#17181b'), 0, H * 0.52 - bhh / 2 - 0.15, bz, 0, 0, 0, 24);
    fr('spine', 0.68, 0.68, 1.0, 1.0, 0.7, body('#0d0e10'), 0, H * 0.52 - bhh / 2 - 0.62, bz);
    ring('spine', 0.5, 0.05, metal('#9aa0aa'), 0, H * 0.52 - bhh / 2 - 0.95, bz, PI / 2, 0, 0);
    cyl('spine', 0.4, 0.4, 0.06, glow(c.glowColor, 0.9), 0, H * 0.52 - bhh / 2 - 0.93, bz, 0, 0, 0, 24);
    for (let i = 0; i < 6; i++) {
      const a = i * PI / 3;
      pb('spine', 0.1, 0.9, 0.14, metal('#7b818b'), Math.cos(a) * 0.52, H * 0.52 - bhh / 2 - 0.55, bz + Math.sin(a) * 0.52, 0.025, 0, 0, 0);
    }
    const nb = Math.min(2, Math.max(0, Math.round(c.backClaws)));
    for (let i = 0; i < nb; i++) {
      const s = i % 2 ? -1 : 1;
      tube('spine', [[s * bw * 0.4, H * 0.9, bz - 0.2], [s * bw * 0.55, H + 0.9, bz - 0.4], [s * (W / 2 + 0.7), H + 1.7, bz + 0.2], [s * (W / 2 + 1.1), H + 2.0, 0.5]], 0.11, rubber());
      const hx = s * (W / 2 + 1.1), hy = H + 2.0, hz = 0.5;
      pb('spine', 0.5, 0.5, 0.6, body('#17181b', 1.2), hx, hy, hz, 0.06); // cabeçote
      for (let j = -1; j <= 1; j++) { // três lâminas apontando para a frente, curvas para fora
        clawBlade('spine', s, 2.7 - Math.abs(j) * 0.4, 0.34, 0.5, 0.09, body('#26272b', 1.1), hx + s * j * 0.0, hy + j * 0.3, hz + 0.3, -PI / 2, 0, 0);
        clawBlade('spine', s, 2.55 - Math.abs(j) * 0.4, 0.07, 0.5, 0.1, glow(), hx, hy + j * 0.3, hz + 0.33, -PI / 2, 0, 0);
      }
    }
  }

  /* ---------- pescoço e cabeça ---------- */
  cyl('neck', 0.3, 0.38, d.neckLen + 0.25, body('#131416'), 0, d.neckLen / 2, 0);
  for (let i = 0; i < 3; i++) ring('neck', 0.34 + i * 0.01, 0.025, rubber(), 0, 0.02 + i * 0.1, 0, PI / 2, 0, 0);
  for (let i = 0; i < 6; i++) { const a = i * PI / 3; box('neck', 0.05, d.neckLen * 0.9, 0.05, dark(), Math.cos(a) * 0.36, d.neckLen * 0.5, Math.sin(a) * 0.36, 0, -a, 0); } // cabos do pescoço
  cyl('neck', 0.46, 0.46, 0.08, metal('#6c717a'), 0, d.neckLen + 0.12, 0, 0, 0, 0, 16); // anel de encaixe da cabeça
  buildHead(c, d, { fr, pb, box, cyl, orb, ring, add, body, glow, screen, trim, steel, dark, halo, blade, bolt, boltRow, vent, lightBar, hexPort, metal, rubber, tube });

  /* ---------- braços ---------- */
  const ovh = AW * 0.5, rHinge = Math.min(AW, AD) * 0.38;
  for (const [limb, s] of [['armL', 1], ['armR', -1]]) {
    const [kUp, kLo, kHand] = [limb + '_up', limb + '_lo', limb + '_hand'];
    const upH = d.upper + ovh, foH = d.fore;
    if (noob) {
      // braço liso estilo "Large Noob": cilindro grosso afunilado, ombro e cotovelo em bola
      const ac = body(c.armColor), U = d.upper, tU = ovh + U + 0.2, tF = 0.14 + foH - 0.06;
      const fu = (t) => keyLerp([[0, 0.96], [0.22, 1.05], [0.7, 0.97], [1, 0.88]], t);
      const ff = (t) => keyLerp([[0, 0.9], [0.2, 1.0], [0.75, 0.84], [1, 0.74]], t);
      add(kUp, G('nbU' + [AW, AD, U].map(r3).join('_'), () => softLoft(tU, (t) => [aw1 * 0.5 * fu(t), AD * 0.5 * fu(t)],
        { n: 2.4, capT: Math.min(0.4, 0.55 / tU), capB: Math.min(0.4, 0.4 / tU), y0: ovh })), ac, 0, 0, 0);
      orb(kLo, AW * 0.44, ac, 0, 0, 0, 1, 1, (AD / AW) * 0.98); // cotovelo
      add(kLo, G('nbF' + [AW, AD, foH].map(r3).join('_'), () => softLoft(tF, (t) => [aw1 * 0.5 * ff(t), AD * 0.5 * ff(t)],
        { n: 2.4, capT: Math.min(0.4, 0.2 / tF), capB: Math.min(0.4, 0.34 / tF), y0: 0.14 })), ac, 0, 0, 0);
    } else if (!armored) {
      // braço em LAJE em camadas
      orb(kUp, 1, body(c.armColor), 0, ovh - upH / 2, 0, aw1 * 0.53, upH * 0.56, AD * 0.53);
      pb(kUp, aw1 * 1.02, 0.22, AD * 1.02, body(c.armColor, 1.18), 0, ovh - 0.11, 0, 0.06);
      const tH = (upH - 0.4) / AT;
      for (let i = 0; i < AT; i++) {
        const y = ovh - 0.3 - tH * (i + 0.5), wob = i % 2 ? 1.0 : 1.035;
        pb(kUp, aw1 * wob, tH - 0.05, AD * wob * 1.005, body(c.armColor, 1 + (i % 2 ? -0.06 : 0.08)), 0, y, 0, 0.07);
        box(kUp, aw1 * 1.045, 0.035, AD * 1.045, dark(), 0, y - tH / 2 + 0.01, 0);
      }
      // painel frontal embutido + painéis laterais + parafusos
      pb(kUp, aw1 * 0.62, upH * 0.5, 0.08, body(c.armColor, 1.15), 0, ovh - upH * 0.5, AD / 2 + 0.035, 0.03);
      boltRow(kUp, 'z', 1, -aw1 * 0.24, ovh - 0.42, AD / 2 + 0.08, 2, aw1 * 0.48, 0, 0, 0.04);
      pb(kUp, 0.08, upH * 0.5, AD * 0.6, body(c.armColor, 1.12), s * (aw1 / 2 + 0.035), ovh - upH * 0.5, 0, 0.03);
      pb(kUp, 0.08, upH * 0.5, AD * 0.6, body(c.armColor, 1.12), -s * (aw1 / 2 + 0.035), ovh - upH * 0.5, 0, 0.03);
      // cobertura do cotovelo (tampa traseira + discos laterais)
      pb(kUp, aw1 * 0.9, 0.32, 0.18, body(c.armColor, 0.85), 0, -d.upper + 0.1, -AD / 2 - 0.05, 0.05);
      cyl(kLo, rHinge, rHinge, aw1 * 1.03, body('#101113'), 0, 0, 0, 0, 0, PI / 2);
      for (const sx of [-1, 1]) {
        cyl(kLo, rHinge * 0.8, rHinge * 0.8, 0.06, metal('#6c717a'), sx * (aw1 * 0.52 + 0.02), 0, 0, 0, 0, PI / 2, 18);
        bolt(kLo, sx * (aw1 * 0.52 + 0.04), 0, 0, 'x', sx, 0.06);
      }
      orb(kLo, 1, body(c.armColor, 0.96), 0, -foH / 2 - 0.02, 0, aw1 * 0.55, foH * 0.56, AD * 0.55);
      for (let i = 0; i < AT; i++) { // camadas do antebraço
        const y = -0.28 - (foH - 0.55) / AT * (i + 0.5);
        pb(kLo, aw1 * (1.075 + i * 0.012), (foH - 0.55) / AT - 0.05, AD * (1.09 + i * 0.012), body(c.armColor, 1 + (i % 2 ? -0.05 : 0.06)), 0, y, 0, 0.06);
      }
      vent(kLo, aw1 * 0.5, foH * 0.28, 0, -foH * 0.45, -AD * 0.56, 4, 'z', -1); // aletas atrás do antebraço
      pb(kLo, aw1 * 0.55, foH * 0.34, 0.08, body(c.armColor, 1.2), 0, -foH * 0.4, AD * 0.55 + 0.035, 0.03);
      pb(kLo, aw1 * 1.12, 0.2, AD * 1.14, body(c.armColor, 1.28), 0, -foH + 0.06, 0, 0.05); // punho
      box(kLo, aw1 * 1.13, 0.03, AD * 1.15, dark(), 0, -foH + 0.17, 0);
    } else {
      orb(kUp, 1, body(c.armColor, 0.95), 0, ovh - upH / 2, 0, aw1 * 0.53, upH * 0.56, AD * 0.53);
      for (let i = 0; i < 3; i++) pb(kUp, aw1 * 0.94, 0.5, 0.26, body(c.armColor, 1.35 - i * 0.1), 0, ovh - 0.5 - i * 0.62, AD * 0.5 + 0.07, 0.07);
      pb(kUp, aw1 * 1.0, 0.3, AD * 1.08, body(c.armColor, 1.48), 0, ovh - 0.15, 0, 0.07);
      for (const x of [-0.45, 0.45]) { box(kUp, 0.2, 0.05, 0.06, glow(), s * 0.0 + x, ovh - 0.05, AD * 0.5 + 0.12); }
      // placas laterais com luz e pistões nas costas do braço
      pb(kUp, 0.2, upH * 0.7, AD * 0.8, body(c.armColor, 1.32), s * (aw1 / 2 + 0.07), ovh - upH * 0.5, 0, 0.05);
      lightBar(kUp, 0.05, upH * 0.4, s * (aw1 / 2 + 0.18), ovh - upH * 0.5, 0, 0.9);
      for (const sx of [-1, 1]) cyl(kUp, 0.06, 0.06, upH * 0.7, metal(), sx * aw1 * 0.3, ovh - upH * 0.55, -AD / 2 - 0.1, 0, 0, 0, 10);
      boltRow(kUp, 'z', 1, -aw1 * 0.3, ovh - 0.05, AD * 0.5 + 0.1, 3, aw1 * 0.3, 0, 0, 0.04);
      cyl(kLo, rHinge * 1.1, rHinge * 1.1, aw1 * 1.05, body('#17181b'), 0, 0, 0, 0, 0, PI / 2);
      for (const sx of [-1, 1]) cyl(kLo, rHinge * 0.85, rHinge * 0.85, 0.07, metal('#6c717a'), sx * (aw1 * 0.53 + 0.02), 0, 0, 0, 0, PI / 2, 18);
      orb(kLo, 1, body(c.armColor, 0.9), 0, -foH / 2 - 0.02, 0, aw1 * 0.55, foH * 0.56, AD * 0.55);
      for (const [gx, gy] of [[-0.36, 0.55], [0.36, 0.55], [-0.36, 1.4], [0.36, 1.4]]) {
        pb(kLo, 0.5, 0.62, 0.14, dark(), gx * aw1 / 0.8 * 0.8, -gy - 0.1, AD * 0.55 + 0.04, 0.04);
        pb(kLo, 0.34, 0.42, 0.1, body(c.armColor, 1.55), gx * aw1 / 0.8 * 0.8, -gy - 0.1, AD * 0.55 + 0.11, 0.03);
        hexPort(kLo, 0.1, gx * aw1 / 0.8 * 0.8, -gy - 0.1, AD * 0.55 + 0.12);
      }
      for (const sx of [-1, 1]) {
        cyl(kLo, 0.07, 0.07, foH * 0.8, metal('#aab0ba'), sx * (aw1 / 2 + 0.1), -foH * 0.45, 0, 0, 0, 0, 10);
        orb(kLo, 0.11, metal('#aab0ba'), sx * (aw1 / 2 + 0.1), -foH * 0.88, 0);
      }
      pb(kLo, aw1 * 1.1, 0.18, AD * 1.12, body(c.armColor, 1.48), 0, -foH + 0.06, 0, 0.05);
      lightBar(kLo, aw1 * 0.5, 0.05, 0, -foH + 0.28, AD * 0.55 + 0.03, 0.9);
    }
    // Pods de laser dobráveis nos antebraços: carcaça curva, dobradiças e três emissores frontais.
    if (c.armLaserPods) {
      const py = -foH * 0.52, pz = AD * 0.57 + 0.035;
      pb(kLo, aw1 * 0.86, foH * 0.38, 0.28, body('#10151c'), 0, py, pz, 0.12);
      pb(kLo, aw1 * 0.7, foH * 0.31, 0.11, body('#29323e', 1.15), 0, py, pz + 0.18, 0.08);
      for (const side of [-1, 1]) {
        const px = side * aw1 * 0.25;
        cyl(kLo, 0.13, 0.16, 0.34, body('#0a0e14'), px, py, pz + 0.27, PI / 2, 0, 0, 24);
        ring(kLo, 0.125, 0.03, metal('#8493a5'), px, py, pz + 0.46);
        orb(kLo, 0.082, glow(c.glowColor, 0.9), px, py, pz + 0.46, 1, 1, 0.48);
        cyl(kLo, 0.08, 0.09, 0.12, metal('#697687'), side * (aw1 * 0.49), py, pz + 0.04, 0, 0, PI / 2, 16);
      }
      cyl(kLo, 0.11, 0.11, 0.22, dark(), 0, py + foH * 0.21, pz - 0.02, 0, 0, 0, 18);
      ring(kLo, 0.11, 0.025, metal('#738092'), 0, py + foH * 0.21, pz + 0.08);
      lightBar(kLo, aw1 * 0.42, 0.045, 0, py - foH * 0.2, pz + 0.08, 0.55);
    }
    // Canhão pesado do Brute: duas bocas paralelas por antebraço, sobre um berço blindado articulado.
    if (c.armCannons) {
      const cy = -foH * 0.48, cz = AD * 0.52 + 0.14, barrelLen = 0.92;
      pb(kLo, aw1 * 1.05, foH * 0.56, 0.42, body('#0a1018'), 0, cy, cz - 0.08, 0.12);
      pb(kLo, aw1 * 0.92, foH * 0.38, 0.22, body('#273342', 1.12), 0, cy + 0.02, cz + 0.08, 0.08);
      for (const side of [-1, 1]) {
        const bx = side * aw1 * 0.22;
        cyl(kLo, 0.205, 0.245, barrelLen, body('#0a111a'), bx, cy, cz + 0.45, PI / 2, 0, 0, 28);
        cyl(kLo, 0.16, 0.18, 0.12, body('#1b2735'), bx, cy, cz + 0.92, PI / 2, 0, 0, 28);
        ring(kLo, 0.19, 0.045, metal('#8d9cad'), bx, cy, cz + 0.96);
        cyl(kLo, 0.112, 0.13, 0.06, body('#050b12'), bx, cy, cz + 1.0, PI / 2, 0, 0, 24);
        orb(kLo, 0.078, glow(c.glowColor, 0.88), bx, cy, cz + 1.04, 1, 1, 0.46);
        // trilho lateral com duas braçadeiras metálicas.
        pb(kLo, 0.1, foH * 0.48, 0.78, body('#3a4655'), side * aw1 * 0.47, cy, cz + 0.28, 0.035);
        for (const dz of [-0.1, 0.5]) cyl(kLo, 0.065, 0.065, 0.16, metal('#9aa8b8'), side * aw1 * 0.47, cy, cz + dz, PI / 2, 0, 0, 12);
      }
      pb(kLo, aw1 * 0.64, 0.12, 0.14, body('#111a25'), 0, cy - foH * 0.31, cz + 0.35, 0.035);
      lightBar(kLo, aw1 * 0.3, 0.045, 0, cy - foH * 0.34, cz + 0.43, 0.72);
      tube(kLo, [[-aw1 * 0.38, cy + foH * 0.1, -AD * 0.35], [-aw1 * 0.42, cy, cz - 0.06], [-aw1 * 0.33, cy - foH * 0.12, cz + 0.3]], 0.045, rubber());
      tube(kLo, [[aw1 * 0.38, cy + foH * 0.1, -AD * 0.35], [aw1 * 0.42, cy, cz - 0.06], [aw1 * 0.33, cy - foH * 0.12, cz + 0.3]], 0.045, rubber());
    }

    if (c.cracks) {
      const cw = noob ? aw1 * 0.22 : aw1 / 2 - 0.1; // braço redondo: rachaduras só na frente
      crack(kUp, { x0: -cw, x1: cw, y0: -d.upper + 0.15, y1: ovh - 0.25 }, AD / 2 + 0.015, s < 0 ? 17 : 5);
      crack(kLo, { x0: -cw, x1: cw, y0: -d.fore + 0.2, y1: -0.1 }, AD * (noob ? 0.5 : 0.54) + 0.015, s < 0 ? 29 : 23);
    }
    if (!noob) greeble(kUp, 'x', s, -AD * 0.36, AD * 0.36, -d.upper + 0.25, ovh - 0.3, aw1 / 2, 5, sd + 70 + (s > 0 ? 0 : 7), c.armColor);
    if (!noob) greeble(kLo, 'x', s, -AD * 0.36, AD * 0.36, -d.fore + 0.2, -0.2, aw1 * 0.52, 4, sd + 90 + (s > 0 ? 0 : 7), c.armColor);
    // mão: palma + dedos articulados (2 falanges) + polegar
    const hw = aw1 * 0.88, hd = AD * 0.88, palmH = AW * 0.34;
    if (noob) orb(kHand, 1, body(c.armColor), 0, -palmH * 0.5, 0, hw * 0.54, palmH * 0.62, hd * 0.54);
    else {
    pb(kHand, hw, palmH, hd, body('#121316'), 0, -palmH / 2, 0, 0.06);
    pb(kHand, hw * 1.04, 0.1, hd * 1.04, body(c.armColor, 1.2), 0, -0.02, 0, 0.03);
    pb(kHand, hw * 0.7, palmH * 0.5, 0.06, body('#1b1c20'), 0, -palmH * 0.5, hd / 2 + 0.03, 0.02);
    }
    // dedos: ossos de verdade do rig (armL_f0_1 … armL_th_2). As peças ficam nos grupos desses ossos; sem ossos de dedo
    // no rig, cai para juntas simples (grupos) que o setHandPose() dobra.
    const hdm = handDims(d, s), fw = hdm.fw, side = s > 0 ? 'L' : 'R';
    const handGroup = rig.parts[kHand], useBones = !!rig.parts[`${limb}_f0_1`];
    const addTo = (grp, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.userData.part = true;
      grp.add(m); meshes.push(m); return m;
    };
    const node = (key, parent, x, y, z) => {
      if (useBones) return rig.parts[key];
      const g = new THREE.Group(); g.name = key; g.position.set(x, y, z); parent.add(g); return g;
    };
    // falange: bloco arredondado; a ponta (última falange) é afunilada e mais curva
    const phalanx = (grp, w, l, dp, col, k, bevel = 0.03) => {
      if (noob) { addTo(grp, G('pc' + [w, l, dp].map(r3), () => capsuleGeo(w, l, dp)), body(c.armColor, 1 + (k - 1) * 0.3), 0, 0, 0); return; }
      addTo(grp, G('p' + [w, l, dp, bevel].map(r3), () => bevelGeo(w, l, dp, bevel)), body(col, k), 0, -l / 2, 0);
    };
    const knuckle = (grp, w, r) => noob ? null : addTo(grp, G('c' + [r, r, w, 14].map(r3), () => roundCyl(r, r, w, 14)), body('#0c0d0f'), 0, 0, 0, 0, 0, PI / 2);
    const chain = { fingers: [], thumb: null };
    // placa dos nós dos dedos (dorso da mão), arredondada
    if (!noob) pb(kHand, hw * 0.96, 0.12, hd * 0.98, body(c.armColor, 1.3), 0, -palmH + 0.05, 0, 0.04);
    hdm.fingers.forEach((f, i) => {
      const { z, l1, l2, l3 } = f;
      const j1 = node(`${limb}_f${i}_1`, handGroup, 0, -palmH + 0.02, z);
      knuckle(j1, hw * 0.9, fw * 0.5);
      phalanx(j1, hw * 0.9, l1, fw, '#16171a', 1.1);
      const j2 = node(`${limb}_f${i}_2`, j1, 0, -l1, 0);
      knuckle(j2, hw * 0.86, fw * 0.44);
      phalanx(j2, hw * 0.84, l2, fw * 0.95, '#1b1c20', 1.15);
      const j3 = node(`${limb}_f${i}_3`, j2, 0, -l2, 0);
      knuckle(j3, hw * 0.8, fw * 0.4);
      phalanx(j3, hw * 0.78, l3, fw * 0.9, '#202126', 1.25, 0.05);
      if (!noob) addTo(j3, G('fx' + r3(hw) + r3(fw), () => bevelGeo(hw * 0.5, 0.04, fw * 0.6, 0.02)), glow(c.glowColor, 0.6), 0, -l3 + 0.02, 0); // ponta com luz
      chain.fingers.push([j1, j2, j3]);
    });
    {
      const th = hdm.thumb;
      const t1 = node(`${limb}_th_1`, handGroup, th.x, th.y, th.z);
      if (!useBones) t1.rotation.z = s * 0.35;
      knuckle(t1, hw * 0.34, fw * 0.5);
      phalanx(t1, hw * 0.34, th.l1, hd * 0.3, '#17181b', 1.2, 0.05);
      const t2 = node(`${limb}_th_2`, t1, 0, -th.l1, 0);
      knuckle(t2, hw * 0.32, fw * 0.42);
      phalanx(t2, hw * 0.3, th.l2, hd * 0.27, '#1b1c20', 1.3, 0.05);
      chain.thumb = [t1, t2];
    }
    if (!useBones) handChains[limb] = { chain, s }; // só o modo sem ossos precisa de setHandPose
    // garras: lâminas curvas no lado de fora da mão (Titan TV). O lado direito é espelhado de verdade
    // (geometria invertida, não scale negativo), então a curva sempre abre para fora e a face não fica invertida.
    const n = Math.min(3, Math.max(0, Math.round(c.claws)));
    for (let i = 0; i < n; i++) {
      const zo = (i - (n - 1) / 2) * 0.34, ox = s * (aw1 / 2 + 0.3);
      // base: bloco chanfrado + anel de encaixe + cunha de reforço
      pb(kHand, 0.24, 0.5, 0.36, body('#17181a'), s * (aw1 / 2 + 0.15), 0.02, zo, 0.045);
      pb(kHand, 0.1, 0.34, 0.3, body('#2a2c31', 1.3), s * (aw1 / 2 + 0.29), 0.02, zo, 0.03);
      ring(kHand, 0.11, 0.032, metal('#8c929b'), ox, 0.04, zo, 0, PI / 2, 0);
      bolt(kHand, s * (aw1 / 2 + 0.28), 0.2, zo, 'x', s, 0.035);
      // lâmina principal (aço escuro) + fio brilhante + nervura central + ponta clara
      clawBlade(kHand, s, 3.1 - 0.12 * Math.abs(i - (n - 1) / 2), 0.58, 0.55, 0.1, body('#2b2d32', 1.15), ox, 0.16, zo);
      clawBlade(kHand, s, 2.98 - 0.12 * Math.abs(i - (n - 1) / 2), 0.13, 0.55, 0.11, glow(), ox + s * 0.05, 0.14, zo);
      clawBlade(kHand, s, 2.5, 0.07, 0.42, 0.13, metal('#c9ced6'), ox - s * 0.06, 0.16, zo);
    }
    if (c.handPlates) { // placas segmentadas largas no dorso da mão
      for (let i = 0; i < 3; i++) pb(kHand, hw * (0.86 - i * 0.05), palmH * 0.3, 0.1, body(c.armColor, 1.25 + i * 0.1), 0, -palmH * (0.2 + 0.3 * i), -hd / 2 - 0.05, 0.04);
    }
    if (c.wristSword && s < 0) { // espada de energia presa ao pulso direito dentro de uma gaiola
      const sx = s * (aw1 / 2 + 0.55), bl = foH * 0.95 + 1.3;
      for (let i = 0; i < 3; i++) pb(kHand, 0.36, 0.1, 0.78, body('#111214', 1.1), sx, 0.2 - i * 0.55, 0, 0.03);
      for (const z of [-0.36, 0.36]) pb(kHand, 0.08, 1.4, 0.08, metal('#6c717a'), sx, -0.35, z, 0.02);
      pb(kHand, 0.14, bl, 0.56, body('#2b2d32', 1.2), sx, 0.1 - bl / 2, 0, 0.03);
      fr(kHand, 0.14, 0.56, 0.03, 0.04, 0.9, body('#2b2d32', 1.2), sx, 0.1 - bl - 0.45, 0);
      pb(kHand, 0.06, bl, 0.1, glow('#ff5a2a', 1.0), sx - s * 0.02, 0.1 - bl / 2, 0.27, 0.02);
    }
  }

  /* ---------- pernas ---------- */
  const rKnee = Math.min(LW, LD) * 0.36, realP = c.pantsReal;
  for (const [limb, s] of [['legL', 1], ['legR', -1]]) {
    const [kUp, kLo, kFoot] = [limb + '_up', limb + '_lo', limb + '_foot'];
    if (noob) {
      // perna lisa estilo "Large Noob": coxa e canela grossas e afuniladas, joelho em bola
      const lc = body(PC), tT = 0.22 + d.thigh + 0.14, tS = 0.12 + d.shin - 0.08;
      const ft = (t) => keyLerp([[0, 1.0], [0.25, 1.03], [0.7, 0.96], [1, 0.86]], t);
      const fs = (t) => keyLerp([[0, 0.9], [0.25, 0.98], [0.75, 0.84], [1, 0.78]], t);
      add(kUp, G('nbL' + [LW, LD, d.thigh].map(r3).join('_'), () => softLoft(tT, (t) => [LW * 0.5 * ft(t), LD * 0.5 * ft(t)],
        { n: 2.4, capT: Math.min(0.4, 0.4 / tT), capB: Math.min(0.4, 0.35 / tT), y0: 0.22 })), lc, 0, 0, 0);
      orb(kLo, LW * 0.46, lc, 0, 0, 0, 1, 1, (LD / LW) * 0.98); // joelho
      add(kLo, G('nbS' + [LW, LD, d.shin].map(r3).join('_'), () => softLoft(tS, (t) => [LW * 0.5 * fs(t), LD * 0.5 * fs(t)],
        { n: 2.4, capT: Math.min(0.4, 0.2 / tS), capB: Math.min(0.4, 0.3 / tS), y0: 0.12 })), lc, 0, 0, 0);
    } else {
    // coxa: bloco de "calça" com camadas, bolso lateral e vincos
    orb(kUp, 1, body(PC), 0, -d.thigh / 2 + 0.05, 0, LW * 0.53, (d.thigh + 0.2) * 0.56, LD * 0.53);
    if (!realP) {
    box(kUp, 0.03, d.thigh * 0.85, 0.02, dark(), 0, -d.thigh * 0.5, LD * 0.5 + 0.005);
    box(kUp, 0.03, d.thigh * 0.85, 0.02, dark(), 0, -d.thigh * 0.5, -LD * 0.5 - 0.005);
    }
    if (!realP) {
      const tH = (d.thigh - 0.5) / LT;
      for (let i = 0; i < LT; i++) {
        const y = -0.3 - tH * (i + 0.5);
        pb(kUp, LW * 1.03, tH - 0.06, LD * 1.03, body(PC, 1 + (i % 2 ? 0.1 : -0.04)), 0, y, 0, 0.06);
        box(kUp, LW * 1.05, 0.03, LD * 1.05, dark(), 0, y - tH / 2 + 0.015, 0);
      }
    }
    if (!realP) {
    pb(kUp, LW * 0.55, d.thigh * 0.38, 0.09, body(PC, 1.3), 0, -d.thigh * 0.38, LD * 0.5 + 0.04, 0.03);
    boltRow(kUp, 'z', 1, -LW * 0.18, -d.thigh * 0.2, LD * 0.5 + 0.09, 2, LW * 0.36, 0, 0, 0.035);
    pb(kUp, 0.07, d.thigh * 0.5, LD * 0.55, body(PC, 1.25), s * (LW / 2 + 0.03), -d.thigh * 0.45, 0, 0.025);
    }
    // joelho: tampas laterais + parafusos; canela alarga para baixo
    cyl(kLo, rKnee, rKnee, LW * 1.03, body('#101113'), 0, 0, 0, 0, 0, PI / 2);
    for (const sx of [-1, 1]) {
      cyl(kLo, rKnee * 0.85, rKnee * 0.85, 0.06, metal('#6c717a'), sx * (LW * 0.52 + 0.02), 0, 0, 0, 0, PI / 2, 18);
      bolt(kLo, sx * (LW * 0.52 + 0.04), 0, 0, 'x', sx, 0.06);
    }
    orb(kLo, 1, body(PC, 0.96), 0, -d.shin / 2 + 0.02, 0, LW * (0.55 + c.pantsFlare * 0.12), d.shin * 0.56, LD * (0.55 + c.pantsFlare * 0.08));
    pb(kLo, LW * 1.0, 0.1, LD * 1.0, body('#0d0e10'), 0, -0.05, 0, 0.02);
    // joelheira pequena sempre presente; a grande vem com kneePlates
    if (!realP) {
    pb(kLo, LW * 0.72, 0.5, 0.2, body(PC, 1.3), 0, 0.14, LD * 0.5 + 0.05, 0.06);
    // canela: placa frontal com nervura e aletas da panturrilha
    pb(kLo, LW * 0.7, d.shin * 0.5, 0.1, body(PC, 1.18), 0, -d.shin * 0.42, LD * 0.55 + 0.04, 0.04);
    box(kLo, 0.04, d.shin * 0.46, 0.06, dark(), 0, -d.shin * 0.42, LD * 0.55 + 0.1);
    boltRow(kLo, 'z', 1, -LW * 0.22, -d.shin * 0.2, LD * 0.55 + 0.1, 2, LW * 0.44, 0, 0, 0.035);
    vent(kLo, LW * 0.6, d.shin * 0.34, 0, -d.shin * 0.45, -LD * 0.55, 5, 'z', -1);
    }
    // tornozelo: manguito (acompanha a boca da calça)
    if (!realP) {
    pb(kLo, LW * (1.12 + c.pantsFlare * 0.45), 0.2, LD * (1.12 + c.pantsFlare * 0.3), body('#0e0f11'), 0, -d.shin + 0.1, 0, 0.04);
    ring(kLo, Math.min(LW, LD) * 0.5, 0.025, metal('#6c717a'), 0, -d.shin + 0.2, 0, PI / 2, 0, 0);
    }
    } // fim da perna de armadura
    // casaco: abas frente/trás presas na coxa (e na canela, se for longo) — dobram junto com a perna
    if (c.coat && !c.coatCloth) {
      const cm = fabric(c.coatColor, 0.95), cm2 = fabric(c.coatColor, 1.25), fl = c.coatFlare;
      const len = Math.min(c.coatLen, d.thigh + d.shin * 0.85), l1 = Math.min(len, d.thigh + 0.05), l2 = Math.max(0, len - l1);
      for (const sg of [1, -1]) {
        const z1 = sg * (LD * 0.5 + 0.17), wB1 = LW * (1.16 + fl * 0.5 * (l2 > 0 ? l1 / len : 1));
        fr(kUp, LW * 1.14, 0.13, wB1, 0.15, l1, cm, 0, 0.2 - l1 / 2, z1);
        for (const px of [-0.28, 0.28]) box(kUp, 0.025, l1 * 0.9, 0.16, dark(), px * LW, 0.2 - l1 / 2, z1);
        if (l2 <= 0.01) pb(kUp, wB1 * 1.03, 0.1, 0.22, cm2, 0, 0.2 - l1 + 0.05, z1, 0.025);
        else {
          const wB2 = LW * (1.16 + fl * 0.5), z2 = sg * (LD * 0.62 + 0.14 + c.pantsFlare * 0.1);
          pb(kUp, wB1 * 1.02, 0.1, 0.19, cm2, 0, 0.2 - l1 + 0.05, z1, 0.025); // vinco no joelho
          fr(kLo, wB1, 0.13, wB2, 0.16, l2, cm, 0, 0.12 - l2 / 2, z2);
          for (const px of [-0.28, 0.28]) box(kLo, 0.025, l2 * 0.9, 0.17, dark(), px * LW, 0.12 - l2 / 2, z2);
          pb(kLo, wB2 * 1.03, 0.1, 0.23, cm2, 0, 0.12 - l2 + 0.05, z2, 0.025);
        }
      }
      boltRow(kUp, 'z', 1, -0.0, -0.1, LD * 0.5 + 0.26, 1, 0, 0, 0, 0.05);
    }
    if (c.kneePlates && !noob) {
      pb(kLo, LW * 0.96, 0.95, 0.34, body(PC, 1.42), 0, 0.06, LD * 0.5 + 0.08, 0.1);
      pb(kLo, LW * 0.7, 0.2, 0.4, body(PC, 1.55), 0, 0.42, LD * 0.5 + 0.1, 0.05);
      boltRow(kLo, 'z', 1, -LW * 0.3, -0.2, LD * 0.5 + 0.26, 3, LW * 0.3, 0, 0, 0.04);
      for (const sx of [-1, 1]) {
        cyl(kLo, 0.06, 0.06, 1.7, metal('#b7bdc7'), sx * (LW * 0.5 + 0.1), -0.55, LD * 0.2, 0, 0, 0, 10);
        orb(kLo, 0.11, metal('#b7bdc7'), sx * (LW * 0.5 + 0.1), -1.42, LD * 0.2);
      }
    }
    if (c.bootLights) {
      for (const x of [-LW * 0.2, LW * 0.2]) add(kLo, G('cone', () => new THREE.ConeGeometry(0.07, 0.12, 3)), glow('#ffffff'), x, -d.shin + 0.55, LD * 0.55 + 0.02, PI, 0, 0);
      lightBar(kLo, 0.05, d.shin * 0.3, s * (LW * 0.55 + 0.03), -d.shin * 0.5, 0, 0.9);
    }
    if (!realP && !noob) greeble(kUp, 'z', 1, -LW * 0.34, LW * 0.34, -d.thigh + 0.2, -0.15, LD / 2, 4, sd + 130 + (s > 0 ? 0 : 9), PC);
    // bota: sola, cabedal, bico reforçado, calcanhar e fivelas
    if (noob) { // pé liso: sapato arredondado com sola fina
      orb(kFoot, 1, body(c.bootColor), 0, -d.footH * 0.42 + 0.04, LD * 0.3, LW * 0.58, d.footH * 0.58, LD * 0.82);
      pb(kFoot, LW * 1.0, 0.1, LD * 1.5, body('#08090a'), 0, -d.footH + 0.09, LD * 0.3, 0.05);
    } else {
    pb(kFoot, LW * 1.1, d.footH, LD * 1.55, body(c.bootColor), 0, -d.footH / 2 + 0.04, LD * 0.28, 0.07);
    pb(kFoot, LW * 1.14, 0.1, LD * 1.6, body('#08090a'), 0, -d.footH + 0.05, LD * 0.28, 0.03); // sola
    pb(kFoot, LW * 1.0, d.footH * 0.55, 0.3, body(c.bootColor, 1.3), 0, -d.footH * 0.72, LD * 1.0, 0.05);
    pb(kFoot, LW * 1.0, d.footH * 0.6, LD * 0.4, body(c.bootColor, 1.35), 0, -d.footH * 0.4, -LD * 0.38, 0.05); // calcanhar
    pb(kFoot, LW * 0.8, 0.12, LD * 0.7, body(c.bootColor, 1.5), 0, 0.01, LD * 0.55, 0.03); // língua
    boltRow(kFoot, 'z', 1, -LW * 0.25, -d.footH * 0.45, LD * 1.06 + 0.02, 2, LW * 0.5, 0, 0, 0.035);
    }
  }

  /* ---------- roupa de verdade: casaco (tronco e mangas) e calça de tecido ---------- */
  const STEELBTN_ = metal('#9aa0aa');
  const btnGeo = () => G('btn', () => { const g = new THREE.CylinderGeometry(0.075, 0.075, 0.05, 18); g.rotateX(PI / 2); return g; });
  const button = (key, x, y, z, yaw = 0, mat = STEELBTN_) => add(key, btnGeo(), mat, x, y, z, 0, yaw, 0);
  const CT = fabric(c.coatColor, 1.0), CTd = fabric(c.coatColor, 0.55), CTl = fabric(c.coatColor, 1.45), CTp = fabric(c.coatColor, 2.6), STEELBTN = metal('#9aa0aa');
  const trimBox = (key, w, h, dd, mat, x, y, z, rx, ry, rz) => add(key, G('tb' + [w, h, dd].map(r3), () => bevelGeo(w, h, dd, Math.min(w, h, dd) * 0.35)), mat, x, y, z, rx, ry, rz);

  // Casaco no tronco: casca aberta na frente (V do peito, fechada da cintura para baixo), lapelas, gola, plaquê com botões,
  // bolsos com aba, barra, ombreira e fenda nas costas. Acompanha o contorno do torso (peito cheio, cintura estreita).
  if (c.coat && c.coatTorso) {
    const jk = 1.1, ytop = H - 0.16, yb = -0.06, cy0 = H * 0.52, ry0 = H * 0.53 * jk;
    const prof = (y) => {
      const e = Math.max(-1, Math.min(1, (y - cy0) / ry0)), sc = Math.sqrt(Math.max(0, 1 - e * e));
      const wx = W * c.waist * 0.5 * jk * 1.03, wz = D * (noob ? 0.6 : 0.68), t = sstep(absH * 0.45, H * 0.6, y); // wz: mais fundo que placas e costelas da barriga
      const ex = W * 0.535 * jk * sc, ez = D * (noob ? 0.62 : 0.7) * sc; // ez: cobre placas do peito e luzes que saem do torso
      if (y > cy0) return [ex, ez]; // acima do peito o casaco segue a curva dos ombros (sem ficar quadrado)
      return [mix(wx, Math.max(wx, ex), t), mix(wz, Math.max(wz, ez), t)];
    };
    const gapTop = mix(0.3, 1.75, c.coatOpen), gapAt = (y) => mix(0.12, gapTop, sstep(H * 0.46, H * 0.94, y));
    const jpt = (th, y, off = 0) => {
      const [rx, rz] = prof(y), w = 1 + 0.012 * Math.sin(th * 7 + y * 1.7) * (1 - 0.7 * sstep(absH * 0.4, H * 0.7, y));
      const sn = Math.sin(th), cs = Math.cos(th); // seção "quadrada arredondada" (superelipse n=3): cobre os cantos e as faixas de luz das laterais
      return [(rx + off) * w * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / (noob ? 2.5 : 3)), y, (rz + off) * w * Math.sign(cs) * Math.pow(Math.abs(cs), 2 / (noob ? 2.5 : 3))];
    };
    const jkey = [W, H, D, c.waist, absH, c.coatOpen].map(r3).join('_');
    add('spine', G('jk' + jkey, () => paramGeo(56, 18, (u, v) => { const y = yb + (ytop - yb) * v, g = gapAt(y); return jpt(g / 2 + u * (PI * 2 - g), y); }, false, [W * 3, H * 1.4])), CT, 0, 0, 0);
    // lapelas (de cima até o primeiro botão) e plaquê dos botões no lado direito
    const band = (kk, sg, y0, y1, d0, d1, off0, off1, mat) => add('spine', G(kk + sg + jkey, () => paramGeo(10, 14, (u, v) => {
      const y = mix(y0, y1, v), g = gapAt(y), th = g / 2 + u * mix(d0, d1, v), q = jpt(th, y, mix(off0, off1, 1 - u));
      return [sg * q[0], q[1], q[2]];
    }, false, [1, 2])), mat, 0, 0, 0);
    for (const sg of [1, -1]) {
      band('lap', sg, H * 0.36, ytop + 0.04, 0.22, 0.78, 0.06, 0.12, CTl);
      band('lape', sg, H * 0.36, ytop + 0.04, 0.05, 0.07, 0.09, 0.15, CTp); // vivo claro na borda da lapela
    }
    band('plq', 1, yb + 0.1, H * 0.4, 0.2, 0.2, 0.03, 0.05, CT); // plaquê
    for (const yy of [absH * 0.2, absH * 0.52, absH * 0.84, absH * 1.16]) { // botões
      const th = gapAt(yy) / 2 + 0.1, q = jpt(th, yy, 0.07);
      button('spine', q[0], q[1], q[2], th);
    }
    // gola alta com dobra (aberta na frente), ombreira e barra
    add('spine', G('col' + r3(H), () => paramGeo(40, 6, (u, v) => {
      const th = 0.35 + u * (PI * 2 - 0.7), k = Math.pow(v, 1.4);
      return [(0.82 + 0.3 * k) * Math.sin(th), H - 0.14 + v * 0.46, (0.68 + 0.24 * k) * Math.cos(th)];
    }, false, [4, 1])), CTl, 0, 0, 0);
    pb('spine', W * 1.07, 0.3, D * 1.1, CT, 0, H - 0.09, 0, 0.13);
    add('spine', G('hem' + jkey, () => paramGeo(56, 3, (u, v) => { const y = yb + v * 0.26, g = gapAt(y); return jpt(g / 2 + u * (PI * 2 - g), y, 0.035); }, false, [W * 3, 0.5])), CTl, 0, 0, 0);
    // bolsos com aba, botão e vivo
    for (const sg of [1, -1]) {
      const th = sg > 0 ? 0.95 : PI * 2 - 0.95, yy = absH * 0.34, q = jpt(th, yy, 0.05);
      trimBox('spine', 0.95, 0.07, 0.06, CTp, q[0], q[1] - 0.14, q[2], 0, th, 0);
      trimBox('spine', 1.0, 0.22, 0.07, CTl, q[0], q[1], q[2], 0.03, th, 0);
      button('spine', q[0] + Math.sin(th) * 0.045, q[1] - 0.02, q[2] + Math.cos(th) * 0.045, th);
    }
    trimBox('spine', 0.04, 0.9, 0.03, CTd, 0, 0.5, -prof(0.5)[1] - 0.012, 0, 0, 0); // fenda nas costas
  }

  // Mangas: tubo de tecido folgado em cada segmento do braço, com ombro arredondado, dobras no cotovelo e punho com botão.
  if (c.coat && c.coatSleeves) {
    for (const [limb, s] of [['armL', 1], ['armR', -1]]) {
      const [kUp, kLo] = [limb + '_up', limb + '_lo'], foH2 = d.fore;
      const lenU = ovh + d.upper + 0.22, rxU0 = aw1 * 0.66, rzU0 = AD * 0.66, rxU1 = aw1 * 0.6, rzU1 = AD * 0.6;
      add(kUp, G('slU' + [aw1, AD, lenU].map(r3), () => clothTube(rxU0, rzU0, rxU1, rzU1, lenU, { bulge: 0.025, y0: ovh + 0.04 })), CT, 0, 0, 0);
      orb(kUp, 1, CT, 0, ovh - 0.08, 0, rxU0 * 0.98, aw1 * 0.34, rzU0 * 0.98); // ombro arredondado
      trimBox(kUp, aw1 * 1.3, 0.05, AD * 1.3, CTd, 0, ovh - 0.5, 0, 0, 0, 0); // costura da cava
      const lenF = foH2 - 0.2 - 0.34 + 0.18, rxF0 = aw1 * 0.63, rzF0 = AD * 0.63, rxF1 = aw1 * 0.56, rzF1 = AD * 0.56;
      add(kLo, G('slF' + [aw1, AD, lenF].map(r3), () => clothTube(rxF0, rzF0, rxF1, rzF1, lenF, { bulge: 0.02, y0: 0.18 })), CT, 0, 0, 0);
      for (const yy of [0.1, -0.14, -0.38]) { // dobras de tecido no cotovelo
        add(kLo, G('slR' + [aw1, AD].map(r3), () => clothTube(aw1 * 0.66, AD * 0.66, aw1 * 0.66, AD * 0.66, 0.13, { bulge: 0.05, nv: 4 })), CTl, 0, yy, 0);
      }
      pb(kLo, aw1 * 1.16, 0.36, AD * 1.18, CTl, 0, -foH2 + 0.24, 0, 0.1); // punho
      trimBox(kLo, aw1 * 1.19, 0.03, AD * 1.21, CTd, 0, -foH2 + 0.4, 0, 0, 0, 0);
      button(kLo, s * (aw1 * 0.58 + 0.035), -foH2 + 0.24, 0, s * PI / 2);
    }
  }

  // Calça: quadril com cós, cinto de couro com fivela e passadores; pernas de tecido com vinco, costura lateral, dobras no joelho e barra.
  if (c.pantsReal) {
    const PANT = fabric(PC, 1.0), PANTd = fabric(PC, 0.5), PANTl = fabric(PC, 1.25);
    orb('hips', 1, PANT, 0, hipH / 2 - 0.3, 0, PW * 0.545, hipH * 0.53, HD * 0.53);
    pb('hips', PW * 1.03, 0.14, HD * 1.07, PANTl, 0, hipH - 0.34, 0, 0.05); // cós
    pb('hips', PW * 1.04, 0.2, HD * 1.09, leather(), 0, hipH - 0.5, 0, 0.05); // cinto
    for (let i = 0; i < 7; i++) { const a = (i / 7) * PI * 2 + 0.2; trimBox('hips', 0.1, 0.34, 0.07, PANTl, Math.sin(a) * PW * 0.52, hipH - 0.42, Math.cos(a) * HD * 0.545, 0, a, 0); } // passadores
    pb('hips', 0.5, 0.3, 0.08, metal('#b9bec7'), 0, hipH - 0.5, HD * 0.545 + 0.04, 0.03); // fivela
    pb('hips', 0.3, 0.16, 0.09, leather('#241811'), 0, hipH - 0.5, HD * 0.545 + 0.06, 0.02);
    trimBox('hips', 0.035, hipH * 0.55, 0.04, PANTd, 0, hipH * 0.25, HD * 0.53 + 0.005, 0, 0, 0); // braguilha
    for (const sg of [1, -1]) { // bolsos de trás
      pb('hips', PW * 0.26, 0.42, 0.05, PANTl, sg * LX * 0.9, hipH * 0.3, -HD * 0.535 - 0.005, 0.03);
      trimBox('hips', PW * 0.26, 0.03, 0.06, PANTd, sg * LX * 0.9, hipH * 0.3 + 0.17, -HD * 0.535 - 0.01, 0, 0, 0);
    }
    for (const [limb, s] of [['legL', 1], ['legR', -1]]) {
      const [kUp, kLo] = [limb + '_up', limb + '_lo'];
      const lenT = d.thigh + 0.26, rxT0 = LW * 0.62, rzT0 = LD * 0.62, rxT1 = LW * 0.57, rzT1 = LD * 0.57;
      const hemX = LW * (0.54 + c.pantsFlare * 0.25), hemZ = LD * (0.54 + c.pantsFlare * 0.18);
      const lenS = d.shin - 0.14 + 0.1, rxS0 = LW * 0.58, rzS0 = LD * 0.58;
      const kT = [LW, LD, d.thigh].map(r3).join('_'), kS = [LW, LD, d.shin, c.pantsFlare].map(r3).join('_');
      add(kUp, G('pT' + kT, () => clothTube(rxT0, rzT0, rxT1, rzT1, lenT, { bulge: 0.02, y0: 0.26 })), PANT, 0, 0, 0);
      add(kLo, G('pS' + kS, () => clothTube(rxS0, rzS0, hemX, hemZ, lenS, { bulge: 0.015, y0: 0.1 })), PANT, 0, 0, 0);
      // vinco central (frente) e costura lateral
      add(kUp, G('pTc' + kT, () => clothTube(rxT0, rzT0, rxT1, rzT1, lenT, { th0: -0.03, span: 0.06, off: 0.012, nu: 2, nv: 6, y0: 0.26 })), PANTd, 0, 0, 0);
      add(kLo, G('pSc' + kS, () => clothTube(rxS0, rzS0, hemX, hemZ, lenS, { th0: -0.03, span: 0.06, off: 0.012, nu: 2, nv: 6, y0: 0.1 })), PANTd, 0, 0, 0);
      for (const sd2 of [PI / 2 - 0.02, -PI / 2 - 0.02]) {
        add(kUp, G('pTs' + sd2 + kT, () => clothTube(rxT0, rzT0, rxT1, rzT1, lenT, { th0: sd2, span: 0.04, off: 0.01, nu: 2, nv: 6, y0: 0.26 })), PANTd, 0, 0, 0);
        add(kLo, G('pSs' + sd2 + kS, () => clothTube(rxS0, rzS0, hemX, hemZ, lenS, { th0: sd2, span: 0.04, off: 0.01, nu: 2, nv: 6, y0: 0.1 })), PANTd, 0, 0, 0);
      }
      // dobras no joelho (em cima e embaixo) e bolso lateral
      for (const yy of [-d.thigh + 0.5, -d.thigh + 0.28]) add(kUp, G('pTr' + kT, () => clothTube(LW * 0.6, LD * 0.6, LW * 0.6, LD * 0.6, 0.11, { bulge: 0.05, nv: 4 })), PANTl, 0, yy, 0);
      for (const yy of [-0.08, -0.3]) add(kLo, G('pSr' + kS, () => clothTube(LW * 0.57, LD * 0.57, LW * 0.57, LD * 0.57, 0.11, { bulge: 0.05, nv: 4 })), PANTl, 0, yy, 0);
      pb(kUp, 0.06, d.thigh * 0.28, LD * 0.4, PANTl, s * (LW * 0.6 + 0.01), -d.thigh * 0.22, LD * 0.04, 0.02); // bolso lateral
      // barra dobrada (bainha) por cima da bota
      pb(kLo, hemX * 2.1, 0.26, hemZ * 2.1, PANTl, 0, -d.shin + 0.13, 0, 0.09);
      trimBox(kLo, hemX * 2.14, 0.025, hemZ * 2.14, PANTd, 0, -d.shin + 0.27, 0, 0, 0, 0);
    }
  }
  const result = { materials: [...mats.values()], meshes, deg: PI / 180, hands: handChains, coatCloth };
  if (Object.keys(handChains).length) setHandPose(result, c.handOpen);
  rig.root.updateMatrixWorld(true);
  return result;
}

/* ---------------- cabeças ---------------- */
function buildHead(c, d, k) {
  const { fr, pb, box, cyl, orb, ring, add, body, glow, screen, trim, steel, dark, halo, blade, bolt, boltRow, vent, lightBar, hexPort, metal, rubber, tube } = k;
  const PI = Math.PI;
  const hw = c.headW, hh = c.headH, hc = body(c.headColor);

  if (c.headType === 'tv') {
    // TV paisagem: moldura chanfrada, tela, barras laterais brilhantes, alto-falantes e base grossa
    const tvW = hw, tvH = hh, dep = 0.8;
    pb('head', tvW, tvH, dep, hc, 0, tvH / 2, 0, 0.1);
    pb('head', tvW * 0.62, tvH * 0.7, 0.5, body(c.headColor, 0.8), 0, tvH * 0.5, -dep / 2 - 0.2, 0.08);
    pb('head', tvW - 0.46, tvH * 0.82, 0.12, body('#050506'), 0, tvH * 0.52, dep / 2 + 0.01, 0.05); // moldura interna
    pb('head', tvW - 0.58, tvH * 0.7, 0.08, screen(), 0, tvH * 0.55, dep / 2 + 0.06, 0.06);
    pb('head', tvW * 0.96, tvH * 0.16, 0.14, body(c.headColor, 1.3), 0, tvH * 0.1, dep / 2 + 0.02, 0.04);
    for (const s of [1, -1]) {
      pb('head', 0.26, tvH * 1.02, 0.34, glow(), s * (tvW / 2 - 0.13), tvH * 0.5, 0.02, 0.07);
      pb('head', 0.1, tvH * 0.5, 0.4, body(c.headColor, 1.5), s * (tvW / 2 + 0.03), tvH * 0.5, 0.0, 0.03); // grampo lateral
      for (const sy of [0.2, 0.8]) bolt('head', s * (tvW / 2 - 0.13), tvH * sy, dep / 2 + 0.08, 'z', 1, 0.045);
    }
    // grelha de alto-falante na base e botões
    vent('head', tvW * 0.4, tvH * 0.1, -tvW * 0.18, tvH * 0.1, dep / 2 + 0.07, 5, 'z', 1);
    for (let i = 0; i < 3; i++) cyl('head', 0.04, 0.04, 0.05, i === 0 ? glow('#ff3b2a', 0.8) : metal('#8c929b'), tvW * 0.18 + i * 0.12, tvH * 0.1, dep / 2 + 0.1, PI / 2, 0, 0, 10);
    pb('head', tvW * 0.98, 0.14, 0.3, body(c.headColor, 1.2), 0, tvH - 0.03, 0.0, 0.04);
    // antena em V atrás
    for (const s of [1, -1]) cyl('head', 0.025, 0.04, 0.9, metal('#9aa0aa'), s * 0.25, tvH + 0.4, -0.1, 0, 0, -s * 0.4, 8);
    // acabamento da TV: cantoneiras, nervuras traseiras, dobradiças laterais, base com LED e suporte do pescoço
    for (const sx of [-1, 1]) for (const sy of [0, 1]) {
      const cx = sx * (tvW / 2 - 0.05), cy = sy ? tvH - 0.06 : 0.06;
      pb('head', 0.3, 0.07, 0.2, metal('#8c929b'), cx - sx * 0.1, cy, dep / 2 + 0.05, 0.02);
      pb('head', 0.07, 0.3, 0.2, metal('#8c929b'), cx, cy - (sy ? 0.12 : -0.12), dep / 2 + 0.05, 0.02);
    }
    for (let i = 0; i < 5; i++) pb('head', tvW * 0.5, 0.05, 0.1, body(c.headColor, 0.7 + i * 0.08), 0, tvH * (0.25 + i * 0.13), -dep / 2 - 0.5, 0.015);
    for (const s of [1, -1]) {
      cyl('head', 0.1, 0.1, 0.22, metal('#6c717a'), s * (tvW / 2 + 0.1), tvH * 0.5, 0, 0, 0, PI / 2, 14);
      vent('head', 0.3, tvH * 0.5, s * (tvW / 2 - 0.35), tvH + 0.02, -0.1, 3, 'z', -1);
    }
    pb('head', 0.6, 0.18, 0.7, body('#111214'), 0, -0.04, 0, 0.04);
    box('head', 0.16, 0.035, 0.05, glow(), -tvW * 0.38, tvH * 0.1, dep / 2 + 0.1);
    pb('head', tvW * 0.7, 0.08, 0.1, dark(), 0, tvH + 0.01, dep / 2 - 0.1, 0.02);
    if (c.headCrown) { // armadura em forma de coroa sobre a TV
      pb('head', tvW * 0.8, 0.16, dep * 0.9, body(c.headColor, 1.4), 0, tvH + 0.12, 0, 0.05);
      for (let i = -2; i <= 2; i++) fr('head', 0.07, 0.1, 0.2, 0.3, 0.28 + (2 - Math.abs(i)) * 0.07, body('#2a2c31', 1.4), i * tvW * 0.16, tvH + 0.32 + (2 - Math.abs(i)) * 0.035, dep * 0.12);
      pb('head', tvW * 0.6, 0.08, 0.14, glow(c.glowColor, 0.7), 0, tvH + 0.04, dep / 2 - 0.04, 0.02);
    }
    if (c.headTurbines) { // duas turbinas de jato atrás da TV
      for (const s of [1, -1]) {
        cyl('head', 0.22, 0.26, 0.55, body('#1b1c20'), s * tvW * 0.27, tvH * 0.55, -dep / 2 - 0.62, PI / 2, 0, 0, 22);
        ring('head', 0.26, 0.035, metal('#8c929b'), s * tvW * 0.27, tvH * 0.55, -dep / 2 - 0.36);
        cyl('head', 0.16, 0.16, 0.05, glow(c.glowColor, 0.9), s * tvW * 0.27, tvH * 0.55, -dep / 2 - 0.9, PI / 2, 0, 0, 22);
      }
    }
    if (c.sideTvs) { // duas TVs menores inclinadas atrás da principal, com barra de metal na frente
      for (const s of [1, -1]) {
        pb('head', tvW * 0.34, tvH * 0.82, 0.22, body('#0e0f11'), s * (tvW / 2 + 0.42), tvH * 0.5, -0.1, 0.06, 0, -s * 0.55, 0);
        pb('head', tvW * 0.27, tvH * 0.66, 0.05, screen(), s * (tvW / 2 + 0.48), tvH * 0.5, 0.02, 0.04, 0, -s * 0.55, 0);
        pb('head', 0.1, tvH * 0.9, 0.12, metal('#6c717a'), s * (tvW / 2 + 0.2), tvH * 0.5, 0.2, 0.02);
      }
    }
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

  // Cabeça-câmera baseada no Videotaper / Brute de Skibidi Soundwave.
  // O corpo é uma CCTV/filmadora arredondada; as duas unidades laterais são câmeras de cinema independentes.
  const style = c.preset === 'titanCamera' ? 'titan' : c.preset === 'protoB' ? 'large' : 'compact';
  const sideCams = c.ears ? 2 : 0;
  const mainW = hw * (sideCams ? (style === 'titan' ? 0.62 : style === 'large' ? 0.64 : 0.66) : 0.96);
  const bh = hh * (style === 'titan' ? 1.03 : 1.0);
  const hd = Math.max(0.92, Math.min(hw * (style === 'titan' ? 0.66 : 0.72), 2.05));
  const front = hd * 0.5;
  const housingBevel = Math.min(0.3, mainW * 0.22, bh * 0.22, hd * 0.24);

  // Carcaça principal: cantos muito arredondados e traseira curvada, sem o aspecto de caixa rígida.
  pb('head', mainW * 0.94, bh * 0.94, hd * 0.98, hc, 0, bh * 0.5, 0, housingBevel);
  orb('head', 1, body(c.headColor, 0.78), 0, bh * 0.5, -hd * 0.26, mainW * 0.47, bh * 0.43, hd * 0.38);
  pb('head', mainW * 0.82, bh * 0.18, hd * 0.64, body(c.headColor, 1.28), 0, bh * 0.94, -hd * 0.04, 0.11);
  pb('head', mainW * 0.72, bh * 0.14, hd * 0.6, body('#0d1219'), 0, bh * 0.08, 0, 0.09);

  // Indicador de gravação discreto: sem uma tela retangular dominando a testa da CCTV.
  const statusY = bh * 0.86;
  pb('head', mainW * 0.22, bh * 0.075, 0.075, body('#070d14'), 0, statusY, front + 0.045, 0.035);
  box('head', mainW * 0.12, 0.035, 0.045, glow(c.glowColor, 0.5), 0, statusY, front + 0.09);
  orb('head', 0.045 * (style === 'titan' ? 1.35 : 1), glow('#ff3c42', 0.75), -mainW * 0.34, statusY, front + 0.075, 1, 0.8, 0.7);
  orb('head', 0.035 * (style === 'titan' ? 1.35 : 1), metal('#a9b7c7'), mainW * 0.34, statusY, front + 0.075, 1, 0.8, 0.7);

  // Barril óptico escalonado: cilindros de perfil arredondado em vez de cubos sobrepostos.
  const cameraLens = (x, y, faceZ, r, power = 0.26, variant = 'main') => {
    const depth = r * (variant === 'main' ? 1.12 : 0.92);
    cyl('head', r * 1.5, r * 1.62, depth * 0.5, body('#090d13'), x, y, faceZ + depth * 0.18, PI / 2, 0, 0, 40);
    ring('head', r * 1.43, Math.max(0.018, r * 0.075), metal('#6f7d8d'), x, y, faceZ + depth * 0.42);
    cyl('head', r * 1.18, r * 1.28, depth * 0.68, body('#1a222d'), x, y, faceZ + depth * 0.52, PI / 2, 0, 0, 40);
    ring('head', r * 1.08, Math.max(0.016, r * 0.052), metal('#aab7c5'), x, y, faceZ + depth * 0.88);
    cyl('head', r * 0.92, r * 0.98, depth * 0.27, body('#03080e'), x, y, faceZ + depth * 0.98, PI / 2, 0, 0, 40);
    ring('head', r * 0.84, Math.max(0.012, r * 0.04), metal('#34485e'), x, y, faceZ + depth * 1.13);
    orb('head', r * 0.76, glow(c.glowColor, power), x, y, faceZ + depth * 1.12, 1, 1, 0.48);
    orb('head', r * 0.18, glow('#eaffff', 0.72), x - r * 0.22, y + r * 0.24, faceZ + depth * 1.18, 1, 1, 0.32);
    for (let i = 0; i < 8; i++) {
      const a = i * PI / 4;
      bolt('head', x + Math.cos(a) * r * 1.35, y + Math.sin(a) * r * 1.35, faceZ + depth * 0.64, 'z', 1, Math.max(0.018, r * 0.055));
    }
  };

  // A lente central é o foco visual; Proto B e Titan usam um conjunto óptico mais robusto.
  const lensR = Math.min(mainW * (style === 'compact' ? 0.28 : 0.3), bh * 0.245);
  pb('head', mainW * 0.82, bh * 0.57, 0.13, body('#0b1017'), 0, bh * 0.43, front + 0.025, 0.17);
  cameraLens(0, bh * 0.43, front + 0.075, lensR, style === 'compact' ? 0.42 : 0.62, 'main');

  // Pequeno sensor inferior e anel de foco: completa a leitura de filmadora profissional.
  const sensorR = lensR * (style === 'titan' ? 0.34 : 0.28);
  cyl('head', sensorR * 1.28, sensorR * 1.38, 0.13, body('#090d12'), 0, bh * 0.14, front + 0.08, PI / 2, 0, 0, 28);
  ring('head', sensorR * 1.14, 0.025, metal('#718093'), 0, bh * 0.14, front + 0.16);
  orb('head', sensorR * 0.72, glow(c.glowColor, 0.42), 0, bh * 0.14, front + 0.17, 1, 1, 0.45);

  // Laterais da carcaça: aletas de ventilação, parafusos e pequenos LEDs de estado.
  for (const side of [-1, 1]) {
    orb('head', 0.22, body('#101720'), side * mainW * 0.47, bh * 0.5, -hd * 0.04, 0.8, 1.25, 1.1);
    vent('head', hd * 0.42, bh * 0.28, side * mainW * 0.48, bh * 0.48, 0, 4, 'x', side);
    for (let i = 0; i < 3; i++) orb('head', 0.028, i === 0 ? glow('#ff5147', 0.52) : glow(c.glowColor, 0.48), side * mainW * 0.49, bh * (0.25 + i * 0.12), front * 0.18, 1, 1, 0.7);
  }

  // Câmeras de cinema montadas nos dois lados: corpos arredondados, lentes frontais e roletes laterais.
  if (sideCams) {
    const moduleW = hw * (style === 'titan' ? 0.245 : style === 'large' ? 0.25 : 0.225);
    const moduleH = hh * (style === 'titan' ? 0.62 : style === 'large' ? 0.58 : 0.55);
    const moduleD = hd * 0.78;
    const moduleR = Math.min(moduleW * 0.34, moduleH * 0.24);
    for (const side of [-1, 1]) {
      const x = side * (mainW * 0.5 + moduleW * 0.46), y = bh * 0.53;
      pb('head', moduleW * 1.08, moduleH * 0.9, moduleD * 0.94, body('#0b1017'), x, y, -0.02, 0.18, 0, 0, -side * 0.045);
      orb('head', 1, body(c.headColor, 0.92), x, y, -0.03, moduleW * 0.5, moduleH * 0.43, moduleD * 0.48);
      pb('head', moduleW * 0.82, moduleH * 0.72, 0.08, body('#111923'), x, y, moduleD * 0.46, 0.13);
      cameraLens(x, y, moduleD * 0.47 + 0.03, moduleR, style === 'compact' ? 0.5 : 0.68, 'side');
      // roletes circulares no flanco externo, marca visual de câmera de cinema
      for (const yy of [-1, 1]) {
        const rr = moduleH * 0.19;
        cyl('head', rr, rr, 0.17, body('#090d12'), x + side * moduleW * 0.48, y + yy * moduleH * 0.25, -moduleD * 0.12, 0, 0, PI / 2, 24);
        ring('head', rr * 0.78, 0.022, metal('#7b8999'), x + side * moduleW * 0.58, y + yy * moduleH * 0.25, -moduleD * 0.12, 0, PI / 2, 0);
      }
      pb('head', moduleW * 0.68, 0.07, moduleD * 0.62, metal('#687688'), x, y + moduleH * 0.52, -0.02, 0.03);
      pb('head', moduleW * 0.72, 0.07, moduleD * 0.62, body('#10161f'), x, y - moduleH * 0.52, -0.02, 0.03);
      tube('head', [[side * mainW * 0.44, bh * 0.22, -hd * 0.24], [side * (mainW * 0.5 + moduleW * 0.1), bh * 0.26, -hd * 0.34], [x, bh * 0.2, -moduleD * 0.45]], 0.045, rubber());
      cyl('head', 0.085, 0.085, 0.18, metal('#667384'), x + side * moduleW * 0.55, y, -0.02, 0, 0, PI / 2, 16);
    }
  }

  // Traseira da filmadora: grip, dissipadores curvos e conectores.
  pb('head', mainW * 0.72, bh * 0.56, 0.16, body('#0d1219'), 0, bh * 0.51, -hd * 0.53, 0.13);
  for (let i = 0; i < 5; i++) {
    const y = bh * (0.22 + i * 0.13);
    pb('head', mainW * 0.58, 0.045, 0.13, body(c.headColor, 0.82 + i * 0.08), 0, y, -hd * 0.61, 0.018);
  }
  for (const side of [-1, 1]) {
    cyl('head', 0.105, 0.12, 0.28, metal('#69788a'), side * mainW * 0.42, bh * 0.5, -hd * 0.54, 0, 0, PI / 2, 16);
    bolt('head', side * mainW * 0.43, bh * 0.88, -hd * 0.54, 'x', side, 0.04);
  }
  pb('head', mainW * 0.38, 0.1, hd * 0.2, body('#121923'), 0, bh + 0.12, -hd * 0.14, 0.06);
  pb('head', mainW * 0.25, 0.045, hd * 0.12, metal('#59697c'), 0, bh + 0.19, -hd * 0.14, 0.02);

  // Antenas curtas; no Titan uma delas é o pequeno sinalizador vermelho.
  const antennaCount = Math.min(4, Math.max(0, Math.round(c.antennas)));
  for (let i = 0; i < antennaCount; i++) {
    const side = i % 2 ? -1 : 1;
    const row = Math.floor(i / 2);
    const x = side * mainW * (row ? 0.24 : 0.4);
    const z = -hd * (0.16 + row * 0.14);
    const len = style === 'titan' ? 0.54 : style === 'large' ? 0.48 : 0.38;
    cyl('head', 0.045, 0.065, 0.14, body('#0b1017'), x, bh + 0.06, z, 0, 0, 0, 14);
    if (c.antennaStyle === 'blade') {
      pb('head', 0.085, len, 0.09, metal('#687688'), x, bh + len * 0.38, z, 0.035, -0.1, 0, -side * 0.14);
    } else {
      cyl('head', 0.026, 0.052, len, body('#171e28'), x, bh + len * 0.35, z, 0, 0, -side * 0.08, 14);
    }
    orb('head', 0.055, glow(i === 0 && style === 'titan' ? '#ff3939' : c.glowColor, 0.82), x, bh + len * 0.72, z, 1, 1, 0.9);
  }

  if (c.topLight) {
    const x = -mainW * 0.34, y = bh * 0.92;
    cyl('head', 0.11, 0.14, 0.12, metal('#8d929a'), x, y, front + 0.12, PI / 2, 0, 0, 20);
    orb('head', 0.075, glow(c.glowColor, 0.8), x, y, front + 0.2, 1, 1, 0.35);
  }
  halo('head', lensR * 1.75, 0, bh * 0.43, front + 0.62);
}
