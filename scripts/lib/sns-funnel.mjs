/**
 * sns-funnel.mjs — SNS の utm_campaign ごとに「サイトのセッション（分母）→ 教材クリック」を並べる（K11）。
 *
 * - 共有リンク（Instagram のプロフィール bio-link・ハイライト ig-highlight、X のプロフィール x-profile）は別の行に分け、投稿へ割り振らない
 * - 同じ名前が X の月次計画と動画パックの両方にあるものは、媒体を決められないので「重複」にして合計に入れない
 * - 取得に行が無いキャンペーンは 0 にせず、件数だけ返す（未公開・期間外・計測なしを区別できない）
 * - 作品の形式（通常とショート、カルーセルとリール）は utm_campaign が同じなら分けられない
 * - 販売先へ直接行ったクリックと購入はここに入らない（個人単位の帰属を作らない）
 */
const SHARED = new Map([['bio-link', 'instagram-shared'], ['ig-highlight', 'instagram-shared'], ['x-profile', 'x-shared']]);
const IG_ENTRY = /^ig-entry-w\d+$/;

export function buildSnsFunnel({ campaigns, clicks, xNames, videoNames }) {
  const clickBy = new Map(clicks.map((r) => [r.campaign, r.eventCount]));
  const seen = new Set();
  const rows = [];
  for (const r of campaigns) {
    if (seen.has(r.campaign)) throw new Error(`同じキャンペーンの行が 2 つある（二重に数える）: ${r.campaign}`);
    seen.add(r.campaign);
    const owners = [xNames.has(r.campaign) && 'x', videoNames.has(r.campaign) && 'youtube', IG_ENTRY.test(r.campaign) && 'instagram'].filter(Boolean);
    const group = SHARED.get(r.campaign) ?? (owners.length > 1 ? 'ambiguous' : owners[0]);
    if (!group) continue;
    // 教材クリックのレポートに行が無いのは、取得の打ち切りが無ければ 0 回
    // 利用者の列が無い取得（古い保存データ）は 0 にせず null
    rows.push({ group, campaign: r.campaign, sessions: r.sessions, users: r.activeUsers ?? null, noteClicks: clickBy.get(r.campaign) ?? 0 });
  }
  rows.sort((a, b) => a.group.localeCompare(b.group) || b.sessions - a.sessions);
  const defined = new Set([...xNames, ...videoNames]);
  return { rows, definedWithoutRows: [...defined].filter((n) => !seen.has(n)).length };
}

/** 訪問と教材クリックの間の段。既存のイベントだけで数える（記事の節を読んだこと自体のイベントは無いので、次の節・ページへ進んだクリックで代える） */
export const FUNNEL_STAGES = [
  ['次の節・ページへ', ['internal_nav_click', 'body_link_click']],
  ['演習', ['quiz_start', 'answer_reveal', 'quiz_complete']],
  ['自己点検（ツール）', ['tool_start', 'tool_complete']],
  ['教材の表示', ['note_cta_impression']],
  ['教材クリック', ['note_cta_click']],
];
export const FUNNEL_EVENTS = FUNNEL_STAGES.flatMap(([, events]) => events);

/**
 * 流入のあったキャンペーンを、訪問を分母にした段の数にする。
 * @param {object} input
 * @param {{ group: string, campaign: string, sessions: number }[]} input.rows buildSnsFunnel の rows
 * @param {{ sessionCampaignName: string, eventName: string, eventCount: number }[]|null} input.events null は取れていない（0 にしない）
 * @param {Map<string, { qualification: string, type: string, firstDate: string|null }>} input.meta
 * @param {string} input.endDate 取得の窓の末尾
 */
export function buildSnsStages({ rows, events, meta, endDate }) {
  const count = new Map();
  for (const e of events ?? []) {
    const key = `${e.sessionCampaignName}\u0000${e.eventName}`;
    if (count.has(key)) throw new Error(`同じキャンペーンとイベントの行が 2 つある（二重に数える）: ${e.sessionCampaignName} ${e.eventName}`);
    count.set(key, e.eventCount);
  }
  return rows.map((r) => {
    const info = meta.get(r.campaign) ?? { qualification: '不明', type: '不明', firstDate: null };
    const stages = Object.fromEntries(FUNNEL_STAGES.map(([label, names]) => [label, events === null ? null : names.reduce((n, name) => n + (count.get(`${r.campaign}\u0000${name}`) ?? 0), 0)]));
    // 予定の初回が窓より後なのに流入がある＝予定と実際の配信日がずれている（台帳の日付で数えない）
    const dateMismatch = Boolean(info.firstDate && info.firstDate > endDate && r.sessions > 0);
    return { ...r, qualification: info.qualification, type: info.type, stages, dateMismatch };
  });
}

/** 資格×型でまとめる。訪問と段の数は足せる（利用者はキャンペーンをまたいで重複するので、ここでは足さない） */
export function groupByQualificationType(stageRows) {
  const out = new Map();
  for (const r of stageRows) {
    const key = `${r.qualification}\u0000${r.type}`;
    const g = out.get(key) ?? out.set(key, { qualification: r.qualification, type: r.type, campaigns: 0, names: [], sessions: 0, userSum: 0, stages: Object.fromEntries(FUNNEL_STAGES.map(([l]) => [l, r.stages[l] === null ? null : 0])) }).get(key);
    g.campaigns += 1;
    g.names.push(r.campaign);
    g.userSum = g.userSum === null || (r.users ?? null) === null ? null : g.userSum + r.users;
    g.sessions += r.sessions;
    for (const [label] of FUNNEL_STAGES) g.stages[label] = g.stages[label] === null || r.stages[label] === null ? null : g.stages[label] + r.stages[label];
  }
  return [...out.values()].sort((a, b) => b.sessions - a.sessions);
}

/**
 * 資格×型の利用者数の欄。利用者はキャンペーンをまたいで重複するので、重複を除いた値は GA4 にまとめて聞いた deduped だけ。
 * 保存データしか無いときは、キャンペーンが 1 つならその値、2 つ以上なら「延べ」。取れていなければ「未取得」（0 にしない）。
 * @param {{ campaigns: number, userSum: number|null }} group
 * @param {number|null} [deduped] 省略は保存データ、null は聞いたが取れなかった
 */
export function usersCell(group, deduped) {
  if (deduped !== undefined) return deduped === null ? '未取得' : String(deduped);
  if (group.userSum === null) return '未取得';
  return group.campaigns === 1 ? String(group.userSum) : `延べ ${group.userSum}`;
}
