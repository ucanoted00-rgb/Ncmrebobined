// character-ui.js — painel flutuante do personagem selecionado.
//
// Três abas: Peças (configura cada parte), Rig (FK/IK por membro e rotação do osso escolhido) e Pose (poses prontas).
// Os controles são gerados a partir de um esquema, então o humanoide só precisa de outro esquema.
import { BONE_LABELS, LIMBS, POSES, HAND_MODES, FINGER_KEYS } from './rig.js';
import { FABRICS } from './cloth.js';

const num = (v, d = 2) => Number(v).toFixed(d);
const FMT = { m: (v) => num(v) + ' m', x: (v) => num(v) + '×', n: (v) => String(Math.round(v)), p: (v) => Math.round(v * 100) + '%', deg: (v) => Math.round(v) + '°' };

// Presets de pano: um botão por tecido do cloth.js (nome em português quando conhecido).
const FABRIC_NAMES = { cotton: 'Algodão', silk: 'Seda', leather: 'Couro', denim: 'Jeans', wool: 'Lã', canvas: 'Lona', rubber: 'Borracha', velvet: 'Veludo', nylon: 'Náilon', linen: 'Linho', satin: 'Cetim' };
const FABRIC_OPTIONS = Object.keys(FABRICS).map((k) => [k, FABRICS[k].label || FABRIC_NAMES[k] || k[0].toUpperCase() + k.slice(1)]);

