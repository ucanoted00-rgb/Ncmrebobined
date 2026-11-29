// config.js — constantes ajustáveis do editor
const CONFIG = {
  grid: {
    baseColor: 0x1b1b1b, lineColor: 0x2a2a2a, majorColor: 0x3c3c3c,
    axisXColor: 0xb84a4a, axisZColor: 0x4a7ab8,
    fadeStart: 45, fadeEnd: 240, planeSize: 4000
  },
  gizmo: {
    size: 1.2,
    colors: { x: 0xff6b6b, y: 0x7fdd7f, z: 0x6bafff }
  },
  axisHelper: {
    size: 88, arrowLength: 1.0, arrowHeadLength: 0.3, arrowHeadWidth: 0.15,
    labelDistance: 1.32, labelScale: 0.42,
    colors: { x: '#e05a5a', y: '#7ec850', z: '#5a8ce0' }
  },
  shapes: {
    color: 0xb8b8b8, outlineSelected: 0xff9f2e, outlineHover: 0xffffff,
    outlineScale: 1.045, spawnRadius: 3.4, spawnAngle: 2.399963
  },
  import: {
    maxDimension: 5,   // auto-escala se modelo for maior que isso
    minDimension: 0.5  // auto-escala se modelo for menor que isso
  },
  camera: {
    fov: 50, near: 0.1, far: 6000,
    position: [9, 7.5, 12], target: [0, 1, 0],
    minDistance: 2.5, maxDistance: 250, maxPolarAngle: 1.0 /* 1.0 = livre (inclui por baixo do grid) */
  },
  bones: { visible: true, scale: 1 }, // ossos de modelos importados (overlay do editor, fora da exportação)
  // God Rays volumétricos: resolução do volume (0.5 = meia), corte no chão (grid) e extinção do meio
  godRays: { resolutionScale: 0.5, clipAtGround: true, groundY: 0, extinction: 0.3 },
  // Culling avançado e LOD por distância (perf.js)
  perf: { culling: true, lod: true, lodScale: 1, minPixels: 2, lodMinTriangles: 2500 },
  environment: { intensity: 0.4 }, // reflexo de ambiente (metal/suavidade); 0 = desliga
  background: { dark: 0x1b1b1b, medium: 0x303030, light: 0x505050 }
};

export default CONFIG;