import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSourceAuditRows, aiSourceTotals } from '../scripts/lib/ga4-source-audit.mjs';

const m = (o) => new Map(Object.entries(o));
const opts = { minUsers: 5, threshold: 0.8, aiSources: ['openai', 'claude.ai'] };

test('AI sources stay below the user floor; other small sources drop', () => {
  const all = m({ google: { users: 100, sessions: 150, engagementRate: 0.7 }, 'claude.ai': { users: 2, sessions: 3, engagementRate: 0.5 }, tiny: { users: 2, sessions: 2, engagementRate: 0.1 }, openai: { users: 40, sessions: 55, engagementRate: 0.8 } });
  const rows = buildSourceAuditRows(all, m({ google: { users: 99 }, openai: { users: 40 } }), m({ google: { users: 1 } }), opts);
  assert.deepEqual(rows.map((r) => r.source), ['google', 'openai', 'claude.ai']);
  assert.equal(rows[0].sessions, 150);
  assert.equal(rows[0].ai, undefined);
  assert.equal(rows[2].ai, true);
  assert.deepEqual(aiSourceTotals(rows), { sources: 2, users: 42, sessions: 58 });
});

test('no AI row means null, not zero', () => {
  const rows = buildSourceAuditRows(m({ google: { users: 10, sessions: 12, engagementRate: 0.6 } }), m({}), m({}), opts);
  assert.equal(aiSourceTotals(rows), null);
});

test('foreign-heavy sources are flagged; AI source with zero users is not written', () => {
  const rows = buildSourceAuditRows(m({ spam: { users: 10, sessions: 10, engagementRate: 0 }, openai: { users: 0, sessions: 0, engagementRate: 0 } }), m({}), m({ spam: { users: 9 } }), opts);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].flagged, true);
});
