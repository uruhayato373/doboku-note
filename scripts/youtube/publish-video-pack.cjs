#!/usr/bin/env node
/**
 * 動画パックを private R2 から取得して YouTube Data API v3 で公開する。
 * longform → shorts-upload(private) → Studioで関連動画設定 → shorts-publish(API予約) の3段階。
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { google } = require('googleapis');
const { S3Client, GetObjectCommand } = require('@aws-sdk/client-s3');

const ROOT = path.resolve(__dirname, '../..'); // root-ok: CommonJS から ESM の REPO_ROOT を同期で読めない（__dirname から固定の深さで組み立てる）
const PRIVATE_BUCKET = 'doboku-note-archive';
const PRODUCTION_DISCLOSURE = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'config/youtube-production-disclosure.json'), 'utf8'), // path-literal-ok: CommonJS のモジュール先頭（同期・async 文脈なし）で読み ESM の台帳を引けない（台帳 id: config.youtube-production-disclosure）
);
// 概要欄の送客リンクの UTM（source / medium）は契約（config/utm-templates.json の youtube.longform / youtube.shorts）から受け取る。
const UTM_CHANNELS = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'config/utm-templates.json'), 'utf8'), // path-literal-ok: CommonJS のモジュール先頭（同期・async 文脈なし）で読み ESM の台帳を引けない（台帳 id: config.utm-templates）
).channels;
const YOUTUBE_UTM = (() => {
  const longform = UTM_CHANNELS['youtube.longform'];
  const shorts = UTM_CHANNELS['youtube.shorts'];
  if (shorts.source !== longform.source || shorts.medium !== longform.medium) {
    throw new Error('utm-templates.json: youtube.longform と youtube.shorts の source / medium が揃っていない');
  }
  return { source: longform.source, medium: longform.medium };
})();
let publish;

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const PACK_ID = arg('--pack-id');
const PHASE = arg('--phase');
const DRY = process.argv.includes('--dry-run');
const RELATED_CONFIRMED = process.argv.includes('--related-confirmed');
const SKIP_THUMBNAIL = process.argv.includes('--skip-thumbnail');

// 走査は scripts/lib/fs-walk.mjs の listFiles（ESM なので動的 import）
async function findPack(packId) {
  const root = path.join(ROOT, 'content/sns/video-packs');
  const { listFiles } = await import(require('node:url').pathToFileURL(path.join(ROOT, 'scripts/lib/fs-walk.mjs')).href);
  for (const manifestPath of listFiles(root, { match: (_path, name) => name === 'video-pack.json' })) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (manifest.packId === packId) return { dir: path.dirname(manifestPath), manifest };
  }
  throw new Error(`packId がありません: ${packId}`);
}

function loadEnv() {
  const env = { ...process.env };
  const p = path.join(ROOT, '.env.local');
  if (fs.existsSync(p)) {
    for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !env[m[1]]) env[m[1]] = m[2].trim();
    }
  }
  return env;
}

function assertMetadata(item, packId, notices) {
  if (!item.title || item.title.length > 100) throw new Error(`${item.key}: title が空または100字超`);
  for (const required of [`utm_source=${YOUTUBE_UTM.source}`, `utm_medium=${YOUTUBE_UTM.medium}`, `utm_campaign=${packId}`]) {
    if (!item.description?.includes(required)) throw new Error(`${item.key}: description に ${required} がありません`);
  }
  if (!notices.some((n) => item.description?.includes(n))) {
    throw new Error(`${item.key}: description に著者オーソリティ表記がありません`);
  }
  if (!/^[a-f0-9]{64}$/.test(item.sha256 ?? '')) throw new Error(`${item.key}: sha256 が未確定です`);
  if (!/^[a-f0-9]{64}$/.test(item.thumbnailSha256 ?? '')) throw new Error(`${item.key}: thumbnailSha256 が未確定です`);
  if (item.publishAt && !Number.isFinite(new Date(item.publishAt).getTime())) {
    throw new Error(`${item.key}: publishAt がISO日時ではありません: ${item.publishAt}`);
  }
}

// 状態の正本はコンテンツ台帳（content/registry）。読み書きは registry-video-state.mjs の入口だけを通し、
// 台帳の写しのファイル（video-content-status.json）は 2026-10-09 に消えた（content-registry.md「YouTube の切り替え」）。
const videoStateStore = () => import(require('node:url').pathToFileURL(path.join(ROOT, 'scripts/lib/registry-video-state.mjs')).href);

async function loadState() {
  return (await videoStateStore()).loadVideoState(ROOT);
}

async function writeState(state) {
  await (await videoStateStore()).saveVideoState(ROOT, state, { writer: 'publish-video-pack', packIds: [PACK_ID] });
}

function upsertDerivative(state, packId, kind, value) {
  state.packs ??= {};
  state.packs[packId] ??= { derivatives: {} };
  state.packs[packId].derivatives ??= {};
  if (kind === 'longform') {
    state.packs[packId].derivatives.longform = {
      ...(state.packs[packId].derivatives.longform ?? {}),
      ...value,
    };
    return;
  }
  const list = Array.isArray(state.packs[packId].derivatives.shorts)
    ? state.packs[packId].derivatives.shorts
    : [];
  const i = list.findIndex((entry) => entry.key === value.key);
  if (i >= 0) list[i] = { ...list[i], ...value };
  else list.push(value);
  state.packs[packId].derivatives.shorts = list;
}

async function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file).on('data', (c) => h.update(c)).on('error', reject).on('end', () => resolve(h.digest('hex')));
  });
}

async function downloadR2(s3, item, suffix) {
  const dest = path.join(os.tmpdir(), `${PACK_ID}-${item.key}-${suffix}`);
  const obj = await s3.send(new GetObjectCommand({ Bucket: PRIVATE_BUCKET, Key: suffix === 'thumbnail.png' ? item.thumbnailR2Key : item.r2Key }));
  const out = fs.createWriteStream(dest);
  await new Promise((resolve, reject) => {
    obj.Body.pipe(out);
    obj.Body.on('error', reject);
    out.on('finish', resolve);
    out.on('error', reject);
  });
  const expected = suffix === 'thumbnail.png' ? item.thumbnailSha256 : item.sha256;
  const actual = await sha256File(dest);
  if (actual !== expected) throw new Error(`${item.key}/${suffix}: R2 sha256 不一致 expected=${expected} actual=${actual}`);
  return dest;
}

async function channelAndUploads(youtube, expected) {
  const res = await youtube.channels.list({ part: 'snippet,contentDetails', mine: true });
  const channels = res.data.items ?? [];
  if (channels.length !== 1) throw new Error(`OAuth チャンネルが1件でない: ${channels.length}`);
  const channel = channels[0];
  if (channel.id !== expected.id || channel.snippet?.title !== expected.title) {
    throw new Error(`YouTubeアカウント不一致: expected=${expected.title}/${expected.id} actual=${channel.snippet?.title}/${channel.id}`);
  }
  console.log(`account: ${channel.snippet.title} (${channel.id})`);
  return channel.contentDetails?.relatedPlaylists?.uploads;
}

async function findExactTitle(youtube, uploadsPlaylistId, title) {
  let pageToken;
  do {
    const res = await youtube.playlistItems.list({ part: 'snippet,contentDetails', playlistId: uploadsPlaylistId, maxResults: 50, pageToken });
    const hit = (res.data.items ?? []).find((entry) => entry.snippet?.title === title);
    if (hit) return hit.contentDetails?.videoId;
    pageToken = res.data.nextPageToken;
  } while (pageToken);
  return null;
}

async function fetchVideo(youtube, videoId) {
  const res = await youtube.videos.list({ part: 'snippet,status,processingDetails,contentDetails', id: [videoId] });
  return res.data.items?.[0] ?? null;
}

async function setThumbnail(youtube, videoId, file) {
  await youtube.thumbnails.set({ videoId, media: { mimeType: 'image/png', body: fs.createReadStream(file) } });
}

function videoSnippet(item) {
  return {
    title: item.title,
    description: item.description,
    tags: item.tags,
    categoryId: item.categoryId ?? '27',
    defaultLanguage: 'ja',
    defaultAudioLanguage: 'ja',
  };
}

function videoStatus(actual, containsSyntheticMedia = PRODUCTION_DISCLOSURE.containsSyntheticMedia) {
  const status = {
    privacyStatus: actual.status?.privacyStatus,
    selfDeclaredMadeForKids: actual.status?.selfDeclaredMadeForKids ?? false,
    containsSyntheticMedia,
    embeddable: actual.status?.embeddable ?? true,
    license: actual.status?.license ?? 'youtube',
    publicStatsViewable: actual.status?.publicStatsViewable ?? true,
  };
  if (actual.status?.privacyStatus === 'private' && actual.status?.publishAt) {
    status.publishAt = actual.status.publishAt;
  }
  return status;
}

async function syncSnippet(youtube, videoId, item) {
  await youtube.videos.update({
    part: 'snippet',
    requestBody: { id: videoId, snippet: videoSnippet(item) },
  });
}

async function upload(youtube, s3, uploadsPlaylistId, item, privacyStatus) {
  let videoId = await findExactTitle(youtube, uploadsPlaylistId, item.title);
  if (videoId) {
    console.log(`${item.key}: 同一タイトル既存動画を再利用 ${videoId}`);
    // SSOT 修正後の再実行では概要欄・タグも同期する。insert 後に thumbnail 設定だけ
    // 失敗したケースでも、同じ再実行で必ず回復させる。
    await syncSnippet(youtube, videoId, item);
    if (!SKIP_THUMBNAIL) {
      const thumbnail = await downloadR2(s3, item, 'thumbnail.png');
      try {
        await setThumbnail(youtube, videoId, thumbnail);
      } finally {
        if (fs.existsSync(thumbnail)) fs.unlinkSync(thumbnail);
      }
    } else {
      console.log(`${item.key}: thumbnail はレート上限回避のため後送します`);
    }
  } else {
    const video = await downloadR2(s3, item, 'video.mp4');
    const thumbnail = SKIP_THUMBNAIL ? null : await downloadR2(s3, item, 'thumbnail.png');
    try {
      const res = await youtube.videos.insert({
        part: 'snippet,status',
        requestBody: {
          snippet: videoSnippet(item),
          status: {
            privacyStatus,
            selfDeclaredMadeForKids: false,
            containsSyntheticMedia: PRODUCTION_DISCLOSURE.containsSyntheticMedia,
          },
        },
        media: { mimeType: 'video/mp4', body: fs.createReadStream(video) },
      });
      videoId = res.data.id;
      if (thumbnail) await setThumbnail(youtube, videoId, thumbnail);
      console.log(`${item.key}: uploaded ${videoId}`);
    } finally {
      for (const p of [video, thumbnail]) if (p && fs.existsSync(p)) fs.unlinkSync(p);
    }
  }
  const actual = await fetchVideo(youtube, videoId);
  if (!actual) throw new Error(`${item.key}: videos.list で取得不能 ${videoId}`);
  if (actual.snippet?.channelId !== publish.channel.id) throw new Error(`${item.key}: channelId 不一致`);
  if (actual.snippet?.title !== item.title) throw new Error(`${item.key}: title 不一致`);
  if (actual.snippet?.description !== item.description) throw new Error(`${item.key}: description 不一致`);
  if (actual.status?.privacyStatus !== privacyStatus) throw new Error(`${item.key}: privacyStatus=${actual.status?.privacyStatus} expected=${privacyStatus}`);
  console.log(`${item.key}: verified status=${actual.status.privacyStatus} processing=${actual.processingDetails?.processingStatus ?? 'unknown'}`);
  return { videoId, actual };
}

async function schedulePublic(youtube, videoId, publishAt) {
  if (!publishAt || new Date(publishAt).getTime() <= Date.now() + 5 * 60 * 1000) {
    throw new Error(`${videoId}: publishAt は5分より先の未来が必要です: ${publishAt}`);
  }
  const before = await fetchVideo(youtube, videoId);
  if (!before) throw new Error(`videos.list で取得不能: ${videoId}`);
  await youtube.videos.update({
    part: 'status',
    requestBody: {
      id: videoId,
      status: {
        privacyStatus: 'private',
        publishAt,
        selfDeclaredMadeForKids: false,
        containsSyntheticMedia: PRODUCTION_DISCLOSURE.containsSyntheticMedia,
        embeddable: before.status?.embeddable ?? true,
        license: before.status?.license ?? 'youtube',
        publicStatsViewable: before.status?.publicStatsViewable ?? true,
      },
    },
  });

  // videos.update の直後は videos.list に publishAt がまだ出ないことがある。
  // YouTube 側の eventual consistency を吸収し、API 応答を実査してから成功とする。
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    const after = await fetchVideo(youtube, videoId);
    const actualAt = after?.status?.publishAt;
    if (
      after?.status?.privacyStatus === 'private'
      && actualAt
      && new Date(actualAt).getTime() === new Date(publishAt).getTime()
    ) {
      return after;
    }
    if (attempt < 10) await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`${videoId}: 公開予約を10回のAPI確認後も実査できません: ${publishAt}`);
}

async function syncAuthorityMetadata(youtube, videoId, item) {
  const before = await fetchVideo(youtube, videoId);
  if (!before) throw new Error(`${item.key}: videos.list で取得不能 ${videoId}`);
  if (before.snippet?.channelId !== publish.channel.id) throw new Error(`${item.key}: channelId 不一致`);
  const expectedStatus = videoStatus(before);
  await youtube.videos.update({
    part: 'snippet,status',
    requestBody: {
      id: videoId,
      snippet: videoSnippet(item),
      status: expectedStatus,
    },
  });
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    const after = await fetchVideo(youtube, videoId);
    const publishAtMatches = !expectedStatus.publishAt
      || new Date(after?.status?.publishAt).getTime() === new Date(expectedStatus.publishAt).getTime();
    if (
      after?.snippet?.title === item.title
      && after?.snippet?.description === item.description
      && after?.status?.privacyStatus === expectedStatus.privacyStatus
      && after?.status?.containsSyntheticMedia !== true
      && publishAtMatches
    ) {
      return after;
    }
    if (attempt < 10) await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`${item.key}: 著者表記・AI開示のAPI実査に失敗 ${videoId}`);
}

/**
 * 通常動画を YouTube へ上げる前の関門。ユーザー承認（state の approvedBy: user）と、
 * 5分より先の予約日時が無ければ上げない（publishAt が無いと即時公開になるため）。
 */
