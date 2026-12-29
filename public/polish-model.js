import { ARMOR_SLOTS, WEAPON_SLOTS, INFUSION_SLOTS } from './part2-rules.js';

// KR 2026-12-23. Each row is [minimum, maximum without flash, permanent flash].
// Percentages are stored as integer hundredths of a percentage point.
const normal = ['무기 공격력','기본 공격력','힘 / 민첩 / 지능','최대 마나','최대 생명력','무력화 피해'];
const special = ['극대화','무기 공격력','기본 공격력','최대 마나','최대 생명력','무력화 피해'];
const chances = [.05,.08,.12,.25,.25,.25];
const heavy = [
  [[30,60,90],[600,1200,1800],[3900,7800,11700],[9,24,36],[500,1000,1500],[17,33,50]],
  [[15,30,45],[40,80,120],[600,1200,1800],[19,48,72],[1000,2000,3000],[33,67,100]],
];
const light = [
  [[10,20,30],[200,400,600],[1300,2600,3900],[3,8,12],[160,330,500],[5,11,17]],
  [[5,10,15],[13,26,40],[200,400,600],[6,16,24],[330,660,1000],[11,22,33]],
];
const percent = name => name==='무기 공격력' || name==='무력화 피해';

// Until the first flash, each draw either succeeds, locks a different
// type at maximum (remaining mean 1/q), or returns to the original state.
function expectedDraws(q, ordinaryFraction) {
  const flash = .05;
  return (1 + flash*(1-q)/q) / (flash + (1-flash)*q*ordinaryFraction);
}

export function polishLine(type, position, text, mode, support=false) {
  const accessory = INFUSION_SLOTS.includes(type);
  if (!accessory && !ARMOR_SLOTS.includes(type) && !WEAPON_SLOTS.includes(type)) return null;
  if (!Number.isInteger(position) || position<1 || position>5 ||
      !['recreate','same','recommended'].includes(mode) || typeof text!=='string') return null;
  const expensive = WEAPON_SLOTS.includes(type) || ['성물','인장'].includes(type);
  const specialLine = position===3 || position===5;
  const names = specialLine ? special : normal;
  const values = (expensive ? heavy : light)[Number(specialLine)];
  const match = text.replace(/[\s,]/g,'').match(/^(.+?)\+(\d+(?:\.\d{1,2})?)(%?)$/);
  if (!match) return null;
  const alternatives = accessory ? ['숙련도','성흔'] : ['극대화','가호'];
  const i = specialLine && alternatives.includes(match[1]) ? 0 :
    names.findIndex(name=>name.replaceAll(' ','')===match[1] && name!=='극대화');
  if (i<0 || percent(names[i])!==Boolean(match[3])) return null;
  const [low,high,max] = values[i];
  const value = Number(match[2]) * (match[3] ? 100 : 1);
  const units = Math.round(value);
  if (Math.abs(value-units)>1e-7) return null;
  const flash = units===max;
  const steps = Array.from({length:6},(_,k)=>low+Math.floor((high-low)*k/5));
  if (!flash && !steps.includes(units)) return null;
  const target = mode==='recommended' ? 0 : i;
  const label = specialLine && target===0
    ? (mode==='same' ? match[1] : alternatives[Number(support)]) : names[target];
  const ceiling = values[target][2];
  const goal = label+' +'+(percent(label) ? (ceiling/100).toFixed(2)+'%' : ceiling);
  const q = chances[target];
  let attempts;
  if (mode==='recreate') {
    const fraction = steps.filter(x=>x>=units).length/steps.length;
    // Opening the line grants the first draw without paying for conversion.
    attempts = expectedDraws(q,fraction)-1;
  } else if (flash) {
    attempts = target===i ? 0 : 1/q;
  } else {
    attempts = expectedDraws(q,0);
  }
  return {position, text, flash, goal:mode==='recreate' ? text : goal,
    attempts, gold:attempts*(expensive?1000:300)};
}

export function polishEstimate(item, mode, support=false) {
  if (!item) return {reason:'장비 미확인'};
  if (item.grade!=='고대') return {reason:item.grade==='유물' ? '연마 효과 없음' : '계산 대상 외'};
  const n = item.polishLevel;
  if (n===0 || (n==null && item.itemLevel===1800 && !item.polishEffects?.length))
    return {reason:'개방된 옵션 없음'};
  if (!Number.isInteger(n) || n<1 || n>5 || item.polishEffects?.length!==n)
    return {reason:'연마 정보 미확인'};
  const rows = item.polishEffects.map((text,i)=>polishLine(item.type,i+1,text,mode,support));
  if (rows.some(row=>!row)) return {reason:'옵션 수치 미확인'};
  return {rows, attempts:rows.reduce((sum,r)=>sum+r.attempts,0), gold:rows.reduce((sum,r)=>sum+r.gold,0)};
}
