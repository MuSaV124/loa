import { mountPet } from './pet-view.js';
import { coreChoices, coreRanking, shareOptions } from './core-optimizer.js';
import { cycleHint, dealerCycles } from './dealer-cycles.js';
import { currentCritBreakdown } from './dealer-stats.js';
import { STAT_NAMES, optimizerProfile, rankSupport } from './stat-optimizer.js';
import { specRate, supportProjection, castMix } from './support-identity.js';

const esc = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
const fmt = (n) => n.toLocaleString('ko-KR', { maximumFractionDigits: 2 });
const delta = (factor) => (factor > 1.00000001 ? '+' : '') + fmt(100 * (factor - 1)) + '%';
const field = (id, label, value, max = 100, min = 0) =>
  '<label>' +
  label +
  '<input type="number" id="opt-' +
  id +
  '" min="' +
  min +
  '" max="' +
  max +
  '" step="any" value="' +
  value +
  '"></label>';
const group = (text) => '<div class="p2Inputs">' + text + '</div>';

const effectNames = ['공증', '아덴', '낙인'];

function statLabels(data) {
  return STAT_NAMES.map((name) => {
    const url = data.arkPassive.Stats.find((stat) => stat.Name === name)?.Icon;
    if (!/^https:\/\/cdn-lostark\.game\.onstove\.com\/[a-z0-9_./-]+\.png$/i.test(url || '')) return name;
    return '<span class="optStat"><img alt="" src="' + url + '">' + name + '</span>';
  });
}

function projectedCrit(model,stats) {
  const info=currentCritBreakdown(model,stats);
  if (!info) return '<td class="rankCrit">—</td>';
  return '<td class="rankCrit" title="현재 치적 내역과 같은 조건">'+fmt(info.rate)+'%</td>';
}

function rankingTable(result, labels, model) {
  return (
    '<div class="p2Table optTopTable"><table><thead><tr><th>순위</th>' +
    labels.map((n) => '<th>' + n + '</th>').join('') +
    '<th class="rankCrit" title="추천 배분 적용 시 본인 치명타 적중률">예상 치적</th>' +
    '<th>' +
    (result.reference ? '파티 딜 변화' : '현재 대비') +
    '</th></tr></thead><tbody>' +
    result.rows
      .map(
        (r, i) =>
          '<tr><td>' +
          (i + 1) +
          (r.distance ? '' : '<span class="rankCurrent">'+(result.changedCast?'동일P':'현재')+'</span>') +
          '</td>' +
          r.allocation.map((p) => '<td>' + p + '</td>').join('') +
          projectedCrit(model,r.stats) +
          '<td>' +
          delta(r.score) +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table></div>'+ (model.role==='dealer' ? '' : '<p class="hint">1위 예상 특성 · ' +
    STAT_NAMES.map((n, i) => n + ' ' + fmt(result.rows[0].stats[i])).join(' / ') +
    '</p>')
  );
}

