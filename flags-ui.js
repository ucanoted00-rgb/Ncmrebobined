// flags-ui.js — painel "Bandeira" (Simulação → Bandeiras): tecido, vento, cor/estampa, tamanho e criar.
//
// O painel sempre edita o "rascunho" (draft): as configurações da próxima bandeira. Quando há uma bandeira selecionada,
// ele passa a editar essa bandeira ao vivo (e o rascunho acompanha, então a próxima criada herda o último ajuste).
import { FABRICS, defaultFlagParams } from './flags.js';

const FORMAT = {
  '%': (v) => Math.round(v * 100) + '%',
  x: (v) => v.toFixed(2) + '×',
  m: (v) => v.toFixed(2) + ' m',
  ms: (v) => v.toFixed(1) + ' m/s',
  deg: (v) => Math.round(v) + '°',
  int: (v) => String(Math.round(v))
};
const SWATCHES = ['#d8262f', '#ffffff', '#1f4fd8', '#ffd23f', '#1a1a1a', '#1faa59', '#ff8a1f', '#7a3cff', '#00a3c4', '#ff5fa2'];

export function initFlagPanel({ flags, root, create, remove }) {
  const $ = (sel) => root.querySelector(sel);
  const status = $('#fl-status'), createBtn = $('#fl-create'), removeBtn = $('#fl-remove'), resetBtn = $('#fl-reset');
  const stripesRow = $('#fl-stripes-row'), compass = $('#fl-compass');
  const imageName = $('#fl-image-name'), imageRemove = $('#fl-image-remove'), imageInput = $('#fl-image-input');
  const draft = defaultFlagParams();
  let current = null; // bandeira (grupo raiz) que o painel edita; null = só o rascunho

  // Aplica uma mudança ao rascunho e, se houver bandeira em edição, a ela também.
  function apply(patch) {
    Object.assign(draft, patch);
    if (current) {
      flags.setMany(current, { ...patch });
      Object.assign(draft, flags.params(current)); // a bandeira pode ter corrigido valores (ex.: altura do mastro)
    }
    refresh();
  }

  function refreshInput(el) {
    const key = el.dataset.fl, v = draft[key];
    if (el.type === 'checkbox') el.checked = !!v;
    else if (el.type === 'range') {
      el.value = v;
      const out = el.previousElementSibling;
      out.textContent = (FORMAT[el.dataset.unit] || ((x) => x))(parseFloat(el.value));
    } else el.value = v;
  }

  function refresh() {
    root.querySelectorAll('[data-fl]').forEach(refreshInput);
    root.querySelectorAll('[data-fl-fabric]').forEach((b) => b.classList.toggle('active', b.dataset.flFabric === draft.fabric));
    root.querySelectorAll('[data-fl-pattern]').forEach((b) => b.classList.toggle('active', !draft.image && b.dataset.flPattern === draft.pattern));
    root.querySelectorAll('[data-fl-pin]').forEach((b) => b.classList.toggle('active', b.dataset.flPin === draft.pin));
    stripesRow.toggleAttribute('hidden', !!draft.image || !['hstripes', 'vstripes', 'checker'].includes(draft.pattern));
    $('#fl-color1-hex').textContent = draft.color1; $('#fl-color2-hex').textContent = draft.color2;
    imageName.textContent = draft.image ? draft.imageName || 'Imagem' : 'Nenhuma imagem.';
    imageRemove.toggleAttribute('hidden', !draft.image);
    compass.style.transform = `rotate(${draft.dir}deg)`;
    const label = current?.userData.label;
    status.textContent = current ? `Editando: ${label || 'Bandeira'}` : 'Nova bandeira: ajuste e toque em Criar.';
    root.classList.toggle('is-editing', !!current);
    removeBtn.disabled = resetBtn.disabled = !current;
  }

  // sliders, checkboxes e cores
  root.querySelectorAll('[data-fl]').forEach((el) => {
    el.addEventListener('input', () => {
      const key = el.dataset.fl;
      const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? parseFloat(el.value) : el.value;
      const patch = { [key]: v };
      // mexer manualmente no peso/rigidez/brilho/trama não troca o tecido, mas o rótulo deixa de bater: mantém o último
      apply(patch);
    });
  });

  // tecido: aplica o preset (peso, rigidez, brilho, trama), que depois pode ser ajustado nos sliders
  root.querySelectorAll('[data-fl-fabric]').forEach((b) => b.addEventListener('click', () => {
    const f = FABRICS[b.dataset.flFabric];
    apply({ fabric: b.dataset.flFabric, weight: f.weight, stiffness: f.stiffness, shine: f.shine, weave: f.weave });
  }));
  root.querySelectorAll('[data-fl-pattern]').forEach((b) => b.addEventListener('click', () => apply({ pattern: b.dataset.flPattern, image: null, imageName: '' })));
  root.querySelectorAll('[data-fl-pin]').forEach((b) => b.addEventListener('click', () => apply({ pin: b.dataset.flPin })));

  // amostras de cor
  root.querySelectorAll('[data-fl-swatches]').forEach((box) => {
    const key = box.dataset.flSwatches;
    SWATCHES.forEach((c) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'swatch'; b.style.background = c; b.title = c;
      b.addEventListener('click', () => apply({ [key]: c, ...(key === 'color1' ? { image: null, imageName: '' } : {}) }));
      box.appendChild(b);
    });
  });

  // imagem como estampa
  $('#fl-image-btn').addEventListener('click', () => imageInput.click());
  imageInput.addEventListener('change', () => {
    const file = imageInput.files[0]; imageInput.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { apply({ image: img, imageName: file.name }); };
    img.onerror = () => { URL.revokeObjectURL(url); alert('Não foi possível ler esta imagem.'); };
    img.src = url;
  });
  imageRemove.addEventListener('click', () => apply({ image: null, imageName: '' }));

  // criar / remover / reiniciar
  createBtn.addEventListener('click', () => {
    const made = create({ ...draft });
    if (made) { current = made; Object.assign(draft, flags.params(made)); refresh(); }
  });
  removeBtn.addEventListener('click', () => { if (current) remove(current); });
  resetBtn.addEventListener('click', () => { if (current) flags.resetCloth(current); });

  refresh();
  return {
    // chamado quando a seleção do editor muda: se for uma bandeira, o painel passa a editá-la
    onSelect(obj) {
      const next = obj && flags.has(obj) ? obj : null;
      if (next) Object.assign(draft, flags.params(next));
      current = next;
      refresh();
    },
    get current() { return current; },
    draft
  };
}
