#!/usr/bin/env node
/**
 * pre-commit-ci-gates.mjs — CI の ci:true 検査のうち、develop 直 push で実際に赤を出してきた速いものを
 * staged の範囲で先に回す（pre-commit では scripts/pre-commit-mdx.mjs の先頭から runGates を呼ぶ）。
 *
 * コンテンツは PR を通らず develop へ直 push されるので、CI で初めて落ちると develop が赤いまま
 * 無関係な PR まで巻き込む（2026-09-30〜10-05 の develop push 200 回中 26 回が赤。
 * note-paid-cta 9 連続・katex-warnings 4 連続・x-review 1 回）。ここに置くのは手元で数秒の検査だけ。
 * products（商品の正本 config/products.json と、その写し・生成物）は 2026-10-06 に足した（記事の price を手で直すと正本とずれる）。
 * unit-tests の全量（手元 286 秒）は CI に残し、ここでは staged に関係する速いテストだけを回す（UNIT_TEST_RULES・DN-0790）。generated-indexes（全量 62 秒・Windows では検査不成立）も全量は CI に残し、
 * ここでは note 記事カタログ（.claude/state/note-published.json・0.5 秒）だけを見る（2026-10-06 に note の題名変更と
 * 下書きの追加で作り直しを忘れ、develop を 2 回赤くした）。
 *
 * 検査の id は scripts/ops/quality-audit.mjs の CHECKS と同じ名前にする（CI で同じものが全量で走る）。
 *
 * npm run pre-commit:ci-gates — CI（quality:audit:ci）の速い検査を staged の範囲で先に回す（katex-warnings＝staged の MDX だけ・note-paid-cta・x-review・products〔商品の正本と記事・掲載文・生成物〕は該当パスを stage したときだけ全量）。note の原稿・note-magazines.ts・収録の期待値を stage したときは generated-indexes のうち note 記事カタログだけを回す（`build-note-published-index.mjs --check --staged`＝作り直し漏れと stage 漏れ）。pre-commit では pre-commit-mdx.mjs の先頭が呼ぶ（フック本体を変えると共有フックの入れ直しが要るため相乗り）。develop 直 push で CI を赤くしてきた検査を手元で止めるためのもので、unit-tests と generated-indexes の残り（refresh-indexes 全体）は遅いので CI に残す
 */
