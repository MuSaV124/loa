import { skillTable } from '../public/skill-view.js';
import { gemName } from '../public/part2-rules.js';
import {reference,referencePrices} from './upgrade-fixture.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { access, mkdir, readFile, unlink } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright';
import { getTransformedRoutes } from '@vercel/routing-utils';
import { pagePath } from '../public/page-route.js';
const vercelConfig = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
const publicRoot = join(process.cwd(), vercelConfig.outputDirectory);
const chromeDebugLog = join(process.cwd(), 'debug.log');
let chromeDebugLogExisted = true;
try { await access(chromeDebugLog); } catch { chromeDebugLogExisted = false; }
const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp'
};
const { routes: vercelRoutes, error: routeError } = getTransformedRoutes(vercelConfig);
assert.equal(routeError, null);

const server = createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    const route = vercelRoutes.find(route => route.src && new RegExp(route.src).test(pathname));
    const output = route?.dest ? new URL(pathname.replace(new RegExp(route.src), route.dest), 'http://localhost').pathname : pathname;
    if (output.startsWith('/api/')) throw new Error('test API requires a fixture');
    const filePath = join(publicRoot, output === '/' ? 'index.html' : decodeURIComponent(output.slice(1)));
    const underRoot = relative(publicRoot, filePath);
    if (!underRoot || underRoot === '..' || underRoot.startsWith('..' + sep)) throw new Error('invalid path');
    const body = await readFile(filePath);
    res.writeHead(200, { 'Content-Type': contentTypes[extname(filePath)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': contentTypes['.html'] });
    res.end(await readFile(join(publicRoot, '404.html')));
  }
});

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
process.env.CHROME_LOG_FILE = join(tmpdir(), 'loa-skill-ui-chrome.log');
const systemChromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const chromePath = process.env.PLAYWRIGHT_CHROME_PATH || await access(systemChromePath).then(() => systemChromePath).catch(() => '');
const browser = await chromium.launch({
  headless: true,
  args: ['--disable-gpu'],
  ...(chromePath ? { executablePath: chromePath } : {})
});

const routingOrigin = 'http://127.0.0.1:'+port;
import {parseCharacterArmory} from '../api/character.js';

const skillSelection = skillTable({
  part2: { skills: [] },
  skills: [
    { Name: '레벨만', Level: 14 },
    { Name: '가속만', Level: 1, HasteGem: { Level: 8 } },
    { Name: '레벨미달', Level: 0, DamageGem: { Level: 9 } },
    { Name: '선택우선', Level: 0, Tripods: [{ IsSelected: true, Slot: 1, Name: '강화' }] },
    { Name: '선택기준', Level: 1, Tripods: [{ IsSelected: true, Slot: 1, Name: '강화' }] },
    { Name: '보석만', Level: 1, DamageGem: { Level: 9 } },
    { Name: '미선택', Level: 1, Tripods: [{ IsSelected: false }] },
  ],
});
assert.match(skillSelection, /보석만/);
assert.match(skillSelection, /가속만/);
assert.match(skillSelection, /선택우선/);
assert.match(skillSelection, /선택기준/);
assert.doesNotMatch(skillSelection, /레벨만|미선택|레벨미달/);

