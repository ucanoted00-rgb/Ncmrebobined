// material.js — Editor de material
//   • Cor, textura (importada), rugosidade, metalicidade e emissividade (material)
//   • Suavidade da MALHA (suavização de normais por ângulo, como o "Auto Smooth" do Blender)
//
// Uso (scene.js):
//   const editor = new MaterialEditor({ maxAnisotropy });
//   editor.setTarget(objetoSelecionado);   // ou null ao desselecionar
//
// Observações:
//  • Cada controle altera SOMENTE a sua propriedade, em todos os materiais/malhas do objeto.
//  • Os valores originais (material, textura e geometria) são guardados na 1ª edição
//    e voltam com "Restaurar tudo".
import * as THREE from 'three';
import { analyzeAlpha, applyAlphaMode, setAlphaMode, getAlphaMode } from './transparency.js';

const SWATCHES = [
  '#e45f5f', '#f0a35e', '#f2d56b', '#8fcf86', '#5fb8a8',
  '#6aa7e8', '#8b7fd9', '#d98bc1', '#b8b8b8', '#ffffff'
];

const MAX_CORNERS = 1500000; // malhas maiores que isso não são suavizadas (evita travar)

const hasColor    = (m) => !!m.color;
const hasEmissive = (m) => !!m.emissive;
const hasMap      = (m) => 'map' in m;
const isPBR       = (m) => 'roughness' in m && 'metalness' in m;

/* ====================================================================== */
/* Suavização da malha (normais por ângulo de vinco)                       */
/* ====================================================================== */

/** Pré-calcula adjacência e normais de face (feito 1x por malha). */
function buildCreaseData(geometry) {
  const out = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const pos = out.attributes.position;
  const count = pos.count;
  const tris = Math.floor(count / 3);

  // Tolerância relativa ao tamanho da malha para soldar vértices coincidentes
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const eps = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-9) * 1e-5;

  const faceN = new Float32Array(tris * 3);
  const faceA = new Float32Array(tris);
  const groupOf = new Int32Array(count);
  const groups = [];
  const lookup = new Map();

  for (let t = 0; t < tris; t++) {
    const i0 = t * 3;
    const ax = pos.getX(i0),     ay = pos.getY(i0),     az = pos.getZ(i0);
    const bx = pos.getX(i0 + 1), by = pos.getY(i0 + 1), bz = pos.getZ(i0 + 1);
    const cx = pos.getX(i0 + 2), cy = pos.getY(i0 + 2), cz = pos.getZ(i0 + 2);
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-20) {
      faceN[t * 3] = nx / len; faceN[t * 3 + 1] = ny / len; faceN[t * 3 + 2] = nz / len;
    }
    faceA[t] = len * 0.5;

    for (let k = 0; k < 3; k++) {
      const i = i0 + k;
      const key = Math.round(pos.getX(i) / eps) + ',' +
                  Math.round(pos.getY(i) / eps) + ',' +
                  Math.round(pos.getZ(i) / eps);
      let gid = lookup.get(key);
      if (gid === undefined) { gid = groups.length; groups.push([]); lookup.set(key, gid); }
      groups[gid].push(t);
      groupOf[i] = gid;
    }
  }

  out.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  return { out, faceN, faceA, groupOf, groups, count };
}

/** Recalcula as normais: faces vizinhas com ângulo < `angle` são suavizadas juntas. */
function updateCreaseNormals(d, angle) {
  const creaseDot = Math.cos(angle) - 1e-5; // 0 rad = tudo plano · π rad = tudo suave
  const { faceN, faceA, groupOf, groups, count } = d;
  const attr = d.out.attributes.normal;
  const arr = attr.array;

  for (let i = 0; i < count; i++) {
    const t = (i / 3) | 0;
    const tx = faceN[t * 3], ty = faceN[t * 3 + 1], tz = faceN[t * 3 + 2];
    const list = groups[groupOf[i]];
    let sx = 0, sy = 0, sz = 0;
    for (let j = 0; j < list.length; j++) {
      const f = list[j];
      const fx = faceN[f * 3], fy = faceN[f * 3 + 1], fz = faceN[f * 3 + 2];
      if (fx * tx + fy * ty + fz * tz >= creaseDot) {
        const a = faceA[f];
        sx += fx * a; sy += fy * a; sz += fz * a;
      }
    }
    let len = Math.hypot(sx, sy, sz);
    if (len < 1e-12) { sx = tx; sy = ty; sz = tz; len = 1; }
    arr[i * 3] = sx / len; arr[i * 3 + 1] = sy / len; arr[i * 3 + 2] = sz / len;
  }
  attr.needsUpdate = true;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload  = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    img.src = url;
  });
}

