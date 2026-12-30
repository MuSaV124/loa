import {types, infusionGrades, grades, rollTable} from './infusion-rolls.js';
import {project} from './upgrade.js';

// Retain the grade even on mana/defence. A type reroll keeps that grade.
const odds = [[...types, .60], infusionGrades];
const names = ['스킬 위력','스킬 피해','기본 공격력','힘/민첩/지능','마나·방어'];
const type = a => Math.floor(a / 5);
const grade = a => a % 5;
const lineP = a => odds[0][type(a)] * odds[1][grade(a)];
let graph;
function rollGraph() {
  if (graph) return graph;
  const states = [], index = new Map();
  for (let a=0; a<25; a++) for (let b=a; b<25; b++) for (let c=b; c<25; c++) {
    const lines = [a,b,c];
    index.set(lines.join(),states.length);
    const permutations = a===c ? 1 : a===b || b===c ? 3 : 6;
    states.push({lines,p:permutations*lineP(a)*lineP(b)*lineP(c)});
  }
  for (const s of states) {
    s.moves = s.lines.flatMap((line,i)=>odds.map((weights,axis)=>weights.map((_,v)=>{
      const copy = s.lines.slice();
      copy[i] = axis===0 ? 5*v+grade(line) : 5*type(line)+v;
      return index.get(copy.sort((a,b)=>a-b).join());
    })));
  }
  graph = states;
  return states;
}

function example(s, move, support) {
  const format = a => names[type(a)]+(support && type(a)<2?' 지원':'')+' '+grades[grade(a)];
  const i = Math.floor(move/2);
  const keep = s.lines.filter((_,j)=>i!==j).map(format);
  return keep.join(' + ')+' 유지 → '+format(s.lines[i])+'의 '+(move%2?'등급':'종류')+' 변성';
}

function outcomes(base,slot,total) {
  const table = rollTable(slot.relic,slot.support);
  const before = project(base,[total]);
  return rollGraph().map(s=>{
    const d = {skill:-slot.saved.skill,fixed:-slot.saved.fixed,main:-slot.saved.main};
    for (const line of s.lines) {
      const t = type(line);
      if (t<4) d[['skill','skill','fixed','main'][t]] += table[t][grade(line)];
    }
    d.skill = +d.skill.toFixed(2);
    return project(base,[total,d])?.after > before.after ? d : null;
  });
}

// Columns are expected future fresh rolls, controllers consumed and the
// three expected stat changes at first success. Each move spends one item.
const width = 5;
const fresh = () => new Float64Array(graph.length*width);
function setRow(rows, i, q) {
  rows[i] = q.attempts;
  rows[i+1] = q.used;
  rows[i+2] = q.change.skill;
  rows[i+3] = q.change.fixed;
  rows[i+4] = q.change.main;
}
function choose(previous, state, rows, i) {
  let best = Infinity, move = 0;
  for (let m=0; m<6; m++) {
    const ids = state.moves[m], weights = odds[m%2];
    let value = 0;
    for (let k=0; k<5; k++) value += weights[k]*previous[ids[k]*width];
    if (value < best) { best=value; move=m; }
  }
  rows[i] = best;
  const ids = state.moves[move], weights = odds[move%2];
  for (let col=1; col<width; col++) {
    let value = col===1 ? 1 : 0;
    for (let k=0; k<5; k++) value += weights[k]*previous[ids[k]*width+col];
    rows[i+col] = value;
  }
  return move;
}

// If a roll is discarded, restart with the same stock. Solve
// V = 1 + sum p(s) min(V, reroll(s)) by removing dominated actions.
function restart(rows, wins, moves, support, upper) {
  let attempts=upper, mass;
  for (;;) {
    let cost=1;
    mass=0;
    for (let i=0;i<graph.length;i++) {
      const v=rows[i*width];
      if (v>=attempts) continue;
      mass+=graph[i].p;
      cost+=graph[i].p*v;
    }
    const next=cost/mass;
    if (next>=attempts-1e-10) break;
    attempts=next;
  }
  const avg = [0,0,0,0,0];
  let pick=-1, weight=0;
  for (let i=0;i<graph.length;i++) {
    const at=i*width, s=graph[i];
    if (rows[at]>=attempts) continue;
    for (let k=1;k<width;k++) avg[k]+=s.p*rows[at+k]/mass;
    const benefit=s.p*(attempts-rows[at]);
    if (!wins[i] && benefit>weight) {pick=i; weight=benefit;}
  }
  return {attempts, used:avg[1], change:{skill:avg[2],fixed:avg[3],main:avg[4]},
    example:pick<0?'':example(graph[pick],moves[pick],support)};
}

