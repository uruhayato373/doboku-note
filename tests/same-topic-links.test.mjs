// 同じ論点へのリンク（過去問の解説の末尾・1級土木の教科書の節末）。行き先が黙って切れる・自分や同じ年度を指すのを止める。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT, SITE_CONTENT_ROOT } from '../scripts/lib/repository-paths.mjs';
import { buildSameTopicLinks, examPage, yearInHeading } from '../scripts/build/build-same-topic-links.mjs';
import { isSameQuestion, parseQuestions, subjectOf } from '../scripts/lib/same-topic.mjs';
import { extractHeadings } from '../scripts/lib/heading-id.mjs';
import { isUnpublishedMdx } from '../scripts/lib/mdx-published.mjs';
import { loadTsModule } from './lib/load-ts.mjs';

const { pages } = JSON.parse(readFileSync(join(REPO_ROOT, 'src/config/same-topic-links.json'), 'utf8'));
const docs = JSON.parse(readFileSync(join(REPO_ROOT, 'src/config/doc-meta-index.json'), 'utf8'));

const CATEGORIES = ['civil-construction-1', 'civil-construction-2', 'pe-first-stage', 'pe-comprehensive-management', 'surveyor', 'pavement', 'pipe-work',
  'building-construction', 'concrete-chief-engineer', 'it-passport', 'fundamental-information-engineer', 'applied-information-engineer', 'administrative-scrivener'];
const cache = new Map();
function page(slug) {
  if (!cache.has(slug)) {
    const category = CATEGORIES.find((c) => slug.startsWith(`${c}-`));
    const dir = slug.slice(category.length + 1);
    const path = join(SITE_CONTENT_ROOT, category, dir, 'article.mdx');
    assert.ok(existsSync(path), `記事が無い: ${slug}`);
    const content = readFileSync(path, 'utf8');
    assert.ok(!isUnpublishedMdx(content), `非公開の記事: ${slug}`);
    assert.ok(slug in (docs.docs ?? docs), `公開の索引に無い: ${slug}`);
    const questions = new Map(parseQuestions(content).map((q) => [q.anchor, q]));
    // 経験記述の行き先は問題 1 の見出し（解答欄は設問2 の下にある）
    const experience = category.startsWith('civil-') && dir.startsWith('secondary-')
      && extractHeadings(content, { minLevel: 2 }).find((h) => /^問題\s*1$/.test(h.text));
    if (experience && !questions.has(experience.id)) {
      const asked = [...questions.values()].find((q) => /設問\s*2/.test(q.heading));
      if (asked) questions.set(experience.id, { ...asked, anchor: experience.id, heading: experience.text });
    }
    cache.set(slug, { category, dir, content, questions });
  }
  return cache.get(slug);
}
const yearOf = (slug, q) => examPage(page(slug).category, page(slug).dir).year ?? yearInHeading(q.heading);

test('全リンクの元と行き先の見出しが実在し、自分・同じ年度・同じ問を指さない', () => {
  let checked = 0;
  for (const [slug, { q = {} }] of Object.entries(pages)) {
    for (const [anchor, [to, toAnchor]] of Object.entries(q)) {
      const from = page(slug).questions.get(anchor);
      const target = page(to).questions.get(toAnchor);
      assert.ok(from, `元の問が無い: ${slug}#${anchor}`);
      assert.ok(target, `行き先の問が無い: ${slug}#${anchor} → ${to}#${toAnchor}`);
      assert.ok(!(slug === to && anchor === toAnchor), `自己参照: ${slug}#${anchor}`);
      assert.notEqual(yearOf(slug, from), yearOf(to, target), `同じ年度: ${slug}#${anchor} → ${to}#${toAnchor}`);
      assert.ok(!isSameQuestion(from, target), `同じ問: ${slug}#${anchor} → ${to}#${toAnchor}`);
      checked++;
    }
  }
  assert.ok(checked > 1000, `検査 ${checked} 件`);
});

test('第2次検定: 2級 令和7年度から別の年度へ結ばれ、行き先は同じ級の第2次検定', () => {
  assert.ok(Object.keys(pages['civil-construction-2-secondary-r07']?.q ?? {}).length >= 1);
  let checked = 0;
  for (const [slug, { q = {} }] of Object.entries(pages)) {
    const family = /^civil-construction-[12]-secondary-/.exec(slug)?.[0];
    if (!family) continue;
    for (const [to] of Object.values(q)) { assert.ok(to.startsWith(family), `${slug} → ${to}`); checked++; }
  }
  assert.ok(checked >= 150, `検査 ${checked} 件`);
});

