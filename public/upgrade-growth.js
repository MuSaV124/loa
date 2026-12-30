// v11 equipment tooltips. Only the item base effect grows with polishing.
export function itemParts(item) {
  try {
    const tooltip=typeof item?.Tooltip==='string'?JSON.parse(item.Tooltip):item?.Tooltip;
    return Object.values(tooltip??{}).filter(x=>x?.type==='ItemPartBox').map(x=>x.value);
  } catch { return []; }
}
const plain=s=>String(s??'').replace(/<[^>]*>|,/g,'');
const read=(s,pattern)=>Number(plain(s).match(pattern)?.[1]??0);
export function itemGrowth(item,steps) {
  const raw=itemParts(item).find(x=>plain(x?.Element_000).trim()==='기본 효과')?.Element_001;
  const weapon=read(raw,/무기 공격력\s*\+(\d+)/);
  const main=read(raw,/(?:힘|민첩|지능)\s*\+(\d+)/);
  if(!(weapon||main)||!Number.isInteger(steps)||steps<1||steps>5) return null;
  const factor=1.15**(steps/5)-1;
  return {main:Math.round(main*factor),weapon:Math.round(weapon*factor)};
}

export function gridAttack(grid) {
  const result={weapon:0,weaponPct:0,chaos:0};
  for(const slot of grid?.Slots??[]) {
    if(!slot?.Name?.startsWith('혼돈')) continue;
    for(const part of itemParts(slot)) {
      for(const [,point,line] of plain(part?.Element_001).matchAll(/\[(\d+)P\]([^\[]+)/g)) {
        if(!(Number(slot.Point)>=Number(point))) continue;
        const match=line.trim().match(/^(무기 )?공격력이\s*([\d.]+)(%?)/);
        if(!match) continue;
        const [,weapon,value,pct]=match;
        if(weapon) {
          result[pct?'weaponPct':'weapon']+=Number(value);
          result.weapon+=read(line,/추가로\s*(\d+)\s*증가/);
        } else if(!pct) result.chaos+=Number(value);
      }
    }
  }
  return result;
}

export function avatarBonus(avatars) {
  const bonuses=new Map();
  for(const x of avatars??[]) {
    if(!/^(무기|머리|상의|하의) 아바타$/.test(x?.Type)) continue;
    const pct=read(x.Tooltip,/(?:힘|민첩|지능)\s*\+([\d.]+)%/);
    bonuses.set(x.Type,Math.max(bonuses.get(x.Type)??0,pct));
  }
  return [...bonuses.values()].reduce((s,n)=>s+n,0);
}

// The displayed skill power and its score contribution are distinct, rounded values.
const potency=new Map([[1.10,1.48],[1.17,1.58],[.24,.32],[.26,.35],[.8,1.08],[.87,1.18],[.95,1.28],[2.17,2.93],[2.4,3.24],[2.62,3.54]]);
const parseEffect=line=>{
  const match=plain(line).match(/^(스킬 위력|스킬 피해|힘\s*\/\s*민첩\s*\/\s*지능|기본 공격력)(?: 지원)?\s*\+([\d.]+)/);
  if(!match) return null;
  const value=Number(match[2]);
  const key=match[1]==='스킬 위력'?'potency':match[1]==='스킬 피해'?'skill':match[1]==='기본 공격력'?'fixed':'main';
  return {key,value};
};
// Public simulator comparisons with one effect removed at a time.
// Keys include family, phase, type and displayed value. Deltas are in percentage points.
const supportScores={
  'A7':{potency:{.22:.94},skill:{.22:.70}},
  'A5':{potency:{.27:1.08,.08:.32},skill:{.04:.12}},
  'A4':{potency:{.17:.72,.07:.29},skill:{.04:.11}},
  'A6':{potency:{.29:1.18},skill:{.21:.64}},
  'R11':{potency:{1.25:5.06,.92:3.74},skill:{.92:2.77}},
  'R5':{potency:{.59:2.39},skill:{.22:.64}}
};
function supportKey(x,relic=['성물','인장'].includes(x.type)) {
  return (relic?'R':'A')+x.phase;
}
function supportDelta(x,relic,lines) {
  const signatures=lines.filter(s=>/^스킬 (위력|피해) 지원/.test(s)).map(s=>{
    const effect=parseEffect(s);
    return effect?(effect.key==='potency'?'P':'D')+effect.value:'?';
  }).sort().join(',');
  return ({
    'A7:D0.22,D0.22,P0.22':.18,
    'A5:D0.04,P0.08,P0.27':.15,
    'A4:D0.04,P0.07,P0.17':.11,
    'A6:D0.21,P0.29':.16,
    'R5:D0.22,P0.59':.29
  })[supportKey(x,relic)+':'+signatures];
}
export function infusionScore(gear) {
  let skill=0;
  for(const x of gear) for(const line of x.infusionEffects??[]) {
    const effect=parseEffect(line);
    if(effect && line.includes('지원')) {
      skill+=supportScores[supportKey(x)]?.[effect.key]?.[effect.value]??effect.value;
      continue;
    }
    if(effect?.key==='skill') skill+=effect.value;
    if(effect?.key==='potency') skill+=potency.get(effect.value)??effect.value;
  }
  return +skill.toFixed(2);
}

// Keyed by slot family, current phase, effect type and pre-upgrade value.
const phaseSteps={
  '보구4':{before:.70,after:.93,potency:{2.17:2.40}},
  '보구5':{before:.93,after:1.16,potency:{2.4:2.62},skill:{.64:.70,.51:.56}},
  '장신구5':{before:.31,after:.39,potency:{.8:.87,.24:.26},skill:{.12:.14}},
  '장신구9':{before:.62,after:.70,potency:{1.10:1.17},skill:{.81:.86},main:{3102:3313}},
  '장신구6':{before:.39,after:.47,potency:{.87:.95},skill:{.64:.70},main:{2467:2679}}
};
export function infusionChange(x,relic) {
  const step=phaseSteps[(relic?'보구':'장신구')+x.phase];
  if(!step || !x.phaseEffects?.some(line=>read(line,/기본 공격력\s*\+([\d.]+)%/)===step.before) || x.infusionEffects?.length!==3) return null;
  const change={bonus:+(step.after-step.before).toFixed(2),skill:0};
  for(const line of x.infusionEffects) {
    const effect=parseEffect(line);
    if(!effect) {
      if(!/^(최대 마나|물리 방어력|마법 방어력)/.test(line)) return null;
      continue;
    }
    const {key,value}=effect;
    const next=step[key]?.[value];
    if(!next) return null;
    if(key==='potency') change.skill+=potency.get(next)-potency.get(value);
    else change[key]=(change[key]??0)+next-value;
  }
  change.skill=+change.skill.toFixed(2);
  return change;
}

// Observed support lines only. Equal displayed values on dealer items are not interchangeable.
const supportSteps={
  장신구:{
    3:[.16,.23,{.15:.17,.06:.07,.03:.04}],
    4:[.23,.31,{.24:.27,.17:.19,.07:.08,.04:.04}],
    5:[.31,.39,{.27:.29,.19:.21}],
    6:[.39,.47,{.29:.32,.21:.22}],
    7:[.47,.54,{.32:.34,.22:.24}],
    8:[.54,.62,{.34:.37,.24:.26}],
    9:[.62,.70,{.26:.28}],
    10:[.70,.78,{.28:.30}]
  },
  보구:{
    3:[.47,.70,{}],4:[.70,.93,{.53:.59}],
    5:[.93,1.16,{.59:.64}],6:[1.16,1.40,{}],
    7:[1.40,1.63,{}],8:[1.63,1.86,{.75:.81}],
    9:[1.86,2.09,{.81:.86}],10:[2.09,2.33,{1.17:1.25,.86:.92}]
  }
};
export function phaseProjection(x,relic) {
  const family=relic?'보구':'장신구';
  const lines=x.infusionEffects??[];
  const step=supportSteps[family][x.phase];
  if(!lines.some(s=>/^스킬 (위력|피해) 지원/.test(s))) return {change:infusionChange(x,relic)};
  if(!step || lines.length!==3) return {change:null};
  const [before,after,values]=step;
  if(!x.phaseEffects?.some(line=>read(line,/기본 공격력\s*\+([\d.]+)%/)===before)) return {change:null};
  const change={bonus:+(after-before).toFixed(2),skill:0};
  const notes=['기본 공격력 '+before+'% → '+after+'%'];
  let partial=false;
  for(const line of lines) {
    if(relic && x.phase===5 && line==='물리 방어력 +464') {
      notes.push(line+' → +507 (전투력 계산 제외)');
      continue;
    }
    if(/^(최대 마나|물리 방어력|마법 방어력)/.test(line)) continue;
    const effect=parseEffect(line);
    // Scope additional pairs to the observed slot family, phase and exact effect.
    if(!relic && x.phase===6 && line==='기본 공격력 +297') {
      change.fixed=(change.fixed??0)+323-297;
      notes.push(line+' → +323');
      continue;
    }
    const extra=x.phase===5 ? (relic ? {'스킬 피해 지원 +0.22%':.24} :
      {'스킬 위력 지원 +0.08%':.08,'스킬 피해 지원 +0.04%':.05}) : {};
    const next=extra[line]??(/^스킬 (위력|피해) 지원/.test(line)&&effect?values[effect.value]:undefined);
    if(next==null) {
      partial=true;
      notes.push(line+' (다음 수치 미확인 · 증가분 제외)');
    } else {
      change.skill+=next-effect.value;
      notes.push(line+' → '+next+'%');
    }
  }
  const observed=supportDelta(x,relic,lines);
  change.skill=observed??+change.skill.toFixed(2);
  notes.push(observed==null?'지원 옵션 표기 차이 추정':'로아랩 동일 조합 환산 증가량 +'+observed+'%p');
  return {change,partial,detail:notes.join(' · ')};
}

// 위상별 기본 공격력(%)과 저장한 효과의 증가율을 분리한다.
// 1위상 수치의 15%씩 증가. 최초 장착 툴팁 기준으로 누적해 매 단계 반올림 오차를 막는다.
const phaseBonus = {
  장신구:[null,0,.08,.16,.23,.31,.39,.47,.54,.62,.70,.78],
  보구:[null,0,.23,.47,.70,.93,1.16,1.40,1.63,1.86,2.09,2.33]
};

export function phaseSeries(x, relic, maximum = null) {
  const start = x.phase, bonus = phaseBonus[relic ? '보구' : '장신구'];
  if (!Number.isInteger(start) || start < 1 || start >= 11) return [];
  const lines = x.infusionEffects ?? [];
  const initial = start === 1 && !lines.length;
  if (!initial && lines.length !== 3) return [];
  if (start > 1 && !x.phaseEffects?.some(s => read(s,/기본 공격력\s*\+([\d.]+)%/) === bonus[start])) return [];

  const values = {skill:infusionScore([x])};
  let partial = initial;
  for (const line of lines) {
    if (/^(최대 마나|물리 방어력|마법 방어력)/.test(line)) continue;
    const effect = parseEffect(line);
    if (!effect || !(effect.value > 0)) {
      partial = true;
      continue;
    }
    const {key, value} = effect;
    if (key === 'main' || key === 'fixed') values[key] = (values[key] ?? 0) + value;
  }
  const first = phaseProjection(x, relic);
  const steps = [];
  let previous = {};
  for (let level = start; level < 11; level++) {
    const growth = 15 * (level + 1 - start) / (100 + 15 * (start - 1));
    const change = {bonus:+(bonus[level+1] - bonus[level]).toFixed(2)};
    const observed = level === start && first.change && !first.partial;
    for (const [key,value] of Object.entries(values)) {
      const estimate = maximum ? (maximum[key] - value) * (level+1-start) / (11-start) : value * growth;
      const total = observed ? first.change[key] ?? 0 : +estimate.toFixed(key === 'skill' ? 2 : 0);
      change[key] = +(total - (previous[key] ?? 0)).toFixed(2);
      previous[key] = total;
    }
    steps.push({change, partial, detail:initial ? '기본 공격력만 반영' :
      observed ? first.detail : '현재 옵션의 위상별 증가율 추정'});
  }
  return steps;
}

export function combine(list) {
  if(list.some(x=>!x)) return null;
  const change={};
  for(const entry of list) for(const [key,value] of Object.entries(entry)) {
    change[key]=key==='ratio'?(change[key]??1)*value:(change[key]??0)+value;
  }
  return change;
}

export function optionChanges(x,item,heavy,accessory=false,support=false) {
  const options=[];
  const box=itemParts(item).find(x=>plain(x?.Element_000).includes('[연마]'));
  const html=box?.Element_001?.split(/<br\s*\/?>/i)??[];
  for(const [idx,line] of (x.polishEffects??[]).entries()) {
    if(idx>4) return null;
    const special=idx===2||idx===4;
    const target=special?(heavy?45:15):(heavy ? .9 : .3);
    const key=special?(accessory?'mastery':'critical'):'weaponPct';
    const stat=accessory?(support?'성흔':'숙련도'):(support?'가호':'극대화');
    const change={[key]:target};
    const old=Number(plain(line).match(/\+([\d.]+)/)?.[1]);
    if(!Number.isFinite(old)) return null;
    const original=/^무기 공격력/.test(line)?'weaponPct':/^기본 공격력/.test(line)?'fixed':
      /^(극대화|가호)/.test(line)?'critical':/^(숙련도|성흔)/.test(line)?'mastery':/^힘/.test(line)?'main':null;
    if(original===key && old>=target) continue;
    if(original) change[original]=(change[original]??0)-old;
    const attempts=/fe9600/i.test(html[idx]??'')?20:39;
    options.push({number:idx+1,change,gold:attempts*(heavy?1000:300),attempts,
      target:(special?stat:'무기 공격력')+' +'+target+(special?'':'%')});
  }
  return options;
}
