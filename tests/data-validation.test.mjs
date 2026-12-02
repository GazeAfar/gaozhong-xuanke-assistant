import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { validateDatasetBundle } from '../scripts/validate-data.mjs';
import { previewDatasetDiff } from '../scripts/preview-diff.mjs';
import { importOfficialCsvText, parseOfficialRequirement } from '../scripts/import-official-csv.mjs';
import { generateCombinations, matchOffering } from '../packages/rules-engine/dist/index.js';

import { PROVINCE_REGISTRY } from '../server/provinces.mjs';
import { PROVINCE_INDUSTRIES } from '../server/province-industries.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const sources = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'data', 'normalized', 'sources.json'), 'utf8')
);

const SAMPLE_CSV = [
  '院校代码,院校名称,专业代码,专业名称,层次,首选科目要求,选考科目要求',
  '10284,测试院校甲,080901,计算机科学与技术,本科,物理,"物理、化学（2门科目考生均须选考方可报考）"',
  '10284,测试院校甲,030101K,法学,本科,不限,不提科目要求',
  '10285,测试院校乙,100501K,中医学,本科,不限,化学或生物学',
  '10285,测试院校乙,071001,生物科学,本科,物理,待确认说明原文',
].join('\n');

test('官方 CSV 导入：正确解析 ALL / NONE / ANY / UNKNOWN 并计算 SHA-256', () => {
  const { sha256, bundle } = importOfficialCsvText(SAMPLE_CSV, {
    provinceCode: 'JS',
    dataYear: 2027,
    version: 'JS-2027.1',
    completeness: 'full',
  });

  assert.equal(sha256.length, 64);
  assert.equal(bundle.offerings.length, 4);
  assert.deepEqual(bundle.offerings[0].requirementTree, {
    type: 'ALL',
    subjects: ['PHYSICS', 'CHEMISTRY'],
  });
  assert.equal(bundle.offerings[0].firstSubject, 'PHYSICS');
  assert.deepEqual(bundle.offerings[1].requirementTree, { type: 'NONE' });
  assert.deepEqual(bundle.offerings[2].requirementTree, {
    type: 'ANY',
    subjects: ['BIOLOGY', 'CHEMISTRY'],
  });
  assert.equal(bundle.offerings[3].reviewStatus, 'unknown');
  assert.equal(bundle.offerings[3].requirementTree.type, 'UNKNOWN');
});

test('生产发布严格阻止未复核 unknown 条目进入正式库，清理后通过校验', () => {
  const { bundle } = importOfficialCsvText(SAMPLE_CSV, {
    provinceCode: 'JS',
    dataYear: 2027,
    version: 'JS-2027.1',
  });

  const prodBlocked = validateDatasetBundle(bundle, sources, { targetEnv: 'prod' });
  assert.equal(prodBlocked.valid, false);
  assert.ok(prodBlocked.errors.some((e) => e.includes('unknown')));

  const cleanBundle = {
    ...bundle,
    offerings: bundle.offerings.filter((o) => o.reviewStatus === 'approved'),
  };
  const prodOk = validateDatasetBundle(cleanBundle, sources, { targetEnv: 'prod' });
  assert.equal(prodOk.valid, true);
});

test('数据差异预览：数量变化超过 10% 触发人工复核标记', () => {
  const { bundle } = importOfficialCsvText(SAMPLE_CSV, { provinceCode: 'JS', dataYear: 2027 });
  const diff = previewDatasetDiff(bundle.offerings, bundle.offerings.slice(0, 2));
  assert.equal(diff.removedCount, 2);
  assert.equal(diff.requiresManualReview, true);
});

test('parseOfficialRequirement: 无首选列时由物理+化学自动推断首选物理', () => {
  const parsed = parseOfficialRequirement('物理、化学（2门科目考生均须选考方可报考）');
  assert.equal(parsed.firstSubject, 'PHYSICS');
  assert.deepEqual(parsed.requirementTree, { type: 'ALL', subjects: ['PHYSICS', 'CHEMISTRY'] });
});

test('正式江苏 2027 全量库（js-2027.json）：全部 20 种表达式 × 12 组合真值与生产校验通过', () => {
  const realPath = path.join(rootDir, 'data', 'normalized', 'js-2027.json');
  assert.ok(fs.existsSync(realPath), '缺少 data/normalized/js-2027.json');
  const bundle = JSON.parse(fs.readFileSync(realPath, 'utf8'));
  const report = validateDatasetBundle(bundle, sources, { targetEnv: 'prod' });
  assert.equal(report.valid, true);
  assert.equal(report.stats.unknownCount, 0);
  assert.equal(bundle.offerings.length, 79753);

  const jsRule = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'data', 'normalized', 'js-2027-rule.json'), 'utf8')
  );
  const combos = generateCombinations(jsRule);

  // 对每一种不同选科表达式至少核验 12 个组合的真值逻辑一致性
  const seenExpr = new Map();
  for (const off of bundle.offerings) {
    if (!seenExpr.has(off.requirementRaw)) {
      seenExpr.set(off.requirementRaw, off);
    }
  }
  assert.equal(seenExpr.size, 20);

  for (const [, sample] of seenExpr.entries()) {
    for (const combo of combos) {
      const st = matchOffering(combo.subjects, sample);
      assert.ok(st === 'eligible' || st === 'ineligible', `正式库不应出现 unknown: ${sample.requirementRaw}`);
      if (sample.requirementTree.type === 'NONE') {
        assert.equal(st, 'eligible');
      } else if (sample.requirementTree.type === 'ALL') {
        const expected = sample.requirementTree.subjects.every((s) => combo.subjects.includes(s))
          ? 'eligible'
          : 'ineligible';
        assert.equal(st, expected, `${sample.requirementRaw} vs ${combo.id}`);
      }
    }
  }
});