// Replay the optimal option choices for ONE fresh injection. Do not
// multiply the average controller count by an average amount of XP:
// spending k and saving an upgrade are strongly correlated.
function batchOutcomes(wins,policies) {
  let prob=Float64Array.from(graph,s=>s.p);
  const batch=[];
  for (let k=0;k<=policies.length;k++) {
    const action=policies[k], next=new Float64Array(graph.length);
    const result={hit:0,miss:0,skill:0,fixed:0,main:0};
    for (let i=0;i<graph.length;i++) {
      const p=prob[i];
      if (!p) continue;
      if (wins[i]) {
        result.hit+=p;
        for (const key of ['skill','fixed','main']) result[key]+=p*wins[i][key];
      } else if (!action || action[i]<0) result.miss+=p;
      else {
        const m=action[i], ids=graph[i].moves[m], weights=odds[m%2];
        for (let j=0;j<5;j++) next[ids[j]]+=p*weights[j];
      }
    }
    batch.push(result);
    prob=next;
  }
  // Correct rounding on the largest probability so rare successes
  // still agree with the direct three-line distribution.
  const mass=batch.reduce((s,r)=>s+r.hit+r.miss,0);
  const first=batch[0];
  first[first.hit>first.miss?'hit':'miss']+=1-mass;
  return batch;
}

export function controllerCurve(base,slot,total,quote,stock) {
  const curve=[{...quote,used:0}];
  if (!slot.saved || !quote.probability) return curve;
  const growing=slot.phase<11;
  if (growing) {
    const {probability:p,change}=quote;
    curve[0].batch=[{hit:p,miss:1-p,skill:p*change.skill,fixed:p*change.fixed,main:p*change.main}];
  }
  if (!Number.isSafeInteger(stock) || stock<=0) return curve;
  const wins=outcomes(base,slot,total);
  let second, third, lastSingle;
  const moves=new Uint8Array(graph.length);
  const initial=fresh();
  for (let i=0;i<wins.length;i++) {
    setRow(initial,i*width,wins[i]?{attempts:0,used:0,change:wins[i]}:curve[0]);
  }
  let prev=[initial,initial,initial];
  const buffers=[fresh(),fresh(),fresh(),fresh()];
  for (let n=1;n<=stock;n++) {
    // Work backwards so the lower layers still describe n-1 controllers.
    const out=buffers[3];
    for (let i=0;i<graph.length;i++) {
      if (wins[i]) setRow(out,i*width,{attempts:0,used:0,change:wins[i]});
      else moves[i]=choose(prev[2],graph[i],out,i*width);
    }
    const q=restart(out,wins,moves,slot.support,curve[n-1].attempts);
    if (curve[n-1].attempts-q.attempts < 1e-8) break;
    if (growing) {
      const first=Int8Array.from(moves,(m,i)=>out[i*width]<q.attempts ? m : -1);
      q.batch=batchOutcomes(wins,[first,second,third].filter(Boolean));
      third=lastSingle;
    }
    curve.push(q);
    if (n===stock) break;
    for (let r=2;r>=0;r--) {
      const layer=buffers[r];
      const policy=growing && r ? new Int8Array(graph.length).fill(-1) : null;
      for (let i=0;i<graph.length;i++) {
        const at=i*width;
        if (wins[i]) setRow(layer,at,{attempts:0,used:0,change:wins[i]});
        else {
          if (r) {
            const move=choose(prev[r-1],graph[i],layer,at);
            if (policy && layer[at]<q.attempts) policy[i]=move;
          }
          if (!r || layer[at]>=q.attempts) setRow(layer,at,q);
        }
      }
      if (r===2) second=policy;
      if (r===1) lastSingle=policy;
    }
    prev=buffers;
  }
  return curve;
}
