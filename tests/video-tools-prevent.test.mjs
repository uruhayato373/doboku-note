// tests/video-tools-prevent.test.mjs — 動画を並べて作ったときの判定の消失・コミットの停止・時刻のずれを固定する（DN-1571）
import './lib/isolate-git-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { serializeDriveManifest } from '../scripts/lib/drive-vault.mjs';
import { formatJson } from '../scripts/lib/json-io.mjs';
import { indexSnapshot } from '../scripts/lib/index-snapshot.mjs';
import { commitPack, mergeOwnRows } from '../scripts/lib/pack-commit.mjs';
import { mergeDriveManifests } from '../scripts/lib/publish-sync.mjs';
import { chapterStarts, retimeChapters } from '../scripts/lib/youtube-chapters.mjs';
import { auditQueue, buildBodyPrompt, buildPlan, generatePlan, packDirOf, preflightProblems, readPlan, recordAudit, retryItems } from '../scripts/lib/video-factory.mjs';

const PACK = 'pe-construction/sample';
const refs = (_root, path) => ({ path, sha256: 'a'.repeat(64) });
const scene = (id, extra = {}) => ({ sceneId: id, narration: `${id}の説明`, caption: id, visual: { heading: `${id}の見出し`, items: ['甲'], art: { type: 'grid' } }, ...extra });
const temp = () => { const root = mkdtempSync(join(tmpdir(), 'vtp-')); return { root, done: () => rmSync(root, { recursive: true, force: true }) }; };
const put = (root, file, value) => { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), typeof value === 'string' ? value : formatJson(value)); };
function packFixture() {
  const f = temp();
  f.write = (over = {}, authority = '総監が制作') => {
    put(f.root, `${packDirOf(PACK)}/storyboard.json`, { scenes: ['cover', 'a', 'b'].map((id) => scene(id, over[id])) });
    put(f.root, `${packDirOf(PACK)}/cover-design.json`, { covers: { longform: { headline: ['口頭対策'], pop: { authority } } } });
  };
  f.write();
  f.plan = () => buildPlan(f.root, PACK, { date: '20261228', refs });
  f.item = (id) => readPlan(f.root, PACK).items.find((i) => i.id === id);
  return f;
}
let n = 0;
const image = async () => {
  const out = join(tmpdir(), `vtp-${process.pid}-${(n += 1)}.png`);
  await sharp({ create: { width: 1920, height: 1080, channels: 3, background: '#f0f0f0' } }).composite([{ input: { create: { width: 600 + n, height: 400, channels: 3, background: '#203080' } }, left: 40, top: 40 }]).png().toFile(out);
  return out;
};
const ok = (figKey) => ({ figKey, verdict: 'ok', reason: '原稿どおりで文字の誤りが無い' });

test('生成の途中で記録した監査の判定が、生成の書き込みで消えない', async () => {
  const f = packFixture();
  try {
    f.plan();
    await generatePlan(f.root, PACK, { generate: image, maxItems: 1 });
    let audited = false;
    await generatePlan(f.root, PACK, { concurrency: 1, generate: async () => {
      if (!audited) { recordAudit(f.root, PACK, [ok('cover')], { by: 'auditor' }); audited = true; }
      return image();
    } });
    assert.equal(f.item('cover').audit?.verdict, 'ok');
    assert.ok(f.item('a').raw && f.item('b').raw, '生成した側の結果も残る');
  } finally { f.done(); }
});

test('生成の途中で原稿が変わった項目へは、古い原稿の画像を書かない', async () => {
  const f = packFixture();
  try {
    f.plan();
    await generatePlan(f.root, PACK, { concurrency: 1, generate: async (prompt) => {
      if (prompt.includes('『aの見出し』')) { f.write({ a: { visual: { heading: '新しい見出し', items: ['乙'] } } }); f.plan(); }
      return image();
    } });
    assert.equal(f.item('a').raw, null);
    assert.match(f.item('a').basePrompt, /新しい見出し/);
    assert.ok(f.item('b').raw);
  } finally { f.done(); }
});

