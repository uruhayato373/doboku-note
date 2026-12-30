# CI/CD Secrets・破壊操作の権限設計（DN-0137）

DN-0137（旧DN-0109 Phase 4）の設計成果物。**実行はユーザーがGitHub/Cloudflareの管理画面またはgh CLIで行う**（branch protection・Secrets削除・Environment設定はセキュリティ設定の変更にあたり、エージェントは実行しない方針）。

実査は2026-08-26に`gh api`（read-only）で実施。以下は実測結果とその根拠コマンド。

## 実査結果

| 項目 | 現状 | リスク |
|---|---|---|
| branch protection (`main`) | 無設定（`gh api repos/uruhayato373/doboku-note/branches/main/protection` → 404 "Branch not protected"） | `cloudflare-deploy.yml`が`push: branches:[main]`で即本番デプロイ。force-push・削除・直pushを止めるものが無い |
| branch protection (`develop`) | 同上・無設定 | 複数セッション常態下でforce-pushされると他セッションの未pushコミットが消える（CLAUDE.md §10で既知のリスク） |
| GitHub Environments | `Production`(id 2754677196)・`Preview`(id 2755100617)が存在するが、**どのworkflowからも`environment:`キーで参照されていない**（`grep -rln "environment:" .github/workflows/*.yml` → 0件）。`protection_rules:[]`・`can_admins_bypass:true` | 存在するが機能していない飾り設定 |
| Secrets（新規・DN-0254 API 収集の CI 化） | `IG_GRAPH_ACCESS_TOKEN`・`IG_BUSINESS_ACCOUNT_ID`（`fetch-ig-insights.yml` の廃止〔2026-10-24〕で参照する workflow が無くなった。Graph API は使わない方針のため不要なら削除）。Cloudflare の鍵は下の「Cloudflare の鍵」 | 漏洩時の影響（IG投稿権限）と60日更新の運用負荷。DN-0254参照 |
| R2削除 (`r2-delete.yml`) | 既に良い設計: `workflow_dispatch`限定・既定dry-run・`commit=true`明示が必要・`concurrency: {group: r2-delete, cancel-in-progress: false}` | 対応不要 |
| CODEOWNERS | 無し | 必須レビュー者を指定できない（ただし単独運用なら優先度低） |
| ワークフロー衛生（SHA-pin・permissions・timeout） | `scripts/checks/check-workflow-hygiene.mjs`が既にpre-commit/quality:auditでゲート済み | 対応不要 |

## 実行チェックリスト（優先順）

### 優先1: ワークフロー変更なし・即実行可能

**1-a. main/developのforce-push・削除を禁止する**

GitHub UI: `Settings → Branches → Add branch protection rule`

| フィールド | main | develop |
|---|---|---|
| Branch name pattern | `main` | `develop` |
| Do not allow bypassing the above settings | 任意（管理者も縛るなら✓） | 同左 |
| Allow force pushes | **✗ オフ**（最重要） | **✗ オフ** |
| Allow deletions | **✗ オフ** | **✗ オフ** |

「Require a pull request before merging」「Require status checks」は**あえて外す**——現行の直push＋`/deploy`スキル運用（develop→mainの判断はユーザー）を壊さないため。レビュー必須化はワークフローそのものを変える意思決定なので、望むなら別途検討する（下記「検討事項」）。

gh CLI で同等の設定をする場合（`--input`にJSONを渡す方式。UIの方が事故りにくいので推奨はUI）:
```bash
gh api -X PUT repos/uruhayato373/doboku-note/branches/main/protection \
  -f required_status_checks=null -f enforce_admins=false \
  -f required_pull_request_reviews=null -f restrictions=null \
  -F allow_force_pushes=false -F allow_deletions=false
```

**1-b. 未使用GitHub Environmentsの扱いを決める**

`Production`/`Preview`はどのworkflowからも参照されず、保護ルールも空。以下いずれかを選ぶ:
- **削除する**（推奨・単純）: `Settings → Environments` から削除。または `gh api -X DELETE repos/uruhayato373/doboku-note/environments/Production` / `.../Preview`
- **本番デプロイの承認ゲートとして使う**（ワークフロー変更を伴う）: `cloudflare-deploy.yml`のjobへ`environment: Production`を追加した上で、Environment側に`Required reviewers`を設定する。**この場合は毎回の本番デプロイに手動承認が挟まる**——現行の自動デプロイ運用を変える意思決定なので、望む場合のみ実施（ワークフローファイルの変更自体はコード変更なのでエージェントに依頼可・Environment側の承認者設定はユーザー実行）

### 優先2: 検討事項（ワークフローや運用を変える意思決定）

- **mainへのPRレビュー必須化**: 単独運用のため必須ではないが、`/deploy`前にセルフレビューの型を強制したいなら「Require a pull request before merging」を有効化（承認数0でも「PRを経由する」制約は課せる）
- **automation-failure Issue #457のクローズ**: 対象workflowは回復済みだが18日openのまま。dedup仕様で以後の失敗コメントが埋没している。DN-0135のIssue #473と同種のため統合を検討（2026-09-18 から起票元 workflow の次回成功で `--resolve` が自動クローズ。gsc-auto-review channel は土曜の Mac の weekly-review.sh が起票し、weekly-review-guard.yml が記録の鮮度で閉じる・2026-10-25〜 DN-0849）

