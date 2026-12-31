/** 2プロジェクトのログイン表示。指定した列だけを出力し、端末の制御文字を除く。 */
const clean = value => typeof value === 'string' ? value.replace(/\p{Cc}/gu, ' ').trim() || '不明' : '不明';
const tri = (value, yes, no) => value === true ? yes : value === false ? no : '不明';
const width = s => [...s].reduce((n, c) => n + (c.codePointAt(0) > 126 ? 2 : 1), 0);

export function formatOverview(groups) {
  let checked = 0;
  let missing = 0;
  const lines = [];
  for (const { project, rows } of groups) {
    if (!Array.isArray(rows)) {
      missing++;
      lines.push(`■ ${project}　未取得`);
      continue;
    }
    checked += rows.length;
    lines.push(`■ ${project}　${rows.length}件`);
    if (!rows.length) continue;
    const table = [['サービス', '登録', '自動', '保存状態', '次の操作'], ...rows.map(r => [
      clean(r.service), tri(r.registered, 'あり', 'なし'), tri(r.automatic, '可', '不可'), clean(r.state), clean(r.next),
    ])];
    const widths = table[0].map((_, i) => Math.max(...table.map(row => width(row[i]))));
    for (const row of table) lines.push('  ' + row.map((c, i) => c + ' '.repeat(widths[i] - width(c))).join('  ').trimEnd());
  }
  return [`ログイン状態　対象 ${groups.length} プロジェクト / 実検査 ${checked} 件 / 未取得 ${missing}（期限は目安）`, ...lines].join('\n');
}
