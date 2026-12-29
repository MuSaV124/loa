import { timingCalculator } from './stat-cycles.js';
import { partyProfile,partyCalculator } from './party-damage.js';
import { dealerProfile, dealerSettings, dealerCalculator } from './dealer-stats.js';
const supportStyles = new Set(['절실한 구원','만개','축복의 오라','해방자','빛의 수호자']);
import { identityRule,identityPlan } from './support-identity.js';
import { proficiency } from './part2-rules.js';

export const STAT_NAMES = ['치명','특화','신속','기량'];
const inRange = (n,min,max) => Number.isFinite(n) && n >= min && n <= max;
const validPoints = n => Number.isInteger(n) && inRange(n,0,16);
const sum = values => values.reduce((a,b)=>a+b,0);
const numeric = v => typeof v === 'number' ? v : typeof v === 'string' && /^\d+(,\d{3})*$/.test(v) ? Number(v.replaceAll(',','')) : NaN;

function percentages(stat) {
  const lines = Array.isArray(stat?.Tooltip) ? stat.Tooltip : [];
  return lines.flatMap(line => {
    const text = String(line).replace(/<[^>]*>|&nbsp;/g,' ').replace(/\s+/g,' ').trim();
    const percentages = [...text.matchAll(/(\d+(?:\.\d+)?)\s*%/g)];
    return percentages.length === 1 ? [{ text, value:Number(percentages[0][1]) }] : [];
  });
}

export function optimizerProfile(data) {
  const { profile, arkPassive, part2 } = data;
  if (part2?.legacy || !Array.isArray(profile?.Stats) || !Array.isArray(arkPassive?.Stats)) return null;
  const job = profile.CharacterClassName;
  const style = arkPassive.Title;
  const role = supportStyles.has(style?.trim()) ? 'support' : 'dealer';
  const find = name => profile.Stats.find(s=>s.Type===name);
  const points = STAT_NAMES.map(name => numeric(arkPassive.Stats.find(s=>s.Name===name)?.Point));
  const values = STAT_NAMES.map(name => numeric(find(name)?.Value));
  if (!points.every(validPoints) || sum(points) !== 32 || values.some((v,i)=>!Number.isSafeInteger(v) || v<100*points[i])) return null;
  const spec = percentages(find('특화')).filter(x=>/증가/.test(x.text));
  const crit = percentages(find('치명')).find(x=>/치명타\s*적중률/.test(x.text))?.value;
  const cdr = percentages(find('신속')).find(x=>/재사용 대기시간.*감소/.test(x.text))?.value;
  const move = percentages(find('신속')).find(x=>/이동\s*속도.*증가/.test(x.text))?.value;
  const attackSpeed=percentages(find('신속')).find(x=>/공격\s*속도.*증가/.test(x.text))?.value;
  const dealer=dealerProfile(data,move,attackSpeed,spec);
  const identity=identityRule(job,arkPassive.Styles);
  const buff = identity && spec.find(x=>x.text.includes(identity.name)&&x.text.includes('효율'));
  const gauge = identity && spec.find(x=>x.text.includes(identity.resource)&&/게이지.*획득/.test(x.text));
  const damage = spec.filter(x=>/피해(량)?[이가]?\s*[\d.]+\s*%\s*증가/.test(x.text) && !/받는 피해|아군|파티원|치명타 피해|소모당/.test(x.text));
  // Locked stances cannot be treated as available specialization choices.
  const locked={'수라의 길':/권왕태세/,'핸드거너':/샷건|라이플/,'초심':/오의 스킬/,'완벽한 억제':/악마화/,'사냥의 시간':/샷건/};
  if (Object.hasOwn(locked,style)) {
    for (let i=damage.length-1;i>=0;i--) if(locked[style].test(damage[i].text)) damage.splice(i,1);
  }
  return {dealer,party:partyProfile(data,job),job,style,role,identity,points,values,spec,crit,cdr,buff,gauge,damage};
}

export function* allocations(minimum = [0,0,0,0]) {
  if (minimum.length !== 4 || !minimum.every(validPoints)) return;
  for(let c=minimum[0];c<=16;c++) for(let s=minimum[1];s<=16;s++) for(let h=minimum[2];h<=16;h++) {
    const p = 32-c-s-h;
    if (p>=minimum[3] && p<=16) yield [c,s,h,p];
  }
}

