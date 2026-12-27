/**
 * weekly-collect-plan.mjs — 土曜の Mac の収集（scripts/ops/weekly-collect.mjs）が回す段の表と、対象の月・期間の決め方（DN-0817・DN-0819）。
 * ---------------------------------------------------------------------------
 * ログインが要る取得と書き込みは、土曜の週次レビュー（scripts/scheduled/weekly-review.sh）の前後でこの表の順に 1 本ずつ回す。
 * Claude Code の中（CLAUDECODE=1）では資格情報が読めないので、収集は必ず `claude -p` の外の bash から呼ぶ。
 * 前（pre）はレビューが読む記録、後（post）は時間がかかる照合と note への書き込み。
 * Instagram は「現場の実務」のリールを投稿待ちへ入れる段（ig-genba・2026-12-27）だけを置く。投稿と反応の取得はしない（Muse が行う）。X は、ブックマークの読み取り（x-bookmarks・2026-12-10）と、自分の投稿の取得→予約行の照合（x-own-metrics → x-reconcile・DN-1265）だけ置く。
 *
 * 段の項目:
 *   id・title・phase（pre|post）・timeoutMin・browser（起動前にブラウザの空きを待つ）・selfCommits（自分で commit・push する）
 *   verify: 取った記録の検算（scripts/ops/quality-audit.mjs の cadence:'collect' の点検 id。コマンドはそちらの定義を使う）。
 *     取る月が無くて skip した週も回し、落ちたら段を failed にする。同じ点検を毎日 ops で繰り返さない（DN-0847）
 *   verifyIfNewRun: { 検算 id: run の置き場の台帳 id }。取得の 1 回分を見る検算は、この回に run が増えたときだけ回す（DN-1267）
 *   addPaths: data/ の外に書く段が commit する置き場（note-audit の題名・価格のずれの印）
 *   commands: [{ argv, ok, warn, onlyIfPrev }]
 *     ok   = 成功とみなす終了コード（既定 [0]）
 *     warn = 記録は取れたが注意が要る終了コード（例: A8 の部分取得 2・note の反映待ち 1）
 *     onlyIfPrev = 直前のコマンドの終了コードがこの中のときだけ回す（A8 の normalize は取得が 0 か 2 のときだけ）
 *     failPattern = 出力にこれが出たら終了コードに関わらず失敗（指摘ありと検査不成立が同じ exit 1 の検査）
 * ---------------------------------------------------------------------------
 */
import { datasetDir, datasetPath } from './datasets.mjs';
import { jstMonth, todayJst } from './jst-date.mjs';
import { NOTE_PUBLIC_VIEW_LOCAL_DIR } from './note-public-view.mjs';
import { reviewWeekOfDay, reviewWindowOfWeek } from './review-week.mjs';

/** 'YYYY-MM' の前月 */
export function previousMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** 'YYYY-MM-DD' を含む四半期の初日（1/4/7/10 月 1 日） */
export function quarterStart(day) {
  const [y, m] = day.split('-').map(Number);
  return `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}-01`;
}

/**
 * 競合の公開データを取る週か（pure）。note・ココナラのどちらかの最新の取得日が、今の四半期の初日より前（または取得なし）なら取る。
 * 旧 competitor-scan.yml の 1/4/7/10 月 1 日と同じ周期を、四半期の最初の土曜で回す（DN-0852）。
 * @param {{ today: string, lastScans: { note?: string | null, coconala?: string | null } }} input
 */
export function competitorsDue({ today, lastScans }) {
  const start = quarterStart(today);
  return ['note', 'coconala'].some((k) => !lastScans[k] || lastScans[k] < start);
}

/** note の全記事の照合（note-audit）を回す間隔。月 1 回で足りる（土曜の収集へ移してからの検出は注意 1〜2 件・1 回 40 分前後） */
export const NOTE_AUDIT_INTERVAL_DAYS = 27;

/**
 * note の全記事の照合を回す週か（pure）。最後に回した日（合格か注意で終わった回）から NOTE_AUDIT_INTERVAL_DAYS 以上たっているか、記録が無い。
 * 「月の最初の土曜」と決めると、その土曜に Mac が動かなかった月に丸ごと抜ける。
 * @param {{ today: string, lastAt?: string | null }} input lastAt は ISO 8601 の日時
 */
