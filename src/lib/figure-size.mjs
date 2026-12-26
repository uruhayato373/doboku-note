/**
 * 本文の図の実際の寸法を、ビルド時に content/site の実物から読む。
 * img に寸法が無い（SVG）・違う（既定の 800x600 のままの WebP）と、読み込んだ時に下の本文と広告が動く（2026-12-26: SVG 2,150 枚・WebP 51 枚）。
 * サーバー側（静的生成）でだけ使う。
 */
import { Buffer } from 'node:buffer';
import { closeSync, openSync, readSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';

const HEAD_BYTES = 4096;
const cache = new Map();

/** SVG の viewBox（無ければ null）。fluid は、SVG 自身が幅を持たず、置いた欄の幅いっぱいに広がる図 */
export function svgSize(text) {
  const tag = /<svg[^>]*>/u.exec(text)?.[0] ?? '';
  const box = /\sviewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/u.exec(tag);
  return box ? { width: Math.round(Number(box[1])), height: Math.round(Number(box[2])), fluid: !/\swidth=/u.test(tag) } : null;
}

/** WebP の先頭から寸法を読む（VP8X・VP8L・VP8。それ以外は null） */
export function webpSize(buf) {
  if (buf.length < 30 || buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') return null;
  const kind = buf.toString('latin1', 12, 16);
  if (kind === 'VP8X') return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
  if (kind === 'VP8L') { const bits = buf.readUInt32LE(21); return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }; }
  if (kind === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  return null;
}

/** `/posts/<資格>/<slug>/img/<名前>` の図の寸法。手元に実物が無い・読めない形式なら null */
export function figureSize(src, root = join(process.cwd(), 'content', 'site')) { // root-ok: 静的生成はリポジトリのルートで動く
  const path = /^\/posts\/([^?#]+\.(?:svg|webp))(?:[?#]|$)/u.exec(src)?.[1];
  if (!path || path.split('/').includes('..')) return null;
  const file = join(root, path);
  if (!cache.has(file)) {
    let size = null;
    try {
      const head = Buffer.alloc(HEAD_BYTES);
      const fd = openSync(file, 'r');
      try { readSync(fd, head, 0, HEAD_BYTES, 0); } finally { closeSync(fd); }
      size = path.endsWith('.svg') ? svgSize(head.toString('utf8')) : webpSize(head);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    cache.set(file, size);
  }
  return cache.get(file);
}
