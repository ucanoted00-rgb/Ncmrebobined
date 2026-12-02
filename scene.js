import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import CONFIG from './config.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadGltfFromZip } from './gltf-loader.js';
import { MaterialEditor } from './material.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { BoneHelper } from './bones.js';
import { fixObjectTransparency, isSoftTransparent } from './transparency.js';
import { createEditorLight, LightHelper3D, LIGHT_LABELS } from './lights.js';
import { SlimeSystem } from './slime.js';
import { IceSystem } from './ice.js';
import { FlagSystem } from './flags.js';
import { initFlagPanel } from './flags-ui.js';
import { ClothSystem } from './meshcloth.js';
import { initClothPanel } from './cloth-ui.js';
import { PerfManager } from './perf.js';
import { CharacterSystem, KITS } from './character.js';
import { initCharacterPanel } from './character-ui.js';
import { initProjectIO } from './project-io.js';

// --- Tratamento de erros visível na tela ---
window.addEventListener('error', (e) => {
  const div = document.createElement('div');
  div.style.cssText = 'position:fixed;top:0;left:0;right:0;background:red;color:#fff;padding:10px;z-index:9999;font-size:13px;font-family:monospace;';
  div.textContent = 'Erro: ' + e.message;
  document.body.appendChild(div);
});
window.addEventListener('unhandledrejection', (e) => {
  const div = document.createElement('div');
  div.style.cssText = 'position:fixed;top:0;left:0;right:0;background:red;color:#fff;padding:10px;z-index:9999;font-size:13px;font-family:monospace;';
  div.textContent = 'Falha na promise: ' + (e.reason?.message || e.reason);
  document.body.appendChild(div);
});

/* Renderer */
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
// Shadow maps are only enabled while a volumetric light is active.
renderer.shadowMap.enabled = false;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(CONFIG.background.dark);

const camera = new THREE.PerspectiveCamera(
  CONFIG.camera.fov, innerWidth / innerHeight,
  CONFIG.camera.near, CONFIG.camera.far
);
camera.position.set(...CONFIG.camera.position);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.09;
controls.minDistance = CONFIG.camera.minDistance;
controls.maxDistance = CONFIG.camera.maxDistance;
controls.maxPolarAngle = Math.PI * CONFIG.camera.maxPolarAngle;
controls.target.set(...CONFIG.camera.target);

/* Luzes */
scene.add(new THREE.HemisphereLight(0xffffff, 0x3c3c3c, 1.15));
const keyLight = new THREE.DirectionalLight(0xffffff, 1.7);
keyLight.position.set(8, 14, 6);
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0x9fb6ff, 0.45);
fillLight.position.set(-9, 5, -7);
scene.add(fillLight);

/* Ambiente (reflexos): sem isso, materiais metálicos ficam quase pretos */
try {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
} catch (err) {
  console.warn('Não foi possível criar o ambiente de reflexo:', err);
}

/* Grid */
const gridUniforms = {
  uCamPos: { value: new THREE.Vector3() },
  uBase: { value: new THREE.Color(CONFIG.grid.baseColor) },
  uLine: { value: new THREE.Color(CONFIG.grid.lineColor) },
  uLineMajor: { value: new THREE.Color(CONFIG.grid.majorColor) },
  uAxisX: { value: new THREE.Color(CONFIG.grid.axisXColor) },
  uAxisZ: { value: new THREE.Color(CONFIG.grid.axisZColor) },
  uFadeStart: { value: CONFIG.grid.fadeStart },
  uFadeEnd: { value: CONFIG.grid.fadeEnd }
};

