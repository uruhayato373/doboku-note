import { quizExplanationScope, quizQuestionCount, quizYearRange } from '@/lib/quiz-summary';

export const TOOLS = [
  {
    href: "/tools/kakomon-quiz/pe-first-stage",
    title: "技術士第一次試験 過去問 無料演習",
    desc: `基礎・適性・専門（建設部門・上下水道部門）の${quizYearRange('pe-first-stage')}と令和元年度再試験 全${quizQuestionCount('pe-first-stage')}問。年度別・科目別・ランダム・間違い復習、図・数式・${quizExplanationScope('pe-first-stage')}。`,
    tag: "演習",
  },
  {
    href: "/tools/kakomon-quiz",
    title: "1級土木 過去問 無料演習",
    desc: `1級土木 第一次検定の過去問 全${quizQuestionCount('civil-1')}問を4択で演習。年度別・ランダム・間違い復習、即採点＋${quizExplanationScope('civil-1')}。`,
    tag: "演習",
  },
  {
    href: "/tools/calc-steps",
    title: "配合・単位換算・測量・舗装の段階別計算演習",
    desc: "コンクリートの配合・単位換算・測角・舗装の計算を、前提・式・数値・単位・丸めの順に1段ずつ解き、間違えた段で理由を確認。",
    tag: "演習",
  },
  {
    href: "/tools/answer-rewrite",
    title: "答案の書き直し比較（小論文・経験記述）",
    desc: "初稿と改稿を並べて文字数と変更箇所を表示し、課題・理由・対策・結果を自分で点検。本文は保存も送信もしません。",
    tag: "演習",
  },
  {
    href: "/tools/oral-practice",
    title: "技術士 口頭試験の模擬面接",
    desc: "建設部門・総合技術監理部門の各3問を、質問・回答・掘り下げ・振り返りの順に時間を計って練習。録音はしません。",
    tag: "演習",
  },
  {
    href: "/tools/study-plan",
    title: "試験日から逆算する学習計画の計算",
    desc: "試験日・週の学習日数・1日の時間・復習の割合から、使える時間と今週の演習の目安を根拠つきで表示。",
    tag: "計算",
  },
  {
    href: "/tools/gyoumu-worksheet",
    title: "技術士 申込書の720字と面接の準備シート",
    desc: "経験の棚卸し・役割・工夫・成果・面接で聞かれそうな点を記入し、架空の記入例と比べて印刷。入力は保存も送信もしません。",
    tag: "整理",
  },
  {
    href: "/tools/lesson-sheets",
    title: "研修・授業用の課題プリント",
    desc: "コンクリート打込み時間の15分研修と、測量の単位・盛土の施工手順の課題。生徒用と講師用を分けて白黒で印刷。",
    tag: "教材",
  },
  {
    href: "/tools/juken-shikaku",
    title: "受験資格チェッカー",
    desc: "土木施工管理技士・コンクリート技士と主任技士・測量士の受験条件を確認し、提出書類の一覧を印刷。RCCMは申込の確認票。",
    tag: "判定",
  },
  {
    href: "/tools/career-check",
    title: "キャリア整理ツール",
    desc: "施工管理の経験を資格・工種・工事規模・立場で棚卸し。転職可否や年収は判定せず、論点と面談で確認することを整理します。",
    tag: "整理",
  },
  {
    href: "/tools/keishin-gijutsusha-score",
    title: "経審 技術職員数値の計算ツール",
    desc: "1級・2級などの人数から、経審の技術職員数値と評点Z1を計算。2級の社員が1級を取ったときの増え方も表示。",
    tag: "計算",
  },
  {
    href: "/tools/keiken-charcount",
    title: "施工経験記述 文字数チェッカー",
    desc: "第2次検定 問題1（施工経験記述）の答案が、本番の解答欄の字数に収まるかを判定（1級・2級）。",
    tag: "判定",
  },
  {
    href: "/tools/concrete-time-check",
    title: "コンクリート打込み 時間管理チェッカー",
    desc: "外気温と練混ぜ時刻から、許容打重ね時間間隔・運搬時間の限度を時刻で表示。暑中／寒中の区分も判定。",
    tag: "計算",
  },
  {
    href: "/tools/concrete-pump-plan",
    title: "ポンプ車・アジテータ車 配車計算ツール",
    desc: "打込み量からポンプ車・アジテータ車の必要台数を計算し、圧送ルートが届くかを水平換算長で確認。",
    tag: "計算",
  },
  {
    href: "/tools/sling-tension",
    title: "玉掛け 吊り角度・張力計算ツール",
    desc: "吊り荷重・本数・吊り角度から、ワイヤー1本当たりの張力と安全係数6を満たす必要破断荷重を計算。",
    tag: "計算",
  },
  {
    href: "/tools/trench-legal-check",
    title: "溝掘削 法令チェッカー",
    desc: "掘削面の高さと地山の種類から、作業主任者の選任義務・法面勾配の基準・土止め先行工法の適用範囲を確認。",
    tag: "判定",
  },
  {
    href: "/tools/concrete-maturity",
    title: "コンクリート 積算温度（マチュリティ）計算ツール",
    desc: "養生期間中の平均気温と日数から積算温度を計算し、標準養生28日相当（840℃・D）と比較。寒中コンクリートの区分も判定。",
    tag: "計算",
  },
  {
    href: "/tools/rebar-splice-check",
    title: "鉄筋継手 判定ツール",
    desc: "千鳥配置のずらし量（継手長さ+25d）を計算し、ガス圧接部のふくらみ検査（JIS Z 3120）への適合を項目別に判定。",
    tag: "判定",
  },
  {
    href: "/tools/site-checksheet",
    title: "施工の確認票（型枠・ポンプ圧送・継手）",
    desc: "型枠の取り外し・コンクリートのポンプ圧送・鉄筋継手の確認票を、条件に合う基準値と根拠つきでA4印刷できます。",
    tag: "確認票",
  },
  {
    href: "/tools/readiness-check",
    title: "独学の準備診断（1級土木・技術士建設部門）",
    desc: "学習済みの範囲と例題の答えから、1級土木・技術士建設部門の独学で最初に学ぶ単元と、その記事を示します。",
    tag: "準備診断",
  },
  {
    href: "/tools/cost-structure",
    title: "工事原価 構成比計算ツール",
    desc: "直接工事費・共通仮設費・現場管理費・一般管理費等の金額から構成比を計算。赤字の判定は行いません。",
    tag: "計算",
  },
  {
    href: "/tools/water-content",
    title: "コンクリート 単位水量・水和水 計算ツール",
    desc: "水セメント比と単位セメント量から単位水量を計算し、水和反応に必要な水と余剰水の内訳を確認。",
    tag: "計算",
  },
];

