#!/usr/bin/env node

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { readDataset } from '../lib/dataset-io.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { listFiles } from '../lib/fs-walk.mjs';
import { loadRegistry } from '../lib/content-registry.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';
import { escapeRegExp } from '../lib/regexp-escape.mjs';

const PACKS_ROOT = join(ROOT, 'content/sns/video-packs');
const DISCLOSURE = readDataset(ROOT, 'config.youtube-production-disclosure');

function withAuthorityNotice(description) {
  const marker = '【この動画の制作について】';
  const withoutOldNotice = String(description ?? '')
    .replace(new RegExp(`\\n*${escapeRegExp(marker)}\\n[^\\n]*(?:\\n[^\\n]*)?`), '')
    .trim();
  // 冒頭は主 CTA なので、表記は本文の後ろ（注意書き・音声表記・ハッシュタグの前）へ入れる（DN-0110）
  const anchor = withoutOldNotice.search(/^(?:※|音声：|#)/m);
  if (anchor < 0) return `${withoutOldNotice}\n\n${DISCLOSURE.authorityNotice}`.trim();
  const before = withoutOldNotice.slice(0, anchor).trimEnd();
  const after = withoutOldNotice.slice(anchor).trimStart();
  return `${before}\n\n${DISCLOSURE.authorityNotice}\n\n${after}`;
}

/** 書き換えてよいのは、台帳で下書き（draft）かつ最終承認の無い行だけ。台帳に無い動画は状態が分からないので触らない（DN-0110） */
export function canRewrite(publication) {
  return publication?.status === 'draft' && !publication.approval;
}

function main() {
  const commit = process.argv.includes('--commit');
  const publications = new Map(loadRegistry(ROOT).publications.map((p) => [p.id, p]));
  const count = { files: 0, checked: 0, changed: 0, protected: 0, unregistered: 0 };
  for (const path of listFiles(PACKS_ROOT, { match: (_p, name) => name === 'youtube.json' })) {
    const data = JSON.parse(readFileSync(path, 'utf8'));
    let changed = false;
    for (const item of [data.longform, ...(Array.isArray(data.shorts) ? data.shorts : [])]) {
      if (!item?.description) continue;
      const format = item === data.longform ? 'longform' : `short.${item.key}`;
      count.checked += 1;
      const next = withAuthorityNotice(item.description);
      if (next === item.description) continue;
      const publication = publications.get(`${relative(PACKS_ROOT, dirname(path))}/youtube.${format}`);
      if (!canRewrite(publication)) {
        count[publication ? 'protected' : 'unregistered'] += 1;
        continue;
      }
      item.description = next;
      changed = true;
      count.changed += 1;
    }
    if (!changed) continue;
    count.files += 1;
    if (commit) writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
  }
  console.log(`${commit ? 'updated' : 'would update'}: files=${count.files} videos=${count.changed} / 検査 ${count.checked} 本・承認済みか制作済みで除外 ${count.protected}・台帳に無く除外 ${count.unregistered}`);
  if (!count.checked) {
    console.error('検査不成立: 概要欄を 1 本も読めていない');
    process.exitCode = 1;
  }
}

if (isCliEntry(import.meta.url)) main();

export { withAuthorityNotice };
