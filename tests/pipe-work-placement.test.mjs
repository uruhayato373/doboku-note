// 管工事の CTA の級と年度の切り替え。守りたい事故: 試験が終わった年度の出題予想を出し続ける／翌年度に前年版が戻る／
// 2級のページに 1級限定の教材が出る。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import matter from 'gray-matter';
import { SITE_CONTENT_ROOT } from '../scripts/lib/repository-paths.mjs';

const require = createRequire(import.meta.url);
require('tsx/cjs');
const { resolvePlacement, resolveEndNoteSlot, resolveArticleMidNoteSlot, renderedNoteCards, renderedMagazineCardIds, categoryLeadMagazineId } = require('../src/lib/magazine-placement.ts');
const { sidebarProduct } = require('../src/lib/sidebar-discovery.ts');
const { resolveHubCta } = require('../src/lib/hub-cta.ts');
const { classifyDoc, isCareerDoc } = require('../src/lib/doc-classifier.ts');
const { NOTE_MAGAZINES } = require('../src/lib/note-magazines.ts');
const { buildLearningCatalog } = require('../src/lib/learning-catalog.ts');
const calendar = require('../config/exam-calendar.json');
const ledger = require('../config/site-cta-surfaces.json');

const YOSOU = 'pipe-work-1-r8-yosou';
const BANK = 'pipe-work-sekou-kijutsu-bank';
const jst = (s) => Date.parse(`${s}+09:00`);
const BEFORE = jst('2026-12-05T12:00:00');
const LAST = jst('2026-12-06T23:59:59');
const NEXT = jst('2026-12-07T00:00:00');
const TIMES = [BEFORE, LAST, NEXT, jst('2027-01-15T12:00:00'), jst('2027-12-04T12:00:00'), jst('2028-06-01T12:00:00')];

const docs = readdirSync(join(SITE_CONTENT_ROOT, 'pipe-work'), { withFileTypes: true })
  .filter((e) => e.isDirectory() && !e.name.startsWith('_'))
  .map((e) => {
    const { data, content } = matter(readFileSync(join(SITE_CONTENT_ROOT, 'pipe-work', e.name, 'article.mdx'), 'utf8'));
    return { meta: { ...data, slug: `pipe-work-${e.name}`, category: 'pipe-work' }, content };
  });

function at(nowMs, run) {
  const real = Date.now;
  Date.now = () => nowMs;
  try { return run(); } finally { Date.now = real; }
}

/** 1 ページに出る商品を、面ごとに返す */
function shown(doc, nowMs) {
  return at(nowMs, () => {
    const group = classifyDoc(doc.meta);
    const p = resolvePlacement(doc.meta.slug, group, isCareerDoc(doc.meta), renderedNoteCards(doc.content));
    return {
      top: p.top?.magazineId,
      mid: resolveArticleMidNoteSlot(p, group, doc.content)?.magazineId,
      end: resolveEndNoteSlot(p, doc.content)?.magazineId,
      sidebar: sidebarProduct('pipe-work', doc.meta, doc.content)?.id,
      cards: renderedMagazineCardIds(doc.content),
      scopeNotice: p.scopeNotice,
    };
  });
}
const ids = (s) => [s.top, s.mid, s.end, s.sidebar, ...s.cards].filter(Boolean);
const doc = (name) => docs.find((d) => d.meta.slug === `pipe-work-${name}`);

test('出題予想は令和8年度の第二次の当日 JST まで、概要の記事末だけに出る。翌日と翌年度はバンク', () => {
  assert.equal(calendar.exams['pipe-work-1'].events.r8Second.date, '2026-12-06');
  for (const t of [BEFORE, LAST]) {
    assert.deepEqual([shown(doc('guide-overview'), t).top, shown(doc('guide-overview'), t).end], [BANK, YOSOU]);
  }
  for (const t of TIMES.slice(2)) {
    assert.deepEqual([shown(doc('guide-overview'), t).top, shown(doc('guide-overview'), t).end], [BANK, BANK]);
  }
});

test('日付が台帳に無い・商品が未公開なら、試験前でも出題予想を出さない', () => {
  const events = calendar.exams['pipe-work-1'].events;
  const saved = events.r8Second;
  delete events.r8Second;
  try { assert.equal(shown(doc('guide-overview'), BEFORE).end, BANK); } finally { events.r8Second = saved; }
  const published = NOTE_MAGAZINES[YOSOU].published;
  NOTE_MAGAZINES[YOSOU].published = false;
  try { assert.equal(shown(doc('guide-overview'), BEFORE).end, BANK); } finally { NOTE_MAGAZINES[YOSOU].published = published; }
});

test('全ページ × 全時点: 出題予想は試験当日までの概要だけ。工程表は冒頭に出さず、一次は記事末だけで次の段階と書く', () => {
  assert.ok(docs.length >= 20, `ページ ${docs.length} 本`);
  let checked = 0;
  for (const d of docs) {
    for (const t of TIMES) {
      const s = shown(d, t);
      const where = `${d.meta.slug} ${new Date(t).toISOString()}`;
      if (ids(s).includes(YOSOU)) assert.ok(t <= LAST && d === doc('guide-overview'), where);
      assert.ok(ids(s).includes(BANK), `${where} にバンクの導線が無い`);
      if (d.meta.slug.includes('-primary-')) {
        assert.deepEqual([s.top, s.mid, s.sidebar, s.end], [undefined, undefined, undefined, BANK], where);
        assert.match(s.scopeNotice, /第一次検定を復習.*次の段階/, where);
      }
      // 工程表は級別の演習2本とバンクを本文の後半に手で置く（手置きがあると自動の記事末は出ない）
      if (d === doc('guide-kotei-hyo')) assert.deepEqual([s.top, s.end, s.cards], [undefined, undefined, ['pipe-work-1-kotei-3', 'pipe-work-2-kotei-tanbun', BANK]], where);
      checked += 1;
    }
  }
  console.log(`pipe-work-placement: ${docs.length} ページ × ${TIMES.length} 時点 = ${checked} 件`);
});

test('2級のページと、級を分けない面（資格トップ・台帳・/links の先頭）に 1級限定の商品を出さない', () => {
  const only1 = Object.values(NOTE_MAGAZINES).filter((m) => m.qualification === 'pipe-work' && /^1級/.test(m.title) && !m.title.includes('2級')).map((m) => m.id);
  assert.deepEqual(only1.sort(), ['pipe-work-1-enshu-pack', 'pipe-work-1-kotei-3', YOSOU, 'pipe-work-1-suikou-12']);
  const second = docs.filter((d) => d.meta.slug.includes('2kyu'));
  assert.ok(second.length >= 8, `2級のページ ${second.length} 本`);
  for (const t of TIMES) {
    for (const d of second) assert.ok(!ids(shown(d, t)).some((id) => only1.includes(id)), d.meta.slug);
    at(t, () => {
      assert.equal(categoryLeadMagazineId('pipe-work'), BANK);
      assert.equal(sidebarProduct('pipe-work')?.id, BANK);
      assert.equal(resolveHubCta('pipe-work'), null);
      const card = buildLearningCatalog().find((e) => e.id === 'pipe-work');
      assert.equal(card.featured.id, BANK);
      assert.equal(card.materials[0].id, BANK);
    });
  }
  const row = ledger.qualifications['pipe-work'];
  assert.ok(![row.product, ...(row.seasons ?? []).map((s) => s.product)].some((id) => only1.includes(id)));
});
