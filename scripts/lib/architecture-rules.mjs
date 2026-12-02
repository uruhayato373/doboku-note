/**
 * architecture-rules.mjs — コードの層の向き・巨大ファイル・重複の判定基準（check-architecture と /code-audit の真実源）。
 *
 * 層の考え方（2026-12-02 時点の実測から決めた。理想形への作り直しではなく「今より崩さない」ための線）:
 *   - src/app（ページ）→ src/components（UI）→ src/lib（ドメイン・データ）の一方向。lib は UI を知らない
 *   - src/components/ui は原子層。機能別のコンポーネント（home・standards など）に依存しない
 *   - サイト（src）は管理画面（tools）を知らない。scripts はサイトの UI を知らない
 *   - src と管理画面から scripts を読むのは scripts/lib の部品だけ。CLI を import すると読み込みで実行が始まる
 */

/** 走査するルート（リポジトリ相対） */
export const ARCH_ROOTS = ['src', 'scripts', 'tools/admin-app/src'];

/**
 * 層の向きのルール。from と to はリポジトリ相対パスの判定。
 * allowDynamic: 動的 import は許す（遅延読み込みのための登録表など）
 */
export const LAYER_RULES = [
  {
    id: 'lib-to-ui',
    why: 'src/lib は UI（components・app）を知らない',
    from: (f) => f.startsWith('src/lib/'),
    to: (t) => t.startsWith('src/components/') || t.startsWith('src/app/'),
    allowDynamic: true,
  },
  {
    id: 'components-to-app',
    why: 'コンポーネントはページ（src/app）に依存しない',
    from: (f) => f.startsWith('src/components/'),
    to: (t) => t.startsWith('src/app/'),
  },
  {
    id: 'ui-to-feature',
    why: 'src/components/ui（原子層）は機能別のコンポーネントに依存しない',
    from: (f) => f.startsWith('src/components/ui/'),
    to: (t) => t.startsWith('src/components/') && !t.startsWith('src/components/ui/'),
  },
  {
    id: 'site-to-tools',
    why: 'サイト（src）は管理画面（tools）を知らない',
    from: (f) => f.startsWith('src/'),
    to: (t) => t.startsWith('tools/'),
  },
  {
    id: 'scripts-to-site-ui',
    why: 'scripts はサイトの UI（components・app）を読まない',
    from: (f) => f.startsWith('scripts/'),
    to: (t) => t.startsWith('src/components/') || t.startsWith('src/app/'),
  },
  {
    id: 'reads-script-cli',
    why: 'src と管理画面から読む scripts は scripts/lib の部品だけ（CLI は読み込みで実行が始まる）',
    from: (f) => f.startsWith('src/') || f.startsWith('tools/admin-app/'),
    to: (t) => t.startsWith('scripts/') && !t.startsWith('scripts/lib/') && /\.(m?[jt]sx?|cjs|mts)$/.test(t),
  },
];

/** これを超える行数のコードファイルを「巨大」とする */
export const LARGE_FILE_LINES = 600;

/** 重複とみなす連続行数（空行・コメント行・短い行を除いた後） */
export const DUP_WINDOW = 15;

/** 重複・巨大の対象から外すファイル（生成物・データの表・テストの仮データ） */
export const isGeneratedOrData = (f) =>
  /\/(generated|__generated__|fixtures)\//.test(f) || /\.generated\.(m?js|ts)$/.test(f) || /dataset-schemas/.test(f);

/**
 * /code-audit（Codex の意味監査）の領域。1 回の codex exec で読ませる単位。
 * 前回の監査から変更のない領域は読ませない（トークンを使わない）。
 */
export const AUDIT_AREAS = {
  components: { dirs: ['src/components'], focus: 'UI の層（ui＝原子層・layout・機能別）の切り方、同じ役割のコンポーネントの重複、表示とデータ取得の混在、props の肥大' },
  'site-core': { dirs: ['src/lib', 'src/app', 'src/hooks', 'src/config'], focus: 'ドメイン（資格・過去問・記事・商品）の境界、ページ（app）に漏れた業務ロジック、lib 内の同じ判定の別実装、データ取得の重複' },
  'scripts-lib': { dirs: ['scripts/lib'], focus: '同じ判定・同じ読み込みの別実装（共通部品に寄せるべきもの）、部品の責務の混在、似た名前の部品の重複、使われ方に対して過剰な抽象' },
  'scripts-checks': { dirs: ['scripts/checks'], focus: '検査どうしの重複（同じ対象を別の検査が見ている）、検査の中に書かれた判定で scripts/lib に寄せるべきもの、CLI と部品の分離' },
  admin: { dirs: ['tools/admin-app/src'], focus: '管理画面と本体（scripts・src）の境界、画面ごとの同じ集計の別実装、サーバーとクライアントの責務の混在' },
};
