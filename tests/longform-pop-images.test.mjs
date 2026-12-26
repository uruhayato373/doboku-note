import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { readLongformPopImages, popSceneHash, isScreenDemoBoard, screenCaptureHash } from '../scripts/lib/longform-pop-images.mjs';

const sha = b => createHash('sha256').update(b).digest('hex');
async function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'longform-pop-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'pack'); mkdirSync(dir);
  const png = await sharp({ create: { width: 1920, height: 1080, channels: 3, background: '#123456' } }).png().toBuffer();
  writeFileSync(join(root, 'body.png'), png);
  const scene = { sceneId: 'body', narration: '説明', caption: '見出し', visual: { kind: 'points', heading: '見出し', items: ['要点'] }, sourceRef: 'source.mdx' };
  const board = { format: 'longform-16x9', imageDesign: { mode: 'codex-pop', scope: 'all-body', revision: 'r1' }, scenes: [{sceneId:'cover'}, scene] };
  const output = { path: 'body.png', sha256: sha(png), width: 1920, height: 1080 };
  const image = { sceneId: 'body', inputSha256: popSceneHash(scene), generation: { tool: 'image_gen', prompt: '承認画像を参照して生成', references: [output], output }, output };
  const pop = { activeBodyRevision: 'r1', revisions: { r1: { images: [image] } } };
  const save = () => writeFileSync(join(dir, 'pop-image.json'), JSON.stringify(pop)); save();
  return {root,dir,board,pop,image,save,png};
}

test('全本文の画像を実体SHA・寸法まで照合し、表紙は従来経路へ残す', async t => {
  const f = await fixture(t);
  assert.deepEqual([...readLongformPopImages(f.root,f.dir,f.board,{local:true}).keys()], ['body']);
});
test('未指定の既存パックを変更せず、本文契約の片側だけの削除は拒否', async t => {
  const f = await fixture(t);
  delete f.board.imageDesign;
  assert.throws(() => readLongformPopImages(f.root,f.dir,f.board), /一致/);
  delete f.pop.activeBodyRevision; f.save();
  assert.equal(readLongformPopImages(f.root,f.dir,f.board).size, 0);
});
test('生成記録・全場面が揃わなければテンプレートへ戻さない', async t => {
  const f = await fixture(t);
  f.pop.revisions.r1.images = []; f.save();
  assert.throws(() => readLongformPopImages(f.root,f.dir,f.board), /全1場面/);
  rmSync(join(f.dir,'pop-image.json'));
  assert.throws(() => readLongformPopImages(f.root,f.dir,f.board), /読めません/);
});
test('コピー・図の文字の変更後の古い画像を拒否（語り・出典だけの変更は通す・DN-1072）', async t => {
  const f = await fixture(t);
  for (const key of ['caption','visual']) {
    const changed=structuredClone(f.board); changed.scenes[1][key] = key === 'visual' ? {heading:'新版'} : '新版';
    assert.throws(() => readLongformPopImages(f.root,f.dir,changed), /原稿が古い/);
  }
  for (const key of ['narration','sourceRef']) {
    const changed=structuredClone(f.board); changed.scenes[1][key] = '新版';
    assert.doesNotThrow(() => readLongformPopImages(f.root,f.dir,changed));
  }
});
test('別場面で件数だけ埋めても欠落を拒否', async t => {
  const f = await fixture(t); f.image.sceneId='wrong'; f.save();
  assert.throws(() => readLongformPopImages(f.root,f.dir,f.board), /欠落・重複/);
});
test('生成ツール・指示・参照の欠落を拒否', async t => {
  const f = await fixture(t); const original=structuredClone(f.image.generation);
  for (const key of ['tool','prompt','references']) {
    f.image.generation=structuredClone(original);delete f.image.generation[key];f.save();
    assert.throws(() => readLongformPopImages(f.root,f.dir,f.board), /参照記録/);
  }
});
test('CIはDrive画像未復元でも記録を検査し、レンダーは欠落を拒否', async t => {
  const f = await fixture(t); rmSync(join(f.root,'body.png'));
  assert.equal(readLongformPopImages(f.root,f.dir,f.board).size,1);
  assert.throws(() => readLongformPopImages(f.root,f.dir,f.board,{local:true}), /ENOENT/);
});
test('採用PNGの変更と偽の寸法を拒否', async t => {
  const f=await fixture(t);writeFileSync(join(f.root,'body.png'),'changed');
  assert.throws(() => readLongformPopImages(f.root,f.dir,f.board,{local:true}), /SHA不一致/);
  const wrong=await sharp(f.png).resize(360,203).png().toBuffer();writeFileSync(join(f.root,'body.png'),wrong);f.image.output.sha256=sha(wrong);f.save();
  assert.throws(() => readLongformPopImages(f.root,f.dir,f.board,{local:true}), /実寸・形式/);
});
test('リポジトリ外の参照とsymlinkを拒否', async t => {
  const f=await fixture(t); f.image.output.path='../outside.png';f.save();
  assert.throws(() => readLongformPopImages(f.root,f.dir,f.board), /リポジトリ外/);
  f.image.output.path='body.png';f.save();rmSync(join(f.root,'body.png'));symlinkSync('/etc/hosts',join(f.root,'body.png'));
  assert.throws(() => readLongformPopImages(f.root,f.dir,f.board,{local:true}), /リポジトリ外/);
});

