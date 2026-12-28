import { pagePath, readPageRoute, validCharacterName } from './page-route.js';
import { renderPart2, initPart2Market, initClassPanel } from './part2-view.js';
import { VERSION, RULESET } from './part2-rules.js';

const $ = id => document.getElementById(id);
const show = (id,visible) => $(id).classList.toggle('hidden',!visible);
let request = 0, selected = '', destination = 'character';
const input = $('characterName');
const memory = new Map();
const cacheKey = 'xxapick-v2-'+VERSION;
function message(text,retry=false) {
  $('message').textContent = text;
  show('message',!!text);
  show('characterRetryButton',retry);
}
function navigate(path) {
  if (path !== location.pathname+location.search) history.pushState(null,'',path);
  window.scrollTo(0,0);
  render();
}
function openSearch(page) {
  destination = page;
  $('searchWorkspace').classList.toggle('pickSearchOpen',!!page);
  document.querySelectorAll('[data-home-search]').forEach(el=>el.setAttribute('aria-expanded',String(el.dataset.homeSearch === page)));
  $('searchHeading').textContent = page === 'nodes' ? '전투 효율 계산기 · 캐릭터 검색' : page === 'simulator' ? '스펙업 효율표 · 캐릭터 검색' : '캐릭터 검색';
}
async function character(name,force) {
  const key = name.toLowerCase();
  let cached = memory.get(key);
  try { cached ??= JSON.parse(sessionStorage.getItem(cacheKey+key)); } catch {}
  if (!force && cached?.data?.apiVersion === VERSION && cached.data.ruleset === RULESET && Date.now()-cached.time<300000) return cached.data;
  const params = new URLSearchParams({name,v:VERSION});
  if (force) params.set('force','1');
  const response = await fetch('/api/character?'+params);
  const data = await response.json();
  if (!response.ok || !data.ok) throw Error(data.error || '캐릭터를 찾을 수 없습니다.');
  if (data.apiVersion!==VERSION || data.ruleset!==RULESET || !data.part2 || !data.profile) throw Error('2부 데이터를 확인할 수 없습니다. 페이지를 새로고침해 주세요.');
  const entry = {data,time:Date.now()};
  memory.set(key,entry);
  try { sessionStorage.setItem(cacheKey+key,JSON.stringify(entry)); } catch {}
  return data;
}
async function render(force=false) {
  const id = ++request;
  const route = readPageRoute(location);
  const {page,name} = route;
  if (name && page!=='simulator' && location.search) history.replaceState(null,'',pagePath({page,name}));
  const home = page==='home';
  document.body.dataset.sitePage = page;
  document.body.classList.toggle('part2Mode',!home);
  document.body.classList.remove('calculatorReady');
  message('');
  openSearch(home ? '' : page);
  input.value = name || '';
  show('characterNav',false);
  show('characterRefreshButton',!!name);
  show('routeNotFound',page==='notFound');
  show('searchWorkspace',page!=='notFound');
  $('part2Panel').hidden = true;
  $('part2Panel').replaceChildren();
  $('part2ClassPanel').hidden = page!=='ratios';
  $('marketPanel').hidden = page!=='market';
  if (page==='market') market(route.category);
  if (page==='ratios') initClassPanel($('part2ClassPanel'));
  if (name) selected = name;
  $('siteSimulatorLink').href = pagePath({page:'simulator',name:selected});
  for (const tab of document.querySelectorAll('[data-tab]')) {
    tab.classList.toggle('active',tab.dataset.tab===({ratios:'ratio',market:'market',simulator:'simulator'}[page] || 'calculator'));
  }
  if (!name) {
    if(page==='simulator') renderPart2($('part2Panel'),null,route);
    return;
  }
  message('전투정보실에서 캐릭터를 불러오는 중입니다.');
  try {
    const data = await character(name,force);
    if (id!==request) return;
    message('');
    document.body.classList.add('calculatorReady');
    show('characterNav',true);
    for (const [key,target] of [['Overview','character'],['Nodes','nodes'],['Combat','combat']]) {
      const link = $('character'+key+'Link');
      link.href = pagePath({page:target,name});
      if (target===page) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
    renderPart2($('part2Panel'),data,route);
  } catch(error) {
    if (id===request) message(error.message,true);
  }
}
function market(kind) {
  const gem = kind === 'gem';
  const panel = $(gem ? 'part2GemMarket' : 'part2MaterialMarket');
  if (!panel.childElementCount) initPart2Market(panel, gem ? 'gem' : 'material');
  $('part2GemMarket').hidden = kind!=='gem';
  $('part2MaterialMarket').hidden = kind==='gem';
  document.querySelectorAll('[data-market-tab]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.marketTab===(kind==='gem'?'gem':'material'))));
}
document.addEventListener('click',event=>{
  const link = event.target.closest('a[data-route]');
  if(link && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && event.button===0) {
    event.preventDefault();
    navigate(link.pathname+link.search);
  }
  const tool = event.target.closest('[data-home-search]');
  if(tool) {
    openSearch(destination===tool.dataset.homeSearch ? '' : tool.dataset.homeSearch);
    if(destination) input.focus();
  }
  const tab = event.target.closest('[data-market-tab]');
  if(tab) navigate(pagePath({page:'market',category:tab.dataset.marketTab}));
});
$('searchForm').onsubmit = e=>{
  e.preventDefault();
  const name = validCharacterName(input.value);
  if(!name) return message('캐릭터명을 확인하세요.');
  navigate(pagePath({page:['nodes','combat','simulator'].includes(destination)?destination:'character',name}));
};
$('characterRefreshButton').onclick = $('characterRetryButton').onclick = ()=>render(true);
$('copyCharacterLink').onclick = async ()=>{
  try { await navigator.clipboard.writeText(location.href); message('링크를 복사했습니다.'); }
  catch { message(location.href); }
};
window.addEventListener('popstate',()=>render());
fetch('/api/lostark-news').then(r=>r.json()).then(({featured})=>{
  if (!featured?.title) throw Error();
  const link = $('lostarkNoticeCardTop').querySelector('a');
  link.querySelector('strong').textContent = featured.title;
  if (featured.url?.startsWith('https://lostark.game.onstove.com/')) link.href=featured.url;
}).catch(()=>$('lostarkNoticeCardTop').querySelector('strong').textContent='로스트아크 공식 공지사항');
render();
