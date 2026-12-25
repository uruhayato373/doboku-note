/**
 * note-body-verdict.mjs — EXP-081 の採用の目安（data/business/experiments.json の target_delta）を機械で判定する純関数。
 * 開始翌日〜42 日の窓の累計だけを渡す。件数が足りない・差が不明確なときは勝敗を付けず保留にする。
 */
export const EXP081_RULE = { from: '2026-12-21', to: '2027-01-31', impressions: 1000, clicks: 30, ctrRatio: 1.2, endDropPt: 3 };

/** 2 群の割当が半々から外れているか（95% の目安）。読者でなく記事閲覧の数なので、外れたら原因を調べる合図として使う */
export function splitBalance(a, b) {
  const n = a + b;
  if (!n) return { n, share: null, suspicious: false };
  return { n, share: a / n, suspicious: Math.abs(a - n / 2) > 1.96 * Math.sqrt(n) / 2 };
}

export function judgeNoteBodyExperiment(summary, window, rule = EXP081_RULE) {
  const arm = (v) => summary.arms.find((x) => x.variant === v);
  const read = (v) => summary.reading.find((x) => x.variant === v);
  const [study, text, studyRead, textRead] = [arm('study'), arm('text'), read('study'), read('text')];
  const reasons = [];
  if (window.startDate !== rule.from || window.endDate !== rule.to) reasons.push(`窓が ${rule.from}〜${rule.to} でない（${window.startDate}〜${window.endDate}）`);
  for (const [name, x] of [['study', study], ['text', text]]) {
    if (x.impressions < rule.impressions) reasons.push(`${name} の表示 ${x.impressions} が ${rule.impressions} 未満`);
    if (x.clicks < rule.clicks) reasons.push(`${name} のクリック ${x.clicks} が ${rule.clicks} 未満`);
  }
  if (studyRead.endRate === null || textRead.endRate === null) reasons.push('本文末到達率が無い');
  const balance = splitBalance(studyRead.views, textRead.views);
  if (balance.suspicious) reasons.push(`割当が半々から外れている（study ${(balance.share * 100).toFixed(1)}%・原因を確かめるまで勝敗を読まない）`);
  const ctrRatio = text.ctr ? study.ctr / text.ctr : null;
  const endDropPt = studyRead.endRate === null || textRead.endRate === null ? null : (textRead.endRate - studyRead.endRate) * 100;
  const base = { ctrRatio, endDropPt, balance, reasons };
  if (reasons.length) return { verdict: 'hold', ...base };
  const eps = 1e-9; // 1.2 倍・3 ポイントちょうどを、浮動小数の誤差で落とさない
  if (ctrRatio + eps >= rule.ctrRatio && endDropPt <= rule.endDropPt + eps) return { verdict: 'adopt', ...base };
  return { verdict: 'hold', ...base, reasons: [ctrRatio + eps < rule.ctrRatio ? `クリック率が ${rule.ctrRatio} 倍に届かない` : `本文末到達率の低下が ${rule.endDropPt} ポイントを超える`] };
}
