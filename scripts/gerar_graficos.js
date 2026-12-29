// Gera os gráficos SVG da secção de Resultados a partir dos CSV das viagens.
//
//   node scripts/gerar_graficos.js "<pasta com os CSV>"
//
// Usa os CSV originais das viagens, que têm as posições completas e não estão no repositório.
'use strict';
const fs = require('fs');
const path = require('path');

const CSV_DIR = process.argv[2];
if (!CSV_DIR) throw new Error('Falta a pasta dos CSV.');
const OUT = path.join(__dirname, '..', 'docs', 'assets', 'graficos');
fs.mkdirSync(OUT, { recursive: true });

const INK = '#191919', INK2 = '#666666', GRID = '#e7e7e7', AXIS = '#c2c2c2';
const BLUE = '#257de0', ORANGE = '#f47230', AQUA = '#00b894';
const G = 9.80665;
const f1 = v => Math.round(v * 10) / 10;
const pt = (v, d = 0) => v.toFixed(d).replace('.', ',').replace('-', '−');

function load(id) {
  const lines = fs.readFileSync(path.join(CSV_DIR, `session_TRIP_${id}_telemetry.csv`), 'utf8').trim().split(/\r?\n/);
  const names = lines[0].split(',');
  const col = n => names.indexOf(n);
  const num = (c, n) => (col(n) < 0 || c[col(n)] === '' || c[col(n)] === undefined ? null : Number(c[col(n)]));
  const rows = lines.slice(1).map(l => {
    const c = l.split(',');
    return {
      ms: num(c, 'timestamp_ms'), v: num(c, 'speed_kmh'), lat: num(c, 'lat'), lon: num(c, 'lon'),
      ax: num(c, 'accel_x_raw_g'), ay: num(c, 'accel_y_raw_g'), az: num(c, 'accel_z_raw_g'),
      latG: num(c, 'accel_lat_comp_g'), lonG: num(c, 'accel_lon_comp_g'), gz: num(c, 'gyro_z_dps'),
      lux: num(c, 'lux'), est: num(c, 'gps_estimated') || 0, loose: num(c, 'board_moving') || 0,
      limLat: num(c, 'limit_lat_g'), limAcc: num(c, 'limit_accel_g'), limBrk: num(c, 'limit_brake_g')
    };
  });
  rows.forEach(r => { r.t = (r.ms - rows[0].ms) / 1000; });
  return rows;
}

const text = (x, y, s, o = {}) => `<text x="${f1(x)}" y="${f1(y)}" fill="${o.fill || INK2}" font-size="${o.size || 13}"` +
  `${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${o.bold ? ' font-weight="600"' : ''}${o.rot ? ` transform="rotate(${o.rot} ${f1(x)} ${f1(y)})"` : ''}>${s}</text>`;
const line = (x1, y1, x2, y2, c = GRID, w = 1, dash) => `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="${c}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;

function save(name, w, h, title, desc, body) {
  fs.writeFileSync(path.join(OUT, name), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${desc}" font-family="system-ui,-apple-system,'Segoe UI',sans-serif">\n<title>${title}</title>\n<rect width="${w}" height="${h}" fill="#ffffff"/>\n${text(20, 28, title, { fill: INK, size: 16, bold: true })}\n${body}\n</svg>\n`);
  console.log(name, Math.round(fs.statSync(path.join(OUT, name)).size / 1024) + ' KB');
}

// Eixos de um painel. x e y: { min, max, ticks, fmt, label }
function panel(box, x, y) {
  const X = v => box.x + (v - x.min) / (x.max - x.min) * box.w;
  const Y = v => box.y + box.h - (v - y.min) / (y.max - y.min) * box.h;
  let s = '';
  for (const t of y.ticks) s += line(box.x, Y(t), box.x + box.w, Y(t)) + text(box.x - 8, Y(t) + 4, y.fmt(t), { anchor: 'end', size: 12 });
  if (x.grid) for (const t of x.ticks) s += line(X(t), box.y, X(t), box.y + box.h);
  s += line(box.x, box.y + box.h, box.x + box.w, box.y + box.h, AXIS);
  for (const t of x.ticks) s += text(X(t), box.y + box.h + 18, x.fmt(t), { anchor: 'middle', size: 12 });
  if (x.label) s += text(box.x + box.w / 2, box.y + box.h + 38, x.label, { anchor: 'middle' });
  if (y.label) s += text(box.x, box.y - 10, y.label, {});
  return { X, Y, s };
}

