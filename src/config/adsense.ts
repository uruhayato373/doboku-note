/**
 * AdSense の発行者 ID と広告ユニット（2026-11-16 に AdSense の管理画面で作成）。
 * 自動広告: アンカー広告と全画面広告に加え、本文の中はページ内広告に任せる（2026-11-23 運営者判断。管理画面の「サイトごと」で有効にする。サイドレールは右の欄の追従広告と重なるので切る）。
 * 手動の枠の置き場: PC の右の欄（下に続く組の 2 枠・src/lib/rail-continuation.ts と、欄の最後の追従ブロック 1 枠・src/components/ui/RailFollow）・記事末の Multiplex（実務記事で関連ツールがあるときはその直後）。
 * 本文の中には手動の枠を置かない（以前は字数・問題の数で最大 30 枠置き、長い章で 1 ページ 71 枠になって AdSense が上から約 19 枠しか処理しなかった）。
 * 記事の一覧（資格トップのサムネイルの行・/practice の文字の行・検索結果）には、インフィード広告を 1 項目として挟む（src/lib/feed-ads.ts）。
 * 手元・プレビュー（isAdSensePreviewHost）では広告を要求せず、破線の目印で置き場を見せる。
 */
export const ADSENSE_CLIENT = 'ca-pub-8504035087322664';

export const ADSENSE_SLOTS = {
  // 記事内広告（ネイティブ・2026-11-16 作成）。本文の中は 2026-11-23 から自動広告に任せ、手動では使わないが AdSense には残す
  inArticle: '2242183125', // doboku-in-article-native（記事内広告・fluid）
  rail: '8003977399', // doboku-rail（ディスプレイ・レスポンシブ）
  endMultiplex: '1246997354', // doboku-end-multiplex（Multiplex）
  // 記事の一覧に 1 項目として入るインフィード広告（2026-11-16 作成・スタイルは AdSense の既定）。挟む位置は src/lib/feed-ads.ts
  inFeedThumb: '5537450367', // doboku-infeed-thumb（横の画像。サムネイルの行の一覧＝ArticleThumbRow の feed 型）
  inFeedText: '6658960341', // doboku-infeed-text（テキストのみ。文字の行の一覧）
} as const;

/** インフィード広告のレイアウトキー（AdSense の管理画面のコードの data-ad-layout-key） */
export const ADSENSE_LAYOUT_KEYS: Partial<Record<keyof typeof ADSENSE_SLOTS, string>> = {
  inFeedThumb: '-fb+5w+4e-db+86',
  inFeedText: '-gw-3+1f-3d+2z',
};

export type AdSenseSlot = keyof typeof ADSENSE_SLOTS;

/** 右の欄の位置（1 組目・3 組目・最後の追従）。data-adsense-position に出す */
export type AdRailPosition = 'rail-1' | 'rail-3' | 'rail-follow';

/**
 * 右の欄の位置ごとの広告ユニット。3 つとも同じ doboku-rail を使っている間は、AdSense の表で位置を見分けられない。
 * 運営者が AdSense で 3 つ作ったら ID を入れる。1 つでも空なら全部 doboku-rail のまま（位置の比率が一部だけ欠けた表を作らない）。
 */
const ADSENSE_RAIL_UNITS: Record<AdRailPosition, string | null> = { 'rail-1': null, 'rail-3': null, 'rail-follow': null };

/** 枠のユニット ID と、位置を見分けられるか */
export function adUnitOf(slot: AdSenseSlot, position?: AdRailPosition, units = ADSENSE_RAIL_UNITS): { id: string; identified: boolean } {
  const ids = Object.values(units);
  const ready = ids.every(Boolean) && new Set(ids).size === ids.length;
  const id = slot === 'rail' && position && ready ? units[position] : null;
  return { id: id ?? ADSENSE_SLOTS[slot], identified: Boolean(id) || !position };
}

/** 管理画面の広告ユニット名（手元の目印に出す） */
export const ADSENSE_UNIT_NAMES: Record<AdSenseSlot, string> = {
  inArticle: 'doboku-in-article-native',
  rail: 'doboku-rail',
  endMultiplex: 'doboku-end-multiplex',
  inFeedThumb: 'doboku-infeed-thumb',
  inFeedText: 'doboku-infeed-text',
};

/**
 * 問題番号・前後の年度・演習へ進む操作のリンクで、全画面の自動広告を出さないか。既定は false（いまと同じ）。
 * 公式の指定は、リンクごとの data-google-vignette="false"（support.google.com/adsense/answer/17016693）。
 * 全画面広告が減るので、次の問題への到達や演習の完了が落ちていると分かったときだけ true にし、頻度の設定とは同時に変えない。
 */
const EXEMPT_OPERATION_LINKS: boolean = false;
export const operationLinkProps = (exempt: boolean = EXEMPT_OPERATION_LINKS): { 'data-google-vignette'?: 'false' } => (exempt ? { 'data-google-vignette': 'false' } : {});
