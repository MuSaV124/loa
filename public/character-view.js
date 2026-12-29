import { pagePath } from './page-route.js';
import { engravingIcon } from './engraving-icons.js';
import { INFUSION_SLOTS, WEAPON_SLOTS, ARMOR_SLOTS, proficiency } from './part2-rules.js';
import { esc, fmt, tags } from './view-helpers.js';

const picture = (url) =>
  /^https:\/\//i.test(url || '') ? `<img alt="" src="${esc(url)}">` : '';
const traits = ['치명', '특화', '신속', '기량'];
const pair = (label, value) => `<div><span>${label}</span><b>${esc(value ?? '—')}</b></div>`;
const clean = value => String(value ?? '').replace(/<[^>]*>/g, '').trim();
const box = (label, content) => content ? `<section class="xpBox"><h2>${label}</h2>${content}</section>` : '';

export function characterCard({ profile: p, part2: m, arkPassive, arkGrid }) {
  const title = clean(p.Title);
  const emblems = (p.Decorations?.Emblems || []).map(icon => picture(icon)).join('');
  const cores = m.grid.map(text => {
    const [name, ...notes] = text.split(' · ');
    const core = arkGrid?.Slots?.find(x => x.Name === name);
    const label = name.split(' : ')[1] || name;
    return `<div class="xpCore" data-grade="${esc(core?.Grade)}" title="${esc([core?.Grade, name, ...notes].filter(Boolean).join(' · '))}">
      ${picture(core?.Icon)}<b>${core?.Point != null ? fmt(core.Point) + 'P' : ''}</b><span>${esc(label)}</span></div>`;
  }).join('');
  const stat = k => m.stats.find(s => s.name === k)?.value;
  return `<section class="xpHero">
    <div class="xpPicture">${picture(p.CharacterImage)}</div>
    <div class="xpBio">
      <div class="xpBadges">Lv. ${fmt(m.level)} · ${esc(p.CharacterClassName)} ${arkPassive?.Title ? '<span>' + esc(arkPassive.Title) + '</span>' : ''}</div>
      ${title ? '<small>' + esc(title) + '</small>' : ''}<h1>${esc(p.CharacterName)}</h1>
      <div class="xpPower">${pair('아이템 레벨', p.ItemAvgLevel)}${pair('공식 전투력', p.CombatPower)}</div>
      <div class="xpMeta">${pair('서버', p.ServerName)}${pair('원정대', fmt(p.ExpeditionLevel))}${p.HonorPoint != null ? pair('명예', p.HonorPoint) : ''}${pair('길드', p.GuildName)}${pair('영지', p.TownName)}</div>
    </div><div class="xpMedals">${emblems}</div>
  </section>
  ${cores ? '<section class="xpBox xpCores" aria-label="아크 그리드">' + cores + '</section>' : ''}
  <section class="xpBox xpStats" aria-label="전투 특성">${traits.map(k => pair(k, stat(k) ?? (k === '기량' ? fmt(m.proficiency) : null))).join('')}</section>
  <div class="xpRecords" hidden></div>`;
}

export async function mountProfileRecords(container, name) {
  const slot = container.querySelector('.xpRecords');
  try {
    const response = await fetch('/api/profile-records?name=' + encodeURIComponent(name));
    if (!response.ok) return;
    const { achievement, titles = [], roster = [] } = await response.json();
    if (!slot.isConnected || (!achievement && !titles.length && !roster.length)) return;
    const records = titles.map(t => `<li><b>${esc(t.name)}</b><small>${esc(t.raid)}</small><time>${esc(t.date)}</time></li>`).join('');
    const characters = roster.map(c => `<li><a data-route href="${esc(pagePath({page: 'character', name: c.name}))}"><b>${esc(c.name)}</b> <small>${esc(c.job)} · ${esc(c.server)}</small></a></li>`).join('');
    slot.innerHTML = (achievement ? `<div class="xpAchievement"><span>업적</span><b>${esc(achievement.grade)}</b>${esc(achievement.score)}</div>` : '') +
      (records ? `<details><summary>칭호 획득 기록 <b>${titles.length}</b></summary><ul>${records}</ul></details>` : '') +
      (characters ? `<details><summary>다른 보유 캐릭터 <b>${roster.length}</b></summary><ul>${characters}</ul></details>` : '');
    slot.classList.add('xpBox');
    slot.hidden = false;
  } catch {
    // Supplemental records must not block equipment or character navigation.
  }
}

const ranks = new Map([
  ['fe9600', '최상'], ['ce43fc', '상'], ['00b5ff', '중'], ['91fe02', '하'], ['ffffff', '최하'],
]);