// Linha com um ponto por segundo, interrompida nas falhas de gravação
function series(rows, X, Y, get, color, step = 1) {
  let d = '', pen = false, last = -Infinity, prev = null;
  for (const r of rows) {
    const v = get(r);
    if (prev && r.t - prev.t > 1) pen = false;
    prev = r;
    if (v === null) { pen = false; continue; }
    if (pen && r.t - last < step) continue;
    d += `${pen ? 'L' : 'M'}${f1(X(r.t / 60))} ${f1(Y(v))}`;
    pen = true; last = r.t;
  }
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
}

const range = (a, b, s) => { const o = []; for (let v = a; v <= b + 1e-9; v += s) o.push(Math.round(v * 1000) / 1000); return o; };
function span(rows, test) {
  const t = rows.filter(test).map(r => r.t);
  return t.length ? [t[0], t[t.length - 1]] : null;
}

function speedChart(name, title, rows, bands) {
  const w = 900, h = 360, end = rows[rows.length - 1].t / 60;
  const p = panel({ x: 60, y: 70, w: 810, h: 230 }, { min: 0, max: end, ticks: range(0, end, 5), fmt: v => pt(v), label: 'Tempo de viagem (min)' },
    { min: 0, max: 140, ticks: range(0, 140, 20), fmt: v => pt(v), label: 'Velocidade (km/h)' });
  let s = '';
  for (const b of bands) {
    if (!b.span) continue;
    const x1 = p.X(b.span[0] / 60), x2 = p.X(b.span[1] / 60);
    s += `<rect x="${f1(x1)}" y="70" width="${f1(Math.max(3, x2 - x1))}" height="230" fill="${b.color}" fill-opacity="0.14"/>`;
    const x = b.side === 'left' ? x1 - 6 : b.side === 'right' ? x2 + 6 : (x1 + x2) / 2;
    s += text(x, 86, b.label, { anchor: b.side === 'left' ? 'end' : b.side === 'right' ? 'start' : 'middle', size: 12, fill: INK });
  }
  s += p.s + series(rows, p.X, p.Y, r => r.v, BLUE);
  save(name, w, h, title, title, s);
}

// ---------------------------------------------------------------- Viagens
const out = load('20261228_134644_C'), back = load('20261228_153945_FULL'), raw = load('20261228_134644');
const yaris = load('20261107_172947_FULL');
const nov17a = load('20261117_172131'), nov17b = load('20261117_175207');

speedChart('velocidade_ida.svg', 'Velocidade na viagem de ida (28/12)', out,
  [{ span: span(out, r => r.est), color: ORANGE, label: 'GPS sem sinal: estimado (31 s)', side: 'right' }]);
speedChart('velocidade_volta.svg', 'Velocidade na viagem de volta (28/12)', back,
  [{ span: span(back, r => r.loose), color: AQUA, label: 'Placa segurada à mão: excluído da pontuação' },
   { span: span(back, r => r.est), color: ORANGE, label: 'GPS sem sinal: estimado (24 s)', side: 'left' }]);

