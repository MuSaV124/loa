import { dealerSettings } from './dealer-stats.js';
import { STAT_NAMES, optimizerProfile, rankStats, rankSupport, compareStatShares } from './stat-optimizer.js';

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

function rankingTable(result, labels) {
  return (
    '<div class="p2Table"><table><thead><tr><th>순위</th>' +
    labels.map((n) => '<th>' + n + '</th>').join('') +
    '<th>' +
    (result.reference ? '파티 딜 변화' : '현재 대비') +
    '</th></tr></thead><tbody>' +
    result.rows
      .map(
        (r, i) =>
          '<tr><td>' +
          (i + 1) +
          (r.distance ? '' : result.changedCast ? ' · 동일P' : ' · 현재') +
          '</td>' +
          r.allocation.map((p) => '<td>' + p + '</td>').join('') +
          '<td>' +
          delta(r.score) +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table></div><p class="hint">1위 예상 특성 · ' +
    STAT_NAMES.map((n, i) => n + ' ' + fmt(result.rows[0].stats[i])).join(' / ') +
    '</p>'
  );
}

function supportPanel(result, theoretical, icons, party, major) {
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
    rankingTable(result, icons) +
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
  if (projection.power != null && projection.gain != null) {
    const stat = m.values[1];
    html +=
      '<p class="hint">현재 특화 ' +
      fmt(stat) +
      '에서 100 추가 시 아덴 강도 ' +
      delta(projection.powerAt(stat + 100) / projection.powerAt(stat)) +
      ' · 게이지 획득량 ' +
      delta(projection.gainAt(stat + 100) / projection.gainAt(stat)) +
      ' (상대 변화, 추가 효과 제외)</p>';
  }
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

function scopeLabel(s) {
  return [s.forced && '확정 치명', s.perCrit && ('치적 1%p당 피해 +'+fmt(s.perCrit)+'%'+(s.cap?' (최대 '+fmt(s.cap)+'%)':'')),
    s.critDamageRate && '치적 1%p당 치피 +'+fmt(s.critDamageRate)+'%p',
    s.crit && '치적 +'+fmt(s.crit)+'%p', s.damage && '치피 +'+fmt(s.damage)+'%p',
    s.specDamage && '특화 치피 +'+fmt(s.specDamage)+'%p',s.onCrit && '치명 시 피해 +'+fmt(s.onCrit)+'%',
    s.speed && '이속 +'+fmt(s.speed)+'%p',s.separate && '별도 주기'].filter(Boolean).join(' · ');
}

function shareTable(m,c) {
  const scope=m.dealer.scope;
  const name=scope?esc(scope.name):'쿨감과 무관한 공격';
  const rows=compareStatShares(m,c);
  if(rows.length<2) return '';
  const info=scope?scopeLabel(scope):'치명·기량 등 공통 효과만 적용';
  return '<div class="optCases">'+
    '<p class="hint">'+(info?info+' · ':'')+
    '비중을 선택하면 추천에 반영됩니다.</p>'+
    '<div class="p2Table"><table><thead><tr><th>비중</th><th>치명</th><th>특화</th><th>신속</th><th>기량</th><th>현재 대비</th></tr></thead><tbody>'+
    rows.map(r=>'<tr class="'+(r.selected?'optSelected':'')+'"><td><button type="button" data-share="'+r.share+'" aria-pressed="'+r.selected+'" aria-label="'+name+' '+fmt(r.share)+'% 적용">'+fmt(r.share)+'%</button></td>'+
      r.allocation.map(n=>'<td>'+n+'</td>').join('')+'<td>'+delta(r.score)+'</td></tr>').join('')+'</tbody></table></div></div>';
}

function quickControls(d) {
  const scope=d.scope;
  const percent=(id,label)=>'<label><span>'+label+(id==='skill0'?' <em id="opt-unused">미반영</em>':'')+'</span><span><input type="number" id="opt-'+id+
    '" min="0" max="100" step="any" value="0"><i>%</i></span></label>';
  return '<div class="optQuick">'+
    percent(scope?'skill0':'fixed',scope?esc(scope.name)+' 비중':'쿨감 무관 피해 비중')+
    '</div>';
}

function timingTable(m,{current,best,fixedScore}) {
  const time=n=>fmt(n)+'초';
  const pair=(a,b)=>time(a)+' → '+time(b);
  const conditional=current.skills.some(s=>s.conditional);
  const scope=m.role==='dealer'&&m.dealer.skills.some(s=>s.separate);
  const note=current.period
    ? '<p class="hint">'+current.note+(current.alternatePeriod && current.alternatePeriod!==current.period
      ? ' · 적중 보너스 제외 시 '+pair(current.alternatePeriod,best.alternatePeriod):'')+'</p>'
    : scope?'<p class="hint">별도 공격은 '+(current.group?'해당 계열':'일반')+' 스킬 사용 빈도에 비례한다고 가정합니다. 변신 시간과 게이지 제한은 제외합니다.'+
      (fixedScore!=null?' 별도 공격 주기가 고정되면 같은 배분의 기대 피해는 현재 대비 '+delta(fixedScore)+'입니다.':'')+'</p>':'';
  const linked=current.skills.some(s=>s.refund);
  return note+'<div class="p2Table"><table><thead><tr><th>스킬</th><th>기본</th><th>트포 적용</th><th>가속</th><th>현재</th><th>추천</th></tr></thead><tbody>'+
    current.skills.map((s,i)=>'<tr><td>'+esc(s.name)+(s.conditional?' *':'')+(s.refund?' †':'')+'</td><td>'+time(s.base)+'</td><td>'+
      (s.base===s.cd?'–':time(s.cd))+'</td><td>'+(s.haste?fmt(s.haste)+'%':'–')+'</td><td>'+time(s.time)+'</td><td>'+time(best.skills[i].time)+'</td></tr>').join('')+
    '</tbody></table></div><p class="hint">선택 트포, 가속 보석, 확인된 패시브와 신속을 적용한 이론값입니다. 시전 동작과 스킬 간 대기 시간은 제외합니다.'+
    (conditional?' * 적중·확률·상태 조건과 초기화는 표에서 제외합니다.':'')+
    (linked?' † 연계 스킬을 쿨마다 사용해 남은 시간을 줄인 추정치입니다.':'')+'</p>';
}

function optimizerLayout(m) {
  const support=m.role==='support';
  return '<div class="optOutput"><div id="opt-best" aria-live="polite"></div>'+
    (support?supportInputs(m):quickControls(m.dealer))+
    '<p class="hint" id="opt-warning" role="status" hidden></p>'+
    (support?'':'<details id="opt-cases"><summary>피해 비중별 비교</summary><div id="opt-scenarios"></div></details>')+
    '<details id="opt-ranks"><summary>추천 순위 <span id="opt-rankInfo"></span></summary>'+
    '<p class="hint">현재 특성 · '+STAT_NAMES.map((n,i)=>n+' '+fmt(m.values[i])).join(' / ')+'</p>'+
    '<div id="opt-results"></div></details>'+
    '<details id="opt-timing"><summary>스킬 쿨타임 <span id="opt-period"></span></summary><div id="opt-times"></div></details>'+
    (support?'':dealerInputs(m))+'</div>';
}

function dealerInputs(m) {
  const d=m.dealer, c=dealerSettings(m);
  const notes=[
    d.adrenaline && '아드레날린 최대 중첩 치적 +'+fmt(d.adrenaline)+'%p',
    d.keen && '예리한 둔기 치피 +'+fmt(d.keen)+'%p',
    d.passive.crit && '습득 패시브 치적 +'+fmt(d.passive.crit)+'%p',
    d.captain && '돌격대장 이속 증가량의 '+fmt(d.captain)+'%',
    d.passive.damage && '습득 패시브 치피 '+(d.passive.damage>0?'+':'')+fmt(d.passive.damage)+'%p',
    d.passive.perCrit && '공통 치적 비례 피해 최대 +'+fmt(d.passive.cap)+'%',
    d.passive.onCrit && '치명 시 피해 +'+fmt(d.passive.onCrit)+'%',
    d.passive.msToCrit && '기민함 · 신속 이속의 '+fmt(d.passive.msToCrit)+'% → 치적, 공속의 '+fmt(d.passive.asToDamage)+'% → 치피',
    d.passive.speed && '패시브 이속 +'+fmt(d.passive.speed)+'%p',
    ...d.buffs.map(b=>esc(b.name)+(b.kind==='crit'?' 치적':' 치피')+' +'+fmt(b.value)+'%p · '+b.duration+'초'),
  ].filter(Boolean);
  const knob=(key,label,max=100,min=0)=>field(key,label,c[key],max,min);
  const options=(d.skills.some(s=>s.specDamage)?'<option value="-2">핸드건 치피 · 스킬 비중 사용</option>':'')+m.damage.map((x,i)=>'<option value="'+i+'">'+esc(x.text)+'</option>').join('');
  return '<details class="optIdentity" id="opt-dealer"><summary>세부 계산 설정</summary>'+
    '<button type="button" id="opt-reset">초기화</button><h3>전투 조건</h3>'+
    (notes.length?'<details><summary>적용된 효과</summary><p class="hint">'+notes.join('<br>')+'</p></details>':'')+
    group(knob('extra','추가 치적 (패시브 포함 %p)',1000)+knob('critical','치피 (예둔 포함 %)',2000,100)+
      knob('rotation','쿨타임 활용률 (%)')+
      (d.scope?knob('fixed','기타 쿨감 무관 피해 비중 (%)'):'')+
      (d.adrenaline?knob('uptime','아드레날린 풀중첩 비율 (%)'):'')+
      (d.captain?knob('moveExtra','신속 외 이속 증가 (%p)',200)+knob('moveCap','이속 증가 상한 (%p)',200):'')+
      (d.stream?knob('stream','스트림 평균 치적 (최대 '+fmt(d.stream)+'%p)',d.stream):'')+
      d.buffs.map((b,i)=>field('buff'+i,esc(b.name)+(b.kind==='crit'?' 치적':' 치피')+' 활용률 (%)',100)).join(''))+
    '<details><summary>계산 방법</summary><p class="hint">추가 치적은 아드레날린과 자동 감지한 스킬 효과를 제외한 값입니다. 쿨타임 활용률 0%는 단발, 100%는 쿨마다 사용하는 경우입니다.</p>'+
    (d.buffs.length?'<p class="hint">시간제 버프는 지속시간과 예상 쿨타임으로 구한 가동률에 활용률을 곱합니다. 같은 치적 시너지는 가장 높은 값 한 개만 적용합니다.</p>':'')+
    '</details>'+
    (d.skills.length>(d.scope?1:0)?'<h3>스킬별 현재 피해 비중 (%)</h3><p class="hint">같은 피해를 두 번 넣지 마세요. 기타 쿨감 무관 비중과 합쳐 100% 이내로 입력하고, 나머지는 일반 쿨타임을 적용합니다.</p>'+
      group(d.skills.map((s,i)=>i===0&&d.scope?'':field('skill'+i,esc(s.name)+(scopeLabel(s)?' · '+scopeLabel(s):''),0)).join('')):'')+
    (options?'<h3>특화 비교</h3>'+group('<label>적용 대상<select id="opt-effect"><option value="-1">현재 포인트 고정</option>'+options+'</select></label>'+
      knob('share','대상의 현재 피해 비중 (%)'))+
      '<p class="hint">대상과 비중을 지정하면 특화도 재배분합니다. 선택한 효과를 비례 환산하며 특화에 따른 수급량 변화는 제외합니다.'+(d.skills.some(s=>s.specDamage)?' 핸드건 치피는 위 스킬 비중을 사용합니다.':'')+'</p>':'')+
    '<p class="hint">인식한 효과만 적용한 이론 비교입니다. 스킬 비중과 특화 효과는 독립으로 가정하며, 마나와 시전 충돌, 별도로 설정하지 않은 조건부 효과는 제외합니다.</p></details>';
}

function dealerValues(m,get,num) {
  const c=dealerSettings(m);
  for (const key of ['extra','critical','rotation','fixed','uptime','moveExtra','moveCap','stream','share'])
    if(get(key)) c[key]=num(key);
  c.shares=c.shares.map((_,i)=>num('skill'+i));
  c.buffRates=c.buffRates.map((_,i)=>num('buff'+i));
  const target=get('effect');
  if (target) {
    c.effect=Number(target.value);
    get('share').disabled=c.effect<0;
  }
  return c;
}

export function mountOptimizer(root, data) {
  const m = optimizerProfile(data);
  if (!m) {
    root.innerHTML =
      '<h2>전투 특성 최적화</h2><p class="hint">프로필 수치와 32P 배분이 누락되었거나 서로 맞지 않습니다. 게임 내 프리셋을 확인하고 캐릭터를 갱신해 주세요.</p>';
    return;
  }
  const icons = statLabels(data);
  root.innerHTML =
    '<h2>전투 특성 최적화 <small>' +
    esc(m.job) +
    ' · ' +
    esc(m.style) +
    '</small></h2>' +
    optimizerLayout(m);
  const get = (id) => root.querySelector('#opt-' + id);
  const num = (id) => get(id).valueAsNumber;
  const out = get('results');
  const cases = get('cases');
  const message = get('warning');
  let activeSettings;
  function refreshCases() {
    if (cases?.open && activeSettings) get('scenarios').innerHTML=shareTable(m,activeSettings) ||
      '<p class="hint">다른 공격의 비중을 낮추면 비교할 수 있습니다.</p>';
  }
  if(cases) cases.ontoggle=refreshCases;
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
    if(cases) cases.hidden=!first;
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
    if (m.role === 'support') {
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
          ? supportPanel(measured, false, icons)
          : '<div id="opt-measured" hidden></div>') +
        (measured.rows.length ? '<details><summary>이론 순위 비교</summary>' : '') +
        supportPanel(theoretical, true, icons, party, m.identity?.major) +
        (measured.rows.length ? '</details>' : '') +
        '</div>';
      return;
    }
    const c={...common,...dealerValues(m,get,num)};
    if(get('unused')) get('unused').hidden=c.shares[0]!==0;
    const result = rankStats(m, {...c,role:'dealer'});
    activeSettings=result.reason?null:c;
    best(result,'이론');
    if (result.reason) {
      message.hidden=false;
      message.textContent=result.reason;
      out.replaceChildren();
      return;
    }
    refreshCases();
    const labels = ['치명·기량', '특화 지분', '쿨타임','돌격대장'];
    const a=result.applied;
    const assumptions=[
      c.effect===-2?'핸드건 특화 비교':c.effect<0?'특화 고정':'특화 대상 '+fmt(c.share)+'%',
      '쿨타임 활용 '+fmt(c.rotation)+'%',
      c.fixed && '쿨감 무관 '+fmt(c.fixed)+'%',
      m.dealer.adrenaline && '아드레날린 풀중첩 '+fmt(c.uptime)+'%',
      m.dealer.stream && '스트림 치적 +'+fmt(c.stream)+'%p',
      m.dealer.skills.length && '스킬별 비중 입력 '+fmt(c.shares.reduce((x,y)=>x+y,0))+'%',
    ].filter(Boolean);
    out.innerHTML =
      '<p class="hint">현재 공통 치적 '+fmt(a.crit)+'% · 치피 '+fmt(a.critical)+'%'+
      (m.dealer.captain?' · 돌격대장 피해 +'+fmt((a.captain-1)*100)+'%':'')+
      '</p><p class="hint">'+assumptions.join(' · ')+'</p>' +
      rankingTable(result, icons) +
      '<details><summary>효과별 기여도</summary><div class="p2Tags">' +
      result.rows[0].parts.slice(0,m.dealer.captain?4:3).map((p, i) => '<span>' + labels[i] + ' ' + delta(p) + '</span>').join('') +
      '</div></details>';
  };
  if(cases) cases.onclick=event=>{
    const button=event.target.closest('button[data-share]');
    if(!button) return;
    get(m.dealer.scope?'skill0':'fixed').value=button.dataset.share;
    draw();
    cases.querySelector('.optSelected button')?.focus({preventScroll:true});
  };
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
