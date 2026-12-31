/**
 * coconala-guards.test.mjs — ココナラ運用ガードの境界を固定する
 * ---------------------------------------------------------------------------
 * 2026-08-05 のココナラ大改編で入れた判定は手動の変異テストでしか確認していなかった。
 * ここで固定するのは「間違えると金銭・商品構成が壊れる」境界:
 *   - 実売中の商品を休止/アーカイブできてしまわないか
 *   - 一括復帰で**恒久廃止した商品まで復活**しないか（今日いちばん危なかった所）
 *   - 復帰忘れ（不在明けに戻さない）を検知できるか
 *   - 「取引0件だから緑」と「1件も見ていないから緑」を区別しているか
 * ---------------------------------------------------------------------------
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  selectTargets,
  selectAbsenceResume,
  checkPauseReasons,
  findOverdueResume,
  reconcileOrders,
  classifyReplyDeadlines,
  assessSnapshot,
  classifyInquiries,
  resolveThumb,
  parseInquiryDate,
  inquiryClockMs, approvedThumbOnlyLocal } from '../scripts/lib/coconala-guards.mjs';
import { findPausedServiceLinks, parseReplyDeadline } from '../scripts/lib/coconala-guards.mjs';

/** 本日のカタログを模したフィクスチャ */
const CATALOG = [
  { id: 'sv-listed', status: 'listed' },
  { id: 'sv-draft', status: 'draft' },
  { id: 'sv-retired', status: 'paused', pauseReason: 'retired', archivedAt: '2026-08-05' },
  { id: 'sv-absence', status: 'paused', pauseReason: 'absence', resumeOn: '2026-08-17' },
];

// ---------------------------------------------------------------- selectTargets

test('休止できるのは paused だけ（listed の実売商品は構造的に選べない）', () => {
  const { targets, rejected } = selectTargets(CATALOG, { mode: 'pause', ids: ['sv-listed', 'sv-absence'] });
  assert.deepEqual(targets.map((t) => t.id), ['sv-absence']);
  assert.equal(rejected.length, 1);
  assert.match(rejected[0], /sv-listed/);
});

test('再開できるのは listed だけ（カタログを先に戻す運用を強制する）', () => {
  const { targets, rejected } = selectTargets(CATALOG, { mode: 'resume', ids: ['sv-listed', 'sv-absence'] });
  assert.deepEqual(targets.map((t) => t.id), ['sv-listed']);
  assert.equal(rejected.length, 1);
});

test('アーカイブは retired 限定＝不在で休止中の商品を消さない', () => {
  const { targets, rejected } = selectTargets(CATALOG, { mode: 'archive', ids: ['sv-absence', 'sv-retired'] });
  assert.deepEqual(targets.map((t) => t.id), ['sv-retired']);
  assert.match(rejected[0], /アーカイブできるのは 'retired' だけ/);
});

test('--all-retired は absence を一切含まない', () => {
  const { targets } = selectTargets(CATALOG, { mode: 'archive', all: true });
  assert.deepEqual(targets.map((t) => t.id), ['sv-retired']);
});

test('カタログに無い id は拒否する', () => {
  const { targets, rejected } = selectTargets(CATALOG, { mode: 'pause', ids: ['nope'] });
  assert.equal(targets.length, 0);
  assert.match(rejected[0], /カタログに存在しない/);
});

// ------------------------------------------------------- selectAbsenceResume

test('不在復帰は absence だけを戻し retired は据え置く', () => {
  const r = selectAbsenceResume(CATALOG);
  assert.deepEqual(r.absent.map((s) => s.id), ['sv-absence']);
  assert.deepEqual(r.retired.map((s) => s.id), ['sv-retired']);
  assert.equal(r.blocked, false);
});

test('pauseReason 未設定の paused があれば中断する（意味が判別できない）', () => {
  const r = selectAbsenceResume([...CATALOG, { id: 'sv-unknown', status: 'paused' }]);
  assert.equal(r.blocked, true);
  assert.deepEqual(r.unmarked.map((s) => s.id), ['sv-unknown']);
});

