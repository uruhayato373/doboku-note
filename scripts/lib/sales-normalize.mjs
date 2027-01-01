/**
 * sales-normalize.mjs — data/note/sales.json の productId 解決を純関数として切り出したもの。
 *
 * 背景（DN-0018）: 取得（`note-sales-fetch.mjs`）とスキル手動転記（親が `/record-sales` の手順で）で
 * 同じ商品が別表記の productId に解決されると、`sales-summary` の商品別集計が分断される
 * （実例: `bk-i-r8-yosou-04-cn-gx` と `bk-i-r08-yosou-4`）。
 *
 * 設計方針: `config/sales-product-map.json` の巨大な商品名パターン表を並行コードとして
 * 複製すると必ず陳腐化する（新マガジン追加時に片方だけ更新される）。そのため:
 *
 * 1. **マガジン（type: magazine）**: `src/lib/note-magazines.ts` を実行時に読み、
 *    `noteTitle`（販売履歴に出る note 上のマガジン名）/ `title` / `shortTitle` との一致でマガジン `id` を直接解決する。
 *    SoT が 1 つなので陳腐化しない。
 * 2. **単品記事（type: article）**: 既存ログで同じ表示名に確定済み id が1つだけあれば再利用する。
 *    カタログに無い単品は `SINGLE_ARTICLE_TITLE_RULES`（題名 → id の手当表）で解決する。
 *    初めて売れた記事は、公開の台帳の原稿の場所と utmCampaign から決めた索引（note-published-product-ids.mjs）で引く。
 *    どれにも無い初出の商品名は推定せず、`article:unknown-{YYYYMMDD}-{index}` で人手確認へ回す。
 * 3. **既知の表記ゆれ**: アルゴリズムで一般化できない drift（サフィックス付与・命名規則の変更等）は
 *    `PRODUCT_ID_ALIASES` に個別登録する。新しい drift を見つけたら 1 行足す。
 */

/**
 * 手動で確認済みの productId 表記ゆれ。key・value とも `article:` 接頭辞なしの bare id で持つ
 * （呼び出し側で接頭辞の有無を吸収する）。
 *
 * - `bk-i-r08-yosou-4` → `bk-i-r8-yosou-04-cn-gx`:
 *   技術士建設部門 必須科目I R8予想 4問目（CN/GX テーマ）。手動転記は sales-product-map.json の
 *   命名規則（`bk-i-r8-yosou-*`・ゼロ埋め・テーマ略称サフィックス付き）で確定した id を使うが、
 *   note タイトルをそのまま機械的に slug 化すると「r8」→「r08」・連番の非ゼロ埋め・
 *   サフィックス欠落という 3 点が同時にずれる。まとめて 1 エイリアスとして吸収する。
 */
export const PRODUCT_ID_ALIASES = new Map([['bk-i-r08-yosou-4', 'bk-i-r8-yosou-04-cn-gx']]);

/**
 * カタログ（config/products.json）の建設部門の id を、売上台帳の bk-* 系統へ寄せる規則（sales-product-map.json「命名系統の注意」）。
 * noteTitle で照合するとカタログ id（pe-construction-*）に解決されるが、台帳の既存行は bk-* で、
 * そのままだと商品別の集計が二つの id に割れる（2026-10-11・DN-0680）。
 * - pe-construction-required-magazine → bk-i-required-essay-magazine
 * - pe-construction-{科目}-magazine → bk-{科目}-secondary-magazine
 * - pe-construction-{科目}-pack → bk-{科目}-pack
 */
export function toLedgerProductId(bare) {
  if (bare === 'pe-construction-required-magazine') return 'bk-i-required-essay-magazine';
  const m = /^pe-construction-([a-z-]+)-(magazine|pack)$/.exec(bare);
  if (!m) return bare;
  return m[2] === 'magazine' ? `bk-${m[1]}-secondary-magazine` : `bk-${m[1]}-pack`;
}

/** `article:` 接頭辞の有無を保ったまま bare id 部分だけを正規化する。 */
export function canonicalizeProductId(rawId) {
  if (!rawId) return rawId;
  const id = String(rawId).trim();
  const hasPrefix = id.startsWith('article:');
  const bare = hasPrefix ? id.slice('article:'.length) : id;
  const canonicalBare = toLedgerProductId(PRODUCT_ID_ALIASES.get(bare) ?? bare);
  return hasPrefix ? `article:${canonicalBare}` : canonicalBare;
}

/** 売上の商品名と照合する、カタログ 1 件の名前（noteTitle は note 上のマガジン名そのもの。無い単品・旧エントリは省く） */
const namesOf = (m) => [m.noteTitle, m.title, m.shortTitle].filter(Boolean);

