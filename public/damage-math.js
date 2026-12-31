import { calculateBluntSpike } from './evolution-math.js';
import { ATTACK_SOURCE } from './combat-attacks.js';

export const BASE_CRIT_DAMAGE = 200;
export const CRIT_RATE_PER_STAT = 0.03579; // 기존 Lv.70 환산값. 공식 반올림 정밀도는 미검증.
export const NOVEMBER_2026_PATCH_URL = 'https://lostark.game.onstove.com/News/Notice/Views/13598';

function finite(value, fallback = 0) {
  const number = Number(value ?? fallback);
  return Number.isFinite(number) ? number : fallback;
}

export function percentFactor(percent) {
  return Math.max(0, 1 + finite(percent) / 100);
}

export function multiplyPercentSources(sources = []) {
  return sources.reduce((product, source) => product * percentFactor(source?.value ?? source), 1);
}

// Lv.70 Part 2 armory, 2026-12-31. A two-decimal truncated tooltip at
// stat S constrains a linear coefficient to [value/S, (value+.01)/S).
// These are the tightest lower / upper observations, not official constants.
const level70Rates={
  damage:(30.78/1075+(47.95+0.01)/1675)/2,
  allyBuff:(11.90/475+(6.98+0.01)/279)/2
};
export function proficiencyRates(level,stat,damage,allyBuff) {
  if(Number(level)!==70 || !(stat>0)) return null;
  const matches=(value,rate)=>Number.isFinite(value) && Math.floor(stat*rate*100)===Math.round(value*100);
  return matches(damage,level70Rates.damage) && matches(allyBuff,level70Rates.allyBuff)
    ? {...level70Rates} : null;
}

// Percent units (35 = 35%). Crit damage is additive inside the critical
// hit. Crit-only multipliers never affect misses. Rate conversion is a
// separate damage factor, including on attacks with a forced critical hit.
export function statAttackDamage({chance,critical,skill={},passive={},specRatio=1,
  grid={},weakness=0,amplification=0}) {
  const rate=Math.max(0,chance+(skill.crit||0)+(grid.crit||0));
  const critDamage=critical+(skill.damage||0)+(grid.damage||0)+rate*(skill.critDamageRate||0)
    +(skill.specDamage||0)*specRatio;
  const critHitMultiplier=multiplyPercentSources([passive.onCrit,skill.onCrit,...(grid.onCrit??[]),weakness]);
  const params={critRate:rate,critDamage,critHitMultiplier};
  const conversion=Math.min(skill.cap??passive.cap??Infinity,(skill.perCrit??passive.perCrit??0)*rate);
  const hit=expectedCriticalDamage({...params,forcedCrit:!!skill.forced}).multiplier;
  const base=percentFactor(amplification);
  if(skill.equalSecondHit) {
    const second=expectedCriticalDamage({...params,forcedCrit:true}).multiplier;
    return base*(hit+second*percentFactor(conversion))/2;
  }
  return base*hit*percentFactor(conversion);
}

// A tier adds the critical increment only. One attack can trigger on-crit effects at most once.
export function expectedCriticalDamage({
  critRate, critDamage = BASE_CRIT_DAMAGE, critHitMultiplier = 1,
  multiCrit = true, canCrit = true, forcedCrit = false, critRateToDamage = 0
} = {}) {
  const rawRate = Math.max(0, finite(critRate));
  const rate = !canCrit ? 0 : forcedCrit ? 100 : multiCrit ? rawRate : Math.min(rawRate, 100);
  const guaranteedTiers = Math.floor(rate / 100);
  const nextTierChance = rate / 100 - guaranteedTiers;
  const critHitChance = Math.min(rate / 100, 1);
  const critFactor = Math.max(0, finite(critDamage, BASE_CRIT_DAMAGE) / 100);
  const extraTiers = Math.max(0, rate / 100 - 1);
  const convertedDamage = forcedCrit && canCrit ? rawRate * finite(critRateToDamage) : 0;
  const onCrit = Math.max(0, finite(critHitMultiplier, 1));
  const firstTier = (1 - critHitChance) + critHitChance * critFactor * onCrit;
  const extraDamage = extraTiers * (critFactor - 1);
  const conversionFactor = percentFactor(convertedDamage);
  const multiplier = Math.max(0, firstTier + extraDamage) * conversionFactor;
  // The patch specifies one trigger. The scope of that trigger remains unverified.
  const alternateMultiplier = Math.max(0, firstTier + extraDamage * onCrit) * conversionFactor;
  return {
    guaranteedTiers, nextTierChance, critHitChance, convertedDamage,
    multiCritChance: Math.max(0, Math.min(1, rate / 100 - 1)),
    multiplier, alternateMultiplier,
    multiCritBonus: multiplier - Math.max(0, firstTier) * conversionFactor
  };
}

export function expectedHitDamage(stats = {}) {
  // Official Hyper Awakening guide: base attack power and explicitly scoped
  // Hyper Awakening damage are the only applicable damage inputs.
  if (stats.attackSource === ATTACK_SOURCE.SUPER_AWAKENING) {
    stats = {
      canCrit: false,
      attackPower: stats.basicAttackPowerChange,
      skillDamage: stats.superAwakeningDamage
    };
  }
  const rawCritRate = finite(stats.critRate) + finite(stats.skillCritBonus) + finite(stats.adrenalineCritRate);
  const blunt = stats.critCap != null;
  const conversion = calculateBluntSpike(rawCritRate, stats);
  const evolutionDamage = finite(stats.evolutionDamage) + conversion.convertedEvolutionDamage;
  const critHitMultiplier = stats.critHitDamageSources?.length
    ? multiplyPercentSources(stats.critHitDamageSources) : percentFactor(stats.critHitDamage);
  const enemyMultiplier = stats.enemyDamageSources?.length
    ? multiplyPercentSources(stats.enemyDamageSources) : percentFactor(stats.enemyDamage);
  const critical = expectedCriticalDamage({
    critRate: conversion.effectiveCritRate,
    critDamage: stats.critDamage,
    critHitMultiplier,
    multiCrit: !blunt,
    canCrit: stats.canCrit !== false,
    forcedCrit: !blunt && Boolean(stats.forcedCrit),
    critRateToDamage: stats.critRateToDamage
  });
  const skillDamageMultiplier = percentFactor(stats.skillDamage);
  const engravingDamageMultiplier = Math.max(0, finite(stats.engravingDamageMultiplier, 1));
  const applyDamageGroups = multiplier => {
    const value = multiplier * percentFactor(evolutionDamage) * percentFactor(stats.additionalDamage)
      * enemyMultiplier * percentFactor(stats.attributeDamage) * percentFactor(stats.attackPower)
      * skillDamageMultiplier * engravingDamageMultiplier;
    return Number.isFinite(value) ? value : 0;
  };
  return {
    value: applyDamageGroups(critical.multiplier),
    alternateValue: applyDamageGroups(critical.alternateMultiplier),
    multiCritContribution: applyDamageGroups(critical.multiCritBonus),
    critical, rawCritRate, ...conversion, evo: evolutionDamage,
    critHitStackingUnverified: critical.multiCritChance > 0 && critHitMultiplier !== 1,
    enemyDamage: (enemyMultiplier - 1) * 100,
    critHitDamage: (critHitMultiplier - 1) * 100,
    skillDamageMultiplier, engravingDamageMultiplier
  };
}
