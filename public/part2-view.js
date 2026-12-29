import { loadout } from './character-view.js';
import { esc, fmt, tags, note } from './view-helpers.js';
import { mountUpgrades } from './upgrade-view.js';
import { mountOptimizer } from './stat-optimizer-view.js';
import {
  infusionBudget,
  INFUSION_SLOTS,
  SLOTS,
  WEAPON_SLOTS,
  ARMOR_SLOTS,
  MATERIALS,
  VERSION,
  incomingElement,
  gemName,
  ENGRAVINGS,
  gemFusion,
  skillOpportunity,
  hitComparison,
  manaBudget,
  slotHoning,
  proficiency,
} from './part2-rules.js';
import { PATCH_COOLDOWNS, classChanges, SPECIALIZATION, cooldownEstimate } from './part2-cooldowns.js';

const field = (label, id, value, max = '', min = 0) =>
  `<label>${label}<input type="number" step="any" min="${min}" ${max !== '' ? 'max="' + max + '"' : ''} id="p2-${id}" value="${value ?? ''}" placeholder="직접 입력"></label>`;
const metric = (name, value) => `<div><small>${name}</small><strong>${value}</strong></div>`;
const tiles = (...items) => `<div class="p2Tiles">${items.join('')}</div>`;
const options = (names) => names.map((n) => `<option>${esc(n)}</option>`).join('');
const table = (heads, rows) =>
  `<div class="p2Table"><table><thead><tr>${heads.map((x) => '<th>' + x + '</th>').join('')}</tr></thead><tbody>${rows.map((row) => '<tr>' + row.map((cell) => '<td>' + cell + '</td>').join('') + '</tr>').join('')}</tbody></table></div>`;
const block = (title, contents) => `<section><h2>${title}</h2>${contents}</section>`;
const detail = (title, body) => `<details><summary>${title}</summary>${body}</details>`;

