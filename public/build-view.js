import { baseline, orbSummary } from './upgrade.js';
import { buildControls, simulate } from './build-model.js';
import { VERSION } from './part2-rules.js';
import { esc, fmt, powerGainText } from './view-helpers.js';

function editor(c) {
  const label = esc(c.label);
  return `<div class="labControl" data-control="${c.id}">
    <span>${esc(c.name)}</span>
    <button type="button" data-step="-1" aria-label="${label} 낮추기">−</button>
    <output></output>
    <button type="button" data-step="1" aria-label="${label} 높이기">+</button>
  </div>`;
}

function card(item) {
  const image = /^https:\/\//.test(item.icon) ? `<img alt="" src="${esc(item.icon)}">` : '';
  const main = item.controls.filter(c => typeof c.level !== 'string');
  const options = item.controls.filter(c => c.name.endsWith('번'));
  const promotion = item.controls.find(c => c.name === '승급');
  return `<div class="labCard">
    <div class="labName xpItem" data-grade="${esc(item.grade)}">${image}<b>${esc(item.name)}</b></div>
    <div>${main.map(editor).join('')}</div>
    ${promotion ? `<label class="labPromotion"><input type="checkbox" data-option="${promotion.id}">고대 5연마 승급</label>` : ''}
    ${options.length ? `<details><summary>연마 옵션</summary>${options.map(c => `<label>
      <input type="checkbox" data-option="${c.id}"><span>${esc(c.level)} → ${esc(c.choices[0].level)}</span>
    </label>`).join('')}</details>` : ''}
  </div>`;
}

