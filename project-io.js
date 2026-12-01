// project-io.js — Importar / Exportar o projeto inteiro em um único arquivo .nex.
//
// O que entra no arquivo:
//   • modelos importados (ZIP/GLTF) e primitivas, com materiais, texturas, ossos e pose  (GLB embutido)
//   • personagens TCU: configuração, pose FK, IK (miras e torção), posição e visibilidade
//   • luzes editáveis (com God Rays)
//   • simulações: gosma (configuração, corpo e membros), bandeiras e as configurações do gelo
//   • câmera, fundo, grid, gizmo, ossos, desempenho e pós-processamento (bloom / tone mapping)
//
// Como funciona: cada tipo de objeto tem um "serializador" (objeto -> JSON) e um "restaurador"
// (JSON -> objeto). Tudo o que é salvo passa pelas mesmas portas que a interface usa (criar personagem,
// ajustar slider, clicar em botão), então o projeto importado se comporta igual ao criado à mão.
// Se um item falhar, os outros continuam: o resultado traz uma lista de avisos.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createEditorLight } from './lights.js';
import { LIMBS } from './rig.js';
import { encodeNex, decodeNex } from './nexfile.js';

const PROJECT_FORMAT = 'nexus-animation-project';
const PROJECT_VERSION = 1;
const MAT_TAG = '__nx'; // nome temporário nos materiais: liga cada material do GLB à sua descrição
const SLIME_MEMBERS = ['head', 'armL', 'armR', 'legL', 'legR'];

