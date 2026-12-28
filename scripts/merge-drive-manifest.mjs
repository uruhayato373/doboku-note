#!/usr/bin/env node
/**
 * merge-drive-manifest.mjs — 素材の保管台帳 .claude/state/assets/drive-manifest.json 用の git merge driver（DN-1571）。
 *
 * なぜ: 毎日の自動保存が develop の台帳へ数千件を足すので、動画の PR は同じ場所で毎回衝突した（2026-12-28・4,392 件）。
 * 使い方（git が呼ぶ）: node scripts/merge-drive-manifest.mjs %O %A %B（%A が結果の書き先）
 * 規則は scripts/lib/publish-sync.mjs の mergeDriveManifests（publish の pull と同じ実装）。中身が食い違う行があれば
 * 何も書かず exit 1 で、通常の衝突として止める。登録は scripts/install-pre-commit.mjs、対象は .gitattributes。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { serializeDriveManifest } from './lib/drive-vault.mjs';
import { parseJson } from './lib/json-io.mjs';
import { mergeDriveManifests } from './lib/publish-sync.mjs';

const [base, ours, theirs] = process.argv.slice(2);
try {
  if (!base || !ours || !theirs) throw new Error('使い方: node scripts/merge-drive-manifest.mjs <base> <ours> <theirs>');
  const read = (path, name) => { const text = readFileSync(path, 'utf8'); return text.trim() ? parseJson(text, name) : null; };
  const [o, a, b] = [read(base, 'base'), read(ours, 'ours'), read(theirs, 'theirs')];
  if (!a?.entries || !b?.entries) throw new Error('entries の無い台帳がある');
  writeFileSync(ours, serializeDriveManifest(mergeDriveManifests(o, a, b)));
} catch (e) {
  console.error(`merge-drive-manifest: ${e.message}。手で解消する`);
  process.exitCode = 1;
}
