#!/usr/bin/env node
/**
 * quality-audit.mjs — コード・記事・画像/SVG の機械チェックを横断実行する統合 orchestrator。
 *
 * 既存の check-* / lint / test / build 系スクリプトを宣言的な CHECKS 配列で束ね、
 * 各チェックの pass/fail/skip/timeout/inconclusive・所要時間・stdout 要約を1回で収集する。
 * inconclusive（検査不成立・exit 2）: 壁時計（Date.now）が単調時計（process.hrtime・スリープ中は進まない）より
 * 5 秒超進んだ run の timeout/fail。2026-10-10 のフル実行で TIMEOUT 7 件・合計 1,804 秒だった検査群が単独では
 * 154.6 秒（11.7 倍）で、Mac のスリープが壁時計に混ざっていた（DN-0693）。timeout を延ばしても直らないので区分を分ける。
 * pre-commit（staged ゲート）や個別 npm script を置き換えるものではなく、
 * 「いま全部通るか」を1コマンドで俯瞰し、レポート化するための上位ランナー。
 *
 * 使い方:
 *   node scripts/ops/quality-audit.mjs         # 全チェック実行 → .claude/state/quality/audit-latest.{json,md}
 *   node scripts/ops/quality-audit.mjs --ci    # ci:true の厳格サブセットのみ・fail は exit 1、timeout/検査不成立は exit 2・レポート書込なし
 *   node scripts/ops/quality-audit.mjs --ops   # ops:true（運用アラート）のうち毎日の分のみ・fail で exit 1・0 件実行で exit 2（ops-audit.yml が日次で回す）
 *   node scripts/ops/quality-audit.mjs --weekly # ops:true の cadence:'weekly' のみ（土曜の週次レビューが review-checks の quality:audit:weekly で回す・DN-0847）
 *   node scripts/ops/quality-audit.mjs --json  # 結果 JSON を stdout に出す（レポートファイルも書く）
 *   node scripts/ops/quality-audit.mjs --ci --except unit-tests  # id で外す（--only a,b は id で絞る）。ci.yml が unit-tests を別ジョブへ分けるのに使う
 *
 * 設計:
 *   - 各チェックは独立プロセスで最大 CONCURRENCY 本並列に実行（serial:true は並列分の後に直列）。timeout 到達で SIGTERM → status='timeout'（ハング対策完結）。
 *   - `ci: true` = マージ前に守るべき厳格チェック（型・テスト・MDX・lint・ラチェット・リンク・台帳整合）。
 *     **結果が PR の diff だけで決まる検査に限る**。壁時計（配信予定日・鮮度）や外部状態に依存する検査を
 *     ここへ入れると、diff と無関係に全 PR が赤くなり、赤が読まれなくなる（2026-09: membership-drip が
 *     30 日で 13 回 Pre-merge を落とし、その陰で unit-tests の赤 6 回が埋もれた）。
 *   - `ops: true` = 運用アラート（投稿・配信・転記の遅れ）。ci:false 必須。PR は絶対に赤くしない。
 *     ops-audit.yml が日次で `--ops` を回し、FAIL は automation-failure Issue（channel: ops）へ、
 *     復旧は同 workflow の成功で自動クローズ（report-automation-failure --resolve）。
 *     cadence で回す頻度を分ける（DN-0847）。入力が週 1 回しか変わらない検査を毎日回すと、同じ赤が 6 回出て読まれなくなる。
 *       なし       … 毎日（--ops）。数日で実害が出るもの・CI の取得の停止・土曜の収集の死活
 *       'weekly'  … 土曜の週次レビュー（--weekly）。期日が週・月の単位のもの・結果がリポジトリの中身だけで決まるもの
 *       'collect' … 土曜の収集の段の検算（scripts/lib/weekly-collect-plan.mjs の verify）。--ops でも --weekly でも回さない
 *   - `ci: false`（ops 無し）= report-only（棚卸し・情報提供。census/knip 等。--ci では実行しない）。
 *   - `skip(env)` が理由文字列を返したらスキップ（dev server 必須・build 成果物必須など）。
 *   - 外部 API・公開更新（note/R2/deploy/fetch-*）は定義に載せない（副作用ゼロを保証）。
 *   - 存在しない npm script は skip 扱い（新チェックの段階導入に耐える）。
 */
import { spawnSync } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import net from 'node:net';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { datasetDir, datasetPath } from '../lib/datasets.mjs';
import { listRunIds } from '../lib/run-audit.mjs';
import { resolveVaultRoot } from '../lib/drive-vault.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { runCheckedCommand, UNIT_TEST_TIMEOUT_MS } from '../lib/check-execution.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';
export { classifyRun } from '../lib/check-execution.mjs';

const OUT_DIR = join(ROOT, '.claude', 'state', 'quality');
const JSON_OUT = join(OUT_DIR, 'audit-latest.json');
const MD_OUT = join(OUT_DIR, 'audit-latest.md');
const CENSUS = join(OUT_DIR, 'census.json');

// 引数は CLI として起動したときだけ読む。weekly-collect は CHECKS を import するので、process.argv を読むと
// 収集側の `--only <段>` を検査の id と取り違え、import の時点で exit 2 になる（2026-11-24・--only の取り直しが全段で止まっていた）。
const argv = isCliEntry(import.meta.url) ? process.argv.slice(2) : [];
// 知らない引数を無視すると、--help や打ち間違いで全検査（数分）が始まり、記録ファイルまで書き換わる（2026-12-28）
const unknownArgs = [];
parseCliArgs(
  { ci: { type: 'boolean' }, 'report-only': { type: 'boolean' }, ops: { type: 'boolean' }, weekly: { type: 'boolean' }, json: { type: 'boolean' }, only: { type: 'string' }, except: { type: 'string' } },
  argv, { onUnknown: (a) => { unknownArgs.push(a); } },
);
if (unknownArgs.length > 0) {
  process.stderr.write(`[quality-audit] 知らない引数: ${unknownArgs.join(' ')}\n使える引数: --ci | --report-only | --ops | --weekly, --only a,b, --except a,b, --json（引数なしは全検査）\n`);
  process.exit(2);
}
const CI = argv.includes('--ci');
/**
 * --report-only: ci:false の検査**だけ**を実行し、FAIL があれば exit 1 にする。
 *
 * ci:false（report 区分）は Pre-merge check を赤くしない。レポート（audit-latest.md）は
 * --ci では書かれず gitignore 済みなので、FAIL は「人がローカルでフル監査を叩いた端末」に
 * しか存在せず、読む自動経路がゼロだった（DN-0087）。weekly-review-guard がこのモードで
 * 週次に実行し、FAIL を Issue へ集約する＝report 区分の既定の読み手を機械にする。
 * CLAUDE.md §9「赤いのに誰も見ていない検査は、無いのと同じ」への回答。
 */
const REPORT_ONLY = argv.includes('--report-only');
if (CI && REPORT_ONLY) {
  process.stderr.write('[quality-audit] --ci と --report-only は併用できません（対象が排他）\n');
  process.exit(2);
}
/**
 * --ops: ops:true（運用アラート）だけを実行し、FAIL があれば exit 1、1 件も実行できなければ exit 2。
 * --ci / --report-only とは対象が排他（ops は ci:false かつ report digest からも除外される）。
 */
const OPS = argv.includes('--ops');
if (OPS && (CI || REPORT_ONLY)) {
  process.stderr.write('[quality-audit] --ops は --ci / --report-only と併用できません（対象が排他）\n');
  process.exit(2);
}
/** --weekly: ops:true の cadence:'weekly' だけを実行する（土曜の週次レビュー・DN-0847）。他のモードとは対象が排他。 */
const WEEKLY = argv.includes('--weekly');
if (WEEKLY && (CI || REPORT_ONLY || OPS)) {
  process.stderr.write('[quality-audit] --weekly は --ci / --report-only / --ops と併用できません（対象が排他）\n');
  process.exit(2);
}
const EMIT_JSON = argv.includes('--json');
/**
 * --only a,b / --except a,b: モードが選んだ検査を id でさらに絞る。CI が unit-tests（並列分の後に約 2 分直列で走る）を
 * 別ジョブへ分けるために使う（audit ジョブ = --ci --except unit-tests、test ジョブ = --ci --only unit-tests）。
 * 手元の quality:audit:ci は絞らず全部回す。CHECKS に無い id は検査不成立（exit 2）＝ id を変えたとき黙って 0 件にしない。
 */
const idArgs = parseCliArgs({ only: { type: 'string' }, except: { type: 'string' } }, argv);
// フラグがあるのに値が無いとき（--only だけ）は空の配列にする。null（絞らない）にすると全検査が走る。
const idList = (flag, value) => (argv.some((a) => a === flag || a.startsWith(`${flag}=`)) ? String(value ?? '').split(',').map((s) => s.trim()).filter(Boolean) : null);
const ONLY = idList('--only', idArgs.only);
const EXCEPT = idList('--except', idArgs.except);

// 壊れていても落とさず fallback を返す（best-effort。壊れたら落とすなら json-io の readJson）
function readJsonOr(p, fallback) {
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return fallback; }
}

const PKG = readJsonOr(join(ROOT, 'package.json'), { scripts: {} });

// localhost:port が LISTEN しているか（dev server 検出）。500ms で諦める。
function portOpen(port) {
  return new Promise((res) => {
    const sock = net.connect({ host: '127.0.0.1', port }, () => { sock.destroy(); res(true); });
    sock.on('error', () => res(false));
    sock.setTimeout(500, () => { sock.destroy(); res(false); });
  });
}

/**
 * `unzip` が実行できるか。EPUB を展開する検査（kindle 系）が依存する。
 *
 * Windows の PATH には unzip が無い（Git Bash 内の /usr/bin/unzip は cmd.exe から見えない）ため、
 * 放置すると Windows で必ず赤くなる＝**偽赤**になり、ローカルの赤を無視する癖がつく。
 * 「検査していない」ことは skip 理由として必ず表示されるので、緑と混同しない（CLAUDE.md §9）。
 * Linux CI では unzip が在るので skip されず、検査の厳格性は落ちない。
 */
let unzipCache;
function unzipMissing() {
  if (unzipCache === undefined) {
    const r = spawnSync('unzip', ['-v'], { stdio: 'ignore', shell: process.platform === 'win32' });
    unzipCache = r.error != null || r.status !== 0;
  }
  return unzipCache ? 'unzip が PATH に無い（EPUB を展開できない。Linux CI では実行される）' : null;
}

