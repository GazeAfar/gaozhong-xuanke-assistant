import {
  ALL_SUBJECTS,
  COMBINATION_ORDER,
  CombinationDef,
  CombinationId,
  ElectiveSubjectCode,
  EngineValidationError,
  FirstSubjectCode,
  ProvinceRule,
  SUBJECT_LABELS,
  SUBJECT_SHORT_LABELS,
  SubjectCode,
} from '../../contracts';

const ELECTIVE_PAIR_CODES: Record<string, string> = {
  'CHEMISTRY_BIOLOGY': 'CB',
  'CHEMISTRY_POLITICS': 'CP',
  'CHEMISTRY_GEOGRAPHY': 'CG',
  'BIOLOGY_POLITICS': 'BP',
  'BIOLOGY_GEOGRAPHY': 'BG',
  'POLITICS_GEOGRAPHY': 'PG',
};

const ELECTIVE_CANONICAL_ORDER: ElectiveSubjectCode[] = [
  'CHEMISTRY',
  'BIOLOGY',
  'POLITICS',
  'GEOGRAPHY',
];

function buildCombinationId(
  first: FirstSubjectCode,
  e1: ElectiveSubjectCode,
  e2: ElectiveSubjectCode
): CombinationId {
  const prefix = first === 'PHYSICS' ? 'P' : 'H';
  const sorted = [e1, e2].sort(
    (a, b) => ELECTIVE_CANONICAL_ORDER.indexOf(a) - ELECTIVE_CANONICAL_ORDER.indexOf(b)
  );
  const key = `${sorted[0]}_${sorted[1]}`;
  const suffix = ELECTIVE_PAIR_CODES[key];
  if (!suffix) {
    throw new EngineValidationError('INVALID_INPUT', `无法识别的再选科目组合: ${key}`);
  }
  return `${prefix}_${suffix}` as CombinationId;
}

const ALL_CANONICAL_ORDER: SubjectCode[] = [
  'PHYSICS',
  'HISTORY',
  'CHEMISTRY',
  'BIOLOGY',
  'POLITICS',
  'GEOGRAPHY',
  'TECHNOLOGY',
];

const THREE_SUBJECT_ID_MAP: Record<string, CombinationId> = {
  'PHYSICS_CHEMISTRY_BIOLOGY': 'P_CB',
  'PHYSICS_CHEMISTRY_POLITICS': 'P_CP',
  'PHYSICS_CHEMISTRY_GEOGRAPHY': 'P_CG',
  'PHYSICS_BIOLOGY_POLITICS': 'P_BP',
  'PHYSICS_BIOLOGY_GEOGRAPHY': 'P_BG',
  'PHYSICS_POLITICS_GEOGRAPHY': 'P_PG',
  'HISTORY_CHEMISTRY_BIOLOGY': 'H_CB',
  'HISTORY_CHEMISTRY_POLITICS': 'H_CP',
  'HISTORY_CHEMISTRY_GEOGRAPHY': 'H_CG',
  'HISTORY_BIOLOGY_POLITICS': 'H_BP',
  'HISTORY_BIOLOGY_GEOGRAPHY': 'H_BG',
  'HISTORY_POLITICS_GEOGRAPHY': 'H_PG',
  'PHYSICS_HISTORY_CHEMISTRY': 'PH_C',
  'PHYSICS_HISTORY_BIOLOGY': 'PH_B',
  'PHYSICS_HISTORY_POLITICS': 'PH_P',
  'PHYSICS_HISTORY_GEOGRAPHY': 'PH_G',
  'CHEMISTRY_BIOLOGY_POLITICS': 'E_CBP',
  'CHEMISTRY_BIOLOGY_GEOGRAPHY': 'E_CBG',
  'CHEMISTRY_POLITICS_GEOGRAPHY': 'E_CPG',
  'BIOLOGY_POLITICS_GEOGRAPHY': 'E_BPG',
  'PHYSICS_CHEMISTRY_TECHNOLOGY': 'P_CT',
  'PHYSICS_BIOLOGY_TECHNOLOGY': 'P_BT',
  'PHYSICS_POLITICS_TECHNOLOGY': 'P_PT',
  'PHYSICS_GEOGRAPHY_TECHNOLOGY': 'P_GT',
  'PHYSICS_HISTORY_TECHNOLOGY': 'PH_T',
  'HISTORY_CHEMISTRY_TECHNOLOGY': 'H_CT',
  'HISTORY_BIOLOGY_TECHNOLOGY': 'H_BT',
  'HISTORY_POLITICS_TECHNOLOGY': 'H_PT',
  'HISTORY_GEOGRAPHY_TECHNOLOGY': 'H_GT',
  'CHEMISTRY_BIOLOGY_TECHNOLOGY': 'E_CBT',
  'CHEMISTRY_POLITICS_TECHNOLOGY': 'E_CPT',
  'CHEMISTRY_GEOGRAPHY_TECHNOLOGY': 'E_CGT',
  'BIOLOGY_POLITICS_TECHNOLOGY': 'E_BPT',
  'BIOLOGY_GEOGRAPHY_TECHNOLOGY': 'E_BGT',
  'POLITICS_GEOGRAPHY_TECHNOLOGY': 'E_PGT',
};

