import { accessoryOrder, gearIcon } from './character-view.js';
import { mountInfusion } from './infusion-view.js';
import { ARMOR_SLOTS, WEAPON_SLOTS } from './part2-rules.js';
import { polishEstimate } from './polish-model.js';
import { esc, fmt } from './view-helpers.js';

const gold = n => fmt(Math.round(n))+' G';
const times = n => n.toLocaleString('ko-KR',{maximumFractionDigits:1})+'회';
const icons = {
  polish: '<path d="m4 17 9-9m-5-2 4-4 9 9-4 4-3-3-9 9-3-3 9-9z"/>',
  phase: '<path d="m4 11 8-7 8 7M4 19l8-7 8 7"/>',
  infusion: '<path d="m12 2 8 9-8 11-8-11zm-8 9h16M12 2l-3 9 3 11 3-11z"/>',
};
function choice(key,label) {
  return `<button type="button" aria-controls="ev-${key}" aria-pressed="${key==='polish'}">
    <svg viewBox="0 0 24 24" aria-hidden="true">${icons[key]}</svg>${label}</button>`;
}

export function mountExpectations(root,data) {
  root.innerHTML = `
    <div class="evTabs" role="group" aria-label="기댓값 종류">
      ${choice('polish','연마 옵션')}${choice('infusion','마력 주입')}${choice('phase','위상')}
    </div>
    <div id="ev-polish">
      <div class="infHeader">
        <h2>연마 옵션 기댓값</h2>
        <label>부위<select class="evGroup"><option value="all">전체</option><option value="gear">장비</option><option value="accessory">장신구·보구</option></select></label>
        <label>계산 기준<select class="evMode">
          <option value="recreate">현재 옵션 재현</option>
          <option value="same">현재 옵션 번뜩임</option>
          <option value="recommended">추천 옵션 번뜩임</option>
        </select></label>
      </div>
      <p class="evHint"></p>
      <div class="evSummary" role="status"></div>
      <div class="evResults"></div>
      <details class="evRules"><summary>계산 기준과 제외 항목</summary>
        <p>✦ 표시는 번뜩임 수치입니다. 고대 장비에서 개방된 줄만 계산합니다. 연마 단계 상승 비용과 조율석 가격은 제외하며, 효과 변환 1회당 무기·완갑·인장·성물은 1,000 G, 나머지는 300 G로 계산합니다.</p>
        <p>옵션 종류와 번뜩임은 독립으로 가정합니다. 번뜩임 확률은 5%이고, 한 번 발생하면 종류를 바꿔도 최고 수치가 유지됩니다. 재현 시 최초 개방에 포함된 한 번은 변환 횟수에서 뺍니다.</p>
        <p>추천 목표는 1·2·4번 줄의 무기 공격력과 3·5번 줄의 극대화·가호(장비) 또는 숙련도·성흔(장신구·보구)입니다. 합계는 반올림 전 값으로 계산합니다.</p>
        <a href="https://lostark.game.onstove.com/Probability/장비,%20장신구%20연마" target="_blank" rel="noopener">공식 연마 확률표 ↗</a>
      </details>
    </div>
    <div id="ev-infusion" class="xpInfusion" hidden></div>
    <div id="ev-phase" class="xpPhase" hidden></div>`;
  const buttons = root.querySelectorAll('.evTabs button');
  const infusion = root.querySelector('#ev-infusion');
  const phase = root.querySelector('#ev-phase');
  let showPhase;
  for (const button of buttons) button.onclick = () => {
    for (const tab of buttons) {
      tab.setAttribute('aria-pressed',String(button===tab));
      root.querySelector('#'+tab.getAttribute('aria-controls')).hidden = tab!==button;
    }
    if ((!infusion.hidden || !phase.hidden) && !infusion.childElementCount)
      showPhase=mountInfusion(infusion,phase,data);
    if (!phase.hidden) showPhase();
  };
  root.addEventListener('error',event=>{
    if (event.target.matches?.('.evArt img')) event.target.remove();
  },true);

  const group = root.querySelector('.evGroup'), mode = root.querySelector('.evMode');
  const support = ['절실한 구원','만개','축복의 오라','해방자','빛의 수호자'].includes(data.arkPassive?.Title?.trim());
  const groups = [
    {key:'gear',title:'장비',order:[...WEAPON_SLOTS,...ARMOR_SLOTS]},
    {key:'accessory',title:'장신구·보구',order:accessoryOrder},
  ];
  function draw() {
    const recreate = mode.value==='recreate';
    root.querySelector('.evHint').textContent = ({
      recreate:'처음부터 같은 종류의 옵션을 현재 수치 이상으로 다시 뽑는 평균 비용입니다.',
      same:'현재와 같은 종류의 옵션을 번뜩임으로 다시 뽑는 평균 비용입니다.',
      recommended:'현재 상태에서 스펙업 가이드의 추천 옵션을 번뜩임으로 얻는 평균 변환 비용입니다.',
    })[mode.value]+' 연마 비용과 조율석 가격은 제외합니다.';
    let total=0, attempts=0, lines=0, pieces=0, missing=0;
    const results = groups.filter(g=>group.value==='all'||group.value===g.key).map(({title,order})=>{
      let subtotal=0;
      const cards = [], skipped = [];
      order.forEach((type,i)=>{
        const index=i-order.indexOf(type);
        const label=type+(order.indexOf(type)===order.lastIndexOf(type)?'':' '+(index+1));
        const item=data.part2.gear.filter(x=>x.type===type)[index];
        const raw=data.equipment?.filter(x=>x.Type===type)[index];
        const estimate=polishEstimate(item,mode.value,support);
        if (estimate.reason) {
          if (estimate.reason.includes('미확인')) missing++;
          skipped.push(label+' · '+estimate.reason);
          return;
        }
        pieces++;
        lines+=estimate.rows.length;
        subtotal+=estimate.gold;
        attempts+=estimate.attempts;
        cards.push(`<article class="evPiece">
          <div class="evHead">${gearIcon(raw,item,label)}
            <div><b>${label}</b><small>${esc(item.name || item.grade)} · ${item.polishLevel}연마</small></div>
            <div class="evCost"><strong>${gold(estimate.gold)}</strong><small>평균 ${times(estimate.attempts)}</small></div>
          </div>
          ${estimate.rows.map(r=>`<div class="evLine">
            <span class="evIndex">${r.position}</span>
            <div>${!recreate && r.attempts ? '<small>'+esc(r.text)+' →</small>':''}
              <span class="${r.flash || !recreate ? 'evFlash':''}">${r.flash || !recreate ? '✦ ':''}${esc(r.goal)}</span></div>
            <small>${r.attempts ? times(r.attempts) : '달성'}</small>
            <span>${gold(r.gold)}</span>
          </div>`).join('')}
        </article>`);
      });
      total+=subtotal;
      return `<div class="evGroupTitle"><h3>${title}</h3><small>${cards.length} / ${order.length}부위</small>
        <b>${cards.length ? gold(subtotal) : '계산 대상 없음'}</b></div>
        <div class="evCards">${cards.join('')}</div>
        ${skipped.length ? '<details class="evSkipped"><summary>계산에서 제외된 부위 '+skipped.length+'개</summary>'+skipped.map(s=>'<span>'+s+'</span>').join('')+'</details>' : ''}`;
    });
    root.querySelector('.evSummary').innerHTML = `
      <div><small>${missing?'확인된 부위 합계':'예상 변환 골드'}</small><strong>${pieces?gold(total):'계산 대상 없음'}</strong></div>
      <div><small>평균 변환</small><b>${pieces?times(attempts):'—'}</b></div>
      <div><small>계산 대상</small><b>${pieces}부위 · ${lines}줄</b></div>`;
    root.querySelector('.evResults').innerHTML=results.join('');
  }
  group.onchange=mode.onchange=draw;
  draw();
}