test('表紙もPOP指定したパックは旧表紙・別画像・改訂指定の片側削除を拒否', async t => {
  const f=await fixture(t);
  f.board.imageDesign.coverRevision='cover-r1';f.pop.activeCoverRevision='cover-r1';
  f.pop.revisions['cover-r1']={version:'pop-poster-v3',generation:{tool:'image_gen',prompt:'本文と同じ全面POP表紙'},output:f.image.output};f.save();
  const spec={design:'pop-poster-v3',approvedImage:{...f.image.output}};
  const saveCover=()=>writeFileSync(join(f.dir,'cover-design.json'),JSON.stringify({covers:{longform:spec}}));saveCover();
  assert.equal(readLongformPopImages(f.root,f.dir,f.board).size,1);
  spec.design='pop-v2';saveCover();assert.throws(()=>readLongformPopImages(f.root,f.dir,f.board),/旧表紙/);
  spec.design='pop-poster-v3';spec.approvedImage.sha256='a'.repeat(64);saveCover();assert.throws(()=>readLongformPopImages(f.root,f.dir,f.board),/旧表紙/);
  spec.approvedImage={...f.image.output,path:'old-cover.png'};saveCover();assert.throws(()=>readLongformPopImages(f.root,f.dir,f.board),/旧表紙/);
  delete f.board.imageDesign.coverRevision;assert.throws(()=>readLongformPopImages(f.root,f.dir,f.board),/改訂指定/);
});