test('教科書の節末: H2 と行き先の問が実在し、3 問の部品がある節には出さず、同じ問を 2 度使わない', () => {
  let checked = 0;
  for (const [slug, { s = {} }] of Object.entries(pages)) {
    if (!Object.keys(s).length) continue;
    assert.match(slug, /^civil-construction-1-textbook-/);
    const { content } = page(slug);
    const h2 = extractHeadings(content, { minLevel: 2 }).filter((h) => h.level === 2);
    const sections = content.split(/^(?=##\s)/m).filter((x) => /^##\s/.test(x));
    for (const [anchor, [to, toAnchor]] of Object.entries(s)) {
      const at = h2.findIndex((h) => h.id === anchor);
      assert.ok(at >= 0, `節が無い: ${slug}#${anchor}`);
      assert.ok(!sections[at].includes('<TopicQuiz'), `3 問の部品と重複: ${slug}#${anchor}`);
      assert.ok(page(to).questions.get(toAnchor), `行き先の問が無い: ${to}#${toAnchor}`);
      checked++;
    }
    assert.equal(new Set(Object.values(s).map((v) => `${v[0]}#${v[1]}`)).size, Object.keys(s).length, `同じ問の重複: ${slug}`);
  }
  assert.ok(checked >= 30, `検査 ${checked} 件`);
});

test('索引は現在の記事と対応データから作り直したものと一致する', () => {
  assert.deepEqual(pages, buildSameTopicLinks().pages, 'npm run build-same-topic-links で作り直す');
});

test('主題: 広すぎる語・指示語・主題の無い書き出しは結ばない', () => {
  assert.equal(subjectOf('盛土の締固め管理に関する次の記述のうち，適当なものはどれか。'), '盛土の締固め管理');
  assert.equal(subjectOf('「労働基準法」上，労働時間に関する次の記述'), '労働基準法上,労働時間');
  assert.equal(subjectOf('コンクリートに関する次の記述のうち'), null);
  assert.equal(subjectOf('次の図に関する記述のうち'), null);
  assert.equal(subjectOf('労働安全衛生法令上，作業主任者の選任を必要とする作業はどれか。'), null);
});

test('解説の無い節は設問にしない', () => {
  assert.deepEqual(parseQuestions('## 問題 No.1\n\n水準測量に関する次の記述\n'), []);
});

test('差し込み: 解説の末尾に 1 件だけ、節のリンクは次の H2 の直前に置く', async () => {
  const { default: plugin } = await loadTsModule('src/lib/rehype-same-topic.ts');
  const el = (tagName, properties = {}, children = []) => ({ type: 'element', tagName, properties, children });
  const answer = () => ({ type: 'mdxJsxFlowElement', name: 'details', attributes: [{ name: 'data-answer' }], children: [] });
  const tree = { type: 'root', children: [
    el('h2', { id: 'a' }), answer(), answer(),
    el('h2', { id: 'b' }), el('p'),
    el('h2', { id: 'c' }), answer(),
  ] };
  plugin({ q: { a: ['/x#y', '令和6年度 問題 No.1'] }, s: { b: ['/x#z', '令和7年度 問題 No.2'] } })(tree);
  const [, first, second, , , sectionLink, , third] = tree.children;
  assert.equal(first.children.length, 1);
  assert.equal(first.children[0].children[1].properties.href, '/x#y');
  assert.equal(first.children[0].children[1].properties.dataCta, 'nav');
  assert.equal(second.children.length, 0);
  assert.equal(third.children.length, 0);
  assert.equal(sectionLink.children[1].properties.href, '/x#z');
});

test('空欄の書き方（［　］・［ ］・（　　　）・［ア］）が違っても、同じ問いは同じ文として比べる', async () => {
  const { plain } = await import('../scripts/lib/same-topic.mjs');
  const forms = ['［　］', '［ ］', '（　　　）', '　　　'].map((b) => plain(`抜取検査に関する次の記述の、${b}に入る語句はどれか。`));
  assert.equal(new Set(forms).size, 1, forms.join(' / '));
  assert.equal(plain('これは［ア］という。'), plain('これは　ア　という。'));
});
