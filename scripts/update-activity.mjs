#!/usr/bin/env node
// Regenera o calendário de atividade do README a partir do calendário público do GitHub.
// Sem dependências (Node 20+). Uso: node scripts/update-activity.mjs
//
// Segurança dos dados: se a busca falhar, vier vazia ou não fechar com o total do GitHub,
// o script sai com erro ANTES de gravar qualquer arquivo, e os SVGs anteriores ficam como estão.
import { readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const USER = 'ViniciusTamae';
const SOURCE = `https://github.com/users/${USER}/contributions`;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = join(ROOT, 'assets');
const README = join(ROOT, 'README.md');

const C = {
  bg: '#111117', border: '#34343e', paper: '#f2efe9', muted: '#b7b4b1', accent: '#d8cdfa',
  levels: ['#272532', '#3f3550', '#554764', '#8d78a8', '#c9b6ee'],
  glow: '#fff6ff', glowShadow: '#d6adff',
};
const SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, 'Cascadia Mono', Menlo, Consolas, 'Liberation Mono', monospace";
const MES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const MES_LONGO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r = (n) => Math.round(n * 100) / 100;
const fmt = (n) => n.toLocaleString('pt-BR');

class DataError extends Error {}

export async function fetchCalendar() {
  let html;
  try {
    const res = await fetch(SOURCE, {
      headers: { 'User-Agent': 'profile-readme-activity-updater', Accept: 'text/html' },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new DataError(`GitHub respondeu ${res.status} ${res.statusText}`);
    html = await res.text();
  } catch (e) {
    throw e instanceof DataError ? e : new DataError(`Falha ao buscar ${SOURCE}: ${e.message}`);
  }
  return parseCalendar(html);
}

const attr = (tag, name) => (tag.match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1];

export function parseCalendar(html) {
  if (!html || html.length < 1000) throw new DataError('Resposta vazia do calendário público.');
  const counts = new Map();
  for (const m of html.matchAll(/<tool-tip\b([^>]*)>([^<]*)<\/tool-tip>/g)) {
    const target = attr(m[1], 'for');
    if (!target || !target.startsWith('contribution-day-component-')) continue;
    const text = m[2].trim();
    const n = /^No contributions/i.test(text) ? 0 : Number((text.match(/^([\d,]+)\s+contributions?\b/i) || [])[1]?.replace(/,/g, ''));
    if (!Number.isFinite(n)) throw new DataError(`Dica de dia não reconhecida: "${text}"`);
    counts.set(target, n);
  }
  const days = [];
  for (const m of html.matchAll(/<td\b[^>]*\bdata-date="[^"]*"[^>]*>/g)) {
    const tag = m[0];
    const id = attr(tag, 'id') || '';
    const pos = id.match(/^contribution-day-component-(\d+)-(\d+)$/);
    const date = attr(tag, 'data-date');
    const level = Number(attr(tag, 'data-level'));
    if (!pos || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !(level >= 0 && level <= 4)) throw new DataError(`Dia mal formado: ${tag.slice(0, 160)}`);
    if (!counts.has(id)) throw new DataError(`Dia ${date} sem contagem.`);
    days.push({ date, row: Number(pos[1]), col: Number(pos[2]), level, count: counts.get(id) });
  }
  if (days.length < 300) throw new DataError(`Calendário vazio ou incompleto (${days.length} dias).`);
  const totalMatch = html.match(/<h2[^>]*>\s*([\d,]+)\s+contributions?\s+in the last year\s*<\/h2>/i);
  if (!totalMatch) throw new DataError('Total anual não encontrado na página.');
  const total = Number(totalMatch[1].replace(/,/g, ''));
  const sum = days.reduce((a, d) => a + d.count, 0);
  if (sum !== total) throw new DataError(`Soma dos dias (${sum}) diferente do total do GitHub (${total}).`);
  if (total === 0) throw new DataError('Calendário veio sem nenhuma contribuição; mantendo o SVG anterior.');
  days.sort((a, b) => a.col - b.col || a.row - b.row);
  const cols = Math.max(...days.map((d) => d.col)) + 1;
  return { days, total, cols, first: days[0].date, last: days.at(-1).date };
}

const dateBR = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MES[m - 1].toLowerCase()}. ${y}`;
};

function activeMonthsText(days) {
  const seen = [];
  for (const d of days) {
    if (!d.count) continue;
    const [y, m] = d.date.split('-').map(Number);
    const k = `${y}-${m}`;
    if (!seen.some((s) => s.k === k)) seen.push({ k, y, m });
  }
  if (!seen.length) return '';
  const byYear = new Map();
  for (const s of seen) byYear.set(s.y, [...(byYear.get(s.y) || []), MES_LONGO[s.m - 1]]);
  const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} e ${a.at(-1)}` : a[0]);
  return [...byYear].map(([y, ms]) => `${list(ms)} de ${y}`).join('; ');
}

