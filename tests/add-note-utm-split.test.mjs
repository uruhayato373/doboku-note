// add-note-utm が分割原稿（article-II1.md など）のフォルダでも UTM と utm_term を付ける（DN-1060）。
// 以前は article.md だけを探していたので、check-note-site-utm の案内どおりに回すと「no note directory matches」で落ちた。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const repo = resolve(import.meta.dirname, '..');
// 実物の content/note には書かない。並行して回る content-theme などの「全記事を分類できる」テストが
// この一時フォルダを未分類として拾い、pre-commit の unit-tests が落ちた（DN-1303）
const name = `zz-test-add-note-utm-${process.pid}`;

const article = (title) => `---
title: ${title}
utmCampaign: test-split
noteId: n0123456789ab
---

本文 https://doboku-note.com/exam/pe-construction を読む。
`;

test('分割原稿だけのフォルダで、すべての原稿に UTM と utm_term が付く', () => {
  const noteDir = mkdtempSync(join(tmpdir(), 'add-note-utm-'));
  const dir = join(noteDir, name);
  mkdirSync(dir);
  try {
    for (const f of ['article-II1.md', 'article-III.md']) writeFileSync(join(dir, f), article(f));
    const r = spawnSync(process.execPath, [join(repo, 'scripts/note/add-note-utm.mjs'), name, '--note-dir', noteDir], { cwd: repo, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!existsSync(join(repo, 'content/note', name)), '実物の content/note に一時フォルダを作らない');
    for (const f of ['article-II1.md', 'article-III.md']) {
      const body = readFileSync(join(dir, f), 'utf8');
      assert.match(body, /utm_source=note/, f);
      assert.match(body, /utm_campaign=test-split/, f);
      assert.match(body, /utm_term=n0123456789ab/, f);
      assert.match(r.stdout, new RegExp(`${name}/${f.replace('.', '\\.')}`));
    }
  } finally {
    rmSync(noteDir, { recursive: true, force: true });
  }
});
