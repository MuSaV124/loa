import { baseCooldownSeconds, parseCooldownRuleText } from './skill-effects.js';
import { dealerCycles } from './dealer-cycles.js';

const clean=x=>String(x??'').replace(/<[^>]*>|&nbsp;/g,' ').replace(/\s+/g,' ').trim();
const read=(x,re)=>Number(clean(x).match(re)?.[1]??0);
const factor=n=>1-n/100;

// Both support and dealer rankings start from the same unmodified API seconds.
export function skillTiming(skill,info,fallback=0) {
  const picks=(skill?.Tripods??[]).filter(t=>t.IsSelected);
  const base=Number(info?.api||info?.baseCooldownSeconds||baseCooldownSeconds(skill)||info?.patch||fallback);
  const gem=read(skill?.HasteGem?.Tooltip,/재사용\s*대기\s*시간\s*([\d.]+)\s*%/);
  const haste=gem>=0&&gem<100?gem:0;
  let flat=0,multiplier=1,set=0,conditional=false,hitReduction=0;
  const changes=[];
  for(const t of picks) {
    const text=clean(t.Tooltip).replace(/재사용\s*대기\s*시간/g,'재사용 대기시간');
    if(!/재사용 대기시간|쿨타임|쿨다운/.test(text)) continue;
    const rule=parseCooldownRuleText(text);
    const prefix=text.split(/재사용 대기시간|쿨타임|쿨다운/)[0].split(/다\.|하지만,?|지만,?/).at(-1);
    // Do not grant on-hit refunds, reset procs or reductions of other skills on every cast.
    if(rule.stochastic || /적중\s*시|사용\s*시(?!\s*$)|상태에서|때마다|시마다|경우|하나 당|스킬들의|스킬의|남은/.test(prefix) ||
       /초기화|초씩|적중된 적의 수|적중 시마다/.test(text) || !(rule.flatSeconds||rule.percentReduction||rule.setSeconds)) {
      conditional=true;
      if(skill.Name==='권왕의 진격' && t.Name==='주먹 회수' && /마지막 공격 적중 시/.test(text) &&
         !rule.stochastic && rule.percentReduction>0 && rule.percentReduction<100) hitReduction=rule.percentReduction;
      continue;
    }
    if(rule.setSeconds>0) set=rule.setSeconds;
    flat+=rule.flatSeconds;
    multiplier*=factor(rule.percentReduction);
    if(t.Name) changes.push(t.Name);
  }
  const cd=(set||base-flat)*multiplier;
  return {base,cd:base>0&&cd>0&&Number.isFinite(cd)?cd:0,haste,conditional,hitReduction,changes,
    tripod:picks.map(t=>clean(t.Tooltip)).join(' ')};
}

