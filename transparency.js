// transparency.js — tratamento de texturas com transparência (alpha)
//
// Problema: texturas com alpha eram desenhadas como opacas (pixels transparentes
// aparecendo pretos), materiais BLEND de modelos importados geravam sombras sólidas
// e ordenação errada, e os God Rays viam recortes (folhas, grades, cartões) como
// planos inteiros.
//
// Solução: analisa o canal alpha da textura e escolhe o modo certo:
//   • sem alpha real          -> opaco
//   • alpha "binário" (recorte) -> alphaTest 0.5, sem blending (profundidade e sombras corretas)
//   • alpha suave (degradê)    -> blending, sem escrever profundidade, sem projetar sombra
const SAMPLE = 128; // lado máximo da amostra usada na análise (barato mesmo em texturas 4K)

/** Lê o alpha de uma imagem (Image, ImageBitmap, canvas) e devolve estatísticas. */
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
  let clear = 0, solid = 0, partial = 0;
  const total = w * h;
  for (let i = 3; i < data.length; i += 4) {
    const a = data[i];
    if (a < 26) clear++;            // < ~10%
    else if (a > 229) solid++;      // > ~90%
    else partial++;
  }
  return {
    total, clear, solid, partial,
    hasAlpha: (clear + partial) / total > 0.001,   // algum pixel realmente transparente
    isCutout: partial / total < 0.15               // quase só 0% ou 100%: recorte
  };
}

/** Configura o material conforme o alpha da textura. Retorna 'opaque' | 'cutout' | 'blend'. */
export function applyAlphaMode(material, stats) {
  if (!material) return 'opaque';
  const opacity = material.opacity ?? 1;
  if (!stats || !stats.hasAlpha) {
    // Marcado como BLEND mas a textura é toda opaca: vira opaco de verdade.
    if (material.transparent && opacity >= 1 && stats) {
      material.transparent = false; material.alphaTest = 0; material.depthWrite = true;
      material.needsUpdate = true;
      return 'opaque';
    }
    return material.transparent ? 'blend' : 'opaque';
  }
  if (stats.isCutout && opacity >= 1) {
    material.transparent = false;
    material.alphaTest = 0.5;
    material.depthWrite = true;
    material.userData.alphaMode = 'cutout';
    material.needsUpdate = true;
    return 'cutout';
  }
  material.transparent = true;
  material.alphaTest = 0.01;   // descarta o que é totalmente invisível (evita halo escuro nas bordas)
  material.depthWrite = false;
  material.userData.alphaMode = 'blend';
  material.needsUpdate = true;
  return 'blend';
}

/** Aplica a análise a todos os materiais de um objeto (usado nos modelos importados). */
export function fixObjectTransparency(root) {
  const cache = new WeakMap(); // textura -> estatísticas (várias malhas dividem a mesma imagem)
  root.traverse((node) => {
    if (!node.isMesh || node.userData.isOutline) return;
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (const m of mats) {
      if (!m || m.userData.alphaFixed) continue;
      m.userData.alphaFixed = true;
      const tex = m.map;
      // Só mexe em materiais que o modelo já marcou como transparentes/recorte.
      if (!tex || !tex.image || !(m.transparent || m.alphaTest > 0)) continue;
      let stats = cache.get(tex);
      if (stats === undefined) { stats = analyzeAlpha(tex.image); cache.set(tex, stats); }
      if (!stats) continue;
      if (m.alphaTest > 0 && !m.transparent) continue; // recorte (MASK) já correto
      applyAlphaMode(m, stats);
    }
  });
}

/** Malha com material transparente suave (vidro, brilho, fumaça): não deve projetar sombra sólida. */
export function isSoftTransparent(mesh) {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return mats.length > 0 && mats.every((m) => m && m.transparent === true);
}
