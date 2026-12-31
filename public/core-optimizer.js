import { coreIndex, observations } from './core-observations.js';
import { rankStats } from './stat-optimizer.js';
import { dealerCycles } from './dealer-cycles.js';
import { selectedGrid } from './stat-grid.js';

const key = text => String(text ?? '').replace(/\s+/g, '');
const aliases = {
  '수라의 길': {322:'그수수',112:'파파수',333:'그종징'},
  '권왕파천무': {331:'충충권',333:'충충포'},
  '환류': {122:'편교무',111:'편직화'},
  '그믐의 경계': {313:'살크센'},
};
const entry = model => {
  const catalog = coreIndex[model.style?.trim()];
  return catalog?.job === model.job ? catalog : null;
};

export function coreChoices(model, slots) {
  const catalog = entry(model);
  const names = Array.from('해달별', slot => {
    const rows = (Array.isArray(slots) ? slots : []).filter(s =>
      key(s?.Name).startsWith('질서의'+slot+'코어:'));
    return rows.length === 1 ? rows[0].Name.split(':').slice(1).join(':').trim() : '';
  });
  const digits = names.map((name,i) => catalog && name ?
    catalog.names.slice(i*3,i*3+3).findIndex(n => key(n) === key(name))+1 : 0);
  const code = digits.includes(0) ? '' : digits.join('');
  const label = names.filter(Boolean).join(' · ') || '코어 정보 없음';
  const alts = (catalog?.codes ?? []).filter(c=>c!==code).map(c=>({
    code:c, label:Array.from(c,(d,i)=>catalog.names[i*3+Number(d)-1]).join(' · ')
  }));
  return [{code,label,equipped:true}, ...alts].map(choice=>({
    ...choice, alias:aliases[model.style?.trim()]?.[choice.code],
  }));
}

function median(values) {
  values.sort((a,b)=>a-b);
  return (values[Math.floor((values.length-1)/2)]+values[Math.floor(values.length/2)])/2;
}

// A player may enter the entire skill family or its individual attacks.
// Offer the class target first, even when an identity has no cooldown row.
export function shareOptions(model, code) {
  const {skills,timing,identity=[],scope,identityNames=[]}=model.dealer;
  const observed=entry(model) && observations.find(x=>x[0]===model.style && x[1]===code);
  const active=timing?.rows??[];
  const names=new Map();
  const add=name=>{if(name && !names.has(key(name))) names.set(key(name),name);};
  const available=[...skills,...active].map(s=>s.name).concat(identity);
  const pick=name=>available.find(x=>key(x)===key(name));
  const target=dealerCycles[model.style]?.target;
  add(pick(target)??identityNames.find(x=>x===target));
  if (observed) for(const name of [observed[2]].flat()) add(pick(name));
  if (scope?.separate && !scope.name.startsWith('보석 장착')) add(scope.name);
  for(const s of active) if(s.damageGem) add(s.name);
  for(const s of skills) if(!s.name.includes('보석 장착 아이덴티티')) add(s.name);
  for(const name of identity) {
    if(model.style==='권왕파천무' && name==='권왕십이식') continue;
    if(model.style==='중력 수련' && name==='중력 가중 스킬') continue;
    add(name);
  }
  for(const s of active) add(s.name);
  return [...names.values()];
}

function applyCategory(skills,i,active) {
  const group=active?.category && skills.find(s=>s.category===active.category);
  if (!group || skills[i].category) return;
  const skill=skills[i];
  skills[i]={...skill,crit:(skill.crit||0)+(group.crit||0),damage:(skill.damage||0)+(group.damage||0),
    perCrit:skill.perCrit??group.perCrit,cap:skill.cap??group.cap,specDamage:skill.specDamage??group.specDamage,
    onCrit:skill.onCrit??group.onCrit,critDamageRate:skill.critDamageRate??group.critDamageRate};
}