export function mountBuild(root, data) {
  if (!data || data.part2.legacy) {
    root.innerHTML = '<div class="labBox"><h2>시뮬레이터</h2><p>2부 캐릭터를 검색해 장비와 보석을 바꿔 보세요.</p><button type="button">캐릭터 검색</button></div>';
    root.querySelector('button').onclick = () => document.getElementById('characterName').focus();
    return;
  }
  const base = baseline(data);
  const summary = orbSummary(data.equipment?.find(x => x.Type === '보주'), base);
  const items = buildControls(data);
  const controls = items.flatMap(x => x.controls);
  const gems = items.filter(x => x.type === '보석').map(x => x.controls[0]);
  const group = type => {
    const rows = items.filter(x => x.type === type);
    if (!rows.length) return '';
    const bulk = type === '보석' ? '<button type="button" data-action="gems">전체 +1</button>' : '';
    return `<div class="labGroup labBox" data-group="${type}"><h3>${type}${bulk}</h3><div class="labItems">${rows.map(card).join('')}</div></div>`;
  };
  root.innerHTML = `
    <aside class="labBox labSummary">
      <div class="labTools"><h2>시뮬레이터</h2><button data-action="reset">초기화</button><button data-action="undo">이전</button><button data-action="redo">다음</button></div>
      <div class="labResult" aria-live="polite"></div>
      ${summary ? `<p class="hint">${esc(summary)}</p>` : ''}
      ${Number.isNaN(base.orb) ? '<label class="labOrb">보주 점수 <input type="number" min="0" step="any" placeholder="입력 시 전투력 계산"></label>' : ''}
      <div class="labChanges"></div>
    </aside>
    <button type="button" class="labDock" data-action="summary" hidden></button>
    <div class="labEdit">
      ${group('보석')}
      <div class="labGear">${group('장비')}${group('장신구')}</div>
      ${group('각인')}
      <p class="hint">현재 장착 단계부터 계산 가능한 구간만 조정할 수 있습니다. 연마는 동일 장비 보유, 보석은 시작 레벨로 합성하며 귀속이 아닌 장착 보석 1개를 차감합니다. 7레벨 이하는 비용만 계산합니다.</p>
    </div>`;
  const get = s => root.querySelector(s);
  let selection = {};
  const past = [], future = [], prices = {}, requested = new Set();
  function commit(next) {
    past.push(selection);
    if (past.length > 100) past.shift();
    future.length = 0;
    selection = next;
    draw();
  }
  async function quote(name) {
    if (requested.has(name)) return;
    requested.add(name);
    const gem = name.endsWith('보석');
    const query = new URLSearchParams({mode:'part2', kind: gem ? 'gem' : 'material', name, level: gem ? parseInt(name) : '', v:VERSION});
    try {
      const d = await (await fetch('/api/market-prices?' + query)).json();
      const price = d.item?.price / d.item?.bundleCount;
      prices[name] = d.ok && d.name === name && d.apiVersion === VERSION && price > 0 && Number.isFinite(price) ? price : null;
    } catch { prices[name] = null; }
    draw();
  }
  function draw() {
    const { picked, result, gold } = simulate(base, controls, selection, prices);
    const needed = new Set(picked.flatMap(x => [...(x.needs || []).map(([key]) => key), x.saleKey].filter(Boolean)));
    for (const k of needed) quote(k);
    const loading = [...needed].some(k => prices[k] === undefined);
    const relative = result?.relative;
    const gain = result ? powerGainText(result, base.power) : '증가량 미확인';
    const value = relative ? gain : fmt(result?.after);
    get('.labResult').innerHTML = `
      <div><small>${relative ? '증가량 · 보주 0점 가정' : '예상 전투력'}</small><strong>${value}</strong>
        <span>${picked.length && !relative ? gain : (picked.length ? '현재 ' + fmt(base.power) : '현재 세팅')}</span></div>
      <div><small>예상 순비용</small><b>${gold === null ? loading ? '시세 조회 중' : '시세 미확인' : fmt(Math.round(gold)) + ' G'}</b></div>`;
    const dock = get('.labDock');
    dock.hidden = !picked.length;
    dock.textContent = (relative ? '보주 0점 가정 ' : '전투력 ') + gain + ' · ' + get('.labResult b').textContent + ' ↑';
    get('.labChanges').innerHTML = picked.map(x => `<div>
      <button type="button" data-remove="${x.id}" aria-label="${esc(x.label)} 취소">×</button>
      <b>${esc(x.label)}</b><span>${esc(x.before)} → ${esc(x.level)}</span>
      ${x.requirement ? '<small>' + esc(x.requirement) + '</small>' : ''}
      ${x.note ? '<small>' + esc(x.note) + '</small>' : ''}</div>`).join('');
    for (const node of root.querySelectorAll('[data-control]')) {
      const id = node.dataset.control, c = controls[id], pos = selection[id] || 0;
      const level = pos ? c.choices[pos - 1].level : c.level;
      const gem = node.closest('[data-group="보석"]');
      node.querySelector('output').textContent = gem && pos ? c.level + '→' + level : level ?? '—';
      if (gem) node.querySelector('span').textContent = c.name + (pos ? ' +' + (level - c.level) : '');
      node.classList.toggle('changed', pos > 0);
      node.querySelector('[data-step="-1"]').disabled = pos === 0;
      node.querySelector('[data-step="1"]').disabled = pos === c.choices.length;
      node.title = c.choices.length ? c.note || '' : '추가 계산 가능한 단계 없음';
    }
    for (const node of root.querySelectorAll('[data-option]')) node.checked = !!selection[node.dataset.option];
    get('[data-action="reset"]').disabled = !picked.length;
    get('[data-action="undo"]').disabled = !past.length;
    get('[data-action="redo"]').disabled = !future.length;
    if (gems.length) get('[data-action="gems"]').disabled = !gems.some(c => (selection[c.id] || 0) < c.choices.length);
  }
  root.onclick = event => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    const { action, step, remove } = button.dataset;
    if (action === 'reset') return commit({});
    if (action === 'undo') { future.push(selection); selection = past.pop(); return draw(); }
    if (action === 'redo') { past.push(selection); selection = future.pop(); return draw(); }
    if (action === 'summary') return get('.labSummary').scrollIntoView({block:'center'});
    const next = { ...selection };
    if (action === 'gems') {
      for (const c of gems) next[c.id] = Math.min((next[c.id] || 0) + 1, c.choices.length);
    } else if (step) {
      const id = button.closest('[data-control]').dataset.control;
      next[id] = (next[id] || 0) + Number(step);
    } else if (remove != null) delete next[remove];
    else return;
    commit(next);
  };
  root.onchange = e => {
    const id = e.target.dataset.option;
    if (id != null) commit({ ...selection, [id]: Number(e.target.checked) });
  };
  const orb = get('.labOrb input');
  if (orb) orb.oninput = () => {
    base.orb = orb.valueAsNumber >= 0 && orb.valueAsNumber < base.power ? orb.valueAsNumber : NaN;
    draw();
  };
  draw();
}
