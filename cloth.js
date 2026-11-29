// cloth.js — física de tecido (Verlet + restrições de distância), sem dependência do three.js.
//
// Grade (nx+1) × (ny+1) de partículas: i vai do mastro (0) à ponta livre (nx); j vai do topo (0) para baixo (ny).
// Espaço local da bandeira: o tecido nasce no plano XY, saindo do mastro (eixo Y em x=0) para +X.
//
// Forças: gravidade + vento aerodinâmico por triângulo (arrasto normal à superfície + atrito tangencial, proporcional à
// velocidade RELATIVA entre o ar e o tecido, o que também amortece o movimento) com rajadas e turbulência.
// Restrições: estrutural (esticar), cisalhamento (diagonais) e flexão (vizinho de 2 em 2: a rigidez do tecido).
// Colisões: mastro (cilindro) e chão.

export const FABRICS = {
  //            peso: massa relativa (maior = mais pesado)  rigidez: resistência à dobra (0..1)
  silk:      { label: 'Seda',      weight: 0.35, stiffness: 0.04, shine: 0.90, weave: 0.10 },
  cotton:    { label: 'Algodão',   weight: 1.00, stiffness: 0.22, shine: 0.10, weave: 0.70 },
  nylon:     { label: 'Nylon',     weight: 0.50, stiffness: 0.10, shine: 0.55, weave: 0.25 },
  polyester: { label: 'Poliéster', weight: 0.75, stiffness: 0.16, shine: 0.40, weave: 0.35 },
  canvas:    { label: 'Lona',      weight: 2.40, stiffness: 0.60, shine: 0.00, weave: 1.00 }
};

export const GRAVITY = 9.81;
const C_NORMAL = 1.1;  // arrasto normal: a = C·(n·v)·|v| / peso  (quadrático na velocidade relativa, como o ar de verdade)
const C_TANGENT = 0.12; // atrito tangencial (também quadrático)
const AIR_DAMP = 0.9985;
const MAX_STRETCH = 1.05; // alongamento máximo permitido (5%)
const MAX_STEP = 0.2;  // deslocamento máximo por passo (anti-explosão)
export const STEP = 1 / 120;

// Subdivisão da bandeira: 0..3 multiplica a densidade da grade (1×, 1.5×, 2×, 2.5× por eixo), limitada a MAX_GRID partículas.
export const SUBDIV_FACTORS = [1, 1.5, 2, 2.5];
const MAX_GRID = 3400;
export function gridFor(width, height, subdiv = 0) {
  const f = SUBDIV_FACTORS[Math.max(0, Math.min(3, Math.round(subdiv)))];
  const cell = Math.max(0.03, Math.min(width, height) / 13 / f);
  let nx = Math.round(width / cell), ny = Math.round(height / cell);
  nx = Math.max(10, Math.min(Math.round(44 * f), nx)); ny = Math.max(8, Math.min(Math.round(34 * f), ny));
  while ((nx + 1) * (ny + 1) > MAX_GRID) { nx = Math.max(10, Math.floor(nx * 0.93)); ny = Math.max(8, Math.floor(ny * 0.93)); }
  return { nx, ny };
}