const $ = (id) => document.getElementById(id);
const esc = (s) => (window.CSS?.escape ? CSS.escape(String(s)) : String(s).replace(/["\\]/g, '\\$&'));

/* ================================================================== */
/* Utilidades                                                          */
/* ================================================================== */
function bytesToB64(bytes) {
  let out = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) out += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  return btoa(out);
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const primitiveUserData = (data) => Object.fromEntries(
  Object.entries(data || {}).filter(([, v]) => v === null || ['string', 'number', 'boolean'].includes(typeof v))
);

const readTransform = (o) => ({ p: o.position.toArray(), q: o.quaternion.toArray(), s: o.scale.toArray() });

function writeTransform(o, t, { scale = true } = {}) {
  if (!t) return;
  if (Array.isArray(t.p)) o.position.fromArray(t.p);
  if (Array.isArray(t.q)) o.quaternion.fromArray(t.q);
  if (scale && Array.isArray(t.s)) o.scale.fromArray(t.s);
  o.updateMatrixWorld(true);
}

function fire(el, type) { el.dispatchEvent(new Event(type, { bubbles: true })); }

// Lê todos os controles de um painel marcados com data-<key>="nome".
function readPanel(panel, key) {
  const attr = `data-${key}`;
  const values = {};
  panel.querySelectorAll(`[${attr}]`).forEach((el) => {
    if (!('value' in el)) return;
    const name = el.getAttribute(attr);
    values[name] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? parseFloat(el.value) : el.value;
  });
  return values;
}

// Escreve de volta pelos mesmos eventos que o usuário dispararia.
function writePanel(panel, key, values) {
  const attr = `data-${key}`;
  for (const [name, value] of Object.entries(values || {})) {
    const el = panel.querySelector(`[${attr}="${esc(name)}"]`);
    if (!el || !('value' in el)) continue;
    if (el.type === 'checkbox') el.checked = !!value; else el.value = value;
    fire(el, 'input');
    fire(el, 'change');
  }
}

const activeValue = (panel, attr) => panel.querySelector(`[${attr}].active`)?.getAttribute(attr) ?? null;
function clickValue(panel, attr, value) {
  if (value == null) return;
  panel.querySelector(`[${attr}="${esc(value)}"]`)?.click();
}

function applyLabel(ctx, obj, label, replace) {
  if (!label) return;
  const clash = !replace && ctx.objects.some((o) => o !== obj && o.userData.label === label);
  const finalLabel = clash ? ctx.uniqueLabel(label) : label;
  obj.userData.label = finalLabel;
  const nameEl = obj.userData.hierItem?.querySelector('.hier-name');
  if (nameEl) nameEl.textContent = finalLabel;
}

function applyVisible(ctx, obj, visible) {
  if (visible === false) ctx.setObjectVisible(obj, false);
}

/* ================================================================== */
/* Materiais: descrição extra (o GLB não guarda aditivo, depthWrite…)  */
/* ================================================================== */
function meshMaterials(root) {
  const list = [];
  root.traverse((n) => {
    if (!n.isMesh || n.userData?.isOutline) return;
    (Array.isArray(n.material) ? n.material : [n.material]).forEach((m) => { if (m && !list.includes(m)) list.push(m); });
  });
  return list;
}

function describeMaterial(m) {
  const d = { name: m.name || '' };
  if (m.color) d.color = m.color.getHex();
  if (m.emissive) d.emissive = m.emissive.getHex();
  for (const k of ['roughness', 'metalness', 'emissiveIntensity', 'opacity', 'alphaTest']) if (typeof m[k] === 'number') d[k] = m[k];
  for (const k of ['transparent', 'depthWrite', 'depthTest']) if (typeof m[k] === 'boolean') d[k] = m[k];
  d.blending = m.blending;
  d.side = m.side;
  if (m.map) {
    d.map = {
      repeat: m.map.repeat.toArray(), offset: m.map.offset.toArray(), rotation: m.map.rotation,
      wrapS: m.map.wrapS, wrapT: m.map.wrapT
    };
  }
  const ud = primitiveUserData(m.userData);
  if (Object.keys(ud).length) d.userData = ud;
  return d;
}

function applyMaterialDescription(m, d) {
  if (!d) return;
  if (m.color && d.color != null) m.color.setHex(d.color);
  if (m.emissive && d.emissive != null) m.emissive.setHex(d.emissive);
  for (const k of ['roughness', 'metalness', 'emissiveIntensity', 'opacity', 'alphaTest']) if (typeof d[k] === 'number' && k in m) m[k] = d[k];
  for (const k of ['transparent', 'depthWrite', 'depthTest']) if (typeof d[k] === 'boolean') m[k] = d[k];
  if (typeof d.blending === 'number') m.blending = d.blending;
  if (typeof d.side === 'number') m.side = d.side;
  if (m.map && d.map) {
    m.map.repeat.fromArray(d.map.repeat);
    m.map.offset.fromArray(d.map.offset);
    m.map.rotation = d.map.rotation;
    m.map.wrapS = d.map.wrapS;
    m.map.wrapT = d.map.wrapT;
    m.map.needsUpdate = true;
  }
  if (d.userData) m.userData = { ...m.userData, ...d.userData };
  m.name = d.name || '';
  m.needsUpdate = true;
}

/* ================================================================== */
/* Modelos e primitivas (GLB embutido + descrição dos materiais)       */
/* ================================================================== */
async function serializeModel(ctx, obj) {
  ctx.perf?.restoreObject(obj); // exporta a geometria completa, não a versão simplificada do LOD

  // O exportador do three serializa o userData em JSON: tira contornos e dados pesados durante a exportação.
  const outlines = (obj.userData.outlines || []).map((ol) => [ol.parent, ol]);
  outlines.forEach(([parent, ol]) => parent?.remove(ol));
  const savedUserData = [];
  obj.traverse((n) => { savedUserData.push([n, n.userData]); n.userData = primitiveUserData(n.userData); });

  const mats = meshMaterials(obj);
  const originalNames = mats.map((m) => m.name);
  const descriptions = {};
  mats.forEach((m, i) => { descriptions[i] = describeMaterial(m); m.name = MAT_TAG + i; });

  let glb;
  try {
    const buffer = await new GLTFExporter().parseAsync(obj, { binary: true, onlyVisible: false });
    glb = bytesToB64(new Uint8Array(buffer));
  } finally {
    mats.forEach((m, i) => { m.name = originalNames[i]; });
    savedUserData.forEach(([n, data]) => { n.userData = data; });
    outlines.forEach(([parent, ol]) => parent?.add(ol));
  }

  return {
    type: 'model',
    label: obj.userData.label || 'Objeto',
    isImported: !!obj.userData.isImported,
    visible: obj.visible,
    transform: readTransform(obj),
    glb,
    materials: descriptions
  };
}

async function restoreModel(ctx, e, replace) {
  const buffer = b64ToBytes(e.glb).buffer;
  const gltf = await new Promise((resolve, reject) => new GLTFLoader().parse(buffer, '', resolve, reject));

  // O GLB tem uma cena auxiliar; o objeto salvo é o único filho dela.
  const scene = gltf.scene;
  let root;
  if (scene.children.length === 1) {
    root = scene.children[0];
    scene.remove(root);
  } else {
    root = new THREE.Group();
    [...scene.children].forEach((c) => root.add(c));
  }

  root.traverse((n) => {
    if (!n.isMesh) return;
    (Array.isArray(n.material) ? n.material : [n.material]).forEach((m) => {
      const match = m && typeof m.name === 'string' && m.name.startsWith(MAT_TAG) ? m.name.slice(MAT_TAG.length) : null;
      if (match !== null && e.materials?.[match]) applyMaterialDescription(m, e.materials[match]);
      else if (match !== null) m.name = '';
    });
  });

  root.userData.label = e.label || 'Objeto';
  root.userData.isImported = !!e.isImported;
  writeTransform(root, e.transform);
  ctx.registerObject(root);
  if (e.isImported) ctx.attachBoneHelper(root);
  applyLabel(ctx, root, e.label, replace);
  applyVisible(ctx, root, e.visible);
  return root;
}

/* ================================================================== */
/* Luzes                                                               */
/* ================================================================== */
function serializeLight(obj) {
  const u = obj.userData, l = u.light;
  const d = { color: l.color.getHex(), intensity: l.intensity, visible: l.visible };
  if ('distance' in l) { d.distance = l.distance; d.decay = l.decay; }
  if (u.lightType === 'spot') { d.angle = l.angle; d.penumbra = l.penumbra; }
  if (l.groundColor) d.groundColor = l.groundColor.getHex();
  if (l.target?.position) d.target = l.target.position.toArray();
  return {
    type: 'light', lightType: u.lightType, label: u.label, visible: obj.visible,
    transform: readTransform(obj), light: d, godRays: u.godRays ? { ...u.godRays } : null
  };
}

function restoreLight(ctx, e, replace) {
  const root = createEditorLight(e.lightType);
  const l = root.userData.light, d = e.light || {};
  if (d.color != null) l.color.setHex(d.color);
  if (typeof d.intensity === 'number') l.intensity = d.intensity;
  if (typeof d.visible === 'boolean') l.visible = d.visible;
  if ('distance' in l && typeof d.distance === 'number') { l.distance = d.distance; l.decay = d.decay; }
  if (e.lightType === 'spot' && typeof d.angle === 'number') { l.angle = d.angle; l.penumbra = d.penumbra; }
  if (l.groundColor && d.groundColor != null) l.groundColor.setHex(d.groundColor);
  if (l.target?.position && Array.isArray(d.target)) l.target.position.fromArray(d.target);
  if (e.godRays && Object.keys(e.godRays).length) root.userData.godRays = { ...e.godRays };
  writeTransform(root, e.transform);
  root.userData.label = e.label || root.userData.label;
  ctx.addLightRoot(root);
  applyLabel(ctx, root, e.label, replace);
  applyVisible(ctx, root, e.visible);
  return root;
}

/* ================================================================== */
/* Personagens (TCU)                                                   */
/* ================================================================== */
function serializeCharacter(ctx, obj) {
  const ch = ctx.characters;
  ch.flush(obj); // garante que a configuração já virou peças
  const rig = ch.rig(obj);
  const ik = {};
  for (const limb of Object.keys(LIMBS)) {
    if (!rig.isIk(limb)) continue;
    const t = rig.target(limb);
    ik[limb] = { p: t.position.toArray(), q: t.quaternion.toArray(), twist: rig.ik[limb].twist };
  }
  return {
    type: 'character', kind: ch.kind(obj), label: obj.userData.label, visible: obj.visible,
    cfg: ch.params(obj), pose: rig.snapshot(), ik,
    transform: { p: obj.position.toArray(), q: obj.quaternion.toArray() }
  };
}

function restoreCharacter(ctx, e, replace) {
  const ch = ctx.characters;
  const root = ch.create(e.kind, e.cfg); // registra na cena/Hierarquia e liga os ossos
  const rig = ch.rig(root);
  rig.restore(e.pose);
  for (const [limb, st] of Object.entries(e.ik || {})) {
    if (!LIMBS[limb]) continue;
    ch.setIk(root, limb, true);
    const target = rig.target(limb);
    target.position.fromArray(st.p);
    target.quaternion.fromArray(st.q);
    target.updateMatrixWorld(true);
    rig.setTwist(limb, st.twist);
  }
  writeTransform(root, e.transform, { scale: false }); // a escala vem da configuração
  applyLabel(ctx, root, e.label, replace);
  applyVisible(ctx, root, e.visible);
  return root;
}

/* ================================================================== */
/* Simulação: gosma                                                    */
/* ================================================================== */
function serializeSlime(ctx) {
  const body = ctx.objects.find((o) => o.userData.isSlimeBody);
  if (!body) return null;
  const panel = ctx.panels.slime;
  const members = {};
  for (const m of SLIME_MEMBERS) {
    try { members[m] = { ...ctx.slime.getMember(m) }; } catch { /* membro indisponível */ }
  }
  return {
    label: body.userData.label, visible: body.visible, transform: readTransform(body),
    cfg: readPanel(panel, 'sl'),
    format: activeValue(panel, 'data-sl-format'),
    mode: activeValue(panel, 'data-sl-mode'),
    members
  };
}

function restoreSlime(ctx, d, replace) {
  ctx.slime.ensure(); // cria o corpo da gosma (entra na Hierarquia)
  const body = ctx.objects.find((o) => o.userData.isSlimeBody);
  const panel = ctx.panels.slime;

  writePanel(panel, 'sl', d.cfg);                       // cor, velocidade, espalhação, corpo…
  clickValue(panel, 'data-sl-format', d.format);
  clickValue(panel, 'data-sl-mode', d.mode);
  for (const [member, values] of Object.entries(d.members || {})) {
    for (const [key, value] of Object.entries(values || {})) ctx.slime.setMember(member, key, value);
  }
  panel.querySelector('[data-sl-member="head"]')?.click(); // recarrega os sliders do membro ativo

  if (body) {
    writeTransform(body, d.transform);
    applyLabel(ctx, body, d.label, replace);
    applyVisible(ctx, body, d.visible);
  }
}

/* ================================================================== */
/* Simulação: bandeiras (pelo painel, que é a porta oficial de criação) */
/* ================================================================== */
function serializeFlag(ctx, obj, warnings) {
  const panel = ctx.panels.flag;
  ctx.select(obj); // o painel passa a mostrar os valores desta bandeira
  const params = {
    values: readPanel(panel, 'fl'),
    fabric: activeValue(panel, 'data-fl-fabric'),
    pattern: activeValue(panel, 'data-fl-pattern'),
    pin: activeValue(panel, 'data-fl-pin')
  };
  const imageName = panel.querySelector('#fl-image-name')?.textContent?.trim();
  if (imageName && imageName !== 'Nenhuma imagem.') warnings.push(`${obj.userData.label}: a estampa com imagem não é salva (a cor/padrão sim).`);
  return { type: 'flag', label: obj.userData.label, visible: obj.visible, transform: readTransform(obj), params };
}

function restoreFlag(ctx, e, replace) {
  const panel = ctx.panels.flag;
  ctx.deselect(); // painel em modo "nova bandeira"
  const p = e.params || {};
  writePanel(panel, 'fl', p.values);
  clickValue(panel, 'data-fl-fabric', p.fabric);
  clickValue(panel, 'data-fl-pattern', p.pattern);
  clickValue(panel, 'data-fl-pin', p.pin);

  const before = new Set(ctx.objects);
  panel.querySelector('#fl-create')?.click();
  const root = ctx.objects.find((o) => !before.has(o) && o.userData.isFlag);
  if (!root) throw new Error('o painel não criou a bandeira');
  writeTransform(root, e.transform);
  applyLabel(ctx, root, e.label, replace);
  applyVisible(ctx, root, e.visible);
  ctx.deselect();
  return root;
}

/* ================================================================== */
/* Simulação: gelo (configurações do pincel)                           */
/* ================================================================== */
function serializeIce(ctx) {
  const panel = ctx.panels.ice;
  const cfg = readPanel(panel, 'ic');
  const type = activeValue(panel, 'data-ic-type');
  // Só guarda se o usuário mexeu em algo: assim abrir um projeto sem gelo não liga o gelo à toa.
  let changed = type !== 'crystal';
  panel.querySelectorAll('[data-ic]').forEach((el) => {
    if (!('value' in el)) return;
    if (el.type === 'checkbox') { if (el.checked !== el.defaultChecked) changed = true; }
    else if (el.type === 'range') { if (parseFloat(el.value) !== parseFloat(el.defaultValue)) changed = true; }
    else if (String(el.value).toLowerCase() !== String(el.defaultValue).toLowerCase()) changed = true;
  });
  return changed ? { cfg, type } : null;
}

function restoreIce(ctx, d) {
  ctx.ice.ensure();
  writePanel(ctx.panels.ice, 'ic', d.cfg);
  clickValue(ctx.panels.ice, 'data-ic-type', d.type);
}

/* ================================================================== */
/* Configurações da cena (lidas e escritas pela própria interface)     */
/* ================================================================== */
const SETTING_CHECKS = ['toggle-grid', 'toggle-axis', 'toggle-bones', 'toggle-culling', 'toggle-lod'];
const SETTING_RANGES = ['gizmo-size', 'axis-size', 'bone-size', 'lod-scale', 'min-pixels'];
const RENDER_BUTTONS = [
  ['data-bloom-strength', 'bloomStrength'], ['data-bloom-radius', 'bloomRadius'], ['data-bloom-threshold', 'bloomThreshold'],
  ['data-bloom-res', 'bloomRes'], ['data-tm', 'toneMapping'], ['data-exposure', 'exposure']
];

function captureSettings() {
  const s = { checks: {}, ranges: {}, render: {} };
  SETTING_CHECKS.forEach((id) => { const el = $(id); if (el) s.checks[id] = el.checked; });
  SETTING_RANGES.forEach((id) => { const el = $(id); if (el) s.ranges[id] = parseFloat(el.value); });
  s.background = document.querySelector('.bg-btn.active')?.dataset.bg || null;
  s.render.bloom = $('toggle-bloom')?.classList.contains('active') || false;
  RENDER_BUTTONS.forEach(([attr, name]) => { s.render[name] = activeValue(document, attr); });
  return s;
}

function restoreSettings(s) {
  if (!s) return;
  for (const [id, v] of Object.entries(s.checks || {})) {
    const el = $(id);
    if (el && el.checked !== !!v) { el.checked = !!v; fire(el, 'change'); }
  }
  for (const [id, v] of Object.entries(s.ranges || {})) {
    const el = $(id);
    if (el && Number.isFinite(v)) { el.value = v; fire(el, 'input'); }
  }
  if (s.background) document.querySelector(`.bg-btn[data-bg="${esc(s.background)}"]`)?.click();
  const r = s.render || {};
  const bloomBtn = $('toggle-bloom');
  if (bloomBtn && !bloomBtn.disabled && bloomBtn.classList.contains('active') !== !!r.bloom) bloomBtn.click();
  RENDER_BUTTONS.forEach(([attr, name]) => clickValue(document, attr, r[name]));
}

/* ================================================================== */
/* Montar e aplicar o projeto                                          */
/* ================================================================== */
export async function buildProject(ctx, onProgress = () => {}) {
  const warnings = [];
  const counts = { models: 0, lights: 0, characters: 0, flags: 0, slime: 0, ice: 0 };
  const previous = ctx.getSelected();
  const entries = [];
  const list = [...ctx.objects];

  try {
    for (let i = 0; i < list.length; i++) {
      const obj = list[i];
      const u = obj.userData;
      const name = u.label || 'Objeto';
      onProgress(`Salvando ${i + 1}/${list.length}: ${name}…`);
      try {
        if (u.isSlimeBody) continue; // a gosma é salva à parte
        if (u.isEditorLight) { entries.push(serializeLight(obj)); counts.lights++; }
        else if (u.isCharacter && ctx.characters.has(obj)) { entries.push(serializeCharacter(ctx, obj)); counts.characters++; }
        else if (u.isFlag) { entries.push(serializeFlag(ctx, obj, warnings)); counts.flags++; }
        else {
          if (u.hasCloth) warnings.push(`${name}: o pano em malha ainda não é salvo (a malha entra como está agora).`);
          entries.push(await serializeModel(ctx, obj));
          counts.models++;
        }
      } catch (err) {
        console.error('Falha ao salvar', name, err);
        warnings.push(`${name}: não foi possível salvar (${err.message || err}).`);
      }
    }

    let slime = null;
    try { slime = serializeSlime(ctx); if (slime) counts.slime = 1; }
    catch (err) { console.error(err); warnings.push(`Gosma: não foi possível salvar (${err.message || err}).`); }

    let ice = null;
    try { ice = serializeIce(ctx); if (ice) counts.ice = 1; }
    catch (err) { console.error(err); warnings.push(`Gelo: não foi possível salvar (${err.message || err}).`); }

    let hasPaintedIce = false;
    ctx.scene.traverse((n) => { if (n.userData?.isIce) hasPaintedIce = true; });
    if (hasPaintedIce) warnings.push('Gelo: as configurações do pincel são salvas, mas o gelo já pintado ainda não.');

    const data = {
      format: PROJECT_FORMAT,
      version: PROJECT_VERSION,
      savedAt: new Date().toISOString(),
      settings: captureSettings(),
      camera: { position: ctx.camera.position.toArray(), target: ctx.controls.target.toArray() },
      counters: { spawnIndex: ctx.getSpawnIndex(), typeCount: { ...ctx.typeCount } },
      objects: entries,
      slime,
      ice
    };
    return { data, counts, warnings };
  } finally {
    if (previous && ctx.objects.includes(previous)) ctx.select(previous); else ctx.deselect();
  }
}

export async function applyProject(ctx, data, { replace = true } = {}, onProgress = () => {}) {
  if (!data || data.format !== PROJECT_FORMAT) throw new Error('Este .nex não é um projeto do app de animação.');
  if (data.version > PROJECT_VERSION) throw new Error('Este projeto foi salvo por uma versão mais nova do app.');

  const warnings = [];
  const counts = { models: 0, lights: 0, characters: 0, flags: 0, slime: 0, ice: 0 };

  if (replace) ctx.clearScene();

  const entries = data.objects || [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    onProgress(`Carregando ${i + 1}/${entries.length}: ${e.label || e.type}…`);
    try {
      switch (e.type) {
        case 'model': await restoreModel(ctx, e, replace); counts.models++; break;
        case 'light': restoreLight(ctx, e, replace); counts.lights++; break;
        case 'character': restoreCharacter(ctx, e, replace); counts.characters++; break;
        case 'flag': restoreFlag(ctx, e, replace); counts.flags++; break;
        default: warnings.push(`Item desconhecido ignorado: ${e.type}`);
      }
    } catch (err) {
      console.error('Falha ao carregar', e.label, err);
      warnings.push(`${e.label || e.type}: não foi possível carregar (${err.message || err}).`);
    }
  }

  if (data.slime) {
    try {
      if (!replace && ctx.objects.some((o) => o.userData.isSlimeBody)) warnings.push('Gosma: já existe uma na cena (a gosma é única); a do arquivo foi ignorada.');
      else { restoreSlime(ctx, data.slime, replace); counts.slime = 1; }
    } catch (err) { console.error(err); warnings.push(`Gosma: não foi possível carregar (${err.message || err}).`); }
  }

  if (data.ice && replace) {
    try { restoreIce(ctx, data.ice); counts.ice = 1; }
    catch (err) { console.error(err); warnings.push(`Gelo: não foi possível carregar (${err.message || err}).`); }
  }

  if (replace) {
    try { restoreSettings(data.settings); } catch (err) { console.error(err); warnings.push('Algumas configurações não puderam ser aplicadas.'); }
    if (data.camera) {
      ctx.camera.position.fromArray(data.camera.position);
      ctx.controls.target.fromArray(data.camera.target);
      ctx.controls.update();
    }
    // Contadores de nome e de nascimento: novos objetos continuam de onde o projeto parou.
    Object.keys(ctx.typeCount).forEach((k) => delete ctx.typeCount[k]);
    Object.assign(ctx.typeCount, data.counters?.typeCount || {});
    ctx.setSpawnIndex(data.counters?.spawnIndex || 0);
  }

  ctx.deselect();
  return { counts, warnings };
}

/* ================================================================== */
/* Interface (Configurações → Projeto)                                 */
/* ================================================================== */
function describeCounts(c) {
  const parts = [];
  const add = (n, one, many) => { if (n) parts.push(`${n} ${n === 1 ? one : many}`); };
  add(c.models, 'modelo/objeto', 'modelos/objetos');
  add(c.characters, 'personagem', 'personagens');
  add(c.lights, 'luz', 'luzes');
  add(c.flags, 'bandeira', 'bandeiras');
  if (c.slime) parts.push('gosma');
  if (c.ice) parts.push('config. do gelo');
  return parts.length ? parts.join(', ') : 'cena vazia';
}

function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1024 / 1024).toFixed(1) + ' MB';
}

function stamp() {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function download(bytes, filename) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function initProjectIO(ctx) {
  const exportBtn = $('export-nex-btn');
  const importBtn = $('import-nex-btn');
  const input = $('nex-input');
  const replaceChk = $('nex-replace');
  const status = $('nex-status');
  if (!exportBtn || !importBtn || !input || !status) { console.warn('project-io: controles do projeto não encontrados no HTML.'); return; }

  let busy = false;
  const setBusy = (v) => { busy = v; exportBtn.disabled = v; importBtn.disabled = v; };
  const setStatus = (text, kind = '') => { status.textContent = text; status.className = 'setting-note' + (kind ? ' nex-' + kind : ''); };
  const withWarnings = (text, warnings) => (warnings.length ? `${text}\n⚠ ${warnings.join('\n⚠ ')}` : text);

  exportBtn.addEventListener('click', async () => {
    if (busy) return;
    setBusy(true);
    try {
      setStatus('Preparando exportação…');
      const { data, counts, warnings } = await buildProject(ctx, (t) => setStatus(t));
      setStatus('Compactando…');
      const bytes = await encodeNex(data);
      download(bytes, `projeto-${stamp()}.nex`);
      setStatus(withWarnings(`Exportado (${formatSize(bytes.length)}): ${describeCounts(counts)}.`, warnings), warnings.length ? 'warn' : 'ok');
    } catch (err) {
      console.error(err);
      setStatus('Falha ao exportar: ' + (err.message || err), 'error');
    } finally {
      setBusy(false);
    }
  });

  importBtn.addEventListener('click', () => { if (!busy) input.click(); });

  input.addEventListener('change', async () => {
    const file = input.files[0];
    input.value = '';
    if (!file || busy) return;
    const replace = replaceChk ? replaceChk.checked : true;
    if (replace && ctx.objects.length && !window.confirm('Importar vai substituir a cena atual. Continuar?')) return;
    setBusy(true);
    try {
      setStatus('Lendo arquivo…');
      const data = await decodeNex(await file.arrayBuffer());
      const { counts, warnings } = await applyProject(ctx, data, { replace }, (t) => setStatus(t));
      setStatus(withWarnings(`Importado: ${describeCounts(counts)}.`, warnings), warnings.length ? 'warn' : 'ok');
    } catch (err) {
      console.error(err);
      setStatus('Falha ao importar: ' + (err.message || err), 'error');
    } finally {
      setBusy(false);
    }
  });
}
