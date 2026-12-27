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

/**
 * 題名を「途中で折らない語」とそれ以外に分ける。題名は word-break: auto-phrase で文節ごとに折るが、
 * 「総合技術監理部門」「マネジメントシステム」のような長い複合語が 1 行に入らないと、ブラウザは語の途中（部／門・システ／ム）で折る。
 * 語だけを white-space: nowrap にすると、そのときも語の切れ目で折れる。1 行に入らない長さの語（11 文字以上）と、ひらがなだけの語（助詞。前の語から離して折れるようにする）は対象にしない。
 */
export function titleWords(text: string): readonly { readonly text: string; readonly keep: boolean }[] {
  const out: { text: string; keep: boolean }[] = [];
  for (const { segment, isWordLike } of new Intl.Segmenter('ja', { granularity: 'word' }).segment(text)) {
    const keep = Boolean(isWordLike) && segment.length >= 2 && segment.length <= 10 && !/^[ぁ-ん]+$/.test(segment);
    const last = out[out.length - 1];
    if (!keep && last && !last.keep) last.text += segment;
    else out.push({ text: segment, keep });
  }
  return out;
}