// --------------------------------------------------------- checkPauseReasons

test('paused に理由が無ければ違反', () => {
  const v = checkPauseReasons([{ id: 'x', status: 'paused' }]);
  assert.equal(v.length, 1);
  assert.match(v[0], /pauseReason がありません/);
});

test('未知の理由は違反', () => {
  const v = checkPauseReasons([{ id: 'x', status: 'paused', pauseReason: 'vacation' }]);
  assert.match(v[0], /未知の pauseReason/);
});

test('listed に理由が残っていれば違反（復帰時の消し忘れ）', () => {
  const v = checkPauseReasons([{ id: 'x', status: 'listed', pauseReason: 'absence' }]);
  assert.match(v[0], /消し忘れ/);
});

test('正しい表明は違反ゼロ', () => {
  assert.deepEqual(checkPauseReasons(CATALOG), []);
});

// ---------------------------------------------------------- findOverdueResume

test('復帰予定日を過ぎて休止のままなら検知する', () => {
  const o = findOverdueResume(CATALOG, '2026-08-20');
  assert.equal(o.length, 1);
  assert.equal(o[0].id, 'sv-absence');
  assert.equal(o[0].overdueDays, 3);
});

test('復帰予定日の当日はまだ検知しない（境界）', () => {
  assert.deepEqual(findOverdueResume(CATALOG, '2026-08-17'), []);
});

test('retired は resumeOn を持たないので検知対象外', () => {
  const o = findOverdueResume([{ id: 'r', status: 'paused', pauseReason: 'retired', resumeOn: '2026-01-01' }], '2026-08-20');
  assert.deepEqual(o, []);
});

// ----------------------------------------------------------- reconcileOrders

const SNAP = [{ talkroomId: '1', serviceId: 'sv-a', priceYen: 2500, soldOn: '2026-08-04', listingText: 'x' }];

test('ココナラに取引があるのに記録が無ければ違反', () => {
  const { violations } = reconcileOrders(SNAP, []);
  assert.equal(violations.length, 1);
  assert.match(violations[0], /記録がありません/);
});

test('金額・商品・販売日の不一致をそれぞれ検出する', () => {
  const { violations } = reconcileOrders(SNAP, [
    { talkroomId: '1', serviceId: 'sv-b', priceYen: 9999, date: '2026-08-01' },
  ]);
  assert.equal(violations.length, 3);
});

test('一致していれば違反ゼロ', () => {
  const { violations } = reconcileOrders(SNAP, [
    { talkroomId: '1', serviceId: 'sv-a', priceYen: 2500, date: '2026-08-04' },
  ]);
  assert.deepEqual(violations, []);
});

test('取引一覧の金額がおひねり込みでも、記録の販売額＋おひねりと合えば違反ゼロ', () => {
  const snap = [{ ...SNAP[0], priceYen: 3500 }];
  assert.deepEqual(reconcileOrders(snap, [{ talkroomId: '1', serviceId: 'sv-a', priceYen: 2500, tipYen: 1000, date: '2026-08-04' }]).violations, []);
  assert.equal(reconcileOrders(snap, [{ talkroomId: '1', serviceId: 'sv-a', priceYen: 2500, date: '2026-08-04' }]).violations.length, 1);
});

test('talkroomId が無い記録は追跡不能として警告', () => {
  const { warnings } = reconcileOrders([], [{ serviceId: 'sv-a', date: '2026-08-04' }]);
  assert.match(warnings[0], /talkroomId がありません/);
});

// --------------------------------------------------- classifyReplyDeadlines

const NOW = Date.parse('2026-08-05T12:00:00+09:00');

test('返信期限を過ぎていれば expired', () => {
  const r = classifyReplyDeadlines([{ talkroomId: '1', replyDueAt: '2026-08-04T12:00' }], NOW);
  assert.equal(r[0].level, 'expired');
});