test('図解主体は両側の指定と全面採用記録が必要', async t => {
  const f=await fixture(t);
  f.board.imageDesign.layout='diagram-led';
  assert.throws(()=>readLongformPopImages(f.root,f.dir,f.board),/レイアウト指定/);
  f.pop.revisions.r1.layout={mode:'diagram-led'};f.save();
  assert.throws(()=>readLongformPopImages(f.root,f.dir,f.board),/全面採用/);
  f.image.normalization={mode:'full-frame-v1',sourceSha256:f.image.generation.output.sha256};f.save();
  const img=readLongformPopImages(f.root,f.dir,f.board).get('body');
  assert.equal(img.source.sha256,f.image.generation.output.sha256);
  f.image.normalization.sourceSha256='a'.repeat(64);f.save();
  assert.throws(()=>readLongformPopImages(f.root,f.dir,f.board),/全面採用/);
});
test('一問一答のパックだけは表紙だけの画像指定を通し、本文の画像を求めない', async t => {
  const f = await fixture(t);
  const output = { path: 'cover.png', sha256: 'a'.repeat(64) };
  f.board.imageDesign = { mode: 'codex-pop', scope: 'cover', coverRevision: 'c1', layout: 'quiz' };
  delete f.pop.activeBodyRevision;
  Object.assign(f.pop, { activeCoverRevision: 'c1', revisions: { c1: { version: 'pop-poster-v3', generation: { tool: 'image_gen', prompt: '指示' }, output } } }); f.save();
  writeFileSync(join(f.dir, 'cover-design.json'), JSON.stringify({ covers: { longform: { design: 'pop-poster-v3', approvedImage: output } } }));
  assert.throws(() => readLongformPopImages(f.root, f.dir, f.board), /一致/, 'quiz.json の無い普通のパックでは本文の画像を省けない');
  writeFileSync(join(f.dir, 'quiz.json'), '{}');
  assert.equal(readLongformPopImages(f.root, f.dir, f.board).size, 0);
  delete f.board.imageDesign.coverRevision;
  assert.throws(() => readLongformPopImages(f.root, f.dir, f.board), /表紙だけ/);
});

test('実画面の実演だけは表紙だけの画像指定を通し、撮影記録が欠ければ止める', async t => {
  const f = await fixture(t);
  const output = { path: 'cover.png', sha256: 'a'.repeat(64) };
  const capture = { path: '/tools/x', top: { css: 'main' } };
  writeFileSync(join(f.root, 'shot.png'), f.png);
  const screen = { sceneId: 'shot', visual: { art: { type: 'screen', source: 'shot.png', capture } } };
  f.board.scenes = [{ sceneId: 'cover' }, screen, { sceneId: 'cta', visual: { art: { type: 'closing' } } }];
  f.board.imageDesign = { mode: 'codex-pop', scope: 'cover', coverRevision: 'c1', layout: 'screen-demo' };
  delete f.pop.activeBodyRevision;
  Object.assign(f.pop, { activeCoverRevision: 'c1', revisions: { c1: { version: 'pop-poster-v3', generation: { tool: 'image_gen', prompt: '指示' }, output } } });
  writeFileSync(join(f.dir, 'cover-design.json'), JSON.stringify({ covers: { longform: { design: 'pop-poster-v3', approvedImage: output } } }));
  f.save();
  assert.throws(() => readLongformPopImages(f.root, f.dir, f.board), /撮影記録/);
  f.pop.screenCaptures = { shot: { path: capture.path, source: 'shot.png', captureSha256: screenCaptureHash(capture), sha256: sha(f.png) } }; f.save();
  assert.equal(readLongformPopImages(f.root, f.dir, f.board, { local: true }).size, 0);
  writeFileSync(join(f.root, 'shot.png'), 'x');
  assert.throws(() => readLongformPopImages(f.root, f.dir, f.board, { local: true }), /sha と違う/);
  const moved = structuredClone(f.board); moved.scenes[1].visual.art.capture.path = '/tools/y';
  assert.throws(() => readLongformPopImages(f.root, f.dir, moved), /撮影記録/);
});
test('普通のパックは実画面の例外を使えない', async t => {
  const f = await fixture(t);
  f.board.imageDesign = { mode: 'codex-pop', scope: 'cover', coverRevision: 'c1', layout: 'screen-demo' };
  delete f.pop.activeBodyRevision; f.save();
  assert.throws(() => readLongformPopImages(f.root, f.dir, f.board), /一致/);
  const screen = { visual: { art: { type: 'screen' } } }, closing = { visual: { art: { type: 'closing' } } }, plain = { visual: { kind: 'points' } };
  assert.equal(isScreenDemoBoard({ scenes: [{}, screen, closing] }), true);
  for (const scenes of [[{}, plain], [{}, screen, plain, closing], [{}, closing], [{}, closing, screen]]) assert.equal(isScreenDemoBoard({ scenes }), false);
});
