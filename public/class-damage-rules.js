// Distinct OpenAPI SkillType values observed in the 30-class armory sample.
export const SKILL_TYPE = Object.freeze({ regular: 0, hyperSkill: 1, awakening: 100, hyperAwakening: 101 });

// Scope conditions from the 2026-11-19 hotfix, notice 13601.
export const GLAIVIER_EVOLUTION_CORE = Object.freeze({
  name: '진화의 끝',
  skill: '적룡포',
  tripod: '진화하는 창술'
});

export function classCoreClauseAvailable(nodeName, clause, skillItems) {
  const rule = GLAIVIER_EVOLUTION_CORE;
  if (nodeName !== rule.name || !clause.includes(rule.tripod)) return true;
  return skillItems.some(skill => skill.name === rule.skill
    && skill.selectedTripods?.some(tripod => tripod.name === rule.tripod));
}

// Notice 13598 specifies a strike or a strike-dependent value in these
// tripods. The armory has no within-skill damage share for those strikes.
const PARTIAL_HIT_CRIT_TRIPODS = new Set([
  '진 용출권/작렬하는 주먹',
  '철량추/지면 강타',
  '절룡세/급소 강타',
  '사형 집행/급소 타격',
  '네이팜탄/급소 포격',
  '어퍼 슬래쉬/강력한 회오리',
  '댄싱 오브 스파인플라워/치명적인 꽃'
]);

export function tripodCritCoversPartialHits(skillName, tripodName) {
  return PARTIAL_HIT_CRIT_TRIPODS.has(`${skillName}/${tripodName}`);
}

// KR Part 2. Only read learned clauses with known scope. No passive from a different build.
export function statClassEffects(job, learned) {
  const find = name => learned.find(x=>x.name===name)?.text ?? '';
  const value = (text,re) => Number(text.match(re)?.[1] ?? 0);
  const result = { crit:0, speed:0, cooldown:0 };
  if (job==='브레이커') {
    result.critName='전면전';
    result.crit=value(find('전면전'),/^치명타 적중률이 ([\d.]+)% 증가/);
    result.speed=value(find('수라의 길'),/투기\s*:\s*이동속도가 ([\d.]+)% 증가/);
    const hit=find('치명적인 주먹').match(/수라결 기본 공격은 모든 치명타 발생 확률 1(?:\.0+)?%\s*당 적에게 주는 피해량이 ([\d.]+)% 증가.*최대 ([\d.]+)%/);
    if (hit) result.asura={name:'수라결 기본 공격',perCrit:+hit[1],cap:+hit[2]};
  }
  if (job==='가디언나이트') {
    result.critName='깨어나는 힘';
    result.crit=value(find('깨어나는 힘'),/(?:^|다\.)\s*치명타 적중률이 ([\d.]+)% 증가/);
  }
  if (job==='아르카나')
    result.cooldown=value(find('황제의 칙령'),/각성기를 제외한 스킬의 재사용 대기시간이 ([\d.]+)% 감소/);
  return result;
}

