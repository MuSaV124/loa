import {rollDistribution} from './infusion-rolls.js';
import {phaseTrace} from './infusion-phases.js';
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
    steps.push({step:stepLabel(level), gold:row.costPer,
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
  if (row.kind === '승급') return []; // Shown only when its first polish is selected.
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


const poolFor = slot => slot.relic ? 'relic' : 'accessory';
const stockCount = n => Number.isSafeInteger(n) && n>0 ? n : 0;

// A slot reserves inventory once. Interleaving unrelated steps cannot
// reset its XP, discard a saved improvement or refill its controllers.
function optionPath(slot,phases,model,unit,pool,count) {
  const {curve,traces}=model;
  const trace=traces[count]??=phaseTrace(slot.phase,curve,count);
  const plain=traces[0]??=phaseTrace(slot.phase,curve,0);
  const group=[];
  let previous={skill:0,fixed:0,main:0};
  function delta(current) {
    const change={};
    for (const key of Object.keys(previous)) change[key]=current[key]-previous[key];
    previous=current;
    return change;
  }
  function summary(step,baseline) {
    const saved=Math.max(0,baseline.attempts-step.attempts)*unit;
    const controller=count ? {count,pool,used:step.used,saved,example:curve[count].example} : null;
    return {gold:step.attempts*unit,controller};
  }
  for (const [i,s] of trace.stages.entries()) {
    const level=slot.phase+i;
    const rule=phaseRule(level);
    const detail=['주입 평균 '+attemptText(s.injections),'누적 개선 확률 '+chanceText(s.hit)];
    if (count) detail.push('변성 평균 '+(s.conversions>0 && s.conversions<.01?'0.01회 미만':
      s.conversions.toLocaleString('ko-KR',{maximumFractionDigits:2})+'회'),
      '회당 경험치 +'+rule.rerollXp+' · 즉시 상승 '+chanceText(rule.rerollP));
    group.push({name:slot.name+' 위상',kind:'마력 주입',step:phases[i].step,
      detail:detail.join(' · '),gold:s.injections*unit,
      change:combine([phases[i].change,delta(s.change)]),summary:summary(s,plain.stages[i])});
  }
  const full=summary(trace,plain);
  group.push({name:slot.name,kind:'마력 주입 옵션',step:'첫 상승 옵션',
    detail:(slot.phase<11?'미개선 '+chanceText(trace.miss)+' 반영 · ':'11위상 · ')+
      '추가 주입 평균 '+attemptText(trace.extra),
    change:delta(trace.change),gold:trace.extra*unit,summary:full});
  return {count,group};
}

// Value a saved set at the same final phase throughout the path. Scale its
// expected gain at each intermediate phase, and credit only the increment.
function prepareOptions(base,pieces,prices,slots,stock) {
  const choices=[], models=new Map();
  for (const slot of slots) {
    const pool=poolFor(slot);
    const row=pieces.find(r=>r.kind==='마력 주입' && r.name===slot.name+' 위상');
    const phases=growthSteps(row);
    if (slot.phase+phases.length!==11) {
      choices.push({slot,reason:'위상 상승량 미확인',unknown:true});
      continue;
    }
    const total=combine(phases.map(p=>p.change));
    const key=JSON.stringify([pool,slot.phase,slot.support,slot.saved,total]);
    let model=models.get(key);
    const quote=model?.quote??improvement(base,slot,total,11);
    if (quote.reason) { choices.push({slot,reason:quote.reason,unknown:quote.probability!==0}); continue; }
    const unit=marketCost(pricedStep(injectionCost(1,slot.relic),prices),prices);
    if (!unit) { choices.push({slot,reason:'시세 미확인',missing:true}); continue; }
    if (!model) {
      model={quote,curve:controllerCurve(base,slot,total,quote,stock[pool]),traces:[]};
      models.set(key,model);
    }
    const paths=[], max=model.curve.length-1;
    const variant=n=>paths[n]??=optionPath(slot,phases,model,unit,pool,n);
    choices.push({slot,pool,variant,max});
  }
  return choices;
}

// Compare savings only up to the last step actually reached for this slot.
function redistribute(plan,choices,stock) {
  const limits=new Map();
  for (const pool of ['relic','accessory']) {
    const used=[];
    for (const choice of choices.filter(c=>c.pool===pool)) {
      const depth=plan.steps.filter(s=>s.slot===choice.slot.name).length;
      if (!depth) continue;
      limits.set(choice,0);
      used.push({choice,price:n=>choice.variant(n).group[depth-1].summary.gold});
    }
    if (!used.length) continue;
    if (used.length===1) {
      const {choice}=used[0];
      limits.set(choice,Math.min(stock[pool],choice.max));
      continue;
    }
    // For large stocks compare batches to bound the number of full XP traces.
    const available=Math.min(stock[pool],used.reduce((v,c)=>v+c.choice.max,0));
    const batch=Math.ceil(available/24);
    for (let left=available;left>0;) {
      let best, saving=0, amount=0;
      for (const {choice,price} of used) {
        const k=limits.get(choice), add=Math.min(left,batch,choice.max-k);
        if (!add) continue;
        const diff=(price(k)-price(k+add))/add;
        if (diff>saving) {best=choice; saving=diff; amount=add;}
      }
      if (!best) break;
      limits.set(best,limits.get(best)+amount);
      left-=amount;
    }
  }
  return limits;
}

export function planUpgrades(base, pieces, equipment, prices, target, goldOnly = false, options = [], inventory = {}) {
  const stock={relic:stockCount(inventory.relic),accessory:stockCount(inventory.accessory)};
  const active=stock.relic || stock.accessory;
  const choices=Number.isFinite(target) && target>base.power && project(base,[]) ?
    prepareOptions(base,pieces,prices,options,stock) : [];
  const args=[base,pieces,equipment,prices,target,goldOnly,stock,choices];
  let plan=rankSteps(...args);
  if (active && choices.length) {
    const limits=redistribute(plan,choices,stock);
    if (limits.size>1) {
      const other=rankSteps(...args,limits);
      const reached=plan.after>=target, also=other.after>=target;
      if ((!reached && also) || (reached===also && (also ? other.gold<plan.gold :
        other.after>plan.after || (other.after===plan.after && other.gold<plan.gold)))) plan=other;
    }
  }
  return plan;
}

function rankSteps(base,pieces,equipment,prices,target,goldOnly,stock,choices,limits) {
  const result = {steps:[], after:base.power, gold:0, missing:0, unknown:0, manuals:0, silver:0};
  if (!Number.isFinite(target) || target <= 0 || target <= base.power) return result;
  if (!project(base, [])) return {...result, unavailable:true};
  const chains = [];
  for (const row of pieces) {
    if (goldOnly && !marketKinds.has(row.kind)) continue;
    if (row.kind==='마력 주입' && choices.some(c=>c.variant && row.name===c.slot.name+' 위상')) continue;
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
    if (choice.variant) chains.push({choice,index:0});
  }
  let total = {};
  while (result.after < target) {
    let best;
    for (const chain of chains) {
      const {choice}=chain;
      const path=choice && (chain.path??choice.variant(Math.min(left[choice.pool],choice.max,
        limits ? limits.get(choice)??0 : Infinity)));
      const step=(path?.group??chain.group)[chain.index];
      if (choice && !goldOnly && !stock[choice.pool] && step?.kind==='마력 주입 옵션') continue;
      if (!step || !Number.isFinite(step.gold) || step.gold < 0 || (goldOnly && !step.gold)) continue;
      const change = combine([total,step.change]);
      const next = project(base,[change]);
      if (!next || next.after <= result.after) continue;
      const gain = round(next.after - result.after);
      // Don't pay extra for an oversized final upgrade.
      const useful = Math.min(gain, round(target - result.after));
      const score = step.gold / useful;
      if (!best || score < best.score || (score === best.score && gain > best.gain))
        best = {chain, step, path, change, after:next.after, gain, score};
    }
    if (!best) break;
    const {chain,step,change,after,gain} = best;
    const promotion=chain.row?.promotion;
    if (promotion && chain.index===0) {
      result.steps.push({kind:promotion.kind,name:promotion.name,step:promotion.step,detail:promotion.note,
        change:promotion.change,gold:promotion.gold,cumulative:result.gold,after:result.after,gain:0});
    }
    total = change;
    chain.index++;
    if (chain.choice) {
      if (!chain.path) {
        chain.path=best.path;
        chain.start=result.steps.length;
        left[chain.choice.pool]-=chain.path.count;
      }
      // One visible reservation. Refresh its cumulative usage and savings
      // when a later phase of this same slot is selected.
      if (chain.index>1 && chain.path.count)
        result.steps[chain.start].controller=step.summary.controller;
    }
    result.gold += step.gold;
    result.manuals += step.manuals ?? 0;
    result.silver += step.silver ?? 0;
    result.after = after;
    const row=chain.choice?step:chain.row;
    result.steps.push({kind:row.kind, name:row.name, step:step.step,
      ...(chain.choice && {slot:chain.choice.slot.name}),
      ...(chain.path?.count && chain.index===1 && {controller:step.summary.controller}),
      detail:step.detail, change:step.change, gold:step.gold, cumulative:result.gold, after, gain});
  }
  return result;
}
