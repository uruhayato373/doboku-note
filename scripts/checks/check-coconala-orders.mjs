#!/usr/bin/env node
/**
 * check-coconala-orders.mjs — 受注スナップショット ↔ orders.json の突合と、要対応の surface
 * ---------------------------------------------------------------------------
 * 背景: ココナラの受注は「ココナラ側の実体」と「data/coconala/orders.json（リポジトリの記録）」の
 *   二層になる。人手の追記に依存すると、①売れたのに記録が無い ②記録の金額/商品がズレる
 *   ③返信期限（48時間で自動キャンセル）や納品を落とす、が起きる。本ガードは
 *   `coconala-orders.mjs` が採った snapshot と orders.json を決定論的に突合する。
 *
 * オフライン検査（ネットワークに出ない）。実体の取得は `npm run coconala-orders` が担当。
 *
 * 検査:
 *   1. snapshot の取引が orders.json に存在する（talkroomId で突合）＝記録漏れの検知
 *   2. 突合できた取引の serviceId / priceYen / soldOn が一致
 *   3. 未返信 かつ 返信期限が REPLY_WARN_HOURS 以内 or 経過 → 要対応（自動キャンセル防止）
 *   4. status:'received' のまま STALE_DAYS 超 → 納品滞留の警告
 *   5. orders.json にあって snapshot に無い → 警告（talkroomId 誤り or 取引が消えた）
 *   6. 伴走台帳 data/coconala/buyers.json（購入者ごとの目標・判定・定期の枠・約束・次の提案）:
 *      有効な定期の残り枠／未完了の約束を surface、期限切れの約束は不整合（exit 1）、
 *      有効なトークルームが台帳に無ければ警告（新しいリピーターの追加漏れ）。判定は scripts/lib/coconala-buyers.mjs
 *
 * 「検査ゼロを PASS と呼ばない」:
 *   - snapshot が無い / status:'partial' / 台帳 coconala.orders-snapshot の freshness.failDays より古い → **検査不成立で exit 2**。
 *     「取引 0 件だから緑」と「1件も見ていないから緑」を区別する。
 *
 * 使い方:
 *   node scripts/checks/check-coconala-orders.mjs             # 全検査
 *   node scripts/checks/check-coconala-orders.mjs --staged    # 関連 staged がある時だけ（pre-commit 用）
 *   node scripts/checks/check-coconala-orders.mjs --no-freshness  # 鮮度ゲートを外す（CI/オフライン用）
 *
 * --staged で、受注スナップショット（機械が取った事実）だけが staged で orders.json・buyers.json が staged でないときは、
 * 不整合を警告として出して exit 0 にする。直す先は人が書く台帳なので、取得した事実の保存まで止めない
 * （2026-12-26: 台帳に無い取引 1 件で土曜の収集のココナラの記録 4 ファイルがまるごと退避された）。
 * 不整合そのものは、収集の coconala 段の 2 本目（この検査の全検査）と週次レビューの --json が知らせる。
 *
 * exit: 0=整合 / 1=違反あり / 2=検査不成立（snapshot 欠落・partial・古い）
 * 真実源: .claude/knowledge/reference/coconala-operations.md
 * ---------------------------------------------------------------------------
 */
