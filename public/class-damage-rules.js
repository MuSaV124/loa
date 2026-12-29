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
    result.crit=value(find('전면전'),/^치명타 적중률이 ([\d.]+)% 증가/);
    result.speed=value(find('수라의 길'),/투기\s*:\s*이동속도가 ([\d.]+)% 증가/);
    const hit=find('치명적인 주먹').match(/수라결 기본 공격은 모든 치명타 발생 확률 1(?:\.0+)?%\s*당 적에게 주는 피해량이 ([\d.]+)% 증가.*최대 ([\d.]+)%/);
    if (hit) result.asura={name:'수라결 기본 공격',perCrit:+hit[1],cap:+hit[2]};
  }
  if (job==='가디언나이트')
    result.crit=value(find('깨어나는 힘'),/(?:^|다\.)\s*치명타 적중률이 ([\d.]+)% 증가/);
  if (job==='아르카나')
    result.cooldown=value(find('황제의 칙령'),/각성기를 제외한 스킬의 재사용 대기시간이 ([\d.]+)% 감소/);
  return result;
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
