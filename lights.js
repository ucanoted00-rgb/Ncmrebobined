// lights.js — criação das luzes editáveis e helpers 3D do editor.
import * as THREE from 'three';

export const LIGHT_LABELS = {
  point: 'Luz pontual',
  spot: 'Holofote',
  directional: 'Luz direcional',
  ambient: 'Luz ambiente',
  hemisphere: 'Luz hemisférica'
};

/** Cria uma luz dentro de um grupo transformável pelo gizmo. */
export function createEditorLight(type) {
  const root = new THREE.Group();
  const color = 0xffe6b8;
  let light;

  switch (type) {
    case 'spot':
      light = new THREE.SpotLight(color, 3, 18, Math.PI / 6, 0.28, 2);
      break;
    case 'directional':
      light = new THREE.DirectionalLight(color, 2);
      break;
    case 'ambient':
      light = new THREE.AmbientLight(color, 0.55);
      break;
    case 'hemisphere':
      light = new THREE.HemisphereLight(0xffe6b8, 0x3b4658, 0.9);
      break;
    case 'point':
    default:
      type = 'point';
      light = new THREE.PointLight(color, 2.2, 0, 2);
      break;
  }

  root.name = LIGHT_LABELS[type];
  root.userData.isEditorLight = true;
  root.userData.lightType = type;
  root.userData.light = light;
  root.userData.isGlobalLight = type === 'ambient' || type === 'hemisphere';
  // God Rays belong to the light itself, so its settings travel with the object.
  root.userData.godRays = {
    enabled: false,
    intensity: 2.8,
    density: 0.18,
    anisotropy: 0.28,
    quality: 24,
    color: '#fff0d2'
  };
  root.add(light);

  // Luzes direcionais e holofotes apontam para baixo por padrão.
  if (light.target) {
    light.target.position.set(0, -1, 0);
    root.add(light.target);
  }

  root.position.set(0, root.userData.isGlobalLight ? 2 : 4, 0);
  root.updateMatrixWorld(true);
  return root;
}

const SELECTED_COLOR = 0xffa33b;
const HOVER_COLOR = 0xffffff;
const HELPER_PIXELS = 46; // tamanho aproximado de 1 unidade do helper na tela
const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);

