// bones.js — visualização dos ossos como pequenas esferas 3D.
// É uma camada auxiliar do editor: não entra no pós-processamento nem na exportação.
import * as THREE from 'three';

const BALL_COLOR = 0xa9d0ff;
const OUTLINE_COLOR = 0x10243c;
const MIN_RADIUS = 0.012;
const MAX_RADIUS = 0.03;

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
    this.fillMaterial = new THREE.MeshPhongMaterial({
      color: BALL_COLOR,
      specular: 0xffffff,
      shininess: 72,
      depthTest: false,
      depthWrite: false,
      toneMapped: false
    });
    this.outlineMaterial = new THREE.MeshBasicMaterial({
      color: OUTLINE_COLOR,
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
    this.group.add(this.outlineMesh, this.fillMesh);
    this._dummy = new THREE.Object3D();
    this._positions = this.bones.map(() => new THREE.Vector3());
    this._neighborLengths = new Float32Array(this.bones.length);
    this._neighborCounts = new Uint16Array(this.bones.length);
    this._midpoint = new THREE.Vector3();

    this.update();
  }

  setScale(value) { this.scale = THREE.MathUtils.clamp(Number(value) || 1, 0.1, 5); }
  setVisible(value) { this.group.visible = !!value; }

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
