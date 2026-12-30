import { petSettings, petDelta } from './pet-effects.js';
import {itemGrowth,gridAttack,avatarBonus,infusionScore,phaseSeries,optionChanges,combine} from './upgrade-growth.js';
import { savedRoll } from './infusion-rolls.js';
import { honingStep } from './slot-growth.js';
export { honingStep };
import { MATERIALS, INFUSION_SLOTS, WEAPON_SLOTS, gemPlan, gemName } from './part2-rules.js';

export const thresholds = [0,1100,2200,4750,6100,7500,9600,12700,16100];
export const stage = power => thresholds.filter(n=>power>=n).length;
// Per active gem, in percentage points. Derived from 11 identical gems.
const gemEffects = {8:4.77,9:5.42,10:6.1,11:6.82,12:7.19};
export function phaseRule(level) {
  if (!Number.isInteger(level) || level < 1 || level > 10) return null;
  const p = level<5 ? .027 : level<8 ? .018 : .01;
  const xp = level < 5 ? 180 : level < 8 ? 140 : 100;
  const required = 9000+1000*level;
  const rerollP = level < 5 ? .0065 : level < 8 ? .0045 : .0025;
  return {p, xp, required, cap: Math.ceil(required/xp), rerollP, rerollXp:xp/4, units: Math.ceil(required/(xp/4))};
}
export function injectionCost(attempts, relic) {
  return { attempts, gold:attempts*(relic?3000:1000), needs:[[MATERIALS[relic?5:6],attempts*10]] };
}
export function phaseCost(level, relic) {
  const rule = phaseRule(level);
  if (!rule) return null;
  const {p, cap} = rule;
  return injectionCost((1-(1-p)**cap)/p, relic);
}

export function priceKeys(row) {
  if (row.stages) return row.stages.flatMap(priceKeys);
  return [...(row.needs ?? []), ...(row.boosted?.needs ?? [])].map(([key]) => key);
}

export function pricedStep(row, prices) {
  const gold = recipeCost(row,prices);
  const boosted = row.boosted;
  if (boosted && boosted.needs.every(([k]) => prices[k] > 0)) {
    const alternative = recipeCost(boosted,prices);
    if (alternative !== null && alternative < gold) return {...row,...boosted,gold:alternative};
  }
  return {...row,gold};
}

