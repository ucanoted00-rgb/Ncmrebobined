// transparency.js — tratamento de texturas com transparência
//
// Problema: texturas "transparentes" saíam como planos pretos sólidos. Isso acontece quando
//   • a textura tem canal alpha mas o material do modelo é OPACO (o alpha é ignorado);
//   • a transparência está no PRETO da imagem (feixes, brilhos, fogo: em jogos usam blending
//     aditivo, onde preto = nada) e o glTF não tem como guardar "aditivo";
//   • o alpha vem das cores dos vértices (COLOR_0) e o material não está marcado transparente.
//
// Modos de transparência de um material:
//   opaque   : sem transparência
//   cutout   : recorte (alphaTest 0.5); escreve profundidade e projeta sombra recortada
//   blend    : alpha suave; não escreve profundidade, não projeta sombra
//   additive : preto = transparente (soma luz); feixes, brilhos, fogo
const NORMAL_BLENDING = 1;    // THREE.NormalBlending
const ADDITIVE_BLENDING = 2;  // THREE.AdditiveBlending

export const ALPHA_MODES = ['opaque', 'cutout', 'blend', 'additive'];

const SAMPLE = 128; // lado máximo da amostra usada na análise (barato mesmo em texturas 4K)
const GLOW_NAME = /beam|ray|light|glow|flare|fx|cone|laser|halo|spot|flame|fire|exhaust|thrust|smoke|vfx|particle|trail|aura|shine|plume/i;

/** Lê a imagem (Image, ImageBitmap, canvas) e devolve estatísticas de alpha e de brilho. */
export function analyzeAlpha(image) {
  const w0 = image && (image.naturalWidth || image.videoWidth || image.width);
  const h0 = image && (image.naturalHeight || image.videoHeight || image.height);
  if (!w0 || !h0) return null;
  const k = Math.min(1, SAMPLE / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  let data;
  try {
    ctx.drawImage(image, 0, 0, w, h);
    data = ctx.getImageData(0, 0, w, h).data;
  } catch (err) {
    return null; // imagem não legível (ex.: textura comprimida): não mexe no material
  }
  let clear = 0, solid = 0, partial = 0, dark = 0, bright = 0;
  const total = w * h;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 26) clear++;            // < ~10%
    else if (a > 229) solid++;      // > ~90%
    else partial++;
    const peak = Math.max(data[i], data[i + 1], data[i + 2]);
    if (peak < 20) dark++;          // praticamente preto
    else if (peak > 150) bright++;
  }
  const alphaFraction = (clear + partial) / total;
  return {
    total, clear, solid, partial, dark, bright,
    hasAlpha: alphaFraction > 0.001,                // algum pixel realmente transparente
    alphaFraction,
    isCutout: partial / total < 0.15,               // quase só 0% ou 100%: recorte
    // fundo preto com um miolo claro (feixe, brilho): transparência codificada no preto
    looksGlow: dark / total >= 0.45 && bright / total >= 0.002
  };
}

/** Modo atual de um material, deduzido das suas propriedades. */
export function getAlphaMode(material) {
  if (!material) return 'opaque';
  if (material.transparent && material.blending === ADDITIVE_BLENDING) return 'additive';
  if (material.transparent) return 'blend';
  if (material.alphaTest > 0) return 'cutout';
  return 'opaque';
}

/** Aplica um dos modos ao material. */
export function setAlphaMode(material, mode) {
  if (!material) return mode;
  material.userData = material.userData || {};
  material.blending = NORMAL_BLENDING;
  switch (mode) {
    case 'cutout':
      material.transparent = false; material.alphaTest = 0.5; material.depthWrite = true; break;
    case 'blend':
      material.transparent = true;  material.alphaTest = 0.01;  // descarta o invisível (sem halo escuro)
      material.depthWrite = false; break;
    case 'additive':
      material.transparent = true;  material.alphaTest = 0;
      material.blending = ADDITIVE_BLENDING; material.depthWrite = false; break;
    default:
      material.transparent = false; material.alphaTest = 0; material.depthWrite = true; mode = 'opaque';
  }
  material.userData.alphaMode = mode;
  material.needsUpdate = true;
  return mode;
}

/** Escolhe o modo para uma textura recém-importada (só o alpha importa). */
export function applyAlphaMode(material, stats) {
  if (!material) return 'opaque';
  const opacity = material.opacity ?? 1;
  if (!stats || !stats.hasAlpha) {
    if (material.transparent && opacity >= 1 && stats) return setAlphaMode(material, 'opaque');
    return getAlphaMode(material);
  }
  return setAlphaMode(material, stats.isCutout && opacity >= 1 ? 'cutout' : 'blend');
}

/** Decide o modo de um material de modelo importado. Retorna null para não mexer. */
export function chooseAlphaMode(material, stats, names = '') {
  if (!material || !stats) return null;
  if (material.alphaTest > 0 && !material.transparent) return null; // recorte (MASK) do modelo: já correto
  const opacity = material.opacity ?? 1;
  // Alpha real na textura. Em material opaco o limiar é maior (evita falso positivo).
  if (stats.alphaFraction > (material.transparent ? 0.001 : 0.02)) {
    return stats.isCutout && opacity >= 1 ? 'cutout' : 'blend';
  }
  // Sem alpha na textura: o preto é a transparência (feixe/brilho em blending aditivo).
  if (stats.looksGlow && (material.transparent || GLOW_NAME.test(names))) return 'additive';
  // Marcado como transparente, mas a textura é toda opaca e a opacidade é 1.
  if (material.transparent && opacity >= 1) return 'opaque';
  return null;
}

/** Alpha nas cores dos vértices (COLOR_0 com 4 componentes)? */
function hasVertexAlpha(geometry) {
  const color = geometry && geometry.attributes && geometry.attributes.color;
  if (!color || color.itemSize !== 4) return false;
  const n = Math.min(color.count, 2000000);
  for (let i = 0; i < n; i++) if (color.getW(i) < 0.99) return true;
  return false;
}

/** Corrige a transparência de todos os materiais de um modelo importado. */
export function fixObjectTransparency(root, analyze = analyzeAlpha) {
  const cache = new WeakMap(); // textura -> estatísticas (várias malhas dividem a mesma imagem)
  root.traverse((node) => {
    if (!node.isMesh || node.userData.isOutline) return;
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    const vertexAlpha = hasVertexAlpha(node.geometry);
    for (const m of mats) {
      if (!m || m.userData.alphaFixed) continue;
      m.userData.alphaFixed = true;
      const tex = m.map;
      if (tex && tex.image) {
        let stats = cache.get(tex);
        if (stats === undefined) { stats = analyze(tex.image); cache.set(tex, stats); }
        const mode = chooseAlphaMode(m, stats, `${node.name || ''} ${m.name || ''}`);
        if (mode) { setAlphaMode(m, mode); continue; }
      }
      if (vertexAlpha && !m.transparent && !(m.alphaTest > 0)) setAlphaMode(m, 'blend');
    }
  });
}

/** Malha com material transparente suave (vidro, brilho, feixe): não projeta sombra sólida. */
export function isSoftTransparent(mesh) {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return mats.length > 0 && mats.every((m) => m && m.transparent === true);
}
