import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO_ROOT, SNS_CONTENT_ROOT } from '../scripts/lib/repository-paths.mjs';
import { readJson, writeJson } from '../scripts/lib/json-io.mjs';

const sample = readJson(SNS_CONTENT_ROOT, 'instagram/civil-1/keyword-packs/entry-w01-meaning/slides.json');
function run(t, edit = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ig-entry-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const pack = structuredClone(sample);
  edit(pack);
  writeJson(dir, 'slides.json', pack);
  const result = spawnSync(process.execPath, [join(REPO_ROOT, 'scripts/instagram/build-entry-carousel.mjs'), '--input', join(dir, 'slides.json')], { cwd: tmpdir(), encoding: 'utf8', timeout: 120000 });
  assert.ifError(result.error);
  return { dir, ...result };
}

for (const type of ['1', '5']) {
  test(`型${type}: 投稿器向け6枚・寸法・順序・出典・単一CTA・UTM`, (t) => {
    const result = run(t, (pack) => { pack.type = type; });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /対象 49 \/ 検査 49 \/ 行 \d+ \/ 不合格 0/);
    const dir = join(result.dir, 'carousel', 'img');
    const pngs = readdirSync(dir).filter((f) => f.endsWith('.png')).sort();
    assert.deepEqual(pngs, ['00-cover.png', '01-slide.png', '02-slide.png', '03-slide.png', '04-slide.png', '05-guide.png']);
    assert.equal(readdirSync(dir).filter((f) => f.endsWith('.svg')).length, 6);
    const stages = type === '1'
      ? ['疑問', '関係する仕事', '資格と役割', '変わらないこと', '自分への質問', '無料ガイド']
      : ['着手の迷い', '確認対象', '確認方法', '時間の棚卸し', '今週の一歩', '無料ガイド'];
    for (const [index, file] of pngs.entries()) {
      const png = readFileSync(join(dir, file));
      assert.equal(png.subarray(1, 4).toString(), 'PNG');
      assert.equal(png.readUInt32BE(16), 1080);
      assert.equal(png.readUInt32BE(20), 1350);
      const svg = readFileSync(join(dir, file.replace('.png', '.svg')), 'utf8');
      const source = sample.sources.find((s) => s.id === sample.slides[index].source);
      assert.ok(svg.includes(`${source.kind === 'guide' ? '詳しくは' : '出典'}：${source.label}`));
      assert.ok(svg.includes(`原稿確認 ${sample.checkedAt}`));
      assert.ok(svg.includes(stages[index]));
    }
    const second = readFileSync(join(dir, '01-slide.svg'), 'utf8');
    assert.ok(second.includes(type === '1' ? '関係する仕事' : '確認対象'));
    const last = readFileSync(join(dir, '05-guide.svg'), 'utf8');
    assert.equal(last.split('プロフィールのリンク→資格の入口').length - 1, 1);
    const caption = readFileSync(join(result.dir, 'carousel/caption.txt'), 'utf8');
    assert.equal(caption.split('プロフィールのリンク→資格の入口').length - 1, 1);
    assert.ok(!caption.includes('https://'));
    assert.ok(caption.includes('\n出典\n'));
    assert.ok(caption.includes('\n詳しくは（無料ガイド）\n'));
    assert.ok(!caption.includes('出典（サイト記事の要約）'));
    const [primary, guides] = caption.split('詳しくは（無料ガイド）');
    for (const source of sample.sources) {
      assert.ok((source.kind === 'guide' ? guides : primary).includes(source.name));
      assert.ok(!(source.kind === 'guide' ? primary : guides).includes(source.name));
    }
    const story = new URL(readFileSync(join(result.dir, 'story-link.txt'), 'utf8').trim());
    assert.equal(story.searchParams.get('utm_campaign'), 'ig-entry-w01');
    assert.equal(story.searchParams.get('utm_content'), 'story-w01');
  });
}

for (const [name, edit, error] of [
  ['幅超過', (p) => { p.slides[0].title = ['幅'.repeat(40)]; }, /1.title: はみ出し/],
  ['行数超過', (p) => { p.slides[1].body = Array(5).fill('短い行'); }, /2.body: 行数超過/],
  ['出典幅超過', (p) => { p.sources[0].label = '出典'.repeat(40); }, /source: はみ出し/],
  ['フッター前の補足超過', (p) => { p.slides[5].note = ['一行目', '二行目']; }, /6.note: 行数超過/],
]) {
  test(`${name}: exit 1・実検査数・出力なし`, (t) => {
    const result = run(t, edit);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /対象 49 \/ 検査 49/);
    assert.match(result.stderr, error);
    assert.equal(existsSync(join(result.dir, 'carousel')), false);
  });
}

test('0枚・絵文字・未対応の型は成功にしない', (t) => {
  for (const edit of [(p) => { p.slides = []; }, (p) => { p.slides[0].title = ['📚']; }, (p) => { p.type = 5; }]) {
    const result = run(t, edit);
    assert.equal(result.status, 1);
    assert.equal(existsSync(join(result.dir, 'carousel')), false);
  }
});

test('投稿器に混入する余分なPNGがあると停止する', (t) => {
  const result = run(t);
  assert.equal(result.status, 0, result.stderr);
  const dir = join(result.dir, 'carousel/img');
  mkdirSync(join(dir, 'extra.png'));
  const rerun = spawnSync(process.execPath, [join(REPO_ROOT, 'scripts/instagram/build-entry-carousel.mjs'), '--input', join(result.dir, 'slides.json')], { encoding: 'utf8', timeout: 120000 });
  assert.equal(rerun.status, 1);
  assert.match(rerun.stderr, /余分なPNG/);
});

test('POP: 6枚・文字検査・出典と配置条件を保持し、長いコピーは拒否', (t) => {
  const pop = readJson(SNS_CONTENT_ROOT, 'instagram/civil-1/keyword-packs/entry-w01-meaning/pop/slides.json');
  const result = run(t, (pack) => Object.assign(pack, pop));
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /対象 54 \/ 検査 54 \/ 行 \d+ \/ 不合格 0/);
  const dir = join(result.dir, 'carousel/img');
  const pngs = readdirSync(dir).filter((file) => file.endsWith('.png'));
  assert.equal(pngs.length, 6);
  for (const file of pngs) {
    const png = readFileSync(join(dir, file));
    assert.equal(png.readUInt32BE(16), 1080);
    assert.equal(png.readUInt32BE(20), 1350);
    const svg = readFileSync(join(dir, file.replace('.png', '.svg')), 'utf8');
    assert.ok(svg.includes(`原稿確認 ${pop.checkedAt}`));
  }
  const conditions = readFileSync(join(dir, '03-slide.svg'), 'utf8');
  for (const text of ['専任の監理技術者', '専任特例', '有効期間', '雇用関係', '出典：国交省', '全国建設研修センター']) assert.ok(conditions.includes(text));
  const failed = run(t, (pack) => {
    Object.assign(pack, structuredClone(pop));
    pack.slides[1].body[0] = '幅'.repeat(40);
  });
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /2.amount: はみ出し/);
  assert.equal(existsSync(join(failed.dir, 'carousel')), false);
});
