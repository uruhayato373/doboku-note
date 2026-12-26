/**
 * 商品の正本の全件を、資格・試験区分・次の試験日・媒体・状態で照合し、残りの順と適用外の理由を出す（H7）。
 * 価格は扱わない（正本は config/products.json）。試験日が未登録の区分は日付を推測しない。
 */

// 商品の試験区分 → exam-calendar の events の id（先にある未来の日付を使う）
const STAGE_EVENTS = { first: ['first', 'firstEarly', 'firstLate', 'exam'], second: ['second'], written: ['written', 'exam', 'cbtStart'], oral: [] };
// 商品の資格 id が試験日程の id と違うもの
const CALENDAR_ALIAS = { 'civil-construction-1-2': 'civil-construction-1', 'pipe-work': 'pipe-work-1' };

/** 販売の状態と、適用外にする理由（適用外でなければ null） */
export function productState(product) {
  const c = product.catalog ?? {};
  const state = (label, excluded = null) => ({ label, excluded });
  if (product.channel === 'note') {
    if (c.retiredAt) return state('退役', '退役した商品');
    if (c.shelvedAt) return state('棚から外した', '売り場の棚から外した');
    return c.published === false ? state('未公開') : state('販売中');
  }
  if (product.channel === 'coconala') {
    if (c.status === 'listed') return state('販売中');
    if (c.resumeOn) return state('休止（再開予定あり）');
    if (c.archivedAt || c.pauseReason === 'retired') return state('終了', '出品を終えた');
    return state('休止');
  }
  if (c.status === 'live') return state('販売中');
  if (c.supersededBy) return state('後継版あり', '後継版へ置き換えた');
  if (c.status === 'unpublished') return state('販売停止', 'KDP の出版を止めた');
  return state(c.status === 'in_review' ? '審査中' : '未発売');
}

export function nextExamDate(calendar, qualification, stage, today) {
  const events = calendar?.exams?.[CALENDAR_ALIAS[qualification] ?? qualification]?.events ?? {};
  return (STAGE_EVENTS[stage] ?? []).map((id) => events[id]?.date).filter((d) => d && d >= today).sort()[0] ?? null;
}

const NEXT_ACTION = {
  販売中: '来季の版の改訂と案内の切り替え',
  未公開: '公開するか見送るかを決める',
  未発売: '出版の順番を決める',
  審査中: '審査の結果を確かめる',
  休止: '再開するかを決める',
  '休止（再開予定あり）': '予定日に再開する',
};

/** 全商品を 1 行ずつ。remaining は次の試験日の近い順（日程未登録は後ろ）、同じ日は重点資格を先に */
export function lineupGaps({ products, calendar, priority = [], today }) {
  const rows = (products ?? []).map((p) => {
    const { label, excluded } = productState(p);
    return {
      id: p.id, channel: p.channel, qualification: p.qualification, stage: p.stage, media: `${p.channel}・${p.tier}`,
      state: label, nextExam: nextExamDate(calendar, p.qualification, p.stage, today),
      excluded, action: excluded ? null : NEXT_ACTION[label],
    };
  });
  const rank = (q) => { const i = priority.indexOf(q); return i < 0 ? priority.length : i; };
  const remaining = rows.filter((r) => !r.excluded).sort((a, b) =>
    (a.nextExam ?? '9999').localeCompare(b.nextExam ?? '9999') || rank(a.qualification) - rank(b.qualification)
    || `${a.qualification}/${a.stage}/${a.id}`.localeCompare(`${b.qualification}/${b.stage}/${b.id}`));
  return { total: rows.length, rows, remaining, excluded: rows.filter((r) => r.excluded) };
}

const tally = (rows, key) => rows.reduce((m, r) => m.set(key(r), (m.get(key(r)) ?? 0) + 1), new Map());
const counts = (rows) => [...tally(rows, (r) => `${r.channel} ${r.state}`)].map(([k, n]) => `${k} ${n}`).join('・');

export function renderLineupGaps(result, { today, all = false }) {
  const groups = new Map();
  for (const r of result.remaining) {
    const key = `${r.nextExam ?? '未登録'}|${r.qualification}|${r.stage}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const L = [`# 商品の照合表（${today}・商品台帳の全 ${result.total} 件。価格は同ファイル）`, '',
    `対象 ${result.remaining.length} 件・適用外 ${result.excluded.length} 件`, '', '## 残りの順（次の試験日が近い順。未登録は後ろ）', '',
    '| 順 | 次の試験日・資格・区分 | 件数（媒体と状態） |', '|---:|---|---|'];
  [...groups].forEach(([key, rows], i) => L.push(`| ${i + 1} | ${key.replaceAll('|', ' / ')} | ${rows.length} 件: ${counts(rows)} |`));
  L.push('', '## 適用外の理由', '', '| 理由 | 件数 |', '|---|---:|');
  for (const [reason, n] of tally(result.excluded, (r) => r.excluded)) L.push(`| ${reason} | ${n} |`);
  if (all) {
    L.push('', '## 全件', '', '| 商品 | 資格・区分・媒体 | 状態と扱い |', '|---|---|---|');
    for (const r of [...result.remaining, ...result.excluded]) L.push(`| ${r.id} | ${r.qualification} / ${r.stage} / ${r.media} | ${r.state}・${r.excluded ? `適用外: ${r.excluded}` : `${r.nextExam ?? '日程未登録'} ${r.action}`} |`);
  }
  return `${L.join('\n')}\n`;
}
