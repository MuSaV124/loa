export const fmt = (n) =>
  Number.isFinite(n) ? n.toLocaleString('ko-KR', { maximumFractionDigits: 3 }) : '미확인';
// Classify the same rounded whole-gold value the user sees.
const costBands = [
  {max:50_000_000, grade:'최하', label:'5천만 이하'},
  {max:100_000_000, grade:'중', label:'1억 이하'},
  {max:1_000_000_000, grade:'상', label:'10억 이하'},
  {max:4_999_999_999, grade:'최상', label:'50억 미만'},
  {max:Infinity, grade:'에스더', label:'50억 이상'},
];

export function expectedGold(value) {
  if (!Number.isFinite(value) || value < 0) return '시세 미확인';
  const amount = Math.round(value);
  const {grade,label} = costBands.find(band=>amount<=band.max);
  return `<span class="evGold" data-cost-grade="${grade}" title="${grade} · ${label}">${fmt(amount)} G</span>`;
}

export const costLegend = costBands.map(({grade,label})=>
  `<span data-cost-grade="${grade}" title="${grade}"><i aria-hidden="true"></i><span class="srOnly">${grade} </span>${label}</span>`
).join('');

export const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  );
export const note = (text) => `<p class="hint">${text}</p>`;
export const tags = (items) =>
  items.length
    ? `<div class="p2Tags">${items.map((x) => '<span>' + esc(x) + '</span>').join('')}</div>`
    : note('확인된 항목이 없습니다.');

// An unknown additive orb permits a comparison only. Label the zero-orb scenario explicitly.
export function powerGainText(result, power) {
  const points = result?.relative ? Math.round(power * result.percent) / 100 : result?.gain;
  if (!Number.isFinite(points)) return '—';
  return (result.relative ? '약 ' : '') + (points > 0 ? '+' : '') + fmt(points) + '점';
}
