import { STAT_NAMES,optimizerProfile,rankStats,rankSupport } from './stat-optimizer.js';

const esc = value => String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const fmt = n=>n.toLocaleString('ko-KR',{maximumFractionDigits:2});
const delta = factor => (factor>1.00000001?'+':'')+fmt(100*(factor-1))+'%';
const field = (id,label,value,max=100,min=0) => '<label>'+label+'<input type="number" id="opt-'+id+'" min="'+min+'" max="'+max+'" step="any" value="'+value+'"></label>';
const group = text => '<div class="p2Inputs">'+text+'</div>';

const effectNames = ['공증','아덴','낙인'];

function rankingTable(result) {
  return '<div class="p2Table"><table><thead><tr><th>순위</th>'+STAT_NAMES.map(n=>'<th>'+n+'</th>').join('')+'<th>현재 대비</th></tr></thead><tbody>'+
    result.rows.map((r,i)=>'<tr><td>'+(i+1)+(r.distance?'':' · 현재')+'</td>'+r.allocation.map(p=>'<td>'+p+'</td>').join('')+'<td>'+delta(r.score)+'</td></tr>').join('')+
    '</tbody></table></div><p class="hint">1위 예상 특성 · '+STAT_NAMES.map((n,i)=>n+' '+fmt(result.rows[0].stats[i])).join(' / ')+'</p>';
}

function supportPanel(result, theoretical) {
  const title = theoretical ? '이론상 최대 효율' : '실측 기반';
  const caption = theoretical
    ? '모든 배분에서 세 효과가 100% 적용될 때의 상한입니다. 신속이 낮으면 실전에서 유지하기 어렵습니다.'
    : '입력한 유효율을 기준으로 신속과 게이지 획득량에 따른 변화를 추정합니다.';
  const heading = '<h3>'+title+' TOP '+(result.rows.length || 5)+'</h3>';
  const open = '<div class="optRanking" id="opt-'+(theoretical?'theoretical':'measured')+'">';
  if (result.reason) return open+heading+'<p class="hint">'+esc(result.reason)+'</p></div>';
  const top=result.rows[0];
  const status = fmt(result.count)+'개 비교 · '+(result.rank?'현재 '+fmt(result.rank)+'위':'현재 배분은 조건 밖');
  const contributions = top.parts.map((v,i)=>effectNames[i]+' '+delta(1+(v-result.rates[i])/(result.rates[0]+result.rates[1]+result.rates[2]))+'p');
  return open+heading+'<p class="hint">'+caption+'</p>'+
    '<div class="optSummary"><strong>'+delta(top.score)+'</strong><small>'+status+'</small></div>'+
    rankingTable(result)+
    (theoretical?'':'<p class="hint">1위 예상 유효율</p><div class="p2Tags">'+top.efficiencies.map((v,i)=>'<span>'+effectNames[i]+' '+fmt(v)+'%</span>').join('')+'</div>')+
    '<p class="hint">1위 지수 변화 기여분 · '+contributions.join(' / ')+'</p></div>';
}