/**
 * 根据省份配置生成合法组合（支持 3+1+2 的 12 组，以及 3+3 的 20 组 / 浙江 35 组）。
 */
export function generateCombinations(provinceRule: ProvinceRule): CombinationDef[] {
  if (!provinceRule || (provinceRule.mode !== '3+1+2' && provinceRule.mode !== '3+3')) {
    throw new EngineValidationError(
      'UNSUPPORTED_PROVINCE',
      `暂不支持该省份或选科模式: ${provinceRule ? provinceRule.provinceCode : 'unknown'}`
    );
  }

  if (provinceRule.mode === '3+3') {
    const pool = [...provinceRule.electiveSubjects].sort(
      (a, b) => ALL_CANONICAL_ORDER.indexOf(a) - ALL_CANONICAL_ORDER.indexOf(b)
    );
    if (provinceRule.electivePickCount !== 3 || pool.length < 3) {
      throw new EngineValidationError('INVALID_INPUT', '3+3 省份选科规则配置不合法');
    }
    const list: CombinationDef[] = [];
    for (let i = 0; i < pool.length; i += 1) {
      for (let j = i + 1; j < pool.length; j += 1) {
        for (let k = j + 1; k < pool.length; k += 1) {
          const subjects: [SubjectCode, SubjectCode, SubjectCode] = [pool[i], pool[j], pool[k]];
          const id = THREE_SUBJECT_ID_MAP[subjects.join('_')];
          if (!id) {
            throw new EngineValidationError('INVALID_INPUT', `无法识别的 3+3 组合: ${subjects.join('_')}`);
          }
          const displayName = subjects.map((s) => SUBJECT_LABELS[s]).join(' · ');
          const shortName = subjects.map((s) => SUBJECT_SHORT_LABELS[s]).join('');
          list.push({ id, subjects, displayName, shortName });
        }
      }
    }
    return list;
  }

  const map = new Map<CombinationId, CombinationDef>();
  const { firstSubjects, electiveSubjects, electivePickCount } = provinceRule;

  if (electivePickCount !== 2 || firstSubjects.length === 0 || electiveSubjects.length < 2) {
    throw new EngineValidationError('INVALID_INPUT', '省份选科规则配置不合法');
  }

  for (const first of firstSubjects) {
    for (let i = 0; i < electiveSubjects.length; i += 1) {
      for (let j = i + 1; j < electiveSubjects.length; j += 1) {
        const e1 = electiveSubjects[i] as ElectiveSubjectCode;
        const e2 = electiveSubjects[j] as ElectiveSubjectCode;
        const id = buildCombinationId(first, e1, e2);
        const subjects: [SubjectCode, SubjectCode, SubjectCode] = [first, e1, e2];
        const displayName = subjects.map((s) => SUBJECT_LABELS[s]).join(' · ');
        const shortName = subjects.map((s) => SUBJECT_SHORT_LABELS[s]).join('');
        map.set(id, { id, subjects, displayName, shortName });
      }
    }
  }

  const ordered: CombinationDef[] = [];
  for (const id of COMBINATION_ORDER) {
    const item = map.get(id);
    if (item) {
      ordered.push(item);
    }
  }
  return ordered;
}

/**
 * 校验任意三科是否构成当前省份的合法组合。
 */
export function validateThreeSubjects(
  subjects: SubjectCode[],
  provinceRule: ProvinceRule
): CombinationDef {
  if (!Array.isArray(subjects) || subjects.length !== 3) {
    throw new EngineValidationError('INVALID_INPUT', '选科组合必须包含恰好 3 门科目');
  }

  const unique = new Set(subjects);
  if (unique.size !== 3) {
    throw new EngineValidationError('INVALID_INPUT', '选科组合不能包含重复科目');
  }

  for (const s of subjects) {
    if (!ALL_CANONICAL_ORDER.includes(s)) {
      throw new EngineValidationError('INVALID_INPUT', `包含未知科目编码: ${String(s)}`);
    }
  }

  const validList = generateCombinations(provinceRule);
  const found = validList.find((combo) => combo.subjects.every((s) => unique.has(s)));
  if (!found) {
    throw new EngineValidationError(
      'INVALID_INPUT',
      `所选三科不符合 ${provinceRule.provinceName} ${provinceRule.mode} 选科规则`
    );
  }
  return found;
}