test('正式湖北 2027 全量库（hb-2027.json）：全部 24 种表达式 × 12 组合真值与生产校验通过', () => {
  const realPath = path.join(rootDir, 'data', 'normalized', 'hb-2027.json');
  assert.ok(fs.existsSync(realPath), '缺少 data/normalized/hb-2027.json');
  const bundle = JSON.parse(fs.readFileSync(realPath, 'utf8'));
  const report = validateDatasetBundle(bundle, sources, { targetEnv: 'prod' });
  assert.equal(report.valid, true);
  assert.equal(report.stats.unknownCount, 0);
  assert.equal(bundle.offerings.length, 81803);

  const hbRule = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'data', 'normalized', 'hb-2027-rule.json'), 'utf8')
  );
  const combos = generateCombinations(hbRule);

  const seenExpr = new Map();
  for (const off of bundle.offerings) {
    if (!seenExpr.has(off.requirementRaw)) {
      seenExpr.set(off.requirementRaw, off);
    }
  }
  assert.equal(seenExpr.size, 24);

  for (const [, sample] of seenExpr.entries()) {
    for (const combo of combos) {
      const st = matchOffering(combo.subjects, sample);
      assert.ok(st === 'eligible' || st === 'ineligible', `正式库不应出现 unknown: ${sample.requirementRaw}`);
      if (sample.requirementTree.type === 'NONE') {
        assert.equal(st, 'eligible');
      } else if (sample.requirementTree.type === 'ALL') {
        const expected = sample.requirementTree.subjects.every((s) => combo.subjects.includes(s))
          ? 'eligible'
          : 'ineligible';
        assert.equal(st, expected, `${sample.requirementRaw} vs ${combo.id}`);
      }
    }
  }
});

