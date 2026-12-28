/**
 * 一覧の小さな画像（意味タイル）の、記事ごとの指定（正本）。年度・法令・用語・実務の記事は規則（src/lib/thumb-tile.ts）で決まるので、ここには
 * 規則で決まらない記事だけを書く。鍵は「資格/資格を除いた slug」。題名の部分一致では決めない（年度・数値・段階を取り違えるため）。
 *
 * - steps: 本文に書いた手順と同じ数・順。段の名前が長いときは count（段の数）と短い範囲だけにする
 * - rate: 合格率。値は config/exam-stats.json の検証済みの値を描く（ここに数字を書かない）
 * - compare: 左右の短い名前。arrow は「次へ進む」関係のとき
 * - calendar: 日付は config/exam-calendar.json から月だけを取り出す（終わった日付を残さない）
 */
export type TileIcon =
  | 'bridge' | 'river' | 'coast' | 'port' | 'mountain' | 'water' | 'concrete' | 'foundation' | 'earthwork' | 'survey' | 'road' | 'steel'
  | 'digital' | 'safety' | 'schedule' | 'quality' | 'maintain' | 'plan' | 'procedure' | 'resilience' | 'law' | 'partnership' | 'consultant' | 'town'
  | 'environment' | 'people' | 'economy' | 'information' | 'career' | 'result' | 'calc' | 'write' | 'speak' | 'target' | 'map' | 'book' | 'clock' | 'forecast' | 'select';

export type TileSpec =
  | { readonly kind: 'steps'; readonly head: string; readonly steps: readonly string[] }
  | { readonly kind: 'steps'; readonly head: string; readonly count: number }
  | { readonly kind: 'rate'; readonly head?: string; readonly rows: readonly { readonly exam: string; readonly stage?: string; readonly label: string }[] }
  | { readonly kind: 'compare'; readonly left: CompareSide; readonly right: CompareSide; readonly sub: string; readonly arrow?: boolean }
  | { readonly kind: 'calendar'; readonly exam: string; readonly event: string; readonly label: string }
  | { readonly kind: 'mark'; readonly icon: TileIcon; readonly label: string; readonly sub?: string };

/** 比べる片側。color は資格の id（色は note-cover-tokens の資格の色）。資格でない側は省く（中立の色） */
interface CompareSide { readonly text: string; readonly color?: string }

const CIVIL_1 = { text: '1級', color: 'civil-construction-1' } as const;
const CIVIL_2 = { text: '2級', color: 'civil-construction-2' } as const;