/* ====================================================================== */
/* Editor                                                                  */
/* ====================================================================== */
export class MaterialEditor {
  constructor({ maxAnisotropy = 1, onTransparencyChange = null } = {}) {
    const $ = (id) => {
      const el = document.getElementById(id);
      if (!el) throw new Error(`MaterialEditor: elemento #${id} não encontrado no HTML.`);
      return el;
    };

    this.ui = {
      hint:       $('mat-hint'),
      color:      $('mat-color'),
      colorHex:   $('mat-color-hex'),
      swatches:   $('mat-swatches'),
      texBtn:     $('mat-tex-btn'),
      texInput:   $('mat-tex-input'),
      texName:    $('mat-tex-name'),
      texRepeat:  $('mat-tex-repeat'),
      texRepeatVal: $('mat-tex-repeat-val'),
      texRemove:  $('mat-tex-remove'),
      meshSmooth: $('mat-mesh-smooth'),
      meshSmoothVal: $('mat-mesh-smooth-val'),
      rough:      $('mat-rough'),
      roughVal:   $('mat-rough-val'),
      metal:      $('mat-metal'),
      metalVal:   $('mat-metal-val'),
      emisColor:  $('mat-emis-color'),
      emisInt:    $('mat-emis-int'),
      emisIntVal: $('mat-emis-int-val'),
      alphaModes: $('mat-alpha-modes'),
      reset:      $('mat-reset')
    };

    this.maxAnisotropy = maxAnisotropy;
    this.onTransparencyChange = onTransparencyChange; // avisa a cena (sombras) quando o modo de alpha muda
    this.target    = null;
    this.materials = [];
    this.meshes    = [];

    this._originals = new WeakMap(); // material -> valores originais
    this._imported  = new WeakSet(); // texturas importadas por este editor
    this._texState  = new WeakMap(); // material -> cor antes da textura
    this._crease    = new WeakMap(); // malha -> dados de suavização

    this._smoothRaf = 0;
    this._pendingSmooth = 0;

    this._buildSwatches();
    this._bind();
    this.setTarget(null);
  }

  /* ---------- API pública ---------- */
  setTarget(object) {
    this._flushSmooth();
    this.target = object || null;
    const { materials, meshes } = this._collect(this.target);
    this.materials = materials;
    this.meshes = meshes;
    this.refresh();
  }

