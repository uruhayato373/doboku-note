// tests/content-lifecycle.test.mjs
//
// 共通ライフサイクル ステージ写像の単体テスト。
// 要点は「未知の値を published 側へ黙って寄せない」ことと、
// 実在するネイティブ語彙（各カタログ・state の実値）を全て写像できること。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  STAGES, STAGE_LABELS, emptyCounts, tally,
  videoStatusToStage, siteDocToStage, noteToStage, coconalaStatusToStage,
  kindleStatusToStage,
  igPackToStage, stageDetail,
} from '../scripts/lib/content-lifecycle.mjs';
import { publicationStage } from '../scripts/lib/content-registry.mjs';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';
import { loadKindleCatalog } from '../scripts/lib/kindle-catalog.mjs';

test('STAGES は進行順の 6 値で、全てにラベルがある', () => {
  assert.deepEqual(STAGES, ['planned', 'draft', 'review', 'scheduled', 'published', 'retired']);
  for (const s of STAGES) assert.ok(STAGE_LABELS[s], `ラベル欠落: ${s}`);
});

test('emptyCounts/tally: 未知ステージは unknown へ落ちる（published へ寄せない）', () => {
  const c = emptyCounts();
  assert.equal(c.published, 0);
  assert.equal(c.unknown, 0);
  tally(c, 'published');
  tally(c, null);
  tally(c, 'nonexistent-stage');
  assert.equal(c.published, 1);
  assert.equal(c.unknown, 2);
});

test('video: config の statusEnum を全て写像できる（取りこぼしゼロ）', () => {
  const config = JSON.parse(readFileSync(join(ROOT, 'config/video-content.json'), 'utf8'));
  for (const status of config.state.statusEnum) {
    const stage = videoStatusToStage(status);
    assert.ok(stage !== null, `未写像の video status: ${status}`);
    assert.ok(STAGES.includes(stage), `不正なステージ: ${status} → ${stage}`);
  }
  assert.equal(videoStatusToStage('no-such-status'), null);
});

test('video: draft は本文の有無で planned と draft に分かれる', () => {
  assert.equal(videoStatusToStage('draft', false), 'planned');
  assert.equal(videoStatusToStage('draft', true), 'draft');
  // 企画のみでも qa 以降なら planned にしない（状態が優先）
  assert.equal(videoStatusToStage('qa_passed', false), 'review');
});

test('coconala: paused は pauseReason で retired と scheduled に分かれる', () => {
  assert.equal(coconalaStatusToStage('listed'), 'published');
  assert.equal(coconalaStatusToStage('paused', 'absence'), 'scheduled');
  assert.equal(coconalaStatusToStage('paused', 'retired'), 'retired');
  assert.equal(coconalaStatusToStage('paused'), 'retired', '理由不明の休止は停止側（安全側）');
  assert.equal(coconalaStatusToStage('unknown-status'), null);
});

test('実カタログのネイティブ値を全て写像できる（coconala / kindle）', () => {
  const coconala = readFileSync(join(ROOT, 'src/lib/coconala-services.ts'), 'utf8');
  for (const m of coconala.matchAll(/^\s*status: '([a-z_]+)'/gm)) {
    assert.ok(coconalaStatusToStage(m[1], 'retired') !== null, `未写像の coconala status: ${m[1]}`);
  }
  const books = loadKindleCatalog();
  assert.ok(books.length > 0, 'Kindle の書籍が 0 冊（検査していない）');
  for (const b of books) {
    assert.ok(kindleStatusToStage(b.status) !== null, `未写像の kindle status: ${b.status}`);
  }
});

test('台帳の状態を全て写像できる（x）', () => {
  for (const s of ['draft', 'approved', 'scheduled', 'published', 'stopped']) {
    assert.ok(publicationStage(s) !== null, `未写像の x status: ${s}`);
  }
  assert.equal(publicationStage('draft-like'), null);
});

test('site / note / ig: 実体ベースの写像', () => {
  assert.equal(siteDocToStage({ published: true }), 'published');
  assert.equal(siteDocToStage({ published: false }), 'draft');
  assert.equal(siteDocToStage({ published: true, redirected: true }), 'retired');
  assert.equal(noteToStage({ published: true }), 'published');
  assert.equal(noteToStage({ published: false }), 'draft');
  assert.equal(noteToStage({ published: false, hasLiveUrl: true }), 'review');
  assert.equal(igPackToStage({ posted: { id: 'x' } }), 'published');
  assert.equal(igPackToStage({ posted: null, scheduled: true }), 'scheduled');
  assert.equal(igPackToStage({ posted: null }), 'draft');
});

test('stageDetail: 同じステージに入る状態を見分ける（ステージは変えない）', () => {
  assert.equal(kindleStatusToStage('ready'), kindleStatusToStage('in_review'));
  assert.equal(stageDetail('kindle', 'ready').label, '承認待ち');
  assert.equal(stageDetail('kindle', 'in_review').label, '審査中');
  assert.notEqual(stageDetail('kindle', 'ready').key, stageDetail('kindle', 'in_review').key);
  assert.equal(stageDetail('kindle', 'live'), null);
  assert.deepEqual(stageDetail('coconala', 'draft'), { key: 'draft', label: '下書き', attention: true });
  assert.equal(stageDetail('coconala', 'paused', 'absence').label, '休止（不在）');
  assert.equal(stageDetail('coconala', 'paused', 'retired').key, 'retired');
  // 理由の無い休止は「廃止」へ黙って寄せず、人が見る行にする
  assert.deepEqual(stageDetail('coconala', 'paused'), { key: 'paused', label: '休止（理由なし）', attention: true });
  assert.equal(stageDetail('coconala', 'listed'), null);
  assert.equal(stageDetail('note', 'draft'), null);
});