// Esquema do TCU: parte -> controles. `when(cfg)` esconde controles que não se aplicam.
export const TCU_SCHEMA = {
  Cabeça: [
    { key: 'headType', type: 'choice', label: 'Tipo', options: [['camera', 'Câmera'], ['tv', 'TV'], ['speaker', 'Caixa de som']] },
    { key: 'headColor', type: 'color', label: 'Cor' },
    { key: 'headW', type: 'range', label: 'Largura', min: 0.8, max: 3.2, step: 0.05, fmt: 'm' },
    { key: 'headH', type: 'range', label: 'Altura', min: 0.7, max: 2.2, step: 0.05, fmt: 'm' },
    { key: 'lenses', type: 'range', label: 'Lentes frontais', min: 1, max: 2, step: 1, fmt: 'n', when: (c) => c.headType === 'camera' },
    { key: 'antennas', type: 'range', label: 'Antenas', min: 0, max: 4, step: 1, fmt: 'n', when: (c) => c.headType === 'camera' },
    { key: 'antennaStyle', type: 'choice', label: 'Estilo da antena', options: [['spike', 'Espeto'], ['blade', 'Lâmina']], when: (c) => c.headType === 'camera' && c.antennas > 0 },
    { key: 'topLight', type: 'check', label: 'Luz no topo', when: (c) => c.headType === 'camera' },
    { key: 'ears', type: 'check', label: 'Câmeras de cinema laterais', when: (c) => c.headType === 'camera' },
    { key: 'headCrown', type: 'check', label: 'Coroa de armadura', when: (c) => c.headType === 'tv' },
    { key: 'headTurbines', type: 'check', label: 'Turbinas atrás da TV', when: (c) => c.headType === 'tv' },
    { key: 'sideTvs', type: 'check', label: 'TVs laterais escondidas', when: (c) => c.headType === 'tv' }
  ],
  Torso: [
    { key: 'torsoColor', type: 'color', label: 'Cor' },
    { key: 'torsoW', type: 'range', label: 'Largura', min: 1.4, max: 5.2, step: 0.05, fmt: 'm' },
    { key: 'torsoH', type: 'range', label: 'Altura', min: 1.4, max: 4.4, step: 0.05, fmt: 'm' },
    { key: 'torsoD', type: 'range', label: 'Profundidade', min: 0.8, max: 2.8, step: 0.05, fmt: 'm' },
    { key: 'waist', type: 'range', label: 'Cintura', min: 0.6, max: 1, step: 0.02, fmt: 'p' },
    { key: 'chestPlate', type: 'check', label: 'Placa do peito' },
    { key: 'bellyPlate', type: 'check', label: 'Placa da barriga' },
    { key: 'backPanels', type: 'check', label: 'Painéis nas costas' },
    { key: 'cores', type: 'range', label: 'Núcleos de luz', min: 0, max: 3, step: 1, fmt: 'n' },
    { key: 'coreSize', type: 'range', label: 'Tamanho dos núcleos', min: 0.4, max: 2.8, step: 0.05, fmt: 'x', when: (c) => c.cores > 0 },
    { key: 'bellyLights', type: 'check', label: 'Luzes da barriga' },
    { key: 'strips', type: 'range', label: 'Faixas de luz no peito', min: 0, max: 3, step: 1, fmt: 'n' },
    { key: 'belt', type: 'check', label: 'Cinto' },
    { key: 'beltTv', type: 'check', label: 'Mini TV no cinto', when: (c) => c.belt },
    { key: 'coreRing', type: 'check', label: 'Anel e garras no núcleo', when: (c) => c.cores > 0 }
  ],
  Roupas: [
    { key: 'coat', type: 'check', label: 'Casaco longo' },
    { key: 'coatColor', type: 'color', label: 'Cor do casaco', when: (c) => c.coat },
    { key: 'coatLen', type: 'range', label: 'Comprimento do casaco', min: 0.6, max: 3.6, step: 0.05, fmt: 'm', when: (c) => c.coat },
    { key: 'coatFlare', type: 'range', label: 'Abertura da barra', min: 0, max: 1, step: 0.05, fmt: 'p', when: (c) => c.coat },
    { key: 'coatTorso', type: 'check', label: 'Casaco no tronco', when: (c) => c.coat },
    { key: 'coatOpen', type: 'range', label: 'Abertura do casaco (peito)', min: 0, max: 1, step: 0.05, fmt: 'p', when: (c) => c.coat && c.coatTorso },
    { key: 'coatSleeves', type: 'check', label: 'Mangas do casaco', when: (c) => c.coat },
    { key: 'pantsReal', type: 'check', label: 'Calça de tecido (realista)' },
    { key: 'coatCloth', type: 'check', label: 'Pano no casaco (simulação)', when: (c) => c.coat },
    { key: 'clothFabric', type: 'choice', label: 'Tecido (preset de pano)', options: FABRIC_OPTIONS, when: (c) => c.coat && c.coatCloth },
    { key: 'clothSubdiv', type: 'range', label: 'Qualidade do pano', min: 0, max: 2, step: 1, fmt: 'n', when: (c) => c.coat && c.coatCloth },
    { key: 'clothWind', type: 'check', label: 'Vento no casaco', when: (c) => c.coat && c.coatCloth },
    { key: 'pantsOwn', type: 'check', label: 'Cor própria da calça' },
    { key: 'pantsColor', type: 'color', label: 'Cor da calça', when: (c) => c.pantsOwn },
    { key: 'pantsFlare', type: 'range', label: 'Boca da calça', min: 0, max: 1, step: 0.05, fmt: 'p' }
  ],
  Equipamentos: [
    { key: 'cameraJetpack', type: 'check', label: 'Propulsor duplo nas costas' },
    { key: 'armLaserPods', type: 'check', label: 'Pods de laser leves nos antebraços' },
    { key: 'armCannons', type: 'check', label: 'Canhões pesados duplos nos antebraços' },
    { key: 'shoulderCameras', type: 'check', label: 'Câmeras CCTV nos ombros' },
    { key: 'shoulderTv', type: 'check', label: 'TVs nos ombros' },
    { key: 'backpack', type: 'check', label: 'Mochila com propulsor' },
    { key: 'backClaws', type: 'range', label: 'Garras traseiras', min: 0, max: 2, step: 1, fmt: 'n', when: (c) => c.backpack },
    { key: 'handPlates', type: 'check', label: 'Placas no dorso das mãos' },
    { key: 'wristSword', type: 'check', label: 'Espada de energia (pulso D)' }
  ],
  Ombros: [
    { key: 'shoulderStyle', type: 'choice', label: 'Estilo', options: [['none', 'Nenhum'], ['pad', 'Ombreira'], ['cylinder', 'Cilindro'], ['both', 'Os dois']] },
    { key: 'shoulderSize', type: 'range', label: 'Tamanho', min: 0.6, max: 2.2, step: 0.05, fmt: 'x', when: (c) => c.shoulderStyle !== 'none' },
    { key: 'pauldronLayers', type: 'range', label: 'Camadas da ombreira', min: 2, max: 5, step: 1, fmt: 'n', when: (c) => c.shoulderStyle === 'pad' || c.shoulderStyle === 'both' }
  ],
  Braços: [
    { key: 'armColor', type: 'color', label: 'Cor' },
    { key: 'armLen', type: 'range', label: 'Comprimento', min: 1.6, max: 5.6, step: 0.05, fmt: 'm' },
    { key: 'armW', type: 'range', label: 'Largura', min: 0.6, max: 2.2, step: 0.05, fmt: 'm' },
    { key: 'armD', type: 'range', label: 'Profundidade', min: 0.6, max: 2, step: 0.05, fmt: 'm' },
    { key: 'armTiers', type: 'range', label: 'Camadas de placa', min: 1, max: 5, step: 1, fmt: 'n' },
    { key: 'cannons', type: 'check', label: 'Canhões laterais de ombro' },
    { key: 'claws', type: 'range', label: 'Garras (brilhantes)', min: 0, max: 4, step: 1, fmt: 'n' },
    { key: 'cracks', type: 'check', label: 'Rachaduras brilhantes' },
    { key: 'crackDensity', type: 'range', label: 'Densidade das rachaduras', min: 0.2, max: 1, step: 0.05, fmt: 'p', when: (c) => c.cracks },
    { key: 'crackSeed', type: 'range', label: 'Variação das rachaduras', min: 1, max: 40, step: 1, fmt: 'n', when: (c) => c.cracks }
  ],
  Pernas: [
    { key: 'legColor', type: 'color', label: 'Cor' },
    { key: 'legLen', type: 'range', label: 'Comprimento', min: 1.8, max: 5.6, step: 0.05, fmt: 'm' },
    { key: 'legW', type: 'range', label: 'Largura', min: 0.6, max: 2, step: 0.05, fmt: 'm' },
    { key: 'legD', type: 'range', label: 'Profundidade', min: 0.6, max: 2, step: 0.05, fmt: 'm' },
    { key: 'legTiers', type: 'range', label: 'Camadas da coxa', min: 1, max: 4, step: 1, fmt: 'n' },
    { key: 'kneePlates', type: 'check', label: 'Joelheiras' },
    { key: 'bootColor', type: 'color', label: 'Cor das botas' },
    { key: 'bootLights', type: 'check', label: 'Luzes nas botas' }
  ],
  Detalhes: [
    { key: 'detail', type: 'range', label: 'Quantidade de detalhes', min: 0, max: 1, step: 0.05, fmt: 'p' },
    { key: 'detailSeed', type: 'range', label: 'Variação (semente)', min: 1, max: 60, step: 1, fmt: 'n', when: (c) => c.detail > 0 }
  ],
  Brilho: [
    { key: 'glowColor', type: 'color', label: 'Cor do brilho' },
    { key: 'glowIntensity', type: 'range', label: 'Intensidade', min: 0.5, max: 6, step: 0.1, fmt: 'x' },
    { key: 'halo', type: 'check', label: 'Halo ao redor das luzes' },
    { key: 'screenColor', type: 'color', label: 'Cor da tela / luz' }
  ]
};

