import { powerGainText } from './view-helpers.js';
import { engravingIcon } from './engraving-icons.js';
import { baseline, candidates, groupedCandidates, evaluate, compareGrowth } from './upgrade.js';
import { cachedPrice, marketPrice } from './market-price.js';

const fmt = (n, d = 2) =>
  Number.isFinite(n) ? n.toLocaleString('ko-KR', { maximumFractionDigits: d }) : '—';
const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const categoryName = kind => kind === '마력 주입' ? '위상 상승' : kind;
function actionName(row) {
  const name = row.name.replace(/ 외 [0-9]+개$/, '');
  return row.kind === '각인' ? name.replace(/^[0-9]+ · /, '') : name;
}
// Bundles retain their real slots, including both earrings and both rings.
function guideIcons(row, data, showSkill = false) {
  const name = actionName(row);
  let urls;
  if (row.kind === '각인') {
    urls = [engravingIcon(name)];
  } else if (row.kind === '보석') {
    const skill = data.skills?.find(s => s.Name === name.replace(/ · (피해|가속)$/, ''));
    const gem = name.endsWith('피해') ? skill?.DamageGem : skill?.HasteGem;
    urls = showSkill ? [skill?.Icon, gem?.Icon] : [gem?.Icon || skill?.Icon];
  } else {
    urls = (row.members ?? [name]).map(label => {
      const slot = label.split(' ')[0];
      const index = Number(label.match(/^(?:반지|귀걸이) (\d+)/)?.[1] || 1) - 1;
      return data.equipment?.filter(e => e.Type === slot)[index]?.Icon;
    });
  }
  return [...new Set(urls.filter(url => /^https:\/\//.test(url)))].slice(0, 2);
}

function recommendationArt(row, data) {
  const images = guideIcons(row, data, true).map(url => '<img alt="" src="' + esc(url) + '">');
  return '<span class="upArt' + (row.kind === '보석' ? ' upGemArt' : '') + '" aria-hidden="true" data-fallback="' +
    esc(categoryName(row.kind).slice(0, 2)) + '">' + images.join('') + '</span>';
}

function guideRoute(rows, data, selected, power) {
  const groups = new Map();
  for (const row of rows.filter(r => Number.isFinite(r.efficiency) && r.percent > 0)
    .sort((a, b) => a.efficiency - b.efficiency || b.percent - a.percent)) {
    const slot = row.name.split(' ')[0];
    const [icon] = guideIcons(row, data);
    const key = row.kind === '옵션 변환' ? row.group + ' 옵션' : categoryName(row.kind);
    if (!groups.has(key)) groups.set(key, []);
    const group = groups.get(key);
    group.push(`<button type="button" data-piece="${row.id}" aria-pressed="${selected.has(row.id)}"
      title="${esc(row.name)} · ${esc(row.step)} · ${powerGainText(row, power)} · ${fmt(row.gold,0)} G">
      ${icon ? '<img alt="" src="' + esc(icon) + '">' : '<b>' + esc(slot) + '</b>'}
      <i>${group.length + 1}</i><span>${esc(row.kind === '보석' ? row.name : row.kind === '각인' ? row.name.split(' · ')[1] : row.name.split(' · ')[0].replace(' 위상',''))}</span>${row.kind === "보석" ? `<span class="gemStep">Lv.${esc(row.step)}</span>` : row.kind === "마력 주입" ? `<span class="gemStep">${esc(row.step.split(" · ")[0])}</span>` : ""}</button>`);
  }
  return [...groups].map(([key, entries]) => `<div class="guideLine"><b>${esc(key)}</b><div>${entries.join('')}</div></div>`).join('');
}

export function mountUpgrades(root, data) {
  const title = '<h2>스펙업 가이드</h2>';
  if (!data || data.part2.legacy) {
    root.innerHTML = title + '<p class="hint">장비별 추천은 2부 캐릭터만 지원합니다.</p>';
    return;
  }
  const base = baseline(data);
  if (!(base.power > 0)) {
    root.innerHTML = title + '<p>공식 전투력을 확인할 수 없습니다.</p>';
    return;
  }
  const pieces = candidates(data);
  const withIds = (list) => list.map((c, id) => ({ ...c, id }));
  const modes = { bundle: withIds(groupedCandidates(pieces)), piece: withIds(pieces) };
  const selections = { bundle: new Set(), piece: new Set() };
  let rows = modes.bundle,
    selected = selections.bundle;
  const prices = new Map(pieces.flatMap(r => (r.needs ?? []).map(([key]) => [key, null])));

  const raids = [
    ['지평의 성당', 1000, 2350, 3900],
    ['세르카', 1250, 2650, 4400, 6900],
    ['벨가르딘', 2000, 3400, 5700, 8800],
  ];
  const difficulties = ['노말', '하드', '마스터', '나이트메어'];
  let target = NaN,
    raid = '',
    category = '';
  root.innerHTML = `
    <div class="upHeader">
      ${title}
      <label class="upTarget">목표 전투력<input id="upTarget" data-key="target" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="직접 입력"></label>
      <output id="upTargetStatus" for="upTarget" hidden></output>
      <div class="upSections" role="group" aria-label="스펙업 가이드 메뉴">
        <button type="button" aria-controls="upRecommendations" aria-pressed="true">추천 순위</button>
        <button type="button" aria-controls="upSettings" aria-pressed="false">목표와 예산</button>
      </div>
    </div>
    <div id="upLoading" role="status"></div>
    <div id="upFilters">
      <h3 id="upTopTitle"></h3>
      <select id="upMode" aria-label="비교 단위"><option value="bundle">묶음 비교</option><option value="piece">부위별 비교</option></select>
      <select id="upFilter" aria-label="성장 항목"><option value="">전체 항목</option>${[...new Set(rows.map((x) => x.kind))].map((k) => `<option value="${k}">${categoryName(k)}</option>`).join('')}</select>
    </div>
    <div id="upRecommendations">
      <div id="upTop"></div>
      <details id="upPaths"><summary>부위별 추천 순서</summary><div id="upPathRows"></div>
        <a data-route href="/market?category=scroll" class="scrollLink">주문서 최저가 비교 →</a>
      </details>
    </div>
    <div id="upSettings" class="planBox" hidden>
      <label>보유 골드<input id="upBudget" type="number" min="0" placeholder="선택 비용과 비교"></label>
      <p id="upRemaining" role="status"></p>
      <div class="goalBar">
        <div role="status"><small id="upSource"></small><strong id="upGap"></strong>
          <progress id="upProgress" aria-label="목표 전투력 달성률" max="100" value="0"></progress></div>
        <button type="button" id="upClear">선택 해제</button>
      </div>
      <div class="raidTitle"><strong>레이드 입장 목표</strong><small>난이도를 누르면 목표에 반영됩니다.</small></div>
      <div id="upRaids">${raids.map(([name, ...values]) => `<div class="raidLine"><strong>${name}</strong>${values.map((v, i) => `<button type="button" data-power="${v}" aria-pressed="false" aria-label="${name} ${difficulties[i]} ${fmt(v)}"><span>${difficulties[i]}</span>${fmt(v)}</button>`).join('')}</div>`).join('')}</div>
    </div>
    <div id="upDock" hidden>
      <div id="upTotals" aria-live="polite"></div>
      <button id="upBack" type="button">실행 취소</button><button id="upForward" type="button">다시 실행</button>
    </div>`;
  const find = (id) => root.querySelector('#up' + id);
  find('Paths').ontoggle = () => { if (find('Paths').open) draw(); };
  find('PathRows').onclick = event => {
    const button = event.target.closest('button[data-piece]');
    if (!button) return;
    const id = Number(button.dataset.piece);
    if (rows !== modes.piece) {
      find('Mode').value = 'piece';
      find('Mode').onchange({target:find('Mode')});
    }
    rememberSelection();
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
    draw();
    find('PathRows').querySelector('[data-piece="' + id + '"]')?.focus({preventScroll:true});
  };
  const sections = root.querySelectorAll('.upSections button');
  for (const button of sections) {
    button.onclick = () => {
      for (const tab of sections) {
        tab.setAttribute('aria-pressed', String(tab === button));
        root.querySelector('#' + tab.getAttribute('aria-controls')).hidden = tab !== button;
      }
      draw();
    };
  }
  find('Top').addEventListener('error', event => {
    if (event.target.matches('.upArt img')) event.target.remove();
  }, true);
  find('Top').onclick = (event) => {
    const button = event.target.closest('button[data-recommend]');
    if (!button) return;
    const id = Number(button.dataset.recommend);
    rememberSelection();
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
    draw();
    find('Top')
      .querySelector('[data-recommend="' + id + '"]')
      ?.focus({ preventScroll: true });
  };
  find('Budget').oninput = draw;
  const historyByMode = new Map(Object.values(selections).map((set) => [set, { undo: [], redo: [] }]));
  function rememberSelection() {
    const { undo, redo } = historyByMode.get(selected);
    undo.push([...selected]);
    if (undo.length > 50) undo.shift();
    redo.length = 0;
  }
  function restore(from, to) {
    const history = historyByMode.get(selected);
    if (!history[from].length) return;
    history[to].push([...selected]);
    selected.clear();
    for (const id of history[from].pop()) selected.add(id);
    draw();
  }
  find('Back').onclick = () => restore('undo', 'redo');
  find('Forward').onclick = () => restore('redo', 'undo');
  function draw() {
    const relative = Number.isNaN(base.orb);
    const units = Object.fromEntries(prices);
    const comparison = rows.map(r => evaluate(base, r, units));
    const picks = comparison.filter((r) => selected.has(r.id));
    const result = picks.every((r) => r.change)
      ? compareGrowth(
          base,
          picks.map((r) => r.change),
        )
      : null;
    const paid = picks.every((r) => r.gold !== null) ? picks.reduce((s, r) => s + r.gold, 0) : null;
    const { undo, redo } = historyByMode.get(selected);
    find('Dock').hidden = !picks.length && !redo.length && !undo.length;
    find('Forward').hidden = !redo.length;
    find('Back').hidden = !undo.length;
    const expected = result?.relative ? '보주 점수 필요' : result
      ? fmt(result.after) + (result.upperGain > result.gain ? ' ~ ' + fmt(base.power + result.upperGain) : '')
      : '미확인';
    find('Totals').innerHTML = picks.length
      ? `<span>선택 ${picks.length}개 · ${paid === null ? '비용 미확인' : fmt(paid, 0) + ' G'}</span>
         <strong>예상 전투력 ${expected} <b>${powerGainText(result, base.power)}</b></strong>`
      : '선택 0개';
    for (const button of find('Raids').querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.ariaLabel === raid));
    }
    find('Source').textContent = raid || (target > 0 ? '직접 입력' : '목표 설정');
    find('Progress').hidden = !((!picks.length || result?.after) && target > 0);
    find('Progress').value =
      target > 0 ? Math.min(100, (100 * (picks.length ? (result?.after ?? 0) : base.power)) / target) : 0;
    const power = picks.length ? result?.after : base.power;
    find('Gap').textContent = !(target > 0)
      ? '전투력을 입력하거나 레이드를 선택하세요.'
      : !power
        ? '보주와 공격력 기준값을 확인하세요.'
        : power >= target
          ? (picks.length ? '목표 달성 예상' : '전투력 충족') + ' · 여유 ' + fmt(power - target)
          : '추가 ' + fmt(target - power) + ' 필요 · ' + fmt(((target - power) * 100) / power, 2) + '%';
    const status = find('TargetStatus');
    status.hidden = !(target > 0) || !find('Settings').hidden;
    status.textContent = status.hidden ? '' : !power ? '전투력 미확인' :
      power >= target ? (picks.length ? '목표 달성 예상' : '목표 충족') : fmt(target - power) + '점 부족';
    const ranked = comparison
      .filter((r) => !category || category === r.kind)
      .sort(
        (a, b) =>
          (a.efficiency ?? Infinity) - (b.efficiency ?? Infinity) ||
          (a.efficiency === 0 && b.efficiency === 0 ? b.percent - a.percent : 0),
      );
    ranked.forEach((r, i) => {
      r.rank = i && r.efficiency === ranked[i - 1].efficiency ? ranked[i - 1].rank : i + 1;
      r.tied =
        r.efficiency !== null &&
        (ranked[i - 1]?.efficiency === r.efficiency || ranked[i + 1]?.efficiency === r.efficiency);
    });
    const paths = find('PathRows');
    if (find('Paths').open) {
      const offsets = [...paths.querySelectorAll('.guideLine > div')].map(el => el.scrollLeft);
      const bySlot = modes.piece.map(r => evaluate(base, r, units));
      paths.innerHTML = guideRoute(bySlot, data, selections.piece, base.power) ||
        '<p class="hint">비용과 효과가 확인된 부위가 없습니다.</p>';
      paths.querySelectorAll('.guideLine > div').forEach((el,i) => { el.scrollLeft = offsets[i] || 0; });
    }
    find('Filters').hidden = !find('Settings').hidden;
    const recommendations = ranked.filter((r) => Number.isFinite(r.efficiency) && r.percent > 0).slice(0, 5);
    find('TopTitle').textContent = (relative ? '보주 0점 가정 · ' : '') +
      '전투력 1점당 골드가 적은 순';
    find('Top').innerHTML = recommendations.map(r => {
      const name = actionName(r);
      const kind = categoryName(r.kind);
      const detail = [name.includes(kind) ? '' : kind, r.step].filter(Boolean).join(' · ');
      const rank = (r.tied ? '공동 ' : '') + r.rank + '위';
      return `<button type="button" data-recommend="${r.id}" aria-pressed="${selected.has(r.id)}">
        <span class="upRankNo${r.rank===1?' first':''}"><span class="srOnly">${rank}</span><span aria-hidden="true">${r.rank}</span></span>
        ${recommendationArt(r, data)}
        <span class="upName"><strong>${esc(name)}</strong><small>${esc(detail)}${r.requirement ? '<span class="upNeed">' + esc(r.requirement) + '</span>' : ''}</small></span>
        <span class="upCost">${fmt(r.gold, 0)} G</span>
        <b>${powerGainText(r, base.power)}</b>
        <span class="upCheck" aria-hidden="true"></span>
      </button>`;
    }).join('') || '<p class="hint">현재 추천 가능한 항목이 없습니다.</p>';
    const budget = find('Budget').valueAsNumber;
    const balance = !(budget >= 0)
      ? ''
      : paid === null
        ? '선택 비용 미확인'
        : (paid > budget ? '부족 ' : '잔여 ') + fmt(Math.abs(budget - paid), 0) + ' G';
    find('Remaining').textContent = balance;
  }
  find('Target').oninput = () => {
    target = find('Target').valueAsNumber;
    raid = '';
    draw();
  };
  find('Raids').onclick = (e) => {
    const button = e.target.closest('button[data-power]');
    if (!button) return;
    raid = button.ariaLabel;
    target = Number(button.dataset.power);
    find('Target').value = target;
    draw();
  };
  find('Mode').onchange = (e) => {
    rows = modes[e.target.value];
    selected = selections[e.target.value];
    const filter = find('Filter');
    filter.replaceChildren(
      new Option('전체 항목', ''),
      ...[...new Set(rows.map((r) => r.kind))].map((k) => new Option(categoryName(k), k)),
    );
    category = '';
    draw();
  };
  find('Filter').onchange = (e) => {
    category = e.target.value;
    draw();
  };
  find('Clear').onclick = () => {
    if (selected.size) rememberSelection();
    selected.clear();
    draw();
  };
  // The market client queues requests and shares cached prices with the simulator.
  let generation = 0;
  async function refresh() {
    const current = ++generation;
    const missing = [];
    for (const name of prices.keys()) {
      const item = cachedPrice(name)?.item;
      prices.set(name, item ? item.price / item.bundleCount : null);
      if (!item) missing.push(name);
    }
    const loading = find('Loading');
    loading.setAttribute('aria-busy', String(missing.length > 0));
    loading.textContent = missing.length ? '시세 조회 중 · 확인된 비용부터 반영합니다.' : '';
    draw();
    if (!missing.length) return;
    await Promise.all(missing.map(async name => {
      try {
        const { item } = await marketPrice(name);
        if (current === generation && item) prices.set(name, item.price / item.bundleCount);
      } catch { /* Keep unavailable prices out of the ranking. */ }
    }));
    if (current !== generation || !root.isConnected) return;
    loading.textContent = [...prices.values()].includes(null) ? '시세를 확인한 항목만 추천합니다.' : '';
    loading.setAttribute('aria-busy', 'false');
    draw();
  }
  root.addEventListener('guide-resume', () => refresh());
  refresh();
}