export function cost(candidate, prices) {
  if (!candidate.stages) return pricedStep(candidate,prices).gold;
  const costs = candidate.stages.map(s => pricedStep(s,prices).gold);
  return costs.every(Number.isFinite) ? costs.reduce((a,b) => a+b,0) : null;
}
function recipeCost(candidate, prices) {
  const {gold,needs=[],saleKey} = candidate;
  if(saleKey && candidate.sale==null && !(Number.isFinite(prices[saleKey])&&prices[saleKey]>=0)) return null;
  const sale=candidate.sale??(saleKey?Math.floor(prices[saleKey]*95/100):0);
  if (![gold,sale].every(n=>Number.isFinite(n)&&n>=0)) return null;
  let value = gold-sale;
  for(const [key,count] of needs) {
    if (!Number.isFinite(prices[key]) || prices[key]<0 || !Number.isFinite(count) || count<0) return null;
    value += count*prices[key];
  }
  return Number.isFinite(value) ? value : null;
}
const valid = n=>Number.isFinite(n) && n>0;
// Missing companion and main-stat bonuses can both explain the observed attack.
// Compute both endpoints with unchanged hidden bonuses, then rank the lower gain.
function attackRatios(base,total) {
  const {main,weapon,fixed,bonus,amp,chaos,mainPct=0,weaponPct=0,observed}=base;
  if(!['main','weapon','fixed','bonus','amp','chaos','weaponPct'].some(k=>total(k)!==0)) return [1];
  const boost=1+bonus/100, honing=1+amp/14000;
  if(!['main','weapon','fixed','chaos','weaponPct','bonus'].some(k=>total(k)!==0) && chaos===0)
    return [(14000+amp+total('amp'))/(14000+amp)];
  const mainAt=i=>Math.floor(main*(1+mainPct/100))+i*Math.floor(total('main')*(1+mainPct/100));
  const weaponAt=i=>Math.floor((weapon+i*total('weapon'))*(1+(weaponPct+i*total('weaponPct'))/100));
  if(![mainAt(0),weaponAt(0),mainAt(1),weaponAt(1),boost,honing].every(valid)) return [];
  const inner=(i,extra)=>Math.sqrt((mainAt(i)+extra)*weaponAt(i)/6)+fixed+i*total('fixed');
  const scenarios=[[0,boost]];
  if(observed>inner(0,0)*boost*honing) {
    const extra=6*(observed/(boost*honing)-fixed)**2/weaponAt(0)-mainAt(0);
    scenarios[0]=[extra,boost];
    scenarios.push([0,observed/honing/inner(0,0)]);
  }
  return scenarios.map(([extra,mult])=>
    (inner(1,extra)*(mult+total('bonus')/100)*(honing+total('amp')/14000)+chaos+total('chaos'))/
    (inner(0,extra)*mult*honing+chaos));
}
function projection(base, changes, allowRelative) {
  const {power,orb,skill,stats,gemEffect} = base;
  const relative=allowRelative && Number.isNaN(orb);
  if (!valid(power) || (!relative && (!Number.isFinite(orb) || orb<0 || power<=orb))) return null;
  const total = key=>changes.reduce((s,c)=>s+(c[key]??0),0);
  const ratio = (before,delta)=>delta===0 ? 1 : valid(before) && valid(before+delta) ? (before+delta)/before : NaN;
  const attacks = attackRatios(base,total);
  const effect = ratio(100+(base.critical??0)*.02,total('critical')*.02)
    * ratio(100+(base.mastery??0)*.02,total('mastery')*.02) * ratio(100+gemEffect,total('gemEffect')) * ratio(100+skill,total('skill')) * ratio(100+stats*.03,total('stats')*.03)
    * changes.reduce((v,c)=>v*(c.ratio??1),1);
  if (orb+total('orb')<0) return null;
  if (!attacks.length || !attacks.every(valid) || !valid(effect)) return null;
  // For an unchanged additive orb, the unknown common scale cancels in the ranking.
  if(relative) {
    if(changes.some(c=>(c.orb??0)!==0)) return null;
    return {relative:true,percent:100*(Math.min(...attacks)*effect-1)};
  }
  const deltas=attacks.map(r=>Math.round(((power-orb)*(r*effect-1)+total('orb'))*100)/100);
  const gain=Math.min(...deltas), upperGain=Math.max(...deltas);
  if(!valid(power+gain)) return null;
  return {after:Math.round((power+gain)*100)/100,gain,upperGain,percent:gain*100/power};
}
export const project=(base,changes)=>projection(base,changes,false);
export const compareGrowth=(base,changes)=>projection(base,changes,true);
export function evaluate(base,candidate,prices) {
  const calc = candidate.change && compareGrowth(base,[candidate.change]);
  const priced = pricedStep(candidate,prices);
  const {gold} = priced;
  const efficiency = calc?.percent>0 && gold!==null && gold>=0 ? gold/calc.percent : null;
  return {...priced,...calc, efficiency};
}

const clean = text=>String(text??'').replace(/<[^>]*>/g,'').replaceAll(',','');
function parts(item) {
  try { return Object.values(typeof item.Tooltip==='string'?JSON.parse(item.Tooltip):item.Tooltip)
    .filter(x=>x?.type==='ItemPartBox').map(x=>clean(x.value?.Element_001)).join('\n'); }
  catch { return ''; }
}
const sum = (text,re)=>Array.from(text.matchAll(re)).reduce((a,m)=>a+Number(m[1]),0);
// Empirical Part 2 model. Season 5 changes flat attack, not additive power.
const orbSeasons = new Map([
  ['운율의 파도 보주', 3], ['생명의 대지 보주', 3],
  ['확산하는 안개의 보주', 4], ['타오르는 태양의 보주', 4],
  ['뇌운의 보주', 5],
]);