export const TILE_SPECS: Readonly<Record<string, TileSpec>> = {
  // 行政書士の科目別テキストと解き方
  'administrative-scrivener/textbook-foundation': { kind: 'mark', icon: 'book', label: '基礎法学', sub: '条文の読み方' },
  'administrative-scrivener/textbook-constitution': { kind: 'mark', icon: 'law', label: '憲法', sub: '人権と統治' },
  'administrative-scrivener/textbook-administration': { kind: 'mark', icon: 'plan', label: '行政法', sub: '総論' },
  'administrative-scrivener/textbook-procedure': { kind: 'mark', icon: 'procedure', label: '行政手続法', sub: '申請と処分' },
  'administrative-scrivener/textbook-review': { kind: 'mark', icon: 'select', label: '不服審査', sub: '審査請求' },
  'administrative-scrivener/textbook-litigation': { kind: 'mark', icon: 'law', label: '行政訴訟', sub: '取消訴訟' },
  'administrative-scrivener/textbook-local': { kind: 'mark', icon: 'town', label: '地方自治', sub: '国家賠償' },
  'administrative-scrivener/textbook-civil': { kind: 'mark', icon: 'people', label: '民法', sub: '総則と物権' },
  'administrative-scrivener/textbook-obligations': { kind: 'mark', icon: 'partnership', label: '民法', sub: '債権と家族法' },
  'administrative-scrivener/textbook-company': { kind: 'mark', icon: 'consultant', label: '商法', sub: '会社法' }, // qualification-ssot: allow 商法と会社法は資格名ではなく行政書士試験の科目名
  'administrative-scrivener/textbook-society': { kind: 'mark', icon: 'economy', label: '一般知識', sub: '政治と経済' },
  'administrative-scrivener/textbook-knowledge': { kind: 'mark', icon: 'information', label: '基礎知識', sub: '情報と文章' },
  'administrative-scrivener/textbook-multiple': { kind: 'mark', icon: 'select', label: '多肢選択式', sub: '解き方' },
  'administrative-scrivener/textbook-writing': { kind: 'mark', icon: 'write', label: '記述式', sub: '答案の書き方' },

  // 難易度・合格率
  'civil-construction-1/guide-difficulty': { kind: 'rate', rows: [{ exam: 'civil-construction-1', stage: 'first', label: '1次' }, { exam: 'civil-construction-1', stage: 'second', label: '2次' }] }, // qualification-ssot: allow 図の中の級・段階の短い字
  'building-construction/guide-niji-difficulty': { kind: 'rate', head: '2次合格率', rows: [{ exam: 'building-construction-1', stage: 'second', label: '1級' }, { exam: 'building-construction-2', stage: 'second', label: '2級' }] }, // qualification-ssot: allow 図の中の級・段階の短い字
  'pavement/guide-difficulty': { kind: 'rate', rows: [{ exam: 'pavement-1', label: '1級' }, { exam: 'pavement-2', label: '2級' }] }, // qualification-ssot: allow 図の中の級・段階の短い字
  'surveyor/guide-difficulty': { kind: 'rate', rows: [{ exam: 'surveyor', label: '測量士' }, { exam: 'assistant-surveyor', label: '士補' }] }, // qualification-ssot: allow 図の中の級・段階の短い字
  'pe-construction/nanido-goukakuritsu': { kind: 'rate', head: '最終合格率', rows: [{ exam: 'pe-construction', label: '最終' }] }, // qualification-ssot: allow 図の中の級・段階の短い字

  // 比較
  'civil-construction-1/guide-1-vs-2': { kind: 'compare', left: CIVIL_1, right: CIVIL_2, sub: '違い' },
  'civil-construction-1/guide-grade-comparison': { kind: 'compare', left: CIVIL_1, right: CIVIL_2, sub: 'どちらを受ける' },
  'civil-construction-1/guide-vs-pe': { kind: 'compare', left: { text: '施工管理', color: 'civil-construction-1' }, right: { text: '技術士', color: 'pe-construction' }, sub: '違い' },
  'concrete-engineer/guide-difference-chief': { kind: 'compare', left: { text: '技士', color: 'concrete-engineer' }, right: { text: '主任技士', color: 'concrete-chief-engineer' }, sub: '違い' },
  'rccm/guide-difference-pe': { kind: 'compare', left: { text: 'RCCM', color: 'rccm' }, right: { text: '技術士', color: 'pe-construction' }, sub: '違い' },
  'pe-comprehensive-management/general-vs-comprehensive': { kind: 'compare', left: { text: '一般部門' }, right: { text: '総監', color: 'pe-comprehensive-management' }, sub: '違い' },
  'fundamental-information-engineer/guide-from-it-passport': { kind: 'compare', left: { text: 'ITパス' }, right: { text: '基本情報', color: 'fundamental-information-engineer' }, sub: '次の一歩', arrow: true },

  // 勉強方法・学習計画（本文の段階と同じ数・順）
  'civil-construction-1/guide-study-plan': { kind: 'steps', head: '勉強法', steps: ['第1次', '第2次'] },
  'civil-construction-1/guide-study-method': { kind: 'steps', head: '独学', steps: ['第1次', '第2次'] },
  'civil-construction-2/guide-study-plan': { kind: 'steps', head: '勉強法', steps: ['第1次', '第2次'] },
  'civil-construction-2/guide-study-method': { kind: 'steps', head: '独学', steps: ['第1次', '第2次'] },
  'civil-construction-2/secondary-last-two-weeks-plan': { kind: 'steps', head: '直前2週間', steps: ['経験記述', '学科記述'] },
  'pe-first-stage/guide-study-plan': { kind: 'steps', head: '逆算11週', steps: ['専門', '基礎', '適性'] },
  'pe-construction/gakushuu-jikan-schedule': { kind: 'steps', head: '学習計画', steps: ['着手', '構築', '仕上'] },
  'pe-construction/secondary-study-method': { kind: 'steps', head: '独学', steps: ['傾向', 'ネタ', '骨子', '答案'] },
  'concrete-engineer/guide-study-plan': { kind: 'steps', head: '12週間計画', count: 6 },
  'concrete-diagnostician/guide-study-method': { kind: 'steps', head: '学習法', steps: ['講習', '択一', '記述'] },
  'concrete-diagnostician/guide-juken-tejun': { kind: 'steps', head: '受験の手順', steps: ['講習', '試験', '登録'] },
  'pavement/guide-study-plan': { kind: 'steps', head: '学習計画', steps: ['申込', '土台', '仕上'] },
  'it-passport/guide-study-plan': { kind: 'steps', head: '学習計画', steps: ['分野別', '公開問題'] },
  'surveyor/guide-study-plan': { kind: 'steps', head: '12月〜5月', count: 5 },
  'surveyor/guide-start-study': { kind: 'mark', icon: 'clock', label: '残り日数別', sub: '30・60・90日' },
  'pipe-work/guide-study-plan': { kind: 'mark', icon: 'clock', label: '残り期間別', sub: '第2次' },
  'pe-water-supply/guide-study-plan': { kind: 'mark', icon: 'clock', label: '残り期間別', sub: '学習計画' },
  'pe-fisheries/guide-study-plan': { kind: 'mark', icon: 'clock', label: '残り期間別', sub: '学習計画' },
  'rccm/guide-study-plan': { kind: 'mark', icon: 'clock', label: '8・4・2週間', sub: '学習計画' },
  'fundamental-information-engineer/guide-study-plan': { kind: 'mark', icon: 'people', label: '経験別', sub: '学習計画' },
  'applied-information-engineer/guide-study-plan': { kind: 'mark', icon: 'people', label: '経験別', sub: '学習計画' },

  // 実務（タグで決まらない記事）
  'civil-practice/unit-price-applicable-month-timeline': { kind: 'mark', icon: 'economy', label: '単価の月', sub: '積算' },

  // 出願・試験の案内
  'pe-comprehensive-management/exam-application-guide': { kind: 'calendar', exam: 'pe-comprehensive-management', event: 'applicationOpen', label: '出願' }, // qualification-ssot: allow 図の中の級・段階の短い字
  'applied-information-engineer/guide-overview': { kind: 'mark', icon: 'map', label: '試験概要' },
  'fundamental-information-engineer/guide-overview': { kind: 'mark', icon: 'map', label: '試験概要' },
  'it-passport/guide-overview': { kind: 'mark', icon: 'map', label: '試験概要' },
  'pe-comprehensive-management/exam-index': { kind: 'mark', icon: 'map', label: '試験ガイド' },
  'civil-construction-1/guide-after-pass': { kind: 'mark', icon: 'result', label: '合格発表後' },
  'civil-construction-2/guide-after-pass': { kind: 'mark', icon: 'result', label: '合格発表後' },
  'pe-construction/guide-after-pass': { kind: 'mark', icon: 'result', label: '合格発表後' },

  // 科目・分野・問題の解き方
  'applied-information-engineer/guide-gogo-erabikata': { kind: 'mark', icon: 'select', label: '午後の選び方' },
  'fundamental-information-engineer/guide-kamoku-b': { kind: 'mark', icon: 'digital', label: '科目B', sub: '解き方' },
  'it-passport/guide-bunya': { kind: 'mark', icon: 'target', label: '分野別', sub: '出題傾向' },
  'surveyor/guide-assistant-bunya': { kind: 'mark', icon: 'target', label: '士補 分野別', sub: '出題傾向' },
  'surveyor/guide-assistant-keisan': { kind: 'mark', icon: 'calc', label: '士補 計算' },
  'surveyor/guide-gozen-bunya': { kind: 'mark', icon: 'target', label: '午前 分野別', sub: '出題傾向' },
  'surveyor/guide-gogo-kotaekata': { kind: 'mark', icon: 'write', label: '午後', sub: '答え方' },
  'surveyor/guide-keisan-gnss-shashin': { kind: 'mark', icon: 'calc', label: 'GNSS・写真', sub: '計算' },
  'surveyor/guide-keisan-rosen-doryou': { kind: 'mark', icon: 'calc', label: '路線・土量', sub: '計算' },
  'surveyor/guide-keisan-zahyo-suijun': { kind: 'mark', icon: 'calc', label: '座標・水準', sub: '計算' },
  'pavement/guide-ouyou-kotaekata': { kind: 'mark', icon: 'write', label: '応用試験', sub: '答え方' },
  'building-construction/guide-niji-kotaekata': { kind: 'mark', icon: 'write', label: '第2次', sub: '答え方' },

  // キャリア
  'civil-construction-1/guide-consultant-transition': { kind: 'mark', icon: 'career', label: 'コンサルへ', sub: '移り方' },
  'civil-construction-1/guide-goukaku-pattern-koumuin': { kind: 'mark', icon: 'people', label: '公務員', sub: '合格の型' },
  'civil-construction-1/guide-public-engineer-exam-comparison': { kind: 'mark', icon: 'select', label: '公務員試験', sub: '比較' },
  'it-passport/guide-koumuin': { kind: 'mark', icon: 'people', label: '公務員', sub: '情報・行政' },
  'pe-construction/goukaku-pattern-koumuin': { kind: 'mark', icon: 'people', label: '公務員', sub: '合格の型' },
  'pe-comprehensive-management/private-engineer-comprehensive-merit': { kind: 'mark', icon: 'career', label: '民間技術者', sub: '総監の利点' },
  'pe-comprehensive-management/public-engineer-after-60': { kind: 'mark', icon: 'career', label: '60歳以降', sub: '公務員' },
  'pe-comprehensive-management/public-engineer-qualification-map': { kind: 'mark', icon: 'map', label: '資格の順', sub: '公務員' },
  'pe-comprehensive-management/public-servant-comprehensive-merit': { kind: 'mark', icon: 'people', label: '公務員', sub: '総監の利点' },

  // 総監の受験対策
  'pe-comprehensive-management/course-selection-guide': { kind: 'mark', icon: 'select', label: '独学と講座' },
  'pe-comprehensive-management/essay-exam-strategy': { kind: 'mark', icon: 'write', label: '記述式', sub: '解答戦略' },
  'pe-comprehensive-management/essay-pattern-cross-year-application': { kind: 'mark', icon: 'write', label: '1つの型', sub: '複数年度' },
  'pe-comprehensive-management/essay-persona-guide': { kind: 'mark', icon: 'people', label: '立場別', sub: '模範論文' },
  'pe-comprehensive-management/exam-passing-strategy': { kind: 'mark', icon: 'target', label: '合格戦略' },
  'pe-comprehensive-management/frequent-topics': { kind: 'mark', icon: 'result', label: '頻出論点' },
  'pe-comprehensive-management/keyword-2026': { kind: 'mark', icon: 'book', label: '2026', sub: 'キーワード集' },
  'pe-comprehensive-management/keyword-2027': { kind: 'mark', icon: 'book', label: '2027', sub: 'キーワード集' },
  'pe-comprehensive-management/koutou-shiken': { kind: 'mark', icon: 'speak', label: '口頭試験' },
  'pe-comprehensive-management/last-minute-2026': { kind: 'mark', icon: 'clock', label: '直前 2026', sub: '記述式' },
  'pe-comprehensive-management/management-tradeoffs': { kind: 'mark', icon: 'select', label: '相反', sub: '5管理' },
  'pe-comprehensive-management/pattern-essay-general-contractor': { kind: 'mark', icon: 'write', label: 'ゼネコン', sub: '模範論文' },
  'pe-comprehensive-management/pattern-essay-river-consultant': { kind: 'mark', icon: 'river', label: '河川コンサル', sub: '模範論文' },
  'pe-comprehensive-management/pattern-essay-road-municipality': { kind: 'mark', icon: 'road', label: '自治体 道路', sub: '模範論文' },
  'pe-comprehensive-management/whitepaper-study-map': { kind: 'mark', icon: 'map', label: '白書マップ' },
  'pe-comprehensive-management/r8-essay-keyword-forecast': { kind: 'mark', icon: 'forecast', label: '6テーマ', sub: 'R8 予想' },
  'pe-comprehensive-management/r8-essay-theme-ai-governance': { kind: 'mark', icon: 'digital', label: 'AI・情報', sub: 'R8 予想' },
  'pe-comprehensive-management/r8-essay-theme-circular-economy': { kind: 'mark', icon: 'environment', label: '循環経済', sub: 'R8 予想' },
  'pe-comprehensive-management/r8-essay-theme-climate-adaptation': { kind: 'mark', icon: 'forecast', label: '気候変動', sub: 'R8 予想' },
  'pe-comprehensive-management/r8-essay-theme-disaster-recovery': { kind: 'mark', icon: 'resilience', label: '災害復旧', sub: 'R8 予想' },
  'pe-comprehensive-management/r8-essay-theme-economic-security': { kind: 'mark', icon: 'economy', label: '経済安保', sub: 'R8 予想' },
  'pe-comprehensive-management/r8-essay-theme-infrastructure-maintenance': { kind: 'mark', icon: 'maintain', label: '予防保全', sub: 'R8 予想' },
  'pe-comprehensive-management/economic-management-pillar': { kind: 'mark', icon: 'economy', label: '経済性管理' },
  'pe-comprehensive-management/human-resource-management-pillar': { kind: 'mark', icon: 'people', label: '人的資源' },
  'pe-comprehensive-management/information-management-pillar': { kind: 'mark', icon: 'information', label: '情報管理' },
  'pe-comprehensive-management/safety-management-pillar': { kind: 'mark', icon: 'safety', label: '安全管理' },
  'pe-comprehensive-management/social-environment-management-pillar': { kind: 'mark', icon: 'environment', label: '社会環境' },
};

