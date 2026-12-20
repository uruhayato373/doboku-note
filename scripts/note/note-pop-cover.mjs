#!/usr/bin/env node
/**
 * note-pop-cover.mjs — note 記事の見出し画像を、Codex で文字まで描く POP 画像にする（候補の生成 → 目視 → 採用の 2 段）。
 * 2026-12-03 運営者決定で note の表紙を Codex に統一する（新しく公開する記事から。公開済みは売上・閲覧の多い順に差し替える）。
 *
 *   npm run note-pop-cover -- --article <記事のパスの一部> [--candidates 2] [--model <m>]
 *       frontmatter の cover:（leadIn・headline・hi＋hiSuffix・benefit・任意の badge・scene・pose）から指示を組み、
 *       候補を .tmp/note-pop/<記事>/ に出す。原寸と note の一覧のカード幅（320px）を並べた確認用の画像と、描く文字の一覧を出す。
 *       一致した記事が複数あれば順に作る（同時に 3 本まで・1 回 8 本まで。Codex の枠を一度に使い切らない）。採用はしない。
 *   npm run note-pop-cover -- --adopt <記事のパスの一部> --candidate .tmp/note-pop/<記事>/cand-1.png --helmet-box x,y,幅,高さ --review "<確かめたこと>"
 *       候補を記事の img/cover-pop.<sha8>.png に置き、Drive vault（note-article-cover-pop）へ上げて読み直しを確かめてから、
 *       frontmatter の cover.pop にファイル名を書き、制作記録（記事のフォルダの pop-image.json）を残す。
 *       以後、公開（note-publish）・週次の同期・手元の生成（generate-note-covers）はこの画像を表紙に使う。
 *
 * 罠:
 * - Codex を呼ぶ前に、描く文字を検査する（notePopErrors: 主見出しの欠け・価格や合格の保証の語・長すぎる文字）。止まったら原稿の cover: を直す。
 * - 生成した候補が 1280:670 から 2% を超えて外れたら（2% 以内は描画のときに、はみ出した側だけを中央で削る）、その場で .rejected.png にして確認用の画像を作らない（引き伸ばさない）。
 * - 合否は人か ai-image-fidelity-auditor が文字を 1 文字ずつ照合して決める。このスクリプトは合格と言わない。
 * - 採用画像は Git 管理外。原本は Drive vault だけにあるので、--adopt は vault への保存を確かめられないと frontmatter を書かない。
 * - 参照画像の既定は承認済みのココナラ POP（config/image-generation.json の prompts.notePop.reference・Drive vault の coconala-asset）。
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { basename, dirname, join, relative, resolve } from 'node:path'
import sharp from 'sharp'
import { parseCliArgs } from '../lib/cli-args.mjs'
import { generateWithCodexAsync } from '../lib/codex-image.mjs'
import { driveGroupFor, loadDriveConfig, resolveVaultRoot, vaultAbsFor, vaultRelFor } from '../lib/drive-vault.mjs'
import { examPalette, loadImageRules } from '../lib/image-rules.mjs'
import { todayJst } from '../lib/jst-date.mjs'
import { transformMdxFile } from '../lib/mdx-io.mjs'
import { loadNoteCoverInventory } from '../lib/note-cover-inventory.mjs'
import { checkHelmet } from '../lib/teacher-helmet.mjs'
import { buildNotePopPrompt, notePopCropBox, notePopErrors, notePopFileName, notePopRatioOk, notePopTexts, setCoverPop } from '../lib/note-pop-cover.mjs'
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs'

const MAX_ARTICLES = 8
const CONCURRENCY = 3
const VAULT_GROUP = 'note-article-cover-pop'

const args = parseCliArgs({
  article: { type: 'string' },
  candidates: { type: 'integer', default: 1 },
  model: { type: 'string' },
  adopt: { type: 'string' },
  'helmet-box': { type: 'string' },
  candidate: { type: 'string' },
  review: { type: 'string' },
})

const rel = (path) => relative(ROOT, path)
const workName = (target) => `${basename(dirname(target.source))}${basename(target.source).replace(/^article|\.md$/g, '')}`

async function findTargets(part) {
  const { targets } = await loadNoteCoverInventory(ROOT)
  return targets.filter((t) => t.kind === 'article' && t.key.includes(part))
}

/** 参照画像を手元のファイルにする（Codex に添付するにはファイルが要る）。手元に無ければ Drive vault から .tmp へ写す */
function referenceFile(repoRel) {
  const local = join(ROOT, repoRel)
  if (existsSync(local)) return local
  const group = driveGroupFor(repoRel, loadDriveConfig())
  const { root: vaultRoot, reason } = resolveVaultRoot()
  if (!group || !vaultRoot) throw new Error(`参照画像が無い: ${repoRel}（${reason ?? 'Drive vault の group 未登録'}）`)
  const src = vaultAbsFor(vaultRoot, vaultRelFor(repoRel, group))
  const out = join(ROOT, '.tmp/note-pop/_reference', basename(repoRel))
  mkdirSync(dirname(out), { recursive: true })
  copyFileSync(src, out)
  return out
}