// ---------------------------------------------------------------- Viagens de 17 de novembro: velocidade e G-G
{
  const pv = panel({ x: 65, y: 92, w: 380, h: 320 },
    { min: 0, max: 20, ticks: range(0, 20, 5), fmt: v => pt(v), label: 'Tempo de viagem (min)' },
    { min: 0, max: 70, ticks: range(0, 70, 10), fmt: v => pt(v), label: 'Velocidade (km/h)' });
  let s = text(65, 60, 'Perfis de velocidade', { fill: INK, bold: true });
  s += `<rect x="242" y="49" width="14" height="3" fill="${BLUE}"/>` + text(260, 55, '17h21 (5,5 km)', { size: 11 });
  s += `<rect x="355" y="49" width="14" height="3" fill="${ORANGE}"/>` + text(373, 55, '17h52 (2,4 km)', { size: 11 });
  s += pv.s + series(nov17a, pv.X, pv.Y, r => r.v, BLUE) + series(nov17b, pv.X, pv.Y, r => r.v, ORANGE);

  const { limLat, limAcc, limBrk } = nov17a[0];
  const pg = panel({ x: 515, y: 92, w: 340, h: 340 },
    { min: -0.6, max: 0.6, ticks: range(-0.6, 0.6, 0.2), fmt: v => pt(v, 1), label: 'Aceleração lateral (g): esquerda − / direita +', grid: true },
    { min: -0.6, max: 0.6, ticks: range(-0.6, 0.6, 0.2), fmt: v => pt(v, 1), label: 'Aceleração longitudinal (g)' });
  const plotPts = (rows, color) => {
    const seen = new Set();
    let d = '';
    for (const r of rows) {
      if (!(r.v > 5)) continue;
      const k = `${Math.round(pg.X(r.latG))} ${Math.round(pg.Y(r.lonG))}`;
      if (!seen.has(k)) { seen.add(k); d += `M${k}h0`; }
    }
    return `<path d="${d}" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-opacity="0.45" fill="none"/>`;
  };
  const rx = f1(pg.X(limLat) - pg.X(0)), up = f1(pg.Y(0) - pg.Y(limAcc)), dn = f1(pg.Y(-limBrk) - pg.Y(0)), y0 = f1(pg.Y(0));
  s += text(515, 60, 'Diagrama G-G (Audi A3)', { fill: INK, bold: true }) + pg.s + line(pg.X(0), 92, pg.X(0), 432, AXIS) + line(515, pg.Y(0), 855, pg.Y(0), AXIS);
  s += plotPts(nov17a, BLUE) + plotPts(nov17b, ORANGE);
  s += `<path d="M${f1(pg.X(-limLat))} ${y0}A${rx} ${up} 0 0 1 ${f1(pg.X(limLat))} ${y0}A${rx} ${dn} 0 0 1 ${f1(pg.X(-limLat))} ${y0}Z" fill="none" stroke="${INK2}" stroke-width="1.5" stroke-dasharray="6 4"/>`;
  s += text(pg.X(0.0), pg.Y(0.54), 'Limite do automóvel (0 incidentes)', { size: 12, fill: INK, anchor: 'middle' });
  save('viagens_1711.svg', 900, 490, 'Viagens urbanas de 17 de novembro (Audi A3)', 'Perfis de velocidade e diagrama G-G das viagens de 17 de novembro', s);
}

// ---------------------------------------------------------------- Viagem de 7 de novembro: velocidade e G-G (Círculo de Kamm)
{
  const pv = panel({ x: 65, y: 92, w: 380, h: 320 },
    { min: 0, max: 45, ticks: range(0, 45, 10), fmt: v => pt(v), label: 'Tempo de viagem (min)' },
    { min: 0, max: 100, ticks: range(0, 100, 20), fmt: v => pt(v), label: 'Velocidade (km/h)' });
  let s = text(65, 60, 'Perfil de velocidade (Toyota Yaris)', { fill: INK, bold: true });
  s += pv.s + series(yaris, pv.X, pv.Y, r => r.v, BLUE);

  const { limLat, limAcc, limBrk } = yaris[0];
  const p = panel({ x: 515, y: 92, w: 340, h: 340 },
    { min: -0.6, max: 0.6, ticks: range(-0.6, 0.6, 0.2), fmt: v => pt(v, 1), label: 'Aceleração lateral (g): esquerda − / direita +', grid: true },
    { min: -0.6, max: 0.6, ticks: range(-0.6, 0.6, 0.2), fmt: v => pt(v, 1), label: 'Aceleração longitudinal (g)' });
  const seen = new Set();
  let d = '';
  for (const r of yaris) {
    if (!(r.v > 5)) continue;
    const k = `${Math.round(p.X(r.latG))} ${Math.round(p.Y(r.lonG))}`;
    if (!seen.has(k)) { seen.add(k); d += `M${k}h0`; }
  }
  const rx = f1(p.X(limLat) - p.X(0)), up = f1(p.Y(0) - p.Y(limAcc)), dn = f1(p.Y(-limBrk) - p.Y(0)), y0 = f1(p.Y(0)), xa = f1(p.X(-limLat)), xb = f1(p.X(limLat));
  s += text(515, 60, 'Diagrama G-G / Círculo de Kamm', { fill: INK, bold: true }) + p.s + line(p.X(0), 92, p.X(0), 432, AXIS) + line(515, p.Y(0), 855, p.Y(0), AXIS);
  s += `<path d="${d}" stroke="${BLUE}" stroke-width="3" stroke-linecap="round" stroke-opacity="0.45" fill="none"/>`;
  s += `<path d="M${xa} ${y0}A${rx} ${up} 0 0 1 ${xb} ${y0}A${rx} ${dn} 0 0 1 ${xa} ${y0}Z" fill="none" stroke="${INK2}" stroke-width="1.5" stroke-dasharray="6 4"/>`;
  const over = yaris.filter(r => r.v > 5 && Math.hypot(r.latG / limLat, r.lonG / (r.lonG < 0 ? limBrk : limAcc)) > 1);
  console.log('G-G 7/11: amostras acima do limite', over.length);
  for (const r of over) s += `<circle cx="${f1(p.X(r.latG))}" cy="${f1(p.Y(r.lonG))}" r="4" fill="${ORANGE}" stroke="#fff" stroke-width="1"/>`;
  s += `<circle cx="523" cy="462" r="4" fill="${ORANGE}"/>` + text(533, 466, 'Acima do limite do automóvel', { size: 12 });
  save('viagem_0711.svg', 900, 490, 'Viagem de 7 de novembro: velocidade e círculo de Kamm', 'Perfil de velocidade e diagrama G-G da viagem de 7 de novembro', s);
}

