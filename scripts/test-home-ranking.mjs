import assert from 'node:assert/strict';
import { CLASS_BENCHMARK_CATALOG } from './class-benchmark-catalog.mjs';
import { engravings } from '../public/home-ranking-data.js';
import { rankEngravings } from '../public/home-ranking.js';

const expected = CLASS_BENCHMARK_CATALOG.filter(row => row.role === 'dealer')
  .map(({ className, engraving }) => [className, engraving === '강화 무기' ? '전술 탄환' : engraving]);
expected.push(['트레이서', '퀘이사 프로토콜'], ['트레이서', '셀레스티얼 보우']);
assert.deepEqual(engravings.map(({ job, name }) => [job, name]).sort(), expected.sort());
assert.ok(engravings.every(row => row.icon.endsWith('.png')));

const sample = { name: '전투 태세', samples: [] };
const other = { name: '고독한 기사', samples: [['111', 'test', 1.4]] };
assert.deepEqual(rankEngravings([sample, other]).map(row => row.name), ['고독한 기사']);
sample.samples.push(['222', 'test', 1.2, 1.6]);
assert.deepEqual(rankEngravings([sample, other]).map(row => [row.rank, row.name, row.min, row.max]),
  [[1, '전투 태세', 1.2, 1.6], [2, '고독한 기사', 1.4, 1.4]]);
