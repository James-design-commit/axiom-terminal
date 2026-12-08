#!/usr/bin/env node
/**
 * build_terminal.mjs — reconstruit le tableau statique #tv et le bandeau
 * depuis le JSON "axiom-baked" (source unique), et vérifie chaque croisé
 * par la conversion USD.
 *
 * Règle de conversion (celle qui manquait) :
 *   EUR, GBP, AUD, NZD : valeur USD = prix XXX/USD
 *   JPY, CHF, CAD     : valeur USD = 1 / prix USD/XXX
 *   USD = 1
 *   croisé BASE/QUOTE = valeur(BASE) / valeur(QUOTE)
 *
 * Usage : node scripts/build_terminal.mjs [index.html] [sortie.html]
 */
import fs from 'node:fs';

const IN  = process.argv[2] || 'index.html';
const OUT = process.argv[3] || IN;

const DIRECT = ['EUR', 'GBP', 'AUD', 'NZD'];   // cotés en XXX/USD
const INVERSE = ['JPY', 'CHF', 'CAD'];          // cotés en USD/XXX
const DEC_JPY = 3, DEC_OTHER = 5;

const html = fs.readFileSync(IN, 'utf8');
const baked = /<script[^>]*id="axiom-baked"[^>]*>([\s\S]*?)<\/script>/.exec(html);
if (!baked) throw new Error('bloc axiom-baked introuvable');
const P = JSON.parse(baked[1]);
const I = P.i;

function usdValues() {
  const v = { USD: 1 };
  for (const c of DIRECT) { const m = I[c + 'USD']; if (m) v[c] = m.c; }
  for (const c of INVERSE) { const m = I['USD' + c]; if (m) v[c] = 1 / m.c; }
  return v;
}

/** Facteurs USD d'une devise : valeur, mouvement 1j, 1 mois, ATR relatif. */
function ccyFactors() {
  const f = {};
  for (const c of DIRECT) {
    const m = I[c + 'USD']; if (!m) continue;
    f[c] = { v: m.c, chg: 1 + m.chg / 100, m1: 1 + m.m1 / 100, relAtr: m.atr / m.c };
  }
  for (const c of INVERSE) {
    const m = I['USD' + c]; if (!m) continue;
    f[c] = { v: 1 / m.c, chg: 1 / (1 + m.chg / 100), m1: 1 / (1 + m.m1 / 100), relAtr: m.atr / m.c };
  }
  f.USD = { v: 1, chg: 1, m1: 1, relAtr: 0 };
  return f;
}

/** Reconstruit un croisé BASE/QUOTE depuis les facteurs USD des deux devises. */
function crossFromLegs(base, quote) {
  const f = ccyFactors();
  if (!f[base] || !f[quote]) return null;
  const price = f[base].v / f[quote].v;
  return {
    price,
    chg: (f[base].chg / f[quote].chg - 1) * 100,
    atr: price * (f[base].relAtr + f[quote].relAtr),
    m1: (f[base].m1 / f[quote].m1 - 1) * 100,
  };
}

/** Contrôle : chaque croisé du JSON doit coller à la formule. */
function verifyCrosses() {
  const v = usdValues();
  const rows = [];
  for (const k of Object.keys(I)) {
    if (k.length !== 6 || !v[k.slice(0, 3)] || !v[k.slice(3)]) continue;
    if (k.endsWith('USD') || k.startsWith('USD')) continue;
    const c = crossFromLegs(k.slice(0, 3), k.slice(3));
    if (!c) continue;
    rows.push({
      k,
      price: c.price, json: I[k].c,
      dPrice: Math.abs(c.price - I[k].c) / I[k].c * 100,
      dAtr: Math.abs(c.atr - I[k].atr) / I[k].atr * 100,
      dChg: Math.abs(c.chg - I[k].chg),
    });
  }
  const max = (f) => rows.reduce((a, r) => Math.max(a, r[f]), 0);
  return { rows, maxPrice: max('dPrice'), maxAtr: max('dAtr'), maxChg: max('dChg') };
}

const fmtNum = (v, d) => {
  if (v == null || !isFinite(v)) return '—';
  const s = Math.abs(v).toFixed(d), [ip, dp] = s.split('.');
  return (v < 0 ? '-' : '') + ip.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (dp ? '.' + dp : '');
};
const fmtPct = (v, d) => (v == null ? '—' : (v > 0 ? '+' : '') + Number(v).toFixed(d).replace('.', ',') + '%');