/**
 * 改題したマガジンの旧題名 → カタログの id。販売履歴には販売時の題名が残り、改題後の題名とは部分一致もしない。
 * 台帳の過去行は再取得で消えることがあるので、ここに持つ。マガジンを改題したら旧題名を足す。
 */
const OLD_MAGAZINE_TITLES = new Map([
  ['建設部門2次｜土質基礎まるごと合格パック', 'pe-construction-geotechnical-pack'],
  ['技術士 建設部門｜道路 選択科目 模範解答集 R3-R8', 'pe-construction-road-magazine'],
  ['技術士 建設部門｜都市計画 選択科目 模範解答集 R3-R8', 'pe-construction-urban-planning-magazine'],
  ['技術士 建設部門｜土質基礎 選択科目 模範解答集 R3-R8', 'pe-construction-geotechnical-magazine'],
  ['技術士 建設部門｜鋼コン 選択科目 模範解答集 R3-R8', 'pe-construction-steel-concrete-magazine'],
  ['技術士 建設部門｜鉄道 選択科目 模範解答集 R3-R8', 'pe-construction-railway-magazine'],
  ['技術士 建設部門｜トンネル 選択科目 模範解答集 R3-R8', 'pe-construction-tunnel-magazine'],
  ['技術士 建設部門｜河川砂防 選択科目 模範解答集 R3-R8', 'pe-construction-river-coast-magazine'],
  ['技術士 建設部門｜施工計画 選択科目 模範解答集 R3-R8', 'pe-construction-construction-planning-magazine'],
  ['技術士 建設部門｜建設環境 選択科目 模範解答集 R3-R8', 'pe-construction-environment-magazine'],
  ['技術士 建設部門｜港湾空港 選択科目 模範解答集 R3-R8', 'pe-construction-port-airport-magazine'],
  ['技術士 建設部門｜電力土木 選択科目 模範解答集 R3-R8', 'pe-construction-power-civil-magazine'],
  ['技術士 建設部門｜必須科目I 模範解答集 R3-R8', 'pe-construction-required-magazine'],
  ['技術士 総監｜記述式 R8予想問題集 2026最終予想', 'r8-essay-forecast'],
  ['技術士 総監 記述式 完全パック｜21ペルソナ222記事', 'essay-complete-pack'],
]);

/**
 * note-magazines.ts の配列から、タイトル文字列に一致するマガジン id を解決する。
 * 完全一致（noteTitle・title・shortTitle）→ 部分一致（商品名が名前を含む）→ 逆向きの部分一致の順で試す。
 * 販売履歴の商品名は noteTitle で出るので、title・shortTitle だけを見ると取り直しのたびに unknown へ戻る
 * （2026-10-11: 「建設部門2次｜土質基礎まるごと合格パック」。shortTitle は「土質基礎 合格パック」で一致しない）。
 * 一致しなければ null（呼び出し側は article:unknown-* へフォールバックする）。
 *
 * @param {string} rawTitle note ダッシュボードに表示された商品名
 * @param {Array<{id: string, title: string, shortTitle?: string, noteTitle?: string}>} magazines note-magazines.ts の NOTE_MAGAZINES
 * @returns {string|null} マガジン id（canonicalize 済み）
 */
export function resolveMagazineId(rawTitle, magazines) {
  const title = String(rawTitle || '').trim();
  if (!title || !Array.isArray(magazines)) return null;

  for (const m of magazines) {
    if (namesOf(m).includes(title)) return canonicalizeProductId(m.id);
  }
  const renamedId = OLD_MAGAZINE_TITLES.get(title);
  if (renamedId && magazines.some((m) => m.id === renamedId)) return canonicalizeProductId(renamedId);
  for (const m of magazines) {
    if (namesOf(m).some((name) => title.includes(name))) return canonicalizeProductId(m.id);
  }
  // note 側は長いタイトルを末尾で省略表示することがあるため、逆方向（商品名がタイトルを含む）も試す
  for (const m of magazines) {
    if ([m.noteTitle, m.title].some((name) => name?.includes(title)) && title.length >= 8) return canonicalizeProductId(m.id);
  }
  return null;
}

/**
 * カタログ（note-magazines.ts）に無い単品記事の題名 → productId の手当表。id は sales-product-map.json の命名規則
 * （`config/sales-product-map.json`・`npm run check-sales-mapping` が sales.json の id をその表と照合する）。
 * 題名は note 側で変わる（2026-06 に「（予想問題＋フル模範解答）」が付き、既存ログの題名と一致せず 6 件が unknown に戻った）ので、
 * 題名の全文でなく見分けに足りる部分（all の語がすべて入る）で当てる。比較は NFKC（全角・丸数字の揺れを吸収）。
 * 新しい単品で初出の題名が unknown になったら、確定した id をここに 1 行足す。
 */
