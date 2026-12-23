import { STAT_NAMES,optimizerProfile,rankStats } from './stat-optimizer.js';

const esc = value => String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const fmt = n=>n.toLocaleString('ko-KR',{maximumFractionDigits:2});
const delta = factor => (factor>1.00000001?'+':'')+fmt(100*(factor-1))+'%';
const field = (id,label,value,max=100,min=0) => '<label>'+label+'<input type="number" id="opt-'+id+'" min="'+min+'" max="'+max+'" step="any" value="'+value+'"></label>';
const group = text => '<div class="p2Inputs">'+text+'</div>';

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
    '<div id="opt-support">'+group(field('attackUptime','현재 공증 가동률 (%)',100)+field('identity','아이덴티티 기여 비중 (%)',0)+field('identityUptime','현재 아이덴티티 가동률 (%)',''))+
    '<p class="hint">'+(m.buff ? '현재 공격 버프 기여 중 아이덴티티의 비중과 가동률을 입력하면 특화도 재분배합니다. 비중 0%는 현재 특화를 유지하고 공증만 비교합니다.' : '특화의 파티 버프 효율을 확인할 수 없어 현재 특화를 유지하고 공증만 비교합니다.')+
    ' 가동률은 최대 100%로 제한합니다. 회복·보호막·낙인은 제외합니다.</p></div>'+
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
  get('identity').disabled=!m.buff;
  const draw=()=>{
    const role=get('role').value, dealer=role==='dealer', effect=Number(get('effect').value);
    get('dealer').hidden=!dealer;
    get('support').hidden=dealer;
    get('identityUptime').disabled=!num('identity');
    get('shareBox').hidden=effect<0;
    const result=rankStats(m,{role,effect,share:num('share'),extra:num('extra'),critical:num('critical'),rotation:num('rotation'),
      identity:num('identity'),attackUptime:num('attackUptime'),identityUptime:num('identityUptime'),
      minimum:STAT_NAMES.map((_,i)=>num('min'+i)),step:STAT_NAMES.map((_,i)=>num('step'+i))});
    const out=get('results');
    if(result.reason){out.textContent=result.reason;return;}
    const top=result.rows[0];
    const labels=dealer?['치명·기량','특화 지분','쿨타임']:['공증','아이덴티티'];
    const fixed=dealer?effect<0:!num('identity');
    out.innerHTML='<h3>이론 TOP '+result.rows.length+' · '+(dealer?'기대 피해':'공격 버프 기여')+'</h3>'+
      '<p class="hint">'+fmt(result.count)+'개 비교 · '+(result.rank?'현재 '+fmt(result.rank)+'위':'현재 배분은 조건 밖')+(fixed?' · 특화 고정':'')+'</p>'+
      '<div class="p2Table"><table><thead><tr><th>순위</th>'+STAT_NAMES.map(n=>'<th>'+n+'</th>').join('')+'<th>현재 대비</th></tr></thead><tbody>'+
      result.rows.map((r,i)=>'<tr><td>'+(i+1)+(r.distance?'':' · 현재')+'</td>'+r.allocation.map(p=>'<td>'+p+'</td>').join('')+'<td>'+delta(r.score)+'</td></tr>').join('')+
      '</tbody></table></div><p class="hint">1위 예상 특성 · '+STAT_NAMES.map((n,i)=>n+' '+fmt(top.stats[i])).join(' / ')+'</p>'+
      '<div class="p2Tags">'+top.parts.map((p,i)=>!dealer&&i===1&&fixed?'':'<span>'+labels[i]+' '+delta(p)+'</span>').join('')+'</div>'+
      (!dealer&&!fixed?'<p class="hint">공증과 아이덴티티의 현재 기여 비중으로 가중 평균합니다. 아이덴티티 가동률은 쿨타임과 '+(m.gauge?'게이지 획득량을 반영합니다.':'기존 획득량을 사용합니다.')+'</p>':'');
  };
  root.oninput=draw;
  draw();
}
