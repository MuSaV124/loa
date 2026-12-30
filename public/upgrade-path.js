import {rollDistribution} from './infusion-rolls.js';
import {controllerCurve} from './infusion-controllers.js';
import {injectionCost, phaseRule, bookStep, gemStepChange, growthSteps, priceKeys, pricedStep, project} from './upgrade.js';
import {combine, itemGrowth} from './upgrade-growth.js';
import {gemName, gemFusion, MATERIALS} from './part2-rules.js';

const marketKinds = new Set(['재련', '보석', '마력 주입']);
const priceKnown = p => Number.isFinite(p) && p > 0;
const round = n => Math.round(n * 100) / 100;
const stepLabel = n => n + ' → ' + (n + 1);
const materials = new Set(MATERIALS.slice(0,7));
function marketCost(row, prices) {
  if (!row.needs?.length || row.needs.some(([key]) => !materials.has(key) || !priceKnown(prices[key]))) return null;
  return row.gold;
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
  const keys = new Set(pieces.flatMap(priceKeys));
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

// Only the first unapplied step is eligible for ranking.
function chainFor(row, equipment, prices) {
  if (!row.change) return [];
  if (row.kind === '연마') return polishSteps(row, equipment);
  if (row.kind === '옵션 변환') return (row.options ?? []).map(o => ({
    step:o.number+'번 · '+o.target, detail:'평균 '+o.attempts+'회 · 조율석 별도', gold:o.gold, change:o.change,
  }));
  if (row.kind === '승급') return [{...row,detail:'동일 고대 장비 6개 필요'}];
  if (row.kind === '마력 주입' || row.kind === '재련') {
    return growthSteps(row).map(next => {
      const priced = pricedStep(next, prices);
      return {...priced, gold:marketCost(priced,prices), detail:priced.note};
    });
  }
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
    } else break;
  }
  return steps;
}

// A roll replaces all three lines together. Count strict improvements only.
// The chance is conditional on the equipped grades, not a target scroll rank.
export function improvement(base, slot, total = {}, phase = slot.phase) {
  if (!slot.saved) return {reason:'등급 미확인'};
  const before = project(base,[total]);
  if (!before) return {reason:'전투력 미확인'};
  const factor = (100 + 15 * (phase - 1)) / 250;
  let probability = 0, gain = 0;
  const change = {skill:0, fixed:0, main:0};
  for (const roll of rollDistribution(slot.relic,slot.support)) {
    const skill = +((roll.skill-slot.saved.skill)*factor).toFixed(2);
    const fixed = Math.round((roll.fixed-slot.saved.fixed)*factor);
    const main = Math.round((roll.main-slot.saved.main)*factor);
    if (skill <= 0 && fixed <= 0 && main <= 0) continue;
    const next = project(base,[total,{skill,fixed,main}]);
    if (!next || next.after <= before.after) continue;
    probability += roll.p;
    gain += roll.p * (next.after-before.after);
    change.skill += roll.p * skill;
    change.fixed += roll.p * fixed;
    change.main += roll.p * main;
  }
  if (!probability) return {probability:0,reason:'상승 조합 없음'};
  for (const key of Object.keys(change)) change[key] /= probability;
  return {probability, change, gain:gain/probability, ...injectionCost(1/probability,slot.relic)};
}

// Chance that none of the injections needed for a phase roll better options.
// A phase advances on a random hit or on the capped last injection.
export function missThroughPhases(start, probability) {
  let miss = 1;
  for (let level=start; level<11; level++) {
    const {p,cap} = phaseRule(level);
    const q = 1-probability;
    let noHit = q;
    for (let i=1; i<cap; i++) noHit = q*(p+(1-p)*noHit);
    miss *= noHit;
  }
  return miss;
}

export const chanceText = p => (100*p).toLocaleString('ko-KR',{maximumSignificantDigits:4})+'%';
export const attemptText = n => n.toLocaleString('ko-KR',{maximumFractionDigits:n<1 ? 4 : 1})+'회';

function addOptionChains(chains, options, base, total, prices, result) {
  for (const slot of options) {
    const done = result.steps.filter(s=>s.kind==='마력 주입' && s.name===slot.name+' 위상').length;
    if (slot.phase + done !== 11) continue;
    const quote = improvement(base,slot,total,11);
    if (quote.reason) {
      if (quote.probability !== 0) result.unknown++;
      continue;
    }
    const miss = missThroughPhases(slot.phase,quote.probability);
    const attempts = quote.attempts * miss;
    const recipe = injectionCost(attempts,slot.relic);
    const gold = marketCost(pricedStep(recipe,prices),prices);
    if (gold === null) { result.missing++; continue; }
    const detail = '1회 성공 '+chanceText(quote.probability)+' · 추가 평균 '+attemptText(attempts);
    const step = {step:'첫 상승 옵션', detail, gold, change:quote.change};
    chains.push({row:{name:slot.name,kind:'마력 주입 옵션'},group:[step],index:0});
  }
}

const poolFor = slot => slot.relic ? 'relic' : 'accessory';
const stockCount = n => Number.isSafeInteger(n) && n>0 ? n : 0;