function rowHtml(m, attrs, firstCell) {
  const uc = m.used >= 100 ? '#ff5d6e' : m.used >= 70 ? '#f2b544' : '#25e6a4';
  const rl = m.pctl >= 70 ? 'Élevée' : m.pctl <= 30 ? 'Compress.' : 'Normale';
  const rc = m.pctl >= 70 ? 'b-r' : m.pctl <= 30 ? 'b-b' : 'b-n';
  const bar = '<td><div style="display:flex;align-items:center;gap:7px;justify-content:flex-end">'
    + '<span class="bar"><i style="width:' + Math.min(100, m.used).toFixed(1) + '%;background:linear-gradient(90deg,' + uc + '55,' + uc + ')"></i></span>'
    + '<b style="color:' + uc + ';min-width:38px;text-align:right">' + m.used.toFixed(0) + '%</b></div></td>';
  const reste = '<td>' + (m.used >= 100 ? '<span class="badge b-r">atteint</span>' : m.left.toFixed(0) + '%') + '</td>';
  return '<tr ' + attrs + '>' + firstCell
    + '<td>' + fmtNum(m.c, m.dec) + '</td>'
    + '<td class="' + (m.chg > 0 ? 'up' : m.chg < 0 ? 'dn' : 'fl') + '">' + fmtPct(m.chg, 2) + '</td>'
    + '<td>' + fmtNum(m.atr, m.dec) + '</td>' + bar + reste
    + '<td class="up">↑ ' + fmtNum(m.up, m.dec) + '</td>'
    + '<td class="dn">↓ ' + fmtNum(m.down, m.dec) + '</td>'
    + '<td>' + m.wk + '%</td>'
    + '<td><span class="badge ' + rc + '">' + rl + ' ' + m.pctl + '</span></td>'
    + '<td class="' + (m.m1 > 0 ? 'up' : m.m1 < 0 ? 'dn' : 'fl') + '">' + fmtPct(m.m1, 1) + '</td></tr>';
}

const ROW = /<tr data-k="([A-Z0-9]+)"([^>]*)>([\s\S]*?)<\/tr>/g;
let n = 0;
let out = html.replace(ROW, (all, k, attrs, inner) => {
  const m = I[k];
  if (!m) throw new Error('instrument absent du JSON : ' + k);
  const firstCell = /^[\s\S]*?<\/td>/.exec(inner)[0];
  n++;
  return rowHtml(m, ('data-k="' + k + '"' + attrs).trim(), firstCell);
});
if (n !== Object.keys(I).length) throw new Error('lignes réécrites ' + n + ' / ' + Object.keys(I).length);

// Bandeau : date de génération réelle du jeu de données
const g = P.generated_at || P.as_of || '';
const mm = g.slice(5, 7), dd = g.slice(8, 10), hh = g.slice(11, 13), mi = g.slice(14, 16);
if (dd) out = out.replace(/DONNÉES <b>[^<]*<\/b>/, 'DONNÉES <b>' + dd + '/' + mm + ' · ' + hh + ':' + mi + '</b>');


// ---------------------------------------------------------------------------
// Héro, puces, vue marché, mention de clôture : tout depuis le même JSON
// ---------------------------------------------------------------------------
const nameOf = (k) => (k === 'STOXX' ? 'STOXX 600' : k);
const keys = Object.keys(I);
const arr = keys.map((k) => ({ k, used: I[k].used, pctl: I[k].pctl, v: null }));
const hit = arr.filter((x) => x.used >= 100);
const comp = arr.filter((x) => x.pctl <= 30);
const high = arr.filter((x) => x.pctl >= 70);
const byUsed = arr.slice().sort((a, b) => b.used - a.used);
const lowArr = arr.slice().sort((a, b) => a.used - b.used);
const byPctl = arr.slice().sort((a, b) => b.pctl - a.pctl);
const worstPctl = arr.slice().sort((a, b) => a.pctl - b.pctl);
const pill = (x) => '<span class="pill">' + nameOf(x.k) + ' <b>' + x.v + '</b></span>';
const pills = (list) => list.map(pill).join('');
const fmtDot = (v, d) => (v == null ? '—' : (v > 0 ? '+' : '') + Number(v).toFixed(d) + '%');

function setKpi(n, valueHtml, dText, listHtml) {
  const at = out.indexOf('id="kv' + n + '"');
  if (at < 0) throw new Error('kv' + n + ' introuvable');
  const vStart = out.indexOf('>', at) + 1, vEnd = out.indexOf('</div>', vStart);
  out = out.slice(0, vStart) + valueHtml + out.slice(vEnd);
  const dOpen = '<div class="d">';
  const dAt = out.indexOf(dOpen, vStart), dS = dAt + dOpen.length, dE = out.indexOf('</div>', dS);
  out = out.slice(0, dS) + dText + out.slice(dE);
  const lOpen = '<div class="list">';
  const lAt = out.indexOf(lOpen, dE), lS = lAt + lOpen.length, lE = out.indexOf('</div>', lS);
  out = out.slice(0, lS) + listHtml + out.slice(lE);
}

const N = keys.length;
setKpi(1, hit.length + '<small>/' + N + '</small>',
  'sur ' + N + ' instruments, actifs ayant consommé 100 % de leur ATR 14 sur la dernière séance',
  pills(byUsed.slice(0, 3).map((x) => ({ k: x.k, v: x.used.toFixed(0) + '%' }))));
