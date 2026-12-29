import { MARKET_REFRESH_COOLDOWN_MS, SHARED_PRICE_CACHE_TTL_MS } from '../public/cache-policy.js';
import { MATERIALS, gemName, VERSION as API_VERSION } from '../public/part2-rules.js';

const HOST = 'https://developer-lostark.game.onstove.com/markets/';
const LOSTARK_REQUEST_TIMEOUT_MS = 9000;
let cache;
async function categories(apiKey) {
  if (cache?.expires>Date.now()) return cache.list;
  const {Categories} = await requestLostArk(apiKey,HOST+'options');
  const list=Categories.flatMap(x=>[x,...(x.Subs??[])]);
  cache={list,expires:Date.now()+SHARED_PRICE_CACHE_TTL_MS};
  return list;
}
const normalized = name=>String(name??'').replace(/<[^>]+>|\s/g,'');
async function scrollPrices(apiKey) {
  const list = await categories(apiKey);
  const category = list.find(x => /주문서/.test(x.CodeName)) ||
    list.find(x => /마력주입/.test(normalized(x.CodeName))) ||
    list.find(x => x.Code === 50000);
  if (!category) throw Error('주문서 분류 미확인');
  const quotes = new Map();
  for (let page = 1; page <= 10; page++) {
    const result = await requestLostArk(apiKey, HOST+'items', {method:'POST',body:{
      Sort:'CURRENT_MIN_PRICE',SortCondition:'ASC',CategoryCode:category.Code,ItemName:'마력 주입 주문서',PageNo:page
    }});
    for (const row of result.Items ?? []) {
      const name = normalized(row.Name);
      if (!/^[1-5]등급(목걸이|반지|귀걸이)마력주입주문서$/.test(name) ||
          !Number.isFinite(row.CurrentMinPrice) || row.CurrentMinPrice <= 0 || row.BundleCount !== 1) continue;
      if ((quotes.get(name)?.price ?? Infinity) <= row.CurrentMinPrice) continue;
      quotes.set(name,{name:row.Name,id:row.Id,icon:row.Icon,grade:row.Grade,
        price:row.CurrentMinPrice, bundleCount:row.BundleCount});
    }
    if (!result.Items?.length || page * (result.PageSize || 10) >= result.TotalCount) break;
    if (page === 10) throw Error('주문서 목록 조회 미완료');
  }
  const items = [...quotes.values()];
  return {ok:true,apiVersion:API_VERSION,mode:'part2',category:category.CodeName,items,updatedAt:new Date().toISOString()};
}
export async function part2Market(apiKey,query) {
  if (query.kind === 'scroll') return scrollPrices(apiKey);
  const gem=query.kind==='gem';
  const name=gem?gemName(Number(query.level)):query.kind==='material' && MATERIALS.includes(query.name)?query.name:null;
  if(!name) throw Object.assign(Error('2부 품목을 확인하세요.'),{statusCode:400});
  const list=await categories(apiKey);
  const match=list.find(x=>(gem?['보석','스킬보석','보석류']:['강화재료','재련재료']).includes(normalized(x.CodeName)));
  const code=match?.Code??(!gem && list.find(x=>x.Code===50000)?.Code);
  if(!code) throw Error('시세 분류를 확인할 수 없습니다.');
  const {Items}=await requestLostArk(apiKey,HOST+'items',{method:'POST',body:{
    Sort:'CURRENT_MIN_PRICE',SortCondition:'ASC',CategoryCode:code,ItemName:name,PageNo:1
  }});
  const item=(Items??[]).filter(x=>normalized(x.Name)===normalized(name) && x.BundleCount>0 && x.CurrentMinPrice>0)
    .map(x=>({name,id:x.Id,icon:x.Icon,grade:x.Grade,price:x.CurrentMinPrice,bundleCount:x.BundleCount,
      unitPrice:x.CurrentMinPrice/x.BundleCount})).sort((a,b)=>a.unitPrice-b.unitPrice)[0]??null;
  return {ok:true,apiVersion:API_VERSION,mode:'part2',name,item,updatedAt:new Date().toISOString()};
}

export default async function handler(req, res) {
  try {
    const mode = String(req.query.mode || '').trim();
    const force = String(req.query.force || '') === '1';
    const sharedTtlSeconds = Math.floor((force ? MARKET_REFRESH_COOLDOWN_MS : SHARED_PRICE_CACHE_TTL_MS) / 1000);
    res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${sharedTtlSeconds}`);
    if (mode!=='part2') return res.status(410).json({error:'종료된 시세 분류입니다.'});
    const key=process.env.LOSTARK_API_KEY;
    if(!key) throw Object.assign(Error('시세 조회 설정을 확인하세요.'),{statusCode:503});
    return res.status(200).json(await part2Market(key,req.query));
  } catch (error) {
    res.setHeader('Cache-Control', 'no-store');
    if (error?.retryAfter) res.setHeader('Retry-After', String(error.retryAfter));
    return res.status(Number(error?.statusCode || 500)).json({ ok: false, apiVersion: API_VERSION, error: '시세 조회 실패', message: error?.message || String(error) });
  }
}

async function requestLostArk(apiKey, url, options = {}) {
  const blocked = marketApiBackoff.get(apiKey);
  if (blocked?.until > Date.now()) throw blocked.error;
  if (blocked) marketApiBackoff.delete(apiKey);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), LOSTARK_REQUEST_TIMEOUT_MS);
  const init = { method: options.method || 'GET', headers: { Authorization: `bearer ${apiKey}`, Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) }, signal: controller.signal };
  if (options.body) init.body = JSON.stringify(options.body);
  let response;
  let text;
  try {
    response = await fetch(url, init);
    text = await response.text();
  } finally {
    clearTimeout(timeout);
  }
  const rateLimited = response.status === 429 || response.headers.get('X-RateLimit-Remaining') === '0';
  if (rateLimited || response.status === 503 || response.status === 401 || response.status === 403) {
    const now = Date.now();
    const retry = response.headers.get('Retry-After');
    const retryMs = retry && /^\d+$/.test(retry) ? now + Number(retry) * 1000 : Date.parse(retry || '');
    const resetMs = rateLimited ? Number(response.headers.get('X-RateLimit-Reset')) * 1000 : 0;
    const requestedUntil = Math.max(retryMs || 0, resetMs || 0);
    const until = requestedUntil > now ? requestedUntil : now + 60000;
    const error = Object.assign(new Error(rateLimited ? '로스트아크 API 요청 한도 도달' : `로스트아크 API 오류 (${response.status})`), {
      statusCode: rateLimited ? 429 : response.status,
      retryAfter: Math.ceil((until - now) / 1000)
    });
    marketApiBackoff.set(apiKey, { until, error });
    if (!response.ok) throw error;
  }
  if (!response.ok) throw Object.assign(new Error(`LostArk API 오류 (${response.status})`), { statusCode: response.status });
  try { return text ? JSON.parse(text) : null; } catch { throw new Error(`API 응답 JSON 파싱 실패: ${text.slice(0, 300)}`); }
}

const marketApiBackoff = new Map();
