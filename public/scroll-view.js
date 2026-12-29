import { marketPrice } from './market-price.js';
import { MATERIALS, VERSION } from './part2-rules.js';
import { scrollTargets, scrollEstimate } from './scroll-model.js';

const parts = ['목걸이','귀걸이','반지'];
const fmt = value => Math.round(value).toLocaleString('ko-KR');
const gold = value => fmt(value)+' G';
const compact = value => value < 10000 ? gold(value) :
  (value/10000).toLocaleString('ko-KR',{maximumFractionDigits:2})+'만 G';
const nameOf = (rank,part) => rank+'등급 '+part+' 마력 주입 주문서';
const clock = value => new Date(value).toLocaleString('ko-KR',{
  timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'
});
async function quotes(force) {
  const query = new URLSearchParams({mode:'part2',kind:'scroll',v:VERSION+'-2'});
  if (force) query.set('force','1');
  const res = await fetch('/api/market-prices?'+query);
  const data = await res.json();
  if (!res.ok || !data.ok || data.apiVersion !== VERSION || !Array.isArray(data.items))
    throw Error('주문서 시세 조회 실패');
  const prices = new Map();
  for (const item of data.items) {
    if (!Number.isFinite(item.price) || item.price<=0 || item.bundleCount!==1) continue;
    const name = item.name.replace(/\s/g,'');
    if ((prices.get(name)?.price ?? Infinity) > item.price) prices.set(name,item);
  }
  return {prices,updatedAt:data.updatedAt};
}

