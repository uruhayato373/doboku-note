// tests/video-publication-check.test.mjs
//
// check-video-publication（DN-0110 Phase 3 の最終ゲート）が
// 「照合していないのに published のまま」を確実に赤くするかを固定する。
//
// 一番危険なのは、公開済みなのに一度も実査しておらず、それでも緑が出続ける状態。
// state（台帳の代わり）を差し替えたミニ環境で CLI を実行し、exit code と検出コードを検証する。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import process from 'node:process';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

/**
 * scripts/ と .claude/config を持つ最小環境を作り、state と record を差し替えて CLI を走らせる。
 * （CLI は自分の場所からリポジトリルートを決めるので、scripts をコピーした先が root になる）
 */
function runCheck({ state, record, args = [] }) {
  const root = mkdtempSync(join(tmpdir(), 'vp-'));
  try {
    mkdirSync(join(root, 'scripts', 'lib'), { recursive: true });
    mkdirSync(join(root, 'scripts', 'checks'), { recursive: true });
    mkdirSync(join(root, '.claude', 'config'), { recursive: true });
    mkdirSync(join(root, '.claude', 'state'), { recursive: true });
    cpSync(join(ROOT, 'scripts', 'checks', 'check-video-publication.mjs'), join(root, 'scripts', 'checks', 'check-video-publication.mjs'));
    // datasets.mjs＝記録の置き場と鮮度の台帳（依存ゼロ・2026-10-10 から台帳で引く）
    for (const lib of ['video-content-check.mjs', 'longform-pop-images.mjs', 'content-lifecycle.mjs', 'utm-channels.mjs', 'video-compilation.mjs', 'json-io.mjs', 'datasets.mjs', 'dataset-writers.mjs', 'fs-walk.mjs', 'posix-path.mjs', 'regexp-escape.mjs', 'repository-paths.mjs']) {
      cpSync(join(ROOT, 'scripts', 'lib', lib), join(root, 'scripts', 'lib', lib));
    }
    cpSync(join(ROOT, 'config', 'video-content.json'), join(root, 'config', 'video-content.json'));
    cpSync(join(ROOT, 'config', 'utm-templates.json'), join(root, 'config', 'utm-templates.json'));
    // 本物の loadVideoState は content/registry を読む。ミニ環境では台帳の代わりに差し替えた state を返す入口だけを置く
    writeFileSync(join(root, '.claude', 'state', 'test-video-state.json'), JSON.stringify(state));
    writeFileSync(
      join(root, 'scripts', 'lib', 'registry-video-state.mjs'),
      "import { readFileSync } from 'node:fs';\nimport { join } from 'node:path';\n"
        + "export const loadVideoState = (root) => JSON.parse(readFileSync(join(root, '.claude', 'state', 'test-video-state.json'), 'utf8'));\n",
    );
    if (record) {
      writeFileSync(join(root, '.claude', 'state', 'video-publication-verify.json'), JSON.stringify(record));
    }
    let status = 0;
    let stdout = '';
    try {
      stdout = execFileSync(process.execPath, [join(root, 'scripts', 'checks', 'check-video-publication.mjs'), '--json', ...args], {
        encoding: 'utf8',
      });
    } catch (e) {
      status = e.status ?? 1;
      stdout = e.stdout ?? '';
    }
    return { status, result: JSON.parse(stdout) };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const publishedState = {
  schemaVersion: 1,
  packs: {
    'demo-pack': {
      derivatives: {
        longform: { status: 'published', videoId: 'VID1', approvedBy: 'user' },
        shorts: [{ status: 'published', videoId: 'VID2', relatedVideoId: 'VID1', approvedBy: 'user' }],
      },
    },
  },
};

test('公開前（対象0件）は PASS だが、対象数を明示する', () => {
  const { status, result } = runCheck({
    state: { schemaVersion: 1, packs: { p: { derivatives: { longform: { status: 'draft' } } } } },
  });
  assert.equal(status, 0);
  assert.equal(result.targets, 0);
  assert.deepEqual(result.issues, []);
});

test('公開済みなのに照合記録が無い → V01 で FAIL（最も危険な偽の緑を止める）', () => {
  const { status, result } = runCheck({ state: publishedState });
  assert.equal(status, 1);
  assert.equal(result.targets, 2);
  assert.ok(result.issues.some((i) => i.code === 'V01'), JSON.stringify(result.issues));
});

test('記録が対象を網羅していない → V02', () => {
  const { status, result } = runCheck({
    state: publishedState,
    record: {
      schemaVersion: 1,
      verifiedAt: new Date().toISOString(),
      checked: 1,
      findings: [],
      entries: { 'demo-pack/longform': { ok: true, problems: [] } },
    },
  });
  assert.equal(status, 1);
  assert.ok(result.issues.some((i) => i.code === 'V02' && i.message.includes('shorts')));
});

test('記録が古くても --freshness なしなら V03 を出さない（壁時計依存は ops の --freshness だけ・2026-10-11）', () => {
  const old = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { status, result } = runCheck({
    state: publishedState,
    record: {
      schemaVersion: 1,
      verifiedAt: old,
      checked: 2,
      findings: [],
      entries: {
        'demo-pack/longform': { ok: true, problems: [] },
        'demo-pack/shorts[0]': { ok: true, problems: [] },
      },
    },
  });
  assert.equal(status, 0);
  assert.ok(!result.issues.some((i) => i.code === 'V03'));
});

test('記録が古い → V03（実査が止まっているのを surface する・--freshness のとき）', () => {
  const old = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { status, result } = runCheck({
    args: ['--freshness'],
    state: publishedState,
    record: {
      schemaVersion: 1,
      verifiedAt: old,
      checked: 2,
      findings: [],
      entries: {
        'demo-pack/longform': { ok: true, problems: [] },
        'demo-pack/shorts[0]': { ok: true, problems: [] },
      },
    },
  });
  assert.equal(status, 1);
  assert.ok(result.issues.some((i) => i.code === 'V03'));
  assert.ok(result.ageDays >= 29);
});

test('記録の孤児 → V04 / 実査のドリフト → V05（--freshness のとき）', () => {
  const { status, result } = runCheck({
    args: ['--freshness'],
    state: publishedState,
    record: {
      schemaVersion: 1,
      verifiedAt: new Date().toISOString(),
      checked: 3,
      findings: [{ id: 'demo-pack/longform', code: 'cta_utm_missing', message: '概要欄に utm_campaign が無い' }],
      entries: {
        'demo-pack/longform': { ok: false, problems: [] },
        'demo-pack/shorts[0]': { ok: true, problems: [] },
        'gone-pack/longform': { ok: true, problems: [] },
      },
    },
  });
  assert.equal(status, 1);
  assert.ok(result.issues.some((i) => i.code === 'V04' && i.message.includes('gone-pack')));
  assert.ok(result.issues.some((i) => i.code === 'V05' && i.message.includes('cta_utm_missing')));
});

test('全て照合済み・新鮮・ドリフト無し → PASS', () => {
  const { status, result } = runCheck({
    state: publishedState,
    record: {
      schemaVersion: 1,
      verifiedAt: new Date().toISOString(),
      checked: 2,
      findings: [],
      entries: {
        'demo-pack/longform': { ok: true, problems: [] },
        'demo-pack/shorts[0]': { ok: true, problems: [] },
      },
    },
  });
  assert.equal(status, 0);
  assert.deepEqual(result.issues, []);
  assert.equal(result.recorded, 2);
});


test('同じ外部IDで明示停止した旧版の過去記録は孤児にせず、現役の照合数から分ける', () => {
  const state = structuredClone(publishedState);
  state.packs.old = { derivatives: { longform: { status: 'stopped', videoId: 'OLD' } } };
  const record = { verifiedAt: new Date().toISOString(), checked: 3, entries: {
    'demo-pack/longform': { videoId: 'VID1', ok: true },
    'demo-pack/shorts[0]': { videoId: 'VID2', ok: true },
    'old/longform': { videoId: 'OLD', ok: false },
  }, findings: [{ id: 'old/longform', code: 'gone', message: '削除済み' }] };
  const { status, result } = runCheck({ state, record });
  assert.equal(status, 0);
  assert.equal(result.targets, 2);
  assert.equal(result.recorded, 2);
  assert.equal(result.retiredRecorded, 1);
  record.findings.push({ id: 'demo-pack/longform', code: 'gone', message: '現役が消失' });
  assert.ok(runCheck({ state, record, args: ['--freshness'] }).result.issues.some((i) => i.code === 'V05'));
});

test('実査のドリフトは ci（--freshness なし）では落とさない（外部状態は PR の差分で直せない・DN-0791）', () => {
  const record = { schemaVersion: 1, verifiedAt: new Date().toISOString(), checked: 2, entries: {
    'demo-pack/longform': { ok: false, problems: [] },
    'demo-pack/shorts[0]': { ok: true, problems: [] },
  }, findings: [{ id: 'demo-pack/longform', code: 'gone', message: '削除/非公開' }] };
  const { status, result } = runCheck({ state: publishedState, record });
  assert.equal(status, 0);
  assert.ok(!result.issues.some((i) => i.code === 'V05'));
});

test('停止済みでも外部ID不一致・ID欠落・停止以外への後退は孤児を隠さない', () => {
  for (const derivative of [{ status: 'stopped', videoId: 'OTHER' }, { status: 'stopped' }, { status: 'draft', videoId: 'OLD' }]) {
    const state = structuredClone(publishedState);
    state.packs.old = { derivatives: { longform: derivative } };
    const record = { verifiedAt: new Date().toISOString(), checked: 3, findings: [], entries: {
      'demo-pack/longform': { videoId: 'VID1', ok: true },
      'demo-pack/shorts[0]': { videoId: 'VID2', ok: true },
      'old/longform': { videoId: 'OLD', ok: true },
    } };
    const { status, result } = runCheck({ state, record });
    assert.equal(status, 1);
    assert.equal(result.retiredRecorded, 0);
    assert.ok(result.issues.some((i) => i.code === 'V04'));
  }
});
