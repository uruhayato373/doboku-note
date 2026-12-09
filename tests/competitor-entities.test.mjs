import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupCompetitorEntities, loneEntities, competitorEntityId } from '../scripts/lib/competitor-entities.mjs';
import { ConfigCompetitors } from '../scripts/lib/dataset-schemas-config-business.mjs';
import { readDataset } from '../scripts/lib/dataset-io.mjs';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

const slot = (rows) => ({ _note: 'x', competitors: rows });
const row = (handle, extra = {}) => ({ handle, label: handle, exams: ['q1'], note: 'n', ...extra });

test('groupCompetitorEntities: entity が同じ行をチャネルをまたいで束ね、書いていない行は チャネル:handle になる', () => {
  const groups = groupCompetitorEntities({
    note: slot([row('a', { entity: 'same', exams: ['q1'] }), row('solo')]),
    youtube: slot([row('UCa', { entity: 'same', exams: ['q2'] })]),
  });
  const same = groups.find((g) => g.id === 'same');
  assert.deepEqual(same.accounts.map((a) => `${a.channel}:${a.handle}`), ['note:a', 'youtube:UCa']);
  assert.deepEqual(same.exams, ['q1', 'q2']);
  assert.ok(groups.some((g) => g.id === 'note:solo' && g.accounts.length === 1));
  assert.equal(competitorEntityId('x', row('h')), 'x:h');
});

test('loneEntities と型: 1 行にしか無い entity を止める', () => {
  const config = { note: slot([row('a', { entity: 'typo' })]), youtube: slot([]) };
  assert.deepEqual(loneEntities(config), ['typo']);
  const empty = slot([]);
  const r = ConfigCompetitors.safeParse({ schemaVersion: 1, _note: 'x', note: slot([row('a', { entity: 'typo' })]), coconala: empty, instagram: empty, x: empty, youtube: empty, courses: empty });
  assert.ok(!r.success && r.error.issues.some((i) => i.message.includes('entity typo')));
});

test('実データ: 束ねた相手は 2 行以上で、技術士Lock-On は note・YouTube・講座の 3 つ', () => {
  const config = readDataset(ROOT, 'config.competitors');
  assert.deepEqual(loneEntities(config), []);
  const lockon = groupCompetitorEntities(config).find((g) => g.id === 'takumi-lockon');
  assert.deepEqual(lockon.accounts.map((a) => a.channel).sort(), ['courses', 'note', 'youtube']);
});
