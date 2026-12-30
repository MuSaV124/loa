import { fmt } from './view-helpers.js';
import { proficiency } from './part2-rules.js';
import { STAT_NAMES, PET_POINTS, petProfile, petSettings, setPetSettings, petDelta } from './pet-effects.js';

export function mountPet(root, data, recalculate, base) {
  const profile = petProfile(data);
  if (!profile) return;
  const box = document.createElement('details');
  box.className = 'petEffects';
  const label = stat => stat ? stat+' +'+PET_POINTS : '없음';
  const choices = names => ['', ...names].map(n => '<option value="'+n+'">'+label(n)+'</option>').join('');
  const rates = [0,.4,.7,1].map(v => '<option value="'+v+'">'+v+'%</option>').join('');
  box.innerHTML = '<summary>펫 효과 <span></span></summary><div>'+
    '<label>조회에 포함된 펫<select name="from">'+
    (profile.source===null ? '<option value="unknown">확인 필요</option>' : '')+choices(profile.possible)+'</select></label>'+
    '<label>계산할 펫<select name="to"><option value="api">조회 그대로</option>'+choices(STAT_NAMES)+'</select></label>'+
    (base ? '<label>특기 · 힘민지<select name="mainPct">'+rates+'</select></label>'+
    '<label>도감 · 기본 공격력<select name="attackPct">'+rates+'</select></label>' : '')+
    '</div><p class="hint" aria-live="polite"></p><p class="hint">조회에 포함된 펫은 특성 합계로 추정합니다. 교체 시 기존 효과를 먼저 뺍니다.'+
    (base ? ' 특기와 도감은 현재 장비의 공격력 계산에 쓰는 가정입니다.' : '')+'</p>';
  root.before(box);
  const field = name => box.querySelector('[name="'+name+'"]');
  let shown;
  function sync() {
    const pet = petSettings(data);
    field('from').value = pet.from ?? 'unknown';
    field('from').disabled = !profile.possible.length && profile.source!==null;
    field('to').disabled = pet.from===null;
    field('to').value = pet.to ?? 'api';
    if (base) {
      field('mainPct').value = pet.mainPct;
      field('attackPct').value = pet.attackPct;
    }
    const current = pet.from===null ? '미확인' : label(pet.from)+(pet.from===profile.source ? ' (추정)' : '');
    const delta = petDelta(pet);
    const changed = delta.some(Boolean);
    box.querySelector('summary span').textContent = current+(changed ? ' → '+label(pet.to) : '')+
      (base ? ' · 힘민지 '+pet.mainPct+'% · 기본 공격력 '+pet.attackPct+'% 가정' : '');
    const stat = profile.values[3]+delta[3];
    const skill = proficiency(stat);
    if (!base) {
      const header = root.parentElement;
      const value = header.querySelector('[data-pet-stat]');
      const damage = header.querySelector('[data-pet-damage]');
      if (value) value.textContent = (delta[3] ? fmt(profile.values[3])+' → ' : '')+fmt(stat);
      if (damage) damage.textContent = '+'+fmt(skill.damage)+'%'+(delta[3] ? ' (예상)' : '');
    }
    const effect = delta[3] && !base && root.querySelector('#opt-support')
      ? ' · 아군 공격력 강화 +'+fmt(skill.allyBuff)+'%' : '';
    box.querySelector('[aria-live]').textContent = STAT_NAMES.map((n,i) =>
      n+' '+(profile.values[i]+delta[i]).toLocaleString('ko-KR')).join(' · ')+effect+
      (base && changed ? (Number.isFinite(base.orb) ? ' · 예상 전투력 '+base.power.toLocaleString('ko-KR') : ' · 보주 점수 미확인') : '');
    shown = pet;
  }
  box.onchange = () => {
    const from = field('from').value;
    const to = field('to').value;
    const next = {...shown,from:from==='unknown'?null:from,to:to==='api'||from==='unknown'?null:to};
    if (base) {
      next.mainPct = Number(field('mainPct').value);
      next.attackPct = Number(field('attackPct').value);
    }
    if (setPetSettings(data,next)) recalculate();
    sync();
  };
  box.addEventListener('pet-resume', () => {
    const next = petSettings(data);
    if (Object.keys(next).some(k=>next[k]!==shown[k])) {
      recalculate();
      sync();
    }
  });
  sync();
  return sync;
}
