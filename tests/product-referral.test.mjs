// tests/product-referral.test.mjs
//
// 商品への送客（GA4 product_impression / product_click・DN-0947）の販売先 ID の読み取りと、AnalyticsProvider への配線を固定する。
// 守りたい事故: 推測した ID を送って販売台帳と突き合わない／a8mat の + が空白に化ける／イベントがキーイベントの定義から漏れる。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  createImpressionTracker,
  PRODUCT_CLICK_EVENT,
  PRODUCT_IMPRESSION_DWELL_MS,
  PRODUCT_IMPRESSION_EVENT,
  productReferralOf,
  productReferralParams,
} from '../src/lib/product-referral.mjs';
import { buildProductFunnel, buildProductIndex } from '../scripts/lib/product-sales.mjs';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

test('note の記事・マガジン・メンバーシップは販売先のキーで読む（UTM が付いても同じ）', () => {
  assert.deepEqual(productReferralOf('https://note.com/dobokunote/m/mfa3fcffdd85d?utm_source=doboku-note'), { destination: 'note', productId: 'mfa3fcffdd85d' });
  assert.deepEqual(productReferralOf('https://note.com/dobokunote/n/n824a4ea20acf'), { destination: 'note', productId: 'n824a4ea20acf' });
  assert.deepEqual(productReferralOf('https://note.com/dobokunote/membership/join'), { destination: 'note', productId: 'membership' });
});

test('ほかのアカウントの note・note のトップは送らない', () => {
  assert.equal(productReferralOf('https://note.com/someone/n/n0123abcd'), null);
  assert.equal(productReferralOf('https://note.com/dobokunote'), null);
});

test('ココナラ・Amazon・A8・もしもは販売先の ID を読む', () => {
  assert.deepEqual(productReferralOf('https://coconala.com/services/4341188'), { destination: 'coconala', productId: '4341188' });
  assert.deepEqual(productReferralOf('https://www.amazon.co.jp/dp/B0H8HW139T?tag=x-22'), { destination: 'amazon', productId: 'B0H8HW139T' });
  assert.deepEqual(productReferralOf('https://px.a8.net/svt/ejp?a8mat=4B5OO5+FHBA2+5B0Y+NTZCH'), { destination: 'a8', productId: '4B5OO5+FHBA2+5B0Y+NTZCH' });
  // ココナラの A8 商品リンクは、飛び先の出品の番号で送る（全サービス同じ a8mat なので、a8mat ではどの出品か分からない）
  assert.deepEqual(productReferralOf('https://px.a8.net/svt/ejp?a8mat=4B3RUY+AINQAI+2PEO+1NIX2A&a8ejpredirect=https%3A%2F%2Fcoconala.com%2Fservices%2F4317349'), { destination: 'coconala', productId: '4317349' });
  assert.deepEqual(productReferralOf('https://af.moshimo.com/af/c/click?a_id=5868364&p_id=4183&pc_id=10609&pl_id=57940'), { destination: 'moshimo', productId: '4183' });
});

test('サイト内・相対 URL・形の合わない URL は null', () => {
  for (const href of ['/exam/pe-first-stage/', 'https://doboku-note.com/exam/', 'https://coconala.com/users/1', 'https://px.a8.net/svt/ejp?a8mat=bad', '', null]) {
    assert.equal(productReferralOf(href), null, String(href));
  }
});

test('パラメータは販売先・商品 ID・登録済みの cta_placement', () => {
  assert.deepEqual(productReferralParams({ destination: 'note', productId: 'm1' }, 'article-mid'), { product_destination: 'note', product_id: 'm1', cta_placement: 'article-mid' });
  assert.equal(productReferralParams({ destination: 'note', productId: 'm1' }, '').cta_placement, '(unknown)');
});

test('AnalyticsProvider が表示とクリックを送り、クリックだけがキーイベントの定義にある', () => {
  const provider = readFileSync(join(ROOT, 'src/components/providers/AnalyticsProvider.tsx'), 'utf8');
  assert.match(provider, /action: PRODUCT_CLICK_EVENT/);
  assert.match(provider, /action: PRODUCT_IMPRESSION_EVENT/);
  const desired = JSON.parse(readFileSync(join(ROOT, 'config/ga4-admin-desired-state.json'), 'utf8'));
  const keyEvents = desired.keyEvents.map((k) => k.eventName);
  assert.ok(keyEvents.includes(PRODUCT_CLICK_EVENT));
  assert.ok(!keyEvents.includes(PRODUCT_IMPRESSION_EVENT));
  const params = desired.customDimensions.map((d) => d.parameterName);
  for (const p of ['product_destination', 'product_id', 'cta_placement']) assert.ok(params.includes(p), p);
});

