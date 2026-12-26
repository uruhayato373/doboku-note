/**
 * sns-funnel.mjs — SNS の utm_campaign ごとに「サイトのセッション（分母）→ 教材クリック」を並べる（K11）。
 *
 * - 共有リンク（プロフィール bio-link・ハイライト ig-highlight）は別の行に分け、投稿へ割り振らない
 * - 同じ名前が X の月次計画と動画パックの両方にあるものは、媒体を決められないので「重複」にして合計に入れない
 * - 取得に行が無いキャンペーンは 0 にせず、件数だけ返す（未公開・期間外・計測なしを区別できない）
 * - 作品の形式（通常とショート、カルーセルとリール）は utm_campaign が同じなら分けられない
 * - 販売先へ直接行ったクリックと購入はここに入らない（個人単位の帰属を作らない）
 */
const SHARED = new Set(['bio-link', 'ig-highlight']);
const IG_ENTRY = /^ig-entry-w\d+$/;

export function buildSnsFunnel({ campaigns, clicks, xNames, videoNames }) {
  const clickBy = new Map(clicks.map((r) => [r.campaign, r.eventCount]));
  const seen = new Set();
  const rows = [];
  for (const r of campaigns) {
    if (seen.has(r.campaign)) throw new Error(`同じキャンペーンの行が 2 つある（二重に数える）: ${r.campaign}`);
    seen.add(r.campaign);
    const owners = [xNames.has(r.campaign) && 'x', videoNames.has(r.campaign) && 'youtube', IG_ENTRY.test(r.campaign) && 'instagram'].filter(Boolean);
    const group = SHARED.has(r.campaign) ? 'instagram-shared' : owners.length > 1 ? 'ambiguous' : owners[0];
    if (!group) continue;
    // 教材クリックのレポートに行が無いのは、取得の打ち切りが無ければ 0 回
    rows.push({ group, campaign: r.campaign, sessions: r.sessions, noteClicks: clickBy.get(r.campaign) ?? 0 });
  }
  rows.sort((a, b) => a.group.localeCompare(b.group) || b.sessions - a.sessions);
  const defined = new Set([...xNames, ...videoNames]);
  return { rows, definedWithoutRows: [...defined].filter((n) => !seen.has(n)).length };
}