// ---- チェック定義 ---------------------------------------------------------
// npm: package.json の script 名 / cmd: 直接コマンド配列。どちらか一方。
export const CHECKS = [
  { id: 'content-expansion', npm: 'check-content-expansion', timeout: 30_000, ci: true, note: '全教材の母数・記事/図/SNS対応表の整合。未確認・原典待ち・成果物変更を別表示し、構造PASSで制作完了とはしない' },
  { id: 'domains', npm: 'check-domains', timeout: 30_000, ci: true, note: '領域の正本（domains.json）と、スキル/エージェントの frontmatter domain・文書の割り当ての整合' },
  { id: 'capability-index', npm: 'check-doc-coupling', timeout: 30_000, ci: true, note: 'スキル・エージェントの一覧（skills-guide.md・agents-registry.md の生成区間）が frontmatter と一致。ずれたら npm run build-capability-index（2026-11-11 まで手書きの台帳で、pre-commit の staged だけが見ていた・DN-1131）' },
  { id: 'issue-map', npm: 'check-issue-map', timeout: 30_000, ci: true, note: '事業イシューマップの指標・DN・競合の参照が実在するか。結果は PR の diff だけで決まる（更新の番と、閉じたカードを指したままの葉・calendar・商品候補は週次が --due で読む）' },
  { id: 'affiliate-placements', timeout: 90_000, ci: true, note: '転職アフィリエイトの配置ルール・案件と広告リンクの配線・広告リンクの許可リストを 1 検査で回す（配線と許可リストは 2026-10-27 まで pre-commit の staged だけで、CI では誰も見ていなかった）', steps: [
    { label: 'placements', npm: 'check-affiliate-placements', timeout: 60_000, note: '転職アフィリエイトの配置ルール（台帳 config.affiliate-placements）が案件（catalog の active・Red Line でない）・広告リンクの有無・面の語彙・カテゴリ・実験と整合し、同じ面に 2 ルールが重ならないか。MDX の手書き <CareerAffiliate> のカテゴリがルールに覆われているか（2026-10-07）。広告リンクの期限は壁時計依存なので affiliate-placements-upcoming（ops）が見る（2026-10-11）' },
    { label: 'wiring', npm: 'check-affiliate-wiring', timeout: 30_000, note: '案件の台帳（affiliate.catalog）・広告リンクの台帳（config.affiliate-mats）・コードのラベルが互いに実在するか（全量）' },
    { label: 'mats', npm: 'check-affiliate-mats', timeout: 60_000, note: 'src と MDX の a8mat が許可リストにあるか・MDX への生 mat の直書き・他サイトの素材の誤貼り（全量）' },
  ] },
  { id: 'affiliate-placements-upcoming', cmd: ['node', 'scripts/checks/check-affiliate-placements.mjs', '--upcoming'], timeout: 30_000, ci: false, ops: true, note: '7 日以内に始まる・終わる配置ルールがあるか（SSG は境界を過ぎても再ビルドまで切り替わらない）と、開いているルールの広告リンクが全て期限切れか。読み手＝ops-audit.yml（日次 --ops → automation-failure Issue channel ops・境界を過ぎれば自動クローズ）' },
  { id: 'datasets', npm: 'check-datasets', timeout: 60_000, ci: true, note: '設定（config/）・記録（data/）の全ファイルが台帳 scripts/lib/datasets.mjs のちょうど 1 つのデータセットに当たり、型（zod）のあるものは型に合うか、コードが config/・data/ のパスを直書きせず台帳から引いているか（2026-10-02: パスと決まりが 6 か所に散らばり、管理画面と UTM 生成が旧パスを黙って読んでいた）' },
  { id: 'agent-config', npm: 'check-agent-config', timeout: 30_000, ci: true, note: '.claude/config/ の JSON（認証の許可リスト・CI の書き込み許可・品質ゲートの基準と許可リスト）がすべて型（scripts/lib/dataset-schemas-agent-config.mjs）に合い、型の無い JSON が無いか（DN-0524・案B。壊れるとログインや書き戻しが黙って止まる）' },
  { id: 'admin-ui', timeout: 300_000, ci: true, note: '管理画面（tools/admin-app）の UI の負債・shadcn/ui 公式との一致・tsc を 1 検査で回す（DN-0805 で 3 本を統合。手順ごとの理由は各 step の note）', steps: [
    { label: 'admin-ui-debt', npm: 'check-admin-ui-debt', timeout: 30_000, note: '管理画面のページごとの生 card クラスとインライン style をラチェット（増えたら落ちる・新規ページは 0）。shadcn 部品へ移したら --update で下げる（DN-0432）' },
    { label: 'shadcn-parity', npm: 'check-shadcn-parity', timeout: 30_000, note: '管理画面の UI 部品（components/ui）が shadcn/ui 公式（.claude/config/shadcn-reference・コミット済みの保存物）と同じクラスか。差は shadcn-parity-allow.json に理由付きで登録したものだけ。ページでの Badge/Button/TabsTrigger の大きさの上書きも止める（DN-0432）' },
    { label: 'type-check-admin', npm: 'type-check:admin', timeout: 240_000, note: '管理画面（tools/admin-app）の tsc。ルートの type-check の対象外で、呼び出し元 .mjs の JSDoc 型の崩れを止める（DN-0660）' },
  ] },
  { id: 'generated-indexes', npm: 'check-generated-indexes', timeout: 180_000, ci: true, serial: true, note: 'refresh-indexes の生成物（src/config の索引・人気記事・frequent-topics・演習データ public/quiz）がコミットと一致。MDX 追加時の回し忘れを止める（2026-10-02: 演習データだけ refresh-indexes に無く、解説 2 問が古いまま配信されていた）' },
  { id: 'memory', npm: 'check-memory', timeout: 30_000, ci: true, note: 'エージェントの記憶（.claude/memory）の frontmatter・名前重複・索引の網羅と読み込み上限（200 行 / 25KB）' },
  { id: 'business-direction', npm: 'check-business-direction', timeout: 30_000, ci: true, note: '資格別事業方針・計測とレビュー履歴の整合' },
  // ── ci:true 厳格ゲート ──
  { id: 'type-check', npm: 'type-check', timeout: 240_000, ci: true },
  // 管理画面（tools/admin-app）は別 tsconfig で、ルートの type-check が見ない。content-items.ts の 2 件が誰にも検査されないまま落ちていた（DN-0660）。結果は PR の diff だけで決まる
  // GitHub の runner では 3,000 件超のテストが 171〜182 秒掛かる（2026-10-11 の PR 3 本で実測。182 秒で timeout に当たり
  // 0 fail なのに CI が赤になった）。2026-12-26 は 240〜300 秒まで増え、300 秒の上限に当たった。上限は実測の約 1.6 倍（480 秒）に置く。手元のスリープ由来の水増しは inconclusive が分ける
  // Node の test runner 自体が並列実行する。lint/MDX 検証との競合で葉の timeout を消費しない。
  { id: 'unit-tests', npm: 'test', timeout: UNIT_TEST_TIMEOUT_MS, ci: true, serial: true },
  // `npm test` は tests/*.test.mjs しか見ない。scripts/ads/__tests__/ の 3 本（38 テスト）は
  // 別 script になっていて、2026-08-17 まで**どの CI にも登録されておらず誰も走らせていなかった**。
  { id: 'ads-tests', npm: 'test:ads', timeout: 120_000, ci: true, note: 'A8/もしものサイト帰属ガードと CSV 正規化の単体テスト' },
  // 2026-08-17: check-gate-parity で「どこからも呼ばれていない」と判明したため配線（実行して緑を確認）。
  { id: 'local-resources', npm: 'test:resources', timeout: 60_000, ci: true, note: 'ローカル掃除のリンク・使用中・欠測保護とストリーミング復元の破損拒否を検査' },
  { id: 'auth-freshness', npm: 'check-auth-freshness', timeout: 30_000, ci: false, ops: true, cadence: 'collect', note: '土曜 auth 段の検算と週次レビューが認証の欠測・失敗印・鮮度を読む。' },
  { id: 'playwright-auth-wiring', npm: 'check-playwright-auth-wiring:strict', timeout: 60_000, ci: true, note: 'Playwright永続プロファイルのMac絶対パス・repo相対path・resolver漏れ・secret露出を0で固定' },
  { id: 'gate-parity', npm: 'check-gate-parity:ci', timeout: 60_000, ci: true, note: 'pre-commit / quality-audit / workflow のどこからも呼ばれていない検査を検出（オーファン化の防止）' },
  { id: 'eslint', npm: 'lint', timeout: 180_000, ci: true },
  { id: 'validate-mdx', npm: 'validate-mdx', timeout: 180_000, ci: true },
  { id: 'pe-first-stage-historical', npm: 'check-pe-first-stage-historical', timeout: 60_000, ci: true, note: 'H23-H30の基礎・適性・建設（24ページ）と上下水道 H23-R07 の16回分（16ページ）＝40ページ・1,190問について原典監査JSON・問題構造・汎用解説・OCR/KaTeX破損をラチェット' },
  { id: 'published-vs-redirects', npm: 'check-published-vs-redirects', timeout: 60_000, ci: true, note: '統合済み記事の再公開（published:true なのに 301 の転送元）を検出' },
  { id: 'content-quality-ratchet', npm: 'check-content-quality:ci', timeout: 240_000, ci: true, note: 'latest-report.md を上書き' },
  { id: 'frontmatter', cmd: ['node', 'scripts/checks/lint-frontmatter.mjs', '--all'], timeout: 180_000, ci: true },
  { id: 'svg-audit', npm: 'audit-svg:ci', timeout: 180_000, ci: true, note: 'svg-audit.json を上書き' },
  { id: 'image-assets', npm: 'check-image-assets:ci', timeout: 120_000, ci: true },
  { id: 'callout-types', npm: 'check-callout-types', timeout: 60_000, ci: true, note: '<Callout type="..."> の未知 type 検出（ランタイムが黙って note へフォールバックして typo を隠す回帰を防止）。2026-08-30 に既存 type="important" 11 件を意味に合う正式 type へ移行し、CI ゲートへ昇格' },
  { id: 'lint-ja', npm: 'lint:ja', timeout: 120_000, ci: true, note: '日本語校正（textlint + prh）。staged（CI では比較元 REGISTRY_BASE との差分・DN-1124）の content/site/**/*.mdx だけの表記ゆれ（送り仮名違い・全角英数）ラチェット（DN-0239）。全件は lint:ja:all で report' },
  { id: 'orphan-figures', npm: 'check-orphan-figures', timeout: 90_000, ci: true },
  { id: 'backlog-schema', npm: 'check-backlog-schema', timeout: 30_000, ci: true, note: 'backlog タグ行の語彙・[検証:]の実在・パーサ契約（admin と sweep が同じカードを見ているか）' },
  // SNS（X・Instagram・YouTube）と動画パック・コンテンツ台帳の検査は、SNS の保留に合わせて 2026-10-25 に CI から外した
  //（video-content・content-registry・registry-due・instagram-reels・video-publication・x-length・x-utm・
  // x-campaign-plan・x-card-render・x-posted-live・sns-landing-cta。youtube-cover-handoff は 2026-11-13 に欠けを 0 にして ci へ戻した・DN-1038）。スクリプトは手元の道具として残す。
  // SNS を再開するときに必要なものを作り直す（運営者の判断）。
  // 2026-10-31: 予約済み動画の商品・無料記事への導線漏れを実際に起こしたため、この1ゲートだけ復帰。
  // 2026-11-06: YouTube の再開と全面画像の標準化に合わせて復帰
  // 2026-11-12: X の再開（運営者の決定・DN-1159）に合わせて、X の月次計画とコンテンツ台帳の 2 本を復帰
  { id: 'x-campaign-plan', npm: 'check-x-campaign-plan', timeout: 30_000, ci: true, note: 'X月間計画の日付・導線・URL・販売投稿間隔を検査' },
  { id: 'content-registry', npm: 'check-content-registry', timeout: 60_000, ci: true, note: 'コンテンツ台帳（content/registry）の検査。比較元は ci.yml の Fetch registry comparison base が REGISTRY_BASE に用意する（取れなければ比べない）' },
  { id: 'youtube-shorts', npm: 'check-youtube-shorts', timeout: 60_000, ci: true, note: 'ショートの本数・タイトル・UTM・公開枠、停止以外の表紙が全面生成の標準か、採用画像の描画と画面確認が今の動画に結ばれているか' },
  { id: 'youtube-funnels', npm: 'check-youtube-funnels', timeout: 60_000, ci: true, note: '公開・予約・private 通常動画の有料note商品・UTM・関連サイト経路と公開台帳の一致を全件確認する' },
  { id: 'youtube-cover-handoff', npm: 'check-youtube-cover-handoff', timeout: 30_000, ci: true, note: '採用した YouTube の表紙が Drive の台帳にあり、読み戻しの検証（Drive のファイル ID と verifiedAt）が済み、採用後に表紙の設計が変わっていないか（DN-1038・2026-11-13 に欠け 89 件を 0 にして戻した）。台帳だけを見る（外部通信なし）' },
  { id: 'youtube-covers', npm: 'check-youtube-covers', timeout: 60_000, ci: true, note: 'YouTube の表紙を先生のキャラクターの POP に揃える。表紙の設計（cover-design.json）が先生の指定を欠く・投稿へ進んだ通常動画の表紙が設計の採用画像と違う、を止める（外部通信なし・2026-11-11 に図解の表紙が 1 本公開されていた）' },
  { id: 'youtube-covers-live', cmd: ['node', 'scripts/checks/check-youtube-covers.mjs', '--live'], timeout: 600_000, ci: false, ops: true, cadence: 'weekly', note: '公開中の動画の表紙を YouTube から取り、台帳の表紙（手元か Drive）と画素で比べる。表紙の設定の失敗・差し替えの漏れを見つける（外部通信・Drive が要るので週次の ops）。読み手＝週次レビュー（土曜に npm run quality:audit:weekly を review-checks が回し、レビューの「点検と Issue」で全件に行き先を書く・DN-0847）。直すのは registry replace-youtube-cover' },
  { id: 'youtube-plan', npm: 'check-youtube-plan', timeout: 60_000, ci: true, note: '通常動画の企画の一覧と公開台帳を照合する。計画にない動画・週の上限超え（公開・予約した本数）を止める（壁時計に依らない）' },
  { id: 'video-content', npm: 'check-video-content', timeout: 120_000, ci: true, note: '動画パックの原稿・storyboard・CTA・出典・置いてよいファイル（M11）。YouTube の再開に合わせて 2026-11-10 に CI へ戻した（結果はリポジトリの中身だけで決まる）' },
  { id: 'kindle-plans-due', npm: 'check-kindle-plans', timeout: 60_000, ci: false, ops: true, cadence: 'weekly', note: 'Kindle の公開の予定（台帳の plans）のうち、予定日を過ぎて済んでいないもの（公開漏れ）。壁時計に依存するので週次の ops。読み手は土曜の週次レビュー（点検と Issue）と週次計画（todo-planner の定常運用で --week を読む）。行ったなら product plan-done、出せていないなら npm run kindle-schedule -- --commit で組み直す。出力の[枠][見通し]で残りと期限後の冊数を読む' },
  { id: 'youtube-plan-due', cmd: ['node', 'scripts/checks/check-youtube-plan.mjs', '--due'], timeout: 60_000, ci: false, ops: true, cadence: 'weekly', note: '期限のある通常動画の企画（模試・直前・出題予想など）のうち、台本待ち・内容QAで止まったまま期限まで 21 日を切ったもの。壁時計に依存するので週次の ops。読み手は土曜の週次レビュー（DN-1069）' },
  { id: 'registry-due', npm: 'check-registry-due', timeout: 60_000, ci: false, ops: true, note: '予約（scheduled）のまま公開の予定を猶予より過ぎた公開を出す。照合（youtube-single-publish の reconcile）は毎朝の schedule で回るので、赤は照合の停止か API の失敗。読み手は ops-audit の automation-failure Issue（DN-1070・2026-11-10 に ops で復帰）' },
  { id: 'admin-pages', npm: 'check-admin-pages', timeout: 30_000, ci: true, note: '管理画面の全ルートと台帳を照合する。台帳に無い画面・同じ問いの画面・上限超えを止める' },
  { id: 'competitor-positions', npm: 'check-competitor-positions', timeout: 30_000, ci: true, note: '資格ごとの競合の立ち位置を市場の検索と取得物で照合する。目立つ相手の見落とし・空きの主張の崩れ・文章への観測値の写し・年間の枠の参照切れを止める' },
  { id: 'channel-plan', npm: 'check-channel-plan', timeout: 60_000, ci: true, note: 'X・Instagram の年間の枠と計画・公開台帳を照合する。計画にない投稿・枠の超過・販売の超過・週の上限超えを止める' },
  { id: 'instagram-profile-funnel', npm: 'check-instagram-profile-funnel', timeout: 30_000, ci: true, note: 'Instagram bio の着地・UTMと固定投稿3本の原稿・画像SHA・Drive保存を検査する' },

  { id: 'codex-compat', npm: 'check-codex-compat', timeout: 60_000, ci: false, ops: true, cadence: 'weekly', note: 'DN-0805（2026-10-21）で ci から ops へ下げた（読み手＝週次レビュー（土曜に npm run quality:audit:weekly を review-checks が回し、レビューの「点検と Issue」で全件に行き先を書く・DN-0847））。止めた不具合が無く、merge を止める必要は薄い。pre-commit では従来どおり見る。AGENTS.md / .agents/skills が CLAUDE.md / .claude/skills（正典）から生成された状態と一致するか（第2SSOTドリフトの再発防止・DN-0098）' },
  { id: 'external-write-orphans', npm: 'check-external-write-orphans', timeout: 300_000, ci: false, note: '「外部へは成功・台帳の書き戻しは失敗」の検出（2026-06-17 の YouTube 事故＝6本アップ済みなのに台帳 pending が実例）。gh 経由で run ログを読むためネットワークが要る＝ci:false。run ログの取得失敗が 1 本でもあれば exit 2（検査不成立・DN-0225）。読み手＝weekly-review-guard の report digest（--report-only・FAIL は automation-failure Issue）。2026-09-30 に週次レビューの直接実行から外した（DN-0394）' },
  { id: 'ogp-line-count', npm: 'check-ogp-line-count', timeout: 180_000, ci: false, note: 'OGP タイトルの折返し行数を実測する surfacer（判定はしない）。読み手＝DN-0057 の着手時。check-ogp-title-fit はフォントサイズしか見ていないので、行数はここでしか分からない' },
  { id: 'relative-links', npm: 'check-relative-links', timeout: 60_000, ci: true, note: 'Markdown の相対リンク `](../x)` の実在。check-doc-refs はリンクテキストしか見ないので、置き場を変えると href だけが黙って壊る' },
  { id: 'workflow-static', timeout: 90_000, ci: true, note: '.github/workflows の静的検査（clone の深さ・ハードニング・定期実行の checkout ref）を 1 検査で回す（DN-0805 で 3 本を統合）', steps: [
    { label: 'workflow-clone-depth', npm: 'check-workflow-clone-depth', timeout: 30_000, note: 'workflow の full clone 禁止。remote 11 GB でランナーの空きを超え、fetch-depth: 0 は No space left on device でランナーごと落ちる（2026-08-21 実発生）' },
    { label: 'workflow-hygiene', npm: 'check-workflow-hygiene', timeout: 30_000, note: 'workflow の静的ハードニング（actionlint・permissions・timeout-minutes・3rd party action の SHA固定）。DN-0109 Phase 2' },
    { label: 'workflow-publish-ref', npm: 'check-workflow-publish-ref', timeout: 30_000, note: 'schedule workflow の checkout ref。ref を書かないと main を checkout し、npm ci が main のフックを入れたまま develop へ commit して drift guard に弾かれる（2026-08 に 3 回発生）' },
  ] },
  { id: 'information-architecture', npm: 'check-information-architecture', timeout: 60_000, ci: true, note: '4 領域モデル（docs/content/.claude/実装）への逆戻り検知。廃止した置き場への新規ファイル・docs への制作物混入・content への台帳混入・二重 SSOT' },
  { id: 'content-layout', npm: 'check-content-layout', timeout: 60_000, ci: true, note: 'content/ の移行インベントリ（件数・容量・二重 SSOT）を read-only で観測' },
  { id: 'project-task-refs', npm: 'check-project-task-refs', timeout: 30_000, ci: true, note: 'docs/ の廃止参照（task-queue.json）と backlog ID 参照切れ。error は判断の余地がなく直し方も自明なのでゲート' },
  { id: 'todo-claims-stale', npm: 'check-todo-claims', timeout: 30_000, ci: false, ops: true, cadence: 'weekly', note: 'todo-claims.json に 7 日を過ぎた claim が残っていないか（持ち主のいない claim は並行セッションの着手を塞ぐ・DN-1128）。壁時計に依存するので週次の ops。読み手＝土曜の週次レビュー（quality:audit:weekly）。直すのは todo-release.mjs（作業中なら残す）' },
  { id: 'weekly-execution', npm: 'check-weekly-execution', timeout: 30_000, ci: false, ops: true, note: '週間計画の対象週・期日と収益予定の記載漏れ・期日超過・未判定の効果を日次で照合。週次計画と運営者が対応する' },
  { id: 'backlog-health', npm: 'check-backlog-health', timeout: 60_000, ci: false, note: '台帳の候補 surfacer（沈んだ不具合・定期の混入・重複候補・マージの状態が古いまま〔gh と git ls-remote を引く〕）。読み手＝/weekly-review のバックログ関門（判断の材料）と /backlog-sweep --audit' },
  { id: 'mdx-dates', npm: 'check-mdx-dates', timeout: 60_000, ci: true, note: '記事日付が frontmatter に揃っているか（欠けるとビルドが git 履歴へフォールバックし、公開 SEO 信号がリポジトリ操作で動く状態に逆戻りする）' },
  { id: 'note-cover-tokens', npm: 'check-note-cover-tokens', timeout: 30_000, ci: true, note: 'note カバーの資格トークンが実ディレクトリを網羅しているか。未登録 dir は生成器が無言で総監へ落とし、色だけでなく資格ラベルまで総監のまま出荷される（2026-08-18 に技術士一次で1か月超の誤出荷が判明）' },
  { id: 'table-references', npm: 'check-table-references', timeout: 90_000, ci: true, note: '本文が指す表N.Mのキャプションが実在するか（転記由来の宙に浮いた参照）' },
  { id: 'keiken-answer-split', npm: 'check-keiken-answer-split', timeout: 120_000, ci: true, note: '1級/2級で異なる経験記述の解答欄の割り振りが混ざっていないか（2級式を1級教材に使うと(2)に3要素が乗り約200字に収まらない）' },
  { id: 'standard-articles', npm: 'check-standard-articles', timeout: 180_000, ci: true, note: '公的基準の構造化章記事を19軸で検査（本文取りこぼし・全ページ割当・SHA-256・表復元と原本照合の組み直し・catalog 72文書の被覆と除外理由・章ごとの OGP 被覆・節ページの切り出し・文の途中の改行/表のはぐれ断片/壊れた表）' },
  { id: 'standards-page-images', npm: 'check-standards-page-images', timeout: 120_000, ci: true, note: '公的基準のページ画像の provenance 整合（catalog↔manifest の原本 sha256・ページ被覆・part 範囲）。実体が無い端末では manifest のみ検査し、その旨を明示する' },
  { id: 'standards-library', npm: 'check-standards-library', timeout: 120_000, ci: true, note: '全文ライブラリの全ページの文字化け 0（フォントの文字対応が壊れたページは制御文字や無関係な記号になり、U+FFFD の検査をすり抜ける・DN-0767）と、catalog の分冊の sha256・bytes が実体と一致' },
  { id: 'standards-amendments', npm: 'check-standards-amendments', timeout: 120_000, ci: true, note: '地方の訂正・追加表（中国地方整備局版）の組み直し: 【…関係】の全ページが承認済み・版面と文字が多重集合で一致・組み直した行が漏れなく中国版の章記事に差し込まれている' },
  {
    id: 'standards-data', npm: 'check-standards-data', timeout: 120_000, ci: true,
    skip: () => process.env.CI || existsSync(join(ROOT, 'public', 'standards-data', 'catalog.json')) ? null : '生成物 public/standards-data が無い（npm run build-standards-data 後に実行）',
    note: '公開用 standards-data（Markdown / JSON-LD / 索引）の形式・条数・出典分離・noindex/CORS ヘッダー。CIのaudit前に生成し必ず検査する。ローカルは生成物がある環境で横断監査に再掲する（gate-parity のオーファン解消・DN-0205）',
  },
  { id: 'content-series', npm: 'check-content-series', timeout: 120_000, ci: true, note: 'サイト記事のシリーズ企画の台帳（content-series.json）を検査（根拠の参考文献 id・既存と補強の記事の実在・関連記事・対象外の理由・入口）。状態は記事の実体から出し、件数だけ表示する。Drive がある端末は候補表の取り寄せで 30 秒を超える回がある（2026-11-01 実測 0.3〜34 秒）ので上限は 120 秒' },
  { id: 'egov-links', npm: 'egov-laws', timeout: 60_000, ci: true, note: '記事の e-Gov 法令検索へのリンク（法令 ID・条）と参考文献の台帳の法令の e-Gov の法令 ID を、e-Gov の写し（台帳 config.egov-laws）と照合（通信しない）。e-Gov の画面は無い ID でも 200 を返すのでリンク切れの検査では見つからない（2026-10-13 に 13 法令 26 か所）' },
  { id: 'egov-drift', cmd: ['node', 'scripts/content/egov-laws.mjs', '--drift'], timeout: 900_000, ci: false, ops: true, cadence: 'weekly', note: '写しより後に改正が施行された法令と、それにリンクする記事（e-Gov 法令 API と通信する・壁時計依存なので ops）。読み手＝週次レビュー（土曜に npm run quality:audit:weekly を review-checks が回し、レビューの「点検と Issue」で全件に行き先を書く・DN-0847）。記事を改正に合わせて確かめたら npm run egov-laws -- --sync で写しを進める' },
  { id: 'reference-book-pages', npm: 'check-reference-book-pages', args: ['--metadata-only'], timeout: 120_000, ci: true, note: '参考文献 ID 単位の書籍 bundle を検査（1冊1ディレクトリ・原本 sha256・分冊順・通しページ被覆・Drive 台帳結線）。CI は manifest のみ検査する。Drive の bytes/sha256 は通常の check-reference-book-pages で別途照合する' },
  { id: 'figure-embed-dims', npm: 'check-figure-embed-dims', timeout: 90_000, ci: true, note: 'ArticleImage の width/height と SVG の実 viewBox の突合。従来は r2-audit（週次 cron）と pre-commit(staged) だけで、push 経路に backstop が無かった' },
  { id: 'bold-rendering', npm: 'check-bold-rendering', timeout: 120_000, ci: true, note: '閉じ/開き ** が flanking を満たさず太字にならずアスタリスクが本文に出る事故。remark で実パースして text ノードに ** が残るかで判定する（規則の再実装ではない）。2026-09-23 から note 記事（content/note の article*.md）も対象' },
  { id: 'note-duplicate-images', npm: 'check-note-duplicate-images', timeout: 60_000, ci: true, note: 'note 記事の本文で同じ画像を 2 回使うと 2 枚目が CDN 確定に至らず全文更新が中断し、その記事を再公開できなくなる（2026-09-23 実測・著者バナー重複 29 本）。pre-commit の note-lint 規則 10 と同じ判定を全件に当てる' },
  { id: 'note-inline-code', npm: 'check-note-inline-code', timeout: 60_000, ci: true, note: 'note 記事の本文にインラインのバッククォートがあると、note は描画せず記号のまま出す（2026-09-23 に公開 906 本中 248 本で確認・DN-0277）。pre-commit の note-lint 規則 11 と同じ判定を全件に当てる' },
  { id: 'note-overclaim', npm: 'check-note-overclaim', timeout: 60_000, ci: true, note: 'note 記事の本文の根拠の無い言い切り（採点を断定する語「減点必至」「採点上重要」・決まりのように書く語「鉄則」「必ず合格」・読者を見下す語）を、記事ごとの基準線 .claude/config/note-overclaim-baseline.json のラチェットで止める（増えたら FAIL・基準線に無い記事は 0 件）。2026-11-27 に無料記事が筆者の目安を採点基準のように書いて読者を不安にさせた。語の一覧は scripts/lib/note-overclaim.mjs。0 記事なら exit 1（検査不成立）' },
  { id: 'note-content-type', npm: 'check-note-content-type', timeout: 60_000, ci: true, note: 'note記事の役割を product/index/learning/career/editorial の5分類で固定。未分類・未知語彙・総合案内/career UTMとの不整合を止める' },
  { id: 'table-rendering', npm: 'check-table-rendering', timeout: 120_000, ci: true, note: 'GFM テーブルが table にならず生のパイプ区切りテキストで表示される事故（2026-08-28: 改行の \\r\\r\\n 破損で過去問18本／ヘッダとデリミタのセル数不一致で r02-primary）。原因ごとにルールを足さず、remark 実パースで「デリミタ行が text ノードに残る」症状そのものを見るので未知の原因も同じ網で拾う' },
  // serial: unit-tests（tests/standards-ogp-guards.test.mjs）が検査中だけ content/site 配下に __test-orphan__/ogp.png を
  // 置くので、並列に回すとその瞬間を孤児として拾う（2026-10-11 PR #1005 で実測）。並列分（unit-tests を含む）の後に回す。
  { id: 'orphan-ogp', npm: 'check-orphan-ogp', timeout: 90_000, ci: true, serial: true },
  // 2026-08-18: 実質オーファンだった（package.json にはあるがどの経路にも配線なし）。EPUB の書式インバリアントは epubcheck が見ない領域で、ビルダー 2 本に CSS/構造がコピー実装されている。
  { id: 'kindle-format', npm: 'check-kindle-format', timeout: 300_000, ci: true, skip: unzipMissing, note: '配布 EPUB の書式インバリアント（本文可読性・章の改ページ・解答のネタバレ改ページ）。ローカルは EDR のファイル走査律速で数分かかるが CI では速い。0 冊なら exit 2（検査不成立）' },
  { id: 'kindle-epub-leak', npm: 'check-kindle-epub-leak', timeout: 180_000, ci: true, skip: unzipMissing, note: '配布 EPUB に章タイトル article.mdx / YAML frontmatter が印字される事故（2026-08-12・e-02 は審査中だった）。真因はソース MDX の BOM で frontmatter の ^--- が外れること。EPUB 実展開＋ソース BOM の二段で検査する' },
  { id: 'kdp-category-coverage', npm: 'check-kdp-category-coverage', timeout: 30_000, ci: true, note: '新刊(buildSpec持ち)の id 接頭辞が categoryAssign に明示登録されているか（2026-08-28・g-01実測: 未登録は警告なく既定「技術士」へ入稿される）' },
  { id: 'kindle-prices', npm: 'check-kindle-prices', timeout: 30_000, ci: true, note: 'spec.price と catalog.priceJpy の一致・royalty 0.7 の本が 70% 帯（¥250〜¥1,650）内か（2026-09-23: 価格改定で片側だけ直すと --set-price が旧値へ戻す／台帳が実売と食い違う）' },
  { id: 'figure-crop-integrity', npm: 'check-figure-crop:ci', timeout: 180_000, ci: true, note: '図クロップの写り込み（STRAY_SLIVER）を baseline 比の新規のみ gate。figure-crop-report.json を上書き' },
  { id: 'unreachable-cli', npm: 'check-unreachable-cli', timeout: 60_000, ci: true, note: 'scripts/ の直下の CLI で、package.json・workflow・スキル・docs・ほかのスクリプトのどこからも呼ばれないものが baseline から増えていないか（DN-1017・knip は scripts/** を全部 entry にするので拾えない）' },
  { id: 'image-rules', npm: 'check-image-rules', timeout: 120_000, ci: true, note: 'AI 画像の共通設定・制作指示の整合と、教材案内のヘルメット印字（Tesseract 英語）' },
  { id: 'image-origin', npm: 'check-image-origin', timeout: 180_000, ci: true, note: '公開記事のラスター画像すべてに出所（provenance の kind）があり、写真（AI 生成画像のみ）は 4:3・仕様の指示から生成・実物どおりの判定まで済んでいるか（2026-10-07・DN-0574/0578: 出所なし 56 枚・CC 実写の AI 描き直しで実在しない器械）' },
  { id: 'guide-length', npm: 'check-guide-length', timeout: 90_000, ci: true },
  { id: 'page-quality-profiles', npm: 'page-quality-inventory', timeout: 120_000, ci: true, note: '全ページが採点プロファイル（台帳 config.page-quality-profiles）のちょうど 1 つの種類に当たり、プロファイルの評価役（.claude/agents）と機械の検査 id が実在するか。評価役の無い資格は失敗にせず一覧で出す（DN-0936・埋めるのは DN-0937）' },
  { id: 'lcp-image-hints', npm: 'check-lcp-image-hints', timeout: 60_000, ci: true, note: '本文フォールド内1枚目の図版は eager+fetchpriority=high（lazy だと低速回線で LCP が数秒伸びる・EXP-005）' },
  { id: 'main-workflow-paths', npm: 'check-main-workflow-paths', timeout: 60_000, ci: true, note: 'main の workflow の定義が develop を checkout して呼ぶパス・npm script が、いまのツリーにあるか（DN-1250）。develop でスクリプトを移動・改名・削除すると deploy まで定期ジョブが落ちる。origin/main が読めなければ検査不成立（CI は audit の前に fetch する）' },
  { id: 'scheduled-exec-branch', npm: 'check-scheduled-exec-branch', timeout: 60_000, ci: false, note: '定期ジョブの実行ブランチ対応表（棚卸し）。WARN 判定は現ブランチ依存のため CI では意味が薄く report-only。読み手＝weekly-review-guard の report digest（--report-only を週次実行し FAIL は automation-failure Issue へ集約）' },
  { id: 'home-exam-coverage', npm: 'check-home-exam-coverage', timeout: 60_000, ci: true },
  { id: 'character-avatars', npm: 'check-character-avatars', timeout: 60_000, ci: true, note: 'note CTA のキャラアバター: manifest siteCta ⇔ 配信 webp ⇔ ctaPose union の三者整合（union だけ広げると本番 404）' },
  { id: 'category-curriculum', npm: 'check-category-curriculum', timeout: 60_000, ci: true },
  { id: 'pe-construction-subject-links', cmd: ['node', 'scripts/checks/check-pe-construction-subject-links.mjs'], timeout: 60_000, ci: true, note: '建設部門の過去問84本↔keyword35本の科目単位双方向導線と、設問単位mapの細粒度限定ポリシーを検証' },
  { id: 'career-separation', npm: 'check-career-separation', timeout: 60_000, ci: true },
  { id: 'ssot-consumers', npm: 'check-ssot-consumers', timeout: 60_000, ci: true },
  // 壁時計依存（転記日からの経過日数）なので ops 区分（ヘッダ「設計」）。2026-09-18 に ci から移した。
  { id: 'note-delivery-due', npm: 'check-note-delivery-due', timeout: 30_000, ci: false, ops: true, note: '購入者が商品（PDF 添付）を受け取れない状態の放置（2026-08-11 の事故＝約束した添付が無いまま 4 日販売）。committed state の鮮度（実査 STALE_DAYS 超）・未解消・取得失敗を見る。実査本体は check-note-attachments:live（ローカル・要ログイン）。読み手＝ops-audit.yml（日次 --ops → automation-failure Issue channel ops・復旧で自動クローズ）。2026-09-19 まで週次スキル内で LLM が叩くだけだった' },
  // ココナラ分析 snapshot と kpi.json の整合（オフライン）。取得本体 coconala-analytics.mjs は要ログインでローカル専用なので、
  // ここは「取得が回っていない／新商品が snapshot に無い」を週次で拾う（2026-09-19 まで週次スキル内で LLM が叩くだけだった）。
  { id: 'coconala-analytics', npm: 'check-coconala-analytics', timeout: 60_000, ci: false, ops: true, cadence: 'collect', note: 'ココナラ分析の鮮度・listed全件取得・kpi.json整合を検査。取得は土曜の Mac の収集（weekly-collect の coconala 段・2026-10-24〜。CI からは 403）。読み手＝土曜の収集 weekly-collect の段の検算（verify。落ちたら段が failed になり Issue channel weekly-collect と週次レビューが読む・DN-0847）。鮮度は台帳 coconala.analytics の failDays。' },
  // ココナラの公開ページ（ログイン不要の構造化データ）とカタログ／listings の突合。外部の状態に依存するので ops 区分。
  { id: 'coconala-live', npm: 'check-coconala-live', timeout: 240_000, ci: false, ops: true, cadence: 'weekly', note: 'ココナラ公開ページの価格・タイトル・キャッチ・本文・出品者・販売状態がカタログ／listings と、出品者プロフィールの職業・アピール・自己紹介文が coconala-account.json と一致するか（2026-09-23 新設・プロフィールは 2026-09-27 追加）。読み手＝週次レビュー（土曜に npm run quality:audit:weekly を review-checks が回し、レビューの「点検と Issue」で全件に行き先を書く・DN-0847）。exit 2 は取得失敗が過半＝検査不成立' },
  { id: 'sales-freshness', npm: 'check-sales-freshness', timeout: 30_000, ci: false, ops: true, cadence: 'collect', note: '売上転記（note-sales-fetch）の停止と、売上管理の確定額（sales.json の months）と明細合計の金額不一致を検知する（updatedAt が 21 日超または月次不一致で赤・閑散期でも偽赤にならない）。2026-07 は 18% しか転記されず 34 日誰も気づかなかった。取得は土曜の Mac の収集（weekly-collect の note-sales 段）。読み手＝土曜の収集 weekly-collect の段の検算（verify。落ちたら段が failed になり Issue channel weekly-collect と週次レビューが読む・DN-0847）' },
  { id: 'kdp-report-freshness', npm: 'check-kdp-report-freshness', timeout: 30_000, ci: false, ops: true, cadence: 'collect', note: 'KDP 月次ロイヤリティの取得停止を検知する。毎月23日以降は前月確定値（翌月16日以降の取得・週次の取得が 16〜22 日に入る）、28日以降は当月推計値、共有口座のうちその月末時点で LIVE だった doboku-note の本（kdpLiveBookIdsAsOf）の catalog 紐付けを要求する（月末後に出た本を前月の期待冊数に数えない）。取得は土曜の Mac の収集（weekly-collect の kdp 段）。読み手＝土曜の収集 weekly-collect の段の検算（verify。落ちたら段が failed になり Issue channel weekly-collect と週次レビューが読む・DN-0847）' },
  { id: 'moshimo-report-due', cmd: ['node', 'scripts/affiliate/moshimo-report.mjs', '--check'], timeout: 30_000, ci: false, ops: true, cadence: 'collect', note: '前月・当月のサイト帰属・期間・実検査件数・10日以内の取得を検算。土曜の収集の verify と週次レビューが失敗を読む。' },
  { id: 'a8-report-due', cmd: ['node', 'scripts/checks/check-a8-report-due.mjs', '--fail-on-due'], timeout: 30_000, ci: false, ops: true, cadence: 'collect', note: 'A8 成果レポートの取り込み（土曜の Mac の収集 weekly-collect の a8 段・手動は /a8-report）が台帳 a8.ui-last-run の warnDays を超えて止まっていないか、取得の後に台帳が進んでいない（書き戻しが落ちた）か。読み手＝土曜の収集 weekly-collect の段の検算（verify。落ちたら段が failed になり Issue channel weekly-collect と週次レビューが読む・DN-0847）。2026-09-30 に週次レビューの点検から移した（DN-0394）' },
  { id: 'gsc-ui-due', cmd: ['node', 'scripts/checks/check-gsc-ui-due.mjs', '--fail-on-due'], timeout: 30_000, ci: false, ops: true, cadence: 'collect', note: 'GSC UI の理由別 CSV 取得（土曜の Mac の収集 weekly-collect の gsc 段・月次）が台帳 gsc.ui-last-run の failDays を超えて止まっていないか（期日は warnDays・期日の後の最初の土曜に取る）。読み手＝土曜の収集 weekly-collect の段の検算（verify。落ちたら段が failed になり Issue channel weekly-collect と週次レビューが読む・DN-0847）。2026-09-30 に週次レビューの点検から移した（DN-0394）' },
  { id: 'gsc-ui-run', cmd: ['node', 'scripts/checks/check-gsc-ui-run.mjs'], timeout: 60_000, ci: false, ops: true, cadence: 'collect', note: 'GSC 画面取得の最新 run（raw CSV・manifest・normalized）の欠損・行数・sha256・1,000 件上限・rejects・前回差分・schema（旧 gsc-csv-auditor・DN-1242）。raw は取得した Mac にしか無いので、読み手＝土曜の収集の gsc 段の検算（落ちれば段が failed になる＝週次レビューの収集の合否）。run が無い端末は skip（SSOT の整合は check-google-ui-ssot）', skip: () => (listRunIds(join(ROOT, datasetDir('gsc.ui-raw'))).length ? null : 'GSC の raw run が無い（gitignore・取得した Mac にだけある）') },
  { id: 'a8-ui-run', cmd: ['node', 'scripts/checks/check-a8-ui-run.mjs'], timeout: 60_000, ci: false, ops: true, cadence: 'collect', note: 'A8 の収集済み CSV・正規化結果の品質とサイト帰属（mediaId・siteSummary の自サイト行・crossCheck・重複キー・sha256・期待 4 レポート・前回差分）。旧 a8-csv-auditor・DN-1242。読み手＝土曜の収集の a8 段の検算（落ちれば段が failed になる＝取り込み不可の判定）。台帳層（report-log）はどの端末でも読める' },
  { id: 'competitor-scan-due', cmd: ['node', 'scripts/checks/check-competitor-scan-due.mjs', '--fail-on-due'], timeout: 30_000, ci: false, ops: true, cadence: 'weekly', note: '競合・市場の再スキャンが 90 日を超えていないか（note/coconala は土曜の収集の competitors 段の停止の backstop、youtube は四半期初日の youtube-competitors.yml の停止の backstop、x・market は手動、ig は SNS 保留中。youtube の上限は台帳 youtube.competitors の warnDays 100 日）。読み手＝週次レビュー（土曜に npm run quality:audit:weekly を review-checks が回し、レビューの「点検と Issue」で全件に行き先を書く・DN-0847）。2026-09-30 に週次レビューの点検から移した（DN-0394）' },
  { id: 'gsc-indexing-due', cmd: ['node', 'scripts/checks/check-gsc-indexing-due.mjs', '--fail-on-due'], timeout: 30_000, ci: false, ops: true, cadence: 'collect', note: '表示実績のある未登録 URL が残るのに、台帳 gsc.indexing-history の warnDays の間に登録リクエストが無い＝土曜の Mac の収集（weekly-collect の gsc 段・週 10 件）が止まっている。読み手＝土曜の収集 weekly-collect の段の検算（verify。落ちたら段が failed になり Issue channel weekly-collect と週次レビューが読む・DN-0847）。2026-09-30 に週次レビューの点検から移した（DN-0394）' },
  { id: 'gsc-sitemaps-due', cmd: ['node', 'scripts/checks/check-gsc-sitemaps.mjs', '--fail-on-due'], timeout: 30_000, ci: false, ops: true, note: 'sitemap の送信・Google の読み込み（fetch-metrics.yml が書く sitemaps-latest.json）の異常と記録の古さ。読み手＝ops-audit.yml（日次 --ops → automation-failure Issue channel ops・復旧で自動クローズ）。2026-09-30 に週次レビューの点検から移した（DN-0394）' },
  { id: 'monthly-review-due', cmd: ['node', 'scripts/checks/check-monthly-review-due.mjs'], timeout: 30_000, ci: false, ops: true, cadence: 'weekly', note: '毎月の期日以降に前月の月次レビュー記録が無いと exit 1（SessionStart でも出る）。読み手＝週次レビュー（土曜に npm run quality:audit:weekly を review-checks が回し、レビューの「点検と Issue」で全件に行き先を書く・DN-0847）。2026-09-30 に週次レビューの点検から移した（DN-0394）' },
  { id: 'ga4-dimensions', npm: 'check-ga4-dimensions', timeout: 30_000, ci: false, ops: true, cadence: 'weekly', note: 'GA4 カスタムディメンションの不足（望む状態 ga4-admin-desired-state.json と取得済み inventory の突合）。赤なら ga4-admin:apply（ローカル・要ログイン）。読み手＝週次レビュー（土曜に npm run quality:audit:weekly を review-checks が回し、レビューの「点検と Issue」で全件に行き先を書く・DN-0847）。2026-09-30 に週次レビューの点検から移した（DN-0394）' },
  { id: 'own-videos-freshness', npm: 'check-youtube-own-freshness', timeout: 30_000, ci: false, ops: true, note: '自社 YouTube の動画別の再生数（台帳 youtube.own-videos・月次）の最新の記録が freshness.warnDays（35 日）を超えていないか。取得は youtube-own-metrics.yml（毎月 1 日 JST）で、止まると前回比が切れる（DN-0596）。読み手＝ops-audit.yml（日次 --ops）の automation-failure Issue' },
  { id: 'adsense-revenue-freshness', npm: 'check-adsense-revenue-freshness', timeout: 30_000, ci: false, ops: true, note: 'AdSense の収益のレポート（ga4.adsense-page・fetch-metrics.yml の週次）の停止と、GA4 と AdSense のリンク切れ（最新の広告の表示が 0 回）を検知する。止まると AdSense 推定収益が欠測になり、EXP-066 が判定できない。読み手＝ops-audit.yml（日次 --ops）の automation-failure Issue' },
  { id: 'search-daily-freshness', cmd: ['node', 'scripts/checks/check-search-monitor.mjs', '--data'], timeout: 30_000, ci: false, ops: true, note: '検索の日別の履歴（cloudflare-metrics.yml の毎日の回）が 2 回続けて更新されていないか・直近 14 日の欠けを見る。順位と流入の悪化は赤にしない（channel search-alert と週次レビューが読む）。読み手＝ops-audit.yml（日次 --ops）' },
  { id: 'cloudflare-metrics-freshness', npm: 'check-cloudflare-metrics-freshness', timeout: 30_000, ci: false, ops: true, note: 'Cloudflare zone analytics 日次取得と zone 設定監査（どちらも cloudflare-metrics.yml・設定の監査は金曜）の停止を検知する。ドリフト自体は channel cloudflare-config が持つ。読み手＝ops-audit.yml（日次 --ops）' },
  { id: 'note-sync-freshness', npm: 'check-note-sync-freshness', timeout: 30_000, ci: false, ops: true, cadence: 'collect', note: '土曜の Mac の収集（weekly-collect の note-sync 段）が止まっていないか。同期の記録（台帳 note.sync-log）の最新の startedAt が freshness.failDays 超前なら FAIL。読み手＝土曜の収集 weekly-collect の段の検算（verify。落ちたら段が failed になり Issue channel weekly-collect と週次レビューが読む・DN-0847）。反映待ちの記事の判定は check-note-sync（同じ収集の note-sync-check 段）の担当' },
  { id: 'weekly-collect', npm: 'check-weekly-collect:alive', timeout: 30_000, ci: false, ops: true, note: '土曜の Mac の収集（ログインが要る取得と書き込み・weekly-collect）の死活。直近の pre と post が台帳 state.weekly-collect の failDays 以内に回ったかだけを見る（Mac が寝ていた・launchd が外れた）。段ごとの合否は土曜に Issue channel weekly-collect と週次レビュー（check-weekly-collect）が読み、毎日は繰り返さない（DN-0847）。読み手＝ops-audit.yml（日次 --ops → automation-failure Issue channel ops・復旧で自動クローズ）（DN-0819）' },
  // カタログ↔listings↔画像↔受注／KPI／売上の整合と、PDF 商品の価格ルール（note より安く売らない）。結果はリポジトリの差分だけで決まる。
  { id: 'coconala-wiring', npm: 'check-coconala-wiring', timeout: 60_000, ci: true, note: 'pre-commit（--staged）だけだと hook を通らない commit や note 価格の変更で取りこぼすため CI でも全件検査（2026-09-23）' },
  { id: 'sales-mapping', npm: 'check-sales-mapping', timeout: 60_000, ci: true, note: 'sales.json の productId と note-magazines.ts の公開済み単品が sales-product-map.json の mapping に文書化されているか（初売上前の新商品も先行検知）' },
  { id: 'note-funnel', npm: 'check-note-funnel', timeout: 90_000, ci: true },
  { id: 'cta-surfaces', npm: 'check-cta-surfaces', timeout: 120_000, ci: true, note: 'サイトの広い面（資格トップ・横の欄・記事末のタイル・/links の先頭）の案内先の台帳（site-cta-surfaces.json）: 資格の行の漏れ・商品の公開・試験日の行事と窓の重なり・もくじの有無・コードの直書き（DN-1223）' },
  { id: 'learning-entry', npm: 'check-learning-entry', timeout: 120_000, ci: true, note: '学習の入口の全件照合: 資格×段階の入口・記事末の次の1件・一覧の画像・教材の対象と形・販売中の全商品の無料の見本（DN-1563）' },
  { id: 'magazine-cta-reachability', npm: 'check-magazine-cta:ci', timeout: 120_000, ci: true, note: '公開マガジンがサイト内で 1 面以上 CTA として出るか（top / 中間CTA / MagazineCard）と、1級・2級土木の公開記事に CTA ゼロのページが無いか。baseline 外の新規 0 面・ゼロページで落ちる' },
  { id: 'note-hashtags', npm: 'check-note-hashtags', timeout: 90_000, ci: true, note: 'note 記事ハッシュタグ 20 個以上（全量 backstop・pre-commit は staged のみ）' },
  { id: 'note-boundary', npm: 'check-note-boundary', timeout: 90_000, ci: true, note: 'paid published 記事の有料境界(paidBoundary)解決可能性（全ロック/漏洩の RULE_GAP 再発防止・全量）' },
  { id: 'rccm-essay', npm: 'check-rccm-essay', timeout: 60_000, ci: true, note: 'RCCM 問題III 模範論文の出題条件（1,200〜1,600 字・指定用語「」4 語以上・問題再現節なし・paidBoundary 実在）。対象 0 件は exit 2＝検査不成立で赤（記事が 1 本も無い状態で緑にしない）' },
  { id: 'cce-essay', npm: 'check-cce-essay', timeout: 60_000, ci: true, note: 'コンクリート主任技士 小論文の模範答案の型（SSOT cce-essay-history.json の answerModel＝(1)〜(4)・字数帯・出題年一致。テーマ別は (3) に8立場、立場別は1立場で同テーマの (1)(4) 同文を H12 で止める）と、サイト/note の出題履歴ブロックが SSOT の生成結果と一致するか。対象 0 件は exit 2＝検査不成立' },
  { id: 'magazine-membership', npm: 'check-magazine-membership', timeout: 90_000, ci: true, note: 'マガジン収録の三軸（repo実数=frontmatter noteMagazine 集計 ↔ SoT price 件数 ↔ ライブ snapshot）＋軸D=束ね商品の記事key包含（fromMagazines "all"・2026-09-25 まるごとパック68本漏れ）。SoTとライブが同値で古びる事故(2026-08-24 ゼネコン/河川コンサル各2本未収録)は第三軸=repoでしか割れない。ネットワーク非依存(snapshot 読取のみ)' },
  { id: 'products', npm: 'check-products', timeout: 90_000, ci: true, note: '商品の正本（台帳 config.products・DN-0492）: 型・id・参照先・note-magazines.ts 生成ブロックの一致・収録の意図×コミット済み収録記録・全商品が product-lineup.json の規則に当たるか。PR の差分だけで決まる（ネットワーク不使用）' },
  { id: 'channel-strategy', npm: 'check-channel-strategy', timeout: 60_000, ci: true, note: 'チャネル設計（台帳 config.channel-strategy）の fourP.price・fourC.cost に書いた金額が、そのチャネルで売っている商品の価格（台帳 config.products）のどれかと一致するか。PR の差分だけで決まる（2026-11-30: 価格を変えても写しが古いまま緑だった）' },
  { id: 'note-paid-cta', npm: 'check-note-paid-cta', timeout: 90_000, ci: true, note: '有料記事の L2 もくじ CTA が有料境界より前（無料プレビュー内）にあるか。末尾配置は非購入者に不可視' },
  { id: 'note-frontmatter-dup', npm: 'check-note-frontmatter-dup', timeout: 60_000, ci: true, note: 'frontmatter トップレベルキーの重複。YAML 重複キーで gray-matter が停止し PDF 生成が落ちる' },
  // 2026-10-24 に週次の content-quality-audit.yml から移した 5 本（残りの 11 本は既にここの ci:true にあった・DN-0817）。結果はリポジトリの差分だけで決まる
  { id: 'note-price-consistency', npm: 'check-note-price-consistency', timeout: 60_000, ci: true },
  { id: 'note-attachments', npm: 'check-note-attachments', timeout: 90_000, ci: true, note: '本文で約束した配布 PDF の実体（手元か Drive の台帳）。ライブの添付は土曜の収集の note-live 段' },
  { id: 'note-intro-benefit', npm: 'check-note-intro-benefit', timeout: 60_000, ci: true },
  { id: 'gate-coverage', npm: 'check-gate-coverage', timeout: 90_000, ci: true },
  { id: 'affiliate-prose', npm: 'check-affiliate-prose', timeout: 60_000, ci: true },
  // 自動化の台帳（config/automations.json）と .github/workflows・launchd の plist の一致、CI でログインしないこと（DN-0817）
  { id: 'automations', npm: 'check-automations', timeout: 60_000, ci: true },
  { id: 'note-vocabulary-boundary', npm: 'check-note-vocabulary-boundary', timeout: 60_000, ci: true, note: 'noteSeries(編集ラベル)とnoteMagazine(商品ラベル)の取り違え検知（内部id混入/他マガジンラベル混入/index×商品の共存）。DN-0125' },
  { id: 'note-link-cards', npm: 'check-note-link-cards', timeout: 60_000, ci: true, note: '自社note記事はサイト管理画像付き NoteLink に限定。生リンク・旧noteカバー・画像欠落を禁止' },
  // 以下 5 本は pre-commit で `--staged` だけが走っており、**全量モードに読み手が無かった**
  // （2026-09-22 是正）。staged 経路は「その PR で触ったファイル」しか見ないので、
  // ファイル名判定の Windows `\` バグのように **全量だと 0 件検査になる回帰**を誰も拾えない
  // （feedback: gate-zero-coverage-false-pass）。いずれもオフライン（doc-meta-index と repo のみ）・
  // 1 秒未満・diff で結果が決まるので ci:true の条件を満たす。
  { id: 'note-site-utm', npm: 'check-note-site-utm', timeout: 60_000, ci: true, note: 'note 本文からサイト記事（/exam 等）への送客リンクの UTM 規約と旧 /docs URL の禁止（全量 backstop・pre-commit は staged のみ）' },
  { id: 'sns-urls', timeout: 180_000, ci: true, note: 'MDX 本文・note 本文の /docs/ リンクと新 URL の実在（同じ check-sns-urls.mjs の 2 モードを 1 検査で回す・DN-0805 で統合。SNS 投稿のモードは SNS の保留に合わせて 2026-10-25 に外した。pre-commit は staged だけ）', steps: [
    { label: 'sns-urls-mdx', cmd: ['node', 'scripts/checks/check-sns-urls.mjs', '--mdx'], timeout: 60_000, note: 'MDX 本文コーパス（全量のみ・pre-commit では走らない）' },
    { label: 'sns-urls-note', cmd: ['node', 'scripts/checks/check-sns-urls.mjs', '--note'], timeout: 60_000, note: 'note 本文コーパス（content/note/**/*.md・全量のみ・pre-commit では走らない）' },
  ] },
  // ── ops（運用アラート）── 壁時計依存。PR の diff では直せないので ci:true に置かない（ヘッダ「設計」参照）。
  // 分類語彙（領域×資格×記事型×テーマ×タグ）の整合。未登録タグ・別名綴り・構造タグ不整合は baseline ラチェット
  // （content-taxonomy-baseline.json）。WARN（topic 三方向の 0 件・未使用タグ）の読み手＝/weekly-review Phase 2。
  { id: 'content-taxonomy', npm: 'check-content-taxonomy:ci', timeout: 60_000, ci: true, note: '領域×資格×記事型×テーマ×タグの整合（規則 content-taxonomy.md）。未登録タグ／別名綴り／構造タグ不整合は baseline ラチェット。WARN の読み手＝/weekly-review Phase 2' },
  { id: 'command-guidance', npm: 'check-command-guidance', timeout: 60_000, ci: true, note: '検査やスクリプトが案内するコマンド（npm run / node パス）が実在するか。移設後に旧パスを案内し続ける置き去りを止める（2026-08-22 に 26 箇所見つかった）。2026-10-11 から skills・knowledge・agents・docs・workflows も走査（DN-0686）' },
  { id: 'doc-refs', npm: 'check-doc-refs', timeout: 90_000, ci: true },
  { id: 'agent-descriptions', npm: 'check-agent-descriptions', timeout: 30_000, ci: true, note: '.claude/agents/*.md の description（81 件すべてが毎セッションの system prompt に載る）が 300 code points を超えて増えないか。既存 32 件は baseline（返済は DN-0232）' },
  { id: 'pe-question-pages', npm: 'check-pe-question-pages', timeout: 30_000, ci: true, note: '技術士 建設部門の設問ページ（1 設問 1 ページ）の問題文の節が、年度×科目のページ（公式問題の逐語）から作った節と一字一句同じか。設問ページは 160 本規模へ広げるので、問題文の写し間違いを機械で止める（DN-1073）' },
  { id: 'skill-layout', npm: 'check-skill-layout', timeout: 30_000, ci: true, note: 'スキルの置き場が .claude/skills/<name>/SKILL.md の 1 階層か・name とディレクトリ名・category の語彙。カテゴリのフォルダを挟むと Claude Code が読み込まず、2026-11-10 まで 98 本すべてが Unknown skill だった' },
  { id: 'claude-md-size', npm: 'check-claude-md-size', timeout: 30_000, ci: true, note: 'CLAUDE.md（常時読み込みの核）が 150 行以下か・12 原則の見出しが揃っているか・.claude/rules が全件 paths: 条件付きか。2026-09-08 に 311 行 / 69KB から分離した後、1 行ずつ戻るのを止める' },
  { id: 'task-plan-links', npm: 'check-task-plan-links', timeout: 30_000, ci: true, note: '.claude/plans/ の実装計画とbacklogカードの結線（存在・相互参照・1task=1plan・ID重複・孤児plan）。DN-0093 処方箋2' },
  { id: 'dispatch-log', npm: 'check-dispatch-log', timeout: 30_000, ci: true, note: 'dispatch-log.json の id 必須化・at キー・outcome 語彙整合（_schema=date/実データ=at/読み手=e.date の三つ巴不一致で weekly-review 集計が常に0件だった再発防止）。DN-0093 順4' },
  { id: 'dead-handles', npm: 'check-dead-handles', timeout: 60_000, ci: true, note: '退役ハンドル（404 note旧名・凍結X旧アカ）への参照と、コードが現行の識別子（サイト origin・note クリエイター・GSC プロパティ・R2 ホスト・X/IG ハンドル）を定数として書き写していないか' },
  { id: 'jst-date', npm: 'check-jst-date', timeout: 30_000, ci: true, note: '運用記録の日付がUTC・実行環境のタイムゾーン・+9時間の自前計算で出ていないか（scripts・.claude・tools・src を走査。JST は scripts/lib/jst-date.mjs だけ）' },
  { id: 'exam-calendar', npm: 'check-exam-calendar', timeout: 30_000, ci: true, note: '1級・2級土木の公式試験日SSOTと既知誤記を検査。資格台帳・日程・統計・出題形式（exam-formats）の id と照合記録の整合も見る' },
  { id: 'exam-facts-in-articles', npm: 'check-exam-facts-in-articles', timeout: 60_000, ci: true, note: '記事本文（content/site/**/article.mdx）に書いた試験日・合格率が正本（exam-calendar・exam-stats）と一致するか。年度と段階が読めて正本に同じ年度がある数字だけを照合し、拾った・照合・違反・照合対象外の件数を出す（照合 0 件は検査不成立）。結果は記事と正本だけで決まる（DN-1177）' },
  { id: 'qualification-ssot', npm: 'check-qualification-ssot', timeout: 60_000, ci: true, note: '資格の名前・並び順が qualification-registry.json だけにあるか。設定の写しと、コードの資格 id→日本語対応表の基準超えを止める（2026-10-02: メニューごとに名前・順がずれた）' },
  { id: 'past-exam-inventory', npm: 'check-past-exam-inventory', timeout: 30_000, ci: true, note: '過去問の年度在庫台帳（台帳 id pastexams.inventory）と Drive 台帳の整合。FAIL は台帳の不整合だけで壁時計に依存しない。WARN（掲載中の未取得・最古年度の消失見込み・Drive 未退避・新年度の掲載見込み）の読み手＝/monthly-review 手順4' },
  { id: 'past-exam-ledger', npm: 'check-past-exam-ledger', timeout: 120_000, ci: true, note: '過去問の問題台帳（台帳 id pastexams.question-ledger・DN-0647）と演習データ・在庫台帳・記事の配線（問題 ID の過不足・原典の実在）と、演習データの正答と公式正答の一致（演習データの無い測量士・測量士補・コンクリート主任技士は記事の MDX の正答。DN-1085）。照合の進み具合（済・未了・原典なし）は件数だけ出して FAIL にしない。読み手＝管理画面 品質（過去問の照合）・iOS の書き出し（build-ios-quiz-bundle が同じ判定で止める）' },
  { id: 'answer-marks', npm: 'check-answer-marks', timeout: 60_000, ci: true, note: '過去問 MDX の正答と解説の ✅/❌ の整合（集合・問い方の向き・解説の文と印の食い違い・記述（①〜）の解説の番号・ExamPoint の印。DN-0665）。全資格の過去問記事を照合し、照合した問題が 0 なら検査不成立。読み手＝PR の CI（記事の diff だけで決まる）' },
  { id: 'qualification-market', npm: 'check-qualification-market', timeout: 30_000, ci: true, note: '展開の判断材料の正本（market-scan の検索語・*-competitors の exams・売上の資格への分類）の整合。壁時計に依存しない' },
  { id: 'year-staleness', npm: 'check-year-staleness', timeout: 60_000, ci: true, note: 'ガイド・keyword 記事の title/seoTitle/description に残る、その資格の前年度以前の年度表現（DN-0426）。当年度は exam-calendar.json の資格ごとの year。日付・合格率・公表問題・改正・範囲の端などその年の事実と、年度が主題の記事は除く。壁時計に依存しないので、日程の正本を次の年度へ進める変更の PR で止まる。読み手＝PR の CI' },
  { id: 'review-wiring', npm: 'check-review-wiring', timeout: 30_000, ci: false, ops: true, cadence: 'weekly', note: 'DN-0805（2026-10-21）で ci から ops へ下げた（読み手＝週次レビュー（土曜に npm run quality:audit:weekly を review-checks が回し、レビューの「点検と Issue」で全件に行き先を書く・DN-0847））。止めた不具合が無く、merge を止める必要は薄い。pre-commit では従来どおり見る。週次・月次レビューのスキルの実行コマンドと配線の正本（review-wiring.json）の一致。管理画面の配線図が実態とずれないため' },
  { id: 'search-triage', npm: 'check-search-triage', timeout: 60_000, ci: false, ops: true, cadence: 'weekly', note: '検索改善の週次の処置（受け皿外・旧 URL・誘導の見直し・改善の記録の無い実験・判定待ち・本番に入らない改善）が残っていないか。旧 URL・誘導の期限が壁時計に依存するので ops。読み手＝週次レビュー（土曜に npm run quality:audit:weekly を review-checks が回す・DN-0847。週次の完了条件は search-improvement triage --check --weekly）' },
  { id: 'search-improvements', npm: 'check-search-improvements', timeout: 30_000, ci: true, note: '検索改善の実験（experiments.json の kind search-strategy）に改善の記録の無いもの（起票だけで止まる状態）が無いか・起点が検索キーワード戦略のカード（改善のカード積み）が無いか・旧来のカードとの ID の結び付き（committed state だけ・壁時計に依存しない）。改善は直して npm run search-improvement -- record' },
  // 420秒は 876 件の実走で 440秒かかり僅かに超過してフラップした（2026-08-25 実測）。
  // 8 並列化で 263秒まで縮めたうえで、ネットワーク変動の余裕を見て 600秒にした。
  { id: 'outbound-links', npm: 'check-outbound-links', timeout: 600_000, ci: false, note: '送客先 note.com URL の生死を public API で実査（取得失敗が2割超なら検査不成立で赤）。外部 API 依存で 1 分半かかり、push 毎に note API を叩くと 403 を招くため週次 report（weekly-review-guard）へ移した（2026-09-30）' },
  // BROKEN_SLUG 166→0（RelatedKeywords 解決を categories.json 由来へ統一・2026-07-13）を受け、
  // site scope の内部リンク切れを ci gate へ昇格（--scope site。build 前 source link 契約）。
  // 共通仕様書の章・節ページ（/standards/…）は check-links の対象外なので、同じ対象（site の MDX の内部リンク）を見る step として束ねる（DN-0879）。
  { id: 'internal-links', timeout: 240_000, ci: true, note: 'site の MDX の内部リンク切れを 1 検査で回す（手順ごとの理由は各 step の note）', steps: [
    { label: 'site-links', cmd: ['npm', 'run', '--silent', 'check-links', '--', '--scope', 'site'], timeout: 180_000, note: 'site scope の /docs・/category・anchor リンク切れ（RelatedKeywords 共通 resolver）' },
    { label: 'unpublished-links', npm: 'check-unpublished-links', timeout: 60_000, note: '公開記事から非公開の記事へのリンク（/docs・RelatedKeywords・/laws は site-links を通る）。公開記事かリンクが 0 件なら検査不成立（DN-1539）' },
    { label: 'standards-links', npm: 'check-standards-links', timeout: 60_000, note: '過去問の解説などから共通仕様書の章・節・条（/standards/…#条の見出し）へのリンク先が catalog・manifest・章記事に実在するか。章・節・条の番号は毎年の改定で変わり、章記事を作り直すとリンクだけが黙って切れる。リンクを 1 本も見つけられなければ検査不成立で赤（DN-0879）' },
    { label: 'standards-legacy-urls', npm: 'check-standards-legacy-urls', timeout: 60_000, note: 'GSC・GA4 の記録（台帳 gsc.reports・ga4.reports）に出た基準書の旧 URL（/chapters/…・/part-NN）が、public/_redirects の転送の先で今の章・節・文書のページに着くか（2026-12-03 に国交省版を正本にし URL を番号の形へ変えた）。旧 URL が 0 件なら検査不成立' },
  ] },
  { id: 'topic-wiring', npm: 'check-topic-wiring', timeout: 60_000, ci: true, note: '全国10機関・topic参照・公開実務ガイドのタグ接続を機械検査。実務記事が検索だけに孤立する回帰を止める' },
  { id: 'katex-warnings', npm: 'audit-katex:ci', timeout: 240_000, ci: true, note: 'build の KaTeX strict 警告を数式単位で検出（remark-math パイプライン。0 件を維持）' },

  // note-meta-lint は 2026-08-16 に Node20 対応済み（glob import → readdirSync）。
  // 2026-08-17 に 49 件を実検査して「違反 0 / 機械ブロック未整備 0」を確認したので
  // report → ゲートへ昇格した。report のまま置くと、また壊れても誰も読まない（§9）。
  { id: 'note-meta-lint', npm: 'note-meta-lint', timeout: 60_000, ci: true, note: 'note掲載文.txt の文字数上限と機械ブロック（セット/単品価格）の整備' },

  // ── report-only（棚卸し・情報提供。--ci では実行しない） ──
  { id: 'coconala-blog', npm: 'check-coconala-blog', timeout: 60_000, ci: true, note: 'ココナラブログ記事のハードゲート（外部リンク1本でアカウント制限になりうる）＋公開済み記事の送客先が listed から外れていないかのドリフト' },
  { id: 'doc-lifecycle', npm: 'check-doc-lifecycle', timeout: 90_000, ci: false, note: '読み手＝weekly-review-guard の report digest（--report-only を週次実行し FAIL は automation-failure Issue へ集約）。加えて /weekly-review の Agent H と /doc-declutter が読む' },
  { id: 'policy-anchors', npm: 'check-policy-anchors', timeout: 90_000, ci: false, note: '読み手＝weekly-review-guard の report digest（--report-only を週次実行し FAIL は automation-failure Issue へ集約）' },
  { id: 'ogp-coverage', npm: 'check-ogp-coverage', timeout: 90_000, ci: false, note: '読み手＝weekly-review-guard の report digest（--report-only を週次実行し FAIL は automation-failure Issue へ集約）。r2-audit.yml が週次で同スクリプトを赤落ちゲートとして実行しており、こちらは横断監査での再掲' },
  // 2026-10-24 に週次の link-audit.yml から移した（内部リンクは internal-links の ci:true が見る・DN-0817）。外部の状態に依存するので report
  { id: 'external-links', npm: 'check-external-links', timeout: 600_000, ci: false, note: '外部リンクの生存。読み手＝weekly-review-guard の report digest（--report-only を週次実行し FAIL は automation-failure Issue channel report-checks）' },
  { id: 'ogp-design', npm: 'check-ogp-design', timeout: 120_000, ci: false, note: '読み手＝weekly-review-guard の report digest（--report-only を週次実行し FAIL は automation-failure Issue へ集約）' },
  { id: 'quality-census', npm: 'quality-census', timeout: 180_000, ci: false, note: 'census.json 再生成（薄層可視化）。読み手＝weekly-review-guard の report digest（--report-only を週次実行し FAIL は automation-failure Issue へ集約）。生成物は /quality-cycle と admin の /quality が読む' },
  // digest: false — knip 全量は **常に非ゼロ**（デッドコードは baseline で管理する前提）。
  // digest に入れると毎週 Issue が飛んで、その Issue ごと読み飛ばされるようになる。
  // 増加の検知は check-knip-ratchet（ci:true）が担当し、こちらは人が中身を見るための出力。
  { id: 'knip', npm: 'knip', timeout: 300_000, ci: false, digest: false, note: 'デッドコード候補の全量（要 grep 裏取り・返済は週次レビューの棚卸しで）。読み手＝/weekly-review の棚卸し節。増加検知は check-knip-ratchet(ci:true)' },
  // デッドコードの「増加」だけを機械で止めるラチェット（ci ゲート）。
  // knip 本体は false positive を出すので消す判断は人間に残す（＝上の report は維持）が、
  // report のままだと誰も読まずに溜まる。実際 knip は batch-approve.mjs の壊れ import を
  // 報告し続けたまま 4 か月放置された。既存分の返済は強制せず、増やすことだけ禁じる。
  // baseline 更新: npm run check-knip-ratchet -- --update-baseline（2026-08-16 追加）
  // アセット退避の整合ゲート（DN-0111 Phase 3・2026-08-21 追加）。R2 へはアクセスせずオフラインで完結。
  // 「Git から外し・ローカルからも消し・R2 には上がっていなかった」は次に必要になるまで表面化しない。
  { id: 'asset-storage', npm: 'check-asset-storage', timeout: 90_000, ci: true, note: '退避台帳と設定とワークツリーの辻褄（公開バケット誤配置・r2Key 衝突・復元不能・manifest への秘密混入）' },
  // 置き場ルール（誰が使うか: site→public R2 / ci→private R2 / human→Google Drive vault）と Drive 台帳の整合（2026-09-05 追加）。
  // 共通仕様書のページ画像 3.4GB を private R2 へ上げかけた再発防止。CI は Drive を持たないので
  // マウント無しでは「実体検査 0 件」と明示して設定・台帳・ルーティング衝突・audience だけを判定する。
  { id: 'media-references', npm: 'check-media-references', timeout: 30_000, ci: true, note: 'content/sns の文書が指す素材が Drive の台帳にあるかを確かめる。素材を消すときの巻き込みを止める' },
  { id: 'drive-vault', npm: 'check-drive-vault', args: ['--metadata-only'], timeout: 120_000, ci: true, note: 'audience・ルーティング・drive-manifest の整合を検査。Drive 実体検査は通常の check-drive-vault で行う' },
  // ローカルディスクの肥大は gitignore 済み・ホーム配下・worktree に溜まるので CI にも pre-commit にも
  // 映らない（2026-09-10 に空き 7.5GB まで落ちて初めて気づいた）。ローカル（Mac / Windows）でだけ意味がある検査。
  { id: 'disk-hygiene', npm: 'check-disk-hygiene', timeout: 120_000, ci: false,
    skip: () => (process.platform === 'darwin' || process.platform === 'win32' ? null : 'ローカル専用（macOS / Windows。CI Linux には置き場も日次掃除も無い）'),
    note: 'ローカルディスク肥大の surfacer。読み手＝SessionStart/Stop フック（--quick）と日次掃除ログ（mac: ~/Library/Logs/doboku-note/ / win: ~/.local/state/doboku-note/logs/）。掃除の実体は disk-hygiene:fix（mac: launchd / win: タスクスケジューラ）' },
  // 溜まったブランチ・止まった worktree の surfacer（DN-0638）。ローカルの git の状態なので CI には意味が無い。
  { id: 'branch-hygiene', npm: 'check-branch-hygiene', timeout: 120_000, ci: false,
    note: '入り済み（squash 含む）のブランチ・止まった未マージのブランチ・未コミットのまま止まった worktree を出す。報告のみ（削除しない・見つかっても exit 0）。読み手＝運営者が週次レビューの前に回す（quality:audit のローカル実行）' },
  { id: 'figure-references', npm: 'check-figure-references', timeout: 60_000, ci: true, note: '書籍由来の記事（civil-construction-1/2・sources に市販書籍）の図番号の重複・図名の分割の印・alt と caption の番号の食い違い・本文の「図X.Y」が同じ節の図を指すか（記事だけで決まる。DN-0557）。0 本なら exit 2' },
  { id: 'figure-references-ocr', npm: 'check-figure-references:ocr', timeout: 120_000, ci: false, skip: () => (resolveVaultRoot().root ? null : 'Drive vault が無い（市販書籍の図名は git に置かないので OCR を読めない。CI は skip）'), note: 'caption の「図X.Y 図名」を書籍 OCR（Drive vault）の図名と突合（DN-0557）。市販書籍の見出しを含む OCR は git に置けず CI で読めないので report 区分。読み手＝Drive をマウントした Mac のフル quality:audit（運営者）と、書籍由来の civil-construction-1/2 記事を直す担当（commit 前）。OCR を読めなければ exit 2' },
  { id: 'reference-sources', npm: 'check-reference-sources', timeout: 120_000, ci: true, note: '参考文献 class・記事 sources ID・出典粒度・非公開文字起こしの漏洩・未付与 baseline ラチェットを検査（逐語照合はローカル deep）' },
  // R2 へ退避済みのファイルが git add -f・--no-verify・マージ等で再追跡されていないか（DN-0156・
  // 2026-08-29 追加）。pre-commit（--staged）はローカルでの事故を止めるが、それをバイパスされた
  // ケース（--no-verify commit・他ブランチからのマージ）を HEAD 全体走査で拾う防御層。
  { id: 'asset-reentry', npm: 'check-asset-reentry:all', timeout: 60_000, ci: true, note: 'R2 退避済みファイルの再追跡検知（--all・HEAD 全体走査）' },
  // Git に何を追跡してよいかのラチェット（DN-0111 Phase 1・2026-08-21 追加）。
  // 既存違反（教材ページ画像 868 / base64 SVG 756 等）は baseline で猶予し、増加だけを止める。
  // baseline 更新: npm run check-git-binary-policy -- --update-baseline
  { id: 'snapshot-lifetime', cmd: ['node', 'scripts/maint/prune-state-snapshots.mjs', '--check-coverage'], timeout: 60_000, ci: true, note: 'data/ の日付付きファイルすべてに寿命（台帳 scripts/lib/datasets.mjs の retain）が宣言されているか（中身を変えない台帳と手元だけの生データは除く）。未宣言＝誰も消せず永久に増える系列。削除本体は書き手の workflow（psi-audit / fetch-metrics / index-coverage）が commit 直前に --commit で実行' },
  { id: 'git-binary-policy', npm: 'check-git-binary-policy', timeout: 120_000, ci: true, note: '生成物・著作権物・巨大 blob・拡張子偽装の新規追跡を baseline ラチェットで止める（HEAD 4.16GiB / remote 11GB の再発防止）' },
  { id: 'knip-ratchet', npm: 'check-knip-ratchet', timeout: 300_000, ci: false, ops: true, cadence: 'weekly', note: 'DN-0805（2026-10-21）で ci から ops へ下げた（読み手＝週次レビュー（土曜に npm run quality:audit:weekly を review-checks が回し、レビューの「点検と Issue」で全件に行き先を書く・DN-0847））。止めた不具合が無く、merge を止める必要は薄い。pre-commit では従来どおり見る。デッドコードが baseline から増えていないか' },
  { id: 'cta-density', npm: 'check-cta-density', timeout: 90_000, ci: true, note: 'ビルド済み out/ の記事カード内 note 密度・商品重複と転職広告の配置を検査する。対象 HTML が 0 件なら失敗するため、CI は build 後に --only cta-density を実行する', skip: () => existsSync(join(ROOT, 'out', 'index.html')) ? null : 'ビルド成果物 out/index.html が無い（CI は build ジョブが build 後に --only cta-density で回す）' },
  { id: 'technical-seo', cmd: ['node', 'scripts/reports/report-technical-seo.mjs'], timeout: 60_000, ci: false, note: '技術 SEO の記録（build 検査の履歴・seo-meta・index-coverage・sitemap）の悪化と欠測を数える（旧 technical-seo-auditor・DN-1242）。入力はコミット済みの記録だけで CI でも走る。読み手＝/google-search-growth（--json を親が読み、何を先に直すかを決める）。FAIL は weekly-review-guard の report digest が Issue へ集約' },
  { id: 'psi-regression', cmd: ['node', 'scripts/reports/report-psi-regression.mjs'], timeout: 60_000, ci: false, note: 'PSI の履歴から重大度（Critical は field が AVERAGE/SLOW のときだけ）と回帰（直近 5 バッチの中央値）を決める（旧 performance-auditor・DN-1242）。入力はコミット済みの PSI 履歴（台帳 psi.batch）。読み手＝/psi-audit・/google-search-growth・/gsc-review（--json を親が読み、改善案を決める）と週次レビュー（inputs の report-psi-regression）。Critical は weekly-review-guard の report digest が Issue へ集約' },
  {
    id: 'seo-meta', npm: 'check-seo-meta', timeout: 300_000, ci: false,
    note: '読み手＝/google-search-growth（親が読む）。build 済み out/ を直接検査し、weekly-review-guard の report digest でも拾う',
    skip: () => existsSync(join(ROOT, 'out', 'sitemap.xml')) ? null : 'ビルド成果物 out/sitemap.xml が無い（npm run build 後に実行）',
  },
  {
    id: 'sitemap-conflicts', npm: 'check-sitemap-conflicts', timeout: 120_000, ci: false,
    note: 'サイトマップの URL が転送・noindex・ページ無しに当たらないか（通信なし・DN-1509）。generate-sitemap.mjs が同じ判定で外すので、これは生成物の照合。読み手＝週次レビュー（quality:audit:weekly）。build 済み out/ が要る',
    skip: () => existsSync(join(ROOT, 'out', 'sitemap.xml')) ? null : 'ビルド成果物 out/sitemap.xml が無い（npm run build 後に実行）',
  },
  // 週次レビューが読む収益カバレッジ集計が「実行できる」ことを毎回確かめる（ci ゲート）。
  // 2026-07-06 に magazine-placement.ts から resolveCategoryMagazines が消えて import
  // エラーになったが検出器が無く、週次レビューは 6 週間ぶん古い集計を貼り続けた
  // （2026-08-16 発覚）。入力はコミット済み GA4 スナップショットなので creds 不要で常に走る。
  { id: 'report-generators', timeout: 540_000, ci: true, note: '週次・月次が読む生成器が fixture・コミット済みの入力で完走するか（成果物は書かない）。11 本の別検査を 1 検査にまとめた（DN-0805・実行内容は変えない）', steps: [
    { label: 'web-vitals-fetch-check', cmd: ['npm', 'run', '--silent', 'fetch-ga4-web-vitals', '--', '--check'], timeout: 30_000, note: '実ユーザー計測（Core Web Vitals）の取得と判定が fixture で完走するか（API 不要）。週次レビューが report-web-vitals で読むデータの生成器が壊れて沈黙しないように' },
    { label: 'note-traffic-fetch-check', cmd: ['npm', 'run', '--silent', 'note-traffic-fetch', '--', '--check'], timeout: 30_000, note: 'note 流入元・記事別 PV 取得（DN-0249）の正規化が fixture で完走するか（ブラウザ不要）。週次レビューと EXP-010 が読むデータの生成器が壊れて沈黙する事故（report-monetization-coverage 6 週間）の再発防止' },
    { label: 'product-db-check', cmd: ['npm', 'run', '--silent', 'product:db', '--', '--check'], timeout: 60_000, note: '検索用 SQLite（sql.js）が正本・収録記録・販売ログから作れること（週次の集計が使う生成物の完走確認）' },
    { label: 'search-opportunities', npm: 'report-search-opportunities', timeout: 30_000, note: '検索キーワード戦略の設定と GSC 検索語×ページ集計から改善候補を組み立てられるか（committed state だけを読む・壁時計に依存しない）。候補の中身は週次レビューが読んで起票する' },
    {
      label: 'monetization-coverage',
      cmd: ['npx', 'tsx', 'scripts/reports/report-monetization-coverage.mts', '--check'],
      timeout: 120_000,
      note: '収益カバレッジ集計が実行可能か（import 破損・入力欠落を検知）',
    },
    // 月次レビューが読むアフィリエイト集計 2 本（BuildJob EPC・キャリアファネル）も同型で担保する（DN-0253）。
    // 入力はコミット済み GA4/GSC/A8 スナップショットと doc-meta-index なので creds 不要で常に走る。
    {
      label: 'buildjob-affiliate-report',
      cmd: ['node', 'scripts/reports/report-buildjob-affiliate.mjs', '--check'],
      timeout: 60_000,
      note: 'BuildJob クリック×A8 成果の EPC 集計が実行可能か（成果物は書かない・月次レビューが読む）',
    },
    {
      label: 'career-funnel-report',
      cmd: ['node', 'scripts/reports/report-career-funnel.mjs', '--check'],
      timeout: 60_000,
      note: 'キャリアファネル集計（流入→回遊→CTA→成果）が実行可能か（成果物は書かない・月次レビューと EXP-008 が読む）',
    },
    {
      label: 'demand-map-report',
      cmd: ['node', 'scripts/reports/report-demand-map.mjs', '--check'],
      timeout: 30_000,
      note: '悩みと商品候補の地図（判定日・判断待ち・軸ごとの実売・悩みの検索語・四半期の調査の期限）が完走するか（成果物は書かない。読み手＝月次レビュー）',
    },
    {
      label: 'taxonomy-wiring-report',
      cmd: ['node', 'scripts/reports/report-taxonomy-wiring.mjs', '--check'],
      timeout: 60_000,
      note: '分類と回遊の配線の点検（テーマ所属・昇格・取りこぼし・回遊の質）が doc-meta-index とコミット済みの計測で完走するか（成果物は書かない。読み手＝週次の点検 --actions と月次レビュー）',
    },
    {
      label: 'exam-ssot-status',
      cmd: ['node', 'scripts/reports/report-exam-ssot.mjs', '--check'],
      timeout: 30_000,
      note: '資格の正本（qualification-registry・exam-calendar・exam-stats）の照合状態レポートが実行可能か（成果物は書かない。要対応の中身は壁時計依存なので CI では見ない。読み手＝月次レビュー /monthly-review 手順）',
    },
    {
      label: 'roll-backlog-when',
      cmd: ['node', 'scripts/ops/roll-backlog-when.mjs'],
      timeout: 30_000,
      note: '終わらなかったカードを翌月へ回すスクリプトが backlog.md を読めるか（表示だけで書かない。回す件数は壁時計依存なので CI では判定しない。読み手＝月次レビュー手順 8）',
    },
    {
      label: 'qualification-market-report',
      cmd: ['node', 'scripts/reports/report-qualification-market.mjs', '--check'],
      timeout: 30_000,
      note: '資格ごとの展開の判断材料（出題形式・受験者数・売上・市場の混み具合）の一覧が実行可能か（成果物は書かない。市場スキャンの古さなど要対応は壁時計依存なので CI では見ない。読み手＝月次レビュー /monthly-review 手順と管理画面 展開の判断）',
    },
    {
      label: 'site-to-sales-report',
      cmd: ['node', 'scripts/reports/report-site-to-sales.mjs', '--check'],
      timeout: 60_000,
      note: 'サイト送客クリック×note流入元×商品別売上の月次突合が実行可能か（成果物は書かない・月次レビューが読む。入力はコミット済み GA4/note/sales.json）',
    },
  ] },
  // スクリプト層の壊れた相対 import を落とす（ci ゲート）。tsc は `**/*.ts` しか見ず
  // `.mjs` と `.claude/**` は型検査の死角。実行されなくなった経路の破損は実行時エラーでも
  // 気づけないため機械で止める。knip の Unresolved imports は同種を報告していたが
  // ci:false で誰も読んでいなかった（2026-08-16 追加）。
  {
    id: 'script-imports', npm: 'check-script-imports', timeout: 60_000, ci: true,
    note: 'scripts/ .claude/ の相対 import が解決可能か（参照先の移動・削除への追随漏れ）',
  },
  // 層の向き・循環参照・巨大ファイル・重複コードの新規分を止める（既存分は baseline・/code-audit で減らす。2026-12-02）
  {
    id: 'architecture', npm: 'check-architecture', timeout: 60_000, ci: true,
    note: 'コード構造のラチェット（基準 scripts/lib/architecture-rules.mjs・baseline は台帳 state.quality-baselines の architecture）',
  },
];