export function describe(cal) {
  const months = activeMonthsText(cal.days);
  return `Calendário público de contribuições de ${USER}: ${fmt(cal.total)} contribuições no último ano, atualizado em ${dateBR(cal.last)}.` +
    (months ? ` Dias ativos em ${months}.` : '');
}

// Rótulos de mês: na coluna que contém o dia 1; a primeira coluna só ganha rótulo se houver espaço.
function monthLabels(days, c0, c1) {
  const labels = [];
  for (const d of days) {
    if (d.col < c0 || d.col > c1) continue;
    if (d.date.endsWith('-01')) labels.push({ col: d.col, m: Number(d.date.slice(5, 7)) });
  }
  labels.sort((a, b) => a.col - b.col);
  const firstDay = days.find((d) => d.col === c0);
  if (firstDay && !(labels[0]?.col === c0) && (labels[0]?.col ?? Infinity) - c0 >= 3) {
    labels.unshift({ col: c0, m: Number(firstDay.date.slice(5, 7)) });
  }
  return labels;
}

// Variantes por largura da coluna do README. stacked: duas faixas de semanas e data em linha própria.
// small: textos menores (só a variante de 300).
const VARIANTS = [
  { suffix: '', w: 850, pad: 40, stacked: false, small: false },
  { suffix: '-medium', w: 620, pad: 32, stacked: false, small: false },
  { suffix: '-narrow', w: 440, pad: 24, stacked: true, small: false },
  { suffix: '-mobile', w: 300, pad: 16, stacked: true, small: true },
];

