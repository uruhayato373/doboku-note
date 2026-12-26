export const QUIZ_FUNNEL_EVENT_NAMES = [
  'quiz_start',
  'quiz_complete',
  'review_start',
  'premium_view',
  'premium_intent',
  'email_interest',
  'line_interest',
  'note_cta_click',
  'quiz_second_complete',
  'written_guide_click',
  'quiz_first_answer',
];

/** 演習の段。since は本番で送り始めた日（それより前の窓では、行が無くても 0 人とは言えない） */
const QUIZ_STAGES = [
  { event: 'premium_view', label: '案内の表示', since: '2026-09-01' },
  { event: 'quiz_start', label: '開始', since: '2026-09-01' },
  { event: 'quiz_first_answer', label: '1問目の解答', since: '2026-12-27' },
  { event: 'quiz_complete', label: '完了', since: '2026-09-01' },
  { event: 'review_start', label: '復習の開始', since: '2026-09-01' },
  { event: 'quiz_second_complete', label: '2回目の完了', since: '2026-12-26' },
  { event: 'written_guide_click', label: '記述の解説へ移動', since: '2026-12-26' },
];

/**
 * 資格ごとの段の人数。行が無いときに 0 人と言ってよいのは、窓の全体で送っていたときだけ。
 * 計測に同意していない人は数に入らない（人数は下限）。
 */
export function summarizeQuizStages(rows, { startDate, endDate }) {
  return QUIZ_STAGES.map(({ event, label, since }) => {
    if (!Array.isArray(rows)) return { event, label, users: null, reason: '取得していない' };
    const row = rows.find((r) => r.eventName === event);
    if (row) return { event, label, users: Number(row.totalUsers), reason: since > startDate ? `${since} から計測` : null };
    if (since > endDate) return { event, label, users: null, reason: 'この期間は送っていない版' };
    if (since > startDate) return { event, label, users: null, reason: `${since} から計測。期間の途中なので 0 人とは言えない` };
    return { event, label, users: 0, reason: null };
  });
}

const usersFor = (rows, eventName) =>
  Number(rows.find((row) => row.eventName === eventName)?.totalUsers ?? 0);

const countFor = (rows, eventName) =>
  Number(rows.find((row) => row.eventName === eventName)?.eventCount ?? 0);

/** GA4 eventName別 totalUsers からPhase 0の成功条件を再現可能に判定する。 */
export function summarizeQuizPremiumFunnel(snapshot) {
  const measured = Boolean(snapshot?.meta && Array.isArray(snapshot?.rows));
  if (!measured) {
    return {
      measured: false,
      status: 'not_measured',
      source: null,
      metrics: null,
      gates: null,
    };
  }

  const rows = snapshot.rows;
  const quizUsers = usersFor(rows, 'quiz_start');
  const premiumViewUsers = usersFor(rows, 'premium_view');
  const premiumIntentUsers = usersFor(rows, 'premium_intent');
  const intentRate = premiumViewUsers > 0 ? premiumIntentUsers / premiumViewUsers : null;
  const gates = {
    quizUsers100: quizUsers >= 100,
    premiumIntentRate5Pct: intentRate !== null && intentRate >= 0.05,
    premiumIntentUsers10: premiumIntentUsers >= 10,
  };

  return {
    measured: true,
    status: Object.values(gates).every(Boolean) ? 'ready' : 'collecting',
    source: {
      startDate: snapshot.meta.startDate,
      endDate: snapshot.meta.endDate,
      pagePath: snapshot.meta.pagePath,
    },
    metrics: {
      quizUsers,
      quizCompletions: countFor(rows, 'quiz_complete'),
      reviewUsers: usersFor(rows, 'review_start'),
      premiumViewUsers,
      premiumIntentUsers,
      premiumIntentRate: intentRate,
      emailInterestUsers: usersFor(rows, 'email_interest'),
      lineInterestUsers: usersFor(rows, 'line_interest'),
      noteCtaUsers: usersFor(rows, 'note_cta_click'),
      secondCompleteUsers: usersFor(rows, 'quiz_second_complete'),
      writtenGuideUsers: usersFor(rows, 'written_guide_click'),
    },
    // 技術士一次の演習（同じ計測窓・合否の判定には使わない）。古い記録には無いので null
    peFirstStage: Array.isArray(snapshot.peRows) ? {
      quizUsers: usersFor(snapshot.peRows, 'quiz_start'),
      secondCompleteUsers: usersFor(snapshot.peRows, 'quiz_second_complete'),
      writtenGuideUsers: usersFor(snapshot.peRows, 'written_guide_click'),
    } : null,
    stages: {
      civil1: summarizeQuizStages(rows, snapshot.meta),
      peFirstStage: summarizeQuizStages(snapshot.peRows, snapshot.meta),
    },
    gates,
  };
}

const stageTable = (title, stages) => [
  `## ${title}`, '', '| 段 | 人数 | 補足 |', '|---|---:|---|',
  ...stages.map((s) => `| ${s.label} | ${s.users ?? '—'} | ${s.reason ?? ''} |`), '',
].join('\n');

export function renderQuizPremiumFunnelMarkdown(summary) {
  if (!summary.measured) {
    return '# PWA Premium Phase 0 判定\n\n計測スナップショットは未取得です。0件とは扱いません。\n';
  }
  const rate = summary.metrics.premiumIntentRate;
  const rateLabel = rate === null ? '未算出' : `${(rate * 100).toFixed(1)}%`;
  const mark = (ok) => (ok ? 'PASS' : 'WAIT');
  return `# PWA Premium Phase 0 判定

- 状態: **${summary.status}**
- 計測窓: ${summary.source.startDate}〜${summary.source.endDate}
- 対象: ${summary.source.pagePath}
- PWA利用者: ${summary.metrics.quizUsers}人（${mark(summary.gates.quizUsers100)} / 100人以上）
- Premium閲覧: ${summary.metrics.premiumViewUsers}人
- 購入意向: ${summary.metrics.premiumIntentUsers}人・閲覧比 ${rateLabel}（${mark(summary.gates.premiumIntentRate5Pct)} / 5%以上、${mark(summary.gates.premiumIntentUsers10)} / 10人以上）
- メール関心: ${summary.metrics.emailInterestUsers}人
- LINE関心: ${summary.metrics.lineInterestUsers}人
- note遷移: ${summary.metrics.noteCtaUsers}人
- 復習開始: ${summary.metrics.reviewUsers}人
- 2回目の完了: ${summary.metrics.secondCompleteUsers}人
- 記述の解説へ移動: ${summary.metrics.writtenGuideUsers}人
- 技術士一次の演習: ${summary.peFirstStage ? `利用者 ${summary.peFirstStage.quizUsers}人・2回目の完了 ${summary.peFirstStage.secondCompleteUsers}人・記述の解説へ移動 ${summary.peFirstStage.writtenGuideUsers}人` : '未取得'}

${stageTable('1級土木', summary.stages.civil1)}
${stageTable('技術士一次', summary.stages.peFirstStage)}
人数は計測に同意した国内の利用者だけで、「—」は 0 人ではなく数えられないことを示します。途中の離脱は、段の人数の差で見ます。

購入意向はGA4の \`totalUsers\` とブラウザ内の一度きり送信を使い、イベント数の重複を成功判定へ足しません。
`;
}