/** 表示名とURLはツール一覧と共有し、記事・資格との対応だけをここで管理する。 */
const ARTICLE_TOOLS: Record<string, string[]> = {
  'civil-practice-concrete-finishing-curing': ['concrete-maturity'],
  'civil-practice-concrete-pump-capacity': ['concrete-pump-plan', 'concrete-time-check'],
  'civil-practice-concrete-placement-timing': ['concrete-time-check'],
  'civil-practice-concrete-placement-order': ['concrete-time-check'],
  'civil-practice-trench-excavation-safety': ['trench-legal-check'],
  'civil-practice-sling-work-wire-rope': ['sling-tension'],
  'civil-practice-rebar-splice-selection': ['rebar-splice-check'],
  // 2026-11-26: 実務記事のうち、本文がツールの計算・判定をそのまま使う節を持つ記事へ広げた（流入上位の型枠の記事に出ていなかった）
  'civil-practice-formwork-removal-timing': ['concrete-maturity', 'concrete-time-check'],
  'civil-practice-concrete-compaction-numbers': ['concrete-time-check'],
  'civil-practice-special-concrete-selection': ['concrete-maturity'],
  'civil-practice-concrete-hydration-basics': ['water-content', 'concrete-maturity'],
  'civil-practice-concrete-mix-acceptance': ['water-content'],
  'civil-practice-cost-and-design-change': ['cost-structure'],
  'civil-practice-cost-estimation-practice': ['cost-structure'],
  // 2026-12-18: 経審の章と、技術職員を数える資格の記事から、技術職員数値の計算ツールへ（DN-1121）
  'civil-practice-keishin-bidder-qualification': ['keishin-gijutsusha-score'],
  'civil-practice-eigyosho-gijutsusha-shikaku': ['keishin-gijutsusha-score'],
  'civil-construction-1-guide-market-value': ['keishin-gijutsusha-score'],
  // 2026-12-22: 勉強法を読み終えた人を、記事末の教材の案内の前に無料の過去問演習へ（DN-1512）
  'civil-construction-1-guide-study-plan': ['readiness-check', 'kakomon-quiz'],
  'civil-construction-1-guide-study-method': ['readiness-check', 'kakomon-quiz'],
  'pe-construction-gakushuu-jikan-schedule': ['readiness-check'],
  'civil-construction-1-textbook-concrete-mix-design': ['water-content', 'calc-steps'],
  'civil-construction-1-textbook-concrete-placement': ['concrete-time-check', 'concrete-pump-plan'],
  'concrete-engineer-textbook-mix-design': ['water-content', 'calc-steps'],
  'concrete-chief-engineer-textbook-mix-design': ['water-content', 'calc-steps'],
  'surveyor-guide-assistant-keisan': ['calc-steps'],
  'pavement-guide-sentaku-hinshutsu': ['calc-steps'],
  'concrete-chief-engineer-guide-essay': ['answer-rewrite'],
  'civil-construction-1-secondary-experience-writing-guide': ['keiken-charcount', 'answer-rewrite'],
  'pe-construction-koutou-shiken': ['oral-practice'],
  'pe-comprehensive-management-koutou-shiken': ['oral-practice'],
};

