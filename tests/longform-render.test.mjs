// tests/longform-render.test.mjs
//
// 16:9 通常動画レンダラー（DN-0110 Phase 1）の純粋ロジックの単体テスト。
// satori/ffmpeg には依存しない（ASS 生成・折返し・scene ノード・palette 解決）。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  LONGFORM_W, LONGFORM_H, EXAM_TO_PALETTE,
  wrapJp, buildLongformAss, buildSceneNode, planLongformRender,
} from '../scripts/lib/longform-render.mjs';
import { resolveExam } from '../scripts/sns/lib/exam-palette.mjs';

const SCENES = [
  { sceneId: 'hook', start: 0, end: 20, narration: '土工は範囲が広く見えるけれど、出題は用語と概念の対応が中心。', caption: '導入' },
  { sceneId: 'body', start: 20, end: 80, narration: 'い'.repeat(10), caption: '本論' },
];

test('wrapJp: 和文を maxChars で折り返す', () => {
  assert.deepEqual(wrapJp('あいうえおかき', 3), ['あいう', 'えおか', 'き']);
  assert.deepEqual(wrapJp('', 3), []);
});

test('buildLongformAss: 字幕の行頭に句読点を置かず、句読点の直後で切る（DN-0592）', () => {
  const narration = '工事概要の欄は、工事名から現場での立場までの項目を、本文と食い違わないように書きます。書いたら、1番の施工量と見比べて、この数量をこの期間で施工できるかを確かめます。';
  const rows = buildLongformAss([{ sceneId: 'a', start: 0, end: 30, narration }]).split('\n')
    .filter((l) => l.startsWith('Dialogue')).map((l) => l.split(',,0,0,0,,')[1]);
  assert.equal(rows.join(''), narration);
  assert.ok(rows.every((r) => !/^[、。]/u.test(r)), rows.join('|'));
  assert.ok(rows.includes('本文と食い違わないように書きます。書いたら、'), rows.join('|'));
});

test('buildLongformAss: 考える間の秒数は、一問一答以外の画面では字幕の帯（下端 13%）に描く', () => {
  const pos = (scene, opts) => buildLongformAss([{ sceneId: 'q', start: 0, end: 10, narration: '問いです。', thinkSec: 3, ...scene }], undefined, opts)
    .split('\n').filter((line) => line.startsWith('Dialogue: 1')).map((line) => line.match(/pos\((\d+),(\d+)\)\\fs(\d+)/).slice(1).map(Number));
  // 生成画像の画面: 図と文字は下端 13% より上にあるので、数字の上端（中心 − 大きさの半分）も帯の中に収める
  const band = pos({ visual: { kind: 'points', heading: '問い1' } });
  assert.equal(band.length, 3);
  for (const [x, y, size] of band) { assert.equal(x, LONGFORM_W / 2); assert.ok(y - size / 2 >= LONGFORM_H * 0.87 && y + size / 2 <= LONGFORM_H); }
  // 一問一答の画面と、版 2 までの描画は元の位置のまま（描画済みの字幕と一致させる）
  assert.deepEqual(pos({ visual: { kind: 'quiz' } })[0], [960, 795, 190]);
  assert.deepEqual(pos({ visual: { kind: 'points', heading: '問い1' } }, { subtitleVersion: 2 })[0], [960, 795, 190]);
});

test('buildLongformAss: PlayRes 1920×1080・設計尺で連続タイミング', () => {
  const ass = buildLongformAss(SCENES);
  assert.ok(ass.includes(`PlayResX: ${LONGFORM_W}`));
  assert.ok(ass.includes(`PlayResY: ${LONGFORM_H}`));
  assert.ok(ass.includes('Dialogue: 0,0:00:20.00,0:01:20.00'));
  // 30字ナレーションは読点の直後で15字×2へ時間分割し、1画面に複数行を詰めない。
  assert.equal((ass.match(/^Dialogue:/gm) ?? []).length, 3);
  assert.ok(ass.includes('Dialogue: 0,0:00:00.00,0:00:10.00'));
  assert.ok(ass.includes('Dialogue: 0,0:00:10.00,0:00:20.00'));
  assert.ok(!ass.includes('\\N'));
});

test('buildLongformAss: wav 実測 durations が設計尺を上書きする', () => {
  const ass = buildLongformAss(SCENES, [12.5, 33.0]);
  assert.ok(ass.includes('Dialogue: 0,0:00:00.00,0:00:06.25'));
  assert.ok(ass.includes('Dialogue: 0,0:00:06.25,0:00:12.50'));
  assert.ok(ass.includes('Dialogue: 0,0:00:12.50,0:00:45.50'));
});