export function orbEffect(item) {
  if (!item) return { points: 0, fixed: 0 };
  const text = parts(item);
  const name = clean(item.Name || '').trim();
  const season = orbSeasons.get(name);
  const unknown = { points: NaN, fixed: 0 };
  if (!season) return unknown;
  const matches = [...text.matchAll(/시즌\s*(\d+)\s*달성\s*최대\s*낙원력\s*[:：]\s*(\d+)(?![\d.])/g)];
  if (matches.length === 1 && Number(matches[0][1]) === season) {
    const paradise = Number(matches[0][2]);
    if (!Number.isSafeInteger(paradise * 37)) return unknown;
    if (season === 5) {
      return { season, paradise, points: 0, fixed: 4250 + Math.floor(paradise * 37 / 100000) };
    }
    const perTenMillion = season === 3 ? 36 : 43.2;
    return { season, paradise, points: 10.8 + paradise * perTenMillion / 10000000, fixed: 0 };
  }
  if (/낙원력/.test(text)) return unknown;
  // Older snapshots without a Paradise line have damage-only estimates.
  return { points: damageEstimate(name, text), fixed: 0 };
}

export function orbEstimate(item) {
  return orbEffect(item).points;
}

function damageEstimate(name, text) {
  const wave=text.match(/(\d+)갈래.*?각각\s*([\d.]+)의 고정 피해.*?재사용 대기시간\s*(\d+)초/);
  if(wave && name==='운율의 파도 보주' && +wave[3]>0)
    return Number(wave[1])*Number(wave[2])/Number(wave[3])/120000;
  if(name==='타오르는 태양의 보주' && text.includes('[햇빛향기]')) {
    const sun=text.match(/폭발합니다\.\s*(\d+)의 고정 피해.*?재사용 대기시간\s*(\d+)초/);
    if(sun && +sun[2]===40 && +sun[1]>0 && text.split('고정 피해').length===2)
      return Number(sun[1])/2000000;
  }
  return NaN;
}
function equippedSkill(items, gear) {
  const counts = {};
  let skill = 0;
  for (const x of items) {
    const i = counts[x.type] ?? 0;
    counts[x.type] = i+1;
    const roll = x.phase === 11 ? savedRoll(x,gear.filter(e=>e.Type===x.type)[i]) : null;
    skill += roll?.skill ?? infusionScore([x]);
  }
  return +skill.toFixed(2);
}

