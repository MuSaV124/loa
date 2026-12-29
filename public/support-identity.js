import { SPECIALIZATION } from './part2-cooldowns.js';

// KR 2026-12-23 coefficients, with the common conversion estimated from profile tooltips.
const SCALE = 0.14305;
const definitions = {
  바드: ['용맹의 세레나데','세레나데','버블',[8,12,16],[5,10,15],'구원의 세레나데 회복'],
  도화가: ['저무는 달','조화','구슬',[5,10],[10,10],'떠오르는 해 회복'],
  홀리나이트: ['신성의 오라','신앙'],
  발키리: ['빛의 해방','신앙']
};

export function identityRule(job,styles=[]) {
  if (!Object.hasOwn(definitions,job)) return null;
  const [name,resource,unit,seconds,damage,healKey] = definitions[job];
  const table = SPECIALIZATION[job];
  const learned = (Array.isArray(styles)?styles:[]).filter(x=>x?.IsLearned===true)
    .map(x=>String(x.Tooltip??'').replace(/<[^>]*>|\s/g,''));
  const refund = job==='도화가' && learned.some(t=>/조화게이지의5(?:\.0+)?%를돌려받/.test(t));
  const major = job==='바드' && learned.some(t=>/메이저코드.*용맹의세레나데기본효과의20(?:\.0+)?%/.test(t));
  const moon = job==='도화가' && learned.map(t=>t.match(/저무는달효과가([\d.]+)%,지속시간이([\d.]+)%증가/)).find(Boolean);
  const boost = (values,pct)=>values.map(v=>Math.round(v*(100+Number(pct)))/100);
  return { job,name,resource,unit,major,refund,
    seconds:moon?boost(seconds,moon[2]):seconds, damage:moon?boost(damage,moon[1]):damage,
    power:table[name+(job==='홀리나이트'?' 효율':' 버프')],gain:table[resource+' 게이지 획득'],heal:table[healKey] };
}

export function specRate(rule,key) {
  return rule[key]*SCALE;
}

// Use an observed field only for its own class and effect. A missing field never
// turns another class's tooltip into a replacement for that effect.
export function supportProjection(model) {
  const rule=model.identity;
  if (!rule) return null;
  const current=model.values[1];
  const slope=(key,effect)=>{
    const rate=specRate(rule,key);
    if (!effect || !current) return null;
    return Math.abs(effect.value-current*rate)<=0.011 ? rate : effect.value/current;
  };
  const power=slope('power',model.buff), gain=slope('gain',model.gauge);
  const powerAt=stat=>power==null?1:1+power*stat/100;
  const gainAt=stat=>gain==null?1:1+gain*stat/100;
  return {power,gain,powerAt,gainAt};
}

// A count-weighted estimate assumes constant party damage per active second.
// With damage shares, do not apply the duration weight again.
export function castMix(rule,counts,shares,major=0) {
  if (!rule.unit) return {base:1,secondsPerUnit:1,bonus:0};
  const n=rule.seconds.length;
  if (!Array.isArray(counts)||counts.length!==n||!counts.every(x=>Number.isSafeInteger(x)&&x>=0&&x<=99999)) return null;
  const time=counts.map((v,i)=>v*rule.seconds[i]);
  const sum=a=>a.reduce((x,y)=>x+y,0);
  if (!sum(time)) return null;
  const cost=sum(counts.map((x,i)=>x*(i+1)*(i===1&&rule.refund?0.95:1)));
  if (shares!=null && (!Array.isArray(shares)||shares.length!==n||
      !shares.every((x,i)=>Number.isFinite(x)&&x>=0&&x<=100&&(counts[i]>0||x===0))||Math.abs(sum(shares)-100)>1e-6)) return null;
  if (!Number.isFinite(major)||major<0||major>100||(!rule.major&&major!==0)) return null;
  const weights=shares??time;
  const base=sum(weights.map((w,i)=>w*rule.damage[i]))/sum(weights);
  return {base,secondsPerUnit:sum(time)/cost,bonus:0.2*major/100};
}

export function identityPlan(model,config) {
  const rule=model.identity, projection=supportProjection(model);
  if (!rule) return null;
  const n=rule.unit?rule.seconds.length:0;
  const single=level=>Array.from({length:n},(_,i)=>Number(i+1===level));
  const max=castMix(rule,single(n),null,rule.major?100:0);
  const current=config.ceiling ? max : castMix(rule,config.counts??single(n),config.shares,config.major);
  const target=config.ceiling || !config.targetLevel ? current :
    castMix(rule,single(config.targetLevel),null,config.major);
  if (!target||!current) return null;
  const power=(mix,stat)=>mix.base*(projection.powerAt(stat)+mix.bonus);
  const reference=power(max,model.values[1]);
  return {current,target,projection,
    currentWeight:power(current,model.values[1])/reference,
    weightAt:stat=>power(target,stat)/reference,
    coverageAt:stat=>projection.gainAt(stat)/projection.gainAt(model.values[1])*
      (target.secondsPerUnit/current.secondsPerUnit)};
}