function effectRanks(tooltip) {
  const result = {};
  let entries;
  try {
    entries = typeof tooltip === 'string' ? JSON.parse(tooltip) : tooltip;
  } catch {
    return result;
  }
  for (const entry of Object.values(entries || {})) {
    if (entry?.type !== 'ItemPartBox') continue;
    const { Element_000: title, Element_001: body } = entry.value || {};
    const heading = String(title).replace(/<[^>]+>/g, '').trim();
    const key = heading.startsWith('[연마]') ? 'polish' : heading === '마력 주입 효과' ? 'infusion' : null;
    if (!key || typeof body !== 'string') continue;
    result[key] = body.split(/<br\s*\/?>/i)
      .filter(line => line.replace(/<[^>]+>/g, '').trim())
      .map(line => ranks.get(line.match(/<font\b[^>]*\bcolor=['"]#?([\da-f]{6})['"]/i)?.[1]?.toLowerCase()));
  }
  return result;
}

const shortEffect = new Map([
  ['기본 공격력', '기본공'], ['무기 공격력', '무공'], ['힘 / 민첩 / 지능', '힘민지'],
  ['극대화', '극대화'], ['최대 생명력', '최생'], ['최대 마나', '최마'],
]);

// Sum displayed option rolls within one item. Phase base effects are not option rolls.
export function optionTotals(item) {
  const totals = new Map();
  for (const line of [...(item.polishEffects ?? []), ...(item.infusionEffects ?? [])]) {
    const match = clean(line).match(/^(.+?)\s*([+-])\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*(%?)$/);
    if (!match) continue;
    const [, label, sign, whole, fraction = '', unit] = match;
    const key = label + unit;
    const total = totals.get(key) ?? { label, value: 0, unit };
    total.value += Number(sign + whole.replaceAll(',', '') + (fraction ? '.' + fraction : ''));
    totals.set(key, total);
  }
  const priority = [...shortEffect.keys()];
  const order = label => shortEffect.has(label) ? priority.indexOf(label) : priority.length;
  return [...totals.values()].sort((a, b) => order(a.label) - order(b.label)).map(({ label, value, unit }) => ({
    label, amount: (value > 0 ? '+' : '') + fmt(value) + unit,
  }));
}

function optionSummary(item) {
  const values = optionTotals(item);
  if (!values.length) return '';
  return `<dl class="xpTotals${values.length > 3 ? ' xpWide' : ''}" style="--total-rows:${Math.ceil(values.length / 2)}" aria-label="부위 옵션 합계">
    ${values.map(({ label, amount }) => `<div title="${esc(label)} ${amount}">
      <dt>${esc(shortEffect.get(label) ?? label)}</dt><dd>${amount}</dd></div>`).join('')}
  </dl>`;
}

function effectLines(values, label, grades = []) {
  if (!values?.length) return '';
  const lines = values.map((text, i) => {
    const rank = grades.length === values.length && grades[i];
    const badge = rank ? `<span class="xpRank" data-rank="${rank}">${rank}</span>` : '';
    return `<div class="xpEffect">${badge}<span>${esc(text)}</span></div>`;
  });
  return `<div><small>${label}</small>${lines.join('')}</div>`;
}

export function loadout({ part2: m, equipment, arkGrid, skills, raw }) {
  const iconsBySkill = new Map((skills || []).map((skill) => [skill.Name, skill]));
  const gemPicture = (g) => {
    const skill = iconsBySkill.get(g.skill);
    const gem = g.slot === '피해' ? skill?.DamageGem : g.slot === '가속' ? skill?.HasteGem : null;
    return picture(gem?.Icon);
  };
  const books = m.books
    .map(
      (
        b,
      ) => `<details class="xpBook"><summary><span class="xpSeal">${picture(engravingIcon(b.name))}</span><b>${esc(b.name)}</b><strong>${b.enhanceLevel == null ? '미확인' : '+' + fmt(b.enhanceLevel)}</strong>
    <small>${esc(b.grade)} · Lv. ${fmt(b.level)}</small><i>${Array.from({ length: 7 }, (_, i) => '<em class="' + (i < b.enhanceLevel ? 'on' : '') + '"></em>').join('')}</i></summary>${esc(b.description)}</details>`,
    )
    .join('');
  const gems = m.gems
    .map(
      (g) =>
        `<div class="xpGem ${g.slot === '피해' ? 'hit' : ''}" title="${esc(g.skill)} · ${esc(g.name)}"><div class="xpJewel">${gemPicture(g)}<b>${fmt(g.level)}</b></div><strong>${esc(g.slot)}</strong><span>${esc(g.skill)}</span></div>`,
    )
    .join('');
  const pending = [...m.gear],
    icons = [...(equipment || [])];
  function piece(type) {
    const i = pending.findIndex((x) => x.type === type);
    if (i < 0) return `<div class="xpPiece">${type} · 미확인</div>`;
    const item = pending.splice(i, 1)[0],
      j = icons.findIndex((x) => x.Type === type);
    const raw = j < 0 ? null : icons.splice(j, 1)[0];
    const grades = effectRanks(raw?.Tooltip);
    const phase = Number.isInteger(item.phase) ? '위상 ' + fmt(item.phase) + '단계' : '위상 미확인';
    const infusion = INFUSION_SLOTS.includes(type);
    const polishNotice = ['일반', '고급', '희귀', '영웅', '전설', '유물'].includes(item.grade)
      ? '고대 등급부터 옵션 개방'
      : '연마 옵션 미확인';
    const polish = Number.isInteger(item.polishLevel) ? '연마 ' + fmt(item.polishLevel) + '단계' : '연마 단계 미확인';
    const infusionColumn = infusion
      ? effectLines(item.infusionEffects, '마력 주입', grades.infusion) || '<div><small>마력 주입</small><div>—</div></div>'
      : '';
    const polishColumn = effectLines(item.polishEffects, '연마 옵션', grades.polish)
      || '<div><small>연마 옵션</small><div>' + polishNotice + '</div></div>';
    return `<div class="xpPiece${infusion ? ' xpAccessory' : ''}">
      <div class="xpItem" data-grade="${esc(item.grade)}" title="${esc(item.name)}">
        <div class="xpSlot">${picture(raw?.Icon)}<small>${fmt(item.itemLevel)}</small></div>
        <div class="xpLevels"><b>${esc(type)}</b><em>${esc(item.grade)}</em>
          <small>${infusion ? phase : '재련 +' + fmt(item.enhanceLevel)}</small><small>${polish}</small></div>
        ${optionSummary(item)}
      </div>
      <div class="xpOptions">${infusionColumn}${polishColumn}</div></div>`;
  }
  const orb = icons.find(x => x.Type === '보주');
  const paradise = String(orb?.Tooltip || '').match(/달성 최대 낙원력\s*:\s*([\d,]+)/)?.[1];
  const orbRow = orb ? `<div class="xpOrb xpItem" data-grade="${esc(orb.Grade)}">${picture(orb.Icon)}<b>${esc(orb.Name)}</b>${paradise ? '<small>낙원력 ' + fmt(Number(paradise.replaceAll(',', ''))) + '</small>' : ''}</div>` : '';
  const stat = key => m.stats.find(x => x.name === key)?.value;
  const bonus = proficiency(m.proficiency);
  const basic = ['공격력', '최대 생명력'].filter(k => stat(k) != null)
    .map(k => pair(k, fmt(Number(String(stat(k)).replaceAll(',', ''))))).join('') +
    (bonus ? pair('기량 피해 증가', '+' + fmt(bonus.damage) + '%') : '');
  const effects = (arkGrid?.Effects || []).map(e => {
    const value = clean(e.Tooltip).match(/[+-][\d,.]+%?/g)?.at(-1);
    return pair(e.Name + (e.Level == null ? '' : ' Lv.' + fmt(e.Level)), value);
  }).join('');
  const passive = m.combatStats.map(s => pair(s.name, fmt(s.point) + 'P')).join('');
  const avatarList = (raw?.ArmoryAvatars || raw?.Avatars || []).map(a =>
    `<div class="xpExtra xpItem" data-grade="${esc(a.Grade)}">${picture(a.Icon)}<div><small>${esc(a.Type)}</small><b>${esc(a.Name)}</b></div></div>`).join('');
  const collectibles = (raw?.Collectibles || []).map(c =>
    `<div class="xpExtra">${picture(c.Icon)}<div><b>${esc(c.Type)}</b><small>${fmt(c.Point)} / ${fmt(c.MaxPoint)}</small></div></div>`).join('');
  const group = (label, items) => items ? `<details class="xpExtraGroup"><summary>${label}</summary><div>${items}</div></details>` : '';
  return `<div class="xpBoard">
    <section class="xpBox xpEquipment">
      <label class="xpToggle"><input type="checkbox"> 옵션 상세</label>
      <div class="xpColumns">
        <div><h2>장비</h2>${[...ARMOR_SLOTS, ...WEAPON_SLOTS].map(piece).join('')}</div>
        <div><h2>장신구</h2>${['목걸이', '귀걸이', '귀걸이', '반지', '반지', '팔찌', '인장', '성물'].map(piece).join('')}</div>
      </div>${orbRow}
    </section>
    ${gems ? '<section class="xpBox xpGemBar"><label><input type="checkbox"> 스킬명</label><h2>보석</h2><div class="xpGems">' + gems + '</div></section>' : ''}
    <div class="xpBottom">
      <div class="xpStack">${box('기본 능력치', basic)}${box('전투 특성', passive)}${group('아크 패시브', m.enlightenment.length ? tags(m.enlightenment) : '')}</div>
      <div class="xpStack">${box('각인', books)}${box('젬 효과', effects)}</div>
    </div>
    ${group('아바타', avatarList)}${group('수집형 포인트', collectibles)}
  </div>`;
}
