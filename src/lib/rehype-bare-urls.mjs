/**
 * rehype: 本文に裸で書かれた URL の自動リンク（remark-gfm）を、URL の範囲だけに直す。
 * 原本の文字起こしでは URL の直後に「）」や和文が続き、`_` が `\_` と書かれる。GFM はそこまで URL に含めるので、
 * 行き先が開けず、長い 1 語として画面の右へはみ出す（2026-12-26: 基準書 66 ページ 169 本）。
 * 表示文字が URL そのもののリンクだけを直し、名前を付けたリンクには触らない。
 */
const URL_RUN = /https?:\/\/[!-;=?-~]+/gu;

/** 文字列を、文字と { url } の並びに分ける */
export function splitBareUrls(text) {
  const plain = text.replace(/\\([_*~]|$)/gu, '$1');
  const parts = [];
  let last = 0;
  for (const match of plain.matchAll(URL_RUN)) {
    let url = match[0].replace(/[.,;:!?'"\]]+$/u, '');
    while (url.endsWith(')') && url.split(')').length > url.split('(').length) url = url.slice(0, -1).replace(/[.,;:]+$/u, '');
    // 様式の見本の「http://www.・・・」のように、行き先の無い書きかけはリンクにしない
    if (!/^https?:\/\/[^/.]+\.[^/.]/u.test(url)) continue;
    if (match.index > last) parts.push(plain.slice(last, match.index));
    parts.push({ url });
    last = match.index + url.length;
  }
  if (last < plain.length) parts.push(plain.slice(last));
  return parts;
}

export default function rehypeBareUrls() {
  return (tree) => {
    const walk = (node) => {
      if (!node.children) return;
      node.children = node.children.flatMap((child) => {
        const text = child.tagName === 'a' && child.children?.length === 1 && child.children[0].type === 'text' ? child.children[0].value : '';
        if (!/^https?:\/\//u.test(text)) { walk(child); return [child]; }
        return splitBareUrls(text).map((part) => (typeof part === 'string'
          ? { type: 'text', value: part }
          : { ...child, properties: { ...child.properties, href: part.url, className: ['break-all'] }, children: [{ type: 'text', value: part.url }] }));
      });
    };
    walk(tree);
  };
}
