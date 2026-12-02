---
name: project_x_account_reboot_2026_06
description: "凍結後の新Xアカ(@doboku373)再開。予約前ゲートx-schedule-guard+_archive隔離・週次小分け投入。X投稿は多資格writer/qa分業・280字ルール・偽成功の実体検証／X の返信を、人が 1 件ずつ承認して送る。2026-11-07 に 2 週間の試行で始め、11-11 に終わりを決めない運用にした。無人送信はしない／X の投稿の状態の正本はコンテンツ台帳。承認は月次計画ごと（approve-x-plan）。下書きの status.json は無い。X のログイン処理と承認・停止はエージェントのセッションでは断られる"
metadata:
  type: project
---

> **2026-11-21 追記**: X の投稿の状態の正本はコンテンツ台帳へ移り、下書きの `status.json` と旧アカウントの箱（`_archive-old-account`）は消した。今の流れは [[project_x_account_reboot_2026_06]]。以下の status.json・`queued`/`posted` の記述は 2026-06 当時の経緯。

2026-06-21、前アカ凍結（[[feedback_x_suspension_guardrail]]）後にユーザーが**新 X アカウントで再開**を決定。技術士建設部門（筆記7/20）・総監（必須7/19）の**1ヶ月前カウントダウン**、1日2投稿（建設1＋総監1）、主軸「再受験コスト（受験料¥14,000＋もう1年）＞合格を今買う」。

**再発防止設計（ブランチ feat/x-schedule-guard・develop ベース、未 push）**:
- **予約前ゲート** `npm run x-schedule-guard`（`scripts/x/x-schedule-guard.mjs`）: 台帳の X の行（当時は全 status.json）を読み、同時刻衝突／near-dup(正規化トライグラムJaccard≥0.62)／1日上限超 を BLOCK(exit1)、時刻ジッタ無／同一URL反復 を WARN。`--queue` で X実キュー(Playwright)突合し既存予約と重複なら BLOCK。新規期は `--max-per-day 2`。
- **アカウント境界**: 旧アカ32ドラフトを `docs/sns/x/draft|published/_archive-old-account/` へ隔離。`_`接頭辞は guard / x-schedule-view / x-sync-status がスキャン除外＝新アカはクリーン台帳から。旧 status を新アカで publish しない物理防壁。
- 分業フロー＝writer→`x-post-qa`(§11ゲート採点)→status.json記入→**guard緑**→`publish-x --tweets N-M`(範囲限定で誤爆防止)→`x-sync-status`(偽成功実査)。週次小分け。真実源 `x-post-policy.md` §11.5、publish-x SKILL にもゲート配線済。
- **状態ライフサイクル** `scheduled`(計画・未投入)→`queued`(キュー投入済・x-sync-statusが実在確認して昇格＝§9検証兼ねる)→`posted`。guardの`--queue`二重チェックは`queued`を除外するので**後日バッチを積んでも緑を維持**（2026-06-21、Day1-2投稿後に既queued誤検出する穴を修正）。

**Week1 仕込み済**: `060-pe-construction-countdown-w1` / `061-pe-comprehensive-countdown-w1`（各7本、2本/日×6/22-6/28、時刻ジッタ済）。x-post-qa 採点 2.75/2.50・§11 PASS、指摘反映済（6/28販売重複を総監側無料化・総監フック/タグ分散・コスト表現は¥14k実額で誇張なし）。販売CTA5/14(36%)。

**ログイン済（2026-06-21）**: 凍結アカの旧セッションを wipe し `.local/playwright-x-profile/` を新アカで再ログイン（`.tmp/x-login.ts`＝headed systemChrome ランチャ。認証入力はユーザー手動）。`x-schedule-guard --queue` がヘッドレスでセッション再利用→実キュー空を確認済＝永続プロファイル機能を実証。

**新アカ = @doboku373**（2026-06-21 確認・`.tmp/x-whoami.ts` で x.com/home 認証済を実査）。

