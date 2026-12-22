---
name: project_affiliate_mat_ssot
description: "アフィリエイト運用の統合記録。mat SSOT(affiliate-mats.json+ゲート)・3ASP(A8/もしも/afb)横断のサイトガード・A8 Playwrightパイプライン(list/search/apply/harvest)／アフィリは転職一本(ビルドジョブ/建設JOBs/DXコンサル・GKSは09-28終了)・講座/教材/添削/書籍は2026-06-25廃止・例外=自社ココナラ出品へのA8リンク(09-24)。creativeを新スロットへ昇格するときは同一matのピクセルを監査(1ページ1発火)"
metadata:
  type: project
---

アフィリエイト SSOT 整備（PR #253、2026-06-16）。

- **mat の SSOT** = `config/affiliate-mats.json`（A8 mat 8種・program/surface/expiresAt）。`scripts/checks/check-affiliate-mats.mjs` が src/** と .local/r2/posts/** の `a8mat=` を突合し**未登録mat=ERROR / MDX(.local/r2/posts)への生mat直書き=ERROR / 失効(expiresAt経過)配置=WARN**。pre-commit installer と `npm run check-affiliate-mats` に配線済み（**ゲート有効化は各環境で `npm run pre-commit:install` が必要**、CI 未組込）。新規 mat は json に追加必須。
- **MDX の生 mat = 0（全 creative はコンポーネント/config 集約）**: GKS=`<CareerAffiliate program="gks">`、独学カード/SAT技術士=`<CourseAffiliate program="dokugaku-keiken"|"sat-gijutsusi" withPixel>`、独学インライン=`<DokugakuKeikenLink>`(新規)、独学468バナー=`<DokugakuBanner>`、SATテキスト=`<SatTextLink>`。mat変更は各component/config 1箇所で全配置反映。MDXに mat/生ピクセル<img>を直書きしない（lintがERROR）。
- **サイドバー転職枠は期間切替**: `resolveCareerSidebarAd()`（affiliate-creatives.ts）が **〜2026-08-31(JST) はビルドジョブ(無料面談¥50,000=GKSの2倍)／9-01 以降 GKS に自動復帰**。SSG のため 9/1 以降の再ビルドで反映。
- **2026-06-29 セッション(未merge・branch feat/inline-career-buildjob)**: サイト本文inline `<CareerAffiliate program="gks">`(civil 1/2＋建設部門 計162枚)も**期間連動化**＝campaign中ビルドジョブ/9-01 GKS。CareerAffiliate が program="gks" 時に `resolveCareerArticleEndCard()` 解決(href+コピー上書き)。MDX未変更。旧「inline/記事末は GKS据え置き」は是正。href のみ=ピクセルはサイドバー1発火維持。
- **note は A8 を貼れる(私の旧前提「note は A8 不可」は誤り)**: A8公式手順=「リンク先URLコピー」URL を**URL単独行→note リンクカード**(バナー画像は不可)。景表法で **PR表記必須**。**note は静的でサイトの resolveCareerSidebarAd のような期間自動復帰が無い→8/31キャンペーン終了後は手動見直し**(リンク生存・報酬は通常レート)。note記事用ビルドジョブ creative=`4B5OO5+FHBA2+5B0Y+NTJWY`(NTZCHバナーと同一プログラム別creative)。check-affiliate-mats は docs/note 非走査。branch feat/civil-note-funnel→develop merge+push 済。**キャリア無料6本(n5a823955985c/nfbff7b1469b6/n8b03a7de0c6b/n85d4b322898b/n6c68d022a56a/n96f94252c128)に PRビルドジョブカード＋末尾もくじ回遊を `npm run note-append-cta --commit` でライブ反映＋note API実体検証済(BJ✓もくじ✓×6)**。会員ツリーはexcludeDirsで除外。年収記事の段落充実はソースのみ(既公開記事の記事中ほど差し替えはclean live反映不可=/newはURL喪失)。note-append-cta=type方式追記・冪等・URL→OGPカード・通知いいえ・`.local/playwright-note-profile`(ログイン済)。**会社PCから note.com は断続不通(curl APIは HTTP 000/timeout 頻発だが Playwrightブラウザ経路は比較的堅牢)＝失敗時は冪等再実行**。**建設JOBs A/B(2026-06-29・branch feat/kensetsu-jobs-ab・未merge)**: 建設JOBs(リアルエステートWORKS・転職サイト・登録¥4,500・mat 4B41ZD+GGZS2I+4XWQ+BXB8X)を ビルドジョブ(面談¥50,000)と slug ハッシュ50/50 A/B。**サーフェスで戦略を直交**: (1)記事ページ=A/B(learn)＝resolveDocsCareerSidebarAd(category,slug)/resolveCareerArticleEndCard(slug) が fnv1a+isKensetsuJobsArm→resolveCareerSidebarAbArm で slug ハッシュ50/50(サイドバー＋モバイル記事末)。**inline 162枚はMDX内でslug持てず据え置きBuildJob固定→arm Bページは混在**(判定=建設JOBs隔離EPC vs ビルドジョブブレンドEPC)。(2)**カテゴリhub=両方表示(harvest)**＝resolveCategoryCareerAds が civil/建設部門で[建設JOBs,ビルドジョブ/GKS]2枠返し PCサイドバー縦積み＋モバイルはカード隙間。補完案件(登録¥4500 vs 面談¥50000・別行動・A8別課金)ゆえ1つに絞らない。総監はDX単独。trackLabel=KensetsuJobs-sidebar。各creative別pixel=別プログラム1回ずつ。低ボリュームで記事A/B有意差まで時間想定(期間スワップ推奨だったがユーザーがslug-hash維持選択)。
サイトinline(162枚)は **origin/main へ同期済(main==develop)＝本番ライブ確認済**(prod curl HTTP200・`<main>`有・NTZCH live・GKS mat消失=期間連動切替反映、2026-06-29)。8/31後 note リンク手動見直し(noteは静的)＋サイトは9/1再ビルドで自動GKS復帰。
- **計測**: クリックは `data-cta=affiliate` ＋ `affiliate_cta_click`(eventName)で集計。**ラベル allowlist 無し＝新ラベルは自動計測**だが GKS/BuildJob はページ単位でしか分離不可（単独CTRは customEvent 追加要）。
- **運用 SSOT = `.claude/knowledge/reference/affiliate-operations.md`**（2026-07-27 新設。旧 `docs/project/04_運営/02_アフィリエイト提携状況.md` は解体・削除＝歴史記録は git 履歴）。提携状態の機械可読な真実源は `data/ads/affiliate-catalog.json`、配線ゲートは `check-affiliate-wiring`（旧 `check-a8-wiring`）。関連 [[project_affiliate_mat_ssot]] [[feedback_content_structure]] [[feedback_gate_zero_coverage_false_pass]]。

## 統合: 3ASP 横断のサイトガード（旧 affiliate_3asp_site_guard・2026-07-27）
- 運用 SSOT `.claude/knowledge/reference/affiliate-operations.md`、機械可読 `data/ads/affiliate-catalog.json`（提携状態）＋`config/affiliate-asp.json`（接続設定）。
- **afb は 2026-12-20 に撤退（DN-1511）。ログイン・照合を頼まない。** 以下の afb は撤退前の教訓。
- **3 ASP すべてで doboku-note と stats47 が同一口座に同居し、afb は既定が stats47。** 切り替えずに読むと他サイトを自分のものと誤認する（実際に stats47 の一覧を読み「afb に建設系 0 件」と誤報告した）。再発防止＝`scripts/lib/asp-site-guard.mjs` の `assertSiteOrThrow` が**戻り値でなく例外**で止める。**警告して続行できる形に戻さない・`--force` 相当も作らない。** 回帰 `tests/asp-site-guard.test.mjs`。
- 運用: `/affiliate-status`（read-only 照合）・`/affiliate-apply`（dry-run 既定・`--commit` gate・申請は規約同意なので**都度ユーザー許可**）・`affiliate-operator`。A8 成果取込 `/a8-report`、案件開拓 `/scout-asp` とは守備範囲が直交。
- **「見つからなかった」と「探せなかった」を混同しない**: カタログ `status` は `none`（未提携と確認）と `unknown`（調べていない）を分ける。afb 走査は検索5語中2語が回線タイムアウトで未取得＝「建設案件が無い」ではない。実走検証（3ASP で `affiliate:status`・わざと stats47 を選んで throw を確認）は未実施。

## 統合: A8 Playwright パイプライン（旧 a8_affiliate_pipeline_2026_07・2026-07-20）
- stats47 の `scout-asp` を移植（`.claude/skills/scout-asp/`・`scripts/ads/lib/`・`config/a8-curated.json`・`data/ads/a8-catalog.json`・canon `docs/reference/a8-affiliate-pipeline.md`・`npm run test:ads`）。**前段（login/scout/search/apply/check-approval/harvest/list）は移植、register（自動配置）は移植しない**: creative SSOT は手キュレーションの `src/config/affiliate-creatives.ts`（3枠・意図配置・カニバリ回避）で、harvest は配置候補を catalog の adDraft に出すまで・確定配置は人判断。scout は A8 カテゴリ09（仕事）のみ＋講座/教材/書籍/添削を blocklist 恒久除外（[[project_affiliate_mat_ssot]] の機械強制）。
- 認証は永続プロファイル `.local/playwright-a8-profile`＋`login.mjs` が storageState を `.local/playwright-a8-state.json` に捕獲し起動時 addCookies 再注入（A8 認証は揮発 Cookie）。
- > **複数サイト口座**: A8 口座は 001 統計で見る都道府県(stats47)／002 doboku-note の2サイト。apply の `<select name=webSiteId>` 既定は 001＝盲目クリックで stats47 に申請してしまう。`applyToProgram` に doboku-note を selectOption→read-back 検証し選べなければ中止する site assert（TARGET_SITE）実装済み。harvest の `websiteId`（小文字 w）も同様。**`list` は口座横断で doboku-note 単独に絞れない**（`?webSiteId=` は無視される）。
- 実機検証済み: list/search/apply/check-approval/harvest（`/program/applying` は `?pageNo=` が効かず同一1ページを返す→programId dedupe＋新規0で打切り）。`search` は `/program/search/keyword` で curated `searchKeywords` を狙い撃ち（scout は1ページがニッチに弱い）。未検証は `scout` 本走のみ（search が上位互換）。`resolveVertical` は「建設業/施工管理」が貪欲で建設ファクタリング等を civil-career に誤タグ（配置は手判断なので実害なし）。
- 申請実績: pe-career 4件（LHH転職/コンコード/ランスタッド プロフェッショナル/タイズ メーカー転職）を doboku-note で申請（審査中・週次上限5）。
- 残: Phase 2＝scout+apply 実走（転職案件開拓・A8カテゴリ09のみ・週次上限5）、Phase 3＝harvest→affiliate-creatives.ts 手配置支援（配置候補＝承認済み未配置の pe/career 系）、`docs/reference/playwright-auth-profiles.md` に a8 profile 行追記。

## アフィリ転職のみ（旧 feedback_affiliate_career_only）

## アフィリは転職のみ（2026-06-25 ユーザー判断・PR #272）
**講座/教材/添削（SAT・独学サポート）と書籍（BookCard）アフィリを完全廃止**。サイトに残すアフィリは**転職のみ**（GKS/ビルドジョブ/DXコンサル）。
- **Why**: 講座/添削/書籍は「学習にお金を払う財布」を取りに行くが、その財布は note 有料商品（模範論文・過去問解説・経験記述添削）と同一でカニバる。note 有料は月¥114k の実証済みエンジン、講座/書籍アフィリはクリック≒0・収益実質0だった。転職は「キャリアの財布」で note と別＝競合しない。関連 [[project_revenue_diagnosis_2026_06]]
- **How to apply**: 学習・受験意図ページ＝**note CTA が独占**（講座/教材/添削/書籍アフィリを置く提案をしない。私自身このセッションで一度誤提案して撤回）。キャリア意図ページ（年収・転職・市場価値）＝転職アフィリ（CareerAffiliate / AffiliateSlot・配置は `config/affiliate-placements.json`）。
- **2026-10-07〜（運営者指示・EXP-017）**: 転職アフィリは学習・実務・公的基準・トップ・ツールの面にも出す。禁じるのは講座/教材/添削/書籍の**外部**アフィリで、転職は財布が別なので学習ページに出してよい。「学習ページだから転職広告を外す」提案をしない。
- 撤去済み: CourseAffiliate/SchoolAffiliate/DokugakuBanner/SatTextLink/DokugakuKeikenLink/BookCard/BookSection、SCHOOL_SAT/HOME_AFFILIATE、affiliate-flags.ts/affiliate-books.json。真実源 `docs/project/04_運営/02_アフィリエイト提携状況.md`。書籍台帳 book-list.md は歴史資料化。
- **PR#272 はコンポーネント撤去のみで prose の再提案を取りこぼしていた**（2026-06-27 発見）: 記事本文に「添削サービスも選択肢」「通信講座(SAT)」「スタディング/アガルート実名」「対策手段の選び方＝3手段」等が7ページ残存→全削除し、穴は note 模範論文/完成答案＋勉強仲間/職場の有資格者の目で埋める表現へ統一。除外2件＝studying.jp 出典引用(vta-method)・自己啓発の試験コンテンツ(self-development)。
- **対象外で残る正当ケース**: 過去問・試験制度の説明で「通信講座/講座」が登場するもの（self-development の自己啓発分類等）は試験コンテンツなので消さない。判定は「学習導線で講座/添削を**推奨**しているか」。
- **再発防止の推奨（未実装）**: prose レベルの廃止アフィリ語（添削サービス/通信講座推奨/スタディング/アガルート/SAT）を検知する CI ガード（check-affiliate-mats は creative 資産専用で prose を見ない）。grep: `添削サービス|スタディング|アガルート`。
- **例外（2026-09-24 ユーザー決定）**: ココナラの A8 プログラム（s00000012624009・会員登録¥100）で、**自社のココナラ出品ページへ送るリンクだけ**をアフィリ化してよい（自社出品への送客なので note とカニバらない）。当サイトの出品カテゴリの購入は A8 成果対象外（登録¥100のみ）。特典付与は否認条件。PR 表記・`rel=sponsored`・1ページ1ピクセルは他のアフィリと同じ。実装は backlog DN-0283（自動モードの安全判定で一度止まった）。

## creative を新スロットへ昇格するときは同一 mat の既存ピクセルを監査（1ページ1発火・2026-06-02）
A8.net creative を別スロット（記事末→サイドバー等）へ移動/昇格する時は、同一 mat のピクセルが他の場所で既に発火していないか監査する。同一 mat のピクセルが1ページで2回発火すると「1ページ1発火」規律違反＝無効インプレッション扱いのリスク。
- **事例**: GKS 転職バナー（mat `4B3VR8+F0LMU2+4R40+TSBE9`）を土木サイドバーへ昇格した際、(1)記事末 `CivilCareerCTA` が同 mat バナーで重複→該当 docGroup で撤去 (2)civil-1 secondary 9ページ（r03〜r07 + theme past-problems）の本文インライン `CareerAffiliate` が同 mat の `trackingPixelUrl`（www10）を持っていた→ href のみ化（サイドバーを唯一のピクセル源に）。**pixel URL の www 番号が違っても mat が同じなら同一 creative 扱い**。
- **How to apply**: 配置変更前に `grep -rl "trackingPixelUrl\|<対象mat>" .local/r2/posts/<vertical>/<docGroup>-*` で既存ピクセルを洗い出し、新スロット追加後に各ページ種別で「同 mat ピクセルが1個だけ」になるよう調整。真実源 `docs/project/04_運営/02_アフィリエイト提携状況.md`。配置ロジック `src/app/docs/[...slug]/page.tsx`、テキストリンクカードは component-loader 系でなく page.tsx 直書き or `SchoolAffiliate`/`CareerAffiliate`/`CourseAffiliate`。