export const SINGLE_ARTICLE_TITLE_RULES = [
  { all: ['技術士 建設部門｜施工計画、施工設備及び積算 R08 選択科目II-2 模範解答'], productId: 'article:bk-construction-planning-r08-ii2' },
  { all: ['コンクリート主任技士 小論文 模範答案｜ゼネコン土木施工｜担い手不足と品質確保｜令和形式'], productId: 'article:cce-reiwa-civil-contractor-workforce' },
  { all: ['R8予想問題', '災害復旧 × 複合災害対応'], productId: 'article:r8-disaster-recovery-compound' },
  { all: ['道路 R8予想', '選択科目II-2-1 '], productId: 'article:bk-01-road-r8-yosou-ii2-1' },
  { all: ['道路 R8予想', '選択科目II-2 予想② '], productId: 'article:bk-01-road-r8-yosou-ii2-2' },
  { all: ['道路 R8予想', '選択科目II-2 予想③ '], productId: 'article:bk-01-road-r8-yosou-ii2-3' },
  { all: ['道路 R8予想', '選択科目III 予想① '], productId: 'article:bk-01-road-r8-yosou-iii-1' },
  { all: ['道路 R8予想', '選択科目III 予想③ '], productId: 'article:bk-01-road-r8-yosou-iii-3' },
  { all: ['総監記述式で差がつく「5管理統合」の書き方'], productId: 'article:tankan-kijutsu-kakikata' },
];

/** カタログに無い単品記事の題名から productId（`article:` 付き）を解決する。当たる規則が無ければ null。 */
export function resolveSingleArticleId(rawTitle) {
  const title = String(rawTitle || '').normalize('NFKC');
  if (!title) return null;
  const hit = SINGLE_ARTICLE_TITLE_RULES.find((rule) => rule.all.every((word) => title.includes(word.normalize('NFKC'))));
  return hit ? hit.productId : null;
}

const MEMBERSHIP_PLANS = [
  { match: '通年プラン｜過去問＆月例予想', productId: 'membership:civil-lab-annual' },
];

/** 「メンバーシップ・<プラン名>」を membership productId へ。プラン名が未登録なら null。 */
export function resolveMembershipId(rawTitle) {
  // 販売履歴の DOM では「メンバーシップ・」の接頭辞が別要素に分かれ、プラン名だけが取れることがある
  const plan = String(rawTitle || '').trim().replace(/^メンバーシップ[・･]/, '').trim();
  if (!plan) return null;
  const hit = MEMBERSHIP_PLANS.find((p) => plan === p.match || plan.includes(p.match));
  return hit ? hit.productId : null;
}

/** 既存ログで同じ表示名に確定済みの id が1つだけなら再利用する。 */
export function resolveKnownSaleEntry(rawTitle, sales = []) {
  const title = String(rawTitle || '').normalize('NFKC').trim();
  if (!title) return null;
  const matches = (sales || []).filter((sale) =>
    String(sale?.title || '').normalize('NFKC').trim() === title &&
    sale?.productId && !String(sale.productId).startsWith('article:unknown-'));
  const ids = [...new Set(matches.map((sale) => canonicalizeProductId(sale.productId)))];
  if (ids.length !== 1) return null;
  const hit = matches.find((sale) => canonicalizeProductId(sale.productId) === ids[0]);
  return { type: hit?.type || (ids[0].startsWith('article:') ? 'article' : 'magazine'), productId: ids[0], resolved: true };
}

/**
 * 1 件の販売履歴レコードから type/productId を解決する。
 * 手当表の単品は resolveSingleArticleId、マガジンは resolveMagazineId、それ以外は unknown へフォールバックする
 * （確信のない推定をしない）。
 *
 * @param {{title: string, date: string}} raw
 * @param {Array} magazines catalogMagazines（scripts/lib/sales-mapping.mjs）が返すカタログの配列
 * @param {number} unknownIndex 同日内の unknown 連番（0 始まり）
 * @param {Map<string, string>} [bankIndex] 想定工事バンクの題名（正規化）→ productId（scripts/lib/note-bank-articles.mjs の bankArticleIndex）
 * @param {Map<string, string>} [publishedIndex] 公開中の単品の題名（正規化）→ productId（scripts/lib/note-published-product-ids.mjs）。ほかで引けないときの最後に使う
 * @returns {{type: 'magazine'|'article', productId: string, resolved: boolean}}
 */