export function mountOptimizer(root,data) {
  const m=optimizerProfile(data);
  if (!m) {
    root.innerHTML='<h2>전투 특성 최적화</h2><p class="hint">네 특성 수치와 32P 배분이 모두 필요합니다. 게임 내 아크 패시브를 저장하고 캐릭터를 갱신해 주세요.</p>';
    return;
  }
  root.innerHTML='<h2>전투 특성 최적화 <small>'+esc(m.job)+' · '+esc(m.style)+'</small></h2>'+
    '<div class="p2Tiles">'+STAT_NAMES.map((name,i)=>'<div><small>'+name+' · 현재 '+fmt(m.values[i])+'</small><strong>'+m.points[i]+' P</strong></div>').join('')+'</div>'+
    '<label>분석 역할<select id="opt-role"><option value="dealer">딜러 · 기대 피해</option><option value="support">서포터 · 공격 버프 기여</option></select></label>'+
    '<div id="opt-dealer">'+group(field('extra','추가 치적 (%p)',0,1000)+field('critical','치명타 피해 (%)',200,2000,100)+field('rotation','쿨타임 활용률 (%)',100))+
    '<label>특화 적용 효과<select id="opt-effect"><option value="-1">현재 특화 고정</option>'+
    m.damage.map((x,i)=>'<option value="'+i+'">'+esc(x.text)+'</option>').join('')+'</select></label>'+
    '<div id="opt-shareBox">'+field('share','해당 효과를 받는 현재 피해 지분 (%)','')+'</div>'+
    '<p class="hint">추가 치적은 특성 외 효과만 입력하세요. 쿨타임 활용률 100%는 대기시간마다 즉시 시전, 0%는 단발 피해 기준입니다. 특화 효과를 고르지 않으면 현재 특화 포인트를 유지합니다. 툴팁에는 다른 스타일의 효과도 포함될 수 있으므로 현재 사용하는 효과만 선택하세요.</p></div>'+
    '<div id="opt-support"><p class="hint">전투 분석기에서 같은 전투의 유효율 세 가지를 입력하세요. 입력 전에도 이론 순위를 볼 수 있습니다.</p>'+
    group(field('attackEfficiency','공증 유효율 (%)','')+field('identityEfficiency','아덴 유효율 (%)','')+field('brandEfficiency','낙인 유효율 (%)',''))+
    '<p class="hint">현재 대비는 세 효과의 종합 지수 변화입니다. 실제 파티 피해 증가율과 차이가 있습니다.</p>'+
    '<details><summary>두 순위의 계산 기준</summary>'+
    '<p class="hint">현재 세팅에서 공증·아덴·낙인이 각각 100% 적용될 때의 기여를 1씩으로 둡니다. 각 효과의 유효율에 강도 변화를 곱해 합산한 뒤 같은 조건의 현재 배분과 비교합니다. 실제 버프별 피해 기여 비중은 알 수 없어 동일한 기준을 씁니다.</p>'+
    '<p class="hint">기량은 공증 강도, 특화는 아덴 강도에 반영합니다. 실측 기반 비교에서는 시전 빈도 변화에 비례해 세 유효율을 조정하고 아덴에만 게이지 획득량 변화를 추가합니다. 최대 100%이며 낙인 강도는 유지합니다.</p>'+
    '<p class="hint">이론 순위에서는 시전 빈도와 무관하게 세 유효율을 모두 100%로 고정합니다. 특화와 기량이 같은 배분 중에서는 신속이 가장 높은 조합을 표시합니다. 회복, 보호막, 효과 중첩과 딜 타이밍은 제외합니다.</p></details></div>'+
    '<details><summary>최소 포인트와 1P당 증가량 설정</summary>'+
    group(STAT_NAMES.map((name,i)=>field('min'+i,name+' 최소 P',0,16)).join(''))+
    group(STAT_NAMES.map((name,i)=>field('step'+i,name+' 증가량',100,1000,1)).join(''))+
    '<p class="hint">기본 1P당 100입니다. 펫 등으로 변동 폭이 다르면 게임 내 1P 차이를 입력하세요.</p></details>'+
    '<details><summary>캐릭터 특화 툴팁</summary>'+(m.spec.map(s=>'<p class="hint">'+esc(s.text)+'</p>').join('')||'<p>확인된 효과 없음</p>')+'</details>'+
    '<div id="opt-results" aria-live="polite"></div>'+
    '<p class="hint">32P · 각 최대 16P. 현재 특성 외 수치는 유지하고 치명·신속·선택한 특화 효과는 현재 툴팁에 비례한다고 가정합니다. 기량은 공지 기준입니다. 마나, 시전 시간, 게이지 임계점과 직업별 연계는 포함하지 않은 이론 비교입니다.</p>';
  const get = id=>root.querySelector('#opt-'+id);
  const num = id=>get(id).valueAsNumber;
  get('role').value=m.role;
  const out=get('results');
  const draw=()=>{
    const role=get('role').value, dealer=role==='dealer', effect=Number(get('effect').value);
    get('dealer').hidden=!dealer;
    get('support').hidden=dealer;
    get('shareBox').hidden=effect<0;
    const common = {minimum:STAT_NAMES.map((_,i)=>num('min'+i)),step:STAT_NAMES.map((_,i)=>num('step'+i))};
    if (!dealer) {
      const {measured,theoretical}=rankSupport(m,{...common,attackEfficiency:num('attackEfficiency'),
        identityEfficiency:num('identityEfficiency'),brandEfficiency:num('brandEfficiency')});
      const warning = !m.buff || !m.values[1] ? '특화의 아덴 강화 효과를 확인할 수 없어 현재 특화 포인트를 고정했습니다.' :
        !m.gauge ? '게이지 획득량 툴팁이 없어 아덴 유효율에 시전 빈도 변화만 반영합니다.' : '';
      out.innerHTML=(warning?'<p class="hint">'+warning+'</p>':'')+
        '<div class="optRankings">'+supportPanel(measured,false)+supportPanel(theoretical,true)+'</div>';
      return;
    }
    const result=rankStats(m,{...common,role,effect,share:num('share'),extra:num('extra'),critical:num('critical'),rotation:num('rotation')});
    if(result.reason){out.textContent=result.reason;return;}
    const labels=['치명·기량','특화 지분','쿨타임'];
    out.innerHTML='<h3>이론 TOP '+result.rows.length+' · 기대 피해</h3>'+
      '<p class="hint">'+fmt(result.count)+'개 비교 · '+(result.rank?'현재 '+fmt(result.rank)+'위':'현재 배분은 조건 밖')+(effect<0?' · 특화 고정':'')+'</p>'+
      rankingTable(result)+
      '<div class="p2Tags">'+result.rows[0].parts.map((p,i)=>'<span>'+labels[i]+' '+delta(p)+'</span>').join('')+'</div>';
  };
  root.oninput=draw;
  draw();
}
