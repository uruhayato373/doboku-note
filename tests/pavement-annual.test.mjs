import { parsePavementQuestions } from '../src/lib/pavement-questions.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'node-html-parser';
import { buildSync } from 'esbuild';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const GRADES = [1, 2];
const REIWA_YEARS = [4, 5, 6, 7, 8];
const OFFICIAL_PREFIX = 'https://www.dohkenkyo.or.jp/';
const BACK_LINK = '/exam/pavement#sec-pastExam';
const DISCLAIMER = '公式解答ではありません';

const pad = (n) => String(n).padStart(2, '0');
const slugOf = (grade, year) => `grade-${grade}-r${pad(year)}`;
const hrefOf = (grade, year) => `/exam/pavement/past-exams/${slugOf(grade, year)}`;
const westernYear = (year) => 2018 + year;
const articlePath = (slug) => path.join(REPO_ROOT, 'content/site/pavement', slug, 'article.mdx');
const pages = GRADES.flatMap((grade) => REIWA_YEARS.map((year) => ({ grade, year, slug: slugOf(grade, year) })));

test('対象10ページの記事が存在し、frontmatterで過去問として公開されている', () => {
  assert.equal(pages.length, 10);
  for (const { slug } of pages) {
    const file = articlePath(slug);
    assert.ok(existsSync(file), file);
    const fm = readFileSync(file, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/);
    assert.ok(fm, slug + ' frontmatter');
    assert.match(fm[1], /^group: past-exam\r?$/m, slug);
    assert.match(fm[1], /^published: true\r?$/m, slug);
  }
});

test('各記事に免責・一覧への戻り先があり、協会PDFが対応する級と年度を指す', () => {
  for (const { grade, year, slug } of pages) {
    const text = readFileSync(articlePath(slug), 'utf8');
    assert.ok(text.includes(DISCLAIMER), slug + ' disclaimer');
    assert.ok(text.includes(BACK_LINK), slug + ' back link');
    const pdfs = [...text.matchAll(/https:\/\/www\.dohkenkyo\.or\.jp\/\S*?(\d{4})_H(\d)_i\.pdf/g)];
    assert.ok(pdfs.length >= 1, slug + ' pdf');
    for (const [, y, g] of pdfs) {
      assert.equal(Number(y), westernYear(year), slug + ' pdf year');
      assert.equal(Number(g), grade, slug + ' pdf grade');
    }
  }
});

test('両級5年分の全500問が連番で番号が重複せず、各問題に開閉解説と公式httpsリンクがある', () => {
  for (const { grade, year, slug } of pages) {
    const text = readFileSync(articlePath(slug), 'utf8');
    const headings = [...text.matchAll(/^## 問題 No\.(\d+) \S.*$/gm)];
    assert.equal(headings.length, grade === 1 ? 60 : 40, slug);
    const questions = parsePavementQuestions(text, grade, year, hrefOf(grade, year));
    const held = [];
    const numbers = headings.map((m) => m[1]);
    assert.equal(new Set(numbers).size, numbers.length, slug + ' duplicate');
    headings.forEach((m, i) => {
      const end = i + 1 < headings.length ? headings[i + 1].index : text.length;
      const section = text.slice(m.index, end);
      const details = section.match(/<details[\s\S]*?<\/details>/);
      const label = slug + ' No.' + m[1];
      assert.equal(Number(m[1]), i + 1, label);
      assert.ok(section.includes('[問' + m[1] + 'を原本で解く'), label);
      assert.ok(section.includes('/exam/pavement?grade=' + grade + '&topic='), label);
      assert.match(section, /^根拠\s+.*\]\(https:\/\/[^)\s]+\)/m, label);
      if (section.includes('判定保留')) {
        assert.ok(!section.includes('独自解答'), label);
        held.push(i + 1);
      }
      assert.ok(details, label + ' details');
      assert.ok(details[0].includes('<summary>解答・解説</summary>'), label + ' summary');
      assert.match(details[0], /\]\(https:\/\/[^)\s]+\)/, label + ' link');
    });
    assert.deepEqual(questions.map((q) => q.no), numbers.map(Number).filter((n) => !held.includes(n)), slug);
    assert.equal(new Set(questions.map((q) => q.href)).size, questions.length);
  }
});

test('PavementPractice の年度リンクは期待する10件と完全一致し、公式リンクと混ざらない', () => {
  const source = `
    import React from 'react';
    import { renderToStaticMarkup } from 'react-dom/server';
    import PavementPractice from '@/components/category/PavementPractice';
    process.stdout.write(JSON.stringify(renderToStaticMarkup(<PavementPractice />)));
  `;
  const { outputFiles } = buildSync({ stdin: { contents: source, loader: 'tsx', resolveDir: REPO_ROOT },
    bundle: true, platform: 'node', format: 'cjs', packages: 'external', alias: { 'server-only': './node_modules/server-only/empty.js' }, write: false });
  const html = JSON.parse(execFileSync(process.execPath, ['-'], { input: outputFiles[0].text, cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }));
  const root = parse(html);
  const hrefs = root.querySelectorAll('a[data-cta-placement="pavement-year"]').map((a) => a.getAttribute('href')).sort();
  const expected = pages.map((p) => hrefOf(p.grade, p.year)).sort();
  assert.deepEqual(hrefs, expected);
  assert.equal(new Set(hrefs).size, hrefs.length);
  assert.equal(root.querySelectorAll(`a[href^="${OFFICIAL_PREFIX}"][data-cta-placement="pavement-year"]`).length, 0);
  assert.ok(root.querySelectorAll(`a[href^="${OFFICIAL_PREFIX}"]`).length >= 1);
});
