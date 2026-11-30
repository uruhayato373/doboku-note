// Kindle 配布物(EPUB＋表紙)を catalog に基づいて再生成し、scripts/kindle-dist/ へ置いて、作り直した分だけ private R2（正本）へ上げる。
// 上げたら manifest（.claude/state/assets/manifest.json）が変わるので commit する。作業フォルダ .tmp/kindle-<id>/ は消す。
// scripts/kindle-dist/ は R2 のキャッシュ（git 追跡しない）。古くなった手元は毎日の掃除（disk-hygiene の kindle-dist-cache）が消す。
// EPUB は各 buildSpec または A 系の buildTheme から決定的に再ビルドし、表紙は cover spec から再合成する。
// ただし公開済みの版は再ビルドで同じ内容にならないことがある（asset-storage-policy §9）ので、R2 の実体を残す。
//
// 使い方:
//   node scripts/kindle/sync-kindle-dist.mjs             # ready 状態の全新刊(B-F)のみ再ビルド→kindle-dist へ
//                                                  # （live/in_review は保護のため skip。id 明示時は status を問わない）
//   node scripts/kindle/sync-kindle-dist.mjs e-01 d-01   # 指定 id のみ（status を問わず再ビルド）
//   node scripts/kindle/sync-kindle-dist.mjs --no-upload e-01  # R2 へ上げない（試しに作るだけ。手元が R2 より新しい状態が残る）
// ~/Downloads への配置はしない（KDP へ出すときに kdp-batch が R2 から置き、終わったら消す）。

import { execFileSync } from 'node:child_process'
import { readFileSync, copyFileSync, mkdirSync, existsSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { artifactRelPaths, kindleCoverSpecPath, loadKindleCatalog, selectSyncTargets } from '../lib/kindle-catalog.mjs'
import { REPO_ROOT as REPO } from '../lib/repository-paths.mjs'

const DIST = resolve(REPO, 'scripts/kindle-dist')
mkdirSync(DIST, { recursive: true })

const args = process.argv.slice(2)
const noUpload = args.includes('--no-upload')
if (args.includes('--downloads')) console.log('--downloads は廃止（KDP へ出すときに kdp-batch が R2 から ~/Downloads へ置き、終わったら消す）')
const ids = args.filter((a) => !a.startsWith('--'))

// 対象選定ロジック（id 無指定時は live/in_review を保護）は scripts/lib/kindle-catalog.mjs に
// 一本化し、tests/kindle-sync-targets.test.mjs で回帰を固定する（実行系はここに置かない）。
const { targets, skipped } = selectSyncTargets(loadKindleCatalog(), ids)
if (skipped.length) {
  console.log(`保護のため skip（live/in_review 等 ${skipped.length} 冊。id 明示で再ビルド可）: ${skipped.map((b) => b.id).join(' ')}`)
}
const books = targets

const node = process.execPath
let done = 0
const rebuilt = [] // R2 へ上げる repo 相対パス
for (const b of books) {
  const id = b.id
  const outDir = resolve(REPO, `.tmp/kindle-${id}`)
  // 1) EPUB 再ビルド。A 系は catalog の buildTheme、B-G 系は buildSpec を使う。
  let epub
  if (b.buildSpec) {
    execFileSync(node, [resolve(REPO, b.builder), '--spec', resolve(REPO, b.buildSpec)], { cwd: REPO, stdio: 'ignore' })
    epub = resolve(outDir, `${id}.epub`)
  } else {
    execFileSync(node, [resolve(REPO, b.builder), '--theme', b.buildTheme, '--format', 'epub', '--outDir', outDir], { cwd: REPO, stdio: 'ignore' })
    epub = resolve(outDir, `${b.buildTheme}.epub`)
  }
  if (!existsSync(epub)) { console.error(`EPUB 生成失敗: ${id}`); continue }
  const rel = artifactRelPaths(b)
  const epubDest = rel.epub ? resolve(REPO, rel.epub) : resolve(DIST, `${id}.epub`)
  mkdirSync(dirname(epubDest), { recursive: true })
  copyFileSync(epub, epubDest)
  rebuilt.push(rel.epub ?? `scripts/kindle-dist/${id}.epub`)
  // 2) 表紙 再合成
  const coverSpec = resolve(REPO, kindleCoverSpecPath(id))
  // 全面を画像生成で作った POP 表紙（spec に adoptedImage がある本）は組版で作り直さない。
  // 作り直すと採用済みの表紙が旧組版へ戻る（2026-11-10・C 系の令和8年度版）。採用画像は private R2 の kindle-dist が正本
  const adopted = existsSync(coverSpec) ? JSON.parse(readFileSync(coverSpec, 'utf8')).adoptedImage : null
  if (adopted) {
    process.stdout.write(`[表紙は採用画像を維持: ${adopted}] `)
  } else if (existsSync(coverSpec)) {
    const cover = resolve(outDir, `${id}.jpg`)
    execFileSync(node, [resolve(REPO, 'scripts/kindle-covers/build-kindle-cover.mjs'), '--spec', coverSpec, '--out', cover], { cwd: REPO, stdio: 'ignore' })
    if (existsSync(cover)) {
      const coverDest = rel.cover ? resolve(REPO, rel.cover) : resolve(DIST, `${id}.jpg`)
      mkdirSync(dirname(coverDest), { recursive: true })
      copyFileSync(cover, coverDest)
      rebuilt.push(rel.cover ?? `scripts/kindle-dist/${id}.jpg`)
    }
  }
  // 3) 作業フォルダは配布物を写したら要らない
  rmSync(outDir, { recursive: true, force: true })
  done++
  process.stdout.write(`${id} `)
}
console.log(`\n同期完了: ${done} 冊 → scripts/kindle-dist/`)
// 4) 作り直した分だけ R2 へ上げる（手元が新しいまま残ると、掃除も提出も止まる）
if (rebuilt.length && !noUpload) {
  const args = ['--group', 'kindle-dist', '--include-untracked', '--skip-existing', '--commit', ...rebuilt.flatMap((p) => ['--path', p])]
  try {
    execFileSync(node, [resolve(REPO, 'scripts/storage/asset-offload.mjs'), ...args], { cwd: REPO, stdio: 'inherit' })
    console.log(`R2 へ上げた: ${rebuilt.length} ファイル（アセットの台帳 manifest の変更を commit する）`)
  } catch {
    console.error('R2 へ上げられなかった。手元の版が R2 より新しいまま。npm run check-kindle-dist-r2 で確かめ、asset-offload で上げ直す')
    process.exitCode = 1
  }
}
