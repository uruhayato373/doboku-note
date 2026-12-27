/**
 * video-stock.mjs — 完成した通常動画の「保管中」と「出すと決めた」を分ける唯一の判定（2026-12-27・運営者の決定）。
 *
 * 作品は先に保管し、いつ出すかは後で決める。台帳 config.video-auto-publish の release.packs に運営者が出すと決めた作品だけを書き、
 * そこに無い作品は承認も公開日時も付けない（毎日の予約・video-factory の結線と関門が見る）。
 */
import { loadRegistry } from './content-registry.mjs';
import { readDatasetIf } from './dataset-io.mjs';
import { approvalState, reviewIsCurrent } from './media-review.mjs';
import { audioProblems, readPolicy } from './video-publish-gate.mjs';

const packOf = (pub) => `${pub.exam}/${pub.work}`;

/** 運営者が出すと決めた行（{ pack, decidedAt, notBefore, note }）。無ければ null */
export const releaseOf = (policy, pack) => policy?.release?.packs?.find((r) => r.pack === pack) ?? null;

/** 予約へ進めてよいか。承認より後の行は、もう出すと決めたもの */
export const mayRelease = (policy, pub) => pub.status !== 'qa_passed' || Boolean(releaseOf(policy, packOf(pub)));

/** 完成済みで、出すと決めればいつでも予約へ進める通常動画の公開 ID（画面確認と音声の照合が今の動画で合格） */
export function loadStockIds(root, reg = loadRegistry(root)) {
  const policy = readPolicy(root);
  const reviews = readDatasetIf(root, 'state.video-agent-reviews')?.reviews ?? {};
  const audio = readDatasetIf(root, 'state.video-audio-checks')?.checks ?? {};
  const mediaById = new Map(reg.media.map((m) => [m.id, m]));
  return new Set(reg.publications.filter((p) => {
    if (p.channel !== 'youtube' || p.format !== 'longform' || p.revisionOf || p.status !== 'qa_passed') return false;
    const video = mediaById.get(p.media?.video);
    if (!video || reviews[p.id]?.verdict !== 'pass' || audioProblems(audio[p.id], video.sha256, policy).length) return false;
    return reviewIsCurrent(reviews[p.id], approvalState(root, p, mediaById));
  }).map((p) => p.id));
}
