import { load } from 'cheerio';

export function parseProfileRecords(html, name) {
  const owner = html.match(/var\s+_pcName\s*=\s*['"]([^'"]+)['"]/)?.[1];
  if (owner?.toLowerCase() !== name.toLowerCase()) throw Error('캐릭터 불일치');
  const $ = load(html);
  const [score, grade] = $('.achievement .title').first().find('font').map((_, el) => $(el).text().trim()).get();
  const titles = [];
  const seen = new Set();
  $('#profile-feat .feat__list li').each((_, li) => {
    const description = $(li).find('.desc').text().trim();
    const match = description.match(/^(?:(\S+ 익스트림|벨가르딘 정복전|세르카 나이트메어) )?(.+?) 획득$/);
    if (!match || (!match[1] && match[2] !== '심연의 끝을 마주한 자') || seen.has(match[2])) return;
    seen.add(match[2]);
    titles.push({ name: match[2], raid: match[1] || '', date: $(li).find('.date').text().trim() });
  });
  const roster = [];
  $('.profile-character-list__char').each((_, list) => {
    const server = $(list).prev('.profile-character-list__server').text().trim().replace(/^@/, '');
    $(list).find('button').each((_, button) => {
      const character = $(button).find('span').text().trim();
      const job = $(button).find('img').attr('alt');
      if (job && /^[가-힣a-zA-Z0-9]{1,24}$/.test(character) && character.toLowerCase() !== name.toLowerCase())
        roster.push({ name: character, job, server });
    });
  });
  return { roster, achievement: score && grade ? { score, grade } : null, titles };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end();
  const name = req.query?.name;
  if (typeof name !== 'string' || !/^[가-힣a-zA-Z0-9]{1,24}$/.test(name)) return res.status(400).end();
  try {
    const response = await fetch('https://lostark.game.onstove.com/Profile/Character/' + encodeURIComponent(name), {
      signal: AbortSignal.timeout(6500), redirect: 'error',
    });
    if (!response.ok) throw Error();
    const records = parseProfileRecords(await response.text(), name);
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=900');
    return res.status(200).json(records);
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: '획득 기록 조회 실패' });
  }
}
