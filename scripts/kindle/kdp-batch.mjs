// Kindle 本を「配置 → 下書き → プロファイル掃除 → 出版 → catalog 更新」で連続処理する driver。
// 旧 scripts/kdp-batch.sh（zsh + pgrep 依存で Windows では動かなかった）の後継。2026-08-03 に一本化。
//
// 使い方:
//   node scripts/kindle/kdp-batch.mjs f-10 f-11 f-12        # 下書き→出版まで（不可逆）
//   node scripts/kindle/kdp-batch.mjs --draft-only f-10     # 下書きまで
//   node scripts/kindle/kdp-batch.mjs --stage-only f-10     # ~/Downloads へ置いて消すところまで（KDP に触らない・取得の確認用）
//
// EPUB・表紙は R2（kindle-dist）が正本。冊ごとに使う直前に ~/Downloads へ置き（手元に R2 と同じ版があれば写し、
// 無ければ R2 から取る）、その冊が終わったら成功でも失敗でも消す（scripts/lib/kindle-stage.mjs）。
//
// 異常時は即停止する。特に「本の作成数制限」に当たったら、それ以降の id には触れない
// （制限時は本が作成されないので状態は汚れない。回復してから残りを渡し直す）。
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { homedir } from 'node:os'
import { todayJst } from '../lib/jst-date.mjs'
import { resolveProfileDir } from '../lib/playwright-auth-profile.mjs'
import { updateKindleCatalog } from '../lib/product-registry.mjs'
import { loadKindleCatalog } from '../lib/kindle-catalog.mjs'
import { REPO_ROOT as REPO } from '../lib/repository-paths.mjs';
import { stageDistFile, unstage } from '../lib/kindle-stage.mjs'

const DL = resolve(homedir(), 'Downloads')
const PROFILE = resolveProfileDir('kdp', { cwd: REPO, repoRoot: REPO })
const TODAY = todayJst()

const args = process.argv.slice(2)
const draftOnly = args.includes('--draft-only')
const stageOnly = args.includes('--stage-only')
const ids = args.filter((a) => !a.startsWith('--'))
if (!ids.length) { console.error('id を1つ以上指定する（例: node scripts/kindle/kdp-batch.mjs f-10 f-11）'); process.exit(1) }

// 「作成数制限」を示す痕跡。ここに当たったら残り全部を諦めて止める。
const LIMIT_MARKS = [/ページ2へ遷移できず/, /作成数制限/, /提出可能な本の数/]

const cleanProfile = () => {
  // 永続プロファイルを掴んだままのプロセスが残ると Chrome 起動が無言で落ちる。
  // Windows に pgrep は無く、Git Bash でも入っていない（旧 kdp-batch.sh が Windows で
  // 動かなかった理由の一つ）。プラットフォームごとに手段を分ける。
  if (process.platform === 'win32') {
    spawnSync('powershell', ['-NoProfile', '-Command',
      `Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='node.exe'" |` +
      ` Where-Object { $_.CommandLine -like '*playwright-kdp-profile*' } |` +
      ` ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop } catch {} }`,
    ], { stdio: 'ignore' })
  } else {
    spawnSync('pkill', ['-f', 'playwright-kdp-profile'], { stdio: 'ignore' })
  }
  // kill 後は exit_type=Crashed が残り、次回起動時の復元ダイアログでハングする。
  const prefs = resolve(PROFILE, 'Default/Preferences')
  try {
    const d = JSON.parse(readFileSync(prefs, 'utf8'))
    d.profile = { ...(d.profile || {}), exit_type: 'Normal', exited_cleanly: true }
    writeFileSync(prefs, JSON.stringify(d))
  } catch {}
  for (const f of ['SingletonLock', 'SingletonCookie', 'SingletonSocket']) {
    try { rmSync(resolve(PROFILE, f), { force: true }) } catch {}
  }
}

// 書籍の行の正本は config/products.json。書き換えは updateKindleCatalog だけ
const markInReview = (id, draftAsin) =>
  updateKindleCatalog((c) => {
    const b = c.books.find((x) => x.id === id)
    if (!b) return
    b.status = 'in_review'
    b.versionHistory = b.versionHistory || []
    b.versionHistory.push({ version: b.version || '1.0', date: TODAY, change: `KDP出版申請（審査中）・draft ${draftAsin}` })
  })

// kdp-publish.mjs を実行し、ログ全文と exit code を返す（出力は都度ファイルにも残す）。
const runStep = (id, extra, logName) => {
  const logPath = resolve(REPO, `.tmp/kdp-${id}-${logName}.log`)
  const r = spawnSync(process.execPath, [resolve(REPO, 'scripts/kindle/kdp-publish.mjs'), '--id', id, ...extra], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
  })
  const log = (r.stdout || '') + (r.stderr || '')
  writeFileSync(logPath, log)
  return { code: r.status, log, logPath }
}

// 置いた写しは、どこで止まっても消す
let staged = []
const stop = (code) => { unstage(staged); process.exit(code) }

let done = 0
for (const id of ids) {
  const book = loadKindleCatalog().find((b) => b.id === id)
  if (!book) { console.error(`STOP: ${id} が catalog に無い`); stop(1) }
  if (book.status === 'live' || book.status === 'in_review') {
    console.log(`SKIP ${id}: status=${book.status}（提出済み）`); continue
  }
  staged = [resolve(DL, `kindle-${id}.epub`), resolve(DL, `kindle-cover-${id}.jpg`)]
  try {
    const e = await stageDistFile(`${id}.epub`, staged[0])
    const c = await stageDistFile(`${id}.jpg`, staged[1])
    console.log(`${id} 配置: EPUB=${e.from} 表紙=${c.from}（~/Downloads）`)
  } catch (err) {
    console.error(`STOP: ${id} の EPUB/表紙を置けない: ${err.message}`); stop(1)
  }
  if (stageOnly) { unstage(staged); console.log(`${id} 配置を確認して消した（--stage-only）`); done++; continue }

  console.log(`\n=== ${id} 下書き ===`)
  cleanProfile()
  const d = runStep(id, [], 'draft')
  if (LIMIT_MARKS.some((re) => re.test(d.log))) {
    console.error(`STOP: ${id} で本の作成数制限に到達（本は作成されていない）。残り ${ids.slice(ids.indexOf(id)).join(' ')} は回復後に再投入する`)
    stop(2)
  }
  if (d.code !== 0 || !/\[done\] DRAFT 完了/.test(d.log)) {
    console.error(`STOP: ${id} 下書き失敗（exit=${d.code}）→ ${d.logPath}`)
    console.error(d.log.split('\n').slice(-6).join('\n'))
    stop(3)
  }
  console.log(`${id} 下書き OK`)
  if (draftOnly) { unstage(staged); done++; continue }

  console.log(`=== ${id} 出版（不可逆）===`)
  cleanProfile()
  const p = runStep(id, ['--publish-only', '--commit-publish'], 'publish')
  if (p.code !== 0 || !/出版リクエスト送信/.test(p.log)) {
    console.error(`STOP: ${id} 出版失敗（exit=${p.code}）→ ${p.logPath}`)
    console.error(p.log.split('\n').slice(-6).join('\n'))
    stop(4)
  }
  const draftAsin = loadKindleCatalog().find((b) => b.id === id)?.draftAsin || '?'
  markInReview(id, draftAsin)
  console.log(`${id} 出版 OK（審査へ）／catalog=in_review`)
  unstage(staged)
  done++
}
console.log(`\n完了: ${done}/${ids.length} 冊`)
