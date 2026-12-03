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

/**
 * /code-audit --lens design（理想形との差分監査）の観点。四半期に 1 回、全体を読む。
 * 作り直しの提案はしない。理想形に対して「何が足りないか・どこが問題か」と、最小の次の一歩だけを出す。
 * ideal は Codex が比べる物差し（成熟度 0〜3 で採点する）。
 */
export const DESIGN_AREAS = {
  atomic: {
    dirs: ['src/components', 'tools/admin-app/src/components'],
    principle: 'アトミックデザイン',
    ideal: [
      'atoms（ボタン・バッジなど単機能）→ molecules → organisms → templates → pages の一方向で、下の層は上の層を知らない',
      '下の層（atoms・molecules）はデータ取得・ファイル読み込み・業務判定を持たず、props だけで描く（表示専用）',
      '同じ役割の部品は 1 つ（似たカード・似た表が機能ごとに別実装されていない）',
      'ディレクトリの切り方から層が読める（ui に機能の部品が混ざらない、機能のフォルダに汎用部品が埋もれない）',
    ],
  },
  domain: {
    dirs: ['src/lib', 'src/config', 'scripts/lib'],
    principle: 'ドメイン駆動設計',
    ideal: [
      '境界づけられたコンテキスト（資格・過去問・記事・商品カタログ・売上・各販売チャネル・計測）ごとにモジュールがまとまり、境界が読める',
      '1 つの概念の判定・計算は 1 か所（ドメインの規則が UI・CLI・検査に散らばらない）',
      'ユビキタス言語: 同じ概念に同じ名前（id・slug・productId・key などの呼び分けが揺れない）',
      '外部サービス（note・ココナラ・KDP・GA4・GSC）の形は腐敗防止層で変換し、ドメインの内側に生の API の形を持ち込まない',
      'ドメインのモデルが文字列の都度パース（正規表現・split）ではなく型と変換関数で表される',
    ],
  },
  dependency: {
    dirs: ['src', 'scripts', 'tools/admin-app/src'],
    principle: '依存性逆転・安定依存',
    ideal: [
      '依存は「不安定（よく変わる UI・CLI）→ 安定（ドメインの規則・型）」の向き。安定したモジュールほど多くから依存される',
      'ドメインの規則は I/O（fs・ネットワーク・子プロセス・環境変数）に直接依存せず、読み書きは境界の外（アダプタ）に置く',
      '外部サービスやストレージへの依存は抽象（関数の引数・インターフェース）越しで、テストで差し替えられる',
      'アプリ（サイト・管理画面）が CLI やスクリプトの内部に依存しない。共有するものは共有ライブラリに出す',
    ],
  },
};

/** 依存の集計の単位（モジュール）。src/components/ui・scripts/lib・tools/admin-app/src/lib のように 2〜3 階層で束ねる */
export function moduleOf(file) {
  const p = file.split('/');
  if (p[0] === 'tools') return p.slice(0, Math.min(p.length - 1, 4)).join('/');
  if (p[0] === 'src' && (p[1] === 'components' || p[1] === 'app')) return p.slice(0, Math.min(p.length - 1, 3)).join('/');
  if (p[0] === 'src') return p.slice(0, 2).join('/');
  if (p[0] === 'scripts') return p.slice(0, Math.min(p.length - 1, 2)).join('/') || 'scripts';
  return p[0];
}
