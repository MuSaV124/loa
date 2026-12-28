import { gemName } from '../public/part2-rules.js';
// Eligible, fully cut stones only. The caller selects the best pre-patch stone.
export function transferredSlots(first, second) {
  if (![first,second].every(x => Number.isInteger(x) && x >= 0 && x <= 4)) return null;
  const key = [first,second].sort((a,b) => b-a).join('+');
  const [count, level] = ({
    '2+2':[1,3], '4+0':[1,3], '3+1':[1,5], '4+1':[2,7], '3+2':[2,7],
    '4+2':[3,7], '3+3':[4,7], '4+3':[5,7], '4+4':[5,7]
  })[key] ?? [0,0];
  return { count, level, extra:key === '4+4' };
}

export function gemTransfer(tier, level, choice = false) {
  if (![3,4].includes(tier) || !Number.isInteger(level) || level < 1 || level > 10) return null;
  if (tier === 4 && level === 8 && choice) return '귀속 광휘 8레벨 또는 거래 가능 광휘 7레벨';
  if (tier === 3 && level <= 2) return '교체 대상 아님';
  return gemName(tier === 3 ? level - 2 : level);
}
