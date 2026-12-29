import { mountInfusion } from './infusion-view.js';
import { costLegend } from './view-helpers.js';

const icons = {
  phase: '<path d="m4 11 8-7 8 7M4 19l8-7 8 7"/>',
  infusion: '<path d="m12 2 8 9-8 11-8-11zm-8 9h16M12 2l-3 9 3 11 3-11z"/>',
};
function choice(key,label) {
  return `<button type="button" aria-controls="ev-${key}" aria-pressed="${key==='infusion'}">
    <svg viewBox="0 0 24 24" aria-hidden="true">${icons[key]}</svg>${label}</button>`;
}

export function mountExpectations(root,data) {
  root.innerHTML = `
    <div class="evTabs" role="group" aria-label="기댓값 종류">
      ${choice('infusion','마력 주입')}${choice('phase','위상')}
    </div>
    <div class="evLegend" role="group" aria-label="예상 골드 등급">${costLegend}</div>
    <div id="ev-infusion" class="xpInfusion"></div>
    <div id="ev-phase" class="xpPhase" hidden></div>`;
  const buttons = root.querySelectorAll('.evTabs button');
  const infusion = root.querySelector('#ev-infusion');
  const phase = root.querySelector('#ev-phase');
  root.addEventListener('error',event=>{
    if (event.target.matches?.('.evArt img')) event.target.remove();
  },true);
  const showPhase = mountInfusion(infusion,phase,data);
  for (const button of buttons) button.onclick = () => {
    for (const tab of buttons) {
      tab.setAttribute('aria-pressed',String(button===tab));
      root.querySelector('#'+tab.getAttribute('aria-controls')).hidden = tab!==button;
    }
    if (!phase.hidden) showPhase();
  };
}
