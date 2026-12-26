import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  SINGLE_ARTICLE_TITLE_RULES,
  canonicalizeProductId,
  resolveMagazineId,
  resolveKnownSaleEntry,
  resolveSaleEntry,
  resolveSingleArticleId,
  reconcileTotal,
} from '../scripts/lib/sales-normalize.mjs';
import { catalogMagazines } from '../scripts/lib/sales-mapping.mjs';
import { classifySale, loadLineupConfig } from '../scripts/lib/product-lineup.mjs';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';
import { datasetPath } from '../scripts/lib/datasets.mjs';

test('既知の表記ゆれは同一 id に正規化される（DN-0018 の実例）', () => {
  assert.equal(canonicalizeProductId('bk-i-r08-yosou-4'), 'bk-i-r8-yosou-04-cn-gx');
  assert.equal(canonicalizeProductId('article:bk-i-r08-yosou-4'), 'article:bk-i-r8-yosou-04-cn-gx');
});

test('canonicalizeProductId は article: 接頭辞の有無を保つ', () => {
  assert.equal(canonicalizeProductId('essay-complete-pack'), 'essay-complete-pack');
  assert.equal(canonicalizeProductId('article:tankan-calc-6patterns'), 'article:tankan-calc-6patterns');
});

test('建設部門のカタログ id（pe-construction-*）は売上台帳の bk-* 系統へ寄せる（集計が二つの id に割れない・DN-0680）', () => {
  assert.equal(canonicalizeProductId('pe-construction-required-magazine'), 'bk-i-required-essay-magazine');
  assert.equal(canonicalizeProductId('pe-construction-road-magazine'), 'bk-road-secondary-magazine');
  assert.equal(canonicalizeProductId('pe-construction-geotechnical-pack'), 'bk-geotechnical-pack');
  assert.equal(canonicalizeProductId('pe-construction-construction-planning-pack'), 'bk-construction-planning-pack');
  assert.equal(canonicalizeProductId('article:pe-construction-oral-guide'), 'article:pe-construction-oral-guide', 'magazine・pack 以外は寄せない');
});

test('canonicalizeProductId は未知の id をそのまま返す', () => {
  assert.equal(canonicalizeProductId('brand-new-magazine-id'), 'brand-new-magazine-id');
});

test('canonicalizeProductId は空/未定義を素通しする', () => {
  assert.equal(canonicalizeProductId(''), '');
  assert.equal(canonicalizeProductId(undefined), undefined);
});

const MAGAZINES = [
  { id: 'essay-complete-pack', title: '総監記述式 完全パック', shortTitle: '完全パック' },
  { id: 'bk-i-required-essay-magazine', title: '技術士 建設部門 2次｜必須科目I 模範解答集', shortTitle: '必須科目I 模範解答集' },
];

test('resolveMagazineId はタイトル完全一致を最優先で解決する', () => {
  assert.equal(resolveMagazineId('総監記述式 完全パック', MAGAZINES), 'essay-complete-pack');
});

test('resolveMagazineId は shortTitle 一致でも解決する', () => {
  assert.equal(resolveMagazineId('完全パック', MAGAZINES), 'essay-complete-pack');
});

test('resolveMagazineId は部分一致（商品名がタイトルを含む）でも解決する', () => {
  assert.equal(
    resolveMagazineId('技術士 建設部門 2次｜必須科目I 模範解答集（購入）', MAGAZINES),
    'bk-i-required-essay-magazine'
  );
});