async function reviewSheet(file) {
  const big = await sharp(file).resize({ width: 960 }).toBuffer()
  const bigMeta = await sharp(big).metadata()
  const card = await sharp(file).resize({ width: 320 }).toBuffer()
  const sheet = file.replace(/\.png$/, '-review.jpg')
  await sharp({ create: { width: 960 + 24 + 320, height: bigMeta.height, channels: 3, background: '#ffffff' } })
    .composite([{ input: big, left: 0, top: 0 }, { input: card, left: 984, top: 0 }])
    .jpeg({ quality: 85 }).toFile(sheet)
  return sheet
}

async function generateOne(target, rules, reference) {
  const name = workName(target)
  const errors = notePopErrors(target.input)
  if (errors.length) return { name, ok: false, message: `ABORT（Codex は呼んでいない・原稿の cover: を直す）: ${errors.join(' / ')}` }
  const prompt = buildNotePopPrompt(target.input, rules, examPalette(target.input.examKey, ROOT))
  const outDir = join(ROOT, '.tmp/note-pop', name)
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, 'prompt.txt'), `${prompt}\n`)
  writeFileSync(join(outDir, 'texts.json'), `${JSON.stringify({ source: target.source, texts: notePopTexts(target.input) }, null, 2)}\n`)
  const n = Math.max(1, Math.min(3, args.candidates))
  const results = await Promise.all(Array.from({ length: n }, () => generateWithCodexAsync(prompt, args.model ?? null, { images: [reference] }).catch((error) => {
    console.error(`  ${name}: ${error.message}`)
    return null
  })))
  const lines = []
  let usable = 0
  for (const [i, raw] of results.entries()) {
    if (!raw) continue
    const file = join(outDir, `cand-${i + 1}.png`)
    copyFileSync(raw, file)
    const meta = await sharp(file).metadata()
    if (!notePopRatioOk(meta.width, meta.height)) {
      const rejected = file.replace(/\.png$/, '.rejected.png')
      renameSync(file, rejected)
      lines.push(`  REJECT ${rel(rejected)}  ${meta.width}×${meta.height} は 1280:670 ではない（採用不可）`)
      continue
    }
    usable += 1
    lines.push(`  ${rel(file)}  ${meta.width}×${meta.height}  確認用: ${rel(await reviewSheet(file))}`)
  }
  return { name, ok: usable > 0, made: results.filter(Boolean).length, n, usable, lines, texts: notePopTexts(target.input) }
}

async function generate(part) {
  const targets = await findTargets(part)
  if (!targets.length) { console.error(`記事が見つからない: ${part}`); process.exit(1) }
  if (targets.length > MAX_ARTICLES) { console.error(`一致が ${targets.length} 本ある（1 回 ${MAX_ARTICLES} 本まで）。パスを絞る`); process.exit(2) }
  const rules = loadImageRules(ROOT)
  const reference = referenceFile(rules.prompts.notePop.reference)
  console.log(`[note-pop] 対象 ${targets.length} 本 / 候補 ${Math.max(1, Math.min(3, args.candidates))} 枚ずつ / 参照 ${rules.prompts.notePop.reference}`)
  const results = []
  for (let i = 0; i < targets.length; i += CONCURRENCY) {
    results.push(...await Promise.all(targets.slice(i, i + CONCURRENCY).map((t) => generateOne(t, rules, reference))))
  }
  for (const r of results) {
    console.log(`\n[note-pop] ${r.name}: ${r.ok ? `使える候補 ${r.usable} 枚（生成 ${r.made}/${r.n}）` : (r.message ?? `使える候補が無い（生成 ${r.made}/${r.n}）`)}`)
    for (const line of r.lines ?? []) console.log(line)
    if (r.texts) console.log(`  描く文字（1 文字ずつ照合する）: ${r.texts.map((t) => `${t.role}「${t.text}」`).join(' / ')}`)
  }
  const failed = results.filter((r) => !r.ok).length
  console.log(`\n[note-pop] 生成できた記事 ${results.length - failed}/${results.length} 本（採用は --adopt で 1 本ずつ）`)
  if (failed) process.exit(1)
}

