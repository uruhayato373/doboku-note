#!/usr/bin/env node
/**
 * product.mjs — 商品の正本（config/products.json）を扱う CLI（DN-0492）。正本は直接手で書かず、これで読み書きする。
 * ---------------------------------------------------------------------------
 * 使い方:
 *   npm run product -- list [--qualification <id>] [--tier pack|magazine|single]   # 一覧（id・層・系列・価格・収録数）
 *   npm run product -- show <id>                                                   # 1 商品の正本を表示
 *   npm run product -- plan-done kindle-<書籍id> <action> [YYYY-MM-DD]                # Kindle の予定（原稿の差し替え・セレクト加入など）を済みにする（check-kindle-plans の遅れから外れる）
 *   npm run product -- set <id> <path> <json値>                                     # 例: set civil-2-x catalog.price '"¥2,480（8工事セット）"'（Kindle は kindle-<書籍id>）
 *   npm run product -- add <JSONファイル>                                            # 新しい商品を足す（1 件のオブジェクトか配列）。既にある id は止まる（書き換えは set）
 *                                                                                  #   Kindle の新しい巻は catalog.status "draft" と catalog.plans（action・date）を持たせて足す
 *   npm run product -- remove <id> [...]                                          # KDP に出していない Kindle の行（draft・ready）を消す。置き換え関係で指されている行は消せない
 *   npm run product -- add-member <id> <article.md> [...]  / remove-member <id> <article.md> [...]
 *   npm run product -- fmt                                                          # 正本ファイルを正規化して書き直す
 *   npm run product -- gen [--check]                                                # 生成物を書く: note-magazines.ts の生成ブロック・ココナラの coconala-services.ts・
 *                                                                                  #   記事の frontmatter の price（新しい記事の price は正本へ取り込む）・掲載文の機械用の欄（--check は差分で exit 1）
 *                                                                                  #   Kindle の生成物は無い（一覧は正本の catalog をそのまま読む。catalog.json は 2026-11-20 に廃止）
 *   npm run product -- plan [--qualification <id>] [--json]                       # 正本とコミット済みの note 収録記録の差を、note への反映計画（作成・改称・価格・収録の追加と外し・退役）で出す
 *                                                                                  #   読むだけ（note には触らない）。実行は計画の各行に書いたコマンド（承認つきの従来スクリプト）
 *   npm run product -- price <content/note/…/article.md> <円>                      # note の記事の単品価格を変える（正本と frontmatter を同時に書く）
 *   npm run product -- import-note --qualification <id> [--ids a,b] [--commit]      # 現行の note-magazines.ts と note の収録から正本を作る（移行用・既定 dry-run）
 *                                                                                  # 複数の資格にまたがる商品は --ids で選び、--qualification に group id か主な資格を書く
 * exit: 0 成功 / 1 検査・差分・書き込み失敗 / 2 引数不正
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { tsImport } from 'tsx/esm/api';
import {
  ROOT, NOTE_MAGAZINES_TS, SNAPSHOT, PRODUCTS_REL, productGroups, blockGroupsIn, Product, loadProducts, saveProduct, saveProducts, addProducts, removeProducts, formatProducts, canonicalJson,
  renderBlock, replaceBlock, BLOCK_BEGIN, BLOCK_END, noteKeyOf, singleKeyOf, writeCoconalaBlock, COCONALA_TS, syncArticlePrices, syncMagazineTexts, setArticlePrices,
} from '../lib/product-registry.mjs';
import { loadLineupConfig, classifyProduct } from '../lib/product-lineup.mjs';
import { syncIntroStandard, syncCovers, syncListings } from '../lib/product-note-derive.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { planNote } from '../lib/product-plan.mjs';
import { listFiles } from '../lib/fs-walk.mjs';
import { todayJst } from '../lib/jst-date.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0];
const arg = (k) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : undefined;
};
const die = (msg, code = 2) => {
  console.error(`[product] ${msg}`);
  process.exit(code);
};

function byIdOrDie(id) {
  const { products, errors } = loadProducts();
  if (errors.length) die(`正本に問題がある（npm run check-products）:\n  ${errors.join('\n  ')}`, 1);
  const p = products.find((x) => x.id === id);
  if (!p) die(`商品が無い: ${id}`, 1);
  return p;
}

/** 一覧の価格の表示（note は catalog.price の文字列・Kindle は priceJpy・ココナラは priceYen） */
function priceLabel(p) {
  if (p.catalog.price != null) return String(p.catalog.price);
  const yen = p.catalog.priceJpy ?? p.catalog.priceYen;
  return yen != null ? `¥${yen}` : '';
}

