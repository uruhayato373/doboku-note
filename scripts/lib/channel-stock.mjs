/**
 * channel-stock.mjs — 全チャネル（YouTube 通常動画・ショート・X・Instagram）の「保管中・出すと決めた・予約済み」を数える唯一の実装（2026-12-27・運営者の決定）。
 *
 * 作る作業と予約の作業を分ける。作る側は日付を持たず、完成したら保管で止める。
 * 予約の作業（週次レビュー）で保管から選び、運営者が出すと決めたものだけに日時を付ける。
 * 決まりの本文は .claude/knowledge/reference/make-and-schedule.md。読み手は npm run stock・週次レビューの下書き・管理画面 /sns?tab=stock。
 *
 * 段階はどのチャネルも同じ 3 つ:
 *   stock     保管中（完成・日時なし・出すと決めていない）
 *   decided   出すと決めた（日時の案・承認はあるが、まだ予約に入っていない）
 *   scheduled 予約済み（投稿先の予約か、Muse の投稿待ちに入った）
 */
import { loadRegistry } from './content-registry.mjs';
import { loadXCampaigns } from './channel-plan.mjs';
import { loadMusePosts } from './instagram-reel-check.mjs';
import { loadXPosts } from './registry-x-store.mjs';
import { shortsStatus } from './shorts-factory.mjs';
import { readPolicy } from './video-publish-gate.mjs';
import { mayReleaseShort, releaseOf, shortPosted } from './video-stock.mjs';
import { loadPlanAudit } from './youtube-longform-plan.mjs';

export const STOCK_SECTION = '保管と予約';
export const STOCK_CHANNELS = [
  { id: 'youtube-longform', label: 'YouTube 通常動画', decide: '台帳 config.video-auto-publish の release.packs に書く', judged: false },
  { id: 'youtube-short', label: 'YouTube ショート', decide: '台帳 config.video-auto-publish の release.shorts に書く', judged: true },
  { id: 'x', label: 'X', decide: '月次計画（content/sns/x/campaigns）に日時の行を足し、運営者が approve-x-plan で承認する', judged: true },
  { id: 'instagram', label: 'Instagram', decide: 'post.json に plannedAt を書いて status を queued にする', judged: true },
];

const oneLine = (text, max = 40) => { const t = String(text ?? '').replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max)}…` : t; };

/**
 * 段階の振り分け（純粋関数）。
 * @param {{
 *   longforms: { id: string, exam: string, work: string, title: string, status: string, stocked: boolean, publishAt?: string | null }[],
 *   policy: any,
 *   shorts: { pack: string, key: string, stage: string }[],
 *   publications: any[],
 *   xPosts: { id: string, exam: string, folder: string | null, key: string | null, text: string | null, phase: string, publishAt: string | null }[],
 *   xPlanned: Set<string>,
 *   musePosts: { folder: string, post: any }[],
 * }} input xPlanned は月次計画に載った投稿の「フォルダ#番号」
 */
export function channelStock({ longforms, policy, shorts, publications, xPosts, xPlanned, musePosts }) {
  /** @typedef {{ id: string, exam: string | null, title: string, at: string | null }} StockItem */
  /** @returns {StockItem[]} */
  const list = () => [];
  const out = Object.fromEntries(STOCK_CHANNELS.map((c) => [c.id, { ...c, stock: list(), decided: list(), scheduled: list() }]));

  for (const p of longforms) {
    const pack = `${p.exam}/${p.work}`;
    const item = { id: pack, exam: p.exam, title: p.title, at: p.publishAt ?? null };
    if (p.status === 'scheduled') out['youtube-longform'].scheduled.push(item);
    else if (p.status === 'approved' || (p.status === 'qa_passed' && releaseOf(policy, pack))) out['youtube-longform'].decided.push(item);
    else if (p.stocked) out['youtube-longform'].stock.push(item);
  }

  const byId = new Map(publications.map((p) => [p.id, p]));
  for (const s of shorts) {
    const id = `${s.pack}/youtube.short.${s.key}`;
    const row = byId.get(id);
    const item = { id, exam: s.pack.split('/')[0], title: `${s.pack} の ${s.key}`, at: row?.publishAt ?? null };
    if (shortPosted(row)) {
      if (['uploaded_private', 'scheduled'].includes(row.status)) out['youtube-short'].scheduled.push(item);
      continue; // 公開済み・停止
    }
    if (s.stage !== 'stocked') continue; // 作りかけ
    if (mayReleaseShort(policy, s.pack, row)) out['youtube-short'].decided.push(item);
    else out['youtube-short'].stock.push(item);
  }

  for (const t of xPosts) {
    const item = { id: t.id, exam: t.exam, title: oneLine(t.text), at: t.publishAt };
    if (['submitted', 'queued'].includes(t.phase)) out.x.scheduled.push(item);
    else if (t.phase === 'planned' || (t.phase === 'draft' && xPlanned.has(`${t.folder}#${Number(t.key)}`))) out.x.decided.push(item);
    else if (t.phase === 'draft') out.x.stock.push(item);
  }

  for (const { folder, post } of musePosts) {
    const item = { id: folder, exam: String(post.registryId ?? '').split('/')[0] || null, title: post.title ?? folder, at: post.plannedAt ?? null };
    if (post.status === 'stock') out.instagram.stock.push(item);
    else if (post.status === 'queued') out.instagram.scheduled.push(item);
  }

  for (const c of Object.values(out)) {
    c.stock.sort((a, b) => a.id.localeCompare(b.id));
    for (const list of [c.decided, c.scheduled]) list.sort((a, b) => (a.at ?? '9999').localeCompare(b.at ?? '9999') || a.id.localeCompare(b.id));
  }
  return STOCK_CHANNELS.map((c) => out[c.id]);
}