test('resolveMagazineId は noteTitle（販売履歴に出る note 上のマガジン名）でも解決する。title・shortTitle と一致しなくてよい', () => {
  // 2026-10-11 の実例: 販売履歴の商品名は noteTitle で出る。shortTitle は「土質基礎 合格パック」で一致しない
  const packs = [
    {
      id: 'pe-construction-geotechnical-pack',
      noteTitle: '建設部門2次｜土質基礎まるごと合格パック',
      title: '技術士 建設部門 2次｜土質基礎 まるごと合格パック（必須科目I＋土質及び基礎 選択科目）',
      shortTitle: '建設部門2次｜土質基礎 合格パック',
    },
    ...MAGAZINES,
  ];
  assert.equal(resolveMagazineId('建設部門2次｜土質基礎まるごと合格パック', packs), 'bk-geotechnical-pack', 'カタログ id は台帳の bk-* 系統へ寄せる');
  assert.equal(resolveMagazineId('建設部門2次｜土質基礎まるごと合格パック', MAGAZINES), null, 'noteTitle を渡さなければ解決できない（前提の確認）');
  // 完全一致は部分一致より先: noteTitle が別マガジンの shortTitle を含んでも、完全一致した側に解決する
  const nested = [
    { id: 'short', title: '長い説明的な題名 A', shortTitle: '土質基礎' },
    { id: 'exact', title: '長い説明的な題名 B', noteTitle: '建設部門2次｜土質基礎まるごと合格パック' },
  ];
  assert.equal(resolveMagazineId('建設部門2次｜土質基礎まるごと合格パック', nested), 'exact');
});

test('resolveSaleEntry は noteTitle 一致のマガジンを magazine 型で返す（取り直しで unknown に戻らない）', () => {
  const packs = [{ id: 'pe-construction-geotechnical-pack', noteTitle: '建設部門2次｜土質基礎まるごと合格パック', title: '技術士 建設部門 2次｜土質基礎 まるごと合格パック', shortTitle: '土質基礎 合格パック' }];
  assert.deepEqual(resolveSaleEntry({ title: '建設部門2次｜土質基礎まるごと合格パック', date: '2026-10-08' }, packs, 0), {
    type: 'magazine', productId: 'bk-geotechnical-pack', resolved: true,
  });
});

test('実データ: カタログの noteTitle はすべて自分の id に解決する（取り直しで別のマガジンや unknown にならない）', () => {
  const catalog = catalogMagazines(readFileSync(join(ROOT, 'src/lib/note-magazines.ts'), 'utf8'));
  const withNoteTitle = catalog.filter((m) => m.noteTitle);
  assert.ok(withNoteTitle.length >= 50, `noteTitle を持つ商品が ${withNoteTitle.length} 件しかない（カタログを読めていない）`);
  for (const m of withNoteTitle) {
    assert.equal(resolveMagazineId(m.noteTitle, catalog), canonicalizeProductId(m.id), `${m.id}: noteTitle「${m.noteTitle}」が自分の id に解決しない`);
  }
  // 10/8 の売上（土質基礎まるごと合格パック）は、2026-11-10 の改名後も取り直しと同じ経路で同じ id に確定する。
  // 販売履歴の再取得で旧名の行が消えても、旧名・新名とも同じ商品に解決する。
  const ledger = JSON.parse(readFileSync(datasetPath('note.sales'), 'utf8'));
  const sales = ledger.sales ?? ledger;
  const resolve = (title, date) => resolveKnownSaleEntry(title, sales) ?? resolveSaleEntry({ title, date }, catalog, 0);
  assert.equal(resolveMagazineId('建設部門2次｜土質基礎まるごと合格パック', catalog), 'bk-geotechnical-pack');
  assert.equal(resolveMagazineId('建設部門2次｜土質基礎まるごと合格パック', []), null);
  assert.deepEqual(resolve('建設部門2次｜土質基礎まるごと合格パック', '2026-10-08'), {
    type: 'magazine', productId: 'bk-geotechnical-pack', resolved: true,
  });
  assert.deepEqual(resolve('技術士 建設部門｜土質基礎まるごと合格パック', '2026-11-10'), {
    type: 'magazine', productId: 'bk-geotechnical-pack', resolved: true,
  });
});