for (const cfg of [
  { code: 'HA', name: '河南', file: 'ha-2027.json', ruleFile: 'ha-2027-rule.json', expectedCount: 96437, expectedExprs: 21 },
  { code: 'HE', name: '河北', file: 'he-2027.json', ruleFile: 'he-2027-rule.json', expectedCount: 91789, expectedExprs: 21 },
  { code: 'HN', name: '湖南', file: 'hn-2027.json', ruleFile: 'hn-2027-rule.json', expectedCount: 85163, expectedExprs: 20 },
  { code: 'LN', name: '辽宁', file: 'ln-2027.json', ruleFile: 'ln-2027-rule.json', expectedCount: 77851, expectedExprs: 20, expectedLevels: { 本科: 48044, 专科: 29807 }, sourceIds: ['S07', 'S08'] },
  { code: 'FJ', name: '福建', file: 'fj-2027.json', ruleFile: 'fj-2027-rule.json', expectedCount: 49074, expectedExprs: 20, expectedLevels: { 本科: 49074 }, sourceIds: ['S09'] },
  { code: 'GX', name: '广西', file: 'gx-2027.json', ruleFile: 'gx-2027-rule.json', expectedCount: 84692, expectedExprs: 21, expectedLevels: { 本科: 50273, 专科: 34419 }, sourceIds: ['S10', 'S11'] },
  { code: 'CQ', name: '重庆', file: 'cq-2027.json', ruleFile: 'cq-2027-rule.json', expectedCount: 79843, expectedExprs: 20, expectedLevels: { 本科: 48547, 专科: 31296 }, sourceIds: ['S12', 'S13'] },
  { code: 'SN', name: '陕西', file: 'sn-2027.json', ruleFile: 'sn-2027-rule.json', expectedCount: 79871, expectedExprs: 20, expectedLevels: { 本科: 49255, 专科: 30616 }, sourceIds: ['S14', 'S15'] },
  { code: 'SD', name: '山东', file: 'sd-2027.json', ruleFile: 'sd-2027-rule.json', expectedCount: 89922, expectedExprs: 21, expectedCombos: 20, expectedLevels: { 本科: 52557, 专科: 37365 }, sourceIds: ['S16', 'S17'] },
  { code: 'ZJ', name: '浙江', file: 'zj-2027.json', ruleFile: 'zj-2027-rule.json', expectedCount: 79170, expectedExprs: 23, expectedCombos: 35, expectedLevels: { 本科: 49058, 专科: 30112 }, sourceIds: ['S18'] },
]) {
  test(`正式${cfg.name} 2027 全量库（${cfg.file}）：全部 ${cfg.expectedExprs} 种表达式 × ${cfg.expectedCombos || 12} 组合真值与生产校验通过`, () => {
    const realPath = path.join(rootDir, 'data', 'normalized', cfg.file);
    assert.ok(fs.existsSync(realPath), `缺少 data/normalized/${cfg.file}`);
    const bundle = JSON.parse(fs.readFileSync(realPath, 'utf8'));
    const report = validateDatasetBundle(bundle, sources, { targetEnv: 'prod' });
    assert.equal(report.valid, true);
    assert.equal(report.stats.unknownCount, 0);
    assert.equal(bundle.offerings.length, cfg.expectedCount);
    if (cfg.expectedLevels) {
      const levelCounts = {};
      for (const { level } of bundle.offerings) levelCounts[level] = (levelCounts[level] ?? 0) + 1;
      assert.deepEqual(levelCounts, cfg.expectedLevels);
      assert.deepEqual(bundle.dataset.sourceIds, cfg.sourceIds);
      if (bundle.dataset.rawSources) {
        for (const raw of bundle.dataset.rawSources) {
          assert.equal(raw.sha256, sources.find((source) => source.id === raw.sourceId).sha256);
          assert.ok(fs.existsSync(path.join(rootDir, 'data', 'raw', raw.filename)));
        }
      } else if (bundle.dataset.rawSha256) {
        assert.equal(bundle.dataset.rawSha256, sources.find((source) => source.id === cfg.sourceIds[0]).sha256);
      }
    }

    const rule = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'data', 'normalized', cfg.ruleFile), 'utf8')
    );
    const combos = generateCombinations(rule);

    const seenExpr = new Map();
    for (const off of bundle.offerings) {
      if (!seenExpr.has(off.requirementRaw)) {
        seenExpr.set(off.requirementRaw, off);
      }
    }
    assert.equal(seenExpr.size, cfg.expectedExprs);

    for (const [, sample] of seenExpr.entries()) {
      for (const combo of combos) {
        const st = matchOffering(combo.subjects, sample);
        assert.ok(st === 'eligible' || st === 'ineligible', `正式库不应出现 unknown: ${sample.requirementRaw}`);
        if (sample.requirementTree.type === 'NONE') {
          assert.equal(st, 'eligible');
        } else if (sample.requirementTree.type === 'ALL') {
          const expected = sample.requirementTree.subjects.every((s) => combo.subjects.includes(s))
            ? 'eligible'
            : 'ineligible';
          assert.equal(st, expected, `${sample.requirementRaw} vs ${combo.id}`);
        }
      }
    }
  });
}


test('全部已上线省份产业路径逐条匹配对应省份本科目录和选科组合', () => {
  for (const prov of PROVINCE_REGISTRY) {
    const industries = PROVINCE_INDUSTRIES[prov.code];
    assert.ok(industries?.length >= 3, prov.code);
    for (const { source } of industries) assert.equal(new URL(source.url).protocol, 'https:');

    const dir = path.join(rootDir, 'data', 'normalized');
    const rule = JSON.parse(fs.readFileSync(path.join(dir, prov.ruleFile), 'utf8'));
    const { offerings } = JSON.parse(fs.readFileSync(path.join(dir, prov.bundleFile), 'utf8'));
    const { comboMajorStats } = JSON.parse(fs.readFileSync(path.join(dir, prov.statsFile), 'utf8'));
    const key = (major, institution, requirement) => JSON.stringify([major, institution, requirement]);
    const requiredKeys = new Set(Object.values(comboMajorStats).flatMap(({ localIndustryPaths = [] }) =>
      localIndustryPaths.map(({ major, institution, requirement }) => key(major, institution, requirement))
    ));
    const examples = new Map();
    for (const off of offerings) {
      if (off.level !== '本科') continue;
      const entryKey = key(off.majorName.trim(), off.institutionName, off.requirementRaw);
      if (requiredKeys.has(entryKey)) examples.set(entryKey, off);
    }
    for (const combo of generateCombinations(rule)) {
      const paths = comboMajorStats[combo.id].localIndustryPaths;
      assert.ok(paths?.length >= 2 && paths.length <= industries.length, prov.code + ' ' + combo.id);
      assert.equal(new Set(paths.map(({ industry }) => industry)).size, paths.length);
      for (const { industry, major, job, institution, requirement } of paths) {
        const configured = industries.find(({ name }) => name === industry);
        assert.ok(configured?.pathways.some((entry) => entry.major === major && entry.job === job));
        assert.equal(matchOffering(combo.subjects, examples.get(key(major, institution, requirement))), 'eligible',
          prov.code + ' ' + combo.id + ' ' + major);
      }
    }
    assert.notDeepEqual(comboMajorStats.P_CB.localIndustryPaths.map(({ major }) => major),
      comboMajorStats.H_PG.localIndustryPaths.map(({ major }) => major));
  }
});
