import { CHARACTER_REFRESH_COOLDOWN_MS, SHARED_PRICE_CACHE_TTL_MS } from '../public/cache-policy.js';
import { VERSION as API_VERSION, RULESET } from '../public/part2-rules.js';
import { part2Armory } from '../server/part2-armory.js';
const CHARACTER_CACHE_TTL_MS = SHARED_PRICE_CACHE_TTL_MS;
const CHARACTER_CACHE_MAX_SIZE = 80;
const characterCache = new Map();
const characterInflight = new Map();

export default async function handler(req, res) {
  try {
    const name = String(req.query.name || '').trim();
    const force = String(req.query.force || '') === '1';
    const sharedTtlSeconds = Math.floor((force ? CHARACTER_REFRESH_COOLDOWN_MS : CHARACTER_CACHE_TTL_MS) / 1000);
    res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${sharedTtlSeconds}`);

    if (!name) return res.status(400).json({ error: '캐릭터명을 입력하세요.' });

    const apiKey = process.env.LOSTARK_API_KEY;
    if (!apiKey) return res.status(500).json({ error: 'Vercel 환경변수 LOSTARK_API_KEY가 없습니다.' });

    const cacheKey = name.toLowerCase();
    const cached = characterCache.get(cacheKey);
    if (!force && cached && cached.expiresAt > Date.now()) {
      return res.status(200).json({ ...cached.data, cached: true });
    }

    let pending = characterInflight.get(cacheKey);
    if (!pending) {
      pending = loadCharacterData(name, apiKey).finally(() => characterInflight.delete(cacheKey));
      characterInflight.set(cacheKey, pending);
    }

    const data = await pending;
    setCharacterCache(cacheKey, data);
    return res.status(200).json({ ...data, cached: false });
  } catch (error) {
    res.setHeader('Cache-Control', 'no-store');
    const message = error.name === 'AbortError' ? 'Open API 응답 시간이 길어서 중단했습니다.' : error.message;
    if (error.status) return res.status(error.status).json({ error: message, status: error.status, body: error.body });
    return res.status(500).json({ error: '서버 함수 오류', message });
  }
}

function setCharacterCache(key, data) {
  characterCache.set(key, { data, expiresAt: Date.now() + CHARACTER_CACHE_TTL_MS });
  while (characterCache.size > CHARACTER_CACHE_MAX_SIZE) {
    const oldestKey = characterCache.keys().next().value;
    characterCache.delete(oldestKey);
  }
}

async function loadCharacterData(name, apiKey) {
  const url = `https://developer-lostark.game.onstove.com/armories/characters/${encodeURIComponent(name)}?filters=profiles+equipment+arkpassive+engravings+avatars+collectibles`;
  const arkGridUrl = `https://developer-lostark.game.onstove.com/armories/characters/${encodeURIComponent(name)}/arkgrid`;
  const combatSkillsUrl = `https://developer-lostark.game.onstove.com/armories/characters/${encodeURIComponent(name)}/combat-skills`;

  const [response, arkGrid, combatSkills] = await Promise.all([
    fetchJson(url, apiKey, 9000),
    fetchOptionalJson(arkGridUrl, apiKey, 9000),
    fetchOptionalJson(combatSkillsUrl, apiKey, 9000)
  ]);

  return parseCharacterArmory(response.data, { arkGrid, combatSkills });
}

export function parseCharacterArmory(data, { arkGrid = {}, combatSkills = {} } = {}) {
  if (data == null) {
    const error = new Error('공식 API에 캐릭터 정보가 없습니다. 이름을 확인하고 게임 접속 후 다시 조회해 주세요.');
    error.status = 404;
    throw error;
  }
  if (typeof data !== 'object') {
    const error = new Error('Open API 응답에 캐릭터 데이터가 없습니다.');
    error.status = 502;
    throw error;
  }
  const profile = data.ArmoryProfile || data.Profile || null;
  const arkPassive = data.ArkPassive || data.ArmoryArkPassive || null;
  const equipment = data.ArmoryEquipment || data.Equipment || [];
  const gems = data.ArmoryGem || data.ArmoryGems || data.Gems || null;
  const skills = Array.isArray(combatSkills.data) ? combatSkills.data : Array.isArray(data.ArmorySkills) ? data.ArmorySkills : [];
  const grid = arkGrid.data ?? data.ArkGrid;
  const { model, manaProfile } = part2Armory({ profile, arkPassive, equipment, gems: rawGemItems(gems),
    engravings: data.ArmoryEngraving ?? data.Engravings ?? data.ArmoryEngravings, skills, grid });
  return { ok: true, apiVersion: API_VERSION, ruleset: RULESET, part2: model, profile, arkPassive,
    equipment, gems: model.gems, skills, manaProfile, skillEffectsError: combatSkills.error, arkGrid: grid,
    arkGridError: arkGrid.error, raw: data };
}

async function fetchJson(url, apiKey, timeoutMs = 9000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      headers: { Authorization: `bearer ${apiKey}`, Accept: 'application/json' },
      signal: controller.signal
    });
    const text = await response.text();
    if (!response.ok) {
      const error = new Error('로스트아크 Open API 호출 실패');
      error.status = response.status;
      error.body = text.slice(0, 500);
      throw error;
    }
    try { return { data: text ? JSON.parse(text) : null, error: null }; }
    catch {
      const error = new Error('Open API 응답이 JSON이 아닙니다.');
      error.status = 502;
      error.body = text.slice(0, 500);
      throw error;
    }
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchOptionalJson(url, apiKey, timeoutMs = 9000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      headers: { Authorization: `bearer ${apiKey}`, Accept: 'application/json' },
      signal: controller.signal
    });
    const text = await response.text();
    if (!response.ok) return { data: null, error: { status: response.status, body: text.slice(0, 500) } };
    try { return { data: text ? JSON.parse(text) : null, error: null }; }
    catch { return { data: null, error: { status: 502, body: text.slice(0, 500) } }; }
  } catch (error) {
    return { data: null, error: { status: 500, body: error?.name === 'AbortError' ? 'arkgrid timeout' : String(error?.message || error) } };
  } finally {
    clearTimeout(timeout);
  }
}

function rawGemItems(gemData) {
  if (!gemData) return [];
  if (Array.isArray(gemData)) return gemData;
  if (Array.isArray(gemData.Gems)) return gemData.Gems;
  if (Array.isArray(gemData.gems)) return gemData.gems;
  if (Array.isArray(gemData.Items)) return gemData.Items;
  return [];
}