// 時計と背面タブを手で進める
function harness() {
  let now = 0;
  let hidden = false;
  let seq = 0;
  const timers = new Map();
  const sent = [];
  const tracker = createImpressionTracker({
    onImpression: (target) => sent.push(target),
    isHidden: () => hidden,
    setTimer: (fn, ms) => { timers.set(++seq, { fn, at: now + ms }); return seq; },
    clearTimer: (id) => timers.delete(id),
  });
  const advance = (ms) => {
    now += ms;
    for (const [id, t] of [...timers]) if (t.at <= now) { timers.delete(id); t.fn(); }
  };
  const setHidden = (value) => { hidden = value; tracker.visibilityChange(); };
  return { tracker, sent, advance, setHidden, timers };
}

test('表示は 50% 以上が 1 秒続いたときだけ、同じ対象は 1 回', () => {
  const h = harness();
  h.tracker.update('a', 0.49);
  h.advance(5000);
  assert.deepEqual(h.sent, [], '半分未満');
  h.tracker.update('a', 0.5);
  h.advance(PRODUCT_IMPRESSION_DWELL_MS - 1);
  assert.deepEqual(h.sent, [], '1 秒未満');
  h.advance(1);
  assert.deepEqual(h.sent, ['a'], 'ちょうど 50%・1 秒');
  h.tracker.update('a', 0);
  h.tracker.update('a', 1);
  h.advance(5000);
  assert.deepEqual(h.sent, ['a']);
});

test('1 秒の前に画面外へ出たら数えず、戻ったら最初から数える', () => {
  const h = harness();
  h.tracker.update('a', 1);
  h.advance(900);
  h.tracker.update('a', 0);
  h.advance(900);
  h.tracker.update('a', 1);
  h.advance(999);
  assert.deepEqual(h.sent, []);
  h.advance(1);
  assert.deepEqual(h.sent, ['a']);
});

test('背面タブでは数えず、画面に戻ったら 1 秒を数え直す', () => {
  const h = harness();
  h.tracker.update('a', 1);
  h.advance(900);
  h.setHidden(true);
  h.advance(10_000);
  assert.deepEqual(h.sent, []);
  h.setHidden(false);
  h.advance(999);
  assert.deepEqual(h.sent, []);
  h.advance(1);
  assert.deepEqual(h.sent, ['a']);
});

test('背面で開いたページは戻るまで数えず、背面の間に画面外へ出た対象は戻っても数えない', () => {
  const h = harness();
  h.setHidden(true);
  h.tracker.update('a', 1);
  h.tracker.update('b', 1);
  h.advance(5000);
  assert.equal(h.timers.size, 0);
  h.tracker.update('b', 0);
  h.setHidden(false);
  h.advance(1000);
  assert.deepEqual(h.sent, ['a']);
  h.tracker.dispose();
  assert.equal(h.timers.size, 0);
});

test('表示 0 でクリックだけの案内は、クリック率を出さない（0 除算や 100% 超にしない）', () => {
  const report = { meta: {}, rows: [{ destination: 'note', productId: 'n1', placement: 'article-top', eventName: 'product_click', eventCount: 1 }] };
  const [row] = buildProductFunnel({ report, ledgers: [], index: buildProductIndex([]) }).rows;
  assert.deepEqual([row.impressions, row.clicks, row.ctr], [0, 1, null]);
});

test('再描画で同じリンクをもう一度観測しても、表示は延びず二重にも数えない', () => {
  const h = harness();
  h.tracker.update('a', 1);
  h.advance(600);
  h.tracker.update('a', 1);
  h.advance(400);
  assert.deepEqual(h.sent, ['a'], '最初に見えてから 1 秒');
  h.tracker.update('a', 1);
  h.advance(5000);
  assert.deepEqual(h.sent, ['a']);
});

test('次のページの新しい計測は数え直し、前のページの待ち中の表示は移動後に送らない', () => {
  const first = harness();
  first.tracker.update('a', 1);
  first.advance(999);
  first.tracker.dispose();
  first.advance(5000);
  assert.deepEqual(first.sent, []);
  const next = harness();
  next.tracker.update('a', 1);
  next.advance(PRODUCT_IMPRESSION_DWELL_MS);
  assert.deepEqual(next.sent, ['a']);
});

test('商品の計測はページごとに作り直し、中クリックは数えて右クリックは数えない', () => {
  const provider = readFileSync(join(ROOT, 'src/components/providers/AnalyticsProvider.tsx'), 'utf8');
  const effect = provider.slice(provider.indexOf('// 商品への送客'));
  assert.match(effect, /e\.type === "auxclick" && e\.button !== 1\) return;/);
  assert.match(effect, /addEventListener\("auxclick", onClick/);
  assert.match(effect, /const observed = new WeakSet<Element>\(\);/, '二重の観測を避ける記録は effect の中');
  assert.match(effect, /tracker\.dispose\(\);\s*};\s*}, \[pathname\]\);/);
});
