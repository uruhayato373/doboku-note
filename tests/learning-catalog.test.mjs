import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('tsx/cjs');
const { buildLearningCatalog } = require('../src/lib/learning-catalog.ts');
const { surfaceLeadProductId } = require('../src/lib/cta-surfaces.ts');
const { products } = require('../config/products.json');
const categories = require('../src/config/categories.json');
const catalog = buildLearningCatalog();
const all = catalog.flatMap((exam) => [...exam.materials, ...exam.support]);
const byId = new Map(all.map((product) => [product.id, product]));

test('全公開資格の一覧と目次を作れ、商品がない資格にも無料学習の入口がある', () => {
  const expected = categories.filter((category) => category.area === 'exam' && category.visible !== false);
  assert.ok(expected.length >= 14);
  assert.deepEqual(new Set(catalog.map((exam) => exam.id)), new Set(expected.map((category) => category.slug)));
  for (const exam of catalog) {
    assert.equal(exam.siteHref, `/exam/${exam.id}`);
    assert.ok(exam.shortLabel);
  }
  const fisheries = catalog.find((exam) => exam.id === 'pe-fisheries');
  assert.ok(fisheries);
  assert.equal(fisheries.materials.length, 0);
});

test('公開・受付中の全商品を網羅し、取り下げ・休止・準備中の商品を出さない', () => {
  const available = products.filter(({ channel, catalog: c }) =>
    channel === 'note' ? c.published && c.noteUrl && !c.retiredAt && !c.shelvedAt
      : channel === 'kindle' ? c.status === 'live'
        : channel === 'coconala' && c.status === 'listed');
  assert.ok(available.length > 0);
  assert.deepEqual(new Set(byId.keys()), new Set(available.map((product) => product.id)));
  for (const exam of catalog) {
    const ids = [...exam.materials, ...exam.support].map((product) => product.id);
    assert.equal(new Set(ids).size, ids.length, `${exam.id} 内に重複商品がない`);
  }
  console.log(`learning-catalog: 対象 ${available.length} 商品 / 確認 ${byId.size} 商品`);
});

test('上下水道・舗装・管工事・測量の教材と、複数資格向けの支援を正しい入口へ置く', () => {
  for (const id of ['pe-water-supply', 'pavement', 'pipe-work', 'surveyor']) {
    assert.ok(catalog.find((exam) => exam.id === id)?.materials.length, `${id} に教材がある`);
  }
  // 業務内容の詳細と口頭の単独の添削は 2026-11-30 に休止し、各部門の月額の添削に含めた
  for (const [id, monthly] of [['pe-construction', 'coconala-pe-construction-monthly'], ['pe-comprehensive-management', 'coconala-pe-sokan-monthly'], ['pe-water-supply', 'coconala-pe-water-monthly']]) {
    const support = catalog.find((exam) => exam.id === id).support.map((product) => product.id);
    assert.ok(support.includes(monthly));
  }
  for (const id of ['civil-construction-1', 'civil-construction-2']) {
    assert.ok(catalog.find((exam) => exam.id === id).support.some((product) => product.id === 'coconala-tensaku-4theme'));
  }
  assert.equal(catalog.find((exam) => exam.id === 'pe-first-stage').support.length, 0);
});

