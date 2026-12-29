import { esc, fmt } from './view-helpers.js';

function icon(url) {
  return /^https:\/\//i.test(url || '') ? `<img src="${esc(url)}" alt="">` : '';
}

function traits(tooltip) {
  let text;
  try {
    const entries = typeof tooltip === 'string' ? JSON.parse(tooltip) : tooltip;
    text = Object.values(entries || {})
      .filter((x) => x?.type === 'SingleTextBox')
      .map((x) => x.value)
      .join(' ')
      .replace(/<[^>]*>/g, ' ');
  } catch {
    return '';
  }
  const stagger = text.match(/무력화\s*:\s*(최상|중상|중하|상|중|하)/)?.[1];
  const breakLevel = text.match(/부위 파괴\s*:\s*레벨\s*(\d+)/)?.[1];
  return [
    /카운터\s*:\s*가능/.test(text) && '<span class="counter">카운터</span>',
    stagger && `<span>무력 ${stagger}</span>`,
    breakLevel && `<span class="break">파괴 Lv.${breakLevel}</span>`,
  ]
    .filter(Boolean)
    .join('');
}

function gem(slot, data) {
  if (!data) return `<span class="skEmpty">${slot} 미장착</span>`;
  const level = String(data.Level ?? '').match(/\d+/)?.[0] ?? data.Name?.match(/(\d+)레벨/)?.[1];
  return `<span data-slot="${slot}">${icon(data.Icon)}${level ? 'Lv.' + level : ''} ${slot}</span>`;
}

function tripods(selected) {
  if (!selected.length) return '<span class="skNone">트라이포드 없음</span>';
  return selected
    .map((t) => `<div><div class="skRune">${icon(t.Icon)}<b>${esc(t.Slot)}</b></div>${esc(t.Name)}</div>`)
    .join('');
}

export function skillTable({ skills, part2 }) {
  const timing = new Map(part2.skills.map((s) => [s.name, s.baseCooldownSeconds]));
  const rows = (skills || [])
    .map((skill) => ({
      skill,
      selected: (skill.Tripods || []).filter((t) => t.IsSelected).sort((a, b) => a.Tier - b.Tier),
    }))
    .filter(({ skill, selected }) => selected.length > 0 || (skill.Level >= 1 && (skill.DamageGem || skill.HasteGem)))
    .sort(
      (a, b) =>
        Number(Boolean(b.skill.DamageGem)) - Number(Boolean(a.skill.DamageGem)) ||
        Number(Boolean(b.skill.HasteGem)) - Number(Boolean(a.skill.HasteGem)),
    );
  if (!rows.length) return '<section>표시할 스킬 정보가 없습니다.</section>';
  return `<div class="skTable" role="table" aria-label="스킬 세팅">
    <div class="skRow skHeading" role="row"><span role="columnheader">스킬</span><span role="columnheader">보석</span><span role="columnheader">트라이포드</span></div>
    ${rows
      .map(({ skill: s, selected }) => {
        const seconds = timing.get(s.Name);
        return `<div class="skRow" role="row">
        <div class="skName" role="cell">${icon(s.Icon)}<div><strong>${esc(s.Name)} <b>Lv.${esc(s.Level)}</b></strong>
          ${seconds > 0 ? '<small>' + fmt(seconds) + '초</small>' : ''}<div class="skTags">${traits(s.Tooltip)}</div></div></div>
        <div class="skGems" role="cell" aria-label="보석">${gem('피해', s.DamageGem)}${gem('가속', s.HasteGem)}</div>
        <div class="skTripods" role="cell" aria-label="트라이포드">${tripods(selected)}</div></div>`;
      })
      .join('')}</div>`;
}

export function mountSkillCopy(root, name) {
  const table = root.querySelector('.skTable');
  if (!table || !name) return;
  const bar = document.createElement('div');
  bar.className = 'skCopy';
  bar.innerHTML = `<span role="status" aria-live="polite"></span>
    <a hidden target="_blank" rel="noopener">공식 전투정보실 ↗</a>
    <button type="button">스킬 코드 복사</button>
    <textarea hidden readonly rows="3" aria-label="스킬 코드"></textarea>`;
  table.before(bar);
  const [status, link, button, manual] = bar.children;
  link.href = 'https://lostark.game.onstove.com/Profile/Character/' + encodeURIComponent(name);
  button.onclick = async () => {
    button.disabled = true;
    status.textContent = '공식 스킬 코드 조회 중…';
    manual.hidden = link.hidden = true;
    manual.value = '';
    try {
      const response = await fetch('/api/skill-code?name=' + encodeURIComponent(name), {
        signal: AbortSignal.timeout(16000),
      });
      if (!response.ok) throw Error();
      const { code } = await response.json();
      if (typeof code !== 'string' || !/^[a-f0-9]{128}$/i.test(code)) throw Error();
      if (!bar.isConnected) {
        status.textContent = '';
        return;
      }
      try {
        await navigator.clipboard.writeText(code);
        status.textContent = '스킬 코드를 복사했습니다.';
      } catch {
        status.textContent = '아래 코드를 직접 복사해 주세요.';
        manual.hidden = false;
        manual.value = code;
        manual.focus();
        manual.select();
      }
    } catch {
      status.textContent = '코드 조회 실패. 다시 시도해 주세요.';
      link.hidden = false;
    } finally {
      button.disabled = false;
    }
  };
}
