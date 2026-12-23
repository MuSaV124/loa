import { baseCooldownSeconds, parseSkillAttackProfile } from '../public/skill-effects.js';
import { buildCharacterManaProfile } from '../public/mana-character.js';
import { baseMana, gridPatch, classSkillChange, fastCasting, SLOTS, slotCount } from '../public/part2-rules.js';
import { patchCooldown } from '../public/part2-cooldowns.js';

const list = value => Array.isArray(value) ? value.filter(x => x && typeof x === 'object') : [];
const plain = value => typeof value === 'string' ? value.replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim() : '';
const number = v => typeof v === 'number' && Number.isFinite(v) ? v :
  typeof v === 'string' && /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(v.trim()) ? Number(v.replaceAll(',','')) : null;

function gemLevel(value) {
  const level = number(typeof value === 'string' ? value.trim().replace(/^Lv\.\s*/i, '') : value);
  return Number.isInteger(level) && level >= 1 && level <= 12 ? level : null;
}

export function part2Armory({ profile, arkPassive, equipment, gems, engravings, skills, grid }) {
  const job = profile?.CharacterClassName;
  const level = number(profile?.CharacterLevel);
  const stats = list(profile?.Stats).filter(row => !['제압','인내','숙련'].includes(row.Type))
    .map(row => ({ name: plain(row.Type), value: plain(String(row.Value ?? '')) })).filter(x => x.name && x.value);
  const stat = name => number(stats.find(x => x.name === name)?.value);
  const items = list(equipment).filter(x => SLOTS.includes(x.Type)).map(x => ({
    type: x.Type, name: plain(x.Name), grade: plain(x.Grade),
    enhanceLevel: number(x.EnhanceLevel), enhanceTier: number(x.EnhanceTier), enchantLevel: number(x.EnchantLevel)
  }));
  const legacy = Array.isArray(arkPassive?.Effects) || Array.isArray(engravings?.ArkPassiveEffects) ||
    list(arkPassive?.Points).some(p => ['진화','도약'].includes(p.Name)) ||
    list(equipment).some(e => e.Type === '어빌리티 스톤') ||
    list(gems).some(g => /겁화|작열|멸화|홍염/.test(g.Name));
  const rows = legacy ? [] : list(skills).filter(x => plain(x.Name) && classSkillChange(job,plain(x.Name)) !== '삭제').map(x => ({
    ...x, Name: plain(x.Name), Rune: null, Tripods: list(x.Tripods)
  }));
  const timing = rows.map(x => {
    const api = baseCooldownSeconds(x) || null;
    const patch = patchCooldown(job, x.Name);
    return { name: x.Name, skillType:number(x.SkillType), change:classSkillChange(job,x.Name), level: number(x.Level), baseCooldownSeconds: api ?? patch,
      patch, api, type: plain(x.Type), fast: fastCasting(plain(x.Type)),
      ...parseSkillAttackProfile(x), tripods: x.Tripods.filter(t => t.IsSelected === true).map(t => plain(t.Name)) };
  });
  const mana = buildCharacterManaProfile(profile, null, rows, timing);
  const base = !legacy && (mana.observedMana || mana.maxMana) ? baseMana(level, job) : null;
  const skillGems = rows.flatMap(skill => [['피해',skill.DamageGem],['가속',skill.HasteGem]]
    .filter(([,g]) => plain(g?.Name) || gemLevel(g?.Level) !== null)
    .map(([slot,g]) => ({ skill: skill.Name, slot, name: plain(g.Name), level: gemLevel(g.Level), grade: plain(g.Grade) })));
  const books = list(engravings?.Effects)
    .map(x => ({ name: plain(x.Name), description: plain(x.Description), grade: plain(x.Grade),
      level: number(x.Level), enhanceLevel: number(x.EnhanceLevel) })).filter(x => x.name);
  const model = {
    legacy, level, stats, proficiency: stat('기량'), gear: items,
    enlightenment: legacy ? [] : list(arkPassive?.Styles).filter(p => p.IsLearned === true)
      .map(p => plain(p.Name)).filter(Boolean),
    combatStats: legacy ? [] : list(arkPassive?.Stats).map(p => ({ name:plain(p.Name), point:number(p.Point) }))
      .filter(p => p.name && p.point != null),
    grid: list(grid?.Slots).map(x => {
      const name = plain(x.Name);
      const bonus = gridPatch(name.split(':').at(-1).trim(), number(x.Point), plain(x.Grade));
      return bonus ? name+' · 17P 적주피 +'+bonus.damage+'% · 치명타 시 +'+bonus.critical+'%' : name;
    }).filter(Boolean),
    books: legacy ? [] : books, slots: slotCount(number(profile?.ItemAvgLevel)),
    gems: skillGems,
    skills: timing.map((x,i) => ({ ...x, mana: mana.skills[i].preEvolutionCost })),
    baseMana: base, maxMana: mana.maxMana
  };
  return { model, manaProfile: { ...mana, base } };
}