class ClothSolver {
  // Um passo de tempo fixo h. c: { wx, wy, wz (vento, no espaço local), gx, gy, gz, weight, stiffness, turb, gust, wind }
  step(h, c) {
    const { pos, prev, acc, inv, tris, triCount, n } = this;
    const t = (this.time += h);
    acc.fill(0);

    // vento por triângulo
    const speed0 = Math.hypot(c.wx, c.wy, c.wz);
    const gustCurve = 0.55 * Math.sin(t * 0.8) + 0.45 * Math.sin(t * 2.1 + 1.3);
    const gustMul = Math.max(0, 1 + c.gust * 0.75 * gustCurve);
    const tAmp = c.turb * speed0 * 0.45;
    const invW = 1 / c.weight, invH = 1 / h;
    for (let q = 0; q < tris.length; q += 3) {
      const a = tris[q] * 3, b = tris[q + 1] * 3, d = tris[q + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[d] - pos[a], vy = pos[d + 1] - pos[a + 1], vz = pos[d + 2] - pos[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz); if (len < 1e-9) continue;
      nx /= len; ny /= len; nz /= len;
      // velocidade e posição médias do triângulo
      const mx = (pos[a] + pos[b] + pos[d]) / 3, my = (pos[a + 1] + pos[b + 1] + pos[d + 1]) / 3, mz = (pos[a + 2] + pos[b + 2] + pos[d + 2]) / 3;
      const tvx = ((pos[a] - prev[a]) + (pos[b] - prev[b]) + (pos[d] - prev[d])) * invH / 3;
      const tvy = ((pos[a + 1] - prev[a + 1]) + (pos[b + 1] - prev[b + 1]) + (pos[d + 1] - prev[d + 1])) * invH / 3;
      const tvz = ((pos[a + 2] - prev[a + 2]) + (pos[b + 2] - prev[b + 2]) + (pos[d + 2] - prev[d + 2])) * invH / 3;
      let wx = 0, wy = 0, wz = 0;
      if (c.wind) {
        wx = c.wx * gustMul; wy = c.wy * gustMul; wz = c.wz * gustMul;
        if (tAmp > 0) { // turbulência: redemoinhos que variam no espaço e no tempo
          wx += tAmp * Math.sin(t * 5.3 + my * 4.1 + mz * 2.7 + mx * 1.3);
          wy += tAmp * 0.8 * Math.sin(t * 4.1 + mx * 3.3 + mz * 3.9 + 1.7);
          wz += tAmp * Math.sin(t * 6.7 + mx * 2.9 + my * 3.5 + 0.6);
        }
      }
      const rx = wx - tvx, ry = wy - tvy, rz = wz - tvz;
      const vn = rx * nx + ry * ny + rz * nz;
      const sp = Math.min(40, Math.sqrt(rx * rx + ry * ry + rz * rz)) * invW; // |v| limitado: mantém a integração estável
      const ax = (C_NORMAL * vn * nx + C_TANGENT * (rx - vn * nx)) * sp;
      const ay = (C_NORMAL * vn * ny + C_TANGENT * (ry - vn * ny)) * sp;
      const az = (C_NORMAL * vn * nz + C_TANGENT * (rz - vn * nz)) * sp;
      acc[a] += ax; acc[a + 1] += ay; acc[a + 2] += az;
      acc[b] += ax; acc[b + 1] += ay; acc[b + 2] += az;
      acc[d] += ax; acc[d + 1] += ay; acc[d + 2] += az;
    }

    // integração (Verlet)
    const h2 = h * h;
    for (let p = 0; p < n; p++) {
      if (inv[p] === 0) continue;
      const k = p * 3, cnt = triCount[p] || 1;
      let dx = (pos[k] - prev[k]) * AIR_DAMP, dy = (pos[k + 1] - prev[k + 1]) * AIR_DAMP, dz = (pos[k + 2] - prev[k + 2]) * AIR_DAMP;
      dx += (c.gx + acc[k] / cnt) * h2; dy += (c.gy + acc[k + 1] / cnt) * h2; dz += (c.gz + acc[k + 2] / cnt) * h2;
      const m = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (m > MAX_STEP) { const s = MAX_STEP / m; dx *= s; dy *= s; dz *= s; }
      prev[k] = pos[k]; prev[k + 1] = pos[k + 1]; prev[k + 2] = pos[k + 2];
      pos[k] += dx; pos[k + 1] += dy; pos[k + 2] += dz;
    }

    // restrições
    const kS = 1, kSh = 0.7, kB = Math.min(0.95, c.stiffness * 1.4);
    const ks = [kS, kSh, kB], { ca, cb, ck, cr } = this, nc = ca.length;
    const iters = 8;
    for (let it = 0; it < iters; it++) {
      for (let e = 0; e < nc; e++) {
        const kind = ck[e], k = ks[kind]; if (k <= 0) continue;
        const a = ca[e], b = cb[e], ia = inv[a], ib = inv[b], w = ia + ib; if (w === 0) continue;
        const A = a * 3, B = b * 3;
        const ex = pos[B] - pos[A], ey = pos[B + 1] - pos[A + 1], ez = pos[B + 2] - pos[A + 2];
        const dist = Math.sqrt(ex * ex + ey * ey + ez * ez); if (dist < 1e-9) continue;
        const corr = (dist - cr[e]) / dist * k / w;
        pos[A] += ex * corr * ia; pos[A + 1] += ey * corr * ia; pos[A + 2] += ez * corr * ia;
        pos[B] -= ex * corr * ib; pos[B + 1] -= ey * corr * ib; pos[B + 2] -= ez * corr * ib;
      }
      this._collide(c, it, iters);
    }
    // limitador de esticamento: nenhuma aresta estrutural passa de MAX_STRETCH do comprimento de repouso (do mastro para a ponta)
    for (let pass = 0; pass < 2; pass++) {
      for (let e = 0; e < nc; e++) {
        if (ck[e] !== 0) continue;
        const a = ca[e], b = cb[e], ia = inv[a], ib = inv[b], w = ia + ib; if (w === 0) continue;
        const A = a * 3, B = b * 3, lim = cr[e] * MAX_STRETCH;
        const ex = pos[B] - pos[A], ey = pos[B + 1] - pos[A + 1], ez = pos[B + 2] - pos[A + 2];
        const dist = Math.sqrt(ex * ex + ey * ey + ez * ez); if (dist <= lim) continue;
        const corr = (dist - lim) / dist / w;
        pos[A] += ex * corr * ia; pos[A + 1] += ey * corr * ia; pos[A + 2] += ez * corr * ia;
        pos[B] -= ex * corr * ib; pos[B + 1] -= ey * corr * ib; pos[B + 2] -= ez * corr * ib;
      }
    }
    // segurança: se algo virou NaN, recomeça
    if (!Number.isFinite(pos[n * 3 - 1]) || !Number.isFinite(pos[(n >> 1) * 3])) this.reset();
  }

  // Avança o tempo com passos fixos. Devolve quantos passos foram dados.
  advance(dt, c) {
    this.accum = Math.min(this.accum + dt, STEP * 5);
    let steps = 0;
    while (this.accum >= STEP) { this.step(STEP, c); this.accum -= STEP; steps++; }
    return steps;
  }

  // Maior alongamento (comprimento / repouso) entre as restrições estruturais.
  maxStretch() {
    let m = 1;
    for (let e = 0; e < this.ca.length; e++) {
      if (this.ck[e] !== 0) continue;
      const A = this.ca[e] * 3, B = this.cb[e] * 3;
      const d = Math.hypot(this.pos[B] - this.pos[A], this.pos[B + 1] - this.pos[A + 1], this.pos[B + 2] - this.pos[A + 2]);
      m = Math.max(m, d / this.cr[e]);
    }
    return m;
  }
}

export class Cloth extends ClothSolver {
  // o: { width, height, nx, ny, top (y da borda de cima), x0 (x da borda presa), pin: 'edge' | 'corners',
  //      poleRadius, poleHeight, hasPole }
  constructor(o) {
    super();
    Object.assign(this, { width: 2, height: 1.3, top: 3, x0: 0.04, pin: 'edge', poleRadius: 0.035, poleHeight: 3.4, hasPole: true }, o);
    const g = o.nx && o.ny ? { nx: o.nx, ny: o.ny } : gridFor(this.width, this.height, o.subdiv || 0);
    this.nx = g.nx; this.ny = g.ny;
    this.cols = this.nx + 1; this.rows = this.ny + 1; this.n = this.cols * this.rows;
    this.dx = this.width / this.nx; this.dy = this.height / this.ny;
    this.pos = new Float32Array(this.n * 3); this.prev = new Float32Array(this.n * 3); this.acc = new Float32Array(this.n * 3);
    this.inv = new Float32Array(this.n).fill(1);
    this.rest = new Float32Array(this.n * 3);
    this._build();
    this.reset();
  }

