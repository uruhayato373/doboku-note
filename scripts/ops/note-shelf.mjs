#!/usr/bin/env node
/** 公開索引と収録実測から、掲載対象の単品・収録先が見つからない有料記事を抽出する。 */
import { pathToFileURL } from 'node:url';
import { noteMagazines, magazineKeyOf } from '../lib/note-catalog.mjs';
import { readDataset } from '../lib/dataset-io.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';

export function noteShelf(catalog, items, magazines) {
  const active = catalog.filter(c => c.published && !c.retiredAt && !c.shelvedAt && c.noteUrl);
  const urls = new Set(active.map(c => c.noteUrl));
  const keys = new Set(active.map(c => magazineKeyOf(c.noteUrl)).filter(Boolean));
  const included = new Set();
  const inspected = new Set();
  for (const m of magazines) {
    if (!keys.has(m.key)) continue;
    inspected.add(m.key);
    for (const n of m.notes) {
      if (!n.key) throw new Error('収録記事IDがありません');
      included.add(n.key);
    }
  }
  const paid = items.filter(i => i.pricing === 'paid');
  if (!paid.length || !active.length || inspected.size !== keys.size ||
      paid.some(i => !i.noteId || !i.noteUrl) || new Set(paid.map(i => i.noteId)).size !== paid.length) {
    throw new Error('有料記事 ' + paid.length + '件、掲載誌の照合 ' + inspected.size + '/' + keys.size + '。公開索引と収録実測を確認してください');
  }
  const missing = [];
  let direct = 0;
  let via = 0;
  for (const i of paid) {
    if (urls.has(i.noteUrl)) direct++;
    else if (included.has(i.noteId)) via++;
    else missing.push({ title: i.title, url: i.noteUrl });
  }
  return { total: items.length, paid: paid.length, inspected: inspected.size, direct, via, missing };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const index = readDataset(REPO_ROOT, 'state.note-published');
  const snapshot = readDataset(REPO_ROOT, 'note.magazines');
  const r = noteShelf(noteMagazines(REPO_ROOT), index.items, snapshot.magazines);
  console.log('公開索引', index.updatedAt, '収録実測', snapshot.fetchedAt);
  console.log('記事', r.total, '有料対象', r.paid, '掲載誌照合', r.inspected, '単品', r.direct, '収録経由', r.via, '個別確認', r.missing.length);
  for (const item of r.missing) console.log(item.url, item.title);
}