export const SCHEMAS = { tcu: TCU_SCHEMA };
const SWATCHES = ['#19e6ff', '#2a8bff', '#ff8a1a', '#ff3b3b', '#7dff5a', '#c24bff', '#ffffff'];

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

export function initCharacterPanel({ characters, root, selectBone, selectRoot, schemas = SCHEMAS }) {
  const body = root.querySelector('#char-body');
  const title = root.querySelector('#char-panel-title');
  const header = root.querySelector('#char-panel-header');
  const closeBtn = root.querySelector('#char-panel-close');
  let current = null;       // raiz do personagem em edição
  let dismissed = null;     // raiz cujo painel o usuário fechou
  let tab = 'parts';
  let part = 'Cabeça';
  let boneKey = 'spine';
  let boneRows = null;      // sliders do osso escolhido (para refreshPose)

  const kind = () => characters.kind(current);
  const schema = () => schemas[kind()] || {};

  function patch(p) {
    if (!current) return;
    characters.setMany(current, p);
  }

  /* ---------- construtores de controle ---------- */
  function range(c, cfg) {
    const wrap = el('div', 'mat-slider');
    const lab = el('label', '', c.label), out = el('span', 'mat-value');
    const input = document.createElement('input');
    Object.assign(input, { type: 'range', min: c.min, max: c.max, step: c.step, value: cfg[c.key] });
    const fmt = FMT[c.fmt] || ((v) => String(v));
    out.textContent = fmt(Number(input.value));
    input.addEventListener('input', () => {
      const v = parseFloat(input.value);
      out.textContent = fmt(v);
      patch({ [c.key]: v });
      if (sections.some((s) => s.when && s.key !== c.key)) rerenderIfConditional(c.key);
    });
    wrap.append(lab, out, input);
    return wrap;
  }
  function check(c, cfg) {
    const lab = el('label', 'sim-check');
    const input = document.createElement('input');
    input.type = 'checkbox'; input.checked = !!cfg[c.key];
    input.addEventListener('input', () => { patch({ [c.key]: input.checked }); rerenderIfConditional(c.key); });
    lab.append(el('span', '', c.label), input);
    return lab;
  }
  function color(c, cfg) {
    const wrap = el('div');
    wrap.append(el('div', 'fl-color-label', c.label));
    const row = el('div', 'mat-color-row'), hex = el('span', 'mat-value', cfg[c.key]);
    const input = document.createElement('input');
    input.type = 'color'; input.value = cfg[c.key];
    input.addEventListener('input', () => { hex.textContent = input.value; patch({ [c.key]: input.value }); });
    row.append(input, hex);
    wrap.append(row);
    if (c.key === 'glowColor') {
      const sw = el('div', 'swatches');
      SWATCHES.forEach((s) => {
        const b = el('button', 'swatch'); b.type = 'button'; b.style.background = s; b.title = s;
        b.addEventListener('click', () => { input.value = s; hex.textContent = s; patch({ [c.key]: s }); });
        sw.append(b);
      });
      wrap.append(sw);
    }
    return wrap;
  }
  function choice(c, cfg) {
    const wrap = el('div');
    wrap.append(el('div', 'fl-color-label', c.label));
    const group = el('div', 'param-group');
    c.options.forEach(([value, label]) => {
      const b = el('button', 'param-btn' + (cfg[c.key] === value ? ' active' : ''), label);
      b.type = 'button';
      b.addEventListener('click', () => { patch({ [c.key]: value }); render(); });
      group.append(b);
    });
    wrap.append(group);
    return wrap;
  }
  const BUILD = { range, check, color, choice };
  let sections = [];
  function rerenderIfConditional(changedKey) {
    if (sections.some((s) => s.when && s.deps !== false)) {
      // reavalia as condições: se alguma mudou de resultado, redesenha
      const cfg = characters.params(current);
      const now = sections.map((s) => (s.when ? !!s.when(cfg) : true)).join();
      if (now !== sections.shown) render(changedKey);
    }
  }

  /* ---------- abas ---------- */
  function tabs() {
    const g = el('div', 'param-group char-tabs');
    [['parts', 'Peças'], ['rig', 'Rig'], ['pose', 'Pose']].forEach(([id, label]) => {
      const b = el('button', 'param-btn' + (tab === id ? ' active' : ''), label);
      b.type = 'button';
      b.addEventListener('click', () => { tab = id; render(); });
      g.append(b);
    });
    return g;
  }

  function presetsRow() {
    const wrap = el('div');
    wrap.append(el('div', 'panel-title', 'Modelo'));
    const g = el('div', 'param-group');
    const cfg = characters.params(current);
    Object.entries(characters.presets(kind())).forEach(([id, p]) => {
      const b = el('button', 'param-btn' + (cfg.preset === id ? ' active' : ''), p.label);
      b.type = 'button';
      b.addEventListener('click', () => { characters.applyPreset(current, id); render(); });
      g.append(b);
    });
    wrap.append(g);
    return wrap;
  }

  function partsTab() {
    const frag = document.createDocumentFragment();
    frag.append(presetsRow());
    const parts = Object.keys(schema());
    if (!parts.includes(part)) part = parts[0];
    frag.append(el('div', 'panel-title', 'Parte'));
    const g = el('div', 'param-group char-parts');
    parts.forEach((p) => {
      const b = el('button', 'param-btn' + (p === part ? ' active' : ''), p);
      b.type = 'button';
      b.addEventListener('click', () => { part = p; render(); });
      g.append(b);
    });
    frag.append(g);
    const cfg = characters.params(current);
    frag.append(el('div', 'panel-title', part));
    const defs = schema()[part];
    sections = defs;
    sections.shown = defs.map((s) => (s.when ? !!s.when(cfg) : true)).join();
    defs.forEach((def) => { if (!def.when || def.when(cfg)) frag.append(BUILD[def.type](def, cfg)); });
    frag.append(el('div', 'panel-title', 'Tamanho total'));
    frag.append(range({ key: 'scale', label: 'Escala', min: 0.3, max: 3, step: 0.05, fmt: 'x' }, cfg));
    return frag;
  }

  function rigTab() {
    const frag = document.createDocumentFragment();
    const rig = characters.rig(current);
    frag.append(el('div', 'panel-title', 'Membros'));
    Object.entries(LIMBS).forEach(([limb, def]) => {
      const row = el('div', 'char-limb');
      row.append(el('span', 'char-limb-name', def.label));
      const g = el('div', 'param-group');
      [['fk', 'FK', false], ['ik', 'IK', true]].forEach(([id, label, on]) => {
        const b = el('button', 'param-btn' + (rig.isIk(limb) === on ? ' active' : ''), label);
        b.type = 'button';
        b.addEventListener('click', () => {
          characters.setIk(current, limb, on);
          if (!on && boneKey.startsWith('IK_' + limb)) boneKey = def.keys[2];
          render();
        });
        g.append(b);
      });
      row.append(g);
      frag.append(row);
      if (rig.isIk(limb)) {
        const t = el('div', 'mat-slider');
        const out = el('span', 'mat-value', Math.round(rig.ik[limb].twist) + '°');
        const input = document.createElement('input');
        Object.assign(input, { type: 'range', min: -180, max: 180, step: 1, value: rig.ik[limb].twist });
        input.addEventListener('input', () => { rig.setTwist(limb, parseFloat(input.value)); out.textContent = Math.round(input.value) + '°'; });
        t.append(el('label', '', 'Giro do ' + (limb.startsWith('arm') ? 'cotovelo' : 'joelho')), out, input);
        frag.append(t);
      }
    });
    frag.append(el('div', 'mat-note', 'FK: gire o osso (esfera branca na cena, modo Girar, ou pelos controles abaixo). IK: toque na esfera da mira da mão/pé e mova com o gizmo; o cotovelo/joelho acompanha.'));

    frag.append(el('div', 'panel-title', 'Osso'));
    const select = document.createElement('select');
    select.className = 'char-select';
    const keys = [...Object.keys(BONE_LABELS)];
    for (const limb of Object.keys(LIMBS)) if (rig.isIk(limb)) keys.push('IK_' + limb);
    const fingerSet = new Set([...FINGER_KEYS.armL, ...FINGER_KEYS.armR]);
    const mkOpt = (k) => {
      const o = document.createElement('option');
      o.value = k;
      o.textContent = k.startsWith('IK_') ? 'Mira IK · ' + LIMBS[k.slice(3)].label : BONE_LABELS[k];
      return o;
    };
    keys.filter((k) => !fingerSet.has(k)).forEach((k) => select.append(mkOpt(k)));
    [['armL', 'Dedos · mão E'], ['armR', 'Dedos · mão D']].forEach(([limb, label]) => {
      const og = document.createElement('optgroup'); og.label = label;
      FINGER_KEYS[limb].filter((k) => keys.includes(k)).forEach((k) => og.append(mkOpt(k)));
      if (og.children.length) select.append(og);
    });
    if (!keys.includes(boneKey)) boneKey = 'spine';
    select.value = boneKey;
    select.addEventListener('change', () => {
      boneKey = select.value;
      const bone = boneKey.startsWith('IK_') ? rig.target(boneKey.slice(3)) : rig.bones[boneKey];
      if (bone) selectBone(bone, current);
      render();
    });
    frag.append(select);

    boneRows = null;
    if (boneKey.startsWith('IK_')) {
      frag.append(el('div', 'mat-note', 'Mova esta mira com o gizmo (Mover). Em Girar, ela orienta a mão/pé.'));
    } else {
      boneRows = [];
      ['X', 'Y', 'Z'].forEach((axis, i) => {
        const wrap = el('div', 'mat-slider');
        const out = el('span', 'mat-value');
        const input = document.createElement('input');
        Object.assign(input, { type: 'range', min: -180, max: 180, step: 1 });
        input.addEventListener('input', () => {
          const e = rig.getEuler(boneKey);
          e[i] = parseFloat(input.value);
          rig.setEuler(boneKey, e[0], e[1], e[2]);
          out.textContent = Math.round(e[i]) + '°';
          // um membro em IK que tenha este osso é recalculado no próximo quadro; as pontas seguem a pose
        });
        wrap.append(el('label', '', 'Rotação ' + axis), out, input);
        frag.append(wrap);
        boneRows.push({ input, out, i });
      });
      refreshPose();
    }
    return frag;
  }

  function poseTab() {
    const frag = document.createDocumentFragment();
    frag.append(el('div', 'panel-title', 'Poses prontas'));
    const g = el('div', 'param-group');
    Object.entries(POSES).forEach(([id, p]) => {
      const b = el('button', 'param-btn', p.label);
      b.type = 'button';
      b.addEventListener('click', () => { characters.setPose(current, id); refreshPose(); render(); });
      g.append(b);
    });
    frag.append(g);
    const reset = el('button', 'panel-btn', 'Zerar pose');
    reset.type = 'button';
    reset.addEventListener('click', () => { characters.resetPose(current); refreshPose(); render(); });
    frag.append(reset);
    frag.append(el('div', 'mat-note', 'Poses prontas mexem só nos ossos; as medidas e as peças continuam como estão.'));

    // presets de mão: "Da pose" usa a mão definida em cada pose; os outros forçam o modo em todas as poses
    frag.append(el('div', 'panel-title', 'Mãos'));
    const modeNow = characters.handMode(current);
    const hg = el('div', 'param-group');
    Object.entries(HAND_MODES).forEach(([id, label]) => {
      const b = el('button', 'param-btn' + (modeNow === id ? ' active' : ''), label);
      b.type = 'button';
      b.addEventListener('click', () => { characters.setHandMode(current, id); render(); });
      hg.append(b);
    });
    frag.append(hg);
    [['armL', 'Mão esquerda'], ['armR', 'Mão direita']].forEach(([limb, label]) => {
      const wrap = el('div', 'mat-slider');
      const curl = characters.handCurl(current, limb);
      const out = el('span', 'mat-value', Math.round(curl * 100) + '%');
      const input = document.createElement('input');
      Object.assign(input, { type: 'range', min: 0, max: 1, step: 0.01, value: curl });
      input.addEventListener('input', () => { const v = parseFloat(input.value); out.textContent = Math.round(v * 100) + '%'; characters.setHand(current, limb, v); });
      wrap.append(el('label', '', label + ' · fechamento'), out, input);
      frag.append(wrap);
    });
    frag.append(el('div', 'mat-note', '0% = mão aberta, 100% = punho. Os dedos também são ossos (aba Rig › Dedos) e podem ser girados um a um.'));
    return frag;
  }

  /* ---------- desenho ---------- */
  function render() {
    body.replaceChildren();
    if (!current) return;
    title.textContent = current.userData.label || 'Personagem';
    body.append(tabs());
    body.append(tab === 'parts' ? partsTab() : tab === 'rig' ? rigTab() : poseTab());
  }

  // Sincroniza os sliders de rotação com o osso (chamado quando o gizmo gira o osso).
  function refreshPose() {
    if (!current || !boneRows) return;
    const rig = characters.rig(current);
    if (!rig?.bones[boneKey]) return;
    const e = rig.getEuler(boneKey);
    boneRows.forEach(({ input, out, i }) => {
      if (document.activeElement !== input) input.value = Math.round(e[i]);
      out.textContent = Math.round(e[i]) + '°';
    });
  }

  function setVisible(v) { root.toggleAttribute('hidden', !v); }

  closeBtn.addEventListener('click', () => { dismissed = current; setVisible(false); });

  // Arrastar pelo cabeçalho (mesmo comportamento do painel de luz).
  header.addEventListener('pointerdown', (event) => {
    if (event.target.closest('button')) return;
    event.preventDefault();
    const rect = root.getBoundingClientRect();
    const startX = event.clientX, startY = event.clientY, startLeft = rect.left, startTop = rect.top;
    header.setPointerCapture?.(event.pointerId);
    const move = (e) => {
      root.style.left = Math.min(Math.max(0, innerWidth - root.offsetWidth), Math.max(0, startLeft + e.clientX - startX)) + 'px';
      root.style.top = Math.min(Math.max(0, innerHeight - root.offsetHeight), Math.max(0, startTop + e.clientY - startY)) + 'px';
    };
    const stop = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop, { once: true });
    window.addEventListener('pointercancel', stop, { once: true });
  });

  return {
    // Seleção do editor mudou: se for um personagem, o painel passa a editá-lo.
    onSelect(obj) {
      const next = obj && characters.has(obj) ? obj : null;
      if (next !== current) { current = next; boneRows = null; if (next !== dismissed) dismissed = null; render(); }
      setVisible(!!next && next !== dismissed);
    },
    // Um osso foi tocado na cena: o painel passa a mostrá-lo.
    onBone(bone) {
      if (!current || !bone) return;
      const key = bone.userData?.boneKey;
      if (!key) return;
      boneKey = key;
      if (tab === 'rig') render();
    },
    refreshPose,
    // Botão da barra lateral: abre/fecha o painel do personagem selecionado.
    open() { if (!current) return; dismissed = null; setVisible(true); },
    close() { if (!current) return; dismissed = current; setVisible(false); },
    get visible() { return !root.hasAttribute('hidden'); },
    get current() { return current; },
    renderNow: render
  };
}