  idx(i, j) { return j * this.cols + i; }

  _build() {
    const { nx, ny, cols } = this;
    // pontos presos
    if (this.pin === 'corners') { this.inv[this.idx(0, 0)] = 0; this.inv[this.idx(0, ny)] = 0; }
    else for (let j = 0; j <= ny; j++) this.inv[this.idx(0, j)] = 0;
    // triângulos (frente = +Z em repouso)
    const t = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = this.idx(i, j), b = a + 1, c = a + cols, d = c + 1;
      t.push(a, c, b, b, c, d);
    }
    this.tris = new Uint32Array(t);
    this.triCount = new Float32Array(this.n);
    for (const v of this.tris) this.triCount[v]++;
    // restrições: estrutural (0), cisalhamento (1), flexão (2)
    const A = [], B = [], K = [], R = [];
    const add = (i0, j0, i1, j1, kind) => {
      if (i1 > nx || j1 > ny) return;
      A.push(this.idx(i0, j0)); B.push(this.idx(i1, j1)); K.push(kind);
      R.push(Math.hypot((i1 - i0) * this.dx, (j1 - j0) * this.dy));
    };
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      add(i, j, i + 1, j, 0); add(i, j, i, j + 1, 0);
      add(i, j, i + 1, j + 1, 1);
      if (i > 0 && j < ny) add(i, j, i - 1, j + 1, 1);
      add(i, j, i + 2, j, 2); add(i, j, i, j + 2, 2);
    }
    this.ca = new Uint32Array(A); this.cb = new Uint32Array(B); this.ck = new Uint8Array(K); this.cr = new Float32Array(R);
    // contorno (para o realce de seleção): sentido horário a partir do canto superior esquerdo
    const ring = [];
    for (let i = 0; i < nx; i++) ring.push(this.idx(i, 0));
    for (let j = 0; j < ny; j++) ring.push(this.idx(nx, j));
    for (let i = nx; i > 0; i--) ring.push(this.idx(i, ny));
    for (let j = ny; j > 0; j--) ring.push(this.idx(0, j));
    this.ring = new Uint32Array(ring);
  }

  // Volta ao tecido plano, com uma pequena ondulação fora do plano para ele não ficar travado no plano.
  reset() {
    const { cols, rows } = this;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const k = this.idx(i, j) * 3;
      const wob = i === 0 ? 0 : Math.sin(i * 1.7 + j * 0.9) * 0.012 * this.width * (i / this.nx);
      this.rest[k] = this.x0 + i * this.dx; this.rest[k + 1] = this.top - j * this.dy; this.rest[k + 2] = wob;
    }
    this.pos.set(this.rest); this.prev.set(this.rest);
    this.time = 0; this.accum = 0;
  }

  _collide() {
    const { pos, inv, n } = this;
    const R = this.poleRadius + 0.012, top = this.poleHeight;
    for (let p = 0; p < n; p++) {
      if (inv[p] === 0) continue;
      const k = p * 3;
      if (pos[k + 1] < 0.012) pos[k + 1] = 0.012; // chão
      if (this.hasPole && pos[k + 1] < top) { // mastro
        const d = Math.sqrt(pos[k] * pos[k] + pos[k + 2] * pos[k + 2]);
        if (d < R) {
          if (d < 1e-6) { pos[k] = R; } else { const s = R / d; pos[k] *= s; pos[k + 2] *= s; }
        }
      }
    }
  }

  // Ponta livre (meio da borda direita): útil para medir o quanto o vento levantou a bandeira.
  tip(out = [0, 0, 0]) {
    const k = this.idx(this.nx, this.ny >> 1) * 3;
    out[0] = this.pos[k]; out[1] = this.pos[k + 1]; out[2] = this.pos[k + 2]; return out;
  }

}


