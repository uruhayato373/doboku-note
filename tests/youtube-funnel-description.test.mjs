import assert from 'node:assert/strict';
import { test } from 'node:test';
import { examNotice, buildYoutubeFunnelDescription, coconalaCtaProblems, reviseYoutubeFunnelDescription, siteArticleCtaProblems } from '../scripts/lib/youtube-funnel-description.mjs';

test('予約済み概要欄の制作開示を保ち、noteを主CTA、無料サイト記事を補助CTAにする', () => {
  const old = [
    '受験者向けの解説です。', '',
    'この動画で分かること：強度の判定', '',
    '【この動画の制作について】', '監修者の説明。AIの利用範囲も示す。', '',
    '▼ 教材・完成答案で深掘りする', 'https://note.com/example?utm_campaign=pack', '',
    '※制度・日程は変更される場合があります。受検年度の公式情報も確認してください。', '音声：VOICEVOX:青山龍星', '', '#試験対策',
  ].join('\n');
  const primary = { label: '予想50問＋施工14問を見る（note有料教材）', url: 'https://note.com/example?utm_campaign=pack' };
  const site = 'https://doboku-note.com/exam/example/primary/properties?utm_campaign=pack';
  const updated = reviseYoutubeFunnelDescription(old, { primary, site });
  assert.ok(updated.indexOf(primary.url) < updated.indexOf('この動画で分かること'));
  assert.ok(updated.indexOf(site) > updated.indexOf('この動画で分かること'));
  assert.match(updated, /【この動画の制作について】\n監修者の説明。AIの利用範囲も示す。/);
  assert.equal(reviseYoutubeFunnelDescription(updated, { primary, site }), updated);
});

test('概要欄生成は主CTAを一つにし、追加リンクが無い動画も扱う', () => {
  const text = buildYoutubeFunnelDescription({ intro: '説明', promise: '学べる', primary: { label: '商品を見る', url: 'https://note.com/example' }, disclosure: '開示', exam: 'civil-construction-1', credit: '音声：VOICEVOX:青山龍星', hashtags: '#試験対策' });
  assert.equal((text.match(/https?:\/\//g) ?? []).length, 1);
  assert.ok(text.indexOf('商品を見る') < text.indexOf('学べる'));
  assert.deepEqual(text.split('\n').slice(0, 3), ['説明', '▼ 商品を見る', 'https://note.com/example']);
});

test("主CTAがサイト記事の概要欄は、先頭のリンクがその記事であれば通す（DN-1004）", () => {
  const target = "https://doboku-note.com/practice/construction-inspection-types";
  const text = buildYoutubeFunnelDescription({ intro: "説明", promise: "学べる", primary: { label: "サイトの詳しい解説を読む", url: target + "?utm_campaign=pack" }, disclosure: "開示", exam: "civil-construction-1", credit: "音声：VOICEVOX:青山龍星", hashtags: "#土木" });
  const links = text.split('\n').filter((l) => l.startsWith("https://doboku-note.com/"));
  assert.deepEqual(siteArticleCtaProblems(links, target), []);
  assert.match(siteArticleCtaProblems([], target)[0], /リンクが無い/);
  assert.match(siteArticleCtaProblems(["https://doboku-note.com/links?x=1", target], target)[0], /先頭に無い/);
});

test('主CTAがココナラの概要欄は、出品中の商品のURLが先頭にあるときだけ通す', () => {
  const service = { status: 'listed', serviceUrl: 'https://coconala.com/services/1' };
  assert.deepEqual(coconalaCtaProblems('説明\nhttps://coconala.com/services/1?utm_source=youtube\n本文', service), []);
  assert.match(coconalaCtaProblems('https://coconala.com/services/2', service)[0], /先頭に無い/);
  assert.match(coconalaCtaProblems('リンクなし', service)[0], /先頭に無い/);
  assert.match(coconalaCtaProblems('https://coconala.com/services/1', { ...service, status: 'suspended' })[0], /出品中でない/);
  assert.match(coconalaCtaProblems('https://coconala.com/services/1', undefined)[0], /出品中でない/);
});

test('受検と書くのは施工管理技士だけで、ほかの資格は受験と書く（DN-0110）', () => {
  assert.match(examNotice('civil-construction-1'), /受検年度/);
  for (const exam of ['pe-construction', 'pe-comprehensive-management', 'concrete-chief-engineer']) assert.match(examNotice(exam), /受験年度/);
  assert.throws(() => examNotice(undefined), /資格 id/);
});