/** 年度の後ろに付く区分の表示。鍵は「資格/年度を除いた slug」（年度の位置は *）。2 つ目は 2 行に分けるとき */
export const YEAR_PARTS: Readonly<Record<string, readonly [string] | readonly [string, string]>> = {
  'administrative-scrivener/primary-*-houreitou': ['法令等'],
  'administrative-scrivener/primary-*-kiso': ['基礎知識'],
  'administrative-scrivener/primary-*-tashi-kijutsu': ['多肢・記述'],
  'building-construction/primary-*-1kyu': ['1級'],
  'building-construction/primary-*-2kyu-kouki': ['2級 後期'],
  'building-construction/primary-*-2kyu-zenki': ['2級 前期'],
  'civil-construction-1/primary-*-a': ['第1次 A'],
  'civil-construction-1/primary-*-b': ['第1次 B'],
  'civil-construction-1/secondary-*': ['第2次'],
  'civil-construction-2/guide-*-secondary-answers': ['第2次 答案'],
  'civil-construction-2/primary-*': ['第1次'],
  'civil-construction-2/primary-*-kouki': ['第1次 後期'],
  'civil-construction-2/primary-*-zenki': ['第1次 前期'],
  'civil-construction-2/secondary-*': ['第2次'],
  'concrete-chief-engineer/guide-*-answers': ['解答速報'],
  'concrete-engineer/guide-*-answers': ['解答速報'],
  'pe-first-stage/guide-*-answers': ['解答速報'],
  'fundamental-information-engineer/primary-*-kamoku-a': ['科目A'],
  'fundamental-information-engineer/primary-*-kamoku-b': ['科目B'],
  'it-passport/primary-*-management': ['マネジメント'],
  'it-passport/primary-*-strategy': ['ストラテジ'],
  'it-passport/primary-*-technology': ['テクノロジ'],
  'pavement/grade-1-*': ['1級 一般'],
  'pavement/grade-2-*': ['2級 一般'],
  'pe-comprehensive-management/*-primary': ['択一式'],
  'pe-comprehensive-management/*-secondary': ['記述式'],
  'pipe-work/primary-*-1kyu-a': ['1級 A'],
  'pipe-work/primary-*-1kyu-b': ['1級 B'],
  'pipe-work/primary-*-2kyu-kouki': ['2級 後期'],
  'pipe-work/primary-*-2kyu-zenki': ['2級 前期'],
  'surveyor/gogo-*': ['測量士 午後'],
  'surveyor/gozen-*': ['測量士 午前'],
  'surveyor/primary-*': ['測量士補'],
};