/* ================================================================== */
/* Pano em malhas quaisquer                                            */
/* ================================================================== */

// Subdivisão por ponto médio: cada nível divide cada triângulo em 4 (todos os atributos são interpolados).
// attrs: { nome: { array: Float32Array, itemSize } } (precisa de "position"); index: Uint32Array.
// Para antes de passar de maxVerts vértices. Devolve { attrs, index, levels (aplicados), vertices }.
export function subdivideMesh(attrs, index, levels, maxVerts = 4500) {
  const names = Object.keys(attrs);
  let A = {}; for (const k of names) A[k] = { array: attrs[k].array, itemSize: attrs[k].itemSize };
  let idx = index, nv = A.position.array.length / 3, applied = 0;
  for (let l = 0; l < levels; l++) {
    const edges = new Map();
    for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
      const a = idx[t + e], b = idx[t + (e + 1) % 3];
      edges.set(a < b ? a * nv + b : b * nv + a, -1);
    }
    const total = nv + edges.size;
    if (total > maxVerts) break;
    const out = {};
    for (const k of names) { const o = new Float32Array(total * A[k].itemSize); o.set(A[k].array); out[k] = { array: o, itemSize: A[k].itemSize }; }
    let next = nv;
    const mid = (a, b) => {
      const key = a < b ? a * nv + b : b * nv + a;
      let m = edges.get(key);
      if (m < 0) {
        m = next++; edges.set(key, m);
        for (const k of names) { const { array, itemSize: is } = out[k]; for (let c = 0; c < is; c++) array[m * is + c] = (array[a * is + c] + array[b * is + c]) / 2; }
      }
      return m;
    };
    const ni = new Uint32Array(idx.length * 4);
    let w = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2], ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      ni[w++] = a; ni[w++] = ab; ni[w++] = ca; ni[w++] = ab; ni[w++] = b; ni[w++] = bc; ni[w++] = ca; ni[w++] = bc; ni[w++] = c; ni[w++] = ab; ni[w++] = bc; ni[w++] = ca;
    }
    if (out.normal) { const nn = out.normal.array; for (let i = 0; i < total; i++) { const x = nn[i * 3], y = nn[i * 3 + 1], z = nn[i * 3 + 2], len = Math.sqrt(x * x + y * y + z * z) || 1; nn[i * 3] = x / len; nn[i * 3 + 1] = y / len; nn[i * 3 + 2] = z / len; } }
    A = out; idx = ni; nv = total; applied++;
  }
  return { attrs: A, index: idx, levels: applied, vertices: nv };
}

