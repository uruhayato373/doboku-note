/**
 * 記事単位の反映計画（scripts/lib/note-sync-plan.mjs の classifySync / hasBoundaryHeading / orderForRun）。
 * Mac の週次・CI・管理画面が同じ判定で動くので、未反映の部品と止まっている理由の振り分けをここで固定する。
 */
import { strict as assert } from 'node:assert';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { classifySync, hasBoundaryHeading, orderForRun, SAFE_ABORTS } from '../scripts/lib/note-sync-plan.mjs';
import { syncPriorities } from '../scripts/lib/note-sync-priority.mjs';
import { titleTextHash } from '../scripts/lib/note-republish-hash.mjs';

const article = (noteId, extra = {}) => ({ noteId, path: noteId, title: noteId, status: 'ready', parts: ['body'], ...extra });
const today = '2026-12-15';
const sale = (title, price, date = today) => ({ type: 'article', title, price, date });
const bundle = (productId, price) => ({ type: 'magazine', productId, price, date: today });

const product = (id, catalog) => ({ id, channel: 'note', catalog });

test('商品 ID の対応先があれば、古い題名より catalog の記事へ単品売上を付ける', () => {
  const a = article('nabc123', { title: '新題名' });
  const b = article('ndef456', { title: '旧題名' });
  const products = [product('p-a', { noteUrl: 'https://note.com/user/n/nabc123' })];
  const p = syncPriorities([a, b], { today, products, sales: [{ ...sale('旧題名', 500), productId: 'article:p-a' }] });
  assert.equal(p.get(a).directYen, 500);
  assert.equal(p.get(b).directYen, null);
});

test('対応先が曖昧・範囲外のときは題名で代用せず売上を付けない', () => {
  const b = article('ndef456', { title: '旧題名' });
  const ambiguous = product('p-x', { noteUrl: 'https://note.com/user/n/nabc123', landingUrl: 'https://note.com/user/n/ndef456' });
  const missing = product('p-y', { noteUrl: 'https://note.com/user/n/nfff999' });
  for (const [id, prod] of [['p-x', ambiguous], ['p-y', missing]]) {
    const p = syncPriorities([b], { today, products: [prod], sales: [{ ...sale('旧題名', 500), productId: 'article:' + id }] });
    assert.equal(p.get(b).directYen, null);
  }
});

test('改題した記事は前回反映時の題名ハッシュで単品売上と PV を引き継ぐ', () => {
  const a = article('a', { path: 'p1', title: '新題名' });
  const titleHashes = { p1: titleTextHash('旧題名') };
  const p = syncPriorities([a], { today, titleHashes, sales: [sale('旧題名', 300)], views: [{ title: '旧題名', pageViews: 7 }] });
  assert.equal(p.get(a).directYen, 300);
  assert.equal(p.get(a).pageViews, 7);
});

test('現在の題名と前回の題名が別記事で重なるときは誤って付けない', () => {
  const a = article('a', { path: 'pa', title: '同名' });
  const b = article('b', { path: 'pb', title: '別名', status: 'synced' });
  const p = syncPriorities([a, b], { today, titleHashes: { pb: titleTextHash('同名') }, sales: [sale('同名', 400)] });
  assert.equal(p.get(a).directYen, null);
  assert.equal(p.get(b).directYen, null);
});

test('新旧の題名が月次 PV に両方あるときは、行の順にかかわらず該当記事を集計から外す', () => {
  const articles = [article('a1', { title: '現在タイトル' }), article('a2', { title: '別記事' })];
  const rows = [
    { title: '現在タイトル', pageViews: 100 },
    { title: '旧タイトル', pageViews: 50 },
    { title: '別記事', pageViews: 7 },
  ];
  for (const views of [rows, [...rows].reverse()]) {
    const result = syncPriorities(articles, { today, views, titleHashes: { a1: titleTextHash('旧タイトル') } });
    assert.equal(result.get(articles[0]).pageViews, null);
    assert.equal(result.get(articles[1]).pageViews, 7);
  }
});