// ops:true は ci:false 必須。ops を ci に混ぜると壁時計依存の赤が全 PR に出る（ヘッダ「設計」）。
{
  const bad = CHECKS.filter((c) => c.ops && c.ci).map((c) => c.id);
  if (bad.length) {
    process.stderr.write(`[quality-audit] ✗ 検査不成立: ops:true は ci:false でなければならない: ${bad.join(', ')}\n`);
    process.exit(2);
  }
}

/** cadence の値（DN-0847）。ops:true の検査だけが持てる。 */
export const CADENCES = ['weekly', 'collect'];
{
  const bad = CHECKS.filter((c) => c.cadence !== undefined && (!c.ops || !CADENCES.includes(c.cadence))).map((c) => c.id);
  if (bad.length) {
    process.stderr.write(`[quality-audit] ✗ 検査不成立: cadence は ops:true の検査に ${CADENCES.join('・')} のどれかで付ける: ${bad.join(', ')}\n`);
    process.exit(2);
  }
}

/**
 * どのモードでどの検査を走らせるか。純関数（テストが import する）。
 *   ci         … ci:true のみ
 *   reportOnly … ci:false かつ ops でなく digest:false でもないもの
 *   ops        … ops:true のうち cadence の無いもの（毎日）
 *   weekly     … ops:true のうち cadence:'weekly'（cadence:'collect' はどのモードでも選ばない＝収集の段が回す）
 *   full       … すべて
 */
