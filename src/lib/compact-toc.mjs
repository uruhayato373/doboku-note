/**
 * 右の欄の追従ブロックの目次（このページの現在地）で、現在地の周りの何行を出すかを決める。
 * どこを読んでいても行数を同じにする。行数が変わると目次の高さが変わり、下の広告の枠がスクロールのたびに上下し
 * （PC の表示ずれ CLS の主因・2026-12-26）、画面に収まらなくなった時点で追従も外れて大きく飛ぶため。
 */
export const COMPACT_ROWS = 5;

/**
 * @template {{ heading: { id: string }, children: { id: string }[] }} G
 * @param {G[]} groups 見出しのまとまり（H2 と、その下の見出し）
 * @param {string} activeId 現在地の見出しの id（まだ無ければ空）
 * @param {number} rows 出す行数
 * @returns {{ groups: G[], rows: number }} 出す見出しと、このページで取りうる最大の行数（高さの確保に使う）
 */
export function compactToc(groups, activeId, rows = COMPACT_ROWS) {
  const at = Math.max(0, groups.findIndex((g) => g.heading.id === activeId || g.children.some((c) => c.id === activeId)));
  // 開くのは現在地の章だけ。行を 1 本の並びにして、現在地が真ん中に来る窓を取る
  const flat = groups.flatMap((g, i) => [{ g: i, c: -1 }, ...(i === at ? g.children.map((_, c) => ({ g: i, c })) : [])]);
  const activeChild = groups[at]?.children.findIndex((c) => c.id === activeId) ?? -1;
  const center = flat.findIndex((r) => r.g === at && r.c === activeChild);
  const start = Math.min(Math.max(0, center - Math.floor(rows / 2)), Math.max(0, flat.length - rows));
  const shown = flat.slice(start, start + rows);
  // 章の見出しが窓の上に外れたら、先頭の行を章の見出しにする（小見出しだけを出さない）
  if (shown[0]?.c >= 0) shown[0] = { g: at, c: -1 };
  const out = [];
  for (const row of shown) {
    if (row.c < 0) out.push({ ...groups[row.g], children: [] });
    else out.at(-1).children.push(groups[row.g].children[row.c]);
  }
  const most = groups.reduce((max, g) => Math.max(max, groups.length + g.children.length), 0);
  return { groups: out, rows: Math.min(rows, most) };
}