export function mountScrollMarket(root,data) {
  const panel = document.createElement('div');
  root.replaceChildren(panel);
  const gear = data?.part2?.gear || [];
  const slots = parts.flatMap(part=>{
    const items = gear.filter(g=>g.type===part);
    return (items.length ? items : [{}]).map((item,i)=>({
      part, phase:item.phase, label:part+(items.length>1?' '+(i+1):'')
    }));
  });
  panel.innerHTML = `
    <div class="scHead"><h3>주문서 vs 직접 주입</h3><button type="button">시세 갱신</button></div>
    <div class="scFields">
      <label>장신구<select id="scSlot">${slots.map((slot,i)=>'<option value="'+i+'">'+slot.label+'</option>').join('')}</select></label>
      <label>현재 위상<select id="scPhase">${Array.from({length:11},(_,i)=>'<option value="'+(i+1)+'">'+(i+1)+'위상</option>').join('')}</select></label>
      <label>변성<select id="scReroll"><option value="0">주입만</option><option value="3">주입당 최대 3회</option></select></label>
    </div>
    <p class="hint" role="status"></p>
    <div class="scRows"></div>
    <details><summary>직접 주입 계산 기준</summary>
      <p class="hint">같은 부위의 1~5등급 최저가를 거래 가능 횟수 구분 없이 비교합니다. 주문서 사용 시 기존 옵션이 교체되고 위상 경험치가 초기화됩니다.</p>
      <p class="hint">목표 등급 이상을 줄 순서와 무관하게 인정합니다. 피해는 같은 등급 이상의 위력으로 대체할 수 있고 최하급 줄은 제외합니다. 지원 옵션에도 같은 기준을 씁니다.</p>
      <p class="hint">현재 위상 경험치 0, 목표 옵션 미보유 기준입니다. 한 번에 1,000 G와 장신구 마력핵 10개를 씁니다. 옵션과 위상 상승은 독립으로 가정하며, 옵션이 먼저 나오면 저장하고 남은 위상을 올립니다.</p>
      <p class="hint">최대 3회 변성은 제어기가 충분하다고 가정합니다. 목표 달성 확률이 같으면 제어기를 적게 쓰는 변성을 택합니다. 성공했거나 남은 횟수로 달성이 불가능하면 멈춥니다. 변성 1회에 제어기 1개가 들며 골드에는 포함하지 않습니다.</p>
    </details>`;
  const slot = panel.querySelector('#scSlot'), phase = panel.querySelector('#scPhase');
  const reroll = panel.querySelector('#scReroll'), rows = panel.querySelector('.scRows');
  const button = panel.querySelector('button'), status = panel.querySelector('[role=status]');
  let market, core;
  function draw() {
    const {part} = slots[slot.value];
    const start = Number(phase.value);
    const unit = core?.item?.price/core?.item?.bundleCount;
    const cost = unit > 0 ? 1000+10*unit : null;
    const useControllers = reroll.value === '3';
    rows.innerHTML = '<div class="scGrid scLabels"><span>'+part+' 주문서</span><span>구매 최저가</span><span>직접 주입 기댓값</span><span>예상 제어기</span><span>골드 기준 추천</span></div>' +
      scrollTargets.map(({phase:target,text},i)=>{
        const rank = i+1;
        const item = market?.prices.get(nameOf(rank,part).replace(/\s/g,''));
        const estimate = scrollEstimate(rank,start,Number(reroll.value));
        const alternate = scrollEstimate(rank,start,useControllers ? 0 : 3);
        const direct = cost ? Math.round(estimate.attempts*cost) : null;
        const price = item?.price;
        const diff = direct && price ? direct-price : null;
        const warning = start>target;
        const decision = warning ? '위상 하락' : diff===null ? '비교 보류' :
          diff>0 ? '주문서 구매' : diff<0 ? '직접 주입' : '비용 동일';
        const badge = warning || !diff ? '' : diff>0 ? 'buy' : 'roll';
        return `<details class="scRow"><summary class="scGrid">
          <span class="scTarget"><strong>${rank}등급 · ${target}위상</strong><small>${text}</small></span>
          <span><small>구매 최저가</small>${price ? compact(price) : market ? '매물 없음' : '시세 미확인'}</span>
          <span><small>직접 주입</small>${direct ? compact(direct) : '시세 미확인'}</span>
          <span class="scControllers"><small>예상 제어기</small>${useControllers ? estimate.conversions.toFixed(1) : '0'}개</span>
          <span class="scDecision ${badge}"><b>${decision}</b>${!warning && diff ? '<small>'+compact(Math.abs(diff))+' 절약</small>' : ''}</span>
        </summary><div class="scNote">
          ${warning ? '<strong>주문서 사용 시 '+start+' → '+target+'위상으로 낮아집니다.</strong><br>' : ''}
          구매 ${price ? gold(price) : '—'} · 직접 주입 ${direct ? gold(direct) : '—'}<br>
          주입당 목표 옵션 확률 ${(estimate.probability*100).toFixed(5)}% · 평균 주입 ${estimate.attempts.toFixed(1)}회
          ${estimate.conversions ? ' · 평균 변성 '+estimate.conversions.toFixed(1)+'회' : ''}
          <br>옵션만 평균 ${estimate.optionOnly.toFixed(1)}회 · 위상만 평균 ${estimate.phaseOnly.toFixed(1)}회 · 동시 진행분은 한 번만 계산
          <br>${useControllers ? '주입만' : '최대 3회 변성'} 선택 시 · ${cost ? gold(alternate.attempts*cost) : '시세 미확인'} · 제어기 평균 ${alternate.conversions.toFixed(1)}개
        </div></details>`;
      }).join('');
  }
  slot.onchange = () => {
    const value = slots[slot.value].phase;
    phase.value = Number.isInteger(value) && value>=1 && value<=11 ? value : 1;
    draw();
  };
  phase.onchange = draw;
  reroll.onchange = () => { if (!button.disabled) updateStatus(); draw(); };
  async function refresh(force) {
    button.disabled = true;
    status.textContent = '주문서와 장신구 마력핵 최저가 조회 중…';
    const [scrollResult,coreResult] = await Promise.allSettled([quotes(force),marketPrice(MATERIALS[6],force)]);
    if (!panel.isConnected) return;
    market = scrollResult.value;
    core = coreResult.value;
    updateStatus();
    button.disabled = false;
    draw();
  }
  function updateStatus() {
    const time = [market,core].map(x=>Date.parse(x?.updatedAt)).filter(Number.isFinite);
    status.textContent = [
      !market && '주문서 조회 실패',
      core?.item ? '장신구 마력핵 개당 '+gold(core.item.price/core.item.bundleCount) : '마력핵 시세 미확인',
      time.length && clock(Math.min(...time))+' 기준',
      reroll.value === '3' ? '제어기 충분 가정 · 골드 환산 제외' : '제어기 미사용'
    ].filter(Boolean).join(' · ');
  }
  button.onclick = ()=>refresh(true);
  slot.onchange();
  refresh(false);
}