/** Suaviza um perfil [r, y] com Catmull-Rom para o torno (lathe) não ficar facetado. */
function smoothProfile(points, perSegment = 6) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(i - 1, 0)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(i + 2, points.length - 1)];
    for (let s = 0; s < perSegment; s++) {
      const t = s / perSegment, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([Math.max(0, f(p0[0], p1[0], p2[0], p3[0])), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}
function lathe(points, smooth = true, segments = 40) {
  const profile = (smooth ? smoothProfile(points) : points).map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(profile, segments);
}

/** Cone de feixe: unitário, ápice na origem, base em y = -1, opacidade esvaindo até a base. */
function beamGeometry() {
  const geometry = new THREE.ConeGeometry(1, 1, 48, 1, true);
  geometry.rotateX(Math.PI);
  geometry.translate(0, -0.5, 0);
  const position = geometry.attributes?.position;
  if (position?.count) {
    const colors = new Float32Array(position.count * 4);
    for (let i = 0; i < position.count; i++) {
      const t = Math.min(Math.max(-position.getY(i), 0), 1);
      colors.set([1, 1, 1, 0.42 * Math.pow(1 - t, 1.3)], i * 4);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  }
  return geometry;
}

let glowTexture = null;
function getGlowTexture() {
  if (glowTexture || typeof document === 'undefined' || !THREE.CanvasTexture) return glowTexture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  glowTexture = new THREE.CanvasTexture(canvas);
  return glowTexture;
}

/**
 * Helpers 3D das luzes — objetos sólidos e sombreados, um modelo diferente por tipo,
 * com as partes luminosas na cor da luz e o corpo em grafite/prata:
 *  - pontual: lâmpada de vidro com rosca metálica
 *  - holofote: refletor de palco com forquilha e feixe de luz no ângulo real
 *  - direcional: sol com raios e seta de direção
 *  - ambiente: núcleo luminoso dentro de uma redoma de vidro com satélites
 *  - hemisférica: globo bicolor céu/chão com anel equatorial
 * Mantêm tamanho constante na tela. Não participam do raycast nem da exportação.
 */
export class LightHelper3D {
  constructor(root) {
    this.root = root;
    this.light = root.userData.light;
    this.type = root.userData.lightType;
    this.group = new THREE.Group();
    this.group.name = `${LIGHT_LABELS[this.type]} — helper 3D`;

    this._geometries = new Set();
    this._materials = [];
    this._hulls = [];
    this._lit = [];      // materiais que seguem light.color: { material, emissive }
    this._litGround = []; // materiais que seguem light.groundColor
    this._glows = [];     // sprites de brilho (cor da luz)
    this._lightWorldPosition = new THREE.Vector3();
    this._targetWorldPosition = new THREE.Vector3();
    this._direction = new THREE.Vector3();

    this.hullMaterial = this._track(new THREE.MeshBasicMaterial({ color: SELECTED_COLOR, side: THREE.BackSide, toneMapped: false }));
    this.metalMaterial = this._track(new THREE.MeshPhongMaterial({ color: 0xaab2bd, specular: 0xffffff, shininess: 90 }));
    this.graphiteMaterial = this._track(new THREE.MeshPhongMaterial({ color: 0x2a2f37, specular: 0x8a94a3, shininess: 60 }));

    // Parte que gira com a direção da luz (holofote / direcional); as demais ficam fixas.
    this.body = new THREE.Group();
    this.group.add(this.body);

    switch (this.type) {
      case 'spot': this._buildSpot(); break;
      case 'directional': this._buildDirectional(); break;
      case 'ambient': this._buildAmbient(); break;
      case 'hemisphere': this._buildHemisphere(); break;
      case 'point':
      default: this._buildPoint(); break;
    }

    this.group.traverse((child) => { child.frustumCulled = false; });
    this.setState(false, false);
    this.update(null);
  }

  /* ---------- construção ---------- */
  _track(material) { this._materials.push(material); return material; }
  _geo(geometry) { this._geometries.add(geometry); return geometry; }

  /** Material brilhante na cor da luz (vidro/lente). */
  _glossy({ opacity = 1, emissive = 0.6, ground = false } = {}) {
    const m = this._track(new THREE.MeshPhongMaterial({
      color: 0xffe6b8, specular: 0xffffff, shininess: 120, toneMapped: false,
      transparent: opacity < 1, opacity
    }));
    (ground ? this._litGround : this._lit).push({ material: m, emissive });
    return m;
  }
  _flat(opacity = 1) {
    const m = this._track(new THREE.MeshBasicMaterial({ color: 0xffe6b8, toneMapped: false, transparent: opacity < 1, opacity }));
    this._lit.push({ material: m, emissive: 0 });
    return m;
  }

  _mesh(parent, geometry, material, { position, scale, outline = true } = {}) {
    const mesh = new THREE.Mesh(this._geo(geometry), material);
    if (position) mesh.position.set(...position);
    if (scale) mesh.scale.set(...scale);
    parent.add(mesh);
    if (outline) {
      const hull = new THREE.Mesh(geometry, this.hullMaterial);
      hull.visible = false;
      hull.userData.hull = true;
      mesh.add(hull);
      this._hulls.push(hull);
    }
    return mesh;
  }

  _glow(parent, size, opacity, position = [0, 0, 0]) {
    const map = getGlowTexture();
    if (!map || !THREE.Sprite) return null;
    const material = this._track(new THREE.SpriteMaterial({
      map, color: 0xffe6b8, transparent: true, opacity, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false
    }));
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(size, size, 1);
    sprite.position.set(...position);
    parent.add(sprite);
    material.userData.base = opacity;
    this._glows.push(material);
    return sprite;
  }

  _buildPoint() {
    const shape = new THREE.Group();
    shape.position.y = -0.13;
    this.group.add(shape);
    // Bulbo de vidro (perfil de baixo para cima) com núcleo incandescente.
    this._mesh(shape, lathe([[0.17, -0.14], [0.2, -0.08], [0.3, 0.02], [0.42, 0.18], [0.47, 0.38], [0.43, 0.58], [0.3, 0.72], [0.14, 0.78], [0, 0.79]]),
      this._glossy({ opacity: 0.86, emissive: 0.55 }));
    this._mesh(shape, new THREE.SphereGeometry(0.2, 24, 16), this._flat(), { position: [0, 0.38, 0], outline: false });
    // Rosca metálica com sulcos e ponta de contato.
    const thread = [[0, -0.54], [0.09, -0.54], [0.14, -0.5], [0.15, -0.47]];
    for (let i = 0; i < 6; i++) { thread.push([0.2, -0.44 + i * 0.055], [0.168, -0.415 + i * 0.055]); }
    thread.push([0.19, -0.1], [0.13, -0.1], [0, -0.1]);
    this._mesh(shape, lathe(thread, false, 32), this.metalMaterial, { outline: false });
    this._mesh(shape, lathe([[0, -0.6], [0.07, -0.6], [0.1, -0.56], [0.1, -0.52], [0, -0.52]], false, 24), this.graphiteMaterial, { outline: false });
    this._glow(this.group, 2.1, 0.5, [0, 0.25, 0]);
  }

  _buildSpot() {
    // Refletor de palco apontando para -Y.
    this._mesh(this.body, lathe([[0.37, -0.3], [0.36, -0.2], [0.31, 0.05], [0.25, 0.3], [0.2, 0.42], [0.11, 0.5], [0, 0.53]]), this.graphiteMaterial);
    // Lente luminosa e aro na cor da luz.
    this._mesh(this.body, new THREE.CylinderGeometry(0.32, 0.32, 0.04, 40), this._glossy({ emissive: 0.8 }), { position: [0, -0.285, 0], outline: false });
    const rim = new THREE.TorusGeometry(0.355, 0.03, 12, 48); rim.rotateX(Math.PI / 2);
    this._mesh(this.body, rim, this._glossy({ emissive: 0.5 }), { position: [0, -0.295, 0], outline: false });
    // Aletas de resfriamento atrás.
    for (const y of [0.12, 0.2, 0.28]) {
      const fin = new THREE.TorusGeometry(0.3 - (y - 0.12) * 0.5, 0.018, 8, 40); fin.rotateX(Math.PI / 2);
      this._mesh(this.body, fin, this.metalMaterial, { position: [0, y, 0], outline: false });
    }
    // Forquilha: arco metálico por trás do corpo, com braços e pinos laterais.
    const yoke = new THREE.TorusGeometry(0.6, 0.032, 10, 40, Math.PI);
    this._mesh(this.body, yoke, this.metalMaterial, { position: [0, -0.02, 0], outline: false });
    const arm = new THREE.CylinderGeometry(0.035, 0.035, 0.3, 10); arm.rotateZ(Math.PI / 2);
    for (const side of [-1, 1]) {
      this._mesh(this.body, arm, this.metalMaterial, { position: [side * 0.46, -0.02, 0], outline: false });
      this._mesh(this.body, new THREE.SphereGeometry(0.06, 12, 10), this.metalMaterial, { position: [side * 0.6, -0.02, 0], outline: false });
    }
    this._mesh(this.body, new THREE.SphereGeometry(0.075, 14, 10), this.metalMaterial, { position: [0, 0.58, 0], outline: false });
    // Feixe: cone translúcido com o ângulo real, esvaindo até a ponta.
    const beamMaterial = this._track(new THREE.MeshBasicMaterial({
      color: 0xffe6b8, vertexColors: true, transparent: true, side: THREE.DoubleSide,
      depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
    }));
    this._lit.push({ material: beamMaterial, emissive: 0 });
    this.cone = this._mesh(this.body, beamGeometry(), beamMaterial, { position: [0, -0.3, 0], outline: false });
    this._glow(this.body, 1.1, 0.55, [0, -0.32, 0]);
  }

  _buildDirectional() {
    // Sol: esfera luminosa com raios cônicos no plano perpendicular à direção.
    this._mesh(this.group, new THREE.SphereGeometry(0.3, 32, 20), this._glossy({ emissive: 0.7 }));
    const ray = new THREE.ConeGeometry(0.075, 0.32, 14);
    const rayMaterial = this._glossy({ emissive: 0.55 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const mesh = this._mesh(this.body, ray, rayMaterial, { position: [dir.x * 0.55, 0, dir.z * 0.55], outline: false });
      mesh.quaternion.setFromUnitVectors(UP, dir);
    }
    // Seta de direção, grossa e brilhante, para -Y.
    const shaft = new THREE.CylinderGeometry(0.06, 0.06, 1, 14);
    const head = new THREE.ConeGeometry(0.17, 0.42, 20);
    const arrowMaterial = this._glossy({ emissive: 0.5 });
    this._mesh(this.body, shaft, arrowMaterial, { position: [0, -1.1, 0], scale: [1, 1.5, 1], outline: false });
    const tip = this._mesh(this.body, head, arrowMaterial, { position: [0, -2.05, 0], outline: false });
    tip.quaternion.setFromUnitVectors(UP, DOWN);
    this._glow(this.group, 2.2, 0.5);
  }

  _buildAmbient() {
    // Núcleo luminoso dentro de uma redoma de vidro, com órbita e satélites.
    this._mesh(this.group, new THREE.SphereGeometry(0.26, 28, 18), this._flat(), { outline: false });
    this._mesh(this.group, new THREE.SphereGeometry(0.56, 40, 28), this._glossy({ opacity: 0.3, emissive: 0.35 }));
    const orbit = new THREE.TorusGeometry(0.56, 0.03, 12, 56); orbit.rotateX(Math.PI / 2);
    const tilt = new THREE.Group(); tilt.rotation.set(0.5, 0, 0.35); this.group.add(tilt);
    this._mesh(tilt, orbit, this.metalMaterial, { outline: false });
    const satellite = new THREE.SphereGeometry(0.075, 16, 12);
    for (const a of [0.6, 3.74]) {
      this._mesh(tilt, satellite, this._glossy({ emissive: 0.7 }), { position: [Math.cos(a) * 0.56, 0, Math.sin(a) * 0.56], outline: false });
    }
    this._glow(this.group, 2.4, 0.38);
  }

  _buildHemisphere() {
    // Globo bicolor: cima = cor do céu (light.color), baixo = cor do chão (light.groundColor).
    const R = 0.44;
    this._mesh(this.group, new THREE.SphereGeometry(R, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), this._glossy({ emissive: 0.45 }), { outline: false });
    this._mesh(this.group, new THREE.SphereGeometry(R, 40, 20, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), this._glossy({ emissive: 0.45, ground: true }), { outline: false });
    const hull = new THREE.Mesh(this._geo(new THREE.SphereGeometry(R, 32, 20)), this.hullMaterial);
    hull.visible = false; hull.userData.hull = true;
    this.group.add(hull); this._hulls.push(hull);
    const ring = new THREE.TorusGeometry(R + 0.005, 0.045, 14, 56); ring.rotateX(Math.PI / 2);
    this._mesh(this.group, ring, this.graphiteMaterial, { outline: false });
    // Seta curta para cima, na cor do céu.
    this._mesh(this.group, new THREE.ConeGeometry(0.12, 0.26, 18), this._glossy({ emissive: 0.55 }), { position: [0, R + 0.2, 0], outline: false });
  }

  /* ---------- estado e atualização ---------- */
  setState(selected, hovered) {
    this.group.userData.selected = !!selected;
    this.group.userData.hovered = !!hovered;
    const active = selected || hovered;
    this.hullMaterial.color.setHex(selected ? SELECTED_COLOR : HOVER_COLOR);
    for (const hull of this._hulls) { hull.visible = active; hull.scale.setScalar(1.09); }
    for (const glow of this._glows) glow.opacity = Math.min(1, glow.userData.base * (selected ? 1.45 : 1));
  }

  update(camera) {
    if (!this.root || !this.root.visible) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    this.root.updateWorldMatrix(true, true);
    this.root.getWorldPosition(this.group.position);

    if (camera) {
      const distance = camera.position.distanceTo(this.group.position);
      const viewHeight = 2 * Math.max(distance, 0.1) * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
      const viewportHeight = Math.max(1, camera.userData.viewportHeight || window.innerHeight || 1);
      // Mantém o helper com tamanho constante na tela, em qualquer distância.
      this.group.scale.setScalar(Math.max(viewHeight * (HELPER_PIXELS / viewportHeight), 0.005));
    }

    // Holofote e direcional apontam para o alvo; os demais ficam fixos no mundo.
    if ((this.type === 'spot' || this.type === 'directional') && this.light?.target) {
      this.light.getWorldPosition(this._lightWorldPosition);
      this.light.target.getWorldPosition(this._targetWorldPosition);
      this._direction.copy(this._targetWorldPosition).sub(this._lightWorldPosition);
      if (this._direction.length() < 1e-5) this._direction.copy(DOWN);
      this._direction.normalize();
      this.body.quaternion.setFromUnitVectors(DOWN, this._direction);
    }

    if (this.type === 'spot' && this.light) {
      // Feixe no ângulo real da luz (limitado para não dominar a tela).
      const length = 2.6;
      const angle = Math.min(this.light.angle ?? Math.PI / 6, Math.PI * 0.45);
      const radius = Math.min(Math.tan(angle) * length, 3.4);
      this.cone.scale.set(radius, length, radius);
    }

    // Cores acompanham a luz.
    const color = this.light?.color;
    if (color) {
      for (const { material, emissive } of this._lit) {
        material.color.copy(color);
        if (material.emissive) material.emissive.copy(color).multiplyScalar(emissive);
      }
      for (const glow of this._glows) glow.color.copy(color);
    }
    const groundColor = this.light?.groundColor;
    if (groundColor) {
      for (const { material, emissive } of this._litGround) {
        material.color.copy(groundColor);
        if (material.emissive) material.emissive.copy(groundColor).multiplyScalar(emissive);
      }
    }
  }

  dispose() {
    for (const geometry of this._geometries) geometry.dispose();
    for (const material of this._materials) material.dispose();
    this._geometries.clear();
  }
}