test('期限切れと言うのは、期限を過ぎたあとに取得した snapshot だけ', () => {
  // 2026-12-17 実測: 返信の 37 分前に取得した snapshot を見て期限切れと判定し、台帳のコミットを止めた（DN-1465）。
  const order = { talkroomId: '1', unreplied: true, replyDueAt: '2026-08-04T12:00+09:00' };
  const levelAt = (fetchedAt) => classifyReplyDeadlines([order], NOW, { fetchedAtMs: Date.parse(fetchedAt) })[0]?.level;
  assert.equal(levelAt('2026-08-03T13:45:00+09:00'), 'stale', '取得が期限の前なら、その後の返信を知らない');
  assert.equal(levelAt('2026-08-04T12:01:00+09:00'), 'expired', '取得が期限の後で期限が残っていれば期限切れ');
  assert.equal(levelAt('不正な日時'), 'expired', '取得時刻が読めないときは甘くしない');
});

test('24時間以内なら urgent・それ以上は notice', () => {
  const r = classifyReplyDeadlines(
    [
      { talkroomId: '1', replyDueAt: '2026-08-06T00:00+09:00' },
      { talkroomId: '2', replyDueAt: '2026-08-10T00:00+09:00' },
    ],
    NOW
  );
  assert.deepEqual(r.map((x) => x.level), ['urgent', 'notice']);
});

test('納品予定日の登録で unreplied が false になっても、期限があれば surface する', () => {
  // 2026-08-05 実測: システムメッセージだけで未返信フラグが反転し、期限バナーは残った。
  // ここで守りたいのは「level が何か」ではなく **黙って除外されないこと**（偽陰性の防止）。
  const r = classifyReplyDeadlines([{ talkroomId: '1', unreplied: false, replyDueAt: '2026-08-06T16:00+09:00' }], NOW);
  assert.equal(r.length, 1, 'unreplied=false でも期限があれば surface されること');
  assert.equal(r[0].level, 'notice'); // 28時間後なので urgent(24h以内) ではない
  // 逆に、期限も未返信フラグも無いものは対象外
  assert.deepEqual(classifyReplyDeadlines([{ talkroomId: '2', unreplied: false, replyDueAt: null }], NOW), []);
});

test('正式な納品の後は、同じ「返信期限」を出品者の期限として扱わない', () => {
  // 2026-08-06 実測: 正式な納品を送ると statusLabel が '納品確認待ち' になり、
  // 「返信期限」枠の意味が **出品者の連絡期限（無連絡＝自動キャンセル）** から
  // **買い手の承諾/差し戻し期限（無回答＝自動で承諾）** へ反転する。
  // 混同すると、出品者が何もしなくてよい取引が要対応として立ち、
  // 長期不在中に「売上が消えるかもしれない」と誤読させる。
  const r = classifyReplyDeadlines(
    [{ talkroomId: '1', statusLabel: '納品確認待ち', unreplied: false, replyDueAt: '2026-08-06T00:00+09:00' }],
    NOW
  );
  assert.equal(r.length, 1, '黙って除外はしない（事実としては surface する）');
  assert.equal(r[0].level, 'buyer-confirm', '12時間後でも urgent にしてはいけない');
});

test('納品確認待ち以外の statusLabel は出品者の期限として扱う（未知は surface 側に倒す）', () => {
  const r = classifyReplyDeadlines(
    [
      { talkroomId: '1', statusLabel: '取引中', replyDueAt: '2026-08-06T00:00+09:00' },
      { talkroomId: '2', statusLabel: '見たことのない表記', replyDueAt: '2026-08-06T00:00+09:00' },
    ],
    NOW
  );
  assert.deepEqual(r.map((x) => x.level), ['urgent', 'urgent']);
});

test('未返信でも期限が採れていなければ unknown（黙って緑にしない）', () => {
  const r = classifyReplyDeadlines([{ talkroomId: '1', unreplied: true, replyDueAt: null }], NOW);
  assert.equal(r[0].level, 'unknown');
});

// ------------------------------------------------------------ assessSnapshot