export function statTimings(data,learned,global=0) {
  const style=data.arkPassive.Title;
  const passive=name=>learned.find(x=>x.name===name)?.text??'';
  const rows=[];
  for(const s of data.skills??[]) {
    const info=data.part2?.skills?.find(x=>x.name===s.Name);
    const type=Number(s.SkillType??info?.skillType??0);
    const chosen=s.Tripods?.some(t=>t.IsSelected);
    if(type===102 ? !(s.DamageGem||s.HasteGem||chosen) :
       ![0,1].includes(type)||!(s.Level>1||chosen||s.Rune?.Name||s.DamageGem)) continue;
    const row=skillTiming(s,info);
    if(!row.cd) continue;
    let category='';
    try {category=clean(JSON.parse(s.Tooltip).Element_001.value.level);}
    catch {category=clean(s.Tooltip).match(/\[[^\]]+ 스킬\]/)?.[0]??'';}
    if(/^\[(?:이동기|기상기)\]$/.test(category)) continue;
    let reduction=global;
    if(style==='황후의 은총' && /^\[(일반|스택트) 스킬\]$/.test(category))
      reduction=read(passive('황후의 속삭임'),/일반 스킬과 스택트 스킬의 재사용 대기시간이 ([\d.]+)% 감소/);
    if(style==='공간 검사' && category==='[분침 스킬]' && s.Name!=='간섭')
      reduction=read(passive(style),/간섭\s*을 제외한 분침 스킬의 재사용 대기시간이 ([\d.]+)% 감소/);
    if(style==='시간 관리자' && info?.mana>0)
      reduction=read(passive('정각'),/마나 스킬의 재사용 대기시간이 ([\d.]+)% 감소/);
    let extra=0;
    if(style==='일격필살' && category==='[오의]')
      extra=read(passive('완전 충전'),/모든 오의 스킬의 재사용 대기\s*시간이 ([\d.]+)\s*초 증가/);
    if(style==='버스트' && s.Name==='브레이킹 문')
      extra=read(passive('혼돈의 힘'),/브레이킹 문\s*의 재사용 대기시간이 ([\d.]+)\s*초 증가/);
    if(style==='버스트' && s.Name==='데스 슬래쉬')
      extra=-read(passive('혼돈의 힘'),/데스 슬래쉬\s*의 재사용 대기시간이 ([\d.]+)\s*초 감소/);
    const seconds=(row.cd+extra)*factor(row.haste)*factor(reduction);
    if(seconds>0) rows.push({...row,name:s.Name,type,category,seconds,damageGem:!!s.DamageGem});
  }
  const rule={};
  if(style==='수라의 길') {
    rule.alternate=read(passive(style),/기력 스킬 사용 시 고정적으로 ([\d.]+)% 획득/);
    rule.active=passive('무아지경')?5.5:0; // Community timing estimate, see calculation-engine.md.
  } else if(style==='빛의 기사') {
    rule.light=read(passive(style),/정의 스킬 또는 성휘 스킬 사용 시.{0,30}?(\d+)\s*회 사용으로 100(?:\.0+)?%/);
    // One Z per full cycle. Require both equipped 14P effects.
    const active14=name=>clean(data.arkGrid?.Slots?.find(s=>s.Point>=14 && s.Name?.endsWith(' : '+name))?.Tooltip)
      .match(/\[14P\]([^\[]+)/)?.[1]??'';
    rule.lightBonus=/운명.{0,4}발동 시 빛 게이지가 회복.*동일하게 회복/.test(active14('종언')) &&
      /빛의 기사 사용 시 .?운명.{0,6}발동/.test(active14('종언의 기사'));
  } else if(style==='죽음의 습격') {
    rule.arrow=read(passive(style),/데들리 애로우를 제외한 활 스킬 사용 시 애로우 게이지를 ([\d.]+)% 획득/);
    const sun=data.arkGrid?.Slots?.find(s=>s.Name?.includes('ATB-34 컨버전'));
    rule.conversion=!!sun && !(sun.Point<14);
    rule.equippedConversion=!!sun;
  }
  // Use-only effects have a known trigger rate. Hit and random events are not included here.
  const links=[];
  if(data.profile.CharacterClassName==='리퍼') {
    for(const source of rows) {
      const match=source.tripod.match(/스킬 사용 시 (급습|그림자) 스킬들의 재사용 대기시간이 ([\d.]+)\s*초 감소/);
      if(match) links.push({source:source.name,category:'['+match[1]+' 스킬]',seconds:+match[2]});
    }
  }
  if(style==='진화의 유산') {
    const mode=passive('전투 모드');
    for(const match of mode.matchAll(/(소닉 임팩트|퀀텀 어셈블리 빔|EX - 제로 포인트)\s*:\s*([^.]*) 스킬의 재사용 대기시간이 ([\d.]+)\s*초 감소/g))
      links.push({source:match[1],targets:match[2].split(/,\s*/),seconds:+match[3]});
    const seconds=read(passive('오버 싱크'),/코멧 스트라이크['\s]*의 재사용 대기 시간을 ([\d.]+)\s*초 감소/);
    if(seconds) for(const s of rows.filter(s=>s.category==='[하이퍼 싱크 스킬]'&&s.name!=='코멧 스트라이크'))
      links.push({source:s.name,targets:['코멧 스트라이크'],seconds});
  }
  const group=dealerCycles[style]?.category;
  return {rows,rule,links,group};
}

// Sustained availability, with fractional uses. This is not a cast order or a combat log.
export function projectTiming(timing,cdr,party) {
  const {rows,rule}=timing;
  const skills=rows.map(s=>{
    const override=party?.skills.find(x=>s.name.endsWith(x.name));
    const seconds=party?(override?.cd??s.cd)*factor(override?.haste??s.haste)*factor(party.passive)*factor(party.mana):s.seconds;
    const time=seconds*factor(cdr)+(party?.delay??0);
    return {...s,cd:override?.cd??s.cd,haste:override?.haste??s.haste,time,rate:1/time};
  });
  // Average seconds refunded per second, assuming the target is on cooldown.
  // Read all source rates before applying refunds so links cannot recursively amplify themselves.
  for(const link of timing.links??[]) {
    const source=skills.find(s=>s.name===link.source);
    if(!source) continue;
    for(const target of skills) {
      if(target===source || !(link.targets?.includes(target.name)||target.category===link.category)) continue;
      target.refund=(target.refund??0)+source.rate*link.seconds;
    }
  }
  for(const s of skills) if(s.refund) {
    s.time/=1+s.refund;
    s.rate=1/s.time;
  }
  const normal=skills.filter(s=>s.type!==102);
  const rate=list=>list.reduce((a,s)=>a+s.rate,0);
  const regular=rate(normal);
  let period=0,label='',note='',alternatePeriod=0;
  if(rule.alternate) {
    const energy=normal.filter(x=>x.category==='[기력 스킬]');
    const shock=normal.filter(x=>x.category==='[충격 스킬]');
    if(energy.length && shock.length) {
      // A pair supplies two switches in continuous alternation. The slower side limits both.
      const cycle=hit=>{
        const stamina=energy.reduce((a,s)=>a+s.rate/(hit?factor(s.hitReduction):1),0);
        const pairs=Math.min(stamina,rate(shock));
        const bonus=hit?energy.reduce((a,s)=>a+Math.min(pairs,s.rate)*read(s.tripod,/수라 에너지를 ([\d.]+) 획득/),0):0;
        return 100/(2*pairs*rule.alternate+bonus)+rule.active;
      };
      period=cycle(true);
      alternatePeriod=cycle(false);
      label='수라결 '+(rule.active?'진입 주기':'충전 시간');
      note='교대당 '+rule.alternate+'% · 적중 가정'+(rule.active?' · 수라 상태 '+rule.active+'초 추정':' · 수라 상태 시간 제외');
    }
  } else if(rule.light || (rule.arrow && !rule.conversion)) {
    const sources=normal.filter(s=>rule.light?/^\[(정의|성휘) 스킬\]$/.test(s.category):
      s.category==='[활 스킬]' && s.name!=='데들리 애로우');
    const count=rule.light?rule.light-Number(!!rule.lightBonus):Math.ceil(100/rule.arrow);
    if(count>0 && rate(sources)>0) {
      period=count/rate(sources);
      label=rule.light?'종언의 빛 충전':'초음속 화살 1개 충전';
      note=(rule.light?'정의·성휘':'활')+' 스킬 '+count+'회 기준'+(rule.lightBonus?' · 운명 1회 가정':'');
    }
  }
  const group=timing.group?rate(skills.filter(s=>timing.group.test(s.category))):0;
  return {skills,regular,group,period,alternatePeriod,label,note};
}

// All allocations with the same swiftness share a projection.
export function timingCalculator(model,party) {
  const timing=model.dealer?.timing;
  if(!timing?.rows.length) return null;
  const cache=new Map();
  function at(reduction) {
    if(!cache.has(reduction)) cache.set(reduction,projectTiming(timing,reduction,party));
    return cache.get(reduction);
  }
  const current=at(model.cdr);
  const rates=new Map();
  return {current,at,ratios(reduction) {
    if(rates.has(reduction)) return rates.get(reduction);
    const next=at(reduction);
    const normal=current.regular?next.regular/current.regular:(100-model.cdr)/(100-reduction);
    // Unknown gauge generation does not imply a full cooldown benefit.
    const special=current.period?current.period/next.period:current.group?next.group/current.group:1;
    const byName=new Map(next.skills.map((s,i)=>[s.name,s.rate/current.skills[i].rate]));
    const result={normal,special,byName};
    rates.set(reduction,result);
    return result;
  }};
}
