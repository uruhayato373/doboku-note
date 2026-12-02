/**
 * figure-text-measure.mjs — 図の中の文字の高さを OCR（tesseract）で測る（サイトと Kindle の表示幅の台帳が共有）。
 * Mac の手元専用（tesseract・identify が要る。CI では回さない）。
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { SITE_CONTENT_ROOT } from './repository-paths.mjs'
import { R2_PUBLIC_ORIGIN } from './site-identity.mjs'

const MIN_CONF = 60

/** 画像を PNG にして返す（手元に無ければ R2 から取る）。取れなければ null。SVG は 2 倍の解像度で描く */
export async function figureToPng(src, dir) {
  const local = join(SITE_CONTENT_ROOT, src.replace(/^\/posts\//, ''))
  const png = join(dir, 'fig.png')
  try {
    const buf = existsSync(local) ? readFileSync(local) : execFileSync('curl', ['-sfL', '--max-time', '20', `${R2_PUBLIC_ORIGIN}${src}`], { maxBuffer: 64 * 1024 * 1024 })
    await sharp(buf, src.endsWith('.svg') ? { density: 144 } : undefined).flatten({ background: '#ffffff' }).png().toFile(png)
    return png
  } catch {
    return null
  }
}

/** 図の幅・読めた文字の数・大きい方の文字の高さ（上から 1 割＝90 パーセンタイル） */
export function measureFigureText(png) {
  const width = Number(execFileSync('identify', ['-format', '%w', png], { encoding: 'utf8' }))
  const tsv = execFileSync('tesseract', [png, 'stdout', '-l', 'jpn+eng', '--psm', '11', 'tsv'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  const words = tsv.split('\n').slice(1).map((line) => line.split('\t'))
    .filter((c) => c.length >= 12 && c[11].trim() && Number(c[10]) >= MIN_CONF)
    .map((c) => ({ text: c[11].trim(), height: Number(c[9]) }))
  const heights = words.map((w) => w.height).sort((a, b) => a - b)
  return { width, words, boxes: heights.length, large: heights.length ? heights[Math.min(heights.length - 1, Math.floor(heights.length * 0.9))] : 0 }
}
