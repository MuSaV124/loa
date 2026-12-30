// KR 2부. A period is only available when the equipped tooltip and its sources
// are readable. Group rates measure cooldown opportunities, never gauge per hit.
const charge = (target, limit) => ({mode:'charge',target,limit});
const group = (target, category, limit) => ({mode:'group',target,category,limit});
const gated = (target, limit) => ({mode:'gated',target,limit});
const regular = limit => ({mode:'regular',limit});

export const dealerCycles = {
  '수라의 길':charge('수라결 기본 공격','기력·충격 교대와 적중 가정, 수라 상태 시간 추정'),
  '빛의 기사':charge('종언의 빛','정의·성휘 사용 횟수 기준, 종언·종언의 기사 14P 동시 활성 시 운명 1회 가정'),
  '죽음의 습격':charge('데들리 애로우','활 스킬로 화살 1개 충전, 저장·소모 시점 제외'),

  '황후의 은총':group('루인 스킬',/^\[루인 스킬\]$/,'스택 수와 카드 순서 필요'),
  '오의 강화':group('오의 스킬',/^\[오의(?: 스킬)?\]$/,'구슬 수급량과 소모 순서 필요'),
  '일격필살':group('오의 스킬',/^\[오의(?: 스킬)?\]$/,'버블 수급량과 사용 순서 필요'),
  '오의난무':group('오의 스킬',/^\[오의(?: 스킬)?\]$/,'구슬 소모량과 초기화 순서 필요'),
  '달의 소리':group('페르소나 급습 스킬',/^\[급습 스킬\]$/,'어둠 수급과 페르소나 진입 시점 필요'),
  '진화의 유산':group('싱크 스킬',/^\[(하이퍼|제로) 싱크 스킬\]$/,'배터리 수급과 제로 싱크 사용 순서 필요'),
  '멈출 수 없는 충동':group('악마화 중 공격',/^\[악마 스킬\]$/,'잠식 수급과 변신 유지 시간 필요'),
  '넘치는 교감':group('소환 스킬',/^\[소환 스킬\]$/,'소환수 공격 횟수·정령 구슬 수급 필요'),
  '회귀':group('음양 스킬',/^\[음양 스킬\]$/,'조화 구슬 수급과 소비 시점 필요'),
  '포격 강화':group('포격 스킬',/^\[포격 (모드|스킬)\]$/,'잔여 게이지와 진입·소모 순서 필요'),

  '광전사의 비기':gated('블러디 러쉬','분노 수급과 폭주 소모량 필요'),
  '처단자':gated('블러드러스트','분노 수급과 폭주 진입 시점 필요'),
  '권왕파천무':gated('권왕십이식 · 낙화','투지 수급과 평타 쿨감 순서 필요'),
  '중력 수련':gated('중력 가중 기본 공격·볼텍스 그래비티','코어별 중력 수급량과 평타 횟수 필요'),
  '버스트':gated('블레이드 버스트','버스트 중첩과 오브 회수 시점 필요'),
  '잔재된 기운':gated('블레이드 버스트','오브 수급과 아츠 발동 시점 필요'),
  '만월의 집행자':gated('사신화 중 사신 스킬','빙의 게이지와 영혼석 운용 필요'),
  '그믐의 경계':gated('강화된 사신 스킬','영혼석과 경계 진입 순서 필요'),
  '황제의 칙령':gated('황제','덱 수급과 카드 추첨 결과 필요'),
  '점화':gated('마력 해방 중 공격','타격별 마력 수급과 해방 시점 필요'),
  '무상신공':gated('무상신공','스킬 기본 내공 획득량과 진기 단계별 기준 필요'),
  '역천지체':gated('금강선공 중 공격','운기조식과 금강선공 재진입 시점 필요'),
  '두 번째 동료':gated('실버호크 스킬','실버 회복과 호크 스킬 소모 시점 필요'),
  '업화의 계승자':gated('인페르노 버스트','엠버레스 수급과 화신화 종료 시점 필요'),
  '퀘이사 프로토콜':gated('퀘이사 : 기본 공격','강화 상태 지속과 실제 연사 횟수 필요'),
  '이슬비':gated('여우비','빗방울 수급과 소모 시간 필요'),
  '환수 각성':gated('각성 중 환수 스킬','환수의 기운 수급과 각성 시점 필요'),
  '상급 소환사':gated('고대의 정령 스킬','자연 회복 외 구슬 수급과 정령별 소모량 필요'),
  '셀레스티얼 보우':gated('궁니르','실버 게이지 획득량과 드로우 시간 필요'),
  '화력 강화':gated('오버히트','화력 게이지 수급과 사용 시점 필요'),
  '시간 관리자':gated('시간선 붕괴','차원 시계 진행과 시간선 전환 필요'),

  '절정':regular('스탠스 전환과 듀얼 게이지 제외'),
  '절제':regular('난무 스킬 중심, 연가비기 발동 빈도 제외'),
  '광기':regular('광기 유지 중 스킬 기준'),
  '포식자':regular('폭주 유지와 탈진 공백 제외'),
  '갈증':regular('혼돈 유지와 급습 연계 중 대기 제외'),
  '사냥의 시간':regular('핸드건·라이플 전환 시간 제외'),
  '피스메이커':regular('스탠스별 체류 시간 제외'),
  '핸드거너':regular('핸드건 기준, 이동기 버프 시간 제외'),
  '전술 탄환':regular('스탠스 전환과 탄환 운용 제외'),
  '극의: 체술':regular('기력·충격 균형과 투지 운용 제외'),
  '충격 단련':regular('충격 소모·회수와 투지 운용 제외'),
  '야성':regular('곰·여우 변신 순서 제외'),
  '완벽한 억제':regular('잠식 해방 비용과 환급 제외'),
  '환류':regular('마력 해방 주기 미적용'),
  '고독한 기사':regular('랜스 스킬 기준, 실드 소모 제외'),
  '전투 태세':regular('방어 태세 유지 시간 제외'),
  '아르데타인의 기술':regular('드론 이동과 배터리 부족 시간 제외'),
  '드레드 로어':regular('발현·화신 기운 소모 순서 제외'),
  '질풍노도':regular('우산 연계와 여우비 발동 시점 제외'),
  '분노의 망치':regular('집속 적중과 해방 코어 수 제외'),
  '진실된 용맹':regular('세레나데 버블 수급·소모 제외'),
  '심판자':regular('신앙 수급과 집행자 유지 시간 제외'),
  '초심':regular('일반 스킬 기준, 버블 회전 미적용'),
  '공간 검사':regular('차원 균열 방향과 간섭 운용 제외'),
};

export function cycleHint(model, result, applied) {
  const rule=dealerCycles[model.style];
  if (!rule || !applied.length) return '';
  const {current,best}=result.projection??{};
  if (current?.period && best?.period && applied.some(x=>x.name===rule.target)) {
    const seconds=n=>Number(n.toFixed(2))+'초';
    return current.label+' 추정 · 현재 '+seconds(current.period)+' → 1위 '+seconds(best.period);
  }
  const separate=applied.some(x=>x.separate);
  if (!separate) return '스킬 쿨타임 기준';
  if (current?.group) return '스킬군 쿨타임 기준 · 아덴 수급 제외';
  return '아덴 주기 미확인 · 사용 빈도 고정';
}