export function initPart2Market(root, kind) {
  const gem = kind === 'gem';
  const names = gem ? Array.from({ length: 12 }, (_, i) => gemName(12 - i)) : MATERIALS;
  root.innerHTML =
    '<div class="priceBar"><input type="search" aria-label="시세 품목 검색" placeholder="품목명 검색"><span role="status"></span><button type="button">시세 갱신</button></div>' +
    '<div class="priceGrid">' +
    names
      .map(
        (name) =>
          '<div class="priceCell"><span class="priceIcon" aria-hidden="true">' +
          (gem ? '◆' : '✦') +
          '</span><span>' +
          esc(name) +
          '</span><strong>조회 중</strong></div>',
      )
      .join('') +
    '</div>';
  const button = root.querySelector('button');
  const status = root.querySelector('[role=status]');
  const cells = [...root.querySelectorAll('.priceCell')];
  root.querySelector('input').oninput = (e) => {
    const term = e.target.value.replace(/\s/g, '');
    cells.forEach((cell, i) => {
      cell.hidden = !names[i].replace(/\s/g, '').includes(term);
    });
    root.querySelector('.priceGrid').classList.toggle(
      'empty',
      cells.every((c) => c.hidden),
    );
  };
  async function refresh() {
    button.disabled = true;
    let next = 0,
      failed = 0,
      oldest = Infinity;
    status.textContent = '최저가 조회 중…';
    async function worker() {
      while (next < names.length) {
        const i = next++,
          name = names[i],
          cell = cells[i];
        const price = cell.querySelector('strong');
        const query = new URLSearchParams({ mode: 'part2', kind, ...(gem ? { level: 12 - i } : { name }) });
        try {
          const response = await fetch('/api/market-prices?' + query);
          const data = await response.json();
          if (!response.ok || !data.ok || data.name !== name || data.apiVersion !== VERSION)
            throw new Error();
          const time = Date.parse(data.updatedAt);
          if (Number.isFinite(time)) oldest = Math.min(oldest, time);
          const item = data.item;
          if (item?.icon) {
            const icon = new Image();
            icon.alt = '';
            icon.onerror = () => icon.remove();
            icon.src = item.icon;
            cell.querySelector('.priceIcon').replaceChildren(gem ? '◆' : '✦', icon);
          }
          price.textContent = '매물 없음';
          if (item?.price > 0 && item.bundleCount > 0) {
            const count = item.bundleCount;
            price.innerHTML =
              fmt(item.price) +
              ' G' +
              (count > 1
                ? '<small>' + fmt(count) + '개 · 개당 ' + fmt(item.price / count) + ' G</small>'
                : '');
          }
        } catch {
          price.textContent = '조회 실패';
          failed++;
        }
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    status.textContent =
      (Number.isFinite(oldest)
        ? '최저가 · ' +
          new Date(oldest).toLocaleString('ko-KR', {
            month: 'numeric',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : '최저가') + (failed ? ' · ' + failed + '건 실패' : '');
    button.disabled = false;
  }
  button.onclick = refresh;
  refresh();
}

function profileHeader({ profile: p, part2: m, arkPassive }, compact) {
  const value = m.legacy ? null : proficiency(m.proficiency);
  return (
    `<header><div class="profileTitle">${/^https:\/\//.test(p.CharacterImage || '') ? '<img class="portrait" alt="" src="' + esc(p.CharacterImage).replaceAll('"', '&quot;') + '">' : ''}<div><small>${esc([p.ServerName, 'Lv. ' + fmt(m.level), p.CharacterClassName].filter(Boolean).join(' · '))}</small>
    <h2>${esc(p.CharacterName)} <small>${esc(arkPassive?.Title)}</small></h2></div></div><a class="p2Date" href="https://lostark.game.onstove.com/News/Notice/Views/13623" target="_blank" rel="noopener">2부 · 2026.12.23 ↗</a></header>` +
    (compact
      ? ''
      : tiles(
          metric('공식 전투력', esc(p.CombatPower || '미확인')),
          metric('아이템 레벨', esc(p.ItemAvgLevel || '미확인')),
          metric('기량', fmt(m.proficiency)),
          metric('기량 피해 증가', value ? '+' + fmt(value.damage) + '%' : '미확인'),
        )) +
    (m.legacy
      ? note(
          '이전 진화·도약 또는 구형 장비가 감지되어 2부 자동 계산을 보류합니다. 게임 접속 후 캐릭터를 갱신하세요.',
        )
      : '')
  );
}

function overview(m) {
  const gear = [...m.gear];
  const effects = [];
  const lines = (values) => (values?.length ? values.map(esc).join('<br>') : '—');
  const rows = SLOTS.map((type, index) => {
    const infusion = INFUSION_SLOTS.includes(type);
    const label =
      SLOTS.indexOf(type) === SLOTS.lastIndexOf(type) ? type : type + ' ' + (index - SLOTS.indexOf(type) + 1);
    const i = gear.findIndex((x) => x.type === type);
    const item = i < 0 ? null : gear.splice(i, 1)[0];
    if (item)
      effects.push([label, lines(item.polishEffects), lines(item.phaseEffects), lines(item.infusionEffects)]);
    return [
      label,
      esc(item?.name || '미확인'),
      esc(item?.grade || '—'),
      fmt(item?.itemLevel),
      infusion ? '—' : fmt(item?.enhanceTier),
      infusion ? '—' : fmt(item?.enhanceLevel),
      fmt(item?.polishLevel),
      infusion ? fmt(item?.phase) : '—',
    ];
  });
  return (
    block(
      '깨달음 · 전투 특성',
      tags(m.stats.map((x) => x.name + ' ' + x.value)) +
        note(
          '전투 레벨 50부터 깨달음 1티어 선택에 따라 노드를 자동 습득합니다. 진화·도약과 카르마는 삭제됐습니다.',
        ) +
        tags(m.enlightenment) +
        detail('아크 패시브 특성 포인트', tags(m.combatStats.map((s) => s.name + ' ' + fmt(s.point) + 'P'))) +
        detail(
          '아크 그리드',
          tags(m.grid) +
            note(
              '120레벨 젬 효과 기준 · 공격력 +6.5% · 보스 피해 +13%. 다른 레벨에는 이 수치를 대입하지 않습니다.',
            ),
        ),
    ) +
    block(
      '장비와 성장',
      detail(
        '공식 전투력과 보상 전투력',
        note(
          '보상은 1~9단계로 구분합니다. 각인은 보유 내역, 아크 그리드는 최고 기록을 사용하므로 현재 장착 전투력으로 추정하지 않습니다.',
        ),
      ) +
        detail(
          '장착 정보 · ' + effects.length + ' / 16부위',
          table(
            ['부위', '장비', '등급', '아이템 레벨', '재련 티어', '재련 단계', '연마 단계', '마력 주입 위상'],
            rows,
          ),
        ) +
        detail(
          '부위별 연마 · 마력 주입 효과',
          (effects.length
            ? table(['부위', '연마 효과', '위상 기본 효과', '마력 주입 효과'], effects)
            : note('확인된 장비가 없습니다.')) +
            note(
              '전투정보실 툴팁 기준입니다. 효과가 표시되지 않은 칸은 —로 표시하며, 단계가 확인되지 않으면 0으로 간주하지 않습니다.',
            ),
        ) +
        note(
          '장비 연마는 최대 5단계까지 확정 성장하며 아이템 레벨이 오릅니다. 신규 장비에는 품질이 없습니다.',
        ) +
        detail(
          '각인 · 개방 시 레벨 기준 ' + fmt(m.slots) + '슬롯',
          tags(
            m.books.map((b) =>
              [
                b.grade,
                b.name,
                b.level == null ? '' : 'Lv. ' + fmt(b.level),
                b.enhanceLevel == null ? '' : '슬롯 +' + fmt(b.enhanceLevel),
                b.description,
              ]
                .filter(Boolean)
                .join(' '),
            ),
          ) +
            note(
              '기본 유물 0단계 · 각인 슬롯 0~7단계. 빈 슬롯에는 추가 효과가 없습니다. 어빌리티 스톤 효과는 합산하지 않습니다.',
            ),
        ) +
        detail(
          '보석 · 피해와 가속',
          (m.gems.length
            ? table(
                ['스킬', '슬롯', '보석', '레벨'],
                m.gems.map((g) => [esc(g.skill), g.slot, esc(g.name || '—'), fmt(g.level)]),
              )
            : note('확인된 장착 보석이 없습니다.')) +
            note(
              '피해 슬롯은 피해·무력화·지원 스킬의 지원 효과, 가속 슬롯은 쿨타임 감소·시전 속도에 적용됩니다. 기본 공격력은 공통입니다.',
            ),
        ) +
        detail(
          '카드 · 대표 효과',
          note(
            '공식 API에서 카드 조회가 종료됐습니다. 보유 카드의 유사한 대표 효과 중 가장 강한 하나만 적용됩니다. 1부 장착 세트와 스킬 룬 효과는 제외했습니다.',
          ),
        ),
    )
  );
}

const directionalSkills = (m) =>
  (m?.skills ?? []).filter((s) => [0, 1].includes(s.skillType) && s.attackDirections.length);

function compare(m) {
  const eligible = directionalSkills(m);
  const picker = eligible.length
    ? '<label>방향 판정 불러오기<select id="p2-pick"><option value="">직접 선택</option>' +
      eligible
        .map(
          (s, i) =>
            '<option value="' + i + '">' + esc(s.name) + ' · ' + s.attackDirections.join('/') + '</option>',
        )
        .join('') +
      '</select></label>'
    : '';
  return block(
    '기량과 공격 조건 비교',
    note(
      '현재 기량의 시너지 없는 일반 적중을 기준으로 비교합니다. 치명타 적중률과 피해는 시너지 적용 전 수치를 입력하세요.',
    ) +
      `<div class="p2Inputs">${picker}${field('현재 기량', 'current', m?.proficiency)}${field('비교할 기량', 'target', m?.proficiency == null ? null : m.proficiency + 100)}
    ${field('치명타 적중률 (%)', 'crit', 0)}${field('치명타 피해 (%)', 'critDamage', 200, '', 100)}
    <label>공격 타입<select id="p2-direction"><option value="NON_DIRECTIONAL">일반</option><option value="BACK">백어택</option><option value="HEAD">헤드어택</option></select></label>
    ${field('방향 성공률 (%)', 'rate', 100, 100)}</div>
    <div class="p2Checks"><label><input type="checkbox" id="p2-resistance"> 치명타 저항 감소 9%p</label>
    <label><input type="checkbox" id="p2-weakness"> 약점 노출 5% · 방향 적중 시 추가 2%</label></div>
    <div id="p2-hit" aria-live="polite"></div>` +
      note(
        '기량 100당 적에게 주는 피해 +2.86%, 아군 공격력 강화 효과 +2.51%. 백어택은 피해 +5%, 헤드어택은 +10%입니다. 백어택 치적 보너스는 없습니다.',
      ) +
      note(
        '일반 타격에 선택한 효과만 곱한 이론 비교입니다. 특성 재분배로 잃는 다른 능력치와 직업별 패시브, 초각성기는 제외합니다.',
      ),
  );
}

function jobNotes(job) {
  const spec = Object.hasOwn(SPECIALIZATION, job) ? SPECIALIZATION[job] : {};
  const notes = [
    ...classChanges(job),
    ...Object.entries(spec).map(([label, c]) => label + ' 특화 계수 ' + c),
  ];
  return notes.length ? tags(notes) : '';
}

export function initClassPanel(root) {
  root.innerHTML = block(
    '2부 직업별 변경 · 12월 23일',
    '<div class="p2Inputs"><label>직업<select>' +
      options(Object.keys(PATCH_COOLDOWNS)) +
      '</select></label>' +
      field('신속 쿨타임 감소 (%)', 'swift', 0, 99.99) +
      '</div><div id="p2-cds"></div>' +
      note(
        '패치에 명시된 기본 시간에 신속만 적용한 비교입니다. 이동기와 기상기는 고정입니다. 트라이포드, 보석, 특수 상태 및 각 스킬의 추가 조건은 제외합니다.',
      ) +
      note(
        '아래 배율표는 개편 전 자료입니다. 변경률은 패치 전후 비교용이며 현재 스킬 피해에 다시 곱하지 않습니다.',
      ),
  );
  const update = () => {
    const job = root.querySelector('select').value;
    const swift = root.querySelector('input').valueAsNumber;
    const times = Object.entries({ 기상기: 22, ...PATCH_COOLDOWNS[job] });
    root.querySelector('#p2-cds').innerHTML =
      jobNotes(job) +
      table(
        ['스킬', '기본(초)', '신속 적용(초)'],
        times.map(([name, seconds]) => [
          esc(name),
          fmt(seconds),
          fmt(cooldownEstimate(seconds, name, swift)),
        ]),
      );
  };
  root.oninput = update;
  update();
}

function combat(m, job) {
  const rows = m.skills.map((s, i) => [
    `<strong>${esc(s.name)}</strong><small>${esc([s.type, s.change, ...s.tripods].filter(Boolean).join(' · '))}${s.fast ? ' · 속전속결 대상' : ''}</small>`,
    s.attackDirections.join(' / ') || (s.attackDirection === false ? '일반' : '미확인'),
    fmt(s.api),
    fmt(s.patch),
    fmt(s.mana),
    `<span id="p2-opportunity${i}">—</span>`,
    `<input aria-label="${esc(s.name)} 시전 횟수" type="number" min="0" step="1" id="p2-cast${i}" value="0">`,
  ]);
  const cd = Object.hasOwn(PATCH_COOLDOWNS, job) ? PATCH_COOLDOWNS[job] : {};
  const changes = Object.entries({ 기상기: 22, ...cd }).map(([skill, sec]) => skill + ' ' + sec + '초');
  return (
    block(
      '300초 마나 수지',
      note(
        '공식 기본 마나 ' +
          fmt(m.baseMana?.max) +
          ' · 초당 회복 ' +
          fmt(m.baseMana?.recovery) +
          ' · 레벨 55~70 표 기준. 최대 마나는 프로필 수치를 우선합니다.',
      ) +
        `<div class="p2Inputs">${field('시작 마나', 'mp', m.maxMana ?? m.baseMana?.max)}${field('초당 회복', 'regen', m.baseMana?.recovery)}${field('가정 쿨타임 감소 (%)', 'cdr', 0, 99.99)}</div>` +
        (rows.length
          ? table(['스킬', '방향', '툴팁(초)', '패치 기본(초)', '마나', '이론 횟수', '300초 횟수'], rows) +
            '<div id="p2-mana" aria-live="polite"></div>'
          : note('스킬 정보가 없어 소모량 계산을 보류합니다.')) +
        note(
          '이론 횟수는 0초에 시작해 300초 직전까지 대기시간마다 독립 시전하는 가정입니다. 툴팁을 우선하고 없으면 패치 기본값을 사용합니다. 실제 시전 횟수를 따로 입력하세요.',
        ) +
        note(
          '입력한 시전 횟수와 일정한 초당 회복을 가정합니다. 최대 마나 초과 회복 손실과 시전 순서를 제외한 합계이므로 전투 중 고갈 여부와 다를 수 있습니다.',
        ),
    ) +
    block(
      '직업별 변경 사항',
      tags(changes) +
        note('기상기·이동기에는 신속 쿨타임 감소가 적용되지 않습니다.') +
        jobNotes(job) +
        note(
          '초각성기 기본 피해 +80%, 초각성 스킬 +15%는 패치 전 대비 변경량입니다. 패치 후 툴팁에 중복 적용하지 않습니다.',
        ) +
        note(
          '아드레날린 ' +
            ENGRAVINGS.아드레날린.seconds +
            '초 · 마나의 흐름 ' +
            ENGRAVINGS['마나의 흐름'].seconds +
            '초, 최대 ' +
            ENGRAVINGS['마나의 흐름'].stacks +
            '중첩(중첩당 회복 속도 효과 2배) · 속전속결은 홀딩·캐스팅·드로우에 적용됩니다.',
        ),
    )
  );
}

function cardTools() {
  return detail(
    '카드 · 속성별 받는 피해 계산',
    note(
      '같은 계열 대표 효과는 가장 강한 하나만 선택합니다. 받는 피해 증가는 양수, 감소는 음수로 입력하세요.',
    ) +
      `<div class="p2Inputs">${field('개별 속성 (%)', 'element', 0, '', -100)}${field('모든 속성 (%)', 'allElements', 0, '', -100)}</div>
    <p id="p2-incoming" class="hint"></p>` +
      note(
        '공격 속성이 여러 개면 몬스터 약점을 포함해 가장 유리한 하나가 적용됩니다. 운명의 별 5장을 수집하면 일반 속성이 부여됩니다.',
      ),
  );
}

function growth() {
  return (
    block(
      '슬롯 재련 · 다음 한 단계',
      note(
        '게임에 표시된 보조 재료 포함 확률과 실패당 장인의 기운 증가량을 입력하세요. 실패해도 확률은 고정되며 기운이 가득 차면 다음 시도가 확정 성공합니다.',
      ) +
        `<div class="p2Inputs"><label>슬롯<select id="p2-slot">${options([...WEAPON_SLOTS, ...ARMOR_SLOTS])}</select></label>
    ${field('현재 단계', 'level', 0, 25)}${field('확률 (%)', 'chance', null, 100)}${field('현재 장인의 기운 (%)', 'artisan', 0, 100)}
    ${field('실패당 증가 (%p)', 'gain', null, 100)}${field('시도당 총 골드', 'gold', null)}</div>
    <p class="hint" id="p2-materials"></p><div id="p2-honing" aria-live="polite"></div>` +
        note(
          '재련은 최대 25단계로 아이템 레벨에 영향을 주지 않습니다. 재료비를 포함한 시도 비용이 같다고 가정합니다.',
        ),
    ) +
    block(
      '보석 합성 비용',
      `<div class="p2Inputs">${field('광휘 10레벨 개당 골드', 'gem10', null)}${field('성휘 11레벨 개당 골드', 'gem11', null)}
    ${field('성휘 12레벨 개당 골드', 'gem12', null)}</div><div id="p2-gems" aria-live="polite"></div>` +
        note(
          '거래 가능 보석 기준 · 광휘 10레벨 3개로 성휘 11레벨 1개, 성휘 11레벨 2개로 12레벨 1개를 합성합니다. 귀속 보석과 부대 비용은 제외합니다.',
        ),
    ) +
    block(
      '마력 주입 · 변성 예산',
      note(
        '성물·인장은 보구용, 장신구 6부위는 장신구용 재료를 사용합니다. 같은 비용으로 반복할 횟수를 입력하세요.',
      ) +
        '<div class="p2Inputs">' +
        field('주입 횟수', 'injections', 1, '', 1) +
        field('주입당 변성 횟수', 'changes', 0, 3) +
        field('주입 1회 골드와 마력핵 비용', 'injectionCost', null) +
        field('변성 1회 제어기 비용 (골드)', 'changeCost', null) +
        '</div><div id="p2-budget" aria-live="polite"></div>' +
        note(
          '주입하면 효과 3개가 새로 정해지고 저장 전에 최대 3회 변성할 수 있습니다. 위상은 최대 11단계이며 장비를 교체해도 유지됩니다.',
        ),
    ) +
    cardTools()
  );
}

export function renderPart2(root, data, route) {
  const m = data?.part2;
  const page = route.page;
  root.hidden = !m && !(page === 'simulator' && !route.name);
  root.oninput = null;
  if (root.hidden) return root.replaceChildren();
  const job = data?.profile.CharacterClassName;
  root.innerHTML =
    (m && (page !== 'character' || m.legacy) ? profileHeader(data, page === 'simulator') : '') +
    (page === 'simulator'
      ? '<section id="upgrades"></section>' + growth() + (!m ? compare() : '')
      : m.legacy
        ? ''
        : page === 'nodes'
          ? '<section id="statOptimizer"></section>' + compare(m)
          : page === 'combat'
            ? combat(m, job)
            : loadout(data) + detail('장비 상세 표와 계산 기준', overview(m))) +
    note('예상 전투력은 공식 수치와 다를 수 있습니다.');
  for (const img of root.querySelectorAll('.xpSeal img,.xpJewel img')) {
    img.onerror = () => img.remove();
    if (img.complete && !img.naturalWidth) img.remove();
  }
  if (page === 'simulator') mountUpgrades(root.querySelector('#upgrades'), data);
  const optimizer = root.querySelector('#statOptimizer');
  if (optimizer) mountOptimizer(optimizer, data);
  const el = (key) => root.querySelector('#p2-' + key);
  const num = (key) => el(key).valueAsNumber;
  const display = (key, html) => {
    el(key).innerHTML = html;
  };
  function update(event) {
    if (event?.target.closest('#upgrades')) return;
    if (el('hit')) {
      const selector = el('pick');
      const skill = selector?.value ? directionalSkills(m)[Number(selector.value)] : null;
      if (event?.target === selector && selector) {
        el('direction').value = skill
          ? skill.attackDirections[0] === '백'
            ? 'BACK'
            : 'HEAD'
          : 'NON_DIRECTIONAL';
      }
      for (const option of el('direction').options) {
        option.disabled = Boolean(
          skill && !skill.attackDirections.includes({ HEAD: '헤드', BACK: '백' }[option.value]),
        );
      }
      if (skill?.forcedAttackDirection) el('rate').value = 100;
      el('rate').disabled =
        Boolean(skill?.forcedAttackDirection) || el('direction').value === 'NON_DIRECTIONAL';
      const result = hitComparison({
        current: num('current'),
        target: num('target'),
        crit: num('crit'),
        critDamage: num('critDamage'),
        direction: el('direction').value,
        rate: el('rate').disabled ? 100 : num('rate'),
        resistance: el('resistance').checked,
        weakness: el('weakness').checked,
      });
      display(
        'hit',
        result
          ? tiles(
              metric('기대 피해 변화', fmt(result.damageChange) + '%'),
              metric('아군 공격력 강화 변화', fmt(result.buffChange) + '%'),
              metric('비교 기량 피해 증가', fmt(result.damage) + '%'),
              metric('비교 기량 공증 강화', fmt(result.allyBuff) + '%'),
            )
          : note('기량과 치명타 수치, 방향 성공률을 확인하세요.'),
      );
    }
    if (el('honing')) {
      const weapon = WEAPON_SLOTS.includes(el('slot').value);
      el('materials').textContent = [
        MATERIALS[weapon ? 0 : 1],
        MATERIALS[2],
        '선택 재료 ' + MATERIALS[weapon ? 3 : 4],
      ].join(' · ');
      const h = slotHoning({
        level: num('level'),
        chance: num('chance'),
        artisan: num('artisan'),
        gain: el('gain').value ? num('gain') : 0,
        gold: num('gold'),
      });
      display(
        'honing',
        h
          ? tiles(
              metric('기대 시도', fmt(h.attempts) + '회'),
              metric('최대 시도', fmt(h.pity) + '회'),
              metric('기대 골드', fmt(h.expectedGold)),
              metric('최대 골드', fmt(h.maxGold)),
            )
          : note(
              num('level') === 25
                ? '이미 최대 단계입니다.'
                : '성공 확률, 장인의 기운과 시도 비용을 입력하세요.',
            ),
      );
      el('changeCost').disabled = num('changes') === 0;
      const budget = infusionBudget(
        num('injections'),
        num('changes'),
        num('injectionCost'),
        num('changeCost'),
      );
      display(
        'budget',
        budget
          ? tiles(
              metric('총 변성', fmt(budget.totalChanges) + '회'),
              metric('주입 비용', fmt(budget.injection)),
              metric('변성 비용', fmt(budget.conversion)),
              metric('합계 골드', fmt(budget.total)),
            )
          : note('주입은 1회 이상, 변성은 0~3회 정수로 입력하고 회당 비용을 확인하세요.'),
      );
      const a = num('gem10'),
        b = num('gem11'),
        c = num('gem12');
      const upgrade = a * gemFusion(10).count;
      const best = Math.min(...[upgrade, b].filter((n) => n > 0)) * gemFusion(11).count;
      display(
        'gems',
        tiles(
          metric('11레벨 합성', fmt(a > 0 ? upgrade : null)),
          metric('12레벨 합성 · 입력 최저가', fmt(best)),
          metric('12레벨 직구 대비 절약', fmt(c > 0 ? c - best : null)),
        ),
      );
    }
    if (el('element')) {
      const incoming = incomingElement(num('element'), num('allElements'));
      el('incoming').textContent = '최종 받는 피해 증감 ' + fmt(incoming) + '%';
    }
    if (el('mana')) {
      m.skills.forEach((skill, i) => {
        const count = skillOpportunity(skill.baseCooldownSeconds, num('cdr'), skill.skillType, skill.name);
        el('opportunity' + i).textContent = count == null ? '—' : fmt(count);
      });
      const rows = m.skills.map((s, i) => ({ mana: s.mana, count: num('cast' + i) }));
      const budget = manaBudget(rows, num('mp'), num('regen'));
      display(
        'mana',
        !budget
          ? note('마나 또는 시전 횟수를 확인하세요. 소모량 미확인 스킬은 합산할 수 없습니다.')
          : !rows.some((r) => r.count)
            ? note('사용할 스킬의 시전 횟수를 입력하세요.')
            : tiles(
                metric('총 소모', fmt(budget.cost)),
                metric('최대 공급', fmt(budget.supply)),
                metric('최소 부족량', fmt(budget.deficit)),
              ),
      );
    }
  }
  root.oninput = update;
  update();
}
