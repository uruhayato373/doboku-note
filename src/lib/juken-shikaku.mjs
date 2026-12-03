/**
 * 土木施工管理技士 第二次検定の受検資格（新受検資格）の判定。
 * 出典: 全国建設研修センター 令和8年度 受検の手引。画面は src/app/tools/juken-shikaku/JukenShikakuClient.tsx。
 *
 * 短縮の条件（特定実務経験を含む・監理技術者補佐）は、年数だけでは満たせない。
 * 受検者がその経験を持つと申告したとき（requires のフラグ）にだけ満たすとする（DN-1361）。
 */

/** @typedef {'specific' | 'assistant'} Requirement 特定実務経験を 1 年以上含む / 監理技術者補佐としての経験 */
/** @typedef {{ label: string, years: number, note?: string, requires?: Requirement }} Condition */
/** @typedef {{ key: string, label: string, conditions: Condition[] }} Route */

const SPECIFIC_NOTE = '特定実務経験＝請負4,500万円以上の工事での施工管理経験';

/** @type {Record<'civil-1' | 'civil-2', Route[]>} */
export const SECOND_ROUTES = {
  'civil-1': [
    {
      key: 'c1-1st',
      label: '1級 第一次検定 合格',
      conditions: [
        { label: '1級一次合格後の実務経験', years: 5 },
        { label: 'うち特定実務経験1年以上を含む場合', years: 3, note: SPECIFIC_NOTE, requires: 'specific' },
        { label: '監理技術者補佐としての実務経験', years: 1, note: '1級一次合格後・施工体制台帳で専任配置を証明', requires: 'assistant' },
      ],
    },
    {
      key: 'c2-2nd',
      label: '2級 第二次検定（旧実地）合格',
      conditions: [
        { label: '2級二次合格後の実務経験', years: 5 },
        { label: 'うち特定実務経験1年以上を含む場合', years: 3, note: SPECIFIC_NOTE, requires: 'specific' },
      ],
    },
    {
      key: 'pe',
      label: '技術士 第二次試験 合格',
      conditions: [
        { label: '技術士二次合格後の実務経験', years: 5 },
        { label: 'うち特定実務経験1年以上を含む場合', years: 3, requires: 'specific' },
      ],
    },
  ],
  'civil-2': [
    { key: 'c2-1st', label: '2級 第一次検定 合格', conditions: [{ label: '2級一次合格後の実務経験', years: 3 }] },
    { key: 'c1-1st', label: '1級 第一次検定 合格', conditions: [{ label: '1級一次合格後の実務経験', years: 1 }] },
    { key: 'pe', label: '技術士 第二次試験 合格', conditions: [{ label: '技術士二次合格後の実務経験', years: 1 }] },
  ],
};

/**
 * 条件ごとの判定。
 * @param {Route} route
 * @param {number | null} years 合格後の実務経験年数（未入力は null）
 * @param {{ specific?: boolean, assistant?: boolean }} [has] 申告した経験
 * @returns {(Condition & { met: boolean, missing: Requirement | null })[]}
 */
export function judgeSecond(route, years, has = {}) {
  return route.conditions.map((c) => {
    const missing = c.requires && !has[c.requires] ? c.requires : null;
    return { ...c, met: years != null && years >= c.years && !missing, missing };
  });
}

/** ルートに短縮の条件があれば、その種類を返す（画面で申告のチェックを出す） */
export const requirementsOf = (route) => [...new Set(route.conditions.map((c) => c.requires).filter(Boolean))];
