import { powerGainText } from './view-helpers.js';
import { engravingIcon } from './engraving-icons.js';
import { orbEffect, orbSummary, baseline, candidates, groupedCandidates, evaluate, compareGrowth } from './upgrade.js';
import { cachedPrice, marketPrice } from './market-price.js';

const fmt = (n, d = 2) =>
  Number.isFinite(n) ? n.toLocaleString('ko-KR', { maximumFractionDigits: d }) : '—';
const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const labels = {
  observed: '조회 기본 공격력',
  mainPct: '주 능력치 증가 (%)',
  weaponPct: '무기 공격력 증가 (%)',
  critical: '극대화 + 가호',
  mastery: '숙련도 + 성흔',
  gemEffect: '보석 효과 합 (%)',
  power: '조회 전투력',
  orb: '보주 점수',
  main: '주 능력치',
  weapon: '무기 공격력',
  fixed: '고정 공격력',
  bonus: '기본 공격력 증가 (%)',
  chaos: '혼돈 고정 공격력',
  amp: '공격 증폭력',
  skill: '스킬 피해 + 위력 (%)',
  stats: '전투 특성 합',
  ratio: '기타 효과 배율 (변경 후 ÷ 전)',
};
const field = (label, key, value) =>
  `<label>${esc(label)}<input data-key="${esc(key)}" type="number" step="any" value="${Number.isFinite(value) ? value : ''}" placeholder="직접 입력"></label>`;
const tile = (name, value) => `<div><small>${name}</small><strong>${value}</strong></div>`;
const categoryName = kind => kind === '마력 주입' ? '위상 상승' : kind;
function actionName(row) {
  const name = row.name.replace(/ 외 [0-9]+개$/, '');
  return row.kind === '각인' ? name.replace(/^[0-9]+ · /, '') : name;
}
function guideRoute(rows, data, selected, power) {
  const groups = new Map();
  for (const row of rows.filter(r => Number.isFinite(r.efficiency) && r.percent > 0)
    .sort((a, b) => a.efficiency - b.efficiency || b.percent - a.percent)) {
    const slot = row.name.split(' ')[0];
    const index = Number(row.name.match(/^(?:반지|귀걸이) (\d)/)?.[1] || 1) - 1;
    const item = data.equipment?.filter(e => e.Type === slot)[index];
    const skill = row.kind === '보석' && data.skills?.find(s => row.name.startsWith(s.Name + ' · '));
    const icon = item?.Icon || (skill && (row.name.endsWith('피해') ? skill.DamageGem : skill.HasteGem)?.Icon)
      || (row.kind === '각인' && engravingIcon(row.name.split(' · ')[1]));
    const key = row.kind === '옵션 변환' ? row.group + ' 옵션' : categoryName(row.kind);
    if (!groups.has(key)) groups.set(key, []);
    const group = groups.get(key);
    group.push(`<button type="button" data-piece="${row.id}" aria-pressed="${selected.has(row.id)}"
      title="${esc(row.name)} · ${esc(row.step)} · ${powerGainText(row, power)} · ${fmt(row.gold,0)} G">
      ${/^https:\/\//.test(icon) ? '<img alt="" src="' + esc(icon) + '">' : '<b>' + esc(slot) + '</b>'}
      <i>${group.length + 1}</i><span>${esc(row.kind === '보석' ? row.name : row.kind === '각인' ? row.name.split(' · ')[1] : row.name.split(' · ')[0].replace(' 위상',''))}</span>${row.kind === "보석" ? `<span class="gemStep">Lv.${esc(row.step)}</span>` : row.kind === "마력 주입" ? `<span class="gemStep">${esc(row.step.split(" · ")[0])}</span>` : ""}</button>`);
  }
  return [...groups].map(([key, entries]) => `<div class="guideLine"><b>${esc(key)}</b><div>${entries.join('')}</div></div>`).join('');
}

