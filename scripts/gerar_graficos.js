// Gera os gráficos SVG da secção de Resultados a partir dos CSV das viagens.
//
//   node scripts/gerar_graficos.js "<pasta com os CSV>"
//
// Os CSV não estão no repositório porque contêm coordenadas. Os mapas são cortados 1 km no início e no fim.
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
const novA = load('20261117_172131'), novB = load('20261117_175207');

speedChart('velocidade_ida.svg', 'Velocidade na viagem de ida (28/12)', out,
  [{ span: span(out, r => r.est), color: ORANGE, label: 'GPS sem sinal: estimado (31 s)', side: 'right' }]);
speedChart('velocidade_volta.svg', 'Velocidade na viagem de volta (28/12)', back,
  [{ span: span(back, r => r.loose), color: AQUA, label: 'Placa segurada à mão: não entra no score' },
   { span: span(back, r => r.est), color: ORANGE, label: 'GPS sem sinal: estimado (24 s)', side: 'left' }]);

// ---------------------------------------------------------------- Novembro
{
  let s = '';
  [[novA, 'Viagem das 17h21 (5,47 km)', 60], [novB, 'Viagem das 17h52 (2,41 km)', 500]].forEach(([rows, label, x0]) => {
    const end = rows[rows.length - 1].t / 60;
    const p = panel({ x: x0, y: 92, w: 370, h: 190 }, { min: 0, max: 19, ticks: range(0, 18, 3), fmt: v => pt(v), label: 'Tempo de viagem (min)' },
      { min: 0, max: 60, ticks: range(0, 60, 10), fmt: v => pt(v), label: 'Velocidade (km/h)' });
    s += text(x0, 60, label, { fill: INK, bold: true }) + p.s + series(rows, p.X, p.Y, r => r.v, BLUE);
    if (end > 19) throw new Error('viagem maior do que o eixo');
  });
  save('velocidade_novembro.svg', 900, 340, 'Velocidade nas viagens de 17 de novembro', 'Velocidade nas duas viagens de 17 de novembro', s);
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
    s += text(p.X(0.3), p.Y(0.5), 'Limite do carro', { size: 12, fill: INK });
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
  [[raw, 'Como foi gravado (placa ao contrário)', 70], [out, 'Depois da correção por software', 510]].forEach(([rows, label, x0]) => {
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

// ---------------------------------------------------------------- Falhas de gravação
{
  const classes = [['1 a 2 s', 1, 2], ['2 a 3 s', 2, 3], ['3 a 4 s', 3, 4], ['mais de 4 s', 4, Infinity]];
  const gaps = rows => rows.slice(1).map((r, i) => r.t - rows[i].t).filter(dt => dt > 1.0001);
  const data = [[out, 'Ida', BLUE], [back, 'Volta', ORANGE]].map(([rows, n, c]) => {
    const g = gaps(rows);
    console.log('falhas', n, g.length, 'soma', g.reduce((a, b) => a + b, 0).toFixed(1), 'máx', Math.max(...g).toFixed(1), 'linhas', rows.length, 'esperadas', Math.round(rows[rows.length - 1].t / 0.2) + 1);
    return { n, c, k: classes.map(([, a, b]) => g.filter(v => v > a + 1e-4 && v <= b + 1e-4).length) };
  });
  const top = Math.ceil(Math.max(...data.flatMap(d => d.k)) / 10) * 10;
  const p = panel({ x: 60, y: 92, w: 810, h: 210 }, { min: 0, max: 4, ticks: [], fmt: v => v }, { min: 0, max: top, ticks: range(0, top, 10), fmt: v => pt(v), label: 'Número de falhas' });
  let s = p.s;
  data.forEach((d, j) => {
    s += `<rect x="${640 + j * 90}" y="50" width="12" height="12" rx="2" fill="${d.c}"/>` + text(658 + j * 90, 61, d.n);
    d.k.forEach((v, i) => {
      const x = p.X(i + 0.5) + (j ? 1 : -25), y = p.Y(v), base = p.Y(0);
      if (v) s += `<path d="M${f1(x)} ${f1(base)}V${f1(y + 4)}q0 -4 4 -4h16q4 0 4 4V${f1(base)}Z" fill="${d.c}"/>`;
      s += text(x + 12, y - 6, pt(v), { anchor: 'middle', fill: INK, size: 12 });
    });
  });
  classes.forEach(([n], i) => { s += text(p.X(i + 0.5), 320, n, { anchor: 'middle' }); });
  save('falhas_gravacao.svg', 900, 345, 'Falhas de gravação por duração (28/12)', 'Número de falhas de gravação por duração, na ida e na volta', s);
}

// ---------------------------------------------------------------- Luminosidade
{
  const end = out[out.length - 1].t / 60;
  const p = panel({ x: 70, y: 70, w: 800, h: 220 }, { min: 0, max: end, ticks: range(0, end, 5), fmt: v => pt(v), label: 'Tempo de viagem (min)' },
    { min: 0, max: 4.5, ticks: [0, 1, 2, 3, 4], fmt: v => pt(10 ** v).replace(/(\d)(?=(\d{3})+$)/g, '$1 '), label: 'Luminosidade (lux, escala logarítmica)' });
  save('luminosidade_ida.svg', 900, 350, 'Luminosidade no habitáculo na viagem de ida (28/12)', 'Luminosidade ao longo da viagem de ida',
    p.s + series(out, p.X, p.Y, r => (r.lux > 0 ? Math.log10(r.lux) : null), BLUE));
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

// ---------------------------------------------------------------- Percurso
{
  const total = [0];
  const km = (a, b) => { const k = Math.PI / 180, x = (b.lon - a.lon) * k * Math.cos((a.lat + b.lat) / 2 * k), y = (b.lat - a.lat) * k; return 6371 * Math.hypot(x, y); };
  const pts = out.filter(r => r.lat !== null);
  for (let i = 1; i < pts.length; i++) total.push(total[i - 1] + (pts[i].v > 2 ? km(pts[i - 1], pts[i]) : 0));
  const L = total[total.length - 1];
  // Corta 1 km de estrada e também tudo o que fique a menos de 1 km, em linha reta, da partida e da chegada
  const a0 = pts[0], b0 = pts[pts.length - 1];
  const cut = pts.filter((p, i) => total[i] > 1 && total[i] < L - 1 && km(p, a0) > 1 && km(p, b0) > 1);
  const latM = (Math.min(...cut.map(p => p.lat)) + Math.max(...cut.map(p => p.lat))) / 2;
  const kx = 111.32 * Math.cos(latM * Math.PI / 180), ky = 110.57;
  // O mapa é rodado 90° para caber na página: norte à esquerda
  const north = Math.max(...cut.map(p => p.lat)), lonM = (Math.min(...cut.map(p => p.lon)) + Math.max(...cut.map(p => p.lon))) / 2;
  const spanKm = (north - Math.min(...cut.map(p => p.lat))) * ky, S = 780 / spanKm;
  const X = p => 60 + (north - p.lat) * ky * S, Y = p => 130 - (p.lon - lonM) * kx * S;
  const ramp = ['#9dc8f7', '#519ced', '#1b64be', '#0e3d7e'], edges = [30, 60, 90];
  const cls = v => edges.filter(e => v >= e).length;
  let s = '', d = '', c = -1, last = null;
  const flush = () => { if (d) s += `<path d="${d}" fill="none" stroke="${ramp[c]}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`; };
  for (const p of cut) {
    if (last && km(last, p) < 0.06) continue;
    const k = cls(p.v);
    if (k !== c) { flush(); d = last ? `M${f1(X(last))} ${f1(Y(last))}` : `M${f1(X(p))} ${f1(Y(p))}`; c = k; }
    d += `L${f1(X(p))} ${f1(Y(p))}`; last = p;
  }
  flush();
  const ys = cut.map(Y);
  console.log('percurso y', Math.min(...ys).toFixed(0), Math.max(...ys).toFixed(0), 'escala px/km', S.toFixed(1));
  s += text(60, 228, 'Lado de Rio Tinto', { fill: INK, bold: true }) + text(840, 228, 'Lado de Santa Maria da Feira', { fill: INK, bold: true, anchor: 'end' });
  s += line(60, 262, 60 + 5 * S, 262, INK, 2) + text(60 + 5 * S + 8, 267, '5 km', { fill: INK }) + text(60 + 5 * S + 60, 267, '← Norte', { fill: INK });
  ['menos de 30', '30 a 60', '60 a 90', 'mais de 90 km/h'].forEach((n, i) => { s += `<rect x="${420 + i * 112}" y="256" width="12" height="12" rx="2" fill="${ramp[i]}"/>` + text(437 + i * 112, 267, n, { size: 12 }); });
  save('percurso_ida.svg', 900, 290, 'Percurso da viagem de ida, com a velocidade medida (28/12)', 'Percurso da ida, sem o primeiro e o último quilómetro', s);
}
