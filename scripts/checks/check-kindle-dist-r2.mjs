#!/usr/bin/env node
/**
 * check-kindle-dist-r2.mjs — 手元の Kindle 配布物（scripts/kindle-dist の EPUB・表紙）と R2 の控え（manifest）のずれを出す（読むだけ・外部通信なし）。
 *
 * R2 が正本で、手元はキャッシュ。手元を消す前に、手元にしか無い新しい版が無いことをこれで確かめる。
 * 分け方（sha256 が manifest と違うものだけ）:
 *   - 手元が新しい: 手元の更新時刻が manifest の verifiedAt より後 → npm run asset-offload -- --group kindle-dist --include-untracked --commit で上げる
 *   - R2 が新しい : 手元の更新時刻が verifiedAt より前 → 手元を消して npm run asset-hydrate -- --group kindle-dist で取り直す
 *   - 決まらない  : 時刻の差が 1 分以内 → 人が見る
 * 参考として、KDP に上げた版（products.json の uploaded）と一致する側も出す。
 *
 * npm run check-kindle-dist-r2 — ずれ（手元が新しい・決まらない）が 1 件でもあれば exit 1、検査 0 件は exit 2。--json で一覧を JSON で出す
 */
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { loadManifest, sha256File } from '../lib/asset-storage.mjs';
import { KINDLE_DIST_DIR, loadKindleCatalog } from '../lib/kindle-catalog.mjs';
import { classifyDistFile } from '../lib/kindle-dist-cache.mjs';

const args = parseCliArgs({ json: { type: 'boolean' } });
const manifest = loadManifest().entries;
const uploadedSha = {};
for (const b of loadKindleCatalog()) {
  for (const part of ['epub', 'cover']) {
    const file = String(b[part] ?? '').split('/').pop();
    if (file && b.uploaded?.[part]?.sha256) uploadedSha[file] = b.uploaded[part].sha256;
  }
}

const local = existsSync(KINDLE_DIST_DIR) ? readdirSync(KINDLE_DIST_DIR).filter((f) => /\.(epub|jpg)$/.test(f)) : [];
const rows = [];
for (const file of local) {
  const rel = `scripts/kindle-dist/${file}`;
  const abs = join(REPO_ROOT, rel);
  const entry = manifest[rel];
  const sha = sha256File(abs);
  const kind = classifyDistFile({ localSha: sha, localMtimeMs: statSync(abs).mtimeMs, entry });
  const up = uploadedSha[file];
  rows.push({ file, kind, kdp: !up ? '' : up === sha ? 'local' : up === entry?.sha256 ? 'r2' : 'neither' });
}
const r2Only = Object.keys(manifest).filter((k) => k.startsWith('scripts/kindle-dist/') && !local.includes(k.split('/').pop()));
const count = (k) => rows.filter((r) => r.kind === k).length;
const LABEL = { same: '一致', 'local-newer': '手元が新しい', 'r2-newer': 'R2 が新しい', unknown: '決まらない', 'not-offloaded': 'R2 に無い' };

if (args.json) console.log(JSON.stringify({ rows, r2Only }, null, 2));
else {
  console.log(`check-kindle-dist-r2: 手元 ${local.length} 件を検査（${Object.entries(LABEL).map(([k, l]) => `${l} ${count(k)}`).join('・')}）・R2 にだけある ${r2Only.length} 件`);
  for (const k of ['local-newer', 'not-offloaded', 'unknown', 'r2-newer']) {
    const list = rows.filter((r) => r.kind === k);
    if (!list.length) continue;
    console.log(`[${LABEL[k]}] ${list.length} 件`);
    for (const r of list) console.log(`  ${r.file}${r.kdp ? `（KDP に上げた版＝${r.kdp === 'local' ? '手元' : r.kdp === 'r2' ? 'R2' : 'どちらでもない'}）` : ''}`);
  }
}
process.exitCode = local.length === 0 ? 2 : count('local-newer') + count('unknown') + count('not-offloaded') > 0 ? 1 : 0;
