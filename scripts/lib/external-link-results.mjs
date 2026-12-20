/** 外部リンクの応答を、切れたリンクと取得制限・一時障害に分ける（通信なし）。 */
import { fetchFailDominant } from './inconclusive-gate.mjs';

// URL の中の括弧は対になっていれば URL の一部（kbetsu1(1)9_2.pdf）。Markdown のリンクを閉じる ) で切る
const URL_PATTERN = /https?:\/\/(?:[^\s()（）\]"<>]|\([^\s()（）\]"<>]*\))+/g;
// 例示用に予約された名前（RFC 2606・JPRS）と、本文の「http:// や https:// で始まる」のような説明文は検査しない
const EXAMPLE_HOST = /(^|\.)example\.(com|net|org|jp|co\.jp)$|\.example$/;

/** 本文から読者が辿れる外部 URL を行番号つきで取り出す（通信なし）。skipHosts は検査しないホスト */
export function extractExternalUrlsFromText(content, skipHosts = new Set()) {
  // JSX / HTML のコメントは出典や実装のメモで、読者が辿るリンクではない
  // 1 回の置換では「<!-<!-- x -->-」のような入れ子が <!-- を残すので、変わらなくなるまで繰り返す
  let rendered = content;
  for (let prev = null; prev !== rendered;) {
    prev = rendered;
    rendered = rendered.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/<!--[\s\S]*?-->/g, '');
  }
  const lines = rendered.split('\n');
  const urls = [];
  lines.forEach((line, i) => {
    for (const match of line.matchAll(URL_PATTERN)) {
      const url = match[0].replace(/[。、']+$/, '');
      const rawHost = url.replace(/^https?:\/\//, '').split(/[/?#]/)[0];
      if (/[^\x21-\x7e]/.test(rawHost)) continue;
      let host;
      try { host = new URL(url).hostname; } catch { continue; }
      if (skipHosts.has(host) || EXAMPLE_HOST.test(host)) continue;
      urls.push({ url, line: i + 1 });
    }
  });
  return urls;
}

export function classifyExternalLink(result) {
  if (result.status === 404 || result.status === 410 || result.error === 'ENOTFOUND' || result.error === 'ENODATA') return 'broken';
  if (result.error || result.status === 403 || result.status === 429 || !result.ok) return 'inconclusive';
  return 'ok';
}

export function summarizeExternalLinks(results, target = results.length) {
  const summary = { target, checked: 0, broken: 0, inconclusive: 0, ok: 0 };
  for (const result of results) summary[classifyExternalLink(result)]++;
  summary.checked = summary.ok + summary.broken;
  summary.exitCode = summary.broken ? 1 : target === 0 || results.length < target || fetchFailDominant(summary.inconclusive, target) ? 2 : 0;
  return summary;
}