export function selectsCheck(check, mode) {
  if (mode.only && !mode.only.includes(check.id)) return false;
  if (mode.except && mode.except.includes(check.id)) return false;
  if (mode.ci) return Boolean(check.ci);
  if (mode.ops) return Boolean(check.ops) && !check.cadence;
  if (mode.weekly) return Boolean(check.ops) && check.cadence === 'weekly';
  if (mode.reportOnly) return !check.ci && !check.ops && check.digest !== false;
  return true;
}

/** --only / --except の id のうち CHECKS に無いもの。純関数（テストが import する）。 */
export function unknownCheckIds(ids, checks = CHECKS) {
  const known = new Set(checks.map((c) => c.id));
  return (ids ?? []).filter((id) => !known.has(id));
}
{
  const unknown = unknownCheckIds([...(ONLY ?? []), ...(EXCEPT ?? [])]);
  const empty = (ONLY && !ONLY.length) || (EXCEPT && !EXCEPT.length);
  if (unknown.length || empty) {
    process.stderr.write(`[quality-audit] ✗ 検査不成立: --only / --except の id が${empty ? '空' : ` CHECKS に無い: ${unknown.join(', ')}`}\n`);
    process.exit(2);
  }
}

// expectedFail は ci:true には付けられない。ゲートに「失敗が正常」を認めると Pre-merge の
// 判定が空文になる。設定ミスは検査不成立（exit 2）で止める。
{
  const bad = CHECKS.filter((c) => c.ci && c.expectedFail).map((c) => c.id);
  if (bad.length) {
    process.stderr.write(`[quality-audit] ✗ 検査不成立: ci:true に expectedFail は付けられない: ${bad.join(', ')}\n`);
    process.exit(2);
  }
}