test('小数 4 桁で同点の記事は単品売上の多い方を先にする', () => {
  const a = article('a');
  const b = article('b');
  const magazines = [
    { sotId: 'm1', notes: [{ key: 'a' }, { key: 'x1' }, { key: 'x2' }] },
    { sotId: 'm2', notes: [{ key: 'b' }, { key: 'y1' }, { key: 'y2' }] },
  ];
  const signals = { today, magazines, sales: [sale('a', 100), bundle('m1', 5846), bundle('m2', 6146)] };
  const p = syncPriorities([b, a], signals);
  assert.equal(p.get(a).score, 2048.6667);
  assert.equal(p.get(b).score, 2048.6667);
  assert.deepEqual(orderForRun([b, a], signals).map(i => i.noteId), ['a', 'b']);
});

test('直近90日の単品販売額で上限を切る前に並べる。保留・反映済み・会員売上・期間外は除外', () => {
  const items = [article('a', { parts: ['cover'] }), article('b', { images: 5 }), article('c', { status: 'blocked' }), article('d', { status: 'synced' })];
  const sales = [sale('a', 500), sale('b', 300, '2026-09-17'), sale('b', 300), sale('c', 900), sale('d', 800),
    sale('a', 900, '2026-09-16'), sale('a', 900, '2026-12-16'), { ...sale('a', 900), type: 'membership' }];
  const ordered = orderForRun(items, { today, sales });
  assert.deepEqual(ordered.map(i => [i.rank, i.noteId, i.priority.directYen]), [[1, 'b', 600], [2, 'a', 500]]);
  assert.equal(ordered.slice(0, 1)[0].noteId, 'b');
  assert.equal(items[1].priority, undefined);
});

test('同じ誌面の重複を除き、全収録記事で按分。別の誌面と単品は加算し、絞り込みで配分を変えない', () => {
  const items = [article('a'), article('b'), article('c', { status: 'synced' }), article('d', { status: 'blocked' })];
  const magazines = [
    { sotId: 'pe-construction-required-magazine', notes: ['a', 'a', 'b', 'c', 'd', 'e'].map(key => ({ key })) },
    { sotId: 'other', notes: [{ key: 'a' }] },
  ];
  const sales = [bundle('bk-i-required-essay-magazine', 1000), bundle('other', 100), sale('a', 50), bundle('unknown', 3000)];
  const all = orderForRun(items, { today, sales, magazines });
  assert.deepEqual(all.map(i => i.priority.score), [350, 200]);
  const scoped = orderForRun(items, { today, sales, magazines }, 'b');
  assert.deepEqual(scoped.map(i => [i.rank, i.noteId, i.priority.magazineShareYen]), [[1, 'b', 200]]);
});

test('題名の重複は範囲外でも除外する。PV の販売欄を足さず、同額なら単品、PV、作業量、パスの順', () => {
  const items = ['b', 'a', 'c', 'd', 'e'].map(id => article(id));
  items.push(article('outside', { status: 'synced', title: 'a' }));
  const views = ['a', 'b', 'c'].map((title, i) => ({ title, pageViews: 100 - i, salesYen: 9000 }));
  const magazines = [{ sotId: 'm', notes: [{ key: 'b' }] }];
  const signals = { today, views, magazines, sales: [sale('a', 5000), sale('d', 100), sale('c', 100), bundle('m', 100)] };
  const ordered = orderForRun(items, signals);
  assert.deepEqual(ordered.map(i => i.noteId), ['c', 'd', 'b', 'a', 'e']);
  assert.deepEqual(orderForRun(items, signals, 'a')[0].priority, { directYen: null, magazineShareYen: null, score: 0, pageViews: null });
});

const base = { bodyReason: null, assetDrift: false, tagDrift: false, metaDrift: false, coverReason: null, abort: null, imageMissing: [], pdfPending: false, pdfLocal: false };

test('何も変わっていなければ反映済み', () => {
  const r = classifySync(base);
  assert.equal(r.status, 'synced');
  assert.deepEqual(r.parts, []);
});

test('本文・カバー・タグを 1 回の更新の部品としてまとめる', () => {
  const r = classifySync({ ...base, bodyReason: 'drift', coverReason: 'design', tagDrift: true });
  assert.equal(r.status, 'ready');
  assert.deepEqual(r.parts, ['body', 'cover', 'tags']);
});

test('本文の画像・PDF の中身だけが変わったときも本文を上げ直す', () => {
  const r = classifySync({ ...base, assetDrift: true });
  assert.deepEqual(r.parts, ['body']);
  assert.equal(r.reasons.body, 'asset');
});

