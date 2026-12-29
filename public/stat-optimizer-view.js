import { STAT_NAMES, optimizerProfile, rankStats, rankSupport } from './stat-optimizer.js';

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
    '<p class="hint">' +
    caption +
    '</p>' +
    '<div class="optSummary"><strong>' +
    delta(top.score) +
    '</strong><small>' +
    status +
    '</small></div>' +
    rankingTable(result, icons) +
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
    '<details><summary>버프 강도와 가동률 상세</summary>' +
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
    '<details><summary>파티 기본 공격력 · 버프 강도 · 스킬 주기 설정</summary>' +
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
    '<div class="p2Tiles">' +
    icons
      .map(
        (name, i) =>
          '<div><small>' +
          name +
          ' · 현재 ' +
          fmt(m.values[i]) +
          '</small><strong>' +
          m.points[i] +
          ' P</strong></div>',
      )
      .join('') +
    '</div>' +
    '<div class="optSplit"><div class="optControls"><label>분석 역할<select id="opt-role"><option value="dealer">딜러 · 기대 피해</option><option value="support">서포터 · 공격 버프 기여</option></select></label>' +
    '<div id="opt-dealer">' +
    group(
      field('extra', '추가 치적 (%p)', 0, 1000) +
        field('critical', '치명타 피해 (%)', 200, 2000, 100) +
        field('rotation', '쿨타임 활용률 (%)', 100),
    ) +
    '<label>특화 적용 효과<select id="opt-effect"><option value="-1">현재 특화 고정</option>' +
    m.damage.map((x, i) => '<option value="' + i + '">' + esc(x.text) + '</option>').join('') +
    '</select></label>' +
    '<div id="opt-shareBox">' +
    field('share', '해당 효과를 받는 현재 피해 지분 (%)', '') +
    '</div>' +
    '<details><summary>딜러 입력 가이드</summary><p class="hint">추가 치적은 특성 외 효과만 입력하세요. 쿨타임 활용률 100%는 대기시간마다 즉시 시전, 0%는 단발 피해 기준입니다. 특화 효과를 고르지 않으면 현재 특화 포인트를 유지합니다. 툴팁에는 다른 스타일의 효과도 포함될 수 있으므로 현재 사용하는 효과만 선택하세요.</p></details></div>' +
    '<div id="opt-support"><p class="hint">전투 분석기에서 같은 전투의 유효율 세 가지를 입력하세요. 입력 전에도 이론 순위를 볼 수 있습니다.</p>' +
    group(
      field('attackEfficiency', '공증 유효율 (%)', '') +
        field('identityEfficiency', '아덴 유효율 (%)', '') +
        field('brandEfficiency', '낙인 유효율 (%)', ''),
    ) +
    identityForm(m) +
    partyForm(m) +
    '</div>' +
    '<details><summary>최소 포인트와 1P당 증가량 설정</summary>' +
    group(STAT_NAMES.map((name, i) => field('min' + i, name + ' 최소 P', 0, 16)).join('')) +
    group(STAT_NAMES.map((name, i) => field('step' + i, name + ' 증가량', 100, 1000, 1)).join('')) +
    '<p class="hint">기본 1P당 100입니다. 펫 등으로 변동 폭이 다르면 게임 내 1P 차이를 입력하세요.</p></details>' +
    '<details><summary>캐릭터 특화 툴팁</summary>' +
    (m.spec.map((s) => '<p class="hint">' + esc(s.text) + '</p>').join('') || '<p>확인된 효과 없음</p>') +
    '</details>' +
    '<details><summary>계산 가정과 한계</summary>' +
    '<p class="hint">32P · 각 최대 16P. 현재 특성 외 수치는 유지하고 치명·신속·선택한 특화 효과는 현재 툴팁에 비례한다고 가정합니다. 기량은 공지 기준입니다. 마나, 시전 시간, 게이지 임계점과 직업별 연계는 포함하지 않은 이론 비교입니다.</p></details></div>' +
    '<div class="optOutput"><div id="opt-best"></div><div id="opt-results" aria-live="polite"></div></div></div>' +
    '<button type="button" id="opt-dock" hidden></button>';
  const get = (id) => root.querySelector('#opt-' + id);
  const num = (id) => get(id).valueAsNumber;
  get('role').value = m.role;
  const out = get('results');
  const dock = get('dock');
  dock.onclick = () => get('best').scrollIntoView({ block: 'start' });
  function best(result, label) {
    const first = result.rows[0];
    dock.hidden = !first;
    const box = get('best');
    box.replaceChildren();
    if (!first) return;
    dock.textContent =
      label +
      ' · ' +
      first.allocation.map((value, i) => STAT_NAMES[i][0] + value).join(' ') +
      ' · ' +
      delta(first.score) +
      ' ↑';
    box.innerHTML =
      '<div class="optLead"><strong>' +
      label +
      ' 추천</strong><b>' +
      delta(first.score) +
      '</b></div>' +
      '<div class="optDiff">' +
      first.allocation
        .map((value, i) => {
          const diff = value - m.points[i];
          return (
            '<div>' +
            icons[i] +
            '<strong>' +
            value +
            ' P</strong><small class="' +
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
    const role = get('role').value,
      dealer = role === 'dealer',
      effect = Number(get('effect').value);
    get('dealer').hidden = !dealer;
    get('support').hidden = dealer;
    get('shareBox').hidden = effect < 0;
    const common = {
      minimum: STAT_NAMES.map((_, i) => num('min' + i)),
      step: STAT_NAMES.map((_, i) => num('step' + i)),
    };
    if (!dealer) {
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
      out.innerHTML =
        (warning ? '<p class="hint">' + warning + '</p>' : '') +
        '<div class="optRankings">' +
        supportPanel(measured, false, icons) +
        supportPanel(theoretical, true, icons, party, m.identity?.major) +
        '</div>';
      return;
    }
    const result = rankStats(m, {
      ...common,
      role,
      effect,
      share: num('share'),
      extra: num('extra'),
      critical: num('critical'),
      rotation: num('rotation'),
    });
    best(result, '이론');
    if (result.reason) {
      out.textContent = result.reason;
      return;
    }
    const labels = ['치명·기량', '특화 지분', '쿨타임'];
    out.innerHTML =
      '<h3>이론 TOP ' +
      result.rows.length +
      ' · 기대 피해</h3>' +
      '<p class="hint">' +
      fmt(result.count) +
      '개 비교 · ' +
      (result.rank ? '현재 ' + fmt(result.rank) + '위' : '현재 배분은 조건 밖') +
      (effect < 0 ? ' · 특화 고정' : '') +
      ' · 쿨타임 활용률 ' +
      num('rotation') +
      '%</p>' +
      rankingTable(result, icons) +
      '<div class="p2Tags">' +
      result.rows[0].parts.map((p, i) => '<span>' + labels[i] + ' ' + delta(p) + '</span>').join('') +
      '</div>';
  };
  root.oninput = draw;
  draw();
}
