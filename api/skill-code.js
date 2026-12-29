const origin = 'https://lostark.game.onstove.com';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET 요청만 지원합니다.' });
  const name = req.query?.name;
  if (typeof name !== 'string' || !/^[가-힣a-zA-Z0-9]{1,24}$/.test(name)) {
    return res.status(400).json({ error: '캐릭터명을 확인해 주세요.' });
  }
  const url = origin + '/Profile/Character/' + encodeURIComponent(name);
  const signal = AbortSignal.timeout(12000);
  try {
    const profile = await fetch(url, { signal, redirect: 'error' });
    if (!profile.ok) throw Error();
    const html = await profile.text();
    const field = key => html.match(new RegExp(`var\\s+_${key}\\s*=\\s*['"]([^'"]+)['"]`))?.[1];
    if (field('pcName')?.toLowerCase() !== name.toLowerCase()) throw Error();
    // Use the public profile's skill-code action. Keep profile identifiers server-side.
    const body = new URLSearchParams();
    for (const key of ['memberNo', 'worldNo', 'pcId']) {
      const value = field(key);
      if (!value) throw Error();
      body.set(key, value);
    }
    const response = await fetch(origin + '/Profile/SkillRecommend', {
      method: 'POST', signal, redirect: 'error', body,
      headers: { origin, referer: url, 'X-Requested-With': 'XMLHttpRequest' },
    });
    if (!response.ok) throw Error();
    const result = await response.json();
    const code = result.content?.match(/<div\s+class=["']code["']>\s*([a-f0-9]{128})\s*<\/div>/i)?.[1];
    if (result.code !== 0 || !code) throw Error();
    return res.status(200).json({ code });
  } catch {
    return res.status(502).json({ error: '공식 전투정보실에서 스킬 코드를 가져오지 못했습니다.' });
  }
}