test('カタログに無い単品記事は題名の手当表で解決する。note 側で題名が変わっても（接尾辞の追加など）同じ id になる', () => {
  // 総監 R8 予想の単品。旧ログの題名「R8予想問題 災害復旧 × 複合災害対応」と現行「令和8年度 総監記述式 R8予想問題｜…」
  assert.equal(resolveSingleArticleId('R8予想問題 災害復旧 × 複合災害対応'), 'article:r8-disaster-recovery-compound');
  assert.equal(resolveSingleArticleId('令和8年度 総監記述式 R8予想問題｜災害復旧 × 複合災害対応'), 'article:r8-disaster-recovery-compound');
  // 道路の R8 予想（II-2-1・II-2 予想②③・III 予想①③）。旧題名と「（予想問題＋フル模範解答）」付きの現行題名
  const road = (subject) => `技術士 建設部門｜道路 R8予想 選択科目${subject}`;
  const cases = [
    [road('II-2-1 新モビリティ対応道路空間再配分計画'), 'article:bk-01-road-r8-yosou-ii2-1'],
    [road('II-2-1 新モビリティ対応の道路空間再配分計画（予想問題＋フル模範解答）'), 'article:bk-01-road-r8-yosou-ii2-1'],
    [road('II-2 予想② インフラDX道路維持管理計画'), 'article:bk-01-road-r8-yosou-ii2-2'],
    [road('II-2 予想② インフラDXを活用した道路維持管理計画（予想問題＋フル模範解答）'), 'article:bk-01-road-r8-yosou-ii2-2'],
    [road('II-2 予想③ 道路啓開・災害復旧の施工計画（予想問題＋フル模範解答）'), 'article:bk-01-road-r8-yosou-ii2-3'],
    [road('III 予想① 道路の脱炭素化（予想問題＋フル模範解答）'), 'article:bk-01-road-r8-yosou-iii-1'],
    [road('III 予想③ 道路ネットワークの事前防災・強靱化（予想問題＋フル模範解答）'), 'article:bk-01-road-r8-yosou-iii-3'],
  ];
  for (const [title, id] of cases) assert.equal(resolveSingleArticleId(title), id, title);
});

test('手当表は別の商品に当てない: 似た題名（II-1・別科目・ペルソナ別論文）と空は null、規則同士は重ならない', () => {
  assert.equal(resolveSingleArticleId('技術士 建設部門｜道路 R8予想 選択科目II-1 模範解答（全4予想設問）'), null);
  assert.equal(resolveSingleArticleId('技術士 建設部門｜鋼構造及びコンクリート R8予想 選択科目II-2 模範解答'), null);
  assert.equal(resolveSingleArticleId('技術士 建設部門｜施工計画、施工設備及び積算 R08 選択科目II-1 模範解答'), null);
  assert.equal(resolveSingleArticleId('コンクリート主任技士 小論文 模範答案｜ゼネコン建築施工｜担い手不足と品質確保｜令和形式'), null);
  assert.equal(resolveSingleArticleId('令和8年度 総監記述式 模範論文｜自治体 道路担当版（災害復旧・複合災害対応／R8予想④）'), null);
  assert.equal(resolveSingleArticleId(''), null);
  assert.equal(resolveSingleArticleId(undefined), null);
  // 各規則の見本題名が、その規則の id にだけ当たる（規則の語が他の規則の題名にも入って取り違えない）
  const samples = {
    'article:tankan-kijutsu-kakikata': '総監記述式で差がつく「5管理統合」の書き方｜令和7年度「少子高齢化」を題材に合格答案の構造を解剖',
    'article:bk-construction-planning-r08-ii2': '技術士 建設部門｜施工計画、施工設備及び積算 R08 選択科目II-2 模範解答（II-2-1・II-2-2）',
    'article:cce-reiwa-civil-contractor-workforce': 'コンクリート主任技士 小論文 模範答案｜ゼネコン土木施工｜担い手不足と品質確保｜令和形式',
    'article:r8-disaster-recovery-compound': '令和8年度 総監記述式 R8予想問題｜災害復旧 × 複合災害対応',
    'article:bk-01-road-r8-yosou-ii2-1': '技術士 建設部門｜道路 R8予想 選択科目II-2-1 新モビリティ対応',
    'article:bk-01-road-r8-yosou-ii2-2': '技術士 建設部門｜道路 R8予想 選択科目II-2 予想② インフラDX',
    'article:bk-01-road-r8-yosou-ii2-3': '技術士 建設部門｜道路 R8予想 選択科目II-2 予想③ 道路啓開',
    'article:bk-01-road-r8-yosou-iii-1': '技術士 建設部門｜道路 R8予想 選択科目III 予想① 道路の脱炭素化',
    'article:bk-01-road-r8-yosou-iii-3': '技術士 建設部門｜道路 R8予想 選択科目III 予想③ 道路ネットワーク',
  };
  assert.deepEqual(Object.keys(samples).sort(), SINGLE_ARTICLE_TITLE_RULES.map((r) => r.productId).sort(), '見本題名の無い規則がある（規則を足したら見本も足す）');
  for (const [id, title] of Object.entries(samples)) {
    assert.equal(resolveSingleArticleId(title), id);
    const hits = SINGLE_ARTICLE_TITLE_RULES.filter((r) => r.all.every((w) => title.normalize('NFKC').includes(w.normalize('NFKC'))));
    assert.deepEqual(hits.map((r) => r.productId), [id], title);
  }
});