export function baseline(data, orbOverride) {
  const pet = petSettings(data);
  const gear = data.equipment??[], m=data.part2;
  const text = gear.filter(x=>x.Type!=='보주').map(parts).join('\n');
  const core=gridAttack(data.arkGrid);
  const attackText=data.profile.Stats?.find(x=>x.Type==='공격력')?.Tooltip;
  const observed=Number(clean(Array.isArray(attackText)?attackText.join(' '):attackText).match(/기본 공격력은\s*(\d+)/)?.[1]??0);
  const polish=m.gear.flatMap(x=>x.polishEffects??[]).join('\n');
  const orb = orbEffect(gear.find(x=>x.Type==='보주'));

  const gems = (data.skills??[]).flatMap(x=>[x.DamageGem,x.HasteGem]).filter(Boolean);
  const gemBonus = gems.reduce((a,g)=>a+sum(parts(g),/기본 공격력\s*([\d.]+)%/g),0);
  const stats = m.stats.filter(x=>['치명','특화','신속','기량'].includes(x.name)).reduce((a,s)=>a+Number(clean(s.value)),0);
  const main = sum(text,/힘(?:\s*\/\s*민첩\s*\/\s*지능)?\s*\+(\d+)/g);
  const weapon = sum(text,/무기 공격력\s*\+(\d+)(?![\d.%])/g);
  const bonus = gemBonus+sum(text,/기본 공격력\s*\+([\d.]+)%/g);
  const base = {
    power:Number(clean(data.profile.CombatPower)),
    orb:orbOverride ?? orb.points,
    gemEffect:m.gems.reduce((n,g)=>n+(gemEffects[g.level]??NaN),0),
    observed, main, mainPct:avatarBonus(data.raw?.ArmoryAvatars)+pet.mainPct,
    weapon:weapon+core.weapon,weaponPct:core.weaponPct+sum(text,/무기 공격력\s*\+([\d.]+)%/g),
    critical:sum(polish,/(?:극대화|가호)\s*\+(\d+)/g),mastery:sum(polish,/(?:숙련도|성흔)\s*\+(\d+)/g),
    fixed:orb.fixed+sum(text,/기본 공격력\s*\+(\d+)(?![\d.%])/g), bonus:bonus+pet.attackPct, chaos:core.chaos,
    amp:sum(text,/공격 증폭력\s*\+(\d+)/g), stats,
    skill:equippedSkill(m.gear,gear)
  };
  // Swapping two pets preserves total stats. Only enabling/disabling
  // changes the power basis, and the additive orb must stay outside it.
  const change = petDelta(pet).reduce((a,b)=>a+b,0);
  base.petAdjusted = false;
  if (change) {
    const result = project(base,[{stats:change}]);
    base.petAdjusted = !!result;
    if (result) base.power = result.after;
    base.stats += change;
  }
  return base;
}


// This is the marginal power lost when removing the orb. Never add it again.
export function orbSummary(item, base) {
  if (!item) return '';
  const effect = orbEffect(item);
  if (!Number.isFinite(effect.points) || base.orb !== effect.points) return '';
  const format = value => value.toLocaleString('ko-KR', { maximumFractionDigits: 2 });
  const label = item.Name + (effect.paradise == null ? '' : ' · 낙원력 ' + format(effect.paradise));
  if (!effect.fixed) return label + ' · 추정 +' + format(effect.points) + '점';
  const removed = project(base, [{ fixed: -effect.fixed }]);
  const detail = label + ' · 기본 공격력 +' + format(effect.fixed);
  if (!removed) return detail + ' (추정)';
  const low = format(-removed.upperGain), high = format(-removed.gain);
  return detail + ' · 추정 +' + low + (low === high ? '' : '~' + high) + '점';
}

// Indexed by current slot level. One upgrade consumes manuals and silver.
const slotCosts=[
  [100,50_000],[140,100_000],[180,200_000],[240,500_000],
  [300,1_000_000],[360,2_000_000],[450,5_000_000]
];

// 현재 장착 상태부터 부위별로 선행 단계를 빠짐없이 구성한다.
export function growthSteps(row) {
  if (!row?.change) return [];
  if (row.kind === '마력 주입') {
    if (!row.phases) return [row];
    return row.phases.map(({change,partial}, i) => {
      const level = row.from + i;
      const recipe = phaseCost(level, row.relic);
      return {...recipe, change, step:level+' → '+(level+1),
        note:'마력 주입 평균 '+recipe.attempts.toFixed(1)+'회 · '+(partial?'일부 반영':'옵션 유지 추정')};
    });
  }
  const steps = [];
  if (row.kind === '재련') {
    for (let level = row.from; level < 25; level++) {
      const next = honingStep(row.name,row.tier,level);
      if (!next) break;
      steps.push({...next, step:level+' → '+(level+1)});
    }
  }
  return steps;
}

export function bookStep(l) {
  if(!slotCosts[l]) return null;
  const [manuals,silver]=slotCosts[l];
  return {gold:0,manuals,silver,requirement:'비법서 '+manuals+'개 · '+silver.toLocaleString('ko-KR')+' 실링',
    change:{ratio:1+.0075/(1.18+.0075*l)}};
}

