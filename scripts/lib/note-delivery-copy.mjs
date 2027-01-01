/**
 * 配布版が記事直下から pdf/ に替わった記事だけを magazine-pdf.json で明示する。
 * 本数を決める記録と、実際に再添付できるファイルの検査を分ける。
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

// 本文が「PDF を配る」と約束している signature（単一真実源）。
// 元は scripts/checks/check-note-attachments.mjs のローカル定義（PROMISE_RE）。DN-0147 で
// scripts/lib/note-frontmatter.mjs の pdfPromise 判定がこれより狭い `/PDF/ && /(ダウンロード|添付|配布)/`
// を独自実装しており、「印刷用PDF」のような言い回しを拾えず 本文再公開の
// pdfReady/pdfMissing 判定を ready 側に誤らせていた（2026-08-27 実測4件）。
// 「印刷用PDF」は**半角スペース入りの表記も実在する**（2026-08-18 実測: なし 413 / あり 136）。
// 日本語と欧文の間に空白を入れる組版慣習によるもので、総監模範論文 77 本はすべてこの形。
// npm ci をしない ops-audit.yml の check-note-delivery-due も間接に読むので、gray-matter を使わないここに置く。
export const PDF_PROMISE_RE = /(印刷用[ 　]?PDF|末尾に添付|記事末尾に添付|添付しています|PDF[^\n]{0,24}(ダウンロード|添付)|ダウンロードできます)/;

const specs = new Map();
const sha = /^[a-f0-9]{64}$/;
export function deliveryCopy(article, root = process.cwd()) {
  const file = resolve(root, article);
  const base = resolve(root, 'content/note');
  if (!file.startsWith(base + sep)) return null;
  for (let dir = dirname(file); dir !== base; dir = dirname(dir)) {
    const path = join(dir, 'magazine-pdf.json');
    if (!existsSync(path)) continue;
    if (!specs.has(path)) specs.set(path, JSON.parse(readFileSync(path, 'utf8')));
    const spec = specs.get(path);
    const rows = (spec.articles ?? []).filter(a => a.src === relative(dir, file).split(sep).join('/'));
    const row = rows.find(a => a.deliveryCopy);
    if (!row) return null;
    const { sha256, previousSha256 } = row.deliveryCopy;
    if (rows.length !== 1 || resolve(root, spec.srcDir) !== dir || !row.out || /[/\\]/.test(row.out) ||
        !sha.test(sha256) || !sha.test(previousSha256) || sha256 === previousSha256) {
      throw new Error('配布版の定義が不正です ' + path + ' ' + row.src);
    }
    const name = row.out + '.pdf';
    return { name, path: join(dirname(file), 'pdf', name), previous: join(dirname(file), name), sha256, previousSha256 };
  }
  return null;
}

/**
 * magazine-pdf.json が「この記事の配布 PDF は pdf/<out>.pdf」と定めている名前（無ければ null）。
 * 台帳・手元のどちらに実体が無くても、仕様だけで「あるはずの添付」が分かる（再公開の判定が照合不能を見分ける材料）。
 */
export function expectedPdfName(article, root = process.cwd()) {
  const file = resolve(root, article);
  const base = resolve(root, 'content/note');
  if (!file.startsWith(base + sep)) return null;
  for (let dir = dirname(file); dir !== base; dir = dirname(dir)) {
    const path = join(dir, 'magazine-pdf.json');
    if (!existsSync(path)) continue;
    if (!specs.has(path)) specs.set(path, JSON.parse(readFileSync(path, 'utf8')));
    const rows = (specs.get(path).articles ?? []).filter(a => a.src === relative(dir, file).split(sep).join('/'));
    return rows.length === 1 && rows[0].out && !/[/\\]/.test(rows[0].out) ? rows[0].out + '.pdf' : null;
  }
  return null;
}

/**
 * 同じ magazine-pdf.json の別の記事が配る PDF の名前。1 つのフォルダに複数の記事があると、隣の記事の PDF も同じ置き場に並ぶ。
 * 自分の配布名が決まっている記事だけが対象（決まっていなければ、どれが自分の PDF か言えないので空）。
 */
export function siblingPdfNames(article, root = process.cwd()) {
  const own = expectedPdfName(article, root);
  if (!own) return new Set();
  const file = resolve(root, article);
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    const spec = specs.get(join(dir, 'magazine-pdf.json'));
    if (!spec) continue;
    return new Set((spec.articles ?? [])
      .filter((a) => a.out && a.out + '.pdf' !== own && dirname(resolve(dir, a.src)) === dirname(file) && resolve(dir, a.src) !== file)
      .map((a) => a.out + '.pdf'));
  }
}

export function matchesDelivery(file, expected) {
  return existsSync(file) && createHash('sha256').update(readFileSync(file)).digest('hex') === expected;
}

// 本文置換や直接添付の直前に使う。退避先の同名ファイルへはフォールバックしない。
export function deliveryProblem(copy, candidate = copy?.path) {
  if (!copy) return null;
  if (resolve(candidate) !== copy.path) return '配布先が違います。指定は pdf/' + copy.name;
  if (!matchesDelivery(copy.path, copy.sha256)) return '配布版がないか SHA-256 が不一致です ' + copy.path;
  if (existsSync(copy.previous) && !matchesDelivery(copy.previous, copy.previousSha256)) {
    return '記事直下の同名PDFが記録と異なります ' + copy.previous;
  }
  return null;
}