test('肩書きを変えたら表紙を作り直す。前の形式の記録は、文字が同じなら引き継ぐ', async () => {
  const { createHash } = await import('node:crypto');
  const f = packFixture();
  try {
    f.plan();
    await generatePlan(f.root, PACK, { generate: image });
    recordAudit(f.root, PACK, [ok('cover')], { by: 'auditor' });
    const plan = readPlan(f.root, PACK);
    plan.items[0].inputSha256 = createHash('sha256').update(JSON.stringify(['口頭対策'])).digest('hex');
    put(f.root, `.tmp/media/${PACK}/work/factory/plan.json`, plan);
    f.plan();
    assert.equal(f.item('cover').audit?.verdict, 'ok', '前の形式');
    f.write({}, '発注者の経験で解説');
    f.plan();
    assert.equal(f.item('cover').raw, null);
  } finally { f.done(); }
});

test('語りだけを直したら画像を残し、監査へは今の語りを渡す。もう一度 plan しても画像は消えない', async () => {
  const f = packFixture();
  try {
    f.plan();
    await generatePlan(f.root, PACK, { generate: image });
    recordAudit(f.root, PACK, ['cover', 'a', 'b'].map(ok), { by: 'auditor' });
    f.write({ a: { narration: '直した語り' } });
    f.plan();
    const q = auditQueue(f.root, PACK);
    assert.deepEqual(q.map((i) => i.figKey), ['a']);
    assert.match(q[0].prompt, /直した語り/);
    assert.match(f.item('a').prompt, /aの説明/, '描いたときの指示は残る');
    f.plan();
    assert.ok(f.item('a').raw);
  } finally { f.done(); }
});

test('やり直しは最後の不合格の理由を残し、--fix の指示があればそれを使う', async () => {
  const f = packFixture();
  try {
    f.plan();
    await generatePlan(f.root, PACK, { generate: image });
    recordAudit(f.root, PACK, [{ figKey: 'a', verdict: 'fail', reason: '並列の項目を矢印でつないでいる' }], { by: 'auditor' });
    retryItems(f.root, PACK, ['a']);
    assert.equal(f.item('a').fix, '並列の項目を矢印でつないでいる');
    retryItems(f.root, PACK, ['a'], { fix: '矢印をやめて表にする' });
    assert.equal(f.item('a').fix, '矢印をやめて表にする');
  } finally { f.done(); }
});

test('生成の指示: 描かれてしまう構図の語を使わず、問いの画面では答えを描かせない', () => {
  assert.ok(!buildBodyPrompt(scene('x', { visual: { art: { type: 'sheet' } } }), 'pe-construction').includes('メモ'));
  assert.match(buildBodyPrompt(scene('c09-q1', { thinkSec: 3 }), 'pe-construction'), /答えの文字・数字/);
  assert.ok(!buildBodyPrompt(scene('x'), 'pe-construction').includes('答えの文字'));
});

test('preflight: 考える間の無い問いと、問いの場面で答えを言う台本を画像の前に止める', () => {
  const run = (scenes) => preflightProblems({ pub: {}, planProblems: [], cta: { kind: 'site-article' }, products: [], siteUrl: () => 'x', cover: { covers: { longform: { headline: ['a'] } } }, scenes });
  assert.deepEqual(run([scene('c09-q1', { thinkSec: 3 }), scene('c09-a1', { narration: '答えは2です' }), scene('c01-title')]), []);
  assert.match(run([scene('c09-q1')])[0], /thinkSec/);
  assert.match(run([scene('c09-q1', { thinkSec: 3, narration: 'どちらでしょう。答えは2です' })])[0], /次の場面/);
});

const RENDER = [['cover', 5], ['c01-title', 60], ['c01-x', 3600], ['c02-title', 20]].map(([sceneId, actualSec]) => ({ sceneId, actualSec }));
test('章の時刻: 概要欄の時刻だけを今の描画に合わせ、章の数が違えば止める', () => {
  assert.equal(retimeChapters('案内\n0:00 第1章 甲\n9:59 第2章 乙\n#tag', RENDER), '案内\n0:00 第1章 甲\n1:01:05 第2章 乙\n#tag');
  assert.equal(retimeChapters('章の無い概要欄', RENDER), '章の無い概要欄');
  assert.throws(() => retimeChapters('0:00 第1章', RENDER), /合わない/);
  assert.throws(() => chapterStarts([{ sceneId: 'c01-title', actualSec: 5 }], ['甲']), /10秒未満/);
});

