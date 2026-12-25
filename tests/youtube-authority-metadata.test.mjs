import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';
import { listFiles } from '../scripts/lib/fs-walk.mjs';
import { canRewrite } from '../scripts/youtube/update-youtube-authority-metadata.mjs';
import { acceptedAuthorityNotices } from '../scripts/lib/youtube-authority-notice.mjs';

const PACKS_ROOT = join(ROOT, 'content/sns/video-packs');
const disclosure = JSON.parse(readFileSync(join(ROOT, 'config/youtube-production-disclosure.json'), 'utf8'));
// 新表記（保有資格つき・DN-0110）か、承認済みの動画が持つ旧表記のどちらか
const notices = acceptedAuthorityNotices(ROOT);

test('全YouTubeメタデータが著者主体・AI制作補助の表記を持つ', () => {
  const manifests = listFiles(PACKS_ROOT, { match: (_path, name) => name === 'video-pack.json' });
  const files = manifests.map((path) => join(dirname(path), 'youtube.json')).filter(existsSync);

  assert.ok(files.length > 0, '制作パックを1件以上実検査する');
  let videos = 0;
  for (const path of files) {
    const data = JSON.parse(readFileSync(path, 'utf8'));
    for (const item of [data.longform, ...(data.shorts ?? [])]) {
      videos += 1;
      assert.ok(notices.some((n) => item.description.includes(n)), path);
    }
  }
  assert.ok(videos >= files.length, '各パックの通常動画を実検査する');
  assert.equal(disclosure.containsSyntheticMedia, false);
});

test('制作表記の差し込み直しは、台帳で下書きかつ未承認の動画だけを書き換える（DN-0110）', () => {
  assert.equal(canRewrite({ status: 'draft' }), true);
  for (const status of ['qa_passed', 'scheduled', 'published', 'stopped']) assert.equal(canRewrite({ status }), false, status);
  assert.equal(canRewrite({ status: 'draft', approval: { by: 'operator' } }), false);
  assert.equal(canRewrite(undefined), false, '台帳に無い動画は状態が分からないので触らない');
});
