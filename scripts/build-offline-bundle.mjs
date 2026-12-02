/**
 * 生成「免外部 API」离线数据包，供无法访问公网的第三方平台（如微信小工具托管环境）直接内置使用。
 *
 * 产物（dist/offline/）：
 *   - xuanke-core.js         单文件 CommonJS，内置评分算法 + 就业分析 + 各省 12 组合统计，
 *                            generateReport(payload) 的返回结构与 POST /api/v1/report 的 data 完全一致
 *   - majors-<省>.jsonl      院校专业精简明细（JSON Lines），可直接导入云数据库做「院校专业」检索
 *
 * 用法：node scripts/build-offline-bundle.mjs [--provinces=JS,HB] [--core-provinces=JS]
 *   --provinces       导出哪些省的院校专业明细（默认 JS）
 *   --core-provinces  xuanke-core.js 内置哪些省的算法统计（默认全部省份，仅江苏可大幅减小体积）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMemoryStore } from '../server/store.mjs';
import { PROVINCE_REGISTRY } from '../server/provinces.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const serverDir = path.join(rootDir, 'server');
const outDir = path.join(rootDir, 'dist', 'offline');

const argProv = process.argv.find((a) => a.startsWith('--provinces='));
const majorProvinces = argProv ? argProv.split('=')[1].split(',').map((s) => s.trim().toUpperCase()) : ['JS'];
// 可选：仅内置部分省份的算法统计以缩小 xuanke-core.js 体积（默认全部省份）
const argCore = process.argv.find((a) => a.startsWith('--core-provinces='));
const coreProvinces = argCore ? argCore.split('=')[1].split(',').map((s) => s.trim().toUpperCase()) : null;

// 模块按依赖顺序排列（被依赖者在前）
const MODULES = [
  ['provinces', 'provinces.mjs'],
  ['province-industries', 'province-industries.mjs'],
  ['advisor', 'advisor.mjs'],
  ['ai-career', 'ai-career.mjs'],
];

function transformModule(name, source) {
  const exported = [];
  let code = source.replace(/\r\n/g, '\n');

  code = code.replace(
    /^import\s*\{([^}]+)\}\s*from\s*['"]\.\/([\w-]+)\.mjs['"];?\s*$/gm,
    (_, names, mod) => `const {${names}} = __modules['${mod}'];`
  );
  if (/^import\s/m.test(code)) {
    throw new Error(`[${name}] 存在无法内联的 import 语句，请检查`);
  }
  code = code.replace(/^export\s+(async\s+function|function|const|let|class)\s+([\w$]+)/gm, (_, kw, id) => {
    exported.push(id);
    return `${kw} ${id}`;
  });
  if (/^export\s/m.test(code)) {
    throw new Error(`[${name}] 存在不支持的 export 写法，请检查`);
  }
  return `__modules['${name}'] = (function () {\n${code}\nreturn { ${exported.join(', ')} };\n})();\n`;
}

function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const store = createMemoryStore();

  // 1. 预计算数据：各省 12 组合统计 + 数据来源 + 数据集概况
  const provinceData = {};
  for (const prov of PROVINCE_REGISTRY) {
    if (coreProvinces && !coreProvinces.includes(prov.code)) continue;
    const stats = store.getComboMajorStats(prov.code);
    if (!stats || Object.keys(stats).length === 0) continue;
    provinceData[prov.code] = {
      comboMajorStats: stats,
      sources: store.getSourcesForProvince(prov.code),
      datasetStats: store.getStats(prov.code),
    };
  }

  // 2. 拼接单文件 CommonJS
  const parts = MODULES.map(([name, file]) =>
    transformModule(name, fs.readFileSync(path.join(serverDir, file), 'utf8'))
  );

  const bundle = `/*!
 * 高中选科助手 · 离线核心包（自动生成，请勿手改）
 * 来源：https://xuanke.visc.cn  生成时间：${new Date().toISOString()}
 * 用法：const xk = require('./xuanke-core.js'); const data = await xk.generateReport(payload);
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.XuankeCore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
'use strict';
// 小程序/浏览器环境无 process，提供空壳以使用内置分析引擎（不会发起任何网络请求）
var process = { env: {} };
var __modules = {};
${parts.join('\n')}
var PROVINCE_DATA = ${JSON.stringify(provinceData)};

var advisor = __modules['advisor'];
var career = __modules['ai-career'];
var provinces = __modules['provinces'];

function matchOffering(offering, combinationId) {
  if (!combinationId) return null;
  var combo = advisor.COMBINATIONS.find(function (c) { return c.id === combinationId; });
  if (!combo || !offering) return null;
  var set = new Set(combo.subjects);
  var first = offering.firstSubject;
  var tree = offering.requirementTree;
  if (offering.reviewStatus && offering.reviewStatus !== 'approved') return 'unknown';
  if (first === 'PHYSICS' && !set.has('PHYSICS')) return 'ineligible';
  if (first === 'HISTORY' && !set.has('HISTORY')) return 'ineligible';
  if (!tree || tree.type === 'UNKNOWN') return 'unknown';
  if (tree.type === 'NONE') return 'eligible';
  if (tree.type === 'ALL') return tree.subjects.every(function (s) { return set.has(s); }) ? 'eligible' : 'ineligible';
  if (tree.type === 'ANY') return tree.subjects.some(function (s) { return set.has(s); }) ? 'eligible' : 'ineligible';
  return 'unknown';
}

/** 与 POST /api/v1/report 返回的 data 字段结构一致 */
async function generateReport(payload) {
  payload = payload || {};
  var meta = provinces.resolveProvince(payload.province || payload.provinceCode || 'JS');
  var pd = PROVINCE_DATA[meta.code];
  if (!pd) throw new Error('该省份暂未开放：' + meta.code);
  var report = advisor.evaluateExamsForProvince(payload, pd.comboMajorStats, meta);
  var careerOutlook = await career.generateCareerOutlook(report, {});
  return { report: report, careerOutlook: careerOutlook, sources: pd.sources, datasetStats: pd.datasetStats };
}