test('resolveSaleEntry は手当表の単品を article 型で確定する（unknown に保留しない）', () => {
  const r = resolveSaleEntry({ title: '令和8年度 総監記述式 R8予想問題｜災害復旧 × 複合災害対応', date: '2026-05-30' }, MAGAZINES, 0);
  assert.deepEqual(r, { type: 'article', productId: 'article:r8-disaster-recovery-compound', resolved: true });
});

test('手当表の id はすべて商品ラインナップ（product-lineup.json）で資格のマスに分類される', () => {
  const config = loadLineupConfig(ROOT);
  for (const rule of SINGLE_ARTICLE_TITLE_RULES) {
    assert.ok(classifySale(config, rule.productId), `${rule.productId} が資格に分類できない（product-lineup.json の salesRules か rules.note に足す）`);
  }
  // 確定した商品の分類先（売上の資格別集計が読む）
  assert.deepEqual(classifySale(config, 'article:r8-disaster-recovery-compound'), ['pe-comprehensive-management:written']);
  assert.deepEqual(classifySale(config, 'article:bk-01-road-r8-yosou-ii2-3'), ['pe-construction:written']);
  assert.deepEqual(classifySale(config, 'pe-construction-geotechnical-pack'), ['pe-construction:written']);
});

test('resolveMagazineId は改題前の題名（販売履歴に残る）でも、改題後のカタログの id に解決する', () => {
  const renamed = [
    { id: 'pe-construction-road-magazine', title: '道路 模範解答集', noteTitle: '技術士 建設部門｜道路 模範解答集 R3-R8＋R9予想' },
    { id: 'r8-essay-forecast', title: '総監記述式 R9予想問題集', noteTitle: '技術士 総監｜記述式 R9予想問題集（R8予想も収録）' },
    { id: 'essay-complete-pack', title: '技術士 総監 記述式 完全パック｜21ペルソナ228記事' },
  ];
  assert.equal(resolveMagazineId('技術士 建設部門｜道路 選択科目 模範解答集 R3-R8', renamed), 'bk-road-secondary-magazine');
  assert.equal(resolveMagazineId('技術士 総監｜記述式 R8予想問題集 2026最終予想', renamed), 'r8-essay-forecast');
  assert.equal(resolveMagazineId('技術士 総監 記述式 完全パック｜21ペルソナ222記事', renamed), 'essay-complete-pack');
});

test('resolveMagazineId は一致しなければ null（誤推定より保留を優先）', () => {
  assert.equal(resolveMagazineId('まったく無関係の商品名', MAGAZINES), null);
});

test('resolveSaleEntry はマガジン一致を magazine 型で返す', () => {
  const r = resolveSaleEntry({ title: '完全パック', date: '2026-06-17' }, MAGAZINES, 0);
  assert.deepEqual(r, { type: 'magazine', productId: 'essay-complete-pack', resolved: true });
});

test('resolveSaleEntry は未一致を article:unknown-* へ保留する（人手確認用）', () => {
  const r = resolveSaleEntry({ title: '技術士 建設部門｜道路 R8予想 選択科目II-1', date: '2026-06-17' }, MAGAZINES, 2);
  assert.equal(r.resolved, false);
  assert.equal(r.productId, 'article:unknown-20260617-2');
});

test('既存ログで同じ表示名に確定済みの単一 id があれば再利用する', () => {
  const sales = [
    { title: '1級土木 完成答案', productId: 'article:civil-1-keiken-pack-24', type: 'article' },
    { title: '別商品', productId: 'article:other', type: 'article' },
  ];
  assert.deepEqual(resolveKnownSaleEntry('1級土木 完成答案', sales), {
    type: 'article', productId: 'article:civil-1-keiken-pack-24', resolved: true,
  });
});