**2026-06-24 進捗**: Day1-2 が posted 昇格を実査確認（投稿成功＝「うまくいっている」）。**残り Week1（tweets3-7・両campaign計10本/6/24-28）を publish-x でキュー投入・x-sync-status で queued昇格10件実査一致**（commit 525cbe3e7）。**Week2-4 下書き43本を新規生成済**（建設22本=062/064/066・総監21本=063/065/067、試験日まで全網羅、commit でdevelop）。全57本 文字数0違反・near-dup最大20%・CTAローテ（note有料/無料/リンク無分散・実在slug検証）・当日応援はリンク無。

**週次キュー投入の段取り（要ローカル＝.local/playwright-x-profile のあるMac限定。クラウドルーチン不可）**: 各週の go-live 前に `x-schedule-guard --queue --max-per-day 2`緑→`publish-x <dir> --tweets 1-7 <日時×7>`（時刻は±ジッタ・両campaign同時刻回避）→`x-sync-status`で queued昇格数=投稿数を実査。**Week2(062/063)=6/28までに / Week3(064/065)=7/5までに / Week4(066/067)=7/12までに投入**。（当時は投入時に publish-x が status.json を生成。今は import-x で台帳に行を足す。）一括投入は§11「数十本積むな」で非推奨、週次小分け厳守。

**残**: プロフィール/links-hub への @doboku373 配線、Week2-4 の週次キュー投入（上記段取り）、ブランチ feat/x-schedule-guard の PR/deploy 判断。**注意**: §11.3 ban evasion リスク（同一端末/IPで新アカも凍結されうる）を承知の上での再開。投稿表示をプロフィールで時々目視。

## 統合: X 運用の恒久ルール（旧 x_30days_campaign / x_multi_exam_agents / sns_publish_infra）
- **偽成功を疑う**: 2026-05-25 の「30日×3投稿=90件予約完了」は status.json 上のみで、実キューには1件も無かった（x-publish-log.csv にも記録ゼロ）。記録の上の scheduled は X 投入を意味しない（今は台帳の `times.queueVerified` がキューで確かめた印）。**実体は必ずライブキュー（仮想スクロール全件ダンプ `.tmp/x-dump-scheduled-text.mjs` / `x-sync-status`）で確認**する。[[feedback_x_suspension_guardrail]]。同一投稿の連投はスパム判定リスク→コピー複数種＋画像で一意化、毎日の時間帯を分離（カウントダウン 08:00／クイズ 12:15）。
- **280 weighted 上限**: 2026-05 に 30ドラフト208/216ツイートが超過で予約 reject されていた。`node scripts/checks/check-x-length.mjs --over`（日本語=2/URL=23）で新規ドラフト直後に確認。テンプレ規約は `docs/sns/x/README.md`（ハッシュタグ・URL 1本・CTA は `→`・表禁止）。真実源 `docs/reference/x-post-policy.md`。
- **資格別エージェントは作らない**（媒体×機能で分業・`exam` パラメータで横断）: `x-post-writer`（Generator）/`x-post-qa`（Evaluator・5軸＋重大減点ゲート）。カード画像 `scripts/build/gen-x-card.mjs` は draft slug で試験判定（総監=管理分野色・1級=青・2級=緑）。X はリプライ運用（1日10件）がフォロワー獲得の本質で writer はネタ供給に徹する。連携スキル `social-post`/`create-x-card`/`publish-x`。
- 予約時刻の前倒しに X 専用の取消/再予約スクリプトは無く、予約キュー `/compose/post/unsent/scheduled` を開き本文 needle で自分の投稿を特定→in-place 編集（`[role="dialog"]` にスコープ・`.first()`）で実施した前例。他の予約には触れない。
  - **2026-10-04 実証の手順**（8 本移動・件数不変を全件ダンプで確認）: 一覧の `[data-testid="unsentTweet"]` を needle で特定→クリック→`[role="dialog"] [data-testid="scheduleOption"]` を DOM click→select 5 個（月・日・年・時・分の順）→`scheduledConfirmationPrimaryAction`（「更新」）→本文 `tweetTextarea_0` を `focus()` して `ControlOrMeta+Enter`（click はオーバーレイに遮られる）。移動先は `content/sns/x/review.json` の期間（to）内に収める（外へ出すと `check-x-review` が「画像原稿の欠落」で CI を落とす）。status.json は `original_scheduled_at`・`rescheduled_at` を残して書き換える。