// ---------------------------------------------------------------- Diagrama G-G
{
  let s = '';
  [[out, 'Ida', 70], [back.filter(r => !r.loose), 'Volta (só com a placa fixa)', 510]].forEach(([rows, label, x0]) => {
    const { limLat, limAcc, limBrk } = rows[0];
    const p = panel({ x: x0, y: 92, w: 340, h: 340 }, { min: -0.6, max: 0.6, ticks: range(-0.6, 0.6, 0.2), fmt: v => pt(v, 1), label: 'Aceleração lateral (g): esquerda − / direita +', grid: true },
      { min: -0.6, max: 0.6, ticks: range(-0.6, 0.6, 0.2), fmt: v => pt(v, 1), label: 'Aceleração longitudinal (g)' });
    const seen = new Set();
    let d = '';
    for (const r of rows) {
      if (!(r.v > 5)) continue;
      const k = `${Math.round(p.X(r.latG))} ${Math.round(p.Y(r.lonG))}`;
      if (!seen.has(k)) { seen.add(k); d += `M${k}h0`; }
    }
    const rx = p.X(limLat) - p.X(0), up = p.Y(0) - p.Y(limAcc), dn = p.Y(-limBrk) - p.Y(0), y0 = f1(p.Y(0));
    s += text(x0, 60, label, { fill: INK, bold: true }) + p.s + line(p.X(0), 92, p.X(0), 432, AXIS) + line(x0, p.Y(0), x0 + 340, p.Y(0), AXIS);
    s += `<path d="${d}" stroke="${BLUE}" stroke-width="3" stroke-linecap="round" stroke-opacity="0.45" fill="none"/>`;
    s += `<path d="M${f1(p.X(-limLat))} ${y0}A${f1(rx)} ${f1(up)} 0 0 1 ${f1(p.X(limLat))} ${y0}A${f1(rx)} ${f1(dn)} 0 0 1 ${f1(p.X(-limLat))} ${y0}Z" fill="none" stroke="${INK2}" stroke-width="1.5" stroke-dasharray="6 4"/>`;
    s += text(p.X(0.22), p.Y(0.5), 'Limite do automóvel', { size: 12, fill: INK });
    const over = rows.filter(r => r.v > 5 && Math.hypot(r.latG / limLat, r.lonG / (r.lonG < 0 ? limBrk : limAcc)) > 1);
    console.log('G-G', label, 'amostras fora do limite', over.length);
    for (const r of over) s += `<circle cx="${f1(p.X(r.latG))}" cy="${f1(p.Y(r.lonG))}" r="5" fill="${ORANGE}" stroke="#fff" stroke-width="2"/>` + text(p.X(r.latG) - 2, p.Y(r.lonG) - 12, 'Incidente', { size: 12, fill: INK, anchor: 'middle' }).replace('<text ', '<text stroke="#fff" stroke-width="4" paint-order="stroke" ');
  });
  save('diagrama_gg.svg', 900, 490, 'Diagrama G-G das viagens de 28/12', 'Aceleração lateral e longitudinal medidas, com o limite do carro', s);
}