const asset = (extra = {}) => ({ group: 'content-media', sha256: 'a'.repeat(64), md5: 'b', bytes: 1, syncedAt: '1', verifiedAt: '1', ...extra });
const man = (entries) => ({ version: 1, note: 'n', entries });
test('保管台帳: 同じ素材の日時だけの違いは、クラウドと照合した側・新しい側を残す。中身の違いは止める', () => {
  const merge = (o, t) => mergeDriveManifests(man({}), man({ k: o }), man({ k: t })).entries.k;
  const cloud = asset({ driveFileId: 'id' });
  const later = asset({ verifiedAt: '2' });
  assert.deepEqual(merge(cloud, later), cloud);
  assert.deepEqual(merge(later, cloud), cloud);
  assert.deepEqual(merge(asset(), later), later);
  assert.throws(() => merge(asset(), asset({ sha256: 'c'.repeat(64), verifiedAt: '2' })), /食い違う/);
});
test('保管台帳の merge driver: 合わせた台帳を書き、合わせられなければ何も書かず exit 1', () => {
  const f = temp();
  try {
    const run = (o, t) => {
      for (const [name, e] of [['o', {}], ['a', o], ['b', t]]) writeFileSync(join(f.root, name), serializeDriveManifest(man(e)));
      return spawnSync(process.execPath, [join(REPO_ROOT, 'scripts/merge-drive-manifest.mjs'), ...['o', 'a', 'b'].map((x) => join(f.root, x))], { encoding: 'utf8' }).status;
    };
    const ours = () => Object.keys(JSON.parse(readFileSync(join(f.root, 'a'), 'utf8')).entries).sort();
    assert.equal(run({ x: asset(), k: asset() }, { y: asset(), k: asset({ verifiedAt: '2' }) }), 0);
    assert.deepEqual(ours(), ['k', 'x', 'y']);
    assert.equal(run({ k: asset() }, { k: asset({ bytes: 9 }), z: asset() }), 1);
    assert.deepEqual(ours(), ['k']);
  } finally { f.done(); }
});

const REG = 'content/registry/works/e.json';
const works = (...rows) => ({ schemaVersion: 1, exam: 'e', works: rows.map(([id, v]) => ({ id, v })) });
test('commitPack: 自分の行だけをコミットし、ほかの作品の途中と git add 済みの変更を残す。検査はコミットされる中身を読む', () => {
  const f = temp();
  const git = (...a) => execFileSync('git', a, { cwd: f.root, encoding: 'utf8' });
  try {
    git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
    put(f.root, REG, works(['a', 1], ['b', 1]));
    put(f.root, 'content/sns/p/a/s.json', '1'); put(f.root, 'content/sns/p/b/s.json', '1'); put(f.root, 'other.txt', '1');
    git('add', '.'); git('commit', '-qm', 'base');
    put(f.root, REG, works(['a', 2], ['b', 2], ['c', 2]));
    put(f.root, 'content/sns/p/a/s.json', '2'); put(f.root, 'content/sns/p/b/s.json', '2'); put(f.root, 'other.txt', '2');
    git('add', 'other.txt');
    const args = { paths: ['content/sns/p/a'], shared: [{ path: REG, key: 'works', mine: (r) => r.id === 'a' }], message: 'a', stdio: 'ignore' };
    assert.equal(commitPack(f.root, args), true);
    assert.deepEqual(JSON.parse(git('show', `HEAD:${REG}`)), works(['a', 2], ['b', 1]));
    assert.equal(git('show', '--name-only', '--format=').trim(), [REG, 'content/sns/p/a/s.json'].join('\n'));
    assert.deepEqual(JSON.parse(readFileSync(join(f.root, REG), 'utf8')), works(['a', 2], ['b', 2], ['c', 2]), '手元の台帳は変えない');
    assert.equal(git('diff', '--cached', '--name-only').trim(), 'other.txt');
    assert.equal(commitPack(f.root, args), false, '変更が無ければコミットしない');

    const snap = indexSnapshot(f.root);
    assert.equal(readFileSync(join(snap.root, 'content/sns/p/b/s.json'), 'utf8'), '1', 'ほかの作品の未コミットの原稿は見ない');
    snap.done();
    assert.ok(!existsSync(snap.root) && existsSync(join(f.root, 'content/sns/p/b/s.json')));
  } finally { f.done(); }
});
test('mergeOwnRows: 自分の行を消したらコミットでも消え、HEAD に台帳が無ければ自分の行だけになる', () => {
  const mine = (r) => r.id === 'a';
  assert.deepEqual(mergeOwnRows(works(['a', 1], ['b', 1]), works(['b', 2]), 'works', mine), works(['b', 1]));
  assert.deepEqual(mergeOwnRows(null, works(['a', 2], ['b', 2]), 'works', mine), works(['a', 2]));
});
