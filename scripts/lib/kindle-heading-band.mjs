/**
 * kindle-heading-band.mjs — Kindle の本の章・節の見出しを、資格の色の帯にする CSS（3 つのビルダーが共有）。
 * 2026-11-29 運営者の指示。毎ページの固定の帯はリフロー型では置けないので、見出しに帯を付ける。
 * 色は note・表紙と同じ資格の色（design-tokens の note-cover-tokens.json）。文字色と地色は必ず両方指定する
 * （夜間表示で片方だけ反転して読めなくなるのを避ける）。扉の題名（.cover-title）は帯にしない。
 */
import { examColors } from './image-rules.mjs'
import { loadProducts } from './product-registry.mjs'

/** 帯の下の差し色（表紙の黄色の帯に合わせる） */
export const BAND_ACCENT = '#F2B300'

/** 書籍 id の資格（台帳の qualification）。無ければ投げる（色を推測しない） */
export function kindleQualification(bookId) {
  const row = loadProducts().products.find((p) => p.channel === 'kindle' && p.catalog?.id === bookId)
  if (!row?.qualification) throw new Error(`台帳に資格が無い Kindle の本: ${bookId}`)
  return row.qualification
}

/** 見出しの帯の CSS（ビルダーの基本の CSS の後ろに足す） */
export function headingBandCss(qualification) {
  const { base } = examColors(qualification)
  return `
h1 { background: ${base}; color: #ffffff; text-align: center; padding: 0.9em 0.5em; border: 0; border-bottom: 0.3em solid ${BAND_ACCENT}; }
h2 { background: ${base}; color: #ffffff; border: 0; padding: 0.4em 0.6em; }
h1 *, h2 * { color: inherit; }
.cover-title h1 { background: transparent; color: inherit; padding: 0; border: 0; }
`
}