export function mountUpgrades(root, data) {
  root.innerHTML = '<h2>스펙업 가이드</h2>';
  if (!data || data.part2.legacy) {
    root.insertAdjacentHTML('beforeend', '<p class="hint">장비별 추천은 2부 캐릭터만 지원합니다.</p>');
    return;
  }
  const base = baseline(data);
  const orbItem = data.equipment?.find(x => x.Type === '보주');
  const attackOrb = orbEffect(orbItem).fixed > 0;
  if (!(base.power > 0)) {
    root.insertAdjacentHTML('beforeend', '<p>공식 전투력을 확인할 수 없습니다.</p>');
    return;
  }
  const pieces = candidates(data);
  const withIds = (list) => list.map((c, id) => ({ ...c, id }));
  const modes = { bundle: withIds(groupedCandidates(pieces)), piece: withIds(pieces) };
  const selections = { bundle: new Set(), piece: new Set() };
  let rows = modes.bundle,
    selected = selections.bundle;
  const prices = new Map(
    pieces.flatMap((r) => [
      ...(r.needs ?? []).map(([key]) => [key, null]),
      ...(r.direct?.needs ?? []).map(([key]) => [key, null]),
    ]),
  );

  const raids = [
    ['지평의 성당', 1000, 2350, 3900],
    ['세르카', 1250, 2650, 4400, 6900],
    ['벨가르딘', 2000, 3400, 5700, 8800],
  ];
  const difficulties = ['노말', '하드', '마스터', '나이트메어'];
  let target = NaN,
    raid = '',
    category = '',
    editing = null;
  root.insertAdjacentHTML(
    'beforeend',
    `
    <div class="upGoal upOverview"><div id="upTotals" class="p2Tiles" aria-live="polite"></div>
    </div>
    <div class="upSections" role="group" aria-label="스펙업 가이드 메뉴">
      <button type="button" aria-controls="upRecommendations" aria-pressed="true">추천 스펙업</button>
      <button type="button" aria-controls="upSettings" aria-pressed="false">목표와 예산</button>
      <button type="button" aria-controls="upCustom" aria-pressed="false">직접 비교</button>
    </div>
    <div id="upLoading" role="status"></div>
    <div class="upActions"><label>비교 단위<select id="upMode"><option value="bundle">묶음 비교</option><option value="piece">부위별 비교</option></select></label>
      <label>성장 항목 <select id="upFilter"><option value="">전체</option>${[...new Set(rows.map((x) => x.kind))].map((k) => `<option value="${k}">${categoryName(k)}</option>`).join('')}</select></label>
    </div>
    <div id="upRecommendations">
      <div class="upTitle"><h3 id="upTopTitle">추천 스펙업 TOP 5</h3></div>
      <div id="upTop"></div>
      <details id="upPaths" open><summary>부위별 추천 순서</summary><div id="upPathRows"></div></details>
      <a data-route href="/market?category=scroll" class="scrollLink">거래소에서 주문서 최저가 비교 →</a>
    </div>
    <div id="upCustom" hidden>
      <div class="upActions"><label>대상<select id="upItem"></select></label>
      <button id="upApply" type="button">선택</button><button id="upModify" type="button">수정</button>
      <button id="upAdd" type="button">직접 비교 추가</button></div>
      <p id="upItemValue"></p><div id="upEdit" hidden></div>
    </div>
    <div id="upSettings" class="planBox" hidden>
      <label>보유 골드<input id="upBudget" type="number" min="0" placeholder="선택 비용과 비교"></label>
      <p id="upRemaining" role="status"></p>
      <div class="goalBar">
        <label>목표 전투력<input data-key="target" type="number" min="0.01" step="0.01" placeholder="원하는 전투력 입력"></label>
        <div role="status"><small id="upSource"></small><strong id="upGap"></strong>
          <progress id="upProgress" aria-label="목표 전투력 달성률" max="100" value="0"></progress></div>
        <button type="button" id="upClear">선택 해제</button>
      </div>
      <div class="raidTitle"><strong>레이드 입장 목표</strong><small>난이도를 누르면 목표에 반영됩니다.</small></div>
      <div id="upRaids">${raids.map(([name, ...values]) => `<div class="raidLine"><strong>${name}</strong>${values.map((v, i) => `<button type="button" data-power="${v}" aria-pressed="false" aria-label="${name} ${difficulties[i]} ${fmt(v)}"><span>${difficulties[i]}</span>${fmt(v)}</button>`).join('')}</div>`).join('')}</div>
    </div>
    <p id="upBasis" class="hint" role="status"></p>
    <details><summary>계산 기준과 조회 계수</summary>
      <p>예상 전투력 = (조회 전투력 − 기존 고정 점수) × 공격력 비율 × 효과 비율 + 변경 고정 점수</p>
      <p class="hint">기본 공격력은 √(주 능력치 × 무기 공격력 ÷ 6)에 고정값을 더한 뒤 기본 공격력 증가율과 재련 배율(1 + 증폭력 ÷ 14,000)을 곱합니다. 혼돈 고정 공격력은 마지막에 더합니다. 변화가 없는 효과는 상쇄됩니다.</p>
      <p class="hint">조회 기본 공격력에서 미확인 주 능력치와 기본 공격력 증가율을 역산합니다. 두 경우의 낮은 증가량으로 순위를 정합니다. 펫 특기 두 항목은 각각 1%로 가정합니다. 보석은 8~12레벨의 공개 배율을 사용합니다. 전투 특성은 1당 0.03%로 계산합니다. 보상 단계는 조회 전투력 기준 예상치입니다.</p>
      <div class="p2Inputs">${Object.keys(base)
        .filter((k) => k !== 'power' && !(attackOrb && k === 'orb'))
        .map((k) => field(attackOrb && k === 'fixed' ? '고정 공격력 (보주 포함)' : labels[k], 'base:' + k, base[k]))
        .join('')}</div>
    </details>
    <details><summary>거래소 단가 · 개당 골드 <small id="upQuote"></small></summary>
      <div class="upActions"><button id="upFetch" type="button">시세 불러오기</button><small id="upStatus" role="status">빈칸은 미확인, 보유 재료는 0을 입력하세요.</small></div>
      <div class="p2Inputs">${[...prices.keys()].map((k) => field(k, 'price:' + k)).join('')}</div>
    </details>
    <label>보석 비용<select id="upGemMethod"><option value="fusion">직접 합성</option><option value="buy">완제품 구매</option><option value="sell">완제품 구매 후 기존 보석 매각</option></select></label>
    <p class="hint">합성은 장착 보석 1개를 사용하며 귀속은 제외합니다. 매각은 거래 가능한 보석 시세의 95% 내림입니다. 지원 마력 효과는 확인된 조합에 로아랩 전투력 환산값을 적용하며 나머지는 표기값으로 추정합니다.</p>
    <details class="guide"><summary>효율 순위와 비용 계산 기준</summary><p class="hint">전투력 1점당 골드가 낮은 순서입니다. 각인 비법서와 실링은 골드로 환산하지 않습니다. 0골드 동순위는 전투력 증가량 순으로 표시합니다. 묶음은 등급별 연마와 같은 번호의 옵션을 함께 변경합니다. 변환은 1·2·4번 무기 공격력, 3·5번은 장비와 장신구의 직업별 특수 옵션을 비교합니다. 보석과 각인은 대상 한 곳만 계산합니다.</p></details>
    <div id="upDock" hidden><button id="upBack" type="button">실행 취소</button><button id="upForward" type="button">다시 실행</button><button id="upJump" type="button"></button></div>
    <p class="hint">비교 단위별로 선택과 수정값을 따로 유지합니다. 조율석은 보유 가정이며 골드 외 재화는 순위에서 제외합니다. 위상은 경험치 0에서 즉시 상승과 천장을 반영한 기댓값입니다. ‘일부 반영’은 다음 단계가 확인된 효과만 합산해 순위가 낮게 나올 수 있습니다. 직접 비교에서 제외된 효과를 확인하고 전체 변경량을 입력할 수 있습니다.</p>`,
  );
  const find = (id) => root.querySelector('#up' + id);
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
  find('Jump').onclick = () => find('Totals').scrollIntoView({ block: 'center' });
  function pricedRow(row) {
    if (!row.direct) return row;
    const method = find('GemMethod').value;
    if (method === 'fusion') return { ...row, sale: undefined };
    const saleKey = method === 'sell' ? row.direct.saleKey : null;
    return { ...row, needs: row.direct.needs, saleKey, sale: saleKey ? row.sale : undefined,
      requirement: saleKey ? '기존 보석 매각' : '완제품 구매',
      note: saleKey ? '기존 보석 매각 시세의 95% 내림' : '완제품 1개 구매' };
  }
  function draw() {
    const relative = Number.isNaN(base.orb);
    const summary = orbSummary(orbItem, base);
    find('Basis').hidden = !relative && !summary;
    find('Basis').textContent = relative
      ? '보주 점수 미확인 · 증가량과 1점당 골드는 보주 0점 가정입니다. 계산 기준에서 보주 점수를 입력하세요.'
      : summary;
    const units = Object.fromEntries(prices);
    const comparison = rows.map((r) =>
      evaluate(base, pricedRow(r), units),
    );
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
    find('Back').disabled = !undo.length;
    find('Forward').disabled = !redo.length;
    find('Jump').textContent =
      picks.length +
      '개 선택 · ' +
      (paid == null ? '비용 미확인' : fmt(paid, 0) + ' G') +
      ' · ' +
      powerGainText(result, base.power) +
      ' ↑';
    find('Totals').innerHTML =
      tile('현재 전투력', fmt(base.power)) +
      tile(
        '변경 후 예상',
        result?.relative
          ? '보주 점수 필요'
          : result
            ? fmt(result.after) +
              (result.upperGain > result.gain ? ' ~ ' + fmt(base.power + result.upperGain) : '')
            : '—',
      ) +
      tile(
        relative ? '증가량 · 보주 0점 가정' : '전투력 증가량',
        powerGainText(result, base.power),
      ) +
      tile('선택 ' + picks.length + '개 · 순비용', paid === null ? '비용 미확인' : fmt(paid, 0) + ' G');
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
    const offsets = [...paths.querySelectorAll('.guideLine > div')].map(el => el.scrollLeft);
    paths.innerHTML = guideRoute(modes.piece.map(r => evaluate(base,
      pricedRow(r), units)), data, selections.piece, base.power);
    paths.querySelectorAll('.guideLine > div').forEach((el,i) => { el.scrollLeft = offsets[i] || 0; });
    find('Paths').hidden = !paths.childElementCount;
    const recommendations = ranked.filter((r) => Number.isFinite(r.efficiency) && r.percent > 0).slice(0, 5);
    find('TopTitle').textContent =
      (relative ? '보주 0점 가정 · ' : '') +
      (categoryName(category) || '추천 스펙업') +
      ' TOP ' +
      (recommendations.length || 5);
    find('Top').innerHTML =
      recommendations
        .map(
          (r, i) => `
      <button type="button" data-recommend="${r.id}" aria-pressed="${selected.has(r.id)}">
        <small>${i === 0 ? '먼저 추천 · ' : ''}${r.tied ? '공동 ' : ''}${r.rank}위 · ${esc(categoryName(r.kind))} ${selected.has(r.id) ? '✓' : ''}</small>
        <strong>${esc(actionName(r))}</strong><span>${esc(r.step)}</span>
        <b>${powerGainText(r, base.power)}</b><span>${fmt(r.gold, 0)} G</span>
        ${r.requirement ? '<small>' + esc(r.requirement) + '</small>' : ''}
      </button>`,
        )
        .join('') ||
      '<p class="hint">추천 가능한 항목이 없습니다. 아래에서 시세와 계산 조건을 확인하세요.</p>';
    const budget = find('Budget').valueAsNumber;
    const balance = !(budget >= 0)
      ? ''
      : paid === null
        ? '선택 비용 미확인'
        : (paid > budget ? '부족 ' : '잔여 ') + fmt(Math.abs(budget - paid), 0) + ' G';
    find('Remaining').textContent = balance;
    if (!find('Custom').hidden) {
      const menu = find('Item');
      const id = menu.value;
      menu.replaceChildren(...comparison.filter(r => !category || category === r.kind)
        .map(r => new Option(r.name + ' · ' + r.step, r.id)));
      if (id && [...menu.options].some(o => o.value === id)) menu.value = id;
      const item = comparison[menu.value];
      find('Modify').disabled = !item;
      find('Apply').disabled = !item || (!selected.has(item.id) && !Number.isFinite(item.percent));
      find('Apply').textContent = item && selected.has(item.id) ? '선택 해제' : '선택';
      find('ItemValue').textContent = item ? [
        item.gold == null ? '비용 미확인' : fmt(item.gold, 0) + ' G',
        Number.isFinite(item.percent) ? powerGainText(item,base.power) : '효과 미확인',
        item.requirement,
        Number.isFinite(item.efficiency) ? '1점당 ' + fmt(item.efficiency * 100 / base.power) + ' G' : ''
      ].filter(Boolean).join(' · ') : '';
    }
  }
  function editor(row) {
    editing = row;
    row = pricedRow(row);
    const panel = find('Edit');
    panel.hidden = false;
    const estimate = row.change && compareGrowth(base, [row.change]);
    panel.innerHTML = `<strong>${esc(row.name)} · ${esc(row.step)}</strong>
      <p class="hint">${esc(row.note)} ${row.attempts ? '평균 ' + fmt(row.attempts) + '회' : ''} ${(row.needs ?? []).map(([k, n]) => esc(k) + ' × ' + fmt(n, 4)).join(' · ')}</p>
      ${estimate?.relative ? '<p>보주 0점 가정 · ' + powerGainText(estimate, base.power) + '</p>' : estimate ? '<p>예상 전투력 ' + fmt(estimate.after) + (estimate.upperGain > estimate.gain ? ' ~ ' + fmt(base.power + estimate.upperGain) : '') + '</p>' : ''}
      <p class="hint">주 능력치와 무기 공격력은 증가율 적용 전 수치의 차이를 입력하세요. 계수는 기존 값 대비 증감량을 입력하세요. 증가율은 %p 단위이며 기타 효과는 배율입니다. 같은 효과를 두 번 더하지 마세요.</p>
      <div class="p2Inputs">${field('재료 외 직접 골드', 'gold', row.gold)}${row.direct && !row.saleKey ? '' : field(row.saleKey ? '매각 순수입 (빈칸 자동)' : '매각 순수입', 'sale', row.sale ?? (row.saleKey ? undefined : 0))}
      ${row.fields.map((k) => field(labels[k], k, row.change?.[k])).join('')}</div>
      <button type="button" id="upSave">비교표 반영</button> <button type="button" id="upCancel">취소</button><p role="status"></p>`;
    panel.scrollIntoView({ block: 'nearest' });
    panel.querySelector('input').focus({ preventScroll: true });
    find('Cancel').onclick = () => {
      panel.hidden = true;
      editing = null;
    };
    find('Save').onclick = () => {
      const change = {};
      const values = Object.fromEntries(
        [...panel.querySelectorAll('input')].map((el) => [el.dataset.key, el.valueAsNumber]),
      );
      for (const k of editing.fields) if (Number.isFinite(values[k])) change[k] = values[k];
      if (
        values.gold < 0 ||
        values.sale < 0 ||
        change.ratio <= 0 ||
        !Object.keys(change).length ||
        !compareGrowth(base, [change])
      ) {
        panel.querySelector('p[role]').textContent =
          '비용과 계수를 확인하세요. 유효한 변경량이 하나 이상 필요합니다.';
        return;
      }
      Object.assign(editing, {
        gold: Number.isFinite(values.gold) ? values.gold : null,
        sale: !('sale' in values) ? editing.sale : Number.isFinite(values.sale) ? values.sale : undefined,
        change,
      });
      if (editing.id === rows.length) {
        if (![...find('Filter').options].some((o) => o.value === editing.kind))
          find('Filter').add(new Option(editing.kind, editing.kind));
        rows.push(editing);
        category = find('Filter').value = editing.kind;
        draw();
        find('Item').value = editing.id;
      }
      panel.hidden = true;
      editing = null;
      draw();
    };
  }
  root.addEventListener('input', (e) => {
    const el = e.target,
      key = el.dataset.key;
    if (key?.startsWith('price:')) {
      manual.add(key.slice(6));
      prices.set(key.slice(6), el.valueAsNumber);
    } else if (key?.startsWith('base:')) base[key.slice(5)] = el.valueAsNumber;
    else if (key === 'target') {
      target = el.valueAsNumber;
      raid = '';
    } else return;
    draw();
  });
  find('Raids').onclick = (e) => {
    const button = e.target.closest('button[data-power]');
    if (!button) return;
    raid = button.ariaLabel;
    target = Number(button.dataset.power);
    root.querySelector('[data-key="target"]').value = target;
    draw();
  };
  find('Mode').onchange = (e) => {
    rows = modes[e.target.value];
    selected = selections[e.target.value];
    editing = null;
    find('Edit').hidden = true;
    const filter = find('Filter');
    filter.replaceChildren(
      new Option('전체', ''),
      ...[...new Set(rows.map((r) => r.kind))].map((k) => new Option(categoryName(k), k)),
    );
    category = '';
    draw();
  };
  find('GemMethod').onchange = () => { find('Edit').hidden = true; editing = null; draw(); };
  find('Item').onchange = draw;
  find('Filter').onchange = (e) => {
    category = e.target.value;
    draw();
  };
  find('Clear').onclick = () => {
    if (selected.size) rememberSelection();
    selected.clear();
    draw();
  };
  find('Modify').onclick = () => editor(rows[find('Item').value]);
  find('Apply').onclick = () => {
    const id = Number(find('Item').value);
    rememberSelection();
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
    draw();
  };
  find('Add').onclick = () =>
    editor({
      kind: '직접 비교',
      name: '사용자 설정 ' + (rows.length + 1),
      step: '변경량',
      id: rows.length,
      fields: Object.keys(base)
        .filter((k) => !['power', 'observed', 'mainPct'].includes(k) && !(attackOrb && k === 'orb'))
        .concat('ratio'),
    });
  const manual = new Set();
  function setPrice(name, data) {
    const price = data.item.price / data.item.bundleCount;
    prices.set(name, price);
    root.querySelector('[data-key="price:' + name + '"]').value = price;
  }
  async function refresh(force = false) {
    const missing = [];
    let success = 0;
    for (const name of prices.keys()) {
      if (!force && manual.has(name)) continue;
      const cached = !force && cachedPrice(name);
      if (cached) {
        setPrice(name, cached);
        success++;
      } else {
        if (!force) {
          prices.set(name, null);
          root.querySelector('[data-key="price:' + name + '"]').value = '';
        }
        missing.push([name, prices.get(name)]);
      }
    }
    find('Fetch').disabled = missing.length > 0;
    find('Loading').textContent = missing.length ? '시세 조회 중 · 확인된 비용부터 반영합니다.' : '';
    draw();
    let next = 0, completed = 0, changed = false, timer;
    function flush() {
      timer = undefined;
      if (changed && root.isConnected) draw();
      changed = false;
    }
    async function worker() {
      while (root.isConnected && next < missing.length) {
        const [name, old] = missing[next++];
        try {
          const data = await marketPrice(name, force);
          if (data.item && Object.is(old, prices.get(name))) {
            setPrice(name, data);
            manual.delete(name);
            changed = true;
            success++;
            if (!timer) timer = setTimeout(flush, 120);
          }
        } catch { /* Keep existing entries on a failed manual refresh. */ }
        completed++;
        find('Quote').textContent = completed + ' / ' + missing.length + '개 조회 중';
      }
    }
    if (missing.length) {
      await Promise.all([worker(), worker(), worker()]);
      clearTimeout(timer);
      flush();
      if (!root.isConnected) return;
    }
    const summary = success + ' / ' + prices.size + '개 반영' + (manual.size ? ' · 직접 입력 ' + manual.size + '개' : '');
    find('Quote').textContent = summary;
    find('Fetch').disabled = false;
    find('Status').textContent = '빈칸은 미확인, 보유 재료는 0을 입력하세요.';
    find('Loading').textContent = success + manual.size === prices.size ? '' : '시세 ' + summary + ' · 미조회 항목은 기존 입력을 유지합니다.';
  }
  find('Fetch').onclick = () => refresh(true);
  root.addEventListener('guide-resume', () => refresh());
  refresh();
}
