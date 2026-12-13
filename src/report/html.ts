import { createHash } from 'node:crypto';
import { keyLabel, percent, usd } from '../analysis/summary.js';
import { WASTE_RULES, type Dimension } from '../analysis/index.js';
import { dimensionGrid, filterText, wasteGrid, type Grid } from './table.js';
import type { ReportData } from './model.js';

const style = `
*{box-sizing:border-box}
body{margin:auto;max-width:1140px;padding:3vw;background:#f4f6fa;color:#172842;font:16px/1.5 system-ui,sans-serif}
h1,h2,h3,p{margin:0 0 .6em}h1{letter-spacing:-.04em}p{color:#425573}
section{background:white;border:1px solid #dbe2ed;border-radius:14px;padding:clamp(14px,3vw,30px);margin:22px 0}
dl,.rules{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}
dl div,.callout{background:#f2f6fb;border-radius:8px;padding:16px;overflow-wrap:anywhere}
dt{font-size:.85rem;color:#425573}dd{font-size:1.25rem;margin:0;font-weight:650;font-variant-numeric:tabular-nums}
dl div:last-child{grid-column:1/-1}dl div:last-child dd,.callout{font-size:.9rem}
.callout{border-left:4px solid #d75827}.scroll{overflow:auto;margin-top:22px}
table{border-collapse:collapse;width:100%;font:14px/1.5 ui-monospace,monospace}
td,th{padding:10px;text-align:left;border-bottom:1px solid #e3e9f2;white-space:pre}
.num{text-align:right}th{background:#162942}button{cursor:pointer;color:white;background:none;border:none;font:inherit}
button:hover{text-decoration:underline}[aria-sort=ascending] button:after{content:" ↑"}[aria-sort=descending] button:after{content:" ↓"}
.fold{font-weight:bold}tbody tr:hover,.fold{background:#f2f6fb}
.chart{width:100%;max-width:680px;display:block}.cost{fill:#127570}.waste{fill:#d75827}
text{fill:#172842;font:12px monospace}.legend{font-size:.85rem}.legend b{color:#127570}.legend strong{color:#ac4018}
`;

const script = `(() => {
  for (const button of document.querySelectorAll('button[data-col]')) {
    button.addEventListener('click', () => {
      const table = button.closest('table');
      const head = button.closest('th');
      const up = head.getAttribute('aria-sort') !== 'ascending';
      for (const th of table.querySelectorAll('th')) th.setAttribute('aria-sort', 'none');
      head.setAttribute('aria-sort', up ? 'ascending' : 'descending');
      const body = table.tBodies[0];
      const fold = body.querySelector('.fold');
      const rows = Array.from(body.rows).filter(row => row !== fold);
      const value = row => {
        const v = row.cells[button.dataset.col].dataset.v;
        return button.dataset.type === 'num' ? BigInt(v) : v;
      };
      rows.sort((a, b) => {
        const x = value(a), y = value(b);
        return (x < y ? -1 : x > y ? 1 : 0) * (up ? 1 : -1);
      });
      for (const row of rows) body.insertBefore(row, fold);
    });
  }
})();`;

function hash(text: string) {
  return "'sha256-" + createHash('sha256').update(text).digest('base64') + "'";
}
const policy = `default-src 'none'; style-src ${hash(style)}; script-src ${hash(script)}; base-uri 'none'; form-action 'none'`;
export function cspOf(html: string) {
  const match = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
  if (!match) throw new Error('Missing report policy');
  return match[1]!;
}