## Cloudflare の鍵（2026-12-31 に管理画面と実行で確認）

鍵は増やさず、`CLOUDFLARE_API_TOKEN` の 1 本へまとめる（2026-12-31 運営者の判断・DN-0756）。

- **`CLOUDFLARE_API_TOKEN`** ＝ アカウントの API トークン `shy-violet-f749`（プロフィール側の一覧には出ない）。**期限は 2027-05-07 08:59 JST**。切れると本番反映・計測・画像の控えの削除がまとめて止まる。権限はアカウント全体の Pages Write・Account Settings Read・Account Analytics Read と、`doboku-note.com` だけの Cache Purge・Zone / Zone Settings / Analytics / Cache Settings / Zone WAF / Bot Management / Dynamic URL Redirects / Response Compression の Read
- `CLOUDFLARE_ANALYTICS_API_TOKEN`（計測専用）は 2026-12-31 に廃止し、Cloudflare 側のトークンも消した。計測のスクリプトは `CLOUDFLARE_API_TOKEN` を使う
- **`CLOUDFLARE_R2_ACCESS_KEY_ID`／`SECRET`** ＝ アカウントの API トークン `doboku-note`（2026-06-05 作成）から出した S3 方式の鍵で、上の 1 本へはまとめられない。R2 の鍵は一覧の「最終使用」が使っていても「—」のままなので、未使用と判断して消さない
- `CLOUDFLARE_CACHE_PURGE_TOKEN` と `CLOUDFLARE_R2_AUDIT_*` は作らない（workflow の式は、無ければ上の鍵を使う）

どの Secret がどのトークンかは、トークンの作成日時と Secret の登録日時、最終使用と run の時刻を突き合わせて決める。名前では決めない（同じ名前のトークンがアカウント側に 2 本ある。R2 の鍵は Access Key ID とトークン ID が同じなので、それで見分ける）。

**最低 TLS は 2 か所**（2026-12-31 に両方 1.2 へ）: サイトは SSL/TLS → エッジ証明書、画像（`storage.`）は R2 のバケットの設定 → カスタム ドメイン → オプションの設定。前者だけ変えても画像は TLS 1.0 でつながったままになる。設定の監査が見るのは前者だけ。

## 外部サービスへの書き込みは CI で行わない（2026-10-24 DN-0817）

note・ココナラ・KDP・X・Instagram への書き込みを CI から行う入口（`ops-write.yml`・`scheduled-publish.yml`・書き込みカタログ・plan hash）は廃止した。書き込みは運営者の Mac で、運営者の依頼を受けたセッションが既存の profile で行う。resolver は CI では profile を返さない（`AUTH_CI_NO_LOGIN`）。Instagram は Graph API を使わない（2026-09-23 ユーザー決定）。

## 実行後の確認コマンド

```bash
gh api repos/uruhayato373/doboku-note/branches/main/protection | python3 -c "import json,sys; d=json.load(sys.stdin); print('force_push:', d['allow_force_pushes']['enabled'], '/ deletions:', d['allow_deletions']['enabled'])"
gh secret list   # 4件が消えていること
gh api repos/uruhayato373/doboku-note/environments   # 方針に応じて0件 or Production/Previewが残る
```

## Playwright CI encrypted-state の廃止（2026-10-24）

CI がログインして収集・投稿する仕組み（age 暗号化した storageState を private R2 `auth-state/*` に置き、`DOBOKU_AUTH_*` Secrets の ID/PW で入り直す）は DN-0817 で廃止した。ココナラは hosted runner から 403、KDP・X・Instagram は端末変更やボット確認で失効し、毎週どこかが壊れたため。CI はログインしない。ログインが要る処理は土曜の Mac 収集だけ（[playwright-auth-profiles.md](playwright-auth-profiles.md)）。

運営者が行う後始末（エージェントは実行しない）:

- GitHub Secrets `DOBOKU_AUTH_*`（`AGE_IDENTITY` と各サービスの `_USER` / `_PASSWORD`）を削除する（`gh secret list` で 0 件を確認）
- private R2（`doboku-note-archive`）の `auth-state/` を削除する
- Windows のタスク `\doboku-note\auth-session-refresh` を削除する（`schtasks /Delete /TN "\doboku-note\auth-session-refresh" /F`）
- 漏えいが疑われるなら、各サービスのパスワードを変え、各 PC の資格情報ストアを更新する

資格情報の正本は各 PC の OS 資格情報ストアだけ。fork PR には Secrets が渡らない・`pull_request_target` は使わない、の方針は変わらない。

## 関連

- `scripts/checks/check-workflow-hygiene.mjs` — SHA-pin/permissions/timeout-minutes・develop へ rebase 無しで push する run:（2026-10-11 追加・競合で記録が落ちる）・node-version の 22 統一（2026-10-11 追加・20 と 22 の混在を止める）の機械ゲート（既に対応済み・本ドキュメントの対象外）
- `.github/workflows/r2-delete.yml` — 既に良い設計の参考実装（workflow_dispatch限定・dry-run既定）
- `.claude/knowledge/reference/playwright-auth-profiles.md` — ログインの役割分担（人・Mac・CI）
- CLAUDE.md §10「重要なステップごとにチェックポイントを置く」— 複数セッション常態下でのforce-pushの危険性