test('配布 PDF が手元に無い本文の更新は、取り寄せが要る印を付けて反映待ちに置く（止めない）', () => {
  const r = classifySync({ ...base, bodyReason: 'drift', pdfPending: true, pdfLocal: false });
  assert.equal(r.status, 'ready');
  assert.equal(r.needsPdfPull, true);
  assert.equal(classifySync({ ...base, coverReason: 'input', pdfPending: true }).needsPdfPull, false, '本文を触らないなら取り寄せない');
});

test('保存前に止まった中断は自動で再試行し、それ以外は止める', () => {
  for (const reason of SAFE_ABORTS) assert.equal(classifySync({ ...base, bodyReason: 'drift', abort: { reason } }).status, 'ready', reason);
  const r = classifySync({ ...base, bodyReason: 'drift', abort: { reason: '更新フローが false を返した' } });
  assert.equal(r.status, 'blocked');
  assert.equal(r.blocker, 'aborted');
});

test('添付上限は本文の全文置換より前に止め、翌日の再試行を妨げない', () => {
  const source = readFileSync(new URL('../scripts/note/note-update-body.mjs', import.meta.url), 'utf8');
  const check = source.indexOf('usedToday + toReattach.length > ATTACH_DAILY_LIMIT');
  const mutation = source.indexOf('await emptyAndPaste(page, body, probe)');
  assert.ok(check > 0 && check < mutation, '上限到達時に既存の添付をエディタから消してはいけない');
  const guard = source.slice(check, source.indexOf('\n  }', check));
  assert.match(guard, /abortReason = 'attachment-daily-limit'/);
  assert.match(guard, /return false/);
  assert.ok(!guard.includes('recordAttachmentDebt'), '本文を触っていない上限待ちを添付喪失として記録しない');
  assert.equal(classifySync({ ...base, bodyReason: 'drift', abort: { reason: 'attachment-daily-limit' } }).status, 'ready');
});

test('会員特典の公開範囲は memberTrial を書けば解消する', () => {
  assert.equal(classifySync({ ...base, bodyReason: 'drift', abort: { reason: 'trial-guard' } }).blocker, 'trial-guard');
  assert.equal(classifySync({ ...base, bodyReason: 'drift', abort: { reason: 'trial-guard' }, memberTrial: 'bottom' }).status, 'ready');
});

test('本文の画像が手元に無い・有料境界の見出しが無い・価格が変わった記事は止める', () => {
  assert.equal(classifySync({ ...base, bodyReason: 'drift', imageMissing: ['img/a.png（ファイル無し・除去）'] }).blocker, 'image-missing');
  assert.equal(classifySync({ ...base, bodyReason: 'drift', boundaryMissing: true }).blocker, 'boundary');
  assert.equal(classifySync({ ...base, coverReason: 'design', boundaryMissing: true }).status, 'ready', '本文を触らないなら境界は動かさない');
  assert.equal(classifySync({ ...base, metaDrift: true }).blocker, 'meta');
});

test('有料境界の見出しは paidBoundary（無ければ 試験問題|予想問題）の H2 で探す', () => {
  assert.equal(hasBoundaryHeading('## 試験問題\n本文', null), true);
  assert.equal(hasBoundaryHeading('## まとめ\n本文', null), false);
  assert.equal(hasBoundaryHeading('## 模範論文\n本文', '模範論文'), true);
});

test('売上・PV がないときは本文なし → 画像なしの本文 → 画像ありの本文の順に流し、反映待ちだけを選ぶ', () => {
  const items = [
    { path: 'c', status: 'ready', parts: ['body'], images: 2 },
    { path: 'a', status: 'ready', parts: ['cover'], images: 5 },
    { path: 'b', status: 'ready', parts: ['body', 'cover'], images: 0 },
    { path: 'd', status: 'blocked', parts: ['body'], images: 0 },
    { path: 'e', status: 'synced', parts: [], images: 0 },
  ];
  assert.deepEqual(orderForRun(items).map((i) => i.path), ['a', 'b', 'c']);
});