/**
 * --report-only の集計。純関数（テストが import する）。
 *   unexpected     … 通常の FAIL/TIMEOUT → exit 1
 *   expected       … expectedFail 付きの FAIL/TIMEOUT → ログに [EXPECTED] として出すだけ（exit に影響しない）
 *   unexpectedPass … expectedFail 付きなのに PASS → 前提が解消した。フラグを外して昇格するまで exit 1（ラチェット）
 */
export function partitionReportOnly(results) {
  const failed = results.filter((r) => r.status === 'fail' || r.status === 'timeout');
  return {
    unexpected: failed.filter((r) => !r.expectedFail),
    expected: failed.filter((r) => r.expectedFail),
    unexpectedPass: results.filter((r) => r.expectedFail && r.status === 'pass'),
  };
}

export function resolveCommand(check) {
  if (check.cmd) return check.cmd;
  if (check.npm) {
    if (!PKG.scripts || !PKG.scripts[check.npm]) return null; // 未定義 script
    return ['npm', 'run', '--silent', check.npm, ...(check.args?.length ? ['--', ...check.args] : [])];
  }
  return null;
}

function tail(str, n = 20) {
  if (!str) return '';
  const lines = str.replace(/\s+$/, '').split('\n');
  return lines.slice(-n).join('\n');
}