function render(cal, { v, animated }) {
  const { w, pad } = v;
  const stacked = v.stacked;
  const half = Math.ceil(cal.cols / 2);
  const bands = stacked ? [[0, half - 1], [half, cal.cols - 1]] : [[0, cal.cols - 1]];
  const bandCols = stacked ? half : cal.cols;
  const pitch = r(Math.min(14.5, (w - 2 * pad + 3) / bandCols));
  const cell = r(pitch * 0.79);
  const monthFs = 12;
  const out = [];
  let y = stacked ? 30 : 38;
  out.push(`<text class="hd" x="${pad}" y="${y}">ATIVIDADE NO GITHUB</text>`);
  y += stacked ? 30 : 34;
  out.push(`<text class="tot" x="${pad}" y="${y}">${fmt(cal.total)} contribuições</text>`);
  if (stacked) {
    y += 22;
    out.push(`<text class="mut" x="${pad}" y="${y}">Atualizado em ${dateBR(cal.last)}</text>`);
  } else {
    out.push(`<text class="mut" x="${w - pad}" y="${y}" text-anchor="end">Recorte público · atualizado em ${dateBR(cal.last)}</text>`);
  }
  // Onda: dias ativos acendem um a um em ordem de coluna (semana) e depois linha (dia).
  const active = cal.days.filter((d) => d.count > 0);
  const step = Math.min(105, Math.floor(3000 / Math.max(active.length, 1)));
  const glowMs = 720;
  const cycle = Math.max(7000, active.length * step + glowMs + 4000);
  const delayOf = new Map(active.map((d, i) => [d.date, 600 + i * step]));
  y += stacked ? 20 : 30;
  for (const [c0, c1] of bands) {
    const mY = y + monthFs;
    for (const l of monthLabels(cal.days, c0, c1)) {
      out.push(`<text class="mo" x="${r(pad + (l.col - c0) * pitch)}" y="${mY}">${MES[l.m - 1]}</text>`);
    }
    const gy = mY + 8;
    const cells = [], glows = [];
    for (const d of cal.days) {
      if (d.col < c0 || d.col > c1) continue;
      const x = r(pad + (d.col - c0) * pitch), yy = r(gy + d.row * pitch);
      cells.push(`<rect class="l${d.level}" x="${x}" y="${yy}" width="${cell}" height="${cell}" rx="2"/>`);
      const delay = delayOf.get(d.date);
      // Camada de brilho por cima do dia ativo: invisível em repouso e com movimento reduzido.
      if (animated && delay != null) glows.push(`<rect class="gl" x="${x}" y="${yy}" width="${cell}" height="${cell}" rx="2" style="animation-delay:${delay}ms"/>`);
    }
    out.push(`<g>${cells.join('')}</g>`);
    if (glows.length) out.push(`<g>${glows.join('')}</g>`);
    y = gy + 7 * pitch + (stacked ? 18 : 0);
  }
  // Legenda
  const ly = y + (stacked ? 4 : 22);
  const sq = v.small ? 10 : 11, gap = 4;
  const legendW = 5 * sq + 4 * gap;
  const lx = w - pad - legendW - 34;
  out.push(`<text class="lg" x="${lx - 6}" y="${ly + sq - 1}" text-anchor="end">Menos</text>`);
  C.levels.forEach((c, i) => out.push(`<rect x="${lx + i * (sq + gap)}" y="${ly}" width="${sq}" height="${sq}" rx="2" fill="${c}"/>`));
  out.push(`<text class="lg" x="${lx + legendW + 6}" y="${ly + sq - 1}">Mais</text>`);
  const h = Math.ceil(ly + sq + (stacked ? 20 : 26));
  const glowAt = r((glowMs / 2 / cycle) * 100), glowEnd = r((glowMs / cycle) * 100);
  const css = `
.hd{font:600 ${v.small ? 12 : 13}px ${MONO};letter-spacing:.07em;fill:${C.accent}}
.tot{font:700 ${v.small ? 15 : 16}px ${SANS};fill:${C.paper}}
.mut{font:${v.small ? 12 : 13}px ${SANS};fill:${C.muted}}
.mo{font:${monthFs}px ${SANS};fill:${C.muted}}
.lg{font:12px ${SANS};fill:${C.muted}}
${C.levels.map((c, i) => `.l${i}{fill:${c}}`).join('')}
${animated ? `.gl{fill:${C.glow};opacity:0;filter:drop-shadow(0 0 2px ${C.glowShadow})}
@media (prefers-reduced-motion:no-preference){
.gl{animation:wave ${cycle}ms ease-in-out infinite}
@keyframes wave{0%,${glowEnd}%,100%{opacity:0}${glowAt}%{opacity:1}}
}` : ''}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="t">
<title id="t">${esc(describe(cal))}</title>
<style>${css}</style>
<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="6" fill="${C.bg}" stroke="${C.border}"/>
${out.join('\n')}
</svg>
`;
}

export function renderAll(cal) {
  const files = {};
  for (const v of VARIANTS) {
    files[`activity${v.suffix}.svg`] = render(cal, { v, animated: true });
    files[`activity${v.suffix}-static.svg`] = render(cal, { v, animated: false });
  }
  return files;
}

// Atualiza o texto alternativo das imagens entre os marcadores do README, se existirem.
function updateReadmeAlt(text, alt) {
  const re = /(<!-- atividade:inicio -->[\s\S]*?<img\b[^>]*\balt=")[^"]*("[\s\S]*?<!-- atividade:fim -->)/;
  return re.test(text) ? text.replace(re, `$1${esc(alt)}$2`) : null;
}

async function main() {
  const cal = await fetchCalendar();
  const files = renderAll(cal);
  for (const [name, svg] of Object.entries(files)) {
    if (!svg.startsWith('<svg') || !svg.includes('</svg>') || /<script|href="http/i.test(svg)) throw new DataError(`SVG gerado inválido: ${name}`);
  }
  const writes = Object.entries(files).map(([name, svg]) => [join(ASSETS, name), svg]);
  if (existsSync(README)) {
    const next = updateReadmeAlt(readFileSync(README, 'utf8'), describe(cal));
    if (next == null) console.warn('Aviso: marcadores de atividade não encontrados no README; alt não atualizado.');
    else writes.push([README, next]);
  }
  // Grava em arquivos temporários e só então substitui: ou troca tudo, ou nada.
  for (const [path, content] of writes) writeFileSync(`${path}.tmp`, content);
  for (const [path] of writes) renameSync(`${path}.tmp`, path);
  console.log(`OK: ${cal.total} contribuições, ${cal.days.length} dias (${cal.first} a ${cal.last}).`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(`ERRO: ${e.message}\nOs SVGs anteriores foram mantidos.`);
    process.exit(1);
  });
}