- 新アカ再開時の既定: 1日2投稿上限（`x-schedule-guard --max-per-day 2`）、販売 CTA 比率は約36%以下、当日応援はリンク無。投稿表示をプロフィールで時々目視（§11.3 ban evasion リスク＝同一端末/IP で新アカも凍結されうる）。残: プロフィール/links-hub への @doboku373 配線。

## X返信の運用（旧 project_x_reply_trial）

2026-11-07、運営者の判断で X の返信候補を毎日用意する試行を始めた（EXP-059・DN-1037）。期間は 11/7〜11/21、間隔 5 分以上。1 日の上限は運営者の判断で撤廃した（人が操作しても多く返信することはある、という判断）。手順は `/x-reply`、上限は `config/x-reply-trial.json`。

**Why:** 発表後に手で返信すると、確認した 6 人中 3 人は送らないほうがよい状況だった（失格の判明、強い落ち込み、趣味のアカウント）。候補探しは仕組みにできるが、判断は人に残す必要がある。運営者は「人が確認を依頼しているので自動ではない」と考え、無人の定期送信は X の Automation rules に触れるため作らないと合意した。

運営者が相手と文面を先に承認した分は、`/loop` で 5 分おき以上の時間差で送ってよい（2026-11-08 に運営者の判断で 60 分→5 分）（1 回 5 件まで・24 時間以内）。

**How to apply:** 送信は `x-reply-log --check` を通し、1 件ごとの承認があるものだけ。運営者が急いで間隔を詰める指示を出すことがあるので、間隔を割るときは一言伝えてから従う。3 分おきの一括送信のような大量の一方的な返信は実行を控える。11/21 の後に続けるかを判定する。[[feedback_x_suspension_guardrail]]

**毎朝の承認リスト（2026-11-11 運営者の指示）**: 運営者は返信を定期実行・自動返信にしたいと望んだが、送信の無人化は X の規約と凍結の前歴から作らず、「毎朝 7 時に承認リストが出るまで」を自動にした（デスクトップアプリの定期タスク `x-reply-morning-list`・6:40 開始・件数の上限なし）。無人の間は X に触れず Yahoo だけ、Git 管理下も書かない。承認はその実行のセッションへの返信で受ける。11/10 に 15 件中 2 件を送る直前に止めた（方針をすでに決めていた・合否の投稿が食い違っていた）ので、その 2 つの型は下書きの段階で外す指示を入れた。

**試行から継続へ（2026-11-11 運営者の判断）**: 「試行期間はなしにして、これからずっと続ける」。`config/x-reply-trial.json` の `trial.to` を外し、門番は開始日より前だけを止める。EXP-059 の記録（experiments.json）は running のままで、閉じる手続きはしていない。

**質問には答える（2026-11-08 運営者の判断）**: 同じ相手へこちらから返すのは 1 回だけだが、返信した相手から質問が来たら答える。`x-reply-log --check --user <id> --answer` が OK なら、承認された答えを送って `--kind answer` で記録する。

**資格横断と取り先（2026-11-08 運営者の指示）**: 技術士だけでなく土木施工管理・コンクリートにも広げ、X のタイムライン（フォロー中）と検索（最新）も候補の取り先にした。資格は `config/x-reply-trial.json` の `topics`、仕分けと下書きは `x-reply-drafter`。11/8 の実測: 検索語 7→17、判定 220→472 件。コンクリートの検索結果はクイズ・学習アプリの宣伝が多く、本人の投稿はフォロー中のタイムラインのほうが多かった。

