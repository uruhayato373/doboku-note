/**
 * 狭いタイルの日本語の名前を、語の途中で折らないための区切り（2026-12-21 表示監査）。
 * Intl.Segmenter の語に分け、1 文字の語（「別」「問」「の」など）と、「令和3〜7年度」の「〜」の後は前の語へつなぐ。
 * 描画側は区切りの間に <wbr> を置き、word-break: keep-all で区切り以外では折らない（サーバー描画で決まる・JS を持ち込まない）。
 */
export function phraseSegments(text: string): string[] {
  const segmenter = new Intl.Segmenter('ja', { granularity: 'word' });
  const out: string[] = [];
  for (const { segment } of segmenter.segment(text)) {
    if (out.length && ([...segment].length === 1 || /[〜～]$/.test(out[out.length - 1]!))) out[out.length - 1] += segment;
    else out.push(segment);
  }
  return out;
}