/** 資格の一覧ページに出すツール（記事ごとの対応は ARTICLE_TOOLS）。 */
const CATEGORY_TOOLS: Record<string, string[]> = {
  'civil-construction-1': ['readiness-check', 'kakomon-quiz', 'keiken-charcount'],
  'pe-construction': ['readiness-check'],
  'civil-construction-2': ['keiken-charcount', 'juken-shikaku'],
  'pe-first-stage': ['kakomon-quiz/pe-first-stage'],
  'civil-practice': ['concrete-time-check', 'sling-tension'],
  'concrete-engineer': ['water-content', 'concrete-maturity'],
  'concrete-chief-engineer': ['water-content', 'concrete-maturity'],
};

/** 択一の過去問ページ（slug の形で見分ける）に出す演習ツール。 */
const PAST_EXAM_TOOLS: { category: string; slug: RegExp; paths: string[] }[] = [
  { category: 'civil-construction-1', slug: /-primary-/, paths: ['kakomon-quiz'] },
  { category: 'pe-first-stage', slug: /^pe-first-stage-[hr]\d{2}(?:-retry)?-(basic|aptitude|construction|water-supply)$/, paths: ['kakomon-quiz/pe-first-stage'] },
];

export function getRelatedTools(category: string, slug = '') {
  const paths = slug
    ? ARTICLE_TOOLS[slug] ?? PAST_EXAM_TOOLS.find(rule => rule.category === category && rule.slug.test(slug))?.paths ?? []
    : CATEGORY_TOOLS[category] ?? [];
  // 記事の末尾は 2 件まで。資格の一覧は 3 件まで
  return paths.flatMap(path => TOOLS.filter(t => t.href === `/tools/${path}`)).slice(0, slug ? 2 : 3);
}

/** ツールのページが自分の題・説明をツール一覧（TOOLS）から引く。一覧に無い href は投げる（ページと一覧の食い違いをビルドで止める） */
export function toolByHref(href: string) {
  const tool = TOOLS.find((t) => t.href === href);
  if (!tool) throw new Error(`ツール一覧（src/lib/tools.ts）に ${href} が無い`);
  return tool;
}