// Manual rows replace the whole preset. A blank editor restores it, not a zero.
export function coreRanking(model, code, manual=[]) {
  const grid=selectedGrid(model.dealer.grid,entry(model),code);
  model={...model,dealer:{...model.dealer,grid}};
  const preset = entry(model) && observations.find(([style,id])=>style===model.style.trim() && id===code);
  const common = {role:'dealer',minimum:[0,0,0,0],step:[100,100,100,100]};
  const fallback = status => ({result:rankStats(model,common),status,applied:[]});
  const invalid=reason=>({result:{reason,rows:[]},status:'입력 확인',applied:[]});
  if(!Array.isArray(manual)) return invalid('딜 지분 입력을 확인해 주세요.');
  const custom=manual.length>0;
  if (!preset && !custom) return fallback('지분 미확인');
  const [,,targets,samples,sourceLabel='표본 지분'] = preset||[];
  const names = custom?manual.map(x=>x?.name):[targets].flat();
  if(custom) {
    const options=shareOptions(model,code);
    if(names.some(x=>!options.includes(x))) return invalid('현재 세팅의 주력기를 선택해 주세요.');
    if(new Set(names.map(key)).size!==names.length) return invalid('같은 주력기는 한 번만 입력해 주세요.');
    if(manual.some(x=>!Number.isFinite(x.value)||x.value<0||x.value>100))
      return invalid('딜 지분은 0~100%로 입력해 주세요.');
    if(manual.reduce((sum,x)=>sum+x.value,0)>100+1e-8) return invalid('딜 지분 합계가 100%를 넘었습니다.');
  }
  const rule=dealerCycles[model.style];
  const skills = [...model.dealer.skills];
  const shares = skills.map(()=>0);
  const applied = [];
  for (const [column,name] of names.entries()) {
    let i = skills.findIndex(s=>key(s.name)===key(name));
    const active = model.dealer.timing?.rows.find(s=>key(s.name)===key(name));
    if (i<0) {
      if (!active && !(custom && model.dealer.identityNames?.includes(name))) continue;
      i = skills.push({name:active?.name??name,separate:!active||active.type===102})-1;
    }
    if(custom && skills[i].memberOf && names.includes(skills[i].memberOf))
      return invalid('스킬 묶음과 해당 개별 스킬은 하나만 선택해 주세요.');
    const tag=active??model.dealer.tags?.get(name);
    if(custom && tag?.category && skills.some(s=>s.category===tag.category && names.includes(s.name) && s.name!==name))
      return invalid('스킬 묶음과 해당 개별 스킬은 하나만 선택해 주세요.');
    applyCategory(skills,i,tag);
    if(rule?.target===name) skills[i]={...skills[i],separate:true};
    if(custom && rule?.category && rule.category.test(active?.category) && names.includes(rule.target) && name!==rule.target)
      return invalid('스킬 묶음과 해당 개별 스킬은 하나만 선택해 주세요.');
    const value = custom?manual[column].value:median(samples.map(s=>s[column+2]));
    if (!Number.isFinite(value) || value<0 || shares[i]) return fallback('지분 미확인');
    shares[i]=value;
    applied.push({name,value,separate:!!skills[i].separate});
  }
  if (!applied.length) return fallback('스킬 불일치');
  if (shares.reduce((s,v)=>s+v,0)>100+1e-8) return fallback('지분 미확인');
  const dealer = {...model.dealer,skills};
  // ATB-34 alternates two different gauge sources. The basic bow-only cycle
  // cannot be used for this core or carried over to another selection.
  if (model.style==='죽음의 습격' && code && dealer.timing) {
    const equipped=dealer.timing.rule;
    if(code.startsWith('3')!==!!equipped.equippedConversion)
      dealer.timing={...dealer.timing,rule:{...equipped,conversion:code.startsWith('3')}};
  }
  const result = rankStats({...model,dealer},{...common,shares});
  return {result,applied,status:custom?'직접 입력':applied.length===names.length?sourceLabel:'일부 지분'};
}
