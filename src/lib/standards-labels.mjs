// 基準書一覧の「発行機関から探す」で、文書の正式名を種類名（共通仕様書・請負工事必携 など）へ縮める。
// 機関名はカードの見出しにあるので繰り返さない。版は短く添える。表に無い文書は正式名のまま出す。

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

/** 正式名から版を短く返す（令和8年6月→R8.6、令和8年度→R8年度、R8.3→R8.3）。無ければ null。 */
export function standardEditionShort(title) {
  const month = title.match(/令和\s*(\d+)\s*年\s*(\d+)\s*月/);
  if (month) return `R${Number(month[1])}.${Number(month[2])}`;
  const fiscal = title.match(/令和\s*(\d+)\s*年度/);
  if (fiscal) return `R${Number(fiscal[1])}年度`;
  const short = title.match(/\bR(\d+)\.(\d+)\b/);
  if (short) return `R${Number(short[1])}.${Number(short[2])}`;
  return null;
}

/**
 * 機関の文書を種類ごとにまとめる（並びは渡された順の初出）。
 * 1 文書だけの種類は文書へ、複数の種類（九州・沖縄の必携の各要領など）は件数つきで機関ページへ案内する。
 * @returns {Array<{ label: string, edition: string|null, count: number, document: object, title: string }>}
 */
export function groupAgencyDocuments(documents) {
  const groups = new Map();
  for (const document of documents) {
    const kind = standardKindLabel(document.title);
    const key = kind ?? `title:${document.documentId}`;
    const group = groups.get(key);
    if (group) { group.count += 1; group.edition = null; continue; }
    groups.set(key, {
      label: kind ?? document.title,
      edition: standardEditionShort(document.title),
      count: 1,
      document,
      title: document.title,
    });
  }
  return [...groups.values()];
}