setKpi(2, Math.round(lowArr[0].used) + '<small>%</small>',
  "d'ATR utilisée par l'actif le plus calme sur " + N + ' instruments — ' + nameOf(lowArr[0].k),
  pills(lowArr.slice(0, 3).map((x) => ({ k: x.k, v: x.used.toFixed(0) + '%' }))));
setKpi(3, String(high.length),
  'sur ' + N + ' instruments, ATR dans le haut de son année (percentile ≥ 70)',
  pills(byPctl.slice(0, 3).map((x) => ({ k: x.k, v: x.pctl }))));
setKpi(4, String(comp.length),
  'sur ' + N + ' instruments, volatilité basse — terrain propice aux expansions de range',
  pills(worstPctl.slice(0, 3).map((x) => ({ k: x.k, v: x.pctl }))));

// Puces du héro
out = out.replace(/(<span class="chip">)[^<]*(ATR ATTEINTES<\/span>)/, '$1' + hit.length + '/' + N + ' $2');
out = out.replace(/(<span class="chip">)[^<]*(EN COMPRESSION<\/span>)/, '$1' + comp.length + ' $2');

// Vue marché : 14 cartes, prix / variation / ATR consommée
const MAP = { 'EUR/USD': 'EURUSD', 'GBP/USD': 'GBPUSD', 'USD/JPY': 'USDJPY', 'USD/CHF': 'USDCHF',
  'USD/CAD': 'USDCAD', 'AUD/USD': 'AUDUSD', 'NZD/USD': 'NZDUSD', 'XAU/USD': 'XAUUSD',
  'SPX': 'SPX', 'NDX': 'NDX', 'DJI': 'DJI', 'BTC/USD': 'BTCUSD', 'ETH/USD': 'ETHUSD', 'DXY': 'DXY' };
const OVCARD = /<div class="ovcard"><div class="ot"><b>([^<]+)<\/b><span class="[a-z]+">([^<]*)<\/span><\/div>([\s\S]*?)<div class="op">([^<]*)<i>([^<]*)<\/i><\/div><\/div>/g;
let cards = 0;
out = out.replace(OVCARD, (all, label, oldChg, svg, oldPrice, oldAtr) => {
  const m = I[MAP[label]];
  if (!m) return all;
  cards++;
  return '<div class="ovcard"><div class="ot"><b>' + label + '</b><span class="'
    + (m.chg > 0 ? 'up' : m.chg < 0 ? 'dn' : 'fl') + '">' + fmtDot(m.chg, 2) + '</span></div>'
    + svg + '<div class="op">' + Number(m.c).toFixed(m.dec) + '<i>' + m.used.toFixed(0) + '% ATR</i></div></div>';
});

// Mention de clôture (date = as_of du JSON)
const ao = (P.as_of || '').length >= 10 ? P.as_of : '';
const asFr = ao ? ao.slice(8, 10) + '/' + ao.slice(5, 7) : '—';
out = out.replace(/(<div class="meta" id="volAsOf">)[\s\S]*?(<\/div>)/,
  '$1Direct : majeurs, indices US, crypto · Clôture du ' + asFr + ' : croisés et autres indices$2');

// STOXX : la clé vient de ^STOXX, qui est le STOXX Europe 600
out = out.replace('<div>SX5E<span class="nm">Euro Stoxx 50</span></div>',
  '<div>STOXX 600<span class="nm">Europe 600</span></div>');
out = out.replace('<span class="bl">SX5E</span>', '<span class="bl">STOXX 600</span>');
if (/Euro Stoxx 50|SX5E/.test(out)) throw new Error('libellé Euro Stoxx 50 encore présent');

console.log('KPI', hit.length + '/' + N, '| comp', comp.length, '| high', high.length,
            '| marge', Math.round(lowArr[0].used) + '% ' + lowArr[0].k, '| cartes', cards, '| clôture', asFr);

fs.writeFileSync(OUT, out, 'utf8');

const v = verifyCrosses();
console.log('lignes réécrites :', n, '| octets :', Buffer.byteLength(out));
console.log('contrôle croisés : écart max prix', v.maxPrice.toFixed(3) + '%',
            '| ATR', v.maxAtr.toFixed(2) + '%', '| variation', v.maxChg.toFixed(3), 'pt');
const picks = ['EURJPY', 'EURCHF', 'CADJPY', 'GBPJPY', 'AUDJPY', 'CHFJPY'];
for (const k of picks) if (I[k]) {
  const c = crossFromLegs(k.slice(0, 3), k.slice(3));
  console.log('  ' + k + ' : JSON', I[k].c.toFixed(I[k].dec), '| formule', c.price.toFixed(I[k].dec),
              '| écart', (Math.abs(c.price - I[k].c) / I[k].c * 100).toFixed(3) + '%');
}
console.log('bandeau : DONNÉES', dd + '/' + mm, '·', hh + ':' + mi);
