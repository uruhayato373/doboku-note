/**
 * local-media-prune.mjs — 動画の素材（.tmp/media）と描画の作業場（.tmp/video-render）のうち、手元から消してよいものを選ぶ（純粋関数）。
 *
 * 正本は Drive（group content-media・video-render-artifact）。消してよいのは次を全部満たすファイルだけ:
 *   1. Drive の台帳（drive-manifest）に行があり、手元の大きさが台帳と一致する
 *   2. Drive のクラウドの実体（rclone の一覧）が台帳の sha256 と一致する（台帳だけ見て消さない）
 *   3. その作品の公開がすべて済んでいる（published・scheduled・stopped）。下書き・QA 待ち・描画済みは、毎日の公開処理
 *      （youtube-daily-release の media verify-render）が手元の作業場を読むので残す
 *   4. minAgeDays 以上触っていない
 * 台帳に無いもの（手元にしか無い）は消さない。音声検査の細切れ（work/factory/audio-chunks）だけは、MP4 から作り直せる途中のファイルなので
 * 台帳を見ずに日数で消す。
 * 読み手: scripts/local/disk-hygiene.mjs（content-media・video-render の項目）。
 */

/** 作品の公開がこの状態だけなら、手元の作業ファイルは要らない */
export const DONE_STATUSES = ['published', 'scheduled', 'stopped'];

/**
 * 公開がすべて済んだ作品の名前（work）。公開の行が 1 件も無い作品は含めない（まだ何も出していない）。
 * @param {{ work?: string, status?: string }[]} publications
 */
export function finishedWorks(publications) {
  const byWork = new Map();
  for (const p of publications) {
    if (!p.work) continue;
    if (!byWork.has(p.work)) byWork.set(p.work, []);
    byWork.get(p.work).push(p.status);
  }
  return new Set([...byWork].filter(([, st]) => st.every((s) => DONE_STATUSES.includes(s))).map(([w]) => w));
}

/** .tmp/media/<exam>/<work>/… または .tmp/video-render/<work>/… の作品名。_brand などの共有素材は null（消さない）。 */
export function workOfRel(rel) {
  let m = /^\.tmp\/media\/([a-z0-9-]+)\/([a-z0-9-]+)\//.exec(rel);
  if (m && m[1] !== '_brand') return m[2];
  m = /^\.tmp\/video-render\/([^/]+)\//.exec(rel);
  return m ? m[1] : null;
}

/**
 * 手元のファイルから、消してよいものを選ぶ。
 * @param {{ rel: string, bytes: number, mtimeMs: number }[]} locals
 * @param {{ driveEntries: Record<string, { bytes: number, sha256: string }>, cloudSha: (rel: string) => string | null,
 *           finished: Set<string>, nowMs: number, minAgeDays: number }} ctx
 * @returns {{ prune: string[], keep: Record<string, number> }} keep は残した理由ごとの件数
 */
export function selectVerifiedPrune(locals, { driveEntries, cloudSha, finished, nowMs, minAgeDays }) {
  const prune = [];
  const keep = {};
  const kept = (why) => { keep[why] = (keep[why] ?? 0) + 1; };
  for (const f of locals) {
    const entry = driveEntries[f.rel];
    if (!entry) { kept('Drive の台帳に無い'); continue; }
    if (Number(entry.bytes) !== f.bytes) { kept('手元が台帳と違う'); continue; }
    if (cloudSha(f.rel) !== entry.sha256) { kept('クラウドで確かめられない'); continue; }
    const work = workOfRel(f.rel);
    if (!work || !finished.has(work)) { kept('公開が済んでいない作品'); continue; }
    if (nowMs - f.mtimeMs < minAgeDays * 86_400_000) { kept('最近触った'); continue; }
    prune.push(f.rel);
  }
  return { prune, keep };
}

/** 音声検査の細切れ（.tmp/media/<exam>/<work>/work/factory/audio-chunks）で、minAgeDays を過ぎたもの。 */
export function selectAudioChunkDirs(dirs, { nowMs, minAgeDays }) {
  return dirs.filter((d) => /\/work\/factory\/audio-chunks$/.test(d.rel)
    && Number.isFinite(d.newestMtimeMs) && nowMs - d.newestMtimeMs >= minAgeDays * 86_400_000);
}