export function resolveSaleEntry(raw, magazines, unknownIndex = 0, bankIndex = null, publishedIndex = null) {
  // メンバーシップ会費（販売履歴では「メンバーシップ・<プラン名>」・価格は「1,480円 / 月」）。
  // productId は sales-tracking.md の `membership:<プラン>`。既知プランだけ解決し、未知は unknown へ。
  const membership = resolveMembershipId(raw?.title);
  if (membership) return { type: 'membership', productId: membership, resolved: true };
  // カタログに無い単品（手当表）。曖昧な部分一致のマガジン照合より先に、確認済みの規則で当てる
  const single = resolveSingleArticleId(raw?.title);
  if (single) return { type: 'article', productId: canonicalizeProductId(single), resolved: true };
  // 想定工事バンクの単品（初めて売れた記事も原稿の題名とディレクトリの規則で当てる・DN-0817）
  const plainTitle = String(raw?.title || '').replace(/^(?:記事購入|マガジン|メンバーシップ)[・･]/, '').normalize('NFKC').replace(/\s+/g, ' ').trim();
  const bank = bankIndex?.get(plainTitle);
  if (bank) return { type: 'article', productId: bank, resolved: true };
  const magazineId = resolveMagazineId(raw?.title, magazines);
  if (magazineId) {
    // カタログの単品記事（noteUrl が /n/・loadMagazines が single:true を付ける）は article:<id>
    const entry = magazines.find((m) => canonicalizeProductId(m.id) === magazineId || m.id === magazineId);
    if (entry?.single) return { type: 'article', productId: `article:${magazineId}`, resolved: true };
    return { type: 'magazine', productId: magazineId, resolved: true };
  }
  // 初めて売れた単品は公開の台帳から引く（引けないと note-sales がその月を 1 件も書かずに止まる）
  const published = publishedIndex?.get(plainTitle);
  if (published) return { type: 'article', productId: canonicalizeProductId(published), resolved: true };

  const dateCompact = String(raw?.date || '').replace(/-/g, '').slice(0, 8) || 'unknown';
  return {
    type: 'article',
    productId: `article:unknown-${dateCompact}-${unknownIndex}`,
    resolved: false,
  };
}

/**
 * 明細合計と note「売上管理」の月次表示額を突合する。一致しなければ書き込んではいけない
 * （sales-tracking.md「取得と検算」）。
 *
 * @param {Array<{price: number}>} entries
 * @param {number} dashboardTotal
 * @returns {{ok: boolean, computed: number, expected: number, diff: number}}
 */
export function reconcileTotal(entries, dashboardTotal) {
  const computed = (entries || []).reduce((sum, e) => sum + (Number(e?.price) || 0), 0);
  const expected = Number(dashboardTotal) || 0;
  return { ok: computed === expected, computed, expected, diff: computed - expected };
}

/**
 * 販売履歴の明細が 0 行のとき、止めるか正常（販売 0 件の月）として続けるかを、売上管理の表示総額で決める。
 * 総額が ¥0 なら販売の無い月（月初の取得）。総額が読めない・¥0 でないのに 0 行は DOM の崩れなので止める（DN-1355）。
 * @param {number} rowCount 抽出した明細の行数
 * @param {number|null} dashboardTotal 売上管理の表示総額（読めなければ null）
 * @returns {'rows'|'empty-month'|'abort'}
 */
export function emptyDetailVerdict(rowCount, dashboardTotal) {
  if (rowCount > 0) return 'rows';
  return dashboardTotal === 0 ? 'empty-month' : 'abort';
}

/**
 * productId が引けず unknown になった売上のうち、公開中の記事（note-published.json）の題名と一致するもの。
 * 公開中の記事の売上が unknown で台帳に入ると資格に分類できず書き戻しが止まる（3 回手で直した・DN-1262）ので、
 * 呼び出し側は書く前に止めて、手当表（SINGLE_ARTICLE_TITLE_RULES）へ 1 行足させる。
 * @param {Array<{title: string, date: string, productId: string}>} entries
 * @param {Array<{title?: string, path?: string, utmCampaign?: string, status?: string}>} publishedItems
 */
export function publishedUnresolved(entries, publishedItems) {
  const norm = (t) => String(t || '').normalize('NFKC').replace(/\s+/g, ' ').trim();
  const byTitle = new Map();
  for (const item of publishedItems || []) {
    if (item?.status && item.status !== 'published') continue;
    if (item?.title) byTitle.set(norm(item.title), item);
  }
  return (entries || [])
    .filter((e) => String(e.productId).startsWith('article:unknown-') && byTitle.has(norm(e.title)))
    .map((e) => ({ title: e.title, date: e.date, path: byTitle.get(norm(e.title)).path ?? null, utmCampaign: byTitle.get(norm(e.title)).utmCampaign ?? null }));
}