/** 技術士 建設部門の選択科目の短い名前（slug の科目部分） */
export const PE_CONSTRUCTION_SUBJECTS: Readonly<Record<string, string>> = {
  required: '必須I', road: '道路', 'river-coast': '河川砂防', 'steel-concrete': '鋼・コン', geotechnical: '土質基礎', 'construction-planning': '施工計画',
  'urban-planning': '都市計画', 'port-airport': '港湾空港', railway: '鉄道', tunnel: 'トンネル', 'power-civil': '電力土木', environment: '建設環境',
};

/** 技術士第一次試験の科目（slug の科目部分）。専門科目は部門名 */
export const PE_FIRST_SUBJECTS: Readonly<Record<string, string>> = {
  basic: '基礎科目', aptitude: '適性科目', construction: '専門 建設', environment: '専門 環境', fisheries: '専門 水産', 'water-supply': '専門 上下水',
  'information-engineering': '専門 情報', 'management-engineering': '専門 経営', 'sanitary-engineering': '専門 衛生', 'applied-science': '専門 理学',
};

/** 応用情報・基本情報の午前の分野 */
export const IT_FIELDS: Readonly<Record<string, string>> = { technology: 'テクノロジ', management: 'マネジメント', strategy: 'ストラテジ' };

/** 総監の用語の節（pe-chapters.json の節番号）の短い名前。章の図柄は CEM_CHAPTER_ICONS */
export const CEM_SECTIONS: Readonly<Record<string, string>> = {
  '1': '総合技術監理',
  '2.1': '事業企画', '2.2': '品質の管理', '2.3': '工程管理', '2.4': '原価管理', '2.5': '財務会計', '2.6': '設備管理', '2.7': '数理的手法',
  '3.1': '人と組織', '3.2': '労務管理', '3.3': '人材活用', '3.4': '人材開発',
  '4.1': '情報分析', '4.2': '意思疎通', '4.3': '知財と保護', '4.4': '通信技術', '4.5': 'セキュリティ',
  '5.1': '安全の概念', '5.2': 'リスク管理', '5.3': '労働安全', '5.4': '事故の防止', '5.5': '危機管理', '5.6': '安全工学',
  '6.1': '地球環境', '6.2': '地域環境', '6.3': '環境の原則', '6.4': '社会的責任',
};
export const CEM_CHAPTER_ICONS: Readonly<Record<string, TileIcon>> = { '1': 'map', '2': 'economy', '3': 'people', '4': 'information', '5': 'safety', '6': 'environment' };

