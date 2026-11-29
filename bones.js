// bones.js — visualização dos ossos como pequenas esferas 3D.
// É uma camada auxiliar do editor: não entra no pós-processamento nem na exportação.
import * as THREE from 'three';

const OUTLINE_COLOR = 0x3a4250;
const OUTLINE_HOVER = 0x6f7b8f;
const OUTLINE_SELECTED = 0xff7a1a;
const MIN_RADIUS = 0.014;
const MAX_RADIUS = 0.035;

// Esfera 2.5D: branca e quase chapada, com sombreado suave, brilho e borda escura leve (sem depender das luzes da cena).
// aState: 0 normal (branca), 1 sob o mouse (azulada), 2 selecionada (laranja).
const BALL_VERT = `
attribute float aState;
varying vec3 vN;
varying float vState;
void main() {
  vState = aState;
  vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const BALL_FRAG = `
varying vec3 vN;
varying float vState;
void main() {
  vec3 n = normalize(vN);
  float l = clamp(dot(n, normalize(vec3(-0.35, 0.55, 0.75))), 0.0, 1.0);
  vec3 base = vState > 1.5 ? vec3(1.0, 0.58, 0.18) : (vState > 0.5 ? vec3(0.78, 0.9, 1.0) : vec3(1.0));
  vec3 col = base * (0.80 + 0.20 * l);
  col *= 1.0 - 0.16 * pow(1.0 - clamp(n.z, 0.0, 1.0), 2.0);
  col += 0.22 * pow(l, 28.0);
  gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
}`;

function nearestBoneChildren(node, out) {
  for (const child of node.children) {
    if (child.isBone) out.push(child);
    else nearestBoneChildren(child, out);
  }
  return out;
}


export function hasBones(root) {
  let found = false;
  root.traverse((node) => { if (node.isBone) found = true; });
  return found;
}

export class BoneHelper {
  constructor(root, { scale = 1 } = {}) {
    this.root = root;
    this.scale = scale;
    this.group = new THREE.Group();
    this.group.name = 'BoneBalls';
    this.bones = [];
    root.traverse((node) => { if (node.isBone) this.bones.push(node); });
    this.hasBones = this.bones.length > 0;
    this.entries = [];
    if (!this.hasBones) return;

    const index = new Map(this.bones.map((bone, i) => [bone, i]));
    this.links = [];
    for (const bone of this.bones) {
      const head = index.get(bone);
      const children = nearestBoneChildren(bone, []);
      if (children.length) {
        for (const child of children) this.links.push({ a: head, b: index.get(child) });
      }
    }

    root.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(root);
    const size = bounds.getSize(new THREE.Vector3());
    let dimension = Math.max(size.x, size.y, size.z);
    if (!(dimension > 0) || !Number.isFinite(dimension)) dimension = 1;
    this.localSize = dimension / (root.matrixWorld.getMaxScaleOnAxis() || 1);

    // Geometria compartilhada: cada marcador é uma esfera real, com contorno discreto.
    this.geometry = new THREE.SphereGeometry(1, 18, 14);
    this.fillMaterial = new THREE.ShaderMaterial({
      vertexShader: BALL_VERT,
      fragmentShader: BALL_FRAG,
      depthTest: false,
      depthWrite: false
    });
    this.outlineMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      depthTest: false,
      depthWrite: false,
      toneMapped: false
    });

    const addBall = (kind, a, b = -1) => this.entries.push({ kind, a, b });

    // Uma bolinha em cada articulação e uma menor no meio de cada segmento.
    for (let i = 0; i < this.bones.length; i++) addBall('joint', i);
    for (const link of this.links) addBall('segment', link.a, link.b);

    // Duas InstancedMeshes mantêm o esqueleto em apenas dois draw calls por modelo.
    this.outlineMesh = new THREE.InstancedMesh(this.geometry, this.outlineMaterial, this.entries.length);
    this.fillMesh = new THREE.InstancedMesh(this.geometry, this.fillMaterial, this.entries.length);
    this.outlineMesh.frustumCulled = this.fillMesh.frustumCulled = false;
    this.outlineMesh.renderOrder = 1000;
    this.fillMesh.renderOrder = 1001;
    this.outlineMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.fillMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this._state = new Float32Array(this.entries.length);
    this.geometry.setAttribute('aState', new THREE.InstancedBufferAttribute(this._state, 1));
    this._ocolor = new THREE.Color();
    this.selBone = null; this.hovBone = null;
    this._radii = new Float32Array(this.bones.length);
    this.group.add(this.outlineMesh, this.fillMesh);
    this._dummy = new THREE.Object3D();
    this._positions = this.bones.map(() => new THREE.Vector3());
    this._neighborLengths = new Float32Array(this.bones.length);
    this._neighborCounts = new Uint16Array(this.bones.length);
    this._midpoint = new THREE.Vector3();

    this.update();
  }

  setScale(value) { this.scale = THREE.MathUtils.clamp(Number(value) || 1, 0.1, 5); }
  setVisible(value) { this.userVisible = !!value; this._applyVis(); }
  setCulled(value) { if (value !== this.culled) { this.culled = !!value; this._applyVis(); } }
  _applyVis() { this.group.visible = this.userVisible !== false && !this.culled; }
  setBoneState(selected, hovered) { this.selBone = selected || null; this.hovBone = hovered || null; }

  // Osso (articulação) mais próximo do ponto da tela, ou null. Raio de clique = raio da esfera + folga.
  pick(camera, clientX, clientY, width, height) {
    if (!this.hasBones || !this.group.visible) return null;
    let best = null, bestScore = Infinity;
    const p = this._pv || (this._pv = new THREE.Vector3()), q = this._qv || (this._qv = new THREE.Vector3());
    camera.updateMatrixWorld();
    for (let i = 0; i < this.bones.length; i++) {
      p.copy(this._positions[i]);
      q.copy(p).applyMatrix4(camera.matrixWorldInverse);
      if (q.z > -camera.near) continue; // atrás da câmera
      q.set(1, 0, 0).transformDirection(camera.matrixWorld).multiplyScalar(this._radii[i]).add(p);
      p.project(camera); q.project(camera);
      const sx = (p.x * 0.5 + 0.5) * width, sy = (-p.y * 0.5 + 0.5) * height;
      const rpx = Math.hypot((q.x - p.x) * 0.5 * width, (q.y - p.y) * 0.5 * height);
      const d = Math.hypot(sx - clientX, sy - clientY), lim = Math.max(9, rpx * 1.25 + 4);
      if (d <= lim) { const score = d / lim + p.z * 0.01; if (score < bestScore) { bestScore = score; best = this.bones[i]; } }
    }
    return best;
  }

  update() {
    if (!this.hasBones || !this.group.visible) return;
    const { bones, links, entries, root } = this;
    root.updateWorldMatrix(true, true);
    const positions = this._positions;
    for (let i = 0; i < bones.length; i++) bones[i].getWorldPosition(positions[i]);
    const worldScale = root.matrixWorld.getMaxScaleOnAxis() || 1;
    const sizeRef = Math.max(this.localSize * worldScale, 0.001);
    const neighborLengths = this._neighborLengths;
    const neighborCounts = this._neighborCounts;
    neighborLengths.fill(0);
    neighborCounts.fill(0);

    for (const link of links) {
      const length = positions[link.a].distanceTo(positions[link.b]);
      if (Number.isFinite(length)) {
        neighborLengths[link.a] += length;
        neighborLengths[link.b] += length;
        neighborCounts[link.a]++;
        neighborCounts[link.b]++;
      }
    }

    const dummy = this._dummy;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      let position;
      let radius;
      if (entry.kind === 'joint') {
        position = positions[entry.a];
        const average = neighborCounts[entry.a]
          ? neighborLengths[entry.a] / neighborCounts[entry.a]
          : sizeRef * 0.08;
        radius = THREE.MathUtils.clamp(average * 0.075, sizeRef * MIN_RADIUS, sizeRef * MAX_RADIUS);
      } else {
        const start = positions[entry.a];
        const end = positions[entry.b];
        position = this._midpoint.copy(start).add(end).multiplyScalar(0.5);
        const length = start.distanceTo(end);
        radius = THREE.MathUtils.clamp(length * 0.045, sizeRef * MIN_RADIUS * 0.68, sizeRef * MAX_RADIUS * 0.72);
      }
      radius *= this.scale;
      if (entry.kind === 'joint') this._radii[entry.a] = radius;
      let st = 0, oc = OUTLINE_COLOR;
      if (entry.kind === 'joint') {
        const bone = bones[entry.a];
        if (bone === this.selBone) { st = 2; oc = OUTLINE_SELECTED; } else if (bone === this.hovBone) { st = 1; oc = OUTLINE_HOVER; }
      }
      this._state[i] = st;
      this.outlineMesh.setColorAt?.(i, this._ocolor.setHex(oc));
      dummy.position.copy(position);
      dummy.scale.setScalar(radius * 1.22);
      dummy.updateMatrix();
      this.outlineMesh.setMatrixAt(i, dummy.matrix);
      dummy.scale.setScalar(radius);
      dummy.updateMatrix();
      this.fillMesh.setMatrixAt(i, dummy.matrix);
    }
    this.outlineMesh.instanceMatrix.needsUpdate = true;
    this.fillMesh.instanceMatrix.needsUpdate = true;
    if (this.outlineMesh.instanceColor) this.outlineMesh.instanceColor.needsUpdate = true;
    const attr = this.geometry.attributes.aState; if (attr) attr.needsUpdate = true;
  }

  dispose() {
    if (!this.hasBones) return;
    this.outlineMesh.dispose?.();
    this.fillMesh.dispose?.();
    this.geometry.dispose();
    this.fillMaterial.dispose();
    this.outlineMaterial.dispose();
  }
}
