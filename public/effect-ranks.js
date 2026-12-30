const ranks = new Map([
  ['fe9600', '최상'], ['ce43fc', '상'], ['00b5ff', '중'], ['91fe02', '하'], ['ffffff', '최하'],
]);

export function effectRanks(tooltip) {
  const result = {};
  let entries;
  try {
    entries = typeof tooltip === 'string' ? JSON.parse(tooltip) : tooltip;
  } catch {
    return result;
  }
  for (const entry of Object.values(entries || {})) {
    if (entry?.type !== 'ItemPartBox') continue;
    const { Element_000: title, Element_001: body } = entry.value || {};
    const heading = String(title).replace(/<[^>]+>/g, '').trim();
    const key = heading.startsWith('[연마]') ? 'polish' : heading === '마력 주입 효과' ? 'infusion' : null;
    if (!key || typeof body !== 'string') continue;
    result[key] = body.split(/<br\s*\/?>/i)
      .filter(line => line.replace(/<[^>]+>/g, '').trim())
      .map(line => ranks.get(line.match(/<font\b[^>]*\bcolor=['"]#?([\da-f]{6})['"]/i)?.[1]?.toLowerCase()));
  }
  return result;
}
