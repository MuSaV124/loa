import { effectRanks, accessoryOrder, gearIcon } from './character-view.js';
import { marketPrice } from './market-price.js';
import { MATERIALS } from './part2-rules.js';
import { optionEstimate, scrollTargets } from './scroll-model.js';
import { injectionCost, cost } from './upgrade.js';
import { phaseControls, phaseLabels, drawPhase } from './phase-view.js';
import { scrollQuotes } from './scroll-quotes.js';
import { fmt, expectedGold as gold } from './view-helpers.js';

const number = n => n.toLocaleString('ko-KR',{maximumFractionDigits:1});
const cores = [MATERIALS[6], MATERIALS[5]];

export function mountInfusion(root, phasePanel, data) {
  const slots = accessoryOrder.map((type,i,order)=>{
    const index = i - order.indexOf(type);
    const item = data.part2.gear.filter(x=>x.type===type)[index];
    const raw = data.equipment?.filter(x=>x.Type===type)[index];
    const label = type + (order.lastIndexOf(type) === order.indexOf(type) ? '' : ' '+(index+1));
    return {type, label, item, art:gearIcon(raw,item,label), ranks:effectRanks(raw?.Tooltip).infusion, relic:['성물','인장'].includes(type)};
  });
  const prices = {};
  let market, requested=false, requestId=0;
  function renderPanel(panel,isPhase) {
    const control = isPhase
      ? phaseControls
      : `<label>계산 기준<select class="infMode">
          <option value="recreate">현재 위력·피해 재현</option>
          ${scrollTargets.map((_,i)=>'<option value="'+(i+1)+'">'+(i+1)+'등급 옵션</option>').join('')}
        </select></label>
        <label>변성<select class="infRoll"><option value="0">주입만</option><option value="3">주입당 최대 3회</option></select></label>`;
    const rules = isPhase
      ? '경험치 0부터 변성 없이 주입합니다. 각 단계의 즉시 상승 확률과 경험치가 가득 차는 횟수를 적용하고, 단계별 평균을 더합니다. 최대 주입은 즉시 상승이 한 번도 없을 때 필요한 횟수입니다. 목걸이·귀걸이·반지는 기존 거래소 비교표의 등급별 위상(1~5등급 순으로 9·8·7·5·3)을 가정합니다. 각 칸에 주문서 한 장의 현재 최저가를 적용하고 목표 이상이면 추가 주입비는 0 G입니다. 중복 부위는 같은 단가를 적용하며 실제 매물 수량은 반영하지 않습니다.'
      : '스킬 위력·피해와 해당 지원 옵션을 계산하며 최하급 줄은 제외합니다. 순서와 무관하게 한 줄은 한 번만 씁니다. 피해는 같은 등급 이상의 위력으로 대체할 수 있고, 위력은 피해로 대체할 수 없습니다. 변성은 목표 달성 확률을 높일 때만 사용하며 제어기 가격은 제외합니다.';
    panel.innerHTML = `
      <div class="infHeader"><h2>${isPhase?'위상 상승':'마력 주입 옵션'} 기댓값</h2>${control}</div>
      <p class="infHint"></p>
      <div class="infTotal" role="status"></div>
      ${isPhase ? '<p class="phWarning">주문서를 사용하면 기존 옵션이 교체되고 위상 경험치가 초기화됩니다. 옵션 가치는 차액에서 제외합니다. 주문서 비교 대상이 아닌 부위는 총비용에 직접 주입으로 반영합니다.</p>'+phaseLabels :
        '<div class="infGrid infLabels"><span>부위</span><span>현재 옵션</span><span>평균 주입</span><span>마력핵</span><span>제어기</span><span>예상 비용</span></div>'}
      <div class="infRows"></div>
      <div class="infQuote"><small></small><button type="button">시세 갱신</button></div>
      <details><summary>계산 기준과 제외 항목</summary>
        <p>${rules}</p>
        <p>주입당 마력핵 10개와 장신구 1,000 G 또는 보구(인장·성물) 3,000 G를 적용합니다. 시세가 없으면 골드 합계를 보류하며, 합계는 반올림 전 값으로 계산합니다.</p>
        <p>같은 주입으로 옵션 획득과 위상 상승이 함께 진행되므로 두 탭의 비용을 더하면 중복될 수 있습니다.</p>
      </details>`;
    const get = name=>panel.querySelector('.inf'+name);
    const mode=get('Mode'), roll=get('Roll'), refresh=get('Quote').querySelector('button');
    const status=get('Quote').querySelector('small');
    function draw() {
      const choice=Number(mode.value) || mode.value;
      if (isPhase) return drawPhase(panel,slots,choice,prices,market);
      const rerolls=Number(roll.value);
      panel.classList.toggle('infNoRoll',!rerolls);
      get('Hint').textContent = (choice==='recreate'
        ? '현재 스킬 위력·피해 등급 이상을 다시 얻는 평균 비용입니다. 최하급과 다른 옵션은 제외합니다.'
        : scrollTargets[choice-1].text+' 이상을 목표로 합니다. 이미 충족한 부위는 추가 비용이 없습니다.')
        +(rerolls?' 제어기 비용은 제외합니다.':'');
      let total=0, count=0, attempts=0;
      get('Rows').innerHTML = slots.map(({label,item,ranks,relic,art})=>{
        const piece='<div class="infPiece">'+art+'<b>'+label+'</b></div>';
        const result=optionEstimate(item,ranks,choice,rerolls);
        const {reason,options,attempts:n,conversions}=result;
        if (reason) return '<div class="infGrid">'+piece+'<small class="infUnknown">'+reason+'</small></div>';
        const current = options.map(({type,rank})=>
          '<span class="xpEffect" data-rank="'+rank+'">'+type+' '+rank+'</span>'
        ).join(' · ');
        const value=n===0 ? 0 : cost(injectionCost(n,relic),prices);
        count++;
        attempts+=n;
        if (value==null) total=null;
        else if (total!=null) total+=value;
        return `<div class="infGrid">
          ${piece}<span class="infOptions">${current || '대상 옵션 없음'}</span>
          <span>${number(n)}회</span>
          <span><small>마력핵 </small>${number(n*10)}개</span>
          <span><small>제어기 </small>${number(conversions)}개</span>
          <strong>${n ? gold(value) : '달성 완료'}</strong>
        </div>`;
      }).join('');
      get('Total').innerHTML = count
        ? (count===slots.length ? '전체 합계' : count+' / '+slots.length+'칸 부분 합계')+' · 평균 '+number(attempts)+'회 · '+gold(total)
        : '계산 가능한 옵션이 없습니다.';
    }
    mode.onchange=draw;
    if (roll) roll.onchange=draw;
    if (isPhase) panel.querySelector('.phRank').onchange=draw;
    refresh.onclick=()=>update(true);
    draw();
    return {refresh,status,draw};
  }

  const panels=[renderPanel(root,false),renderPanel(phasePanel,true)];
  async function update(force) {
    for (const {refresh,status} of panels) {
      refresh.disabled=true;
      status.textContent='마력핵 시세 조회 중…';
    }
    const [quotes]=await Promise.all([
      Promise.allSettled(cores.map(name=>marketPrice(name,force))),
      force && requested ? loadScrolls(true) : null,
    ]);
    const summary=cores.map((name,i)=>{
      const item=quotes[i].value?.item;
      prices[name]=item ? item.price/item.bundleCount : null;
      return name+' '+(item ? fmt(prices[name])+' G' : '미확인');
    }).join(' · ');
    for (const {refresh,status,draw} of panels) {
      status.textContent=summary;
      refresh.disabled=false;
      draw();
    }
  }
  async function loadScrolls(force) {
    const id=++requestId;
    requested=true;
    market=undefined;
    panels[1].draw();
    const result=await scrollQuotes(force).catch(()=>null);
    if (id!==requestId) return;
    market=result;
    panels[1].draw();
  }
  update(false);
  return () => {
    if (!requested) loadScrolls(false);
  };
}