test('Drive に預けた配布 PDF がある記事 dir を拾う（原稿が PDF に触れていなくても note に添付がある・2026-09-29 工事21）', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const { drivePdfDirs } = await import('../scripts/lib/note-sync-plan.mjs');
  const root = mkdtempSync(join(tmpdir(), 'note-sync-drive-'));
  try {
    mkdirSync(join(root, '.claude/state/assets'), { recursive: true });
    writeFileSync(join(root, '.claude/state/assets/drive-manifest.json'), JSON.stringify({ entries: {
      'content/note/a/工事21/1級土木-経験記述-工事21.pdf': {},
      'content/note/b/R06/pdf/R06.pdf': {},
      'content/note/c/img/figure.png': {},
    } }));
    const dirs = drivePdfDirs(root);
    assert.deepEqual([...dirs].sort(), ['content/note/a/工事21', 'content/note/b/R06']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('DN-1347: 本文が PDF に触れるだけで実体も台帳も無い記事（もくじ）は取り寄せを要求しない', async () => {
  const { isPdfPending } = await import('../scripts/lib/note-sync-plan.mjs');
  assert.equal(isPdfPending({ localPdfs: [], driveHas: false }), false);
  assert.equal(isPdfPending({ localPdfs: ['a/x.pdf'], driveHas: false }), true);
  assert.equal(isPdfPending({ localPdfs: [], driveHas: true }), true, 'Drive に配布 PDF がある記事は取り寄せる');
  const pending = isPdfPending({ localPdfs: [], driveHas: false });
  const r = classifySync({ ...base, bodyReason: 'drift', pdfPending: pending, pdfLocal: false });
  assert.equal(r.status, 'ready');
  assert.equal(r.needsPdfPull, false);
  assert.equal(classifySync({ ...base, bodyReason: 'drift', pdfPending: isPdfPending({ driveHas: true }), pdfLocal: false }).needsPdfPull, true);
});

test('有料境界の中断は単発で明示した再試行だけ許す。ほかの停止条件は有効', () => {
  const s = { bodyReason: 'drift', imageMissing: [], abort: { reason: 'boundary' } };
  assert.equal(classifySync(s).blocker, 'boundary');
  const retry = { ...s, retryBoundary: true };
  assert.equal(classifySync(retry).status, 'ready');
  assert.equal(classifySync({ ...retry, boundaryMissing: true }).blocker, 'boundary');
  assert.equal(classifySync({ ...retry, pdfVersionProblem: true }).blocker, 'pdf-version');
  assert.equal(classifySync({ ...retry, imageMissing: ['missing'] }).blocker, 'image-missing');
  assert.equal(classifySync({ ...retry, abort: { reason: 'article-timeout' } }).blocker, 'aborted');
});

test('中断再判定は明示された有料境界のH2がちょうど1つのときだけ', async () => {
  const { uniquePaidBoundary } = await import('../scripts/lib/note-sync-plan.mjs');
  const body = '## 試験問題（令和3年度）\n### 試験問題の要点';
  assert.ok(uniquePaidBoundary(body, '試験問題'));
  assert.equal(uniquePaidBoundary(body), false);
  assert.equal(uniquePaidBoundary(body, '予想問題'), false);
  assert.equal(uniquePaidBoundary(body + '\n## 試験問題その2', '試験問題'), false);
});

test('承認待ちの記事は題名・本文・カバーに差分があっても週次の実行順に入らない', () => {
  const changes = { ...base, titleDrift: true, bodyReason: 'drift', coverReason: 'input' };
  const held = classifySync({ ...changes, publicationHold: true });
  assert.equal(held.blocker, 'approval');
  assert.equal(held.status, 'blocked');
  assert.equal(held.needsPdfPull, false);
  assert.deepEqual(orderForRun([{ path: 'held', ...held }]), []);
  assert.equal(classifySync(changes).status, 'ready');
});

// DN-1486: 1 記事の上限時間を超えたら article-timeout を記録して時間切れを返す
import { runWithArticleTimeout } from '../scripts/lib/note-sync-plan.mjs';

test('上限時間を超えると article-timeout を記録して timedOut を返す', async () => {
  const calls = [];
  const r = await runWithArticleTimeout(() => new Promise(() => {}), '123', 20, (id, reason) => calls.push([id, reason]));
  assert.deepEqual(r, { timedOut: true });
  assert.deepEqual(calls, [['123', 'article-timeout']]);
});

test('時間内に終われば結果をそのまま返し、中断を記録せず、タイマーを残さない', async () => {
  const calls = [];
  const r = await runWithArticleTimeout(async () => 'ok', '123', 60000, (...a) => calls.push(a));
  assert.deepEqual(r, { timedOut: false, result: 'ok' });
  assert.equal(calls.length, 0);
  const f = await runWithArticleTimeout(async () => false, '123', 60000, (...a) => calls.push(a));
  assert.deepEqual(f, { timedOut: false, result: false });
});