function supportPanel(result, theoretical, icons, model, party, major) {
  const title = theoretical ? '이론상 최대 효율' : '실측 기반';
  const caption = theoretical
    ? '공증·낙인 완벽 교대 · 최대 단계 아덴 ' +
      (party?.interval ? '지속 ' + party.active + '초 / 주기 ' + party.interval + '초' : '상시 유지 가정') +
      (major ? ' · 메이저 코드 100%' : '')
    : '입력한 유효율을 기준으로 신속과 게이지 획득량에 따른 변화를 추정합니다.';
  const heading = '<h3>' + title + ' TOP ' + (result.rows.length || 5) + '</h3>';
  const open = '<div class="optRanking" id="opt-' + (theoretical ? 'theoretical' : 'measured') + '">';
  if (result.reason) return open + heading + '<p class="hint">' + esc(result.reason) + '</p></div>';
  const top = result.rows[0];
  const status =
    fmt(result.count) +
    '개 비교 · ' +
    (result.rank
      ? (result.changedCast ? '동일 포인트 ' : '현재 ') + fmt(result.rank) + '위'
      : '현재 배분은 조건 밖');
  const floors = result.floors;
  const floor = (n) => (n == null ? '16P 내 불가' : n + 'P');
  const gap = (x) => [x.attack, x.brand].map((g) => fmt(g.gap) + '초').join(' / ');
  const combined =
    floors.attack == null || floors.brand == null ? null : Math.max(floors.attack, floors.brand);
  const line = (title, values) =>
    '<p class="hint">' +
    title +
    ' · ' +
    values.map((x, i) => effectNames[i] + ' ' + fmt(x) + '%').join(' / ') +
    '</p>';
  return (
    open +
    heading +
    rankingTable(result, icons, model) +
    '<details><summary>버프 강도와 가동률 상세</summary>' +
    '<p class="hint">' +
    caption +
    '</p>' +
    '<p class="hint">' + status + '</p>' +
    (result.specBonus
      ? '<p class="hint">특화로 인한 아덴 강화 · ' +
        fmt(result.specBonus[0]) +
        '% → ' +
        fmt(result.specBonus[1]) +
        '%</p>'
      : '') +
    (result.changedCast
      ? '<p class="hint">포인트와 운용을 함께 변경한 결과입니다. 동일P는 기존 포인트로 운용만 바꾼 경우입니다.</p>'
      : '') +
    (result.mix.base > 1
      ? '<p class="hint">아덴 기본 피증 평균 · ' +
        fmt(result.mix.base) +
        '% → ' +
        fmt(result.target.base) +
        '%</p>'
      : '') +
    '<p class="hint">무공백 최소 신속 · 공증 ' +
    floor(floors.attack) +
    ' / 낙인 ' +
    floor(floors.brand) +
    ' / 동시 ' +
    floor(combined) +
    '</p>' +
    '<p class="hint">버프 없는 파티 대비 · 현재 ' +
    delta(result.baseline) +
    ' → 1위 ' +
    delta(top.multiplier) +
    '</p>' +
    line('1위 적용 중 강도', top.powers) +
    line('1위 예상 유효율', top.efficiencies) +
    '<p class="hint">주기당 공백 (공증 / 낙인) · 현재 ' +
    gap(result.current) +
    ' → 1위 ' +
    gap(top.cycle) +
    '</p>' +
    '<p class="hint">1위 스킬 쿨 (설정 순서) · ' +
    top.cycle.cooldowns.map((x) => fmt(x) + '초').join(' / ') +
    '</p></details></div>'
  );
}

