export const fmt = (n) =>
  Number.isFinite(n) ? n.toLocaleString('ko-KR', { maximumFractionDigits: 3 }) : '미확인';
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