import { execFileSync, spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { datasetDir, datasetPath } from './lib/datasets.mjs';
import { indexSnapshot } from './lib/index-snapshot.mjs';
import { runPool } from './lib/worker-pool.mjs';
import { isCliEntry } from './lib/cli-run.mjs';

/** スクリプト・ワークフロー・スキル・管理画面のコード（サイトの src/ は CI の全量に任せる） */
const CODE_FILE = /^(scripts|tools|\.claude\/(scripts|workflows|skills|hooks))\/.+\.(mjs|cjs|js|ts|tsx)$/;

/**
 * staged のパス → 先に回す unit-tests のファイル。CI の unit-tests の全量（手元 286 秒）は回さず、実データを読んで
 * コンテンツや台帳の追加で落ちるテストだけを拾う。各行の回数は 09-14〜10-20 に develop の CI で落ちた回数（DN-0790）。
 */
export const UNIT_TEST_RULES = [
  // スクリプトの書き方の規約（git の同期呼び出しの maxBuffer・パスを列挙する git の core.quotepath=false・読む環境変数の .env.example）。
  // 2026-10-10 に新しいスクリプトがこの 2 つのテストで CI で初めて落ちた（#951・#953）。全量の走査で手元 1 秒弱
  { match: (f) => CODE_FILE.test(f), tests: ['tests/git-exec-maxbuffer.test.mjs', 'tests/env-example.test.mjs'] },
  // 共通部品の写し・readJson の写しのラチェット（scripts・.claude・tools・tests を走査する）。tests の変更でも回す
  // （2026-10-21 の #1167 でテストの中の自前の escapeRegExp が CI で初めて落ちた・手元 1 秒）
  { match: (f) => CODE_FILE.test(f) || /^tests\/.+\.m?js$/.test(f), tests: ['tests/script-helpers-ratchet.test.mjs', 'tests/read-json-ratchet.test.mjs'] },
  // 公的基準の章を足すと、章の OGP の退避台帳と孤児判定が落ちる（31 回・手元 5 秒）
  { match: (f) => f.startsWith('content/site/standards-articles/') || f === datasetPath('config.asset-storage'), tests: ['tests/standards-ogp-guards.test.mjs'] },
  // note 記事を足すと、カバーの分類・テーマの分類・マガジンのラベルの分類が落ちる（12 回・12 回・7 回）
  { match: (f) => /^content\/note\/.+\/article(-[^/]+)?\.md$/i.test(f), tests: ['tests/note-cover-category.test.mjs', 'tests/content-theme.test.mjs', 'tests/magazine-membership.test.mjs'] },
  // サイト記事を足すと、転職記事の柱分類（10 回・10 回）と横断トピックの配線（7 回）が落ちる
  { match: (f) => /^content\/site\/.+\.mdx$/.test(f), tests: ['tests/career-funnel-report.test.mjs', 'tests/career-pathways.test.mjs'] },
  // 展開の判断材料・シリーズ企画の実データ（8 回・8 回）
  { match: (f) => ['config.market-scan', 'config.competitors', 'config.product-lineup', 'config.qualification-registry', 'note.sales', 'coconala.orders'].map((id) => datasetPath(id)).includes(f), tests: ['tests/qualification-market.test.mjs'] },
  // 資格を足すと、色（パレット）の対応が落ちる（2026-11-25 に中小企業診断士の登録で develop が赤くなった・DN-0998）
  { match: (f) => f === datasetPath('config.qualification-registry'), tests: ['tests/qualification-keys.test.mjs'] },
  { match: (f) => ['config.competitor-positions', 'config.competitors', 'config.market-scan'].map((id) => datasetPath(id)).includes(f), tests: ['tests/competitor-positions.test.mjs'] },
  { match: (f) => [datasetPath('config.content-series'), datasetPath('config.content-series-basis')].includes(f), tests: ['tests/content-series.test.mjs'] },
  // 通常動画の台本・メタデータ（8 回）
  { match: (f) => f.startsWith('content/sns/video-packs/') || f === datasetPath('config.youtube-production-disclosure'), tests: ['tests/youtube-authority-metadata.test.mjs'] },
  // 設定・記録の JSON の型の実データ（ココナラの返信期限・受注の写し・GSC の取得結果など 6〜5 回。手元 3 秒）
  { match: (f) => /^(config|data)\/.+\.json$/.test(f), tests: ['tests/dataset-schemas.test.mjs', 'tests/dataset-schemas-search.test.mjs'] },
  // docs の backlog 参照（30 回）。別セッションがカードを閉じて参照が切れる分は CI に残る（DN-0791）
  { match: (f) => /^docs\/.+\.md$/.test(f) || f === '.claude/todo/backlog.md', tests: ['tests/project-task-refs.test.mjs'] },
];

/**
 * staged のファイルに当たるテスト（重複なし・規則の順）。staged のテストファイル自身も回す
 * （2026-10-27 に構文エラーのテストがそのまま commit された。規則はテストを選ぶだけで、変えたテスト自身は回していなかった）
 */
export function unitTestsFor(files) {
  const ownTests = files.filter((f) => /^tests\/[^/]+\.test\.mjs$/.test(f));
  return [...new Set([...UNIT_TEST_RULES.filter((r) => files.some((f) => r.match(f))).flatMap((r) => r.tests), ...ownTests])];
}

export const GATES = [
  {
    id: 'katex-warnings',
    match: (f) => /^content\/site\/.+\.mdx$/.test(f),
    // 1 ファイル 1 秒弱。staged の MDX だけを渡す
    cmd: (files) => ['node', 'scripts/checks/audit-katex-warnings.mjs', '--strict', ...files],
  },
  {
    id: 'note-paid-cta',
    match: (f) => f.startsWith('content/note/') || f === datasetPath('config.note-funnel'),
    // ファイル指定が無いので全量（手元 6 秒）
    cmd: () => ['node', 'scripts/note/wire-note-paid-cta.mjs', '--check'],
  },
  {
    id: 'search-improvements',
    // 検索改善の実験とカードの結び付き（実験台帳・backlog・dispatch-log・検索キーワード戦略の設定）。全量で 1 秒
    match: (f) => [datasetPath('business.experiments'), datasetPath('config.search-strategy'), datasetPath('state.dispatch-log'), '.claude/todo/backlog.md'].includes(f),
    cmd: () => ['node', 'scripts/checks/check-search-improvements.mjs'],
  },
  {
    id: 'products',
    // 商品の正本（全チャネル・記事の単品価格）と、その写し・生成物（記事の price・掲載文・note-magazines.ts・coconala-services.ts）
    match: (f) =>
      f === datasetPath('config.products') ||
      /^content\/note\/.+\/(article(-[^/]+)?\.md|note掲載文\.txt)$/.test(f) ||
      ['src/lib/note-magazines.ts', 'src/lib/coconala-services.ts'].includes(f),
    // ファイル指定が無いので全量（手元 7 秒）
    cmd: () => ['node', 'scripts/checks/check-products.mjs'],
  },
  {
    id: 'affiliate-placements',
    // 転職アフィリエイトの配置ルールと、それが突き合わせる正本（案件・広告リンク・面の語彙・カテゴリ・実験・素材・MDX の手書きカード）
    match: (f) =>
      [
        datasetPath('config.affiliate-placements'),
        datasetPath('config.affiliate-mats'),
        datasetPath('config.cta-placements'),
        datasetPath('affiliate.catalog'),
        datasetPath('business.experiments'),
        'src/config/categories.json',
        'src/config/affiliate-creatives.ts',
      ].includes(f) || /^content\/site\/.+\.mdx$/.test(f),
    // ファイル指定が無いので全量（手元 1 秒・MDX 1,350 件の走査込み）。MDX は手書きの <CareerAffiliate> がルールに覆われているかを見る
    cmd: () => ['node', 'scripts/checks/check-affiliate-placements.mjs'],
  },
  {
    id: 'image-assets',
    // 記事の画像（図の SVG・写真）のサイズ上限と危険なファイル名。2026-10-09 に書籍の網羅の展開で、10KB を超えた図 2 枚が CI で初めて落ち develop を赤くした
    match: (f) => /^content\/site\/.+\/img\/[^/]+\.(svg|png|jpe?g|webp)$/i.test(f),
    // 全量（手元 1 秒）。新規の超過と増えた超過だけを止める（既存は baseline）
    cmd: () => ['node', 'scripts/checks/check-image-assets.mjs', '--ci'],
  },
  {
    id: 'keiken-answer-split',
    // 1級・2級の経験記述の解答欄の割り振り。2026-10-09 に書籍の網羅の展開で足した 1 文が CI で初めて落ち develop を赤くした（DN-0615）
    match: (f) => /^content\/(site\/civil-construction-[12]\/.+\.mdx|note\/.+\/article(-[^/]+)?\.md|kindle\/.+\.md)$/.test(f),
    // 全量（手元 3 秒）
    cmd: () => ['node', 'scripts/checks/check-keiken-answer-split.mjs'],
  },
  {
    id: 'unit-tests',
    // CI の unit-tests のうち、staged に関係する速いテストだけ（全テストは CI）。何を回すかは UNIT_TEST_RULES
    match: (f) => UNIT_TEST_RULES.some((r) => r.match(f)),
    cmd: (files) => ['node', '--test', ...unitTestsFor(files)],
    // テストは一時リポジトリで git を走らせる。commit 中の GIT_INDEX_FILE を引き継ぐと、テストの git add が
    // commit 用の index を書き換える（2026-10-27・todo-add.test.mjs で 17,802 件が 2 件に置き換わった）
    isolateGit: true,
  },
  {
    id: 'media-references',
    // content/sns の文書（json・md・txt）が指す .tmp/media/ の素材が Drive の台帳にあるか。CI にだけあり、pop-image.json の参照の欠けで赤くなった。全量で手元 1 秒前後
    match: (f) => /^content\/sns\/.+\.(json|md|txt)$/.test(f),
    cmd: () => ['node', 'scripts/checks/check-media-references.mjs'],
    indexRoot: true,
  },
  {
    id: 'admin-pages',
    // 管理画面のページを足す・消すときの台帳との照合。全量で 0.2 秒
    match: (f) => /^tools\/admin-app\/src\/app\/.*\/(page\.tsx|route\.ts)$/.test(f) || f === datasetPath('config.admin-pages'),
    cmd: () => ['node', 'scripts/checks/check-admin-pages.mjs'],
  },
  {
    id: 'agent-config',
    // .claude/config/ の JSON の型。基準値に項目を足して型を直し忘れると CI で初めて落ちた（2026-11-06・PR #1424）。全量で 0.3 秒
    match: (f) => /^\.claude\/config\/[^/]+\.json$/.test(f) || f === 'scripts/lib/dataset-schemas-agent-config.mjs',
    cmd: () => ['node', 'scripts/checks/check-agent-config.mjs'],
  },
  {
    id: 'knip-ratchet',
    // 使われていないファイル・export の増加。2026-10-10 に .claude/workflows/ の 2 本が CI で初めて落ちた（#953）。手元 4 秒
    match: (f) => CODE_FILE.test(f),
    cmd: () => ['node', 'scripts/checks/check-knip-ratchet.mjs'],
  },
  {
    id: 'architecture',
    // 層の向き・循環参照・巨大ファイル・重複コードの新規分（2026-12-02・/code-audit の層 1）。サイトの src も見る。手元 0.5 秒
    match: (f) => CODE_FILE.test(f) || /^src\/.+\.(mjs|cjs|js|ts|tsx)$/.test(f),
    cmd: () => ['node', 'scripts/checks/check-architecture.mjs'],
  },
  // ---- 2026-10-20 に足した台帳・配線の整合（DN-0790）。09-14〜10-20 に develop の CI を赤くした回数（失敗した実行の数）を
  // 添える。どれも全量で手元 1 秒前後なので、ファイル指定なしで回す。
  {
    id: 'content-series',
    // シリーズ企画の台帳と骨子・記事の実在（8 回）
    match: (f) => [datasetPath('config.content-series'), datasetPath('config.content-series-basis')].includes(f) || f.startsWith('content/sources/series/') || /^content\/site\/.+\.mdx$/.test(f),
    cmd: () => ['node', 'scripts/checks/check-content-series.mjs'],
  },
  {
    id: 'competitor-positions',
    // 資格ごとの競合の立ち位置（台帳と、その読み元）
    match: (f) => ['config.competitor-positions', 'config.competitors', 'config.market-scan', 'config.channel-annual-plan'].map((id) => datasetPath(id)).includes(f),
    cmd: () => ['node', 'scripts/checks/check-competitor-positions.mjs'],
  },
  {
    id: 'qualification-market',
    // 展開の判断材料（市場スキャン・競合・売上と受注の資格への分類）（8 回）
    match: (f) => ['config.market-scan', 'config.competitors', 'config.product-lineup', 'config.qualification-registry', 'note.sales', 'coconala.orders'].map((id) => datasetPath(id)).includes(f),
    cmd: () => ['node', 'scripts/checks/check-qualification-market.mjs'],
  },
  {
    id: 'topic-wiring',
    // 横断トピックの記事の配線（7 回）
    match: (f) => /^content\/site\/.+\.mdx$/.test(f) || f === 'src/config/topics.json',
    cmd: () => ['node', 'scripts/checks/check-topic-wiring.mjs'],
  },
  {
    id: 'review-wiring',
    // 週次・月次レビューのスキルが実行するコマンドと配線の正本（6 回）
    match: (f) => f === '.claude/config/review-wiring.json' || /^\.claude\/skills\/(weekly|monthly)-review\//.test(f) || f === 'package.json',
    cmd: () => ['node', 'scripts/checks/check-review-wiring.mjs'],
  },
  {
    id: 'gate-parity',
    // check-* の npm script が quality-audit か pre-commit のどちらかに結ばれているか（5 回）
    match: (f) => ['package.json', 'scripts/ops/quality-audit.mjs', 'scripts/lib/pre-commit-steps.mjs', '.claude/config/gate-parity-baseline.json'].includes(f),
    cmd: () => ['node', 'scripts/checks/check-gate-parity.mjs', '--ci'],
  },
  {
    id: 'domains',
    // 領域の正本と、スキル・エージェントの domain・文書の割り当て・管理画面の画面（4 回）
    match: (f) => [datasetPath('config.domains'), datasetPath('config.annual-roadmap')].includes(f) || /^\.claude\/(skills\/.+\/SKILL|agents\/[^/]+|knowledge\/reference\/[^/]+)\.md$/.test(f) || /^docs\/.+\.md$/.test(f) || /^tools\/admin-app\/src\/app\/.+\/page\.tsx$/.test(f),
    cmd: () => ['node', 'scripts/checks/check-domains.mjs'],
  },
  {
    id: 'orphan-ogp',
    // 公的基準の章を消したのに OGP の退避台帳に残る（34 回・10/16 の章の削除 1 件で 30 回）。全量で手元 1 秒弱
    match: (f) => f.startsWith('content/site/standards-articles/') || f === datasetPath('config.asset-storage'),
    cmd: () => ['node', 'scripts/checks/check-orphan-ogp.mjs'],
  },
  {
    id: 'generated-indexes',
    // note 記事カタログの入力（記事の frontmatter・マガジンの正本の生成物・収録の期待値）。カタログ以外の生成物は CI の全量に任せる
    match: (f) =>
      /^content\/note\/.+\/article(-[^/]+)?\.md$/i.test(f) ||
      f === 'src/lib/note-magazines.ts' ||
      f === datasetPath('config.note-magazine-membership'),
    cmd: () => ['node', 'scripts/build/build-note-published-index.mjs', '--check', '--staged'],
  },
  {
    id: 'generated-indexes',
    // 1級・2級土木の過去問 MDX から作る演習データ（src/config/civil-{1,2}-exam-questions.json）。MDX だけ直して作り直しを忘れ、
    // 2026-11-24 に develop が 3 回赤くなった（DN-0998）。全量の refresh-indexes は CI に残し、ここはパーサ 2 本（0.4 秒）だけ
    match: (f) => /^content\/site\/civil-construction-[12]\/.+\/article\.mdx$/.test(f) || /^src\/config\/civil-[12]-exam-questions\.json$/.test(f),
    cmd: () => ['node', 'scripts/checks/check-exam-question-data-fresh.mjs'],
  },
  {
    id: 'kindle-prices',
    // spec.price と catalog.priceJpy（config/products.json）の一致。2026-11-24 に e-01 の spec だけ 1,650 へ上げて CI が赤くなった。全量 0.2 秒
    match: (f) => /^content\/kindle\/books\/[^/]+\/spec\.json$/.test(f) || f === datasetPath('config.products'),
    cmd: () => ['node', 'scripts/checks/check-kindle-prices.mjs'],
  },
  {
    id: 'dispatch-log',
    // dispatch-log.json の id・at・outcome・不具合の prevention。2026-11-23 に台帳の棚卸しの commit が通って CI が赤くなった。全量 0.2 秒
    match: (f) => f === datasetPath('state.dispatch-log'),
    cmd: () => ['node', 'scripts/checks/check-dispatch-log.mjs'],
  },
  // ---- 2026-11-25 に足した動画の台帳と表紙（DN-0998）。11/24〜25 の develop の失敗 12 回のうち content-registry 7・
  // youtube-covers 3・youtube-cover-handoff 2 で、どれも動画パックと台帳の直 push で CI に初めて出た。外部通信なし・全量で各 0.5 秒
  {
    id: 'content-registry',
    // 台帳と制作入力の食い違い（R12 など）。比較元（REGISTRY_BASE）は CI だけが用意するので、手元は形と整合だけを見る
    match: (f) => f.startsWith('content/registry/') || f.startsWith('content/sns/video-packs/'),
    cmd: () => ['node', 'scripts/checks/check-content-registry.mjs'],
    indexRoot: true,
  },
  {
    id: 'youtube-covers',
    // 表紙の設計と、投稿へ進んだ通常動画の採用画像の一致
    match: (f) => f.startsWith('content/sns/video-packs/') || f.startsWith(`${datasetDir('registry.youtube')}/`),
    cmd: () => ['node', 'scripts/checks/check-youtube-covers.mjs'],
    indexRoot: true,
  },
  {
    id: 'youtube-cover-handoff',
    // 採用した表紙の Drive のファイル ID と読み戻しの検証（台帳だけを見る）
    match: (f) =>
      f.startsWith('content/sns/video-packs/') ||
      f.startsWith(`${datasetDir('registry.youtube')}/`) ||
      f === datasetPath('state.drive-manifest'),
    cmd: () => ['node', 'scripts/checks/check-youtube-cover-handoff.mjs'],
    indexRoot: true,
  },
];

/** staged のファイル一覧から、回す検査とその対象ファイルを決める */
export function planGates(stagedFiles) {
  return GATES.map((g) => ({ ...g, files: stagedFiles.filter(g.match) })).filter((g) => g.files.length > 0);
}

function stagedFiles() {
  const out = execFileSync('git', ['-c', 'core.quotepath=false', 'diff', '--cached', '--name-only', '-z', '--diff-filter=ACMR'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return out.split('\0').filter(Boolean);
}

/** git が hook に渡す、リポジトリと index を固定する変数。テストの子プロセスからは外す。 */
const HOOK_GIT_ENV = ['GIT_INDEX_FILE', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_PREFIX', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES'];

/** 検査を起動するときの環境変数（isolateGit の検査は hook の git の変数を外す）。 */
export function gateEnv(gate, env = process.env) {
  if (!gate.isolateGit) return env;
  const out = { ...env };
  for (const k of HOOK_GIT_ENV) delete out[k];
  return out;
}

/**
 * staged に応じた検査を回し、落ちた検査の id を返す。
 * pre-commit からは scripts/pre-commit-mdx.mjs が呼ぶ（フック本体を変えると共有フックの入れ直しが
 * 全ワークツリー・Mac に要るので、毎回呼ばれている既存スクリプトに相乗りする）。
 */
/**
 * 失敗した検査の出力から、落ちたテストの行（TAP の `not ok`）とその直後の理由を抜き出す。
 * 末尾 25 行だけだと、テストが多いと落ちた行が切れて読めない（2026-11-06 の fetch-metrics の publish で原因が追えなかった・DN-1043）。
 */
export function failureLines(output, context = 4) {
  const lines = output.split('\n');
  const picked = [];
  // node:test の既定の reporter は spec（✖ failing tests: の節に assert の差分が全部出る）。TAP の `not ok` だけだと
  // 落ちた行が拾えず、末尾 25 行に差分（unclassified の一覧）が入らなかった（DN-1303）。差分は長いので 80 行まで
  const specAt = lines.findIndex((line) => /^✖ failing tests:/.test(line));
  if (specAt >= 0) picked.push(...lines.slice(specAt, specAt + 80));
  lines.forEach((line, i) => {
    if (/^\s*not ok \d+/.test(line)) picked.push(...lines.slice(i, i + 1 + context));
  });
  return picked;
}

/** 同時に走らせる検査の数。上限は quality-audit（scripts/ops/quality-audit.mjs）と同じ 4 */
export const GATE_CONCURRENCY = Math.min(4, availableParallelism());

/** 検査を 1 本起動し、終了コードと出力（stdout と stderr）を返す。起動できなければ失敗として返す */
function spawnGate(gate) {
  const [bin, ...args] = gate.cmd(gate.files);
  return new Promise((done) => {
    const child = spawn(bin, args, { shell: false, env: gateEnv(gate) });
    let out = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8');
      stream.on('data', (chunk) => { out += chunk; });
    }
    child.on('error', (e) => done({ status: 1, out: `${out}${e.message}\n` }));
    child.on('close', (status) => done({ status: status ?? 1, out }));
  });
}

/**
 * 並行で回して、計画の順に結果を返す（並行の実行は scripts/lib/worker-pool.mjs。exec を差し替えてテストできる）。
 * 検査は互いの出力を使わず、どれもリポジトリを読むだけ。直列だと所要時間が足し算になる
 * （記事 1 本の commit で 6 検査・合計 18.2 秒、最長の 1 本は 6.1 秒。会社 PC・2026-11-13・DN-1141）。
 */
export async function runPlan(plan, { exec = spawnGate, concurrency = GATE_CONCURRENCY } = {}) {
  // 単体テスト（unit-tests）だけは作業ツリーに一時ファイルを書く（孤児 OGP の検出テストが `__test-orphan__/ogp.png` を作って消す）。
  // ほかの検査と同時に走らせると orphan-ogp がその一時ファイルを拾って落ちる（2026-11-15・基準書の生成物の commit で 3 回連続）。
  // 読むだけの検査を先に並行で回し、書く検査は後から回す。結果は plan の順に戻す。
  const writes = (gate) => gate.id === 'unit-tests';
  const order = [...plan.filter((g) => !writes(g)), ...plan.filter(writes)];
  const readers = await runPool(order.filter((g) => !writes(g)), concurrency, exec);
  const writers = await runPool(order.filter(writes), 1, exec);
  const byGate = new Map(order.map((g, i) => [g, [...readers, ...writers][i]]));
  const settled = plan.map((g) => byGate.get(g));
  // 起動が投げた検査も失敗として数える（通ったことにしない）
  return settled.map((r) => (r.ok ? r.value : { status: 1, out: `${r.error?.stack ?? r.error}\n` }));
}

export async function runGates(staged = stagedFiles()) {
  const plan = planGates(staged);
  // 全作品を見る動画の検査は、作業コピーでなくコミットされる中身で回す（並べて作っているほかの作品の途中で止めない・DN-1571）
  const snapshot = plan.some((g) => g.indexRoot) ? indexSnapshot(process.cwd()) : null;
  let results;
  try {
    results = await runPlan(plan.map((g) => (g.indexRoot ? { ...g, cmd: (files) => [...g.cmd(files), '--root', snapshot.root] } : g)));
  } finally { snapshot?.done(); }
  const failed = [];
  // 出力は計画の順に出す（並行で終わった順に混ぜない）
  for (const [i, g] of plan.entries()) {
    const { status, out } = results[i];
    if (status !== 0) {
      failed.push(g.id);
      const failures = failureLines(out);
      if (failures.length) process.stdout.write(`[pre-commit-ci-gates] ${g.id} の落ちたテスト:\n${failures.join('\n')}\n`);
      process.stdout.write(out.split('\n').slice(-25).join('\n') + '\n');
    }
  }
  if (plan.length > 0) {
    const ran = plan.map((g) => `${g.id}(${g.files.length})`).join(' ');
    console.log(`[pre-commit-ci-gates] staged ${staged.length} ファイル / 実行 ${plan.length} 検査: ${ran} / 失敗 ${failed.length}`);
  }
  if (failed.length) {
    console.log(`[pre-commit-ci-gates] CI（quality:audit:ci）で落ちる違反がある: ${failed.join(', ')}。直してから commit する`);
  }
  return failed;
}

if (isCliEntry(import.meta.url)) {
  const staged = stagedFiles();
  const failed = await runGates(staged);
  if (planGates(staged).length === 0) console.log(`[pre-commit-ci-gates] staged ${staged.length} ファイル / 該当する検査なし`);
  process.exitCode = failed.length ? 1 : 0;
}
