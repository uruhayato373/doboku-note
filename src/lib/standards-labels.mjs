// 基準書一覧の「発行機関から探す」で、文書の正式名を種類名（共通仕様書・請負工事必携 など）へ縮める。
// 機関名はカードの見出しにあるので繰り返さない。版・件数は出さない。表に無い文書は正式名のまま出す。

// 上から順に当てる（「共通特記仕様書」を「特記仕様書」「共通仕様書」より先に）。
const KIND_RULES = [
  [/共通特記仕様書/, '共通特記仕様書'],
  [/特記仕様書/, '特記仕様書'],
  [/共通仕様書\s*参考資料/, '共通仕様書 参考資料'],
  [/共通仕様書\s*中国地方整備局版/, '共通仕様書（局版）'],
  [/工事仕様書.*北海道開発局独自/, '工事仕様書（局独自）'],
  [/工事仕様書.*付表/, '工事仕様書 付表'],
  [/工事仕様書.*1\s*工事仕様書/, '工事仕様書'],
  [/共通仕様書/, '共通仕様書'],
  [/請負工事必携/, '請負工事必携'],
  [/電子書類作成マニュアル/, '電子書類作成マニュアル'],
  [/書類作成マニュアル/, '工事書類作成マニュアル'],
  [/施工管理の手引き/, '施工管理の手引き'],
  [/施工管理基準及び規格値/, '施工管理基準及び規格値'],
  [/保安施設設置基準/, '保安施設設置基準'],
];

/** 文書の正式名から種類名を返す。当てはまらなければ null。 */
export function standardKindLabel(title) {
  for (const [re, label] of KIND_RULES) if (re.test(title)) return label;
  return null;
}

/**
 * 機関の文書を種類ごとにまとめる（並びは渡された順の初出）。
 * 1 文書だけの種類は文書へ、複数の種類（九州・沖縄の必携の各要領など）は機関ページへ案内する。
 * @returns {Array<{ label: string, count: number, document: object, title: string }>}
 */
export function groupAgencyDocuments(documents) {
  const groups = new Map();
  for (const document of documents) {
    const kind = standardKindLabel(document.title);
    const key = kind ?? `title:${document.documentId}`;
    const group = groups.get(key);
    if (group) { group.count += 1; continue; }
    groups.set(key, { label: kind ?? document.title, count: 1, document, title: document.title });
  }
  return [...groups.values()];
}

// ── 基準書の題名・説明（検索語に合わせた生成。DN-1382）──

/** 文書名から「令和N年◯月/度(改定/版)」の版表記を抜き出す。複数あれば「年度」を含むものを先に、なければ最後。 */
export function extractStandardEdition(title) {
  const matches = [...title.matchAll(/令和\d+年(?:度)?(?:\d+月)?(?:[改定版]+)?/g)].map((m) => m[0]);
  return matches.find((m) => m.includes('度')) ?? matches.at(-1) ?? null;
}

/** 整備局の略称（東北地方整備局 → 東北地整）。検索語は略称でも引かれる。略称の無い機関は null。 */
export function standardsAgencyAbbreviation(agencyName) {
  return /地方整備局$/.test(agencyName) ? agencyName.replace(/地方整備局$/, '地整') : null;
}

/** 機関ページの題名。共通仕様書の名は文書の実名（北海道開発局は「道路・河川工事仕様書」）、「工事必携」は必携の文書がある機関だけに付ける。 */
export function standardsAgencyCommonTitle(agencyName, commonDocTitle, documents) {
  const edition = extractStandardEdition(commonDocTitle);
  const body = commonDocTitle.replace(/令和\d+年(?:度)?(?:\d+月)?(?:[改定版]+)?/g, '');
  const docName = /共通仕様書/.test(body) ? '土木工事共通仕様書' : (body.match(/[^\s（()）]*仕様書/)?.[0] ?? '土木工事共通仕様書');
  const hasHikkei = documents.some((d) => /必携/.test(d.title));
  return `${agencyName} ${docName}${edition ? `（${edition}）` : ''}${hasHikkei ? '・工事必携' : ''}`;
}

/**
 * 章ページの題名に使う章名。章名が編名と同じ（通達・別表だけの 1 章の編）と、
 * 「請負契約書 請負契約書」「指針 5． 指針」のように同じ語が 2 回出るので、1 回にする。
 */
export function standardChapterMetaTitle(chapter) {
  return chapter.chapterTitle && chapter.chapterTitle === chapter.bookTitle ? chapter.bookTitle : chapter.title;
}