function assertLongformPublishable(derivative, item, now = Date.now()) {
  if (derivative?.approvedBy !== 'user' || !['approved', 'rendered'].includes(derivative?.status)) {
    throw new Error(`${item.key}: ユーザー承認の済んだ通常動画ではありません（status=${derivative?.status ?? 'なし'}・approvedBy=${derivative?.approvedBy ?? 'なし'}）`);
  }
  if (!item.publishAt || new Date(item.publishAt).getTime() <= now + 5 * 60 * 1000) {
    throw new Error(`${item.key}: 5分より先の publishAt が要ります（即時公開はしない）: ${item.publishAt ?? 'なし'}`);
  }
}

/** 最終承認の関門を掛ける段。表紙（thumbnail）は承認の digest に入っているので動画本体と同じく掛ける */
const FINAL_APPROVAL_PHASES = ['longform', 'thumbnail'];

/** 台帳の最終承認の関門。approval.contentSha256 のある公開は、承認後に中身が変わっていたら上げない（無ければ今の挙動） */
async function assertRegistryFinalApproval(exam, packId, opts = {}) {
  const { finalApprovalGate } = await import(require('node:url').pathToFileURL(path.join(ROOT, 'scripts/lib/media-preview.mjs')).href);
  const gate = await finalApprovalGate(ROOT, exam, packId, opts);
  if (!gate.ok) throw new Error(gate.reason);
}