function partyForm(m) {
  const p = m.party;
  if (!p) return '';
  const inputs = (obj, prefix, fields) =>
    group(fields.map(([key, label, max, min]) => field(prefix + key, label, obj[key], max, min)).join(''));
  const atk = (k, label) => [k, label, 1e9, 1];
  const missing = p.skills.filter((s) => s.assumed).map((s) => esc(s.name));
  return (
    '<details><summary>파티 기본 공격력 · 버프 강도 · 스킬 주기 설정</summary>' +
    '<p class="hint">파티 딜 추정 · 기본은 딜러 3명의 기본 공격력이 서포터와 같고 각자 딜 지분이 ⅓인 조건입니다.</p>' +
    (missing.length || p.base === 1
      ? '<p class="hint">툴팁 부족 · ' +
        [...missing, ...(p.base === 1 ? ['공격력 비율'] : [])].join(', ') +
        '에 예시값을 사용합니다. 아래에서 수정하세요.</p>'
      : '') +
    (!m.identity.unit
      ? '<p class="hint">' +
        m.identity.name +
        ' 기본 피증은 10% 가정입니다. 게임 내 수치와 다르면 변경하세요.</p>'
      : '') +
    inputs(p, '', [atk('base', '서포터'), ...['d1', 'd2', 'd3'].map((k, i) => atk(k, '딜러 ' + (i + 1)))]) +
    '<p class="hint">습득 패시브와 인식한 아크 그리드 상시 효과를 합산합니다. 누락된 장비 효과는 직접 더하세요.</p>' +
    inputs(p, '', [
      ['atk', '아공강 (기량·보석 제외 %)', 1000],
      ['damage', '아피강 (아덴 보석 포함 %)', 1000],
      ['brand', '낙인력 (%)', 1000],
      ['brandBase', '낙인 기본 피증 (%)'],
      ...(m.identity.unit ? [] : [['identityBase', '아덴 기본 피증 (%)']]),
    ]) +
    inputs(p, '', [
      ['passive', '패시브 쿨감 (%)', 99],
      ['mana', '마나의 흐름 최대 중첩 (%)', 99],
      ['delay', '쿨마다 추가 지연 (초)'],
    ]) +
    p.skills
      .map(
        (s, i) =>
          '<strong>' +
          esc(s.name) +
          (s.assumed ? ' · 예시' : '') +
          '</strong>' +
          inputs(s, 's' + i, [
            ['cd', '빠른 준비 적용 후 쿨 (초)', 600, 0.01],
            ['haste', '보석 쿨감 (%)', 99],
            ['time', '유효 지속 (초)', 600, 0.01],
            ...(i < 2
              ? [
                  ['power', '트포 포함 공증 (%)'],
                  ['gem', '지원 보석 (%)'],
                ]
              : []),
          ]),
      )
      .join('') +
    '<strong>아덴 수급</strong><p class="hint">이론 순위는 최대 단계 기준입니다. 현재 특성에서 최대 단계의 지속과 시전 간격을 입력하면 이론 가동률도 수급에 따라 달라집니다. 둘 다 0이면 아덴 상시 적용으로 봅니다.</p>' +
    inputs(p, '', [
      ['active', '최대 단계 지속 (초)', 3600],
      ['interval', '시전 간격 (초)', 3600],
      ['fixed', '신속·특화 무관 수급 (%)'],
    ]) +
    '</details>' +
    '<details><summary>파티 딜 상승률 계산 기준</summary>' +
    '<p class="hint">공증은 서포터와 딜러의 기본 공격력 비율을 반영해 지속시간으로 가중합니다. 기량은 아공강에, 특화는 아덴 강도와 수급에 반영합니다. 각 효과의 강도에 유효율을 곱해 평균을 구하고 세 배율을 곱합니다.</p>' +
    '<p class="hint">공증끼리, 낙인끼리 각각 한 주기에 한 번씩 교대합니다. 가장 긴 쿨이 지속 합 이하면 신속을 낮춰도 유지됩니다. 실측 유효율은 현재 대비 유지율 비율로 보정합니다. 아덴 수급은 쿨 회전과 게이지 획득량에 비례한다고 가정합니다.</p>' +
    '<p class="hint">효과 간 독립 가정입니다. 위치·딜몰이·스킬 간 시전 충돌·조건부 효과와 아덴의 추가 낙인은 별도로 모의하지 않습니다. 실제 전투 결과와 다를 수 있습니다.</p></details>'
  );
}

function partyValues(p, num, get) {
  if (!p) return null;
  const read = (obj, prefix) =>
    Object.fromEntries(
      Object.entries(obj).map(([k, v]) => [
        k,
        typeof v === 'number' && (k !== 'identityBase' || get('identityBase')) ? num(prefix + k) : v,
      ]),
    );
  return { ...read(p, ''), skills: p.skills.map((s, i) => read(s, 's' + i)) };
}

function specHint(m,projection = supportProjection(m)) {
  if (projection.power != null && projection.gain != null) {
    const stat = m.values[1];
    return '<p class="hint" id="opt-specHint">계산 특화 ' +
      fmt(stat) +
      '에서 100 추가 시 아덴 강도 ' +
      delta(projection.powerAt(stat + 100) / projection.powerAt(stat)) +
      ' · 게이지 획득량 ' +
      delta(projection.gainAt(stat + 100) / projection.gainAt(stat)) +
      ' (상대 변화, 추가 효과 제외)</p>';
  }
  return '';
}