/** 対象物・工種を表すタグ（先に当たったものを図柄と主な名札にする） */
export const OBJECT_TAGS: readonly (readonly [string, TileIcon, string])[] = [
  ['橋梁', 'bridge', '橋梁'], ['砂防', 'mountain', '砂防'], ['港湾', 'port', '港湾'], ['海岸', 'coast', '海岸'], ['上下水道', 'water', '上下水道'],
  ['河川構造物', 'river', '河川構造物'], ['河川', 'river', '河川'], ['鉄筋', 'steel', '鉄筋'], ['鋼構造物', 'steel', '鋼構造物'], ['コンクリート', 'concrete', 'コンクリート'],
  ['基礎工', 'foundation', '基礎工'], ['土工', 'earthwork', '土工'], ['測量', 'survey', '測量'], ['道路', 'road', '道路'],
  ['i-Construction', 'digital', 'ICT施工'], ['DX', 'digital', 'DX'], ['材料', 'concrete', '材料'],
];
/** 作業・管理を表すタグ。対象物があれば 2 行目、無ければ主な名札 */
export const ACTIVITY_TAGS: readonly (readonly [string, TileIcon, string])[] = [
  ['安全管理', 'safety', '安全管理'], ['工程管理', 'schedule', '工程管理'], ['品質管理', 'quality', '品質管理'], ['維持管理', 'maintain', '維持管理'], ['国土強靱化', 'resilience', '防災・復旧'],
  ['PPP/PFI', 'partnership', 'PPP・PFI'], ['流域治水', 'river', '流域治水'], ['環境保全', 'environment', '環境保全'], ['建設環境', 'environment', '建設環境'], ['働き方改革', 'people', '働き方'], ['人的資源管理', 'people', '人材・労務'],
  ['行政手続き', 'procedure', '行政手続き'], ['施工計画', 'plan', '施工計画'], ['情報管理', 'information', '情報管理'], ['経済性管理', 'economy', '契約・財務'],
  ['建設コンサル', 'consultant', '設計業務'], ['地域づくり', 'town', '地域づくり'], ['関係法規', 'law', '法令'],
];

