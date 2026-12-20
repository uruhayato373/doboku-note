#!/usr/bin/env node
/**
 * check-image-rules.mjs — AI 画像の経路と共通ルールの一本化を検査する。
 * codex-image.mjs を使うコードが config/image-generation.json の routes に全部あり、
 * 入口が実在し、先生の特徴の文を設定の外のコードへ書いていないこと。codex を codex-image.mjs の外から直接起動していないこと
 * （サイトの src と管理画面も走査する・DN-1015）。
 * 先生の教材案内は Tesseract (eng) で印字を検査。旧作の同一パス・SHAだけ除外する。
 * exit: 0 合格 / 1 違反 / 2 検査不成立（走査 0 件）
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { readDataset } from '../lib/dataset-io.mjs';
import { checkHelmet, helmetRuleErrors, isLegacyHelmet } from '../lib/teacher-helmet.mjs';
import { listFiles } from '../lib/fs-walk.mjs';
import { loadImageRules, routeViolations } from '../lib/image-rules.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';

const SELF = new Set(['scripts/lib/codex-image.mjs', 'scripts/lib/image-rules.mjs', 'scripts/checks/check-image-rules.mjs']);
const rules = loadImageRules(ROOT);
const files = ['scripts', 'src', 'tools/admin-app/src']
  .flatMap((dir) => listFiles(join(ROOT, dir), { match: (path) => /\.(?:mjs|cjs|js|ts|tsx)$/.test(path), allowMissing: true }))
  .map((path) => relative(ROOT, path)).filter((file) => !SELF.has(file));
const { callers, errors } = routeViolations(files, (f) => readFileSync(join(ROOT, f), 'utf8'), rules.routes, (f) => existsSync(join(ROOT, f)));
console.log(`check-image-rules: コード ${files.length} 件を走査 / Codex の呼び出し元 ${callers} 件 / 経路 ${rules.routes.length} 件`);
if (!files.length || !callers) { console.error('検査不成立: 走査の対象が 0 件'); process.exit(2); }

// 採用中のサイト教材案内だけを集める。過去版 previous と一般記事の写真は含めない。
const shared = JSON.parse(readFileSync(join(ROOT, 'content/site/_shared/pop-image.json'), 'utf8'));
const pe = JSON.parse(readFileSync(join(ROOT, 'content/site/pe-first-stage/_shared/pop-image.json'), 'utf8'));
const variants = [...Object.values(shared.tiles), ...[...Object.values(shared.families), pe.variants, ...Object.values(pe.leads)]
  .flatMap(group => [group.body, group.tile].filter(Boolean))];
const catalog = readDataset(ROOT, 'config.character-poses');
const instructions = listFiles(join(ROOT, 'content/coconala/products'), { match: (_, name) => name === 'pop-prompt-codex.md' });
const docs = [rules.policy, catalog.spec, ...instructions.map(path => relative(ROOT, path)), '.claude/skills/create-pop-image/SKILL.md', '.claude/knowledge/reference/character-asset-policy.md'];
errors.push(...helmetRuleErrors(rules, Object.fromEntries(docs.map(f => [f, readFileSync(join(ROOT, f), 'utf8')]))));
for (const pose of catalog.poses) {
  if (pose.quality?.status === 'ready' && /無地ヘルメット|印字なし/.test(pose.quality.note)) {
    errors.push(pose.slug + ': 印字のない先生素材を新規書き出しに使用できません');
  }
}
console.log(`制作手順 ${docs.length} 件 / 先生素材 ${catalog.poses.length} 点を照合`);
const cache = new Map();
let skipped = 0, verified = 0;
for (const { output, review, prompt } of variants) {
  try {
    const bytes = readFileSync(join(ROOT, output.path));
    if (isLegacyHelmet(output.path, bytes)) { skipped++; continue; }
    const proof = await checkHelmet(bytes, review?.helmetBox, { cache });
    if (proof.sha256 !== output.sha256 || !prompt?.includes(proof.text) || !review.result?.includes(proof.text)) {
      throw new Error('実体のSHA・指示・目視記録を確認してください');
    }
    verified++;
  } catch (error) { errors.push(output.path + ': ' + error.message); }
}
console.log(`教材案内 ${variants.length} 点 / 既存据え置き ${skipped} 点 / 印字OCR合格 ${verified} 点（異なる印字画像 ${cache.size} 点）`);
if (!verified) errors.push('印字を確認できた画像が0件です');
for (const error of errors) console.error(`FAIL: ${error}`);
if (errors.length) process.exit(1);
console.log('PASS: 経路の登録と共通ルールの一本化');
