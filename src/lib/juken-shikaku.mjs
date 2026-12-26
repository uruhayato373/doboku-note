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

/*
 * ここから下は、コンクリート技士・主任技士・測量士・測量士補の案内と、提出書類の一覧。
 * 出典: 日本コンクリート工学会「2026年度 受験申込みの手引き」（技士・主任技士）、国土地理院「令和9年 受験案内」、
 * 全国建設研修センター 令和8年度 受検の手引（1級・2級土木）。2026-12-26 に照合。
 * RCCM は建設コンサルタンツ協会「RCCM資格試験 受験の手引」（2026年度版）。受験資格は判定せず、申込の確認票だけを出す。
 */

export const CHECKED_ON = '2026-12-26';

/** 案内する資格の区分（共有リンクの type）。画面の名前は資格の台帳から引く */
export const TYPE_KEYS = /** @type {const} */ (['civil', 'concrete-engineer', 'concrete-chief', 'surveyor', 'rccm']);

/** 問い合わせ先（条件に当てはまらない・分からない経歴は、合否を出さずにここへ案内する） */
export const CONTACTS = {
  // qualification-ssot: allow 問い合わせ先の表で、資格名の対応表ではない
  civil: {
    name: '一般財団法人 全国建設研修センター 土木試験部',
    lines: ['電話 042-300-6860（平日 9:00〜17:00）', 'インターネット申込の入力は 03-6419-9153'],
    source: { label: '1級土木の受検案内（全国建設研修センター）', href: 'https://www.jctc.jp/exam/doboku-1/' },
  },
  // qualification-ssot: allow 問い合わせ先の表で、資格名の対応表ではない
  'concrete-engineer': {
    name: '公益社団法人 日本コンクリート工学会（JCI）',
    lines: ['メールのみで受付: e-gishi@jci-net.or.jp'],
    source: { label: '2026年度 コンクリート技士試験 受験申込みの手引き', href: 'https://www.jci-net.or.jp/j/exam/gishi/pdf/gis_2026_tbk.pdf' },
  },
  // qualification-ssot: allow 問い合わせ先の表で、資格名の対応表ではない
  'concrete-chief': {
    name: '公益社団法人 日本コンクリート工学会（JCI）',
    lines: ['メールのみで受付: e-gishi@jci-net.or.jp'],
    source: { label: '2026年度 コンクリート主任技士試験 受験申込みの手引き', href: 'https://www.jci-net.or.jp/j/exam/gishi/pdf/shg_2026_tbk.pdf' },
  },
  // qualification-ssot: allow 問い合わせ先の表で、資格名の対応表ではない
  surveyor: {
    name: '国土地理院 測量士・測量士補試験の問合せ窓口',
    lines: ['電話 0120-998-960（令和9年1月22日まで）', 'それ以降は受験案内の問合せフォーム'],
    source: { label: '令和9年 測量士・測量士補試験 受験案内（国土地理院）', href: 'https://www.gsi.go.jp/LAW/R9shiken_00001.html' },
  },
  // qualification-ssot: allow 問い合わせ先の表で、資格名の対応表ではない
  rccm: {
    name: '一般社団法人 建設コンサルタンツ協会 RCCM資格制度事務局',
    lines: ['電話 03-3221-8855', 'メール: rccm@jcca-si.jp', '郵送先: 〒102-0075 東京都千代田区三番町1番地 KY三番町ビル8F'],
    source: { label: 'RCCM資格試験の案内と受験の手引（建設コンサルタンツ協会）', href: 'https://www.rccm-cpd.com/rccm/rccmtop.html' },
  },
};

/** RCCM の申込経路と、申込期間・締切の書き方。令和9年度は確認日の時点で公表されていないので日付を置かない */
export const RCCM_APPLICATION = {
  steps: [
    'RCCMのWeb申請システムで受験申込書・職務経歴・建設コンサルタント等業務実績証明書（3枚）を作り、受験手数料を支払う',
    '3枚を印刷し、本人が署名・捺印して、勤務先の証明（会社印・役職印）を受ける',
    '添付書類を同封し、角2封筒で事務局へ簡易書留で郵送する',
    '受理されると受験申込番号の通知が届くので、プロメトリック社で試験を予約する',
  ],
  nextYear: '令和9年度の申込期間・締切・試験予約期間: 未公表',
  previousYear: '参考（令和8年度）: 申込は2026年5月11日〜6月10日（消印有効）、試験予約は7月4日〜10月27日',
};

/** コンクリートの受験経路。key は共有リンクにも使う */
export const CONCRETE_PATHS = {
  'concrete-engineer': [
    { key: 'license', label: '指定の資格を登録している（診断士・一級建築士・技術士・土木学会認定土木技術者・RCCM・構造診断士・監理技術者資格者証のある1級施工管理技士）', years: null },
    { key: 'graduate', label: '大学院でコンクリートに関する研究をした（在籍2年以上）', years: 2 },
    { key: 'work', label: 'コンクリート技術関係業務の実務経験', years: 1 },
  ],
  'concrete-chief': [
    { key: 'license', label: '指定の資格を登録している（診断士・一級建築士・技術士・土木学会認定土木技術者・RCCM・構造診断士・監理技術者資格者証のある1級施工管理技士）', years: null },
    { key: 'work', label: 'コンクリート技術関係業務の実務経験', years: 7 },
    { key: 'engineer', label: '2023年度までにコンクリート技士に合格し、その後の実務経験', years: 2 },
    { key: 'university', label: '大学・高専専攻科でコンクリート技術の科目を履修して卒業し、実務経験', years: 4 },
    { key: 'college', label: '短大・高専でコンクリート技術の科目を履修して卒業し、実務経験', years: 4 },
    { key: 'highschool', label: '高校でコンクリート技術の科目を履修して卒業し、実務経験', years: 5 },
  ],
};

