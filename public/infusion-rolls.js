import { effectRanks } from './effect-ranks.js';
import { INFUSION_SLOTS } from './part2-rules.js';

// Official line and grade probabilities, fractions. The last 60% are
// maximum MP and the two defenses, which do not affect this power model.
export const types = [.045,.07,.105,.18];
export const infusionGrades = [.32,.28,.24,.105,.055];
export const grades = ['최하','하','중','상','최상'];
const keys = ['skill','skill','fixed','main'];
// Phase 11. Skill rows are power contributions, not displayed tooltip values.
// Support power inferred separately from relative power deltas on a Bard.
const accessory = [
  [.36,.50,.61,1.24,1.69], [.20,.27,.35,.92,1.25],
  [425,575,700,1425,2700], [2125,2825,3525,7075,14175]
];
const artifact = [
  [1.10,1.51,1.89,3.74,5.06], [.60,.80,1,2.77,3.75],
  [1300,1725,2150,4325,8125], [6375,8500,10625,21250,42500]
];

export function rollTable(relic, support) {
  const table = relic ? artifact : accessory;
  if (!support) return table;
  const power = relic ? [1.11,1.51,1.89,3.74,5.06] : [.37,.50,.60,1.24,1.68];
  return [power,...table.slice(1)];
}

export function savedRoll(item, raw) {
  const ranks = effectRanks(raw?.Tooltip).infusion;
  if (item.infusionEffects?.length !== 3 || ranks?.length !== 3) return null;
  const table = rollTable(['성물','인장'].includes(item.type), item.infusionEffects.some(line=>line.includes('지원')));
  const result = {skill:0, fixed:0, main:0};
  for (const [i,text] of item.infusionEffects.entries()) {
    const line = text.replace(/\s/g,'');
    if (/^(최대마나|물리방어력|마법방어력)\+/.test(line)) continue;
    const type = ['스킬위력','스킬피해','기본공격력','힘/민첩/지능'].findIndex(t => line.startsWith(t));
    const grade = grades.indexOf(ranks[i]);
    if (type < 0 || grade < 0 || !/\+\d/.test(line)) return null;
    result[keys[type]] += table[type][grade];
  }
  result.skill = +result.skill.toFixed(2);
  return result;
}

export function infusionSlots(data) {
  const slots = [];
  const support = data.part2.gear.some(item=>item.infusionEffects?.some(s=>s.includes('지원'))) ||
    ['절실한 구원','만개','축복의 오라','해방자','빛의 수호자'].includes(data.arkPassive?.Title?.trim());
  const counts = {};
  for (const x of data.part2.gear) {
    if (!INFUSION_SLOTS.includes(x.type)) continue;
    const n = counts[x.type] = (counts[x.type] ?? 0) + 1;
    if (!Number.isInteger(x.phase) || x.phase < 1 || x.phase > 11) continue;
    const raw = data.equipment?.filter(e=>e.Type===x.type)[n-1];
    slots.push({name:x.type + (['귀걸이','반지'].includes(x.type)?' '+n:''),
      phase:x.phase, support, relic:['성물','인장'].includes(x.type), saved:savedRoll(x,raw)});
  }
  return slots;
}

// Collapse permutations of three independent lines with an explicit multiplicity.
const cache = new Map();
export function rollDistribution(relic, support = false) {
  const key = Number(relic)*2 + Number(support);
  if (cache.has(key)) return cache.get(key);
  const table = rollTable(relic,support);
  const lines = [{skill:0, fixed:0, main:0, p:.60}];
  types.forEach((t,i) => infusionGrades.forEach((g,j) => {
    lines.push({skill:0, fixed:0, main:0, [keys[i]]:table[i][j], p:t*g});
  }));
  const rolls = [];
  for (let i=0; i<lines.length; i++) for (let j=i; j<lines.length; j++) for (let k=j; k<lines.length; k++) {
    const a=lines[i], b=lines[j], c=lines[k];
    const permutations = i===k ? 1 : i===j || j===k ? 3 : 6;
    rolls.push({p:a.p*b.p*c.p*permutations, skill:+(a.skill+b.skill+c.skill).toFixed(2),
      fixed:a.fixed+b.fixed+c.fixed, main:a.main+b.main+c.main});
  }
  cache.set(key,rolls);
  return rolls;
}