// Keep the two rankings independent.
function supportInputs(config) {
  if (config.ceiling === true) return [100,100,100];
  const rates = [config.attackEfficiency,config.identityEfficiency,config.brandEfficiency];
  if (!rates.every(rate => inRange(rate,0,100))) return null;
  return rates;
}

// Compare indices against the same character. No cross-class ratios or assumed skill weights.
export function rankStats(model, config) {
  if (config.role==='dealer' && model?.dealer) config={...dealerSettings(model),...config};
  const {role,minimum,step} = config;
  const fail = reason => ({reason,rows:[]});
  if (!model || !['dealer','support'].includes(role)) return fail('캐릭터의 특성 정보가 부족합니다.');
  if (!Array.isArray(minimum) || minimum.length!==4 || !minimum.every(validPoints) || sum(minimum)>32)
    return fail('최소 포인트는 각각 0~16, 합계 32 이하의 정수로 입력하세요.');
  if (!Array.isArray(step) || step.length!==4 || !step.every(x=>inRange(x,1,1000))) return fail('포인트당 특성 증가량을 확인하세요.');
  const {points,values,crit,cdr,buff,damage} = model;
  const dealer = role==='dealer';
  const ceiling = !dealer && config.ceiling === true;
  const rates = dealer ? null : supportInputs(config);
  if (!dealer && !rates) return fail('같은 전투의 공증·아덴·낙인 유효율을 각각 0~100%로 입력하세요.');
  if (!dealer && !model.identity) return fail('서포터 특화 비교는 바드·도화가·홀리나이트·발키리에서 지원합니다.');
  const plan = dealer ? null : identityPlan(model,config);
  if (!dealer && !plan) return fail('사용 횟수와 비중을 확인하세요. 횟수는 정수이며, 피해 비중을 직접 입력하면 합계가 100%여야 합니다.');
  if (!dealer && !sum(rates)) return fail('세 유효율이 모두 0%라 현재 대비 변화를 계산할 수 없습니다.');
  const selected = dealer ? damage[config.effect] : buff;
  const weight = config.share;
  const pistolIndex=dealer?model.dealer?.skills.findIndex(s=>s.specDamage>0):-1;
  const handgunSpec=dealer && config.effect===-2 && pistolIndex>=0 && config.shares?.[pistolIndex]>0 && values[1]>0;
  const fixedSpec = dealer ? config.effect===-1 : !buff || !values[1];
  if (dealer && !fixedSpec && !handgunSpec && (!inRange(weight,0,100) || weight===0 || !selected || !values[1])) return fail('특화 적용 대상과 현재 기여 비중을 확인하세요.');
  if ((!inRange(cdr,0,99.99) || !values[2])) return fail('신속 재사용 대기시간 툴팁을 확인할 수 없습니다.');
  if (dealer && (!inRange(crit,0,1000) || !values[0] || !inRange(config.extra,0,1000) || !inRange(config.critical,100,2000) ||
      !inRange(config.rotation,0,100))) return fail('치명 툴팁과 추가 치적, 치피, 쿨타임 활용률을 확인하세요.');
  if (dealer && !model.dealer) return fail('딜러 특성 정보를 확인할 수 없습니다.');
  if (dealer && model.dealer.captain && !Number.isFinite(model.dealer.move))
    return fail('돌격대장에 필요한 신속 이동속도 툴팁을 확인할 수 없습니다.');
  if (dealer && model.dealer.passive.asToDamage && ![model.dealer.move,model.dealer.attackSpeed].every(Number.isFinite))
    return fail('기민함에 필요한 신속의 공격·이동 속도 툴팁이 없습니다.');
  const effects=dealer?dealerCalculator(model,config):null;
  if (dealer && !effects) return fail('버프 설정을 확인하세요. 스킬별 비중과 기타 쿨감 무관 비중의 합계는 100% 이하여야 합니다.');
  const base = proficiency(values[3]);
  const party=dealer?null:partyCalculator(model,config,plan,rates);
  if (!dealer&&!party) return fail('공격력과 버프 수치, 스킬 시간을 확인하세요. 아덴 지속·주기는 모두 0 또는 지속 ≤ 주기로 입력하세요.');
  const timing=timingCalculator(model,dealer?null:config.party??model.party);
  const rows=[];
  for (const allocation of allocations(minimum)) {
    if (fixedSpec && allocation[1]!==points[1]) continue;
    const stats = allocation.map((x,i)=>values[i]+(x-points[i])*step[i]);
    if (stats.some(v=>v<0)) continue;
    const reduction = stats[2]===values[2] ? cdr : cdr*stats[2]/values[2];
    if (reduction>=100) continue;
    const {normal:frequency,special,byName}=timing?.ratios(reduction)??{normal:(100-cdr)/(100-reduction),special:1};
    const specFactor = effect => effect && stats[1]!==values[1] ? (100+effect.value*stats[1]/values[1])/(100+effect.value) : 1;
    const prof = proficiency(stats[3]);
    let score,parts,projection;
    if (dealer) {
      const applied=effects.evaluate(stats,reduction,frequency,special,byName);
      const hit = applied.hit*(100+prof.damage)/(100+base.damage);
      const skill = fixedSpec || handgunSpec ? 1 : 1+(specFactor(selected)-1)*weight/100;
      const cycle = applied.cycle;
      parts = [hit,skill,cycle,applied.captain];
      score = parts.reduce((a,b)=>a*b,1);
    } else {
      projection = party.evaluate(stats,reduction,frequency);
      score = projection.score;
    }
    const distance = sum(allocation.map((n,i)=>Math.abs(n-points[i])))/2;
    rows.push({allocation,stats,score,parts,distance,...projection});
  }
  if (!rows.length) return fail('현재 특화 고정 조건과 최소 포인트를 동시에 만족하는 조합이 없습니다.');
  rows.sort((a,b)=>b.score-a.score || (dealer ? 0 : a.allocation[0]-b.allocation[0]) || a.distance-b.distance);
  const rank = rows.findIndex(row=>row.distance===0)+1;
  const first=rows[0];
  const bestCdr=first.stats[2]===values[2]?cdr:cdr*first.stats[2]/values[2];
  const projection=timing && {current:timing.current,best:timing.at(bestCdr)};
  if(dealer && projection && !projection.current.period && model.dealer.skills.some((s,i)=>s.separate&&config.shares[i])) {
    // Same points and damage shares, but a fixed identity period instead of the cooldown-only estimate.
    const {normal,byName}=timing.ratios(bestCdr);
    const fixed=effects.evaluate(first.stats,bestCdr,normal,1,byName);
    projection.fixedScore=first.score*fixed.cycle/first.parts[2];
  }
  if (dealer) return {count:rows.length,rows:rows.slice(0,5),rank,projection,applied:effects?.current};
  // At identical specialization and prowess, haste weakly dominates crit for these effects.
  const seen = new Set();
  const distinct = [];
  for (const row of rows) {
    const key = row.allocation[1]+'-'+row.allocation[3];
    if (seen.has(key)) continue;
    seen.add(key);
    distinct.push(row);

  }
  // Report position against the same distinct alternatives shown in the table.
  const supportRank = rank ? 1+distinct.filter(row=>row.score>rows[rank-1].score).length : 0;
  return {count:rows.length,rows:distinct.slice(0,5),rank:supportRank,projection,
    fixedSpec, rates, ...party.details, ceiling, mix:plan.current, target:plan.target,
    changedCast:plan.current!==plan.target,
    specBonus:plan.projection.power==null ? null : [values[1],distinct[0].stats[1]].map(stat=>
      (plan.projection.powerAt(stat)-1)*100)};
}

// Vary only one share and leave the other entered shares in place.
export function compareStatShares(model,config) {
  const scope=model.dealer.scope;
  const other=scope?config.fixed+config.shares.slice(1).reduce((x,y)=>x+y,0):config.shares.reduce((x,y)=>x+y,0);
  const available=Math.max(0,100-other);
  const chosen=scope?config.shares[0]:config.fixed;
  const rows=[];
  for(const share of [...new Set([0,25,50,75,100,chosen,available])].sort((x,y)=>x-y)) {
    if(share>available+1e-8) continue;
    const change=scope?{shares:[share,...config.shares.slice(1)]}:{fixed:share};
    const best=rankStats(model,{...config,...change,role:'dealer'}).rows[0];
    if(best) rows.push({share,selected:share===chosen,allocation:best.allocation,score:best.score});
  }
  return rows;
}

export function rankSupport(model, config) {
  const common = {...config,role:'support'};
  return {
    measured:rankStats(model,{...common,ceiling:false}),
    theoretical:rankStats(model,{...common,ceiling:true})
  };
}