/**
 * 失敗の手がかりになる行だけを抜く。
 *
 * 末尾 N 行では足りない。`node --test` の TAP は 600 件超のうち 1 件が落ちても
 * 失敗行は途中に埋もれ、末尾に来るのは無関係な最後のテストと集計だけになる。
 * 2026-08-21 の CI がまさにこれで、ログに残ったのは `[FAIL] unit-tests 19.8s` の
 * 1 行だけだった（--ci はレポートファイルも書かないので他に読む所が無い）。
 */
function failureExcerpt(stdout, stderr, maxLines = 40) {
  const lines = (String(stdout || '') + '\n' + String(stderr || '')).split('\n');
  const SIGNAL = /^not ok \d|Cannot find module|^\s*[A-Za-z]*Error\b|\[FAIL\]|^\s*expected:|^\s*actual:|^\s*at .*\.test\.mjs/;
  const picked = [];
  for (let i = 0; i < lines.length && picked.length < maxLines; i++) {
    if (SIGNAL.test(lines[i])) { picked.push(lines[i]); continue; }
    // TAP は assert のメッセージを `error: |-` の**次の行以降**に置く。
    // ここに「content/note が少なすぎる: 3710」のような実数が入るので、
    // 失敗テスト名だけ拾って捨てると原因の核心が落ちる（2026-08-21 に実際に落とした）。
    if (/^\s*error:/.test(lines[i])) {
      picked.push(lines[i].replace(/\s*\|-\s*$/, '').trimEnd());
      for (let j = i + 1; j < Math.min(i + 4, lines.length); j++) {
        if (!lines[j].trim() || /^\s*(code|failureType|stack|location|duration_ms|\.\.\.|---):?/.test(lines[j])) break;
        picked.push(lines[j].trimEnd());
      }
    }
  }
  const out = picked.length ? picked : lines.filter(Boolean).slice(-maxLines);
  return out.join('\n').trim();
}