// Scope a comparison to the learned passive. A conditional line never sets a
// universal crit bonus. Shares come from combat records or explicit scenarios.
export function statScope(job,style,learned,identity,base,spec) {
  const text=name=>learned.find(row=>row.name===name)?.text??'';
  const read=(name,re)=>Number(text(name).match(re)?.[1]??0);
  function setCrit(name, pattern=/(?:^|다\.)\s*치명타 적중률이 ([\d.]+)% 증가/) {
    trait.critName=name;
    trait.crit=read(name,pattern);
  }
  const damage=name=>read(name,/치명타 피해(?:량이|가) ([\d.]+)% 증가/);
  const trait={...base,damage:0};
  const other=[];
  const group=(name,values={})=>({name,...values});
  const separate=(name,values={})=>group(name,{separate:true,...values});
  let scope=base.asura?separate(base.asura.name,base.asura):null;
  const row=style?.trim();
  if(job==='가디언나이트') {
    if(row==='드레드 로어') {
      setCrit('완전 연소');
      scope=group('일반 스킬',{category:'[일반 스킬]',damage:damage('할버드의 대가')});
    } else if(row==='업화의 계승자') scope=separate('인페르노 버스트');
  }
  if(job==='발키리' && row==='빛의 기사') {
    setCrit('연결되는 빛');
    const light=text('성검 개방').match(/발생 확률 1(?:\.0+)?%\s*당 적에게 주는 피해량이 ([\d.]+)%\s*,.*종언의 빛.*피해량이 ([\d.]+)% 증가.*각각 최대 ([\d.]+)%\s*,\s*([\d.]+)%/);
    if(light) {
      trait.perCrit=+light[1];trait.cap=+light[3];
      scope=separate('종언의 빛',{perCrit:+light[2],cap:+light[4]});
    }
  }
  if(job==='홀리나이트' && row==='심판자') trait.speed=read('신의 기사',/신의 기사\s*:\s*이동 속도가 ([\d.]+)% 증가/);
  if(job==='기공사') setCrit('무상진결');
  if(job==='스카우터') setCrit('코어 인챈트');
  if(job==='스트라이커') setCrit('체술 강화');
  if(job==='도화가') setCrit('회귀');
  if(job==='데모닉') setCrit('잠식 제어');
  if(job==='차원술사') setCrit('가속 강화');
  if(job==='배틀마스터' && row==='초심') {
    setCrit('공수래',/기본 치명타 적중률이 ([\d.]+)% 증가/);
    scope=group('일반 스킬',{damage:damage('치명적인 체술')});
  }
  if(job==='워로드' && row==='고독한 기사') {
    setCrit('정교함');
    const lance=text('건랜스 수련').match(/확률 1(?:\.0+)?%\s*당 랜스 스킬의 피해량이 ([\d.]+)% 증가.*최대 ([\d.]+)%/);
    if(lance) {
      scope=group('랜스 스킬',{perCrit:+lance[1],cap:+lance[2]});
      const bonus=read('선봉장의 함성',/^진격 태세 중 랜스 스킬의 치명타 피해량이 ([\d.]+)% 증가/);
      if(bonus) other.push(group('진격 태세 중 랜스 스킬',{perCrit:scope.perCrit,cap:scope.cap,damage:bonus}));
    }
  }
  if(job==='워로드' && row==='전투 태세') scope=group('방어 태세 중 일반 스킬',{crit:read('전술 훈련',/방어 태세 중에는 ([\d.]+)% 증가/)});
  if(job==='디스트로이어' && row==='분노의 망치') {
    const core=(n,key)=>read(n,new RegExp('코어 당 치명타 '+key+' ([\\d.]+)% 증가'));
    scope=group('해방 스킬 · 코어 3개',{crit:3*core('날카로운 해머','적중률이'),damage:3*core('분노의 망치','피해가')});
    const mode=text('중력 변환').match(/중력 해방 모드일 때.*모든 치명타 발생 확률 1(?:\.0+)?% 당 피해량이 ([\d.]+)% 증가.*최대 ([\d.]+)%/);
    if(mode) other.push(group('중력 해방 중 공격',{perCrit:+mode[1],cap:+mode[2]}));
  }
  if(job==='기상술사' && row==='질풍노도') {
    trait.asToDamage=read('기민함',/기본 공격 속도 증가량 %의 ([\d.]+)%/);
    trait.msToCrit=read('기민함',/기본 이동 속도 증가량 %의 ([\d.]+)%/);
  }
  if(job==='블래스터' && row==='포격 강화') scope=separate('포격 스킬',{
    crit:read('포격 출력 강화',/포격 스킬의 치명타 적중률이 ([\d.]+)% 증가/),damage:damage('신속 포격')});
  if(job==='호크아이' && row==='죽음의 습격') {
    const shot=text('날카로운 화살').match(/확률 1(?:\.0+)?%\s*당 데들리 애로우의 치명타 피해량이 ([\d.]+)% 증가.*항상 치명타/);
    if(shot) scope=separate('데들리 애로우',{forced:true,critDamageRate:+shot[1]});
  }
  if(job==='트레이서' && row==='셀레스티얼 보우') {
    const draw=text('퍼펙트 릴리즈').match(/치명타 피해가 ([\d.]+)% 감소.*드로우 조작 스킬이 모든 치명타 발생 확률 1(?:\.0+)?%\s*당 적에게 주는 피해가 ([\d.]+)% 증가.*항상 치명타/);
    if(draw) {
      trait.damage=-Number(draw[1]);
      scope=group('드로우 조작 스킬',{control:'드로우',forced:true,perCrit:+draw[2]});
    }
  }
  if(job==='트레이서' && row==='퀘이사 프로토콜') {
    trait.onCrit=read('솔라 인퓨전',/치명타 시 적에게 주는 피해가 ([\d.]+)% 증가/);
    trait.speed=read('솔라 인퓨전',/공격 속도 및 이동 속도가 ([\d.]+)% 증가/);
  }
  if(job==='소서리스' && row==='점화') scope=separate('마력 해방 중 공격',{
    crit:read('점화의 불씨',/마력 해방 중 치명타 적중률이 ([\d.]+)% 증가/),damage:damage('발화')});
  if(job==='슬레이어' && row==='포식자') scope=group('폭주 중 공격',{damage:damage('격분')});
  if(job==='창술사' && row==='절정') scope=group('난무 전환 효과 중 공격',{damage:damage('절정 II')});
  if(job==='환수사' && row==='환수 각성') scope=group('각성 중 환수 스킬',{damage:damage('환수의 정기')});
  if(job==='인파이터' && row==='극의: 체술') scope=group('기력 스킬',{category:'[기력 스킬]',damage:damage('날카로운 타격')});
  if(job==='건슬링어' && row==='피스메이커') {
    const replaces=/평화주의자.*변경되고 모든 스탠스/.test(text('평화주의자'));
    scope=replaces ? group('평화주의자 효과 중 공격',{crit:read('평화주의자',/치명타 적중률이? ([\d.]+)%/)})
      : group('샷건 전환 효과 중 공격',{crit:read('피스메이커 - 샷건',/치명타 적중률이 ([\d.]+)%/)});
  }
  if(job==='리퍼' && row==='갈증') scope=group('강화된 혼돈 중 공격',{crit:read('피냄새',/치명타 적중률이 ([\d.]+)%\s*로 변경/)});
  if(job==='서머너') {
    trait.speed=read('고대의 바람',/^이동 속도가 ([\d.]+)% 증가/);
    const rate=read('고대의 힘',/일반 및 고대의 정령 스킬의 치명타 적중률이 ([\d.]+)% 증가/);
    if(rate) scope=group('일반·고대의 정령 스킬',{crit:rate,category:'[일반 스킬]'});
  }
  if(job==='디스트로이어' && row==='중력 수련') scope=separate('중력 가중 기본 공격·볼텍스 그래비티',{
    crit:read('중력 수련',/치명타 적중률이 ([\d.]+)% 증가/)+read('영역 강화',/중력 해방 모드에서 치명타 적중률이 ([\d.]+)% 증가/)});
  if(job==='기공사' && row==='역천지체') {
    setCrit('운기행공');
    scope=group('금강선공 중 공격',{damage:damage('날카로운 기공')});
  }
  if(job==='건슬링어' && row==='사냥의 시간') {
    setCrit('라이플 숙련');
    scope=group('핸드건·라이플 스킬',{damage:damage('급소 전문가')});
  }
  if(job==='데빌헌터' && row==='전술 탄환') {
    setCrit('정밀 사격 훈련',/^치명타 적중률이 ([\d.]+)%/);
    trait.damage=damage('정밀 사격 훈련');
  }
  if(job==='데모닉' && row==='멈출 수 없는 충동')
    scope=separate('악마화 중 공격',{crit:read('혼돈 강화',/악마화 중 치명타 적중률이 ([\d.]+)% 증가/)});
  if(job==='호크아이' && row==='두 번째 동료')
    scope=separate('실버호크 스킬',{crit:read('매 사냥',/실버호크 스킬의 치명타 적중률이 ([\d.]+)% 증가/)});
  if(job==='인파이터' && row==='충격 단련') setCrit('치명적인 투지');
  if(job==='스트라이커' && row==='일격필살') scope=group('오의 스킬',{damage:damage('치명적인 오의')});
  if(job==='차원술사' && row==='공간 검사') setCrit('분침 강화');
  if(job==='소울이터' && row==='만월의 집행자') setCrit('영혼친화력');
  if(job==='환수사' && row==='야성') scope=group('둔갑 스킬',{crit:read('깨어난 잠재력',/둔갑 스킬 치명타 적중률이 ([\d.]+)% 증가/)});
  if(job==='창술사' && row==='절제') scope=group('난무 스킬',{damage:damage('치명적인 베기')});
  if(job==='기상술사' && row==='이슬비' && text('단련')) {
    scope=group('단련 · 우산 사용 후',{crit:read('단련',/치명타 적중률이 [\d.]+\s*초간 ([\d.]+)% 증가/)});
    other.push(group('단련 · 기상 사용 후',{damage:read('단련',/치명타 피해량이 [\d.]+\s*초간 ([\d.]+)% 증가/)}));
  }
  if(job==='서머너' && row==='넘치는 교감') scope=separate('소환 스킬',{crit:read('교감 강화',/소환 스킬의 치명타 적중률이 ([\d.]+)% 증가/)});
  if(job==='브레이커' && row==='권왕파천무') {
    scope=separate('권왕십이식 · 낙화',{crit:read('권왕파천무',/낙화. 스킬의 치명타 적중률이 ([\d.]+)% 증가/)});
    const wave=learned.find(x=>/^권왕십이식\s*:\s*풍랑$/.test(x.name));
    if(wave) other.push(separate('권왕십이식 · 풍랑',{
      crit:Number(wave.text.match(/풍랑['’]? 스킬의 치명타 적중률이 ([\d.]+)% 증가/)?.[1]??0)}));
  }
  if(job==='바드' && row==='진실된 용맹') {
    setCrit('마에스트로',/치명타 적중률이 ([\d.]+)% 증가/);
    trait.damage=damage('격노의 악장');
  }
  if(job==='블래스터' && row==='화력 강화') trait.damage=damage('오버히트');
  if(job==='리퍼' && row==='달의 소리') scope=separate('페르소나 급습 스킬',{
    crit:read('유령 무희',/추가로 치명타 적중률이 ([\d.]+)% 증가/),damage:damage('곡예사')});
  if(job==='버서커' && row==='광기') scope=group('광기 상태 공격',{
    crit:read('광기',/치명타 적중률이 ([\d.]+)% 증가/),damage:damage('쇄도'),
    speed:read('광기',/이동속도가 ([\d.]+)%/)});
  if(job==='데빌헌터'||job==='건슬링어') {
    const handgun=spec.find(x=>/^핸드건 스킬의 치명타 피해량/.test(x.text));
    if(handgun) {
      const pistols=group('핸드건 스킬',{specDamage:handgun.value});
      if(row==='사냥의 시간') {
        pistols.damage=scope.damage;
        scope.name='라이플 스킬';
      }
      if(scope) other.push(pistols);
      else scope=pistols;
    }
  }
  if(job==='창술사' && row==='절정') scope.speed=read('절정 I',/난무 스탠스 전환 시 이동속도가 ([\d.]+)% 증가/);
  if(job==='인파이터' && row==='극의: 체술') other.push(group('충격 스킬',{
    category:'[충격 스킬]',
    crit:read('날카로운 타격',/충격 스킬의 치명타 적중률이 ([\d.]+)% 증가/)}));
  if(job==='호크아이' && row==='죽음의 습격') other.push(group('활 스킬 · 쐐기 화살',{
    category:'[활 스킬]',
    onCrit:read('쐐기 화살',/치명타로 적중 시 주는 피해량이 ([\d.]+)% 증가/)}));
  if(job==='소서리스' && row==='환류') trait.cooldown=read('환류',/재사용 대기시간이 ([\d.]+)% 감소/);
  if(job==='버서커' && row==='광전사의 비기') scope=separate('블러디 러쉬');
  if(job==='슬레이어' && row==='처단자') scope=separate('블러드러스트');
  if(job==='스트라이커' && row==='오의난무'||job==='배틀마스터' && row==='오의 강화') scope=separate('오의 스킬');
  if(job==='소울이터' && row==='만월의 집행자') scope=separate('사신화 중 사신 스킬');
  if(job==='소울이터' && row==='그믐의 경계') scope=separate('강화된 사신 스킬');
  if(job==='아르카나' && row==='황후의 은총') scope=separate('루인 스킬');
  if(job==='스카우터' && row==='진화의 유산') scope=separate('싱크 스킬');
  if(job==='블레이드' && ['버스트','잔재된 기운'].includes(row)) scope=separate('블레이드 버스트');
  if(job==='아르카나' && row==='황제의 칙령' && identity.includes('황제')) scope=separate('황제');
  if(job==='기공사' && row==='무상신공') scope=separate('무상신공');
  if(job==='기공사' && row==='역천지체' && scope) scope.separate=true;
  if(job==='환수사' && row==='환수 각성' && scope) scope.separate=true;
  if(job==='스트라이커' && row==='일격필살' && scope) scope.separate=true;
  if(job==='브레이커' && row==='수라의 길' && !scope) scope=separate('수라결 기본 공격');
  if(job==='발키리' && row==='빛의 기사' && !scope) scope=separate('종언의 빛');
  if(job==='호크아이' && row==='죽음의 습격' && !scope) scope=separate('데들리 애로우');
  if(job==='서머너' && row==='상급 소환사')
    other.push(separate('고대의 정령 스킬',{crit:scope?.crit??0}));
  if(!scope && identity.length) scope=separate(identity.length===1?identity[0]:'보석 장착 아이덴티티 스킬');
  // Only categories with an unconditional scope inherit the group modifier.
  // Conditional windows (e.g. 마력 해방) must remain a separate observation.
  const categories={
    '핸드건 스킬':'[핸드건 스탠스]', '라이플 스킬':'[라이플 스탠스]',
    '오의 스킬':'[오의]', '일반 스킬':'[일반 스킬]', '난무 스킬':'[난무 스킬]',
    '루인 스킬':'[루인 스킬]', '둔갑 스킬':'[둔갑 스킬]', '소환 스킬':'[소환 스킬]',
    '포격 스킬':'[포격 모드]', '악마화 중 공격':'[악마 스킬]', '랜스 스킬':'[랜스 스킬]',
  };
  for(const skill of [scope,...other]) if(skill && categories[skill.name]) skill.category=categories[skill.name];
  return {trait,scope,other};
}

// Some API rows represent an entire identity. A core that names one attack
// must be selectable separately without applying it to the family.
export function statCoreTargets(style,scope,grid) {
  const targets=grid.flatMap(g=>g.effects.map(e=>e.target));
  const child=(name,extra={})=>[{name,memberOf:scope?.name,separate:true,...extra}];
  if(style==='무상신공' && targets.includes('무상신권')) return child('무상신권');
  if(style==='중력 수련' && targets.includes('볼텍스 그라비티'))
    return child('볼텍스 그래비티',{crit:scope?.crit});
  if(style==='광기' && targets.includes('다크 러쉬'))
    return child('다크 러쉬',{crit:scope?.crit,damage:scope?.damage,speed:scope?.speed});
  return [];
}

// Part 2 armory. These longer descriptions refer to the entire skill. Keep
// the scope keyed to the actual tripod and take the value from its tooltip.
const LOCAL_CRIT = new Set([
  '디스트로이어/체인 스트라이크/집중 공격','버서커/메일스톰/뇌진탕','서머너/전류 방출/전류 강화',
  '브레이커/성운멸쇄권/충격 폭발','브레이커/연의붕권/한계 돌파',
  '브레이커/천기심권/한계 돌파','브레이커/파천섬광/한계 돌파',
  '데모닉/브루탈 크로스/크리티컬 크로스','도화가/묵법 : 먹오름/헤어날 수 없는 늪',
  '디스트로이어/점핑 스매쉬/어둠의 불꽃','디스트로이어/헤비 크러쉬/암흑물질',
  '리퍼/댄싱 오브 퓨리/치명적인 단검','리퍼/라스트 그래피티/유언',
  '리퍼/레이지 스피어/치명적인 단검','리퍼/사일런트 스매셔/지면 강타',
  '바드/리듬 벅샷/날렵한 시전','소서리스/돌풍/번개 회오리',
  '배틀마스터/삼연권/암흑 공격','배틀마스터/초풍각/뇌풍각',
  '스트라이커/삼연권/암흑 공격','스트라이커/초풍각/뇌풍각','스트라이커/오의 : 호왕출현/암흑 공격',
  '스카우터/기동 타격/섬광 사격','스카우터/명령 : 레이드 미사일/대형 미사일',
  '아르카나/더 데빌/악마의 눈속임','아르카나/셀레스티얼 레인/급소 타격',
  '아르카나/시크릿 가든/급소 타격','아르카나/포 카드/풀 하우스',
  '호크아이/애로우 샤워/꿰뚫는 화살','호크아이/애로우 해일/급소 타격','호크아이/회피 사격/회심의 일격',
  '홀리나이트/정의의 검/뇌검 소환'
]);
const FORCED_CRIT = new Set([
  '건슬링어/퀵 스텝/급소 사격','창술사/굉열파/파괴하는 창','창술사/사두룡격/그림자 찌르기',
  '창술사/유성강천/강력한 마무리','창술사/적룡포/파괴하는 창','창술사/적룡필살/관통 필살'
]);

// Expose the condition without assuming a hit share or success rate.
const CONDITIONAL_CRIT = new Map([
  ['퍼펙트 존 성공 시','퍼펙트 존 성공'],['오버차지 시','오버차지'],
  ['백어택 적중 시','백어택'],
  ['피격이상 중인 적','피격이상 중'],['공중에 뜬 적','공중 공격'],
  ['연사 시','연사'],['추가 타격은','추가 타격'],['폭발 공격의','폭발 공격'],
  ['사격 공격의','사격 공격'],['스카우터의 공격은','본체 공격'],['마리린의 기본 공격','기본 공격']
]);

// Control type is independent of skill family, cooldown and identity status.
export function forcedControlEffect(scope,type,picks) {
  if (!scope?.forced || !scope.control || scope.control!==type) return null;
  if (picks.some(t=>/일반 조작으로 변경/.test(t.text))) return null;
  return {forced:true,perCrit:scope.perCrit,memberOf:scope.name};
}

export function statTripodCrit(job,skill,name,text) {
  const key=job+'/'+skill+'/'+name;
  const partial=tripodCritCoversPartialHits(skill,name);
  const forced=/(?:항상|반드시) 치명타로 적중/.test(text);
  const rate=text.match(/치명타 (?:적중률|적중 확률|확률)이? (\d+(?:\.\d+)?)\s*%\s*(?:증가|,\s*(?:적에게 주는 |치명타 )?피해(?:량이|가) [\d.]+%\s*증가)/);
  const crit=Number(rate?.[1]??0);
  if (partial && skill==='댄싱 오브 스파인플라워') {
    const max=text.match(/치명타 적중률이 스킬 지속시간에 따라 .*최대 ([\d.]+)%/);
    return max?{condition:'지속시간에 따라 최대',crit:+max[1]}:{};
  }
  const conversion=forced && text.match(/모든 치명타 발생 확률 1(?:\.0+)?%\s*당 피해량이 ([\d.]+)% 증가/);
  // Only the counter thrust deals damage. The defensive stance isn't a hit.
  if (key==='창술사/절룡세/급소 강타' && conversion && text.startsWith('찌르는 공격이 항상 치명타'))
    return {forced:true,perCrit:+conversion[1],hitLabel:'반격 찌르기'};
  // The second hit has the same base damage as the first, not the same final share.
  if (key==='창술사/철량추/지면 강타' && conversion && text.includes('내려찍는 공격은 올려차는 공격과 동일한 피해'))
    return {equalSecondHit:true,perCrit:+conversion[1],hitLabel:'내려찍기만'};
  if (partial) return {condition:'일부 타격',crit,forced};
  if (forced && FORCED_CRIT.has(key)) {
    return {forced:true,perCrit:Number(conversion?.[1]??0),
      damage:Number(text.match(/치명타 피해(?:가|량이) ([\d.]+)% 증가/)?.[1]??0)};
  }
  if (!crit) return {};
  const prefix=text.slice(0,rate.index);
  if (job==='데모닉' && name==='잠식 해방' && text.includes('잠식 게이지')) return {condition:'잠식 게이지 소모',crit};
  const hp=prefix.match(/생명력이 ([\d.]+)% 이하/);
  if (hp) return {condition:'생명력 '+Number(hp[1])+'% 이하',crit};
  for(const [phrase,condition] of CONDITIONAL_CRIT) if(prefix.includes(phrase)) return {condition,crit};
  if (LOCAL_CRIT.has(key) || /^(?:\[[^\]]+\] 속성으로 변경(?:되며|되고|되어|된다\.),? )?$/.test(prefix)) {
    const extra=text.match(/오버차지하여 피격이상 면역인 대상에게 적중 시 치명타 적중률이 추가로 ([\d.]+)%/);
    return {crit,extra:extra?{condition:'오버차지·피격이상 면역',crit:+extra[1]}:null};
  }
  return {};
}

// Only active skills with an explicit duration can supply a timed self buff.
export function timedSkillCrit(job,skill,description,picks) {
  const key=job+'/'+skill;
  const selected=name=>picks.find(t=>t.name===name)?.text??'';
  const extension=re=>Number(picks.map(t=>t.text.match(re)).find(Boolean)?.[1]??0);
  let duration,value;
  if (['배틀마스터/용맹의 포효','창술사/청룡진','스트라이커/번개의 속삭임'].includes(key)) {
    const match=description.match(/스킬 시전 시 (?:연가공법을 발동시켜 )?([\d.]+) 초 동안 치명타 적중률이 ([\d.]+)% 증가/);
    if (!match) return;
    duration=+match[1]+extension(/효과의 지속시간이 ([\d.]+) 초 증가/);
    value=+match[2];
  } else if (key==='서머너/슈르디') {
    duration=Number(description.match(/슈르디는 ([\d.]+) 초 동안/)?.[1])+extension(/소환 유지시간이 ([\d.]+) 초 증가/);
    value=Number(selected('빛의 성장').match(/소환 중 마스터의 치명타 적중률을 ([\d.]+)% 증가/)?.[1]);
  } else if (key==='바드/천상의 연주') {
    const match=selected('나를 위한 연주').match(/자신의 치명타 적중률이 ([\d.]+) 초 동안 ([\d.]+)% 증가/);
    if (!match) return;
    duration=+match[1];
    value=+match[2];
  }
  if (duration>0 && value>0) return {name:skill,kind:'selfCrit',duration,value};
}

// Additional full-attack descriptions in the Part 2 armory sample.
const localDamage=new Set([
  '할퀴기/돌진','빙글빙글 꽝/혼연일체','여우 불꽃/환수 변환','슈웅 곰/환수 변환',
  '바위 곰/대지의 분노','격호각/호왕아','몰아치기/우레','묵법 : 두루미나래/치명적인 일격'
]);
export function statTripodDamage(skill,name,text) {
  if(!localDamage.has(skill+'/'+name)) return 0;
  return Number(text.match(/치명타 피해(?:량이|가|는) ([\d.]+)% 증가/)?.[1]??0);
}

export function statTripodEffects(job,skill,text) {
  if(job==='도화가' && ['묵법 : 해우물','묵법 : 해그리기'].includes(skill)) {
    const self=text.match(/^스킬 시전 시 자신의 치명타 피해량이 ([\d.]+)\s*초간 ([\d.]+)% 증가/);
    if(self) return {buff:{name:skill,kind:'artistDamage',duration:+self[1],value:+self[2]}};
  }
  if (job!=='아르카나') return {};
  if (skill==='리턴') {
    const bonus=text.match(/적중 시 ([\d.]+)\s*초\s*간 적에게 주는 치명타 피해가 ([\d.]+)% 증가/);
    if (bonus) return {buff:{name:skill,kind:'damage',duration:+bonus[1],value:+bonus[2]}};
  }
  if (skill==='스트림 오브 엣지') {
    const stream=text.match(/아르카나의 치명타 적중률이 .*최대 ([\d.]+)%/);
    if (stream) return {stream:+stream[1]};
  }
  return {};
}

export function classScopedDamageTargets(nodeName, clause) {
  if (nodeName === '중력 수련' && /중력\s*가중\s*모드\s*기본\s*공격과\s*볼텍스\s*그래비티/.test(clause)) {
    return ['중력 가중 모드 기본 공격', '볼텍스 그래비티'];
  }
  return null;
}
