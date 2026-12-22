import { createHash } from 'node:crypto';

export const sha256 = value => createHash('sha256').update(value).digest('hex');
export const MIGRATION = 'bridge-notebook-a-20260909';
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined && o[k] !== null).map(k => [k, o[k]]));
export const writableSnippet = video => pick(video.snippet, ['title', 'description', 'tags', 'categoryId', 'defaultLanguage', 'defaultAudioLanguage']);
export function sameSnippet(left, right) {
  const canonical = snippet => {
    const value = writableSnippet({ snippet });
    if (value.tags) value.tags = [...value.tags].sort();
    return JSON.stringify(value);
  };
  return canonical(left) === canonical(right);
}
export const writableStatus = video => pick(video.status, ['embeddable', 'license', 'publicStatsViewable', 'selfDeclaredMadeForKids', 'containsSyntheticMedia']);
export const migrationMarker = item => `dn-a-${sha256(item.oldVideo.id + item.media.sha256).slice(0, 24)}`;
export function durationSeconds(value) {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(value ?? '');
  if (!m) throw new Error('Invalid duration');
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}
export function assertPlan(plan) {
  if (plan.receiptScope !== undefined && !/^[a-z0-9][a-z0-9-]{2,79}$/.test(plan.receiptScope)) throw new Error('Invalid migration receipt scope');
  if (plan.schemaVersion !== 1 || plan.migration !== MIGRATION || plan.channel.id !== 'UCHRnXPqoc0Hls8nXiK_ZYqA' || plan.channel.title !== 'doboku-note') throw new Error('Unexpected migration/channel');
  if (!plan.entries?.length || new Set(plan.entries.map(e => e.oldVideo.id)).size !== plan.entries.length) throw new Error('Empty/duplicate plan');
  for (const item of plan.entries) {
    if (!/^[\w-]{11}$/.test(item.oldVideo.id) || item.oldVideo.snippet.channelId !== plan.channel.id) throw new Error('Wrong old video');
    if (!item.media) continue;
    if (item.desiredSnippet && (item.desiredSnippet.title !== item.oldVideo.snippet.title || typeof item.desiredSnippet.description !== 'string' || item.desiredSnippet.description.length > 5000 || !item.desiredSnippet.categoryId)) throw new Error('Invalid replacement metadata');
    if (item.verification?.status !== 'passed' || item.verification.revision !== MIGRATION) throw new Error('Unverified media');
    for (const media of [item.media, item.thumbnail]) {
      if (!/^[a-f0-9]{64}$/.test(media?.sha256 ?? '') || media.key !== `youtube-migration/${MIGRATION}/media/${media.sha256}.${media === item.media ? 'mp4' : 'png'}` || !(media.bytes > 0)) throw new Error('Invalid immutable media');
    }
    if (!(item.media.duration > 0) || item.thumbnail.bytes > 2097152) throw new Error('Invalid media dimensions/size');
  }
}
export async function assertChannel(youtube, channel) {
  const items = (await youtube.channels.list({ part: 'snippet', mine: true })).data.items ?? [];
  if (items.length !== 1 || items[0].id !== channel.id || items[0].snippet?.title !== channel.title) throw new Error('YouTube account mismatch');
}
export async function getVideo(youtube, id, details = false) {
  const result = (await youtube.videos.list({ part: details ? 'snippet,status,contentDetails,processingDetails,fileDetails' : 'snippet,status,contentDetails', id })).data.items ?? [];
  if (result.length > 1 || result.some(v => v.id !== id)) throw new Error('Unexpected video response');
  return result[0] ?? null;
}
export function assertOldUnchanged(actual, frozen) {
  if (!actual || actual.id !== frozen.id || actual.snippet.channelId !== frozen.snippet.channelId ||
      !sameSnippet(actual.snippet, frozen.snippet) ||
      JSON.stringify(writableStatus(actual)) !== JSON.stringify(writableStatus(frozen))) throw new Error('Old video metadata drift');
  const scheduledTransition = frozen.status.privacyStatus === 'private' && frozen.status.publishAt && Date.parse(frozen.status.publishAt) <= Date.now() && actual.status.privacyStatus === 'public';
  if (!scheduledTransition && (actual.status.privacyStatus !== frozen.status.privacyStatus || actual.status.publishAt !== frozen.status.publishAt)) throw new Error('Old video visibility/schedule drift');
}
/** 処理待ちと読む理由（ログ用）。待ち続ける動画の原因を実行記録から読めるようにする（DN-1354） */
export function processingState(video) {
  const f = video?.fileDetails;
  return { processing: video?.processingDetails?.processingStatus ?? null, upload: video?.status?.uploadStatus ?? null,
    fileDetailsAvailability: video?.processingDetails?.fileDetailsAvailability ?? null,
    fileDetails: Boolean(f), fileSize: f?.fileSize != null, video: Boolean(f?.videoStreams), audio: Boolean(f?.audioStreams) };
}
/**
 * 投稿時に実体（バイト数・映像・音声）を照合済みの動画で、あとから映像・音声の情報だけが返らなくなったか。
 * 投稿から日が経つと、処理は succeeded のまま fileDetailsAvailability が inProgress に戻り、fileSize だけが返ることがある
 * （2026-12-22・run 50973562424）。長さと、返っていればバイト数は照合し直す。映像か音声が一方でも返るときは通常の照合に任せる。
 */