const daysSince = ({ today, lastAt }) => (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${String(lastAt).slice(0, 10)}T00:00:00Z`)) / 86_400_000;

export function noteAuditDue({ today, lastAt = null }) {
  if (!lastAt) return true;
  return daysSince({ today, lastAt }) >= NOTE_AUDIT_INTERVAL_DAYS;
}

/**
 * 回さない週の理由（pure）。27 は経過日数ではなく間隔。「27 日たっていない」だけでは経過日数と読まれた（2026-11-21・DN-1269）ので、
 * 経過日数・間隔・次に回る日を並べる。27 日＝4 週に 1 日の余裕を持たせた値（土曜が 1 日ずれても 4 週目に回る）
 * @param {{ today: string, lastAt: string }} input
 */
export function noteAuditSkipReason({ today, lastAt }) {
  const last = String(lastAt).slice(0, 10);
  const next = new Date(Date.parse(`${last}T00:00:00Z`) + NOTE_AUDIT_INTERVAL_DAYS * 86_400_000).toISOString().slice(0, 10);
  return `月 1 回（${NOTE_AUDIT_INTERVAL_DAYS} 日ごと）の照合で、前回（${last}）から ${daysSince({ today, lastAt })} 日。次は ${next} 以降の土曜`;
}

/**
 * note のアクセスの月次（先月）を取る週か（pure）。先月が終わった後に取れた記録があれば、もう取らない
 * （月が終われば値は変わらない。同じ月を毎週取り直していて、2026-11-14 はその取り直しで段が落ちた）。
 * @param {{ prevMonth: string, fetchedAt?: string | null }} input prevMonth は 'YYYY-MM'・fetchedAt は先月の記録の取得日時
 */
export function noteTrafficMonthDue({ prevMonth, fetchedAt = null }) {
  if (!fetchedAt) return true;
  const [y, m] = prevMonth.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  // 月が明けた日の JST 0 時より後に取ったか
  return Date.parse(fetchedAt) < Date.parse(`${next}-01T00:00:00+09:00`);
}

/** 土曜の収集が始まる時刻（JST）。launchd の StartCalendarInterval と同じ */
export const COLLECT_START_JST = '09:30:00';

/**
 * いま回すべき収集の範囲（pure）。launchd はログイン・起動のたびにも収集スクリプトを起動する（RunAtLoad）ので、
 * 土曜の開始時刻から日曜の終わりまでの間だけ、今週まだ終わっていない段を返す。
 *   'all'  … 今週の pre の記録が無い（定刻の起動・pre の途中で止まった）
 *   'post' … 今週の pre は終わったが post の記録が無い（2026-11-14 は Mac の再起動で post が消えた）
 *   'none' … 土日でない・開始時刻より前・今週の pre も post も終わっている
 * 途中からの再開は作らない（前段・後段はやり直しがきく。note 同期は未反映の記事から続きを拾う）。
 * @param {{ today: string, now: number, runs: { phase: string, finishedAt: string | null }[] }} input today は JST の 'YYYY-MM-DD'
 */
export function resumePlan({ today, now, runs }) {
  const dow = new Date(`${today}T12:00:00+09:00`).getUTCDay(); // 0 = 日・6 = 土
  if (dow !== 6 && dow !== 0) return 'none';
  const saturday = dow === 6 ? today : new Date(Date.parse(`${today}T12:00:00+09:00`) - 86_400_000).toISOString().slice(0, 10);
  const start = Date.parse(`${saturday}T${COLLECT_START_JST}+09:00`);
  if (now < start) return 'none';
  const done = (phase) => runs.some((r) => r.phase === phase && r.finishedAt && Date.parse(r.finishedAt) >= start);
  if (!done('pre')) return 'all';
  return done('post') ? 'none' : 'post';
}

/** note の売上の前月を取り直す期間（月初は前月の明細と月次表示が揃うまで検算が合わない・login-collectors の 14 日と同じ） */
export const NOTE_SALES_PREV_MONTH_UNTIL_DAY = 14;

/**
 * 段の表。today は JST の 'YYYY-MM-DD'、kdpMonths は `kdp-report --list-due` の結果、competitorScans は
 * note・ココナラの競合の最新の取得日（どちらも実行時に取る）。
 *   noteAuditLastAt は note-audit の段を最後に回した日時、noteTrafficMonthFetchedAt は先月の note のアクセスの記録の取得日時。
 *   xCliAvailable は x-own-metrics が使う twitter CLI（~/.local/bin/twitter）が入っているか。無い Mac では X の 2 段を skip する（DN-1034: Mac mini には入れない）。
 * @param {{ today?: string, kdpMonths?: string[], competitorScans?: { note?: string | null, coconala?: string | null }, noteAuditLastAt?: string | null, noteTrafficMonthFetchedAt?: string | null, xCliAvailable?: boolean }} [input]
 */
export function buildStages({ today = todayJst(), kdpMonths = [], competitorScans = {}, noteAuditLastAt = null, noteTrafficMonthFetchedAt = null, xCliAvailable = true } = {}) {
  const cur = jstMonth(new Date(`${today}T12:00:00+09:00`).getTime());
  const prev = previousMonth(cur);
  const day = Number(today.slice(8, 10));
  const window = reviewWindowOfWeek(reviewWeekOfDay(today));
  const a8Reports = 'site-summary,program-detail,period-monthly,result-detail';

  return [
    {
      // Drive を読めるか先に 1 本読む。読めないと note 同期（post）が配布 PDF の要る記事を全部翌週へ回すので、原因（フルディスクアクセス・
      // 取り寄せの禁止）を名指しで先に出す（2026-11-14・3 週続けて -11 を「Drive の停止」と誤って扱っていた）
      id: 'drive', phase: 'pre', title: 'Drive の読み取り（note 同期の配布 PDF）', timeoutMin: 5,
      commands: [{ argv: ['scripts/checks/check-drive-readable.mjs'] }],
    },
    {
      verify: ['auth-freshness'],
      id: 'auth', phase: 'pre', title: 'ログインの確認と入り直し', timeoutMin: 20, browser: true,
      // export と CI の起動はしない（CI はログインを使わない・DN-0822）
      commands: [{ argv: ['scripts/ops/auth-session-refresh.mjs', '--service', 'a8,moshimo,kdp,note,coconala', '--json'] }],
    },
    {
      id: 'a8', phase: 'pre', title: 'A8 の成果（前月と当月）', timeoutMin: 30, browser: true,
      // 成果の確定は発生月へ遡るので前月も毎週取り直す。当月を後に回して report-log の period を当月にする
      commands: [prev, cur].flatMap((m) => [
        { argv: ['npm', 'run', '-s', 'a8-ui:fetch', '--', '--month', m, '--reports', a8Reports, '--site-filter', 'self'], warn: [2] },
        { argv: ['npm', 'run', '-s', 'a8-ui:normalize'], onlyIfPrev: [0, 2] },
      ]),
      verify: ['a8-report-due', 'a8-ui-run'],
    },
    {
      id: 'moshimo', phase: 'pre', title: 'もしもの成果（前月と当月）', timeoutMin: 30, browser: true,
      commands: [prev, cur].map(m => ({ argv: ['npm', 'run', '-s', 'moshimo-report', '--', '--month', m] })),
      verify: ['moshimo-report-due'],
    },
    {
      id: 'kdp', phase: 'pre', title: 'KDP のロイヤリティ', timeoutMin: 30, browser: true,
      skip: kdpMonths.length ? null : '取る月が無い（kdp-report --list-due が 0 件）',
      commands: kdpMonths.map((m) => ({ argv: ['npm', 'run', '-s', 'kdp-report', '--', '--month', m] })),
      verify: ['kdp-report-freshness'],
    },
    {
      id: 'note-traffic', phase: 'pre', title: `note のアクセス（月と ${window.startDate}〜${window.endDate}）`, timeoutMin: 30, browser: true,
      commands: [
        ...(noteTrafficMonthDue({ prevMonth: prev, fetchedAt: noteTrafficMonthFetchedAt }) ? [{ argv: ['npm', 'run', '-s', 'note-traffic-fetch', '--', '--commit'] }] : []),
        { argv: ['npm', 'run', '-s', 'note-traffic-fetch', '--', '--from', window.startDate, '--to', window.endDate, '--commit'] },
      ],
    },
    {
      id: 'note-sales', phase: 'pre', title: 'note の売上', timeoutMin: 20, browser: true,
      commands: [
        // exit 8 = 前月がまだ集計中（note は毎月 2 日に確定）。失敗ではない
        ...(day <= NOTE_SALES_PREV_MONTH_UNTIL_DAY ? [{ argv: ['npm', 'run', '-s', 'note-sales-fetch', '--', '--month', prev, '--commit'], ok: [0, 8] }] : []),
        { argv: ['npm', 'run', '-s', 'note-sales-fetch', '--', '--month', cur, '--commit'] },
      ],
      verify: ['sales-freshness'],
    },
    {
      id: 'coconala', phase: 'pre', title: 'ココナラの取引・出品分析・売上履歴', timeoutMin: 30, browser: true, selfCommits: true,
      commands: [{ argv: ['scripts/coconala/coconala-local-routine.mjs'] }],
      verify: ['coconala-analytics'],
    },
    {
      // 売上の段（a8・kdp・note-sales・coconala）のあとで、暦月 × 商品の販売台帳を作り直す（DN-0947。入力はコミット済みの記録だけ）
      id: 'product-sales', phase: 'pre', title: '商品別の月次販売の台帳（前月と当月）', timeoutMin: 5, browser: false,
      commands: [{ argv: ['npm', 'run', '-s', 'product-sales'] }],
    },
    {
      // 売上の段のあとで、確定した月の受取額と固定費を事業の計測記録へ書く（台帳と設定を読むだけ。ブラウザ・資格情報は使わない）。
      // 受取額は note・ココナラ・KDP が 3 つとも確定した週（KDP は翌月 16 日以降）に入る。逃した週の分を拾うので前々月も回す
      id: 'business-records', phase: 'pre', title: '月の受取額と固定費の記録（前々月と前月）', timeoutMin: 5, browser: false,
      commands: [previousMonth(prev), prev].flatMap((m) => [
        { argv: ['scripts/fetch/record-net-receipts.mjs', '--month', m, '--when-complete', '--commit'] },
        { argv: ['scripts/fetch/record-operating-costs.mjs', '--month', m, '--commit'] },
      ]),
    },
    {
      id: 'gsc', phase: 'pre', title: 'GSC の登録リクエスト 10 件と月次の理由別 CSV', timeoutMin: 40, browser: true, selfCommits: true,
      // 前回の送信から 20 時間以内なら送らない・月次 CSV は期日のときだけ（判定は gsc-local-routine 自身）
      commands: [{ argv: ['scripts/search/gsc-local-routine.mjs'] }],
      verify: ['gsc-ui-due', 'gsc-indexing-due', 'gsc-ui-run'],
      // 理由別 CSV は月 1 回（期限内なら取らない）。取らなかった週は見る run が無いので gsc-ui-run を回さない（2026-11-21 に実検査 0 で failed・DN-1267）。
      // 取り忘れは gsc-ui-due が見る
      verifyIfNewRun: { 'gsc-ui-run': 'gsc.ui-raw' },
    },
    {
      id: 'note-status', phase: 'pre', title: 'note の公開状態・マガジン・題名と価格の照合（毎週）', timeoutMin: 30, browser: false,
      // 旧 note-audit の 9 本のうち、毎週の記録が要る 4 本（2026-11-14 に分けた・DN-1196）。その日のレビューが snapshot（note.status・
      // note.magazines。鮮度は 9 日）を読み、CI のマガジンの照合も同じ記録を読む。題名と価格のずれの印は同じ日の後段の note-sync が直す（DN-0847）。
      // 指摘（exit 1 など）は warn、取得失敗が支配的な検査不成立は failed。
      addPaths: ['content/note', datasetPath('config.products'), 'src/lib/note-magazines.ts'],
      commands: [
        // exit 2 = 検査不成立（取得失敗が支配的）
        { argv: ['scripts/checks/verify-note-status.mjs', '--ci', '--json', '--snapshot'], warn: [1] },
        // exit 1 = 単品の照合が不成立・2 = ずれ（--contents が無いと収録が取れず check-magazine-membership の軸 C が検査不成立になる）
        { argv: ['scripts/checks/verify-note-magazines.mjs', '--vs-txt', '--contents', '--json'], warn: [2] },
        // snapshot を作り直した直後に三軸（repo・SoT・ライブ）を突き合わせる。exit 2 = 検査不成立
        { argv: ['scripts/checks/check-magazine-membership.mjs', '--ci'], warn: [1] },
        // 題名・価格は原稿（frontmatter。単品価格は config/products.json の articlePrices の写し）が正で、note のライブはそれに合わせる。note と食い違う記事を「note へ未反映」にする
        { argv: ['scripts/note/note-reconcile-title-price.mjs', '--commit'] },
      ],
    },
    {
      id: 'note-audit', phase: 'pre', title: 'note の全記事の照合（構造・タグ・本文・カード・導線。月 1 回）', timeoutMin: 60, browser: false,
      // 旧 note-live-audit.yml（CI・月曜・平均 40 分・19 回中 13 回赤）の残り 5 本。どれも全記事の公開 API を 1 本ずつ呼ぶ（前段 2 時間のうち 58 分を占めた）。
      // 土曜の収集へ移してからの検出は注意 1〜2 件だったので、NOTE_AUDIT_INTERVAL_DAYS ごとに下げた（2026-11-14・DN-1196）。
      // note の本文をまとめて直した後など、すぐ見たいときは運営者が node scripts/ops/weekly-collect.mjs --only note-audit で回す。
      skip: noteAuditDue({ today, lastAt: noteAuditLastAt }) ? null : noteAuditSkipReason({ today, lastAt: noteAuditLastAt }),
      commands: [
        { argv: ['scripts/checks/check-note-structure.mjs', '--ci'], warn: [1], failPattern: '検査不成立' },
        { argv: ['scripts/checks/check-note-live-tags.mjs'], warn: [1], failPattern: '検査不成立' },
        { argv: ['scripts/checks/check-note-live-headings.mjs'], warn: [1], failPattern: '検査不成立' },
        { argv: ['scripts/checks/audit-note-cards.mjs'], warn: [1], failPattern: '検査不成立' },
        { argv: ['scripts/checks/audit-note-funnel.mjs', '--live', '--ci'], warn: [1], failPattern: '検査不成立' },
      ],
    },
    {
      id: 'note-public-view', phase: 'pre', title: 'note の公開画面の照合（公開 API・全件）', timeoutMin: 20, browser: false,
      // 未ログインの公開 API で全件の添付 PDF・価格・カバー・全文会員限定・本文の画像を見る（数分）。2026-10-31 に無料の序章 3 本の
      // 全文会員限定（DN-0929）を見つけたのはこの層。代表ページの撮影（--review・最大 25 分）は毎週は回さず、
      // 必要なときに運営者かエージェントが --review で回す（2026-11-14・DN-1196）。指摘（exit 1）は warn、取得失敗が支配的（「検査不成立」）は failed
      commands: [{
        argv: ['scripts/checks/check-note-public-view.mjs', '--api-only', '--out', `${NOTE_PUBLIC_VIEW_LOCAL_DIR}/report.json`],
        ok: [0], warn: [1], failPattern: '検査不成立',
      }],
    },
    {
      // ブックマークの新しい分だけを読み、原本を Drive vault へ、未判定の行を台帳 x.bookmarks へ足す。判定は週次レビューの /x-bookmarks
      id: 'x-bookmarks', phase: 'pre', title: 'X のブックマーク（新しい分）', timeoutMin: 30, browser: true,
      commands: [{ argv: ['scripts/x/x-bookmarks-collect.mjs'] }],
    },
    {
      // 順序: 取得（x-own-metrics が data/x/own-posts を更新）→ 照合（x-reconcile がその一覧で予約の日時を過ぎた行を published に結ぶ）。
      // 取得が失敗した週も照合は回す（古い一覧で結べる行だけ結ぶ）。件数は各コマンドの出力が収集の記録に残る
      id: 'x-own-metrics', phase: 'pre', title: 'X の自分の投稿の取得（いいね・リポスト・本文）', timeoutMin: 15, browser: false,
      skip: xCliAvailable ? null : 'twitter CLI（~/.local/bin/twitter）がこの Mac に無い（DN-1034）',
      commands: [{ argv: ['npm', 'run', '-s', 'x-own-metrics'] }],
    },
    {
      id: 'x-reconcile', phase: 'pre', title: 'X の予約の行を投稿済みへ結ぶ（照合）', timeoutMin: 10, browser: false,
      skip: xCliAvailable ? null : '自分の投稿の一覧が更新されない（x-own-metrics を skip している）',
      // X の公開の台帳は data/ の外にあるので addPaths に足す
      addPaths: [datasetDir('registry.x')],
      commands: [{ argv: ['npm', 'run', '-s', 'registry', '--', 'reconcile-x', '--commit'] }],
    },
    {
      // Muse のまとめから投稿済みを記録し、規則に合えば次の 1 本を描画して Drive と投稿待ちへ置く。投稿はしない。
      // exit 3 = 人が見る（承認待ちが長い・基準に届かず止めた・台本の不合格）。方針は config/ig-genba-reels.json（enabled: false の間は何もしない）
      id: 'ig-genba', phase: 'pre', title: 'Instagram の実務リールを投稿待ちへ（週 1 本）', timeoutMin: 20, browser: false,
      addPaths: ['content/sns/instagram/muse-queue', datasetDir('registry.instagram'), datasetPath('state.drive-manifest')],
      commands: [{ argv: ['npm', 'run', '-s', 'ig-genba', '--', '--run', '--commit'], warn: [3] }],
    },
    {
      id: 'competitors', phase: 'pre', title: '競合の公開データ（四半期）', timeoutMin: 40, browser: true,
      // 旧 competitor-scan.yml（CI・1/4/7/10 月 1 日・約 10 分）。四半期の最初の土曜だけ取る（competitorsDue）。
      // ココナラの 2 本は手元の永続 profile（coconala）で開く。読み手は competitor-scan-due（週次の点検）と管理画面 /strategy/competitors
      skip: competitorsDue({ today, lastScans: competitorScans }) ? null
        : `今の四半期の取得が済んでいる（note ${competitorScans.note ?? '—'}・ココナラ ${competitorScans.coconala ?? '—'}）`,
      commands: [
        { argv: ['npm', 'run', '-s', 'scout-note-competitors'] },
        // 検索結果を 1 件も読めない取り直しは exit 1（前回の記録を空で上書きしない・#1227）
        { argv: ['scripts/coconala/coconala-research.mjs', '--refresh', '--details', '0'] },
        { argv: ['npm', 'run', '-s', 'scout-coconala-competitors'] },
      ],
    },
    {
      id: 'note-live', phase: 'post', title: 'note の添付のライブ照合', timeoutMin: 90, browser: true,
      commands: [
        { argv: ['npm', 'run', '-s', 'check-note-attachments:live', '--', '--api-first'], warn: [1], failPattern: '検査不成立' },
        // exit 1 = 原稿で直した文が配布 PDF に無い（DN-1545）。同期は止めない（本文は先に直してよい）。PDF の作り直しと差し替えは人が決める
        { argv: ['scripts/checks/check-note-pdf-text.mjs'], warn: [1], failPattern: '検査不成立' },
      ],
    },
    {
      id: 'note-sync', phase: 'post', title: 'note の記事の同期（本文・カバー・タグ）', timeoutMin: 300, browser: true, selfCommits: true,
      // Drive の取り寄せと note を同じ実行で開くので、この段だけブラウザの並行を許す（旧 note-sync.sh と同じ）
      env: { DOBOKU_PW_ALLOW_PARALLEL: '1' },
      // 2026-10-24 の初回は 180 分で打ち切られ、実行記録も台帳も残らなかった（1 記事の更新は実測で約 3.6 分・Drive の取り寄せが停滞して 33 件失敗）。
      // 上限 50 記事（DN-1311: 本文の一括直しを数週に分けて反映するため 80 から下げた）に加えて、開始から 270 分（段の上限 300 分の 30 分前）で区切る。締め切りまでに終わる分だけ更新して記録・push し、
      // 残りは翌週へ回す（急ぐときは運営者が --only note-sync を別の日に回す）。途中で止めても公開中の記事は変わらない
      commands: [{ argv: ['scripts/note/note-sync-routine.mjs', '--max', '50', '--deadline-min', '270'] }],
      verify: ['note-sync-freshness'],
    },
    {
      id: 'note-sync-check', phase: 'post', title: 'note の反映の照合（公開 API）', timeoutMin: 15, browser: false,
      // exit 1 = 反映待ち・止まっている記事がある（同期の上限待ちを含む）。記録は管理画面 /content/note-sync
      commands: [{ argv: ['scripts/checks/check-note-sync.mjs'], warn: [1] }],
    },
  ];
}

/** 1 段の結果を、各コマンドの終了コードと出力から決める（pure）。skipped は呼び出し側で決める */
export function stageStatus(stage, exits, outputs = []) {
  let status = 'ok';
  for (let i = 0; i < stage.commands.length; i += 1) {
    const cmd = stage.commands[i];
    const code = exits[i];
    if (code === undefined || code === null) continue; // onlyIfPrev で回さなかった
    if (cmd.failPattern && String(outputs[i] ?? '').includes(cmd.failPattern)) return 'failed';
    if ((cmd.ok ?? [0]).includes(code)) continue;
    if ((cmd.warn ?? []).includes(code)) { if (status === 'ok') status = 'warn'; continue; }
    return 'failed';
  }
  return status;
}

/**
 * 段の失敗の理由（pure）。コマンドが 2 本以上ある段は、どのコマンドが落ちたかを頭に付ける。
 * 2026-10-24 の note-traffic は 1 本目（9 月の月次）が検査不成立、2 本目（W42 の期間）は検査に通って書いたのに、
 * 理由が 1 本目の行だけだったため「検査に落ちた取得が W42 を上書きした」と読まれた（DN-0833）。
 */
export function commandFailureReason({ argv, index, total, line, timedOut = false, timeoutMin }) {
  const body = timedOut ? `${timeoutMin} 分で打ち切り` : String(line ?? '');
  if (total < 2) return body.slice(0, 300);
  const run = argv[0] === 'npm' && argv[1] === 'run' ? argv.slice(argv[2] === '-s' ? 3 : 2) : argv;
  return `${index + 1}/${total} 本目（${run.join(' ')}）: ${body}`.slice(0, 300);
}

const LAUNCH_BLOCKED = /起動を見送り|起動見送り|LaunchGuardError|BROWSER_ALREADY_RUNNING|LOW_MEMORY|空きメモリ \d+MB < 閾値/;
const LOGIN_EXPIRED = /未ログイン|ログイン切れ|needs-login|human_required|login_failed|autologin-failed|reauth-failed|auth:login|ログインし直|入り直/;
export const FAILURE_CAUSE_LABELS = Object.freeze({ 'launch-blocked': '起動見送り（ログイン切れではない）', login: 'ログイン切れ' });

/**
 * 段の失敗の理由文から原因を切り分ける（pure・DN-1316）。2026-11-28 に「Chrome が既に稼働中で起動を見送り」の 8 段が
 * ログイン切れと並んで見えた。起動見送り（ブラウザの空き・空きメモリの関所）は入り直しても直らないので分けて書く。
 * @returns {('launch-blocked'|'login')[]}
 */
export function failureCauses(reason) {
  const text = String(reason ?? '');
  return [...(LAUNCH_BLOCKED.test(text) ? ['launch-blocked'] : []), ...(LOGIN_EXPIRED.test(text) ? ['login'] : [])];
}

/** 失敗の理由の頭に原因の札を付ける（pure）。札が既にあれば付け直さない */
export function labelFailureReason(reason) {
  const causes = failureCauses(reason);
  const text = String(reason ?? '');
  if (!causes.length || text.startsWith('【')) return { causes, reason: text };
  return { causes, reason: `【${causes.map((c) => FAILURE_CAUSE_LABELS[c]).join('・')}】${text}` };
}

/** 合格の判定: 全段が ok・warn・skipped で、書き戻しに問題が無い（pure） */
export function runPassed(run) {
  return run.stages.every((s) => ['ok', 'warn', 'skipped'].includes(s.status)) && !run.commit?.problem && !run.leftover?.length;
}

const PASSING = ['ok', 'warn', 'skipped'];

/** 検算の失敗の理由（pure）。結論の行（✗・FAIL・不合格・検査不成立）を優先し、無ければ最後の行 */
export function verifyFailureReason(id, output) {
  const lines = String(output ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const line = lines.find((l) => /✗|FAIL|不合格|検査不成立/.test(l)) ?? lines.at(-1) ?? '';
  return `検算 ${id}: ${line}`.slice(0, 300);
}

/** pre の後に post を待つ時間。pre の後に GSC の記録層と post（最大で数時間）が続くので、1 日を超えたら止まったとみる */
export const POST_GRACE_MS = 24 * 3_600_000;

/**
 * 直近の収集の判定（pure・DN-0847）。運営者の取り直し（--only）も数えるため、段ごとに一番新しい結果で決める。
 *   alive  … 直近の pre と post が failDays 以内に回ったか（日次の ops は死活だけを見る）
 *   full   … alive に加えて、全段の最新の結果が合格で、一番新しい回の書き戻しに問題が無いか（週次レビューと Issue の自動クローズ）
 * @param {{ runs: object[], stageIds: string[], failDays: number, now: number, alive?: boolean }} input
 * @returns {{ problems: string[], phases: { phase: string, finishedAt: string, ageDays: number }[], stages: { id: string, status: 'ok' | 'warn' | 'skipped' | 'failed' | 'missing', reason: string, at: string | null, phase: string | null }[] }}
 */
export function judgeRuns({ runs, stageIds, failDays, now, alive = false }) {
  const problems = [];
  const phases = [];
  for (const phase of ['pre', 'post']) {
    const last = runs.filter((r) => r.phase === phase).at(-1);
    if (!last) { problems.push(`${phase}: 記録が無い（収集が一度も回っていない）`); continue; }
    const ageDays = (now - Date.parse(last.finishedAt)) / 86_400_000;
    phases.push({ phase, finishedAt: last.finishedAt, ageDays: Math.round(ageDays * 10) / 10 });
    if (ageDays > failDays) problems.push(`${phase}: 最後の収集が ${Math.floor(ageDays)} 日前（${failDays} 日を超えた・土曜の Mac が動いていない）`);
  }
  // 前（pre）の後に後（post）の記録が無いまま 1 日たったら、収集が途中で止まった（再起動・スリープでプロセスごと消えると
  // 終了処理が走らず通知も出ない。2026-11-14 は Mac の再起動で post が消え、期限 15 日の死活では見えなかった）
  const lastPre = runs.filter((r) => r.phase === 'pre').at(-1);
  const lastPost = runs.filter((r) => r.phase === 'post').at(-1);
  if (lastPre && (!lastPost || Date.parse(lastPost.finishedAt) < Date.parse(lastPre.finishedAt)) && now - Date.parse(lastPre.finishedAt) > POST_GRACE_MS) {
    problems.push(`post: ${lastPre.finishedAt.slice(0, 10)} の pre の後に post の記録が無い（収集が途中で止まった。Mac の再起動・スリープを疑い、取り直すなら npm run weekly-review:install -- --run-now）`);
  }
  if (alive) return { problems, phases, stages: [] };
  const since = now - failDays * 86_400_000;
  const recent = runs.filter((r) => Date.parse(r.finishedAt) >= since);
  const stages = stageIds.map((id) => {
    const hit = recent.map((r) => ({ run: r, stage: r.stages.find((s) => s.id === id) })).filter((x) => x.stage).at(-1);
    return hit ? { id, status: hit.stage.status, reason: hit.stage.reason ?? '', at: hit.run.finishedAt, phase: hit.run.phase } : { id, status: 'missing', reason: `${failDays} 日以内に記録が無い`, at: null, phase: null };
  });
  for (const s of stages) if (!PASSING.includes(s.status)) problems.push(`${s.id}: ${s.status === 'missing' ? s.reason : `${s.at.slice(0, 10)} の ${s.phase} で失敗（${s.reason}）`}`);
  const latest = runs.at(-1);
  if (latest?.commit?.problem) problems.push(`${latest.phase}: ${latest.finishedAt.slice(0, 10)} の書き戻しの問題（${latest.commit.problem}）`);
  if (latest?.leftover?.length) problems.push(`${latest.phase}: ${latest.finishedAt.slice(0, 10)} の回に差分が残った（${latest.leftover.slice(0, 5).join(', ')}）`);
  return { problems, phases, stages };
}