function setPath(obj, path, value) {
  const keys = path.split('.');
  let cur = obj;
  for (const k of keys.slice(0, -1)) {
    if (typeof cur[k] !== 'object' || cur[k] === null) die(`パスが無い: ${path}`);
    cur = cur[k];
  }
  cur[keys.at(-1)] = value;
}

/** note-magazines.ts の全エントリ（tsx でそのまま読む）とエントリ直前のコメント行 */
async function readCatalog() {
  const mod = await tsImport(NOTE_MAGAZINES_TS, import.meta.url);
  const all = mod.NOTE_MAGAZINES;
  const ts = readFileSync(NOTE_MAGAZINES_TS, 'utf8');
  const lines = ts.split('\n');
  const memo = new Map();
  lines.forEach((l, i) => {
    const m = l.match(/^ {2}'([a-z0-9-]+)': \{$/);
    if (!m) return;
    const out = [];
    // 直前のコメント（`//` の後に空白が無い行も続きとして拾う）
    for (let j = i - 1; j >= 0 && /^ {2}\/\//.test(lines[j]) && !/<\/?generated:products /.test(lines[j]); j--) out.unshift(lines[j].replace(/^ {2}\/\/ ?/, ''));
    for (let j = i + 1; j < lines.length && lines[j] !== '  },'; j++) if (/^ {4,}\/\/ /.test(lines[j])) out.push(lines[j].replace(/^ +\/\/ /, ''));
    memo.set(m[1], out);
  });
  return { all, memo };
}

/** content/note の記事: noteId → リポジトリ相対パス */
function articleIndex() {
  const idx = new Map();
  for (const p of listFiles(join(ROOT, 'content', 'note'), { followLinks: true, match: (_p, name) => /^article(-[^/\\]+)?\.md$/.test(name) })) {
    const raw = readFileSync(p, 'utf8');
    const id = raw.match(/^noteId:\s*"?(n[0-9a-f]+)"?\s*$/m)?.[1] ?? raw.match(/^noteUrl:\s*"?https:\/\/note\.com\/[^/]+\/n\/(n[0-9a-f]+)/m)?.[1];
    if (id && !idx.has(id)) idx.set(id, relative(ROOT, p).split('\\').join('/'));
  }
  return idx;
}

const SERIES_RULES = [
  [/gakka|anki/, 'gakka'],
  [/takuitsu|reading-guide/, 'first'],
  [/marugoto|chokuzen|r8-bunseki/, 'cross'],
  [/keiken|essay|koji-bank|small-infra|mock3/, 'keiken'],
];

async function importNote() {
  const q = arg('--qualification');
  if (!q) die('--qualification が要る');
  const commit = argv.includes('--commit');
  const config = loadLineupConfig();
  const { all, memo } = await readCatalog();
  const snap = JSON.parse(readFileSync(SNAPSHOT, 'utf8'));
  const live = new Map(snap.magazines.map((m) => [m.key, (m.notes ?? []).map((n) => n.key)]));
  const articles = articleIndex();

  // 複数の資格にまたがる商品（会員プランなど）は資格のグループに入れない（段階1の対象外）
  const qualsOf = (id) => new Set((classifyProduct(config.rules?.note, id) ?? []).map((c) => c.split(':')[0]));
  const ids = arg('--ids')?.split(',').filter(Boolean);
  const picked = ids
    ? Object.values(all).filter((m) => ids.includes(m.id))
    : Object.values(all).filter((m) => { const qs = qualsOf(m.id); return qs.size === 1 && qs.has(q); });
  if (ids && picked.length !== ids.length) die(`--ids に台帳に無い id がある（${ids.filter((id) => !all[id]).join(', ')}）`, 1);
  if (!picked.length) die(`対象 0 件（${q}）。product-lineup.json の rules.note を確かめる`, 1);
  // 収録（live）から、マガジン同士の包含で層と includes を決める
  const sets = new Map(picked.map((m) => [m.id, new Set(live.get(noteKeyOf(m.noteUrl)) ?? [])]));
  const contains = (a, b) => b.size > 0 && a.size > b.size && [...b].every((k) => a.has(k));
  const out = [];
  for (const m of picked) {
    const cells = classifyProduct(config.rules.note, m.id) ?? [];
    const cell = cells.find((c) => c.startsWith(`${q}:`)) ?? (ids ? cells[0] : undefined);
    if (!cell) die(`${m.id}: product-lineup.json の rules.note で ${q} のマスに当たらない`, 1);
    const single = singleKeyOf(m.noteUrl);
    const mine = sets.get(m.id);
    const inner = picked.filter((o) => o.id !== m.id && contains(mine, sets.get(o.id)));
    const direct = inner.filter((o) => !inner.some((mid) => mid.id !== o.id && contains(sets.get(mid.id), sets.get(o.id))));
    // 単品 SKU（/n/）が丸ごと含まれる場合も includes にする
    const singleSkus = picked.filter((o) => o.id !== m.id && singleKeyOf(o.noteUrl) && mine.has(singleKeyOf(o.noteUrl)));
    const covered = new Set([...direct.flatMap((o) => [...sets.get(o.id)]), ...singleSkus.map((o) => singleKeyOf(o.noteUrl))]);
    const members = [...mine].filter((k) => !covered.has(k)).map((k) => articles.get(k) ?? `note:${k}`);
    const tier = m.retiredAt ? 'magazine' : single ? 'single' : !m.priceStr && /会員/.test(m.price ?? '') ? 'membership' : inner.length ? 'pack' : 'magazine';
    const p = {
      id: m.id,
      channel: 'note',
      qualification: q,
      stage: cell.split(':')[1],
      series: SERIES_RULES.find(([re]) => re.test(m.id))?.[1] ?? 'other',
      tier: /会員/.test(String(m.price ?? '')) ? 'membership' : tier,
      persona: null,
      catalog: m,
      members: members.sort(),
      includes: [...direct.map((o) => o.id), ...singleSkus.map((o) => o.id)].sort(),
      memo: memo.get(m.id) ?? [],
    };
    const parsed = Product.safeParse(p);
    if (!parsed.success) die(`${m.id}: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join(' / ')}`, 1);
    out.push(parsed.data);
  }
  const unknown = out.flatMap((p) => p.members.filter((x) => x.startsWith('note:')).map((x) => `${p.id}: ${x}`));
  for (const p of out) console.log(`${p.tier.padEnd(10)} ${p.series.padEnd(7)} ${p.id}  members=${p.members.length} includes=${p.includes.length}`);
  if (unknown.length) console.log(`[product] 原稿の noteId と結び付かない収録 ${unknown.length} 件（note:<noteId> で正本に入れる）:\n  ${unknown.join('\n  ')}`);
  if (!commit) return console.log(`[product] dry-run: ${out.length} 件（--commit で ${PRODUCTS_REL} へ書く）`);
  saveProducts(out);
  console.log(`[product] ${out.length} 件を書いた。次に gen でブロックを作る（初回は --init-block）`);
}

/** 初回: note-magazines.ts の全文 ts から対象エントリ（とその直前のコメント）を抜き、最初の位置に生成ブロックの枠を置く（複数の資格を続けて作るので、ディスクでなく渡された全文を書き換える） */
function initBlock(ts, group, ids) {
  if (ts.includes(BLOCK_BEGIN(group))) return ts;
  const lines = ts.split('\n');
  const drop = new Set();
  let first = -1;
  lines.forEach((l, i) => {
    const m = l.match(/^ {2}'([a-z0-9-]+)': \{$/);
    if (!m || !ids.has(m[1])) return;
    let s = i;
    while (s > 0 && /^ {2}\/\//.test(lines[s - 1]) && !/<\/?generated:products /.test(lines[s - 1])) s--;
    let e = i;
    while (e < lines.length && lines[e] !== '  },') e++;
    for (let k = s; k <= e; k++) drop.add(k);
    if (first < 0 || s < first) first = s;
  });
  if (first < 0) die(`note-magazines.ts に対象エントリが無い（${group}）`, 1);
  const out = [];
  lines.forEach((l, i) => {
    if (i === first) out.push(BLOCK_BEGIN(group), BLOCK_END(group));
    if (!drop.has(i)) out.push(l);
  });
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

function gen() {
  const check = argv.includes('--check');
  const { products, errors } = loadProducts();
  if (errors.length) die(`正本に問題がある:\n  ${errors.join('\n  ')}`, 1);
  // Windows の作業ツリーは CRLF なので、改行を揃えて比べ、元の改行で書き戻す（LF の生成ブロックを混ぜない）
  const rawTs = readFileSync(NOTE_MAGAZINES_TS, 'utf8');
  const crlf = rawTs.includes('\r\n');
  let ts = rawTs.replace(/\r\n/g, '\n');
  const groups = productGroups(products);
  const stale = blockGroupsIn(ts).filter((g) => !groups.some(([q]) => q === g));
  if (stale.length) die(`正本に商品が無い資格の生成ブロックが残っている（${stale.join(', ')}）。ブロックを消す`, 1);
  for (const [group, mine] of groups) {
    if (!ts.includes(BLOCK_BEGIN(group))) {
      if (check) die(`生成ブロックが無い（${group}）。npm run product -- gen を実行する`, 1);
      ts = initBlock(ts, group, new Set(mine.map((p) => p.id)));
    }
    const next = replaceBlock(ts, group, renderBlock(group, mine));
    if (next === null) die(`生成ブロックの枠が壊れている（${group}）`, 1);
    if (check && next !== ts) die(`note-magazines.ts の生成ブロックが正本と違う（${group}）。npm run product -- gen を実行する`, 1);
    ts = next;
    console.log(`[product] ${group}: ${mine.length} 件`);
  }
  if (!check && ts !== rawTs.replace(/\r\n/g, '\n')) writeFileSync(NOTE_MAGAZINES_TS, crlf ? ts.replace(/\n/g, '\r\n') : ts);
  const kindle = products.filter((p) => p.channel === 'kindle').length;
  console.log(`[product] kindle: ${kindle} 冊`);
  const coconalaChanged = writeCoconalaBlock({ check });
  if (check && coconalaChanged) die(`${relative(ROOT, COCONALA_TS)} の生成ブロックが正本と違う。npm run product -- gen を実行する`, 1);
  const coconala = products.filter((p) => p.channel === 'coconala').length;
  console.log(`[product] coconala: ${coconala} 件${coconalaChanged ? '（coconala-services.ts を書いた）' : ''}`);
  // note の記事ごとの単品価格（frontmatter の price は正本の写し。新しい記事の price は正本へ取り込む）
  const a = syncArticlePrices({ check });
  if (check && (a.mismatch.length || a.unregistered.length || a.missingFile.length)) {
    die(`記事の価格が正本とずれている（ずれ ${a.mismatch.length}・未登録 ${a.unregistered.length}・記事無し ${a.missingFile.length}）。npm run product -- gen を実行する`, 1);
  }
  console.log(`[product] 記事の単品価格: ${a.registered + a.unregistered.length} 本${a.unregistered.length ? `（新しく取り込んだ ${a.unregistered.length} 本）` : ''}${a.rewritten ? `（frontmatter を直した ${a.rewritten} 本）` : ''}${a.missingFile.length ? `（記事の無い ${a.missingFile.length} 件を外した）` : ''}`);
  // ペルソナ別パック: 冒頭導線（note-intro-standard.json）・カバー設定（note-covers.json）・掲載文（note掲載文.txt）（DN-0493）
  const intro = syncIntroStandard({ check });
  if (intro.errors.length) die(`冒頭導線を作れない:\n  ${intro.errors.join('\n  ')}`, 1);
  if (check && intro.changed) die(`${datasetPath('config.note-intro-standard')} が正本と違う（ペルソナ別パックの magazines・rules）。npm run product -- gen を実行する`, 1);
  console.log(`[product] 冒頭導線: ペルソナ別パック ${intro.magazines} 本・収録記事の規則 ${intro.rules} 件${intro.changed ? '（note-intro-standard.json を書いた）' : ''}`);
  const covers = syncCovers({ check });
  if (check && covers.changed) die(`${datasetPath('config.note-covers')} の additionalMagazines が正本と違う。npm run product -- gen を実行する`, 1);
  console.log(`[product] カバー設定: ${covers.entries} 本${covers.changed ? '（note-covers.json を書いた）' : ''}`);
  const listings = syncListings({ check });
  if (listings.errors.length) die(`掲載文を作れない:\n  ${listings.errors.join('\n  ')}`, 1);
  if (check && listings.mismatch.length) die(`note掲載文.txt が正本と違う（${listings.mismatch.map((x) => x.rel).join(', ')}）。npm run product -- gen を実行する`, 1);
  console.log(`[product] 掲載文: ペルソナ別パック ${listings.files} 本${listings.rewritten ? `（${listings.rewritten} 本を書いた）` : ''}`);
  // マガジンの掲載文の機械用の欄（セット価格・単品価格）
  const m = syncMagazineTexts({ check });
  if (check && m.mismatch.length) die(`note掲載文.txt の機械用の欄が正本と違う（${m.mismatch.map((x) => x.rel).join(', ')}）。npm run product -- gen を実行する`, 1);
  console.log(`[product] 掲載文: ${m.matched}/${m.files} 本を照合${m.rewritten ? `（機械用の欄を直した ${m.rewritten} 本）` : ''}`);
}

switch (cmd) {
  case 'list': {
    const { products, errors } = loadProducts();
    const q = arg('--qualification');
    const t = arg('--tier');
    for (const p of products.filter((x) => (!q || x.qualification === q) && (!t || x.tier === t))) {
      console.log(`${p.tier.padEnd(10)} ${p.series.padEnd(7)} ${priceLabel(p).slice(0, 14).padEnd(14)} m=${String(p.members.length).padStart(3)} i=${p.includes.length}  ${p.id}`);
    }
    if (errors.length) die(`正本に問題 ${errors.length} 件（npm run check-products）`, 1);
    break;
  }
  case 'show':
    process.stdout.write(canonicalJson(byIdOrDie(argv[1] ?? die('id が要る'))));
    break;
  case 'plan-done': {
    // Kindle の予定を済みにする（原稿の差し替え・セレクト加入は台帳の状態から分からないので、行った日を done に書く）
    const [, id, action, date = todayJst()] = argv;
    if (!id || !action) die('使い方: plan-done kindle-<書籍id> <action> [YYYY-MM-DD]');
    const p = byIdOrDie(id);
    const plan = (p.catalog?.plans ?? []).find((x) => x.action === action && !x.done);
    if (!plan) die(`${id} に済んでいない ${action} の予定が無い`);
    plan.done = date;
    console.log(`[product] ${relative(ROOT, saveProduct(p))}  ${id} の ${action}（予定 ${plan.date}）を ${date} に済みにした`);
    break;
  }
  case 'set': {
    const [, id, path, json] = argv;
    if (!id || !path || json === undefined) die('使い方: set <id> <path> <json値>');
    const p = byIdOrDie(id);
    let value;
    try {
      value = JSON.parse(json);
    } catch {
      die(`値が JSON でない: ${json}`);
    }
    setPath(p, path, value);
    console.log(`[product] ${relative(ROOT, saveProduct(p))}`);
    // ココナラの coconala-services.ts は正本からの生成物なので、書き換えたらその場で作り直す
    if (p.channel === 'coconala' && writeCoconalaBlock()) console.log(`[product] ${relative(ROOT, COCONALA_TS)}`);
    break;
  }
  case 'add': {
    const file = argv[1] ?? die('使い方: add <JSONファイル>（1 件のオブジェクトか配列）');
    let list;
    try {
      const json = JSON.parse(readFileSync(file, 'utf8'));
      list = Array.isArray(json) ? json : [json];
    } catch (e) {
      die(`JSON を読めない: ${file}（${e.message}）`);
    }
    if (!list.length) die('足す商品が 0 件', 1);
    try {
      console.log(`[product] ${relative(ROOT, addProducts(list))}  ${list.length} 件を足した: ${list.map((p) => p.id).join(', ')}`);
    } catch (e) {
      die(e.message, 1);
    }
    break;
  }
  case 'remove': {
    const ids = argv.slice(1);
    if (!ids.length) die('使い方: remove <id> [...]');
    try {
      console.log(`[product] ${relative(ROOT, removeProducts(ids))}  ${ids.length} 件を消した`);
    } catch (e) {
      die(e.message, 1);
    }
    break;
  }
  case 'add-member':
  case 'remove-member': {
    const [, id, ...paths] = argv;
    if (!id || !paths.length) die(`使い方: ${cmd} <id> <article.md> [...]`);
    const p = byIdOrDie(id);
    for (const path of paths) {
      const rel = path.split('\\').join('/').replace(/^\.\//, '');
      if (cmd === 'add-member') {
        if (!existsSync(join(ROOT, rel))) die(`記事が無い: ${rel}`, 1);
        if (!p.members.includes(rel)) p.members.push(rel);
      } else p.members = p.members.filter((x) => x !== rel);
    }
    p.members.sort();
    console.log(`[product] ${relative(ROOT, saveProduct(p))}  members=${p.members.length}`);
    break;
  }
  case 'fmt': {
    const { written, errors } = formatProducts();
    if (errors.length) die(`正本に問題があるので書き直さない（npm run check-products）:\n  ${errors.join('\n  ')}`, 1);
    console.log(`[product] ${PRODUCTS_REL} の ${written} 件を正規化`);
    break;
  }
  case 'gen':
    gen();
    break;
  case 'price': {
    // note の記事の単品価格を変える（正本の articlePrices と frontmatter の price を同時に書く）。続けて gen で掲載文も合わせる
    const [, path, yen] = argv;
    if (!path || yen === undefined || !/^\d+$/.test(yen)) die('使い方: price <content/note/…/article.md> <円>');
    setArticlePrices([{ path, price: Number(yen) }]);
    console.log(`[product] ${path} = ¥${Number(yen).toLocaleString('en-US')}（正本と frontmatter）。掲載文・単品合計は npm run product -- gen と check-products で確かめる`);
    break;
  }
  case 'plan': {
    const { products, errors } = loadProducts();
    if (errors.length) die(`正本に問題がある（npm run check-products）:\n  ${errors.join('\n  ')}`, 1);
    let snapshot;
    try {
      snapshot = JSON.parse(readFileSync(SNAPSHOT, 'utf8'));
    } catch (e) {
      die(`収録記録を読めない（${e.message}）。npm run verify-note-magazines -- --contents --json で取り直す`, 1);
    }
    const q = arg('--qualification');
    const { items, totals, compared } = planNote(products.filter((p) => !q || p.qualification === q), snapshot);
    if (argv.includes('--json')) {
      process.stdout.write(JSON.stringify({ compared, totals, items }, null, 2) + '\n');
      break;
    }
    const LABEL = { create: '作成', planned: '作成予定', retire: '退役', rename: '改称', price: '価格', add: '収録の追加', remove: '収録を外す', pending: '公開待ち', missing: '解決できない' };
    for (const it of items) console.log(`${(LABEL[it.kind] ?? it.kind).padEnd(8)} ${it.id}  ${it.detail ?? ''}${it.command ? `\n         → ${it.command}` : ''}`);
    console.log(`[product] plan: 収録を照合 ${compared} 件 / 反映が要る ${items.length} 件（${Object.entries(totals).map(([k, n]) => `${LABEL[k] ?? k} ${n}`).join('・') || 'なし'}）。収録記録 ${snapshot.fetchedAt ?? '日時不明'}。note には触っていない`);
    if (compared === 0) die('照合できた商品が 0 件（検査不成立）', 1);
    break;
  }
  case 'import-note':
    await importNote();
    break;
  default:
    die('使い方: list | show | set | add-member | remove-member | fmt | gen [--check] | plan [--qualification <id>] [--json] | price <article.md> <円> | import-note --qualification <id> [--commit]');
}
