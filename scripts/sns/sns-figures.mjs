#!/usr/bin/env node
/**
 * sns-figures.mjs — Instagram のカルーセルと X のカードの図解を、原稿（figures.json）から Codex で作る（生成 → 独立監査 → 書き出し）。
 *
 *   npm run sns-figures -- --spec <figures.json>                       # 描く文字の検査と、次に何をするか（書かない・Codex を呼ばない）
 *   npm run sns-figures -- --spec <figures.json> --generate            # 足りない画像だけを作る（--spec は , 区切りで複数・同時に 3 枚）
 *   npm run sns-figures -- --spec <figures.json> --retry <id,…> --fix "<直す指示>" --generate
 *   npm run sns-figures -- --spec <figures.json> --queue               # 監査へ渡す一覧（JSON）
 *   npm run sns-figures -- --spec <figures.json> --record <判定.json> --by ai-image-fidelity-auditor
 *   npm run sns-figures -- --spec <figures.json> --export <フォルダ>   # 全部 ok のときだけ、配信の寸法で書き出す
 *
 * 原稿: { exam, format: "feed"|"xcard", sources: [根拠の記事], images: [{ id, texts: [描く文字], scene: "絵の指示", teacher?: true }] }
 * 記録: 原稿の隣の figures.state.json（画像の sha・指示の sha・判定）。画像は .tmp/media/sns-figures/ に置き、Git に入れない。
 * 罠: 判定は画像の sha に付く。原稿の texts・scene を変えると作り直しになる。作り直しは 1 枚 3 回まで。
 * exit: 0 正常 / 1 検査の不合格・未判定の書き出し / 2 1 枚も作れなかった
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import sharp from 'sharp';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { discardGenerated, defaultCodexModel, generateWithCodexAsync } from '../lib/codex-image.mjs';
import { examPalette, loadImageRules } from '../lib/image-rules.mjs';
import { readJsonIf, writeJson } from '../lib/json-io.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { applyFix, buildFigurePrompt, figureErrors, figureStage, ratioOk } from '../lib/sns-figures.mjs';

const CONCURRENCY = 3;
const args = parseCliArgs({
  spec: { type: 'string' }, generate: { type: 'boolean' }, retry: { type: 'string' }, fix: { type: 'string' },
  queue: { type: 'boolean' }, record: { type: 'string' }, by: { type: 'string' }, export: { type: 'string' },
});
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const rules = loadImageRules(ROOT);

const works = String(args.spec ?? '').split(',').filter(Boolean).map((file) => {
  const path = resolve(ROOT, file);
  const spec = JSON.parse(readFileSync(path, 'utf8'));
  const statePath = relative(ROOT, join(dirname(path), 'figures.state.json'));
  const state = readJsonIf(ROOT, statePath) ?? { schemaVersion: 1, images: {} };
  const key = relative(join(ROOT, 'content/sns'), dirname(path)).replaceAll('/', '--');
  return { path, spec, state, statePath, dir: join('.tmp/media/sns-figures', key) };
});
if (!works.length) { console.error('--spec が要る'); process.exit(1); }
const errors = works.flatMap((w) => [
  ...figureErrors(w.spec, rules.formats).map((e) => `${relative(ROOT, w.path)}: ${e}`),
  ...(w.spec.sources ?? []).filter((s) => !existsSync(join(ROOT, s))).map((s) => `${relative(ROOT, w.path)}: 根拠の記事が無い ${s}`),
]);
if (errors.length) { for (const e of errors) console.error(`FAIL: ${e}`); process.exit(1); }

const promptOf = (w, image) => buildFigurePrompt({ image, format: rules.formats[w.spec.format], rules, palette: examPalette(w.spec.exam, ROOT) });
const stageOf = (w, image) => figureStage(w.state.images[image.id], sha(promptOf(w, image)));

if (args.retry) {
  for (const w of works) for (const image of w.spec.images) {
    if (args.retry !== 'all' && !args.retry.split(',').includes(image.id)) continue;
    w.state.images[image.id] = applyFix(w.state.images[image.id], args.fix);
    writeJson(ROOT, w.statePath, w.state);
  }
}

if (args.generate) {
  const jobs = works.flatMap((w) => w.spec.images.filter((i) => stageOf(w, i) === 'generate').map((image) => ({ w, image })));
  let made = 0, stop = null;
  const reference = join(ROOT, rules.references.character);
  const next = async () => {
    for (let job = jobs.shift(); job && !stop; job = jobs.shift()) {
      const { w, image } = job;
      const base = promptOf(w, image);
      const prior = w.state.images[image.id] ?? {};
      const prompt = prior.fix ? `${base}\n前回の不合格の直し: ${prior.fix}` : base;
      try {
        const out = await generateWithCodexAsync(prompt, null, { images: image.teacher ? [reference] : [] });
        if (!out) { console.log(`画像なし ${image.id}`); continue; }
        const buf = readFileSync(out);
        const { width, height } = await sharp(buf).metadata();
        const row = { ...prior, promptSha256: sha(base), attempts: (prior.attempts ?? 0) + 1, model: defaultCodexModel(), generatedAt: new Date().toISOString(), verdict: null, width, height };
        if (!ratioOk({ width, height }, rules.formats[w.spec.format])) {
          Object.assign(row, { verdict: 'fail', reason: `比率が違う ${width}x${height}`, fix: `出力の縦横比を ${rules.formats[w.spec.format].width}:${rules.formats[w.spec.format].height} にする` });
        } else {
          row.sha256 = sha(buf);
          row.path = join(w.dir, `${image.id}.${row.sha256.slice(0, 8)}.png`);
          mkdirSync(join(ROOT, w.dir), { recursive: true });
          copyFileSync(out, join(ROOT, row.path));
          made += 1;
        }
        w.state.images[image.id] = row;
        writeJson(ROOT, w.statePath, w.state);
        discardGenerated(out);
        console.log(`${row.path ? '作成' : '比率外'} ${relative(ROOT, dirname(w.path))} ${image.id} ${width}x${height}`);
      } catch (error) { stop = error; }
    }
  };
  const target = jobs.length;
  await Promise.all(Array.from({ length: CONCURRENCY }, next));
  console.log(`生成: 対象 ${target} 枚 / 作成 ${made} 枚`);
  if (stop) { console.error(stop.message); process.exit(2); }
  if (target && !made) process.exit(2);
}

if (args.record) {
  const verdicts = JSON.parse(readFileSync(resolve(ROOT, args.record), 'utf8'));
  let count = 0;
  for (const v of verdicts) for (const w of works) {
    const row = Object.values(w.state.images).find((r) => r.sha256 && r.sha256 === v.sha256);
    if (!row) continue;
    if (!['ok', 'fail'].includes(v.verdict) || !args.by) { console.error('判定は ok か fail・--by が要る'); process.exit(1); }
    Object.assign(row, { verdict: v.verdict, reason: v.reason ?? '', by: args.by, ...(v.verdict === 'fail' ? { fix: v.reason } : { fix: undefined }) });
    count += 1;
    writeJson(ROOT, w.statePath, w.state);
  }
  console.log(`記録: 判定 ${verdicts.length} 件 / 反映 ${count} 件`);
  if (count !== verdicts.length) process.exit(1);
}

if (args.queue) {
  console.log(JSON.stringify(works.flatMap((w) => w.spec.images.filter((i) => stageOf(w, i) === 'audit').map((i) => ({
    spec: relative(ROOT, w.path), id: i.id, sha256: w.state.images[i.id].sha256, img: join(ROOT, w.state.images[i.id].path),
    texts: i.texts, scene: i.scene, teacher: Boolean(i.teacher), sources: w.spec.sources,
  }))), null, 1));
  process.exit(0);
}

if (args.export) {
  if (works.length !== 1) { console.error('--export は 1 件ずつ'); process.exit(1); }
  const [w] = works;
  const pending = w.spec.images.filter((i) => stageOf(w, i) !== 'ok');
  if (pending.length) { console.error(`未合格 ${pending.length} 枚: ${pending.map((i) => i.id).join(', ')}`); process.exit(1); }
  const { width, height } = rules.formats[w.spec.format];
  const dir = resolve(ROOT, args.export);
  mkdirSync(dir, { recursive: true });
  for (const i of w.spec.images) {
    const src = join(ROOT, w.state.images[i.id].path);
    if (sha(readFileSync(src)) !== w.state.images[i.id].sha256) { console.error(`画像の sha が違う: ${i.id}`); process.exit(1); }
    const out = sharp(src).resize(width, height, { fit: 'cover' }).flatten({ background: '#ffffff' });
    // X の下書きの画像は PNG（.gitignore と drive-vault の x-rendered-image の型）、Instagram は JPEG
    await (w.spec.format === 'xcard' ? out.png().toFile(join(dir, `${i.id}.png`)) : out.jpeg({ quality: 92 }).toFile(join(dir, `${i.id}.jpg`)));
  }
  console.log(`書き出し ${w.spec.images.length} 枚（${width}x${height}）→ ${relative(ROOT, dir)}`);
}

for (const w of works) {
  const count = {};
  for (const i of w.spec.images) { const s = stageOf(w, i); count[s] = (count[s] ?? 0) + 1; }
  console.log(`${relative(ROOT, dirname(w.path))}: ${w.spec.images.length} 枚 ${JSON.stringify(count)}`);
}
