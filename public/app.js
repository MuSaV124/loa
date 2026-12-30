import { inject, pageview } from '@vercel/analytics';
import { mountScrollMarket } from './scroll-view.js';
import { mountRanking } from './home-ranking.js';
import { isCharacterPage, pagePath, readPageRoute, validCharacterName } from './page-route.js';
import { characterCard, mountProfileRecords } from './character-view.js';
import { renderPart2, initPart2Market } from './part2-view.js';
import { VERSION, RULESET } from './part2-rules.js';

// The SPA renders again on refresh and retry. Count only navigation, once.
const analyticsEnabled = ['xxapick.app', 'www.xxapick.app'].includes(location.hostname);
if (analyticsEnabled) inject({
  mode: 'production',
  disableAutoTrack: true,
  beforeSend(event) {
    // The SDK may retain the original query and hash when the pathname is unchanged.
    const url = new URL(event.url, location.origin);
    return { ...event, url: url.origin + url.pathname };
  },
});
let lastView;
function recordView({ page, name, category }) {
  if (!analyticsEnabled) return;
  if (page === 'notFound') {
    lastView = undefined;
    return;
  }
  const key = pagePath({ page, name, category });
  if (lastView === key) return;
  lastView = key;
  // Keep character names and query parameters out of analytics URLs.
  const path = isCharacterPage(page)
    ? (page === 'character' ? '/character' : '/character/' + page)
    : pagePath({ page });
  pageview({ route: path, path });
}

const $ = (id) => document.getElementById(id);
const show = (id, visible) => $(id).classList.toggle('hidden', !visible);
let request = 0,
  destination = 'character';
