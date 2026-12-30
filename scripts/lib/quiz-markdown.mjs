// 過去問演習データの本文（Markdown・KaTeX・記事画像）を表示用 HTML とプレーンテキストにする。
// Web 演習（scripts/build/build-quiz-data.mjs）と iOS アプリの書き出し（scripts/build/build-ios-quiz-bundle.mjs）が同じ変換を使う。
import katex from 'katex';
import { remark } from 'remark';
import remarkGfm from 'remark-gfm';
import remarkHtml from 'remark-html';

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', nbsp: ' ' };
/** 文字参照（&#65292; や &lt;）を文字に戻す。プレーンテキストとして出す所では参照のまま見えてしまう */
const decodeEntities = (s) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&(lt|gt|quot|nbsp|amp);/g, (_, name) => ENTITIES[name]);

export function stripMarkdown(value) {
  // 数式の中の不等号（$A_1 < A_2$）はタグではない。数式の外にある、タグの形のものだけを消す
  const text = String(value || '')
    .split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/)
    .map((part, i) => (i % 2 ? part : part.replace(/<\/?[A-Za-z][^>]*>/g, ' ')))
    .join('');
  return decodeEntities(text)
    .replace(/\*\*|__|`/g, '')
    .replace(/\$+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// 問題文の空欄（「より ア な構造体」のように空白で挟んだア〜コ 1 文字。段落の先頭も含む）。空白だけでは空欄に見えないので枠を付ける。
// 括弧の中（「（ ア ）」）は空欄のことも記述の記号のこともあり、括弧で見分けられるので付けない。「ア → イ」の並びと表の見出し（<th>ア</th>）も外す
const BLANK_PATTERN = /(?<![→⇒（(][ \u3000]+)(?<=[ \u3000]|<p>)([ア-コ])(?=[ \u3000])(?![ \u3000]+[→⇒）)])/gu;
// 記号のない空欄（「次の記述の、　　　　に入る語句」のように全角空白が 3 つ以上続き「に入る」「に当てはまる」が続くもの）
const EMPTY_BLANK_PATTERN = /(?<![（(])\u3000{3,}(?=に(?:入|当て|あて))/gu;
// 記事に枠つきで書いた空欄（「［ア］」「［　］に入る」「［　］の（イ）」）。演習では同じ枠（span.quiz-blank）で見せる
const FRAMED_BLANK_PATTERN = /［([ア-コ])］|［\u3000+］(?=に(?:入|当て|あて)|の[（(])/gu;

/** @param {string} value @param {{ blanks?: boolean }} [options] blanks: 問題文の空欄を枠（span.quiz-blank）にする */
export function renderQuizMarkdown(value, { blanks = false } = {}) {
  const htmlTokens = [];
  const token = (html) => {
    const key = `QUIZHTMLTOKEN${htmlTokens.length}END`;
    htmlTokens.push(html);
    return key;
  };

  // 記事に直接書いた JSX の属性（className・width={500}）は HTML の書き方にそろえる
  let source = String(value || '').trim().replace(/(<[a-z][^>]*?)>/g, (tag) => tag.replace(/className=/g, 'class=').replace(/=\{(\d+)\}/g, '="$1"'));
  source = source.replace(/<ArticleImage\s+([\s\S]*?)\/>/g, (_, props) => {
    const src = (props.match(/src="([^"]+)"/) || [])[1] || '';
    const alt = (props.match(/alt="([^"]*)"/) || [])[1] || '';
    if (!src.startsWith('/posts/')) return '';
    return token(
      `<figure class="quiz-figure"><img src="${src}" alt="${alt.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" loading="lazy" /></figure>`,
    );
  });
  source = source.replace(/\$\$([\s\S]+?)\$\$/g, (_, math) =>
    token(katex.renderToString(math.trim(), { displayMode: true, throwOnError: false })),
  );
  source = source.replace(/\$([^$\n]+?)\$/g, (_, math) =>
    token(katex.renderToString(math.trim(), { displayMode: false, throwOnError: false })),
  );

  // 太字は先にタグへ直す。正誤の印を抜いた跡の空白（`**…誤り **`）や、かぎ括弧の隣（`は**「…」**が`）では remark が太字と読まず、** がそのまま画面に出る
  source = source.replace(/\*\*([^*\n]+?)\*\*/g, (_, text) => (text.trim() ? `<strong>${text.trim()}</strong>` : '')).replace(/\*\*/g, '');
  let html = String(
    remark()
      .use(remarkGfm)
      .use(remarkHtml, { sanitize: false })
      .processSync(source),
  ).trim();
  if (blanks) {
    html = html
      .replace(FRAMED_BLANK_PATTERN, (_, label) => `<span class="quiz-blank">${label ?? '\u3000'}</span>`)
      .replace(BLANK_PATTERN, '<span class="quiz-blank">$1</span>')
      .replace(EMPTY_BLANK_PATTERN, '<span class="quiz-blank">\u3000</span>');
  }
  html = html.replace(/QUIZHTMLTOKEN(\d+)END/g, (_, i) => htmlTokens[Number(i)] || '');
  return html;
}