async function verifyPart2(width) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const name = '이부표본';
  const fixture = parseCharacterArmory({
    ArmoryProfile: { CharacterName:name, Title:"<img src='emoticon_Kazeroth_firstevent_4' size='130' vspace='-7'></img>심연의 군주", CharacterClassName:'바드', CharacterLevel:70, ItemAvgLevel:'1,800.00',
      CombatPower:'5,432.10', Stats:[{ Type:'기량', Value:'100' },{Type:'신속',Value:'1650',Tooltip:['스킬 재사용 대기시간이 35.4% 감소합니다.']},
        {Type:'치명',Value:'75',Tooltip:['치명타 적중률이 2.7% 증가합니다.']},
        {Type:'특화',Value:'1550',Tooltip:['파티원에게 적용되는 용맹의 세레나데 스킬의 버프 효율이 28% 증가합니다.','세레나데 게이지 획득량이 25% 증가합니다.']}] },
    Collectibles: [{ Type:'모코코 씨앗', Point:100, MaxPoint:200 }],
    ArmoryAvatars: [{ Type:'머리 아바타', Name:'표본 모자' }],
    ArmoryEquipment: [{ Type:'성물', Name:'운명의 성물', EnchantLevel:4,
      Tooltip:JSON.stringify({a:{type:'ItemPartBox',value:{Element_000:'[연마] 2단계',Element_001:'기본 공격력 +1080'}}}) }],
    ArkPassive: { Title:'절실한 구원', Styles:[{Name:'미습득',Icon:'https://cdn-lostark.game.onstove.com/test/other.png',IsLearned:false},{ Name:'절실한 구원', Icon:'https://cdn-lostark.game.onstove.com/test/damage.png', IsLearned:true, Tooltip:'메이저 코드 : 용맹의 세레나데 기본 효과의 20.0%' }], Stats:[{ Name:'신속', Point:16 },{Name:'치명',Point:0},{Name:'특화',Point:15},{Name:'기량',Point:1}] },
    ArmoryEngraving: { Effects:[{Name:'각성', Level:2, EnhanceLevel:6}] }
  }, { combatSkills:{ data:[{ Name:'아리아', Level:2, Type:'드로우', SkillType:1,
    DamageGem:{Icon:'https://cdn-lostark.game.onstove.com/test/damage.png',Name:'11레벨 성휘의 보석',Level:'Lv.11'}, HasteGem:{Icon:'https://cdn-lostark.game.onstove.com/test/haste.png',Name:'10레벨 광휘의 보석',Level:10},
    Tooltip:JSON.stringify({ Element_004:{ value:'마나 400 소모' }, Element_005:{value:'공격 타입 : 백 어택'} }) }] } });
  await page.route('https://cdn-lostark.game.onstove.com/**', route => route.fulfill({
    contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"/>'
  }));
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/profile-records') return width < 600 ? route.fulfill({status:502,json:{}}) :
      route.fulfill({json:{achievement:{score:'10,000',grade:'표본'},titles:[{name:'크로체',date:'2026.12.25'}],roster:[{name:'다른표본',job:'바드',server:'루페온'}]}});
    if (url.pathname === '/api/skill-code') return route.fulfill({ json:{ code:'AB'.repeat(64) } });
    if (url.pathname === '/api/character') return route.fulfill({ json:fixture });
    if (url.searchParams.get('kind') === 'scroll') return route.fulfill({json:{
      ok:true,apiVersion:'8.2.0',updatedAt:new Date().toISOString(),items:[
        {name:'1등급 목걸이 마력 주입 주문서',price:9999,bundleCount:1},
        {name:'1등급 목걸이 마력 주입 주문서',price:url.searchParams.has('force')?2222:1111,bundleCount:1},
        {name:'2등급 반지 마력 주입 주문서',price:900000000,bundleCount:1},
      ]}});
    if (url.searchParams.get('mode') === 'part2') return route.fulfill({ json:{
      ok:true, apiVersion:'8.2.0', name:url.searchParams.get('name') || gemName(Number(url.searchParams.get('level'))), item:{ price:12345,bundleCount:url.searchParams.get('kind')==='gem'?1:10, icon:'/brand/icon.svg' }, updatedAt:new Date().toISOString() } });
    return route.fulfill({ json:{} });
  });
  try {
    await page.addInitScript(key => {
      if (!localStorage.getItem('loa-character-cache-v2')) {
        const entry = { savedAt:Date.now(), data:{ ok:true, apiVersion:'6.1.10', profile:{ CharacterName:key } } };
        localStorage.setItem('loa-character-cache-v2', JSON.stringify({[key]:entry}));
      }
    },name);
    const dealer=structuredClone(fixture);
    dealer.profile.CharacterName='딜러표본';
    dealer.skills[0].Tripods=[{Name:'빠른 준비',IsSelected:true,Tooltip:'재사용 대기시간이 3초 감소한다.'}];
    dealer.skills[0].HasteGem.Tooltip='재사용 대기시간 20% 감소, 스킬 시전 속도 10% 증가';
    dealer.part2.skills=[{name:'아리아',api:30}];
    dealer.arkPassive.Title='진실된 용맹';
    dealer.part2.books=[{name:'아드레날린',description:'치명타 적중률이 추가로 20.00% 증가한다.'}];
    dealer.profile.Stats.find(s=>s.Type==='특화').Tooltip=['각성 스킬의 피해량이 33% 증가합니다.'];
    await page.route('**/api/character?*',route=>route.fulfill({json:dealer}),{times:1});
    await page.goto(routingOrigin+pagePath({page:'nodes',name:'딜러표본'}));
    const ranks=page.locator('#opt-results tbody tr');
    async function checkProjectedCrit(rows,bonus) {
      assert.equal(await rows.locator('td.rankCrit').count(),5);
      for(const row of await rows.all()) {
        const points=Number(await row.locator('td').nth(1).innerText());
        const expected=2.7*(75+100*points)/75+bonus;
        assert.equal(await row.locator('td.rankCrit').innerText(),expected.toLocaleString('ko-KR',{maximumFractionDigits:2})+'%');
      }
    }
    await ranks.first().waitFor({timeout:5000});
    assert.equal(await ranks.count(),5);
    await checkProjectedCrit(ranks,20);
    assert.equal(await page.locator('#statOptimizer details:not(.critPanel),#opt-best').count(),0);
    assert.equal(await page.locator('#share-rows input').count(),1);
    assert.match(await page.locator('#opt-results h3').innerText(),/지분 미확인/);
    assert.match(await page.locator('#opt-core option:checked').innerText(),/장착/);
    assert.equal(await page.locator('.critHead strong').innerText(),'22.7%');
    const pet = page.locator('.petEffects');
    await pet.locator('summary').click();
    const targetPet = pet.locator('[name=to]');
    await targetPet.selectOption('치명');
    assert.equal(await page.locator('.critHead strong').innerText(),'28.46%');
    await targetPet.selectOption('기량');
    assert.match(await pet.innerText(),/기량 260/);
    assert.equal(await page.locator('[data-pet-stat]').innerText(),'100 → 260');
    assert.match(await page.locator('[data-pet-damage]').innerText(),/7.436%/);
    assert.equal(await page.locator('.critHead strong').innerText(),'22.7%');
    await targetPet.selectOption('api');
    await pet.locator('summary').click();
    const crit=page.locator('.critPanel');
    const critDetails=crit.locator('.critBreakdown');
    const critHeader=crit.locator('.critHead');
    assert.equal(await critDetails.isVisible(),false);
    await critHeader.click();
    assert.ok(await critDetails.isVisible());
    assert.equal(await crit.locator('.critLine').filter({hasText:'아드레날린'}).locator('dd').innerText(),'20%');
    assert.doesNotMatch(await crit.innerText(),/현재 특성|최대 중첩|초과|%p/);
    await critHeader.press('Enter');
    assert.equal(await critDetails.isVisible(),false);
    const hawk=structuredClone(dealer);
    hawk.profile.CharacterName='코어표본';
    hawk.profile.CharacterClassName='호크아이';
    hawk.arkPassive.Title='죽음의 습격';
    hawk.part2.books.push({name:'예리한 둔기',description:'치명타 피해량이 52% 증가한다.'});
    hawk.arkPassive.Styles=[{Name:'날카로운 화살',IsLearned:true,Tooltip:'치명타 발생 확률 1%당 데들리 애로우의 치명타 피해량이 2% 증가하며 항상 치명타'}];
    hawk.arkGrid={Slots:['질서의 별 코어 : HSU-95 정밀 조준경','질서의 해 코어 : ATB-82 오비탈 스트라이크','질서의 달 코어 : HSU-21 실버 레인'].map(Name=>({Name}))};
    await page.route('**/api/character?*',route=>route.fulfill({json:hawk}),{times:1});
    await page.goto(routingOrigin+pagePath({page:'nodes',name:'코어표본'}));
    const core=page.locator('#opt-core');
    await core.waitFor({timeout:5000});
    assert.match(await core.locator('option:checked').textContent(),/장착 · 222/);
    const initial=await ranks.allTextContents();
    const lastRank=await ranks.last().boundingBox();
    assert.ok((await crit.boundingBox()).y >= lastRank.y + lastRank.height, '치적 내역은 추천 5위 아래에 표시');
    await critHeader.click();
    assert.match(await crit.innerText(),/확정 치명/);
    const breakdown=await crit.innerText();
    assert.equal(initial.length,5);
    assert.match(await page.locator('#opt-results h3').innerText(),/표본 지분/);
    const labels=await core.locator('option').allTextContents();
    await core.selectOption({index:labels.findIndex(t=>t.startsWith('311'))});
    assert.notDeepEqual(await ranks.allTextContents(),initial);
    await checkProjectedCrit(ranks,20);
    assert.equal(await crit.innerText(),breakdown);
    await core.selectOption({index:0});
    assert.deepEqual(await ranks.allTextContents(),initial);
    const share=page.locator('#share-rows input').first();
    assert.equal(await share.getAttribute('placeholder'),'21.39');
    await share.fill('74.25');
    assert.match(await page.locator('#opt-results h3').innerText(),/직접 입력/);
    assert.equal(await page.locator('#share-rest').innerText(),'기타 25.75%');
    const direct=await ranks.allTextContents();
    assert.notDeepEqual(direct,initial);
    await core.selectOption({index:labels.findIndex(t=>t.startsWith('311'))});
    assert.equal(await share.inputValue(),'');
    await core.selectOption({index:0});
    assert.equal(await share.inputValue(),'74.25');
    assert.deepEqual(await ranks.allTextContents(),direct);
    await page.locator('#share-add').click();
    const second=page.locator('#share-rows input').nth(1);
    await second.fill('26');
    assert.equal(await ranks.count(),0);
    assert.match(await page.locator('#opt-results').innerText(),/합계/);
    await second.fill('25.75');
    assert.equal(await ranks.count(),5);
    assert.ok(await page.locator('.shareEditor').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.locator('.shareRow button').last().click();
    assert.deepEqual(await ranks.allTextContents(),direct);
    await share.fill('-1');
    assert.equal(await ranks.count(),0);
    await page.locator('#share-reset').click();
    assert.equal(await share.inputValue(),'');
    assert.deepEqual(await ranks.allTextContents(),initial);
    assert.ok(await page.locator('.coreRanks .p2Table').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await core.selectOption({index:labels.findIndex(t=>t.startsWith('333'))});
    assert.match(await page.locator('#opt-results h3').innerText(),/표본 지분/);
    assert.equal(await ranks.count(),5);
    assert.notDeepEqual(await ranks.allTextContents(),initial);
    await core.selectOption({index:0});
    assert.deepEqual(await ranks.allTextContents(),initial);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const ruler=structuredClone(dealer);
    ruler.profile.CharacterName='권왕표본';
    ruler.profile.CharacterClassName='브레이커';
    ruler.arkPassive.Title='권왕파천무';
    ruler.arkPassive.Styles=[];
    ruler.skills=[{Name:'성운멸쇄권',Level:1,SkillType:1,Tripods:[
      {Name:'충격 폭발',IsSelected:true,Tooltip:'성운멸쇄권 스킬 시전 시 치명타 적중률이 <font>20.0%</font> 증가한다.'}
    ]}];
    ruler.part2.skills=[{name:'성운멸쇄권',api:64}];
    await page.route('**/api/character?*',route=>route.fulfill({json:ruler}),{times:1});
    await page.goto(routingOrigin+pagePath({page:'nodes',name:'권왕표본'}));
    await critHeader.click();
    assert.equal(await crit.locator('.critLocal .critLine').filter({hasText:'성운멸쇄권'}).locator('dd').innerText(),'20%');
    assert.equal(await crit.locator('.critHead strong').innerText(),'22.7%');
    await page.locator('#share-rows select').first().selectOption({label:'성운멸쇄권'});
    await share.fill('35');
    await checkProjectedCrit(ranks,20);
    const archer=structuredClone(dealer);
    archer.profile.CharacterName='드로우표본';
    archer.profile.CharacterClassName='트레이서';
    archer.arkPassive.Title='셀레스티얼 보우';
    archer.arkPassive.Styles=[{Name:'퍼펙트 릴리즈',IsLearned:true,
      Tooltip:'치명타 피해가 60.0% 감소하지만, 드로우 조작 스킬이 모든 치명타 발생 확률 1.0%당 적에게 주는 피해가 0.7% 증가하고, 항상 치명타가 발생한다.'}];
    archer.arkGrid={Slots:['질서의 해 코어 : 신궁','질서의 달 코어 : 헤비 보우스트링','질서의 별 코어 : 최후의 한 발'].map(Name=>({Name}))};
    archer.skills=['궁니르','이그니션 드로우','스텔라 트레이스','트라이 벡터','블리츠 샷'].map((Name,i)=>({
      Name,Level:10,SkillType:[102,1,0,0,0][i],Type:i===4?'일반':'드로우',Tripods:[]
    }));
    archer.part2.skills=archer.skills.slice(1).map(s=>({name:s.Name,api:20}));
    await page.route('**/api/character?*',route=>route.fulfill({json:archer}),{times:1});
    await page.goto(routingOrigin+pagePath({page:'nodes',name:'드로우표본'}));
    await share.waitFor({timeout:5000});
    assert.equal(await page.locator('#share-rows select').first().inputValue(),'궁니르');
    const originalBow=await ranks.allTextContents();
    await share.fill('60');
    assert.match(await page.locator('#share-cycle').innerText(),/사용 빈도 고정/);
    assert.notDeepEqual(await ranks.allTextContents(),originalBow);
    await checkProjectedCrit(ranks,20);
    await critHeader.click();
    assert.equal(await crit.locator('.critLocal .critLine').filter({hasText:'확정 치명'}).count(),4);
    assert.equal(await crit.locator('.critLocal .critLine').filter({hasText:'궁니르'}).locator('dd').innerText(),'확정 치명');
    await page.locator('#share-add').click();
    await page.locator('#share-rows select').nth(1).selectOption('드로우 조작 스킬');
    await second.fill('15');
    assert.match(await page.locator('#opt-results').innerText(),/묶음/);
    await page.locator('#share-rows select').nth(1).selectOption('이그니션 드로우');
    assert.equal(await ranks.count(),5);
    assert.equal(await page.locator('#share-rest').innerText(),'기타 25%');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.locator('#share-reset').click();
    assert.deepEqual(await ranks.allTextContents(),originalBow);
    await page.goto(routingOrigin);
    const homeOrder = await page.locator('#lostarkNoticeCardTop, #homeHeading, #searchForm, #homeRanking')
      .evaluateAll(nodes => nodes.map(node => node.id));
    assert.deepEqual(homeOrder, ['lostarkNoticeCardTop', 'homeHeading', 'searchForm', 'homeRanking']);
    assert.equal(await page.locator('#homeTools, #hero .eyebrow').count(), 0);
    await page.locator('#findName').click();
    assert.ok(await page.locator('#characterName').evaluate(node => node === document.activeElement));
    await page.locator('#characterName').fill(name);
    await page.locator('#searchButton').click();
    await page.waitForURL(routingOrigin+pagePath({page:'character',name}),{timeout:4000});
    await page.goto(routingOrigin + pagePath({ page:'character', name, mode:'estimate', support:'bard' }));
    const panel = page.locator('#part2Panel');
    await page.locator('#xpSummary').getByText('절실한 구원',{exact:true}).first().waitFor({ timeout:5000 });
    assert.equal(await page.locator('.xpBio > small').textContent(), '심연의 군주');
    assert.equal(await page.locator('.xpBio > small img').count(), 0);
    assert.deepEqual(await page.locator('.xpStats span').allTextContents(),['치명','특화','신속','기량']);
    assert.equal(await panel.locator('.xpPiece').count(),16);
    assert.equal(await panel.locator('.xpInfusion').count(),0);
    await page.locator('#characterExpectationsLink').click();
    await panel.locator('[aria-controls="ev-phase"]').click();
    assert.match(await panel.locator('#ev-phase .infTotal').innerText(), /1 \/ 8칸 부분 합계/);
    await page.locator('#characterOverviewLink').click();
    await panel.locator('.xpEquipment').waitFor();
    const passive = panel.locator('.xpPassiveIcons button');
    assert.equal(await passive.count(),1);
    assert.equal(await passive.getAttribute('aria-label'),'절실한 구원');
    await passive.click();
    assert.ok(await passive.evaluate(el=>el === document.activeElement));
    await passive.hover();
    assert.equal(await passive.evaluate(el=>getComputedStyle(el,'::after').display),'block');
    assert.equal(await page.locator('#xpSummary .xpSeal img').getAttribute('src'),'https://cdn-lostark.game.onstove.com/EFUI_IconAtlas/Buff/Buff_113.png');
    for (const [slot,file] of [['피해','damage'],['가속','haste']]) {
      const img = panel.locator('.xpGem').filter({hasText:slot}).locator('img');
      assert.equal(await img.getAttribute('src'),'https://cdn-lostark.game.onstove.com/test/'+file+'.png');
      await img.evaluate(node=>node.decode());
    }
    assert.equal(await panel.locator('.xpToggle, .xpTotals, .xpBook, .xpRank').count(), 0);
    assert.ok(await page.locator('#xpSummary .xpStats + .xpBox:has(.xpBook) + .xpRecords').count());
    await page.locator('#xpSummary .xpBook summary').first().click({timeout:3000});
    assert.ok(await page.locator('#xpSummary .xpBook[open]').count());
    assert.ok(await panel.locator('.xpAccessory .xpEffect').filter({hasText:'기본 공격력 +1080'}).first().isVisible());
    assert.ok(await panel.locator('.xpGemStep').filter({hasText:'11 → 12'}).first().isVisible());
    await panel.getByText('수집형 포인트',{exact:true}).click();
    assert.ok(await panel.getByText('100 / 200',{exact:true}).isVisible());
    await panel.getByText('아바타',{exact:true}).first().click();
    assert.ok(await panel.getByText('표본 모자',{exact:true}).isVisible());
    if (width >= 600) {
      await page.locator('.xpRecords summary').first().click();
      assert.ok(await page.getByText('크로체',{exact:true}).isVisible());
      assert.equal(await page.locator('.xpRecords a').getAttribute('href'),pagePath({page:'character',name:'다른표본'}));
    } else assert.ok(await page.locator('.xpRecords').isHidden());
    assert.equal(await panel.getByText(/장비 상세 표와 계산 기준|예상 전투력은 공식 수치와/).count(),0);
    const notice=await page.locator('#lostarkNoticeCardTop').boundingBox();
    const form=await page.locator('#searchForm').boundingBox();
    assert.ok(notice && form && notice.y+notice.height<=form.y);
    assert.ok(await panel.locator('.xpPiece [title="운명의 성물"]').count());
    assert.ok(await panel.locator('.xpPiece').filter({hasText:'기본 공격력 +1080'}).count());
    assert.ok(await panel.locator('.xpGemStep').filter({hasText:'10 → 11'}).count());
    assert.equal(new URL(page.url()).search,'');
    await page.locator('#characterNodesLink').click();
    assert.equal(await page.locator('#opt-role, .optControls, #p2-current').count(),0);
    assert.equal(await page.locator('.critHead strong').innerText(),'2.7%');
    assert.equal(await critDetails.isVisible(),false);
    const result = page.locator('#opt-results');
    const measured = page.locator('#opt-measured'), ideal = page.locator('#opt-theoretical');
    assert.equal(await page.locator('#opt-support > .p2Inputs input').count(),3);
    assert.equal(await ideal.locator('tbody tr').count(),5);
    assert.match(await page.locator('#opt-best').innerText(),/이론 추천/);
    assert.ok(await page.locator('.optOutput').isVisible());
    const idealText = await ideal.textContent();
    assert.match(idealText,/이론상 최대 효율 TOP 5/);
    assert.equal(await measured.locator('tbody tr').count(),0);
    await page.locator('#opt-attackEfficiency').fill('98.5');
    await pet.locator('summary').click();
    await targetPet.selectOption('특화');
    assert.match(await page.locator('#opt-specHint').textContent(),/1,710/);
    await targetPet.selectOption('신속');
    assert.match(await pet.innerText(),/신속 1,810/);
    assert.equal(await page.locator('#opt-attackEfficiency').inputValue(),'98.5');
    await targetPet.selectOption('api');
    await pet.locator('summary').click();
    await page.locator('#opt-identityEfficiency').fill('85');
    assert.equal(await measured.locator('tbody tr').count(),0);
    await page.locator('#opt-brandEfficiency').fill('99');
    assert.equal(await measured.locator('tbody tr').count(),5);
    assert.match(await page.locator('#opt-best').innerText(),/실측 기반 추천/);
    const measuredText = await measured.textContent();
    assert.match(measuredText,/실측 기반 TOP 5/);
    assert.match(measuredText,/무공백 최소 신속/);
    assert.match(measuredText,/파티 딜 변화/);
    await panel.locator('.optIdentity > summary').click();
    await page.getByText(/파티 기본 공격력 · 버프 강도/).click();
    await page.locator('#opt-delay').fill('6');
    assert.notEqual(await ideal.textContent(),idealText);
    await page.locator('#opt-delay').fill('0');
    await page.getByText(/파티 기본 공격력 · 버프 강도/).click();
    assert.match(measuredText,/3,281개/);
    assert.equal(await ideal.textContent(),idealText);
    if (process.env.PART2_SCREENSHOTS) await page.screenshot({ path:'tmp/efficiency-'+width+'.png', fullPage:true });
    await page.locator('#opt-ranks > summary').click();
    await checkProjectedCrit(measured.locator('tbody tr'),0);
    assert.ok(await measured.locator('.optTopTable').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await panel.getByText('이론 순위 비교').click();
    assert.ok(await ideal.isVisible());
    await checkProjectedCrit(ideal.locator('tbody tr'),0);
    assert.ok(await ideal.locator('.optTopTable').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.locator('#opt-cast').selectOption('1');
    assert.match(await measured.textContent(),/5% → 5%/);
    assert.notEqual(await measured.textContent(),measuredText);
    await page.locator('#opt-cast').selectOption('mix');
    assert.equal(await measured.locator('tbody tr').count(),0);
    await page.locator('#opt-count0').fill('2');
    await page.locator('#opt-count2').fill('1');
    assert.match(await measured.textContent(),/10% → 10%/);
    await page.locator('#opt-direct').check();
    await page.locator('#opt-damage0').fill('25');
    await page.locator('#opt-damage2').fill('75');
    assert.match(await measured.textContent(),/12.5% → 12.5%/);
    await page.locator('#opt-major').fill('50');
    assert.equal(await ideal.textContent(),idealText);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    await page.locator('#opt-cast').selectOption('default');
    await page.locator('#opt-major').fill('0');
    await page.locator('#opt-brandEfficiency').fill('0');
    assert.notEqual(await measured.textContent(),measuredText);
    assert.equal(await ideal.textContent(),idealText);
    await page.locator('#opt-attackEfficiency').fill('101');
    assert.equal(await measured.locator('tbody tr').count(),0);
    assert.equal(await ideal.textContent(),idealText);
    await page.locator('#opt-attackEfficiency').fill('98.5');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1),true);
    await page.locator('#opt-reset').click();
    assert.equal(await page.locator('#opt-attackEfficiency').inputValue(),'');
    assert.equal(await page.locator('#opt-role, .optControls, #p2-current').count(),0);
    assert.ok(await ideal.isVisible());
    assert.ok(await page.locator('#opt-best').isVisible());
    assert.equal(await page.locator('#recommendPanel').isVisible(),false);
    assert.equal(await page.locator('#evolutionPanel').isVisible(),false);
    if (process.env.PART2_SCREENSHOTS) await page.screenshot({ path:'tmp/part2-nodes-'+width+'.png', fullPage:true });
    await page.reload();
    await page.locator('#opt-best').waitFor({ timeout:5000 });
    await page.locator('#characterCombatLink').click();
    assert.equal(await panel.locator('.skName').innerText().then(t=>t.includes('아리아')), true);
    assert.match(await panel.innerText(),/아리아/);
    assert.match(await panel.locator('.skGems').innerText(),/Lv.11 피해/);
    assert.match(await panel.locator('.skGems').innerText(),/Lv.10 가속/);
    assert.equal(await panel.locator('.skNone').innerText(),'트라이포드 없음');
    const copy = panel.getByRole('button',{name:'스킬 코드 복사'});
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:null, configurable:true}));
    await copy.click();
    const manual = panel.locator('.skCopy textarea');
    await manual.waitFor({state:'visible',timeout:3500});
    assert.equal(await manual.inputValue(),'AB'.repeat(64));
    await page.route('**/api/skill-code?*', route=>route.fulfill({status:502,json:{error:'조회 실패'}}));
    await copy.click();
    await panel.locator('.skCopy a').waitFor({state:'visible',timeout:3500});
    assert.equal(await manual.isVisible(),false);
    assert.equal(await copy.isEnabled(),true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1),true);
    if (process.env.PART2_SCREENSHOTS) await page.screenshot({ path:'tmp/part2-combat-'+width+'.png', fullPage:true });
    await page.locator('#siteSimulatorLink').click();
    assert.equal(await panel.locator('#upDock').isVisible(),false);
    assert.equal(await panel.locator('#p2-chance, #p2-gem10, #p2-injections').count(),0);
    assert.equal(await page.locator('#powerSnapshotPanel').isVisible(),false);
    assert.equal(await panel.getByText(/1부 보석/).count(),0);
    assert.equal(await panel.locator('#upgrades').isVisible(),true);
    await panel.locator('#upFilter').selectOption({label:'위상 상승'});
    assert.equal(await panel.locator('#upCustom, #upOptions, #upEdit, #upGemMethod').count(),0);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    assert.equal(await page.locator('[data-tab="ratio"], #part2ClassPanel, a[href="/ratios"]').count(), 0);
    assert.deepEqual(await page.locator('.tabButtonGroup a').allTextContents().then(items => items.map(s => s.trim())),
      ['메인', '스펙업 가이드', '시뮬레이터', '거래소']);
    await page.goto(routingOrigin+'/simulator');
    assert.equal(await page.locator('#searchHint').isVisible(),true);
    assert.equal(await page.locator('#upgrades').count(),0);
    await page.locator('#siteBuildLink').click();
    assert.equal(await page.locator('#searchHeading').innerText(),'시뮬레이터');
    assert.equal(await page.locator('#part2Panel').isVisible(),false);
    await page.keyboard.press('Control+k');
    assert.ok(await page.locator('#characterName').evaluate(el=>el===document.activeElement));
    await page.route('**/api/character?*',route=>route.fulfill({status:404,json:{error:'검색 결과가 없습니다.'}}),{times:1});
    await page.locator('#characterName').fill('없는캐릭터');
    await page.locator('#searchButton').click();
    await page.getByText('검색 결과가 없습니다.',{exact:true}).waitFor({timeout:3000});
    assert.equal(await page.locator('#characterRetryButton').isVisible(),false);
    assert.equal(await page.locator('#siteSimulatorLink').getAttribute('href'),'/simulator');
    await page.route('**/api/character?*',route=>route.fulfill({status:503,json:{error:'일시적 오류'}}),{times:1});
    await page.locator('#searchButton').click();
    await page.locator('#characterRetryButton').waitFor({timeout:3000});
    assert.equal(await page.locator('#characterRefreshButton').isVisible(),false);
    assert.equal(await page.locator('#characterName').inputValue(),'없는캐릭터');
    await page.goto(routingOrigin+'/simulator');
    assert.equal(await panel.locator('details[open]').count(),0);
    await panel.getByText('슬롯 재련 · 다음 한 단계').click();
    await page.locator('#p2-chance').fill('50');
    await page.locator('#p2-gain').fill('50');
    await page.locator('#p2-gold').fill('100');
    assert.match(await page.locator('#p2-honing').textContent(),/기대 골드175/);
    await page.locator('#p2-extraGold').fill('20');
    assert.match(await page.locator('#p2-honing').textContent(),/기대 골드205/);
    await page.locator('#p2-artisan').fill('100');
    assert.equal(await page.locator('#p2-chance').inputValue(),'100');
    assert.equal(await page.locator('#p2-extraGold').isDisabled(),true);
    assert.match(await page.locator('#p2-honing').textContent(),/기대 골드100/);
    await page.locator('#p2-artisan').fill('0');
    assert.equal(await page.locator('#p2-chance').inputValue(),'50');
    assert.equal(await page.locator('#p2-extraGold').inputValue(),'20');
    assert.match(await page.locator('#p2-honing').textContent(),/기대 골드205/);
    await panel.getByText('마력 주입 · 변성 예산').click();
    await page.locator('#p2-injections').fill('2');
    await page.locator('#p2-injectionCost').fill('100');
    await page.locator('#p2-changes').fill('3');
    await page.locator('#p2-changeCost').fill('15');
    assert.match(await page.locator('#p2-budget').textContent(),/합계 골드290/);
    await panel.getByText('보석 합성 비용').click();
    await page.locator('#p2-gem10').fill('100');
    assert.match(await page.locator('#p2-gems').textContent(),/600/);
    await panel.getByText('카드 · 속성별 받는 피해 계산').click();
    await page.locator('#p2-element').fill('-15');
    await page.locator('#p2-allElements').fill('-30');
    assert.match(await page.locator('#p2-incoming').textContent(),/-30%/);
    await page.locator('#p2-slot').selectOption('허리띠');
    assert.match(await page.locator('#p2-materials').textContent(),/생명의 수호석/);
    if (process.env.PART2_SCREENSHOTS) await page.screenshot({ path:'tmp/part2-growth-'+width+'.png', fullPage:true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1),true);
    await page.locator('[data-tab="market"]').click();
    const materials = page.locator('#part2MaterialMarket .priceCell');
    await materials.last().getByText(/개당/).waitFor({timeout:5000});
    assert.equal(await materials.count(),10);
    await page.locator('#part2MaterialMarket button:enabled').waitFor();
    assert.equal(await materials.locator('img').count(),10);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(process.env.UPGRADE_PREVIEW) await page.locator('#marketPanel').screenshot({path:'tmp/market-'+width+'.png'});
    await page.locator('[data-market-tab="scroll"]').click();
    await page.locator('#scrollMarket button:enabled').waitFor({timeout:5000});
    const scrolls = page.locator('.scRow');
    assert.equal(await scrolls.count(),5);
    await page.locator('#scPhase').selectOption('1');
    assert.match(await scrolls.first().innerText(),/1,111 G[\s\S]*주문서 구매/);
    assert.match(await scrolls.nth(1).innerText(),/매물 없음/);
    await page.locator('#scrollMarket button').click();
    await scrolls.first().getByText(/2,222 G/).first().waitFor({timeout:5000});
    assert.match(await scrolls.first().locator('.scControllers').innerText(),/0개/);
    await page.locator('#scReroll').selectOption('3');
    assert.match(await page.innerText('#scrollMarket [role=status]'),/골드 환산 제외/);
    for (const [i,value] of ['301.7','679.4','163.2','248.9','119.6'].entries())
      assert.ok((await scrolls.nth(i).locator('.scControllers').innerText()).includes(value+'개'));
    await scrolls.first().locator('summary').click();
    assert.match(await scrolls.first().innerText(),/평균 변성/);
    await page.locator('#scSlot').selectOption({index:await page.locator('#scSlot option').count()-1});
    await page.locator('#scPhase').selectOption('1');
    assert.match(await scrolls.nth(1).locator('.scDecision').innerText(),/직접 주입/);
    await page.locator('#scPhase').selectOption('9');
    assert.match(await scrolls.nth(1).innerText(),/위상 하락/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.locator('[data-market-tab="gem"]').click();
    assert.equal(await page.locator('#part2GemMarket .priceCell').count(),12);
    await page.locator('#part2GemMarket').getByText(/12,345 G/).last().waitFor({timeout:5000});
    assert.deepEqual(errors,[]);
  } catch (error) {
    console.error(errors, (await page.locator('body').innerText()).slice(0,700));
    throw error;
  } finally { await page.close(); }
}