/** 法令の短い名前（1 行に収まらない名前は意味の切れ目で 2 行）と対象の分野。全ての法令の記事を書く（検査が欠けを止める） */
export const LAW_TILES: Readonly<Record<string, { readonly lines: readonly [string] | readonly [string, string]; readonly field: string }>> = {
  'city-planning-act': { lines: ['都市計画法'], field: '都市計画' },
  'coast-act': { lines: ['海岸法'], field: '海岸' },
  'construction-business-act': { lines: ['建設業法'], field: '建設業' },
  'construction-recycling-act': { lines: ['建設', 'リサイクル法'], field: '解体・再資源化' },
  'disaster-countermeasures-basic-act': { lines: ['災害対策', '基本法'], field: '防災' },
  'environment-basic-act': { lines: ['環境基本法'], field: '環境保全' },
  'environmental-impact-assessment-act': { lines: ['環境影響', '評価法'], field: '環境保全' },
  'flood-control-act': { lines: ['水防法'], field: '河川・防災' },
  'labor-safety-act': { lines: ['労働安全', '衛生法'], field: '安全管理' },
  'labor-standards-act': { lines: ['労働基準法'], field: '労務' },
  'land-expropriation-act': { lines: ['土地収用法'], field: '用地' },
  'landslide-prevention-act': { lines: ['地すべり等', '防止法'], field: '砂防' },
  'local-autonomy-act': { lines: ['地方自治法'], field: '地方行政' },
  'local-finance-act': { lines: ['地方財政法'], field: '地方財政' },
  'personal-information-protection-act': { lines: ['個人情報', '保護法'], field: '情報管理' },
  'port-act': { lines: ['港湾法'], field: '港湾' },
  'professional-engineer-act': { lines: ['技術士法'], field: '技術士' },
  'public-works-bidding-fairness-act': { lines: ['入契法'], field: '公共工事の入札' },
  'public-works-quality-act': { lines: ['品確法'], field: '公共工事の品質' },
  'river-act': { lines: ['河川法'], field: '河川' },
  'road-act': { lines: ['道路法'], field: '道路' },
  'road-traffic-act': { lines: ['道路交通法'], field: '道路の使用' },
  'sabo-act': { lines: ['砂防法'], field: '砂防' },
  'sediment-disaster-act': { lines: ['土砂災害', '防止法'], field: '砂防' },
  'sewerage-act': { lines: ['下水道法'], field: '下水道' },
  'specified-urban-river-act': { lines: ['特定都市', '河川法'], field: '流域治水' },
  'steep-slope-act': { lines: ['急傾斜地法'], field: '砂防' },
  'survey-act': { lines: ['測量法'], field: '測量' },
};