test('同名に複数 id がある場合と unknown だけの場合は再利用しない', () => {
  assert.equal(resolveKnownSaleEntry('同名', [
    { title: '同名', productId: 'article:a', type: 'article' },
    { title: '同名', productId: 'article:b', type: 'article' },
  ]), null);
  assert.equal(resolveKnownSaleEntry('未解決', [
    { title: '未解決', productId: 'article:unknown-20260801-0', type: 'article' },
  ]), null);
});

test('reconcileTotal は明細合計と月次表示額が一致すれば ok', () => {
  const r = reconcileTotal([{ price: 500 }, { price: 780 }], 1280);
  assert.equal(r.ok, true);
  assert.equal(r.computed, 1280);
});

test('reconcileTotal は不一致を検出する（不一致なら書き込まない判定に使う）', () => {
  const r = reconcileTotal([{ price: 500 }], 1280);
  assert.equal(r.ok, false);
  assert.equal(r.diff, -780);
});

// 想定工事バンクの単品は、初めて売れた記事も原稿の題名とディレクトリの規則で当てる（2026-10-22 の書き戻し全体の失敗・DN-0817）
test('resolveSaleEntry: 想定工事バンクの初売れを unknown にしない・索引に無ければ従来どおり unknown', async () => {
  const { bankArticleIndex, bankProductId } = await import('../scripts/lib/note-bank-articles.mjs');
  assert.equal(bankProductId('工事08-補強土壁テールアルメ', 'article:civil-2-koji-bank-'), 'article:civil-2-koji-bank-08');
  assert.equal(bankProductId('00-想定工事索引', 'article:civil-2-koji-bank-'), null);
  const index = bankArticleIndex();
  const hit = resolveSaleEntry({ title: '記事購入・2級土木 施工経験記述｜小口径推進工法 5管理フルカバー完成答案', date: '2026-10-21' }, [], 0, index);
  assert.deepEqual(hit, { type: 'article', productId: 'article:civil-2-koji-bank-65', resolved: true });
  const miss = resolveSaleEntry({ title: '索引に無い記事', date: '2026-10-21' }, [], 0, index);
  assert.equal(miss.productId, 'article:unknown-20261021-0');
});

test('実データ: 総監の立場別論文の単品は、題名がマガジンの名前を含んでも単品の id になる', async () => {
  const { bankArticleIndex, normalizeTitle, personaEssayProductId } = await import('../scripts/lib/note-bank-articles.mjs');
  assert.equal(personaEssayProductId('essay-core-pack', 'content/note/技術士総監/magazines/総監模範論文-ゼネコン/R07/article.md'), null);
  const catalog = catalogMagazines(readFileSync(join(ROOT, 'src/lib/note-magazines.ts'), 'utf8'));
  const index = bankArticleIndex();
  const essays = [...index].filter(([, id]) => id.startsWith('article:essay-'));
  assert.ok(essays.length >= 180, `立場別論文が ${essays.length} 本しか索引に無い`);
  for (const [title, id] of essays) {
    assert.deepEqual(resolveSaleEntry({ title: `記事購入・${title}`, date: '2026-12-25' }, catalog, 0, index), { type: 'article', productId: id, resolved: true });
  }
  // 売上台帳に記録済みの単品と同じ id になる（命名が割れない）
  const { sales } = JSON.parse(readFileSync(datasetPath('note.sales'), 'utf8'));
  const sold = sales.filter((s) => index.get(normalizeTitle(s.title))?.startsWith('article:essay-'));
  assert.ok(sold.length > 0, '台帳と照合できた単品が 0 件');
  for (const s of sold) assert.equal(index.get(normalizeTitle(s.title)), s.productId, s.title);
});