// ---------------------------------------------------------------- Verificação da orientação
{
  let s = '';
  const calc = r => -(r.v / 3.6) * r.gz * Math.PI / 180 / G; // aceleração lateral esperada: v x omega, positiva para a direita
  [[raw, 'Dados originais (placa rodada 180°)', 70], [out, 'Dados corrigidos', 510]].forEach(([rows, label, x0]) => {
    const ok = rows.filter(r => r.v > 10 && !r.est);
    const a = ok.map(calc), b = ok.map(r => r.ax), n = ok.length;
    const ma = a.reduce((x, y) => x + y, 0) / n, mb = b.reduce((x, y) => x + y, 0) / n;
    let sab = 0, saa = 0, sbb = 0;
    for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
    const r = sab / Math.sqrt(saa * sbb);
    console.log('orientação', label, 'n', n, 'r', r.toFixed(3));
    const p = panel({ x: x0, y: 92, w: 340, h: 300 }, { min: -0.6, max: 0.6, ticks: range(-0.6, 0.6, 0.2), fmt: v => pt(v, 1), label: 'Esperada: velocidade × rotação (g)', grid: true },
      { min: -0.6, max: 0.8, ticks: range(-0.6, 0.8, 0.2), fmt: v => pt(v, 1), label: 'Medida pelo acelerómetro (g)' });
    const seen = new Set();
    let d = '';
    for (let i = 0; i < n; i++) {
      if (Math.abs(a[i]) > 0.6) continue;
      const k = `${Math.round(p.X(a[i]))} ${Math.round(p.Y(b[i]))}`;
      if (!seen.has(k)) { seen.add(k); d += `M${k}h0`; }
    }
    s += text(x0, 60, `${label}: r = ${pt(r, 2)}`, { fill: INK, bold: true }) + p.s;
    s += line(p.X(-0.6), p.Y(-0.6), p.X(0.6), p.Y(0.6), INK2, 1.5, '6 4');
    s += `<path d="${d}" stroke="${BLUE}" stroke-width="3" stroke-linecap="round" stroke-opacity="0.4" fill="none"/>` + text(p.X(0.57), p.Y(0.68), 'Medida = esperada', { size: 12, fill: INK, anchor: 'end' });
  });
  save('correcao_orientacao.svg', 900, 450, 'Aceleração lateral medida e esperada, viagem de ida', 'Comparação da aceleração lateral antes e depois da correção', s);
}

// ---------------------------------------------------------------- Ventoinha (calculado a partir do código)
{
  const duty = t => (t >= 40 ? 1023 : 200 + (t > 20 ? Math.trunc((t - 20) / 2) : 0) * 82) / 1023 * 100;
  const p = panel({ x: 60, y: 70, w: 810, h: 220 }, { min: 16, max: 44, ticks: range(16, 44, 2), fmt: v => pt(v), label: 'Temperatura (°C)' },
    { min: 0, max: 100, ticks: range(0, 100, 20), fmt: v => pt(v), label: 'Fator de ciclo do PWM (%)' });
  let d = `M${f1(p.X(16))} ${f1(p.Y(0))}H${f1(p.X(20))}`;
  for (let t = 20; t < 44; t++) d += `V${f1(p.Y(duty(t)))}H${f1(p.X(t + 1))}`;
  let s = p.s + `<path d="${d}" fill="none" stroke="${BLUE}" stroke-width="2" stroke-linejoin="round"/>`;
  s += `<path d="M${f1(p.X(20))} ${f1(p.Y(duty(20)))}H${f1(p.X(19))}V${f1(p.Y(0))}" fill="none" stroke="${ORANGE}" stroke-width="2"/>`;
  s += `<rect x="560" y="48" width="18" height="3" fill="${BLUE}"/>` + text(584, 54, 'A subir') + `<rect x="650" y="48" width="18" height="3" fill="${ORANGE}"/>` + text(674, 54, 'A descer (histerese)');
  save('ventoinha_pwm.svg', 900, 350, 'Fator de ciclo da ventoinha em função da temperatura', 'Curva calculada a partir do firmware', s);
}
