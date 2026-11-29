// cloth-ui.js — painel "Pano" (Simulação → Bandeiras → Pano): aplica simulação de tecido (com subdivisão) à malha selecionada.
//
// Como no painel da bandeira, ele edita um rascunho; se o objeto selecionado já tem pano, as mudanças valem para ele ao vivo.
import { FABRICS } from './cloth.js';
import { defaultClothParams } from './meshcloth.js';

const FORMAT = {
  '%': (v) => Math.round(v * 100) + '%',
  x: (v) => v.toFixed(2) + '×',
  ms: (v) => v.toFixed(1) + ' m/s',
  deg: (v) => Math.round(v) + '°',
  sub: (v) => 'Nível ' + Math.round(v)
};
const nf = (n) => n.toLocaleString('pt-BR');

export function initClothPanel({ cloth, root }) {
  const $ = (sel) => root.querySelector(sel);
  const status = $('#cl-status'), applyBtn = $('#cl-apply'), removeBtn = $('#cl-remove'), resetBtn = $('#cl-reset');
  const subInfo = $('#cl-subdiv-info'), pinInfo = $('#cl-pin-info');
  const draft = defaultClothParams();
  let target = null;  // objeto selecionado que aceita pano
  let current = null; // objeto selecionado que já tem pano

  function apply(patch) {
    Object.assign(draft, patch);
    if (current) { cloth.setMany(current, { ...patch }); Object.assign(draft, cloth.params(current)); }
    refresh();
  }

  function refresh() {
    root.querySelectorAll('[data-cl]').forEach((el) => {
      const v = draft[el.dataset.cl];
      if (el.type === 'checkbox') el.checked = !!v;
      else { el.value = v; if (el.type === 'range') el.previousElementSibling.textContent = (FORMAT[el.dataset.unit] || ((x) => x))(parseFloat(el.value)); }
    });
    root.querySelectorAll('[data-cl-fabric]').forEach((b) => b.classList.toggle('active', b.dataset.clFabric === draft.fabric));
    root.querySelectorAll('[data-cl-pin]').forEach((b) => b.classList.toggle('active', b.dataset.clPin === draft.pin));
    const label = (current || target)?.userData.label || 'Objeto';
    const info = current ? cloth.info(current) : null;
    if (current && info) status.textContent = `Pano ativo: ${label} · ${info.meshes} malha${info.meshes > 1 ? 's' : ''} · ${nf(info.vertices)} vértices`;
    else if (target) status.textContent = `Alvo: ${label} (sem pano)`;
    else status.textContent = hasSelection ? 'Este objeto não aceita pano (luz, bandeira ou gosma).' : 'Selecione um objeto para aplicar o pano.';
    root.classList.toggle('is-editing', !!current);
    applyBtn.disabled = !target || !!current;
    applyBtn.textContent = current ? 'Pano aplicado' : 'Aplicar pano ao objeto';
    removeBtn.disabled = resetBtn.disabled = !current;
    // subdivisão: o que o nível escolhido produz neste objeto
    const sel = current || target;
    if (sel) {
      const est = cloth.estimate(sel, draft.subdiv);
      subInfo.textContent = `≈ ${nf(est.vertices)} vértices · ${nf(est.triangles)} triângulos` + (est.level < draft.subdiv ? ` (limitado ao nível ${est.level})` : '');
    } else subInfo.textContent = 'Cada nível divide cada triângulo em 4.';
    if (info) pinInfo.textContent = info.pinned ? `Pontos fixados: ${info.pinned}` : draft.pin === 'none' ? 'Sem pontos fixos: o pano cai livremente.' : 'Nenhum ponto fixado com este modo (ex.: "Topo" em plano deitado). O pano vai cair: tente Cantos ou Centro.';
    else pinInfo.textContent = 'Topo/Lado usam a posição no mundo; Cantos/Centro, os dois maiores eixos do objeto.';
  }
  let hasSelection = false;

  root.querySelectorAll('[data-cl]').forEach((el) => el.addEventListener('input', () => {
    apply({ [el.dataset.cl]: el.type === 'checkbox' ? el.checked : el.type === 'range' ? parseFloat(el.value) : el.value });
  }));
  root.querySelectorAll('[data-cl-fabric]').forEach((b) => b.addEventListener('click', () => {
    const f = FABRICS[b.dataset.clFabric];
    apply({ fabric: b.dataset.clFabric, weight: f.weight, stiffness: f.stiffness });
  }));
  root.querySelectorAll('[data-cl-pin]').forEach((b) => b.addEventListener('click', () => apply({ pin: b.dataset.clPin })));

  applyBtn.addEventListener('click', () => {
    if (!target) return;
    if (cloth.apply(target, { ...draft })) { current = target; Object.assign(draft, cloth.params(current)); }
    else alert('Não foi possível aplicar o pano: o objeto não tem malhas compatíveis.');
    refresh();
  });
  removeBtn.addEventListener('click', () => { if (current) { cloth.restore(current); current = null; refresh(); } });
  resetBtn.addEventListener('click', () => { if (current) { cloth.resetSim(current); refresh(); } });

  refresh();
  return {
    // chamado quando a seleção do editor muda
    onSelect(obj) {
      hasSelection = !!obj;
      target = obj && cloth.eligible(obj) ? obj : null;
      current = obj && cloth.has(obj) ? obj : null;
      if (current) Object.assign(draft, cloth.params(current));
      refresh();
    },
    get current() { return current; },
    draft
  };
}