  /** Relê os valores do objeto e atualiza os controles. */
  refresh() {
    const { ui } = this;
    const colorMat = this.materials.find(hasColor);
    const pbrMat   = this.materials.find(isPBR);
    const emisMat  = this.materials.find(hasEmissive);
    const importedMat = this.materials.find((m) => m.map && this._imported.has(m.map));

    if (!this.target) ui.hint.textContent = 'Selecione um objeto para editar o material.';
    else if (!this.materials.length) ui.hint.textContent = 'Este objeto não possui material editável.';
    else ui.hint.textContent = `Editando: ${this.target.userData.label || 'Objeto'}`;

    // Cor
    ui.color.disabled = !colorMat;
    ui.swatches.querySelectorAll('button').forEach((b) => { b.disabled = !colorMat; });
    if (colorMat) {
      const hex = '#' + colorMat.color.getHexString();
      ui.color.value = hex;
      ui.colorHex.textContent = hex;
    }

    // Textura
    ui.texBtn.disabled    = !this.materials.some(hasMap);
    ui.texRemove.disabled = !importedMat;
    ui.texRepeat.disabled = !importedMat;
    if (importedMat) {
      const n = importedMat.userData.texName;
      ui.texName.textContent = n ? `Textura: ${n}` : 'Textura importada.';
      this._setSlider(ui.texRepeat, ui.texRepeatVal, importedMat.map.repeat.x);
    } else if (this.materials.some((m) => m.map)) {
      ui.texName.textContent = 'Textura original do modelo.';
    } else {
      ui.texName.textContent = 'Nenhuma textura.';
    }

    // Suavidade da malha
    ui.meshSmooth.disabled = !this.meshes.length;
    const sm = this.meshes.find((m) => m.userData.meshSmooth !== undefined);
    if (sm) {
      ui.meshSmooth.value = sm.userData.meshSmooth;
      ui.meshSmoothVal.textContent = Math.round(sm.userData.meshSmooth * 100) + '%';
    } else {
      ui.meshSmooth.value = 0.5;
      ui.meshSmoothVal.textContent = 'Original';
    }

    // Rugosidade / Metalicidade
    ui.rough.disabled = ui.metal.disabled = !pbrMat;
    if (pbrMat) {
      this._setSlider(ui.rough, ui.roughVal, pbrMat.roughness);
      this._setSlider(ui.metal, ui.metalVal, pbrMat.metalness);
    }

    // Emissividade
    ui.emisColor.disabled = ui.emisInt.disabled = !emisMat;
    if (emisMat) {
      const on = emisMat.emissive.getHex() !== 0;
      ui.emisColor.value = on ? '#' + emisMat.emissive.getHexString() : '#ffffff';
      this._setSlider(ui.emisInt, ui.emisIntVal, on ? (emisMat.emissiveIntensity ?? 1) : 0);
    }

    // Transparência: destaca o modo atual (nenhum, se os materiais do objeto divergem)
    const modes = new Set(this.materials.map(getAlphaMode));
    const current = modes.size === 1 ? [...modes][0] : null;
    ui.alphaModes.querySelectorAll('[data-alpha-mode]').forEach((b) => {
      b.disabled = !this.materials.length;
      b.classList.toggle('active', b.dataset.alphaMode === current);
    });

    ui.reset.disabled = !this.materials.length && !this.meshes.length;
  }

  /** Define o modo de transparência (opaque | cutout | blend | additive) em todos os materiais do objeto. */
  setAlphaMode(mode) {
    this._apply(() => true, (m) => setAlphaMode(m, mode));
    this.onTransparencyChange?.();
    this.refresh();
  }

  /** Importa uma imagem como textura de cor em todos os materiais do objeto. */
  async importTexture(file) {
    const targets = this.materials.filter(hasMap);
    if (!file || !targets.length) return;

    const url = URL.createObjectURL(file);
    let img;
    try {
      img = await loadImage(url);
    } catch (err) {
      console.error(err);
      this.ui.texName.textContent = 'Falha ao ler a imagem.';
      return;
    } finally {
      URL.revokeObjectURL(url);
    }

    // Texturas com transparência (PNG/WebP): sem isso as áreas transparentes saem opacas/pretas.
    const alpha = analyzeAlpha(img);
    const repeat = parseFloat(this.ui.texRepeat.value) || 1;
    const byFlip = new Map(); // uma textura por orientação (glTF usa flipY = false)
    const makeTexture = (flipY) => {
      if (!byFlip.has(flipY)) {
        const t = new THREE.Texture(img);
        t.flipY = flipY;
        t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = this.maxAnisotropy;
        t.repeat.set(repeat, repeat);
        t.needsUpdate = true;
        this._imported.add(t);
        byFlip.set(flipY, t);
      }
      return byFlip.get(flipY);
    };

    for (const m of targets) {
      this._snapshot(m);
      if (m.map && this._imported.has(m.map)) m.map.dispose(); // troca de textura importada
      m.map = makeTexture(this._flipYFor(m));
      m.userData.texName = file.name;
      // Cor branca para a textura aparecer sem tingimento (a cor original é restaurada ao remover)
      if (m.color && !this._texState.has(m)) {
        this._texState.set(m, { color: m.color.clone() });
        m.color.set(0xffffff);
      }
      if (alpha && alpha.hasAlpha) applyAlphaMode(m, alpha); // recorte ou blending, conforme a imagem
      else this._restoreAlpha(m);
      m.needsUpdate = true; // o shader muda quando ganha um mapa
    }
    this.onTransparencyChange?.();
    this.refresh();
  }