function identityForm(m) {
  const rule = m.identity;
  if (!rule) return '';
  const projection = supportProjection(m);
  const pct = (key) => fmt(100 * specRate(rule, key)) + '%p';
  const tag = (label, key) => '<span>' + label + ' ' + fmt(rule[key]) + ' · +' + pct(key) + '</span>';
  let html =
    '<div class="optSpec"><h3>' +
    rule.name +
    ' · 특화 100당</h3><div class="p2Tags">' +
    tag('효율', 'power') +
    tag('수급', 'gain') +
    (rule.heal ? tag('회복', 'heal') : '') +
    '</div>' +
    '<p class="hint">공식 계수와 툴팁 환산 추정치입니다. 회복은 순위에서 제외합니다.</p>' +
    (m.role === 'dealer'
      ? '<p class="hint">딜러 스타일로 조회했습니다. 현재 특성 기준의 서포터 가정이며 지원 패시브는 따로 확인하세요.</p>'
      : '') +
    (['power', 'gain'].some((k) => projection[k] != null && projection[k] !== specRate(rule, k))
      ? '<p class="hint">환산치와 다른 효과는 현재 캐릭터의 툴팁 비율을 사용합니다.</p>'
      : '');
  html += specHint(m,projection);
  if (!rule.unit)
    return (
      html +
      '<p class="hint">신앙 게이지 수급은 타격 기준입니다. 각성기 등 고정 수급은 별도 계산하지 않습니다.</p></div>'
    );
  const n = rule.seconds.length;
  const label = (i) => i + 1 + rule.unit;
  const choices = rule.seconds
    .map(
      (v, i) =>
        '<option value="' + (i + 1) + '">' + label(i) + ' · ' + rule.damage[i] + '% · ' + v + '초</option>',
    )
    .join('');
  const inputs = (prefix, unit, max) =>
    rule.seconds.map((_, i) => field(prefix + i, label(i) + ' ' + unit, 0, max)).join('');
  return (
    html +
    '<label>현재 운용<select id="opt-cast"><option value="default">기록 없음 · ' +
    label(n - 1) +
    ' 가정</option>' +
    choices +
    '<option value="mix">혼합 사용 · 직접 입력</option></select></label>' +
    '<div id="opt-mixBox" hidden>' +
    group(inputs('count', '횟수', 99999)) +
    (rule.job === '바드'
      ? '<label class="optCheck"><input type="checkbox" id="opt-direct"> 버블별 피해 비중 직접 입력</label>' +
        '<div id="opt-shareFields" hidden>' +
        group(inputs('damage', '피해 (%)', 100)) +
        '<p class="hint">용맹 중 들어간 파티 피해만 100%로 나눠 주세요. 지속시간으로 다시 가중하지 않습니다.</p></div>'
      : '') +
    '<p class="hint">횟수만 입력하면 피해가 고르게 발생한다고 가정하고 사용 횟수와 지속시간으로 가중합니다.</p></div>' +
    (rule.major
      ? field('major', '메이저 코드 동반 비중 (%) · 기본 0%', 0) +
        '<p class="hint">기본 피증의 20%를 동반 비중만큼 더하는 가정입니다. 버프 시간을 추가로 합산하지 않습니다.</p>'
      : '') +
    '<details><summary>추천 배분에서 ' +
    rule.unit +
    ' 운용 변경</summary><label>비교할 운용<select id="opt-targetCast"><option value="0">현재와 동일</option>' +
    choices +
    '</select></label>' +
    '<p class="hint">변경하면 실측 기반 순위에 운용 변경 효과도 포함됩니다. 동일 자원당 지속시간 비율로 유효율을 한 번만 보정합니다.</p></details>' +
    '<p id="opt-castSummary" class="hint"></p>' +
    (rule.job === '도화가'
      ? '<p class="hint">' +
        (rule.refund
          ? '습득한 패시브에서 2구슬 소모량의 5% 환급을 확인했습니다.'
          : '2구슬 환급 툴팁이 확인되지 않아 환급을 제외했습니다.') +
        ' 1구슬은 해당 패시브가 있는 경우의 비교입니다.</p>'
      : '') +
    '<p class="hint">아덴 유효율은 버프 중 파티 피해 비중으로 해석합니다. 2부 공식 집계식은 미확인입니다. 이론 순위는 최대 단계 기준입니다.</p></div>'
  );
}

