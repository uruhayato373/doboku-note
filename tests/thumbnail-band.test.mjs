// 写真の下帯の出し分け（DN-1514・2026-12-21 表示監査）。帯が途中で切れる枠を作らないことを、台帳の全ページ × 実際の枠の内幅で確かめる。
// 枠の内幅は ArticleThumbRow の外枠（124/168px・128/188/204px）から左右の罫線 1px ずつを引いた値。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bandPlan, bandMinWidth, bandSupplement } from '../src/lib/thumbnail-band.ts';

const ledger = JSON.parse(readFileSync(new URL('../config/site-thumbnails.json', import.meta.url), 'utf8'));
const pages = Object.entries(ledger.pages).flatMap(([category, entries]) =>
  Object.entries(entries).filter(([, v]) => v.version).map(([key, v]) => ({ id: `${category}/${key}`, text: v.text, short: v.short })));
const LIST_INNER = [122, 126, 166, 186, 202];
const CARD_INNER = [280, 320, 375];

/** コンテナクエリのクラスから、内幅 w で見えるかを決める（flex / hidden と @min-[Npx]: の順に後勝ち） */
function visibleAt(className, w) {
  let shown = false;
  for (const token of className.split(/\s+/)) {
    const m = token.match(/^@min-\[(\d+)px\]:(flex|hidden)$/);
    if (m) { if (w >= Number(m[1])) shown = m[2] === 'flex'; }
    else if (token === 'flex') shown = true;
    else if (token === 'hidden') shown = false;
  }
  return shown;
}

test('台帳の全ページが対象（0 件の緑にしない）', () => {
  assert.ok(pages.length > 500, `pages=${pages.length}`);
});

test('小型枠（96px）は帯を出さない', () => {
  for (const p of pages) assert.deepEqual(bandPlan(p, 'small'), [], p.id);
});

test('一覧の枠: どの幅でも見える帯は 1 本以下で、文字が枠の内幅に収まる', () => {
  let shown = 0;
  let omitted = 0;
  for (const p of pages) {
    const plan = bandPlan(p, 'list');
    for (const w of LIST_INNER) {
      const visible = plan.filter((b) => visibleAt(b.className, w));
      assert.ok(visible.length <= 1, `${p.id} @${w}: ${visible.length} 本`);
      if (visible.length) {
        shown += 1;
        assert.ok(bandMinWidth(visible[0].text) <= w, `${p.id} @${w}: 「${visible[0].text}」は ${bandMinWidth(visible[0].text)}px 要る`);
      } else omitted += 1;
    }
  }
  console.log(`検査 ${pages.length} ページ × ${LIST_INNER.length} 幅: 帯あり ${shown}・省略 ${omitted}`);
  assert.ok(shown > omitted, '帯を省きすぎている');
});

test('上に画像のカードは収まる帯を出す', () => {
  for (const p of pages) {
    const [band] = bandPlan(p, 'card');
    for (const w of CARD_INNER) if (visibleAt(band.className, w)) assert.ok(bandMinWidth(band.text) <= w, `${p.id} @${w}`);
    assert.ok(visibleAt(band.className, 375), `${p.id}: 375px のカードで帯が出ない`);
  }
});

test('短い名前のあるページは、正式な名前が収まらない狭い一覧で短い名前を出し、広い一覧で正式な名前に戻す', () => {
  const withShort = pages.filter((p) => p.short);
  assert.ok(withShort.length >= 1);
  for (const p of withShort) {
    const plan = bandPlan(p, 'list');
    const at = (w) => plan.find((b) => visibleAt(b.className, w))?.text;
    // 正式な名前が 122px に収まらないときだけ短い名前（収まるなら正式な名前のまま）
    assert.equal(at(122), bandMinWidth(p.text) <= 122 ? p.text : p.short, p.id);
    assert.equal(at(202), p.text, p.id);
  }
});

test('帯にしか無い識別の語は題名の隣に補う', () => {
  assert.equal(bandSupplement('トンネル', { text: 'トンネル（山岳工法）' }), '山岳工法');
  assert.equal(bandSupplement('トンネル', { text: 'トンネル' }), null);
  assert.equal(bandSupplement('鉄道', { text: '鉄道・地下構造物' }), '地下構造物');
  assert.equal(bandSupplement('上下水道', { text: '施設管理と事業' }), null);
  assert.equal(bandSupplement('上下水道', null), null);
  assert.equal(bandSupplement('盛土', { text: '盛土の施工と締固め' }), null);
});
