import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { checkHelmet, helmetRuleErrors, isLegacyHelmet } from '../scripts/lib/teacher-helmet.mjs';
import assert from 'node:assert/strict';
import { examPalette, loadImageRules, routeViolations, usesDiagramLed } from '../scripts/lib/image-rules.mjs';

const routes = [{ id: 'a', entry: 'a.mjs' }];
const codex = "import { generateWithCodex } from './lib/codex-image.mjs';";

test('登録された経路の Codex は通る', () => {
  const { callers, errors } = routeViolations(['a.mjs'], () => codex, routes, () => true);
  assert.equal(callers, 1);
  assert.deepEqual(errors, []);
});

test('台帳に無い経路の Codex は止める', () => {
  assert.match(routeViolations(['b.mjs'], () => codex, routes, () => true).errors.join(), /routes に無い/);
});

test('先生の特徴をコードへ書くと止める', () => {
  assert.match(routeViolations(['b.mjs'], () => '先生は黒縁眼鏡', routes, () => true).errors.join(), /先生の特徴/);
});

test('入口が消えた経路は止める', () => {
  assert.match(routeViolations([], () => '', routes, () => false).errors.join(), /入口が無い/);
});

test('資格の色はトークンから引き、未知の資格は推測しない', () => {
  assert.match(examPalette('concrete-engineer'), /#168080/);
  assert.throws(() => examPalette('unknown-exam'), /資格の色が無い/);
});

test('図解主体の資格は設定で分かれる', () => {
  assert.equal(usesDiagramLed('civil-construction-2'), true);
  assert.equal(usesDiagramLed('concrete-engineer'), false);
  assert.ok(loadImageRules().routes.some((route) => route.id === 'shorts'));
});

test('routeViolations: codex-image.mjs を通さない codex の直接起動を止める（DN-1015）', () => {
  const routes = [{ id: 'a', entry: 'a.mjs' }];
  for (const text of [
    "spawn('codex', ['exec'])",
    'execFileSync("codex", args)',
    'execSync(`codex exec --json ${p}`)',
    "spawnSync('codex.cmd', [])",
  ]) {
    assert.match(routeViolations(['a.mjs'], () => text, routes, () => true).errors.join(), /直接起動/, text);
  }
  assert.equal(routeViolations(['a.mjs'], () => "spawn('codexer', [])", routes, () => true).errors.length, 0, '別名は止めない');
});

test('先生のヘルメットは他のロゴ禁止と切り分けて共通設定で指定する', () => {
  const rules = loadImageRules();
  assert.match(rules.teacher.identity, /白ヘルメット.*紺色.*doboku-note/);
  assert.doesNotMatch(rules.teacher.identity, /無地/);
  assert.doesNotMatch(rules.textRule, /、ロゴは入れない/);
});

test('手作業の指示が共通設定に反したら止める。背景の指定には干渉しない', () => {
  const rules = loadImageRules();
  for (const instruction of ['ヘルメットは無地。', '無地の白ヘルメット', 'white plain helmet', 'blank white helmet', 'No logo, no price.']) {
    assert.equal(helmetRuleErrors(rules, { skill: instruction }).length, 1);
  }
  assert.deepEqual(helmetRuleErrors(rules, { skill: '背景は無地' }), []);
});

test('印字欄の空白・誤字・切れ・座標漏れは拒否。大小文字も区別する', async () => {
  const image = readFileSync(join(REPO_ROOT, 'content/site/civil-construction-1/_shared/img/cta-tile-tile-v2.webp'));
  const box = [848, 185, 411, 110];
  await assert.rejects(checkHelmet(image), /helmetBox/);
  await assert.rejects(checkHelmet(image, box, { crop: { left: 0, top: 0, width: 1100, height: 1000 } }), /切れる/);
  for (const text of ['', 'dobuku-note', 'Doboku-note', 'doboku note', 'doboku-note!']) {
    await assert.rejects(checkHelmet(image, box, { ocr: () => text }), /一致しません/);
  }
  const result = await checkHelmet(image, box, { ocr: () => 'doboku-note' });
  assert.equal(result.text, 'doboku-note');
  assert.deepEqual(result.box, box);
});

test('据え置きの例外は同一パス・同一実体だけ。差し替え済みの旧画像への巻き戻しも不可', () => {
  const baseline = JSON.parse(readFileSync(join(REPO_ROOT, '.claude/config/helmet-baseline.json'), 'utf8'));
  const path = Object.keys(baseline.files).find(p => p.startsWith('content/site/'));
  assert.ok(Object.keys(baseline.files).length <= 91);
  assert.ok(!baseline.files['content/site/civil-construction-1/_shared/img/cta-tile-tile-v1.webp']);
  if (path) {
    const bytes = readFileSync(join(REPO_ROOT, path));
    assert.ok(isLegacyHelmet(path, bytes));
    assert.ok(!isLegacyHelmet(path, Buffer.from('changed')));
    assert.ok(!isLegacyHelmet('other.webp', bytes));
  }
});