/** 実物を読んで段階に振り分ける */
export function loadChannelStock(root) {
  const reg = loadRegistry(root);
  return channelStock({
    longforms: loadPlanAudit(root).publications,
    policy: readPolicy(root),
    shorts: shortsStatus(root),
    publications: reg.publications,
    xPosts: loadXPosts(root, { reg }),
    xPlanned: new Set(loadXCampaigns(root).flatMap((c) => (c.posts ?? []).filter((p) => p.draft && p.tweet !== undefined).map((p) => `${p.draft}#${Number(p.tweet)}`))),
    musePosts: loadMusePosts(root),
  });
}

/** チャネル 1 つの本数の 1 行（CLI・週次の節・管理画面が同じ言い方で出す） */
export const stockCounts = (c) => `保管 ${c.stock.length} 本・出すと決めた ${c.decided.length} 本・予約済み ${c.scheduled.length} 本`;

/** 週次レビューの節（見出しから）。保管のあるチャネルは、今週出すかを 1 行ずつ決める */
export function renderStockSection(channels) {
  const out = [`## ${STOCK_SECTION}`, '', '作る作業は保管まで。出す日は、ここで保管から選んで決める（出すと決めるのは運営者。決めたものだけに日時を付ける）。', ''];
  for (const c of channels) {
    if (!c.judged) { out.push(`- ${c.label}: ${stockCounts(c)}（候補ごとの判断は「YouTube の成績と判断」の保管中の動画）`); continue; }
    out.push(`- 予約［${c.id}］${c.label}（${stockCounts(c)}）: `);
  }
  out.push('', '行の書き方: 「出す N 本 — 何を・いつから」か「出さない — 理由」。出すと決めたら、次の手順で日時を付ける。', ...channels.filter((c) => c.judged).map((c) => `- ${c.label}: ${c.decide}`), '');
  const listed = channels.filter((c) => c.judged && c.stock.length);
  if (listed.length) out.push('保管中の一覧（各チャネル先頭 10 本。全部は npm run stock）:', ...listed.flatMap((c) => c.stock.slice(0, 10).map((s) => `- ${c.label}: ${s.title}（${s.id}）`)), '');
  return out;
}

const VERDICT = /^(出す\s*\d+\s*本|出さない)\s*[—―-]\s*\S/;

/** 週次レポートの節の検査。足りないものの一覧を返す（空なら完了）。行を消しても通らない */
export function stockSectionGaps(report) {
  const text = String(report ?? '').split(/^(?=## )/m).find((s) => s.split('\n', 1)[0].trim() === `## ${STOCK_SECTION}`);
  if (!text) return [`レポートの「## ${STOCK_SECTION}」節`];
  const out = [];
  for (const c of STOCK_CHANNELS.filter((x) => x.judged)) {
    const line = text.split('\n').find((l) => l.startsWith(`- 予約［${c.id}］`));
    // 行の本数の括弧の後ろ（最後の「）:」より後）が判断
    const verdict = line?.replace(/^.*?本）[:：]/, '').trim() ?? '';
    if (!VERDICT.test(verdict)) out.push(`${c.label} の予約の判断（出す N 本 — 何を・いつから／出さない — 理由）`);
  }
  return out;
}
