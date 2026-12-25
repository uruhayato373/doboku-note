// 公開済み動画の概要欄を本人の承認なしで直してよいのは、行の並べ替えだけで、監査に通り、ほかに何も変わっていないとき（運営者の決定 2026-12-25）
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { approvalHash } from '../scripts/lib/content-registry.mjs';
import { isReorderOnly, metadataRepairProblems } from '../scripts/lib/youtube-metadata-repair.mjs';

const sha = (v) => createHash('sha256').update(v).digest('hex');
const FROM = '説明\n\n【制作】\n開示\n\n▼ 教材\nhttps://note.com/a\n\n音声：VOICEVOX:青山龍星';
const TO = '説明\n▼ 教材\nhttps://note.com/a\n\n【制作】\n開示\n\n音声：VOICEVOX:青山龍星';

function sample({ to = TO, from = FROM, title = '題名', review, pub = {}, policy = { metadataRepair: { enabled: true, decidedBy: 't' } }, approvedTitle = '題名', visual = true } = {}) {
  const base = { account: 'a', format: 'short', publishAt: '2026-12-01T00:00:00Z', media: { cover: 'x' } };
  const parts = { ...base, copy: { title, description: to } };
  return {
    policy, parts, now: Date.parse('2026-12-25T00:00:00Z'),
    item: { videoId: 'v', publishAt: base.publishAt, expectedTitle: '題名', fromDescription: from, fromSha256: sha(from), toSha256: sha(to), review: review === undefined ? { verdict: 'pass', note: '確認', toSha256: sha(to) } : review },
    pub: { channel: 'youtube', format: 'short', status: 'published', publishAt: base.publishAt, platform: { id: 'v', privacy: 'public' }, approval: { by: 'user', contentSha256: approvalHash({ ...base, copy: { title: approvedTitle, description: from } }) }, ...pub },
    state: { visual: { valid: visual }, final: { current: approvalHash(parts) } },
  };
}
const problems = (x) => metadataRepairProblems(sample(x));

test('並べ替えだけで監査に通った公開済みの動画は通す', () => {
  assert.deepEqual(problems(), []);
});

test('行が 1 つでも変わる・消える・増えるものは運営者の承認に回す', () => {
  assert.ok(isReorderOnly(FROM, TO));
  assert.ok(!isReorderOnly(FROM, FROM));
  for (const to of [TO.replace('note.com/a', 'note.com/b'), TO.replace('\n音声：VOICEVOX:青山龍星', ''), TO.replace('開示', ''), `${TO}\n追加`]) {
    assert.match(problems({ to }).join(), /並べ替え以外/, to);
  }
});

test('監査が無い・不合格・別の文面への合格なら止める', () => {
  for (const review of [null, { verdict: 'fail', note: 'x', toSha256: sha(TO) }, { verdict: 'pass', note: 'x', toSha256: sha(FROM) }, { verdict: 'pass', note: '', toSha256: sha(TO) }]) {
    assert.match(problems({ review }).join(), /監査の合格が無い/);
  }
});

test('題名の変更・承認後のほかの変更・未公開・方針の無効・画面の不一致は止める', () => {
  assert.match(problems({ title: '別の題名' }).join(), /題名が計画と違う/);
  assert.match(problems({ approvedTitle: '承認時は別' }).join(), /ほかにも/);
  assert.match(problems({ pub: { status: 'scheduled' } }).join(), /公開済みではない/);
  assert.match(problems({ pub: { platform: { id: 'w', privacy: 'public' } } }).join(), /動画 ID/);
  assert.match(problems({ pub: { approval: { by: 'user', contentSha256: null, grandfathered: true } } }).join(), /ほかにも/);
  assert.match(problems({ policy: {} }).join(), /方針/);
  assert.match(problems({ visual: false }).join(), /画面確認/);
});