async function verifyUpgradeTable(width) {
  const page=await browser.newPage({viewport:{width,height:880}});
  try {
    const guide=structuredClone(reference);
    const icons='https://cdn-lostark.game.onstove.com/test/';
    guide.equipment.forEach((e,i)=>{ e.Icon=icons+'slot-'+i+'.png'; });
    guide.skills.forEach(s=>{ s.Icon=icons+'skill.png'; s.DamageGem.Icon=icons+'damage.png'; });
    await page.route('https://cdn-lostark.game.onstove.com/**',route=>route.fulfill({
      contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="42" height="42"/>'
    }));
    await page.route('**/api/**',route=>{
      const url=new URL(route.request().url());
      if(url.pathname==='/api/character') return route.fulfill({json:guide});
      if(url.searchParams.get('kind')==='scroll') return route.fulfill({json:{ok:true,apiVersion:reference.apiVersion,items:[
        {name:'3등급 목걸이 마력 주입 주문서',price:100000,bundleCount:1},
        {name:'2등급 목걸이 마력 주입 주문서',price:160000,bundleCount:1},
        {name:'5등급 목걸이 마력 주입 주문서',price:30000,bundleCount:1},
        {name:'3등급 귀걸이 마력 주입 주문서',price:900000,bundleCount:1},
      ]}});
      const name=url.searchParams.get('name'),price=referencePrices[name] ?? (name?.endsWith('보석') ? 500000 : null);
      return route.fulfill({json:{ok:true,apiVersion:reference.apiVersion,name,item:price?{price,bundleCount:1}:null}});
    });
    await page.goto(routingOrigin+pagePath({page:'character',name:'효율표본'}));
    const tab = page.locator('#characterExpectationsLink');
    await tab.click();
    const expectationsUrl = routingOrigin+'/character/'+encodeURIComponent('효율표본')+'/expectations';
    await page.waitForURL(expectationsUrl);
    await page.reload();
    await page.locator('#characterExpectationsLink[aria-current="page"]').waitFor({timeout:4000});
    assert.equal(await page.locator('.xpEquipment').count(),0);
    await page.locator('[aria-controls="ev-infusion"][aria-pressed="true"]').waitFor({timeout:5000});
    assert.deepEqual(await page.locator('.evTabs button').allInnerTexts(),['마력 주입','위상']);
    assert.equal(await page.locator('#ev-polish').count(),0);
    assert.equal(await page.locator('#ev-phase').isVisible(),false);
    const infusion = page.locator('.xpInfusion');
    await infusion.locator('.infQuote button:enabled').waitFor({timeout:5000});
    const slots = infusion.locator('.infRows .infGrid');
    assert.deepEqual(await slots.locator('b').allTextContents(),['목걸이','귀걸이 1','귀걸이 2','반지 1','반지 2','팔찌','인장','성물']);
    assert.match(await slots.first().innerText(),/2,330\.5회/);
    assert.match(await slots.first().innerText(),/8,179,991 G/);
    const current = slots.first().locator('.infOptions .xpEffect');
    assert.deepEqual(await current.allTextContents(),['위력 최상','위력 하']);
    assert.deepEqual(await current.evaluateAll(nodes=>nodes.map(el=>el.dataset.rank)),['최상','하']);
    assert.notEqual(...await current.evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).color)));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    assert.equal(await slots.first().locator('.evGold').getAttribute('data-cost-grade'),'최하');
    assert.equal(await infusion.locator('.infTotal .evGold').getAttribute('data-cost-grade'),'상');
    assert.equal(await page.locator('.evLegend > span').count(),5);
    assert.match(await infusion.locator('.infTotal').innerText(),/전체 합계/);
    if(process.env.INF_PREVIEW) await page.screenshot({path:join(process.env.INF_PREVIEW,'tab-'+width+'.png')});
    if(process.env.INF_PREVIEW) await infusion.screenshot({
      path:join(process.env.INF_PREVIEW,'inf-'+width+'.png'),
      style:'#characterNav,#toTop{visibility:hidden}'
    });
    await infusion.locator('.infRoll').selectOption('3');
    assert.match(await slots.first().innerText(),/193\.4회/);
    assert.equal(await infusion.locator('.infTotal .evGold').getAttribute('data-cost-grade'),'최하');
    assert.match(await slots.first().innerText(),/248\.9개/);
    await page.locator('#characterOverviewLink').click();
    await page.locator('.xpEquipment').waitFor();
    await page.goBack();
    await page.waitForURL(expectationsUrl);
    assert.equal(await infusion.locator('.infRoll').inputValue(),'3');
    await infusion.locator('.infMode').selectOption('4');
    assert.match(await slots.first().innerText(),/달성 완료/);
    assert.doesNotMatch(await infusion.innerText(),/위상/);
    await page.locator('[aria-controls="ev-phase"]').click();
    const phase=page.locator('#ev-phase');
    const phaseRows=phase.locator('.infRows .phGrid');
    await phaseRows.first().locator('.phSave').waitFor({timeout:5000});
    assert.match(await phaseRows.first().innerText(),/목표 초과/);
    assert.match(await phaseRows.nth(1).innerText(),/추가/);
    assert.match(await phaseRows.nth(3).innerText(),/매물 없음/);
    assert.match(await phaseRows.last().innerText(),/비교 대상 외/);
    assert.match(await phaseRows.first().innerText(),/46\.5회/);
    assert.match(await phaseRows.last().innerText(),/32회/);
    assert.equal(await phase.locator('.infRoll').count(),0);
    await phase.locator('.infMode').selectOption('recreate');
    assert.match(await phaseRows.first().innerText(),/1 → 5위상/);
    await phase.locator('.infMode').selectOption('5');
    assert.match(await phaseRows.first().innerText(),/달성 완료/);
    assert.match(await phaseRows.last().innerText(),/4 → 5위상/);
    await phase.locator('.infMode').selectOption('11');
    assert.match(await phaseRows.first().innerText(),/5 → 11위상/);
    assert.match(await phaseRows.first().innerText(),/2등급 · 8위상/);
    await phase.locator('.phRank').selectOption('5');
    assert.match(await phaseRows.first().innerText(),/위상 하락/);
    await phase.locator('.phRank').selectOption('3');
    assert.match(await phaseRows.first().innerText(),/7 → 11위상/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.route('**/api/market-prices?*',route=>route.fulfill({status:503,json:{}}),{times:3});
    await phase.locator('.infQuote button').click();
    await phase.locator('.infQuote button:enabled').waitFor({timeout:5000});
    assert.match(await infusion.locator('.infTotal').innerText(),/시세 미확인/);
    assert.match(await phase.locator('.infTotal').innerText(),/시세 미확인/);
    await page.locator('[aria-controls="ev-infusion"]').click();
    assert.equal(await infusion.locator('.infMode').inputValue(),'4');
    assert.equal(await infusion.locator('.infRoll').inputValue(),'3');
    await page.goto(routingOrigin+'/simulator?character=효율표본');
    await page.locator('#upLoading[aria-busy=false]').waitFor({state:'attached',timeout:5000});
    assert.equal(await page.locator('#upList, #upCount').count(),0);
    assert.equal(await page.locator('#upgrades details[open]').count(),0);
    assert.equal(await page.locator('#upTotals').isVisible(),false);
    assert.equal(await page.locator('#upPathRows button').count(),0);
    await page.locator('#upPaths > summary').click();
    await page.locator('#upPathRows button').first().waitFor({timeout:3000});
    assert.match(await page.locator('#upPathRows').innerText(),/위상 상승/);
    await page.locator('#upPaths > summary').click();
    assert.deepEqual(await page.locator('.upSections button').allTextContents(),['추천 순위','목표별 순서']);
    assert.equal(await page.locator('#upCustom, #upOptions, #upAdd, #upFetch').count(),0);
    await page.locator('#upFilter').selectOption('승급');
    assert.match(await page.locator('#upTop').innerText(),/유물 5 → 고대 0/);
    assert.doesNotMatch(await page.locator('#upTop').innerText(),/고대 5/);
    await page.locator('#upFilter').selectOption('연마');
    assert.match(await page.locator('#upTop').innerText(),/고대 0 → 1/);
    await page.locator('#upFilter').selectOption('보석');
    assert.match(await page.locator('#upTop').innerText(), /2개 구매/);
    await page.locator('#upFilter').selectOption('');
    assert.deepEqual(await page.locator('#characterNav a').allTextContents(),['캐릭터 분석','특성 최적화','스킬','기댓값']);
    assert.equal(await page.locator('#upSettings').isVisible(),false);
    assert.equal(await page.locator('.scrollLink').getAttribute('href'),'/market?category=scroll');
    const target=page.locator('#upSettings #upTarget');
    assert.equal(await target.isVisible(),false);
    assert.equal(await page.locator('#upGoals,#upTargetStatus,.upHeader #upTarget').count(),0);
    const top=page.locator('#upTop button');
    assert.equal(await top.count(),5);
    assert.match(await top.first().locator('.upArt img').getAttribute('src'),/buff_210\.png/i);
    assert.equal(await top.locator('.upArt:has(img)').count(),5);
    assert.ok(await top.locator('.upArt img + img').count()>0);
    await page.locator('#upFilter').selectOption('보석');
    assert.deepEqual(await top.first().locator('.upGemArt img').evaluateAll(nodes=>nodes.map(img=>img.src)),
      [icons+'skill.png',icons+'damage.png']);
    await top.first().locator('.upGemArt img').first().dispatchEvent('error');
    assert.equal(await top.first().locator('.upGemArt img').count(),1);
    await page.locator('#upFilter').selectOption('');
    await top.first().click();
    assert.equal(await page.locator('#upTop button[aria-pressed=true]').count(),1);
    const manuals=page.getByRole('checkbox',{name:'각인 비법서 포함'});
    assert.ok(await manuals.isChecked());
    await page.locator('#upFilter').selectOption('각인');
    await manuals.uncheck();
    assert.equal(await page.locator('#upFilter').inputValue(),'');
    assert.equal(await page.locator('#upFilter option[value="각인"]').count(),0);
    assert.doesNotMatch(await page.locator('#upTop').innerText(),/비법서|각인/);
    assert.match(await page.locator('#upTotals').textContent(),/선택 0개/);
    await page.locator('#upPaths > summary').click();
    await page.locator('#upPathRows button').first().waitFor({timeout:3000});
    assert.doesNotMatch(await page.locator('#upPathRows').innerText(),/각인/);
    await page.locator('#upPaths > summary').click();
    await manuals.check();
    assert.equal(await page.locator('#upTop button[aria-pressed=true]').count(),1);
    await page.locator('[aria-controls="upSettings"]').click();
    assert.equal(await page.locator('#upMode').isVisible(),false);
    assert.equal(await page.locator('#upBudget,#upRemaining').count(),0);
    assert.equal(await page.locator('#upDock').isVisible(),false);
    const path=page.locator('#upSteps li');
    assert.equal(await path.count(),0);
    assert.ok(await target.isVisible());
    await target.fill('11000');
    assert.equal(await target.inputValue(),'11000');
    assert.ok(await path.count()>5);
    const swaps=page.locator('#upSteps li[data-kind="승급"]');
    assert.equal(await swaps.count(),2);
    for (const row of await swaps.all()) {
      assert.match(await row.locator('.pathAction').innerText(),/유물 5 → 고대 0/);
      assert.match(await row.locator('.pathCost').innerText(),/^0 G/);
      assert.equal(await row.locator('.pathPower small').innerText(),'+0점');
      const part=(await row.locator('strong').innerText()).split(' · ')[0];
      const next=row.locator('xpath=following-sibling::li[1]');
      assert.equal(await next.locator('strong').innerText(),part+' · 고대 · 연마');
      assert.match(await next.locator('.pathAction').innerText(),/0 → 1/);
      assert.match(await next.locator('.pathCost').innerText(),/^4,500 G/);
    }
    assert.match(await page.locator('#upPathNote').innerText(),/비법서/);
    const costWithManuals=await page.locator('#upPathCost').innerText();
    await manuals.uncheck();
    assert.doesNotMatch(await page.locator('#upPathNote').innerText(),/비법서/);
    assert.equal(await page.locator('#upSteps [data-kind="각인"]').count(),0);
    assert.notEqual(await page.locator('#upPathCost').innerText(),costWithManuals);
    await page.locator('[aria-controls="upRecommendations"]').click();
    assert.ok(!await manuals.isChecked());
    assert.doesNotMatch(await page.locator('#upTop').innerText(),/비법서/);
    await page.locator('[aria-controls="upSettings"]').click();
    await manuals.check();
    assert.equal(await page.locator('#upPathCost').innerText(),costWithManuals);
    const goldOnly=page.locator('#upGoldOnly');
    await goldOnly.click();
    assert.ok(await manuals.isDisabled() && !await manuals.isChecked());
    assert.equal(await goldOnly.getAttribute('aria-pressed'),'true');
    assert.deepEqual([...new Set(await path.evaluateAll(els=>els.map(el=>el.dataset.kind)))].sort(),['마력 주입','보석','재련']);
    assert.match(await page.locator('#upGap').innerText(),/목표 달성 예상/);
    assert.doesNotMatch(await page.locator('#upSteps').innerText(),/비법서|동일 장비|각인|연마|승급/);
    await target.fill('14000');
    assert.equal(await path.count(),122);
    assert.match(await page.locator('#upGap').innerText(),/목표 달성 예상/);
    assert.equal(await page.locator('#upSteps li[data-kind="마력 주입 옵션"]').count(),1);
    assert.equal(await page.locator('#upRaids,#upRolls,.pathRaids').count(),0);
    const relic=page.locator('#upRelic'), accessory=page.locator('#upAccessory');
    const previousCost=await page.locator('#upPathCost').innerText();
    const task=page.waitForEvent('worker',{timeout:5000});
    await relic.fill('1');
    await accessory.fill('3');
    assert.match((await task).url(),/upgrade-worker/);
    const allocation=page.locator('#upAllocation');
    await allocation.waitFor({timeout:6000});
    assert.match(await allocation.textContent(),/보구 제어기 추천성물 × 1개/);
    assert.match(await allocation.textContent(),/장신구 제어기 추천목걸이 × 1개.*귀걸이 1 × 1개.*귀걸이 2 × 1개/);
    assert.notEqual(await page.locator('#upPathCost').innerText(),previousCost);
    assert.match(await page.locator('#upSteps').innerText(),/평균 .*개.*절약/);
    await allocation.locator('button').first().click();
    assert.match(await page.locator('#upSteps li:focus').innerText(),/보구 제어기/);
    assert.match(await page.locator('#upSteps li:focus').innerText(),/4 → 5[\s\S]*경험치 \+45 · 즉시 상승 0.65%/);
    assert.match(await page.locator('#upSteps').innerText(),/경험치 \+35 · 즉시 상승 0.45%/);
    assert.match(await page.locator('#upSteps').innerText(),/경험치 \+25 · 즉시 상승 0.25%/);
    assert.equal(await page.locator('#upCompare,#upRolls,#upRaids').count(),0);
    assert.match(await page.locator('#upSteps').innerText(),/유지 → .*변성/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await accessory.fill('-1');
    assert.match(await page.locator('#upGap').innerText(),/정수/);
    assert.equal(await path.count(),0);
    await accessory.fill('');
    await relic.fill('0');
    assert.equal(await page.locator('#upPathCost').innerText(),previousCost);
    assert.equal(await allocation.isVisible(),false);
    await target.fill('20000');
    assert.match(await page.locator('#upGap').innerText(),/부족/);
    assert.equal(await path.last().locator('.pathCost small').innerText(),'누적 '+await page.locator('#upPathCost').innerText());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await goldOnly.click();
    assert.ok(await manuals.isEnabled() && await manuals.isChecked());
    await target.fill('');
    await page.locator('[aria-controls="upRecommendations"]').click();
    await page.locator('#upBack').click();
    assert.equal(await page.locator('#upTop button[aria-pressed=true]').count(),0);
    await page.locator('#upForward').click();
    assert.equal(await page.locator('#upTop button[aria-pressed=true]').count(),1);
    await page.locator('#upBack').click();
    const rows=top;
    assert.match(await rows.first().innerText(),/비법서 100개/);
    assert.match(await rows.nth(1).innerText(),/122\.47/);
    assert.match(await top.first().locator('b').innerText(), /^\+[\d,.]+점$/);
    await page.locator('[aria-controls="upSettings"]').click();
    assert.equal(await target.inputValue(),'');
    await target.fill('8800');
    assert.equal(await target.inputValue(),'8800');
    assert.match(await page.locator('#upGap').innerText(),/충족.*121.96/);
    await target.fill('9100');
    assert.match(await page.locator('#upGap').innerText(),/목표 달성 예상/);
    const originalPath=await path.allTextContents();
    await page.locator('[aria-controls="upRecommendations"]').click();
    assert.equal(await target.inputValue(),'9100');
    await rows.nth(1).click();
    assert.equal(await target.isVisible(),false);
    await page.locator('[aria-controls="upSettings"]').click();
    assert.equal(await page.locator('#upSettings').isVisible(),true);
    assert.deepEqual(await path.allTextContents(),originalPath);
    assert.ok(await target.isVisible());
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    if(process.env.UPGRADE_PREVIEW) {
      await page.locator('#upSettings').evaluate(el=>el.scrollIntoView());
      await page.screenshot({path:'tmp/goal-'+width+'.png'});
    }
    await page.locator('[aria-controls="upRecommendations"]').click();
    assert.match(await page.locator('#upTotals').innerText(),/9,044.43/);
    await page.locator('#upClear').click();
    assert.match(await page.locator('#upTotals').innerText(),/선택 0개/);
    await page.locator('#upBack').click();
    await page.locator('#upMode').selectOption('piece');
    assert.equal(await rows.filter({hasText:'공동 1위'}).count(),3);
    await page.locator('#upMode').selectOption('bundle');
    assert.equal(await page.locator('#upTop button[aria-pressed=true]').count(),1);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    if(process.env.UPGRADE_PREVIEW) {
      await page.locator('#upTop').evaluate(el=>el.scrollIntoView());
      await page.screenshot({path:'tmp/upgrade-'+width+'.png'});
    }
    await page.locator('#upPaths > summary').click();
    await page.locator('#upPathRows button').first().click();
    assert.equal(await page.inputValue('#upMode'), 'piece');
    await page.locator('#siteBuildLink').click();
    const changes = page.locator('.labChanges > div');
    const chest=page.locator('[aria-label="상의 · 연마 높이기"]');
    await chest.click();
    assert.match(await changes.innerText(),/유물 5 → 고대 0/);
    assert.match(await page.innerText('.labResult'),/\b0 G/);
    await chest.click();
    assert.match(await changes.innerText(),/고대 1/);
    assert.match(await page.innerText('.labResult'),/4,500 G/);
    await page.locator('[data-action="reset"]').click();
    await page.locator('[data-group="장신구"] [data-control]:first-child [data-step="1"]:enabled').first().click({timeout:4000});
    assert.match(await changes.first().innerText(), /위상/);
    assert.match(await page.innerText('.labResult'), /\+[\d,.]+점/);
    assert.doesNotMatch(await page.innerText('.labResult'), /%/);
    await page.locator('[data-action="gems"]').click();
    assert.match(await page.locator('.labControl.changed output').filter({hasText:'→'}).first().innerText(), /\d+→\d+/);
    const total = await changes.count();
    assert.ok(total > 1);
    await page.locator('[data-action="undo"]').click();
    assert.equal(await changes.count(), 1);
    await page.locator('[data-action="redo"]').click();
    assert.equal(await changes.count(), total);
    await page.locator('[data-action="reset"]').click();
    assert.equal(await changes.count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  } finally { await page.close(); }
}
async function verifySiteInfo(width) {
  const page = await browser.newPage({ viewport:{ width, height:800 } });
  const footer = page.locator('.pickFooter');
  const verifyLayout = async current => {
    assert.equal(await current.locator('.pickFooter a').count(),4);
    assert.ok(await current.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  };
  try {
    await page.route('**/api/**', r=>r.fulfill({json:{}}));
    await page.goto(routingOrigin);
    assert.equal(await page.locator('script[data-sdkn]').count(),0);
    await verifyLayout(page);
    const popup = page.waitForEvent('popup',{timeout:5000});
    await footer.getByText('개인정보처리방침').click();
    const privacy = await popup;
    await privacy.waitForLoadState();
    assert.equal(privacy.url(),routingOrigin+'/privacy');
    assert.match(await privacy.locator('article').innerText(),/Vercel Web Analytics/);
    assert.match(await privacy.locator('article').innerText(),/현재 Google 광고는 게재하지 않습니다/);
    await verifyLayout(privacy);
    await privacy.close();
    await footer.getByText('서비스 소개').click();
    assert.equal(page.url(),routingOrigin+'/about');
    assert.match(await page.locator('article').innerText(),/비공식 팬메이드/);
    await footer.getByText('문의 및 오류 제보').click();
    assert.equal(page.url(),routingOrigin+'/about#contact');
    assert.equal(await page.locator('#contact a').getAttribute('href'),'mailto:zjazj124@gmail.com');
    await footer.getByText('데이터 출처').click();
    assert.equal(page.url(),routingOrigin+'/about#sources');
    assert.match(await page.locator('#sources').innerText(),/Open API[\s\S]*인벤/);
    await verifyLayout(page);
    assert.equal((await page.goto(routingOrigin+'/missing-page')).status(),404);
    await verifyLayout(page);
  } finally { await page.close(); }
}
async function verifyAnalytics() {
  const page = await browser.newPage();
  const origin = 'https://xxapick.app';
  const scripts = [];
  // Exercise the production host with the local build. No test traffic leaves the browser.
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/_vercel/insights/script.js') {
      scripts.push(url.pathname);
      return route.fulfill({ contentType:'application/javascript', body:'/* inspect the SDK queue */' });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status:503, json:{} });
    if (route.request().isNavigationRequest()) return route.fulfill({path:join(publicRoot,'index.html')});
    if (url.pathname === '/app.js' || url.pathname.startsWith('/brand/'))
      return route.fulfill({path:join(publicRoot,url.pathname)});
    return route.abort();
  });
  const views = () => page.evaluate(() => window.vaq.filter(([type])=>type==='pageview').map(([,data])=>data));
  try {
    await page.goto(origin+pagePath({page:'nodes',name:'비공개표본',mode:'estimate'}));
    await page.locator('#characterRetryButton').waitFor({timeout:5000});
    assert.equal(await page.locator('script[data-disable-auto-track="1"]').count(),1);
    await page.locator('#characterRetryButton').click();
    await page.locator('#siteBuildLink').click();
    await page.locator('#siteBuildLink').click();
    await page.goBack();
    await page.waitForFunction(()=>document.body.dataset.sitePage==='nodes',null,{timeout:5000});
    assert.equal(scripts.length,1);
    assert.deepEqual(await views(),['/character/nodes','/build','/character/nodes'].map(path=>({path,route:path})));
    await page.goto(origin+pagePath({page:'simulator',name:'다른표본',scenario:'private'}));
    assert.deepEqual(await views(),[{path:'/simulator',route:'/simulator'}]);
    const sent = await page.evaluate(() => {
      const [,filter]=window.vaq.find(([type])=>type==='beforeSend');
      return filter({type:'pageview',url:location.href+'#private'});
    });
    assert.deepEqual(sent,{type:'pageview',url:origin+'/simulator'});
  } finally { await page.close(); }
}
try {
  await verifyAnalytics();
  await verifySiteInfo(390);
  await verifySiteInfo(1440);
  await verifyUpgradeTable(390);
  await verifyUpgradeTable(1440);
  await verifyPart2(390);
  await verifyPart2(1440);
  console.log('KR Part 2 API fixture, comparison, mana, growth and market passed');
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
  if (!chromeDebugLogExisted) await unlink(chromeDebugLog).catch(() => {});
}
