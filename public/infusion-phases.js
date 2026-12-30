import {phaseRule} from './upgrade.js';

const keys=['skill','fixed','main'];
const rules=Array.from({length:12},(_,i)=>phaseRule(i));
const transitions=new Map();

// XP is counted in quarters of a fresh injection. The last unit may
// overshoot the cap. Reset, never transfer the surplus into the next phase.
// The option outcome is independent of phase XP and instant promotion.
export function phaseTransitions(level,x,k) {
  const start=rules[level];
  if (!start || !Number.isInteger(x) || x<0 || x>=start.units ||
      !Number.isInteger(k) || k<0 || k>3) throw new RangeError('위상 또는 변성 횟수 오류');
  const cacheKey=(level*1000+x)*4+k;
  if (transitions.has(cacheKey)) return transitions.get(cacheKey);
  let states=[{level,x,p:1}];
  const activity=[];
  for (let i=0;i<=k;i++) {
    const next=[];
    function add(level,x,p) {
      const same=next.find(a=>a.level===level && a.x===x);
      if (same) same.p+=p;
      else next.push({level,x,p});
    }
    for (const state of states) {
      const {level,x,p}=state, rule=rules[level];
      if (!rule) {add(11,0,p); continue;}
      const chance=i ? rule.rerollP : rule.p;
      const at=x+(i ? 1 : 4);
      if (i) activity.push({level,p});
      if (at>=rule.units) add(level+1,0,p);
      else {
        add(level+1,0,p*chance);
        add(level,at,p*(1-chance));
      }
    }
    states=next;
  }
  const result={states,activity};
  transitions.set(cacheKey,result);
  return result;
}

function newStage(level,stock) {
  const size=rules[level]?.units??1;
  return {pending:Array.from({length:stock+1},()=>new Float64Array(size)),
    saved:new Float64Array(size),conversions:0};
}

// Propagate the distribution of remaining inventory, not its mean. Once
// the first improvement is saved, only ordinary injections are needed.
// Charge each injection and its up to three rerolls to the row that started
// it, even if an instant promotion occurs during that batch.
export function phaseTrace(start,curve,count) {
  const stages=[], schedule=[];
  const change={skill:0,fixed:0,main:0};
  let attempts=0,used=0,hit=0,early=0;
  for (let level=start;level<=11;level++) schedule[level]=newStage(level,count);
  schedule[start].pending[count][0]=1;
  for (let level=start;level<11;level++) {
    const {pending,saved}=schedule[level];
    const {units}=rules[level];
    let injections=0,spent=0;
    for (let x=0;x<units;x++) {
      const paths=[];
      if (saved[x]) {
        injections+=saved[x];
        const ordinary=paths[0]=phaseTransitions(level,x,0);
        for (const end of ordinary.states) schedule[end.level].saved[end.x]+=saved[x]*end.p;
      }
      for (let left=0;left<=count;left++) {
        const mass=pending[left][x];
        if (!mass) continue;
        injections+=mass;
        const batch=curve[left].batch;
        for (let k=0;k<batch.length;k++) {
          const b=batch[k], win=mass*b.hit, miss=mass*b.miss;
          if (!(win+miss)) continue;
          const route=paths[k]??=phaseTransitions(level,x,k);
          spent+=k*(win+miss);
          hit+=win;
          if (win) for (const key of keys) change[key]+=mass*b[key];
          for (const a of route.activity) schedule[a.level].conversions+=a.p*(win+miss);
          for (const end of route.states) {
            const destination=schedule[end.level];
            destination.pending[left-k][end.x]+=end.p*miss;
            destination.saved[end.x]+=end.p*win;
          }
        }
      }
    }
    attempts+=injections;
    used+=spent;
    early+=schedule[level].conversions;
    const scaled={};
    for (const key of keys) scaled[key]=change[key]*(100+15*level)/250;
    stages.push({injections,spent,attempts,used,hit,change:scaled,conversions:schedule[level].conversions});
    schedule[level]=null;
  }
  let extra=0,tailUsed=0,miss=0;
  for (let left=0;left<=count;left++) {
    const mass=schedule[11].pending[left][0], q=curve[left];
    if (!mass) continue;
    extra+=mass*q.attempts;
    tailUsed+=mass*q.used;
    miss+=mass;
    for (const key of keys) change[key]+=mass*q.change[key];
  }
  return {stages,hit,miss,early,extra,tailUsed,used:used+tailUsed,attempts:attempts+extra,change};
}