test('snapshot 欠落・partial・陳腐化はいずれも検査不成立', () => {
  assert.equal(assessSnapshot(null, NOW).ok, false);
  assert.equal(assessSnapshot({ status: 'partial', fetchedAt: '2026-08-05T00:00:00Z' }, NOW).ok, false);
  assert.equal(assessSnapshot({ status: 'ok', fetchedAt: '2026-06-01T00:00:00Z' }, NOW).ok, false);
});

test('取引0件でも新しい snapshot なら検査は成立する（0件と未取得は別物）', () => {
  const r = assessSnapshot({ status: 'ok', fetchedAt: '2026-08-05T00:00:00Z', orders: [] }, NOW);
  assert.equal(r.ok, true);
});

test('--no-freshness では鮮度ゲートを外せる（pre-commit 用）', () => {
  const old = { status: 'ok', fetchedAt: '2026-06-01T00:00:00Z' };
  assert.equal(assessSnapshot(old, NOW, { checkFreshness: false }).ok, true);
});

// --- classifyInquiries: DM の要対応/対応不要/除外の仕分け（2026-08-17 追加） ---
// 守りたい事故: 既読 DM を無条件で「要対応」に積んでいたため 4/4 件が偽陽性になり、
// W33 レビューと W34 計画の両方がこれに引っかかった。落とすのは**構造的に返信できないもの**だけ。

test('classifyInquiries: 運営の一方向通知は info（消さずに残す）', () => {
  const r = classifyInquiries([{ dmId: '1', fromStaff: true }, { dmId: '2', oneWay: true }]);
  assert.equal(r.actions.length, 0);
  assert.equal(r.infos.length, 2);
  assert.match(r.infos[0].why, /一方向通知/);
});

test('classifyInquiries: 規約違反削除は info（相手が制限中で返信不可）', () => {
  const r = classifyInquiries([{ dmId: '3', violationRemoved: true }]);
  assert.equal(r.actions.length, 0);
  assert.match(r.infos[0].why, /アカウント制限/);
});

test('classifyInquiries: 通常の購入前 DM は要対応のまま残る（落としすぎない）', () => {
  const r = classifyInquiries([{ dmId: '4', unread: true }, { dmId: '5' }]);
  assert.equal(r.actions.length, 2);
  assert.equal(r.infos.length, 0);
});

test('classifyInquiries: resolved リストの DM は excluded（件数を返す＝黙って消さない）', () => {
  const r = classifyInquiries([{ dmId: '6' }], [{ dmId: '6', reason: '受注→評価まで完了' }]);
  assert.equal(r.actions.length, 0);
  assert.equal(r.excluded.length, 1);
  assert.equal(r.excluded[0].why, '受注→評価まで完了');
});

test('classifyInquiries: resolved は数値/文字列どちらの dmId でも一致する', () => {
  const r = classifyInquiries([{ dmId: 10051134 }], [{ dmId: '10051134' }]);
  assert.equal(r.excluded.length, 1);
});

test('classifyInquiries: 壊れた入力・dmId 無しは落ちずに無視', () => {
  assert.deepEqual(classifyInquiries(null), { actions: [], infos: [], excluded: [] });
  assert.equal(classifyInquiries([null, {}, { dmId: '' }]).actions.length, 0);
});

test('classifyInquiries: 実データ相当（4件）は要対応 0 / info 3 / 除外 1', () => {
  const r = classifyInquiries(
    [
      { dmId: '10075959', fromStaff: true, oneWay: true },
      { dmId: '10052267', violationRemoved: true },
      { dmId: '10051752', violationRemoved: true },
      { dmId: '10051134' },
    ],
    [{ dmId: '10051134', reason: '受注→納品→評価まで完了' }],
  );
  assert.equal(r.actions.length, 0);
  assert.equal(r.infos.length, 3);
  assert.equal(r.excluded.length, 1);
});

// --- 決着済み DM の再オープン（2026-08-31 追加） ---
// 既存顧客（room 18091375・¥7,500）が 8/30 に同じスレッドへ問い合わせたが、dmId 単位の
// 永続除外だったため要対応から消えていた。人が画面で気づくまで機械は 0 件と言い続けた。

