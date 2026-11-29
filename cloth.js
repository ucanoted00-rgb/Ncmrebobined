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

export function gridFor(width, height) {
  const cell = Math.max(0.045, Math.min(width, height) / 13);
  let nx = Math.round(width / cell), ny = Math.round(height / cell);
  nx = Math.max(10, Math.min(44, nx)); ny = Math.max(8, Math.min(34, ny));
  return { nx, ny };
}

export class Cloth {
  // o: { width, height, nx, ny, top (y da borda de cima), x0 (x da borda presa), pin: 'edge' | 'corners',
  //      poleRadius, poleHeight, hasPole }
  constructor(o) {
    Object.assign(this, { width: 2, height: 1.3, top: 3, x0: 0.04, pin: 'edge', poleRadius: 0.035, poleHeight: 3.4, hasPole: true }, o);
    const g = o.nx && o.ny ? { nx: o.nx, ny: o.ny } : gridFor(this.width, this.height);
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
      this._collide();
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

  // Avança o tempo com passos fixos. Devolve quantos passos foram dados.
  advance(dt, c) {
    this.accum = Math.min(this.accum + dt, STEP * 5);
    let steps = 0;
    while (this.accum >= STEP) { this.step(STEP, c); this.accum -= STEP; steps++; }
    return steps;
  }

  // Ponta livre (meio da borda direita): útil para medir o quanto o vento levantou a bandeira.
  tip(out = [0, 0, 0]) {
    const k = this.idx(this.nx, this.ny >> 1) * 3;
    out[0] = this.pos[k]; out[1] = this.pos[k + 1]; out[2] = this.pos[k + 2]; return out;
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
