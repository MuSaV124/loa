import { phaseEstimate, phaseComparison, scrollTargets } from './scroll-model.js';
import { scrollParts, scrollPrice } from './scroll-quotes.js';
import { injectionCost, cost } from './upgrade.js';
import { fmt } from './view-helpers.js';

const gold = n => n==null ? '시세 미확인' : fmt(Math.round(n))+' G';
const number = n => n.toLocaleString('ko-KR',{maximumFractionDigits:1});

export const phaseControls = `
  <label>목표 위상<select class="infMode">
    <option value="next">다음 위상까지</option>
    <option value="recreate">1 → 현재 위상</option>
    ${Array.from({length:10},(_,i)=>'<option value="'+(i+2)+'">'+(i+2)+'위상까지</option>').join('')}
  </select></label>
  <label>주문서<select class="phRank">
    <option value="0">최저 비용 자동</option>
    ${scrollTargets.map(({phase},i)=>'<option value="'+(i+1)+'">'+(i+1)+'등급 · '+phase+'위상</option>').join('')}
  </select></label>`;

export const phaseLabels = `<div class="phGrid phLabels"><span>부위</span><span>위상 변화</span>
  <span>직접 주입</span><span>주문서 구매</span><span>사용 후 주입</span><span>주문서 포함 합계</span><span>직접 주입 대비</span></div>`;

function delta(value) {
  if (!Math.round(value)) return '<b>비용 동일</b>';
  return value>0 ? '<b class="phSave">'+gold(value)+' 절약</b>'
    : '<b class="phMore">'+gold(-value)+' 추가</b>';
}

export function drawPhase(panel,slots,mode,prices,market) {
  const rank=Number(panel.querySelector('.phRank').value);
  const intro=mode==='recreate' ? '1위상에서 현재 위상까지 계산합니다.' :
    mode==='next' ? '현재보다 한 단계 이상 올리는 비용입니다.' : '현재부터 '+mode+'위상까지 계산합니다.';
  panel.querySelector('.infHint').textContent = intro+' 경험치 0 · 변성 미사용 기준입니다. '+
    (rank ? '선택한 등급의 최저가를 사용합니다.' : '시작 위상보다 높은 주문서 중 구매비와 남은 주입비의 합이 가장 낮은 것을 고릅니다.');
  const unit=cost(injectionCost(1,false),prices);
  let total=0, attempts=0, count=0, compared=0, savings=0, difference=0, pending=false;
  panel.querySelector('.infRows').innerHTML=slots.map(({type,label,item,relic,art})=>{
    const plan=phaseEstimate(item?.phase,mode);
    const {start,goal,attempts:n,cap,reason}=plan;
    const piece='<div class="infPiece">'+art+'<b>'+label+'</b></div>';
    if (reason) return '<div class="phGrid">'+piece+'<small class="infUnknown">'+reason+'</small></div>';
    const direct=n===0 ? 0 : cost(injectionCost(n,relic),prices);
    attempts+=n;
    count++;
    if (direct==null) total=null;
    else if (total!=null) total+=direct;
    const base=`${piece}
      <span>${n ? start+' → '+goal+'위상' : start+'위상'}<small>최대 ${number(cap)}회</small></span>
      <span><em>직접 주입</em><strong>${n ? gold(direct) : '달성 완료'}</strong>
      <small>평균 ${number(n)}회 · 마력핵 ${number(n*10)}개</small></span>`;
    let message='';
    if (!n) message='추가 비용 없음';
    else if (!scrollParts.includes(type)) message='주문서 비교 대상 외';
    else if (!rank && start>=9) message='상승 주문서 없음';
    else if (!market) {
      pending=market===undefined;
      message=pending ? '주문서 조회 중…' : '주문서 시세 미확인';
    }
    const best=message ? {reason:message} : phaseComparison(plan,unit,
      scrollTargets.map((_,i)=>scrollPrice(market,type,i+1)),rank);
    if (best.reason) return '<div class="phGrid">'+base+'<small class="phNone">'+best.reason+'</small></div>';
    compared++;
    difference+=best.difference;
    savings+=Math.max(0,best.difference);
    const flag=best.phase<start ? '위상 하락' : best.phase===start ? '위상 동일' : best.phase>goal ? '목표 초과' : '';
    return `<div class="phGrid">
      ${base}
      <span><em>주문서 구매</em>${gold(best.price)}<small>${best.rank}등급 · ${best.phase}위상</small></span>
      <span><em>사용 후 주입</em>${gold(best.extra)}<small>${best.remaining.attempts ? '평균 '+number(best.remaining.attempts)+'회' : '즉시 달성'}</small></span>
      <span><em>주문서 포함 합계</em><strong>${gold(best.total)}</strong>
        <small>${best.phase>=goal ? best.phase+'위상 도달' : best.phase+' → '+goal+'위상'}</small></span>
      <span><em>직접 주입 대비</em>${delta(best.difference)}${flag ? '<small class="phMore">'+flag+'</small>' : ''}</span>
    </div>`;
  }).join('');
  const all=panel.querySelector('.infTotal');
  if (!count) {
    all.textContent='확인된 위상이 없습니다.';
    return;
  }
  const direct=(count===slots.length ? '전체' : count+' / '+slots.length+'칸 부분 합계')+' 직접 주입';
  all.innerHTML=`<div><small>${direct} · 평균 ${number(attempts)}회</small><b>${gold(total)}</b></div>`+
    (compared ? `<div><small>주문서 ${compared}장 사용 시 총비용</small><b>${gold(total==null ? null : total-difference)}</b></div>
      <div><small>직접 주입 대비 차액</small>${delta(difference)}</div>
      <div><small>저렴한 부위만 사용 시 절약액</small><b class="phSave">${gold(savings)}</b></div>`
      : pending ? '<small>주문서 시세 조회 중…</small>' : '<small>주문서 차액을 계산할 수 있는 부위가 없습니다.</small>');
}