// Une vértices na mesma posição (costuras de UV/normais): devolve { map (vértice -> partícula), pos (partículas) }.
export function weldPositions(pos) {
  const n = pos.length / 3;
  let minx = Infinity, miny = Infinity, minz = Infinity, maxx = -Infinity, maxy = -Infinity, maxz = -Infinity;
  for (let i = 0; i < n; i++) { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; if (z < minz) minz = z; if (z > maxz) maxz = z; }
  const eps = Math.max(1e-6, Math.sqrt((maxx - minx) ** 2 + (maxy - miny) ** 2 + (maxz - minz) ** 2) * 1e-4);
  const keys = new Map(), map = new Uint32Array(n), out = [];
  for (let i = 0; i < n; i++) {
    const key = Math.round(pos[i * 3] / eps) + ',' + Math.round(pos[i * 3 + 1] / eps) + ',' + Math.round(pos[i * 3 + 2] / eps);
    let id = keys.get(key);
    if (id === undefined) { id = out.length / 3; keys.set(key, id); out.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); }
    map[i] = id;
  }
  return { map, pos: Float32Array.from(out) };
}

// Escolhe quais partículas ficam presas. pos: posições de repouso no MUNDO. mode: none | top | side | corners | center.
// area (0..0.5): espessura da faixa (top/side) ou raio em volta dos pontos (corners/center).
export function selectPins(pos, mode, area = 0.12) {
  const n = pos.length / 3; if (!n || mode === 'none') return [];
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) { const v = pos[i * 3 + a]; if (v < mn[a]) mn[a] = v; if (v > mx[a]) mx[a] = v; }
  const ext = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]], diag = Math.hypot(ext[0], ext[1], ext[2]);
  const ids = [];
  if (mode === 'top') { if (ext[1] < 1e-4) return []; const lim = mx[1] - Math.max(area * ext[1], 1e-6); for (let i = 0; i < n; i++) if (pos[i * 3 + 1] >= lim) ids.push(i); return ids; }
  if (mode === 'side') { if (ext[0] < 1e-4) return []; const lim = mn[0] + Math.max(area * ext[0], 1e-6); for (let i = 0; i < n; i++) if (pos[i * 3] <= lim) ids.push(i); return ids; }
  // cantos / centro: usa os dois eixos de maior extensão
  const order = [0, 1, 2].sort((p, q) => ext[q] - ext[p]), a = order[0], b = order[1], c = order[2];
  const targets = [];
  if (mode === 'corners') for (const va of [mn[a], mx[a]]) for (const vb of [mn[b], mx[b]]) targets.push([va, vb]);
  else if (mode === 'center') targets.push([(mn[a] + mx[a]) / 2, (mn[b] + mx[b]) / 2]);
  else return [];
  const r = Math.max(area * diag * 0.35, 1e-6), set = new Set();
  for (const [ta, tb] of targets) {
    let best = -1, bd = Infinity;
    for (let i = 0; i < n; i++) {
      const da = pos[i * 3 + a] - ta, db = pos[i * 3 + b] - tb, dc = pos[i * 3 + c] - mx[c];
      const d2 = da * da + db * db;
      if (d2 <= r * r) set.add(i);
      const full = d2 + dc * dc * 1e-3; // desempata pelo lado de cima
      if (full < bd) { bd = full; best = i; }
    }
    if (best >= 0) set.add(best);
  }
  return [...set];
}