import { readFileSync, existsSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { assessSnapshot, reconcileOrders, classifyReplyDeadlines, classifyInquiries, inquiryClockMs } from '../lib/coconala-guards.mjs';
import { openPromises, remainingQuota, activeTalkrooms, unregisteredRooms, subscriptionMismatches, talkroomsMissingFromLog, validateBuyers } from '../lib/coconala-buyers.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { runBody, isCliEntry, runAsCli } from '../lib/cli-run.mjs';

// in-process でも呼べるよう run() に包んである（DN-0688・pre-commit-dispatch が import して呼ぶ）。
// process.argv / process.exit / process.exitCode は runBody が渡す __argv / __exit / __status への読み替え。
// 本文は字下げしていない（複数行の文字列を壊さないため）。CLI として起動したときの引数・出力・終了コードは従来と同じ。
export async function run({ argv = process.argv.slice(2) } = {}) {
  return runBody(argv, import.meta.url, async ({ argv: __argv, exit: __exit, status: __status }) => {

const TAG = '[check-coconala-orders]';
const SNAPSHOT_PATH = join(ROOT, datasetPath('coconala.orders-snapshot'));
const ORDERS_PATH = join(ROOT, datasetPath('coconala.orders'));
const BUYERS_PATH = join(ROOT, datasetPath('coconala.buyers'));
// 人が「決着した」と判断した DM の allowlist（機械判定で落ちない分だけをここに書く）
const RESOLVED_PATH = join(ROOT, datasetPath('coconala.resolved-inquiries'));

const REPLY_WARN_HOURS = 24;      // 返信期限の何時間前から要対応にするか
const STALE_DAYS = 5;             // received のまま何日で納品滞留とみなすか（受注の状態の滞留。snapshot の鮮度ではない）

const staged = __argv.includes('--staged');
const noFreshness = __argv.includes('--no-freshness');
// --json: 週次レビュー（surfacer）が読む機械可読出力。人向けログは出さない。
const asJson = __argv.includes('--json');

let snapshotOnly = false;
if (staged) {
  let changed = '';
  try {
    changed = execFileSync('git', ['-c', 'core.quotepath=false', 'diff', '--cached', '--name-only', '--diff-filter=ACM'], { encoding: 'utf-8', maxBuffer: 256 * 1024 * 1024 });
  } catch { changed = ''; }
  const relevant = changed.split('\n').some((p) =>
    p.includes(datasetPath('coconala.orders')) ||
    p.includes(datasetPath('coconala.orders-snapshot')) ||
    p.includes(datasetPath('coconala.buyers')) ||
    p.includes('scripts/checks/check-coconala-orders.mjs')
  );
  if (!relevant) __exit(0);
  snapshotOnly = changed.includes(datasetPath('coconala.orders-snapshot')) &&
    ![datasetPath('coconala.orders'), datasetPath('coconala.buyers'), 'scripts/checks/check-coconala-orders.mjs'].some((p) => changed.split('\n').includes(p));
}

function readJsonOrParseError(path) {
  if (!existsSync(path)) return null;
  try { return JSON.parse(readFileSync(path, 'utf-8')); } catch (e) { return { __parseError: String(e) }; }
}

const snap = readJsonOrParseError(SNAPSHOT_PATH);
const log = readJsonOrParseError(ORDERS_PATH);

// --- 検査成立性の判定（緑の意味を守る）→ 判定は coconala-guards（テスト済み） ---
// snapshot の鮮度の上限は assessSnapshot の既定（台帳 coconala.orders-snapshot の freshness.failDays）
const health = assessSnapshot(snap, Date.now(), { checkFreshness: !noFreshness });
if (!health.ok) {
  // --json の呼び出し元（週次レビュー surfacer）は**クラウドで走る**。実体の再取得は
  // Playwright＋ログイン済みプロファイルが要るローカル作業なので、クラウドでは snapshot が
  // 古いのが常態になる。ここで非 JSON を吐いて exit 2 すると呼び出し側が壊れるため、
  // JSON では inconclusive として構造化して返す（「検査不成立」を握り潰さず、かつ落とさない）。
  if (asJson) {
    writeSync(1, JSON.stringify({
      inconclusive: true,
      reason: health.reason,
      tabsOk: snap?.scan?.tabsOk ?? null, tabsTotal: snap?.scan?.tabsTotal ?? null,
      actionCount: 0, warningCount: 1,
      actions: [],
      warnings: [`ココナラの実体が検査不成立（${health.reason}）— 次セッションで npm run coconala-orders（ローカル限定）`],
    }, null, 2) + '\n');
    __exit(1);
  }
  console.error(`${TAG} ✗ 検査不成立: ${health.reason}`);
  console.error(`   取得タブ ${snap?.scan?.tabsOk ?? '?'}/${snap?.scan?.tabsTotal ?? '?'} — 再取得: npm run coconala-orders`);
  __exit(2);
}
const ageDays = health.ageDays;
if (!log || log.__parseError) {
  console.error(`${TAG} ✗ ${datasetPath('coconala.orders')} が読めません（${ORDERS_PATH}）`);
  __exit(1);
}

const snapOrders = Array.isArray(snap.orders) ? snap.orders : [];
const logOrders = Array.isArray(log.orders) ? log.orders : [];

const actions = [];
// 出品者の作業が要らない事実（納品確認待ち等）。要対応と混ぜないための別枠。
const infos = [];
const now = Date.now();

// 1 & 2 & 5. snapshot ↔ orders.json の突合（判定は coconala-guards）
const rec = reconcileOrders(snapOrders, logOrders);
const violations = [...rec.violations];
const warnings = [...rec.warnings];

// 3. 返信期限（48時間の自動キャンセル）— 判定は coconala-guards（unreplied では判定しない）
for (const d of classifyReplyDeadlines(snapOrders, now, { warnHours: REPLY_WARN_HOURS, fetchedAtMs: Date.parse(snap.fetchedAt) })) {
  const s2 = d.order;
  if (d.level === 'unknown') {
    warnings.push(`room ${s2.talkroomId}: 未返信だが返信期限を取得できていません（トークルームを直接確認）`);
  } else if (d.level === 'expired') {
    violations.push(`room ${s2.talkroomId}: 返信期限を経過しています（${s2.replyDueAt}）— 自動キャンセルの可能性。${s2.talkroomUrl}`);
  } else if (d.level === 'stale') {
    warnings.push(`room ${s2.talkroomId}: 取得（${snap.fetchedAt}）のあとに返信期限（${s2.replyDueAt}）が過ぎた。返信済みかは次の取得まで分からない（トークルームを直接確認）。${s2.talkroomUrl}`);
  } else if (d.level === 'buyer-confirm') {
    // 出品者の作業は無い（無回答なら自動で「承諾」）。要対応に混ぜると不在中に偽の緊急が立つ。
    infos.push(
      `room ${s2.talkroomId}: 納品確認待ち（買い手の承諾期限 ${s2.replyDueAt} / 残り ${Math.max(0, d.hoursLeft).toFixed(0)} 時間）` +
      ` — 無回答なら自動で承諾。出品者の対応は不要（差し戻しが来たときのみ要対応）`
    );
  } else if (d.level === 'urgent') {
    actions.push(`room ${s2.talkroomId}: 返信期限まで ${d.hoursLeft.toFixed(1)} 時間（${s2.replyDueAt}）— 無連絡で自動キャンセル。${s2.talkroomUrl}`);
  } else {
    actions.push(`room ${s2.talkroomId}: 連絡期限が有効（${s2.replyDueAt} / 残り ${Math.floor(d.hoursLeft / 24)} 日）。${s2.talkroomUrl}`);
  }
}

// 3b. 購入前の問い合わせ（DM）。受注と違い突合相手が無いので surface に徹する。
//     ただし**構造的に返信できない DM**（運営の一方向通知・規約違反削除）と、人が決着させた
//     DM は要対応から外す。2026-08-17 まで既読を無条件で積んでいたため 4/4 件が偽陽性で、
//     本物の警告を埋もれさせていた（X の陳腐化下書きと同じ構図）。
const inquiries = Array.isArray(snap.inquiries) ? snap.inquiries : [];
const resolvedList = readJsonOrParseError(RESOLVED_PATH)?.resolved ?? [];
const inq = classifyInquiries(inquiries, resolvedList, inquiryClockMs(snap.fetchedAt));
for (const q of inq.actions) {
  const what = q.serviceId ?? (q.subject ? `「${q.subject}」` : '（対象商品不明）');
  // 再オープンは「なぜ今出てきたか」が分からないと取り違えられるので理由を添える。
  const note = q.reopened ? `（再オープン: ${q.why}）` : '';
  if (q.unread) {
    actions.push(`DM ${q.dmId}: 未読の問い合わせ ${what}（${q.dateText}）${note}。${q.dmUrl}`);
  } else {
    actions.push(`DM ${q.dmId}: 既読の問い合わせ ${what}（${q.dateText}）${note} — 返信済みか確認。${q.dmUrl}`);
  }
}
// 返信不可でも**読まれる経路は残す**。出品取り下げのような重要通知はここにしか来ない
// （メールは出品アカウントの登録アドレス宛にしか届かず、接続済み Gmail からは見えない）。
for (const q of inq.infos) {
  infos.push(`DM ${q.dmId}: ${q.why}（${q.dateText}）。${q.dmUrl}`);
}

// 4. received のまま滞留
for (const l of logOrders) {
  if (l.status !== 'received') continue;
  const days = (now - Date.parse(l.date)) / 86_400_000;
  if (days > STALE_DAYS) {
    warnings.push(
      `orders.json: ${l.serviceId}（${l.date}）が ${Math.floor(days)} 日 status:'received' のままです` +
      ` — 納品済みなら delivered へ、未納品なら着手してください`
    );
  }
}

// 5. 評価（出品者→購入者）の未送信・期限切迫
// 取引がクローズすると評価入力の依頼が来る（期限は概ね完了から2週間）。通知メールは
// 出品アカウントの登録アドレスにしか届かず（購入者アカウント側には1通も来ない）、
// 期限を過ぎると入力した側の評価だけが公開される＝**こちらの評価が永久に付かない**。
// 人が気づく仕組みが無かったので機械で surface する（2026-08-11 新設）。
const RATING_SOON_DAYS = 5;
let ratingChecked = 0;
for (const l of logOrders) {
  if (l.status !== 'closed' && l.status !== 'delivered') continue;
  // 月額（定期購入）は1か月の途中の返却を通常メッセージで送り、正式な納品は月末まで使わない（承諾でトークルームが止まるため）。
  // delivered は「添削を返した」だけで評価の窓はまだ開いていないので、closed になってから見る
  if (l.status === 'delivered' && l.serviceId?.endsWith('-monthly')) continue;
  ratingChecked++;
  const due = l.rating?.dueAt ? Date.parse(l.rating.dueAt) : null;
  if (!l.rating) {
    const label = `${l.serviceId}（room ${l.talkroomId}）`;
    actions.push(
      `評価未送信: ${label} — 取引は ${l.status} だが orders.json に rating が無い。` +
      `期限を過ぎるとこちらの評価は公開されない。` +
      `https://coconala.com/ratings/provider_add/${l.talkroomId}`
    );
    continue;
  }
  if (due && !l.rating.providerRatedAt) {
    const left = (due - now) / 86_400_000;
    if (left < RATING_SOON_DAYS) {
      actions.push(`評価期限まで ${Math.max(0, Math.floor(left))} 日: room ${l.talkroomId}`);
    }
  }
}

// 6. 伴走台帳（購入者ごとの約束・定期の枠）。ファイルが無い/壊れているときは検査していないと明示する
const buyersFile = readJsonOrParseError(BUYERS_PATH);
const buyerInfos = [];
const buyerStats = { buyers: null, activeSubs: 0, openPromises: 0, overdue: 0, activeRooms: 0, unregistered: 0 };
if (!buyersFile) {
  warnings.push(`${datasetPath('coconala.buyers')} がありません — 購入者ごとの約束・定期の枠を検査していません`);
} else if (buyersFile.__parseError || !Array.isArray(buyersFile.buyers)) {
  violations.push(`${datasetPath('coconala.buyers')} が読めません（${buyersFile.__parseError ?? 'buyers が配列ではない'}）`);
} else {
  const buyers = buyersFile.buyers;
  buyerStats.buyers = buyers.length;
  violations.push(...validateBuyers(buyers));
  for (const q of remainingQuota(buyers, now)) {
    buyerStats.activeSubs++;
    const items = q.items.map((i) => `${i.label} 残り ${i.remaining}/${i.limit}（使用 ${i.used}）`).join(' / ') || '枠の記録なし';
    buyerInfos.push(`定期 ${q.buyer}（${q.serviceId}・${q.periodStart}〜${q.periodEnd ?? '終了日未確認'}）: ${items}`);
    if (!q.periodEnd) warnings.push(`伴走台帳 ${q.buyer}: 定期の終了日（トークルームのクローズ日）が未確認です`);
  }
  for (const p of openPromises(buyers, now)) {
    buyerStats.openPromises++;
    const due = p.promise.standing ? '継続' : (p.promise.dueBy ? `期限 ${p.promise.dueBy}` : '期限なし');
    const line = `約束 ${p.buyer}（${p.promise.date}・${due}）: ${p.promise.text}`;
    if (p.overdue) {
      buyerStats.overdue++;
      violations.push(`伴走台帳の約束が期限切れ: ${line} — 果たしたなら status:'done'・doneAt、遅れるなら dueBy を直して購入者へ連絡`);
    } else {
      buyerInfos.push(line);
    }
  }
  const active = activeTalkrooms(snapOrders, logOrders);
  buyerStats.activeRooms = active.length;
  const missing = unregisteredRooms(active, buyers);
  buyerStats.unregistered = missing.length;
  for (const r of missing) {
    warnings.push(`伴走台帳に未登録の有効なトークルーム: room ${r.talkroomId}（${r.serviceId ?? '商品不明'}）— リピーター・定期の購入者なら ${datasetPath('coconala.buyers')} に追加`);
  }
  for (const m of subscriptionMismatches(active, buyers)) {
    warnings.push(`伴走台帳 ${m.buyer}: 有効な定期 room ${m.talkroomId}（${m.serviceId}）が subscription に反映されていません`);
  }
  for (const m of talkroomsMissingFromLog(buyers, logOrders)) {
    warnings.push(`伴走台帳 ${m.buyer}: room ${m.talkroomId} が orders.json にありません（誤記か受注の記録漏れ）`);
  }
}

// --- 出力（実検査数を必ず出す） ---
const inqScanned = snap.scan?.tabs?.some((t) => t.key === 'inquiries' && t.ok);
if (asJson) {
  // 週次レビューはこの JSON だけを読む。scanned を必ず含めるのは
  // 「0 件だから静か」と「1件も検査していないから静か」を呼び出し側で区別するため。
  writeSync(1, JSON.stringify({
    scanned: { snapshotOrders: snapOrders.length, logOrders: logOrders.length,
               inquiries: inqScanned ? inquiries.length : null, ratings: ratingChecked,
               // 落とした分を必ず出す（黙って消すと「検査ゼロを PASS と呼ぶ」ことになる）
               inquiriesOneWay: inq.infos.length, inquiriesResolved: inq.excluded.length,
               buyers: buyerStats.buyers, activeSubscriptions: buyerStats.activeSubs, openPromises: buyerStats.openPromises, activeRooms: buyerStats.activeRooms },
    buyerNotes: buyerInfos,
    snapshotAgeDays: Number(ageDays.toFixed(1)),
    tabsOk: snap.scan?.tabsOk ?? null, tabsTotal: snap.scan?.tabsTotal ?? null,
    actionCount: actions.length, warningCount: warnings.length, violationCount: violations.length,
    actions, warnings, violations,
  }, null, 2) + '\n');
  __exit(actions.length || warnings.length || violations.length ? 1 : 0);
}
console.log(
  `${TAG} 実検査 ココナラ側 取引 ${snapOrders.length} 件 / orders.json ${logOrders.length} 件 / ` +
  `問い合わせ(DM) ${inqScanned ? `${inquiries.length} 件（返信不可 ${inq.infos.length} / 決着済み除外 ${inq.excluded.length}）` : '未取得'} / 評価 ${ratingChecked} 件` +
  `（snapshot ${ageDays.toFixed(1)} 日前・タブ ${snap.scan?.tabsOk}/${snap.scan?.tabsTotal} 取得）`
);
console.log(
  `${TAG} 実検査 伴走台帳 ${buyerStats.buyers === null ? '未検査' : `購入者 ${buyerStats.buyers} 人 / 有効な定期 ${buyerStats.activeSubs} 件 / 未完了の約束 ${buyerStats.openPromises} 件（期限切れ ${buyerStats.overdue}）/ 有効なトークルーム ${buyerStats.activeRooms} 件（台帳に未登録 ${buyerStats.unregistered}）`}`
);
if (!inqScanned) {
  warnings.push('DM 一覧を取得できていません（購入前の問い合わせを見落とす可能性）— npm run coconala-orders を再実行');
}

if (actions.length) {
  console.log('');
  console.log(`${TAG} ▼ 要対応 ${actions.length} 件`);
  for (const a of actions) console.log(`  - ${a}`);
}
if (buyerInfos.length) {
  console.log('');
  console.log(`${TAG} ・伴走台帳（定期の残り枠・未完了の約束）${buyerInfos.length} 件`);
  for (const i of buyerInfos) console.log(`  - ${i}`);
}
if (infos.length) {
  console.log('');
  console.log(`${TAG} ・進行中（対応不要）${infos.length} 件`);
  for (const i of infos) console.log(`  - ${i}`);
}
if (warnings.length) {
  console.log('');
  console.log(`${TAG} ⚠ 警告 ${warnings.length} 件`);
  for (const w of warnings) console.log(`  - ${w}`);
}
if (violations.length) {
  console.error('');
  console.error(`${TAG} ✗ 不整合 ${violations.length} 件`);
  for (const v of violations) console.error(`  - ${v}`);
  console.error('');
  console.error('   運用・スキーマの真実源: .claude/knowledge/reference/coconala-operations.md');
  if (snapshotOnly) {
    console.error('   取得したスナップショットの保存は止めない。台帳（orders.json・buyers.json）を直すこと');
    __exit(0);
  }
  // 最後の 1 行は土曜の収集が段の理由として記録する（weekly-collect の lastLine）
  console.error(`${TAG} ✗ 不整合 ${violations.length} 件（1 件目: ${violations[0]}）`);
  __exit(1);
}
console.log('');
console.log(`${TAG} ✓ ココナラ側の取引はすべて orders.json と一致`);
  });
}

if (isCliEntry(import.meta.url)) runAsCli(run);
