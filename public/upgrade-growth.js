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
const potency=new Map([[.24,.32],[.26,.35],[.8,1.08],[.87,1.18],[.95,1.28],[2.17,2.93],[2.4,3.24],[2.62,3.54]]);
const parseEffect=line=>{
  const match=plain(line).match(/^(스킬 위력|스킬 피해|힘\s*\/\s*민첩\s*\/\s*지능|기본 공격력)(?: 지원)?\s*\+([\d.]+)/);
  if(!match) return null;
  const value=Number(match[2]);
  const key=match[1]==='스킬 위력'?'potency':match[1]==='스킬 피해'?'skill':match[1]==='기본 공격력'?'fixed':'main';
  return {key,value};
};
export function infusionScore(gear) {
  let skill=0;
  for(const x of gear) for(const line of x.infusionEffects??[]) {
    const effect=parseEffect(line);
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

export function combine(list) {
  if(list.some(x=>!x)) return null;
  const change={};
  for(const entry of list) for(const [key,value] of Object.entries(entry)) {
    change[key]=key==='ratio'?(change[key]??1)*value:(change[key]??0)+value;
  }
  return change;
}

export function optionChanges(x,item,heavy) {
  const options=[];
  const box=itemParts(item).find(x=>plain(x?.Element_000).includes('[연마]'));
  const html=box?.Element_001?.split(/<br\s*\/?>/i)??[];
  for(const [idx,line] of (x.polishEffects??[]).entries()) {
    if(idx>2 || (idx===2 && !heavy)) break; // Leave unverified later slots unchanged.
    const special=idx===2;
    const target=special?45:(heavy ? .9 : .3);
    const key=special?'critical':'weaponPct';
    const change={[key]:target};
    const old=Number(plain(line).match(/\+([\d.]+)/)?.[1]);
    if(!Number.isFinite(old)) return null;
    const original=/^무기 공격력/.test(line)?'weaponPct':/^기본 공격력/.test(line)?'fixed':
      /^(극대화|가호)/.test(line)?'critical':/^(숙련도|성흔)/.test(line)?'mastery':/^힘/.test(line)?'main':null;
    if(original===key && old>=target) continue;
    if(original) change[original]=(change[original]??0)-old;
    const attempts=/fe9600/i.test(html[idx]??'')?20:39;
    options.push({number:idx+1,change,gold:attempts*(heavy?1000:300),attempts,
      target:(special?'극대화':'무기 공격력')+' +'+target+(special?'':'%')});
  }
  return options;
}
