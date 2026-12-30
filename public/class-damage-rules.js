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
    if(lance) scope=group('랜스 스킬',{perCrit:+lance[1],cap:+lance[2]});
  }
  if(job==='워로드' && row==='전투 태세') scope=group('방어 태세 중 일반 스킬',{crit:read('전술 훈련',/방어 태세 중에는 ([\d.]+)% 증가/)});
  if(job==='디스트로이어' && row==='분노의 망치') {
    const core=(n,key)=>read(n,new RegExp('코어 당 치명타 '+key+' ([\\d.]+)% 증가'));
    scope=group('해방 스킬 · 코어 3개',{crit:3*core('날카로운 해머','적중률이'),damage:3*core('분노의 망치','피해가')});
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
      scope=group('드로우 조작 스킬',{forced:true,perCrit:+draw[2]});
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
  if(job==='건슬링어' && row==='피스메이커') scope=group('샷건 전환 효과 중 공격',{
    crit:read('피스메이커 - 샷건',/치명타 적중률이 ([\d.]+)%/)});
  if(job==='리퍼' && row==='갈증') scope=group('강화된 혼돈 중 공격',{crit:read('피냄새',/치명타 적중률이 ([\d.]+)%\s*로 변경/)});
  if(job==='서머너') {
    trait.speed=read('고대의 바람',/^이동 속도가 ([\d.]+)% 증가/);
    const rate=read('고대의 힘',/일반 및 고대의 정령 스킬의 치명타 적중률이 ([\d.]+)% 증가/);
    if(rate) scope=group('일반·고대의 정령 스킬',{crit:rate});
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

export function statTripodEffects(job,skill,text) {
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
