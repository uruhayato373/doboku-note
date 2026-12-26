/**
 * x-card-render-scope.mjs — check-x-card-render が検査する X カード PNG の範囲を決める。
 *
 * 範囲は「Git が管理しうる PNG」＝追跡済み＋未追跡だが .gitignore されていないもの。
 * .gitignore 済みの PNG（`*-diagrams/img/tweet-*.png` など Drive vault 側の再生成物）は対象外。
 * ディスク上を歩くと、ignore 済み PNG があるローカルだけ「台帳に無い」で赤くなり、
 * PNG の無い CI は緑になる（DN-0259）。範囲を Git 側で決めてローカルと CI の結果を揃える。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { sha256File } from './asset-storage.mjs';

const X_CARD_DIR = 'content/sns/x';

/** `git ls-files -z` の出力を POSIX 相対パスの配列にする。 */
export function parseLsFilesZ(out) {
  return String(out).split('\0').filter(Boolean);
}

/**
 * X カード PNG として検査対象になるパスか。
 * `_archive*` は旧アカウント時代の保管物なので除く（2026-08-25: 78 枚が「台帳に無い」で error になっていた）。
 */
export function isXCardPng(rel) {
  if (!rel.startsWith(`${X_CARD_DIR}/`) || !rel.endsWith('.png')) return false;
  const segs = rel.split('/');
  if (segs.slice(0, -1).some((s) => s.startsWith('_archive'))) return false;
  return segs.includes('img');
}

/**
 * Git が管理しうる X カード PNG を列挙する。git が使えなければ ok:false（呼び出し側は検査不成立として扱う）。
 * @returns {{ok:true, pngs:string[]} | {ok:false, error:string}}
 */
export function listScopedXCardPngs(root, run = (args) => execFileSync('git', args, { cwd: root, maxBuffer: 64 * 1024 * 1024 })) {
  let out;
  try {
    out = run(['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', X_CARD_DIR]);
  } catch (error) {
    return { ok: false, error: `git ls-files に失敗: ${error.message}` };
  }
  return { ok: true, pngs: [...new Set(parseLsFilesZ(out).filter(isXCardPng))].sort() };
}

/**
 * 生成画像（POP）の PNG は gen-x-card が描かないので描画台帳に載らず、下書きの pop-image.json が制作記録になる。
 * その記録で rel を確かめる。記録が無ければ null（呼び出し側は「台帳に無い」のまま扱う）。
 * 配色は画像生成の目視で決めるためここでは見ない。見るのは実体の同一性・寸法・主題の文言・目視の結果。
 * @returns {null | {problems: string[]}}
 */
export function checkPopImageRecord(root, rel) {
  const file = join(root, dirname(dirname(rel)), 'pop-image.json');
  if (!existsSync(file)) return null;
  const record = JSON.parse(readFileSync(file, 'utf8'));
  const entry = Object.values(record.outputs ?? {}).find((o) => o?.output?.path === rel);
  if (!entry) return null;
  const problems = [];
  if (entry.output.sha256 !== sha256File(join(root, rel))) problems.push('PNG が pop-image.json の記録した画像と違う');
  if (entry.output.width !== 1200 || entry.output.height !== 675) problems.push('記録の寸法が 1200×675 でない');
  if (!entry.copy?.headline?.trim() || !entry.copy?.examLabel?.trim()) problems.push('主題か資格名の文言が空');
  if ((entry.review?.status ?? entry.review?.result) !== 'ok') problems.push('目視の結果が ok でない');
  return { problems };
}