  /** Remove as texturas importadas (volta à textura original, se houver). */
  removeTexture() {
    for (const m of this.materials) {
      if (!m.map || !this._imported.has(m.map)) continue;
      const o = this._originals.get(m);
      m.map.dispose();
      m.map = o?.map ?? null;
      delete m.userData.texName;
      const st = this._texState.get(m);
      if (st && m.color && m.color.getHex() === 0xffffff) m.color.copy(st.color); // só se não recolorido
      this._texState.delete(m);
      this._restoreAlpha(m);
      m.needsUpdate = true;
    }
    this.onTransparencyChange?.();
    this.refresh();
  }

  /** Restaura material, textura e malha originais do objeto. */
  reset() {
    this._flushSmooth();

    for (const m of this.materials) {
      const o = this._originals.get(m);
      if (!o) continue;
      if ('map' in m && o.map !== undefined) {
        if (m.map && this._imported.has(m.map)) m.map.dispose();
        m.map = o.map;
      }
      delete m.userData.texName;
      this._texState.delete(m);
      if (o.color && m.color)        m.color.copy(o.color);
      if (o.roughness !== undefined) m.roughness = o.roughness;
      if (o.metalness !== undefined) m.metalness = o.metalness;
      if (o.emissive && m.emissive)  m.emissive.copy(o.emissive);
      if (o.emissiveIntensity !== undefined) m.emissiveIntensity = o.emissiveIntensity;
      if (o.flatShading !== undefined) m.flatShading = o.flatShading;
      this._restoreAlpha(m);
      m.needsUpdate = true;
    }
    this.onTransparencyChange?.();

    for (const mesh of this.meshes) {
      const original = mesh.userData.originalGeometry;
      if (original) {
        if (mesh.geometry !== original) mesh.geometry.dispose();
        mesh.geometry = original;
      }
      delete mesh.userData.originalGeometry;
      delete mesh.userData.meshSmooth;
      this._crease.delete(mesh);
    }
    this.refresh();
  }

  /* ---------- Interno ---------- */
  _collect(root) {
    const materials = new Set();
    const meshes = [];
    if (root) {
      root.traverse((c) => {
        if (!c.isMesh || c.userData.isOutline) return; // ignora o contorno de seleção
        meshes.push(c);
        (Array.isArray(c.material) ? c.material : [c.material]).forEach((m) => { if (m) materials.add(m); });
      });
    }
    return { materials: [...materials], meshes };
  }

  _snapshot(m) {
    if (this._originals.has(m)) return;
    this._originals.set(m, {
      color:     m.color?.clone(),
      map:       'map' in m ? m.map : undefined,
      roughness: m.roughness,
      metalness: m.metalness,
      emissive:  m.emissive?.clone(),
      emissiveIntensity: m.emissiveIntensity,
      flatShading: m.flatShading,
      transparent: m.transparent,
      alphaTest: m.alphaTest,
      depthWrite: m.depthWrite,
      blending: m.blending
    });
  }

  /** Volta transparência/recorte ao estado que o material tinha antes da textura importada. */
  _restoreAlpha(m) {
    const o = this._originals.get(m);
    if (!o || o.transparent === undefined) return;
    m.transparent = o.transparent;
    m.alphaTest = o.alphaTest;
    m.depthWrite = o.depthWrite;
    if (o.blending !== undefined) m.blending = o.blending;
    delete m.userData.alphaMode;
    m.needsUpdate = true;
  }

  _apply(filter, fn) {
    for (const m of this.materials) {
      if (!filter(m)) continue;
      this._snapshot(m);
      fn(m);
    }
  }

  _flipYFor(m) {
    const o = this._originals.get(m);
    if (o?.map) return o.map.flipY;                     // acompanha a textura original
    return !(this.target && this.target.userData.isImported); // glTF: false · primitivas: true
  }

  _setSlider(input, label, value) {
    input.value = value;
    label.textContent = Number(value).toFixed(2);
  }

  _setColor(hex) {
    this._apply(hasColor, (m) => m.color.set(hex));
    this.ui.color.value = hex;
    this.ui.colorHex.textContent = hex;
  }