test('2026-10-31 の発信の優先順（技術士一次が先頭・コンクリートは主力教材へ直行）を保つ', () => {
  const head = ['pe-first-stage', 'pe-construction', 'pe-comprehensive-management',
    'concrete-engineer', 'concrete-chief-engineer', 'concrete-diagnostician',
    'civil-construction-1', 'civil-construction-2', 'rccm'];
  assert.deepEqual(catalog.slice(0, head.length).map((exam) => exam.id), head);
  // 主力の教材は広い面の台帳（config/site-cta-surfaces.json・DN-1223）がいま出す商品（季節の商品か、もくじの無い資格の主商品）。
  // 日付で変わるので、台帳の読み手（surfaceLeadProductId）と一致することを全資格で見る
  const featured = Object.fromEntries(catalog.map((exam) => [exam.id, exam.featured?.id ?? null]));
  let compared = 0;
  for (const exam of catalog) {
    const lead = surfaceLeadProductId(exam.id) ?? null;
    if (lead && !exam.materials.some((product) => product.id === lead)) continue;
    assert.equal(featured[exam.id], lead, `${exam.id} の主力教材`);
    compared += 1;
  }
  assert.ok(compared >= 14, `比べた資格 ${compared} 件`);
  assert.ok(['pe1-chokuzen-pack', 'pe1-takuitsu-pdf'].includes(featured['pe-first-stage']), `技術士一次の主力教材: ${featured['pe-first-stage']}`);
  // もくじへ寄せる資格のカードには、主力の教材があっても全教材の一覧（もくじ）を残す
  for (const id of ['concrete-engineer', 'concrete-chief-engineer', 'rccm', 'pe-water-supply']) {
    assert.match(catalog.find((exam) => exam.id === id).noteIndex?.href ?? '', /note\.com\/dobokunote\/n\//);
  }
});

test('主要教材の順序と計測URLを保持する', () => {
  for (const exam of catalog) {
    const channels = new Set(exam.materials.map((product) => product.channel));
    const previewChannels = new Set(exam.materials.slice(0, 3).map((product) => product.channel));
    assert.deepEqual(previewChannels, channels);
  }
  for (const product of byId.values()) {
    const original = products.find((record) => record.id === product.id).catalog;
    const url = new URL(product.href);
    if (product.channel === 'note') {
      assert.equal(url.hostname, 'note.com');
      assert.equal(url.searchParams.get('utm_content'), `links-${product.id}`);
    } else if (product.channel === 'kindle') {
      assert.equal(url.pathname, `/dp/${original.asin}`);
    } else {
      assert.equal(url.searchParams.get('a8ejpredirect'), original.serviceUrl);
    }
  }
});

test('既存のnote目次へ誘導し、目次未整備の資格は主要教材を利用できる', () => {
  const { mokujiFor } = require('../src/lib/note-mokuji.ts');
  const { QUALIFICATION_TO_EXAM_KEY } = require('../src/lib/exam-brand.ts');
  for (const exam of catalog) {
    const qualification = categories.find((category) => category.slug === exam.id).qualification ?? exam.id;
    const index = mokujiFor(QUALIFICATION_TO_EXAM_KEY[qualification]);
    if (index) {
      assert.ok(exam.noteIndex);
      const url = new URL(exam.noteIndex.href);
      assert.equal(url.origin + url.pathname, index.noteUrl);
      assert.ok(url.searchParams.get('utm_content')?.startsWith('mokuji-'));
    } else assert.equal(exam.noteIndex, null);
  }
  assert.ok(catalog.find((exam) => exam.id === 'pe-first-stage').materials.length);
});

test('もくじを持つ資格は、主力の行に資格か商品の画像が付く', () => {
  const withIndex = catalog.filter((exam) => exam.noteIndex);
  assert.ok(withIndex.length >= 10, `もくじを持つ資格 ${withIndex.length} 件`);
  for (const exam of withIndex) {
    assert.ok(exam.leadImage, `${exam.id} の画像が無い（content/site/_shared/pop-image.json の tiles）`);
    assert.equal(exam.leadImage.target, exam.featured?.id ?? 'mokuji', `${exam.id} の画像を付ける行`);
  }
  assert.match(catalog.find((exam) => exam.id === 'surveyor').leadImage.src, /\/posts\/surveyor\//);
});

test('価格・割引説明・運営メモを表示用のデータに含めない', () => {
  const allowed = ['id', 'channel', 'title', 'form', 'href', 'deadline'];
  for (const product of byId.values()) assert.deepEqual(Object.keys(product).sort(), [...allowed, ...(product.channel === 'coconala' ? ['plan'] : []), ...('audience' in product ? ['audience'] : [])].sort());
  for (const product of byId.values()) {
    assert.doesNotMatch(product.title + product.deadline, /[¥￥]|[\d,]+円|[%％].*(?:OFF|オフ|割引)/i);
  }
});

test('受付中の添削は単発と月額を区別し、休止中の添削は選び方の材料に入れない', () => {
  const support = buildLearningCatalog().flatMap((exam) => exam.support);
  assert.ok(support.length > 0);
  assert.ok(support.every((product) => product.plan === 'single' || product.plan === 'monthly'));
  assert.ok(support.filter((product) => product.id.endsWith('-monthly')).every((product) => product.plan === 'monthly'));
  assert.ok(support.filter((product) => product.id.endsWith('-shindan')).every((product) => product.plan === 'single'));
  assert.ok(!support.some((product) => product.id === 'coconala-cce-essay-tensaku'));
});
