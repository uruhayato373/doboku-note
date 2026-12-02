/**
 * マガジン収録の三軸突合（check-magazine-membership）のテスト。
 *
 * 守りたい事故: repo に記事を足したのにライブマガジンへ収録せず、SoT の件数表記も
 *   古いまま残る（2026-08-24 ゼネコン/河川コンサル各2本・¥2,480 商品の内容欠落）。
 *   SoT↔ライブの 2 者突合では両方が同値で古びると永久に緑になるため、
 *   repo 実数という第三軸を固定する。
 *
 * 実装で 2 度踏んだ罠も固定する:
 *   - BK 系の price は「N記事セット」表記（「N本セット」だけ見ると拾えない）
 *   - description の「計N記事」は**小計**を含む（道路の「…＝計9記事）…（全24記事）」）。
 *     総数として読むと偽陽性になるので、ゲートは price のみ。
 *
 * 束ね商品の包含（軸 D）: 2026-09-25、二次検定まるごとパックが「完全攻略パックの全模範答案」を
 *   約束しながら 169 本中 101 本しか収録していなかった。config に実測の本数 101 を書いていたため、
 *   欠けたまま期待どおりと判定され 1 か月緑だった。本数でなく記事 key の包含で照合する。
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  auditMagazine, computeExpected, stagedRelevance, findMissing, inclusionSources, listNoteArticles,
  readArticleMeta, snapshotFreshness,
} from '../scripts/checks/check-magazine-membership.mjs';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';
import { indexMagazines, noteMagazines } from '../scripts/lib/note-catalog.mjs';

// ---- readArticleMeta ----

test('frontmatter から noteMagazine を読む（引用符・CRLF 両対応）', () => {
  assert.equal(readArticleMeta('---\nnoteMagazine: BK-01\nnoteUrl: https://x\n---\n本文').label, 'BK-01');
  assert.equal(readArticleMeta('---\r\nnoteMagazine: "総監模範論文-ゼネコン"\r\n---\r\n').label, '総監模範論文-ゼネコン');
});

test('noteMagazine が無ければ null（frontmatter 自体が無い場合も）', () => {
  assert.equal(readArticleMeta('---\ntitle: x\n---\n').label, null);
  assert.equal(readArticleMeta('# 見出しだけ').label, null);
});

test('draft は published:false（期待収録数に数えない）', () => {
  // 未公開の記事はマガジンに入りようがない。数えるとライブ側が必ず不足して偽赤になる。
  assert.equal(readArticleMeta('---\nnoteMagazine: L\nnoteStatus: draft\n---\n').published, false);
  assert.equal(readArticleMeta('---\nnoteMagazine: L\nnoteStatus: published\n---\n').published, true);
});

test('noteStatus が無い記事は noteUrl の有無で判定する（マガジン収録記事の規約）', () => {
  assert.equal(readArticleMeta('---\nnoteMagazine: L\nnoteUrl: https://note.com/x\n---\n').published, true);
  assert.equal(readArticleMeta('---\nnoteMagazine: L\n---\n').published, false);
});

// ---- 台帳の要約（note-catalog.mjs の indexMagazines・DN-1370 で TS の正規表現から products.json の読み込みへ） ----

const ENTRY = (price, desc) => [{
  id: 'x-magazine',
  published: true,
  noteUrl: 'https://note.com/dobokunote/m/mabc123def456',
  title: 'タイトル',
  description: desc,
  price,
  badge: 'note 限定',
}];
const parseSoT = indexMagazines;

test('price の「N本セット」を軸 B として拾う', () => {
  const e = parseSoT(ENTRY('¥2,480（11本セット、単品比63%OFF）', 'x'))['x-magazine'];
  assert.equal(e.declared.n, 11);
  assert.equal(e.key, 'mabc123def456');
});

test('BK 系の「N記事セット」表記も拾う（これを落として 11 件が偽赤になった）', () => {
  const e = parseSoT(ENTRY('¥3,480（24記事セット・単品¥780、約81%OFF）', 'x'))['x-magazine'];
  assert.equal(e.declared.n, 24);
  assert.equal(e.declared.kind, 'N記事セット');
});

test('price に件数が無ければ declared は null', () => {
  assert.equal(parseSoT(ENTRY('¥780', 'x'))['x-magazine'].declared, null);
});

test('description の小計を軸 B に混ぜない（道路の「＝計9記事」で偽陽性になった）', () => {
  const e = parseSoT(ENTRY('¥3,480（24記事セット・単品¥780、約81%OFF）',
    '4テーマ＝計9記事）を収録した試験直前対策付き（全24記事）'))['x-magazine'];
  assert.equal(e.declared.n, 24, 'ゲート値は price のみから取る');
  assert.deepEqual(e.mentions, [9, 24], 'description の言及は参考情報として両方拾う');
});

// ---- snapshotFreshness ----

const DAY = 86400000;

test('9 日以内の snapshot は使う / 超えたら使わない', () => {
  const now = Date.parse('2026-08-24T00:00:00Z');
  assert.equal(snapshotFreshness('2026-08-20T00:00:00Z', now).ok, true);
  assert.equal(snapshotFreshness('2026-08-14T00:00:00Z', now).ok, false);
});

test('fetchedAt が無い/壊れている snapshot は「鮮度不明」でなく不成立', () => {
  const now = Date.now();
  assert.equal(snapshotFreshness(null, now).ok, false);
  assert.equal(snapshotFreshness('not-a-date', now).ok, false);
});

// ---- auditMagazine ----

const sot = (n) => ({ id: 'x', key: 'mabc', declared: n == null ? null : { kind: 'N本セット', n }, mentions: [] });

test('repo 実数 = SoT 表記 = ライブ なら合格', () => {
  const r = auditMagazine({ id: 'x', labels: ['L'], repoCount: 11, extra: null, entry: sot(11), liveCount: 11 });
  assert.equal(r.ok, true);
  assert.equal(r.expected, 11);
});

test('ライブだけ足りない＝今回の事故の形（SoT は正しくても落とす）', () => {
  const r = auditMagazine({ id: 'x', labels: ['L'], repoCount: 11, extra: null, entry: sot(11), liveCount: 9 });
  assert.equal(r.ok, false);
  assert.equal(r.kind, 'live-drift');
});

test('SoT とライブが同値で古びていても repo 実数が割る（2者突合では緑になる形）', () => {
  const r = auditMagazine({ id: 'x', labels: ['L'], repoCount: 11, extra: null, entry: sot(9), liveCount: 9 });
  assert.equal(r.ok, false);
  assert.equal(r.kind, 'both-drift');
});

test('staleLive はライブとの照合にだけ足し、SoT の本数には足さない（DN-0527）', () => {
  const ok = auditMagazine({ id: 'x', labels: ['L'], repoCount: 24, extra: null, entry: sot(24), liveCount: 40, staleLive: 16 });
  assert.equal(ok.ok, true);
  const noStale = auditMagazine({ id: 'x', labels: ['L'], repoCount: 24, extra: null, entry: sot(24), liveCount: 40 });
  assert.equal(noStale.kind, 'live-drift');
  const removed = auditMagazine({ id: 'x', labels: ['L'], repoCount: 24, extra: null, entry: sot(24), liveCount: 24, staleLive: 16 });
  assert.equal(removed.kind, 'live-drift', '旧版を外したのに staleLive を残すと落ちる＝消し忘れを止める');
});

test('extras は期待値へ加算される（dir 外からの収録）', () => {
  const r = auditMagazine({
    id: 'x', labels: ['L'], repoCount: 11,
    extra: { count: 1, reason: 'デモ1本' }, entry: sot(12), liveCount: 12,
  });
  assert.equal(r.expected, 12);
  assert.equal(r.ok, true);
});

test('照合できる軸がゼロなら unverified として区別する（緑と混同しない）', () => {
  // price に件数表記を持たないマガジン（「¥9,800（完全攻略パック）」等）は軸 C でしか
  // 照合できない。pre-commit は軸 C を見ないので fail にすると commit が構造的に通らなくなり、
  // ゲートごと無視される。「照合できていない」は kind で区別し、呼び出し側が件数を出す。
  const r = auditMagazine({ id: 'x', labels: ['L'], repoCount: 11, extra: null, entry: sot(null), liveCount: null });
  assert.equal(r.kind, 'unverified', '合格（ok）と同じ扱いでも、種別で必ず区別できること');
  assert.notEqual(r.kind, 'ok', 'unverified を ok と同じ種別にしない');
});

test('片方の軸だけ取れるなら、その軸で判定する', () => {
  assert.equal(auditMagazine({ id: 'x', labels: ['L'], repoCount: 11, extra: null, entry: sot(null), liveCount: 11 }).ok, true);
  assert.equal(auditMagazine({ id: 'x', labels: ['L'], repoCount: 11, extra: null, entry: sot(11), liveCount: null }).ok, true);
});

// ---- 現物 ----

const CONFIG = () => JSON.parse(readFileSync(join(ROOT, 'config/note-magazine-membership.json'), 'utf8'));
const SOT = () => indexMagazines(noteMagazines(ROOT));
const dropDoc = (o) => Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => !k.startsWith('_')));

test('現物の config が指す id は全て note-magazines.ts に実在する（対象 0 件を PASS と呼ばない）', () => {
  const config = CONFIG();
  const sotAll = SOT();
  const labels = Object.entries(config.labels ?? {});
  assert.ok(labels.length >= 20, `ゲート対象ラベルが ${labels.length} 種しか無い（config の破損を疑う）`);

  const missing = labels.filter(([, id]) => !sotAll[id]).map(([l, id]) => `${l}→${id}`);
  assert.deepEqual(missing, [], `SoT に無い id を指している: ${missing.join(', ')}`);

  for (const [id, ex] of Object.entries(config.extras ?? {})) {
    assert.ok(sotAll[id], `extras の ${id} が SoT に無い`);
    assert.ok(ex.reason && ex.reason.length >= 6, `extras の ${id} に理由が無い`);
  }
  for (const [id, pack] of Object.entries(dropDoc(config.packs))) {
    assert.ok(sotAll[id], `packs の ${id} が SoT に無い`);
    assert.ok(pack.reason && pack.reason.length >= 6, `packs の ${id} に理由が無い`);
    for (const src of Object.keys(pack.fromMagazines ?? {})) {
      assert.ok(sotAll[src], `packs の ${id}.fromMagazines が指す ${src} が SoT に無い`);
    }
  }
  for (const [label, ex] of Object.entries(dropDoc(config.excluded))) {
    assert.ok(ex.reason && ex.reason.length >= 6, `excluded の ${label} に理由が無い`);
  }
});

test('全ラベルが labels / packs / excluded のどれかに分類されている（未分類 0）', () => {
  // 未分類を「非ゲート」として黙って許すと、新しいラベルを作るたび検査の射程が痩せていく。
  // 分類を強制することで、ラベル追加時に必ず「どこに属すか」を宣言させる。
  const config = CONFIG();
  const classified = new Set([
    ...Object.keys(config.labels ?? {}),
    ...Object.values(dropDoc(config.packs)).flatMap((p) => p.labels ?? []),
    ...Object.keys(dropDoc(config.excluded)),
  ]);

  const labels = new Set();
  for (const f of listNoteArticles()) {
    const { label } = readArticleMeta(readFileSync(f, 'utf8'));
    if (label) labels.add(label);
  }
  assert.ok(labels.size >= 30, `noteMagazine ラベルが ${labels.size} 種しか取れていない（走査の破損を疑う）`);

  const unclassified = [...labels].filter((l) => !classified.has(l));
  assert.deepEqual(
    unclassified, [],
    `未分類のラベル: ${unclassified.join(', ')}\n`
    + '  config/note-magazine-membership.json の labels / packs / excluded のどれかへ登録する',
  );
});

// ---- 軸 D: 束ね商品の包含 ----

const n = (...keys) => keys.map((key) => ({ key, name: key }));

test('本数が同じでも別の記事なら漏れとして返す（本数照合では見逃す形）', () => {
  assert.deepEqual(findMissing(n('a', 'b', 'c'), n('a', 'b', 'x')).map((x) => x.key), ['c']);
  assert.deepEqual(findMissing(n('a', 'b'), n('b', 'a', 'z')), []);
});

test('今回の事故の形: 構成元 169 本のうち 101 本しか入っていなければ 68 本を漏れとして返す', () => {
  const src = n(...Array.from({ length: 169 }, (_, i) => `k${i}`));
  const pack = n(...Array.from({ length: 101 }, (_, i) => `k${i}`), 'gakka1', 'anki');
  assert.equal(findMissing(src, pack).length, 68);
});

test('"all" は構成元の期待数（ラベル＋extras）を引き継ぐ。本数を手書きしない', () => {
  const idToLabels = new Map([['complete', ['完全攻略']], ['gakka', ['学科']], ['marugoto', ['案内']]]);
  const byLabel = new Map([['完全攻略', 155], ['学科', 5], ['案内', 1]]);
  const packs = {
    complete: { labels: ['完全攻略'] },
    marugoto: { labels: ['案内'], fromMagazines: { complete: 'all', gakka: 'all' } },
  };
  const extras = { complete: { count: 14 }, marugoto: { count: 3 } };
  const got = computeExpected({ ids: ['complete', 'gakka', 'marugoto'], idToLabels, byLabel, packs, extras });
  assert.deepEqual(got.get('marugoto'), { repoCount: 1 + 169 + 5, extra: 3 });
  // 構成元が増えればパックの期待も自動で増える（凍結しない）
  byLabel.set('完全攻略', 205);
  const grown = computeExpected({ ids: ['complete', 'gakka', 'marugoto'], idToLabels, byLabel, packs, extras });
  assert.equal(grown.get('marugoto').repoCount, 1 + 219 + 5);
});

test('fromMagazines の循環・未分類の構成元・不正値は例外（黙って 0 を足さない）', () => {
  const base = { idToLabels: new Map(), byLabel: new Map(), extras: {} };
  assert.throws(() => computeExpected({ ...base, ids: ['a', 'b'], packs: { a: { fromMagazines: { b: 'all' } }, b: { fromMagazines: { a: 'all' } } } }), /循環/);
  assert.throws(() => computeExpected({ ...base, ids: ['a'], packs: { a: { fromMagazines: { ghost: 'all' } } } }), /どの分類にも無い/);
  assert.throws(() => computeExpected({ ...base, ids: ['a', 'b'], packs: { a: { fromMagazines: { b: '全部' } } } }), /"all" か 0 以上の整数/);
});

test('包含の照合対象 = "all" の構成元 ＋ 別マガジンに対応する labels（自分自身と選抜同梱は除く）', () => {
  const labelMap = { 'ゼネコン': 'gc-mag', '河川': 'river-mag' };
  const pack = { labels: ['ゼネコン', '河川', '案内'], fromMagazines: { r8: 'all', pick: 3 } };
  assert.deepEqual(inclusionSources('complete', pack, labelMap).sort(), ['gc-mag', 'r8', 'river-mag']);
  assert.deepEqual(inclusionSources('gc-mag', { labels: ['ゼネコン'] }, labelMap), []);
});

test('現物の config: 選抜同梱（本数指定）には partialReason があり、まるごと・完全系は選抜同梱を持たない', () => {
  // 「一部同梱」と書けば欠けを正解として凍結できてしまう。まるごと/完全を名乗る商品に本数指定を許さない。
  const config = CONFIG();
  for (const [id, pack] of Object.entries(dropDoc(config.packs))) {
    const partial = Object.entries(pack.fromMagazines ?? {}).filter(([, v]) => v !== 'all');
    if (partial.length) {
      assert.ok(pack.partialReason && pack.partialReason.length >= 10, `packs.${id} に partialReason が無い`);
      assert.ok(!/marugoto|complete/.test(id), `packs.${id} はまるごと/完全系なのに選抜同梱 ${partial.map(([k]) => k).join(', ')} を持つ`);
    }
  }
});

test('snapshot を commit に含めるときは --staged でもライブ軸を見る（2026-10-23）', () => {
  const snap = 'data/note/magazines.json';
  assert.deepEqual(stagedRelevance([snap], snap), { relevant: true, snapshot: true });
  assert.deepEqual(stagedRelevance(['content/note/x/article.md'], snap), { relevant: true, snapshot: false });
  assert.deepEqual(stagedRelevance(['src/app/page.tsx'], snap), { relevant: false, snapshot: false });
});
