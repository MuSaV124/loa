import { coreIndex, observations } from './core-observations.js';
import { rankStats } from './stat-optimizer.js';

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

// A preset changes only the observed weights. Keep this character's passives,
// selected tripods, gems and timing, and never mutate the equipped profile.
export function coreRanking(model, code) {
  const preset = entry(model) && observations.find(([style,id])=>style===model.style.trim() && id===code);
  const common = {role:'dealer',minimum:[0,0,0,0],step:[100,100,100,100]};
  const fallback = status => ({result:rankStats(model,common),status,applied:[]});
  if (!preset) return fallback('지분 미확인');
  const [,,targets,samples,sourceLabel='표본 지분'] = preset;
  const names = [targets].flat();
  const skills = [...model.dealer.skills];
  const shares = skills.map(()=>0);
  const applied = [];
  for (const [column,name] of names.entries()) {
    let i = skills.findIndex(s=>key(s.name)===key(name));
    const active = model.dealer.timing?.rows.find(s=>key(s.name)===key(name));
    if (i<0) {
      if (!active) continue;
      i = skills.push({name:active.name,separate:active.type===102})-1;
    }
    // Only explicitly typed passives can follow an individual skill. Conditional
    // states such as 방어 태세 or 폭주 cannot be inferred from its category.
    const group = active?.category && model.dealer.skills.find(s=>s.category===active.category);
    if (group && !skills[i].category) {
      const skill=skills[i];
      skills[i]={...skill,crit:(skill.crit||0)+(group.crit||0),damage:(skill.damage||0)+(group.damage||0)};
    }
    const value = median(samples.map(s=>s[column+2]));
    if (!Number.isFinite(value) || value<=0 || shares[i]) return fallback('지분 미확인');
    shares[i]=value;
    applied.push({name,value});
  }
  if (!applied.length) return fallback('스킬 불일치');
  if (shares.reduce((s,v)=>s+v,0)>100) return fallback('지분 미확인');
  const dealer = {...model.dealer,skills};
  const result = rankStats({...model,dealer},{...common,shares});
  return {result,applied,status:applied.length===names.length?sourceLabel:'일부 지분'};
}