export function processedEarlier(video, { processedAt, media }) {
  const f = video?.fileDetails;
  return Boolean(processedAt) && !f?.videoStreams && !f?.audioStreams && (f?.fileSize == null || Number(f.fileSize) === media.bytes) && video?.processingDetails?.processingStatus === 'succeeded' &&
    video?.status?.uploadStatus === 'processed' && Math.abs(durationSeconds(video.contentDetails?.duration ?? 'PT0S') - media.duration) <= 1.1;
}
export function assertProcessed(video, item) {
  if (!video || video.snippet.channelId !== item.oldVideo.snippet.channelId || video.id === item.oldVideo.id) throw new Error('Wrong replacement video');
  if (video.processingDetails?.processingStatus !== 'succeeded' || video.status.uploadStatus !== 'processed') return false;
  if (!video.fileDetails || video.fileDetails.fileSize == null) return false;
  // contentDetails rounds to whole seconds; YouTube reported 94s for a 92.997s
  // source while fileDetails retained 92.966s (one video frame shorter).
  // Allow that display rounding, but independently check precise input duration.
  const preciseDuration = Number(video.fileDetails?.durationMs) / 1000;
  const hasPreciseDuration = video.fileDetails?.durationMs !== undefined;
  // YouTube sometimes omits durationMs even when fileDetailsAvailability=available.
  // The displayed whole-second duration can exceed the MP4 duration by just over
  // one second (202.987s became PT3M24S). Exact bytes and streams are checked below.
  // The registry keeps durationSec to 0.1s, so a 120.3s upload against a 120.4s record differs by
  // 0.10000000000000853 in floating point and must still pass (2026-12-07: three uploads stalled on it).
  if ((hasPreciseDuration && (!Number.isFinite(preciseDuration) || Math.abs(preciseDuration - item.media.duration) > 0.1 + 1e-6)) || Math.abs(durationSeconds(video.contentDetails.duration) - item.media.duration) > 1.1) throw new Error(`Replacement duration differs: API=${video.contentDetails.duration}, file=${preciseDuration}s, source=${item.media.duration}s`);
  if (Number(video.fileDetails?.fileSize) !== item.media.bytes) throw new Error('Replacement uploaded file size differs');
  if (!video.fileDetails?.videoStreams || !video.fileDetails?.audioStreams) return false;
  const stream = video.fileDetails?.videoStreams?.[0];
  if (stream && (stream.widthPixels == null || stream.heightPixels == null)) return false;
  if (!stream || stream.widthPixels !== item.media.width || stream.heightPixels !== item.media.height || !video.fileDetails?.audioStreams?.length) throw new Error('Replacement video/audio stream mismatch');
  return true;
}

/** Upload only. This function has no visibility-update or deletion path. */
export async function uploadReplacement(youtube, item, { load, save, getMedia, commit = false }) {
  if (!item.media) return { phase: 'awaiting-render' };
  let receipt = await load(item.oldVideo.id);
  if (receipt && (receipt.migration !== MIGRATION || receipt.oldId !== item.oldVideo.id || receipt.mediaSha256 !== item.media.sha256)) throw new Error('Receipt/version conflict');
  const old = await getVideo(youtube, item.oldVideo.id);
  assertOldUnchanged(old, item.oldVideo);
  if (!commit) return { phase: receipt?.phase ?? 'dry-run', changed: 0 };
  if (receipt?.phase === 'upload-intent' && !receipt.newId) throw new Error('Upload outcome uncertain: reconcile marker before retrying');
  if (!receipt?.newId) {
    const media = await getMedia(item.media);
    receipt = { migration: MIGRATION, oldId: old.id, sourceKey: item.sourceKey, mediaSha256: item.media.sha256,
      phase: 'upload-intent', marker: migrationMarker(item), startedAt: new Date().toISOString(), oldVideo: old };
    if (item.desiredSnippet) receipt.desiredSnippet = item.desiredSnippet;
    // Durable private journal first. A lost response must never create a second copy.
    await save(old.id, receipt);
    try {
      const snippet = structuredClone(item.desiredSnippet ?? writableSnippet(old));
      snippet.tags = [...(snippet.tags ?? []), receipt.marker];
      const response = await youtube.videos.insert({ part: 'snippet,status', notifySubscribers: false,
        requestBody: { snippet, status: { ...writableStatus(old), privacyStatus: 'private' } },
        media: { mimeType: 'video/mp4', body: media } }, { retry: false });
      if (!/^[\w-]{11}$/.test(response.data.id ?? '') || response.data.id === old.id) throw new Error('Upload response has no new identity');
      receipt.newId = response.data.id;
      receipt.phase = 'uploaded-private';
      await save(old.id, receipt);
    } catch (error) {
      const reasons = error.response?.data?.error?.errors?.map(e => e.reason) ?? [];
      receipt.error = { status: error.response?.status, reasons, message: error.message };
      // An explicit quota rejection created no resource. Network/5xx stays uncertain.
      if ([403, 429].includes(error.response?.status) && reasons.some(r => ['uploadLimitExceeded', 'dailyLimitExceeded', 'quotaExceeded', 'rateLimitExceeded'].includes(r))) receipt.phase = 'upload-rejected';
      await save(old.id, receipt);
      throw error;
    }
  }
  const video = await getVideo(youtube, receipt.newId, true);
  receipt.processingObservation = { checkedAt: new Date().toISOString(), video };
  await save(old.id, receipt);
  if (video && video.status.privacyStatus !== 'private') throw new Error('Replacement unexpectedly public');
  if (assertProcessed(video, item)) {
    receipt.phase = 'processed-private';
    receipt.processingVerifiedAt = new Date().toISOString();
    receipt.newVideo = video;
    await save(old.id, receipt);
  }
  return { phase: receipt.phase, changed: receipt.newId ? 1 : 0 };
}