function readIdentity(m, get, num) {
  const rule = m.identity;
  if (!rule?.unit) return {};
  const mixed = get('cast').value === 'mix';
  const direct = mixed && get('direct')?.checked;
  get('mixBox').hidden = !mixed;
  if (get('shareFields')) get('shareFields').hidden = !direct;
  const counts = rule.seconds.map((_, i) =>
    mixed ? num('count' + i) : Number((Number(get('cast').value) || rule.seconds.length) === i + 1),
  );
  const shares = direct ? rule.seconds.map((_, i) => num('damage' + i)) : null;
  const major = rule.major ? num('major') : 0;
  const mix = castMix(rule, counts, shares, major);
  const projection = supportProjection(m);
  get('castSummary').textContent = mix
    ? '현재 기본 피증 평균 ' +
      fmt(mix.base) +
      '% · 자원 1개당 ' +
      fmt(mix.secondsPerUnit) +
      '초' +
      (projection.power != null
        ? ' · 특화' +
          (major ? '·메이저 코드' : '') +
          ' 반영 약 ' +
          fmt(mix.base * (projection.powerAt(m.values[1]) + mix.bonus)) +
          '%'
        : '')
    : '입력 확인 · 사용 횟수는 1회 이상, 피해 비중 합계는 100%, 메이저 코드 비중은 0~100%입니다.';
  return { counts, shares, major, targetLevel: Number(get('targetCast').value) };
}

function timingTable(m,{current,best}) {
  const time=n=>fmt(n)+'초';
  const pair=(a,b)=>time(a)+' → '+time(b);
  const conditional=current.skills.some(s=>s.conditional);
  const note=current.period
    ? '<p class="hint">'+current.note+(current.alternatePeriod && current.alternatePeriod!==current.period
      ? ' · 적중 보너스 제외 시 '+pair(current.alternatePeriod,best.alternatePeriod):'')+'</p>'
    : '';
  const linked=current.skills.some(s=>s.refund);
  return note+'<div class="p2Table"><table><thead><tr><th>스킬</th><th>기본</th><th>트포 적용</th><th>가속</th><th>현재</th><th>추천</th></tr></thead><tbody>'+
    current.skills.map((s,i)=>'<tr><td>'+esc(s.name)+(s.conditional?' *':'')+(s.refund?' †':'')+'</td><td>'+time(s.base)+'</td><td>'+
      (s.base===s.cd?'–':time(s.cd))+'</td><td>'+(s.haste?fmt(s.haste)+'%':'–')+'</td><td>'+time(s.time)+'</td><td>'+time(best.skills[i].time)+'</td></tr>').join('')+
    '</tbody></table></div><p class="hint">선택 트포, 가속 보석, 확인된 패시브와 신속을 적용한 이론값입니다. 시전 동작과 스킬 간 대기 시간은 제외합니다.'+
    (conditional?' * 적중·확률·상태 조건과 초기화는 표에서 제외합니다.':'')+
    (linked?' † 연계 스킬을 쿨마다 사용해 남은 시간을 줄인 추정치입니다.':'')+'</p>';
}

function critPanel(model) {
  const detail = currentCritBreakdown(model);
  if (!detail) return '<div class="critPanel">치명타 적중률 · 툴팁 미확인</div>';
  const {rate,rows,local} = detail;
  const line = (name,note,value) =>
    '<div class="critLine"><dt>'+esc(name)+(note?' <small>'+esc(note)+'</small>':'')+'</dt><dd>'+value+'</dd></div>';
  const individual = local.length ? '<div class="critLocal">스킬별 추가 효과 · 합산 제외<dl>'+
    local.map(s=>line(s.name,s.hitLabel,s.forced||s.equalSecondHit?'확정 치명':fmt(s.crit)+'%')).join('')+'</dl></div>' : '';
  const pending = model.dealer.conditionalCrit??[];
  const conditional = pending.length ? '<div class="critLocal">조건부 효과 · 순위 계산 제외<dl>'+
    pending.map(s=>line(s.name,s.condition,s.forced?'확정 치명':fmt(s.crit)+'%')).join('')+'</dl></div>' : '';
  return '<details class="critPanel">'+
    '<summary class="critHead">치명타 적중률<strong>'+fmt(rate)+'%</strong></summary>'+
    '<div class="critBreakdown"><dl>'+rows.map(r=>line(r.name,r.note,fmt(r.value)+'%')).join('')+'</dl>'+
    individual+conditional+'</div></details>';
}

