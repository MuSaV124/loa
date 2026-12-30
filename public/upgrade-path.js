import {bookStep, cost, gemStepChange, honingStep, project} from './upgrade.js';
import {combine, itemGrowth} from './upgrade-growth.js';
import {gemName, gemFusion, MATERIALS} from './part2-rules.js';

const marketKinds = new Set(['재련', '보석', '마력 주입']);
const priceKnown = p => Number.isFinite(p) && p > 0;
const round = n => Math.round(n * 100) / 100;
const stepLabel = n => n + ' → ' + (n + 1);
const materials = new Set(MATERIALS.slice(0,7));
function marketCost(row, prices) {
  if (!row.needs?.length || row.needs.some(([key]) => !materials.has(key) || !priceKnown(prices[key]))) return null;
  return cost(row, prices);
}

// No resale credit. Compare a finished gem with crafting the missing copies
// from each quoted level. A newly purchased/fused gem can be used next time.
function gemQuote(level, bound, prices) {
  const next = level + 1;
  let count = 1, best = null;
  for (let source = next; source >= 8; source--) {
    if (source < next) count = (source === level && !bound ? -1 : 0) + count * gemFusion(source).count;
    const price = prices[gemName(source)];
    if (!priceKnown(price) || (best && best.gold <= count * price)) continue;
    const method = source === next ? '완제품 구매' :
      source + '레벨 ' + count + '개 구매 · ' + (bound ? '귀속 제외' : '장착분 포함') + ' 합성';
    best = {gold: count * price, detail: method};
  }
  return best;
}

export function pathPriceKeys(pieces) {
  const keys = new Set(pieces.flatMap(r => (r.needs ?? []).map(([key]) => key)));
  if (pieces.some(r => r.kind === '보석' && r.change))
    for (let i = 8; i <= 12; i++) keys.add(gemName(i));
  return [...keys];
}

function polishSteps(row, equipment) {
  const [type, number] = row.name.split(' · ')[0].split(' ');
  const item = equipment.filter(e => e.Type === type)[Number(number || 1) - 1];
  const steps = [];
  let previous = {main:0, weapon:0};
  for (let level = row.from; level < 5; level++) {
    const total = itemGrowth(item, level - row.from + 1);
    if (!total) break;
    steps.push({step:stepLabel(level), gold:row.gold / (5 - row.from),
      change:{main:total.main - previous.main, weapon:total.weapon - previous.weapon},
      detail:'동일 장비 1개 필요' + (row.note?.includes('0연마 추정') && level===0 ? ' · 0연마 추정' : '')});
    previous = total;
  }
  return steps;
}

// A chain exposes only its first unapplied step. Never infer the next phase's
// random options or extrapolate an undocumented honing level.
function chainFor(row, equipment, prices) {
  if (!row.change) return [];
  if (row.kind === '연마') return polishSteps(row, equipment);
  if (row.kind === '옵션 변환') return (row.options ?? []).map(o => ({
    step:o.number+'번 · '+o.target, detail:'평균 '+o.attempts+'회 · 조율석 별도', gold:o.gold, change:o.change,
  }));
  if (row.kind === '승급') return [{...row,detail:'동일 고대 장비 6개 필요'}];
  if (row.kind === '마력 주입') return [{...row, gold:marketCost(row,prices),
    detail:'평균 '+row.attempts.toFixed(1)+'회 · 옵션 유지 가정'}];
  const steps = [];
  for (let level = row.from; level < 25; level++) {
    const step = stepLabel(level);
    if (row.kind === '보석') {
      const change = gemStepChange(level);
      if (!change) break;
      const quote = gemQuote(level, level === row.from && row.bound, prices);
      steps.push({step, change, gold:null, ...quote});
    } else if (row.kind === '각인') {
      const next = bookStep(level);
      if (!next) break;
      steps.push({...next, step, detail:next.requirement});
    } else if (row.kind === '재련') {
      const next = honingStep(row.name, row.tier, level);
      if (!next) break;
      steps.push({step, change:next.change, gold:marketCost(next, prices), detail:next.note});
    } else break;
  }
  return steps;
}

export function planUpgrades(base, pieces, equipment, prices, target, goldOnly = false) {
  const result = {steps:[], after:base.power, gold:0, missing:0, unknown:0, manuals:0, silver:0};
  if (!Number.isFinite(target) || target <= 0 || target <= base.power) return result;
  if (!project(base, [])) return {...result, unavailable:true};
  const chains = [];
  for (const row of pieces) {
    if (goldOnly && !marketKinds.has(row.kind)) continue;
    const steps = chainFor(row, equipment, prices);
    if (!row.change) result.unknown++;
    if (steps.some(s => !Number.isFinite(s.gold))) result.missing++;
    const groups = row.kind === '옵션 변환' ? steps.map(s => [s]) : [steps];
    for (const group of groups) if (group.length) chains.push({row, group, index:0});
  }
  let total = {};
  while (result.after < target) {
    let best;
    for (const chain of chains) {
      const step = chain.group[chain.index];
      if (!step || !Number.isFinite(step.gold) || step.gold < 0 || (goldOnly && !step.gold)) continue;
      const change = combine([total,step.change]);
      const next = project(base,[change]);
      if (!next || next.after <= result.after) continue;
      const gain = round(next.after - result.after);
      // Don't pay extra for an oversized final upgrade.
      const useful = Math.min(gain, round(target - result.after));
      const score = step.gold / useful;
      if (!best || score < best.score || (score === best.score && gain > best.gain))
        best = {chain, step, change, after:next.after, gain, score};
    }
    if (!best) break;
    const {chain,step,change,after,gain} = best;
    total = change;
    chain.index++;
    result.gold += step.gold;
    result.manuals += step.manuals ?? 0;
    result.silver += step.silver ?? 0;
    result.after = after;
    result.steps.push({kind:chain.row.kind, name:chain.row.name, step:step.step,
      detail:step.detail, change:step.change, gold:step.gold, cumulative:result.gold, after, gain});
  }
  return result;
}