// 同時に走らせる検査の数。QUALITY_AUDIT_CONCURRENCY=1 で従来どおり直列（切り分け用）。
const CONCURRENCY = Math.max(1, Number(process.env.QUALITY_AUDIT_CONCURRENCY) || Math.min(4, availableParallelism()));

async function runCheck(check) {
  // --ci は ci:true だけ / --ops は ops:true だけ / --report-only は report 区分だけ。
  // digest:false は「常に非ゼロで判定に使えない情報出力」なので週次 Issue の対象からも外す
  // （毎週飛ぶ通知は読まれなくなる）。ops は日次の別チャネル（ops-audit.yml）が読むので
  // 週次 digest からも外す（同じ FAIL が 2 つの Issue に出ると片方が読まれなくなる）。
  if (!selectsCheck(check, { ci: CI, ops: OPS, weekly: WEEKLY, reportOnly: REPORT_ONLY, only: ONLY, except: EXCEPT })) return null;
  if (check.skip) {
    const reason = await check.skip();
    if (reason) return { id: check.id, ci: check.ci, ops: Boolean(check.ops), status: 'skip', skipReason: reason, durationMs: 0, note: check.note, expectedFail: check.expectedFail ?? null };
  }
  if (check.steps) return runSteps(check);
  const command = resolveCommand(check);
  if (!command) {
    return { id: check.id, ci: check.ci, ops: Boolean(check.ops), status: 'skip', skipReason: `npm script '${check.npm}' が未定義`, durationMs: 0, note: check.note, expectedFail: check.expectedFail ?? null };
  }
  // Windows では npm/npx の実体が .cmd のため shell 無しの spawnSync は ENOENT で即死する。
  // これを放置すると node 直起動の検査だけが走り、残り全部が 0.0s FAIL になる＝「偽赤」で
  // 誰も結果を読まなくなる（CLAUDE.md §9）。コマンドは内部固定でユーザー入力を含まないため
  // shell 経由で安全に起動できる。
  const r = await runCheckedCommand(command[0], command.slice(1), {
    cwd: ROOT, timeoutMs: check.timeout,
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
  });
  const { status, durationMs, monoMs, sleptMs, loadavg1 } = r;
  return {
    id: check.id, ci: check.ci, ops: Boolean(check.ops), status, exitCode: r.exitCode, durationMs,
    // 診断用: 単調時計の経過・寝ていた時間・開始時の負荷（壁時計の水増しを後から切り分ける）
    monoMs, sleptMs, loadavg1,
    ...(status === 'inconclusive' ? { inconclusiveReason: r.error ?? `exit ${r.exitCode}・停止疑い ${Math.round(sleptMs / 1000)} 秒（内側の検査不成立またはプロセス停止）` } : {}),
    stdoutTail: tail(r.stdout), stderrTail: tail(r.stderr), note: check.note,
    expectedFail: check.expectedFail ?? null,
    // 全文はここでしか手に入らない（tail 済みの文字列からは信号行を拾えない）
    excerpt: status === 'pass' ? '' : failureExcerpt(r.stdout, r.stderr),
  };
}

