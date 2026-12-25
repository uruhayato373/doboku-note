#!/usr/bin/env node
/**
 * youtube-metadata-plan.mjs — 公開済み動画の概要欄の修正を、方針で承認して反映するための同期計画を作る（手順は video-factory.md「公開済み動画の概要欄を直す」）。
 *
 *   node scripts/youtube/youtube-metadata-plan.mjs --out <content/sns/youtube/metadata-plans/計画.json> [--base origin/develop] [--limit N] [--skip <既存の計画.json>]
 *       # 文面（youtube.json）を直した作業ツリーで打つ。比較元の版と概要欄が違う公開済みの動画だけを、変更前の全文つきで計画に入れる（戻すときの控えを兼ねる）
 *   node scripts/youtube/youtube-metadata-plan.mjs --out <計画.json> --record <判定.json>
 *       # 監査したエージェントの判定 [{ publicationId, toSha256, verdict: pass|fail, note }] を計画へ写す。toSha256 が今の文面と違う判定は受け付けない
 *
 * YouTube には触らない。承認は registry auto-approve-metadata、反映は youtube-single-publish.yml の sync-funnel。
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { loadRegistry, resolveCopy } from '../lib/content-registry.mjs';
import { readJson, writeJson } from '../lib/json-io.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { METADATA_REPAIR_KIND } from '../lib/youtube-metadata-repair.mjs';

const args = parseCliArgs({ out: { type: 'string' }, base: { type: 'string', default: 'origin/develop' }, limit: { type: 'number' }, skip: { type: 'string', multiple: true }, record: { type: 'string' } }, undefined, {
  onUnknown: (arg) => { throw new Error(`知らない引数: ${arg}`); },
});
if (!/^content\/sns\/youtube\/metadata-plans\/[a-z0-9-]+\.json$/.test(args.out ?? '')) throw new Error('--out <content/sns/youtube/metadata-plans/計画.json> が要る');
const out = join(ROOT, args.out);
const sha = (value) => createHash('sha256').update(value).digest('hex');

if (args.record) {
  const plan = readJson(ROOT, args.out);
  const verdicts = JSON.parse(readFileSync(args.record, 'utf8'));
  const items = new Map(plan.items.map((i) => [i.publicationId, i]));
  const at = new Date().toISOString();
  for (const v of verdicts) {
    const item = items.get(v.publicationId);
    if (!item) throw new Error(`計画に無い: ${v.publicationId}`);
    if (v.toSha256 !== item.toSha256) throw new Error(`監査した文面が今の計画と違う: ${v.publicationId}`);
    if (!['pass', 'fail'].includes(v.verdict) || !v.note) throw new Error(`判定か理由が無い: ${v.publicationId}`);
    item.review = { verdict: v.verdict, note: v.note, at, toSha256: v.toSha256 };
  }
  writeJson(ROOT, args.out, plan);
  const count = (verdict) => plan.items.filter((i) => i.review?.verdict === verdict).length;
  console.log(`監査の記録: 対象 ${plan.items.length} / 記録 ${verdicts.length} / 合格 ${count('pass')} / 不合格 ${count('fail')} / 未監査 ${plan.items.filter((i) => !i.review).length}`);
  process.exit(0);
}

if (existsSync(out)) throw new Error(`計画がもうある（監査の記録を消さないため上書きしない）: ${args.out}`);
const git = (...a) => execFileSync('git', ['-c', 'core.quotepath=false', ...a], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const changed = new Set(git('diff', '--name-only', args.base, '--', 'content/sns/video-packs').split('\n').filter((f) => f.endsWith('.json')));
const skip = new Set(args.skip.flatMap((p) => readJson(ROOT, p).items.map((i) => i.publicationId)));
const pubs = loadRegistry(ROOT).publications.filter((p) => p.channel === 'youtube' && changed.has(p.copy?.split('#')[0]));
const before = new Map([...new Set(pubs.map((p) => p.copy.split('#')[0]))].map((f) => [f, JSON.parse(git('show', `${args.base}:${f}`))]));
const items = [];
const others = [];
for (const pub of pubs) {
  const [file, key = ''] = pub.copy.split('#');
  const old = key.split('/').filter(Boolean).reduce((node, seg) => (Array.isArray(node) ? node.find((x) => x?.key === seg || x?.id === seg) : node?.[seg]), before.get(file));
  const copy = resolveCopy(ROOT, pub.copy);
  if (!old || old.description === copy.description || skip.has(pub.id)) continue;
  if (pub.status !== 'published') { others.push(`${pub.id}（${pub.status}）`); continue; }
  items.push({
    publicationId: pub.id, videoId: pub.platform.id, publishAt: pub.publishAt, repairKind: METADATA_REPAIR_KIND, expectedTitle: old.title,
    fromSha256: sha(old.description), toSha256: sha(copy.description), fromDescription: old.description,
  });
}
const picked = args.limit ? items.slice(0, args.limit) : items;
if (!picked.length) throw new Error('対象の動画が無い（文面を直した作業ツリーで打つ）');
writeJson(ROOT, args.out, { schemaVersion: 1, channelId: 'UCHRnXPqoc0Hls8nXiK_ZYqA', items: picked });
console.log(`同期計画: 文面を直したファイル ${changed.size} / 概要欄が違う公開済みの動画 ${items.length} / 計画に入れた ${picked.length}${others.length ? ` / 公開済みでないので外した ${others.length}: ${others.join('、')}` : ''}`);