export class MeshCloth extends ClothSolver {
  // pos: posições de repouso no mundo (Float32Array 3n); tris: Uint32Array de ids de partículas; pinned: ids presos
  constructor({ pos, tris, pinned = [] }) {
    super();
    this.n = pos.length / 3; this.tris = tris;
    this.pos = Float32Array.from(pos); this.prev = Float32Array.from(pos); this.rest = Float32Array.from(pos); this.acc = new Float32Array(this.n * 3);
    this.inv = new Float32Array(this.n).fill(1);
    this.pinned = Uint32Array.from(pinned); for (const p of this.pinned) this.inv[p] = 0;
    this.pinTargets = null; this._cc = 0;
    this.triCount = new Float32Array(this.n); for (const v of tris) this.triCount[v]++;
    // arestas (estruturais) e flexão: o par de vértices opostos de cada aresta compartilhada por 2 triângulos
    const n = this.n, edge = new Map(), D = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
    for (let t = 0; t < tris.length; t += 3) for (let e = 0; e < 3; e++) {
      const a = tris[t + e], b = tris[t + (e + 1) % 3], o = tris[t + (e + 2) % 3]; if (a === b) continue;
      const key = a < b ? a * n + b : b * n + a, rec = edge.get(key);
      if (rec) rec.opp.push(o); else edge.set(key, { a: Math.min(a, b), b: Math.max(a, b), opp: [o] });
    }
    const A = [], B = [], K = [], R = [];
    for (const { a, b, opp } of edge.values()) {
      const r = D(a, b); if (r < 1e-7) continue;
      A.push(a); B.push(b); K.push(0); R.push(r);
      if (opp.length === 2 && opp[0] !== opp[1]) { const rb = D(opp[0], opp[1]); if (rb > 1e-7) { A.push(opp[0]); B.push(opp[1]); K.push(2); R.push(rb); } }
    }
    this.ca = Uint32Array.from(A); this.cb = Uint32Array.from(B); this.ck = Uint8Array.from(K); this.cr = Float32Array.from(R);
    this.time = 0; this.accum = 0;
  }