// Keep edits separate per character, equipped core names and selected preset.
// In-memory only: a tab switch is safe, no combat records are sent or stored on disk.
const dealerEdits = new WeakMap();
function mountDealer(root, model, data, icons) {
  const choices = coreChoices(model,data.arkGrid?.Slots);
  const html = choices.map(({code,label,equipped,alias},i) =>
    '<option value="'+i+'">'+(equipped?'장착 · ':'')+(alias?alias+' ':'')+(code?code+' · ':'')+esc(label)+'</option>'
  ).join('');
  root.innerHTML = '<h2>전투 특성 최적화 <small>'+esc(model.job)+' · '+esc(model.style)+'</small></h2>'+
    '<div class="coreRanks"><label for="opt-core">질서 코어</label>'+
    '<select id="opt-core">'+html+'</select>'+
    '<div class="shareEditor" hidden><div class="shareHead"><strong>주력기 딜 지분</strong>'+
    '<button type="button" id="share-reset">초기화</button><button type="button" id="share-add">+ 주력기</button></div>'+
    '<div id="share-rows"></div><div class="shareInfo"><span id="share-cycle"></span><span id="share-rest"></span></div></div>'+
    '<div id="opt-results" aria-live="polite"></div></div>'+critPanel(model);
  const select = root.querySelector('#opt-core');
  const out = root.querySelector('#opt-results');
  const editor=root.querySelector('.shareEditor');
  const rows=root.querySelector('#share-rows');
  const add=root.querySelector('#share-add');
  const reset=root.querySelector('#share-reset');
  const cycle=root.querySelector('#share-cycle');
  const rest=root.querySelector('#share-rest');
  const drafts=dealerEdits.get(data)??new Map();
  dealerEdits.set(data,drafts);
  let code,options,defaults,draft;
  function draw() {
    const manual=draft.filter(x=>x.value!==''||x.bad).map(x=>({name:x.name,value:x.bad?NaN:Number(x.value)}));
    const {result,status,applied}=manual.length?coreRanking(model,code,manual):defaults;
    const note=manual.length?status:applied.length?status+' 반영':status+' · 기본 이론';
    const sum=applied.reduce((n,x)=>n+x.value,0);
    reset.disabled=!manual.length && draft.length<=1 && draft[0]?.name===options[0];
    add.disabled=draft.length>=options.length;
    rest.textContent=!manual.length && applied.length>1?'표본 '+applied.length+'개':
      applied.length?'기타 '+fmt(Math.max(0,100-sum))+'%':'';
    cycle.textContent=result.reason?'':cycleHint(model,result,applied.filter(x=>x.value>0))||
      (manual.length?'스킬 쿨타임 기준':'전투 분석기의 피해량 지분을 입력하세요.');
    for(const [i,input] of Array.from(rows.querySelectorAll('input')).entries()) {
      const preset=!manual.length && defaults.applied.length===1 && defaults.applied.find(x=>x.name===draft[i].name);
      input.placeholder=preset?fmt(preset.value):'입력';
    }
    cycle.title=result.projection?.current.note||dealerCycles[model.style]?.limit||'';
    out.innerHTML=result.rows.length?'<h3>추천 TOP 5 <small>'+esc(note)+' · 특화 고정 · 추정</small></h3>'+
      rankingTable(result,icons,model):'<p class="shareError" role="alert">'+esc(result.reason)+'</p>';
  }
  function renderRows() {
    rows.replaceChildren();
    draft.forEach((entry,i)=>{
      const line=document.createElement('div');
      line.className='shareRow';
      line.innerHTML='<select aria-label="주력기 '+(i+1)+'"></select>'+
        '<label><input aria-label="딜 지분 '+(i+1)+'" type="number" min="0" max="100" step="any" inputmode="decimal">%</label>'+
        (draft.length>1?'<button type="button" aria-label="주력기 '+(i+1)+' 삭제">×</button>':'');
      const skill=line.querySelector('select');
      for(const name of options) skill.add(new Option(name,name));
      skill.value=entry.name;
      const input=line.querySelector('input');
      input.value=entry.value;
      input.oninput=()=>{
        entry.bad=input.validity.badInput;
        entry.value=input.value;
        draw();
      };
      skill.onchange=()=>{entry.name=skill.value;draw();};
      if(draft.length>1) line.querySelector('button').onclick=()=>{
        draft.splice(i,1);renderRows();
      };
      rows.append(line);
    });
    draw();
  }
  function loadCore(clear=false) {
    code=choices[select.selectedIndex].code;
    options=shareOptions(model,code);
    defaults=coreRanking(model,code);
    editor.hidden=!options.length;
    draft=clear?null:drafts.get(code);
    if(!draft) draft=options.length?[{name:options[0],value:''}]:[];
    drafts.set(code,draft);
    renderRows();
  }
  add.onclick=()=>{
    const name=options.find(x=>!draft.some(s=>s.name===x));
    if(name){draft.push({name,value:''});renderRows();rows.lastElementChild.querySelector('select').focus();}
  };
  reset.onclick=()=>loadCore(true);
  select.onchange=()=>loadCore();
  mountPet(root,data,()=>{
    Object.assign(model,optimizerProfile(data));
    root.querySelector('.critPanel').outerHTML=critPanel(model);
    loadCore();
  });
  loadCore();
}