/** 免录成绩：直接获取某省 12 组合的官方专业覆盖统计（用于组合对比页） */
function getCombinationStats(province) {
  var meta = provinces.resolveProvince(province || 'JS');
  var pd = PROVINCE_DATA[meta.code];
  if (!pd) return [];
  return advisor.COMBINATIONS.map(function (c) {
    return Object.assign({ id: c.id, subjects: c.subjects }, pd.comboMajorStats[c.id]);
  });
}

function getSupportedProvinces() {
  return provinces.PROVINCE_REGISTRY
    .filter(function (p) { return PROVINCE_DATA[p.code]; })
    .map(function (p) {
      return { code: p.code, name: p.name, fullName: p.fullName, slug: p.slug, mode: p.mode, offeringsCount: PROVINCE_DATA[p.code].datasetStats.offeringsCount };
    });
}

return {
  generateReport: generateReport,
  getCombinationStats: getCombinationStats,
  getSupportedProvinces: getSupportedProvinces,
  matchOffering: matchOffering,
  COMBINATIONS: advisor.COMBINATIONS,
  SUBJECT_LABELS: advisor.SUBJECT_LABELS,
  CORE_SUBJECT_LABELS: advisor.CORE_SUBJECT_LABELS,
};
});
`;
  const corePath = path.join(outDir, 'xuanke-core.js');
  fs.writeFileSync(corePath, bundle, 'utf8');
  console.log(`[offline] xuanke-core.js  ${(Buffer.byteLength(bundle) / 1024).toFixed(1)} KB  provinces=${Object.keys(provinceData).join(',')}`);

  // 3. 院校专业精简明细（JSON Lines，适合云数据库导入）
  for (const code of majorProvinces) {
    const prov = PROVINCE_REGISTRY.find((p) => p.code === code);
    if (!prov) {
      console.warn(`[offline] 未知省份 ${code}，跳过`);
      continue;
    }
    const bundlePath = path.join(rootDir, 'data', 'normalized', prov.bundleFile);
    if (!fs.existsSync(bundlePath)) {
      console.warn(`[offline] 缺少 ${prov.bundleFile}，跳过`);
      continue;
    }
    const { offerings } = JSON.parse(fs.readFileSync(bundlePath, 'utf8'));
    const lines = offerings.map((o) =>
      JSON.stringify({
        _id: o.id,
        province: code,
        institutionCode: o.institutionCode,
        institutionName: o.institutionName,
        majorCode: o.majorCode,
        majorName: o.majorName,
        level: o.level,
        firstSubject: o.firstSubject,
        requirementTree: o.requirementTree,
        requirementRaw: o.requirementRaw,
        reviewStatus: o.reviewStatus,
      })
    );
    const file = path.join(outDir, `majors-${code.toLowerCase()}.jsonl`);
    fs.writeFileSync(file, lines.join('\n') + '\n', 'utf8');
    console.log(`[offline] ${path.basename(file)}  ${lines.length} 条  ${(fs.statSync(file).size / 1024 / 1024).toFixed(1)} MB`);
  }
}

main();
