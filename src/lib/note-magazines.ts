import { withNoteUtm } from './note-utm';

/**
 * note 有料マガジン・単品の定義（サイトが読む形）
 *
 * 正本は config/products.json（全チャネルの全商品を 1 ファイル・DN-0492）。下の MAGAZINES_RAW の中身は
 * 資格ごとの `<generated:products …>` ブロックで、`npm run product -- gen` が正本から書く（手で直さない・
 * `npm run check-products` が止める）。page.tsx と magazine-placement.ts から参照される。
 *
 * 運営者作業フロー (新マガジン公開時):
 * 1. note 上で記事/マガジンを公開し URL を取得
 * 2. `npm run product -- set <id> catalog.noteUrl '"https://note.com/…"'` と `set <id> catalog.published true`
 * 3. `npm run product -- gen` → commit → デプロイ後、対応する slug ページに CTA が自動表示される
 *
 * note 公開前は published: false にしておけば防御的に非表示。
 */

export interface NoteMagazine {
  readonly id: string;
  readonly published: boolean;
  readonly noteUrl: string;
  /** 資格（qualification-registry の資格 id か group id）。正本は config/products.json。サイトのブランドはこれで決まる（exam-brand.ts） */
  readonly qualification: string;
  /** 年度・科目が収録範囲と一致する記事slugの正規表現。個別配線が無い場合の既定CTA。 */
  readonly pageMatch?: string;
  /**
   * サイト CTA の着地先 URL（省略時は noteUrl）。
   * 有料マガジンへ直接送る代わりに、無料の索引/案内記事など摩擦の低い front-door へ
   * 着地させたいときに設定する。noteUrl はマガジン SoT（verify-note-magazines が /m/ で照合）
   * のため不変で、着地先だけをこの field で分離する。
   */
  readonly landingUrl?: string;
  /** note からマガジンを削除して販売を終えた日（YYYY-MM-DD）。管理画面の台帳では「終了」として既定で隠す */
  readonly retiredAt?: string;
  /** サイトの CTA・note のもくじから外した日（YYYY-MM-DD）。note では販売を続け、購入者は読める。getMagazine() は null を返す */
  readonly shelvedAt?: string;
  /**
   * note 上のマガジン名（公開ページの題名そのもの）。title はサイト CTA 用の説明的な題名で、note とは一致させない。
   * noteUrl が記事（/n/）の単品 SKU には書かない（題名の正本は記事原稿の frontmatter title。二重に持たない）。
   * 公開中は必須（verify-note-magazines が note と照合し、無い・違うと題名ドリフトとして出す）。管理画面の台帳はこれを出す。
   */
  readonly noteTitle?: string;
  readonly title: string;
  readonly description: string;
  /** CTA タイル用の短縮タイトル (省略時は title を使用) */
  readonly shortTitle?: string;
  /** サイドバー/インライン CTA 用の短縮説明 (省略時は description を使用) */
  readonly shortDescription?: string;
  readonly price?: string;
  readonly badge: string;
  /**
   * ヒーロー CTA（MagazineHeroCta）の商品別出し分け。焼き込みバナーを作らずに
   * 「商品ごとに刺さる CTA」を出すための 3 点セット（全て任意・省略時フォールバック）。
   * - ctaCatch: バナー見出しのキャッチコピー（読者の課題を突く 1 文）。省略時 shortTitle ?? title
   * - ctaButton: ボタン文言（動詞で終える）。省略時「note で詳しく見る」
   * - ctaPose: マスコットのポーズ。省略時 pointing
   *   pointing=論点提示・good-sign=完成/合格訴求・smile=伴走/入門
   *
   * ctaPose の許可値の真実源は `config/character-poses.json` の `siteCta: true`
   * （型に literal が要るためここに union を書くが、増やすときは manifest → webp 生成 → 本 union の順）。
   * 三者の整合（manifest ⇔ public/images/character/avatar-{pose}.webp ⇔ 本 union）は
   * `npm run check-character-avatars` が gate する＝union だけ広げると本番でアバターが 404 になるため。
   */
  readonly ctaCatch?: string;
  readonly ctaButton?: string;
  readonly ctaPose?: 'pointing' | 'good-sign' | 'smile';
}
// 注: 画像（imageUrl / sidebarImageUrl）は 2026-07 に廃止。CTA タイルは資格別ブランド背景
//     （exam-brand.ts の cta-bg イラスト）＋ HTML 文字でデータ駆動する（マガジン追加時の画像生成が不要）。

/**
 * 命名規約 (id):
 * - tankan-reading-guide: 5管理 精読ガイド (既公開、価格非表示)
 * - essay-{persona}-magazine: 模範論文 ペルソナ別 5年分マガジン (公開準備中)
 *
 * 新マガジン追加時の配線チェックリスト（capability ドリフト再発防止・2026-07-01 / 画像廃止 2026-07-06）:
 *   本エントリ追加だけでは依存する実行系に配線されない。新マガジンを足したら:
 *   1. サイト表示用の画像は不要（CTA タイルは exam-brand.ts の資格別 cta-bg 背景＋ HTML 文字で
 *      データ駆動）。examKeyOf が id 接頭辞から資格を推定できることだけ確認（新接頭辞なら
 *      exam-brand.ts に追記）。※note 公開時のマガジンヘッダー _cover.png は別工程で
 *      generate-magazine-covers.mjs が生成（note-magazine-cover.mjs がアップロード）。
 *   2. 売上記録: config/sales-product-map.json の productId マッピング表に追加
 *   3. keiken 系（施工経験記述）なら: scripts/content/keiken-charcount.mjs の探索フィルタに dir 判別語を追加
 *      （check-magazine-wiring.mjs が pre-commit で漏れを機械検知する）
 *   4. Generator/Evaluator の対応型: .claude/agents/essay-writer.md 等の型リスト＋agents-registry.md
 *   5. 変更後は /doc-sync を1回回して prose 陳腐化を点検（CLAUDE.md §8）
 */