/**
 * コンクリート技士・主任技士の判定。満たさない・分からないときに「受験できない」とは言わない
 * （ほかの経路があり得るため、問い合わせ先へ案内する）。
 * @param {'concrete-engineer' | 'concrete-chief'} kind
 * @param {string} pathKey
 * @param {number | null} years
 * @returns {{ status: 'met' | 'short' | 'need-input' | 'unsupported', shortage?: number }}
 */
export function judgeConcrete(kind, pathKey, years) {
  const path = CONCRETE_PATHS[kind]?.find((p) => p.key === pathKey);
  if (!path) return { status: 'unsupported' };
  if (path.years === null) return { status: 'met' };
  if (years === null || !Number.isFinite(years) || years < 0) return { status: 'need-input' };
  return years >= path.years ? { status: 'met' } : { status: 'short', shortage: path.years - years };
}

const CIVIL_COMMON = ['住民票コード（11桁。新規受検の場合）', '顔写真データ（JPEG、申込前6か月以内に撮影）'];
const CHANGED_NAME = '氏名が変わった場合は、戸籍抄本などの改姓を確認できる書類';
const JCI_COMMON = ['顔写真データ（JPEG）', '受験申込書（申込システムに入力）'];

/**
 * 提出書類の一覧。routeKey は SECOND_ROUTES / CONCRETE_PATHS の key。
 * 対応していない組み合わせは空配列（書類を推測で並べない）。
 * @param {{ type: string, grade?: string, exam?: string, routeKey?: string, assistant?: boolean }} input
 * @returns {string[]}
 */
export function documentsFor({ type, grade, exam, routeKey, assistant = false }) {
  if (type === 'civil') {
    if (exam === 'first') return [...CIVIL_COMMON, CHANGED_NAME];
    const passNumbers = {
      'civil-1': {
        'c1-1st': ['1級第一次検定の合格番号（または合格時の受検番号）と年度'],
        'c2-2nd': ['1級第一次検定の合格番号と年度', '2級第二次検定の合格番号と年度'],
        pe: ['技術士第二次試験の合格を証する書類（合格証明書・合格証・登録証などのいずれか）'],
      },
      'civil-2': {
        'c2-1st': ['2級第一次検定の合格番号（または合格時の受検番号）と年度'],
        'c1-1st': ['1級第一次検定の合格番号（または合格時の受検番号）と年度'],
        pe: ['技術士第二次試験の合格を証する書類（写し）'],
      },
    }[grade === 'civil-2' ? 'civil-2' : 'civil-1'][routeKey ?? ''];
    if (!passNumbers) return [];
    return [
      ...CIVIL_COMMON,
      ...passNumbers,
      '個人ページに登録する実務経験（証明者の確認が必要）',
      ...(assistant && grade !== 'civil-2' && routeKey === 'c1-1st' ? ['監理技術者補佐の経験を示す施工体制台帳'] : []),
      CHANGED_NAME,
    ];
  }
  if (type === 'concrete-engineer' || type === 'concrete-chief') {
    if (!CONCRETE_PATHS[type].some((p) => p.key === routeKey)) return [];
    const byPath = {
      license: ['資格の登録証明書などのPDF（診断士は合格番号を入力）'],
      graduate: ['学位論文の題名が載った大学院の学位授与証明書または成績証明書'],
      work: ['実務経歴書（勤務先の代表者の記名と社印などが必要）'],
      engineer: ['実務経歴書（勤務先の代表者の記名と社印などが必要）'],
      university: ['実務経歴書とその証明', '卒業証明書', 'コンクリート技術の科目の履修（成績または単位修得）証明書'],
      college: ['実務経歴書とその証明', '卒業証明書', 'コンクリート技術の科目の履修（成績または単位修得）証明書'],
      highschool: ['実務経歴書とその証明', '卒業証明書', 'コンクリート技術の科目の履修（成績または単位修得）証明書'],
    }[routeKey ?? ''];
    return [...JCI_COMMON, ...(byPath ?? []), CHANGED_NAME];
  }
  if (type === 'rccm') {
    return [
      '受験申込書・職務経歴・建設コンサルタント等業務実績証明書（3枚の共通番号が同じ最終版。署名・捺印と勤務先の証明が必要）',
      '初めて受験する人: 基準となる学歴の卒業・修了証明書などの原本（送付前1年以内の発行・コピー不可）',
      '過去に受験した人: RCCM資格試験の通知書類（受験票・受験申込番号通知・合否通知票）の原本を代わりにできる',
      '過去に合格した人・他部門を登録した人: 合格証・登録証・携帯登録証のA4コピーを代わりにできる',
    ];
  }
  if (type === 'surveyor') {
    return [
      '受験願書 1部',
      '写真票など 1部（試験手数料の収入印紙、写真 縦4.5cm×横3.5cm、切手85円を貼る）',
      '国土地理院指定の申込用封筒',
      '該当者のみ: 特別措置の申請書と証明書類、団体申込の志願者一覧表',
    ];
  }
  return [];
}

/**
 * 申込期間の表示。config/exam-calendar.json の events から、締切が今日以降のものだけを返す。
 * 掲載が無い・締切を過ぎたときは null（次の年度を推測しない）。
 * @param {Record<string, { date: string }>} events
 * @param {string} openKey @param {string} deadlineKey @param {string} today YYYY-MM-DD
 */
export function applicationWindow(events, openKey, deadlineKey, today) {
  const open = events?.[openKey]?.date;
  const deadline = events?.[deadlineKey]?.date;
  return open && deadline && deadline >= today ? { open, deadline } : null;
}
