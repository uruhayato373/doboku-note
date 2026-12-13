// mdx-details-braces.mjs — <details> の中の「裸の波括弧」を見つける純関数（DN-1426）。
//
// src/lib/docs.ts の preprocessMDX は、行頭が <タグ の行で inJsxBlock に入り、次に行頭が </タグ の行まで
// 波括弧をエスケープしない。<details> の解答・解説はこの区間に入るため、`{2, 4, 1, 3}` と書くと
// MDX がカンマ式として評価して最後の値だけが表示される（`{Red, Green}` は ReferenceError でビルド失敗）。
// ここでは preprocessMDX の状態遷移を写し、「<details> の内側」かつ「前処理がエスケープしない行」の
// 散文に残る波括弧だけを返す。コードフェンス・インラインコード・KaTeX・JSX タグ（属性の式）・
// MDX コメントは除く。

const stripCodeSpans = (s) => s.replace(/(`+)[^`]*?\1/g, (m) => ' '.repeat(m.length));
const stripInlineMath = (s) => s.replace(/\$[^$]*\$/g, (m) => ' '.repeat(m.length));

// JSX タグ（属性の { } は意図した式）を、複数行に渡るものも含めて除く。
// st = { inTag, depth, quote } を行をまたいで持ち回る。タグの外に残った文字列だけを返す。
function maskTags(line, st) {
  let out = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (st.inTag) {
      if (st.quote) { if (c === st.quote) st.quote = ''; }
      else if (c === '"' || c === "'" || (c === '`' && st.depth > 0)) st.quote = c;
      else if (c === '{') st.depth++;
      else if (c === '}') st.depth = Math.max(0, st.depth - 1);
      else if (c === '>' && st.depth === 0) st.inTag = false;
      out += ' ';
    } else if (c === '<' && /[a-zA-Z/]/.test(line[i + 1] || '')) {
      st.inTag = true; st.depth = 0; st.quote = '';
      out += ' ';
    } else out += c;
  }
  return out;
}

/**
 * @param {string[]} lines
 * @returns {{ line: number, text: string, braces: string }[]} line は 1 始まり
 */
export function findDetailsBareBraces(lines) {
  // preprocessMDX は前処理で {/* */} と HTML コメントを消す。行数を保って同じ扱いにする
  const blank = (m) => m.replace(/[^\n]/g, ' ');
  const src = lines.join('\n').replace(/\{\/\*[\s\S]*?\*\/\}/g, blank).replace(/<!--[\s\S]*?-->/g, blank).split('\n');

  const hits = [];
  let inCode = false;
  let inMath = false;
  let inJsx = false;
  let detailsDepth = 0;
  const tag = { inTag: false, depth: 0, quote: '' }; // 複数行に渡る JSX タグ

  for (let i = 0; i < src.length; i++) {
    const line = src[i];
    if (!line) continue;
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) { inCode = !inCode; continue; }
    if (trimmed === '$$') { inMath = !inMath; continue; }
    if (inCode || inMath) continue;

    // details の開閉（同一行で開閉する <details>…</details> は深さを変えない）
    const opens = (line.match(/<details\b/g) || []).length;
    const closes = (line.match(/<\/details>/g) || []).length;
    const insideBefore = detailsDepth > 0;
    detailsDepth = Math.max(0, detailsDepth + opens - closes);

    // preprocessMDX の inJsxBlock 状態遷移を写す
    let escaped; // true = 前処理がこの行を素通りさせる（エスケープされない）
    if (/^\s*<[a-zA-Z]/.test(line)) {
      escaped = false;
      if (!/\/>\s*$/.test(line) && !/>.*<\/[a-zA-Z]/.test(line)) inJsx = true;
    } else if (inJsx) {
      escaped = false;
      if (/^\s*\/>/.test(trimmed) || /^\s*<\/[a-zA-Z]/.test(line)) inJsx = false;
    } else {
      escaped = true;
    }

    // 行頭が <タグ> の行でも、タグの外に散文が続くことがある（<summary>…{x}…</summary>・<li>…）。
    // 前処理は行頭タグの行を素通りさせるので、details の内側ならタグ除去後の散文を検査する。
    // 前処理がエスケープする行（escaped）は安全なので対象外。
    const base = tag.inTag ? line : stripInlineMath(stripCodeSpans(line));
    const prose = maskTags(base, tag); // 状態（複数行タグ）は escaped でも進める
    if (escaped) continue;
    if (!(insideBefore || detailsDepth > 0 || opens > 0)) continue;

    const m = prose.match(/[{}]/g);
    if (m) hits.push({ line: i + 1, text: lines[i], braces: m.join('') });
  }
  return hits;
}
