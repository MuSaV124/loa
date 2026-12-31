// Only the core option block carries point thresholds. Gems and previews
// elsewhere in the tooltip must not count as active core lines.
const clean = x=>String(x??'').replace(/<[^>]*>|&nbsp;/g,' ').replace(/\s+/g,' ').trim();
const key = x=>clean(x).replace(/\s/g,'').replace('볼텍스그라비티','볼텍스그래비티');
function lines(slot) {
  const point=Number(slot.Point);
  if(!Number.isInteger(point)||point<1||point>20) return [];
  try {
    const block=Object.values(JSON.parse(slot.Tooltip)).find(e=>clean(e?.value?.Element_000)==='코어 옵션');
    return [...clean(block?.value.Element_001).matchAll(/\[(\d+)P\]\s*(.*?)(?=\s*\[\d+P\]|$)/g)]
      .filter(m=>+m[1]<=point).map(m=>m[2].trim());
  } catch { return []; }
}

const categories={'일반 스킬':'[일반 스킬]','기력 스킬':'[기력 스킬]','충격 스킬':'[충격 스킬]','오의 스킬':'[오의]'};
function orderLine(text) {
  // Match the entire subject, never the tail of a timed or conditional buff.
  const hit=text.match(/^(?:(.+?)(?:이|가) )?치명타로 적중 시 (?:적에게 주는 )?피해(?:량이|가) ([\d.]+)% 증가한다\.$/);
  if(hit) return {target:hit[1]==='공격'?'':hit[1]??'',kind:'onCrit',value:+hit[2]};
  const mod=text.match(/^(?:(.+?)(?:의)? (?:(?:시전\s*속도가 [\d.]+% 증가하고,|피해량이 [\d.]+% ,) )?)?치명타 (피해량이|적중률이) ([\d.]+)% 증가한다\.$/);
  if(mod) return {target:mod[1]??'',kind:mod[2]==='적중률이'?'crit':'damage',value:+mod[3]};
  return null;
}

export function statGrid(slots) {
  const grid=[];
  for(const slot of Array.isArray(slots)?slots:[]) {
    const match=clean(slot?.Name).match(/^(질서|혼돈)의\s*([해달별])\s*코어\s*:\s*(.+)$/);
    if(!match) continue;
    const [,type,part,name]=match;
    const effects=[];
    for(const text of lines(slot)) {
      if(type==='질서') {
        const row=orderLine(text);
        if(row && Number.isFinite(row.value) && (!row.target || !/상태|효과|발동|보유|적용|동안|중첩/.test(row.target))) effects.push(row);
        continue;
      }
      const pattern={
        '현란한 공격':['onCrit',/(?:^|, )치명타 시 적에게 주는 피해가 ([\d.]+)% (?:추가로 )?증가한다\.$/],
        '부수는 일격':['crit',/^치명타 적중률이 ([\d.]+)% 증가/],
        '재빠른 공격':['damage',/(?:^|, )치명타 피해가 ([\d.]+)% 증가/],
      }[name];
      const value=pattern && Number(text.match(pattern[1])?.[1]);
      if(Number.isFinite(value)&&value>0) effects.push({target:'',kind:pattern[0],value});
    }
    if(effects.length) grid.push({name,index:type==='혼돈'?-1:'해달별'.indexOf(part),effects});
  }
  return grid;
}

export function selectedGrid(grid, catalog, code) {
  if(!catalog || !/^[123]{3}$/.test(code)) return grid;
  return grid?.filter(g=>g.index<0 || key(catalog.names[3*g.index+Number(code[g.index])-1])===key(g.name));
}

export function gridModifiers(grid, skill, tags) {
  const result={crit:0,damage:0,onCrit:[]};
  for(const core of grid??[]) {
    let onCrit=0;
    for(const {target,kind,value} of core.effects) {
      if(target) {
        if(!skill) continue;
        const meta=tags?.get(skill.name);
        const category=categories[target];
        if(key(target)!==key(skill.name) && !(category && category===(skill.category||meta?.category)) &&
            !(target==='차지 조작 스킬' && meta?.control==='차지')) continue;
      }
      if(kind==='onCrit') onCrit+=value;
      else result[kind]+=value;
    }
    // Increments on the same core form one source.
    if(onCrit) result.onCrit.push(onCrit);
  }
  return result;
}