  reset() { this.pos.set(this.rest); this.prev.set(this.rest); this.time = 0; this.accum = 0; }

  // posições de mundo dos pontos presos (acompanham o objeto quando ele é movido)
  setPinTargets(arr) { this.pinTargets = arr; }
  _applyPins() {
    const t = this.pinTargets; if (!t) return;
    for (let i = 0; i < this.pinned.length; i++) {
      const k = this.pinned[i] * 3;
      this.pos[k] = this.prev[k] = t[i * 3]; this.pos[k + 1] = this.prev[k + 1] = t[i * 3 + 1]; this.pos[k + 2] = this.prev[k + 2] = t[i * 3 + 2];
    }
  }
  step(h, c) { this._applyPins(); super.step(h, c); }

  // c.ground (bool), c.boxes [{min:[x,y,z], max:[x,y,z]}], c.spheres [{c:[x,y,z], r}]
  _collide(c, it, iters) {
    if (it % 3 !== 2 && it !== iters - 1) return; // colisões custam por partícula: nem toda iteração
    const { pos, prev, inv, n } = this, M = 0.02;
    const boxes = c.boxes || [], spheres = c.spheres || [];
    for (let p = 0; p < n; p++) {
      if (inv[p] === 0) continue;
      const k = p * 3; let hit = false;
      if (c.ground && pos[k + 1] < 0.01) { pos[k + 1] = 0.01; hit = true; }
      for (let q = 0; q < boxes.length; q++) {
        const { min, max } = boxes[q], x = pos[k], y = pos[k + 1], z = pos[k + 2];
        if (x <= min[0] - M || x >= max[0] + M || y <= min[1] - M || y >= max[1] + M || z <= min[2] - M || z >= max[2] + M) continue;
        const dx0 = x - (min[0] - M), dx1 = max[0] + M - x, dy0 = y - (min[1] - M), dy1 = max[1] + M - y, dz0 = z - (min[2] - M), dz1 = max[2] + M - z;
        const m = Math.min(dx0, dx1, dy0, dy1, dz0, dz1);
        if (m === dx0) pos[k] = min[0] - M; else if (m === dx1) pos[k] = max[0] + M;
        else if (m === dy0) pos[k + 1] = min[1] - M; else if (m === dy1) pos[k + 1] = max[1] + M;
        else if (m === dz0) pos[k + 2] = min[2] - M; else pos[k + 2] = max[2] + M;
        hit = true;
      }
      for (let q = 0; q < spheres.length; q++) {
        const s = spheres[q], dx = pos[k] - s.c[0], dy = pos[k + 1] - s.c[1], dz = pos[k + 2] - s.c[2], R = s.r + M, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= R * R) continue;
        const d = Math.sqrt(d2) || 1e-6, f = R / d;
        pos[k] = s.c[0] + dx * f; pos[k + 1] = s.c[1] + dy * f; pos[k + 2] = s.c[2] + dz * f; hit = true;
      }
      if (hit) { // atrito: freia o movimento de quem encostou
        prev[k] += (pos[k] - prev[k]) * 0.5; prev[k + 1] += (pos[k + 1] - prev[k + 1]) * 0.5; prev[k + 2] += (pos[k + 2] - prev[k + 2]) * 0.5;
      }
    }
  }
}