test('同名異商品・価格変更・改題のあとも、記録済みの売上と同じ商品に当てる', () => {
  const sales = [
    { title: '合格パック', productId: 'pack-a', type: 'magazine', price: 4980 },
    { title: '合格パック', productId: 'pack-a', type: 'magazine', price: 9800 },
    { title: '論文集', productId: 'article:essay-x', type: 'article', price: 980 },
    { title: '論文集', productId: 'essay-x-magazine', type: 'magazine', price: 2480 },
  ];
  assert.equal(resolveKnownSaleEntry('合格パック', sales).productId, 'pack-a', '価格が変わっても題名が同じなら同じ商品');
  assert.equal(resolveKnownSaleEntry('論文集', sales), null, '同じ題名の単品とマガジンは推測しない');
  assert.equal(resolveSaleEntry({ title: '論文集', date: '2026-12-25' }, [], 0).resolved, false, '決められない行は未帰属として残す');
});

test('実データ: 売上台帳の全行を引き直しても、商品・件数・金額が変わらない', async () => {
  const { bankArticleIndex } = await import('../scripts/lib/note-bank-articles.mjs');
  const catalog = catalogMagazines(readFileSync(join(ROOT, 'src/lib/note-magazines.ts'), 'utf8'));
  const index = bankArticleIndex();
  const { sales } = JSON.parse(readFileSync(datasetPath('note.sales'), 'utf8'));
  assert.ok(sales.length >= 400, `台帳が ${sales.length} 行しか無い`);
  const total = (rows) => {
    const by = new Map();
    for (const r of rows) {
      const id = canonicalizeProductId(r.productId);
      const v = by.get(id) ?? { count: 0, yen: 0 };
      by.set(id, { count: v.count + 1, yen: v.yen + r.price });
    }
    return Object.fromEntries([...by].sort());
  };
  const again = sales.map((s) => ({ ...s, productId: (resolveKnownSaleEntry(s.title, sales) ?? resolveSaleEntry(s, catalog, 0, index)).productId }));
  assert.deepEqual(total(again), total(sales));
  // 記録が無い題名として引いたとき、別の商品に化けない（未帰属になるのは許す）
  for (const s of sales) {
    const first = resolveSaleEntry(s, catalog, 0, index);
    if (first.resolved) assert.equal(first.productId, canonicalizeProductId(s.productId), s.title);
  }
});

test('emptyDetailVerdict: 販売の無い月（明細 0 行・総額 ¥0）は正常、総額が読めない・¥0 でないのに 0 行は止める（DN-1355）', async () => {
  const { emptyDetailVerdict } = await import('../scripts/lib/sales-normalize.mjs');
  assert.equal(emptyDetailVerdict(0, 0), 'empty-month');
  assert.equal(emptyDetailVerdict(0, 12340), 'abort');
  assert.equal(emptyDetailVerdict(0, null), 'abort');
  assert.equal(emptyDetailVerdict(3, 0), 'rows');
  assert.equal(reconcileTotal([], 0).ok, true, '0 件の月は検算も通る');
});

test('publishedUnresolved: 公開中の記事の題名で unknown になった売上だけを拾う（DN-1262）', async () => {
  const { publishedUnresolved } = await import('../scripts/lib/sales-normalize.mjs');
  const published = [
    { title: 'コンクリート主任技士 小論文 模範答案｜ゼネコン土木施工｜生産性向上・DX｜令和形式', path: 'content/note/x/article.md', utmCampaign: 'cce-reiwa-civil-contractor-productivity', status: 'published' },
    { title: '下書き記事', path: 'content/note/y/article.md', status: 'draft' },
  ];
  const entries = [
    { date: '2026-11-15', title: 'コンクリート主任技士 小論文 模範答案｜ゼネコン土木施工｜生産性向上・DX｜令和形式', productId: 'article:unknown-20261115-0' },
    { date: '2026-11-15', title: '公開記事ではない昔の商品', productId: 'article:unknown-20261115-1' },
    { date: '2026-11-15', title: '下書き記事', productId: 'article:unknown-20261115-2' },
    { date: '2026-11-16', title: 'コンクリート主任技士 小論文 模範答案｜ゼネコン土木施工｜生産性向上・DX｜令和形式', productId: 'article:cce-reiwa-civil-contractor-productivity' },
  ];
  const hit = publishedUnresolved(entries, published);
  assert.equal(hit.length, 1);
  assert.equal(hit[0].path, 'content/note/x/article.md');
  assert.equal(hit[0].utmCampaign, 'cce-reiwa-civil-contractor-productivity');
});
