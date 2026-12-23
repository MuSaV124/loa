import { attackHitModifiers, DIRECTION } from './combat-attacks.js';
import { expectedCriticalDamage } from './damage-math.js';

export const VERSION = '7.2.0';
export const RULESET = 'KR_2026_12_23';
export const WEAPON_SLOTS = ['무기', '완갑'];
export const ARMOR_SLOTS = ['투구', '견갑', '상의', '장갑', '하의', '허리띠'];
export const INFUSION_SLOTS = ['성물', '인장', '목걸이', '귀걸이', '귀걸이', '반지', '반지', '팔찌'];
export const SLOTS = [...WEAPON_SLOTS, ...ARMOR_SLOTS, ...INFUSION_SLOTS];
export const MATERIALS = ['생명의 파괴석', '생명의 수호석', '루멘테르 융화 재료', '위대한 불씨', '위대한 바늘',
  '보구 마력핵', '장신구 마력핵', '보구 마력 제어기', '장신구 마력 제어기', '각인 비법서'];
export const ENGRAVINGS = { 아드레날린: { seconds: 20 }, '마나의 흐름': { seconds: 20, stacks: 5 } };
export const fastCasting = type => ['홀딩', '캐스팅', '드로우'].includes(type);
export const slotCount = ilvl => Number.isFinite(ilvl) && ilvl > 0
  ? 1 + [500, 900, 1340, 1520].filter(level => ilvl >= level).length : null;

const MANA = [[3267,141],[3305,143],[3343,144],[3381,146],[3419,148],[3457,149],[3483,150],[3509,151],
  [3535,153],[3561,154],[3587,155],[3609,156],[3631,157],[3653,158],[3675,159],[3697,160]];
export function baseMana(level, job) {
  if (!Number.isInteger(level) || level < 55 || level > 70 || !job ||
    ['인파이터','기공사','브레이커','스카우터'].includes(job)) return null;
  const [max, recovery] = MANA[level - 55];
  const factor = ['바드','서머너','아르카나','소서리스','마법사'].includes(job) ? 11 : 10;
  return { max: max * factor / 10, recovery: recovery * factor / 10 };
}

export function proficiency(stat) {
  if (!Number.isFinite(stat) || stat < 0) return null;
  return { damage: stat * 2.86 / 100, allyBuff: stat * 2.51 / 100 };
}

// Compare only the isolated sources selected by the user. No legacy evolution or card terms.
export function hitComparison({ current, target, crit, critDamage, direction, rate, resistance, weakness }) {
  const a = proficiency(current), b = proficiency(target);
  if (!a || !b || ![crit,critDamage,rate].every(Number.isFinite) || crit < 0 || critDamage < 100 ||
      rate < 0 || rate > 100 || !['HEAD','BACK','NON_DIRECTIONAL'].includes(direction)) return null;
  const positional = direction !== DIRECTION.NON_DIRECTIONAL;
  const hit = attackHitModifiers({ direction }, true);
  const bonus = hit.enemyDamageSources[0]?.value || 0;
  const chance = positional ? rate / 100 : 0;
  const normal = weakness ? 1.05 : 1;
  const landed = (1 + bonus / 100) * (normal + (weakness && positional ? 0.02 : 0));
  const position = chance * landed + (1 - chance) * normal;
  const critical = expectedCriticalDamage({ critRate: crit + (resistance ? 9 : 0), critDamage }).multiplier;
  const base = expectedCriticalDamage({ critRate: crit, critDamage }).multiplier;
  return { ...b, position, critical, damageChange: 100 * ((100 + b.damage) / (100 + a.damage) * position * critical / base - 1),
    buffChange: 100 * ((100 + b.allyBuff) / (100 + a.allyBuff) - 1) };
}

// Signed damage taken. Positive values increase damage, negative values reduce it.
export function incomingElement(individual, universal) {
  if (![individual,universal].every(Number.isFinite)) return null;
  if (individual > 0 && universal > 0) return Math.max(individual, universal);
  if (individual < 0 && universal < 0) return Math.min(individual, universal);
  return individual + universal;
}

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

export function classSkillChange(job, name) {
  if (job === '호크아이' && ['DM-42','크레모아 지뢰'].includes(name)) return '삭제';
  if (job === '버서커' && ['블러디 러쉬','블러디 러쉬 강화','다크 러쉬'].includes(name)) return '블러디 러쉬 보석';
  if (job === '호크아이' && name === '그림자 화살') return '충전 5초';
  if (job === '환수사' && name === '한방 곰') return '충전 45초';
  return '';
}

export function gemName(level) {
  if (!Number.isInteger(level) || level < 1 || level > 12) return null;
  return level + '레벨 ' + (level > 10 ? '성휘' : '광휘') + '의 보석';
}
export function gemFusion(level, bound = false) {
  if (bound || ![10,11].includes(level)) return null;
  return { count: level === 10 ? 3 : 2, result: gemName(level + 1) };
}

// A fixed rate until the next guaranteed attempt. Enter the observed progress
// per failure, since the notice does not specify the conversion coefficient.
export function slotHoning({ level, chance, artisan, gain, gold }) {
  if (![level,chance,artisan,gain,gold].every(Number.isFinite) || !Number.isInteger(level) ||
    level < 0 || level >= 25 || chance <= 0 || chance > 100 || artisan < 0 || artisan > 100 ||
    gain < 0 || gain > 100 || (!gain && artisan < 100 && chance < 100) || gold < 0) return null;
  const pity = chance === 100 || artisan === 100 ? 1 : 1 + Math.ceil((100 - artisan) / gain - 1e-10);
  if (!Number.isSafeInteger(pity) || !Number.isFinite(pity * gold)) return null;
  const p = chance / 100;
  const attempts = pity === 1 ? 1 : -Math.expm1(pity * Math.log1p(-p)) / p;
  return { attempts, pity, expectedGold: attempts * gold, maxGold: pity * gold };
}

// Standalone reference model. Current tooltips already contain the patch, so
// pre-patch deltas are deliberately excluded from the multiplier.
export function skillOpportunity(seconds, reduction, type, name) {
  if (![seconds,reduction].every(Number.isFinite) || seconds <= 0 || reduction < 0 || reduction >= 100 ||
      ![0,1].includes(type) || ['기상기','이동기'].includes(name)) return null;
  const interval = seconds * (1 - reduction / 100);
  const count = Math.ceil(300 / interval - 1e-10);
  return Number.isSafeInteger(count) && count > 0 ? count : null;
}

export function gridPatch(name, point, grade) {
  if (name !== '현란한 공격' || !Number.isInteger(point) || point < 17) return null;
  if (grade === '유물') return { damage:1.2, critical:0.55 };
  if (grade === '고대') return { damage:1.7, critical:1.10 };
  return null;
}

export function manaBudget(rows, max, recovery) {
  if (!Number.isFinite(max) || max <= 0 || !Number.isFinite(recovery) || recovery < 0) return null;
  let cost = 0;
  for (const { count, mana } of rows) {
    if (!Number.isSafeInteger(count) || count < 0 || (count && (!Number.isFinite(mana) || mana < 0))) return null;
    if (count) cost += count * mana;
  }
  const supply = max + 300 * recovery;
  if (!Number.isFinite(supply) || !Number.isFinite(cost)) return null;
  return { cost, supply, deficit: Math.max(0, cost - supply) };
}