const input = $('characterName');
const memory = new Map();
let recent = [];
try {
  recent = JSON.parse(localStorage.getItem('xxapick-recent') || '[]')
    .filter((n) => typeof n === 'string' && validCharacterName(n))
    .slice(0, 5);
} catch {
  recent = [];
}
function drawRecent() {
  const list = $('recent');
  list.replaceChildren();
  list.hidden = !recent.length;
  if (!recent.length) return;
  const title = document.createElement('small');
  title.textContent = '최근 검색';
  list.append(title);
  for (const name of recent) {
    const button = document.createElement('button');
    button.textContent = name;
    button.onclick = () => {
      input.value = name;
      $('searchForm').requestSubmit();
    };
    list.append(button);
  }
  const clear = document.createElement('button');
  clear.textContent = '지우기';
  clear.onclick = () => {
    recent = [];
    try {
      localStorage.removeItem('xxapick-recent');
    } catch {}
    drawRecent();
  };
  list.append(clear);
}
function remember(name) {
  recent = [name, ...recent.filter((n) => n.toLowerCase() !== name.toLowerCase())].slice(0, 5);
  try {
    localStorage.setItem('xxapick-recent', JSON.stringify(recent));
  } catch {}
  drawRecent();
}
function setTheme(light) {
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  $('theme').setAttribute('aria-label', light ? '어두운 테마로 전환' : '밝은 테마로 전환');
  $('theme').setAttribute('aria-pressed', String(light));
}
try {
  setTheme(localStorage.getItem('xxapick-theme') === 'light');
} catch {
  setTheme(false);
}
$('theme').onclick = () => {
  setTheme(document.documentElement.dataset.theme !== 'light');
  try {
    localStorage.setItem('xxapick-theme', document.documentElement.dataset.theme);
  } catch {}
};
function focusSearch() {
  input.scrollIntoView({ block: 'center' });
  input.focus({ preventScroll: true });
  input.select();
}
$('findName').onclick = () => {
  if ($('searchWorkspace').classList.contains('hidden')) navigate('/');
  focusSearch();
};
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    $('findName').click();
  }
  if (e.key === 'Escape' && document.activeElement === input) input.blur();
});
$('toTop').onclick = () => window.scrollTo(0, 0);
window.addEventListener(
  'scroll',
  () => {
    $('toTop').hidden = scrollY < 500;
  },
  { passive: true },
);
drawRecent();
const cacheKey = 'xxapick-v3-' + VERSION;
function message(text, retry = false) {
  $('message').textContent = text;
  show('message', !!text);
  show('characterRetryButton', retry);
}
function navigate(path) {
  if (path !== location.pathname + location.search) history.pushState(null, '', path);
  window.scrollTo(0, 0);
  render();
}
function openSearch(page, name) {
  destination = page;
  input.placeholder =
    page === 'nodes'
      ? '특성을 최적화할 캐릭터명'
      : page === 'simulator'
        ? '스펙업을 비교할 캐릭터명'
        : page === 'build' ? '시뮬레이션할 캐릭터명'
        : '캐릭터명을 입력하세요';
  const intro = !name && (page === 'build' || page === 'simulator');
  $('searchHeading').classList.toggle('intro', intro);
  $('searchHint').hidden = !intro;
  $('searchHint').textContent = page === 'build'
    ? '2부 캐릭터를 검색해 장비와 보석을 바꿔 보세요.'
    : '2부 캐릭터를 검색해 장비별 전투력 변화와 1점당 비용을 비교하세요.';
  $('searchHeading').textContent = {
    expectations: '기댓값 · 캐릭터 검색',
    nodes: '전투 효율 계산기 · 캐릭터 검색',
    simulator: '스펙업 가이드',
    build: '시뮬레이터',
  }[page] || '캐릭터 검색';
}
async function character(name, force) {
  const key = name.toLowerCase();
  let cached = memory.get(key);
  try {
    cached ??= JSON.parse(sessionStorage.getItem(cacheKey + key));
  } catch {}
  if (
    !force &&
    cached?.data?.apiVersion === VERSION &&
    cached.data.ruleset === RULESET &&
    Date.now() - cached.time < 300000
  ) {
    memory.set(key, cached);
    return cached.data;
  }
  const params = new URLSearchParams({ name, v: VERSION });
  if (force) params.set('force', '1');
  const response = await fetch('/api/character?' + params);
  const data = await response.json();
  if (!response.ok || !data.ok) {
    const error = new Error(data.error || '캐릭터를 찾을 수 없습니다.');
    error.status = response.status;
    throw error;
  }
  if (data.apiVersion !== VERSION || data.ruleset !== RULESET || !data.part2 || !data.profile)
    throw Error('2부 데이터를 확인할 수 없습니다. 페이지를 새로고침해 주세요.');
  const entry = { data, time: Date.now() };
  memory.set(key, entry);
  try {
    sessionStorage.setItem(cacheKey + key, JSON.stringify(entry));
  } catch {}
  return data;
}
// Retain working forms only for the currently loaded character snapshot.
const views = new Map();
let currentData, activeView;
async function render(force = false) {
  const id = ++request;
  const route = readPageRoute(location);
  const { page, name } = route;
  if (name && !['simulator', 'build'].includes(page) && location.search)
    history.replaceState(null, '', pagePath({ page, name }));
  recordView(route);
  const home = page === 'home';
  document.body.dataset.sitePage = page;
  if (page === 'home' && !$('homeRanking').childElementCount) mountRanking($('homeRanking'));
  document.body.classList.toggle('part2Mode', !home);
  message('');
  openSearch(home ? '' : page, name);
  input.value = name || '';
  show('characterNav', false);
  $('xpSummary').hidden = true;
  show('characterRefreshButton', false);
  show('routeNotFound', page === 'notFound');
  show('searchWorkspace', page !== 'notFound');
  if (activeView) {
    const panel = $('part2Panel');
    views.set(activeView, panel);
    panel.replaceWith(panel.cloneNode(false));
    activeView = null;
  }
  $('part2Panel').hidden = true;
  $('part2Panel').replaceChildren();
  $('marketPanel').hidden = page !== 'market';
  if (page === 'market') market(route.category);
  $('recent').classList.toggle('compact', !home);
  for (const tab of document.querySelectorAll('[data-tab]')) {
    tab.classList.toggle(
      'active',
      tab.dataset.tab ===
        ({ market: 'market', simulator: 'simulator', build: 'build' }[page] || 'calculator'),
    );
  }
  if (!name) {
    if (page === 'simulator') renderPart2($('part2Panel'), null, route);
    return;
  }
  message('전투정보실에서 캐릭터를 불러오는 중입니다.');
  try {
    const data = await character(name, force);
    if (id !== request) return;
    message('');
    remember(data.profile.CharacterName || name);
    $('siteBuildLink').href = pagePath({ page: 'build', name });
    $('siteSimulatorLink').href = pagePath({ page: 'simulator', name });
    show('characterNav', true);
    show('characterRefreshButton', true);
    for (const [key, target] of [
      ['Overview', 'character'],
      ['Nodes', 'nodes'],
      ['Combat', 'combat'],
      ['Expectations', 'expectations'],
    ]) {
      const link = $('character' + key + 'Link');
      link.href = pagePath({ page: target, name });
      if (target === page) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (page === 'character' && !data.part2.legacy) {
      $('xpSummary').innerHTML = characterCard(data);
      for (const img of $('xpSummary').querySelectorAll('.xpSeal img')) {
        img.onerror = () => img.remove();
        if (img.complete && !img.naturalWidth) img.remove();
      }
      mountProfileRecords($('xpSummary'), data.profile.CharacterName);
      $('xpSummary').hidden = false;
    }
    if (data !== currentData) {
      views.clear();
      currentData = data;
    }
    activeView = page;
    const saved = views.get(page);
    if (saved) {
      $('part2Panel').replaceWith(saved);
      saved.querySelector('.petEffects')?.dispatchEvent(new Event('pet-resume'));
      saved.querySelector('#upgrades')?.dispatchEvent(new Event('guide-resume'));
    } else renderPart2($('part2Panel'), data, route);
  } catch (error) {
    if (id !== request) return;
    show('characterRefreshButton', false);
    message(error.message, error.status !== 404);
  }
}
function market(kind) {
  const panels = {gem:'part2GemMarket', material:'part2MaterialMarket', scroll:'scrollMarket'};
  if (!Object.hasOwn(panels, kind)) kind = 'material';
  for (const [key,id] of Object.entries(panels)) $(id).hidden = kind !== key;
  const panel = $(panels[kind]);
  if (kind === 'scroll') mountScrollMarket(panel,currentData);
  else if (!panel.childElementCount) initPart2Market(panel, kind);
  else panel.dispatchEvent(new Event('market-resume'));
  document.querySelectorAll('[data-market-tab]').forEach(el =>
    el.setAttribute('aria-pressed', String(el.dataset.marketTab === kind)));
}
document.addEventListener('click', (event) => {
  const link = event.target.closest('a[data-route]');
  if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && event.button === 0) {
    event.preventDefault();
    navigate(link.pathname + link.search);
  }
  const tab = event.target.closest('[data-market-tab]');
  if (tab) navigate(pagePath({ page: 'market', category: tab.dataset.marketTab }));
});
input.addEventListener('input', () => {
  if (!$('characterRetryButton').classList.contains('hidden')) message('');
});
$('searchForm').onsubmit = (e) => {
  e.preventDefault();
  const name = validCharacterName(input.value);
  if (!name) return message('캐릭터명을 확인하세요.');
  navigate(
    pagePath({
      page: isCharacterPage(destination) || ['simulator', 'build'].includes(destination) ? destination : 'character',
      name,
    }),
  );
};
$('characterRefreshButton').onclick = $('characterRetryButton').onclick = () => render(true);
$('copyCharacterLink').onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    message('링크를 복사했습니다.');
  } catch {
    message(location.href);
  }
};
window.addEventListener('popstate', () => render());
fetch('/api/lostark-news')
  .then((r) => r.json())
  .then(({ featured }) => {
    if (!featured?.title) throw Error();
    const link = $('lostarkNoticeCardTop').querySelector('a');
    link.querySelector('strong').textContent = featured.title;
    if (featured.url?.startsWith('https://lostark.game.onstove.com/')) link.href = featured.url;
  })
  .catch(() => ($('lostarkNoticeCardTop').querySelector('strong').textContent = '로스트아크 공식 공지사항'));
render();
