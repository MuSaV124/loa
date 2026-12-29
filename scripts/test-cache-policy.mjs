import assert from 'node:assert/strict';
import {
  CHARACTER_REFRESH_COOLDOWN_MS,
  MARKET_REFRESH_COOLDOWN_MS,
  SHARED_PRICE_CACHE_TTL_MS,
  canonicalMarketRequestKey,
  formatCooldownClock,
  isCompatibleCharacterCacheData,
  remainingCooldownMs
} from '../public/cache-policy.js';
import { marketFreshness } from '../public/market-freshness.js';

assert.equal(SHARED_PRICE_CACHE_TTL_MS, 30 * 60 * 1000);
assert.equal(MARKET_REFRESH_COOLDOWN_MS, 10 * 60 * 1000);
assert.equal(CHARACTER_REFRESH_COOLDOWN_MS, 60 * 1000);

assert.equal(remainingCooldownMs(1_000, 60_000, 31_000), 30_000);
assert.equal(remainingCooldownMs(1_000, 60_000, 61_000), 0);
assert.equal(remainingCooldownMs(0, 60_000, 10_000), 0);
assert.equal(formatCooldownClock(60_001), '1:01');
assert.equal(formatCooldownClock(59_001), '1:00');

assert.equal(
  canonicalMarketRequestKey('/api/market-prices?force=1&mode=gemList&_=123'),
  '/api/market-prices?mode=gemList'
);
assert.equal(
  canonicalMarketRequestKey('/api/market-prices?combo=highHigh&part=necklace&mode=accessory'),
  '/api/market-prices?combo=highHigh&mode=accessory&part=necklace'
);

const currentCharacter = { ok: true, apiVersion: '5.9.3', profile: { CharacterName: '무사브' } };
assert.equal(isCompatibleCharacterCacheData(currentCharacter, '5.9.3'), true);
assert.equal(isCompatibleCharacterCacheData(currentCharacter, '5.9.2'), false);
assert.equal(isCompatibleCharacterCacheData({ ...currentCharacter, apiVersion: undefined }, '5.9.3'), false);

const collectedAt = '2026-11-24T00:00:00.000Z';
const collected = Date.parse(collectedAt);
const hour = 60 * 60 * 1000;
assert.equal(marketFreshness(collectedAt, collected + hour).state, 'current');
assert.equal(marketFreshness(collectedAt, collected + hour + 1).state, 'delayed');
assert.equal(marketFreshness(collectedAt, collected + 24 * hour).state, 'delayed');
const stale = marketFreshness(collectedAt, collected + 25 * hour);
assert.equal(stale.state, 'stale');
assert.equal(stale.elapsed, '1일 1시간');
assert.match(stale.stamp, /9:00.*KST/);
for (const invalid of [null, 'invalid', '2026-11-25T00:00:00Z']) {
  assert.equal(marketFreshness(invalid, collected).state, 'unknown');
}


const { cachedPrice, marketPrice } = await import('../public/market-price.js');
const { VERSION } = await import('../public/part2-rules.js');
const saved = new Map();
const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const originalFetch = globalThis.fetch;
const oldNow = Date.now;
let clock = Date.now(), active = 0, peak = 0, calls = 0;
try {
  Date.now = () => clock;
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    getItem: key => saved.get(key) ?? null,
    setItem: (key,value) => saved.set(key,value),
    removeItem: key => saved.delete(key),
  }});
  globalThis.fetch = async url => {
    const params = new URL(url, 'http://localhost').searchParams;
    const name = params.get('name');
    calls++;
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, 5));
    active--;
    const item = {price:params.has('force') ? 150 : 100, bundleCount:10};
    return {ok:true, json: async () => ({name,ok:true,apiVersion:name === 'old' ? 'old' : VERSION,
      updatedAt:new Date(clock).toISOString(),item:name === 'empty' ? null : item})};
  };
  const names = ['a','b','c','d','e','f','a','b'];
  await Promise.all(names.map(n => marketPrice(n)));
  assert.equal(peak, 3);
  assert.equal(calls, 6);
  assert.equal((await marketPrice('a')).item.price, 100);
  assert.equal(calls, 6);
  const reload = await import('../public/market-price.js?test=reload');
  assert.equal(reload.cachedPrice('a').item.price, 100);
  clock += 100;
  assert.equal((await marketPrice('a',true)).item.price,150);
  assert.equal(reload.cachedPrice('a').item.price,150);
  clock += SHARED_PRICE_CACHE_TTL_MS;
  assert.equal(cachedPrice('a'),null);
  await marketPrice('a');
  assert.equal(calls,8);
  await assert.rejects(marketPrice('old'));
  assert.equal(cachedPrice('old'),null);
  await marketPrice('empty');
  assert.equal(cachedPrice('empty'),null);
} finally {
  Date.now = oldNow;
  globalThis.fetch = originalFetch;
  if (storage) Object.defineProperty(globalThis,'localStorage',storage);
  else delete globalThis.localStorage;
}

console.log('cache policy tests passed');