export function gemStepChange(l) {
  return gemEffects[l] && gemEffects[l+1] ? {bonus:.2,gemEffect:gemEffects[l+1]-gemEffects[l]} : null;
}

export function candidates(data) {
  const m = data.part2, rows = [], counts = {};
  for(const x of m.gear) {
    const {type,enhanceLevel:l,phase,polishLevel:p} = x;
    counts[type]=(counts[type]??0)+1;
    const label = ['반지','귀걸이'].includes(type)?type+' '+counts[type]:type;
    const weapon = WEAPON_SLOTS.includes(type);
    const relic=['성물','인장'].includes(type);
    const item=data.equipment?.filter(e=>e.Type===type)[counts[type]-1];
    const group=INFUSION_SLOTS.includes(type)?'장신구':'장비';
    const level=p??(x.grade==='고대' && x.itemLevel===1800 && itemGrowth(item,5)?0:null);
    if (INFUSION_SLOTS.includes(type)) {
      if (Number.isInteger(phase) && phase>=1 && phase<11) {
        const phases=phaseSeries(x,relic,savedRoll(x,item));
        const {change=null,partial,detail}=phases[0]??{};
        rows.push({kind:'마력 주입',from:phase,phases,relic,name:label+' 위상',step:phase+' → '+(phase+1)+(partial?' · 일부 반영':detail?' · 표본 추정':''),...phaseCost(phase,relic),change,fields:['bonus','skill','main','fixed'],note:'현재 효과와 품질 유지 · 경험치 0 가정'+(detail?' · '+detail:'')});
      }
    } else if (Number.isInteger(l) && l>=0 && l<25) {
      rows.push({kind:'재련',name:label,from:l,tier:x.enhanceTier,step:l+' → '+(l+1),fields:['amp'],
        ...honingStep(type,x.enhanceTier,l)});
    }
    const ancientCost=weapon||relic?15000:4500;
    if (Number.isInteger(level) && level>=0 && level<5) {
      const row={kind:'연마',group:group+' 연마 · '+x.grade,name:label+' · '+x.grade,from:level,step:level+' → 5',fields:['main','weapon','fixed']};
      const costPer=x.grade==='유물'?1500:x.grade==='고대'?ancientCost:null;
      if(costPer) Object.assign(row,{change:itemGrowth(item,5-level),costPer,gold:(5-level)*costPer,
        note:(p==null?'고대 1800 기준 0연마 추정 · ':'')+'동일 장비 '+(5-level)+'개 보유 가정'});
      rows.push(row);
    }
    if(p>0 && x.grade==='고대') {
      const support=['절실한 구원','만개','축복의 오라','해방자','빛의 수호자'].includes(data.arkPassive?.Title?.trim());
      const options=optionChanges(x,item,weapon||relic,group==='장신구',support);
      const ready=options && x.polishEffects?.length===p;
      rows.push({kind:'옵션 변환',group,name:label,step:(ready&&!options.length?'목표 달성':'번뜩임'),
        fields:['weaponPct','fixed','main','critical','mastery'],options:ready?options:null,
        gold:ready?options.reduce((a,o)=>a+o.gold,0):null,change:ready?combine(options.map(o=>o.change)):null,
        note:ready?options.map(o=>o.number+'번 '+o.target+' · 평균 '+o.attempts+'회').join(' / '):'옵션 확인 필요'});
    }
    if(p===5 && x.grade==='유물') {
      // Both bases are ilvl 1800. Only subsequent polishing raises the base stats.
      const promotion={kind:'승급',group:group+' 고대 교체',name:label,
        step:'유물 5 → 고대 0',fields:['main','weapon'],gold:0,change:{main:0,weapon:0},
        note:'해당 부위 고대 장비 1개 보유 가정 · 기본 효과 동일 추정'};
      rows.push(promotion,{kind:'연마',group:group+' 고대 교체 후 연마',name:label+' · 고대',
        from:0,step:'고대 0 → 1',fields:promotion.fields,costPer:ancientCost,gold:ancientCost,change:itemGrowth(item,1),
        promotion,requirement:promotion.step+' 교체 후',note:'연마용 동일 고대 장비 1개 추가 필요'});
    }
  }
  for(const [i,b] of m.books.entries()) {
    const l=b.enhanceLevel;
    if(!Number.isInteger(l)||l<0||l>=slotCosts.length) continue;
    const {change,requirement}=bookStep(l);
    const row={gold:0,requirement,note:requirement,kind:'각인',name:(i+1)+' · '+b.name,from:l,step:l+' → '+(l+1),fields:['ratio']};
    if (b.grade==='유물' && b.level===4) {
      row.change=change;
      row.note='유물 Lv.4 · 슬롯당 0.75%p 추정';
      row.note+=' · '+requirement;
    }
    rows.push(row);
  }
  for(const gem of m.gems) {
    const l=gem.level;
    const skill=data.skills?.find(s=>s.Name===gem.skill);
    const tooltip=skill?.[gem.slot==='가속'?'HasteGem':'DamageGem']?.Tooltip;
    const text = clean(gem.name || '') + ' ' + clean(typeof tooltip === 'object' ? JSON.stringify(tooltip) : tooltip);
    const bound = /거래\s*불가|귀속/.test(text);
    const plan = gemPlan(l, l + 1, bound);
    if (!plan) continue;
    const direct = {needs:[[gemName(l+1),1]], saleKey:!bound && /거래\s*가능/.test(text) ? gemName(l) : null};
    rows.push({kind:'보석',name:gem.skill+' · '+gem.slot,from:l,step:l+' → '+(l+1),gold:0,
      ...plan, bound, direct, change:gemStepChange(l),
      fields:['bonus','gemEffect','ratio']});
  }
  return rows;
}

