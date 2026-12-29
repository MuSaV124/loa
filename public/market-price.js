import { SHARED_PRICE_CACHE_TTL_MS } from './cache-policy.js';
import { VERSION } from './part2-rules.js';

const key = name => 'xxapick:market:' + VERSION + ':' + name;
const memory = new Map();
const pending = new Map();
const queue = [];
let active = 0;

function valid(data, name) {
  const item = data?.item;
  return data?.ok === true && data.name === name && data.apiVersion === VERSION &&
    Number.isFinite(item?.price) && item.price > 0 &&
    Number.isFinite(item.bundleCount) && item.bundleCount > 0;
}

// Use the original market timestamp, not the time a CDN response reached this tab.
export function cachedPrice(name) {
  let entry = memory.get(name);
  try {
    const stored = JSON.parse(localStorage.getItem(key(name)));
    if (valid(stored, name) && (!entry || Date.parse(stored.updatedAt) > Date.parse(entry.updatedAt)))
      entry = stored;
  } catch { /* Private browsing can disable storage. */ }
  const age = Date.now() - Date.parse(entry?.updatedAt);
  return age >= 0 && age < SHARED_PRICE_CACHE_TTL_MS ? entry : null;
}

async function fetchPrice(name, refresh) {
  const gem = name.endsWith('보석');
  const query = new URLSearchParams({
    mode: 'part2', kind: gem ? 'gem' : 'material', name, level: gem ? parseInt(name) : '', v: VERSION,
  });
  if (refresh) query.set('force', '1');
  const response = await fetch('/api/market-prices?' + query);
  const data = await response.json();
  if (!response.ok || !data.ok || data.name !== name || data.apiVersion !== VERSION)
    throw new Error('시세 조회 실패');
  if (data.item == null) {
    memory.delete(name);
    try { localStorage.removeItem(key(name)); } catch { /* memory only */ }
    return data;
  }
  if (!valid(data, name)) throw new Error('시세 단가 오류');
  const prior = cachedPrice(name);
  if (prior && Date.parse(prior.updatedAt) > Date.parse(data.updatedAt)) return prior;
  if (Number.isFinite(Date.parse(data.updatedAt))) {
    memory.set(name, data);
    try { localStorage.setItem(key(name), JSON.stringify(data)); } catch { /* memory only */ }
  }
  return data;
}

// Share one concurrency budget across the guide, market and simulator.
export function marketPrice(name, refresh = false) {
  if (pending.has(name)) return pending.get(name);
  const hit = !refresh && cachedPrice(name);
  if (hit) return Promise.resolve(hit);
  const request = new Promise(resolve => {
    const start = () => {
      active++;
      resolve(fetchPrice(name, refresh));
    };
    if (active < 3) start();
    else queue.push(start);
  }).finally(() => {
    active--;
    pending.delete(name);
    queue.shift()?.();
  });
  pending.set(name, request);
  return request;
}