**スパム判定のタグ（2026-11-17 運営者の報告）**: X から「スパムのような操作」でアカウントにタグが付いたと通知があり、審査を申し立てて解除された。直前の 11/15 は、知らない相手への返信 20 件を 02:22〜04:05Z に約 5.4 分の等間隔で送っていた（11/8 も 35 件）。人が承認していても、X から見ると「短時間に等間隔で一方的に返信している」形になる。同日、運営者の判断で **1 日 5 件まで・間隔は 10〜25 分で毎回変える**にした（`config/x-reply-trial.json` の `maxPerDay`・`minIntervalMinutes`・`maxIntervalMinutes`、`x-reply-log --check` が件数で止める。develop 10cf2f583）。決まった間隔の `/loop` は等間隔になるので使わない。毎朝の定期タスクの指示も合わせて直した（[[feedback_x_suspension_guardrail]]）。

**1 日 10 件へ（2026-11-23 運営者の判断）**: `maxPerDay` を 10 に上げた（develop e6642e5bb）。運営者の指示は「できるだけ時間をばらつけて」で、11/23 は 11〜52 分の間隔で 10 件送った（設定の 25 分を超える間隔も入れた）。送る直前のプロフィールの確認で、承認リストの 14 件中 4 件を止めた（直後の投稿で落ち込み・夜の仕事と滞納の話のアカウント・他人がもう同じ答えを返して本人も応じていた・時刻ちょうどの自動投稿のアカウント）。内蔵ブラウザの X は @uruhayato373 と @doboku373 を切り替えて使うので、送る前に `AppTabBar_Profile_Link` が /doboku373 かを確かめる。毎朝の定期タスクの本文（リポジトリの外）はまだ「1 日 5 件」のまま。

## Xの状態は台帳（旧 project_x_state_in_registry）

2026-11-21、X の投稿の状態をコンテンツ台帳へ一本化した（DN-0612 P7・PR #1692・#1693・#1695・#1696・#1697）。

- **正本**: `content/registry/publications/x/{exam}.json`。文面は下書きフォルダの `tweets.md`（台帳の `copy: tweets.md#tweet/N`）。下書きの `status.json` は無い。読み手は `scripts/lib/registry-x-store.mjs` の `loadXPosts`。
- **状態**: draft（未承認・ストック）→ approved（承認済み・未投入）→ scheduled（publish-x が予約に入れた。キューで確かめた時刻は `times.queueVerified`）→ published。
- **予約の流れ**: `registry -- import-x --folder <フォルダ> --commit` → 月次計画（`content/sns/x/campaigns/`）に date・time・slot（時間帯 A/B/C）・frame（年間の枠 id）→ 運営者が `registry -- approve-x-plan --plan <月次計画> --expect <digest>` → `publish-x` → `x-sync-status` → 日時を過ぎたら `registry -- reconcile-x --commit`（先に `x-own-metrics`）。
- **片付け**: 出し切った下書きフォルダは消し、`registry -- retire-x --commit` で台帳を片付ける（stopped・draft・日時を過ぎた approved の行を消し、published は copy を外して ID・URL・日付だけ残す）。scheduled が残る作品は止まる。
- **エージェントからは断られる処理**: X のログインを使う `x-sync-status`・`publish-x`、運営者の判断の `approve`・`approve-x-plan --expect`・`stop`（`CLAUDECODE=1` を見て断る）。運営者に頼むときは、打つ worktree・コマンド全文・成功の見分け方を書く。

**Why:** status.json と台帳の二重管理で、予約の日時を過ぎた行が一律に止まる・偽成功が台帳に残る、が起きていた。関門は、エージェントが承認なしに外へ出すのを防ぐためのもの。

**How to apply:** X の状態を読む・書くコードは台帳の入口（`loadXPosts`・`recordX`）を通す。status.json を前提にした古い記憶や手順（[[project_x_account_reboot_2026_06]] の当時の経緯）は使わない。関門を外して実行するのは、運営者がその場で明示的に頼んだときだけ（2026-11-21 は運営者の指示で `env -u CLAUDECODE` で実行した）。偽成功の確認は [[feedback_x_suspension_guardrail]]。