async function adopt(part) {
  if (!args.candidate || !args.helmetBox || !args.review) { console.error('使い方: --adopt <記事のパスの一部> --candidate <png> --helmet-box x,y,幅,高さ --review "<確かめたこと>"'); process.exit(2) }
  const targets = await findTargets(part)
  if (targets.length !== 1) { console.error(`採用は 1 本ずつ（一致 ${targets.length} 本: ${part}）`); process.exit(2) }
  const [target] = targets
  const candidate = resolve(ROOT, args.candidate)
  if (!existsSync(candidate)) { console.error(`ABORT: 候補が無い ${args.candidate}`); process.exit(1) }
  const buf = readFileSync(candidate)
  const meta = await sharp(buf).metadata()
  if (!notePopRatioOk(meta.width, meta.height)) { console.error(`ABORT: 縦横比が 1280:670 から外れている（${meta.width}×${meta.height}）。引き伸ばさずに作り直す`); process.exit(1) }
  const box = args.helmetBox?.split(',').map(v => /^\d+$/.test(v.trim()) ? Number(v) : NaN)
  const helmet = await checkHelmet(buf, box, { crop: notePopCropBox(meta.width, meta.height) })
  const hash = helmet.sha256
  const articleAbs = join(ROOT, target.source)
  const fileName = notePopFileName(basename(target.source), hash)
  const dest = join(dirname(articleAbs), 'img', fileName)
  mkdirSync(dirname(dest), { recursive: true })
  writeFileSync(dest, buf)
  // 原本は Drive vault にしか残らない（Git 管理外）。保存と読み直しを確かめられないなら原稿は書かない
  const sync = spawnSync(process.execPath, [join(ROOT, 'scripts/storage/drive-vault-sync.mjs'), '--group', VAULT_GROUP, '--commit'], { cwd: ROOT, stdio: 'inherit' })
  if (sync.status !== 0) { console.error(`ABORT: Drive vault（${VAULT_GROUP}）へ保存できない。原稿は書いていない（手元の ${rel(dest)} は残した）`); process.exit(1) }
  const promptFile = join(dirname(candidate), 'prompt.txt')
  const recordPath = join(dirname(articleAbs), 'pop-image.json')
  const record = existsSync(recordPath) ? JSON.parse(readFileSync(recordPath, 'utf8')) : { schemaVersion: 1, covers: {} }
  record.covers[basename(target.source)] = {
    adoptedAt: todayJst(),
    file: `img/${fileName}`,
    reference: loadImageRules(ROOT).prompts.notePop.reference,
    texts: notePopTexts(target.input),
    prompt: existsSync(promptFile) ? readFileSync(promptFile, 'utf8').trim() : null,
    generated: { tool: 'Codex ImageGen（scripts/lib/codex-image.mjs）', size: [meta.width, meta.height], sha256: hash },
    helmet,
    review: args.review,
  }
  writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`)
  transformMdxFile(articleAbs, (raw) => setCoverPop(raw, fileName))
  console.log(`[note-pop] 採用: ${target.source} → img/${fileName}（sha256=${hash}）`)
  console.log(`[note-pop] 制作記録: ${rel(recordPath)} / frontmatter の cover.pop を書いた`)
  console.log('[note-pop] 次: 原稿と pop-image.json を commit する。公開（note-publish）と週次の同期がこの画像を表紙に使う')
}

if (args.adopt) await adopt(args.adopt)
else if (args.article) await generate(args.article)
else { console.error('使い方: --article <記事のパスの一部> [--candidates N] ／ --adopt <記事のパスの一部> --candidate <png> --helmet-box x,y,幅,高さ --review "<確かめたこと>"'); process.exit(2) }
