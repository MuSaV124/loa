import { compilation, engravings, rankingDate } from './home-ranking-data.js';

export function rankEngravings(entries) {
  const rows = entries.filter(entry => entry.samples.length).map(entry => ({
    ...entry,
    min: Math.min(...entry.samples.map(([, , low]) => low)),
    max: Math.max(...entry.samples.map(([, , low, high = low]) => high)),
  })).sort((a, b) => b.max - a.max || a.name.localeCompare(b.name, 'ko'));
  let rank = 0;
  return rows.map((entry, index) => {
    if (entry.max !== rows[index - 1]?.max) rank = index + 1;
    return { ...entry, rank };
  });
}

const number = value => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const range = (min, max = min) => min === max ? number(min) : number(min) + ' ~ ' + number(max);

const identity = (name, job, icon) => `<img width="34" height="34" alt="" loading="lazy" src="https://cdn-lostark.game.onstove.com/efui_iconatlas/${icon}">
            <span class="rankName">${name}<small>${job}</small></span>`;

export function mountRanking(panel) {
  const rows = rankEngravings(engravings);
  const pending = engravings.filter(entry => !entry.samples.length)
    .sort((a, b) => a.job.localeCompare(b.job, 'ko') || a.name.localeCompare(b.name, 'ko'));
  panel.innerHTML = `
    <header><h2>직업각인 배율 순위</h2><span>허수 최고값순 ↓</span><button type="button" aria-controls="rankList" aria-expanded="false">전체 보기</button></header>
    <div id="rankList" class="rankList" role="region" aria-label="직업각인 순위" tabindex="0">
      ${rows.map(({ name, job, icon, samples, rank, min, max, approximate, estimated }) => {
        const secondary = samples.some(([, id, low, high = low]) => id === compilation && high === max);
        return `<details>
          <summary>
            <b class="rankNo" data-rank="${rank}">${rank}</b>
            ${identity(name, job, icon)}
            <strong><span>${estimated ? '추정 ' : approximate ? '약 ' : ''}${min === max ? '' : number(min) + ' ~ '}</span>${number(max)}${secondary ? '<sup aria-label="종합표 포함">*</sup>' : ''}</strong>
          </summary>
          <div class="rankSources">${samples.map(([build, id, low, high]) =>
            `<a href="https://www.inven.co.kr/board/lostark/${id}" target="_blank" rel="noopener noreferrer">
              <span>${build}</span><b>${range(low, high)}</b><span>${id === compilation ? '종합표' : '인벤'} ↗</span>
            </a>`).join('')}</div>
        </details>`;
      }).join('')}
      ${pending.length ? `<section class="rankPending" aria-label="배율 자료 수집 중">
        <h3>자료 수집 중 · ${pending.length}종</h3>
        ${pending.map(({ name, job, icon }) => `
          <div class="pendingRow">
            <span class="rankNo" aria-hidden="true">–</span>
            ${identity(name, job, icon)}
            <span>자료 수집 중</span>
          </div>`).join('')}
      </section>` : ''}
    </div>
    <footer><span>${rankingDate} · 인벤 ${rows.length} / ${engravings.length}종</span><span>* 인벤 종합표 포함</span></footer>`;
  const toggle = panel.querySelector("button");
  toggle.addEventListener("click", () => {
    const expanded = panel.classList.toggle("expanded");
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.textContent = expanded ? "접기" : "전체 보기";
  });
}