/**
 * 複数の手順を 1 検査として順に回す（DN-0805 で同じ対象を見る検査を束ねた）。1 つでも落ちたら fail、
 * fail が無く検査不成立があれば inconclusive、未定義の npm script は fail（束の中で黙って飛ばさない）。
 * 出力は手順ごとに見出しを付けて連結し、落ちた手順の名前を excerpt の先頭に出す。
 */
export async function runSteps(check) {
  const rank = { pass: 0, skip: 0, inconclusive: 1, timeout: 2, fail: 2 };
  let status = 'pass', exitCode = 0, durationMs = 0, stdout = '', stderr = '';
  const failedSteps = [];
  for (const step of check.steps) {
    const command = resolveCommand(step);
    let r;
    if (!command) r = { status: 'fail', exitCode: 1, durationMs: 0, stdout: '', stderr: `npm script '${step.npm}' が未定義` };
    else r = await runCheckedCommand(command[0], command.slice(1), { cwd: ROOT, timeoutMs: step.timeout ?? check.timeout, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
    durationMs += r.durationMs ?? 0;
    stdout += `\n=== ${step.label} (${r.status}) ===\n${r.stdout ?? ''}`;
    if (r.stderr) stderr += `\n=== ${step.label} ===\n${r.stderr}`;
    if (r.status !== 'pass') failedSteps.push({ label: step.label, status: r.status, out: failureExcerpt(r.stdout ?? '', r.stderr ?? '') });
    if ((rank[r.status] ?? 2) > rank[status]) { status = r.status; exitCode = r.exitCode ?? 1; }
  }
  return {
    id: check.id, ci: check.ci, ops: Boolean(check.ops), status, exitCode, durationMs,
    ...(status === 'inconclusive' ? { inconclusiveReason: `手順 ${failedSteps.map((f) => f.label).join('・')} が検査不成立` } : {}),
    stdoutTail: tail(stdout), stderrTail: tail(stderr), note: check.note,
    expectedFail: check.expectedFail ?? null,
    excerpt: status === 'pass' ? '' : failedSteps.map((f) => `[${f.label}: ${f.status}]\n${f.out}`).join('\n'),
  };
}

function censusSummary() {
  const c = readJsonOr(CENSUS, null);
  if (!c) return null;
  // build-quality-census.mjs の出力から薄層件数を拾う（スキーマ差異に頑健に）
  const flat = JSON.stringify(c);
  const thin = (flat.match(/"thin"/g) || []).length;
  return { hasCensus: true, thinMarkers: thin };
}

function buildMarkdown(results, meta) {
  const L = [];
  L.push('# 機械品質監査レポート (quality:audit)');
  L.push('');
  L.push(`- 生成: ${meta.stamp}`);
  L.push(`- モード: ${CI ? 'CI（厳格サブセット）' : OPS ? 'ops（運用アラート・毎日）' : WEEKLY ? 'weekly（運用アラート・土曜の週次）' : 'フル（report / ops 含む）'}`);
  const counts = results.reduce((a, r) => { a[r.status] = (a[r.status] || 0) + 1; return a; }, {});
  L.push(`- 結果: pass ${counts.pass || 0} / fail ${counts.fail || 0} / timeout ${counts.timeout || 0} / inconclusive ${counts.inconclusive || 0} / skip ${counts.skip || 0}`);
  L.push('');
  L.push('| チェック | 区分 | 状態 | 時間 | 備考 |');
  L.push('|---|---|---|---|---|');
  for (const r of results) {
    let badge = { pass: 'PASS', fail: '**FAIL**', timeout: '**TIMEOUT**', skip: 'skip', inconclusive: '*INCONCLUSIVE*' }[r.status];
    if (r.expectedFail && (r.status === 'fail' || r.status === 'timeout')) badge = 'EXPECTED';
    const sec = r.durationMs ? `${(r.durationMs / 1000).toFixed(1)}s` : '—';
    const memo = r.status === 'skip' ? (r.skipReason || '') : r.status === 'inconclusive' ? (r.inconclusiveReason || '') : (r.note || '');
    L.push(`| ${r.id} | ${r.ci ? 'ci' : r.ops ? 'ops' : 'report'} | ${badge} | ${sec} | ${memo} |`);
  }
  const failed = results.filter((r) => r.status === 'fail' || r.status === 'timeout');
  if (failed.length) {
    L.push('');
    L.push('## 失敗の詳細（stdout 末尾）');
    for (const r of failed) {
      L.push('');
      L.push(`### ${r.id} — ${r.status} (exit ${r.exitCode})`);
      L.push('```');
      L.push(r.excerpt || tail(r.stdoutTail, 20) || '(stdout 空)');
      if (r.stderrTail) { L.push('--- stderr ---'); L.push(tail(r.stderrTail, 10)); }
      L.push('```');
    }
  }
  if (meta.census) {
    L.push('');
    L.push('## census（薄層コンテンツの目安）');
    L.push(`- census.json あり。thin マーカー数（概算）: ${meta.census.thinMarkers}。詳細は quality-census 出力を参照。`);
  }
  L.push('');
  return L.join('\n');
}

export function githubFailureAnnotation(result) {
  const detail = String(result.excerpt || result.stderrTail || result.stdoutTail || '(出力なし)').slice(0, 4000);
  const message = `${result.id}: ${result.status} (exit ${result.exitCode})\n${detail}`;
  return '::error::' + message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
}

async function main() {
  const stamp = new Date().toISOString();
  const results = [];
  // 並列に実行し、結果の表示と集計は CHECKS の定義順に揃える（ログとレポートの並びを変えない）。
  // serial:true の検査は、共有ファイルを書くなど並列にすると壊れるもの。並列分が終わってから 1 本ずつ回す。
  const settled = new Array(CHECKS.length);
  const parallelIdx = CHECKS.map((c, i) => i).filter((i) => !CHECKS[i].serial);
  let next = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < parallelIdx.length) { const i = parallelIdx[next++]; settled[i] = await runCheck(CHECKS[i]); }
  }));
  for (let i = 0; i < CHECKS.length; i++) if (CHECKS[i].serial) settled[i] = await runCheck(CHECKS[i]);
  for (const res of settled) {
    if (res) {
      results.push(res);
      if (CI && process.env.GITHUB_ACTIONS === 'true' && ['fail', 'timeout'].includes(res.status)) {
        process.stderr.write(githubFailureAnnotation(res) + '\n');
      }
      const badge = { pass: 'PASS', fail: 'FAIL', timeout: 'TIMEOUT', skip: 'SKIP', inconclusive: 'INCONCLUSIVE' }[res.status];
      const sec = res.durationMs ? ` ${(res.durationMs / 1000).toFixed(1)}s` : '';
      process.stderr.write(`[${badge}] ${res.id}${sec}${res.skipReason ? ' — ' + res.skipReason : ''}\n`);
    }
  }
  const meta = { stamp, census: censusSummary() };
  const failed = results.filter((r) => r.status === 'fail' || r.status === 'timeout');

  if (!CI && !OPS && !WEEKLY) {
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(JSON_OUT, JSON.stringify({ generated_at: stamp, ci: CI, results, census: meta.census }, null, 2));
    writeFileSync(MD_OUT, buildMarkdown(results, meta));
    process.stderr.write(`\n[quality-audit] レポート: ${JSON_OUT} / ${MD_OUT}\n`);
  }
  if (EMIT_JSON) process.stdout.write(JSON.stringify({ results, failed: failed.map((f) => f.id) }, null, 2) + '\n');

  const summary = results.reduce((a, r) => { a[r.status] = (a[r.status] || 0) + 1; return a; }, {});
  process.stderr.write(`[quality-audit] pass ${summary.pass || 0} / fail ${summary.fail || 0} / timeout ${summary.timeout || 0} / inconclusive ${summary.inconclusive || 0} / skip ${summary.skip || 0}\n`);

  // 検査ゼロを PASS と呼ばない: --report-only で 1 件も実行できていないのは
  // 「FAIL なし」ではなく、CHECKS の ci フラグ構成が壊れたということ。
  if (REPORT_ONLY && results.length === 0) {
    process.stderr.write('[quality-audit] ✗ 検査不成立: ci:false の検査が 1 件も実行されなかった\n');
    process.exitCode = 2;
  } else if (REPORT_ONLY) {
    const part = partitionReportOnly(results);
    for (const r of part.expected) {
      // 集計からは外すが黙らせない: 件数（excerpt の末尾）と理由をログに残す＝「検査ゼロ」にしない
      process.stderr.write(`[EXPECTED] ${r.id} (exit ${r.exitCode}) — ${r.expectedFail}\n`);
      process.stderr.write(`  ${tail(r.excerpt, 2).replace(/\n/g, '\n  ') || '(出力なし)'}\n`);
    }
    for (const r of part.unexpected) {
      process.stderr.write(`\n--- ${r.id} — ${r.status} (exit ${r.exitCode}) ---\n`);
      process.stderr.write((r.excerpt || '(出力なし)') + '\n');
    }
    for (const r of part.unexpectedPass) {
      process.stderr.write(`\n--- ${r.id} — PASS なのに expectedFail が残っている ---\n`);
      process.stderr.write(`前提「${r.expectedFail}」が解消した。CHECKS から expectedFail を外して ci:true へ昇格すること。\n`);
    }
    if (part.unexpected.length || part.unexpectedPass.length) {
      const ids = [...part.unexpected, ...part.unexpectedPass].map((f) => f.id);
      process.stderr.write(`[quality-audit] report 区分の失敗: ${ids.join(', ')}\n`);
      process.exitCode = 1;
    }
  }

  // --ops / --weekly: 検査ゼロを PASS と呼ばない（ops フラグ・cadence の構成が壊れた）。FAIL は詳細を出して exit 1。
  const opsLabel = WEEKLY ? 'ops:true・cadence weekly' : 'ops:true（毎日）';
  if ((OPS || WEEKLY) && results.length === 0) {
    process.stderr.write(`[quality-audit] ✗ 検査不成立: ${opsLabel} の検査が 1 件も実行されなかった\n`);
    process.exitCode = 2;
  } else if ((OPS || WEEKLY) && failed.length) {
    for (const r of failed) {
      process.stderr.write(`\n--- ${r.id} — ${r.status} (exit ${r.exitCode}) ---\n`);
      process.stderr.write((r.excerpt || '(出力なし)') + '\n');
    }
    process.stderr.write(`[quality-audit] ${WEEKLY ? 'weekly' : 'ops'} 区分の失敗: ${failed.map((f) => f.id).join(', ')}\n`);
    process.exitCode = 1;
  }

  if (EXCEPT) process.stderr.write(`[quality-audit] --except で外した検査: ${EXCEPT.join(', ')}（別ジョブが回す）\n`);
  // 検査ゼロを PASS と呼ばない: --only で絞った結果 1 件も走らなければ、モードと id の組み合わせが誤り。
  if (CI && results.length === 0) {
    process.stderr.write('[quality-audit] ✗ 検査不成立: ci:true の検査が 1 件も実行されなかった\n');
    process.exitCode = 2;
  }

  if (CI && failed.length) {
    // --ci はレポートファイルを書かないので、ここで出さないとログに理由が残らない。
    for (const r of failed) {
      process.stderr.write(`\n--- ${r.id} — ${r.status} (exit ${r.exitCode}) ---\n`);
      process.stderr.write((r.excerpt || '(出力なし)') + '\n');
    }
    process.stderr.write(`[quality-audit] CI 失敗: ${failed.map((f) => f.id).join(', ')}\n`);
    // process.exit(1) だと stderr がパイプのとき直前の書き込みが捨てられる。
    process.exitCode = 1;
  }

  // 検査不成立（inconclusive）は fail/timeout とは別に数え、1 件でもあれば exit 2。緑にも赤にもしない（CLAUDE.md §9）。
  // A killed leaf check did not finish inspecting its targets; preserve that at aggregate boundaries.
  const timedOutChecks = results.filter((r) => r.status === 'timeout');
  if (timedOutChecks.length) {
    process.stderr.write(`[quality-audit] timeout ${timedOutChecks.length} 件は検査未完了（exit 2）\n`);
    process.exitCode = 2;
  }
  const inconclusive = results.filter((r) => r.status === 'inconclusive');
  if (inconclusive.length) {
    for (const r of inconclusive) process.stderr.write(`[INCONCLUSIVE] ${r.id}: ${r.inconclusiveReason}\n`);
    process.stderr.write(`[quality-audit] 検査不成立 ${inconclusive.length} 件（上記の取得失敗・プロセス停止を解消して再実行する）\n`);
    process.exitCode = 2;
  }
}

// import 時は実行しない（テストが partitionReportOnly を読めるようにする）。
const isMain = isCliEntry(import.meta.url);
if (isMain) main();