function optimizerLayout(m) {
  return '<div class="optOutput"><div id="opt-best" aria-live="polite"></div>'+supportInputs(m)+
    '<p class="hint" id="opt-warning" role="status" hidden></p>'+
    '<details id="opt-ranks"><summary>추천 순위 <span id="opt-rankInfo"></span></summary>'+
    '<p class="hint" id="opt-stats">계산 특성 · '+STAT_NAMES.map((n,i)=>n+' '+fmt(m.values[i])).join(' / ')+'</p>'+
    '<div id="opt-results"></div></details>'+
    '<details id="opt-timing"><summary>스킬 쿨타임 <span id="opt-period"></span></summary><div id="opt-times"></div></details></div>';
}

export function mountOptimizer(root, data) {
  const m = optimizerProfile(data);
  if (!m) {
    root.innerHTML =
      '<h2>전투 특성 최적화</h2><p class="hint">프로필 수치와 32P 배분이 누락되었거나 서로 맞지 않습니다. 게임 내 프리셋을 확인하고 캐릭터를 갱신해 주세요.</p>';
    return;
  }
  const icons = statLabels(data);
  if (m.role === 'dealer') return mountDealer(root,m,data,icons);
  root.innerHTML =
    '<h2>전투 특성 최적화 <small>' +
    esc(m.job) +
    ' · ' +
    esc(m.style) +
    '</small></h2>' +
    optimizerLayout(m) + critPanel(m);
  const get = (id) => root.querySelector('#opt-' + id);
  const num = (id) => get(id).valueAsNumber;
  const out = get('results');
  const message = get('warning');
  function best(result, label) {
    const first = result.rows[0];
    const box = get('best');
    box.replaceChildren();
    get('ranks').hidden=!first;
    get('timing').hidden=!first;
    const timing=result.projection;
    if(first && timing) {
      const {current,best}=timing;
      get('period').textContent=current.period?current.label+' 추정 '+fmt(current.period)+'초 → '+fmt(best.period)+'초':
        current.skills.length+'개 자동 계산';
      get('times').innerHTML=timingTable(m,timing);
    } else {
      get('period').textContent='정보 부족';
      get('times').textContent='스킬 정보가 없어 신속의 쿨감 비율만 비교합니다. 별도 공격은 주기를 고정합니다.';
    }
    message.hidden=true;
    if (!first) return;
    get('rankInfo').textContent=(result.rank?'현재 '+fmt(result.rank)+'위 · ':'')+fmt(result.count)+'개 비교';
    box.innerHTML =
      '<div class="optLead"><strong>' +
      label +
      ' 추천</strong><span>'+(m.role==='support'?'파티 피해':'기대 피해')+' <b>' +
      delta(first.score) +
      '</b></span></div>' +
      '<div class="optDiff">' +
      first.allocation
        .map((value, i) => {
          const diff = value - m.points[i];
          return (
            '<div>' +
            icons[i] +
            '<div class="optPoints"><span>'+m.points[i]+' <span aria-hidden="true">→</span></span><strong>' +
            value +
            ' P</strong></div><small class="' +
            (!diff ? '' : diff > 0 ? 'more' : 'less') +
            '">' +
            (diff ? (diff > 0 ? '+' : '') + diff + ' P' : '유지') +
            '</small></div>'
          );
        })
        .join('') +
      '</div>';
  }
  const draw = () => {
    const common = { minimum: [0,0,0,0], step: [100,100,100,100] };
    const mix = readIdentity(m, get, num);
    const party = partyValues(m.party, num, get);
    const { measured, theoretical } = rankSupport(m, {
      ...common,
      ...mix,
      party,
      attackEfficiency: num('attackEfficiency'),
      identityEfficiency: num('identityEfficiency'),
      brandEfficiency: num('brandEfficiency'),
    });
    if (measured.rows.length) best(measured, '실측 기반');
    else best(theoretical, '이론');
    const warning = !m.identity
      ? ''
      : !m.buff || !m.values[1]
        ? '특화의 아덴 강화 효과를 확인할 수 없어 현재 특화 포인트를 고정했습니다.'
        : !m.gauge
          ? '게이지 획득량 툴팁이 없어 아덴 유효율에 시전 빈도 변화만 반영합니다.'
          : '';
    const partial=['attackEfficiency','identityEfficiency','brandEfficiency'].some(k=>get(k).value);
    message.textContent=(!measured.rows.length && partial ? measured.reason : theoretical.reason)||warning;
    message.hidden=!message.textContent;
    out.innerHTML =
      '<div class="optRankings">' +
      (measured.rows.length || ['attackEfficiency', 'identityEfficiency', 'brandEfficiency'].some(k => get(k).value)
        ? supportPanel(measured, false, icons, m)
        : '<div id="opt-measured" hidden></div>') +
      (measured.rows.length ? '<details><summary>이론 순위 비교</summary>' : '') +
      supportPanel(theoretical, true, icons, m, party, m.identity?.major) +
      (measured.rows.length ? '</details>' : '') +
      '</div>';
  };
  mountPet(root,data,()=>{
    Object.assign(m,optimizerProfile(data));
    if (get('specHint')) get('specHint').outerHTML=specHint(m);
    get('stats').textContent='계산 특성 · '+STAT_NAMES.map((n,i)=>n+' '+fmt(m.values[i])).join(' / ');
    root.querySelector('.critPanel').outerHTML=critPanel(m);
    draw();
  });
  root.oninput = draw;
  if (get('reset')) get('reset').onclick = () => {
    for (const input of root.querySelectorAll('input')) {
      if (input.type === 'checkbox') input.checked = input.defaultChecked;
      else input.value = input.defaultValue;
    }
    for (const select of root.querySelectorAll('select')) select.selectedIndex = 0;
    draw();
  };
  draw();
}

function supportInputs(m) {
  return '<div id="opt-support"><button type="button" id="opt-reset">초기화</button>' +
    '<p class="hint">같은 전투의 유효율을 입력하세요.</p>' +
    group(
      field('attackEfficiency', '공증 유효율 (%)', '') +
      field('identityEfficiency', '아덴 유효율 (%)', '') +
      field('brandEfficiency', '낙인 유효율 (%)', '')
    ) +
    '<details class="optIdentity"><summary>아덴 운용과 파티 설정</summary>' +
    identityForm(m) + partyForm(m) + '</details></div>';
}