const MAGAZINES_RAW = {
  // <generated:products pe-comprehensive-management> config/products.json から生成（npm run product -- gen）。手で直さない
  // 2026-06-15 に9ペルソナ63記事＋精読6記事を収録し note 上で122記事に拡張
  // （note-magazine-add + note-edit-magazine、API実体検証済）。
  // 価格は 2026-06-20 に ¥9,800 へ改定（旧 ¥14,800）。単品合計¥44,640相当（約78%OFF）。
  // 決定: 総監マガジン構成_決定2026.md §3-2 ＋ 2026-06-15 追補。
  // 2026-11-30 運営者の判断で ¥9,800 → ¥12,800（技術士の価格の見直し・EXP-069）
  // 2026-12-24 運営者の承認で R9予想6本を収録し、題名・説明文を更新（価格は据え置き）
  'essay-complete-pack': {
    id: 'essay-complete-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m171222175fac',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監 記述式 完全パック｜21ペルソナ229記事',
    title: '技術士 総監 記述式 完全パック｜21ペルソナ229記事',
    description: '型・国家施策・R9・R8予想演習・21ペルソナの模範論文（受注者11＋自治体10）・精読・7日間の練習帳・択一過去問PDFを収録した全229記事。土質基礎・上下水道コンサル・維持更新施工・鋼コン・トンネル・道路舗装施工・上下水道施工の7ペルソナは令和3〜7年度を各年A・B案で収録。既存14ペルソナとは収録年度が異なります。口頭試験対策は別売です。',
    shortTitle: '記述式 完全パック',
    shortDescription: '型×設問3×予想×全21ペルソナ模範論文＋精読＋練習帳＋択一PDFの全229記事。総監対策の決定版バンドル。',
    price: '¥12,800',
    badge: 'note 限定',
    ctaCatch: '記述式の対策、これ1つで全部そろいます',
    ctaButton: '完全パックを見てみる',
    ctaPose: 'good-sign',
  },
  // ----- 記述式コアパック（下段・2026-06-15 新設・有料¥5,480で note 作成済） -----
  // 2段ラダーの下段。型+設問3+R8（ペルソナ非依存）の24記事を収録（¥5,480＝単品合計¥7,940の31%OFF）。
  // 2026-06-15 に有料(単体)¥5,480で新規作成（/magazines/new・カテゴリ=キャリア）→ コア24記事を
  // note-magazine-add で収録・API実体検証済（¥5480・24件）。
  // 構成元: 型 m921fbe060575／設問3 m91516dfc27ac／R8 m6854c7437d4d。精読は除外（択一/論点で別軸）。
  // 決定記録: content/note/技術士総監/総監マガジン構成_決定2026.md §3-1 ＋ 2026-06-15 追補。
  // 2026-11-30 運営者の判断で ¥5,480 → ¥6,980（技術士の価格の見直し・EXP-069）
  // 2026-12-24 運営者の承認で R9予想6本を収録し、題名・説明文を更新（価格は据え置き）
  'essay-core-pack': {
    id: 'essay-core-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m6e7de5e4ea3d',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監｜記述式 コアパック',
    title: '総監記述式 コアパック｜型 × 設問3 × R9・R8予想（ペルソナ非依存4本）',
    description: '記述式の答案を完成させる最小セット。クロストレードオフ（5管理対立の型）＋設問(3)国家施策バンク（弾薬）＋R9・R8予想問題集（演習・12テーマ）の3本に7日間の練習帳を加えた4本を収録。収録の設問(3)バンクは、R8本試験テーマ「地方創生」を6/1公開で事前収録した実績があります。どの分野・立場でも効く横断教材で、自分のペルソナ別模範論文は単品で1つ足すだけ。',
    shortTitle: '記述式 コアパック',
    shortDescription: '型×設問3×予想×練習帳の横断4本セット。自分の立場に合う模範論文を別途選べます。',
    price: '¥6,980（4本セット・単品合計¥9,920、約30%OFF）',
    badge: 'note 限定',
    ctaCatch: '型・弾薬・演習。記述式のエンジンを最短で',
    ctaButton: 'コアパックを見てみる',
    ctaPose: 'pointing',
  },
  // 2026-11-30 運営者の判断で ¥2,480 → ¥3,980（技術士の価格の見直し・EXP-069）
  'essay-general-contractor-magazine': {
    id: 'essay-general-contractor-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m32aaa137f22e',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監｜記述式 模範論文（ゼネコン）',
    title: '総監記述式 模範論文｜ゼネコン R3-R7＋R8予想（6テーマ）',
    description: 'R03〜R07 過去問（新設・改良施工版/維持・更新・補修施工版の A案/B案 2 バージョン）＋ R8予想6記事（気候変動適応・資源循環・老朽化インフラ・災害復旧・AI社会・経済安全保障）の計 11 記事。中堅〜大手ゼネコン土木部門（施工者）視点、安全 × 経済性 × 人的資源 のトレードオフが主軸。テーマ横断の「R8予想問題集」も別途展開。',
    shortTitle: '模範論文｜ゼネコン',
    shortDescription: 'R03〜R07＋R8予想6記事 = 計11記事。ゼネコン土木部門（施工者）視点、安全 × 経済性 × 人的資源 が主軸。',
    price: '¥3,980（11記事セット・単品合計¥16,280、約76%OFF）',
    badge: 'note 限定',
    ctaCatch: 'ゼネコン施工者の立場で、3,000字フル論文を読む',
    ctaButton: '模範論文を見てみる',
    ctaPose: 'pointing',
  },
  // ----- 総監記述式 完全パック（上段・全記事パック 2026年版）-----
  // 型 + 設問3 + R8 + 模範論文14ペルソナ + 精読 の全部入り（全18マガジン相当）。
  // 2026-11-30 運営者の判断で ¥1,980 → ¥3,980（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  'essay-geotechnical-consultant-magazine': {
    id: 'essay-geotechnical-consultant-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mcfcab1d96ed4',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監｜土質基礎コンサルの記述式5年分',
    title: '技術士 総監｜土質基礎コンサルの記述式5年分',
    description: '地盤調査・基礎設計の受注者として、技術品質・社内工程・技術者配置を統括する立場の模範論文集です。令和3〜7年度の実過去問5記事に、各年度A・Bの2案を収録。発注者の決裁権と自分の判断範囲を分け、5つの管理とトレードオフを具体化します。想定案件による答案モデルであり、著者自身の民間勤務経験を示すものではありません。固有の事実・数値は自分の経験に置き換えてください。R8予想問題は含みません。',
    shortTitle: '総監記述式 土質基礎コンサル',
    shortDescription: '令和3〜7年度、各年A・Bの2案。地盤調査・基礎設計の受注者として、技術品質・社内工程・技術者配置を統括する立場の答案モデル。',
    price: '¥3,980（5記事セット・単品合計¥7,400、約46%OFF）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-11-30 運営者の判断で ¥1,980 → ¥3,980（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  'essay-maintenance-contractor-magazine': {
    id: 'essay-maintenance-contractor-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mabf26d2c72fb',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監｜維持更新施工の記述式5年分',
    title: '技術士 総監｜維持更新施工の記述式5年分',
    description: '維持修繕・更新工事の施工者として、供用条件・施工品質・安全・要員配置を統括する立場の模範論文集です。令和3〜7年度の実過去問5記事に、各年度A・Bの2案を収録。発注者の決裁権と自分の判断範囲を分け、5つの管理とトレードオフを具体化します。想定案件による答案モデルであり、著者自身の民間勤務経験を示すものではありません。固有の事実・数値は自分の経験に置き換えてください。R8予想問題は含みません。',
    shortTitle: '総監記述式 維持更新施工',
    shortDescription: '令和3〜7年度、各年A・Bの2案。維持修繕・更新工事の施工者として、供用条件・施工品質・安全・要員配置を統括する立場の答案モデル。',
    price: '¥3,980（5記事セット・単品合計¥7,400、約46%OFF）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-11-30 運営者の判断で ¥2,480 → ¥3,980（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  'essay-park-municipality-magazine': {
    id: 'essay-park-municipality-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m6d1810e50b0a',
    qualification: 'pe-comprehensive-management',
    noteTitle: '総監 模範論文｜自治体公園緑地担当 R3-R7+R8予想',
    title: '総監記述式 模範論文｜自治体 公園緑地担当 R3-R7 + R8予想セット',
    shortTitle: '模範論文｜自治体公園緑地担当',
    description: 'R03〜R07 過去問（公園施設維持管理・老朽遊具更新版/防災公園新設・グリーンインフラ整備版の A案/B案 2 バージョン）+ R8予想6記事（気候変動適応・資源循環・老朽化インフラ・災害復旧・AI社会・経済安全保障）の計 11 記事。公園緑地担当（発注者）視点、5 管理間トレードオフが主軸。各記事に印刷用PDF付き。',
    price: '¥3,980（11記事セット・単品合計¥16,280、約76%OFF）',
    badge: 'note 限定',
  },
  // 2026-11-30 運営者の判断で ¥2,480 → ¥3,980（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  'essay-port-municipality-magazine': {
    id: 'essay-port-municipality-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mf762f616c065',
    qualification: 'pe-comprehensive-management',
    noteTitle: '総監 模範論文｜自治体港湾担当 R3-R7+R8予想',
    title: '総監記述式 模範論文｜自治体 港湾担当 R3-R7 + R8予想セット',
    shortTitle: '模範論文｜自治体港湾担当',
    description: 'R03〜R07 過去問（港湾施設維持管理版/岸壁改良・水深増深版の A案/B案 2 バージョン）+ R8予想6記事（気候変動適応・資源循環・老朽化インフラ・災害復旧・AI社会・経済安全保障）の計 11 記事。港湾担当（発注者）視点、物流機能維持・CNポート・5 管理間トレードオフが主軸。各記事に印刷用PDF付き。',
    price: '¥3,980（11記事セット・単品合計¥16,280、約76%OFF）',
    badge: 'note 限定',
  },
  // 2026-11-30 運営者の判断で ¥2,480 → ¥3,980（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  'essay-procurement-municipality-magazine': {
    id: 'essay-procurement-municipality-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m55b930cbfcf9',
    qualification: 'pe-comprehensive-management',
    noteTitle: '総監 模範論文｜自治体契約・調達担当 R3-R7+R8予想',
    title: '総監記述式 模範論文｜自治体 契約・調達担当 R3-R7 + R8予想セット',
    description: 'R03〜R07 過去問（入札・契約制度運用版/工事検査・契約変更管理版の A案／B案 2 バージョン）+ R8予想6記事（気候変動適応・資源循環・老朽化インフラ・災害復旧・AI社会・経済安全保障）の計 11 記事。市区町村の契約検査課/技術管理課（発注者）視点、「コスト最適化 × 入札の公正性 × 担い手確保」の調達固有のトレードオフが主軸。各記事に印刷用PDF付き。',
    shortTitle: '模範論文｜自治体 契約・調達担当',
    shortDescription: 'R03〜R07 過去問（全 A/B 2 案）+ R8予想6記事 = 計11記事。調達・契約視点の決定版。',
    price: '¥3,980（11記事セット・単品合計¥16,280、約76%OFF）',
    badge: 'note 限定',
  },
  // 2026-11-30 運営者の判断で ¥2,480 → ¥3,980（技術士の価格の見直し・EXP-069）
  'essay-river-consultant-magazine': {
    id: 'essay-river-consultant-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m32132ecb3033',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監｜記述式 模範論文（建設コンサル 河川・砂防）',
    title: '総監記述式 模範論文｜建設コンサル河川・砂防 R3-R7＋R8予想（6テーマ）',
    description: 'R03〜R07 過去問（治水計画の調査計画版/河川管理施設の点検・補修更新設計版の A案/B案 2 バージョン）＋ R8予想6記事（気候変動適応・資源循環・老朽化インフラ・災害復旧・AI社会・経済安全保障）の計 11 記事。中堅建設コンサル河川・砂防部門 部長（調査設計者）視点、5管理トレードオフが主軸。テーマ横断の「R8予想問題集」も別途展開。',
    shortTitle: '模範論文｜河川コンサル',
    shortDescription: 'R03〜R07＋R8予想6記事 = 計11記事。河川・砂防部門 部長（調査設計者）視点で 3,000 字フル論文。',
    price: '¥3,980（11記事セット・単品合計¥16,280、約76%OFF）',
    badge: 'note 限定',
    ctaCatch: '河川コンサルの立場で、3,000字フル論文を読む',
    ctaButton: '模範論文を見てみる',
    ctaPose: 'pointing',
  },
  // 2026-11-30 運営者の判断で ¥2,480 → ¥3,980（技術士の価格の見直し・EXP-069）
  'essay-river-municipality-magazine': {
    id: 'essay-river-municipality-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m32a8a5b3b473',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監｜記述式 模範論文（自治体 河川担当）',
    title: '総監記述式 模範論文｜自治体 河川担当 R3-R7 + R8予想セット',
    description: 'R03〜R07 過去問（各 A案/B案 2 バージョン）+ R8予想6記事（気候変動適応・資源循環・老朽化インフラ・災害復旧・AI社会・経済安全保障）の計 11 記事。河川砂防・海岸海洋分野合格者視点、堤防維持管理 × 河川改修。5 管理間トレードオフが主軸。各記事に印刷用PDF付き。',
    shortTitle: '模範論文｜自治体河川担当',
    shortDescription: 'R03〜R07 + R8予想6記事 = 計11記事。維持管理版/河川改修版の A案/B案＋印刷用PDF付き。',
    price: '¥3,980（11記事セット・単品合計¥16,280、約76%OFF）',
    badge: 'note 限定',
  },
  // 2026-11-30 運営者の判断で ¥2,480 → ¥3,980（技術士の価格の見直し・EXP-069）
  'essay-road-consultant-magazine': {
    id: 'essay-road-consultant-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m09440aa379cf',
    qualification: 'pe-comprehensive-management',
    noteTitle: '総監 模範論文｜道路橋梁コンサル R3-R7+R8予想',
    title: '総監記述式 模範論文｜道路・橋梁設計コンサルタント R3-R7 + R8予想セット',
    shortTitle: '模範論文｜道路橋梁コンサル',
    description: 'R03〜R07 過去問（橋梁点検補修設計版/道路改良設計版の A案/B案 2 バージョン）+ R8予想6記事（気候変動適応・資源循環・老朽化インフラ・災害復旧・AI社会・経済安全保障）の計 11 記事。道路・橋梁設計コンサルタント（受注者・調査設計者）視点、5管理トレードオフが主軸。各記事に印刷用PDF付き。',
    price: '¥3,980（11記事セット・単品合計¥16,280、約76%OFF）',
    badge: 'note 限定',
  },
  // 2026-11-30 運営者の判断で ¥2,480 → ¥3,980（技術士の価格の見直し・EXP-069）
  'essay-road-municipality-magazine': {
    id: 'essay-road-municipality-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m52186ffd12ca',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監｜記述式 模範論文（自治体 道路担当）',
    title: '総監記述式 模範論文｜自治体 道路担当 R3-R7＋R8予想（全6テーマ）',
    description: 'R03（データ利活用）〜R07（少子高齢化）の過去問 5 年分（橋梁長寿命化〔維持管理〕版とバイパス整備・道路建設〔新設〕版の A 案／B 案 2 バージョン併記）＋ R8予想6記事（気候変動適応・資源循環・老朽化インフラ・災害復旧・AI社会・経済安全保障）＋ R8予想問題集デモ1本の合計12記事。地方自治体の道路担当（発注者）の立場で「経済性 × 安全 × 社会環境」を主軸に、各記事に設問全文を再掲して論文構成を解説。テーマ横断の「R8予想問題集」も別途展開。',
    shortTitle: '模範論文｜自治体 道路担当 R3-R7',
    shortDescription: 'R03〜R07 過去問（全 A/B 2 案）＋ R8予想6記事＋デモ1本 = 計12記事。試験対策決定版。',
    price: '¥3,980（12記事セット・単品合計¥17,760、約78%OFF）',
    badge: 'note 限定',
    ctaCatch: '自治体 道路担当の立場で、3,000字フル論文を読む',
    ctaButton: '模範論文を見てみる',
    ctaPose: 'pointing',
  },
  // 2026-11-30 運営者の判断で ¥1,980 → ¥3,980（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  'essay-road-paving-contractor-magazine': {
    id: 'essay-road-paving-contractor-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mb671a0340871',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監｜道路舗装施工の記述式5年分',
    title: '技術士 総監｜道路舗装施工の記述式5年分',
    description: '道路舗装の施工計画、合材製造、路上施工、交通規制、維持修繕に携わる施工者を想定した模範論文集。令和3〜7年度の実過去問5記事に各年度A・Bの2案を収録し、5つの管理とトレードオフを具体化します。架空の答案モデルであり、固有の事実・数値は自分の経験に置き換えて使います。R8予想問題は含みません。',
    shortTitle: '総監記述式 道路舗装施工',
    shortDescription: 'R03〜R07、各年A・Bの2案。施工計画・合材製造・路上施工・交通規制を5管理で論じる答案モデル。',
    price: '¥3,980（5記事セット・単品合計¥7,400、約46%OFF）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-11-30 運営者の判断で ¥2,480 → ¥3,980（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  'essay-sabo-municipality-magazine': {
    id: 'essay-sabo-municipality-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m7cd44bf57187',
    qualification: 'pe-comprehensive-management',
    noteTitle: '総監 模範論文｜自治体砂防担当 R3-R7+R8予想',
    title: '総監記述式 模範論文｜自治体 砂防担当 R3-R7 + R8予想セット',
    shortTitle: '模範論文｜自治体砂防担当',
    description: 'R03〜R07 過去問（砂防施設維持管理版/砂防堰堤新設・急傾斜地対策版の A案/B案 2 バージョン）+ R8予想6記事（気候変動適応・資源循環・老朽化インフラ・災害復旧・AI社会・経済安全保障）の計 11 記事。砂防担当（発注者）視点、土砂災害リスク管理・流域管理・5 管理間トレードオフが主軸。各記事に印刷用PDF付き。',
    price: '¥3,980（11記事セット・単品合計¥16,280、約76%OFF）',
    badge: 'note 限定',
  },
  // 2026-11-30 運営者の判断で ¥2,480 → ¥3,980（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  'essay-sewage-municipality-magazine': {
    id: 'essay-sewage-municipality-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mf1cbc32d53aa',
    qualification: 'pe-comprehensive-management',
    noteTitle: '総監 模範論文｜自治体下水道担当 R3-R7+R8予想',
    title: '総監記述式 模範論文｜自治体 下水道担当 R3-R7 + R8予想セット',
    shortTitle: '模範論文｜自治体下水道担当',
    description: 'R03〜R07 過去問（老朽管路更新版/浸水対策雨水幹線整備版の A案/B案 2 バージョン）+ R8予想6記事（気候変動適応・資源循環・老朽化インフラ・災害復旧・AI社会・経済安全保障）の計 11 記事。下水道担当（発注者）視点、5 管理間トレードオフが主軸。各記事に印刷用PDF付き。',
    price: '¥3,980（11記事セット・単品合計¥16,280、約76%OFF）',
    badge: 'note 限定',
  },
  // 2026-11-30 運営者の判断で ¥2,480 → ¥3,980（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  'essay-standards-municipality-magazine': {
    id: 'essay-standards-municipality-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mf9f281e2cb32',
    qualification: 'pe-comprehensive-management',
    noteTitle: '総監 模範論文｜自治体技術基準担当 R3-R7+R8予想',
    title: '総監記述式 模範論文｜自治体 技術基準担当 R3-R7 + R8予想セット',
    description: 'R03〜R07 過去問（設計基準・標準仕様の策定改定版/BIM・CIM・電子納品・技術情報DB版の A案／B案 2 バージョン）+ R8予想6記事（気候変動適応・資源循環・老朽化インフラ・災害復旧・AI社会・経済安全保障）の計 11 記事。都道府県の技術管理課（発注者）視点、「技術標準の統一 × 現場個別性 × 技術伝承」の基準担当固有のトレードオフが主軸。各記事に印刷用PDF付き。',
    shortTitle: '模範論文｜自治体 技術基準担当',
    shortDescription: 'R03〜R07 過去問（全 A/B 2 案）+ R8予想6記事 = 計11記事。情報管理・標準化視点の決定版。',
    price: '¥3,980（11記事セット・単品合計¥16,280、約76%OFF）',
    badge: 'note 限定',
  },
  // 2026-11-30 運営者の判断で ¥1,980 → ¥3,980（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  'essay-steel-concrete-consultant-magazine': {
    id: 'essay-steel-concrete-consultant-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m4748140fa8aa',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監｜鋼コンコンサルの記述式5年分',
    title: '技術士 総監｜鋼コンコンサルの記述式5年分',
    description: '鋼橋の設計・照査、既設橋の診断、コンクリート構造物の耐久性評価に携わる受注者を想定した模範論文集。令和3〜7年度の実過去問5記事に各年度A・Bの2案を収録し、5つの管理とトレードオフを具体化します。架空の答案モデルであり、固有の事実・数値は自分の経験に置き換えて使います。R8予想問題は含みません。',
    shortTitle: '総監記述式 鋼コンコンサル',
    shortDescription: 'R03〜R07、各年A・Bの2案。鋼橋設計・照査、診断、耐久性評価を5管理で論じる答案モデル。',
    price: '¥3,980（5記事セット・単品合計¥7,400、約46%OFF）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-11-30 運営者の判断で ¥1,980 → ¥3,980（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  'essay-tunnel-consultant-magazine': {
    id: 'essay-tunnel-consultant-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m0e0e97176181',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監｜トンネルコンサルの記述式5年分',
    title: '技術士 総監｜トンネルコンサルの記述式5年分',
    description: '山岳トンネルの調査・設計、施工時地質評価、供用トンネルの診断・補修設計に携わる受注者を想定した模範論文集。令和3〜7年度の実過去問5記事に各年度A・Bの2案を収録し、5つの管理とトレードオフを具体化します。架空の答案モデルであり、固有の事実・数値は自分の経験に置き換えて使います。R8予想問題は含みません。',
    shortTitle: '総監記述式 トンネルコンサル',
    shortDescription: 'R03〜R07、各年A・Bの2案。調査・設計、地質評価、診断・補修設計を5管理で論じる答案モデル。',
    price: '¥3,980（5記事セット・単品合計¥7,400、約46%OFF）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-11-30 運営者の判断で ¥2,480 → ¥3,980（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  'essay-urban-consultant-magazine': {
    id: 'essay-urban-consultant-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mf0f98993407f',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監｜記述式 模範論文（都市計画コンサル）',
    title: '総監記述式 模範論文｜都市計画コンサルタント R3-R7 + R8予想セット',
    shortTitle: '模範論文｜都市計画コンサル',
    description: 'R03〜R07 過去問（立地適正化計画策定支援版/市街地整備・再開発計画版の A案/B案 2 バージョン）+ R8予想6記事（気候変動適応・資源循環・老朽化インフラ・災害復旧・AI社会・経済安全保障）の計 11 記事。建設コンサル都市計画部門（受注者・調査設計者）視点、5管理トレードオフが主軸。各記事に印刷用PDF付き。',
    price: '¥3,980（11記事セット・単品合計¥16,280、約76%OFF）',
    badge: 'note 限定',
  },
  // 2026-11-30 運営者の判断で ¥2,480 → ¥3,980（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  'essay-urban-municipality-magazine': {
    id: 'essay-urban-municipality-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mf8c77e995511',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監｜記述式 模範論文（自治体 都市計画担当）',
    title: '総監記述式 模範論文｜自治体 都市計画担当 R3-R7 + R8予想セット',
    description: 'R03〜R07 過去問（各 A案/B案 2 バージョン）+ R8予想6記事（気候変動適応・資源循環・老朽化インフラ・災害復旧・AI社会・経済安全保障）の計 11 記事。都市及び地方計画分野合格者視点、立地適正化計画（制度運用）× 市街地再開発（事業整備）。5 管理間トレードオフが主軸。各記事に印刷用PDF付き。',
    shortTitle: '模範論文｜自治体都市計画担当',
    shortDescription: 'R03〜R07 + R8予想6記事 = 計11記事。立地適正化計画版/再開発事業版の A案/B案＋印刷用PDF付き。',
    price: '¥3,980（11記事セット・単品合計¥16,280、約76%OFF）',
    badge: 'note 限定',
  },
  // 2026-11-30 運営者の判断で ¥1,980 → ¥3,980（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  'essay-water-consultant-magazine': {
    id: 'essay-water-consultant-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/me0255472f9ed',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監｜上下水道コンサルの記述式5年分',
    title: '技術士 総監｜上下水道コンサルの記述式5年分',
    description: '上下水道の調査・更新計画・設計を担う受注者として、技術品質・社内工程・技術者配置を統括する立場の模範論文集です。令和3〜7年度の実過去問5記事に、各年度A・Bの2案を収録。発注者の決裁権と自分の判断範囲を分け、5つの管理とトレードオフを具体化します。想定案件による答案モデルであり、著者自身の民間勤務経験を示すものではありません。固有の事実・数値は自分の経験に置き換えてください。R8予想問題は含みません。',
    shortTitle: '総監記述式 上下水道コンサル',
    shortDescription: '令和3〜7年度、各年A・Bの2案。上下水道の調査・更新計画・設計を担う受注者として、技術品質・社内工程・技術者配置を統括する立場の答案モデル。',
    price: '¥3,980（5記事セット・単品合計¥7,400、約46%OFF）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-11-10 新設（上下水道部門の合格者が総監を受ける導線。受注者視点・体験談なし）。
  // 2026-11-30 運営者の判断で ¥1,980 → ¥3,980（技術士の価格の見直し・EXP-069）
  'essay-water-contractor-magazine': {
    id: 'essay-water-contractor-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/ma98a861dc9fd',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監｜上下水道施工の記述式5年分',
    title: '技術士 総監｜上下水道施工の記述式5年分',
    description: '上下水道の管路・設備工事を請け負う建設会社の工事部門として、施工の安全・工程・品質と技能者・協力会社を統括する立場の模範論文集です。令和3〜7年度の実過去問5記事に、各年度A・Bの2案を収録。発注者や施設管理者の承認事項と自社の判断範囲を分け、5つの管理とトレードオフを具体化します。想定案件による答案モデルであり、著者自身の民間勤務経験を示すものではありません。固有の事実・数値は自分の経験に置き換えてください。R8予想問題は含みません。',
    shortTitle: '総監記述式 上下水道施工',
    shortDescription: '令和3〜7年度、各年A・Bの2案。上下水道の管路・設備工事を請け負う施工会社の工事部門として、安全・工程と技能者を統括する立場の答案モデル。',
    price: '¥3,980（5記事セット・単品合計¥7,400、約46%OFF）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-11-30 運営者の判断で ¥2,480 → ¥3,980（技術士の価格の見直し・EXP-069）
  'essay-water-municipality-magazine': {
    id: 'essay-water-municipality-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mf4c6792b4f9c',
    qualification: 'pe-comprehensive-management',
    noteTitle: '総監 模範論文｜自治体上水道担当 R3-R7+R8予想',
    title: '総監記述式 模範論文｜自治体 上水道担当 R3-R7 + R8予想セット',
    shortTitle: '模範論文｜自治体上水道担当',
    description: 'R03〜R07 過去問（老朽管路更新版/浄水場改修・高度浄水処理導入版の A案/B案 2 バージョン）+ R8予想6記事（気候変動適応・資源循環・老朽化インフラ・災害復旧・AI社会・経済安全保障）の計 11 記事。上水道担当（発注者）視点、5 管理間トレードオフが主軸。各記事に印刷用PDF付き。',
    price: '¥3,980（11記事セット・単品合計¥16,280、約76%OFF）',
    badge: 'note 限定',
  },
  // ----- Series 1/3/4/5 新規マガジン (2026-05-17 完成、M1 は 2026-05-18 撤回) -----
  // 注: whitepaper-r7-strategy は 2026-05-25 に「¥2,480 magazine → 完全無料リード磁石」へ
  //     戦略転換。SoT エントリも削除し、note 上で単独無料記事として公開する。
  //     後続商品 (M3/M4/M9/M5-8) への送客は記事本文末尾 CTA + 各章末ミニ CTA で行う。
  //     詳細: docs/handoffs/2026-05-25-whitepaper-r7-free-lead-magnet.md
  // 2026-12-24 運営者の承認で R9予想6本を収録し、題名・説明文を更新（価格は据え置き）
  'r8-essay-forecast': {
    id: 'r8-essay-forecast',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m6854c7437d4d',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監｜記述式 R9予想問題集（R8予想も収録）',
    title: '総監記述式 R9予想問題集｜令和9年度6テーマ＋令和8年度6テーマの予想問題と模範論文',
    description: '総監記述式の予想問題と模範論文を、令和9年度向け6テーマ（AIの実装と責任・エネルギー供給の不安定化×GXの移行・供給網と物流の強靱化×輸送力の制約・巨大地震の事前防災・担い手確保と組織運営・インフラの集約再編×インフラマネジメント）と、令和8年度向け6テーマ（AI社会・気候変動適応・経済安全保障・災害復旧・資源循環・老朽化インフラ）の計12テーマで収録。各記事に予想問題本文・予想の根拠・解答の骨子・発注者の立場のフル模範論文を載せた。立場が違っても骨子から自分の答案を組める。予想は出題を保証するものではない。',
    shortTitle: 'R9 予想問題集',
    shortDescription: '令和9年度6テーマ＋令和8年度6テーマの予想問題を、骨子とフル模範論文で演習する。',
    price: '¥3,480（12テーマセット・各¥1,480、単品比80%OFF）',
    badge: 'note 限定',
    ctaCatch: 'R9とR8の予想12テーマを、フル答案で演習',
    ctaButton: '予想問題集を見てみる',
    ctaPose: 'pointing',
  },
  // 原稿配置: content/note/技術士総監/magazines/総監記述式-設問3国家施策バンク/（序章 + 11 テーマ）
  // 設問(3)専用の国家施策オプション集。2026-06-01 全12記事+マガジン公開。
  'setsumon3-policy-bank': {
    id: 'setsumon3-policy-bank',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m91516dfc27ac',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監｜記述式 設問(3)国家施策バンク',
    title: '総監記述式 設問(3)国家施策バンク｜将来課題11テーマ × 国家施策オプション集',
    description: '【R8本試験で実証】令和8年度 総監本試験（記述式I-2「地方創生」）では、6月1日公開時点で収録済みの「地方創生・東京一極集中」6案が設問(3)にそのまま使える内容でした。設問(3)専用。2050年前後の将来課題11テーマ（人口減少・地方創生・担い手不足・GX・気候変動適応・循環経済・インフラ老朽化・Society5.0・食料安保・経済安保・物流危機）ごとに、国家スケールの施策を5〜8案ずつ（①課題と施策／②有効性と実現性／③重大な障害と克服策・トレードオフ明示）約600字＝答案用紙1枚相当で収録（計68案）。どのテーマが出ても引き出せる施策の弾薬庫。',
    shortTitle: '設問3 国家施策バンク',
    shortDescription: 'R8本試験「地方創生」を6/1公開で事前収録。将来課題11テーマ × 国家施策68案（各約600字）。設問(3)専用の引き出し集。',
    price: '¥2,980',
    badge: 'note 限定',
    ctaCatch: 'R8本試験の設問(3)、このバンクが7週間前に収録していました',
    ctaButton: '施策バンクを見てみる',
    ctaPose: 'pointing',
    shelvedAt: '2026-11-02',
  },
  // 2026-09-19: 総監・建設部門の口頭教材と RCCM 問題I の追加3部門を公開し、PDF添付を実体確認。
  'tankan-oral-complete': {
    id: 'tankan-oral-complete',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n6992933e3caf',
    qualification: 'pe-comprehensive-management',
    title: '総監口頭試験 完全準備システム｜想定25問と立場別回答例',
    description: '総監の必須科目に対応する口頭試験の準備教材。独自の4領域で整理した想定25問、準備ロードマップ、発注者・コンサル・施工者の架空の回答例、事実の記入欄と直前チェックリストを収録。実際の試問の再現ではありません。',
    shortTitle: '総監 口頭試験の完全準備',
    shortDescription: '想定25問・週次準備・3つの架空事例と記入ワークで、自分の経験を総監の視点から説明する練習。',
    price: '¥2,980',
    badge: 'note 限定 教材',
  },
  'tankan-reading-guide': {
    id: 'tankan-reading-guide',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m607bf095b02a',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監｜5管理 テキスト精読ガイド',
    title: 'doboku-note 連動｜5管理 テキスト精読ガイド',
    description: 'サイトの 650+ キーワード解説と連動した試験対策教材。5管理ごとに頻出論点と引っかけパターンを体系化し、各論点から本サイトの詳細解説に直リンク。全約7万字。',
    shortTitle: '5管理 精読ガイド',
    shortDescription: '5管理ごとの頻出論点と引っかけパターンを体系化。約7万字、doboku-note 解説への直リンク付き。',
    badge: 'note 限定 教材',
    ctaCatch: 'キーワードの丸暗記で止まっていませんか？',
    ctaButton: '精読ガイドを見てみる',
    ctaPose: 'pointing',
    price: '¥1,980',
  },
  'tankan-takuitsu-heisei-pdf': {
    id: 'tankan-takuitsu-heisei-pdf',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/na3ad4130a85f',
    qualification: 'pe-comprehensive-management',
    title: '技術士 総合技術監理部門｜択一 過去問PDF 平成（平成21〜30年度 全400問・全選択肢解説）',
    description: '総合技術監理部門の択一式（平成21〜30年度 全400問）を、5つの管理を横断しつつ各選択肢に正誤の理由を付けて解説したA4印刷用PDF。管理の原則を問う平成期の良問で5管理の基礎を固める過去問演習教材。令和分と合わせて10年超を回せる。',
    price: '¥1,480',
    badge: 'note 限定 PDF教材',
  },
  'tankan-takuitsu-reiwa-pdf': {
    id: 'tankan-takuitsu-reiwa-pdf',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/nb5ebacb3e6c0',
    qualification: 'pe-comprehensive-management',
    title: '技術士 総合技術監理部門｜択一 過去問PDF 令和（令和元〜7年度 全280問・全選択肢解説）',
    description: '総合技術監理部門の択一式（令和元〜7年度 全280問）を、5つの管理を横断しつつ各選択肢に正誤の理由を付けて解説したA4印刷用PDF。直近ガイドラインを踏まえた出題にも対応した過去問演習教材。',
    price: '¥1,480',
    badge: 'note 限定 PDF教材',
  },
  // ----- 総監 5管理クロストレードオフ (2026-06-01 全記事公開) -----
  // 原稿配置: content/note/技術士総監/magazines/総監記述式-5管理クロストレードオフ/
  // 序章（無料）+ 有料5記事（安全/経済性/情報/人的資源/社会環境）
  'tradeoff-5kanri': {
    id: 'tradeoff-5kanri',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m921fbe060575',
    qualification: 'pe-comprehensive-management',
    noteTitle: '技術士 総監｜記述式 5管理クロス・トレードオフ全網羅',
    title: '技術士 総監｜記述式 5管理クロス・トレードオフ全網羅（20セル）',
    description: '5管理それぞれを主役に「その管理 × 他4管理」のトレードオフを 20 セル全網羅。起こりうる衝突パターンを複数列挙し、各パターンに ALARP・RBM・LCC・群マネ等の総監フレームと答案ひな型を配置。どんなお題が来ても引き出せる解決策の型を身につける。序章（無料）+ 有料5記事セット。',
    shortTitle: '5管理クロストレードオフ',
    shortDescription: '20セル全網羅・総監フレーム辞書・答案ひな型付き。序章無料＋有料5記事。',
    price: '¥1,980（6本セット、73%OFF）',
    badge: 'note 限定',
  },
  // </generated:products pe-comprehensive-management>

  // 注: essay-nexco-magazine / essay-power-civil-magazine は 2026-06-09 不採用。
  //     著者ペルソナ＝元自治体土木（発注者）の真実の経験座から外れる異業種（電力＝民間ダム/発電、
  //     NEXCO＝高速道路会社）で、一人称模範論文の真実性とドメイン精度を担保できないため。
  //     いずれも未公開（published:false・URL空）でサンクコストなし。

  // 注: essay-template-3d「解答テンプレ 3D マトリクス」(¥2,980) は 2026-06-01 に企画中止。
  //     SoT エントリと magazine-placement.ts の配線を削除した（whitepaper-r7-strategy と同様の退役）。
  //     原稿（content/note/技術士総監/解答テンプレ3D/）も 2026-06-01 削除（記述式対策は他コンテンツで網羅のため）。

  // <generated:products civil-construction-2> config/products.json から生成（npm run product -- gen）。手で直さない
  // P3b: 2級 学科記述 直前暗記ノート（どぼくじら¥500×500部超の低価格エントリー枠に対抗）
  'civil-2-anki-note': {
    id: 'civil-2-anki-note',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n793523a059e5',
    qualification: 'civil-construction-2',
    title: '2級土木 二次学科記述｜直前暗記ノート（穴埋め頻出語句 一問一答）',
    description: '2級土木施工管理技士 第2次検定の学科記述（問題2〜9）で問われる穴埋め頻出語句を、分野別に一問一答へ整理した直前暗記ノート。令和3〜7年度の出題語句から頻出のものを抽出し、一問一答＋赤シート対応の印刷用PDF（A5・現場ポケット携行）を添付。試験直前に頻出項目を短時間で復習できます。※合格を保証するものではありません。',
    shortTitle: '2級土木 学科記述 直前暗記ノート',
    shortDescription: '穴埋め頻出語句の一問一答＋赤シート対応PDF。試験直前の短い時間で復習できます。',
    price: '¥580',
    badge: 'note 限定',
    ctaCatch: '試験前日、赤シートで詰め込む一問一答',
    ctaButton: '暗記ノートを見てみる',
    ctaPose: 'pointing',
  },
  // 2級 直前総仕上げパック（2026-09-17 新設・note key md3518107aa97）。1級 civil-1-chokuzen-pack の鏡。
  // 予想模試3回・直前暗記ノート・出題分析の 3 記事を API 実体確認。単品合計 ¥3,140 → ¥2,480（約21%OFF）。
  'civil-2-chokuzen-pack': {
    id: 'civil-2-chokuzen-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/md3518107aa97',
    qualification: 'civil-construction-2',
    noteTitle: '2級土木 二次｜直前総仕上げパック',
    title: '2級土木 二次｜直前総仕上げパック（予想模試3回＋直前暗記ノート＋出題分析）',
    description: '2級土木施工管理技士 第2次検定（10/25）の直前2週間に絞った3点セット。本試験形式のR8予想模試3回（問題冊子＋解答解説PDF6冊）で実力を確認し、直前暗記ノート（一問一答146問・赤シート対応A5PDF）で穴埋めの抜けを潰し、出題分析・直前重点（過去5年の実績分析＋直前2週間ロードマップ）で優先順位を決める。経験記述の全模範答案まで欲しい方は二次検定まるごとパックへ。',
    shortTitle: '2級土木 二次 直前総仕上げパック',
    shortDescription: '予想模試3回・直前暗記146問・出題分析の3点セット。知識の確認と本番形式の演習を進めたい方へ。',
    price: '¥2,480（模試3回＋暗記ノート＋出題分析・単品合計¥3,140、約21%OFF）',
    badge: 'note 限定 直前パック',
    ctaCatch: '直前2週間は、模試・暗記・分析の3点で回し切る',
    ctaButton: '直前総仕上げパックを見てみる',
    ctaPose: 'pointing',
  },
  // ----- 2級土木 施工経験記述ライン (2026-05-29) -----
  // 原稿配置: content/note/1級・2級土木/2級土木/magazines/2級土木-施工経験記述-完成答案集/
  // 2026-06-03 note 公開。
  // 2026-10-06: ¥2,480 → ¥2,980（DN-0545・EXP-015。EXP-013 は測定途中で価格が変わるため abandoned）。
  'civil-2-experience-essay': {
    id: 'civil-2-experience-essay',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m1881a9578027',
    qualification: 'civil-construction-2',
    noteTitle: '2級土木 施工経験記述｜工種×テーマ別 完成答案集',
    title: '2級土木 施工経験記述｜工種×テーマ別 完成答案集（安全・品質・工程）',
    description: '2級土木施工管理技士 第2次検定 問題1（施工経験記述）の完成答案集。安全・品質・工程の3テーマ別に、複数工種のフル完成答案＋自分の現場への置換ガイド＋伝わりにくい答案の添削例＋自己点検のポイントを収録。令和6年度の新形式（2テーマ必答）と令和5年度以前の3項目形式の両方に対応。',
    shortTitle: '2級土木 施工経験記述 完成答案集',
    shortDescription: '安全・品質・工程の3テーマ別 完成答案＋置換ガイド＋自己点検のポイント。R6新形式対応。',
    price: '¥2,980（3本セット）',
    badge: 'note 限定',
    ctaCatch: '経験記述は「完成答案」を見るのが最短です',
    ctaButton: '完成答案集を見てみる',
    ctaPose: 'pointing',
  },
  // P2: 2級 二次学科記述 テーマ別 出る順（P1 の2級移植・5本セット）
  'civil-2-gakka-kijutsu': {
    id: 'civil-2-gakka-kijutsu',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m9a09a8982734',
    qualification: 'civil-construction-2',
    noteTitle: '2級土木 二次学科記述｜テーマ別 出る順',
    title: '2級土木 二次学科記述｜テーマ別 出る順 完全攻略（問題2〜9）',
    description: '2級土木施工管理技士 第2次検定の学科記述（問題2〜9）を、年度別ではなくテーマ別に横断再編した完全攻略集。土工／コンクリート工／安全管理・法規／施工計画・環境／品質管理の5本立てで、令和3〜7年度の出題を分野ごとに束ね、出題頻度と出る順、設問パターン別の解答の型、頻出語句の穴埋めリストを収録。過去問の客観的な頻度分析に基づく後ろ向きの整理。※改変・自作の学習前提。合格を保証するものではありません。',
    shortTitle: '2級土木 二次学科記述 テーマ別出る順',
    shortDescription: '問題2〜9をテーマ別に横断再編。出題頻度＋出る順＋解答の型＋頻出語句。5本セット。',
    price: '¥1,980（5本セット）',
    badge: 'note 限定',
    ctaCatch: '問題2〜9、5年分の「出る順」で詰める',
    ctaButton: '出る順を見てみる',
    ctaPose: 'pointing',
  },
  // 2026-12-23 公開（n1b59f65883eb・¥780・境界=問題編）。原稿は非公開の保管先（1級・2級土木/2級土木/一次択一-解き直し演習48）。
  'civil-2-ichiji-tokinaoshi-48': {
    id: 'civil-2-ichiji-tokinaoshi-48',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n1b59f65883eb',
    qualification: 'civil-construction-2',
    title: '2級土木 第一次検定｜間違え方から直す 解き直し演習48問（自作問題）',
    description: '2級土木 第一次検定で似た問題に迷う人向けの、自作問題の演習。似た言葉、数字の区切り、計算の分母など間違え方を6つに分け、24論点を2問ずつ解き直す。過去問の解説は含まない。',
    shortTitle: '2級土木 一次の解き直し48問',
    shortDescription: '間違え方を6つに分け、24論点を2問ずつ解き直す。',
    price: '¥780',
    badge: 'note 限定 教材',
  },
  'civil-2-keiken-agri-forest-pack': {
    id: 'civil-2-keiken-agri-forest-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m24071c117a1e',
    qualification: 'civil-construction-2',
    noteTitle: '2級土木 施工経験記述｜農業土木・林道 8工事',
    title: '2級土木 施工経験記述｜農業土木・林道 8工事',
    description: '土地改良・農林事業の工事を請け負う建設会社で働く方向けに、施工経験記述の想定工事を選んだペルソナ別セット。L型水路、山間小河川のかご工護岸、農業用水路のライニング補修、ため池の洪水吐改修、林道の路面・横断排水、圃場整備（区画整理）、PCフリュームによる用排水路更新、農地の暗渠排水の8工事×5管理を収録。想定工事バンクと同じ記事のため、同バンク購入者は追加購入不要。',
    shortTitle: '2級土木 農業土木・林道 8工事',
    shortDescription: '農業土木・林道の8工事×5管理。想定工事バンク収録済み記事を仕事の種類で再編集。',
    price: '¥2,480（8工事セット）',
    badge: 'note ペルソナ別教材',
  },
  'civil-2-keiken-bridge-repair-pack': {
    id: 'civil-2-keiken-bridge-repair-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mb33e9f68712d',
    qualification: 'civil-construction-2',
    noteTitle: '2級土木 施工経験記述｜橋梁・構造物の補修 7工事',
    title: '2級土木 施工経験記述｜橋梁・構造物の補修 7工事',
    description: '市町村の橋梁や構造物の補修・更新を担当している方向けに、施工経験記述の想定工事を選んだペルソナ別セット。床版取替、橋梁耐震補強、下面の断面修復、伸縮装置取替、支承取替、橋面防水・橋面舗装の更新、高欄・地覆の補修と剥落防止の7工事×5管理を収録。想定工事バンクと同じ記事のため、同バンク購入者は追加購入不要。',
    shortTitle: '2級土木 橋梁・構造物の補修 7工事',
    shortDescription: '橋梁補修の7工事×5管理。想定工事バンク収録済み記事を仕事の種類で再編集。',
    price: '¥2,480（7工事セット）',
    badge: 'note ペルソナ別教材',
  },
  'civil-2-keiken-concrete-foundation-pack': {
    id: 'civil-2-keiken-concrete-foundation-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mb7cb41324739',
    qualification: 'civil-construction-2',
    noteTitle: '2級土木 施工経験記述｜コンクリート構造物・基礎 10工事',
    title: '2級土木 施工経験記述｜コンクリート構造物・基礎 10工事',
    description: '擁壁・カルバート・杭など構造物の新設現場を担当している方向けに、施工経験記述の想定工事を選んだペルソナ別セット。RCボックスカルバート、逆T式擁壁、暑中コンクリート、寒中コンクリート、根固めブロックの製作・据付、場所打ち杭（オールケーシング・アースドリル）、PHC杭打込み、橋台の直接基礎、道路ブロック積擁壁の更新の10工事×5管理を収録。想定工事バンクと同じ記事のため、同バンク購入者は追加購入不要。',
    shortTitle: '2級土木 コンクリート構造物・基礎 10工事',
    shortDescription: '構造物・基礎の10工事×5管理。想定工事バンク収録済み記事を仕事の種類で再編集。',
    price: '¥2,480（10工事セット）',
    badge: 'note ペルソナ別教材',
  },
  'civil-2-keiken-earthwork-slope-pack': {
    id: 'civil-2-keiken-earthwork-slope-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mb1ccc0d85c16',
    qualification: 'civil-construction-2',
    noteTitle: '2級土木 施工経験記述｜土工・造成・法面 10工事',
    title: '2級土木 施工経験記述｜土工・造成・法面 10工事',
    description: '盛土・切土・法面など土工中心の現場を担当している方向けに、施工経験記述の想定工事を選んだペルソナ別セット。道路改良盛土、サンドドレーンと段階載荷盛土、セメント改良土盛土、切土法面・地すべり対策、補強土壁、高含水比粘性土盛土、道路の拡幅・線形改良、法面吹付・グラウンドアンカー、切土法面の植生基材吹付、道路法面の小段排水の10工事×5管理を収録。想定工事バンクと同じ記事のため、同バンク購入者は追加購入不要。',
    shortTitle: '2級土木 土工・造成・法面 10工事',
    shortDescription: '土工・法面の10工事×5管理。想定工事バンク収録済み記事を仕事の種類で再編集。',
    price: '¥2,480（10工事セット）',
    badge: 'note ペルソナ別教材',
  },
  'civil-2-keiken-local-road-pack': {
    id: 'civil-2-keiken-local-road-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m0c3962036eb8',
    qualification: 'civil-construction-2',
    noteTitle: '2級土木 施工経験記述｜市町村道路の維持修繕 12工事',
    title: '2級土木 施工経験記述｜市町村道路の維持修繕 12工事',
    description: '市町村道の維持修繕を請け負う地場の建設会社で働く方向けに、施工経験記述の想定工事を選んだペルソナ別セット。側溝更新、歩道切下げ、舗装修繕・区画線、ガードレール、カラー舗装、駐車場舗装、ブロック積擁壁、落石防護柵、法面植生、法面小段排水、歩道バリアフリー化、林道の路面・横断排水の12工事×5管理を収録。想定工事バンクと同じ記事のため、同バンク購入者は追加購入不要。',
    shortTitle: '2級土木 市町村道路の維持修繕 12工事',
    shortDescription: '市町村道の12工事×5管理。想定工事バンク収録済み記事を仕事の種類で再編集。',
    price: '¥2,480（12工事セット）',
    badge: 'note ペルソナ別教材',
  },
  'civil-2-keiken-park-private-pack': {
    id: 'civil-2-keiken-park-private-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mbb2f9f5640a8',
    qualification: 'civil-construction-2',
    noteTitle: '2級土木 施工経験記述｜公園・公共施設・民間外構 6工事',
    title: '2級土木 施工経験記述｜公園・公共施設・民間外構 6工事',
    description: '公園や公共施設、民間の造成・外構の工事を担当している方向けに、施工経験記述の想定工事を選んだペルソナ別セット。通学路の歩道切下げ、路肩カラー舗装、公共施設駐車場舗装、公園の園路・排水施設、小規模宅地造成、商業施設の外構舗装・排水の6工事×5管理を収録。想定工事バンクと同じ記事のため、同バンク購入者は追加購入不要。',
    shortTitle: '2級土木 公園・公共施設・民間外構 6工事',
    shortDescription: '施設・外構の6工事×5管理。想定工事バンク収録済み記事を仕事の種類で再編集。',
    price: '¥2,480（6工事セット）',
    badge: 'note ペルソナ別教材',
  },
  'civil-2-keiken-paving-pack': {
    id: 'civil-2-keiken-paving-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/me4f3ba651008',
    qualification: 'civil-construction-2',
    noteTitle: '2級土木 施工経験記述｜舗装会社の新設・修繕 9工事',
    title: '2級土木 施工経験記述｜舗装会社の新設・修繕 9工事',
    description: '舗装会社で新設・修繕の現場を担当している方向けに、施工経験記述の想定工事を選んだペルソナ別セット。アスファルト舗装新設、打換え、コンクリート舗装版、排水性舗装、路上路盤再生、供用下の交差点改良、市道の部分舗装修繕・区画線、路肩カラー舗装、公共施設駐車場舗装の9工事×5管理を収録。想定工事バンクと同じ記事のため、同バンク購入者は追加購入不要。',
    shortTitle: '2級土木 舗装会社の新設・修繕 9工事',
    shortDescription: '舗装の9工事×5管理。想定工事バンク収録済み記事を仕事の種類で再編集。',
    price: '¥2,480（9工事セット）',
    badge: 'note ペルソナ別教材',
  },
  'civil-2-keiken-port-coast-pack': {
    id: 'civil-2-keiken-port-coast-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m8614644643c5',
    qualification: 'civil-construction-2',
    noteTitle: '2級土木 施工経験記述｜港湾・漁港・海岸 5工事',
    title: '2級土木 施工経験記述｜港湾・漁港・海岸 5工事',
    description: '漁港・海岸の工事を請け負う建設会社で働く方向けに、施工経験記述の想定工事を選んだペルソナ別セット。海岸護岸の消波工、漁港物揚場の補修、小規模防波堤の嵩上げ、海岸堤防の補修、漁港用地の舗装・排水の5工事×5管理を収録。想定工事バンクと同じ記事のため、同バンク購入者は追加購入不要。',
    shortTitle: '2級土木 港湾・漁港・海岸 5工事',
    shortDescription: '漁港・海岸の5工事×5管理。想定工事バンク収録済み記事を仕事の種類で再編集。',
    price: '¥2,480（5工事セット）',
    badge: 'note ペルソナ別教材',
  },
  'civil-2-keiken-river-disaster-pack': {
    id: 'civil-2-keiken-river-disaster-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mc702bb8ad034',
    qualification: 'civil-construction-2',
    noteTitle: '2級土木 施工経験記述｜河川・砂防・災害復旧 10工事',
    title: '2級土木 施工経験記述｜河川・砂防・災害復旧 10工事',
    description: '河川・砂防・災害復旧の工事を請け負う建設会社で働く方向けに、施工経験記述の想定工事を選んだペルソナ別セット。河川築堤盛土、根固めブロック、護岸ブロック張、樋門・樋管、河道掘削しゅんせつ、床止め・落差工、砂防堰堤、山間小河川のかご工護岸、湾曲部の根固め、洪水被災した管理用通路の復旧の10工事×5管理を収録。想定工事バンクと同じ記事のため、同バンク購入者は追加購入不要。',
    shortTitle: '2級土木 河川・砂防・災害復旧 10工事',
    shortDescription: '河川・砂防の10工事×5管理。想定工事バンク収録済み記事を仕事の種類で再編集。',
    price: '¥2,480（10工事セット）',
    badge: 'note ペルソナ別教材',
  },
  // 2026-10-01: ペルソナ別パック（河川・砂防・災害復旧 ほか）へ組み替え、note からマガジンを削除（販売0件）。照合用に残す。
  'civil-2-keiken-river-rural-park-pack': {
    id: 'civil-2-keiken-river-rural-park-pack',
    published: false,
    noteUrl: 'https://note.com/dobokunote/m/m22183b1034b2',
    qualification: 'civil-construction-2',
    retiredAt: '2026-10-01',
    noteTitle: '2級土木 施工経験記述｜河川・農林・公園 7工事',
    title: '2級土木 施工経験記述｜河川・農林・公園 7工事',
    description: '河川・農業土木・林道・公園の小中規模工事から施工経験記述を準備する分野別セット。護岸、根固め、河川通路、農業用水路、ため池、林道、公園園路の7工事×5管理を収録。想定工事バンクと同じ記事のため、同バンク購入者は追加購入不要。',
    shortTitle: '2級土木 河川・農林・公園 7工事',
    shortDescription: '河川・農業施設・林道・公園の7工事×5管理。想定工事バンク収録済み記事を再編集。',
    price: '¥2,480（7工事セット）',
    badge: 'note 分野別教材',
  },
  'civil-2-keiken-water-drainage-pack': {
    id: 'civil-2-keiken-water-drainage-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m605fc37bee01',
    qualification: 'civil-construction-2',
    noteTitle: '2級土木 施工経験記述｜上下水道・管工事 8工事',
    title: '2級土木 施工経験記述｜上下水道・管工事 8工事',
    description: '上下水道・管工事の業者で、管路や排水施設の現場を担当している方向けに、施工経験記述の想定工事を選んだペルソナ別セット。下水道管渠の開削、小口径推進、上水道配水管布設、L型水路、水道枝線の耐震管更新、公共桝・取付管、マンホール内面更生、雨水集水施設の8工事×5管理を収録。想定工事バンクと同じ記事のため、同バンク購入者は追加購入不要。',
    shortTitle: '2級土木 上下水道・管工事 8工事',
    shortDescription: '管路・排水の8工事×5管理。想定工事バンク収録済み記事を仕事の種類で再編集。',
    price: '¥2,480（8工事セット）',
    badge: 'note ペルソナ別教材',
  },
  // ----- 2級土木 想定工事バンク（工事軸・5管理フル・買い切りアンカー）(2026-07-01) -----
  // 原稿配置: content/note/1級・2級土木/2級土木/magazines/2級土木-想定工事バンク/
  // 1級 完全攻略パックの2級移植。中小規模60工事へ拡張、工事軸5管理(3主 品質/安全/工程 ＋ 2備え 施工計画/環境)。
  // 設計: content/note/1級・2級土木/2級土木/2級版-想定工事バンク展開設計.md
  // 60工事フル生成済(keiken-charcount --strict=0 / note-lint OK / 答案重複0)＋無料索引記事00 添付。
  // 2026-07-02: 36記事+索引を公開。2026-08-20: 24記事を追加し、60工事+索引=61件をAPI確認。価格¥5,480は据え置き。
  // 価格は 60工事フルの ¥5,480（設計 §6 の ¥5,480〜6,980 レンジ下限）。
  // 2026-10-01: ペルソナ別パック第2弾向けに12工事（125〜136）を追加し72工事。価格は据え置き。
  // 2026-10-06: ¥5,480 → ¥6,980（DN-0545・EXP-015。72工事へ倍増したので設計幅 ¥5,480〜6,980 の上限へ。運営者指示で 2級二次 10/25 の前に実施）。
  'civil-2-koji-bank': {
    id: 'civil-2-koji-bank',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m8554e87ca6ec',
    qualification: 'civil-construction-2',
    noteTitle: '2級土木 施工経験記述｜想定工事バンク 5管理フル',
    title: '2級土木 施工経験記述｜想定工事バンク（工種×5管理フル）',
    description: '2級土木施工管理技士 第2次検定 問題1（施工経験記述）の想定工事バンク。主要8工種と追加ラインナップの72工事を収録し、自分が経験した工事に近い工種を選べば、その1工事で品質・安全・工程の3管理をまとめて準備できる工事起点の完成答案集。各工事で現行形式（令和6年度〜・各250字）と令和5年度以前の3項目形式の両方に対応したフル答案＋自分の現場への置換ガイド＋NG答案→合格答案の添削例＋自己点検のポイント＋2テーマ必答の組合せ早見表を収録。必出の3管理に加え、制度改定に備えた保険として施工計画・環境対策も同じ工事で用意（この2つは現状の経験記述では未出題）。無料の工事起点索引で自分の現場に近い工事を探せる。現場代理人・主任技術者レベルの独自表現で、改変前提のテンプレート（合格を保証するものではありません）。',
    shortTitle: '2級土木 施工経験記述 想定工事バンク',
    shortDescription: '工種を選んで5管理を書き分ける工事起点の完成答案集。想定工事72件・必出3管理＋保険2管理・R6新形式対応。',
    price: '¥6,980（72工事フル）',
    badge: 'note 限定',
    ctaCatch: '自分の工種を選ぶだけで、3管理がそろう',
    ctaButton: '想定工事バンクを見てみる',
    ctaPose: 'good-sign',
  },
  // 2級 二次まるごとパック（2026-09-17 新設・note key m2d9a069b6f87）。2026-09-20 に
  // 小規模地域インフラ4工事（12答案＋PDF）を追加し、79記事を API 実体確認。
  // 2026-10-01: 想定工事バンクの12工事追加に合わせて91記事。
  // 単品合計 ¥17,540 → ¥8,800（2026-10-02 完成答案集の ¥2,480 化で単品合計 ¥18,040）。サイト CTA は無料の案内記事（landingUrl）へ着地。
  // 2026-10-06: 単品合計 ¥18,040 → ¥20,540（工事バンク ¥6,980・過去問模範答案集 ¥2,980・完成答案集 ¥2,980 に追随。セット ¥8,800 は据え置き）。note 掲載文の会員プランの案内も削除。
  'civil-2-niji-marugoto-pack': {
    id: 'civil-2-niji-marugoto-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m2d9a069b6f87',
    qualification: 'civil-construction-2',
    noteTitle: '2級土木 二次検定まるごとパック',
    landingUrl: 'https://note.com/dobokunote/n/n89b3048e5d24',
    title: '2級土木 二次検定まるごとパック（経験記述＋学科記述＋直前対策）',
    description: '2級土木施工管理技士 第2次検定を、経験記述（問題1）と学科記述（問題2〜9）の両面からまるごと対策する最上位パック。想定工事バンク（72工事×5管理）・過去問模範答案集（R03-R07）・完成答案集・二次学科記述 テーマ別出る順・直前暗記ノート・R8予想模試3回・出題分析に、小規模地域インフラ4工事（品質・安全・工程12答案＋PDF）を加えた8商品を統合。※改変前提のテンプレートで、合格を保証するものではありません。',
    shortTitle: '2級土木 二次検定まるごとパック',
    shortDescription: '経験記述・学科記述の既存7商品に、小規模地域インフラ4工事・12答案を追加。全91記事。',
    price: '¥8,800（二次まるごと・単品合計¥20,540）',
    badge: 'note 限定',
    ctaCatch: '経験記述も学科記述も、2級二次はこれ1つで',
    ctaButton: 'まるごとパックの案内を見てみる',
    ctaPose: 'good-sign',
  },
  // 原稿配置: content/note/1級・2級土木/2級土木/magazines/2級土木-施工経験記述-過去問模範答案集/
  // 2級 過去問の年度別模範答案集。2026-06-02 note 公開（R03-R07 各記事 published）。
  // 2026-10-06: ¥2,480 → ¥2,980（DN-0545・EXP-015。3本の完成答案集と同額だったのを段差にする）。
  'civil-2-pastexam-essay': {
    id: 'civil-2-pastexam-essay',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/md3aa0f9a37d7',
    qualification: 'civil-construction-2',
    noteTitle: '2級土木 施工経験記述｜過去問 模範答案集（R03-R08）',
    title: '2級土木 施工経験記述｜過去問 模範答案集（R03-R07 年度別）',
    description: '2級土木施工管理技士 第2次検定 問題1（施工経験記述）の過去問模範答案集。令和3〜8年度の実際の試験問題を年度別に再掲し、その年の出題管理項目に対し各年度3工事（想定工事①②③）のフル模範答案（主任技術者レベル）＋置換ガイド＋自己点検のポイントを収録。自分の工事に近い例を選べる。選択制（R03-R05）と2テーマ必答（R06-R07）の両方に対応。',
    shortTitle: '2級土木 施工経験記述 過去問模範答案集',
    shortDescription: 'R03-R07 年度別×各年3工事 フル模範答案（実問題文再掲・主任技術者レベル）。選択制/R6新形式対応。',
    price: '¥2,980（6本セット）',
    badge: 'note 限定',
    ctaCatch: '過去5年、実際に出た問題で答案を仕上げる',
    ctaButton: '過去問の答案を見てみる',
    ctaPose: 'pointing',
  },
  // 2級 二次 出題分析・直前重点（2026-09-17 公開・n4e4f4930cf2e・¥580）。1級 civil-1-r8-bunseki の鏡。
  // 素材は 2級 テーマ別出る順 5 本の頻度表＋過去問模範答案集 R03-R07（自前集計・後ろ向き分析）。直前パック（civil-2-chokuzen-pack）の構成要素。
  'civil-2-r8-bunseki': {
    id: 'civil-2-r8-bunseki',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n4e4f4930cf2e',
    qualification: 'civil-construction-2',
    title: '2級土木 二次｜出題分析と直前の重点（過去5年の実績から攻め所を絞る）',
    description: '2級土木施工管理技士 第2次検定の令和3〜7年度を後ろ向きに分析し、経験記述テーマの出題履歴（工程管理 4 年連続・R06 以降 2 テーマ必答）と学科記述の出る順トップ10論点を横断で整理。10/25 までの直前2週間で「どのテーマを・どの順で・何日かけて」回すかを日割りロードマップに落とした、直前期の優先順位づけ記事。',
    shortTitle: '2級土木 二次 出題分析・直前重点',
    shortDescription: '過去5年の出題実績から出る順トップ10論点と直前2週間ロードマップを整理。',
    price: '¥580',
    badge: 'note 限定',
  },
  'civil-2-r8-mock3-pdf': {
    id: 'civil-2-r8-mock3-pdf',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n50aefe3ad7da',
    qualification: 'civil-construction-2',
    title: '2級土木 令和8年度 第2次検定｜予想模試3回（施工経験記述＋学科記述・PDF6冊）',
    description: '2級土木施工管理技士 令和8年度 第2次検定の買い切り直前演習。施工経験記述は品質・安全・工程の3組合せ・12区画の改変前提記述例を収録し、印刷用PDFは本番形式3回分を問題冊子と解答解説に分けた全6冊・51ページ。必須4問＋選択2問、独自配点、自己採点、復習計画まで一体化した自主教材。出題を保証するものではありません。',
    shortTitle: '2級土木 R8二次 予想模試3回',
    shortDescription: '施工経験記述3組合せ＋学科記述。本番形式3回・PDF6冊、必須4問＋選択2問を通し演習。',
    price: '¥1,980（予想模試3回・PDF6冊）',
    badge: 'R8 直前 PDF教材',
    ctaCatch: '120分、必須4問＋選択2問を解き切る',
    ctaButton: '予想模試3回を見てみる',
    ctaPose: 'pointing',
  },
  // 2級土木 テキスト精読ガイド（1級版 civil-1-reading-guide の横展開・既存ガイド再包装）
  // 全1巻（2026-08-26）。2級は環境保全・建設機械・測量・解体工事の分野別詳細ガイドが未整備のため、
  // category-curriculum.json の civil-construction-2 が持つ3ブロック（土木一般/施工管理法/法規）
  // 8分野に絞って1本で構成（1級のような2巻分割はしない）。
  // 2026-09-16 無料 1 記事として公開（na8e28f954797）。一次後期 10/25 の入口＝一次過去問 PDF（civil-2-takuitsu-pdf）へ送客。
  'civil-2-reading-guide': {
    id: 'civil-2-reading-guide',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/na8e28f954797',
    qualification: 'civil-construction-2',
    title: '2級土木 テキスト精読ガイド（全1巻・出題頻度・優先度つき）',
    description: '2級土木施工管理技士 第1次検定の土木一般・施工管理法・法規の8分野（土工・コンクリート工・基礎工・施工計画・工程管理・品質管理・安全管理・法規）を、出題頻度・優先度つきで整理した精読ガイド。各テーマから doboku-note の詳細解説記事へ直リンク。',
    shortTitle: '2級土木 精読ガイド',
    shortDescription: '第1次検定の8分野を出題頻度・優先度で整理。詳細解説への直リンクつき。',
    badge: 'note 限定',
    ctaCatch: '何から手をつけるべきか、出題頻度で分かる',
    ctaButton: '精読ガイドを見てみる',
    ctaPose: 'pointing',
  },
  // 想定工事バンク60件で薄かった地域密着型の4工事を、品質・安全・工程の
  // 3テーマで横断する単品教材。既存工事との答案重複を避けた12答案を収録。
  'civil-2-small-infra-4': {
    id: 'civil-2-small-infra-4',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n697209bf671b',
    qualification: 'civil-construction-2',
    title: '2級土木 施工経験記述｜小規模地域インフラ4工事 品質・安全・工程12答案',
    description: '2級土木施工管理技士の施工経験記述を、地域の小規模工事から準備する改変前提教材。仕切弁・消火栓付き弁室更新、地域バス停乗降場・上屋基礎更新、排水機場のポンプ基礎・躯体・吐出水路更新、小規模漁港の船揚場・係船環更新の4工事について、品質・安全・工程の12答案を収録。各答案は現行形式の2設問に対応し、置換ガイド、失格要件の確認、印刷用PDFを付ける。機械設備の製作・据付だけの経験には使用しない。',
    shortTitle: '2級土木 小規模地域インフラ4工事',
    shortDescription: '弁室・バス停・排水機場土木・漁港施設の4工事×品質・安全・工程。12答案と印刷用PDF。',
    price: '¥2,480（4工事・12答案・PDF付き）',
    badge: 'note 限定 教材',
  },
  // 択一過去問 PDF 販売（従チャネル・Kindle 択一シリーズの note 展開）。
  // 実体は A4 印刷用 PDF を有料エリアに添付した単発記事。公開時: noteUrl 埋め + published: true。
  // 2026-11-28 の運営者決定で、Kindle は全巻 KDP セレクトに入れたまま note と併売する（content/kindle/strategy.md）。
  'civil-2-takuitsu-pdf': {
    id: 'civil-2-takuitsu-pdf',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n4963f45bd6f8',
    qualification: 'civil-construction-2',
    title: '2級土木 第1次検定｜過去問PDF（令和3〜8年度 前期後期 全762問・全選択肢解説）',
    description: '2級土木施工管理技士 第1次検定の令和3〜8年度 前期・後期 全762問を、4つの選択肢すべてに正誤の理由を付けて解説したA4印刷用PDF。組合せ問題は表で整理、計算問題は途中式つき。印刷して直前期に紙で高速反復できる過去問演習教材。',
    price: '¥1,980',
    badge: 'note 限定 PDF教材',
    pageMatch: '^civil-construction-2-primary-r0[3-8]-(zenki|kouki)$',
  },
  // </generated:products civil-construction-2>

  // <generated:products civil-construction-1> config/products.json から生成（npm run product -- gen）。手で直さない
  // P3a: 1級 学科記述 直前暗記ノート（P1副産物・赤シート対応PDF添付・エントリー層）
  'civil-1-anki-note': {
    id: 'civil-1-anki-note',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/na84b001e827e',
    qualification: 'civil-construction-1',
    title: '1級土木 二次学科記述｜直前暗記ノート（穴埋め頻出語句 一問一答）',
    description: '1級土木施工管理技士 第2次検定の学科記述（問題2〜11）で問われる穴埋め頻出語句を、分野別に一問一答へ整理した直前暗記ノート。令和3〜7年度の出題語句から頻出のものを抽出し、150〜250問の一問一答＋赤シート対応の印刷用PDF（A5・現場ポケット携行）を添付。試験直前の総仕上げ・スキマ時間の詰め込みに特化した最小構成のエントリー商品。※合格を保証するものではありません。',
    shortTitle: '1級土木 学科記述 直前暗記ノート',
    shortDescription: '穴埋め頻出語句の一問一答150〜250問＋赤シート対応PDF。直前・スキマ詰め込み用。',
    price: '¥980',
    badge: 'note 限定',
    ctaCatch: '試験前日、赤シートで詰め込む一問一答',
    ctaButton: '暗記ノートを見てみる',
    ctaPose: 'pointing',
  },
  // 直前総仕上げパック（2026-09-16 新設・note key m7a9b3ad964f6）。売上実測で「全部パック」が売上 28% / 「直前」が
  // 競合の売れ筋（模試3回 ¥2,480）だったため、既存単品 3 本（予想模試3回・直前暗記ノート・出題分析）を束ねた
  // 直前 2 週間向けの中位パック。単品合計 ¥4,440 → ¥2,980（約33%OFF）。API 実体確認 3 記事。
  'civil-1-chokuzen-pack': {
    id: 'civil-1-chokuzen-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m7a9b3ad964f6',
    qualification: 'civil-construction-1',
    noteTitle: '1級土木 二次｜直前総仕上げパック',
    title: '1級土木 二次｜直前総仕上げパック（予想模試3回＋直前暗記ノート＋出題分析）',
    description: '1級土木施工管理技士 第2次検定の直前2週間に絞った3点セット。本試験形式のR8予想模試3回（問題冊子＋解答解説PDF6冊）で実力を確認し、二次学科記述 直前暗記ノート（一問一答160問・赤シート対応A5PDF）で穴埋めの抜けを潰し、出題分析・直前重点（過去5年の実績分析＋直前2週間ロードマップ）で優先順位を決める。経験記述の全模範答案まで欲しい方は二次検定まるごとパックへ。',
    shortTitle: '1級土木 二次 直前総仕上げパック',
    shortDescription: '予想模試3回＋直前暗記160問＋出題分析。直前2週間で回し切る3点セット。',
    price: '¥2,980（模試3回＋暗記ノート＋出題分析・単品合計¥4,440、約33%OFF）',
    badge: 'note 限定 直前パック',
    ctaCatch: '直前2週間は、模試・暗記・分析の3点で回し切る',
    ctaButton: '直前総仕上げパックを見てみる',
    ctaPose: 'pointing',
  },
  // 原稿配置: content/note/1級・2級土木/1級土木/magazines/1級土木-施工経験記述-2テーマ組合せ大全/
  // 予想問題集を転換。5管理の2テーマ全10組合せ × 想定工事①②③ で現行形式(R06+)を全網羅。
  // 全10記事生成済(keiken-charcount --strict=0 / note-lint OK / 答案重複0)。published: true（noteUrl・カバー・sidebar 生成済）。
  'civil-1-combo-essay': {
    id: 'civil-1-combo-essay',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m74cfd7c695d6',
    qualification: 'civil-construction-1',
    noteTitle: '1級土木 施工経験記述｜2テーマ組合せ大全（全10組合せ）',
    title: '1級土木 施工経験記述｜2テーマ組合せ大全（5管理 全10組合せ）',
    description: '1級土木施工管理技士 第2次検定 問題1（施工経験記述）の2テーマ組合せ大全。令和6年度以降の現行形式（5管理から2テーマが選ばれ、同一工事で設問1・設問2に書き分ける・同一内容不可）に対し、C(5,2)=10通りの全組合せを網羅。各組合せに別現場・別工種の想定工事①②③のフル模範答案（監理技術者レベル）を収録し、どの2テーマが出ても自分の経験工事に当てはめて書ける。投機的な予想ではなく現行形式の全網羅。',
    shortTitle: '1級土木 施工経験記述 2テーマ組合せ大全',
    shortDescription: '5管理の2テーマ全10組合せ × 想定工事①②③ フル模範答案。現行形式（R06+）を全網羅。',
    price: '¥3,480（10本セット、約76%OFF）',
    badge: 'note 限定',
    ctaCatch: '2テーマ、どの組合せが出ても書ける',
    ctaButton: '全10組合せを見てみる',
    ctaPose: 'pointing',
    shelvedAt: '2026-11-02',
  },
  // ----- 1級土木 施工経験記述ライン (2026-05-29) -----
  // 原稿配置: content/note/1級・2級土木/1級土木/magazines/1級土木-施工経験記述-完成答案集/
  // 2026-06-02 note 公開。
  'civil-1-experience-essay': {
    id: 'civil-1-experience-essay',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m150c9db08902',
    qualification: 'civil-construction-1',
    noteTitle: '1級土木 施工経験記述｜工種×テーマ別 完成答案集',
    title: '1級土木 施工経験記述｜工種×テーマ別 完成答案集（5管理）',
    description: '1級土木施工管理技士 第2次検定 問題1（施工経験記述）の完成答案集。品質・安全・工程・施工計画・環境対策の5管理別に、複数工種のフル完成答案（監理技術者レベル）＋自分の現場への置換ガイド＋伝わりにくい答案の添削例＋自己点検のポイントを収録。令和6年度の新形式（2テーマ必答）に対応。',
    shortTitle: '1級土木 施工経験記述 完成答案集',
    shortDescription: '5管理別 完成答案（監理技術者レベル）＋置換ガイド＋自己点検のポイント。R6新形式対応。',
    price: '¥2,480（5本セット）',
    badge: 'note 限定',
    ctaCatch: '経験記述は「完成答案」を見るのが最短です',
    ctaButton: '完成答案集を見てみる',
    ctaPose: 'pointing',
  },
  // ===== 二次 学科記述（問題2〜11）買い切りライン (2026-07-03 設計登録) =====
  // 既存 civil 買い切りは全て問題1（施工経験記述）。二次配点の約4割を占める学科記述（問題2〜11）と
  // 低価格エントリー帯が完全空白だったため新設（noteコンテンツ計画.md §9）。
  // Red Line 整合: サイト secondary-* 無料は「年度別・R03-R07・全問解説」。本ラインは
  //   「テーマ縦断・R03-R07 5年・出題頻度データ・出る順・暗記特化」の加工付加価値。
  //   ただし site の secondary-*-past-problems（テーマ別・傾向表つき・published:true）と論点が重なる。
  //   2026-07-03 オーナー判断＝カニバリは一旦考慮せず作って計測（Red Line #4 を当ラインでは適用保留）。
  //   予想ではなく過去問の後ろ向き分析（ストック）。
  // 制作は別セッション。公開時: 原稿制作 → note マガジン作成 → cover/sidebar 生成 →
  //   noteUrl 埋め + published: true。SKU は wire-ahead（published:false / noteUrl:''）。
  // 投入時期: P1→8月中旬 / P3a→8月下旬 / P5→9月上旬 / P2・P3b→10月上旬（§5.4）。
  // P1: 1級 二次学科記述 テーマ別 出る順（5本セット・単品¥580）
  //   実データ(R03-R07)の出題分布から当初「7本」→「5本」に最適化(2026-07-03)。
  //   品質管理は独立出題が薄い(年0.2問)ため横断集約、安全と法規は同じ労安則群のため統合。
  'civil-1-gakka-kijutsu': {
    id: 'civil-1-gakka-kijutsu',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mcfe1059b3335',
    qualification: 'civil-construction-1',
    noteTitle: '1級土木 二次学科記述｜テーマ別 出る順',
    title: '1級土木 二次学科記述｜テーマ別 出る順 完全攻略（問題2〜11）',
    description: '1級土木施工管理技士 第2次検定の学科記述（問題2〜11）を、年度別ではなくテーマ別に横断再編した完全攻略集。土工／コンクリート工／安全管理・法規／施工計画・環境／品質管理の5本立てで、令和3〜7年度の5年分の出題を分野ごとに束ね、出題頻度マトリクス（何が何年に出たか）と出る順ランキング、設問パターン別の解答の型、頻出語句の穴埋めリストを収録。過去問の客観的な頻度分析に基づく後ろ向きの整理で、経験記述（問題1）で埋まっていた対策の穴を学科記述側から埋める。※改変・自作の学習前提。合格を保証するものではありません。',
    shortTitle: '1級土木 二次学科記述 テーマ別出る順',
    shortDescription: '問題2〜11をテーマ別に横断再編。5年分の出題頻度＋出る順＋解答の型＋頻出語句。5本セット。',
    price: '¥2,480（5本セット）',
    badge: 'note 限定',
    ctaCatch: '問題2〜11、5年分の「出る順」で詰める',
    ctaButton: '出る順を見てみる',
    ctaPose: 'pointing',
  },
  // 1級一次の 2 点セット（2026-11-10 新設・DN-0957 の (4)）。一次の有料単品は過去問PDF ¥1,980 と出る順 合格ノート ¥1,480 の 2 本（精読ガイドは無料）。単品合計 ¥3,460 → ¥2,980。サイトの一次の過去問ページの CTA 切り替えは試験 8 週前（DN-0957 の (3)）。
  'civil-1-ichiji-pack': {
    id: 'civil-1-ichiji-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mf863c7bdaf21',
    qualification: 'civil-construction-1',
    noteTitle: '1級土木 一次｜過去問PDF＋出る順ノート',
    title: '1級土木 第1次検定｜過去問PDF＋出る順 合格ノート セット',
    description: '1級土木施工管理技士 第1次検定の 2 点セット。出る順 合格ノート（出題頻度から施工管理法を中心に優先順位を付けた学習ノート）で何から手を付けるかを決め、過去問PDF（平成26〜令和8年度 全13年分・問題A/B 全1263問・全選択肢解説のA4印刷用PDF）で全問を回す。',
    shortTitle: '1級土木 一次 過去問PDF＋出る順ノート',
    shortDescription: '出る順ノートで優先順位を決め、全1263問の過去問PDFで回す 2 点セット。',
    price: '¥2,980（過去問PDF＋出る順ノート・単品合計¥3,460、約14%OFF）',
    badge: 'note 限定 一次セット',
    ctaCatch: '何から解くかを決めて、全問を紙で回す',
    ctaButton: '一次のセットを見てみる',
    ctaPose: 'pointing',
  },
  // 一次 出る順 合格ノート（12年頻度分析・§10.3）。施工管理法の出る順＋捨て問戦略の書き下ろし。
  'civil-1-ichiji-ronten': {
    id: 'civil-1-ichiji-ronten',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/nec34238ca6d6',
    qualification: 'civil-construction-1',
    title: '1級土木 第1次検定｜出る順 合格ノート（過去12年の頻度分析で施工管理法を攻める）',
    description: '1級土木施工管理技士 第1次検定の平成26〜令和7年度 全1162問を機械集計し、施工管理法（安全・品質・施工計画・工程・環境）の必須分野と得点源の法規を「出る順」に整理した書き下ろしノート。各論点の12年中の出題年数・件数を明示し、どこに時間を集中しどこを薄くするかの学習配分＋専門土木の捨て問戦略まで示す。',
    shortTitle: '1級土木 一次 出る順 合格ノート',
    shortDescription: '過去12年1162問の頻度分析で施工管理法の出る順＋捨て問戦略を整理。',
    price: '¥1,480',
    badge: 'note 限定',
  },
  // 完全攻略パック／2級想定工事バンクの既存記事を、経験工種から選びやすく再編集した分野別セット。
  // 同一記事の再収録であることと、上位パック購入者は追加購入不要であることを説明文に明記する。
  'civil-1-keiken-bridge-maintenance-pack': {
    id: 'civil-1-keiken-bridge-maintenance-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mbcc9f67baf80',
    qualification: 'civil-construction-1',
    noteTitle: '1級土木 施工経験記述｜橋梁維持更新 8工事',
    title: '1級土木 施工経験記述｜橋梁維持更新 8工事',
    description: '橋梁の維持更新工事から施工経験記述を準備する分野別セット。伸縮装置・支承・桁端部・剥落防止・塗替塗装・橋面排水・中央分離帯防護柵・床版下面補強の8工事について、品質・安全・工程・施工計画・環境対策の5管理を収録。完全攻略パックと同じ記事のため、同パック購入者は追加購入不要。',
    shortTitle: '1級土木 橋梁維持更新 8工事',
    shortDescription: '橋梁補修・更新の8工事×5管理。完全攻略パック収録済み記事の分野別セット。',
    price: '¥3,980（8工事セット）',
    badge: 'note 分野別教材',
    shelvedAt: '2026-11-02',
  },
  // ----- 1級土木 経験記述 完全攻略パック（旗艦・買い切り）(2026-06-30 scaffold) -----
  // 既存3買い切り（完成答案集・過去問模範答案集・2テーマ組合せ大全）を「想定工事 索引」で束ね、
  // 薄い工種（コンクリート工・トンネル等の空セル10）を補充した上位SKU。
  // 受験料アンカー: 1級フル¥24,000（一次¥12,000＋二次¥12,000）に対し¥9,800は二次の約8割。
  // 設計: content/note/1級・2級土木/1級土木/1級土木-想定工事バンク設計.md
  // マガジン枠は note 公開済。2026-08-20 に150工事+索引=151件の収録をAPI確認済み。
  // 空/部分パックを広告しないよう published は収録完了まで false 据え置き（公開ゲート）。収録完了後に true 化。
  // 2級は別SKU(¥4,980前後)。
  // サイト CTA は有料マガジンへ直行させず、無料の「想定工事150 索引」に着地させる
  // （工事起点で選ぶ front-door → そこから pack/単品へ）。noteUrl はマガジン SoT で不変。
  // landingUrl（無料の想定工事150 索引）へ着地するため、ボタン文言も「索引を見る」に合わせる。
  'civil-1-keiken-complete-pack': {
    id: 'civil-1-keiken-complete-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m8290970a7f05',
    qualification: 'civil-construction-1',
    noteTitle: '1級土木 施工経験記述｜完全攻略パック',
    landingUrl: 'https://note.com/dobokunote/n/n9cf7e60661fa',
    title: '1級土木 施工経験記述｜完全攻略パック（想定工事×5管理 全網羅）',
    description: '1級土木施工管理技士 第2次検定 問題1（施工経験記述）の完全攻略パック。自分の現場に近い「想定工事」を選び、その工事で品質・工程・安全・施工計画・環境対策の5管理をどう書くかを一望できる工事起点の索引を背骨に、想定工事150件の完成答案、過去問模範答案集（R03-R07）、2テーマ組合せ大全の全模範答案（監理技術者レベル）を1パックに統合。主要9工種から維持更新・災害復旧・専門領域まで網羅し、令和6年度以降の2テーマ必答に対応。各答案に自分の現場への置換ガイドと伝わりにくくなりやすい点を収録。※本書は改変前提のテンプレートで、合格を保証するものではありません。',
    shortTitle: '1級土木 施工経験記述 完全攻略パック',
    shortDescription: '想定工事150件から選んで5管理を書き分ける工事起点の索引＋関連答案を統合。維持更新・災害復旧・専門領域、R6新形式まで対応。',
    price: '¥9,800（完全攻略パック）',
    badge: 'note 限定',
    ctaCatch: '自分の現場に近い工事を選んで、5管理を書き分ける',
    ctaButton: '想定工事150の索引を見てみる',
    ctaPose: 'good-sign',
  },
  'civil-1-keiken-river-disaster-pack': {
    id: 'civil-1-keiken-river-disaster-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m713ed083f60a',
    qualification: 'civil-construction-1',
    noteTitle: '1級土木 施工経験記述｜河川・災害復旧 10工事',
    title: '1級土木 施工経験記述｜河川・災害復旧 10工事',
    description: '河川・砂防・海岸・災害復旧から施工経験記述を準備する分野別セット。護岸・堤防・流木捕捉工・水門・養浜・地すべり・魚道・林道・治山・無人化施工の10工事×5管理を収録。完全攻略パックと同じ記事のため、同パック購入者は追加購入不要。',
    shortTitle: '1級土木 河川・災害復旧 10工事',
    shortDescription: '河川・砂防・海岸・災害復旧の10工事×5管理。完全攻略パック収録済み記事を再編集。',
    price: '¥3,980（10工事セット）',
    badge: 'note 分野別教材',
    shelvedAt: '2026-11-02',
  },
  'civil-1-keiken-road-tunnel-pack': {
    id: 'civil-1-keiken-road-tunnel-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/ma782ece5c04e',
    qualification: 'civil-construction-1',
    noteTitle: '1級土木 施工経験記述｜道路・トンネル維持 7工事',
    title: '1級土木 施工経験記述｜道路・トンネル維持 7工事',
    description: '供用中の道路・トンネル・地下構造物の維持更新から施工経験記述を準備する分野別セット。道路法面、標識基礎、トンネル覆工・換気設備・背面空洞、共同溝、函渠の7工事×5管理を収録。完全攻略パックと同じ記事のため、同パック購入者は追加購入不要。',
    shortTitle: '1級土木 道路・トンネル維持 7工事',
    shortDescription: '供用下の道路・トンネル・地下構造物7工事×5管理。完全攻略パック収録済み記事を再編集。',
    price: '¥3,980（7工事セット）',
    badge: 'note 分野別教材',
    shelvedAt: '2026-11-02',
  },
  'civil-1-keiken-water-treatment-pack': {
    id: 'civil-1-keiken-water-treatment-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mf5b91216ae1f',
    qualification: 'civil-construction-1',
    noteTitle: '1級土木 施工経験記述｜上下水道・処理施設 7工事',
    title: '1級土木 施工経験記述｜上下水道・処理施設 7工事',
    description: '上下水道・処理施設の更新工事から施工経験記述を準備する分野別セット。耐震管、マンホール更生、処理場水槽、浸入水対策、遮水工、焼却施設基礎、取水スクリーンの7工事×5管理を収録。完全攻略パックと同じ記事のため、同パック購入者は追加購入不要。',
    shortTitle: '1級土木 上下水道・処理施設 7工事',
    shortDescription: '供用継続を伴う上下水道・処理施設7工事×5管理。完全攻略パック収録済み記事を再編集。',
    price: '¥3,980（7工事セット）',
    badge: 'note 分野別教材',
    shelvedAt: '2026-11-02',
  },
  // P5: 1級 二次まるごとパック（新最上位アンカー・経験記述完全攻略¥9,800＋P1＋P3aを束ね）
  // 単品合計 ¥13,260（¥9,800＋¥2,480＋¥980）→ ¥11,800。既存¥9,800は残置（Red Line #8）。
  // 商品ページに「添削が欲しい方はココナラへ」の分岐を明記。
  // P1/P3a 完成後に束ねるだけ（索引記事1本のみ新規）。
  // サイト CTA は有料マガジンへ直行させず、無料の「まるごとパック 総合案内」に着地させる
  // （3つの柱の全体像を見せてから購入へ）。noteUrl はマガジン SoT で不変。
  // landingUrl（無料の総合案内）へ着地するため、ボタン文言も「案内を見る」に合わせる。
  'civil-1-niji-marugoto-pack': {
    id: 'civil-1-niji-marugoto-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/md29a34906314',
    qualification: 'civil-construction-1',
    noteTitle: '1級土木 二次検定まるごとパック',
    landingUrl: 'https://note.com/dobokunote/n/n824a4ea20acf',
    title: '1級土木 二次検定まるごとパック（経験記述＋学科記述＋直前暗記＋予想模試＋出題分析）',
    description: '1級土木施工管理技士 第2次検定を、経験記述（問題1）と学科記述（問題2〜11）の両面からまるごと対策する最上位パック。施工経験記述 完全攻略パック（想定工事×5管理の全模範答案）と、二次学科記述 テーマ別出る順（5年分の頻度分析＋解答の型）、直前暗記ノート（穴埋め頻出語句 一問一答）に加え、2026年9月からR8予想模試3回（問題冊子＋解答解説PDF6冊）と出題分析・直前重点（直前2週間ロードマップ）も収録。※改変前提のテンプレートで、合格を保証するものではありません。',
    shortTitle: '1級土木 二次検定まるごとパック',
    shortDescription: '経験記述 完全攻略＋学科記述 出る順＋直前暗記＋予想模試3回＋出題分析を統合した最上位買い切りパック。',
    price: '¥11,800（二次まるごと・単品合計¥16,720）',
    badge: 'note 限定',
    ctaCatch: '経験記述も学科記述も、二次はこれ1つで',
    ctaButton: 'まるごとパックの案内を見てみる',
    ctaPose: 'good-sign',
  },
  // 原稿配置: content/note/1級・2級土木/1級土木/magazines/1級土木-施工経験記述-過去問模範答案集/
  // 過去問の年度別模範答案集（テーマ別の civil-1-experience-essay と対）。2026-06-02 note 公開。
  'civil-1-pastexam-essay': {
    id: 'civil-1-pastexam-essay',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m3a578194a0a9',
    qualification: 'civil-construction-1',
    noteTitle: '1級土木 施工経験記述｜過去問 模範答案集',
    title: '1級土木 施工経験記述｜過去問 模範答案集（R03-R07 年度別）',
    description: '1級土木施工管理技士 第2次検定 問題1（施工経験記述）の過去問模範答案集。令和3〜8年度の実際の試験問題を年度別に再掲し、その年の出題管理項目に対し各年度3工事（想定工事①②③）のフル模範答案（監理技術者レベル）＋置換ガイド＋自己点検のポイントを収録。自分の工事に近い例を選べる。令和6年度以降の2テーマ必答（令和8年度の安全管理×工程管理を含む）にも対応。',
    shortTitle: '1級土木 施工経験記述 過去問模範答案集',
    shortDescription: 'R03-R07 年度別×各年3工事 フル模範答案（実問題文再掲・監理技術者レベル）。R6新形式対応。',
    price: '¥2,480（6本セット）',
    badge: 'note 限定',
    ctaCatch: '過去5年、実際に出た問題で答案を仕上げる',
    ctaButton: '過去問の答案を見てみる',
    ctaPose: 'pointing',
    shelvedAt: '2026-11-02',
  },
  // R8 二次 出題分析・直前重点（ココナラ実測に基づく入口商品。§10.2）。単発記事・後ろ向き実績分析。
  'civil-1-r8-bunseki': {
    id: 'civil-1-r8-bunseki',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/nd68f3f6b5f9e',
    qualification: 'civil-construction-1',
    title: '1級土木 二次｜出題分析と直前の重点（過去5年の実績から攻め所を絞る）',
    description: '1級土木施工管理技士 第2次検定の令和3〜7年度を後ろ向きに分析し、経験記述テーマの出題履歴と学科記述の出る順トップ論点を横断で整理。直前2週間で「どのテーマを・どの順で・何日かけて」回すかを日割りロードマップに落とした、直前期の優先順位づけ記事。',
    shortTitle: '1級土木 二次 出題分析・直前重点',
    shortDescription: '過去5年の出題実績から出る順トップ論点と直前2週間ロードマップを整理。',
    price: '¥980',
    badge: 'note 限定',
    shelvedAt: '2026-11-02',
  },
  // 旧 civil-{1,2}-yosou-essay（未出形式を断定する予想問題集）は 2026-06-02 に退役。
  // 2026-09-01、直前期の「静的な本番演習」だけを買い切り例外として再設計した。
  // 月例更新・添削・追加予想は引き続きメンバーシップ固有価値。下記2商品は公開時点で内容を固定し、
  // 施工経験記述の改変前提例＋学科記述を含む印刷用模試3回・PDF6冊として販売する。
  'civil-1-r8-mock3-pdf': {
    id: 'civil-1-r8-mock3-pdf',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/nc2a33b52a2f7',
    qualification: 'civil-construction-1',
    title: '1級土木 令和8年度 第2次検定｜予想模試3回（施工経験記述＋学科記述・PDF6冊）',
    description: '1級土木施工管理技士 令和8年度 第2次検定の買い切り直前演習。施工経験記述は工程管理を軸に3組合せ・12区画の改変前提記述例を収録し、印刷用PDFは本番形式3回分を問題冊子と解答解説に分けた全6冊・66ページ。必須・選択問題、独自配点、自己採点、誤答別の復習計画まで一体化した自主教材。出題を保証するものではありません。',
    shortTitle: '1級土木 R8二次 予想模試3回',
    shortDescription: '施工経験記述3組合せ＋学科記述。本番形式3回・PDF6冊、自己採点と復習計画つき。',
    price: '¥2,480（予想模試3回・PDF6冊）',
    badge: 'R8 直前 PDF教材',
    ctaCatch: '2時間45分、選択から見直しまで通して試す',
    ctaButton: '予想模試3回を見てみる',
    ctaPose: 'pointing',
    shelvedAt: '2026-11-02',
  },
  // 1級土木 テキスト精読ガイド（総監 tankan-reading-guide の横展開・既存ガイド再包装）
  // 全2巻完成（2026-08-26）。①施工管理・法規編（施工計画・工程管理・品質管理・安全管理・環境保全・法規）
  // ②土木一般・共通工学編（土工・建設機械・コンクリート工・基礎工・測量・解体工事）。
  // 2026-09-16 無料 2 記事として公開（施工管理・法規編 n653cd1b3ee71／土木一般・共通工学編 nd4320a66d09f）。
  // 一次の入口記事＝一次過去問 PDF（civil-1-takuitsu-pdf）への送客。noteUrl は第 1 巻。
  'civil-1-reading-guide': {
    id: 'civil-1-reading-guide',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n653cd1b3ee71',
    qualification: 'civil-construction-1',
    title: '1級土木 テキスト精読ガイド（全2巻・出題頻度・優先度つき）',
    description: '1級土木施工管理技士 第1次検定の全12分野（施工計画・工程管理・品質管理・安全管理・環境保全・法規・土工・建設機械・コンクリート工・基礎工・測量・解体工事）を、出題頻度・優先度つきで整理した精読ガイド全2巻。各テーマから doboku-note の詳細解説記事へ直リンク。',
    shortTitle: '1級土木 精読ガイド（全2巻）',
    shortDescription: '第1次検定の全12分野を出題頻度・優先度で整理。詳細解説への直リンクつき。',
    badge: 'note 限定',
    ctaCatch: '何から手をつけるべきか、出題頻度で分かる',
    ctaButton: '精読ガイドを見てみる',
    ctaPose: 'pointing',
  },
  // 1級版。PDF は生成済み（content/kindle/books/e-02/spec.json → build-takuitsu-pdf）。
  // 2026-11-28 の運営者決定で、Kindle は全巻 KDP セレクトに入れたまま note と併売する（content/kindle/strategy.md）。Select を外してから公開する旧条件は無くなった。
  'civil-1-takuitsu-pdf': {
    id: 'civil-1-takuitsu-pdf',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n155093f42183',
    qualification: 'civil-construction-1',
    pageMatch: '^civil-construction-1-primary-(h(2[6-9]|30)|r0[1-8])-(a|b)$',
    title: '1級土木 第1次検定｜過去問PDF（平成26〜令和8年度 全13年分 全1263問・全選択肢解説）',
    description: '1級土木施工管理技士 第1次検定の平成26〜令和8年度 全13年分・問題A/B 全1263問を、4つの選択肢すべてに正誤の理由を付けて解説したA4印刷用PDF。図つき問題は図版込み、計算問題は考え方つき。印刷して直前期に紙で高速反復できる過去問演習教材。',
    price: '¥1,980',
    badge: 'note 限定 PDF教材',
  },
  // </generated:products civil-construction-1>

  // <generated:products civil-construction-1-2> config/products.json から生成（npm run product -- gen）。手で直さない
  // 2026-09-30 撤退（メンバーシップ廃止）。published:false で getMagazine が null を返し、全 CTA が消える。
  'civil-membership-lab': {
    id: 'civil-membership-lab',
    published: false,
    noteUrl: 'https://note.com/dobokunote/membership/join',
    qualification: 'civil-construction-1-2',
    landingUrl: 'https://note.com/dobokunote/n/n6b66793ca20c',
    title: '土木セコカン合格ラボ｜月例予想＋経験記述添削メンバーシップ',
    description: '1級・2級土木施工管理技士の合格伴走メンバーシップ。施工経験記述の完成答案ライブラリが読み放題で、自分の現場に近い工種の書き方をいつでも確認できます。さらに月例の予想問題（学科記述・経験記述のテーマ予想）で手を動かし、受験シーズンは施工経験記述をマンツーマン添削（NG→OK赤入れ＋自己点検のポイント）で合格水準まで引き上げます。通年プラン（ライブラリ読み放題＋月例予想配信）と添削つきプラン（受験シーズン・定員制）の2プラン。最短ルートで一発合格を目指す人向けの伴走ラボです。印刷用PDFの配布は買い切りマガジンの特典です。※本会員は合格を保証するものではありません。',
    shortTitle: '土木セコカン合格ラボ（会員）',
    shortDescription: '完成答案ライブラリ読み放題＋月例の予想問題＋経験記述マンツーマン添削で合格まで伴走。通年／添削つきの2プラン。',
    price: '月額 ¥1,480〜（2プラン）',
    badge: 'メンバーシップ',
    ctaCatch: '独学のまま迷っていませんか？合格まで伴走します',
    ctaButton: '合格ラボを見てみる',
    ctaPose: 'smile',
    retiredAt: '2026-09-30',
  },
  // </generated:products civil-construction-1-2>

  // <generated:products concrete-diagnostician> config/products.json から生成（npm run product -- gen）。手で直さない
  'cd-building-facility-pack': {
    id: 'cd-building-facility-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/me3141ce22b7e',
    qualification: 'concrete-diagnostician',
    noteTitle: '診断士 記述式｜建築・施設4ケース',
    title: 'コンクリート診断士 記述式｜建築・施設4ケース',
    description: '中性化、ASR、立体駐車場の火害、RC擁壁の初期欠陥・中性化を収録。建築・施設管理に近い受験者が、外観変状から調査、性能評価、補修・補強までを練習する4ケースと解法ガイド。',
    shortTitle: '診断士｜建築・施設4ケース',
    shortDescription: '建築・施設管理に近い4ケース。解法ガイド付き。',
    price: '¥2,480（5記事セット）',
    badge: 'note 限定 立場別',
  },
  'cd-essay-complete-pack': {
    id: 'cd-essay-complete-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m8a5396da31ce',
    qualification: 'concrete-diagnostician',
    noteTitle: '診断士 記述式｜完全パック 全16記事',
    title: 'コンクリート診断士 記述式｜完全パック 全16記事',
    description: '解法ガイドと、建築・土木の入門2ケース、劣化機構別5ケース、構造物別8ケースを統合した記述式全16記事。2019年度からの形式（構造物の診断の問題・建築／土木から選択）の答案を、一つの商品で通して練習したい受験者向け。',
    shortTitle: '診断士 記述式 完全パック',
    shortDescription: '解法ガイド＋入門2ケース＋13ケースの全16記事。',
    price: '¥5,980（16記事セット）',
    badge: 'note 限定 完全パック',
  },
  // 原稿配置: content/note/コンクリート診断士/magazines/コンクリート診断士-記述式-模範答案集/
  // コンクリート診断士 記述式 模範答案集（2026-10-11 に 2019 年度からの形式へ作り直し・DN-0661）。フル答案 8 本。
  // 2026-07-31 公開。8記事とも有料境界の検証を通してから投稿し、マガジンへ 8/8 収録済み
  // （note API で実体確認）。published:true により guide-essay / textbook-assessment /
  // textbook-repair の3面で CTA が発火する（magazine-placement.ts 配線済み）。
  'cd-essay-magazine': {
    id: 'cd-essay-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mf2a132408b6f',
    qualification: 'concrete-diagnostician',
    noteTitle: 'コンクリート診断士 記述式｜模範答案集',
    title: 'コンクリート診断士 記述式｜模範答案集',
    description: 'コンクリート診断士試験 記述式（構造物の診断の問題）のフル模範答案集。建築・土木の入門2ケース（集合住宅の外壁劣化と予防保全／RC高架橋の剥落と第三者被害）と、塩害・中性化・ASR・凍害・疲労複合の劣化機構別5ケースを収録。答案の型と採点視点をまとめた解法ガイド1本付き。想定問題はオリジナル代表例、固有数値は置換前提。',
    shortTitle: 'コンクリート診断士 記述式 模範答案集',
    shortDescription: '構造物の診断のフル模範答案を8本。変状把握→劣化機構推定→調査→評価→対策の型を反復。',
    price: '¥2,980（8本セット）',
    badge: 'note 限定 教材',
  },
  'cd-marugoto-pack': {
    id: 'cd-marugoto-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m1526302c9c99',
    qualification: 'concrete-diagnostician',
    noteTitle: '診断士｜択一・記述式 まるごと',
    title: 'コンクリート診断士｜択一・記述式 まるごとパック',
    description: '四肢択一演習98問の印刷用PDFと、解法ガイド、建築・土木の入門2ケース、記述式13ケースを束ねる全17記事の総合教材。',
    shortTitle: '診断士 択一・記述式 まるごと',
    shortDescription: '択一98問PDF＋記述式全16記事を一括収録。',
    price: '¥6,980（17記事セット）',
    badge: 'note 限定 まるごとパック',
  },
  'cd-problem-a-pack': {
    id: 'cd-problem-a-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m864077343c10',
    qualification: 'concrete-diagnostician',
    noteTitle: '診断士 記述式｜入門パック',
    title: 'コンクリート診断士 記述式｜入門パック',
    description: '2019年度からの記述式（構造物の診断の問題・建築／土木から選択）に初めて取り組む受験者向けの全3記事。答案の型と採点視点をまとめた解法ガイドに、建築（集合住宅の外壁劣化と予防保全）と土木（RC高架橋の剥落と第三者被害）の模範答案を1本ずつ収録。',
    shortTitle: '診断士｜記述式 入門パック',
    shortDescription: '解法ガイドと建築・土木の模範答案2本を収録。',
    price: '¥1,980（3記事セット）',
    badge: 'note 限定 教材',
  },
  'cd-problem-b-pack': {
    id: 'cd-problem-b-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m629f8736f9c3',
    qualification: 'concrete-diagnostician',
    noteTitle: '診断士 記述式｜13ケース',
    title: 'コンクリート診断士 記述式｜13ケース',
    description: '劣化機構別5ケースと構造物別8ケースを統合した、記述式（構造物の診断の問題）の全13ケース。変状把握、劣化機構の推定、調査、評価、対策の型を横断して反復できる。解法ガイドを含む全14記事。',
    shortTitle: '診断士｜記述式 13ケース',
    shortDescription: '劣化機構別5＋構造物別8の全13ケース。',
    price: '¥4,980（14記事セット）',
    badge: 'note 限定 13ケース完全版',
  },
  'cd-road-bridge-pack': {
    id: 'cd-road-bridge-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m7a59ccbb7e47',
    qualification: 'concrete-diagnostician',
    noteTitle: '診断士 記述式｜道路・橋梁8ケース',
    title: 'コンクリート診断士 記述式｜道路・橋梁8ケース',
    description: '既存の塩害・ASR・凍害・疲労複合に、道路トンネル、PC橋、港湾桟橋、地震後のRC橋脚を加えた道路・橋梁系8ケース。解法ガイドを含む全9記事を、道路・橋梁の維持管理に携わる受験者向けに再収録する。',
    shortTitle: '診断士｜道路・橋梁8ケース',
    shortDescription: '道路・橋梁の変状を8ケースで答案化。解法ガイド付き。',
    price: '¥3,980（9記事セット）',
    badge: 'note 限定 立場別',
  },
  // コンクリート診断士の商品拡張（2026-09-20公開）。原稿は8本を一度だけ持ち、各パックへ再収録する。
  'cd-structure-case-bank': {
    id: 'cd-structure-case-bank',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/md94d10122def',
    qualification: 'concrete-diagnostician',
    noteTitle: '診断士 記述式｜構造物別8ケース',
    title: 'コンクリート診断士 記述式｜構造物別 想定8ケース',
    description: '下水処理施設、道路トンネル、立体駐車場、PC橋、配水池、港湾桟橋、RC橋脚、RC擁壁の8構造物を題材に、変状把握から劣化機構の推定、調査、評価、対策までを一貫して論じる、記述式（構造物の診断の問題）のオリジナル想定問題とフル模範答案集。',
    shortTitle: '診断士 記述式｜構造物別8ケース',
    shortDescription: '8構造物で、診断から対策までの答案構成を反復する。',
    price: '¥3,980（8本セット・単品各¥1,480）',
    badge: 'note 限定 教材',
  },
  'cd-takuitsu-98-pdf': {
    id: 'cd-takuitsu-98-pdf',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n4acd2c7a2f13',
    qualification: 'concrete-diagnostician',
    title: 'コンクリート診断士｜四肢択一演習98問 PDF',
    description: '変状、劣化機構、調査、診断、対策、維持管理の6分野を扱うオリジナル四肢択一演習98問のA4印刷用PDF。8回分・全選択肢解説つき。',
    shortTitle: '診断士｜四肢択一98問 PDF',
    shortDescription: '6分野のオリジナル四肢択一演習98問を印刷用PDFに。',
    price: '¥1,480',
    badge: 'note 限定 PDF教材',
  },
  'cd-water-underground-pack': {
    id: 'cd-water-underground-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m00172a143bcc',
    qualification: 'concrete-diagnostician',
    noteTitle: '診断士 記述式｜水・地下5ケース',
    title: 'コンクリート診断士 記述式｜水・地下5ケース',
    description: '中性化、下水処理施設の化学的侵食、道路トンネルの漏水・凍害、配水池のひび割れ・漏水、RC擁壁の初期欠陥・中性化を収録。水処理・地下構造物・擁壁の診断に近い受験者向けの5ケースと解法ガイド。',
    shortTitle: '診断士｜水・地下5ケース',
    shortDescription: '水処理・地下構造物・擁壁の5ケース。解法ガイド付き。',
    price: '¥2,980（6記事セット）',
    badge: 'note 限定 立場別',
  },
  // </generated:products concrete-diagnostician>

  // <generated:products concrete-chief-engineer> config/products.json から生成（npm run product -- gen）。手で直さない
  // 2026-09-17 公開（n25197277c5a9・¥980・境界=コンクリートの性質）。予想50問・配合計算12問・体系テキスト8章から一問一答 157 問へ再構成（note-fact-checker 155/157 一致）。
  'cce-anki-note': {
    id: 'cce-anki-note',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n25197277c5a9',
    qualification: 'concrete-chief-engineer',
    title: 'コンクリート主任技士｜四肢択一 直前暗記ノート（一問一答157問・8分野の数値と定義）',
    description: 'コンクリート主任技士 四肢択一の8分野（材料・性質・耐久性・配合設計・製造品質管理・施工・製品・構造設計）の頻出数値・定義・配合計算の公式を一問一答157問に整理した暗記ノート。出題分野から独自に整理。最初の分野（コンクリート用材料）は無料。',
    shortTitle: '主任技士 択一 直前暗記ノート',
    shortDescription: '8分野の数値・定義・公式を一問一答157問に。材料の分野は無料。',
    price: '¥980',
    badge: 'note 限定 教材',
  },
  // 2026-10-01（DN-0461）: note から記事・マガジンを削除。過去の販売・投稿の照合用に残す（published: false）。
  'cce-essay-magazine': {
    id: 'cce-essay-magazine',
    published: false,
    noteUrl: 'https://note.com/dobokunote/m/m758aba129301',
    qualification: 'concrete-chief-engineer',
    retiredAt: '2026-10-01',
    title: 'コンクリート主任技士 小論文｜伝わる答案の型 + テーマ別 模範答案集',
    description: 'コンクリート主任技士試験の小論文対策フル模範答案集。択一とは評価軸が異なる小論文（実務経験を技術論述に変換する試験）を、答案の型と4観点で攻略する。解法ガイド1本＋テーマ別フル模範小論文4本（耐久性・品質管理・環境配慮・施工トラブル）。各テーマは想定問題＋答案の方針＋1800字級以上のフル模範小論文（固有数値は置換前提）＋自己点検のポイント＋置換ガイドで構成。実在過去問の逐語再現はしない。',
    shortTitle: 'コンクリート主任技士 小論文 模範答案集',
    shortDescription: '解法ガイド＋テーマ別フル模範小論文4本（耐久性・品質管理・環境配慮・施工トラブル）。序論・本論・結論の型と採点4観点で攻略。',
    price: '¥2,480（5本セット）',
    badge: 'note 限定 教材',
  },
  // 無料の案内記事（原稿: content/note/コンクリート主任技士/小論文もくじ/article.md・noteId n3ced0cbfbb42・2026-10-17 公開）。価格・収録は持たない（civil-1-reading-guide と同型の無料単品）。
  // 2026-10-26: サイト guide-essay の先頭の商品カードを cce-essay-reiwa-pack からこのもくじへ替えるために登録。根拠は GA4（9/24〜10/21）で先頭の全40答案カードが表示80・クリック0、押されていたのは立場別カード（11クリック）。もくじは立場ごとの商品へ振り分ける入口。計測の比較は DN-0532。
  'cce-essay-mokuji': {
    id: 'cce-essay-mokuji',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n3ced0cbfbb42',
    qualification: 'concrete-chief-engineer',
    title: 'コンクリート主任技士 小論文｜8つの立場から選ぶ模範答案一覧（無料）',
    description: '自分の立場と練習したいテーマから小論文の模範答案を選ぶための無料の案内記事。生コン工場・プレキャスト工場・ゼネコン土木施工・維持管理補修・発注者・ゼネコン建築施工・設計コンサルタント・試験検査機関の8立場×5テーマ、全40答案を一覧にし、単品・立場別5テーマ集・合格パック・全40答案集のどれを選ぶか、重複購入を避ける選び方もまとめています。答案は仮想の実務モデルで、著者自身の職歴を意味しません。',
    shortTitle: '主任技士 小論文 立場別もくじ（無料）',
    shortDescription: '8つの立場×5テーマの全40答案から、自分の仕事に近い1本と必要な範囲の教材を選べる無料の一覧。',
    badge: 'note 無料 一覧',
    ctaCatch: '自分の仕事に近い小論文の答案が、立場から探せます',
    ctaButton: '無料のもくじで立場を選ぶ',
    ctaPose: 'pointing',
  },
  // 2026-10-01（DN-0461）: note から記事・マガジンを削除。過去の販売・投稿の照合用に残す（published: false）。
  'cce-essay-persona-pack': {
    id: 'cce-essay-persona-pack',
    published: false,
    noteUrl: 'https://note.com/dobokunote/m/m4ee0a96dce31',
    qualification: 'concrete-chief-engineer',
    retiredAt: '2026-10-01',
    title: 'コンクリート主任技士 小論文｜実務立場別 模範答案集（8つの実務立場×4テーマ 全32答案）',
    description: 'コンクリート主任技士試験の小論文を、受験者の実務立場ごとに書き分けた模範答案集。生コン工場・品質管理／プレキャストコンクリート製品工場／ゼネコン土木施工／ゼネコン建築施工／発注者・監督員／設計・建設コンサルタント／試験・検査機関／維持管理・補修の8立場それぞれについて、同じ4テーマ（品質管理・耐久性・環境配慮・施工トラブル）を立場固有の権限・判断対象・指標で具体化する。小論文は実務経験を技術論述に変換する試験であり、自分の権限では決められないことを書く「越権記述」が答案の説得力を損なうため、立場ごとに書ける論点と書けない論点を明示した。各記事は想定問題（オリジナル・逐語再現ではない）＋答案の方針＋序論・本論・結論のフル模範小論文（各2,200〜2,500字）＋自己点検のポイントのチェックポイント＋自分の案件への応用（置換ガイド）で構成。無料の「ペルソナ選択ガイド」で、勤務先と主な業務から自分に近い立場を3ステップで選べる。答案は各立場を想定した答案モデルであり、著者自身の実職歴を意味しない。',
    shortTitle: 'コンクリート主任技士 小論文 実務立場別答案集',
    shortDescription: '8つの実務立場×4テーマ＝全32答案。製造・施工・発注者・設計・試験・維持管理まで、自分の実務に近い立場で答案が書ける。',
    price: '¥5,980（33記事セット・単品¥1,480）',
    badge: 'note 限定 教材',
  },
  // 出題履歴の SSOT は config/cce-essay-history.json（テーマ id＝記事 frontmatter cceEssayTheme）。
  // 2026-09-30: 令和形式（1題・約1,000字）に合わせ、テーマ別5本（共通の(1)(2)(4)＋8立場の(3)）で作成。
  // 2026-10-03（DN-0523）: 1立場×1テーマの全40答案（¥5,980）へ組み替え、テーマ別5本は note から削除して原稿を content/sources/cce-persona-essays/令和形式テーマ別-8立場/ へ移した。
  // 無料の出題傾向分析は magazines/コンクリート主任技士-小論文テーマ別-令和形式/00-出題傾向分析。有料40本は magazines/コンクリート主任技士-令和形式-{NN-立場}/{MM-テーマ}/。
  // 2026-10-06: 単品 ¥980 → ¥1,480（DN-0545・EXP-016）に追随し単品合計 ¥39,200 → ¥59,200。セット ¥5,980 は据え置き。
  'cce-essay-reiwa-pack': {
    id: 'cce-essay-reiwa-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m97a0049a10de',
    qualification: 'concrete-chief-engineer',
    noteTitle: '主任技士 小論文｜令和形式 5テーマ×8立場',
    title: 'コンクリート主任技士 小論文｜令和形式 全40答案（5テーマ×8立場）',
    description: 'コンクリート主任技士試験の小論文を、令和2年度以降の「1題・約1,000字・行数指定」の形式で書くための模範答案集。平成24年度〜令和7年度の出題を突き合わせ、環境負荷低減／耐久性の向上・維持管理／生産性向上・DX／気候変動に対応した品質確保／担い手不足下の品質確保の5系統に整理した。5テーマを、生コン工場・プレキャスト工場・ゼネコン土木施工・維持管理補修・発注者・ゼネコン建築施工・設計コンサルタント・試験検査機関の8立場で1本ずつ書いた全40答案を収録。表題・業務との関係・今後の対策を立場ごとに決められる範囲で書き、現状と課題は同じテーマで共通にしている。立場別5テーマ・立場別合格パック・まるごとパックと同じ記事のため、それらの購入者は重複に注意。問題文は公式に公開されていないため、出題一覧は市販の過去問解説書と受験者の公開記事の突合によるもので、確度を併記している。答案は各立場を想定したモデルで、著者自身の職歴を意味しない。',
    shortTitle: 'コンクリート主任技士 小論文 令和形式テーマ別答案',
    shortDescription: '令和の1,000字形式で5テーマ×8立場の全40答案。自分の立場の答案と隣の立場を読み比べて、越権にならない線引きまで分かる。',
    price: '¥5,980（41記事セット・有料40記事＋無料1記事・単品合計¥59,200）',
    badge: 'note 限定 教材',
  },
  // 2026-10-03（DN-0523）: 立場別5テーマ（cce-reiwa-*-pack）と択一直前3点（予想50問・配合計算・暗記ノート）をまとめた合格パック。単品合計¥9,340。
  // 2026-10-06: 小論文の単品 ¥980 → ¥1,480（DN-0545・EXP-016）に追随し単品合計 ¥9,340 → ¥11,840。セット ¥3,980 は据え置き。
  'cce-goukaku-building-contractor-pack': {
    id: 'cce-goukaku-building-contractor-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m8cc3e86d9862',
    qualification: 'concrete-chief-engineer',
    noteTitle: '主任技士 合格パック｜ゼネコン建築施工の択一＋小論文',
    title: 'コンクリート主任技士 合格パック｜ゼネコン建築施工（択一直前3点＋小論文5テーマ）',
    description: 'コンクリート主任技士試験を、四肢択一と小論文の両方で仕上げるゼネコン建築施工向けのパック。択一は令和8年度 四肢択一 予想50問・配合計算 実戦演習12問・直前暗記ノート（一問一答157問）の3点、小論文はゼネコン建築施工の立場で書いた令和形式5テーマの模範答案と無料の出題傾向分析を収録。他の立場の答案も読みたい方は全40答案集かまるごとパックへ。予想問題・答案はオリジナルで、実在過去問の逐語再現ではありません。',
    shortTitle: '主任技士 合格パック ゼネコン建築施工',
    shortDescription: '択一直前3点＋ゼネコン建築施工の小論文5テーマ。',
    price: '¥3,980（9記事セット・択一3点＋小論文5テーマ＋無料1記事・単品合計¥11,840）',
    badge: 'note 限定 合格パック',
  },
  // 2026-10-03（DN-0523）: 立場別5テーマ（cce-reiwa-*-pack）と択一直前3点（予想50問・配合計算・暗記ノート）をまとめた合格パック。単品合計¥9,340。
  // 2026-10-06: 小論文の単品 ¥980 → ¥1,480（DN-0545・EXP-016）に追随し単品合計 ¥9,340 → ¥11,840。セット ¥3,980 は据え置き。
  'cce-goukaku-civil-contractor-pack': {
    id: 'cce-goukaku-civil-contractor-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/ma8f11487f4cc',
    qualification: 'concrete-chief-engineer',
    noteTitle: '主任技士 合格パック｜ゼネコン土木施工の択一＋小論文',
    title: 'コンクリート主任技士 合格パック｜ゼネコン土木施工（択一直前3点＋小論文5テーマ）',
    description: 'コンクリート主任技士試験を、四肢択一と小論文の両方で仕上げるゼネコン土木施工向けのパック。択一は令和8年度 四肢択一 予想50問・配合計算 実戦演習12問・直前暗記ノート（一問一答157問）の3点、小論文はゼネコン土木施工の立場で書いた令和形式5テーマの模範答案と無料の出題傾向分析を収録。他の立場の答案も読みたい方は全40答案集かまるごとパックへ。予想問題・答案はオリジナルで、実在過去問の逐語再現ではありません。',
    shortTitle: '主任技士 合格パック ゼネコン土木施工',
    shortDescription: '択一直前3点＋ゼネコン土木施工の小論文5テーマ。',
    price: '¥3,980（9記事セット・択一3点＋小論文5テーマ＋無料1記事・単品合計¥11,840）',
    badge: 'note 限定 合格パック',
  },
  // 2026-10-03（DN-0523）: 立場別5テーマ（cce-reiwa-*-pack）と択一直前3点（予想50問・配合計算・暗記ノート）をまとめた合格パック。単品合計¥9,340。
  // 2026-10-06: 小論文の単品 ¥980 → ¥1,480（DN-0545・EXP-016）に追随し単品合計 ¥9,340 → ¥11,840。セット ¥3,980 は据え置き。
  'cce-goukaku-design-consultant-pack': {
    id: 'cce-goukaku-design-consultant-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m4452b47516ca',
    qualification: 'concrete-chief-engineer',
    noteTitle: '主任技士 合格パック｜設計コンサルタントの択一＋小論文',
    title: 'コンクリート主任技士 合格パック｜設計コンサルタント（択一直前3点＋小論文5テーマ）',
    description: 'コンクリート主任技士試験を、四肢択一と小論文の両方で仕上げる設計コンサルタント向けのパック。択一は令和8年度 四肢択一 予想50問・配合計算 実戦演習12問・直前暗記ノート（一問一答157問）の3点、小論文は設計コンサルタントの立場で書いた令和形式5テーマの模範答案と無料の出題傾向分析を収録。他の立場の答案も読みたい方は全40答案集かまるごとパックへ。予想問題・答案はオリジナルで、実在過去問の逐語再現ではありません。',
    shortTitle: '主任技士 合格パック 設計コンサルタント',
    shortDescription: '択一直前3点＋設計コンサルタントの小論文5テーマ。',
    price: '¥3,980（9記事セット・択一3点＋小論文5テーマ＋無料1記事・単品合計¥11,840）',
    badge: 'note 限定 合格パック',
  },
  // 2026-10-03（DN-0523）: 立場別5テーマ（cce-reiwa-*-pack）と択一直前3点（予想50問・配合計算・暗記ノート）をまとめた合格パック。単品合計¥9,340。
  // 2026-10-06: 小論文の単品 ¥980 → ¥1,480（DN-0545・EXP-016）に追随し単品合計 ¥9,340 → ¥11,840。セット ¥3,980 は据え置き。
  'cce-goukaku-maintenance-pack': {
    id: 'cce-goukaku-maintenance-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mc91d56e58449',
    qualification: 'concrete-chief-engineer',
    noteTitle: '主任技士 合格パック｜維持管理・補修の択一＋小論文',
    title: 'コンクリート主任技士 合格パック｜維持管理・補修（択一直前3点＋小論文5テーマ）',
    description: 'コンクリート主任技士試験を、四肢択一と小論文の両方で仕上げる維持管理・補修向けのパック。択一は令和8年度 四肢択一 予想50問・配合計算 実戦演習12問・直前暗記ノート（一問一答157問）の3点、小論文は維持管理・補修の立場で書いた令和形式5テーマの模範答案と無料の出題傾向分析を収録。他の立場の答案も読みたい方は全40答案集かまるごとパックへ。予想問題・答案はオリジナルで、実在過去問の逐語再現ではありません。',
    shortTitle: '主任技士 合格パック 維持管理・補修',
    shortDescription: '択一直前3点＋維持管理・補修の小論文5テーマ。',
    price: '¥3,980（9記事セット・択一3点＋小論文5テーマ＋無料1記事・単品合計¥11,840）',
    badge: 'note 限定 合格パック',
  },
  // 2026-10-03（DN-0523）: 立場別5テーマ（cce-reiwa-*-pack）と択一直前3点（予想50問・配合計算・暗記ノート）をまとめた合格パック。単品合計¥9,340。
  // 2026-10-06: 小論文の単品 ¥980 → ¥1,480（DN-0545・EXP-016）に追随し単品合計 ¥9,340 → ¥11,840。セット ¥3,980 は据え置き。
  'cce-goukaku-namacon-pack': {
    id: 'cce-goukaku-namacon-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mcb9747146a71',
    qualification: 'concrete-chief-engineer',
    noteTitle: '主任技士 合格パック｜生コン工場の択一＋小論文',
    title: 'コンクリート主任技士 合格パック｜生コン工場（択一直前3点＋小論文5テーマ）',
    description: 'コンクリート主任技士試験を、四肢択一と小論文の両方で仕上げる生コン工場向けのパック。択一は令和8年度 四肢択一 予想50問・配合計算 実戦演習12問・直前暗記ノート（一問一答157問）の3点、小論文は生コン工場の立場で書いた令和形式5テーマの模範答案と無料の出題傾向分析を収録。他の立場の答案も読みたい方は全40答案集かまるごとパックへ。予想問題・答案はオリジナルで、実在過去問の逐語再現ではありません。',
    shortTitle: '主任技士 合格パック 生コン工場',
    shortDescription: '択一直前3点＋生コン工場の小論文5テーマ。',
    price: '¥3,980（9記事セット・択一3点＋小論文5テーマ＋無料1記事・単品合計¥11,840）',
    badge: 'note 限定 合格パック',
  },
  // 2026-10-03（DN-0523）: 立場別5テーマ（cce-reiwa-*-pack）と択一直前3点（予想50問・配合計算・暗記ノート）をまとめた合格パック。単品合計¥9,340。
  // 2026-10-06: 小論文の単品 ¥980 → ¥1,480（DN-0545・EXP-016）に追随し単品合計 ¥9,340 → ¥11,840。セット ¥3,980 は据え置き。
  'cce-goukaku-owner-pack': {
    id: 'cce-goukaku-owner-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mb6f1286cfb21',
    qualification: 'concrete-chief-engineer',
    noteTitle: '主任技士 合格パック｜発注者・監督員の択一＋小論文',
    title: 'コンクリート主任技士 合格パック｜発注者・監督員（択一直前3点＋小論文5テーマ）',
    description: 'コンクリート主任技士試験を、四肢択一と小論文の両方で仕上げる発注者・監督員向けのパック。択一は令和8年度 四肢択一 予想50問・配合計算 実戦演習12問・直前暗記ノート（一問一答157問）の3点、小論文は発注者・監督員の立場で書いた令和形式5テーマの模範答案と無料の出題傾向分析を収録。他の立場の答案も読みたい方は全40答案集かまるごとパックへ。予想問題・答案はオリジナルで、実在過去問の逐語再現ではありません。',
    shortTitle: '主任技士 合格パック 発注者・監督員',
    shortDescription: '択一直前3点＋発注者・監督員の小論文5テーマ。',
    price: '¥3,980（9記事セット・択一3点＋小論文5テーマ＋無料1記事・単品合計¥11,840）',
    badge: 'note 限定 合格パック',
  },
  // 2026-10-03（DN-0523）: 立場別5テーマ（cce-reiwa-*-pack）と択一直前3点（予想50問・配合計算・暗記ノート）をまとめた合格パック。単品合計¥9,340。
  // 2026-10-06: 小論文の単品 ¥980 → ¥1,480（DN-0545・EXP-016）に追随し単品合計 ¥9,340 → ¥11,840。セット ¥3,980 は据え置き。
  'cce-goukaku-precast-pack': {
    id: 'cce-goukaku-precast-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m3daa98f03bef',
    qualification: 'concrete-chief-engineer',
    noteTitle: '主任技士 合格パック｜プレキャスト工場の択一＋小論文',
    title: 'コンクリート主任技士 合格パック｜プレキャスト工場（択一直前3点＋小論文5テーマ）',
    description: 'コンクリート主任技士試験を、四肢択一と小論文の両方で仕上げるプレキャスト工場向けのパック。択一は令和8年度 四肢択一 予想50問・配合計算 実戦演習12問・直前暗記ノート（一問一答157問）の3点、小論文はプレキャスト工場の立場で書いた令和形式5テーマの模範答案と無料の出題傾向分析を収録。他の立場の答案も読みたい方は全40答案集かまるごとパックへ。予想問題・答案はオリジナルで、実在過去問の逐語再現ではありません。',
    shortTitle: '主任技士 合格パック プレキャスト工場',
    shortDescription: '択一直前3点＋プレキャスト工場の小論文5テーマ。',
    price: '¥3,980（9記事セット・択一3点＋小論文5テーマ＋無料1記事・単品合計¥11,840）',
    badge: 'note 限定 合格パック',
  },
  // 2026-10-03（DN-0523）: 立場別5テーマ（cce-reiwa-*-pack）と択一直前3点（予想50問・配合計算・暗記ノート）をまとめた合格パック。単品合計¥9,340。
  // 2026-10-06: 小論文の単品 ¥980 → ¥1,480（DN-0545・EXP-016）に追随し単品合計 ¥9,340 → ¥11,840。セット ¥3,980 は据え置き。
  'cce-goukaku-testing-pack': {
    id: 'cce-goukaku-testing-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m9f64a8b08855',
    qualification: 'concrete-chief-engineer',
    noteTitle: '主任技士 合格パック｜試験・検査機関の択一＋小論文',
    title: 'コンクリート主任技士 合格パック｜試験・検査機関（択一直前3点＋小論文5テーマ）',
    description: 'コンクリート主任技士試験を、四肢択一と小論文の両方で仕上げる試験・検査機関向けのパック。択一は令和8年度 四肢択一 予想50問・配合計算 実戦演習12問・直前暗記ノート（一問一答157問）の3点、小論文は試験・検査機関の立場で書いた令和形式5テーマの模範答案と無料の出題傾向分析を収録。他の立場の答案も読みたい方は全40答案集かまるごとパックへ。予想問題・答案はオリジナルで、実在過去問の逐語再現ではありません。',
    shortTitle: '主任技士 合格パック 試験・検査機関',
    shortDescription: '択一直前3点＋試験・検査機関の小論文5テーマ。',
    price: '¥3,980（9記事セット・択一3点＋小論文5テーマ＋無料1記事・単品合計¥11,840）',
    badge: 'note 限定 合格パック',
  },
  // 原稿配置: content/note/コンクリート主任技士/magazines/コンクリート主任技士-まるごとパック/
  // コンクリート主任技士のまとめ買いパック（2026-09-04 新設・2026-10-01 組み替え）。
  // 2026-10-01（DN-0461）: 小論文を旧・序論本論結論型（模範答案集5本・実務立場別33記事）から
  // 令和形式テーマ別6本（cce-essay-reiwa-pack）へ差し替え、旧版の記事・マガジンは note から削除した。
  // 価格は ¥9,800 → ¥4,980（単品合計 ¥11,840）。¥9,800 は実売0で、主任技士の実売は ¥980〜¥1,480 の単品だけ。
  // 他資格で売れている ¥3,480〜¥5,480 帯（総監コアパック・2級想定工事バンク）に合わせた。
  // サイト CTA は有料マガジン直行でなく無料の索引記事へ着地させる（civil まるごとと同型）。
  // 2026-10-03（DN-0523）: 小論文を 1立場×1テーマの全40答案（cce-essay-reiwa-pack ¥5,980）へ組み替え、¥7,980・45記事へ。立場別5テーマ（¥2,480）・立場別合格パック（¥3,980）が下段に入る。
  // 2026-10-06: 小論文の単品 ¥980 → ¥1,480（DN-0545・EXP-016）に追随し単品合計 ¥43,640 → ¥63,640。セット ¥7,980 は据え置き。
  'cce-marugoto-pack': {
    id: 'cce-marugoto-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m09d20bfd9738',
    qualification: 'concrete-chief-engineer',
    noteTitle: 'コンクリート主任技士 まるごとパック',
    landingUrl: 'https://note.com/dobokunote/n/n5395599af1f8',
    title: 'コンクリート主任技士 まるごとパック（択一＋小論文＋配合計算＋直前暗記）',
    description: 'コンクリート主任技士の四肢択一と小論文を1つで対策するパック。柱①小論文 令和形式テーマ別模範答案（令和2年度以降の1題・約1,000字・行数指定の形式。環境負荷低減／耐久性の向上・維持管理／生産性向上・DX／気候変動と品質確保／担い手不足と品質確保の5テーマを8つの実務立場で1本ずつ書いた全40答案＋無料の出題傾向分析）、柱②令和8年度 四肢択一 予想50問（8分野・全選択肢の正誤理由・分野別採点表）、柱③配合計算 実戦演習12問（途中式・全誤答肢解説）、柱④直前暗記ノート（一問一答157問）を収録する。想定問題・予想問題はオリジナルで、実在過去問の逐語再現ではない。※合格を保証するものではありません。2026年10月に小論文を令和形式の全40答案へ差し替え。',
    shortTitle: 'コンクリート主任技士 まるごとパック',
    shortDescription: '令和形式の小論文（5テーマ×8立場の全40答案）と択一（予想50問・配合計算・暗記ノート）を1つに束ねた最上位パック。',
    price: '¥7,980（45記事セット・単品合計¥63,640）',
    badge: 'note 限定 教材',
    ctaCatch: '択一と小論文、どちらも中途半端になっていませんか',
    ctaButton: 'まるごとパックの案内を見てみる',
    ctaPose: 'good-sign',
  },
  // 原稿配置: content/note/コンクリート主任技士/配合計算-実戦演習/article.md
  // 小論文ラインに対する択一の入口商品。既存 Kindle g-02 の過去問本文は流用せず、
  // note 専用のオリジナル計算問題12問（途中式・全選択肢解説）で KDP Select と分離する。
  // 公開後は primary/textbook-mix-design の2面から分野一致で送客する。
  'cce-mix-calculation-practice': {
    id: 'cce-mix-calculation-practice',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n5a55ae6dc16b',
    qualification: 'concrete-chief-engineer',
    title: 'コンクリート主任技士｜配合計算 実戦演習12問（途中式・全選択肢解説）',
    description: 'コンクリート主任技士の四肢択一で頻出する配合計算を、note専用のオリジナル問題12問で反復する実戦教材。水セメント比、表面水補正、絶対容積、細骨材率、空気量、混合結合材、配合修正、減水率までを収録し、正答の途中式と3つの誤答原因を全問解説する。',
    shortTitle: '主任技士 配合計算 実戦演習12問',
    shortDescription: '配合計算12問。途中式と全選択肢の誤答原因まで解説。',
    price: '¥1,480',
    badge: 'note 限定 教材',
  },
  // 2026-10-01（DN-0461）: note から記事・マガジンを削除。過去の販売・投稿の照合用に残す（published: false）。
  'cce-persona-building-contractor-pack': {
    id: 'cce-persona-building-contractor-pack',
    published: false,
    noteUrl: 'https://note.com/dobokunote/m/m1d67b91fe039',
    qualification: 'concrete-chief-engineer',
    retiredAt: '2026-10-01',
    title: '主任技士 小論文｜建築施工の4テーマ',
    description: 'ゼネコン建築施工の実務からコンクリート主任技士の小論文を組み立てたい方へ。品質管理・耐久性・環境配慮・施工トラブルの4テーマを収録。建築工事の受入れ・施工・養生を、躯体品質の確保につなげて書くための想定問題、フル模範小論文、チェックポイント、置換ガイドをまとめました。有料4記事＋無料の立場選択ガイド1記事です。答案は仮想の実務モデルで、著者自身の職歴を意味しません。実務立場別全32答案集・まるごとパックと同じ記事を収録しています。これらの購入者は追加購入不要です。',
    shortTitle: '主任技士 建築施工 小論文4テーマ',
    shortDescription: '建築工事の受入れ・施工・養生を、躯体品質の確保につなげて書く。品質管理・耐久性・環境配慮・施工トラブルの4答案と無料ガイド。',
    price: '¥2,980（5記事セット・有料4記事＋無料ガイド）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-10-01（DN-0461）: note から記事・マガジンを削除。過去の販売・投稿の照合用に残す（published: false）。
  'cce-persona-civil-contractor-pack': {
    id: 'cce-persona-civil-contractor-pack',
    published: false,
    noteUrl: 'https://note.com/dobokunote/m/m8af7494fcabf',
    qualification: 'concrete-chief-engineer',
    retiredAt: '2026-10-01',
    title: '主任技士 小論文｜土木施工の4テーマ',
    description: 'ゼネコン土木施工の実務からコンクリート主任技士の小論文を組み立てたい方へ。品質管理・耐久性・環境配慮・施工トラブルの4テーマを収録。受入れ・打込み・養生・施工体制を、施工者の責任範囲で書くための想定問題、フル模範小論文、チェックポイント、置換ガイドをまとめました。有料4記事＋無料の立場選択ガイド1記事です。答案は仮想の実務モデルで、著者自身の職歴を意味しません。実務立場別全32答案集・まるごとパックと同じ記事を収録しています。これらの購入者は追加購入不要です。',
    shortTitle: '主任技士 土木施工 小論文4テーマ',
    shortDescription: '受入れ・打込み・養生・施工体制を、施工者の責任範囲で書く。品質管理・耐久性・環境配慮・施工トラブルの4答案と無料ガイド。',
    price: '¥2,980（5記事セット・有料4記事＋無料ガイド）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-10-01（DN-0461）: note から記事・マガジンを削除。過去の販売・投稿の照合用に残す（published: false）。
  'cce-persona-design-consultant-pack': {
    id: 'cce-persona-design-consultant-pack',
    published: false,
    noteUrl: 'https://note.com/dobokunote/m/mc34747eabe91',
    qualification: 'concrete-chief-engineer',
    retiredAt: '2026-10-01',
    title: '主任技士 小論文｜設計コンサルの4テーマ',
    description: '設計コンサルの実務からコンクリート主任技士の小論文を組み立てたい方へ。品質管理・耐久性・環境配慮・施工トラブルの4テーマを収録。設計条件・材料選定・耐久性照査を、設計者の責任範囲で書くための想定問題、フル模範小論文、チェックポイント、置換ガイドをまとめました。有料4記事＋無料の立場選択ガイド1記事です。答案は仮想の実務モデルで、著者自身の職歴を意味しません。実務立場別全32答案集・まるごとパックと同じ記事を収録しています。これらの購入者は追加購入不要です。',
    shortTitle: '主任技士 設計コンサル 小論文4テーマ',
    shortDescription: '設計条件・材料選定・耐久性照査を、設計者の責任範囲で書く。品質管理・耐久性・環境配慮・施工トラブルの4答案と無料ガイド。',
    price: '¥2,980（5記事セット・有料4記事＋無料ガイド）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-10-01（DN-0461）: note から記事・マガジンを削除。過去の販売・投稿の照合用に残す（published: false）。
  'cce-persona-maintenance-pack': {
    id: 'cce-persona-maintenance-pack',
    published: false,
    noteUrl: 'https://note.com/dobokunote/m/m842b2a1c7c1f',
    qualification: 'concrete-chief-engineer',
    retiredAt: '2026-10-01',
    title: '主任技士 小論文｜維持管理補修の4テーマ',
    description: '維持管理・補修の実務からコンクリート主任技士の小論文を組み立てたい方へ。品質管理・耐久性・環境配慮・施工トラブルの4テーマを収録。調査・診断・補修計画・施工後の確認を、維持管理の仕事につなげて書くための想定問題、フル模範小論文、チェックポイント、置換ガイドをまとめました。有料4記事＋無料の立場選択ガイド1記事です。答案は仮想の実務モデルで、著者自身の職歴を意味しません。実務立場別全32答案集・まるごとパックと同じ記事を収録しています。これらの購入者は追加購入不要です。',
    shortTitle: '主任技士 維持管理補修 小論文4テーマ',
    shortDescription: '調査・診断・補修計画・施工後の確認を、維持管理の仕事につなげて書く。品質管理・耐久性・環境配慮・施工トラブルの4答案と無料ガイド。',
    price: '¥2,980（5記事セット・有料4記事＋無料ガイド）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-10-01（DN-0461）: note から記事・マガジンを削除。過去の販売・投稿の照合用に残す（published: false）。
  'cce-persona-namacon-pack': {
    id: 'cce-persona-namacon-pack',
    published: false,
    noteUrl: 'https://note.com/dobokunote/m/me1d498428b43',
    qualification: 'concrete-chief-engineer',
    retiredAt: '2026-10-01',
    title: '主任技士 小論文｜生コン工場の4テーマ',
    description: '生コン工場の実務からコンクリート主任技士の小論文を組み立てたい方へ。品質管理・耐久性・環境配慮・施工トラブルの4テーマを収録。製造・配合・出荷管理の判断を、購入者や施工者の権限と区別して書くための想定問題、フル模範小論文、チェックポイント、置換ガイドをまとめました。有料4記事＋無料の立場選択ガイド1記事です。答案は仮想の実務モデルで、著者自身の職歴を意味しません。実務立場別全32答案集・まるごとパックと同じ記事を収録しています。これらの購入者は追加購入不要です。',
    shortTitle: '主任技士 生コン工場 小論文4テーマ',
    shortDescription: '製造・配合・出荷管理の判断を、購入者や施工者の権限と区別して書く。品質管理・耐久性・環境配慮・施工トラブルの4答案と無料ガイド。',
    price: '¥2,980（5記事セット・有料4記事＋無料ガイド）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-10-01（DN-0461）: note から記事・マガジンを削除。過去の販売・投稿の照合用に残す（published: false）。
  'cce-persona-owner-pack': {
    id: 'cce-persona-owner-pack',
    published: false,
    noteUrl: 'https://note.com/dobokunote/m/ma33ab3cc69e2',
    qualification: 'concrete-chief-engineer',
    retiredAt: '2026-10-01',
    title: '主任技士 小論文｜発注者の4テーマ',
    description: '発注者・監督員の実務からコンクリート主任技士の小論文を組み立てたい方へ。品質管理・耐久性・環境配慮・施工トラブルの4テーマを収録。要求性能・監督・検査・協議を軸に、施工者と役割を分けて書くための想定問題、フル模範小論文、チェックポイント、置換ガイドをまとめました。有料4記事＋無料の立場選択ガイド1記事です。答案は仮想の実務モデルで、著者自身の職歴を意味しません。実務立場別全32答案集・まるごとパックと同じ記事を収録しています。これらの購入者は追加購入不要です。',
    shortTitle: '主任技士 発注者 小論文4テーマ',
    shortDescription: '要求性能・監督・検査・協議を軸に、施工者と役割を分けて書く。品質管理・耐久性・環境配慮・施工トラブルの4答案と無料ガイド。',
    price: '¥2,980（5記事セット・有料4記事＋無料ガイド）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-10-01（DN-0461）: note から記事・マガジンを削除。過去の販売・投稿の照合用に残す（published: false）。
  'cce-persona-precast-pack': {
    id: 'cce-persona-precast-pack',
    published: false,
    noteUrl: 'https://note.com/dobokunote/m/mf2e0acf10805',
    qualification: 'concrete-chief-engineer',
    retiredAt: '2026-10-01',
    title: '主任技士 小論文｜プレキャスト工場の4テーマ',
    description: 'プレキャスト工場の実務からコンクリート主任技士の小論文を組み立てたい方へ。品質管理・耐久性・環境配慮・施工トラブルの4テーマを収録。製品製造・養生・工場検査を軸に、工場側の改善判断を書くための想定問題、フル模範小論文、チェックポイント、置換ガイドをまとめました。有料4記事＋無料の立場選択ガイド1記事です。答案は仮想の実務モデルで、著者自身の職歴を意味しません。実務立場別全32答案集・まるごとパックと同じ記事を収録しています。これらの購入者は追加購入不要です。',
    shortTitle: '主任技士 プレキャスト工場 小論文4テーマ',
    shortDescription: '製品製造・養生・工場検査を軸に、工場側の改善判断を書く。品質管理・耐久性・環境配慮・施工トラブルの4答案と無料ガイド。',
    price: '¥2,980（5記事セット・有料4記事＋無料ガイド）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-10-01（DN-0461）: note から記事・マガジンを削除。過去の販売・投稿の照合用に残す（published: false）。
  'cce-persona-testing-pack': {
    id: 'cce-persona-testing-pack',
    published: false,
    noteUrl: 'https://note.com/dobokunote/m/m8bc94bb05c0a',
    qualification: 'concrete-chief-engineer',
    retiredAt: '2026-10-01',
    title: '主任技士 小論文｜試験検査機関の4テーマ',
    description: '試験・検査機関の実務からコンクリート主任技士の小論文を組み立てたい方へ。品質管理・耐久性・環境配慮・施工トラブルの4テーマを収録。試験計画・測定・精度管理・報告を、検査機関の判断として書くための想定問題、フル模範小論文、チェックポイント、置換ガイドをまとめました。有料4記事＋無料の立場選択ガイド1記事です。答案は仮想の実務モデルで、著者自身の職歴を意味しません。実務立場別全32答案集・まるごとパックと同じ記事を収録しています。これらの購入者は追加購入不要です。',
    shortTitle: '主任技士 試験検査機関 小論文4テーマ',
    shortDescription: '試験計画・測定・精度管理・報告を、検査機関の判断として書く。品質管理・耐久性・環境配慮・施工トラブルの4答案と無料ガイド。',
    price: '¥2,980（5記事セット・有料4記事＋無料ガイド）',
    badge: 'note 実務立場別 教材',
  },
  // 原稿配置: content/note/コンクリート主任技士/四肢択一-R8予想50問/article.md
  // 分野別8記事の計画を、読者が一度に模試運用できる単品50問へ統合して実装。
  // 8分野を横断し、正答だけでなく全誤答肢の理由と分野別採点表を収録する。
  'cce-r8-mc-50': {
    id: 'cce-r8-mc-50',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/nfad294307263',
    qualification: 'concrete-chief-engineer',
    title: 'コンクリート主任技士｜令和8年度 四肢択一 予想50問＋施工14問（8分野・全選択肢解説）',
    description: 'コンクリート主任技士の令和8年度四肢択一対策として、材料・性質・耐久性・配合・製造品質管理・施工・製品・構造設計の8分野を横断するオリジナル予想50問に、本番で約3分の1を占める施工の追加14問を加えた計64問。配合・統計は途中式、全問に4肢の正誤理由、分野別採点表と無料テキストへの復習導線を付ける。出題的中を保証するものではない。',
    shortTitle: '主任技士 R8四肢択一 予想50問＋施工14問',
    shortDescription: '8分野50問＋施工14問の計64問。全誤答肢の理由と分野別採点表つき。',
    price: '¥1,980',
    badge: 'R8 予想教材',
  },
  // 2026-10-03（DN-0523）: 1立場×1テーマの40本（各¥980）を立場ごとの5テーマにまとめたマガジン。無料の出題傾向分析も再収録する。
  // 立場と置き場の対応は content/note/コンクリート主任技士/noteコンテンツ計画.md。旧 cce-persona-*-pack（2026-10-01 削除）は販売記録の照合用なので id を再利用しない。
  // 2026-10-06: 単品 ¥980 → ¥1,480（DN-0545・EXP-016）に追随し単品合計 ¥4,900 → ¥7,400。セット ¥2,480 は据え置き。
  'cce-reiwa-building-contractor-pack': {
    id: 'cce-reiwa-building-contractor-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m0595b4b179e0',
    qualification: 'concrete-chief-engineer',
    noteTitle: '主任技士 小論文｜ゼネコン建築施工 令和形式5テーマ',
    title: 'コンクリート主任技士 小論文｜ゼネコン建築施工の令和形式 5テーマ模範答案',
    description: 'ゼネコン建築施工の実務からコンクリート主任技士の小論文を書きたい方へ。令和2年度以降の「1題・約1,000字・行数指定」の形式で、環境負荷低減・耐久性の向上と維持管理・生産性向上とDX・気候変動に対応した品質確保・担い手不足下の品質確保の5テーマをゼネコン建築施工の立場で書いた模範答案を収録。建築工事の受入れ・施工・養生を、躯体品質の確保につなげて書くための表題・業務との関係・今後の対策を、この立場の権限に合わせて書いています。有料5記事＋無料の出題傾向分析1記事。答案は仮想の実務モデルで、著者自身の職歴を意味しません。全40答案集・合格パック・まるごとパックと同じ記事のため、それらの購入者は追加購入不要です。',
    shortTitle: '主任技士 ゼネコン建築施工 小論文5テーマ',
    shortDescription: '建築工事の受入れ・施工・養生を、躯体品質の確保につなげて書く。令和形式5テーマの答案と無料の出題傾向分析。',
    price: '¥2,480（6記事セット・有料5記事＋無料1記事・単品合計¥7,400）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-10-03（DN-0523）: 1立場×1テーマの40本（各¥980）を立場ごとの5テーマにまとめたマガジン。無料の出題傾向分析も再収録する。
  // 立場と置き場の対応は content/note/コンクリート主任技士/noteコンテンツ計画.md。旧 cce-persona-*-pack（2026-10-01 削除）は販売記録の照合用なので id を再利用しない。
  // 2026-10-06: 単品 ¥980 → ¥1,480（DN-0545・EXP-016）に追随し単品合計 ¥4,900 → ¥7,400。セット ¥2,480 は据え置き。
  'cce-reiwa-civil-contractor-pack': {
    id: 'cce-reiwa-civil-contractor-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m1b555fe40131',
    qualification: 'concrete-chief-engineer',
    noteTitle: '主任技士 小論文｜ゼネコン土木施工 令和形式5テーマ',
    title: 'コンクリート主任技士 小論文｜ゼネコン土木施工の令和形式 5テーマ模範答案',
    description: 'ゼネコン土木施工の実務からコンクリート主任技士の小論文を書きたい方へ。令和2年度以降の「1題・約1,000字・行数指定」の形式で、環境負荷低減・耐久性の向上と維持管理・生産性向上とDX・気候変動に対応した品質確保・担い手不足下の品質確保の5テーマをゼネコン土木施工の立場で書いた模範答案を収録。受入れ・打込み・養生・施工体制を、施工者の責任範囲で書くための表題・業務との関係・今後の対策を、この立場の権限に合わせて書いています。有料5記事＋無料の出題傾向分析1記事。答案は仮想の実務モデルで、著者自身の職歴を意味しません。全40答案集・合格パック・まるごとパックと同じ記事のため、それらの購入者は追加購入不要です。',
    shortTitle: '主任技士 ゼネコン土木施工 小論文5テーマ',
    shortDescription: '受入れ・打込み・養生・施工体制を、施工者の責任範囲で書く。令和形式5テーマの答案と無料の出題傾向分析。',
    price: '¥2,480（6記事セット・有料5記事＋無料1記事・単品合計¥7,400）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-10-03（DN-0523）: 1立場×1テーマの40本（各¥980）を立場ごとの5テーマにまとめたマガジン。無料の出題傾向分析も再収録する。
  // 立場と置き場の対応は content/note/コンクリート主任技士/noteコンテンツ計画.md。旧 cce-persona-*-pack（2026-10-01 削除）は販売記録の照合用なので id を再利用しない。
  // 2026-10-06: 単品 ¥980 → ¥1,480（DN-0545・EXP-016）に追随し単品合計 ¥4,900 → ¥7,400。セット ¥2,480 は据え置き。
  'cce-reiwa-design-consultant-pack': {
    id: 'cce-reiwa-design-consultant-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m0dff629807db',
    qualification: 'concrete-chief-engineer',
    noteTitle: '主任技士 小論文｜設計コンサルタント 令和形式5テーマ',
    title: 'コンクリート主任技士 小論文｜設計コンサルタントの令和形式 5テーマ模範答案',
    description: '設計コンサルタントの実務からコンクリート主任技士の小論文を書きたい方へ。令和2年度以降の「1題・約1,000字・行数指定」の形式で、環境負荷低減・耐久性の向上と維持管理・生産性向上とDX・気候変動に対応した品質確保・担い手不足下の品質確保の5テーマを設計コンサルタントの立場で書いた模範答案を収録。設計条件・材料選定・耐久性照査を、設計者の責任範囲で書くための表題・業務との関係・今後の対策を、この立場の権限に合わせて書いています。有料5記事＋無料の出題傾向分析1記事。答案は仮想の実務モデルで、著者自身の職歴を意味しません。全40答案集・合格パック・まるごとパックと同じ記事のため、それらの購入者は追加購入不要です。',
    shortTitle: '主任技士 設計コンサルタント 小論文5テーマ',
    shortDescription: '設計条件・材料選定・耐久性照査を、設計者の責任範囲で書く。令和形式5テーマの答案と無料の出題傾向分析。',
    price: '¥2,480（6記事セット・有料5記事＋無料1記事・単品合計¥7,400）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-10-03（DN-0523）: 1立場×1テーマの40本（各¥980）を立場ごとの5テーマにまとめたマガジン。無料の出題傾向分析も再収録する。
  // 立場と置き場の対応は content/note/コンクリート主任技士/noteコンテンツ計画.md。旧 cce-persona-*-pack（2026-10-01 削除）は販売記録の照合用なので id を再利用しない。
  // 2026-10-06: 単品 ¥980 → ¥1,480（DN-0545・EXP-016）に追随し単品合計 ¥4,900 → ¥7,400。セット ¥2,480 は据え置き。
  'cce-reiwa-maintenance-pack': {
    id: 'cce-reiwa-maintenance-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m155421580ea3',
    qualification: 'concrete-chief-engineer',
    noteTitle: '主任技士 小論文｜維持管理・補修 令和形式5テーマ',
    title: 'コンクリート主任技士 小論文｜維持管理・補修の令和形式 5テーマ模範答案',
    description: '維持管理・補修の実務からコンクリート主任技士の小論文を書きたい方へ。令和2年度以降の「1題・約1,000字・行数指定」の形式で、環境負荷低減・耐久性の向上と維持管理・生産性向上とDX・気候変動に対応した品質確保・担い手不足下の品質確保の5テーマを維持管理・補修の立場で書いた模範答案を収録。調査・診断・補修計画・施工後の確認を、維持管理の仕事につなげて書くための表題・業務との関係・今後の対策を、この立場の権限に合わせて書いています。有料5記事＋無料の出題傾向分析1記事。答案は仮想の実務モデルで、著者自身の職歴を意味しません。全40答案集・合格パック・まるごとパックと同じ記事のため、それらの購入者は追加購入不要です。',
    shortTitle: '主任技士 維持管理・補修 小論文5テーマ',
    shortDescription: '調査・診断・補修計画・施工後の確認を、維持管理の仕事につなげて書く。令和形式5テーマの答案と無料の出題傾向分析。',
    price: '¥2,480（6記事セット・有料5記事＋無料1記事・単品合計¥7,400）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-10-03（DN-0523）: 1立場×1テーマの40本（各¥980）を立場ごとの5テーマにまとめたマガジン。無料の出題傾向分析も再収録する。
  // 立場と置き場の対応は content/note/コンクリート主任技士/noteコンテンツ計画.md。旧 cce-persona-*-pack（2026-10-01 削除）は販売記録の照合用なので id を再利用しない。
  // 2026-10-06: 単品 ¥980 → ¥1,480（DN-0545・EXP-016）に追随し単品合計 ¥4,900 → ¥7,400。セット ¥2,480 は据え置き。
  'cce-reiwa-namacon-pack': {
    id: 'cce-reiwa-namacon-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m02a55d302f25',
    qualification: 'concrete-chief-engineer',
    noteTitle: '主任技士 小論文｜生コン工場 令和形式5テーマ',
    title: 'コンクリート主任技士 小論文｜生コン工場の令和形式 5テーマ模範答案',
    description: '生コン工場の実務からコンクリート主任技士の小論文を書きたい方へ。令和2年度以降の「1題・約1,000字・行数指定」の形式で、環境負荷低減・耐久性の向上と維持管理・生産性向上とDX・気候変動に対応した品質確保・担い手不足下の品質確保の5テーマを生コン工場の立場で書いた模範答案を収録。製造・配合・出荷管理の判断を、購入者や施工者の権限と区別して書くための表題・業務との関係・今後の対策を、この立場の権限に合わせて書いています。有料5記事＋無料の出題傾向分析1記事。答案は仮想の実務モデルで、著者自身の職歴を意味しません。全40答案集・合格パック・まるごとパックと同じ記事のため、それらの購入者は追加購入不要です。',
    shortTitle: '主任技士 生コン工場 小論文5テーマ',
    shortDescription: '製造・配合・出荷管理の判断を、購入者や施工者の権限と区別して書く。令和形式5テーマの答案と無料の出題傾向分析。',
    price: '¥2,480（6記事セット・有料5記事＋無料1記事・単品合計¥7,400）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-10-03（DN-0523）: 1立場×1テーマの40本（各¥980）を立場ごとの5テーマにまとめたマガジン。無料の出題傾向分析も再収録する。
  // 立場と置き場の対応は content/note/コンクリート主任技士/noteコンテンツ計画.md。旧 cce-persona-*-pack（2026-10-01 削除）は販売記録の照合用なので id を再利用しない。
  // 2026-10-06: 単品 ¥980 → ¥1,480（DN-0545・EXP-016）に追随し単品合計 ¥4,900 → ¥7,400。セット ¥2,480 は据え置き。
  'cce-reiwa-owner-pack': {
    id: 'cce-reiwa-owner-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/ma1d6fcf577bc',
    qualification: 'concrete-chief-engineer',
    noteTitle: '主任技士 小論文｜発注者・監督員 令和形式5テーマ',
    title: 'コンクリート主任技士 小論文｜発注者・監督員の令和形式 5テーマ模範答案',
    description: '発注者・監督員の実務からコンクリート主任技士の小論文を書きたい方へ。令和2年度以降の「1題・約1,000字・行数指定」の形式で、環境負荷低減・耐久性の向上と維持管理・生産性向上とDX・気候変動に対応した品質確保・担い手不足下の品質確保の5テーマを発注者・監督員の立場で書いた模範答案を収録。要求性能・監督・検査・協議を軸に、施工者と役割を分けて書くための表題・業務との関係・今後の対策を、この立場の権限に合わせて書いています。有料5記事＋無料の出題傾向分析1記事。答案は仮想の実務モデルで、著者自身の職歴を意味しません。全40答案集・合格パック・まるごとパックと同じ記事のため、それらの購入者は追加購入不要です。',
    shortTitle: '主任技士 発注者・監督員 小論文5テーマ',
    shortDescription: '要求性能・監督・検査・協議を軸に、施工者と役割を分けて書く。令和形式5テーマの答案と無料の出題傾向分析。',
    price: '¥2,480（6記事セット・有料5記事＋無料1記事・単品合計¥7,400）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-10-03（DN-0523）: 1立場×1テーマの40本（各¥980）を立場ごとの5テーマにまとめたマガジン。無料の出題傾向分析も再収録する。
  // 立場と置き場の対応は content/note/コンクリート主任技士/noteコンテンツ計画.md。旧 cce-persona-*-pack（2026-10-01 削除）は販売記録の照合用なので id を再利用しない。
  // 2026-10-06: 単品 ¥980 → ¥1,480（DN-0545・EXP-016）に追随し単品合計 ¥4,900 → ¥7,400。セット ¥2,480 は据え置き。
  'cce-reiwa-precast-pack': {
    id: 'cce-reiwa-precast-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m7937821e86a7',
    qualification: 'concrete-chief-engineer',
    noteTitle: '主任技士 小論文｜プレキャスト工場 令和形式5テーマ',
    title: 'コンクリート主任技士 小論文｜プレキャスト工場の令和形式 5テーマ模範答案',
    description: 'プレキャスト工場の実務からコンクリート主任技士の小論文を書きたい方へ。令和2年度以降の「1題・約1,000字・行数指定」の形式で、環境負荷低減・耐久性の向上と維持管理・生産性向上とDX・気候変動に対応した品質確保・担い手不足下の品質確保の5テーマをプレキャスト工場の立場で書いた模範答案を収録。製品製造・養生・工場検査を軸に、工場側の改善判断を書くための表題・業務との関係・今後の対策を、この立場の権限に合わせて書いています。有料5記事＋無料の出題傾向分析1記事。答案は仮想の実務モデルで、著者自身の職歴を意味しません。全40答案集・合格パック・まるごとパックと同じ記事のため、それらの購入者は追加購入不要です。',
    shortTitle: '主任技士 プレキャスト工場 小論文5テーマ',
    shortDescription: '製品製造・養生・工場検査を軸に、工場側の改善判断を書く。令和形式5テーマの答案と無料の出題傾向分析。',
    price: '¥2,480（6記事セット・有料5記事＋無料1記事・単品合計¥7,400）',
    badge: 'note 実務立場別 教材',
  },
  // 2026-10-03（DN-0523）: 1立場×1テーマの40本（各¥980）を立場ごとの5テーマにまとめたマガジン。無料の出題傾向分析も再収録する。
  // 立場と置き場の対応は content/note/コンクリート主任技士/noteコンテンツ計画.md。旧 cce-persona-*-pack（2026-10-01 削除）は販売記録の照合用なので id を再利用しない。
  // 2026-10-06: 単品 ¥980 → ¥1,480（DN-0545・EXP-016）に追随し単品合計 ¥4,900 → ¥7,400。セット ¥2,480 は据え置き。
  'cce-reiwa-testing-pack': {
    id: 'cce-reiwa-testing-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m43992b2f5503',
    qualification: 'concrete-chief-engineer',
    noteTitle: '主任技士 小論文｜試験・検査機関 令和形式5テーマ',
    title: 'コンクリート主任技士 小論文｜試験・検査機関の令和形式 5テーマ模範答案',
    description: '試験・検査機関の実務からコンクリート主任技士の小論文を書きたい方へ。令和2年度以降の「1題・約1,000字・行数指定」の形式で、環境負荷低減・耐久性の向上と維持管理・生産性向上とDX・気候変動に対応した品質確保・担い手不足下の品質確保の5テーマを試験・検査機関の立場で書いた模範答案を収録。試験計画・測定・精度管理・報告を、検査機関の判断として書くための表題・業務との関係・今後の対策を、この立場の権限に合わせて書いています。有料5記事＋無料の出題傾向分析1記事。答案は仮想の実務モデルで、著者自身の職歴を意味しません。全40答案集・合格パック・まるごとパックと同じ記事のため、それらの購入者は追加購入不要です。',
    shortTitle: '主任技士 試験・検査機関 小論文5テーマ',
    shortDescription: '試験計画・測定・精度管理・報告を、検査機関の判断として書く。令和形式5テーマの答案と無料の出題傾向分析。',
    price: '¥2,480（6記事セット・有料5記事＋無料1記事・単品合計¥7,400）',
    badge: 'note 実務立場別 教材',
  },
  // 択一 直前パック（2026-09-17 新設・note key mfdf781d7222b）。予想50問＋配合計算12問＋直前暗記ノートの 3 記事を API 実体確認。
  // 単品合計 ¥4,440 → ¥2,980（約33%OFF）。試験 11/29 の直前 2 週間向け中位パック（まるごと ¥7,980 の下段・立場別合格パック ¥3,980 にも同梱）。
  'cce-takuitsu-chokuzen-pack': {
    id: 'cce-takuitsu-chokuzen-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mfdf781d7222b',
    qualification: 'concrete-chief-engineer',
    noteTitle: 'コンクリート主任技士 択一｜直前パック',
    title: 'コンクリート主任技士 択一｜直前パック（予想50問＋配合計算12問＋直前暗記ノート）',
    description: 'コンクリート主任技士試験（11/29）の四肢択一を直前2週間で仕上げる3点セット。令和8年度 四肢択一 予想50問（8分野・全選択肢解説）で実力を確認し、配合計算 実戦演習12問（途中式つき）で計算手順を固め、直前暗記ノート（一問一答157問）で数値と定義の抜けを潰す。小論文まで欲しい方はまるごとパックへ。',
    shortTitle: '主任技士 択一 直前パック',
    shortDescription: '予想50問＋配合計算12問＋暗記157問。直前2週間の3点セット。',
    price: '¥2,980（予想50問＋配合計算＋暗記ノート・単品合計¥4,440、約33%OFF）',
    badge: 'note 限定 直前パック',
    ctaCatch: '択一は、予想・計算・暗記の3点で仕上げる',
    ctaButton: '択一 直前パックを見てみる',
    ctaPose: 'pointing',
  },
  // 2026-10-01（DN-0461）: note から記事・マガジンを削除。過去の販売・投稿の照合用に残す（published: false）。
  'cce-theme-durability-pack': {
    id: 'cce-theme-durability-pack',
    published: false,
    noteUrl: 'https://note.com/dobokunote/m/m8c199a48d1c9',
    qualification: 'concrete-chief-engineer',
    retiredAt: '2026-10-01',
    title: '主任技士 小論文｜耐久性 8つの実務立場',
    description: 'コンクリート主任技士の小論文「耐久性」を、生コン・プレキャスト・土木施工・維持管理・発注者・建築施工・設計・試験検査の8立場で比較する答案集。有料8記事と無料の立場選択ガイドを収録。実務立場別全32答案集・各立場別4テーマ・まるごとパックと同じ記事のため、購入者は追加購入不要。',
    shortTitle: '主任技士 耐久性 8立場',
    shortDescription: '耐久性確保を8つの実務立場で横断比較。自分の責任範囲に合う論述を選ぶ。',
    price: '¥2,980（有料8記事＋無料ガイド）',
    badge: 'note テーマ別教材',
  },
  // 2026-10-01（DN-0461）: note から記事・マガジンを削除。過去の販売・投稿の照合用に残す（published: false）。
  'cce-theme-environment-pack': {
    id: 'cce-theme-environment-pack',
    published: false,
    noteUrl: 'https://note.com/dobokunote/m/m87990d073b2f',
    qualification: 'concrete-chief-engineer',
    retiredAt: '2026-10-01',
    title: '主任技士 小論文｜環境配慮 8つの実務立場',
    description: 'コンクリート主任技士の小論文「環境配慮」を、生コン・プレキャスト・土木施工・維持管理・発注者・建築施工・設計・試験検査の8立場で比較する答案集。有料8記事と無料の立場選択ガイドを収録。実務立場別全32答案集・各立場別4テーマ・まるごとパックと同じ記事のため、購入者は追加購入不要。',
    shortTitle: '主任技士 環境配慮 8立場',
    shortDescription: '環境負荷低減を8つの実務立場で横断比較。各段階の権限と管理指標を整理。',
    price: '¥2,980（有料8記事＋無料ガイド）',
    badge: 'note テーマ別教材',
  },
  // 2026-10-01（DN-0461）: note から記事・マガジンを削除。過去の販売・投稿の照合用に残す（published: false）。
  'cce-theme-quality-pack': {
    id: 'cce-theme-quality-pack',
    published: false,
    noteUrl: 'https://note.com/dobokunote/m/m1930448a1a68',
    qualification: 'concrete-chief-engineer',
    retiredAt: '2026-10-01',
    title: '主任技士 小論文｜品質管理 8つの実務立場',
    description: 'コンクリート主任技士の小論文「品質管理」を、生コン・プレキャスト・土木施工・維持管理・発注者・建築施工・設計・試験検査の8立場で比較する答案集。有料8記事と無料の立場選択ガイドを収録。実務立場別全32答案集・各立場別4テーマ・まるごとパックと同じ記事のため、購入者は追加購入不要。',
    shortTitle: '主任技士 品質管理 8立場',
    shortDescription: '品質管理を8つの実務立場で横断比較。権限・判断対象・指標の違いを答案で確認。',
    price: '¥2,980（有料8記事＋無料ガイド）',
    badge: 'note テーマ別教材',
  },
  // 2026-10-01（DN-0461）: note から記事・マガジンを削除。過去の販売・投稿の照合用に残す（published: false）。
  'cce-theme-trouble-pack': {
    id: 'cce-theme-trouble-pack',
    published: false,
    noteUrl: 'https://note.com/dobokunote/m/m01a4cf69b414',
    qualification: 'concrete-chief-engineer',
    retiredAt: '2026-10-01',
    title: '主任技士 小論文｜施工トラブル 8つの実務立場',
    description: 'コンクリート主任技士の小論文「施工トラブル」を、生コン・プレキャスト・土木施工・維持管理・発注者・建築施工・設計・試験検査の8立場で比較する答案集。有料8記事と無料の立場選択ガイドを収録。実務立場別全32答案集・各立場別4テーマ・まるごとパックと同じ記事のため、購入者は追加購入不要。',
    shortTitle: '主任技士 施工トラブル 8立場',
    shortDescription: '初動・原因究明・是正・再発防止を8つの実務立場で横断比較。',
    price: '¥2,980（有料8記事＋無料ガイド）',
    badge: 'note テーマ別教材',
  },
  // </generated:products concrete-chief-engineer>

  // <generated:products concrete-engineer> config/products.json から生成（npm run product -- gen）。手で直さない
  // コンクリート技士 直前暗記ノート（2026-09-17・n0bbd4a5a8b57・¥780・境界=コンクリートの性質と試験）。技士テキスト 6 章＋配合計算・JIS判断 12 問から一問一答へ再構成。
  'ce-anki-note': {
    id: 'ce-anki-note',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n0bbd4a5a8b57',
    qualification: 'concrete-engineer',
    title: 'コンクリート技士｜四肢択一 直前暗記ノート（一問一答139問・6分野の数値と定義）',
    description: 'コンクリート技士 四肢択一の6分野（材料・性質と試験・配合・製造品質管理・施工・環境と耐久性）の頻出数値・定義・配合計算の公式を一問一答139問に整理した暗記ノート。出題分野から独自に整理。最初の分野（コンクリート用材料）は無料。',
    shortTitle: '技士 択一 直前暗記ノート',
    shortDescription: '6分野の数値・定義・公式を一問一答139問に。材料の分野は無料。',
    price: '¥780',
    badge: 'note 限定 教材',
  },
  // コンクリート技士 択一 直前パック（2026-09-17・note key m49ac37c76bef）。配合計算・JIS判断 12 問＋直前暗記ノート（単品計 ¥2,060 → ¥1,480）。
  'ce-chokuzen-pack': {
    id: 'ce-chokuzen-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m49ac37c76bef',
    qualification: 'concrete-engineer',
    noteTitle: 'コンクリート技士 択一｜直前パック',
    title: 'コンクリート技士 択一｜直前パック（配合計算・JIS判断 実戦演習12問＋直前暗記ノート）',
    description: 'コンクリート技士試験（11/29）の四肢択一を直前期に2点で仕上げるパック。配合計算・JIS判断 実戦演習12問（途中式・全選択肢解説）で計算と判断の手順を固め、直前暗記ノート（一問一答139問）で数値・定義の抜けを潰す。',
    shortTitle: '技士 択一 直前パック',
    shortDescription: '配合計算・JIS判断12問＋暗記139問の2点セット。',
    price: '¥1,480（配合計算＋暗記ノート・単品合計¥2,060、約28%OFF）',
    badge: 'note 限定 直前パック',
    ctaCatch: '技士の択一は、計算と暗記の2点で仕上げる',
    ctaButton: '直前パックを見てみる',
    ctaPose: 'pointing',
  },
  // 2026-11-05 作成（m348b2a4b8362）。DN-0964
  'ce-marugoto-pack': {
    id: 'ce-marugoto-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m348b2a4b8362',
    qualification: 'concrete-engineer',
    noteTitle: 'コンクリート技士 択一｜まるごとパック',
    title: 'コンクリート技士 択一｜まるごとパック（予想40問＋配合計算12問＋直前暗記ノート）',
    description: '令和8年度 予想40問、配合計算・JIS判断 実戦演習12問、直前暗記ノートを束ねたパック。全分野の演習から計算、暗記までを3点で仕上げられる。',
    shortTitle: 'コンクリート技士 まるごとパック',
    shortDescription: '予想40問＋計算12問＋暗記ノート。',
    price: '¥2,380（予想40問＋配合計算12問＋暗記ノート・単品合計¥3,540、約33%OFF）',
    badge: 'note 限定 合格パック',
  },
  // 原稿配置: content/note/コンクリート技士/配合計算-JIS判断-実戦演習/article.md
  // 2026年度に新設した concrete-engineer vertical の入口商品。無料48問と重複しない
  // 複合計算6問＋品質・JIS判断6問を、途中式／全誤答肢解説つきで収録する。
  'ce-mix-jis-practice': {
    id: 'ce-mix-jis-practice',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n63568f1ae404',
    qualification: 'concrete-engineer',
    title: 'コンクリート技士｜配合計算・JIS判断 実戦演習12問（途中式・全選択肢解説）',
    description: 'コンクリート技士の四肢択一対策として、配合計算6問と品質・JIS判断6問を収録したnote専用オリジナル教材。水結合材比、絶対容積、表面水、吸水、空気量、バッチ換算と、呼び方、試料採取、スランプ、空気量、圧縮強度供試体、塩化物・トレーサビリティーを、途中式または判断手順と全誤答肢の理由まで解説する。',
    shortTitle: 'コンクリート技士 計算・JIS判断12問',
    shortDescription: '複合計算6問＋品質・JIS判断6問。途中式と全誤答肢の理由まで解説。',
    price: '¥1,280',
    badge: 'note 限定 教材',
  },
  // 2026-11-05 公開（n4563f6588ee0・¥1,480・境界=最初の問題）（DN-0964）。
  'ce-r8-mc-40': {
    id: 'ce-r8-mc-40',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n4563f6588ee0',
    qualification: 'concrete-engineer',
    title: 'コンクリート技士｜令和8年度 四肢択一 予想40問（6分野・全選択肢解説）',
    description: 'コンクリート技士試験の四肢択一について、6分野のオリジナル予想問題40問と全選択肢の解説をまとめた。計算問題は途中式つき。過去の出題傾向にもとづく演習で、的中を約束するものではない。',
    shortTitle: 'コンクリート技士 予想40問',
    shortDescription: '6分野のオリジナル予想40問。全選択肢の解説と計算の途中式つき。',
    price: '¥1,480',
    badge: 'note 限定 教材',
  },
  // </generated:products concrete-engineer>

  // <generated:products rccm> config/products.json から生成（npm run product -- gen）。手で直さない
  // 2026-09-17 公開（n6a82c25cc9de・¥980・境界=問題II｜品確法・入札契約・照査）。論点集予想50問の解説から一問一答 159 問へ再構成（note-fact-checker 158/159 一致・技術管理者の兼任表現を是正）。
  'rccm-anki-note': {
    id: 'rccm-anki-note',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n6a82c25cc9de',
    qualification: 'rccm',
    title: 'RCCM 問題II・問題IV｜択一 直前暗記ノート（一問一答159問・登録規程から土木基礎まで）',
    description: 'RCCM資格試験 問題II（登録規程・業務委託契約・品確法・技術者倫理・建設一般知識）と問題IV-1（土質・構造・水理の公式、コンクリート・鋼構造・測量・地盤調査、施工・安全の数値基準）の頻出語句・数値・公式を一問一答159問に整理した暗記ノート。過去問は事務局非公開のため出題範囲から独自に整理。最初の分野（登録規程・管理技術者・業務委託契約）は無料。',
    shortTitle: 'RCCM 択一 直前暗記ノート',
    shortDescription: '問題II・IV-1 の語句・数値・公式を一問一答159問に。登録規程の分野は無料。',
    price: '¥980',
    badge: 'note 限定 教材',
    shelvedAt: '2026-12-13',
  },
  // RCCM まるごとパック（2026-09-16 新設・note key me2b526bf77f4）。問題I・II・III・IV-1を対象とし、IV-2は含まない。
  // 論文と共通知識を束ねた商品。問題III マガジン 7 記事（序章含む）＋問題I テンプレ＋択一予想50問＝9 記事
  // を API 実体確認。2026-09-17 に暗記ノート、9/19 に問題Iの3部門記入例を加え全13記事。
  'rccm-marugoto-pack': {
    id: 'rccm-marugoto-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/me2b526bf77f4',
    qualification: 'rccm',
    noteTitle: 'RCCM まるごとパック｜問題I〜IV-1 全16記事',
    title: 'RCCM まるごとパック｜問題I〜IV-1 全16記事',
    description: '問題IIIの公開6テーマの模範論文、問題Iのテンプレートと6部門の記入例、問題II・IV-1の予想50問・直前暗記ノートを収録。全16記事。問題IV-2の部門別専門技術知識は含みません。記入例は架空の業務による学習用モデル。2,400字は練習用の目安です。',
    shortTitle: 'RCCM まるごとパック',
    shortDescription: '問題IIIの6テーマ、問題Iの6部門記入例、問題II・IV-1の予想・暗記を全16記事に。IV-2は対象外。',
    price: '¥5,980',
    badge: 'note 限定 まるごとパック',
    ctaCatch: 'RCCMの論文と共通知識をまとめて練習',
    ctaButton: 'まるごとパックを見てみる',
    ctaPose: 'good-sign',
  },
  'rccm-mondai1-geotechnical': {
    id: 'rccm-mondai1-geotechnical',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/nd595a03ef3a7',
    qualification: 'rccm',
    title: 'RCCM問題I｜土質及び基礎の業務経験記入例',
    description: '土質及び基礎の実務を整理する業務経験の記入例2本と置換ガイド。各例は1業務を掘り下げる練習用の架空モデルであり、公式解答欄の再現や著者の実体験ではありません。自分が担当した事実・責任・判断に置き換え、受験当日の設問と入力欄に合わせて使います。',
    shortTitle: 'RCCM問題I｜土質及び基礎の業務経験記入例',
    shortDescription: '土質及び基礎の架空業務2例と置換ガイド。地盤条件と自分の判断を対応させて書く練習。',
    price: '¥1,980',
    badge: 'note 限定 教材',
    shelvedAt: '2026-12-13',
  },
  'rccm-mondai1-river-coast': {
    id: 'rccm-mondai1-river-coast',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/nde56142e720d',
    qualification: 'rccm',
    title: 'RCCM問題I｜河川、砂防及び海岸・海洋の業務経験記入例',
    description: '河川、砂防及び海岸・海洋部門の実務を整理する架空の業務経験記入例2本（河道整備・砂防施設補修）と置換ガイド。自分が担当した事実・責任・判断、業務実績証明書や成果品の記録へ置き換えて使います。',
    shortTitle: 'RCCM問題I｜河川・砂防の業務経験記入例',
    shortDescription: '河道整備・砂防施設補修の架空2例。課題、管理判断、結果を自分の業務へ置き換える。',
    price: '¥1,980',
    badge: 'note 限定 教材',
    shelvedAt: '2026-12-13',
  },
  'rccm-mondai1-road': {
    id: 'rccm-mondai1-road',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n36e88e2d1d6b',
    qualification: 'rccm',
    title: 'RCCM問題I｜道路の業務経験記入例',
    description: '道路部門の実務を整理する架空の業務経験記入例2本（交差点改良・舗装補修）と置換ガイド。自分が担当した事実・責任・判断、業務実績証明書や成果品の記録へ置き換え、受験当日の設問と入力欄に合わせて使います。',
    shortTitle: 'RCCM問題I｜道路の業務経験記入例',
    shortDescription: '道路の架空業務2例と置換ガイド。技術判断、業務管理、結果を一貫して書く練習。',
    price: '¥1,980',
    badge: 'note 限定 教材',
    shelvedAt: '2026-12-13',
  },
  'rccm-mondai1-sewer': {
    id: 'rccm-mondai1-sewer',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/nd345ed9ea32f',
    qualification: 'rccm',
    title: 'RCCM問題I｜下水道の業務経験記入例',
    description: '下水道の実務を整理する業務経験の記入例2本と置換ガイド。各例は1業務を掘り下げる練習用の架空モデルであり、公式解答欄の再現や著者の実体験ではありません。自分が担当した事実・責任・判断に置き換え、受験当日の設問と入力欄に合わせて使います。',
    shortTitle: 'RCCM問題I｜下水道の業務経験記入例',
    shortDescription: '下水道の架空業務2例と置換ガイド。自分が担当した事実・責任・判断で業務経験を組み立てる。',
    price: '¥1,980',
    badge: 'note 限定 教材',
    shelvedAt: '2026-12-13',
  },
  'rccm-mondai1-steel-concrete': {
    id: 'rccm-mondai1-steel-concrete',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n825d881b70cb',
    qualification: 'rccm',
    title: 'RCCM問題I｜鋼構造及びコンクリートの業務経験記入例',
    description: '鋼構造及びコンクリート部門の実務を整理する架空の業務経験記入例2本（鋼橋の疲労き裂・RC構造物の塩害補修）と置換ガイド。自分が担当した事実・責任・判断、業務実績証明書や成果品の記録へ置き換えて使います。',
    shortTitle: 'RCCM問題I｜鋼コンの業務経験記入例',
    shortDescription: '鋼橋疲労・RC塩害補修の架空2例。調査、評価、対策、管理判断を一貫して書く。',
    price: '¥1,980',
    badge: 'note 限定 教材',
    shelvedAt: '2026-12-13',
  },
  // 2026-09-16 公開（n10b786536829・¥1,980・境界=テンプレート）。
  'rccm-mondai1-template': {
    id: 'rccm-mondai1-template',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n10b786536829',
    qualification: 'rccm',
    title: 'RCCM 問題I 業務経験論文｜2,400字テンプレートと部門別記入例',
    description: 'RCCM資格試験 試験A 問題I（業務経験論文・2,400字）を、業務実績証明書に書いた業務と整合させて組み立てるテンプレート。技術上の問題点／業務上の問題点の立て方、落ちる論文3型、道路・河川砂防・鋼構造コンクリートの記入例3本を収録。',
    shortTitle: 'RCCM問題I 業務経験論文テンプレ',
    shortDescription: '2,400字の穴埋め骨子＋部門別記入例3本。業務実績証明書との整合から書く。',
    price: '¥1,980',
    badge: 'note 限定 教材',
  },
  'rccm-mondai1-water': {
    id: 'rccm-mondai1-water',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/nc2cd91d75103',
    qualification: 'rccm',
    title: 'RCCM問題I｜上水道の業務経験記入例',
    description: '上水道の実務を整理する業務経験の記入例2本と置換ガイド。各例は1業務を掘り下げる練習用の架空モデルであり、公式解答欄の再現や著者の実体験ではありません。自分が担当した事実・責任・判断に置き換え、受験当日の設問と入力欄に合わせて使います。',
    shortTitle: 'RCCM問題I｜上水道の業務経験記入例',
    shortDescription: '上水道の架空業務2例と置換ガイド。自分が担当した事実・責任・判断で業務経験を組み立てる。',
    price: '¥1,980',
    badge: 'note 限定 教材',
    shelvedAt: '2026-12-13',
  },
  // ---- RCCM（建設コンサルタンツ協会・2026-09-15 新設）----
  // 原稿配置: content/note/RCCM/magazines/。id 接頭辞 rccm-（exam-brand.ts examKeyOf → 'rccm'）。
  // 2026 年度は CBT 試験期間 9/1〜10/31 が進行中（exam-calendar.json rccm）。問題III は事前公開 6 テーマから 1 題。
  // 公式過去問は非公開のため問題文は収録せず、模範論文・テンプレ・論点集は全て自作。
  // 公開時: noteUrl 埋め → published:true → note-funnel.json exams.rccm → sales-product-map.json 行（同一 commit）。
  // 2026-09-15 公開: 7 記事（序章無料＋6 テーマ ¥780）を note 公開 → マガジン m770bef96b39f（¥3,480）へ 7/7 収録 → カバー SET。
  'rccm-mondai3-magazine': {
    id: 'rccm-mondai3-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m770bef96b39f',
    qualification: 'rccm',
    noteTitle: 'RCCM問題III｜2026年度 6テーマ 模範論文集',
    title: 'RCCM 問題III 管理技術力｜2026年度 公開6テーマ 模範論文集',
    description: 'RCCM資格試験 試験B 問題III（管理技術力）の2026年度 公開6テーマ（地方公共団体のインフラ老朽化とインフラマネジメント／安全・安心な国土づくり／SDGs／AI技術の活用と成果品の品質向上／国際競争力の強化／BIM/CIM）それぞれに、①現状と課題 ②対策のあり方の構成で1,200〜1,600字の模範論文を収録。指定語を「」で自然に使う配置、部門別の置換ポイント、発注者として成果品を検査してきた視点の採点ポイント付き。序章は無料。',
    shortTitle: 'RCCM問題III 6テーマ 模範論文集',
    shortDescription: '公開6テーマ全部の模範論文（1,200〜1,600字）＋指定語の使い方＋部門別置換。',
    price: '¥3,480（6テーマ・単品合計¥4,680、約26%OFF）',
    badge: 'note 限定 教材',
    ctaCatch: '公開6テーマ、どれが出ても骨子が書ける',
    ctaButton: '模範論文を note で見る',
  },
  // 2026-09-16 公開（n012c976933f8・¥1,480・境界=予想問題11・content-qa 14/15 pass・問44 の落下高を JIS A 1219 で 76cm に是正）。
  'rccm-takuitsu-yosou-50': {
    id: 'rccm-takuitsu-yosou-50',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n012c976933f8',
    qualification: 'rccm',
    title: 'RCCM 問題II・問題IV｜択一 論点集と予想50問（全選択肢解説）',
    description: 'RCCM資格試験 問題II（業務関連法制度・建設一般知識・技術者倫理）と問題IV-1（土木基礎知識）の出題範囲マップと、オリジナル予想50問（全選択肢の正誤理由付き）。問1〜10は無料で公開。',
    shortTitle: 'RCCM 択一 論点集と予想50問',
    shortDescription: '問題II・IV-1 の出題範囲マップ＋予想50問。問1〜10は無料。',
    price: '¥1,480',
    badge: 'note 限定 教材',
  },
  // </generated:products rccm>

  // <generated:products pe-construction> config/products.json から生成（npm run product -- gen）。手で直さない
  // 2026-11-30 運営者の判断で ¥2,980 → ¥5,980（技術士の価格の見直し・EXP-069）
  // 2026-12-25 運営者の承認で R9予想3本を収録し、題名・説明文を更新（価格は据え置き）
  'pe-construction-construction-planning-magazine': {
    id: 'pe-construction-construction-planning-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m1562f66d9654',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜施工計画 模範解答集 R3-R8＋R9予想',
    title: '技術士 建設部門 2次｜施工計画・施工設備及び積算 選択科目 模範解答集（R03-R08＋R8・R9予想）',
    description: '技術士第二次試験 建設部門「施工計画、施工設備及び積算」選択科目の令和3〜8年度を、II-1（全設問）・II-2（両選択肢）・III（両問題）の全選択肢でフル解答した模範解答集（6年分 × 3区分 ＝ 18記事）。元・地方自治体の土木職（発注者）として施工計画・積算審査・施工監督に携わった視点で、各記事に設問全文（出典明記）・設問構成と論述方針・フル模範解答・答案の自己点検ポイントを収録。さらに出題傾向・改訂コンピテンシーから導出した令和8年度と令和9年度の予想問題＋フル模範解答（各年度3記事・計6記事）を加えた全24記事。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜施工計画 模範解答集',
    shortDescription: 'R03〜R08＋R8・R9予想 全24記事。施工計画・積算を発注者視点でフル解答。',
    price: '¥5,980（24記事セット・単品合計¥35,520、約83%OFF）',
    badge: 'note 限定',
  },
  // batch B/C（DN-0241）。2026-09-16 公開: note にマガジン作成（key m8bc3c8660afb）→ 必須I 11＋施工計画 18＝29 記事を API で収録確認 → カバー SET。
  // 2026-11-30 運営者の判断で ¥4,980 → ¥9,800（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  // 2026-12-25 運営者の承認で R9予想3本を収録し、説明文を更新（価格は据え置き）
  'pe-construction-construction-planning-pack': {
    id: 'pe-construction-construction-planning-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m8bc3c8660afb',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜施工計画まるごと合格パック',
    title: '技術士 建設部門 2次｜施工計画 まるごと合格パック（必須科目I＋施工計画、施工設備及び積算 選択科目）',
    description: '必須科目I 模範解答集（R03-R08＋R8・R9予想・全19記事）と施工計画、施工設備及び積算 選択科目 模範解答集（R03-R08＋R8・R9予想・全24記事）を束ねた合格パック。元・地方自治体の土木職（発注者）視点で、本番で実際に解く「必須I＋施工計画」の組み合わせをそのまま収録。',
    shortTitle: '建設部門2次｜施工計画 合格パック',
    shortDescription: '必須I＋施工計画 全43記事。必須科目Iをお持ちの方は、選択科目だけの模範解答集をご覧ください。',
    price: '¥9,800（必須I＋施工計画 2マガジン・単品合計¥11,960、約18%OFF）',
    badge: 'note 限定 合格パック',
  },
  // 2026-11-30 運営者の判断で ¥2,980 → ¥5,980（技術士の価格の見直し・EXP-069）
  // 2026-12-25 運営者の承認で R9予想3本を収録し、題名・説明文を更新（価格は据え置き）
  'pe-construction-environment-magazine': {
    id: 'pe-construction-environment-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m76f1e545c541',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜建設環境 模範解答集 R3-R8＋R9予想',
    title: '技術士 建設部門 2次｜建設環境 選択科目 模範解答集（R03-R08＋R8・R9予想）',
    description: '技術士第二次試験 建設部門「建設環境」選択科目の令和3〜8年度を、II-1（全設問）・II-2（両選択肢）・III（両問題）の全選択肢でフル解答した模範解答集（6年分 × 3区分 ＝ 18記事）。元・地方自治体の土木職（発注者）として環境影響評価の発注・審査・環境保全対策に携わった視点で、各記事に設問全文（出典明記）・設問構成と論述方針・フル模範解答・答案の自己点検ポイントを収録。さらに出題傾向・改訂コンピテンシーから導出した令和8年度と令和9年度の予想問題＋フル模範解答（各年度3記事・計6記事）を加えた全24記事。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜建設環境 模範解答集',
    shortDescription: 'R03〜R08＋R8・R9予想 全24記事。建設環境を発注者視点でフル解答。',
    price: '¥5,980（24記事セット・単品合計¥35,520、約83%OFF）',
    badge: 'note 限定',
  },
  // batch B/C（DN-0241）。2026-09-16 公開: note にマガジン作成（key me506e9bdde6a）→ 必須I 11＋建設環境 18＝29 記事を API で収録確認 → カバー SET。
  // 2026-11-30 運営者の判断で ¥4,980 → ¥9,800（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  // 2026-12-25 運営者の承認で R9予想3本を収録し、説明文を更新（価格は据え置き）
  'pe-construction-environment-pack': {
    id: 'pe-construction-environment-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/me506e9bdde6a',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜建設環境まるごと合格パック',
    title: '技術士 建設部門 2次｜建設環境 まるごと合格パック（必須科目I＋建設環境 選択科目）',
    description: '必須科目I 模範解答集（R03-R08＋R8・R9予想・全19記事）と建設環境 選択科目 模範解答集（R03-R08＋R8・R9予想・全24記事）を束ねた合格パック。元・地方自治体の土木職（発注者）視点で、本番で実際に解く「必須I＋建設環境」の組み合わせをそのまま収録。',
    shortTitle: '建設部門2次｜建設環境 合格パック',
    shortDescription: '必須I＋建設環境 全43記事。必須科目Iをお持ちの方は、選択科目だけの模範解答集をご覧ください。',
    price: '¥9,800（必須I＋建設環境 2マガジン・単品合計¥11,960、約18%OFF）',
    badge: 'note 限定 合格パック',
  },
  // 2026-11-30 運営者の判断で ¥2,980 → ¥5,980（技術士の価格の見直し・EXP-069）
  // 2026-12-24 運営者の承認で R9予想3本を収録し、題名・説明文を更新（価格は据え置き）
  'pe-construction-geotechnical-magazine': {
    id: 'pe-construction-geotechnical-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/me7ebb48b319e',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜土質基礎 模範解答集 R3-R8＋R9予想',
    title: '技術士 建設部門 2次｜土質及び基礎 選択科目 模範解答集（R03-R08＋R8・R9予想）',
    description: '技術士第二次試験 建設部門「土質及び基礎」選択科目の令和3〜8年度を、II-1（全設問）・II-2（両選択肢）・III（両問題）の全選択肢でフル解答した模範解答集（6年分 × 3区分 ＝ 18記事）。元・地方自治体の土木職（発注者）として軟弱地盤・基礎工事の発注・監督・地盤調査審査に携わった視点で、各記事に設問全文（出典明記）・設問構成と論述方針・フル模範解答・答案の自己点検ポイントを収録。さらに出題傾向・改訂コンピテンシーから導出した令和8年度と令和9年度の予想問題＋フル模範解答（各年度3記事・計6記事）を加えた全24記事。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜土質基礎 模範解答集',
    shortDescription: 'R03〜R08＋R8・R9予想 全24記事。土質・基礎を発注者視点でフル解答。',
    price: '¥5,980（24記事セット・単品合計¥35,520、約83%OFF）',
    badge: 'note 限定',
  },
  // batch B/C（DN-0241）。2026-09-16 公開: note にマガジン作成（key m621daa62a087）→ 必須I 11＋土質基礎 18＝29 記事を API で収録確認 → カバー SET。
  // 2026-11-30 運営者の判断で ¥4,980 → ¥9,800（技術士の価格の見直し・EXP-069）
  // 2026-12-24 運営者の承認で R9予想3本を収録し、題名・説明文を更新（価格は据え置き）
  'pe-construction-geotechnical-pack': {
    id: 'pe-construction-geotechnical-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m621daa62a087',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜土質基礎まるごと合格パック',
    title: '技術士 建設部門 2次｜土質基礎 まるごと合格パック（必須科目I＋土質及び基礎 選択科目）',
    description: '必須科目I 模範解答集（R03-R08＋R8・R9予想・全19記事）と土質及び基礎 選択科目 模範解答集（R03-R08＋R8・R9予想・全24記事）を束ねた合格パック。元・地方自治体の土木職（発注者）視点で、本番で実際に解く「必須I＋土質基礎」の組み合わせをそのまま収録。',
    shortTitle: '建設部門2次｜土質基礎 合格パック',
    shortDescription: '必須I＋土質基礎 全43記事。必須科目Iをお持ちの方は、選択科目だけの模範解答集をご覧ください。',
    price: '¥9,800（必須I＋土質基礎 2マガジン・単品合計¥11,960、約18%OFF）',
    badge: 'note 限定 合格パック',
  },
  // 2026-11-30 運営者の判断で新設（年度のセット）。KDP の年度の巻と同じく必須I と選択科目の4問。note でのマガジン作成はこの後
  // 2026-11-30 note にマガジンを作成（m54e36ba8e443）・記事 4 本を収録・カバーを設定（API で確認）
  'pe-construction-geotechnical-r07-set': {
    id: 'pe-construction-geotechnical-r07-set',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m54e36ba8e443',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜土質基礎 令和7年度セット',
    title: '技術士 建設部門 2次｜土質及び基礎 令和7年度セット（必須科目I＋選択科目 4問）',
    description: '令和7年度の必須科目I と土質及び基礎の選択科目（II-1・II-2・III）の本試験4問の模範解答をまとめたセット。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜土質基礎 令和7年度セット',
    shortDescription: '令和7年度の本試験4問をまとめて。',
    price: '¥2,480（4記事セット・単品合計¥5,920、約58%OFF）',
    badge: 'note 限定 年度セット',
  },
  // 2026-11-30 運営者の判断で新設（年度のセット）。KDP の年度の巻と同じく必須I と選択科目の4問。note でのマガジン作成はこの後
  // 2026-11-30 note にマガジンを作成（m1137e46aaf9a）・記事 4 本を収録・カバーを設定（API で確認）
  'pe-construction-geotechnical-r08-set': {
    id: 'pe-construction-geotechnical-r08-set',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m1137e46aaf9a',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜土質基礎 令和8年度セット',
    title: '技術士 建設部門 2次｜土質及び基礎 令和8年度セット（必須科目I＋選択科目 4問）',
    description: '令和8年度の必須科目I と土質及び基礎の選択科目（II-1・II-2・III）の本試験4問の模範解答をまとめたセット。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜土質基礎 令和8年度セット',
    shortDescription: '令和8年度の本試験4問をまとめて。',
    price: '¥2,480（4記事セット・単品合計¥5,920、約58%OFF）',
    badge: 'note 限定 年度セット',
  },
  'pe-construction-oral-guide': {
    id: 'pe-construction-oral-guide',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n5bc0bcde96ac',
    qualification: 'pe-construction',
    title: '技術士 建設部門｜口頭試験対策（令和8年度 改訂コンピテンシー対応の想定問答バンクと準備ロードマップ）',
    description: '技術士第二次試験 建設部門の口頭試験を、2つの試問事項に含まれる評価項目を4つに整理した想定問答33問（コミュニケーション・リーダーシップ／マネジメント・評価／技術者倫理／継続研さん）と、筆記合格発表から当日までの週次ロードマップで準備する。720字以内の業務内容の詳細を口頭2分で説明する練習、落ちる回答の型5つ、当日チェックリスト付き。想定問答は運営者が独自に作成したもので、実際の出題を再現したものではありません。',
    shortTitle: '建設部門 口頭試験対策',
    shortDescription: '改訂コンピテンシー対応の想定問答33問＋合格発表後の週次ロードマップ。',
    price: '¥1,980',
    badge: 'note 限定',
    noteTitle: '技術士 建設部門｜口頭試験対策 — 令和8年度 改訂コンピテンシー対応の想定問答バンクと合格発表後の準備ロードマップ',
  },
  // 2026-11-30 運営者の判断で ¥2,980 → ¥5,980（技術士の価格の見直し・EXP-069）
  // 2026-12-25 運営者の承認で R9予想3本を収録し、題名・説明文を更新（価格は据え置き）
  'pe-construction-port-airport-magazine': {
    id: 'pe-construction-port-airport-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m55096ddb1af6',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜港湾空港 模範解答集 R3-R8＋R9予想',
    title: '技術士 建設部門 2次｜港湾及び空港 選択科目 模範解答集（R03-R08＋R8・R9予想）',
    description: '技術士第二次試験 建設部門「港湾及び空港」選択科目の令和3〜8年度を、II-1（全設問）・II-2（両選択肢）・III（両問題）の全選択肢でフル解答した模範解答集（6年分 × 3区分 ＝ 18記事）。元・地方自治体の土木職（発注者）として港湾・海岸関連業務に携わった視点で、各記事に設問全文（出典明記）・設問構成と論述方針・フル模範解答・答案の自己点検ポイントを収録。さらに出題傾向・改訂コンピテンシーから導出した令和8年度と令和9年度の予想問題＋フル模範解答（各年度3記事・計6記事）を加えた全24記事。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜港湾空港 模範解答集',
    shortDescription: 'R03〜R08＋R8・R9予想 全24記事。港湾・空港を発注者視点でフル解答。',
    price: '¥5,980（24記事セット・単品合計¥35,520、約83%OFF）',
    badge: 'note 限定',
  },
  // batch B/C（DN-0241）。2026-09-16 公開: note にマガジン作成（key m64bd0cbd7111）→ 必須I 11＋港湾空港 18＝29 記事を API で収録確認 → カバー SET。
  // 2026-11-30 運営者の判断で ¥4,980 → ¥9,800（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  // 2026-12-25 運営者の承認で R9予想3本を収録し、説明文を更新（価格は据え置き）
  'pe-construction-port-airport-pack': {
    id: 'pe-construction-port-airport-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m64bd0cbd7111',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜港湾空港まるごと合格パック',
    title: '技術士 建設部門 2次｜港湾空港 まるごと合格パック（必須科目I＋港湾及び空港 選択科目）',
    description: '必須科目I 模範解答集（R03-R08＋R8・R9予想・全19記事）と港湾及び空港 選択科目 模範解答集（R03-R08＋R8・R9予想・全24記事）を束ねた合格パック。元・地方自治体の土木職（発注者）視点で、本番で実際に解く「必須I＋港湾空港」の組み合わせをそのまま収録。',
    shortTitle: '建設部門2次｜港湾空港 合格パック',
    shortDescription: '必須I＋港湾空港 全43記事。必須科目Iをお持ちの方は、選択科目だけの模範解答集をご覧ください。',
    price: '¥9,800（必須I＋港湾空港 2マガジン・単品合計¥11,960、約18%OFF）',
    badge: 'note 限定 合格パック',
  },
  // 2026-11-30 運営者の判断で ¥2,980 → ¥5,980（技術士の価格の見直し・EXP-069）
  // 2026-12-25 運営者の承認で R9予想3本を収録し、題名・説明文を更新（価格は据え置き）
  'pe-construction-power-civil-magazine': {
    id: 'pe-construction-power-civil-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/ma87d182c8113',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜電力土木 模範解答集 R3-R8＋R9予想',
    title: '技術士 建設部門 2次｜電力土木 選択科目 模範解答集（R03-R08＋R8・R9予想）',
    description: '技術士第二次試験 建設部門「電力土木」選択科目の令和3〜8年度を、II-1（全設問）・II-2（両選択肢）・III（両問題）の全選択肢でフル解答した模範解答集（6年分 × 3区分 ＝ 18記事）。元・地方自治体の土木職（発注者）として電力関連土木工事の調整・監督に携わった視点で、ダム・水路・発電所土木の各記事に設問全文（出典明記）・設問構成と論述方針・フル模範解答・答案の自己点検ポイントを収録。さらに令和8年度と令和9年度の予想問題＋フル模範解答（各年度3記事・計6記事）を加えた全24記事。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜電力土木 模範解答集',
    shortDescription: 'R03〜R08＋R8・R9予想 全24記事。電力土木を発注者視点でフル解答。',
    price: '¥5,980（24記事セット・単品合計¥35,520、約83%OFF）',
    badge: 'note 限定',
  },
  // batch B/C（DN-0241）。2026-09-16 公開: note にマガジン作成（key m476ad50d2942）→ 必須I 11＋電力土木 18＝29 記事を API で収録確認 → カバー SET。
  // 2026-11-30 運営者の判断で ¥4,980 → ¥9,800（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  // 2026-12-25 運営者の承認で R9予想3本を収録し、説明文を更新（価格は据え置き）
  'pe-construction-power-civil-pack': {
    id: 'pe-construction-power-civil-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m476ad50d2942',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜電力土木まるごと合格パック',
    title: '技術士 建設部門 2次｜電力土木 まるごと合格パック（必須科目I＋電力土木 選択科目）',
    description: '必須科目I 模範解答集（R03-R08＋R8・R9予想・全19記事）と電力土木 選択科目 模範解答集（R03-R08＋R8・R9予想・全24記事）を束ねた合格パック。元・地方自治体の土木職（発注者）視点で、本番で実際に解く「必須I＋電力土木」の組み合わせをそのまま収録。',
    shortTitle: '建設部門2次｜電力土木 合格パック',
    shortDescription: '必須I＋電力土木 全43記事。必須科目Iをお持ちの方は、選択科目だけの模範解答集をご覧ください。',
    price: '¥9,800（必須I＋電力土木 2マガジン・単品合計¥11,960、約18%OFF）',
    badge: 'note 限定 合格パック',
  },
  // 2026-11-30 運営者の判断で ¥2,980 → ¥5,980（技術士の価格の見直し・EXP-069）
  // 2026-12-24 運営者の承認で R9予想3本を収録し、題名・説明文を更新（価格は据え置き）
  'pe-construction-railway-magazine': {
    id: 'pe-construction-railway-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m535a4a4353c3',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜鉄道 模範解答集 R3-R8＋R9予想',
    title: '技術士 建設部門 2次｜鉄道 選択科目 模範解答集（R03-R08＋R8・R9予想）',
    description: '技術士第二次試験 建設部門「鉄道」選択科目の令和3〜8年度を、II-1（全設問）・II-2（両選択肢）・III（両問題）の全選択肢でフル解答した模範解答集（6年分 × 3区分 ＝ 18記事）。元・地方自治体の土木職（発注者）として道路・鉄道交差部の協議や鉄道関連土木の発注・監督に携わった視点で、軌道・鉄道構造物の各記事に設問全文（出典明記）・設問構成と論述方針・フル模範解答・答案の自己点検ポイントを収録。さらに令和8年度と令和9年度の予想問題＋フル模範解答（各年度3記事・計6記事）を加えた全24記事。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜鉄道 模範解答集',
    shortDescription: 'R03〜R08＋R8・R9予想 全24記事。鉄道を発注者視点でフル解答。',
    price: '¥5,980（24記事セット・単品合計¥35,520、約83%OFF）',
    badge: 'note 限定',
  },
  // batch B/C（DN-0241）。2026-09-16 公開: note にマガジン作成（key m98f92c18412e）→ 必須I 11＋鉄道 18＝29 記事を API で収録確認 → カバー SET。
  // 2026-11-30 運営者の判断で ¥4,980 → ¥9,800（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  // 2026-12-24 運営者の承認で R9予想3本を収録し、題名・説明文を更新（価格は据え置き）
  'pe-construction-railway-pack': {
    id: 'pe-construction-railway-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m98f92c18412e',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜鉄道まるごと合格パック',
    title: '技術士 建設部門 2次｜鉄道 まるごと合格パック（必須科目I＋鉄道 選択科目）',
    description: '必須科目I 模範解答集（R03-R08＋R8・R9予想・全19記事）と鉄道 選択科目 模範解答集（R03-R08＋R8・R9予想・全24記事）を束ねた合格パック。元・地方自治体の土木職（発注者）視点で、本番で実際に解く「必須I＋鉄道」の組み合わせをそのまま収録。',
    shortTitle: '建設部門2次｜鉄道 合格パック',
    shortDescription: '必須I＋鉄道 全43記事。必須科目Iをお持ちの方は、選択科目だけの模範解答集をご覧ください。',
    price: '¥9,800（必須I＋鉄道 2マガジン・単品合計¥11,960、約18%OFF）',
    badge: 'note 限定 合格パック',
  },
  // 2026-11-30 運営者の判断で新設（年度のセット）。KDP の年度の巻と同じく必須I と選択科目の4問。note でのマガジン作成はこの後
  // 2026-11-30 note にマガジンを作成（mcea7c9c7fa7a）・記事 4 本を収録・カバーを設定（API で確認）
  'pe-construction-railway-r07-set': {
    id: 'pe-construction-railway-r07-set',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mcea7c9c7fa7a',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜鉄道 令和7年度セット',
    title: '技術士 建設部門 2次｜鉄道 令和7年度セット（必須科目I＋選択科目 4問）',
    description: '令和7年度の必須科目I と鉄道の選択科目（II-1・II-2・III）の本試験4問の模範解答をまとめたセット。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜鉄道 令和7年度セット',
    shortDescription: '令和7年度の本試験4問をまとめて。',
    price: '¥2,480（4記事セット・単品合計¥5,920、約58%OFF）',
    badge: 'note 限定 年度セット',
  },
  // 2026-11-30 運営者の判断で新設（年度のセット）。KDP の年度の巻と同じく必須I と選択科目の4問。note でのマガジン作成はこの後
  // 2026-11-30 note にマガジンを作成（m1282d174c52a）・記事 4 本を収録・カバーを設定（API で確認）
  'pe-construction-railway-r08-set': {
    id: 'pe-construction-railway-r08-set',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m1282d174c52a',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜鉄道 令和8年度セット',
    title: '技術士 建設部門 2次｜鉄道 令和8年度セット（必須科目I＋選択科目 4問）',
    description: '令和8年度の必須科目I と鉄道の選択科目（II-1・II-2・III）の本試験4問の模範解答をまとめたセット。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜鉄道 令和8年度セット',
    shortDescription: '令和8年度の本試験4問をまとめて。',
    price: '¥2,480（4記事セット・単品合計¥5,920、約58%OFF）',
    badge: 'note 限定 年度セット',
  },
  // 技術士 建設部門 2次（BK シリーズ）。公開済み（published:true・noteUrl 埋め済み）。
  // CTA は pe-construction-r0X-required ページ等で発火。価格ラダーは各エントリ price 参照。
  // 2026-11-30 運営者の判断で ¥3,480 → ¥5,980（技術士の価格の見直し・EXP-069）
  'pe-construction-required-magazine': {
    id: 'pe-construction-required-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m0f3bc3933454',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜必須科目I 解答集 R3-R8＋R9予想',
    title: '技術士 建設部門 2次｜必須科目I 模範解答集（R03-R08＋R8・R9予想）',
    description: '技術士第二次試験 建設部門で全受験者必須の「必須科目I」を、令和3〜8年度の6年分まとめた模範解答集。元・地方自治体の土木職（発注者）視点で、安全・品質・コスト・環境の統合判断や住民対応・行政責任といった採点軸を補う。各年度に設問全文（出典明記）を再掲し、設問構成と論述方針・I-1とI-2の両問それぞれのフル模範解答（各約1,600字・本番で選ぶ側の問題をどちらを選んでも対応可）・答案の自己点検ポイントを収録。さらに令和8年度の出題傾向・国土交通行政の重点施策・改訂コンピテンシーから導出した予想問題6テーマ（担い手×建設DX／気候変動適応・防災／インフラ老朽化・AM／カーボンニュートラル・GX／国土形成・地域づくり／インフラDX・データ活用）を収録。各テーマは最重要課題の選び方で分岐するA案・B案の2バージョン併記で、自分の専門・経験に近い案を選べる。令和9年度の予想問題6テーマ（インフラマネジメントへの転換／地下インフラと道路陥没／経済成長を牽引するインフラ／AI・フィジカルAI／巨大地震の事前防災／物流と地域交通）も、同じくA案・B案の併記で収録。過去問と予想の各記事に印刷用PDF付き。7日間の練習帳（PDFなし）も収録（全19記事）。',
    shortTitle: '建設部門2次｜必須I 模範解答集',
    shortDescription: 'R03〜R08＋R8・R9予想各6テーマ（各A/B案2バージョン）に7日間の練習帳を加えた全19記事。必須科目I を発注者視点でフル解答。',
    price: '¥5,980（19記事セット・単品合計¥28,120、約79%OFF）',
    badge: 'note 限定',
  },
  // 2026-11-30 運営者の判断で ¥2,980 → ¥5,980（技術士の価格の見直し・EXP-069）
  // 2026-12-25 運営者の承認で R9予想3本を収録し、題名・説明文を更新（価格は据え置き）
  'pe-construction-river-coast-magazine': {
    id: 'pe-construction-river-coast-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mba17c3f8b894',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜河川砂防 模範解答集 R3-R8＋R9予想',
    title: '技術士 建設部門 2次｜河川・砂防及び海岸・海洋 選択科目 模範解答集（R03-R08＋R8・R9予想）',
    description: '技術士第二次試験 建設部門「河川、砂防及び海岸・海洋」選択科目の令和3〜8年度を、II-1（全4設問）・II-2（両選択肢）・III（両問題）の全選択肢でフル解答した模範解答集＋令和8・9年度予想（過去問 6年分×3区分＝18記事 ＋ R8予想3記事 ＋ R9予想3記事 ＝ 全24記事）。元・地方自治体の土木職（発注者）として河川・砂防・海岸の発注・監督・積算審査に携わった視点で、各記事に設問全文（出典明記）・設問構成と論述方針・フル模範解答・答案の自己点検ポイントを収録。',
    shortTitle: '建設部門2次｜河川砂防 模範解答集',
    shortDescription: 'R03〜R08＋R8・R9予想の II-1/II-2/III 全24記事。河川・砂防・海岸を発注者視点でフル解答。',
    price: '¥5,980（24記事セット・単品合計¥35,520、約83%OFF）',
    badge: 'note 限定',
  },
  // batch A 残（noteコンテンツ計画.md:261-273 のマトリクス）。2026-09-15 作成・公開時に noteUrl を埋める。
  // 2026-09-15 公開: note にマガジン作成（key m99468c7c717f）→ 必須I 11＋河川砂防 18＝29 記事を API で収録確認 → カバー SET。
  // 2026-11-30 運営者の判断で ¥4,980 → ¥9,800（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  // 2026-12-25 運営者の承認で R9予想3本を収録し、説明文を更新（価格は据え置き）
  'pe-construction-river-coast-pack': {
    id: 'pe-construction-river-coast-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m99468c7c717f',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜河川砂防まるごと合格パック',
    title: '技術士 建設部門 2次｜河川・砂防 まるごと合格パック（必須科目I＋河川、砂防及び海岸・海洋 選択科目）',
    description: '必須科目I 模範解答集（R03-R08＋R8・R9予想・全19記事）と河川、砂防及び海岸・海洋 選択科目 模範解答集（R03-R08＋R8・R9予想・全24記事）を束ねた合格パック。元・地方自治体の土木職（発注者）かつ河川科目合格者の視点で、本番で実際に解く「必須I＋河川砂防」の組み合わせをそのまま収録。',
    shortTitle: '建設部門2次｜河川砂防 合格パック',
    shortDescription: '必須I＋河川砂防 全43記事。必須科目Iをお持ちの方は、選択科目だけの模範解答集をご覧ください。',
    price: '¥9,800（必須I＋河川砂防 2マガジン・単品合計¥11,960、約18%OFF）',
    badge: 'note 限定 合格パック',
  },
  // 2026-11-30 運営者の判断で ¥3,480 → ¥5,980（技術士の価格の見直し・EXP-069）
  // 2026-12-24 運営者の承認で R9予想3本を収録し、題名・説明文を更新（価格は据え置き）
  'pe-construction-road-magazine': {
    id: 'pe-construction-road-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m9e825cfd8348',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜道路 模範解答集 R3-R8＋R9予想',
    title: '技術士 建設部門 2次｜道路 選択科目 模範解答集（R03-R08＋R8・R9予想）',
    description: '技術士第二次試験 建設部門「道路」選択科目の令和3〜8年度を、II-1（全4設問）・II-2（両選択肢）・III（両問題）の全選択肢でフル解答した模範解答集（6年分 × 3区分 ＝ 18記事）。道路科目の合格者かつ元・地方自治体の土木職（発注者）の視点で、各記事に設問全文（出典明記）・設問構成と論述方針・フル模範解答・答案の自己点検ポイントを収録。さらに令和8年度の出題傾向・国土交通行政の重点施策・改訂コンピテンシーから導出した予想問題＋フル模範解答（II-1、II-2 は計画系／維持管理／防災施工／施工系の4テーマ、III は脱炭素／4車線化／事前防災／xROAD の4テーマ＝計9記事）と、令和9年度の予想問題＋フル模範解答（II-1／II-2／III の3記事）を収録（全30記事）。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜道路 模範解答集',
    shortDescription: 'R03〜R08＋R8・R9予想 全30記事（R8予想は II-2・III を各4テーマ網羅）。道路科目 合格者＋発注者視点でフル解答。',
    price: '¥5,980（30記事セット・単品合計¥44,400、約87%OFF）',
    badge: 'note 限定',
  },
  // ----- 科目別 合格パック（必須I＋選択1科目）SKU scaffold（2026-07-02・Fable P1由来・published:false）-----
  // 公開手順（note実機）: パック用マガジン新規作成 → BK-I＋該当科目の全記事を収録 → noteUrl 埋め＋published:true。
  // カバー/サイドバーバナーは公開時に生成。価格は実勢バンドル（BK-I¥3,480＋標準¥2,980=¥6,460／道路¥3,480+¥3,480=¥6,960）。
  // note はマガジン入れ子不可のため、パックは記事を個別再収録する実体マガジンになる可能性あり（要note実機確認）。
  // 2026-07-02 note 実機で作成・LIVE（mebca45bcc745・35記事収録・¥4,980・API実査済）。cover/sidebar 生成済で site published:true 化。
  // 2026-11-30 運営者の判断で ¥4,980 → ¥9,800（技術士の価格の見直し・EXP-069）
  // 2026-12-24 運営者の承認で R9予想3本を収録し、題名・説明文を更新（価格は据え置き）
  'pe-construction-road-pack': {
    id: 'pe-construction-road-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mebca45bcc745',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜道路まるごと合格パック',
    title: '技術士 建設部門 2次｜道路 まるごと合格パック（必須科目I＋道路選択科目）',
    description: '必須科目I 模範解答集（R03-R08＋R8・R9予想・全19記事）と道路選択科目 模範解答集（R03-R08＋R8・R9予想・全30記事）を束ねた合格パック。元・地方自治体の土木職（発注者）かつ道路科目合格者の視点で、本番で実際に解く「必須I＋道路」の組み合わせをそのまま収録。',
    shortTitle: '建設部門2次｜道路 合格パック',
    shortDescription: '必須I＋道路 全49記事。必須科目Iをお持ちの方は、選択科目だけの模範解答集をご覧ください。',
    price: '¥9,800（必須I＋道路 2マガジン・単品合計¥11,960、約18%OFF）',
    badge: 'note 限定 合格パック',
  },
  // 2026-11-30 運営者の判断で新設（年度のセット）。KDP の年度の巻と同じく必須I と選択科目の4問。note でのマガジン作成はこの後
  // 2026-11-30 note にマガジンを作成（md5a0fff97865）・記事 4 本を収録・カバーを設定（API で確認）
  'pe-construction-road-r07-set': {
    id: 'pe-construction-road-r07-set',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/md5a0fff97865',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜道路 令和7年度セット',
    title: '技術士 建設部門 2次｜道路 令和7年度セット（必須科目I＋選択科目 4問）',
    description: '令和7年度の必須科目I と道路の選択科目（II-1・II-2・III）の本試験4問の模範解答をまとめたセット。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜道路 令和7年度セット',
    shortDescription: '令和7年度の本試験4問をまとめて。',
    price: '¥2,480（4記事セット・単品合計¥5,920、約58%OFF）',
    badge: 'note 限定 年度セット',
  },
  // 2026-11-30 運営者の判断で新設（年度のセット）。KDP の年度の巻と同じく必須I と選択科目の4問。note でのマガジン作成はこの後
  // 2026-11-30 note にマガジンを作成（me624f21259e5）・記事 4 本を収録・カバーを設定（API で確認）
  'pe-construction-road-r08-set': {
    id: 'pe-construction-road-r08-set',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/me624f21259e5',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜道路 令和8年度セット',
    title: '技術士 建設部門 2次｜道路 令和8年度セット（必須科目I＋選択科目 4問）',
    description: '令和8年度の必須科目I と道路の選択科目（II-1・II-2・III）の本試験4問の模範解答をまとめたセット。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜道路 令和8年度セット',
    shortDescription: '令和8年度の本試験4問をまとめて。',
    price: '¥2,480（4記事セット・単品合計¥5,920、約58%OFF）',
    badge: 'note 限定 年度セット',
  },
  // 2026-11-30 運営者の判断で ¥2,980 → ¥5,980（技術士の価格の見直し・EXP-069）
  // 2026-12-24 運営者の承認で R9予想3本を収録し、題名・説明文を更新（価格は据え置き）
  'pe-construction-steel-concrete-magazine': {
    id: 'pe-construction-steel-concrete-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/md38f1de30c31',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜鋼コン 模範解答集 R3-R8＋R9予想',
    title: '技術士 建設部門 2次｜鋼構造及びコンクリート 選択科目 模範解答集（R03-R08＋R8・R9予想）',
    description: '技術士第二次試験 建設部門「鋼構造及びコンクリート」選択科目の令和3〜8年度を、II-1（全設問）・II-2（両選択肢）・III（両問題）の全選択肢でフル解答した模範解答集（6年分 × 3区分 ＝ 18記事）。元・地方自治体の土木職（発注者）として橋梁・コンクリート構造物工事の発注・監督・点検に携わった視点で、各記事に設問全文（出典明記）・設問構成と論述方針・フル模範解答・答案の自己点検ポイントを収録。さらに出題傾向・改訂コンピテンシーから導出した令和8年度と令和9年度の予想問題＋フル模範解答（各年度3記事・計6記事）を加えた全24記事。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜鋼コン 模範解答集',
    shortDescription: 'R03〜R08＋R8・R9予想 全24記事。鋼構造・コンクリートを発注者視点でフル解答。',
    price: '¥5,980（24記事セット・単品合計¥35,520、約83%OFF）',
    badge: 'note 限定',
  },
  // batch B/C（DN-0241）。2026-09-16 公開: note にマガジン作成（key m56b2dcc4cca2）→ 必須I 11＋鋼コン 18＝29 記事を API で収録確認 → カバー SET。
  // 2026-11-30 運営者の判断で ¥4,980 → ¥9,800（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  // 2026-12-24 運営者の承認で R9予想3本を収録し、題名・説明文を更新（価格は据え置き）
  'pe-construction-steel-concrete-pack': {
    id: 'pe-construction-steel-concrete-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m56b2dcc4cca2',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜鋼コンまるごと合格パック',
    title: '技術士 建設部門 2次｜鋼コン まるごと合格パック（必須科目I＋鋼構造及びコンクリート 選択科目）',
    description: '必須科目I 模範解答集（R03-R08＋R8・R9予想・全19記事）と鋼構造及びコンクリート 選択科目 模範解答集（R03-R08＋R8・R9予想・全24記事）を束ねた合格パック。元・地方自治体の土木職（発注者）視点で、本番で実際に解く「必須I＋鋼コン」の組み合わせをそのまま収録。',
    shortTitle: '建設部門2次｜鋼コン 合格パック',
    shortDescription: '必須I＋鋼コン 全43記事。必須科目Iをお持ちの方は、選択科目だけの模範解答集をご覧ください。',
    price: '¥9,800（必須I＋鋼コン 2マガジン・単品合計¥11,960、約18%OFF）',
    badge: 'note 限定 合格パック',
  },
  // 2026-11-30 運営者の判断で新設（年度のセット）。KDP の年度の巻と同じく必須I と選択科目の4問。note でのマガジン作成はこの後
  // 2026-11-30 note にマガジンを作成（m3442272a910e）・記事 4 本を収録・カバーを設定（API で確認）
  'pe-construction-steel-concrete-r07-set': {
    id: 'pe-construction-steel-concrete-r07-set',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m3442272a910e',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜鋼コン 令和7年度セット',
    title: '技術士 建設部門 2次｜鋼構造及びコンクリート 令和7年度セット（必須科目I＋選択科目 4問）',
    description: '令和7年度の必須科目I と鋼構造及びコンクリートの選択科目（II-1・II-2・III）の本試験4問の模範解答をまとめたセット。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜鋼コン 令和7年度セット',
    shortDescription: '令和7年度の本試験4問をまとめて。',
    price: '¥2,480（4記事セット・単品合計¥5,920、約58%OFF）',
    badge: 'note 限定 年度セット',
  },
  // 2026-11-30 運営者の判断で新設（年度のセット）。KDP の年度の巻と同じく必須I と選択科目の4問。note でのマガジン作成はこの後
  // 2026-11-30 note にマガジンを作成（ma9d740077ad3）・記事 4 本を収録・カバーを設定（API で確認）
  'pe-construction-steel-concrete-r08-set': {
    id: 'pe-construction-steel-concrete-r08-set',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/ma9d740077ad3',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜鋼コン 令和8年度セット',
    title: '技術士 建設部門 2次｜鋼構造及びコンクリート 令和8年度セット（必須科目I＋選択科目 4問）',
    description: '令和8年度の必須科目I と鋼構造及びコンクリートの選択科目（II-1・II-2・III）の本試験4問の模範解答をまとめたセット。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜鋼コン 令和8年度セット',
    shortDescription: '令和8年度の本試験4問をまとめて。',
    price: '¥2,480（4記事セット・単品合計¥5,920、約58%OFF）',
    badge: 'note 限定 年度セット',
  },
  // 2026-11-30 運営者の判断で ¥2,980 → ¥5,980（技術士の価格の見直し・EXP-069）
  // 2026-12-24 運営者の承認で R9予想3本を収録し、題名・説明文を更新（価格は据え置き）
  'pe-construction-tunnel-magazine': {
    id: 'pe-construction-tunnel-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m5da4b560d8be',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜トンネル 模範解答集 R3-R8＋R9予想',
    title: '技術士 建設部門 2次｜トンネル 選択科目 模範解答集（R03-R08＋R8・R9予想）',
    description: '技術士第二次試験 建設部門「トンネル」選択科目の令和3〜8年度を、II-1（全設問）・II-2（両選択肢）・III（両問題）の全選択肢でフル解答した模範解答集（6年分 × 3区分 ＝ 18記事）。元・地方自治体の土木職（発注者）としてトンネル工事の発注・施工監理に携わった視点で、各記事に設問全文（出典明記）・設問構成と論述方針・フル模範解答・答案の自己点検ポイントを収録。さらに出題傾向・改訂コンピテンシーから導出した令和8年度と令和9年度の予想問題＋フル模範解答（各年度3記事・計6記事）を加えた全24記事。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜トンネル 模範解答集',
    shortDescription: 'R03〜R08＋R8・R9予想 全24記事。トンネルを発注者視点でフル解答。',
    price: '¥5,980（24記事セット・単品合計¥35,520、約83%OFF）',
    badge: 'note 限定',
  },
  // 2026-09-15 公開: note にマガジン作成（key m2029e394e260）→ 必須I 11＋トンネル 18＝29 記事を API で収録確認 → カバー SET。
  // 2026-11-30 運営者の判断で ¥4,980 → ¥9,800（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  // 2026-12-24 運営者の承認で R9予想3本を収録し、題名・説明文を更新（価格は据え置き）
  'pe-construction-tunnel-pack': {
    id: 'pe-construction-tunnel-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m2029e394e260',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜トンネルまるごと合格パック',
    title: '技術士 建設部門 2次｜トンネル まるごと合格パック（必須科目I＋トンネル選択科目）',
    description: '必須科目I 模範解答集（R03-R08＋R8・R9予想・全19記事）とトンネル選択科目 模範解答集（R03-R08＋R8・R9予想・全24記事）を束ねた合格パック。元・地方自治体の土木職（発注者）視点で、本番で実際に解く「必須I＋トンネル」の組み合わせをそのまま収録。',
    shortTitle: '建設部門2次｜トンネル 合格パック',
    shortDescription: '必須I＋トンネル 全43記事。必須科目Iをお持ちの方は、選択科目だけの模範解答集をご覧ください。',
    price: '¥9,800（必須I＋トンネル 2マガジン・単品合計¥11,960、約18%OFF）',
    badge: 'note 限定 合格パック',
  },
  // 2026-11-30 運営者の判断で新設（年度のセット）。KDP の年度の巻と同じく必須I と選択科目の4問。note でのマガジン作成はこの後
  // 2026-11-30 note にマガジンを作成（me47bb0ef8e85）・記事 4 本を収録・カバーを設定（API で確認）
  'pe-construction-tunnel-r07-set': {
    id: 'pe-construction-tunnel-r07-set',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/me47bb0ef8e85',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜トンネル 令和7年度セット',
    title: '技術士 建設部門 2次｜トンネル 令和7年度セット（必須科目I＋選択科目 4問）',
    description: '令和7年度の必須科目I とトンネルの選択科目（II-1・II-2・III）の本試験4問の模範解答をまとめたセット。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜トンネル 令和7年度セット',
    shortDescription: '令和7年度の本試験4問をまとめて。',
    price: '¥2,480（4記事セット・単品合計¥5,920、約58%OFF）',
    badge: 'note 限定 年度セット',
  },
  // 2026-11-30 運営者の判断で新設（年度のセット）。KDP の年度の巻と同じく必須I と選択科目の4問。note でのマガジン作成はこの後
  // 2026-11-30 note にマガジンを作成（m4460aadaf506）・記事 4 本を収録・カバーを設定（API で確認）
  'pe-construction-tunnel-r08-set': {
    id: 'pe-construction-tunnel-r08-set',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m4460aadaf506',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜トンネル 令和8年度セット',
    title: '技術士 建設部門 2次｜トンネル 令和8年度セット（必須科目I＋選択科目 4問）',
    description: '令和8年度の必須科目I とトンネルの選択科目（II-1・II-2・III）の本試験4問の模範解答をまとめたセット。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜トンネル 令和8年度セット',
    shortDescription: '令和8年度の本試験4問をまとめて。',
    price: '¥2,480（4記事セット・単品合計¥5,920、約58%OFF）',
    badge: 'note 限定 年度セット',
  },
  // 2026-11-30 運営者の判断で ¥2,980 → ¥5,980（技術士の価格の見直し・EXP-069）
  // 2026-12-24 運営者の承認で R9予想3本を収録し、題名・説明文を更新（価格は据え置き）
  'pe-construction-urban-planning-magazine': {
    id: 'pe-construction-urban-planning-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mc8bd949f1f51',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜都市計画 模範解答集 R3-R8＋R9予想',
    title: '技術士 建設部門 2次｜都市及び地方計画 選択科目 模範解答集（R03-R08＋R8・R9予想）',
    description: '技術士第二次試験 建設部門「都市及び地方計画」選択科目の令和3〜8年度を、II-1（全4設問）・II-2（両選択肢）・III（両問題）の全選択肢でフル解答した模範解答集＋令和8・9年度予想（過去問 6年分×3区分＝18記事 ＋ R8予想3記事 ＋ R9予想3記事 ＝ 全24記事）。元・地方自治体の土木職（発注者）として立地適正化・市街地再開発・公園緑地等の都市計画・まちづくり関連業務の発注・監督に携わった視点で、各記事に設問全文（出典明記）・設問構成と論述方針・フル模範解答・答案の自己点検ポイントを収録。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜都市計画 模範解答集',
    shortDescription: 'R03〜R08＋R8・R9予想 の II-1/II-2/III 全24記事。都市計画・まちづくりを発注者視点でフル解答。',
    price: '¥5,980（24記事セット・単品合計¥35,520、約83%OFF）',
    badge: 'note 限定',
  },
  // 2026-09-15 公開: note にマガジン作成（key m5f63da67c0f3）→ 必須I 11＋都市計画 18＝29 記事を API で収録確認 → カバー SET。
  // 2026-11-30 運営者の判断で ¥4,980 → ¥9,800（技術士の価格の見直し・EXP-069）
  // 2026-11-30 運営者の判断で売り場（サイトの案内・note のもくじ）に戻す。価格の段（単品→年度のセット→全年度→パック）の一番上の段として、全科目・全立場を見せるため
  // 2026-12-24 運営者の承認で R9予想3本を収録し、題名・説明文を更新（価格は据え置き）
  'pe-construction-urban-planning-pack': {
    id: 'pe-construction-urban-planning-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m5f63da67c0f3',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜都市計画まるごと合格パック',
    title: '技術士 建設部門 2次｜都市計画 まるごと合格パック（必須科目I＋都市計画選択科目）',
    description: '必須科目I 模範解答集（R03-R08＋R8・R9予想・全19記事）と都市及び地方計画 選択科目 模範解答集（R03-R08＋R8・R9予想・全24記事）を束ねた合格パック。元・地方自治体の土木職（発注者）かつ都市計画科目合格者の視点で、本番で実際に解く「必須I＋都市計画」の組み合わせをそのまま収録。',
    shortTitle: '建設部門2次｜都市計画 合格パック',
    shortDescription: '必須I＋都市計画 全43記事。必須科目Iをお持ちの方は、選択科目だけの模範解答集をご覧ください。',
    price: '¥9,800（必須I＋都市計画 2マガジン・単品合計¥11,960、約18%OFF）',
    badge: 'note 限定 合格パック',
  },
  // 2026-11-30 運営者の判断で新設（年度のセット）。KDP の年度の巻と同じく必須I と選択科目の4問。note でのマガジン作成はこの後
  // 2026-11-30 note にマガジンを作成（m8fd3654832f9）・記事 4 本を収録・カバーを設定（API で確認）
  'pe-construction-urban-planning-r07-set': {
    id: 'pe-construction-urban-planning-r07-set',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m8fd3654832f9',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜都市計画 令和7年度セット',
    title: '技術士 建設部門 2次｜都市計画 令和7年度セット（必須科目I＋選択科目 4問）',
    description: '令和7年度の必須科目I と都市計画の選択科目（II-1・II-2・III）の本試験4問の模範解答をまとめたセット。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜都市計画 令和7年度セット',
    shortDescription: '令和7年度の本試験4問をまとめて。',
    price: '¥2,480（4記事セット・単品合計¥5,920、約58%OFF）',
    badge: 'note 限定 年度セット',
  },
  // 2026-11-30 運営者の判断で新設（年度のセット）。KDP の年度の巻と同じく必須I と選択科目の4問。note でのマガジン作成はこの後
  // 2026-11-30 note にマガジンを作成（m4ca2de284f65）・記事 4 本を収録・カバーを設定（API で確認）
  'pe-construction-urban-planning-r08-set': {
    id: 'pe-construction-urban-planning-r08-set',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m4ca2de284f65',
    qualification: 'pe-construction',
    noteTitle: '技術士 建設部門｜都市計画 令和8年度セット',
    title: '技術士 建設部門 2次｜都市計画 令和8年度セット（必須科目I＋選択科目 4問）',
    description: '令和8年度の必須科目I と都市計画の選択科目（II-1・II-2・III）の本試験4問の模範解答をまとめたセット。各記事に印刷用PDF付き。',
    shortTitle: '建設部門2次｜都市計画 令和8年度セット',
    shortDescription: '令和8年度の本試験4問をまとめて。',
    price: '¥2,480（4記事セット・単品合計¥5,920、約58%OFF）',
    badge: 'note 限定 年度セット',
  },
  // 技術士 口頭試験対策（全部門共通・総監を除く）。原稿は content/note/技術士建設部門/magazines/口頭試験対策-全部門共通/。
  // 2026-10-10公開。価格1,980円、想定24問と5部門の当てはめ例。印刷用PDF11ページを有料エリア末尾へ添付し、ライブのダウンロードリンクと有料維持を確認。
  // 建設部門版と内容が重なるため重複購入は不要。サイトでは技術士共通ブランドで表示する。
  'pe-oral-general-guide': {
    id: 'pe-oral-general-guide',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n1fcaf65dc75b',
    qualification: 'pe-construction',
    title: '技術士 口頭試験対策（全部門共通）｜令和8年度 改訂コンピテンシー対応の想定問答と部門別の当てはめ例',
    description: '技術士第二次試験（総合技術監理部門を除く全部門）の口頭試験を、公式の試問事項4つ（マネジメント・評価／コミュニケーション・リーダーシップ／技術者倫理／継続研さん）に沿った想定問答24問と、筆記合格発表から当日までの準備ロードマップで準備する。上下水道・電気電子・農業・機械・建設の当てはめ例、業務内容の詳細720字以内を口頭2分に組み立て直す型、落ちる回答の型付き。想定問答は運営者が独自に作成したもので、実際の出題を再現したものではありません。',
    shortTitle: '技術士 口頭試験対策（全部門共通）',
    shortDescription: '試問事項別の想定問答24問＋上下水道・電気電子・農業・機械・建設の当てはめ例。',
    price: '¥1,980',
    badge: 'note 限定',
  },
  // </generated:products pe-construction>

  // <generated:products pe-first-stage> config/products.json から生成（npm run product -- gen）。手で直さない
  // 技術士 第一次 直前暗記ノート（2026-09-17・n7b4f17a09d3f・¥980・境界=適性科目｜技術士法と倫理）。基礎 5 群・適性・専門建設部門のガイド 6 本から一問一答へ再構成。
  'pe1-anki-note': {
    id: 'pe1-anki-note',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n7b4f17a09d3f',
    qualification: 'pe-first-stage',
    title: '技術士 第一次試験｜直前暗記ノート（一問一答156問・基礎科目・適性科目・専門科目 建設部門）',
    description: '技術士 第一次試験の基礎科目（5群の頻出論点と3群解析の公式）・適性科目（技術士法第4章の3義務2責務・倫理綱領・知財・情報・労働・環境）・専門科目 建設部門（分野別の頻出数値と定義）を一問一答156問に整理した暗記ノート。最初の科目（基礎科目）は無料。',
    shortTitle: '技術士一次 直前暗記ノート',
    shortDescription: '基礎・適性・専門建設部門の頻出を一問一答156問に。基礎科目は無料。',
    price: '¥980',
    badge: 'note 限定 教材',
  },
  // 技術士 第一次 直前パック（2026-09-17・note key mfa3fcffdd85d）。過去問PDF 合本＋直前暗記ノート（単品計 ¥2,460 → ¥1,980）。
  'pe1-chokuzen-pack': {
    id: 'pe1-chokuzen-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mfa3fcffdd85d',
    qualification: 'pe-first-stage',
    noteTitle: '技術士 第一次試験｜直前パック',
    title: '技術士 第一次試験｜直前パック（過去問PDF 合本 全560問＋直前暗記ノート）',
    description: '技術士 第一次試験（11/22）を直前期に2点で仕上げるパック。令和元〜7年度 全560問の過去問PDF 合本（全選択肢解説・A4印刷用）で「全選択肢を根拠から説明できる」状態をつくり、直前暗記ノート（一問一答156問）で数値・条文・公式の抜けを潰す。',
    shortTitle: '技術士一次 直前パック',
    shortDescription: '過去問PDF 全560問＋暗記156問の2点セット。',
    price: '¥1,980（過去問PDF＋暗記ノート・単品合計¥2,460、約20%OFF）',
    badge: 'note 限定 直前パック',
    ctaCatch: '一次は、過去問と暗記の2点で仕上げる',
    ctaButton: '直前パックを見てみる',
    ctaPose: 'pointing',
  },
  'pe1-takuitsu-pdf': {
    id: 'pe1-takuitsu-pdf',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n466132e6fd74',
    qualification: 'pe-first-stage',
    pageMatch: '^pe-first-stage-r0[1-7]-(basic|aptitude|construction)$',
    title: '技術士 第一次試験｜過去問PDF 合本（基礎・適性・専門 令和元〜7年度 全560問・全選択肢解説）',
    description: '技術士 第一次試験（建設部門）の令和元〜7年度 全7年分・基礎科目210問＋適性科目105問＋専門科目245問＝全560問を収録。公式正答番号のある559問は全選択肢の正誤理由を解説し、残る1問も正答を断定せず5肢の論点を整理。11週間の学習計画・周回記録・3科目の答案記入シートも付いたA4印刷用PDF。',
    price: '¥1,480',
    badge: 'note 限定 PDF教材',
    shortTitle: '技術士一次 過去問PDF 合本',
  },
  // </generated:products pe-first-stage>

  // <generated:products surveyor> config/products.json から生成（npm run product -- gen）。手で直さない
  // 2026-10-28 公開（マガジン m4e09480baf15・¥2,980）。序章 n23ccc71205a7 と No.1〜5 の 6 本を収録（DN-0899）。
  'surveyor-gogo-bunya-magazine': {
    id: 'surveyor-gogo-bunya-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m4e09480baf15',
    qualification: 'surveyor',
    noteTitle: '測量士 午後記述式｜分野別 解き方の型と過去5年',
    title: '測量士 午後 記述式｜分野別 解き方の型と過去5年（令和4〜8年）解説',
    description: '測量士試験の午後（記述式）の必須No.1と選択No.2〜No.5を分野別に5本へ分け、令和4〜8年度の全小問を最終値まで途中式を省かずに解説。最終値はすべて国土地理院の解答例と照合済み。各記事は出題傾向・解き方の型・年度別の解説・本番のチェックリストの順。選ばない分野は買わずに済むよう単品でも読める。序章は無料。',
    shortTitle: '測量士 午後記述 分野別マガジン',
    shortDescription: '必須No.1と選択No.2〜5を分野別に、令和4〜8年の全小問を途中式まで解説。序章は無料。',
    price: '¥2,980（5分野・単品合計¥4,900）',
    badge: 'note 限定 教材',
  },
  // 2026-11-05 作成（m4e12a51c1834）。DN-0963
  'surveyor-gogo-pack': {
    id: 'surveyor-gogo-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m4e12a51c1834',
    qualification: 'surveyor',
    noteTitle: '測量士 午後記述式｜まるごと合格パック',
    title: '測量士 午後 記述式｜まるごと合格パック（分野別マガジン＋計算の型20）',
    description: '分野別 解き方の型と過去5年（全6記事）と計算問題の型20を束ねた合格パック。計算の式と手順を覚え、令和4〜8年度の問題を分野別に解く順で進められる。',
    shortTitle: '測量士 午後 まるごと合格パック',
    shortDescription: '分野別マガジン＋計算の型20 全7記事。',
    price: '¥3,480（分野別マガジン＋計算の型20・単品合計¥4,460、約22%OFF）',
    badge: 'note 限定 合格パック',
  },
  // 2026-12-20 公開（n98948c531458・¥980・境界=短文の推敲演習10題）。基本10題＋復習10題。演習用HTML.zip を有料エリアに添付（DN-1460）。
  'surveyor-gogo-tanbun-20': {
    id: 'surveyor-gogo-tanbun-20',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n98948c531458',
    qualification: 'surveyor',
    title: '測量士 午後No.1対策｜「適切に行う」を具体策に書き直す短文演習20題',
    description: '測量士の午後No.1の短文記述で、設問の要求と答案の要素を一つずつ対応させて書き直す演習。下書きから50・60字以内の推敲例へ直す基本10題と復習10題。分野別の解き方は分野別マガジン、書き出せない人はこの演習を使う。演習用のファイルつき。',
    shortTitle: '測量士 午後No.1 短文演習20題',
    shortDescription: '「適切に行う」を具体策に。下書きから推敲例へ直す基本10題＋復習10題。',
    price: '¥980',
    badge: 'note 限定 教材',
  },
  // 2026-12-02 作成（未公開）。
  'surveyor-gozen-gogo-pack': {
    id: 'surveyor-gozen-gogo-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mc48e18e91c1e',
    qualification: 'surveyor',
    title: '測量士｜午前＋午後 合格パック（午前 過去問PDF＋午後 まるごと合格パック）',
    description: '測量士試験の午前（択一式）と午後（記述式）を1つにしたパック。午前の過去問PDF（全140問）と、午後のまるごと合格パック（分野別マガジン＋計算の型20）。',
    shortTitle: '測量士 午前＋午後 合格パック',
    shortDescription: '午前の過去問PDF＋午後のまるごと合格パック。',
    price: '¥3,980（午前 過去問PDF＋午後 まるごと合格パック・単品合計¥4,960、約20%OFF）',
    badge: 'note 限定 合格パック',
    noteTitle: '測量士｜午前＋午後 合格パック',
  },
  // 2026-12-02 原稿作成（未公開）。PDF は build-takuitsu-pdf.mjs（spec=content/note/測量士/午前-過去問PDF/spec.json）。
  'surveyor-gozen-pdf': {
    id: 'surveyor-gozen-pdf',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n6a476ebdfea1',
    qualification: 'surveyor',
    title: '測量士 午前｜過去問PDF（令和4〜8年 全140問・全選択肢解説）',
    description: '測量士試験の午前（択一式）の令和4〜8年 全5年分・140問を収録。全選択肢の正誤の理由と、計算問題の途中式を解説したA4印刷用PDF。問題冊子・解答解説の分冊つき。',
    shortTitle: '測量士 午前 過去問PDF',
    shortDescription: '午前の令和4〜8年 全140問を全選択肢解説つきのA4印刷用PDFに。',
    price: '¥1,480',
    badge: 'note 限定 PDF教材',
  },
  // 2026-10-28 公開（n1ac56686482b・¥1,480・境界=計算の型20）（DN-0899）。
  'surveyor-keisan-20': {
    id: 'surveyor-keisan-20',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n1ac56686482b',
    qualification: 'surveyor',
    title: '測量士 午後 記述式の計算問題を「型20本」で解く｜令和4〜8年の例題つき',
    description: '測量士試験の午後（記述式）に出る計算を20の型にまとめ、式と手順、電卓と関数表の使い方の注意、令和4〜8年の例題を載せた。分野別の解説の前に、計算の式と手順を一冊で頭に入れたい人向け。',
    shortTitle: '測量士 午後 計算の型20',
    shortDescription: '午後記述の計算を20の型に。式・手順・電卓の注意と令和4〜8年の例題つき。',
    price: '¥1,480',
    badge: 'note 限定 教材',
  },
  // </generated:products surveyor>

  // <generated:products assistant-surveyor> config/products.json から生成（npm run product -- gen）。手で直さない
  // 2026-12-02 原稿作成（未公開・境界=多角測量｜誤差と標準偏差の計算）。根拠は令和4〜8年の過去問解説のみ。
  'assistant-surveyor-anki-note': {
    id: 'assistant-surveyor-anki-note',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/nd2bcabefd5d4',
    qualification: 'assistant-surveyor',
    title: '測量士補｜直前暗記ノート（一問一答100問・令和4〜8年の頻出論点と計算の型）',
    description: '測量士補の択一式で5年に3回以上出た論点を、分野別の一問一答100問に整理した暗記ノート。計算の型つき。最初の分野（法規）は無料。',
    shortTitle: '測量士補 直前暗記ノート',
    shortDescription: '5年で3回以上出た論点を一問一答100問に。法規は無料。',
    price: '¥980',
    badge: 'note 限定 教材',
  },
  // 2026-12-02 作成（未公開）。
  'assistant-surveyor-chokuzen-pack': {
    id: 'assistant-surveyor-chokuzen-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m7f5ec036d7af',
    qualification: 'assistant-surveyor',
    title: '測量士補｜直前パック（過去問PDF 全140問＋直前暗記ノート）',
    description: '測量士補の択一式を直前期に2点で仕上げるパック。令和4〜8年 全140問の過去問PDF（全選択肢解説）と、一問一答100問の直前暗記ノート。',
    shortTitle: '測量士補 直前パック',
    shortDescription: '過去問PDF 全140問＋暗記100問の2点セット。',
    price: '¥1,980（過去問PDF＋暗記ノート・単品合計¥2,460、約20%OFF）',
    badge: 'note 限定 直前パック',
    noteTitle: '測量士補｜直前パック',
  },
  // 2026-12-02 原稿作成（未公開）。PDF は scripts/build/build-takuitsu-pdf.mjs（spec=content/note/測量士補/過去問PDF/spec.json）。
  'assistant-surveyor-pdf': {
    id: 'assistant-surveyor-pdf',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/nc51711736b6f',
    qualification: 'assistant-surveyor',
    title: '測量士補｜過去問PDF（令和4〜8年 全140問・全選択肢解説）',
    description: '測量士補試験の令和4〜8年 全5年分・140問を収録。全選択肢の正誤の理由と、計算問題の途中式を解説したA4印刷用PDF。問題冊子・解答解説の分冊つき。',
    shortTitle: '測量士補 過去問PDF',
    shortDescription: '令和4〜8年 全140問を全選択肢解説つきのA4印刷用PDFに。',
    price: '¥1,480',
    badge: 'note 限定 PDF教材',
  },
  // 2026-12-20 公開（n80516bd75115・¥980・境界=手計算ドリル24問）。基本24問＋復習24問。演習用HTML.zip を有料エリアに添付（DN-1460）。
  'assistant-surveyor-tekeisan-48': {
    id: 'assistant-surveyor-tekeisan-48',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n80516bd75115',
    qualification: 'assistant-surveyor',
    title: '測量士補｜電卓なしの手計算ドリル48問　符号・桁・単位のミスを見つける8テーマ',
    description: '測量士補の計算で落としやすい符号・桁・単位を、8テーマの基本24問と、数値を変えた復習24問で筆算し直す演習。過去問の形式は過去問PDF、計算の手順の見直しはこのドリルで行う。演習用のファイル（基本編・復習編）つき。',
    shortTitle: '測量士補 手計算ドリル48問',
    shortDescription: '符号・桁・単位のミスを、基本24問＋復習24問の筆算で直す。',
    price: '¥980',
    badge: 'note 限定 教材',
  },
  // </generated:products assistant-surveyor>

  // <generated:products it-passport> config/products.json から生成（npm run product -- gen）。手で直さない
  // 2026-12-11 台帳のみ登録（未公開）。原稿は別担当が執筆中。
  'it-passport-anki-note': {
    id: 'it-passport-anki-note',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/nce22e57bfc19',
    qualification: 'it-passport',
    title: 'ITパスポート｜直前暗記ノート（一問一答150問・令和元〜8年度の頻出論点と計算の型）',
    description: 'ITパスポートの令和元〜8年度で繰り返し出た論点を、分野別の一問一答150問に整理した暗記ノート。計算の型つき。最初の分野は無料。',
    shortTitle: 'ITパスポート 直前暗記ノート',
    shortDescription: '繰り返し出た論点を一問一答150問に。最初の分野は無料。',
    price: '¥980',
    badge: 'note 限定 教材',
  },
  // 2026-12-12 note でマガジン作成（¥1,980・me11ac91f0e58）。過去問PDF と直前暗記ノートの 2 本を収録・カバー設定済み。表紙は scripts/build/generate-magazine-covers.mjs（Drive vault の note-magazine-cover-png）
  'it-passport-chokuzen-pack': {
    id: 'it-passport-chokuzen-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/me11ac91f0e58',
    qualification: 'it-passport',
    title: 'ITパスポート｜直前パック（過去問PDF 全800問＋直前暗記ノート）',
    description: 'ITパスポートを直前期に2点で仕上げるパック。令和元〜8年度 全800問の過去問PDF（全選択肢解説）と、一問一答150問の直前暗記ノート。',
    shortTitle: 'ITパスポート 直前パック',
    shortDescription: '過去問PDF 全800問＋暗記150問の2点セット。',
    price: '¥1,980（過去問PDF＋暗記ノート・単品合計¥2,460、約20%OFF）',
    badge: 'note 限定 直前パック',
    noteTitle: 'ITパスポート｜直前パック',
  },
  // 2026-12-11 原稿作成（未公開）。PDF は scripts/build/build-takuitsu-pdf.mjs（spec=content/note/ITパスポート/過去問PDF/spec.json）。
  'it-passport-pdf': {
    id: 'it-passport-pdf',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n806e0bea55fd',
    qualification: 'it-passport',
    title: 'ITパスポート｜過去問PDF（令和元〜8年度 全800問・全選択肢解説）',
    description: 'ITパスポート試験の令和元〜8年度 全800問を収録。全選択肢の正誤の理由と計算問題の途中式を解説したA4印刷用PDF。年度別の3分冊。',
    shortTitle: 'ITパスポート 過去問PDF',
    shortDescription: '令和元〜8年度 全800問を全選択肢解説つきのA4印刷用PDFに。',
    price: '¥1,480',
    badge: 'note 限定 PDF教材',
  },
  // </generated:products it-passport>
  // <generated:products fundamental-information-engineer> config/products.json から生成（npm run product -- gen）。手で直さない
  // 2026-12-12 note でマガジン作成（¥1,980）。過去問PDF と科目B ノートの 2 本を収録・カバー設定済み
  'fe-chokuzen-pack': {
    id: 'fe-chokuzen-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mce200b58f3d6',
    qualification: 'fundamental-information-engineer',
    title: '基本情報技術者｜直前パック（過去問PDF 全584問＋科目B 解き方ノート）',
    description: '基本情報技術者を直前期に2点で仕上げるパック。公開問題と午前3年分 全584問の過去問PDF（全選択肢解説）と、トレースの型と自作例題36問の科目B 解き方ノート。',
    shortTitle: '基本情報 直前パック',
    shortDescription: '過去問PDF 全584問＋科目B ノートの2点セット。',
    price: '¥1,980（過去問PDF＋科目B ノート・単品合計¥2,460、約20%OFF）',
    badge: 'note 限定 直前パック',
    noteTitle: '基本情報技術者｜直前パック',
  },
  // 2026-12-12 note 公開（¥980）。note-fact-checker で照合・指摘 6 件を修正
  'fe-kamoku-b-note': {
    id: 'fe-kamoku-b-note',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/ne396a3e258e2',
    qualification: 'fundamental-information-engineer',
    title: '基本情報技術者｜科目B 解き方ノート（トレースの型とセキュリティの読み方・自作例題36問）',
    description: '基本情報技術者試験の科目Bで手が止まる人のためのノート。擬似言語を値で追うトレースの型16と、自作の例題36問（解答・トレース表つき）、セキュリティ問題の読み方。公開問題 令和5〜8年度の問番号との対応つき。第1章は無料。',
    shortTitle: '基本情報 科目B 解き方ノート',
    shortDescription: '擬似言語を値で追う型16と自作例題36問。第1章は無料。',
    price: '¥980',
    badge: 'note 限定 教材',
  },
  // 2026-12-12 note 公開（¥1,480）・PDF 4 本を添付（ライブ添付 4）。PDF は scripts/build/build-takuitsu-pdf.mjs（spec=content/note/基本情報技術者/過去問PDF/spec*.json）
  'fe-pdf': {
    id: 'fe-pdf',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n5ab93bdbc2c5',
    qualification: 'fundamental-information-engineer',
    title: '基本情報技術者｜過去問PDF（公開問題 令和5〜8年度＋午前 3年分 全584問・全選択肢解説）',
    description: '基本情報技術者試験の公開問題 令和5〜8年度（科目A・科目B）104問と午前 6回・480問を収録。全選択肢の正誤の理由と科目Bのトレースを解説したA4印刷用PDF。4分冊。',
    shortTitle: '基本情報 過去問PDF',
    shortDescription: '公開問題104問＋午前480問を全選択肢解説つきのA4印刷用PDFに。',
    price: '¥1,480',
    badge: 'note 限定 PDF教材',
  },
  // </generated:products fundamental-information-engineer>
  // <generated:products applied-information-engineer> config/products.json から生成（npm run product -- gen）。手で直さない
  // 2026-12-12 note でマガジン作成（¥1,980）。午前 過去問PDF と午後ノートの 2 本を収録・カバー設定済み
  'ap-chokuzen-pack': {
    id: 'ap-chokuzen-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m8b417a62f97f',
    qualification: 'applied-information-engineer',
    title: '応用情報技術者｜直前パック（午前 過去問PDF 全480問＋午後 解答ノート）',
    description: '応用情報技術者を直前期に2点で仕上げるパック。午前 令和5〜7年度 全480問の過去問PDF（全選択肢解説）と、午後の記述の型と字数の決め方を11分野の自作例題で整理した解答ノート。',
    shortTitle: '応用情報 直前パック',
    shortDescription: '午前 過去問PDF 全480問＋午後 解答ノートの2点セット。',
    price: '¥1,980（午前 過去問PDF＋午後 解答ノート・単品合計¥2,460、約20%OFF）',
    badge: 'note 限定 直前パック',
    noteTitle: '応用情報技術者｜直前パック',
  },
  // 2026-12-12 note 公開（¥980）。note-fact-checker で照合（矛盾 0）・表を箇条書きに変換
  'ap-gogo-note': {
    id: 'ap-gogo-note',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n315972c21a92',
    qualification: 'applied-information-engineer',
    title: '応用情報技術者｜午後 解答の組み立て方ノート（分野別の型と字数の決め方・11分野の自作例題つき）',
    description: '応用情報技術者試験の午後（科目B）の記述で、何をどの長さで書けばよいか分からない人のためのノート。設問文から答えの形を決める手順、字数への収め方、11分野の型と自作例題（解答例と組み立て方つき）。令和5〜7年度の66問との対応つき。',
    shortTitle: '応用情報 午後 解答ノート',
    shortDescription: '設問から答えの形と字数を決める型と、11分野の自作例題。',
    price: '¥980',
    badge: 'note 限定 教材',
  },
  // 2026-12-12 note 公開（¥1,480）・PDF 3 本を添付（ライブ添付 3）。PDF は scripts/build/build-takuitsu-pdf.mjs（spec=content/note/応用情報技術者/過去問PDF/spec-r0*.json）
  'ap-pdf': {
    id: 'ap-pdf',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/nb93b6431213e',
    qualification: 'applied-information-engineer',
    title: '応用情報技術者｜午前 過去問PDF（令和5〜7年度 全480問・全選択肢解説）',
    description: '応用情報技術者試験の午前 令和5〜7年度 6回・全480問を収録。全選択肢の正誤の理由と計算問題の途中式を解説したA4印刷用PDF。年度別の3分冊。',
    shortTitle: '応用情報 午前 過去問PDF',
    shortDescription: '令和5〜7年度の午前 全480問を全選択肢解説つきのA4印刷用PDFに。',
    price: '¥1,480',
    badge: 'note 限定 PDF教材',
  },
  // </generated:products applied-information-engineer>
  // <generated:products administrative-scrivener> config/products.json から生成（npm run product -- gen）。手で直さない
  // 2026-12-23 公開（n9a170962d9a1・¥780・境界=演習12問）。原稿は非公開の保管先（行政書士/記述式-書き直し演習12）。
  'gyosei-kijutsu-12': {
    id: 'gyosei-kijutsu-12',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n9a170962d9a1',
    qualification: 'administrative-scrivener',
    title: '行政書士 記述式｜40字を書き直す自作演習12問（民法6・行政法6）',
    description: '行政書士の記述式を、下書き・骨組み・直す前と直した後・自己点検の順で練習する自作12問（民法6・行政法6）。解答例は一つの書き方で、採点の基準ではない。過去問は含まない。',
    shortTitle: '行政書士 記述式の書き直し12問',
    shortDescription: '民法6・行政法6の自作問題で、40字の答案を直す。',
    price: '¥780',
    badge: 'note 限定 教材',
  },
  // 2026-12-12 note 公開（¥1,480）・PDF 3 本を添付（ライブ添付 3）。PDF は scripts/build/build-takuitsu-pdf.mjs（spec=content/note/行政書士/過去問PDF/spec*.json）。過去問の掲載はセンターの許諾済み（出典表示不要・有料可）
  'gyosei-pdf': {
    id: 'gyosei-pdf',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n6e4e3e942a37',
    qualification: 'administrative-scrivener',
    title: '行政書士｜過去問PDF（令和3〜7年度 公表問題277問・全選択肢解説・記述式の解答例つき）',
    description: '行政書士試験の令和3〜7年度の公表問題277問を収録。法令等の択一式・多肢選択式・記述式・基礎知識の全肢に正誤の理由と根拠条文を付けたA4印刷用PDF。3分冊。',
    shortTitle: '行政書士 過去問PDF',
    shortDescription: '令和3〜7年度の公表問題277問を全肢解説つきのA4印刷用PDFに。',
    price: '¥1,480',
    badge: 'note 限定 PDF教材',
  },
  // </generated:products administrative-scrivener>

  // <generated:products pavement-1> config/products.json から生成（npm run product -- gen）。手で直さない
  // 2026-10-28 公開（マガジン mc26a56a3a7c5・¥2,480）。序章 na287266cf068 と 3 本を収録（DN-0899）。
  'pavement-1-keiken-magazine': {
    id: 'pavement-1-keiken-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mc26a56a3a7c5',
    qualification: 'pavement-1',
    noteTitle: '1級舗装 応用試験 経験記述 模範答案集',
    title: '1級舗装 応用試験 問1（経験記述）模範答案集｜工程・出来形品質・安全',
    description: '1級舗装施工管理技術者 応用試験の問1（課題200字・対策300字・結果100字の必須問題）について、工程管理・出来形/品質管理・安全管理ごとに架空工事の完成答案を1本ずつ収録。新設アスファルト舗装・切削オーバーレイ・コンクリート舗装・歩道への置換え表と、自分の工事へ書き換える手順付き。数値は国土交通省の施工管理基準などで照合したものだけを使用。序章は無料。',
    shortTitle: '1級舗装 経験記述 模範答案集',
    shortDescription: '工程・出来形品質・安全の完成答案3本と工種別の置換え表。序章は無料。',
    price: '¥2,480（3本・単品合計¥2,940）',
    badge: 'note 限定 教材',
  },
  // 2026-12-20 公開（ndadd49e378a0・¥980・境界=経験記述の推敲8事例）。基本8事例＋復習8事例。演習用HTML.zip を有料エリアに添付（DN-1460）。
  'pavement-1-keiken-suikou-16': {
    id: 'pavement-1-keiken-suikou-16',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/ndadd49e378a0',
    qualification: 'pavement-1',
    title: '1級舗装 応用試験｜経験記述を書き直す16事例　自分の工事から課題・対策・結果を拾う',
    description: '1級舗装の問1（経験記述）で、架空の工事の抜粋を手がかりに自分の工事記録へ戻り、課題・対策・結果をつなぎ直す推敲演習。基本8事例と復習8事例。模範答案は経験記述マガジン、書いた答案の判断と記録がつながらないときにこの演習を使う。演習用のファイルつき。',
    shortTitle: '1級舗装 経験記述の推敲16事例',
    shortDescription: '自分の工事から課題・対策・結果を拾い直す。基本8事例＋復習8事例。',
    price: '¥980',
    badge: 'note 限定 教材',
  },
  // 2026-11-05 作成（md78091afefc9）。DN-0962
  'pavement-1-pack': {
    id: 'pavement-1-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/md78091afefc9',
    qualification: 'pavement-1',
    noteTitle: '1級舗装 応用試験｜まるごと合格パック',
    title: '1級舗装 応用試験｜まるごと合格パック（問1 経験記述＋問2〜5 選択問題）',
    description: '問1 経験記述 模範答案集（全4記事）と選択問題の頻出論点を束ねた合格パック。応用試験の問1から問5までを1つで準備できる。',
    shortTitle: '1級舗装 応用試験 合格パック',
    shortDescription: '経験記述＋選択問題 全5記事。',
    price: '¥2,980（経験記述マガジン＋選択問題の頻出論点・単品合計¥3,960、約25%OFF）',
    badge: 'note 限定 合格パック',
  },
  // 2026-10-28 公開（n0eafbe26a8d6・¥1,480・境界=頻出論点の解き方）（DN-0899）。
  'pavement-1-sentaku-hinshutsu': {
    id: 'pavement-1-sentaku-hinshutsu',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n0eafbe26a8d6',
    qualification: 'pavement-1',
    title: '1級舗装 応用試験 選択問題（問2〜5）の頻出論点｜路床CBRm・TA計算・測定機器・維持修繕工法の解き方',
    description: '1級舗装施工管理技術者 応用試験の選択問題（問2〜5）で繰り返し出る論点（路床の設計CBR、TA計算、測定機器、維持修繕工法など）を、解き方の手順と合わせて整理した。',
    shortTitle: '1級舗装 選択問題の頻出論点',
    shortDescription: '路床CBRm・TA計算・測定機器・維持修繕工法など、選択問題の頻出論点の解き方。',
    price: '¥1,480',
    badge: 'note 限定 教材',
  },
  // </generated:products pavement-1>

  // <generated:products pavement-2> config/products.json から生成（npm run product -- gen）。手で直さない
  // 2026-10-28 公開（n058f02626a5b・¥980・境界=模範答案）（DN-0899）。
  'pavement-2-keiken': {
    id: 'pavement-2-keiken',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n058f02626a5b',
    qualification: 'pavement-2',
    title: '2級舗装 応用試験 問1（経験記述）の模範答案｜解答欄に収める課題と対策の書き方・答案例3本',
    description: '2級舗装施工管理技術者 応用試験の問1（経験記述）について、短い字数で課題→対策を書く順序と、工程・品質・安全の模範答案3本、自分の工事への置き換え手順を載せた。',
    shortTitle: '2級舗装 経験記述の模範答案',
    shortDescription: '課題と対策を短く書く練習。工程・品質・安全の答案例3本。',
    price: '¥980',
    badge: 'note 限定 教材',
  },
  // 2026-12-20 公開（n7b48c80a2163・¥980・境界=選択問題の演習8組）。基本40空欄＋復習40空欄。演習用HTML.zip を有料エリアに添付（DN-1460）。
  'pavement-2-sentaku-anaume-80': {
    id: 'pavement-2-sentaku-anaume-80',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n7b48c80a2163',
    qualification: 'pavement-2',
    title: '2級舗装 応用試験｜選択問題の穴埋め演習80空欄　設計・材料・施工・調査の4分野',
    description: '2級舗装の問2〜5（選択問題）の穴埋めを、語群から選んで解く演習。設計・材料・施工・調査と維持修繕の4分野で、基本8組40空欄と復習8組40空欄。論点の解説は選択問題の頻出論点、語群で迷う人はこの演習を使う。経験記述は含まない。演習用のファイルつき。',
    shortTitle: '2級舗装 選択の穴埋め80空欄',
    shortDescription: '語群から選んで解く。基本8組＋復習8組の80空欄。経験記述は含まない。',
    price: '¥980',
    badge: 'note 限定 教材',
  },
  // 2026-11-05 公開（nb4120fbd76da・¥980・境界=頻出論点の解き方）（DN-0962）。
  'pavement-2-sentaku-hinshutsu': {
    id: 'pavement-2-sentaku-hinshutsu',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/nb4120fbd76da',
    qualification: 'pavement-2',
    title: '2級舗装 応用試験 選択問題（問2〜5）の頻出論点｜5空欄の穴埋めを選択肢から解く手順',
    description: '2級舗装施工管理技術者 応用試験の選択問題（問2〜5）について、令和4〜8年度の全100空欄の解答例と、頻出24論点の解き方を整理した。公式の解答は無いため、根拠の資料名を示し、根拠が部分的な空欄は候補と明記している。',
    shortTitle: '2級舗装 選択問題の頻出論点',
    shortDescription: '令和4〜8年度の全100空欄の解答例と、頻出24論点の解き方。',
    price: '¥980',
    badge: 'note 限定 教材',
  },
  // </generated:products pavement-2>

  // <generated:products pe-water-supply> config/products.json から生成（npm run product -- gen）。手で直さない
  // 2026-11-04 公開（m7c61c9447a4c）。DN-0349
  // 2026-11-30 運営者の判断で ¥3,480 → ¥5,980（技術士の価格の見直し・EXP-069）
  'pe-water-required-magazine': {
    id: 'pe-water-required-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m7c61c9447a4c',
    qualification: 'pe-water-supply',
    noteTitle: '技術士 上下水道部門 2次｜必須科目I 模範解答集',
    title: '技術士 上下水道部門 2次｜必須科目I 模範解答集（R01-R08＋R9予想）',
    description: '技術士第二次試験 上下水道部門の必須科目I を、令和元〜8年度の過去問8年分と令和9年度の予想問題で固める模範解答集。各年度の I-1・I-2 の両方について、課題の抽出、最重要課題と解決策、新たに生じるリスクと対策、業務遂行に必要な要件までの答案を収録する。予想は過去の出題の繰り返しを根拠に作ったもので、的中を保証しない（全9記事）。',
    shortTitle: '上下水道2次｜必須I 模範解答集',
    shortDescription: 'R01〜R08＋R9予想の全9記事。必須科目I の I-1・I-2 をフル解答。',
    price: '¥5,980（9記事セット・単品合計¥13,320、約55%OFF）',
    badge: 'note 限定',
  },
  // 2026-11-05 公開（md2c27bf67e24）。DN-0350
  // 2026-11-30 運営者の判断で ¥2,980 → ¥5,980（技術士の価格の見直し・EXP-069）
  'pe-water-sewerage-magazine': {
    id: 'pe-water-sewerage-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/md2c27bf67e24',
    qualification: 'pe-water-supply',
    noteTitle: '技術士 上下水道部門 2次｜下水道 選択科目 模範解答集',
    title: '技術士 上下水道部門 2次｜下水道 選択科目 模範解答集（R01-R08＋R9予想）',
    description: '技術士第二次試験 上下水道部門「下水道」の選択科目を、令和元〜8年度の過去問8年分と令和9年度の予想問題で固める模範解答集。II-1 は 4 問、II-2 と III は 2 問すべての答案を収録し、II-2 には発注者の場合と受注者の場合の違いを添えた。下水道は筆者が受験した選択科目ではなく、法令と国の資料など一次情報と照合して作成した。予想は的中を保証しない（全27記事）。',
    shortTitle: '上下水道2次｜下水道 模範解答集',
    shortDescription: 'R01〜R08＋R9予想の II-1/II-2/III 全27記事。下水道の選択科目をフル解答。',
    price: '¥5,980（27記事セット・単品合計¥39,960、約85%OFF）',
    badge: 'note 限定',
  },
  // 2026-11-05 公開（m3646734d1da0）。DN-0350
  // 2026-11-30 運営者の判断で ¥4,980 → ¥9,800（技術士の価格の見直し・EXP-069）
  'pe-water-sewerage-pack': {
    id: 'pe-water-sewerage-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m3646734d1da0',
    qualification: 'pe-water-supply',
    noteTitle: '上下水道部門2次｜下水道まるごと合格パック',
    title: '技術士 上下水道部門 2次｜下水道 まるごと合格パック（必須科目I＋下水道 選択科目）',
    description: '必須科目I 模範解答集（全9記事）と下水道 選択科目 模範解答集（全27記事）を束ねた合格パック。本番で解く「必須I＋下水道」の組み合わせをそのまま収録する。',
    shortTitle: '上下水道2次｜下水道 合格パック',
    shortDescription: '必須I＋下水道 全36記事。',
    price: '¥9,800（必須I＋下水道 2マガジン・単品合計¥11,960、約18%OFF）',
    badge: 'note 限定 合格パック',
  },
  // 2026-11-05 作成（mefaf66e580d5）。DN-0350
  // 2026-11-30 運営者の判断で ¥2,980 → ¥5,980（技術士の価格の見直し・EXP-069）
  'pe-water-supply-magazine': {
    id: 'pe-water-supply-magazine',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/mefaf66e580d5',
    qualification: 'pe-water-supply',
    noteTitle: '技術士 上下水道部門 2次｜上水道 選択科目 模範解答集',
    title: '技術士 上下水道部門 2次｜上水道及び工業用水道 選択科目 模範解答集（R01-R08＋R9予想）',
    description: '技術士第二次試験 上下水道部門「上水道及び工業用水道」の選択科目を、令和元〜8年度の過去問8年分と令和9年度の予想問題で固める模範解答集。II-1 は 4 問、II-2 と III は 2 問すべての答案を収録し、II-2 には発注者の場合と受注者の場合の違いを添えた。予想は過去の出題の繰り返しを根拠に作ったもので、的中を保証しない（全27記事）。',
    shortTitle: '上下水道2次｜上水道 模範解答集',
    shortDescription: 'R01〜R08＋R9予想の II-1/II-2/III 全27記事。上水道の選択科目をフル解答。',
    price: '¥5,980（27記事セット・単品合計¥39,960、約85%OFF）',
    badge: 'note 限定',
  },
  // 2026-11-05 作成（m065030fea952）。DN-0350
  // 2026-11-30 運営者の判断で ¥4,980 → ¥9,800（技術士の価格の見直し・EXP-069）
  'pe-water-supply-pack': {
    id: 'pe-water-supply-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m065030fea952',
    qualification: 'pe-water-supply',
    noteTitle: '上下水道部門2次｜上水道まるごと合格パック',
    title: '技術士 上下水道部門 2次｜上水道 まるごと合格パック（必須科目I＋上水道及び工業用水道 選択科目）',
    description: '必須科目I 模範解答集（全9記事）と上水道及び工業用水道 選択科目 模範解答集（全27記事）を束ねた合格パック。本番で解く「必須I＋上水道」の組み合わせをそのまま収録する。',
    shortTitle: '上下水道2次｜上水道 合格パック',
    shortDescription: '必須I＋上水道 全36記事。',
    price: '¥9,800（必須I＋上水道 2マガジン・単品合計¥11,960、約18%OFF）',
    badge: 'note 限定 合格パック',
  },
  // </generated:products pe-water-supply>
  // <generated:products pipe-work> config/products.json から生成（npm run product -- gen）。手で直さない
  // 2026-12-23 公開（md33420868e6a・¥2,480）。設備全般と労働安全衛生は1級・2級の両方のセットに入る。
  'pipe-work-1-enshu-pack': {
    id: 'pipe-work-1-enshu-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/md33420868e6a',
    qualification: 'pipe-work',
    title: '1級管工事 第二次検定 問題1〜3と推敲の演習セット',
    description: '1級管工事 第二次検定の必須問題（設備全般・ネットワーク工程表・労働安全衛生）と施工記述の推敲を練習する演習4本のセット。問題は架空の自作。問題4・5の機器別の模範解答は含まない。',
    shortTitle: '1級管工事 第二次の演習セット',
    shortDescription: '設備全般・工程表・安全の穴埋めと推敲12題の4本。',
    price: '¥2,480（4本・単品合計¥3,320）',
    badge: 'note 限定 セット',
    noteTitle: '1級管工事 第二次検定 問題1〜3と推敲の演習セット',
  },
  // 2026-12-23 公開（n356b1c2c6365・¥780・境界=問1）。原稿は非公開の保管先（管工事/1級-ネットワーク工程表-演習3問）。
  'pipe-work-1-kotei-3': {
    id: 'pipe-work-1-kotei-3',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n356b1c2c6365',
    qualification: 'pipe-work',
    title: '1級管工事 第二次検定 問題2｜ネットワーク工程表の演習3問（途中式と誤答の理由つき）',
    description: '1級管工事 第二次検定 問題2のネットワーク工程表を3問で練習する演習。余裕日数、進捗の遅れ、短縮の組合せを途中式で解き、よくある誤答がなぜ違うかも示す。問題は架空の自作。',
    shortTitle: '1級管工事 工程表の演習',
    shortDescription: 'ネットワーク工程表3問を、途中式と誤答の理由つきで。',
    price: '¥780',
    badge: 'note 限定 教材',
  },
  // 2026-11-17 に下書きを作成（PC-011・DN-1236）。2026-11-18 に ¥2,480 で公開（機器別バンクとのセットは作らない）。
  'pipe-work-1-r8-yosou': {
    id: 'pipe-work-1-r8-yosou',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n44c518675a51',
    qualification: 'pipe-work',
    title: '1級管工事施工管理技士 第二次検定 令和8年度 出題予想と模範解答（問題4 空調・問題5 衛生）',
    description: '令和6年度からの新形式（施工記述）で出た問題を5回分整理し、まだ出ていない機器・材料から令和8年度の問題4（空調）・問題5（衛生）を予想した。本番と同じ設問の形の予想セット6つに、解答例を複数パターンで示す。設問3の型別の模範解答と、特徴の短文集つき。出題を保証するものではない。',
    shortTitle: '1級管工事 令和8年度の出題予想',
    shortDescription: '未出題の機器から問題4・5を予想。予想セット6つに解答例を複数パターンで。',
    price: '¥2,480',
    badge: 'note 限定 教材',
  },
  // 2026-12-23 公開（n81154619ac73・¥980・境界=推敲1 排水横枝管の合流）。原稿は非公開の保管先（管工事/1級-施工記述の推敲12）。
  'pipe-work-1-suikou-12': {
    id: 'pipe-work-1-suikou-12',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n81154619ac73',
    qualification: 'pipe-work',
    title: '1級管工事 第二次検定｜施工記述の推敲演習12題（直す前・直した後・直した理由）',
    description: '1級管工事 第二次検定の施工記述で、短くぼやけた答案を直す推敲の演習12題。直す前・直した後・直した理由を並べる。機器別の模範解答は含まない。答案は架空。',
    shortTitle: '1級管工事 施工記述の推敲',
    shortDescription: '直す前と直した後を並べた12題。直した理由つき。',
    price: '¥980',
    badge: 'note 限定 教材',
  },
  // 2026-12-23 公開（m05458a73f1c1・¥1,980）。設備全般と労働安全衛生は1級・2級の両方のセットに入る。
  'pipe-work-2-enshu-pack': {
    id: 'pipe-work-2-enshu-pack',
    published: true,
    noteUrl: 'https://note.com/dobokunote/m/m05458a73f1c1',
    qualification: 'pipe-work',
    title: '2級管工事 第二次検定 問題1〜3と短文の演習セット',
    description: '2級管工事 第二次検定の必須問題（設備全般・バーチャート・労働安全衛生）と短文を練習する演習3本のセット。問題は架空の自作。問題4・5の機器別の模範解答は含まない。',
    shortTitle: '2級管工事 第二次の演習セット',
    shortDescription: '設備全般・バーチャートと短文・安全の穴埋めの3本。',
    price: '¥1,980（3本・単品合計¥2,540）',
    badge: 'note 限定 セット',
    noteTitle: '2級管工事 第二次検定 問題1〜3と短文の演習セット',
  },
  // 2026-12-23 公開（nda31ac44f8ba・¥980・境界=工程表 問1）。原稿は非公開の保管先（管工事/2級-バーチャートと短文-演習）。
  'pipe-work-2-kotei-tanbun': {
    id: 'pipe-work-2-kotei-tanbun',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/nda31ac44f8ba',
    qualification: 'pipe-work',
    title: '2級管工事 第二次検定｜バーチャート演習2問と短文練習16題（途中式・誤答の理由・解答例）',
    description: '2級管工事 第二次検定のバーチャートを2問、機材の特徴と施工の留意事項を書く短文を16題で練習する演習。累積比率の数え間違いを途中式で直す。問題は架空の自作。',
    shortTitle: '2級管工事 工程表と短文の演習',
    shortDescription: 'バーチャート2問と、特徴・留意事項の短文16題。',
    price: '¥980',
    badge: 'note 限定 教材',
  },
  // 2026-12-23 公開（na3d6b568f465・¥580・境界=選んで答える穴埋め）。原稿は非公開の保管先（管工事/労働安全衛生-穴埋め40）。
  'pipe-work-anzen-anaume-40': {
    id: 'pipe-work-anzen-anaume-40',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/na3d6b568f465',
    qualification: 'pipe-work',
    title: '管工事施工管理技士 第二次検定 問題3｜労働安全衛生の穴埋め演習（1級・2級／選択20・記述20）',
    description: '管工事 第二次検定 問題3の労働安全衛生を、選ぶ20問と書く20問の穴埋めで練習する演習。1級・2級対応。答えごとに根拠の条文を示す。問題は架空の自作。',
    shortTitle: '管工事 労働安全衛生の穴埋め',
    shortDescription: '選ぶ20問と書く20問。答えに条文の根拠つき。',
    price: '¥580',
    badge: 'note 限定 教材',
  },
  // 2026-10-28 公開（n538762ec7f12・¥1,980・境界=機器別の模範解答）。2026-11-04 に管工事の active 化に合わせて正本へ登録（DN-0452）。
  'pipe-work-sekou-kijutsu-bank': {
    id: 'pipe-work-sekou-kijutsu-bank',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/n538762ec7f12',
    qualification: 'pipe-work',
    title: '管工事施工管理技士 第二次検定「施工記述」機器別 模範解答バンク（1級・2級／令和6年度からの新形式）',
    description: '1級・2級管工事施工管理技士 第二次検定の問題4（空調）・問題5（衛生）で書く施工記述を、機器別に13機器の模範解答へ整理した。据付け・配管・保温・試運転の留意事項と機器の特徴を、公共建築工事標準仕様書など公的資料で確かめた数値とともに載せた。',
    shortTitle: '管工事 施工記述の模範解答バンク',
    shortDescription: '問題4・5の施工記述を13機器の模範解答で。公的資料で数値を確認。',
    price: '¥1,980',
    badge: 'note 限定 教材',
  },
  // 2026-12-23 公開（ne8b11ae89501・¥980・境界=正誤の短文30問）。原稿は非公開の保管先（管工事/設備全般-演習）。
  'pipe-work-setsubi-zenpan-30': {
    id: 'pipe-work-setsubi-zenpan-30',
    published: true,
    noteUrl: 'https://note.com/dobokunote/n/ne8b11ae89501',
    qualification: 'pipe-work',
    title: '管工事施工管理技士 第二次検定 問題1｜設備全般の演習（1級・2級／正誤30問・継手8・改善9題）',
    description: '管工事 第二次検定 問題1の設備全般を、正しそうな文のどこが違うか確かめながら練習する演習。正誤30問・継手の名称と特徴8・改善9題。1級・2級の共通問題と級別の問題を分けた。問題は架空の自作。',
    shortTitle: '管工事 設備全般の演習',
    shortDescription: '正誤30問・継手8・改善9題。正誤は仕様書の節番号つき。',
    price: '¥980',
    badge: 'note 限定 教材',
  },
  // </generated:products pipe-work>


} as const satisfies Record<string, NoteMagazine>;

export type MagazineId = keyof typeof MAGAZINES_RAW;

export const NOTE_MAGAZINES: Readonly<Record<MagazineId, NoteMagazine>> = MAGAZINES_RAW;

/**
 * 公開済みかつ noteUrl が設定されているマガジンのみ取得。
 * 未登録 ID（MDX 側の dangling 参照）・未公開 (published: false)・noteUrl 空・売り場から外した (shelvedAt) の
 * いずれも防御的に null を返す（未登録 ID で prerender がクラッシュしないように）。
 */
export function getMagazine(id: MagazineId): NoteMagazine | null {
  const mag = NOTE_MAGAZINES[id];
  if (!mag || !mag.published || !mag.noteUrl || mag.shelvedAt) return null;
  return mag;
}

/**
 * UTM パラメータ付き note URL を生成。
 *
 * source / medium / campaign は config/utm-templates.json の `siteToNote.magazine`（src/lib/note-utm.ts が付ける）。
 * utm_content = {配置箇所識別子} (例: "keyword-2026-sidebar")
 */
export function buildMagazineUrl(magazine: NoteMagazine, utmContent: string): string {
  return withNoteUtm(magazine.landingUrl ?? magazine.noteUrl, 'magazine', { content: utmContent });
}