const REOPEN_NOW = Date.UTC(2026, 7, 31, 4, 0, 0);

test('parseInquiryDate: 相対・絶対の表記を概算 epoch に直す', () => {
  assert.equal(parseInquiryDate('19時間前', REOPEN_NOW), REOPEN_NOW - 19 * 3600e3);
  assert.equal(parseInquiryDate('3日前', REOPEN_NOW), REOPEN_NOW - 3 * 86400e3);
  assert.equal(parseInquiryDate('8月12日', REOPEN_NOW), Date.UTC(2026, 7, 12));
  assert.equal(parseInquiryDate('12月30日', REOPEN_NOW), Date.UTC(2025, 11, 30), '年またぎは前年');
  assert.equal(parseInquiryDate('', REOPEN_NOW), null);
  assert.equal(parseInquiryDate('よくわからない表記', REOPEN_NOW), null);
});

test('classifyInquiries: 決着済みでも決着日より後の新着なら要対応へ戻す', () => {
  const r = classifyInquiries(
    [{ dmId: '10051134', dateText: '19時間前' }],
    [{ dmId: '10051134', reason: '納品・評価まで完了', resolvedOn: '2026-08-17' }],
    REOPEN_NOW,
  );
  assert.equal(r.excluded.length, 0, '新着があるのに除外されている');
  assert.equal(r.actions.length, 1);
  assert.equal(r.actions[0].reopened, true);
  assert.match(r.actions[0].why, /決着済み（2026-08-17）の後に新着/);
});

test('classifyInquiries: 決着日より前の動きしか無ければ除外のまま（鳴らしすぎない）', () => {
  const r = classifyInquiries(
    [{ dmId: '9', dateText: '8月5日' }],
    [{ dmId: '9', reason: '返信して完了', resolvedOn: '2026-08-17' }],
    REOPEN_NOW,
  );
  assert.equal(r.actions.length, 0);
  assert.equal(r.excluded.length, 1);
});

test('classifyInquiries: 日付があるのに読めない・決着日が無いときは隠さない', () => {
  const unreadable = classifyInquiries(
    [{ dmId: '9', dateText: '謎の表記' }],
    [{ dmId: '9', reason: '完了', resolvedOn: '2026-08-17' }],
    REOPEN_NOW,
  );
  assert.equal(unreadable.actions.length, 1, '読めない日付を決着扱いで消している');

  const noResolvedOn = classifyInquiries(
    [{ dmId: '9', dateText: '19時間前' }],
    [{ dmId: '9', reason: '完了' }],
    REOPEN_NOW,
  );
  assert.equal(noResolvedOn.actions.length, 1, 'いつ決着したか不明なのに消している');
});

test('inquiryClockMs: 相対日付は snapshot の取得時刻から読む（実行時刻で読むと返信済みが再オープンする）', () => {
  const fetchedAt = '2026-09-26T08:11:41.393Z'; // 17:11 JST に取得・表示は「8分前」
  const q = [{ dmId: '9', dateText: '8分前' }];
  const resolved = [{ dmId: '9', reason: '返信済み', resolvedOn: '2026-09-26T17:05+09:00' }];
  const atFetch = classifyInquiries(q, resolved, inquiryClockMs(fetchedAt));
  assert.equal(atFetch.excluded.length, 1, '取得時刻基準なら 17:03 の動きは決着より前');
  const later = classifyInquiries(q, resolved, Date.parse('2026-09-26T09:30:00Z'));
  assert.equal(later.actions.length, 1, '実行時刻基準だと経過分だけずれて再オープンする（旧挙動の再現）');
  assert.equal(inquiryClockMs('壊れた値', 123), 123);
  assert.equal(inquiryClockMs(undefined, 456), 456);
});

test('resolveThumb: 承認済み POP 画像を正本として先に見る（フラット画像が無くても通す）', () => {
  const ledger = new Set(['a/pop/thumb-x.png']);
  const has = (rel) => (ledger.has(rel) ? 'ledger' : null);
  const r = resolveThumb({ id: 'coconala-x', approvedPath: 'a/pop/thumb-x.png', flatPath: 'a/thumb-x.png', has, renderable: false });
  assert.deepEqual([r.ok, r.source, r.where, r.warn], [true, 'approved', 'ledger', null]);
});

