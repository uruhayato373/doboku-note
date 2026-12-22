import { priorityFor } from './backlog-priority.mjs';
import { parseBacklog } from './backlog-lib.mjs';

const DAY = 86_400_000;
const age = (today, day) => (Date.parse(today) - Date.parse(day)) / DAY;
const marker = '記事別広告点検';
const actions = {
  exposure: [4, 1, '訪問あり・可視表示の記録なし', '広告の対象記事か確かめ、対象ならスマホで表示条件と計測を確認する'],
  interest: [4, 2, '表示あり・クリックなし', '読者が次に決めたいことと広告の対象が合うか調べ、本文から比較先への案内を一つ見直す'],
  ctr: [4, 2, '全記事の半分未満のクリック率', '掲載位置と案件ごとの反応を比較し、読者に合わない案内を整理する'],
  attribution: [3, 1, 'クリック後の帰属要確認', 'ASP別に送客と取得範囲を照合し、不明な成果をゼロ扱いしない'],
  proven: [5, 2, '低クリック率と既存の案内の重複', '有効な案内を残し、他の枠が比較の妨げになっていないか確認する'],
  cancelled: [5, 2, '案件の承認条件と記事の適合性', '対象職種・地域と承認条件を確認し、申込前の案内を見直す'],
};

function reasonFor(p, rate, ready, unknown) {
  const { impressions: views, clicks, sale } = p;
  const expected = views * rate;
  const low = clicks != null && expected >= 5 && clicks < expected / 2;
  // 成果が出た記事は有効な案内を残す。未帰属は照合作業に限る。
  if (ready && sale?.approved && low) return 'proven';
  if (sale?.approved || (sale && sale.count > sale.cancelled)) return null;
  if (sale?.count && ready && sale.cancelled === sale.count) return 'cancelled';
  if (p.a8Clicks >= 5 && !sale && ready && unknown?.count > 0) return 'attribution';
  if (sale || views == null || clicks == null) return null;
  if (views === 0 && clicks === 0 && p.career && p.sessions >= 30) return 'exposure';
  if (clicks === 0 && (p.career ? views >= 80 : views >= 800 && expected >= 1)) return 'interest';
  if (low) return 'ctr';
  return null;
}

export function rankArticles({ pages, period, complete, a8, unknown }, today) {
  if (!complete || !period || age(period.endDate, period.startDate) !== 27 ||
      !(age(today, period.endDate) >= 1 && age(today, period.endDate) <= 7)) {
    throw new Error('直近7日内に終了した完全な28日集計が必要です');
  }
  const articles = pages.filter(p => p.article && /^\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/.test(p.path));
  const observed = articles.filter(p => p.impressions != null && p.clicks != null);
  const sum = k => observed.reduce((acc, p) => acc + p[k], 0);
  if (!sum('impressions')) throw new Error('公開記事の広告表示を検査できません');
  const rate = sum('clicks') / sum('impressions');
  const ready = !!a8.available && !a8.failed && !a8.partial && !a8.provisional && a8.collected > period.endDate;
  const ranked = [];
  for (const p of articles) {
    const kind = reasonFor(p, rate, ready, unknown);
    if (!kind) continue;
    const [base, effort, reason, action] = actions[kind];
    const value = p.career || kind === 'proven' ? base : base - 1;
    const estimate = '優先見積：収益' + value + ' 工数' + effort + ' ' + reason;
    const { score } = priorityFor({ title: '', body: estimate, kind: '改善' });
    ranked.push({ path: p.path, title: p.title, modified: p.modified, clicks: p.clicks, impressions: p.impressions,
      score, estimate, kind, reason, action, value, effort });
  }
  ranked.sort((a, b) => b.score - a.score || b.clicks - a.clicks || b.impressions - a.impressions || a.path.localeCompare(b.path));
  return { articles: articles.length, observed: observed.length, ready, ranked };
}

// 週内の再実行・早期完了・同じ記事の別案件も含めて重複を抑える。
export function chooseArticle(ranked, current, history, today, period) {
  const active = parseBacklog(current).filter(c => c.body.includes(marker));
  const paths = new Set(current.replace(/https?:\/\/[^/\s]+/g, '').match(/(?<![a-zA-Z0-9_/-])\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*/g) ?? []);
  const recent = [...history.matchAll(/^\+[ \t>]*記事別広告点検 (\d{4}-\d{2}-\d{2}) (\/\S+)/gm)];
  if (active.length >= 3 || active.some(c => age(today, c.filed) < 7) ||
      recent.some(([, date]) => age(today, date) < 7)) return null;
  return ranked.find(p => p.modified && p.modified < period.startDate && !paths.has(p.path) &&
    !recent.some(([, date, path]) => path === p.path && age(today, date) < 28)) ?? null;
}

export function articleCard(p, today, period) {
  const subject = p.title?.replace(/[^\p{L}\p{N}ー・、。 ]/gu, ' ').trim().slice(0, 44) || p.path;
  return {
    title: '「' + subject + '」の転職広告を点検する（' + p.reason + '）',
    tier: 'mid', category: '収益化', domain: 'アフィリエイト', kind: '改善', when: today.slice(0, 7),
    body: [p.estimate, '', marker + ' ' + today + ' ' + p.path,
      '起点は管理画面「ページ別の広告」の' + period.startDate + '〜' + period.endDate + '。' + p.action + '。',
      '完了条件は掲載の要否と根拠を残すこと。進行中の実験を変えず、変更時は前後28日の表示・クリック率・帰属できる成果を照合する。',
      '起票の例外: 転職広告の記事別点検（2026-12-18 運営者指定・todo-standards.md §1-3）'].join('\n'),
  };
}
