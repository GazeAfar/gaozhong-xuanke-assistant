import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

import { createMemoryStore } from '../server/store.mjs';
import { createActionDispatcher } from '../server/handlers.mjs';
import { renderProvinceWorkbenchPage } from '../server/province-workbench.mjs';
import { renderSeoPage, renderSitemapXml } from '../server/seo-pages.mjs';
import { evaluateExamsForProvince } from '../server/advisor.mjs';
import { generateCareerOutlook } from '../server/ai-career.mjs';
import { getProvinceByCode } from '../server/provinces.mjs';

const tmpRuntime = fs.mkdtempSync(path.join(os.tmpdir(), 'xuanke-test-'));
const store = createMemoryStore({ runtimeDir: tmpRuntime });
const dispatch = createActionDispatcher(store);

test.after(() => {
  fs.rmSync(tmpRuntime, { recursive: true, force: true });
});

test('选科报告区分单次成绩与按科加权均分，组合分沿用原权重', () => {
  const comboStats = { P_CB: { undergradCoveragePct: 97.1 } };
  const firstExam = {
    totalScore: 600,
    coreSubjects: { CHINESE: { score: 116 }, MATH: { score: 128 }, ENGLISH: { score: 121 } },
    subjects: { PHYSICS: { score: 91 }, CHEMISTRY: { score: 88 }, BIOLOGY: { score: 85 } },
  };
  const single = evaluateExamsForProvince({ exams: [firstExam] }, comboStats);
  assert.equal(single.coreTotalAvg, 365);
  assert.match(single.coreInsights.join(' '), /本次成绩 128\/150/);
  assert.doesNotMatch(single.coreInsights.join(' '), /加权均分/);
  assert.equal(single.recommendations[0].academicScore, 88);
  assert.equal(single.recommendations[0].compositeScore, 89.8);
  assert.match(single.recommendations[0].scoreReasons[0], /本次成绩 91/);

  const multiple = evaluateExamsForProvince({ exams: [
    {
      ...firstExam,
      gradeSize: 100,
      coreSubjects: { ...firstExam.coreSubjects, MATH: { score: 112 } },
      subjects: { ...firstExam.subjects, PHYSICS: { score: 80, gradeRank: 20 } },
    },
    {
      totalScore: 650,
      gradeSize: 100,
      coreSubjects: { MATH: { score: 128 } },
      subjects: { PHYSICS: { score: 90, gradeRank: 10 } },
    },
  ] }, comboStats);
  assert.equal(multiple.examTotalProfile.avgScore, 626.7);
  assert.equal(multiple.coreTotalAvg, 357.6);
  assert.match(multiple.coreInsights.join(' '), /加权均分 120\.6\/150/);
  assert.match(multiple.coreInsights.join(' '), /本次成绩 121\/150/);
  assert.equal(multiple.subjectProfiles.find((p) => p.code === 'PHYSICS').strengthIndex, 87.4);
  assert.equal(multiple.recommendations[0].academicScore, 86.8);
  assert.equal(multiple.recommendations[0].compositeScore, 88.9);
  assert.match(multiple.recommendations[0].scoreReasons[0], /加权均分 85\.3（历次 80 → 90）/);
  assert.match(multiple.recommendations[0].scoreReasons[1], /本次成绩 88/);
});

test('MemoryStore 成功加载全部 79,753 条真实江苏 2027 官方数据', () => {
  const stats = store.getStats();
  assert.equal(stats.datasetVersion, 'JS-2027.1');
  assert.equal(stats.dataYear, 2027);
  assert.equal(stats.offeringsCount, 79753);
});

test('API config.get 与 rules.get 返回真实江苏配置与清单', async () => {
  const cfg = await dispatch({ action: 'config.get', requestId: 'r1', payload: { appVersion: '0.1.0' } });
  assert.equal(cfg.ok, true);
  assert.equal(cfg.data.currentManifest.supportedProvinces[0].defaultDatasetVersion, 'JS-2027.1');

  const ruleRes = await dispatch({ action: 'rules.get', requestId: 'r2', payload: { provinceCode: 'JS' } });
  assert.equal(ruleRes.ok, true);
  assert.equal(ruleRes.data.rule.mode, '3+1+2');
});