test('resolveThumb: 未承認の新商品は描画定義があれば通し、POP 未承認を警告する', () => {
  const r = resolveThumb({ id: 'coconala-new', approvedPath: null, flatPath: 'a/thumb-new.png', has: () => null, renderable: true });
  assert.equal(r.ok, true);
  assert.equal(r.source, 'renderable');
  assert.match(r.warn, /POP/);
});

test('resolveThumb: 承認原本もフラット画像も描画定義も無ければ配線漏れ', () => {
  const r = resolveThumb({ id: 'coconala-none', approvedPath: 'a/pop/none.png', flatPath: 'a/thumb-none.png', has: () => null, renderable: false });
  assert.equal(r.ok, false);
});

// 2026-10-15: 1級の添削を休止したあとも note の 1級記事 194 本が休止中の出品へ送り続けていた
test('findPausedServiceLinks: 受付中でない出品・カタログに無い出品へのリンクを行番号つきで拾う', () => {
  const services = [
    { id: 'a', status: 'listed', serviceUrl: 'https://coconala.com/services/111' },
    { id: 'b', status: 'paused', serviceUrl: 'https://coconala.com/services/222' },
  ];
  const files = [{ path: 'x.md', text: 'intro\nhttps://coconala.com/services/111\n\nhttps://coconala.com/services/222\n- [c](https://coconala.com/services/333)' }];
  assert.deepEqual(findPausedServiceLinks(files, services).map((l) => [l.line, l.serviceId, l.status]), [[4, '222', 'paused'], [5, '333', 'カタログに無い']]);
  assert.deepEqual(findPausedServiceLinks([{ path: 'y.md', text: 'https://coconala.com/services/111' }], services), []);
});


test('承認済み画像が手元にだけあり退避台帳に無いときだけ止める（CI では画像なしになる・DN-0948）', () => {
  const local = { source: 'approved', where: 'local' };
  assert.equal(approvedThumbOnlyLocal({ thumb: local, approvedPath: 'content/coconala/assets/pop/x.png', inLedger: false }), true);
  assert.equal(approvedThumbOnlyLocal({ thumb: local, approvedPath: 'content/coconala/assets/pop/x.png', inLedger: true }), false);
  assert.equal(approvedThumbOnlyLocal({ thumb: { source: 'approved', where: 'ledger' }, approvedPath: 'content/coconala/assets/pop/x.png', inLedger: true }), false);
  assert.equal(approvedThumbOnlyLocal({ thumb: { source: 'flat', where: 'local' }, approvedPath: null, inLedger: false }), false);
});

test('返信期限の年は販売日から決め、年をまたぐ期限は翌年にする', () => {
  assert.equal(parseReplyDeadline('期限 8/6 16:00', '2026-08-04'), '2026-08-06T16:00+09:00');
  assert.equal(parseReplyDeadline('期限 12/31 9:05', '2026-12-31'), '2026-12-31T09:05+09:00', '販売日と同じ日は今年');
  assert.equal(parseReplyDeadline('期限 1/3 10:00', '2026-12-30'), '2027-01-03T10:00+09:00');
  assert.equal(parseReplyDeadline('期限 1/3 10:00', null, 2027), '2027-01-03T10:00+09:00');
  assert.equal(parseReplyDeadline('納品確認待ち', '2026-12-30'), null);
  // 前の年のままだと「経過」になり、年末年始の取引で不整合が出ていた
  const order = { talkroomId: '1', unreplied: true, replyDueAt: parseReplyDeadline('期限 1/3 10:00', '2026-12-31') };
  const now = Date.parse('2027-01-02T09:30:00+09:00');
  assert.ok(!classifyReplyDeadlines([order], now, { fetchedAtMs: now }).some((d) => d.level === 'expired'));
});
