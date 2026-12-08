/** Instagram プロフィールから /links へ入る URL と自己紹介の契約。 */
export function checkInstagramProfileFunnel(account, utm, siteOrigin) {
  const problems = [];
  const bio = account?.profile?.bio ?? '';
  if (!bio.includes('1級土木') || !bio.includes('無料ガイド') || !bio.includes('リンク')) {
    problems.push('自己紹介に1級土木の入口と無料ガイドへのリンク案内が揃っていない');
  }
  let url;
  try { url = new URL(account?.profile?.websiteUrl); }
  catch { return [...problems, 'bio リンク URL が不正']; }
  if (url.origin !== siteOrigin || url.pathname !== '/links' || url.protocol !== 'https:') {
    problems.push('bio リンクが HTTPS の /links に着地しない');
  }
  const expected = {
    utm_source: utm.source,
    utm_medium: utm.medium,
    utm_campaign: 'bio-link',
    utm_content: utm.content,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (url.searchParams.get(key) !== value) problems.push(`${key} が契約と違う`);
  }
  return problems;
}

/** 固定計画と旧固定専用原稿を別々に検査する。planned は素材・URL未作成を許し、予約以降は公開台帳と照合する。 */
export function checkInstagramPinnedPlan(account, manifest, publications = []) {
  const problems = [];
  const pins = account?.profile?.pinnedPosts ?? [];
  const posts = manifest?.posts ?? [];
  if (pins.length !== 3 || posts.length !== 3) problems.push('固定投稿の計画と旧固定専用原稿は3本ずつ必要');
  if (new Set(pins.map((pin) => pin.key)).size !== pins.length) problems.push('固定投稿のIDが重複している');
  for (let i = 0; i < pins.length; i++) {
    const pin = pins[i];
    if (pin.order !== i + 1) problems.push(`固定投稿 ${i + 1} の順序が不正`);
    if (!['planned', 'scheduled', 'published', 'pinned'].includes(pin.status)) problems.push(`${pin.key}: 固定状態が不正`);
    if (['published', 'pinned'].includes(pin.status) && !pin.url) problems.push(`${pin.key}: 実表示URLのない公開・固定完了記録`);
    if (pin.status === 'planned') continue;
    // 固定専用・通常枠とも、key は登録した素材フォルダの末尾と一致させる。
    const matches = publications.filter((p) => p.channel === 'instagram' && p.format === 'carousel' && p.legacyKey?.split('/').at(-1) === pin.key);
    if (matches.length !== 1) {
      problems.push(`${pin.key}: 公開台帳のカルーセルを1件に特定できない`);
      continue;
    }
    const publication = matches[0];
    const expectedStatus = pin.status === 'pinned' ? 'published' : pin.status;
    if (publication.status !== expectedStatus) problems.push(`${pin.key}: 固定計画と公開台帳の状態が違う`);
    if (pin.url && pin.url !== publication.platform?.url) problems.push(`${pin.key}: 実表示URLが公開台帳と違う`);
  }
  // 旧3件は固定解除後も原稿・公開履歴を残す。新計画との配列位置の一致は求めない。
  for (const post of posts) {
    if (post.caption?.length > 2200 || !post.caption?.includes('プロフィールのリンク') || !post.caption?.includes('無料') || !post.caption?.includes('教材')) {
      problems.push(`${post.key}: キャプションの長さまたは導線が不足`);
    }
  }
  return problems;
}