test('API offerings.search 真实检索北京大学并支持组合三态匹配与游标分页', async () => {
  const res = await dispatch({
    action: 'offerings.search',
    requestId: 'r3',
    payload: {
      provinceCode: 'JS',
      datasetVersion: 'JS-2027.1',
      q: '北京大学',
      combinationId: 'P_CG',
      pageSize: 10,
    },
  });

  assert.equal(res.ok, true);
  assert.ok(res.data.totalMatched > 0);
  assert.ok(res.data.items.length > 0);
  assert.equal(res.data.scope.isDemo, false);
  assert.equal(res.data.scope.completeness, 'full');
  assert.ok(res.data.items.every((it) => it.institutionName.includes('北京大学')));
  assert.ok(res.data.items.every((it) => it.matchStatus === 'eligible' || it.matchStatus === 'ineligible'));

  const firstId = res.data.items[0].id;
  const detail = await dispatch({
    action: 'offerings.get',
    requestId: 'r4',
    payload: { id: firstId, datasetVersion: 'JS-2027.1' },
  });
  assert.equal(detail.ok, true);
  assert.equal(detail.data.offering.id, firstId);
});

test('API offerings.search 拒绝通配符和过期版本游标', async () => {
  const wild = await dispatch({
    action: 'offerings.search',
    requestId: 'r5',
    payload: { provinceCode: 'JS', datasetVersion: 'JS-2027.1', q: '计算机*' },
  });
  assert.equal(wild.ok, false);
  assert.equal(wild.error.code, 'INVALID_INPUT');

  const staleCursor = Buffer.from(JSON.stringify({ v: 'OLD-VER', o: 20 })).toString('base64');
  const stale = await dispatch({
    action: 'offerings.search',
    requestId: 'r6',
    payload: { provinceCode: 'JS', datasetVersion: 'JS-2027.1', cursor: staleCursor },
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.error.code, 'DATASET_CHANGED');
});

test('API offerings.match 对真实库中「计算机科学与技术」跨院校聚合匹配', async () => {
  const res = await dispatch({
    action: 'offerings.match',
    requestId: 'r7',
    payload: {
      provinceCode: 'JS',
      datasetVersion: 'JS-2027.1',
      examYear: 2027,
      majorIds: ['计算机科学与技术'],
      combinationIds: ['P_CG', 'H_PG'],
    },
  });

  assert.equal(res.ok, true);
  assert.equal(res.data.canHardFilter, true);
  const pcg = res.data.byCombination.P_CG['计算机科学与技术'];
  const hpg = res.data.byCombination.H_PG['计算机科学与技术'];
  assert.ok(pcg.totalCount > 50, `预期有大量院校开设该专业，实际 ${pcg.totalCount}`);
  assert.equal(pcg.status, 'eligible');
  assert.ok(pcg.eligibleCount > hpg.eligibleCount);
});

test('API feedback.create 校验字数、清理 HTML、写入本地 JSONL 并支持 IP 限流', async () => {
  const bad = await dispatch(
    { action: 'feedback.create', requestId: 'r8', payload: { category: 'data_error', message: '太短了' } },
    { ip: '10.0.0.1' }
  );
  assert.equal(bad.ok, false);
  assert.equal(bad.error.code, 'INVALID_INPUT');

  const ok = await dispatch(
    {
      action: 'feedback.create',
      requestId: 'r9',
      payload: {
        category: 'data_error',
        message: '<script>alert(1)</script>请核对某院校 2027 选考科目要求原文。',
      },
    },
    { ip: '10.0.0.1' }
  );
  assert.equal(ok.ok, true);
  assert.ok(ok.data.feedbackId.startsWith('fb_'));

  const saved = fs.readFileSync(path.join(tmpRuntime, 'feedback.jsonl'), 'utf8');
  assert.equal(saved.includes('<script>'), false);
  assert.equal(saved.includes(ok.data.feedbackId), true);
});

test('多省份架构：MemoryStore 同步加载湖北 81,803 条官方数据并支持独立检索与规则查询', async () => {
  const hbStats = store.getStats('HB');
  assert.equal(hbStats.provinceCode, 'HB');
  assert.equal(hbStats.datasetVersion, 'HB-2027.1');
  assert.equal(hbStats.dataYear, 2027);
  assert.equal(hbStats.offeringsCount, 81803);

  const hbComboStats = store.getComboMajorStats('HB');
  assert.ok(hbComboStats.P_CB.undergradCoveragePct > 95);
  assert.ok(hbComboStats.H_PG.undergradCoveragePct < 60);

  const cfg = await dispatch({ action: 'config.get', requestId: 'r10', payload: {} });
  assert.equal(cfg.ok, true);
  assert.ok(cfg.data.supportedProvinces.some((p) => p.provinceCode === 'JS'));
  assert.ok(cfg.data.supportedProvinces.some((p) => p.provinceCode === 'HB'));

  const hbRule = await dispatch({ action: 'rules.get', requestId: 'r11', payload: { provinceCode: 'HB' } });
  assert.equal(hbRule.ok, true);
  assert.equal(hbRule.data.rule.provinceName, '湖北');
  assert.equal(hbRule.data.rule.mode, '3+1+2');

  const searchRes = await store.searchOfferingsFiltered({
    provinceCode: 'HB',
    q: '武汉大学',
    level: '本科',
    offset: 0,
    limit: 10,
  });
  assert.ok(searchRes.total > 0);
  assert.equal(searchRes.datasetVersion, 'HB-2027.1');
  assert.ok(searchRes.items.every((it) => it.institutionName.includes('武汉大学')));
});

test('多省份 SSR、SEO、Sitemap 与报告引擎验收：江苏 & 湖北', async () => {
  const jsMeta = getProvinceByCode('JS');
  const hbMeta = getProvinceByCode('HB');

  const jsPage = renderProvinceWorkbenchPage(jsMeta, store);
  const hbPage = renderProvinceWorkbenchPage(hbMeta, store);
  const hbFufenzhi = renderSeoPage('/hubei/fufenzhi', store);
  const jsFufenzhi = renderSeoPage('/jiangsu/fufenzhi', store);
  const hbCombo = renderSeoPage('/hubei/wuhuasheng', store);
  const disclaimer = renderSeoPage('/disclaimer', store);
  const sitemap = renderSitemapXml('https://xuanke.visc.cn');

  assert.ok(hbPage.includes('高中选科助手 · 湖北'));
  assert.ok(hbPage.includes('81,803'));
  assert.ok(hbPage.includes('"/qr-hubei.svg"'));
  assert.ok(jsPage.includes('高中选科助手 · 江苏'));
  assert.ok(jsPage.includes('79,753'));
  assert.ok(hbFufenzhi.includes('湖北省高考「等级赋分制」详解'));
  assert.ok(jsFufenzhi.includes('江苏省高考「等级赋分制」详解'));
  assert.ok(hbCombo.includes('物理 · 化学 · 生物学（物化生）选科分析'));
  assert.ok(hbCombo.includes('在鄂招生专业选科目录'));
  assert.ok(disclaimer.includes('79,753') && disclaimer.includes('81,803'));
  assert.ok(sitemap.includes('https://xuanke.visc.cn/hubei</loc>'));
  assert.ok(sitemap.includes('https://xuanke.visc.cn/hubei/fufenzhi</loc>'));
  assert.ok(sitemap.includes('https://xuanke.visc.cn/hubei/wuhuasheng</loc>'));
  assert.ok(sitemap.includes('https://xuanke.visc.cn/jiangsu/wuhuasheng</loc>'));

  const hbReport = evaluateExamsForProvince(
    {
      province: 'HB',
      examYear: 2029,
      studentName: '测试同学',
      exams: [
        {
          name: '第 1 次考试',
          classSize: 50,
          gradeSize: 600,
          subjects: {
            PHYSICS: { score: 88, fullScore: 100, gradeRank: 45 },
            HISTORY: { score: 72, fullScore: 100, gradeRank: 260 },
            CHEMISTRY: { score: 86, fullScore: 100, gradeRank: 60 },
            BIOLOGY: { score: 84, fullScore: 100, gradeRank: 75 },
            POLITICS: { score: 74, fullScore: 100, gradeRank: 240 },
            GEOGRAPHY: { score: 80, fullScore: 100, gradeRank: 120 },
          },
        },
      ],
    },
    store.getComboMajorStats('HB'),
    hbMeta
  );
  assert.equal(hbReport.provinceCode, 'HB');
  assert.equal(hbReport.province, '湖北省');
  assert.equal(hbReport.recommendations.length, 3);

  const hbCareer = await generateCareerOutlook(hbReport, {});
  assert.ok(hbCareer.macroSummary.includes('湖北高考'));
  assert.equal(hbCareer.byCombination.length, 3);
});

test('6 省扩展与 LRU 懒加载缓存：河南/河北/湖南/辽宁独立检索、SSR、Sitemap 且内存缓存严格有界', async () => {
  assert.equal(store.getStats('HA').offeringsCount, 96437);
  assert.equal(store.getStats('HE').offeringsCount, 91789);
  assert.equal(store.getStats('HN').offeringsCount, 85163);
  assert.equal(store.getStats('LN').offeringsCount, 77851);

  const [haRes, heRes, hnRes, lnRes, lnCollege] = await Promise.all([
    store.searchOfferingsFiltered({ provinceCode: 'HA', q: '郑州大学', level: '本科', offset: 0, limit: 5 }),
    store.searchOfferingsFiltered({ provinceCode: 'HE', q: '燕山大学', level: '本科', offset: 0, limit: 5 }),
    store.searchOfferingsFiltered({ provinceCode: 'HN', q: '中南大学', level: '本科', offset: 0, limit: 5 }),
    store.searchOfferingsFiltered({ provinceCode: 'LN', q: '大连理工大学', level: '本科', offset: 0, limit: 5 }),
    store.searchOfferingsFiltered({ provinceCode: 'LN', q: '辽阳职业技术学院', level: '专科', offset: 0, limit: 5 }),
  ]);
  assert.ok(haRes.total > 0 && haRes.datasetVersion === 'HA-2027.1');
  assert.ok(heRes.total > 0 && heRes.datasetVersion === 'HE-2027.1');
  assert.ok(hnRes.total > 0 && hnRes.datasetVersion === 'HN-2027.1');
  assert.ok(lnRes.total > 0 && lnRes.datasetVersion === 'LN-2027.1');
  assert.ok(lnCollege.total > 0 && lnCollege.items.every(({ level }) => level === '专科'));

  // 验证 LRU 缓存上限严格生效（默认 maxCachedDatasets = 2）
  const cacheInfo = store.getCacheInfo();
  assert.ok(cacheInfo.cachedDatasets.length <= cacheInfo.maxCachedDatasets);

  const haPage = renderProvinceWorkbenchPage(getProvinceByCode('HA'), store);
  const hePage = renderProvinceWorkbenchPage(getProvinceByCode('HE'), store);
  const hnPage = renderProvinceWorkbenchPage(getProvinceByCode('HN'), store);
  assert.ok(haPage.includes('高中选科助手 · 河南') && haPage.includes('96,437'));
  assert.ok(hePage.includes('高中选科助手 · 河北') && hePage.includes('91,789'));
  assert.ok(hnPage.includes('高中选科助手 · 湖南') && hnPage.includes('85,163'));
  const lnPage = renderProvinceWorkbenchPage(getProvinceByCode('LN'), store);
  assert.ok(lnPage.includes('高中选科助手 · 辽宁') && lnPage.includes('77,851') && lnPage.includes('/qr-liaoning.svg'));
  assert.ok(renderSeoPage('/liaoning/fufenzhi', store).includes('辽宁省高考「等级赋分制」详解'));
  assert.ok(renderSeoPage('/liaoning/wuhuadi', store).includes('在辽招生专业选科目录'));

  const sitemap = renderSitemapXml('https://xuanke.visc.cn');
  assert.ok(sitemap.includes('https://xuanke.visc.cn/henan</loc>'));
  assert.ok(sitemap.includes('https://xuanke.visc.cn/hebei</loc>'));
  assert.ok(sitemap.includes('https://xuanke.visc.cn/hunan</loc>'));
  assert.ok(sitemap.includes('https://xuanke.visc.cn/hunan/fufenzhi</loc>'));
  assert.equal((sitemap.match(/<loc>https:\/\/xuanke\.visc\.cn\/liaoning(?:\/[^<]+)?<\/loc>/g) || []).length, 14);
});

test('10 省全量扩展：福建/广西/重庆/陕西独立检索、SSR、Sitemap 且内存缓存严格有界', async () => {
  assert.equal(store.getStats('FJ').offeringsCount, 49074);
  assert.equal(store.getStats('GX').offeringsCount, 84692);
  assert.equal(store.getStats('CQ').offeringsCount, 79843);
  assert.equal(store.getStats('SN').offeringsCount, 79871);

  const [fjRes, gxRes, cqRes, snRes] = await Promise.all([
    store.searchOfferingsFiltered({ provinceCode: 'FJ', q: '厦门大学', level: '本科', offset: 0, limit: 5 }),
    store.searchOfferingsFiltered({ provinceCode: 'GX', q: '广西大学', level: '本科', offset: 0, limit: 5 }),
    store.searchOfferingsFiltered({ provinceCode: 'CQ', q: '重庆大学', level: '本科', offset: 0, limit: 5 }),
    store.searchOfferingsFiltered({ provinceCode: 'SN', q: '西安交通大学', level: '本科', offset: 0, limit: 5 }),
  ]);
  assert.ok(fjRes.total > 0 && fjRes.datasetVersion === 'FJ-2027.1');
  assert.ok(gxRes.total > 0 && gxRes.datasetVersion === 'GX-2027.1');
  assert.ok(cqRes.total > 0 && cqRes.datasetVersion === 'CQ-2027.1');
  assert.ok(snRes.total > 0 && snRes.datasetVersion === 'SN-2027.1');

  const cacheInfo = store.getCacheInfo();
  assert.ok(cacheInfo.cachedDatasets.length <= cacheInfo.maxCachedDatasets);

  const fjPage = renderProvinceWorkbenchPage(getProvinceByCode('FJ'), store);
  const gxPage = renderProvinceWorkbenchPage(getProvinceByCode('GX'), store);
  const cqPage = renderProvinceWorkbenchPage(getProvinceByCode('CQ'), store);
  const snPage = renderProvinceWorkbenchPage(getProvinceByCode('SN'), store);
  assert.ok(fjPage.includes('高中选科助手 · 福建') && fjPage.includes('49,074') && fjPage.includes('/qr-fujian.svg'));
  assert.ok(gxPage.includes('高中选科助手 · 广西') && gxPage.includes('84,692') && gxPage.includes('/qr-guangxi.svg'));
  assert.ok(cqPage.includes('高中选科助手 · 重庆') && cqPage.includes('79,843') && cqPage.includes('/qr-chongqing.svg'));
  assert.ok(snPage.includes('高中选科助手 · 陕西') && snPage.includes('79,871') && snPage.includes('/qr-shaanxi.svg'));

  assert.ok(renderSeoPage('/fujian/fufenzhi', store).includes('福建省高考「等级赋分制」详解'));
  assert.ok(renderSeoPage('/guangxi/wuhuasheng', store).includes('在桂招生专业选科目录'));
  assert.ok(renderSeoPage('/chongqing/wuhuadi', store).includes('在渝招生专业选科目录'));
  assert.ok(renderSeoPage('/shaanxi/fufenzhi', store).includes('陕西省高考「等级赋分制」详解'));

  const sitemap = renderSitemapXml('https://xuanke.visc.cn');
  for (const slug of ['fujian', 'guangxi', 'chongqing', 'shaanxi']) {
    const re = new RegExp(`<loc>https://xuanke\\.visc\\.cn/${slug}(?:/[^<]+)?</loc>`, 'g');
    assert.equal((sitemap.match(re) || []).length, 14, `${slug} sitemap count`);
  }
});

test('3+3 模式全量验收：山东（6选3 / 20组合）与浙江（7选3含技术 / 35组合）检索、报告、SSR与Sitemap', async () => {
  assert.equal(store.getStats('SD').offeringsCount, 89922);
  assert.equal(store.getStats('ZJ').offeringsCount, 79170);

  const sdStats = store.getComboMajorStats('SD');
  const zjStats = store.getComboMajorStats('ZJ');
  assert.equal(Object.keys(sdStats).length, 20);
  assert.equal(Object.keys(zjStats).length, 35);
  assert.ok(sdStats.PH_C && sdStats.E_CBG && !sdStats.P_CT);
  assert.ok(zjStats.P_CT && zjStats.E_PGT && zjStats.PH_T);

  const [sdRes, zjRes] = await Promise.all([
    store.searchOfferingsFiltered({ provinceCode: 'SD', q: '山东大学', level: '本科', offset: 0, limit: 5 }),
    store.searchOfferingsFiltered({ provinceCode: 'ZJ', q: '浙江大学', level: '本科', offset: 0, limit: 5 }),
  ]);
  assert.ok(sdRes.total > 0 && sdRes.datasetVersion === 'SD-2027.1');
  assert.ok(zjRes.total > 0 && zjRes.datasetVersion === 'ZJ-2027.1');

  // 验证浙江 7 科成绩评估出 35 组（含技术组合）
  const zjMeta = getProvinceByCode('ZJ');
  const zjReport = evaluateExamsForProvince(
    {
      province: 'ZJ',
      examYear: 2029,
      studentName: '浙江测试生',
      exams: [
        {
          name: '第 1 次考试',
          subjects: {
            PHYSICS: { score: 92 },
            CHEMISTRY: { score: 90 },
            TECHNOLOGY: { score: 95 },
            BIOLOGY: { score: 78 },
            HISTORY: { score: 70 },
            POLITICS: { score: 72 },
            GEOGRAPHY: { score: 75 },
          },
        },
      ],
    },
    zjStats,
    zjMeta
  );
  assert.equal(zjReport.mode, '3+3');
  assert.equal(zjReport.subjectProfiles.length, 7);
  assert.equal(zjReport.allCombinations.length, 35);
  assert.equal(zjReport.recommendations[0].id, 'P_CT');
  const zjCareer = await generateCareerOutlook(zjReport, {});
  assert.ok(zjCareer.macroPillars.some((p) => p.theme === 'local'));
  assert.ok(zjCareer.byCombination[0].strategicSummary.includes('技术'));

  // 验证山东/浙江 SSR、组合路由边界与 Sitemap 数量
  const sdPage = renderProvinceWorkbenchPage(getProvinceByCode('SD'), store);
  const zjPage = renderProvinceWorkbenchPage(zjMeta, store);
  assert.ok(sdPage.includes('高中选科助手 · 山东') && sdPage.includes('八等级赋分制') && sdPage.includes('20 种选科组合'));
  assert.ok(zjPage.includes('高中选科助手 · 浙江') && zjPage.includes('二十等级赋分制') && zjPage.includes('35 种选科组合'));
  assert.ok(renderSeoPage('/shandong/wushihua', store)?.includes('在鲁招生专业选科目录'));
  assert.equal(renderSeoPage('/shandong/wuhuaji', store), null);
  assert.equal(renderSeoPage('/jiangsu/wushihua', store), null);
  assert.ok(renderSeoPage('/zhejiang/wuhuaji', store)?.includes('在浙招生专业选科目录'));

  const sitemap = renderSitemapXml('https://xuanke.visc.cn');
  assert.equal((sitemap.match(/<loc>https:\/\/xuanke\.visc\.cn\/shandong(?:\/[^<]+)?<\/loc>/g) || []).length, 22);
  assert.equal((sitemap.match(/<loc>https:\/\/xuanke\.visc\.cn\/zhejiang(?:\/[^<]+)?<\/loc>/g) || []).length, 37);
});