async function main() {
  if (!PACK_ID || !['longform', 'metadata', 'thumbnail', 'shorts-upload', 'shorts-publish'].includes(PHASE)) {
    throw new Error('Usage: --pack-id ID --phase longform|metadata|thumbnail|shorts-upload|shorts-publish [--dry-run] [--skip-thumbnail] [--related-confirmed]');
  }
  if (PHASE === 'longform' && !DRY) throw new Error('旧 longform 投稿経路は停止。初回通常動画は npm run registry -- publish-youtube と youtube-single-publish.yml を使う');
  if (!/^[a-z0-9][a-z0-9-]{2,80}$/.test(PACK_ID)) throw new Error('pack-id 形式が不正です');
  const pack = await findPack(PACK_ID);
  const publishPath = path.join(pack.dir, 'youtube.json');
  if (!fs.existsSync(publishPath)) throw new Error(`youtube.json がありません: ${publishPath}`);
  publish = JSON.parse(fs.readFileSync(publishPath, 'utf8'));
  if (publish.schemaVersion !== 1) throw new Error('youtube.json schemaVersion 不一致');
  if (pack.manifest.packId !== PACK_ID) throw new Error('manifest packId 不一致');
  const selected = ['longform', 'thumbnail'].includes(PHASE)
    ? [publish.longform]
    : PHASE === 'metadata'
      ? [publish.longform, ...(publish.shorts ?? [])]
      : publish.shorts;
  // 制作表記は新表記（保有資格つき・DN-0110）か、承認済みの動画が持つ旧表記のどちらか
  const { acceptedAuthorityNotices } = await import(require('node:url').pathToFileURL(path.join(ROOT, 'scripts/lib/youtube-authority-notice.mjs')).href);
  const notices = acceptedAuthorityNotices(ROOT);
  for (const item of selected) assertMetadata(item, PACK_ID, notices);
  if (PHASE.startsWith('shorts-')) {
    // 標準外の旧テンプレートのショートを投稿へ進めない（pop-image-policy.md・2026-11-06）
    const coversPath = path.join(pack.dir, 'cover-design.json');
    const covers = fs.existsSync(coversPath) ? JSON.parse(fs.readFileSync(coversPath, 'utf8')).covers ?? {} : {};
    const legacy = selected.filter((item) => covers[item.key]?.design !== 'pop-poster-v3').map((item) => item.key);
    if (legacy.length) throw new Error(`pop-poster-v3 ではないショートは投稿しない: ${legacy.join(', ')}`);
  }
  console.log(`target: account=${publish.channel.title}/${publish.channel.id} pack=${PACK_ID} phase=${PHASE}`);
  for (const item of selected) console.log(`  ${item.key}: ${item.title}`);
  if (PHASE === 'longform') assertLongformPublishable((await loadState()).packs?.[PACK_ID]?.derivatives?.longform, publish.longform);
  if (FINAL_APPROVAL_PHASES.includes(PHASE)) await assertRegistryFinalApproval(path.basename(path.dirname(pack.dir)), PACK_ID);
  if (DRY) return console.log('[dry-run] API/R2/state は変更しません');
  if (PHASE === 'shorts-publish' && !RELATED_CONFIRMED) throw new Error('Shorts公開には --related-confirmed が必要です');

  const env = loadEnv();
  const required = ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET', 'YOUTUBE_REFRESH_TOKEN'];
  if (!['metadata', 'shorts-publish'].includes(PHASE)) required.push('CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_R2_ACCESS_KEY_ID', 'CLOUDFLARE_R2_SECRET_ACCESS_KEY');
  const missing = required.filter((key) => !env[key]);
  if (missing.length) throw new Error(`環境変数が不足: ${missing.join(', ')}`);

  const oauth2 = new google.auth.OAuth2(env.YOUTUBE_CLIENT_ID, env.YOUTUBE_CLIENT_SECRET);
  oauth2.setCredentials({ refresh_token: env.YOUTUBE_REFRESH_TOKEN });
  const youtube = google.youtube({ version: 'v3', auth: oauth2 });
  const uploadsPlaylistId = await channelAndUploads(youtube, publish.channel);
  const s3 = ['metadata', 'shorts-publish'].includes(PHASE) ? null : new S3Client({
    region: 'auto',
    endpoint: `https://${env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: env.CLOUDFLARE_R2_ACCESS_KEY_ID, secretAccessKey: env.CLOUDFLARE_R2_SECRET_ACCESS_KEY },
  });
  const state = await loadState();
  const now = new Date().toISOString();

  if (PHASE === 'longform') {
    const scheduled = Boolean(publish.longform.publishAt);
    const { videoId } = await upload(youtube, s3, uploadsPlaylistId, publish.longform, scheduled ? 'private' : 'public');
    if (scheduled) {
      const actual = await schedulePublic(youtube, videoId, publish.longform.publishAt);
      upsertDerivative(state, PACK_ID, 'longform', {
        status: 'scheduled', approvedBy: 'user', videoId,
        url: `https://www.youtube.com/watch?v=${videoId}`, scheduledAt: now,
        publishAt: actual.status.publishAt, privacyStatus: 'private',
        thumbnailStatus: SKIP_THUMBNAIL ? 'pending' : 'set',
      });
      console.log(`${publish.longform.key}: scheduled ${actual.status.publishAt} ${videoId}`);
    } else {
      upsertDerivative(state, PACK_ID, 'longform', {
        status: 'published', approvedBy: 'user', videoId,
        url: `https://www.youtube.com/watch?v=${videoId}`, publishedAt: now, privacyStatus: 'public',
        thumbnailStatus: SKIP_THUMBNAIL ? 'pending' : 'set',
      });
    }
  } else if (PHASE === 'metadata') {
    const current = state.packs?.[PACK_ID]?.derivatives;
    const targets = [
      { kind: 'longform', item: publish.longform, entry: current?.longform },
      ...(publish.shorts ?? []).map((item) => ({
        kind: 'shorts', item,
        entry: current?.shorts?.find((candidate) => candidate.key === item.key),
      })),
    ].filter(({ entry }) => entry?.videoId && ['scheduled', 'published'].includes(entry.status));
    if (!targets.length) throw new Error(`${PACK_ID}: 公開済み・予約済みの同期対象がありません`);
    for (const target of targets) {
      await syncAuthorityMetadata(youtube, target.entry.videoId, target.item);
      upsertDerivative(state, PACK_ID, target.kind, {
        ...(target.kind === 'shorts' ? { key: target.item.key } : {}),
        productionDisclosure: PRODUCTION_DISCLOSURE.profile,
        containsSyntheticMedia: PRODUCTION_DISCLOSURE.containsSyntheticMedia,
        metadataSyncedAt: now,
      });
      console.log(`${target.item.key}: authority metadata verified ${target.entry.videoId}`);
    }
  } else if (PHASE === 'thumbnail') {
    const current = state.packs?.[PACK_ID]?.derivatives?.longform;
    const videoId = current?.videoId ?? await findExactTitle(youtube, uploadsPlaylistId, publish.longform.title);
    if (!videoId) throw new Error(`${PACK_ID}: thumbnail 対象の既存動画が見つかりません`);
    const actual = await fetchVideo(youtube, videoId);
    if (!actual || actual.snippet?.channelId !== publish.channel.id || actual.snippet?.title !== publish.longform.title) {
      throw new Error(`${PACK_ID}: thumbnail 対象動画の実査に失敗 ${videoId}`);
    }
    const thumbnail = await downloadR2(s3, publish.longform, 'thumbnail.png');
    try {
      await setThumbnail(youtube, videoId, thumbnail);
    } finally {
      if (fs.existsSync(thumbnail)) fs.unlinkSync(thumbnail);
    }
    upsertDerivative(state, PACK_ID, 'longform', {
      videoId, thumbnailStatus: 'set', thumbnailSetAt: now,
    });
    console.log(`thumbnail: set ${videoId}`);
  } else if (PHASE === 'shorts-upload') {
    const relatedVideoId = state.packs?.[PACK_ID]?.derivatives?.longform?.videoId;
    if (!relatedVideoId) throw new Error('先にlongformを公開してvideoIdを確定してください');
    for (const item of publish.shorts) {
      const existing = state.packs?.[PACK_ID]?.derivatives?.shorts
        ?.find((candidate) => candidate.key === item.key && candidate.videoId);
      if (existing) {
        console.log(`${item.key}: already uploaded ${existing.videoId}`);
        continue;
      }
      const { videoId } = await upload(youtube, s3, uploadsPlaylistId, item, 'private');
      upsertDerivative(state, PACK_ID, 'shorts', {
        key: item.key, status: 'uploaded_private', approvedBy: 'user', videoId,
        url: `https://www.youtube.com/watch?v=${videoId}`, uploadedAt: now,
        privacyStatus: 'private', relatedVideoId: null, desiredRelatedVideoId: relatedVideoId,
      });
      // 2本目が日次上限などで失敗しても、1本目のvideoIdを失わず再開できるよう即時保存する。
      await writeState(state);
    }
  } else {
    const longformId = state.packs?.[PACK_ID]?.derivatives?.longform?.videoId;
    const shorts = state.packs?.[PACK_ID]?.derivatives?.shorts;
    if (!longformId || !Array.isArray(shorts) || shorts.length !== publish.shorts.length) {
      throw new Error('longform/shorts のAPIアップロード状態が揃っていません');
    }
    for (const item of publish.shorts) {
      const entry = shorts.find((candidate) => candidate.key === item.key);
      if (!entry?.videoId) throw new Error(`${item.key}: videoId がありません`);
      const actual = await schedulePublic(youtube, entry.videoId, item.publishAt);
      upsertDerivative(state, PACK_ID, 'shorts', {
        key: item.key, status: 'scheduled', approvedBy: 'user', videoId: entry.videoId,
        url: `https://www.youtube.com/watch?v=${entry.videoId}`, scheduledAt: now,
        publishAt: actual.status.publishAt, privacyStatus: 'private',
        relatedVideoId: longformId, desiredRelatedVideoId: longformId,
      });
      console.log(`${item.key}: scheduled ${actual.status.publishAt} ${entry.videoId}`);
    }
  }
  await writeState(state);
  console.log('state updated: content/registry');
}

if (require.main === module) {
  main().catch((error) => {
    const detail = error.response?.data ? JSON.stringify(error.response.data) : error.stack || error.message;
    console.error(detail);
    process.exit(1);
  });
}

module.exports = { videoSnippet, videoStatus, assertLongformPublishable, assertRegistryFinalApproval, FINAL_APPROVAL_PHASES };
