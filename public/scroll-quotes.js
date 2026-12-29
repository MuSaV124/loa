import { VERSION } from './part2-rules.js';

export const scrollParts = ['목걸이','귀걸이','반지'];
export function scrollPrice(market, part, rank) {
  return market?.prices.get(rank+'등급'+part+'마력주입주문서')?.price;
}

export async function scrollQuotes(force) {
  const query = new URLSearchParams({mode:'part2',kind:'scroll',v:VERSION+'-2'});
  if (force) query.set('force','1');
  const res = await fetch('/api/market-prices?'+query);
  const data = await res.json();
  if (!res.ok || !data.ok || data.apiVersion !== VERSION || !Array.isArray(data.items))
    throw Error('주문서 시세 조회 실패');
  const prices = new Map();
  for (const item of data.items) {
    if (!Number.isFinite(item.price) || item.price<=0 || item.bundleCount!==1) continue;
    const name = item.name.replace(/\s/g,'');
    if ((prices.get(name)?.price ?? Infinity) > item.price) prices.set(name,item);
  }
  return {prices,updatedAt:data.updatedAt};
}