// Keep URL and attribute-like label fragments inert even in the serialized source.
function esc(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
    .replaceAll('//', '&#47;/').replace(/(?:javascript|data|vbscript):/gi, v => v.slice(0, -1) + '&#58;')
    .replace(/@import/gi, v => '&#64;' + v.slice(1)).replace(/url\s*\(/gi, v => v.slice(0, -1) + '&#40;')
    .replace(/\b(?:on[a-z]+|style|src|href|srcset|action|formaction|data|poster)\s*=/gi, v => v.slice(0, -1) + '&#61;');
}

function table(id: string, { header, rows, folded }: Grid) {
  if (!rows.length) return '<p class="empty">none</p>';
  const head = header.map((name, i) => `<th scope="col" aria-sort="none"><button type="button" data-col="${i}" data-type="${rows[0]![i]!.numeric ? 'num' : 'text'}">${name}</button></th>`);
  const body = rows.map((row, i) => {
    const cells = row.map(c => `<td${c.numeric ? ' class="num"' : ''} data-v="${esc(c.sort)}">${esc(c.text)}</td>`);
    return `<tr${folded && i === rows.length - 1 ? ' class="fold"' : ''}>${cells.join('')}</tr>`;
  });
  return `<div class="scroll"><table class="sortable" id="t-${id}"><thead><tr>${head.join('')}</tr></thead><tbody>${body.join('\n')}</tbody></table></div>`;
}

function chart(r: ReportData, dim: Dimension) {
  const rows = r.groups[dim].slice(0, 10);
  if (!rows.length) return '';
  const max = rows[0]!.nano;
  const width = (n: bigint) => max ? n * 300n / max : 0n;
  const title = `Cost by ${dim} (top ${rows.length})`;
  const bars = rows.map((g, i) => {
    const y = i * 40;
    return `<text x="0" y="${y + 13}">${esc(keyLabel(dim, g.key))}</text>
<rect class="cost" x="0" y="${y + 19}" width="${width(g.nano)}" height="10"/>
<rect class="waste" x="0" y="${y + 19}" width="${width(g.wasteNano)}" height="10"/>`;
  });
  return `<p class="legend"><b>Estimated cost</b> including <strong>flagged waste</strong> · top ${rows.length}</p>
<svg class="chart" role="img" aria-label="${title}" viewBox="0 0 610 ${rows.length * 40}">
<title>${title}</title>
${bars.join('\n')}
</svg>`;
}

const explanations = {
  'abandoned-session': 'The session ended on a branch without a matching later commit or pull request.',
  retry: 'Similar usage repeated within two minutes in the same session.',
  'cache-miss': 'Recently cached context appears to have been billed again at a higher rate.',
};

export function renderHtml(r: ReportData) {
  const t = r.totals;
  const summary = [
    ['Events', t.events], ['Tokens', t.tokens], ['Estimated cost (USD)', usd(t.nano)],
    ['Unpriced events', t.unpriced], ['Waste events', t.wasteEvents],
    ['Waste (USD)', `${usd(t.wasteNano)} (${percent(t.wasteNano, t.nano)}%)`], ['Filters', filterText(r.filters)],
  ].map(([name, value]) => `<div><dt>${name}</dt><dd>${esc(String(value))}</dd></div>`);
  const rules = WASTE_RULES.map(rule => {
    const s = r.rules[rule];
    return `<div class="callout" data-rule="${rule}"><h3>${rule}</h3><p>events ${s.events}, sessions ${s.sessions}, tokens ${s.tokens}, USD ${usd(s.nano)}</p><p>${explanations[rule]}</p></div>`;
  });
  const sections = (['branch', 'pr', 'role', 'tool'] as const).map(d =>
    `<section id="${d}"><h2>By ${d === 'pr' ? 'PR' : d}</h2>
${chart(r, d)}
${table(d, dimensionGrid(r, d, 100))}
</section>`);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>agent-ledger report</title>
<style>${style}</style>
</head>
<body>
<h1>agent-ledger report</h1>
<p class="note">Pricing version ${r.pricing.version} · ${r.pricing.asOf}. Waste flags are heuristics, not proof.</p>
<section id="summary"><h2>Summary</h2><dl>${summary.join('\n')}</dl></section>
<section id="waste"><h2>Waste</h2><p>Use these estimates to investigate potential savings.</p>
<div class="rules">${rules.join('\n')}</div>
${table('waste', wasteGrid(r))}
</section>
${sections.join('\n')}
<script>${script}</script>
</body>
</html>
`;
}
