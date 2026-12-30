import { powerGainText } from './view-helpers.js';
import { engravingIcon } from './engraving-icons.js';
import { infusionSlots } from './infusion-rolls.js';
import { MATERIALS } from './part2-rules.js';
import { baseline, candidates, cost, groupedCandidates, evaluate, compareGrowth } from './upgrade.js';
import { cachedPrice, marketPrice } from './market-price.js';
import { improvement, chanceText, attemptText, pathPriceKeys, planUpgrades } from './upgrade-path.js';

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

const poolLabel = pool => pool==='relic' ? '보구' : '장신구';
const usedText = n => n>0 && n<.01 ? '0.01개 미만' : fmt(n)+'개';
function controllerText(c) {
  return poolLabel(c.pool)+' 제어기 최대 '+fmt(c.count)+'개 · 평균 '+usedText(c.used)+' · 약 '+fmt(c.saved,0)+' G 절약';
}
function pathRows(steps, data) {
  return steps.map((row, i) => {
    const name = actionName(row).replace(/ 위상$/, '');
    const kind = categoryName(row.kind);
    return `<li data-kind="${row.kind}">
      <span class="pathIndex">${i + 1}</span>${recommendationArt(row,data)}
      <span class="pathAction"><strong>${esc(name)}${name.includes(kind) ? '' : ' · ' + kind}</strong>
        <span>${esc(row.step)}</span><small>${esc(row.detail)}</small>
        ${row.controller ? '<small class="ctrlSaving">부위 합계 · '+esc(controllerText(row.controller))+'</small><small>예시 · '+esc(row.controller.example)+'</small>' : ''}</span>
      <span class="pathCost">${fmt(row.gold,0)} G<small>누적 ${fmt(row.cumulative,0)} G</small></span>
      <span class="pathPower">${fmt(row.after)}점<small>+${fmt(row.gain)}점</small></span>
    </li>`;
  }).join('');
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
  const prices = new Map(pathPriceKeys(pieces).map(key => [key, null]));
  const slots = infusionSlots(data);
  for (const slot of slots) prices.set(MATERIALS[slot.relic?5:6],null);
  let goldOnly = false;

  const raids = [
    ['지평의 성당', 1000, 2350, 3900],
    ['세르카', 1250, 2650, 4400, 6900],
    ['벨가르딘', 2000, 3400, 5700, 8800],
  ];
  const difficulties = ['노말', '하드', '마스터', '나이트메어'];
  let raid = '',
    category = '';
  root.innerHTML = `
    <div class="upHeader">
      ${title}
      <div class="upSections" role="group" aria-label="스펙업 가이드 메뉴">
        <button type="button" aria-controls="upRecommendations" aria-pressed="true">추천 순위</button>
        <button type="button" aria-controls="upSettings" aria-pressed="false">목표별 순서</button>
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
      <div class="pathTools">
        <label class="upTarget">목표 전투력<input id="upTarget" data-key="target" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="직접 입력"></label>
        <div class="ctrlInputs" role="group" aria-label="마력 제어기 보유량">
          <label>보구 마력 제어기<input id="upRelic" type="number" min="0" step="1" inputmode="numeric" placeholder="0" aria-label="보구 마력 제어기 보유량">개</label>
          <label>장신구 마력 제어기<input id="upAccessory" type="number" min="0" step="1" inputmode="numeric" placeholder="0" aria-label="장신구 마력 제어기 보유량">개</label>
        </div>
        <button type="button" id="upGoldOnly" aria-pressed="false">골드만 사용</button>
      </div>
      <details class="pathRaids"><summary>레이드 입장 목표</summary>
      <div id="upRaids">${raids.map(([name, ...values]) => `<div class="raidLine"><strong>${name}</strong>${values.map((v, i) => `<button type="button" data-power="${v}" aria-pressed="false" aria-label="${name} ${difficulties[i]} ${fmt(v)}"><span>${difficulties[i]}</span>${fmt(v)}</button>`).join('')}</div>`).join('')}</div>
      </details>
      <div class="pathSummary" role="status">
        <div><small id="upSource"></small><strong id="upGap"></strong></div>
        <div><small id="upPathCount"></small><strong id="upPathCost"></strong></div>
      </div>
      <p id="upPathNote"></p>
      <div id="upAllocation" hidden></div>
      <details id="upCompare" hidden>
        <summary>한 부위에 모두 쓸 때 · 예상 절약액순</summary>
        <p>11위상과 첫 옵션 개선을 모두 달성할 때까지의 부위별 예상 비용입니다. 새로 나온 세 줄만 주입당 최대 3회 변성할 수 있습니다. 저장 후에는 변성할 수 없습니다.</p>
        <div id="upCompareRows"></div>
      </details>
      <details id="upRolls" hidden>
        <summary>마력 주입 · 제어기 없이 옵션 개선</summary>
        <p>현재 위상에서 세 줄을 교체해 전투력이 오를 추정 확률입니다. 변성 없이 첫 상승까지 계산하며, 위상 상승 비용과 단순 합산하지 않습니다.</p>
        <div id="upRollRows"></div>
      </details>
      <ol id="upSteps" aria-label="추천 스펙업 순서"></ol>
    </div>
    <div id="upDock" hidden>
      <div id="upTotals" aria-live="polite"></div>
      <button type="button" id="upClear">선택 해제</button>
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
  for (const list of [find('Top'),find('Steps')]) list.addEventListener('error', event => {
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
  find('GoldOnly').onclick = () => {
    goldOnly = !goldOnly;
    find('GoldOnly').setAttribute('aria-pressed',String(goldOnly));
    draw();
  };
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
  let currentRolls;
  function drawOptions(units) {
    const box = find('Rolls');
    box.hidden = !goldOnly || !slots.length;
    if (box.hidden) return;
    currentRolls ??= slots.map(slot=>({slot,quote:improvement(base,slot)}));
    const rows = currentRolls.map(({slot,quote})=>{
      const gold = quote.reason ? null : cost(quote,units);
      return {name:slot.name,quote,gold};
    }).sort((a,b)=>(a.gold??Infinity)-(b.gold??Infinity));
    find('RollRows').innerHTML = rows.map(({name,quote,gold})=>{
      const info = quote.reason ? esc(quote.reason) :
        chanceText(quote.probability)+' · 평균 '+attemptText(quote.attempts);
      const value = quote.reason ? '—' : gold > 0 ? fmt(gold,0)+' G' : '시세 미확인';
      return `<div><span>${esc(name)}<small>${info}</small></span>
        <strong>${value}<small>${quote.reason?'':'성공 시 평균 +'+fmt(quote.gain)+'점'}</small></strong></div>`;
    }).join('');
  }
  function drawControllers(plan,stock) {
    const assigned=plan.steps.filter(s=>s.controller);
    const blocks=[];
    for (const pool of ['relic','accessory']) {
      if (!stock[pool]) continue;
      const rows=assigned.filter(s=>s.controller.pool===pool);
      const left=stock[pool]-rows.reduce((n,s)=>n+s.controller.count,0);
      const labels=rows.map(s=>{
        const n=plan.steps.indexOf(s)+1;
        return '<button type="button" data-order="'+n+'">'+esc(s.slot)+' × '+fmt(s.controller.count)+'개 ↘</button>';
      });
      if (left) labels.push('<span>보류 '+fmt(left)+'개</span>');
      blocks.push('<div><b>'+poolLabel(pool)+' 제어기 추천</b>'+labels.join('')+'</div>');
    }
    find('Allocation').hidden=!blocks.length;
    find('Allocation').innerHTML=blocks.join('');
    find('Compare').hidden=!plan.previews?.length;
    if (!plan.previews?.length) return;
    const saving=p=>p.best?.controller?.saved??0;
    find('CompareRows').innerHTML=plan.previews.sort((a,b)=>saving(b)-saving(a)).map(p=>{
      const c=p.best?.controller;
      const label=esc(p.name)+(p.phase<11?' · '+p.phase+' → 11위상':'');
      const during=p.phase<11 && p.best ? '<small>성장 중 개선 확률 '+chanceText(p.plain.hit)+' → '+chanceText(p.best.hit)+
        ' · 11위상 전 평균 '+usedText(p.best.early)+'</small>' : '';
      const example=c?'<small>예시 · '+esc(c.example)+'</small>':'';
      return '<div><span><b>'+label+'</b><small class="ctrlSaving">'+
        esc(c?controllerText(c):p.reason||'변성 보류')+'</small>'+during+example+'</span>'+
        (p.best?'<strong>'+fmt(p.best.gold,0)+' G<small>미사용 '+fmt(p.plain.gold,0)+' G</small></strong>':'')+'</div>';
    }).join('');
  }
  let worker, timer;
  find('Allocation').onclick=event=>{
    const order=event.target.closest('button[data-order]')?.dataset.order;
    const row=find('Steps').children[Number(order)-1];
    if (!row) return;
    row.tabIndex=-1;
    row.focus({preventScroll:true});
    row.scrollIntoView({block:'center'});
  };
  function drawPath(units) {
    clearTimeout(timer);
    worker?.terminate();
    worker=null;
    find('Allocation').hidden=find('Compare').hidden=true;
    drawOptions(units);
    const input = find('Target');
    const goal = input.valueAsNumber;
    const valid = Number.isFinite(goal) && goal > 0 && input.validity.valid;
    for (const button of find('Settings').querySelectorAll('[data-power]')) {
      const active = raid ? button.ariaLabel === raid : Number(button.dataset.power) === goal;
      button.setAttribute('aria-pressed', String(active));
    }
    const source = find('Source'), gap = find('Gap'), count = find('PathCount');
    const total = find('PathCost'), steps = find('Steps'), note = find('PathNote');
    source.textContent = '현재 ' + fmt(base.power) + (valid ? ' → ' + (raid || '목표 ' + fmt(goal)) : '');
    count.textContent = total.textContent = note.textContent = '';
    steps.replaceChildren();
    if (!valid) {
      gap.textContent = '목표 전투력을 소수 둘째 자리까지 입력하세요.';
      return;
    }
    if (goal <= base.power) {
      gap.textContent = '전투력 충족 · 여유 ' + fmt(base.power - goal) + '점';
      total.textContent = '0 G';
      return;
    }
    if (find('Loading').getAttribute('aria-busy') === 'true') {
      gap.textContent = '거래소 시세 확인 중…';
      return;
    }
    const inputs=[find('Relic'),find('Accessory')];
    if (inputs.some(el=>!el.validity.valid || (el.value!=='' && !Number.isSafeInteger(el.valueAsNumber)))) {
      gap.textContent='제어기 보유량은 0 이상의 정수로 입력하세요.';
      return;
    }
    const stock={relic:Number(inputs[0].value),accessory:Number(inputs[1].value)};
    const args=[base,pieces,data.equipment??[],units,goal,goldOnly,slots,stock];
    const render=plan=>showPlan(plan,stock,goal,gap,count,total,note,steps);
    if (!stock.relic && !stock.accessory) return render(planUpgrades(...args));
    gap.textContent='제어기 배정 계산 중…';
    timer=setTimeout(()=>{
      const fallback=()=>render(planUpgrades(...args));
      try {
        const job=worker=new Worker('/upgrade-worker.js?v=ui42',{type:'module'});
        job.onmessage=event=>{
          job.terminate();
          if (worker===job) { worker=null; render(event.data); }
        };
        job.onerror=()=>{
          job.terminate();
          if (worker===job) { worker=null; fallback(); }
        };
        job.postMessage(args);
      } catch { worker?.terminate(); worker=null; fallback(); }
    },120);
  }
  function showPlan(plan,stock,goal,gap,count,total,note,steps) {
    if (plan.unavailable) {
      gap.textContent = '보주 또는 전투력 기준값을 확인할 수 없습니다.';
      return;
    }
    const reached = plan.after >= goal;
    drawControllers(plan,stock);
    gap.textContent = (reached ? '목표 달성 예상 ' : '예상 ') + fmt(plan.after) +
      (reached ? '점' : '점 · ' + fmt(goal - plan.after) + '점 부족');
    count.textContent = plan.steps.length + '단계 · ' + (reached ? '예상 비용' : '일부 비용');
    total.textContent = plan.steps.length ? fmt(plan.gold,0) + ' G' : '계산 불가';
    const notes = [];
    const controlling=stock.relic || stock.accessory;
    if (!reached && goldOnly && !plan.unknown && !plan.missing && plan.steps.length && !controlling)
      notes.push('재련 25강·보석 12레벨·위상 11단계까지 계산했습니다.');
    else if (!reached && (!controlling || !plan.steps.length)) notes.push(plan.steps.length ? '확인된 단계까지만 계산했습니다.' : '현재 조건에서 계산 가능한 단계가 없습니다.');
    if (plan.missing) notes.push('시세가 없는 단계는 제외했습니다.');
    if (plan.unknown) notes.push('상승량이나 재료가 미확인인 항목은 제외했습니다.');
    if (goldOnly) {
      const counts = ['재련','보석','마력 주입','마력 주입 옵션'].map(kind=>{
        const n = plan.steps.filter(s=>s.kind===kind).length;
        return n ? categoryName(kind)+' '+n+'단계' : '';
      }).filter(Boolean);
      if (counts.length && !controlling) notes.push(counts.join(' · '));
    }
    else {
      if (plan.manuals) notes.push('비법서 ' + fmt(plan.manuals,0) + '개 · ' + fmt(plan.silver,0) + ' 실링 필요.');
      if (plan.steps.some(r=>['승급','연마','옵션 변환'].includes(r.kind))) notes.push('동일 장비와 조율석은 보유 가정입니다.');
    }
    if (plan.steps.some(s=>s.kind==='마력 주입'))
      notes.push('현재 위상 경험치 0 가정 · 부위별 첫 옵션 개선까지 반영');
    else if (plan.steps.some(s=>s.kind==='마력 주입 옵션'))
      notes.push('부위별 첫 옵션 개선까지의 추정치입니다.');
    if (plan.steps.length && !goldOnly) notes.push('단계별 1점당 비용 기준 추정입니다.');
    note.textContent = notes.join(' ');
    steps.innerHTML = pathRows(plan.steps, data);
  }
  function draw() {
    const relative = Number.isNaN(base.orb);
    const units = Object.fromEntries(prices);
    const planning = !find('Settings').hidden;
    find('Filters').hidden = planning;
    if (planning) {
      find('Dock').hidden = true;
      drawPath(units);
      return;
    }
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
  }
  find('Relic').oninput = find('Accessory').oninput = draw;
  find('Target').oninput = () => {
    raid = '';
    draw();
  };
  find('Raids').onclick = (e) => {
    const button = e.target.closest('button[data-power]');
    if (!button) return;
    raid = button.ariaLabel || '';
    find('Target').value = button.dataset.power;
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
