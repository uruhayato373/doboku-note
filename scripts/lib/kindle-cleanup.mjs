/**
 * kindle-cleanup.mjs — サイトと note の原稿の書き方が Kindle の本文にそのまま出るのを整える（3 つのビルダーが使う）。
 * 2026-11-29 全 165 冊の本文を調べて見つけた型: MDX の注記と部品・コールアウト記法・note 向けの言い回し・二重の区切り線。
 */

/** サイト（MDX）の原稿: 注記 {/* … *\/}・レイアウトの div を外し、コールアウトの印を太字の見出しにする（純粋） */
export function cleanupMdx(md) {
  return md
    .replace(/\{\/\*[\s\S]*?\*\/\}\n?/g, '')
    .replace(/<\/?div(\s+className="[^"]*")?\s*>\n?/g, '')
    .replace(/この記事|本記事|当記事/g, '本章')
    .replace(/^>[ \t]*\[!\w+\][-+]?[ \t]*(.*)$/gm, (_, title) => (title ? `> **${title}**` : '>'))
}

/** note の原稿: 「記事」「マガジン」を本の言い方にする。有料マガジンへ誘う行は落とす（純粋） */
export function cleanupNote(md) {
  return md
    .split('\n')
    .filter((l) => !/有料マガジン|の収録記事です/.test(l))
    .join('\n')
    .replace(/本マガジンでの収録記事/g, '本書の収録章')
    .replace(/本マガジン/g, '本書')
    .replace(/本記事の構成/g, '本章の構成')
    .replace(/本記事|この記事|当記事/g, '本章')
}

/** 続く区切り線を 1 本にする（XHTML・純粋） */
export const collapseRules = (html) => html.replace(/(<hr\/>\s*){2,}/g, '<hr/>\n')