// Freeze the success threshold for each slot at its own projected phase 11.
// The ranking still recomputes cumulative power and caps gain at the target.
function prepareOptions(base, pieces, prices, slots, stock) {
  const choices=[];
  const models=new Map();
  for (const slot of slots) {
    const pool=poolFor(slot);
    if (!stock[pool]) continue;
    const row=pieces.find(r=>r.kind==='마력 주입' && r.name===slot.name+' 위상');
    const phases=growthSteps(row);
    if (slot.phase+phases.length!==11) {
      choices.push({slot,reason:'위상 상승량 미확인',unknown:true});
      continue;
    }
    const total=combine(phases.map(p=>p.change));
    // Identical earrings and rings share the distribution, not the inventory.
    const key=JSON.stringify([pool,slot.support,slot.saved,total]);
    const model=models.get(key);
    const quote=model?.quote??improvement(base,slot,total,11);
    if (quote.reason) { choices.push({slot,reason:quote.reason,unknown:quote.probability!==0}); continue; }
    const unit=marketCost(pricedStep(injectionCost(1,slot.relic),prices),prices);
    if (!unit) { choices.push({slot,reason:'시세 미확인',missing:true}); continue; }
    const miss=missThroughPhases(slot.phase,quote.probability);
    const curve=model?.curve??controllerCurve(base,slot,total,quote,stock[pool]);
    models.set(key,{quote,curve});
    const steps=curve.map((q,count)=>{
      const attempts=q.attempts*miss;
      // Prior phase rolls are already paid for. Only spend controllers if
      // they failed, and mix the conditional stat distributions accordingly.
      const change={};
      for (const key of ['skill','fixed','main'])
        change[key]=(1-miss)*quote.change[key]+miss*q.change[key];
      const saved=(quote.attempts-q.attempts)*miss*unit;
      return {change,gold:attempts*unit,step:'첫 상승 옵션',
        detail:'11위상 · 추가 주입 평균 '+attemptText(attempts),
        controller:count ? {pool,count,used:q.used*miss,saved,example:q.example} : null};
    });
    choices.push({slot,pool,steps});
  }
  return choices;
}

// Redistribute only among slots the initial path actually needs. An item
// reserved for one slot is never credited to another, even on early success.
function redistribute(plan,choices,stock) {
  const limits=new Map();
  for (const pool of ['relic','accessory']) {
    const used=choices.filter(c=>c.pool===pool &&
      plan.steps.some(s=>s.kind==='마력 주입 옵션' && s.name===c.slot.name));
    for (const c of used) limits.set(c,0);
    for (let n=0;n<stock[pool];n++) {
      let best, saving=0;
      for (const c of used) {
        const k=limits.get(c);
        if (!c.steps[k+1]) continue;
        const diff=c.steps[k].gold-c.steps[k+1].gold;
        if (diff>saving) {best=c; saving=diff;}
      }
      if (!best) break;
      limits.set(best,limits.get(best)+1);
    }
  }
  return limits;
}

export function planUpgrades(base, pieces, equipment, prices, target, goldOnly = false, options = [], inventory = {}) {
  const stock={relic:stockCount(inventory.relic),accessory:stockCount(inventory.accessory)};
  const active=stock.relic || stock.accessory;
  const choices=active && Number.isFinite(target) && target>base.power && project(base,[]) ?
    prepareOptions(base,pieces,prices,options,stock) : [];
  const args=[base,pieces,equipment,prices,target,goldOnly,options,stock,choices];
  let plan=rankSteps(...args);
  if (choices.length) {
    const limits=redistribute(plan,choices,stock);
    if (limits.size>1) {
      const other=rankSteps(...args,limits);
      const reached=plan.after>=target, also=other.after>=target;
      if ((!reached && also) || (reached===also && (also ? other.gold<plan.gold :
        other.after>plan.after || (other.after===plan.after && other.gold<plan.gold)))) plan=other;
    }
    plan.previews=choices.map(c=>({name:c.slot.name,reason:c.reason,phase:c.slot.phase,
      best:c.steps?.at(-1), plain:c.steps?.[0]}));
  }
  return plan;
}

function rankSteps(base,pieces,equipment,prices,target,goldOnly,options,stock,choices,limits) {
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
  const left={...stock};
  for (const choice of choices) {
    if (choice.missing) result.missing++;
    if (choice.unknown) result.unknown++;
    if (!choice.steps) continue;
    const phase=chains.find(c=>c.row.kind==='마력 주입' && c.row.name===choice.slot.name+' 위상');
    if (choice.slot.phase<11 && !phase) continue;
    chains.push({row:{name:choice.slot.name,kind:'마력 주입 옵션'},choice,phase,index:0});
  }
  let total = {};
  const fallback=options.filter(s=>!stock[poolFor(s)]);
  let checkOptions = goldOnly && fallback.length > 0;
  while (result.after < target) {
    let best;
    for (const chain of chains) {
      const {choice,phase}=chain;
      if (choice && (chain.index || (phase && phase.index<phase.group.length))) continue;
      const step = choice ? choice.steps[Math.min(left[choice.pool],choice.steps.length-1,
        limits ? limits.get(choice)??0 : Infinity)] : chain.group[chain.index];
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
    if (!best && checkOptions) {
      checkOptions = false;
      addOptionChains(chains,fallback,base,total,prices,result);
      continue;
    }
    if (!best) break;
    const {chain,step,change,after,gain} = best;
    total = change;
    chain.index++;
    if (step.controller) left[step.controller.pool]-=step.controller.count;
    result.gold += step.gold;
    result.manuals += step.manuals ?? 0;
    result.silver += step.silver ?? 0;
    result.after = after;
    result.steps.push({kind:chain.row.kind, name:chain.row.name, step:step.step,
      ...(step.controller && {controller:step.controller}),
      detail:step.detail, change:step.change, gold:step.gold, cumulative:result.gold, after, gain});
  }
  return result;
}
