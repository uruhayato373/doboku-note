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
];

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
    gates,
  };
}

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

購入意向はGA4の \`totalUsers\` とブラウザ内の一度きり送信を使い、イベント数の重複を成功判定へ足しません。
`;
}