test('buildSceneNode: points 既定で見出しと箇条書きを含む', () => {
  const theme = { base: '#1E73C8', deep: '#155293', accent: '#16365C', label: '1級土木施工管理技士' };
  const node = buildSceneNode(
    { sceneId: 's', start: 0, end: 10, narration: 'n', visual: { heading: '見出しテスト', items: ['項目A', '項目B'] } },
    { theme, packTitle: 'タイトル' },
  );
  const flat = JSON.stringify(node);
  assert.ok(flat.includes('見出しテスト'));
  assert.ok(flat.includes('項目A') && flat.includes('項目B'));
  assert.ok(flat.includes('1級土木施工管理技士'));
  assert.ok(flat.includes(`${LONGFORM_W}px`));
});

test('buildSceneNode: cover は deep 背景の中央レイアウト', () => {
  const theme = { base: '#16365C', deep: '#0E2645', accent: '#1E73C8', label: '技術士（総合技術監理部門）' };
  const node = buildSceneNode(
    { sceneId: 'cover', start: 0, end: 10, narration: 'n', visual: { kind: 'cover', heading: 'カバー見出し' } },
    { theme, packTitle: 'タイトル' },
  );
  const flat = JSON.stringify(node);
  assert.ok(flat.includes('カバー見出し'));
  assert.ok(flat.includes('#0E2645'));
});

test('buildSceneNode: 長い cover 見出しは1行を維持して縮小する', () => {
  const theme = { base: '#16365C', deep: '#0E2645', accent: '#1E73C8', label: '技術士（総合技術監理部門）' };
  const node = buildSceneNode(
    { sceneId: 'cover', start: 0, end: 10, narration: 'n', visual: { kind: 'cover', heading: '総監記述式　設問の役割を取り違えない読み方' } },
    { theme, packTitle: 'タイトル' },
  );
  const flat = JSON.stringify(node);
  assert.ok(flat.includes('"fontSize":68'));
  assert.ok(flat.includes('"whiteSpace":"nowrap"'));
});

test('buildSceneNode: figure は既存画像と要点を左右配置する', () => {
  const theme = { base: '#16365C', deep: '#0E2645', accent: '#1E73C8', label: '技術士' };
  const node = buildSceneNode(
    { sceneId: 'pairs', visual: { kind: 'figure', heading: '頻出ペア', items: ['経済性×安全'] } },
    { theme, packTitle: 'トレードオフ', assetDataUri: 'data:image/png;base64,iVBORw0KGgo=' },
  );
  const flat = JSON.stringify(node);
  assert.ok(flat.includes('data:image/png;base64,iVBORw0KGgo='));
  assert.ok(flat.includes('"type":"img"'));
  assert.ok(flat.includes('頻出ペア'));
  assert.ok(flat.includes('経済性×安全'));
  assert.ok(flat.includes('objectFit'));
});

test('planLongformRender: exam→palette 解決と format ガード', () => {
  const manifest = { exam: 'civil-construction-1', title: 't', packId: 'p' };
  const plan = planLongformRender(manifest, { format: 'longform-16x9', scenes: SCENES }, resolveExam);
  assert.equal(plan.theme.base, '#1E73C8');
  assert.equal(plan.theme.label, '1級土木施工管理技士');
  assert.throws(
    () => planLongformRender(manifest, { format: 'vertical-9x16', scenes: SCENES }, resolveExam),
    /longform-16x9 専用/,
  );
});

test('EXAM_TO_PALETTE: config の examEnum を全てカバーする', () => {
  const config = JSON.parse(
    readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../config/video-content.json'), 'utf8'),
  );
  for (const exam of config.manifest.examEnum) {
    assert.ok(EXAM_TO_PALETTE[exam], `palette 未定義の exam: ${exam}`);
    assert.ok(resolveExam(EXAM_TO_PALETTE[exam]).base, `palette 解決不能: ${exam}`);
  }
});

test('表紙の字幕だけを上へ移し、後続場面の既定位置・音声時刻は保持する', () => {
  const scenes = [
    { sceneId: 'cover', start: 0, end: 3, narration: '総監記述式。', subtitleMarginV: 180 },
    { sceneId: 'body', start: 3, end: 15, narration: '当年度の条件を確認します。' },
  ];
  const lines = buildLongformAss(scenes, [1.5, 8]).split('\n').filter(l => l.startsWith('Dialogue:'));
  assert.deepEqual(lines, [
    'Dialogue: 0,0:00:00.00,0:00:01.50,Default,,0,0,180,,総監記述式。',
    'Dialogue: 0,0:00:01.50,0:00:09.50,Default,,0,0,0,,当年度の条件を確認します。',
  ]);
});

test('字幕を画面外へ出す余白・ASSへ混入する非数値を拒否する', () => {
  for (const margin of [-1, 0, 1080, 1.5, '180,,不正']) {
    assert.throws(() => buildLongformAss([{ ...SCENES[0], subtitleMarginV: margin }]), /subtitleMarginV/);
  }
});