const gridMaterial = new THREE.ShaderMaterial({
  uniforms: gridUniforms, transparent: true, depthWrite: false,
  side: THREE.DoubleSide,
  vertexShader: `
    varying vec3 vWorld;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: `
    uniform vec3 uCamPos, uBase, uLine, uLineMajor, uAxisX, uAxisZ;
    uniform float uFadeStart, uFadeEnd;
    varying vec3 vWorld;
    float gridMask(vec2 coord, float t) {
      vec2 d = fwidth(coord) * t;
      vec2 g = abs(fract(coord - 0.5) - 0.5) / max(d, vec2(1e-6));
      return 1.0 - min(min(g.x, g.y), 1.0);
    }
    void main() {
      vec2 p = vWorld.xz;
      float dist = distance(vWorld, uCamPos);
      float fade = 1.0 - smoothstep(uFadeStart, uFadeEnd, dist);
      float smallFade = 1.0 - smoothstep(uFadeStart * 0.35, uFadeStart * 1.6, dist);
      float gSmall = gridMask(p, 1.0) * smallFade;
      float gBig = gridMask(p / 10.0, 1.4);
      vec2 w = fwidth(p) * 1.3;
      float axisX = 1.0 - min(abs(p.y) / max(w.y, 1e-6), 1.0);
      float axisZ = 1.0 - min(abs(p.x) / max(w.x, 1e-6), 1.0);
      float wS = gSmall * 0.65, wB = gBig * 0.90, wX = axisX * 0.80, wZ = axisZ * 0.80;
      vec3 col = uBase;
      col = mix(col, uLine, wS);
      col = mix(col, uLineMajor, wB);
      col = mix(col, uAxisX, wX);
      col = mix(col, uAxisZ, wZ);

      // Câmera abaixo do plano: só as linhas aparecem; o preenchimento fica transparente
      float lines = max(max(wS, wB), max(wX, wZ));
      vec3 lineCol = (uLine * wS + uLineMajor * wB + uAxisX * wX + uAxisZ * wZ)
                     / max(wS + wB + wX + wZ, 1e-4);
      float above = step(0.0, uCamPos.y);
      gl_FragColor = vec4(mix(lineCol, col, above), mix(lines, 1.0, above) * fade);
      #include <colorspace_fragment>
    }
  `
});

const gridGeometry = new THREE.PlaneGeometry(1, 1);
gridGeometry.rotateX(-Math.PI / 2);
const grid = new THREE.Mesh(gridGeometry, gridMaterial);
grid.scale.set(CONFIG.grid.planeSize, 1, CONFIG.grid.planeSize);
grid.frustumCulled = false;
grid.renderOrder = -1;
scene.add(grid);

/* Objetos */
const objects = [];
let spawnIndex = 0;
const shapeLabel = { box: 'Cubo', sphere: 'Esfera', cylinder: 'Cilindro', cone: 'Cone', torus: 'Toro', plane: 'Plano' };
const typeCount = {};

function nextLabel(base) {
  const b = base || 'Objeto';
  if (!typeCount[b]) { typeCount[b] = 1; return b; }
  const suffix = String(typeCount[b]).padStart(3, '0');
  typeCount[b]++;
  return `${b}.${suffix}`;
}

function attachOutlines(object) {
  const outlines = [];
  object.traverse((child) => {
    if (!child.isMesh || child.userData.isOutline || child.userData.noOutline || child.isSkinnedMesh) return;
    const ol = new THREE.Mesh(child.geometry, new THREE.MeshBasicMaterial({
      color: CONFIG.shapes.outlineSelected, side: THREE.BackSide, transparent: true, depthWrite: false
    }));
    ol.scale.setScalar(CONFIG.shapes.outlineScale);
    ol.visible = false;
    ol.raycast = () => {};
    ol.userData.isOutline = true;
    child.add(ol);
    outlines.push(ol);
  });
  object.userData.outlines = outlines;
}

function applyEnvIntensity(mesh) {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const m of mats) {
    if (m && m.isMeshStandardMaterial) m.envMapIntensity = CONFIG.environment.intensity;
  }
}

// Sombras volumétricas (God Rays) ativas: marca as malhas do objeto para projetar/receber sombra.
function applyVolumetricShadowFlags(object) {
  if (!activeGodRayRoot) return;
  object.traverse((node) => {
    if (node.isMesh && !node.userData.isOutline) {
      if (!originalShadowFlags.has(node)) originalShadowFlags.set(node, { castShadow: !!node.castShadow, receiveShadow: !!node.receiveShadow });
      node.castShadow = !isSoftTransparent(node); // vidro/brilho não projetam sombra sólida
      node.receiveShadow = true;
    }
  });
}

function registerObject(object) {
  object.userData.selectableRoot = object;
  object.traverse((c) => {
    if (c.isMesh && !c.userData.isOutline) {
      c.userData.selectableRoot = object;
      applyEnvIntensity(c);
    }
  });
  attachOutlines(object);
  scene.add(object);
  objects.push(object);
  applyVolumetricShadowFlags(object);
  addHierarchyEntry(object);
  return object;
}

function createShape(type) {
  let geometry;
  switch (type) {
    case 'sphere':   geometry = new THREE.SphereGeometry(1.1, 40, 28); break;
    case 'cylinder': geometry = new THREE.CylinderGeometry(0.95, 0.95, 2.2, 40); break;
    case 'cone':     geometry = new THREE.ConeGeometry(1.05, 2.2, 40); break;
    case 'torus':    geometry = new THREE.TorusGeometry(1.05, 0.42, 24, 64); break;
    case 'plane':    geometry = new THREE.PlaneGeometry(3, 3, 1, 1); break; // em pé (XY): bom para cortinas/panos
    default:         geometry = new THREE.BoxGeometry(2, 2, 2); break;
  }
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox;
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    color: CONFIG.shapes.color, roughness: 0.55, metalness: 0.05,
    side: type === 'plane' ? THREE.DoubleSide : THREE.FrontSide
  }));
  mesh.userData.label = nextLabel(shapeLabel[type] || 'Objeto');
  const [x, z] = nextSpawnXZ();
  mesh.position.set(x, -bb.min.y, z);
  return registerObject(mesh);
}

// Posição (x, z) de nascimento dos novos objetos: espiral em volta da origem.
function nextSpawnXZ() {
  let x = 0, z = 0;
  if (spawnIndex > 0) {
    const a = spawnIndex * CONFIG.shapes.spawnAngle;
    const r = CONFIG.shapes.spawnRadius * Math.sqrt(spawnIndex);
    x = Math.cos(a) * r; z = Math.sin(a) * r;
  }
  spawnIndex++;
  return [x, z];
}

function prepareImportedModel(root, filename) {
  root.userData.label = nextLabel(filename.replace(/\.zip$/i, '') || 'Modelo');
  root.userData.isImported = true;
  const bbox = new THREE.Box3().setFromObject(root);
  const size = bbox.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  let scale = 1;
  if (maxDim > CONFIG.import.maxDimension) scale = CONFIG.import.maxDimension / maxDim;
  else if (maxDim < CONFIG.import.minDimension && maxDim > 0.001) scale = CONFIG.import.minDimension / maxDim;
  if (scale !== 1) {
    root.scale.setScalar(scale);
    root.updateMatrixWorld(true);
  }
  const bbox2 = new THREE.Box3().setFromObject(root);
  const center = bbox2.getCenter(new THREE.Vector3());
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= bbox2.min.y;
  return root;
}

function getAllMeshes() {
  const meshes = [];
  for (const o of objects) {
    if (!o.visible) continue; // objetos invisíveis não podem ser selecionados pelo clique
    o.traverse((c) => { if (c.isMesh && !c.userData.isOutline) meshes.push(c); });
  }
  return meshes;
}

function disposeMaterial(mat) {
  for (const key of Object.keys(mat)) {
    const v = mat[key];
    if (v && v.isTexture) v.dispose();
  }
  mat.dispose();
}
function disposeNode(c) {
  if (c.userData.isIce) return; // gelo usa geometria/material compartilhados
  perf?.disposeMesh(c); // devolve a geometria original antes de liberar
  if (c.geometry) c.geometry.dispose();
  if (c.userData.originalGeometry) c.userData.originalGeometry.dispose();
  if (c.material) {
    if (Array.isArray(c.material)) c.material.forEach(disposeMaterial);
    else disposeMaterial(c.material);
  }
}

/* Gizmo */
const gizmo = new TransformControls(camera, renderer.domElement);
gizmo.setSize(CONFIG.gizmo.size);
gizmo.setSpace('world');
gizmo.setMode('translate');
const gizmoHelper = gizmo.getHelper ? gizmo.getHelper() : gizmo;
scene.add(gizmoHelper);

(function beautifyGizmo() {
  const c = CONFIG.gizmo.colors;
  const map = new Map([[0xff0000, c.x], [0x00ff00, c.y], [0x0000ff, c.z]]);
  gizmoHelper.traverse((child) => {
    if (!child.material || !child.material.color) return;
    const hex = child.material.color.getHex();
    if (map.has(hex)) {
      child.material.color.setHex(map.get(hex));
      child.material.toneMapped = false;
    }
  });
})();

let wasGizmoInteraction = false;
gizmo.addEventListener('dragging-changed', (e) => {
  controls.enabled = !e.value;
  if (e.value) wasGizmoInteraction = true;
});

const modeButtons = document.querySelectorAll('.mode-btn');
function setGizmoMode(mode) {
  gizmo.setMode(mode);
  modeButtons.forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
}
modeButtons.forEach((btn) => {
  btn.addEventListener('click', () => setGizmoMode(btn.dataset.mode));
});

/* Ossos (overlay do editor: cena separada, desenhada depois do pós-processamento) */
const overlayScene = new THREE.Scene();
// Iluminação própria para as esferas dos ossos; os helpers de luz usam materiais básicos.
overlayScene.add(new THREE.HemisphereLight(0xffffff, 0x35445a, 1.5));
const boneKeyLight = new THREE.DirectionalLight(0xffffff, 1.8);
boneKeyLight.position.set(-3, 5, 6);
overlayScene.add(boneKeyLight);
const boneHelpers = new Map(); // modelo -> BoneHelper
const lightHelpers = new Map(); // luz editável -> helper 3D
let showBones = CONFIG.bones.visible;
let boneScale = CONFIG.bones.scale;

function attachBoneHelper(model) {
  if (!model.userData.isImported && !model.userData.isCharacter) return;
  try {
    // Refazer o auxiliar (ex.: IK ligado/desligado) não pode deixar um duplicado na cena.
    const previous = boneHelpers.get(model);
    if (previous) { overlayScene.remove(previous.group); previous.dispose(); boneHelpers.delete(model); }
    const helper = new BoneHelper(model, { scale: boneScale });
    if (!helper.hasBones) { helper.dispose(); return; }
    helper.setVisible(showBones && model.visible);
    overlayScene.add(helper.group);
    boneHelpers.set(model, helper);
  } catch (err) {
    console.error('Erro ao criar os ossos do modelo:', err);
  }
}

function clearBoneHelpers() {
  boneHelpers.forEach((h) => { overlayScene.remove(h.group); h.dispose(); });
  boneHelpers.clear();
}

/* Seleção */
let selected = null;
let hovered = null;
let selectedBone = null; // osso selecionado (o gizmo move o osso; `selected` continua sendo o modelo dono)
let hoveredBone = null;
let materialEditor = null;
let perf = null; // culling + LOD (perf.js), criado depois do gelo e da gosma

// Luz, bandeira e personagem têm painel próprio: não passam pelo editor de material.
const materialTarget = (obj) => (obj && !obj.userData.isEditorLight && !obj.userData.isFlag && !obj.userData.isCharacter ? obj : null);

function refreshHighlights() {
  for (const o of objects) {
    const outlines = o.userData.outlines || [];
    const isSel = o === selected;
    const isHov = o === hovered;
    for (const ol of outlines) {
      if (isSel) { ol.visible = true; ol.material.color.setHex(CONFIG.shapes.outlineSelected); }
      else if (isHov) { ol.visible = true; ol.material.color.setHex(CONFIG.shapes.outlineHover); }
      else ol.visible = false;
    }
  }
  lightHelpers.forEach((helper, root) => helper.setState(root === selected, root === hovered));
  boneHelpers.forEach((h) => h.setBoneState(selectedBone, hoveredBone));
}

function selectBone(bone, model) {
  select(model);
  selectedBone = bone;
  gizmo.attach(bone);
  if (characters.has(model)) {
    // Osso FK só faz sentido girando; a mira IK se move (ou gira, para orientar a mão/pé).
    const ik = !!bone.userData.isIkTarget, mode = gizmo.getMode();
    if (ik ? mode === 'scale' : mode !== 'rotate') setGizmoMode(ik ? 'translate' : 'rotate');
    charUI?.onBone(bone);
  }
  refreshHighlights();
}

function select(obj) {
  lightPanelDismissed = false;
  selectedBone = null;
  selected = obj;
  if (obj.userData.isGlobalLight) gizmo.detach();
  else gizmo.attach(obj);
  materialEditor?.setTarget(materialTarget(obj)); // tecido, luz e personagem têm painéis próprios
  flagUI?.onSelect(obj);
  clothUI?.onSelect(obj);
  charUI?.onSelect(obj);
  syncCharButton();
  syncLightPanel(obj);
  syncGodRaysEffect();
  refreshHighlights();
  refreshHierarchySelection();
}

function deselect() {
  selected = null;
  selectedBone = null;
  gizmo.detach();
  materialEditor?.setTarget(null);
  flagUI?.onSelect(null);
  clothUI?.onSelect(null);
  charUI?.onSelect(null);
  syncCharButton();
  syncLightPanel(null);
  syncGodRaysEffect();
  refreshHighlights();
  refreshHierarchySelection();
}

/* Hierarquia */
const hierPanel = document.getElementById('hierarchy-panel');
const hierList = document.getElementById('hier-list');

function addHierarchyEntry(object) {
  const item = document.createElement('div');
  item.className = 'hier-item';
  item.setAttribute('role', 'button');
  item.tabIndex = 0;
  const nameEl = document.createElement('span');
  nameEl.className = 'hier-name';
  nameEl.textContent = object.userData.label || 'Objeto';
  item.appendChild(nameEl);
  item.addEventListener('click', (e) => { e.stopPropagation(); select(object); });
  item.addEventListener('keydown', (e) => {
    if (e.target === item && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(object); }
  });
  object.userData.hierItem = item;
  hierList.appendChild(item);
  refreshHierarchySelection();
}

function refreshHierarchySelection() {
  for (const o of objects) {
    const item = o.userData.hierItem;
    if (item) {
      item.classList.toggle('selected', o === selected);
      item.classList.toggle('is-hidden', !o.visible);
    }
  }
  syncHierMenuButton();
}

/* Menu da hierarquia: renomear, clonar, visibilidade e apagar — sempre só no objeto selecionado */
const hierMenuBtn = document.getElementById('hier-menu-btn');
const hierMenu = document.getElementById('hier-menu');

function syncHierMenuButton() {
  hierMenuBtn.disabled = !selected;
  if (!selected) closeHierMenu();
}
function closeHierMenu() {
  hierMenu.setAttribute('hidden', '');
  hierMenuBtn.classList.remove('active');
  hierMenuBtn.setAttribute('aria-expanded', 'false');
}
function openHierMenu() {
  if (!selected) return;
  hierMenu.querySelector('[data-hier-action="visibility"]').textContent = selected.visible ? 'Tornar invisível' : 'Tornar visível';
  hierMenu.removeAttribute('hidden');
  const r = hierMenuBtn.getBoundingClientRect();
  const w = hierMenu.offsetWidth, h = hierMenu.offsetHeight;
  hierMenu.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
  hierMenu.style.top = Math.max(8, Math.min(innerHeight - h - 8, r.bottom + 4)) + 'px';
  hierMenuBtn.classList.add('active');
  hierMenuBtn.setAttribute('aria-expanded', 'true');
}

function uniqueLabel(label) {
  const base = String(label || 'Objeto').replace(/\.\d{3}$/, '');
  const used = new Set(objects.map((o) => o.userData.label));
  for (let n = 1; ; n++) {
    const candidate = `${base}.${String(n).padStart(3, '0')}`;
    if (used.has(candidate)) continue;
    // Mantém o contador de nomes automáticos à frente, para não gerar nomes repetidos depois.
    if (typeCount[base] !== undefined && typeCount[base] <= n) typeCount[base] = n + 1;
    return candidate;
  }
}

function startRename(obj) {
  const item = obj.userData.hierItem;
  const nameEl = item?.querySelector('.hier-name');
  if (!nameEl) return;
  const input = document.createElement('input');
  input.className = 'hier-rename';
  input.type = 'text';
  input.value = obj.userData.label || '';
  nameEl.replaceWith(input);
  // Adia o foco: o clique que abriu o menu ainda está terminando e tiraria o foco do campo.
  setTimeout(() => { input.focus(); input.select(); }, 0);
  let done = false;
  const finish = (commit) => {
    if (done) return;
    done = true;
    const value = input.value.trim();
    if (commit && value) obj.userData.label = value;
    nameEl.textContent = obj.userData.label || 'Objeto';
    input.replaceWith(nameEl);
    if (selected === obj && obj.userData.isEditorLight) document.getElementById('light-panel-title').textContent = obj.userData.label;
    if (selected === obj && obj.userData.isCharacter) document.getElementById('char-panel-title').textContent = obj.userData.label;
    if (selected === obj) materialEditor?.setTarget(materialTarget(obj));
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') finish(true);
    else if (e.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('click', (e) => e.stopPropagation());
}

function setObjectVisible(obj, visible) {
  obj.visible = visible;
  boneHelpers.get(obj)?.setVisible(visible && showBones);
  if (!visible && hovered === obj) { hovered = null; renderer.domElement.style.cursor = 'default'; }
  refreshHierarchySelection();
  syncGodRaysEffect();
}

function deleteObject(obj) {
  const index = objects.indexOf(obj);
  if (index < 0) return;
  objects.splice(index, 1);
  scene.remove(obj);
  const lightHelper = lightHelpers.get(obj);
  if (lightHelper) { overlayScene.remove(lightHelper.group); lightHelper.dispose(); lightHelpers.delete(obj); }
  const boneHelper = boneHelpers.get(obj);
  if (boneHelper) { overlayScene.remove(boneHelper.group); boneHelper.dispose(); boneHelpers.delete(obj); }
  obj.userData.light?.shadow?.map?.dispose();
  obj.userData.hierItem?.remove();
  if (hovered === obj) { hovered = null; renderer.domElement.style.cursor = 'default'; }
  if (selected === obj) deselect();
  else { syncGodRaysEffect(); refreshHighlights(); }
  obj.traverse(disposeNode);
  if (obj.userData.isSlimeBody) slime.reset(); // apagou a gosma pela hierarquia
  if (obj.userData.isFlag) flags.forget(obj);
  if (obj.userData.hasCloth) cloth.forget(obj);
  if (characters.has(obj)) characters.forget(obj);
}

const primitiveUserData = (data) => Object.fromEntries(Object.entries(data).filter(([, v]) => v === null || ['string', 'number', 'boolean'].includes(typeof v)));

function cloneLight(src) {
  const type = src.userData.lightType;
  const root = createEditorLight(type);
  const a = src.userData.light, b = root.userData.light;
  b.color.copy(a.color);
  b.intensity = a.intensity;
  b.visible = a.visible;
  if ('distance' in a) { b.distance = a.distance; b.decay = a.decay; }
  if (type === 'spot') { b.angle = a.angle; b.penumbra = a.penumbra; }
  if (a.groundColor) b.groundColor.copy(a.groundColor);
  if (a.target && b.target) b.target.position.copy(a.target.position);
  root.userData.godRays = { ...src.userData.godRays };
  root.position.copy(src.position);
  root.position.x += 1.2;
  root.quaternion.copy(src.quaternion);
  root.scale.copy(src.scale);
  root.visible = src.visible;
  root.userData.label = uniqueLabel(src.userData.label);
  return addLightRoot(root);
}

function cloneModel(src) {
  perf?.restoreObject(src); // o clone precisa da geometria completa, não da versão simplificada
  // Tira temporariamente os contornos e o userData pesado: o clone do three serializa o userData em JSON.
  const outlines = (src.userData.outlines || []).map((ol) => [ol.parent, ol]);
  outlines.forEach(([parent, ol]) => parent.remove(ol));
  const saved = [];
  src.traverse((n) => { saved.push([n, n.userData]); n.userData = primitiveUserData(n.userData); });
  let copy;
  try { copy = SkeletonUtils.clone(src); }
  finally {
    saved.forEach(([n, data]) => { n.userData = data; });
    outlines.forEach(([parent, ol]) => parent.add(ol));
  }
  // Cada cópia ganha geometria e material próprios (apagar um não pode quebrar o outro).
  const srcMeshes = [], copyMeshes = [];
  src.traverse((n) => { if (n.isMesh && !n.userData.isOutline) srcMeshes.push(n); });
  copy.traverse((n) => { if (n.isMesh) copyMeshes.push(n); });
  copyMeshes.forEach((mesh, i) => {
    const from = srcMeshes[i];
    if (!from) return;
    mesh.geometry = from.geometry.clone();
    if (from.userData.originalGeometry) mesh.userData.originalGeometry = from.userData.originalGeometry.clone();
    mesh.material = Array.isArray(from.material) ? from.material.map((m) => m.clone()) : from.material.clone();
  });
  const size = new THREE.Box3().setFromObject(src).getSize(new THREE.Vector3());
  copy.position.copy(src.position);
  copy.position.x += Math.max(size.x, 1) * 1.15;
  copy.userData.label = uniqueLabel(src.userData.label);
  registerObject(copy);
  if (copy.userData.isImported) attachBoneHelper(copy);
  return copy;
}

function cloneObject(obj) {
  if (obj.userData.isSlimeBody) return; // a gosma é única
  try {
    if (obj.userData.isFlag) { const copy = flags.clone(obj); if (copy) { copy.position.copy(obj.position); copy.position.x += 1.6; copy.quaternion.copy(obj.quaternion); copy.scale.copy(obj.scale); select(copy); } return; }
    if (characters.has(obj)) { // clona configuração, pose e IK; o clone nasce ao lado
      const copy = characters.clone(obj);
      if (copy) {
        const size = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
        copy.position.copy(obj.position);
        copy.position.x += Math.max(size.x, 1) * 1.15;
        copy.quaternion.copy(obj.quaternion);
        select(copy);
      }
      return;
    }
    const copy = obj.userData.isEditorLight ? cloneLight(obj) : cloneModel(obj);
    if (obj.userData.hasCloth) cloth.cloneInto(obj, copy); // o clone nasce com a geometria deformada: recomeça do original
    select(copy);
  } catch (err) {
    console.error('Erro ao clonar o objeto:', err);
    alert('Não foi possível clonar este objeto: ' + (err.message || err));
  }
}

hierMenuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (hierMenu.hasAttribute('hidden')) openHierMenu(); else closeHierMenu();
});
hierMenu.addEventListener('click', (e) => {
  const button = e.target.closest('[data-hier-action]');
  const target = selected; // as opções só afetam o objeto selecionado
  closeHierMenu();
  if (!button || !target) return;
  switch (button.dataset.hierAction) {
    case 'rename': startRename(target); break;
    case 'clone': cloneObject(target); break;
    case 'visibility': setObjectVisible(target, !target.visible); break;
    case 'delete': deleteObject(target); break;
  }
});
window.addEventListener('pointerdown', (e) => {
  if (!hierMenu.hasAttribute('hidden') && !hierMenu.contains(e.target) && !hierMenuBtn.contains(e.target)) closeHierMenu();
});
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeHierMenu(); });

/* Gizmo de eixos 2D */
const AXIS_SIZE = CONFIG.axisHelper.size;
const axisRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
axisRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
axisRenderer.setSize(AXIS_SIZE, AXIS_SIZE);
const axisCanvas = axisRenderer.domElement;
axisCanvas.style.cssText = 'position:fixed;pointer-events:none;z-index:5;';
document.body.appendChild(axisCanvas);

let axisVisible = true;
function updateAxisPosition() {
  const r = hierPanel.getBoundingClientRect();
  axisCanvas.style.top = r.top + 'px';
  axisCanvas.style.left = Math.max(56, r.left - axisCanvas.offsetWidth - 10) + 'px';
}
updateAxisPosition();

const axisScene = new THREE.Scene();
const axisCamera = new THREE.OrthographicCamera(-1.7, 1.7, 1.7, -1.7, 0.1, 20);
axisCamera.position.set(0, 0, 4);

function makeAxis(dir, colorHex, label) {
  const A = CONFIG.axisHelper;
  const dirV = new THREE.Vector3(...dir);
  axisScene.add(new THREE.ArrowHelper(dirV, new THREE.Vector3(), A.arrowLength, colorHex, A.arrowHeadLength, A.arrowHeadWidth));
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = colorHex;
  ctx.font = 'bold 46px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 32, 34);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sprite.position.copy(dirV).multiplyScalar(A.labelDistance);
  sprite.scale.set(A.labelScale, A.labelScale, 1);
  axisScene.add(sprite);
}
makeAxis([1,0,0], CONFIG.axisHelper.colors.x, 'X');
makeAxis([0,1,0], CONFIG.axisHelper.colors.y, 'Y');
makeAxis([0,0,1], CONFIG.axisHelper.colors.z, 'Z');
axisScene.add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), new THREE.MeshBasicMaterial({ color: 0x999999 })));

/* Resize hierarquia */
(function attachResize() {
  const MIN_W = 145, MIN_H = 90, MIN_TOP = 12;
  hierPanel.querySelectorAll('.rh').forEach((h) => {
    h.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const rect = hierPanel.getBoundingClientRect();
      const drag = {
        dir: h.dataset.dir, startX: e.clientX, startY: e.clientY,
        width: rect.width, height: rect.height, left: rect.left, top: rect.top,
        right: innerWidth - rect.right, bottom: rect.bottom
      };
      const onMove = (ev) => {
        const dx = ev.clientX - drag.startX;
        const dy = ev.clientY - drag.startY;
        const d = drag.dir;
        let w = drag.width, h2 = drag.height, r = drag.right, t = drag.top;
        if (d.includes('e')) { w = Math.min(Math.max(MIN_W, drag.width + dx), drag.width + drag.right); r = drag.right - (w - drag.width); }
        if (d.includes('w')) { w = Math.min(Math.max(MIN_W, drag.width - dx), drag.width + drag.left); }
        if (d.includes('s')) { h2 = Math.min(Math.max(MIN_H, drag.height + dy), innerHeight - drag.top); }
        if (d.includes('n')) { h2 = Math.min(Math.max(MIN_H, drag.height - dy), drag.bottom - MIN_TOP); t = drag.bottom - h2; }
        hierPanel.style.width = w + 'px';
        hierPanel.style.height = h2 + 'px';
        hierPanel.style.right = r + 'px';
        hierPanel.style.top = t + 'px';
        updateAxisPosition();
      };
      const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); updateAxisPosition(); };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  });
})();

/* Picking */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downPos = null;

renderer.domElement.addEventListener('pointerdown', (e) => { if (e.button === 0) downPos = { x: e.clientX, y: e.clientY }; });
const projectedLightPosition = new THREE.Vector3();
function pickLightAtScreen(clientX, clientY) {
  let closest = null;
  let closestDistance = 28 * 28;
  for (const root of lightHelpers.keys()) {
    if (!root.visible) continue;
    root.updateWorldMatrix(true, true);
    root.getWorldPosition(projectedLightPosition);
    projectedLightPosition.project(camera);
    if (projectedLightPosition.z < -1 || projectedLightPosition.z > 1) continue;
    const sx = (projectedLightPosition.x * 0.5 + 0.5) * innerWidth;
    const sy = (-projectedLightPosition.y * 0.5 + 0.5) * innerHeight;
    const dx = sx - clientX, dy = sy - clientY;
    const distance = dx * dx + dy * dy;
    if (distance < closestDistance) {
      closestDistance = distance;
      closest = root;
    }
  }
  return closest;
}

// Ossos ficam desenhados por cima de tudo, então também têm prioridade sobre as malhas.
function pickBoneAtScreen(clientX, clientY) {
  if (!showBones) return null;
  let best = null;
  boneHelpers.forEach((helper, model) => {
    if (best || !model.visible) return;
    const bone = helper.pick(camera, clientX, clientY, innerWidth, innerHeight);
    if (bone) best = { bone, model };
  });
  return best;
}

function pickObjectAtScreen(clientX, clientY) {
  // O helper 3D fica sempre visível sobre a cena, então sua área tem prioridade.
  const lightRoot = pickLightAtScreen(clientX, clientY);
  if (lightRoot) return lightRoot;
  pointer.x = (clientX / innerWidth) * 2 - 1;
  pointer.y = -(clientY / innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(getAllMeshes(), false);
  return hits.length > 0 ? hits[0].object.userData.selectableRoot || null : null;
}

renderer.domElement.addEventListener('pointerup', (e) => {
  if (icePaintActive()) { downPos = null; return; } // pintando gelo: toque não seleciona
  if (e.button !== 0 || !downPos) return;
  const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
  downPos = null;
  const gizmoUsed = wasGizmoInteraction;
  wasGizmoInteraction = false;
  if (moved > 4 || gizmoUsed || gizmo.axis) return;
  if (!pickLightAtScreen(e.clientX, e.clientY)) {
    const hit = pickBoneAtScreen(e.clientX, e.clientY);
    if (hit) { selectBone(hit.bone, hit.model); return; }
  }
  const target = pickObjectAtScreen(e.clientX, e.clientY);
  if (target) select(target);
  else deselect();
});

renderer.domElement.addEventListener('pointermove', (e) => {
  if (gizmo.dragging || icePaintActive()) return;
  const boneHit = pickLightAtScreen(e.clientX, e.clientY) ? null : pickBoneAtScreen(e.clientX, e.clientY);
  const newHoverBone = boneHit ? boneHit.bone : null;
  const newHover = boneHit ? null : pickObjectAtScreen(e.clientX, e.clientY);
  if (newHover !== hovered || newHoverBone !== hoveredBone) {
    hovered = newHover; hoveredBone = newHoverBone;
    refreshHighlights();
    renderer.domElement.style.cursor = (newHover || newHoverBone) ? 'pointer' : 'default';
  }
});

/* UI: painéis */
const btnObjeto = document.getElementById('btn-objeto');
const btnCamera = document.getElementById('btn-camera');
const addPanel = document.getElementById('add-panel');
const renderPanel = document.getElementById('render-panel');
const btnMaterial = document.getElementById('btn-material');
const btnLight = document.getElementById('btn-light');
const materialPanel = document.getElementById('material-panel');
const lightPanel = document.getElementById('light-panel');
const lightPanelHeader = document.getElementById('light-panel-header');
const simPanel = document.getElementById('sim-panel');
const btnSim = document.getElementById('bb-simulacao');
const btnChar = document.getElementById('btn-char');
const charPanel = document.getElementById('char-panel');
let lightPanelDismissed = false;
let flagUI = null; // painel de bandeiras (criado mais abaixo)
let clothUI = null; // painel de pano em malhas (idem)
let charUI = null; // painel do personagem (idem)
let post = null;
let activeGodRayRoot = null;

function isGodRayLight(root) {
  if (!root?.userData?.isEditorLight || !root.visible || !root.userData.light?.visible) return false;
  return ['spot', 'directional'].includes(root.userData.lightType);
}

function resolveGodRaySource() {
  const eligible = (root) => isGodRayLight(root) && root.userData.godRays?.enabled;
  if (eligible(selected)) return selected;
  for (const root of lightHelpers.keys()) if (eligible(root)) return root;
  return null;
}

const originalShadowFlags = new WeakMap();
function setVolumetricShadowState(activeRoot) {
  const active = !!activeRoot;
  renderer.shadowMap.enabled = active;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // Only the currently active volumetric light casts a shadow map. This avoids
  // the cost of rendering the whole scene once per editable light.
  for (const root of lightHelpers.keys()) {
    const light = root.userData.light;
    const enabled = root === activeRoot;
    light.castShadow = enabled;
    if (!enabled) {
      // Libera a memória do shadow map de luzes que deixaram de ser a fonte volumétrica.
      if (light.shadow?.map) { light.shadow.map.dispose(); light.shadow.map = null; }
      continue;
    }
    light.shadow.mapSize.set(768, 768);
    light.shadow.bias = -0.00015;
    light.shadow.normalBias = 0.018;
    light.shadow.radius = 2;
    light.shadow.autoUpdate = true;
    light.shadow.needsUpdate = true;

    if (light.isSpotLight) {
      light.shadow.camera.near = 0.1;
      light.shadow.camera.far = light.distance > 0 ? light.distance : 40;
    } else if (light.isDirectionalLight) {
      const shadowCamera = light.shadow.camera;
      shadowCamera.left = -40; shadowCamera.right = 40;
      shadowCamera.top = 40; shadowCamera.bottom = -40;
      shadowCamera.near = 0.1; shadowCamera.far = 120;
      shadowCamera.updateProjectionMatrix();
    }
  }

  for (const object of objects) {
    object.traverse((node) => {
      if (!node.isMesh || node.userData.isOutline) return;
      if (!originalShadowFlags.has(node)) {
        originalShadowFlags.set(node, { castShadow: !!node.castShadow, receiveShadow: !!node.receiveShadow });
      }
      if (active) {
        node.castShadow = !isSoftTransparent(node); // vidro/brilho não projetam sombra sólida
        node.receiveShadow = true;
      } else {
        const original = originalShadowFlags.get(node);
        node.castShadow = original.castShadow;
        node.receiveShadow = original.receiveShadow;
      }
    });
  }
}

function syncGodRaysEffect() {
  if (!post) return;
  const root = resolveGodRaySource();
  if (!root) {
    if (activeGodRayRoot) setVolumetricShadowState(null);
    activeGodRayRoot = null;
    post.setGodRaysEnabled(false);
    return;
  }

  const settings = root.userData.godRays;
  if (activeGodRayRoot !== root) setVolumetricShadowState(root);
  activeGodRayRoot = root;
  post.setGodRaysSource(root);
  post.setGodRaysIntensity(settings.intensity);
  post.setGodRaysDensity(settings.density);
  post.setGodRaysAnisotropy(settings.anisotropy);
  post.setGodRaysQuality(settings.quality);
  post.setGodRaysColor(settings.color);
  post.setGodRaysEnabled(true);
}

function showLightOption(name, visible) {
  document.querySelectorAll(`[data-light-option="${name}"]`).forEach((node) => {
    node.hidden = !visible;
  });
}

function clampLightPanelToViewport() {
  if (lightPanel.hasAttribute('hidden')) return;
  const rect = lightPanel.getBoundingClientRect();
  const left = Number.isFinite(parseFloat(lightPanel.style.left)) ? parseFloat(lightPanel.style.left) : rect.left;
  const top = Number.isFinite(parseFloat(lightPanel.style.top)) ? parseFloat(lightPanel.style.top) : rect.top;
  lightPanel.style.left = Math.min(Math.max(0, innerWidth - rect.width), Math.max(0, left)) + 'px';
  lightPanel.style.top = Math.min(Math.max(0, innerHeight - rect.height), Math.max(0, top)) + 'px';
}

function syncLightPanel(target) {
  const isLight = !!target?.userData.isEditorLight;
  const isChar = !!target?.userData.isCharacter;
  btnMaterial.disabled = isLight || isChar; // o personagem se colore pelo painel dele (o material é refeito a cada mudança)
  if (isChar) { materialPanel.setAttribute('hidden', ''); btnMaterial.classList.remove('active'); }
  btnLight.disabled = !isLight;
  if (!isLight || lightPanelDismissed) {
    lightPanel.setAttribute('hidden', '');
    btnLight.classList.remove('active');
    return;
  }
  btnLight.classList.add('active');

  const light = target.userData.light;
  const type = target.userData.lightType;
  const global = target.userData.isGlobalLight;
  lightPanel.removeAttribute('hidden');
  clampLightPanelToViewport();
  materialPanel.setAttribute('hidden', '');
  btnMaterial.classList.remove('active');
  lightPanel.querySelector('#light-panel-title').textContent = target.userData.label || LIGHT_LABELS[type];
  document.getElementById('light-enabled').checked = light.visible;
  document.getElementById('light-color').value = '#' + light.color.getHexString();
  document.getElementById('light-color-value').textContent = '#' + light.color.getHexString().toUpperCase();
  document.getElementById('light-intensity').value = light.intensity;
  document.getElementById('light-intensity-value').textContent = Number(light.intensity).toFixed(2);

  showLightOption('position', !global);
  showLightOption('range', type === 'point' || type === 'spot');
  showLightOption('decay', type === 'point' || type === 'spot');
  showLightOption('spot', type === 'spot');
  showLightOption('ground', type === 'hemisphere');
  showLightOption('godrays', ['spot', 'directional'].includes(type));
  document.querySelector('.light-global-hint').hidden = !global;

  const godRays = target.userData.godRays || (target.userData.godRays = {
    enabled: false, intensity: 2.8, density: 0.18, anisotropy: 0.28, quality: 24, color: '#fff0d2'
  });
  document.getElementById('light-godrays-enabled').checked = !!godRays.enabled;
  document.getElementById('light-godrays-intensity').value = godRays.intensity;
  document.getElementById('light-godrays-intensity-value').textContent = Number(godRays.intensity).toFixed(2);
  document.getElementById('light-godrays-density').value = godRays.density;
  document.getElementById('light-godrays-density-value').textContent = Number(godRays.density).toFixed(3);
  document.getElementById('light-godrays-anisotropy').value = godRays.anisotropy ?? 0.28;
  document.getElementById('light-godrays-anisotropy-value').textContent = Number(godRays.anisotropy ?? 0.28).toFixed(2);
  document.getElementById('light-godrays-color').value = godRays.color;
  document.getElementById('light-godrays-color-value').textContent = godRays.color.toUpperCase();
  document.querySelectorAll('[data-light-godrays-quality]').forEach((button) => {
    button.classList.toggle('active', Number(button.dataset.lightGodraysQuality) === Number(godRays.quality));
  });
  if (!global) {
    ['x', 'y', 'z'].forEach((axis, i) => {
      document.getElementById('light-pos-' + axis).value = target.position.getComponent(i).toFixed(2);
    });
  }
  if ('distance' in light) {
    document.getElementById('light-distance').value = light.distance;
    document.getElementById('light-distance-value').textContent = light.distance === 0 ? '∞' : light.distance.toFixed(1);
  }
  if ('decay' in light) {
    document.getElementById('light-decay').value = light.decay;
    document.getElementById('light-decay-value').textContent = light.decay.toFixed(1);
  }
  if (type === 'spot') {
    const degrees = THREE.MathUtils.radToDeg(light.angle);
    document.getElementById('light-angle').value = degrees;
    document.getElementById('light-angle-value').textContent = Math.round(degrees) + '°';
    document.getElementById('light-penumbra').value = light.penumbra;
    document.getElementById('light-penumbra-value').textContent = light.penumbra.toFixed(2);
  }
  if (type === 'hemisphere') {
    document.getElementById('light-ground-color').value = '#' + light.groundColor.getHexString();
    document.getElementById('light-ground-color-value').textContent = '#' + light.groundColor.getHexString().toUpperCase();
  }
}

function selectedLight() {
  return selected?.userData.isEditorLight ? selected : null;
}

function bindLightControl(id, callback, eventName = 'input') {
  const input = document.getElementById(id);
  input.addEventListener(eventName, () => {
    const root = selectedLight();
    if (root) callback(root, root.userData.light, input);
  });
}

bindLightControl('light-enabled', (root, light, input) => {
  light.visible = input.checked;
  syncGodRaysEffect();
}, 'change');
bindLightControl('light-color', (root, light, input) => {
  light.color.set(input.value);
  document.getElementById('light-color-value').textContent = input.value.toUpperCase();
});
bindLightControl('light-intensity', (root, light, input) => {
  light.intensity = Number(input.value);
  document.getElementById('light-intensity-value').textContent = light.intensity.toFixed(2);
});
['x', 'y', 'z'].forEach((axis, i) => bindLightControl('light-pos-' + axis, (root, light, input) => {
  if (root.userData.isGlobalLight) return;
  const value = Number(input.value);
  if (Number.isFinite(value)) {
    root.position.setComponent(i, value);
    root.updateMatrixWorld(true);
  }
}, 'input'));
bindLightControl('light-distance', (root, light, input) => {
  light.distance = Number(input.value);
  document.getElementById('light-distance-value').textContent = light.distance === 0 ? '∞' : light.distance.toFixed(1);
});
bindLightControl('light-decay', (root, light, input) => {
  light.decay = Number(input.value);
  document.getElementById('light-decay-value').textContent = light.decay.toFixed(1);
});
bindLightControl('light-angle', (root, light, input) => {
  light.angle = THREE.MathUtils.degToRad(Number(input.value));
  document.getElementById('light-angle-value').textContent = Math.round(Number(input.value)) + '°';
});
bindLightControl('light-penumbra', (root, light, input) => {
  light.penumbra = Number(input.value);
  document.getElementById('light-penumbra-value').textContent = light.penumbra.toFixed(2);
});
bindLightControl('light-ground-color', (root, light, input) => {
  light.groundColor.set(input.value);
  document.getElementById('light-ground-color-value').textContent = input.value.toUpperCase();
});

function updateSelectedGodRays(update) {
  const root = selectedLight();
  if (!root || !isGodRayLight(root)) return;
  const settings = root.userData.godRays || (root.userData.godRays = {
    enabled: false, intensity: 2.8, density: 0.18, anisotropy: 0.28, quality: 24, color: '#fff0d2'
  });
  update(settings, root);
  syncGodRaysEffect();
}

document.getElementById('light-godrays-enabled').addEventListener('change', (event) => {
  updateSelectedGodRays((settings) => { settings.enabled = event.target.checked; });
});
document.getElementById('light-godrays-intensity').addEventListener('input', (event) => {
  const value = Number(event.target.value);
  document.getElementById('light-godrays-intensity-value').textContent = value.toFixed(2);
  updateSelectedGodRays((settings) => { settings.intensity = value; });
});
document.getElementById('light-godrays-density').addEventListener('input', (event) => {
  const value = Number(event.target.value);
  document.getElementById('light-godrays-density-value').textContent = value.toFixed(3);
  updateSelectedGodRays((settings) => { settings.density = value; });
});
document.getElementById('light-godrays-color').addEventListener('input', (event) => {
  document.getElementById('light-godrays-color-value').textContent = event.target.value.toUpperCase();
  updateSelectedGodRays((settings) => { settings.color = event.target.value; });
});
document.getElementById('light-godrays-anisotropy').addEventListener('input', (event) => {
  const value = Number(event.target.value);
  document.getElementById('light-godrays-anisotropy-value').textContent = value.toFixed(2);
  updateSelectedGodRays((settings) => { settings.anisotropy = value; });
});
document.querySelectorAll('[data-light-godrays-quality]').forEach((button) => {
  button.addEventListener('click', () => {
    updateSelectedGodRays((settings) => { settings.quality = Number(button.dataset.lightGodraysQuality); });
    document.querySelectorAll('[data-light-godrays-quality]').forEach((item) => {
      item.classList.toggle('active', item === button);
    });
  });
});
gizmo.addEventListener('objectChange', () => {
  const root = selectedLight();
  if (!root || root.userData.isGlobalLight) return;
  ['x', 'y', 'z'].forEach((axis, i) => {
    const input = document.getElementById('light-pos-' + axis);
    if (document.activeElement !== input) input.value = root.position.getComponent(i).toFixed(2);
  });
});

// Personagem: o gizmo girou/moveu um osso (ou escalou a raiz): sliders e configuração acompanham.
gizmo.addEventListener('objectChange', () => {
  if (!selected || !characters.has(selected)) return;
  if (selectedBone) charUI.refreshPose();
  else if (gizmo.getMode() === 'scale') characters.setMany(selected, { scale: selected.scale.x }); // escala uniforme: é o que a configuração guarda
});
gizmo.addEventListener('dragging-changed', (e) => {
  if (!e.value && selected && !selectedBone && characters.has(selected) && gizmo.getMode() === 'scale') charUI.renderNow(); // slider "Escala" em dia
});

// Arrastar pelo cabeçalho, com limites para o painel não sumir fora da tela.
lightPanelHeader.addEventListener('pointerdown', (event) => {
  if (event.target.closest('button')) return;
  event.preventDefault();
  const rect = lightPanel.getBoundingClientRect();
  const startX = event.clientX, startY = event.clientY;
  const startLeft = rect.left, startTop = rect.top;
  lightPanelHeader.setPointerCapture?.(event.pointerId);
  const move = (moveEvent) => {
    const maxLeft = Math.max(0, innerWidth - lightPanel.offsetWidth);
    const maxTop = Math.max(0, innerHeight - lightPanel.offsetHeight);
    lightPanel.style.left = Math.min(maxLeft, Math.max(0, startLeft + moveEvent.clientX - startX)) + 'px';
    lightPanel.style.top = Math.min(maxTop, Math.max(0, startTop + moveEvent.clientY - startY)) + 'px';
  };
  const stop = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', stop);
    window.removeEventListener('pointercancel', stop);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', stop, { once: true });
  window.addEventListener('pointercancel', stop, { once: true });
});
document.getElementById('light-panel-close').addEventListener('click', () => {
  lightPanelDismissed = true;
  lightPanel.setAttribute('hidden', '');
  btnLight.classList.remove('active');
});

// Botão da barra lateral: abre/fecha as configurações da luz selecionada.
btnLight.addEventListener('click', () => {
  if (!selectedLight()) return;
  if (!lightPanel.hasAttribute('hidden')) {
    lightPanelDismissed = true;
    lightPanel.setAttribute('hidden', '');
    btnLight.classList.remove('active');
    return;
  }
  lightPanelDismissed = false;
  closeAllPanels();
  syncLightPanel(selected);
});

function registerLight(type) {
  const root = createEditorLight(type);
  root.userData.label = nextLabel(LIGHT_LABELS[type]);
  const index = [...lightHelpers.keys()].length;
  if (index > 0) {
    const angle = index * CONFIG.shapes.spawnAngle;
    const radius = 2.3 * Math.sqrt(index);
    root.position.x = Math.cos(angle) * radius;
    root.position.z = Math.sin(angle) * radius;
  }
  return addLightRoot(root);
}

function addLightRoot(root) {
  registerObject(root);
  const helper = new LightHelper3D(root);
  overlayScene.add(helper.group);
  lightHelpers.set(root, helper);
  return root;
}

function clearLightHelpers() {
  lightHelpers.forEach((helper) => {
    overlayScene.remove(helper.group);
    helper.dispose();
  });
  lightHelpers.clear();
}

function closeAllPanels() {
  addPanel.setAttribute('hidden', '');
  renderPanel.setAttribute('hidden', '');
  materialPanel.setAttribute('hidden', '');
  simPanel.setAttribute('hidden', '');
  btnSim.classList.remove('active');
  btnObjeto.classList.remove('active');
  btnCamera.classList.remove('active');
  btnMaterial.classList.remove('active');
}

btnObjeto.addEventListener('click', () => {
  const opening = addPanel.hasAttribute('hidden');
  closeAllPanels();
  if (opening) {
    addPanel.removeAttribute('hidden');
    btnObjeto.classList.add('active');
    // No celular, os painéis ocupam a mesma faixa: alterna entre lista e propriedades.
    if (innerWidth <= 560) lightPanel.setAttribute('hidden', '');
    if (innerWidth <= 560) btnLight.classList.remove('active');
    if (innerWidth <= 560) charUI?.close();
  } else if (selected?.userData.isEditorLight) {
    syncLightPanel(selected);
  }
});

btnCamera.addEventListener('click', () => {
  const opening = renderPanel.hasAttribute('hidden');
  closeAllPanels();
  if (opening) { renderPanel.removeAttribute('hidden'); btnCamera.classList.add('active'); }
});

btnMaterial.addEventListener('click', () => {
  const opening = materialPanel.hasAttribute('hidden');
  closeAllPanels();
  if (opening) { materialPanel.removeAttribute('hidden'); btnMaterial.classList.add('active'); }
});

try {
  materialEditor = new MaterialEditor({
    maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
    onTransparencyChange: () => { if (activeGodRayRoot) setVolumetricShadowState(activeGodRayRoot); }
  });
  materialEditor.setTarget(selected);
} catch (err) {
  console.error('Erro ao iniciar o editor de material:', err);
}

addPanel.querySelectorAll('button[data-shape]').forEach((btn) => {
  btn.addEventListener('click', () => { select(createShape(btn.dataset.shape)); });
});
addPanel.querySelectorAll('button[data-light]').forEach((btn) => {
  btn.addEventListener('click', () => {
    closeAllPanels();
    select(registerLight(btn.dataset.light));
  });
});
addPanel.querySelectorAll('button[data-character]').forEach((btn) => {
  btn.addEventListener('click', () => {
    closeAllPanels();
    try {
      select(characters.create(btn.dataset.character));
    } catch (err) {
      console.error('Erro ao criar o personagem:', err);
      alert('Não foi possível criar o personagem: ' + (err.message || err));
    }
  });
});


/* Simulação: painel pequeno (bandeiras/gosma) -> configuração da gosma */
const slime = new SlimeSystem({
  scene, getObjects: () => objects,
  register: (mesh) => { mesh.userData.label = nextLabel('Gosma'); return registerObject(mesh); }, // entra na hierarquia
  unregister: (mesh) => deleteObject(mesh)
});
const simHome = document.getElementById('sim-home');
const simSlimeView = document.getElementById('sim-slime');
const simIceView = document.getElementById('sim-ice');
const simFlagView = document.getElementById('sim-flag');
const simFlagMenu = document.getElementById('sim-flagmenu');
const simClothView = document.getElementById('sim-cloth');
function showSimView(name) {
  simHome.toggleAttribute('hidden', name !== 'home');
  simSlimeView.toggleAttribute('hidden', name !== 'slime');
  simIceView.toggleAttribute('hidden', name !== 'ice');
  simFlagView.toggleAttribute('hidden', name !== 'flag');
  simFlagMenu.toggleAttribute('hidden', name !== 'flagmenu');
  simClothView.toggleAttribute('hidden', name !== 'cloth');
}

/* Bandeiras: cada uma é um objeto da hierarquia (mastro + tecido simulado) */
const flags = new FlagSystem({
  scene,
  register: (root) => {
    root.userData.label = nextLabel('Bandeira');
    const [x, z] = nextSpawnXZ();
    root.position.set(x, 0, z);
    return registerObject(root);
  },
  isCulled: (root) => perf?.isCulled(root)
});
flagUI = initFlagPanel({
  flags, root: simFlagView,
  create: (params) => { const root = flags.create(params); select(root); return root; },
  remove: (root) => deleteObject(root)
});
/* Pano: simulação de tecido (com subdivisão) em malhas existentes */
const cloth = new ClothSystem({
  getObjects: () => objects,
  isCulled: (root) => perf?.isCulled(root),
  prepare: (mesh) => perf?.restoreMesh(mesh) // desfaz o LOD antes de capturar a geometria original
});
clothUI = initClothPanel({ cloth, root: simClothView });
clothUI.onSelect(selected);

/* Personagens (Objetos → Personagens): rig de ossos (FK/IK) + peças configuráveis.
   Cada personagem é um objeto da hierarquia; mexer na configuração refaz só as peças. */
const characters = new CharacterSystem({
  cloth, // casaco de pano dos personagens (meshcloth.js)
  register: (root) => {
    root.userData.label = nextLabel(KITS[root.userData.charKind]?.label || 'Personagem');
    const [x, z] = nextSpawnXZ();
    root.position.set(x, 0, z);
    registerObject(root);   // hierarquia, contornos, sombras
    attachBoneHelper(root); // ossos clicáveis na cena (FK/IK)
    return root;
  },
  onParts: (root) => refreshCharacterParts(root), // peças recriadas: contornos, seleção, sombras
  onRig: (root) => rebuildCharacterBones(root)    // IK ligado/desligado: a lista de ossos mudou
});
charUI = initCharacterPanel({
  characters, root: charPanel,
  selectBone: (bone, model) => selectBone(bone, model),
  selectRoot: (root) => select(root)
});

// As peças antigas saíram (com os contornos delas): prepara as novas como registerObject() faz.
function refreshCharacterParts(root) {
  root.traverse((c) => {
    if (c.isMesh && !c.userData.isOutline) {
      c.userData.selectableRoot = root;
      applyEnvIntensity(c);
    }
  });
  attachOutlines(root);
  applyVolumetricShadowFlags(root);
  refreshHighlights();
}

// A mira IK nasce/some junto com o IK do membro: o auxiliar de ossos precisa ser refeito.
function rebuildCharacterBones(root) {
  attachBoneHelper(root);
  hoveredBone = null;
  if (selected === root && selectedBone && !root.getObjectById(selectedBone.id)) { // a mira selecionada foi removida
    selectedBone = null;
    gizmo.attach(root);
  }
  refreshHighlights();
}

// Botão da barra lateral: habilitado só com um personagem selecionado; abre/fecha o painel dele.
function syncCharButton() {
  const isChar = !!selected && characters.has(selected);
  btnChar.disabled = !isChar;
  btnChar.classList.toggle('active', isChar && !charPanel.hasAttribute('hidden'));
}
new MutationObserver(syncCharButton).observe(charPanel, { attributes: true, attributeFilter: ['hidden'] });
btnChar.addEventListener('click', () => {
  if (!selected || !characters.has(selected)) return;
  if (charUI.visible) { charUI.close(); return; }
  closeAllPanels();
  charUI.open();
});
// Bandeiras → menu com dois ícones: Bandeira (mastro + tecido) e Pano (tecido em malhas)
document.getElementById('sim-flags').addEventListener('click', () => showSimView('flagmenu'));
document.getElementById('sim-flag-btn').addEventListener('click', () => { showSimView('flag'); flagUI.onSelect(selected); });
document.getElementById('sim-cloth-btn').addEventListener('click', () => { showSimView('cloth'); clothUI.onSelect(selected); });
document.getElementById('flm-back').addEventListener('click', () => showSimView('home'));
document.getElementById('fl-back').addEventListener('click', () => showSimView('flagmenu'));
document.getElementById('cl-back').addEventListener('click', () => showSimView('flagmenu'));
btnSim.addEventListener('click', () => {
  const opening = simPanel.hasAttribute('hidden');
  closeAllPanels();
  if (opening) { showSimView('home'); simPanel.removeAttribute('hidden'); btnSim.classList.add('active'); }
});
document.getElementById('sim-slime-btn').addEventListener('click', () => { slime.ensure(); showSimView('slime'); });
document.getElementById('sim-back').addEventListener('click', () => showSimView('home'));

/* Gelo: com o painel aberto, arrastar o dedo/mouse pinta gelo (a câmera e o gizmo ficam parados) */
const ice = new IceSystem({ scene });
perf = new PerfManager({
  scene, camera, renderer, ice, slime, getObjects: () => objects, settings: CONFIG.perf,
  isPinned: (o) => o === selected || o === hovered // selecionado ou sob o mouse: sempre desenhado em qualidade máxima
});
let icePaintOn = true;
const iceGround = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function icePaintActive() { return icePaintOn && !simPanel.hasAttribute('hidden') && !simIceView.hasAttribute('hidden'); }
document.getElementById('sim-ice-btn').addEventListener('click', () => { ice.ensure(); showSimView('ice'); });
document.getElementById('ice-back').addEventListener('click', () => showSimView('home'));
document.getElementById('ic-clear').addEventListener('click', () => ice.clear());
document.getElementById('ic-clear-objects').addEventListener('click', () => ice.clearObjects());
document.getElementById('ic-clear-selected').addEventListener('click', () => { if (selected) ice.clearObject(selected); });
simIceView.querySelectorAll('[data-ic]').forEach((el) => {
  const key = el.dataset.ic;
  el.addEventListener('input', () => {
    const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? parseFloat(el.value) : el.value;
    if (key === 'paint') icePaintOn = v; else ice.set(key, v);
    if (el.type === 'range') el.previousElementSibling.textContent = Math.round(v * 100) + '%';
    if (key === 'color') document.getElementById('ic-color-hex').textContent = v;
  });
});
const iceTypeBtns = simIceView.querySelectorAll('[data-ic-type]');
iceTypeBtns.forEach((b) => b.addEventListener('click', () => {
  ice.set('type', b.dataset.icType);
  iceTypeBtns.forEach((x) => x.classList.toggle('active', x === b));
}));
const iceSwatches = document.getElementById('ic-swatches');
['#bfe8ff', '#ffffff', '#6fd6ff', '#4a8dff', '#b9a6ff', '#ffc2e6'].forEach((c) => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'swatch'; b.style.background = c; b.title = c;
  b.addEventListener('click', () => {
    const inp = simIceView.querySelector('[data-ic="color"]');
    inp.value = c; inp.dispatchEvent(new Event('input'));
  });
  iceSwatches.appendChild(b);
});
// Ponto sob o dedo: malhas dos objetos ou, na falta delas, o chão (y = 0). Devolve { p, n } ou null.
function iceHit(e) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(getAllMeshes(), false).find((h) => h.face);
  const gp = raycaster.ray.intersectPlane(iceGround, new THREE.Vector3());
  const dg = gp ? gp.distanceTo(raycaster.ray.origin) : Infinity;
  if (hit && hit.distance <= dg) {
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    if (n.dot(raycaster.ray.direction) > 0) n.negate();
    return { p: hit.point.clone(), n, owner: hit.object.userData.selectableRoot || null };
  }
  return gp ? { p: gp, n: new THREE.Vector3(0, 1, 0) } : null;
}
let icePointerId = null;
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !icePaintActive() || icePointerId !== null) return;
  const h = iceHit(e); if (!h) return;
  icePointerId = e.pointerId; controls.enabled = false;
  try { renderer.domElement.setPointerCapture(e.pointerId); } catch { /* sem captura */ }
  ice.begin(h.p, h.n, h.owner);
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!icePaintActive()) return;
  const h = iceHit(e);
  if (h) ice.showCursor(h.p, h.n); else ice.hideCursor();
  if (e.pointerId === icePointerId && h) ice.stroke(h.p, h.n, h.owner);
});
function iceRelease(e) {
  if (e.pointerId !== icePointerId) return;
  icePointerId = null; ice.end();
  if (e.pointerType !== 'mouse') ice.hideCursor();
}
renderer.domElement.addEventListener('pointerup', iceRelease);
renderer.domElement.addEventListener('pointercancel', iceRelease);
document.getElementById('sl-remove').addEventListener('click', () => { slime.reset(); showSimView('home'); });
simSlimeView.querySelectorAll('[data-sl]').forEach((el) => {
  const key = el.dataset.sl;
  el.addEventListener('input', () => {
    const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? parseFloat(el.value) : el.value;
    slime.set(key, v);
    if (el.type === 'range') el.previousElementSibling.textContent = Math.round(v * 100) + '%';
    if (key === 'color') document.getElementById('sl-color-hex').textContent = v;
    if (key === 'body') document.getElementById('sl-body-cfg').toggleAttribute('hidden', !v);
  });
});
// Corpo: cada membro (cabeça, braços, pernas) tem as próprias configurações.
let slMember = 'head';
const bmInputs = simSlimeView.querySelectorAll('[data-bm]');
function loadMember() {
  const m = slime.getMember(slMember);
  bmInputs.forEach((el) => {
    const v = m[el.dataset.bm];
    if (el.type === 'checkbox') el.checked = v; else { el.value = v; el.previousElementSibling.textContent = Math.round(v * 100) + '%'; }
  });
}
bmInputs.forEach((el) => el.addEventListener('input', () => {
  const v = el.type === 'checkbox' ? el.checked : parseFloat(el.value);
  slime.setMember(slMember, el.dataset.bm, v);
  if (el.type === 'range') el.previousElementSibling.textContent = Math.round(v * 100) + '%';
}));
const memBtns = simSlimeView.querySelectorAll('[data-sl-member]');
memBtns.forEach((b) => b.addEventListener('click', () => {
  slMember = b.dataset.slMember; loadMember();
  memBtns.forEach((x) => x.classList.toggle('active', x === b));
}));
[['[data-sl-format]', 'slFormat', 'format'], ['[data-sl-mode]', 'slMode', 'mode']].forEach(([sel, attr, key]) => {
  const btns = simSlimeView.querySelectorAll(sel);
  btns.forEach((b) => b.addEventListener('click', () => {
    slime.set(key, b.dataset[attr]);
    btns.forEach((x) => x.classList.toggle('active', x === b));
  }));
});
const slSwatches = document.getElementById('sl-swatches');
['#6bd44a', '#3fd0c9', '#b45cff', '#ff5fa2', '#ffd23f'].forEach((c) => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'swatch'; b.style.background = c; b.title = c;
  b.addEventListener('click', () => {
    const inp = simSlimeView.querySelector('[data-sl="color"]');
    inp.value = c; inp.dispatchEvent(new Event('input'));
  });
  slSwatches.appendChild(b);
});

/* Importar ZIP */
const importBtn = document.getElementById('import-zip-btn');
const zipInput = document.getElementById('zip-input');
importBtn.addEventListener('click', () => zipInput.click());
zipInput.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  zipInput.value = '';
  if (!file) return;
  importBtn.disabled = true;
  const originalText = importBtn.textContent;
  importBtn.textContent = 'Carregando…';
  try {
    const gltf = await loadGltfFromZip(file);
    fixObjectTransparency(gltf.scene); // texturas com alpha: recorte, blending e sombras corretos
    const root = prepareImportedModel(gltf.scene, file.name);
    const model = registerObject(root);
    attachBoneHelper(model);
    select(model);
  } catch (err) {
    console.error(err);
    alert('Falha ao carregar modelo: ' + (err.message || err));
  } finally {
    importBtn.disabled = false;
    importBtn.textContent = originalText;
  }
});

/* ================================================================== */
/* Pós-processamento (com fallback)                                    */
/* ================================================================== */
let PostProcessingClass = null;

// Carrega o postprocess.js dinamicamente (a cena continua funcionando se falhar)
try {
  const mod = await import('./postprocess.js');
  PostProcessingClass = mod.PostProcessing;
} catch (err) {
  console.error('Falha ao carregar postprocess.js (verifique o nome do arquivo e o servidor local):', err);
}

if (PostProcessingClass) {
  try {
    post = new PostProcessingClass(renderer, scene, camera, {
      bloomEnabled: false,
      toneMapping: 'NoToneMapping',
      toneMappingExposure: 1.0,
      strength: 1.5,
      radius: 0.4,
      threshold: 0.85,
      resolutionScale: 1.0,
      godRays: { ...CONFIG.godRays }
    });
    post.setSize(innerWidth, innerHeight, Math.min(window.devicePixelRatio, 2));
  } catch (err) {
    post = null;
    console.error('Erro ao inicializar PostProcessing:', err);
  }
}
syncGodRaysEffect();

/* UI do painel de renderização */
const toggleBloom = document.getElementById('toggle-bloom');
const exportBtn = document.getElementById('export-png-btn');

if (post) {
  toggleBloom.addEventListener('click', () => {
    const enabled = !post.bloomPass.enabled;
    post.setBloomEnabled(enabled);
    toggleBloom.textContent = `Bloom: ${enabled ? 'ON' : 'OFF'}`;
    toggleBloom.classList.toggle('active', enabled);
  });

  document.querySelectorAll('[data-bloom-strength]').forEach((btn) => {
    btn.addEventListener('click', () => {
      post.setBloomStrength(parseFloat(btn.dataset.bloomStrength));
      document.querySelectorAll('[data-bloom-strength]').forEach(b => b.classList.toggle('active', b === btn));
    });
  });

  document.querySelectorAll('[data-bloom-radius]').forEach((btn) => {
    btn.addEventListener('click', () => {
      post.setBloomRadius(parseFloat(btn.dataset.bloomRadius));
      document.querySelectorAll('[data-bloom-radius]').forEach(b => b.classList.toggle('active', b === btn));
    });
  });

  document.querySelectorAll('[data-bloom-threshold]').forEach((btn) => {
    btn.addEventListener('click', () => {
      post.setBloomThreshold(parseFloat(btn.dataset.bloomThreshold));
      document.querySelectorAll('[data-bloom-threshold]').forEach(b => b.classList.toggle('active', b === btn));
    });
  });

  document.querySelectorAll('[data-bloom-res]').forEach((btn) => {
    btn.addEventListener('click', () => {
      post.setBloomResolutionScale(parseFloat(btn.dataset.bloomRes));
      document.querySelectorAll('[data-bloom-res]').forEach(b => b.classList.toggle('active', b === btn));
    });
  });

  document.querySelectorAll('.tm-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      post.setToneMapping(btn.dataset.tm, post.toneMappingExposure);
      document.querySelectorAll('.tm-btn').forEach(b => b.classList.toggle('active', b === btn));
    });
  });

  document.querySelectorAll('[data-exposure]').forEach((btn) => {
    btn.addEventListener('click', () => {
      post.setToneMappingExposure(parseFloat(btn.dataset.exposure));
      document.querySelectorAll('[data-exposure]').forEach(b => b.classList.toggle('active', b === btn));
    });
  });

  exportBtn.addEventListener('click', () => post.exportPNG());
} else {
  // Fallback: desativa visualmente os botões de renderização
  renderPanel.querySelectorAll('button, input').forEach(control => control.disabled = true);
  toggleBloom.textContent = 'Pós-process. indisponível';
  exportBtn.textContent = 'Exportar PNG';
  exportBtn.addEventListener('click', () => {
    renderer.render(scene, camera);
    const link = document.createElement('a');
    link.download = `render-${Date.now()}.png`;
    link.href = renderer.domElement.toDataURL('image/png');
    link.click();
  });
}

/* Configurações */
const overlay = document.getElementById('settings-overlay');
const btnSettings = document.getElementById('btn-settings');
const closeBtn = document.getElementById('close-settings');

btnSettings.addEventListener('click', () => overlay.removeAttribute('hidden'));
closeBtn.addEventListener('click', () => overlay.setAttribute('hidden', ''));
overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.setAttribute('hidden', ''); });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !overlay.hasAttribute('hidden')) overlay.setAttribute('hidden', ''); });

/* Gizmo e ossos */
function bindSetting(id, format, apply, initial) {
  const input = document.getElementById(id);
  const label = document.getElementById(id + '-val');
  input.value = initial;
  label.textContent = format(initial);
  input.addEventListener('input', () => {
    const v = parseFloat(input.value);
    label.textContent = format(v);
    apply(v);
  });
}
bindSetting('gizmo-size', (v) => v.toFixed(1) + '×', (v) => gizmo.setSize(v), CONFIG.gizmo.size);
bindSetting('axis-size', (v) => Math.round(v) + ' px', (v) => {
  axisRenderer.setSize(v, v);
  updateAxisPosition();
}, CONFIG.axisHelper.size);
bindSetting('bone-size', (v) => v.toFixed(1) + '×', (v) => {
  boneScale = v;
  boneHelpers.forEach((h) => h.setScale(v));
}, CONFIG.bones.scale);

// Desempenho: culling e LOD
const perfStats = document.getElementById('perf-stats');
document.getElementById('toggle-culling').checked = CONFIG.perf.culling;
document.getElementById('toggle-culling').addEventListener('change', (e) => perf.set('culling', e.target.checked));
document.getElementById('toggle-lod').checked = CONFIG.perf.lod;
document.getElementById('toggle-lod').addEventListener('change', (e) => perf.set('lod', e.target.checked));
bindSetting('lod-scale', (v) => v.toFixed(1) + '×', (v) => perf.set('lodScale', v), CONFIG.perf.lodScale);
bindSetting('min-pixels', (v) => Math.round(v) + ' px', (v) => perf.set('minPixels', v), CONFIG.perf.minPixels);
setInterval(() => {
  if (document.getElementById('settings-overlay').hasAttribute('hidden')) return;
  const s = perf.stats;
  perfStats.textContent = `Objetos desenhados: ${s.visible} de ${s.objects} · malhas em LOD: ${s.lodMeshes}${s.queued ? ` (+${s.queued} na fila)` : ''} · ≈ ${s.triangles.toLocaleString('pt-BR')} triângulos`;
}, 500);

const toggleBones = document.getElementById('toggle-bones');
toggleBones.checked = showBones;
toggleBones.addEventListener('change', (e) => {
  showBones = e.target.checked;
  boneHelpers.forEach((h, model) => h.setVisible(showBones && model.visible));
});

document.getElementById('toggle-grid').addEventListener('change', (e) => { grid.visible = e.target.checked; });
document.getElementById('toggle-axis').addEventListener('change', (e) => {
  axisVisible = e.target.checked;
  axisCanvas.style.display = axisVisible ? '' : 'none';
});
document.querySelectorAll('.bg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const c = CONFIG.background[btn.dataset.bg];
    scene.background.setHex(c);
    gridUniforms.uBase.value.setHex(c);
    document.querySelectorAll('.bg-btn').forEach(b => b.classList.toggle('active', b === btn));
  });
});
function clearScene() {
  for (const o of objects) {
    scene.remove(o);
    o.traverse(disposeNode);
    if (o.userData.hierItem) o.userData.hierItem.remove();
  }
  objects.length = 0;
  clearBoneHelpers();
  clearLightHelpers();
  hovered = null;
  renderer.domElement.style.cursor = 'default';
  slime.reset();
  ice.clear();
  flags.reset();
  cloth.reset();
  characters.reset();
  spawnIndex = 0;
  Object.keys(typeCount).forEach(k => delete typeCount[k]);
  deselect();
}
document.getElementById('clear-scene').addEventListener('click', clearScene);

/* Projeto: importar / exportar .nex (Configurações → Projeto) */
initProjectIO({
  scene, camera, controls, objects, typeCount, perf,
  slime, ice, characters,
  panels: { slime: simSlimeView, ice: simIceView, flag: simFlagView },
  registerObject, addLightRoot, attachBoneHelper,
  select, deselect, getSelected: () => selected,
  setObjectVisible, uniqueLabel, clearScene,
  getSpawnIndex: () => spawnIndex,
  setSpawnIndex: (n) => { spawnIndex = n; }
});

/* Objeto inicial */
select(createShape('box'));

/* Loop */
const tmpVec = new THREE.Vector3();
const clock = new THREE.Clock();

function animate() {
  const painting = icePaintActive();
  gizmo.enabled = !painting;
  if (painting) controls.enabled = false; else if (!gizmo.dragging) controls.enabled = true;
  if (!painting && (ice.down || ice.ring?.visible)) { icePointerId = null; ice.end(); ice.hideCursor(); }
  controls.update();
  const dt = clock.getDelta();
  slime.update(dt);
  ice.update(dt);
  flags.update(dt);
  cloth.update(dt);
  characters.update(); // reconstrói peças alteradas e resolve o IK
  perf.update(dt);
  boneHelpers.forEach((helper, model) => helper.setCulled(perf.isCulled(model)));
  if (post && activeGodRayRoot !== resolveGodRaySource()) syncGodRaysEffect();
  grid.position.set(camera.position.x, 0, camera.position.z);
  gridUniforms.uCamPos.value.copy(camera.position);

  if (post) post.render();
  else renderer.render(scene, camera);

  // Ossos: desenhados por cima, direto na tela. A exportação PNG re-renderiza só a cena
  // (post.exportPNG), então eles nunca aparecem na imagem exportada.
  if (showBones && boneHelpers.size) boneHelpers.forEach((helper) => helper.update(camera));
  if (lightHelpers.size) {
    camera.userData.viewportHeight = innerHeight;
    lightHelpers.forEach((helper, root) => {
      helper.setState(root === selected, root === hovered);
      helper.update(camera);
    });
  }
  if ((showBones && boneHelpers.size) || lightHelpers.size) {
    renderer.autoClear = false;
    renderer.clearDepth(); // helpers 3D sempre visíveis sobre a cena, mas com oclusão entre si
    renderer.render(overlayScene, camera);
    renderer.autoClear = true;
  }

  if (axisVisible) {
    tmpVec.copy(camera.position).sub(controls.target).normalize().multiplyScalar(4);
    axisCamera.position.copy(tmpVec);
    axisCamera.up.copy(camera.up);
    axisCamera.lookAt(0, 0, 0);
    axisRenderer.render(axisScene, axisCamera);
  }
}
renderer.setAnimationLoop(animate);

/* Resize */
window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  if (post) post.setSize(innerWidth, innerHeight, Math.min(window.devicePixelRatio, 2));
  updateAxisPosition();
  clampLightPanelToViewport();
});
