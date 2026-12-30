import { candidates, compareGrowth, cost, growthSteps } from './upgrade.js';
import { combine, itemGrowth } from './upgrade-growth.js';
import { INFUSION_SLOTS, gemPlan } from './part2-rules.js';
import { engravingIcon } from './engraving-icons.js';

// Each choice is a complete delta from the equipped item, never from the last click.
export function buildControls(data) {
  const model = data.part2;
  const pieces = candidates(data);
  const items = [];
  const counts = new Map();
  const single = (key, item) => candidates({
    ...data, part2: { gear: [], gems: [], books: [], [key]: [item] },
  })[0];
  function control(item, name, level, choices, note = '') {
    const list = item.type === '보석' ? choices : choices.filter(c => c.change);
    item.controls.push({ name, level, choices: list, note });
  }
  for (const gem of model.gems) {
    const slot = gem.slot === '피해' ? 'DamageGem' : gem.slot === '가속' ? 'HasteGem' : null;
    const icon = data.skills?.find(s => s.Name === gem.skill)?.[slot]?.Icon;
    const item = { name: gem.skill, type: '보석', icon, controls: [] };
    const steps = [];
    for (let lv = gem.level; Number.isInteger(lv) && lv < 12; lv++) {
      const step = single('gems', { ...gem, level: lv });
      if (!step) break;
      steps.push(step);
    }
    control(item, gem.slot, gem.level, steps.map((step, i) => ({
      level: gem.level + i + 1, change: combine(steps.slice(0, i + 1).map(s => s.change)),
      gold: 0, ...gemPlan(gem.level, gem.level + i + 1, steps[0].bound),
    })));
    items.push(item);
  }
  for (const gear of model.gear) {
    const n = counts.get(gear.type) || 0;
    counts.set(gear.type, n + 1);
    const raw = data.equipment?.filter(e => e.Type === gear.type)[n];
    const accessory = INFUSION_SLOTS.includes(gear.type);
    const name = ['귀걸이','반지'].includes(gear.type) ? gear.type + ' ' + (n + 1) : gear.type;
    const item = { name, type: accessory ? '장신구' : '장비', icon: raw?.Icon, grade: gear.grade, controls: [] };
    const rows = pieces.filter(row => row.name === name || row.name === name + ' 위상' ||
      row.name === name + ' · ' + gear.grade || row.promotion?.name === name);
    const level = accessory ? gear.phase : gear.enhanceLevel;
    const next = rows.find(r => r.kind === (accessory ? '마력 주입' : '재련'));
    const progression = growthSteps(next);
    const upgrades = progression.map((_, i) => {
      const stages = progression.slice(0,i+1);
      return {level:level+i+1, stages, change:combine(stages.map(s => s.change)),
        note:accessory ? '위상 경험치 0 · 현재 옵션 유지 추정' : '장인의 기운 0% · 단계별 보조 재료 비용 비교'};
    });
    control(item, accessory ? '위상' : '재련', level, upgrades, upgrades[0]?.note);
    const promotion = rows.find(r => r.kind === '승급');
    const polish = rows.find(r => r.kind === '연마');
    const start = polish?.from ?? gear.polishLevel;
    const choices = promotion ? [{...promotion, level:'고대 0'}] : [];
    if (polish?.change && Number.isFinite(polish.costPer)) {
      for (let lv = start + 1; lv <= 5; lv++) {
        choices.push({ level: promotion ? '고대 '+lv : lv, change: itemGrowth(raw, lv - start), gold: polish.costPer * (lv - start),
          ...(promotion && {note:'고대 0으로 교체 후 '+lv+'회 연마 · 동일 고대 장비 '+(lv+1)+'개 보유 가정'}) });
      }
    }
    control(item, '연마', promotion ? '유물 5' : start, choices, promotion?.note ?? polish?.note);
    item.options = rows.find(r => r.kind === '옵션 변환')?.options || [];
    for (const opt of item.options) {
      control(item, opt.number + '번', gear.polishEffects[opt.number - 1], [{ ...opt, level: opt.target }]);
    }
    items.push(item);
  }
  for (const book of model.books) {
    const item = { name: book.name, type: '각인', icon: engravingIcon(book.name), controls: [] };
    const steps = [], choices = [];
    for (let lv = book.enhanceLevel; Number.isInteger(lv) && lv < 7; lv++) {
      const step = single('books', { ...book, enhanceLevel: lv });
      if (!step?.change) break;
      steps.push(step);
      choices.push({ level: lv + 1, change: combine(steps.map(s => s.change)), gold: 0,
        note: '유물 Lv.4 · 슬롯당 0.75%p 추정', requirement: steps.map(s => s.requirement).join(' + ') });
    }
    control(item, '슬롯', book.enhanceLevel, choices);
    items.push(item);
  }
  let id = 0;
  for (const item of items) for (const c of item.controls) {
    c.id = id++;
    c.label = item.name + ' · ' + c.name;
  }
  return items;
}

export function simulate(base, controls, selection, prices) {
  const picked = controls.filter(c => selection[c.id]).map(c => ({
    ...c.choices[selection[c.id] - 1], label: c.label, before: c.level, id: c.id,
  }));
  const result = picked.some(x => !x.change) ? null : picked.length ? compareGrowth(base, picked.map(x => x.change)) : { after: base.power, gain: 0, percent: 0 };
  const costs = picked.map(x => cost(x, prices));
  const gold = costs.includes(null) ? null : costs.reduce((a, b) => a + b, 0);
  return { picked, result, gold };
}
