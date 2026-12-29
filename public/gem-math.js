import { gemFusion } from './part2-rules.js';
export function isBoundGem(gem = {}) {
  const name = String(gem?.name || gem?.itemName || gem?.displayName || '')
    .replace(/\s+/g, ' ')
    .trim();
  return /\(\s*귀속\s*\)\s*$/u.test(name);
}

export function gemFusionPurchaseCount(gem = {}) {
  const level = Number(gem.level ?? gem.name?.match(/^(\d+)레벨/)?.[1] ?? 1);
  const recipe = gemFusion(level);
  return recipe ? recipe.count - (isBoundGem(gem) ? 0 : 1) : 0;
}