  /* Suavidade da malha: agenda no próximo frame (só o último valor é calculado) */
  _scheduleSmooth(s) {
    this._pendingSmooth = s;
    if (this._smoothRaf) return;
    this._smoothRaf = requestAnimationFrame(() => {
      this._smoothRaf = 0;
      this._applyMeshSmooth(this._pendingSmooth);
    });
  }

  _flushSmooth() {
    if (!this._smoothRaf) return;
    cancelAnimationFrame(this._smoothRaf);
    this._smoothRaf = 0;
    this._applyMeshSmooth(this._pendingSmooth);
  }

  _applyMeshSmooth(s) {
    const angle = s * Math.PI; // 0% = faces planas · 100% = totalmente suave
    for (const mesh of this.meshes) {
      if (mesh.userData.isCloth) continue; // a geometria do pano é da simulação
      let d = this._crease.get(mesh);
      if (!d) {
        const g = mesh.geometry;
        const corners = g?.index ? g.index.count : g?.attributes?.position?.count;
        if (!corners || corners < 3) continue;
        if (corners > MAX_CORNERS) {
          console.warn(`Malha "${mesh.name || 'sem nome'}" muito pesada para suavizar (${corners} vértices).`);
          continue;
        }
        d = buildCreaseData(g);
        this._crease.set(mesh, d);
        mesh.userData.originalGeometry = g;
        mesh.geometry = d.out;
      }
      updateCreaseNormals(d, angle);
      mesh.userData.meshSmooth = s;

      // flatShading ignoraria as normais calculadas
      (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => {
        if (m && m.flatShading) { this._snapshot(m); m.flatShading = false; m.needsUpdate = true; }
      });
    }
  }

  _buildSwatches() {
    for (const hex of SWATCHES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch';
      b.style.background = hex;
      b.title = hex;
      b.addEventListener('click', () => this._setColor(hex));
      this.ui.swatches.appendChild(b);
    }
  }

  _bind() {
    const { ui } = this;

    // Cor
    ui.color.addEventListener('input', (e) => this._setColor(e.target.value));

    // Textura
    ui.texBtn.addEventListener('click', () => ui.texInput.click());
    ui.texInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (file) this.importTexture(file);
    });
    ui.texRemove.addEventListener('click', () => this.removeTexture());
    ui.texRepeat.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      for (const m of this.materials) {
        if (m.map && this._imported.has(m.map)) m.map.repeat.set(v, v);
      }
      ui.texRepeatVal.textContent = v.toFixed(2);
    });

    // Suavidade da malha
    ui.meshSmooth.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      ui.meshSmoothVal.textContent = Math.round(v * 100) + '%';
      this._scheduleSmooth(v);
    });

    // Rugosidade / Metalicidade
    ui.rough.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      this._apply(isPBR, (m) => { m.roughness = v; });
      ui.roughVal.textContent = v.toFixed(2);
    });
    ui.metal.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      this._apply(isPBR, (m) => { m.metalness = v; });
      ui.metalVal.textContent = v.toFixed(2);
    });

    // Emissividade
    ui.emisColor.addEventListener('input', (e) => {
      const hex = e.target.value;
      this._apply(hasEmissive, (m) => m.emissive.set(hex));
      // Se a emissão estava desligada, liga em 1.0 para a mudança de cor ser visível
      if (parseFloat(ui.emisInt.value) === 0) {
        this._apply(hasEmissive, (m) => { m.emissiveIntensity = 1; });
        this._setSlider(ui.emisInt, ui.emisIntVal, 1);
      }
    });
    ui.emisInt.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      this._apply(hasEmissive, (m) => {
        // Material sem emissão (preto): usa a cor escolhida no seletor
        if (v > 0 && m.emissive.getHex() === 0) m.emissive.set(ui.emisColor.value);
        m.emissiveIntensity = v;
      });
      ui.emisIntVal.textContent = v.toFixed(2);
    });

    // Transparência
    ui.alphaModes.querySelectorAll('[data-alpha-mode]').forEach((b) => {
      b.addEventListener('click', () => this.setAlphaMode(b.dataset.alphaMode));
    });

    ui.reset.addEventListener('click', () => this.reset());
  }
}
