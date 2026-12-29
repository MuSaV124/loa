import { engravingIcon } from './engraving-icons.js';
import { INFUSION_SLOTS, WEAPON_SLOTS, ARMOR_SLOTS, proficiency } from './part2-rules.js';
import { esc, fmt, tags } from './view-helpers.js';

const picture = (url, fallback = '') =>
  /^https:\/\//i.test(url || '') ? `<img alt="" src="${esc(url)}">` : esc(fallback);
const traits = ['치명', '특화', '신속', '기량'];
export function characterCard({ profile: p, part2: m, arkPassive }, links) {
  const pair = (label, value) => `<div><span>${label}</span><b>${esc(value || '—')}</b></div>`;
  const bonus = proficiency(m.proficiency);
  return `<div class="xpHero"><div class="xpPicture">${picture(p.CharacterImage, p.CharacterClassName)}</div>
    <div class="xpBio"><div class="xpBadges">${[p.ServerName, p.CharacterClassName, arkPassive?.Title]
      .filter(Boolean)
      .map((v) => '<span>' + esc(v) + '</span>')
      .join('')}</div>
    <small>${esc(p.Title)}</small><h1>${esc(p.CharacterName)}</h1>
    <div class="xpPower">${pair('공식 전투력', p.CombatPower)}${pair('아이템 레벨', p.ItemAvgLevel)}</div>
    <div class="xpStats">${traits.map((k) => pair(k, m.stats.find((s) => s.name === k)?.value ?? (k === '기량' ? fmt(m.proficiency) : null))).join('')}</div>
    <div class="xpMeta">${pair('원정대', fmt(p.ExpeditionLevel))}${pair('전투 레벨', fmt(m.level))}${pair('길드', p.GuildName)}${pair('영지', p.TownName)}</div></div></div>
    <aside class="xpBox xpActions"><h2>성장 분석</h2>${pair('기량 피해 증가', bonus ? '+' + fmt(bonus.damage) + '%' : '미확인')}
    ${links.map(([name, desc, url]) => `<a data-route href="${esc(url)}"><b>${name} ↗</b><span>${desc}</span></a>`).join('')}</aside>`;
}

export function loadout({ part2: m, equipment, arkGrid, skills }) {
  const iconsBySkill = new Map((skills || []).map((skill) => [skill.Name, skill]));
  const gemPicture = (g) => {
    const skill = iconsBySkill.get(g.skill);
    const gem = g.slot === '피해' ? skill?.DamageGem : g.slot === '가속' ? skill?.HasteGem : null;
    return picture(gem?.Icon);
  };
  const box = (label, body) =>
    `<div class="xpBox"><h2>${label}</h2>${body || '확인된 항목이 없습니다.'}</div>`;
  const books = m.books
    .map(
      (
        b,
      ) => `<details class="xpBook"><summary><span class="xpSeal">${picture(engravingIcon(b.name))}</span><b>${esc(b.name)}</b><strong>${b.enhanceLevel == null ? '미확인' : '+' + fmt(b.enhanceLevel)}</strong>
    <small>${esc(b.grade)} · Lv. ${fmt(b.level)}</small><i>${Array.from({ length: 7 }, (_, i) => '<em class="' + (i < b.enhanceLevel ? 'on' : '') + '"></em>').join('')}</i></summary>${esc(b.description)}</details>`,
    )
    .join('');
  const grid = m.grid
    .map((name) => {
      const core = arkGrid?.Slots?.find((x) => x.Name === name);
      return `<div class="xpCore">${picture(core?.Icon)}<div><small>${esc(name.split(' : ')[0])}</small><b>${esc(name.split(' : ')[1] || name)}</b></div>${core?.Point != null ? fmt(core.Point) + 'P' : ''}</div>`;
    })
    .join('');
  const gems = m.gems
    .map(
      (g) =>
        `<div class="xpGem ${g.slot === '피해' ? 'hit' : ''}" title="${esc(g.name)}"><div class="xpJewel">${gemPicture(g)}<b>${fmt(g.level)}</b></div><strong>${esc(g.slot)}</strong><span>${esc(g.skill)}</span></div>`,
    )
    .join('');
  const pending = [...m.gear],
    icons = [...(equipment || [])];
  function piece(type) {
    const i = pending.findIndex((x) => x.type === type);
    if (i < 0) return `<div class="xpPiece">${type} · 미확인</div>`;
    const item = pending.splice(i, 1)[0],
      j = icons.findIndex((x) => x.Type === type);
    const icon = j < 0 ? null : icons.splice(j, 1)[0].Icon;
    const lines = (a, label) =>
      a?.length
        ? `<div><small>${label}</small>${a.map((v) => '<div>' + esc(v) + '</div>').join('')}</div>`
        : '';
    return `<div class="xpPiece"><div class="xpItem" data-grade="${esc(item.grade)}" title="${esc(item.name)}">${picture(icon)}<b>${type}</b><small>${esc(item.grade)} ${fmt(item.itemLevel)}</small>
      <small>${INFUSION_SLOTS.includes(type) ? '위상 ' + fmt(item.phase) : '재련 +' + fmt(item.enhanceLevel)} · 연마 ${fmt(item.polishLevel)}</small></div>
      <div>${lines(item.phaseEffects, '위상')}${lines(item.infusionEffects, '마력 주입')}${lines(item.polishEffects, '연마') || (!item.infusionEffects?.length ? '연마 미확인' : '')}</div></div>`;
  }
  return `<div class="xpBoard"><div class="xpStack">${box('각인', books)}${box('아크 그리드', grid)}
  ${box('아크 패시브', m.combatStats.map((s) => '<div class="xpPoint">' + esc(s.name) + '<b>' + fmt(s.point) + 'P</b></div>').join('') + tags(m.enlightenment))}</div>
  <div class="xpStack">${box('보석', gems ? '<div class="xpGems">' + gems + '</div>' : '')}
  <label class="xpToggle"><input type="checkbox" checked> 장비·장신구 옵션 표시</label><div class="xpColumns">${box('장비', [...ARMOR_SLOTS, ...WEAPON_SLOTS].map(piece).join(''))}${box('장신구', ['목걸이', '귀걸이', '귀걸이', '반지', '반지', '팔찌', '인장', '성물'].map(piece).join(''))}</div></div></div>`;
}