// The comparison table buys one gem/book at a time. Polishing and conversion
// apply to all eligible pieces, and are recomputed together before rounding.
export function groupedCandidates(rows) {
  const groups=new Map(), singles=[];
  function add(key,row) {
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(row);
  }
  for(const row of rows) {
    if(row.kind==='옵션 변환' && row.options) {
      for(const o of row.options) {
        add(row.group+' '+o.number+'옵션 변환',{...row,change:o.change,gold:o.gold,step:o.target,
          note:row.name+' '+o.attempts+'회'});
      }
    } else if(row.group && row.kind!=='옵션 변환') add(row.group,row);
    else if(row.kind==='보석') add('보석 '+row.step+' '+(row.bound?'귀속':row.direct?.saleKey?'거래 가능':'일반'),row);
    else if(row.kind==='각인') add(row.kind+' '+row.step,row);
    else singles.push(row);
  }
  for(const [key,items] of groups) {
    const first=items[0];
    const one=first.kind==='보석'||first.kind==='각인';
    const names=items.map(r=>r.name).join(', ');
    if(one) {
      singles.push({...first,name:first.name+(items.length>1?' 외 '+(items.length-1)+'개':''),
        note:first.note+' · 대상 중 1개 기준 · '+names});
      continue;
    }
    const gold=items.every(r=>Number.isFinite(r.gold))?items.reduce((s,r)=>s+r.gold,0):null;
    const change=combine(items.map(r=>r.change));
    singles.push({kind:first.kind,name:key,members:items.map(item=>item.name),fields:first.fields,gold,change,
      step:items.length+'부위 · '+(first.kind==='연마'&&!first.promotion?'5연마':first.step),
      ...(first.promotion && {requirement:first.requirement}),
      note:items.map(r=>(first.kind==='옵션 변환'?'':r.name+' '+r.step+' ')+(r.note??'')).join(' / ')});
  }
  return singles;
}
