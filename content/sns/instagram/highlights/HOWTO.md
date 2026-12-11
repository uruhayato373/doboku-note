# 資格別ハイライト：スマホ貼付手順

**保存方針:** SVG・この手順書・stories.json・生成スクリプトは Git 管理対象。PNG は再生成物なので Git 管理しない（既存 .gitignore の content/sns/instagram/**/*.png に該当）。人が使うため、長期保管先は既存 Drive vault の「制作物/IGレンダー/」（ig-rendered-image）。今回はローカル生成のみ、Drive 転送は未実施。PNG はこのフォルダからスマホへ AirDrop 等で転送する。

**戦略照合:** docs/marketing/12_Instagram戦略_資格の入口.md の「資格の入口・販売を押さない」に合わせる。2026-12-09承認の資格別構成を採用し、6週のフィード試行計画は変更しない。

## 構成

重点は business-direction の qualifications、名称と順番は qualification-registry に従う。5 ハイライト・ストーリー 14 枚・カバー 5 枚。

| ハイライト名 | 構成 | カバー |
|---|---|---|
| はじめに | 資格を選ぶ → 学び方 | [はじめに](01-intro/cover.png) |
| 1級土木 | こんな方へ → 無料で学ぶ → 教材のもくじ | [1級土木](02-civil-construction-1/cover.png) |
| 技術士 建設部門 | こんな方へ → 無料で学ぶ → 教材のもくじ | [建設部門](03-pe-construction/cover.png) |
| 技術士 総監 | こんな方へ → 無料で学ぶ → 教材のもくじ | [総監](04-pe-comprehensive-management/cover.png) |
| RCCM | こんな方へ → 無料で学ぶ → 教材のもくじ | [RCCM](05-rccm/cover.png) |

想定課題は「どのページから学ぶか迷う」。HARM は A（資格学習）。無料の学習ページと無料もくじを選べることが価値で、購入訴求は置かない。IG での需要・送客効果は未検証。公開後、サイトへの ig-highlight 流入とスマホでの使いやすさを確認する。note 直リンクの遷移をサイト GA4 の計測値に含めない。

## スマホで1枚ずつ貼る

1. @dobokunotecom を開き、ストーリーズのアーカイブ保存設定を確認する。PNG を写真アプリへ保存し、この HOWTO をスマホで開く。
2. 「＋」→「ストーリーズ」で対象の story-01.png を選ぶ。画像を拡大・トリミングしない。
3. スタンプの一覧から「リンク」を選び、下表の URL を末尾まで貼る。「スタンプテキストをカスタマイズ」等の欄に同じ行の文言を入力して完了する。
4. リンクスタンプを中央下の空白へ置く。目安は原寸 x=540、y=1370（画面幅の50%、高さの71%）。x=160〜920、y=1200〜1540 は文字・図形を置かない領域。画像に描いたボタンではなく、必ず本物のリンクスタンプを使う。
5. 画像・リンク先・公開範囲を確認して「ストーリーズ」でシェアする。「親しい友達」限定にしない。公開した画像からリンクを開き、意図した無料ページへ進むか確認する。
6. 公開したストーリーの「ハイライト」または「その他」内の追加操作で、表の資格名のハイライトへ追加する。各資格は story-01 → 02 → 03 の順（はじめには 02 まで）。
7. プロフィールでハイライトを開いて編集し、「カバーを編集」から該当フォルダの cover.png を選ぶ。円の中央に文字を合わせて保存する。写真を選ぶ欄の有無・表示名はアプリで確認する。カバーをストーリーの1枚目として投稿する必要はない。
8. プロフィールから再生し、順序・文字の切れ・全リンクを確認する。24時間後も、保存済みのストーリーはアーカイブから追加できる。保存前にストーリー自体を削除しない。

操作名・カバー選択欄・リンクの文字編集欄は端末で未確認。実機に表示される同等の操作を選ぶ。ハイライトの画面上の並びが提案順になるかも実機で確認する。

手順の参照: [Meta公式・ストーリーズとハイライト](https://en-gb.facebook.com/business/learn/lessons/instagram-stories)、[Instagram公式・アーカイブとカバー](https://en-gb.facebook.com/business/news/instagram/stories-highlights-and-archive)、[リンクスタンプのテキスト設定](https://buffer.com/resources/how-to-add-link-to-instagram-story/)。旧 build-stories.mjs の「24時間後は追加不可」は採用していない。

## 既存ハイライトの差し替え

設定上の差し替え先: はじめに / 1級土木 / 技術士 建設部門 / 技術士 総監 / RCCM。実アカウントへの反映・状態確認は未実施。

1. 現行の各ハイライトをスマホで確認し、残すストーリーを記録する。新しい素材は RCCM → 技術士 総監 → 技術士 建設部門 → 1級土木 → はじめに の順に、資格内は 01 から追加する。「はじめに」は最後に更新する。更新時に並びが変わる場合への対処で、表示順の保証ではない。
2. 同じ資格の既存ハイライトがあればそこへ新しい2〜3枚を追加し、動作を確認してから旧ストーリーをハイライトから外す。既存がなければ新規作成する。新素材の確認前に旧入口を消さない。
3. 「無料教材」「答案・添削」に残す導線がないことを確認してから、そのハイライトを整理する。アーカイブ内の元ストーリー削除とは区別する。
4. カバーと名前を表に合わせ、プロフィール上の表示を確認する。差し替え先の正本は config/ig-account.json の profile.highlights。設定への反映と実機での差し替え完了を区別する。

## 画像ごとの URL とスタンプ文言

URL は全14枚で別の utm_content（資格ID-番号、はじめには intro-番号）。キャンペーンは ig-highlight、source=instagram、medium=social。リンク先はサイトの資格ハブまたは無料 note L2 のみ。

| 画像 | スタンプ文言 | 貼り付ける URL |
|---|---|---|
| [01-intro/story-01.png](01-intro/story-01.png) | 資格別の入口へ | https://doboku-note.com/exam?utm_source=instagram&utm_medium=social&utm_campaign=ig-highlight&utm_content=intro-01 |
| [01-intro/story-02.png](01-intro/story-02.png) | 無料の学習ページへ | https://doboku-note.com/exam?utm_source=instagram&utm_medium=social&utm_campaign=ig-highlight&utm_content=intro-02 |
| [02-civil-construction-1/story-01.png](02-civil-construction-1/story-01.png) | この資格の学習案内 | https://doboku-note.com/exam/civil-construction-1?utm_source=instagram&utm_medium=social&utm_campaign=ig-highlight&utm_content=civil-construction-1-01 |
| [02-civil-construction-1/story-02.png](02-civil-construction-1/story-02.png) | 無料ガイド・解説へ | https://doboku-note.com/exam/civil-construction-1?utm_source=instagram&utm_medium=social&utm_campaign=ig-highlight&utm_content=civil-construction-1-02 |
| [02-civil-construction-1/story-03.png](02-civil-construction-1/story-03.png) | 無料のもくじを見る | https://note.com/dobokunote/n/n4fde0f62dc20?utm_source=instagram&utm_medium=social&utm_campaign=ig-highlight&utm_content=civil-construction-1-03 |
| [03-pe-construction/story-01.png](03-pe-construction/story-01.png) | この資格の学習案内 | https://doboku-note.com/exam/pe-construction?utm_source=instagram&utm_medium=social&utm_campaign=ig-highlight&utm_content=pe-construction-01 |
| [03-pe-construction/story-02.png](03-pe-construction/story-02.png) | 無料ガイド・解説へ | https://doboku-note.com/exam/pe-construction?utm_source=instagram&utm_medium=social&utm_campaign=ig-highlight&utm_content=pe-construction-02 |
| [03-pe-construction/story-03.png](03-pe-construction/story-03.png) | 無料のもくじを見る | https://note.com/dobokunote/n/n7279ca0d926f?utm_source=instagram&utm_medium=social&utm_campaign=ig-highlight&utm_content=pe-construction-03 |
| [04-pe-comprehensive-management/story-01.png](04-pe-comprehensive-management/story-01.png) | この資格の学習案内 | https://doboku-note.com/exam/pe-comprehensive-management?utm_source=instagram&utm_medium=social&utm_campaign=ig-highlight&utm_content=pe-comprehensive-management-01 |
| [04-pe-comprehensive-management/story-02.png](04-pe-comprehensive-management/story-02.png) | 無料ガイド・解説へ | https://doboku-note.com/exam/pe-comprehensive-management?utm_source=instagram&utm_medium=social&utm_campaign=ig-highlight&utm_content=pe-comprehensive-management-02 |
| [04-pe-comprehensive-management/story-03.png](04-pe-comprehensive-management/story-03.png) | 無料のもくじを見る | https://note.com/dobokunote/n/n3ed4c77ceed6?utm_source=instagram&utm_medium=social&utm_campaign=ig-highlight&utm_content=pe-comprehensive-management-03 |
| [05-rccm/story-01.png](05-rccm/story-01.png) | この資格の学習案内 | https://doboku-note.com/exam/rccm?utm_source=instagram&utm_medium=social&utm_campaign=ig-highlight&utm_content=rccm-01 |
| [05-rccm/story-02.png](05-rccm/story-02.png) | 無料ガイド・解説へ | https://doboku-note.com/exam/rccm?utm_source=instagram&utm_medium=social&utm_campaign=ig-highlight&utm_content=rccm-02 |
| [05-rccm/story-03.png](05-rccm/story-03.png) | 無料のもくじを見る | https://note.com/dobokunote/n/nd297cb9b31e0?utm_source=instagram&utm_medium=social&utm_campaign=ig-highlight&utm_content=rccm-03 |

## リンク先の確認根拠

確認対象 14 件、リポジトリ確認済み 14 件、未確認 0 件。同じリンク先もストーリーごとに照合。公開サイトの HTTP 応答・現在の実表示は全件未確認。

| リンク先（UTM前） | 判定 | 根拠 |
|---|---|---|
| https://doboku-note.com/exam | リポジトリ確認済み | src/app/exam/page.tsx |
| https://doboku-note.com/exam/civil-construction-1 | リポジトリ確認済み | src/app/exam/[category]/page.tsx + src/config/categories.json (civil-construction-1, area=exam) |
| https://note.com/dobokunote/n/n4fde0f62dc20 | リポジトリ確認済み | note-funnel (exams.civil.L2) + content/note/1級・2級土木/土木もくじ/article.md (free / published / URL・ID一致) |
| https://doboku-note.com/exam/pe-construction | リポジトリ確認済み | src/app/exam/[category]/page.tsx + src/config/categories.json (pe-construction, area=exam) |
| https://note.com/dobokunote/n/n7279ca0d926f | リポジトリ確認済み | note-funnel (exams.pe-construction.L2) + content/note/技術士建設部門/建設部門もくじ/article.md (free / published / URL・ID一致) |
| https://doboku-note.com/exam/pe-comprehensive-management | リポジトリ確認済み | src/app/exam/[category]/page.tsx + src/config/categories.json (pe-comprehensive-management, area=exam) |
| https://note.com/dobokunote/n/n3ed4c77ceed6 | リポジトリ確認済み | note-funnel (exams.tankan.L2) + content/note/技術士総監/総監もくじ/article.md (free / published / URL・ID一致) |
| https://doboku-note.com/exam/rccm | リポジトリ確認済み | src/app/exam/[category]/page.tsx + src/config/categories.json (rccm, area=exam) |
| https://note.com/dobokunote/n/nd297cb9b31e0 | リポジトリ確認済み | note-funnel (exams.rccm.L2) + content/note/RCCM/RCCMもくじ/article.md (free / published / URL・ID一致) |

## 再生成

リポジトリで `node scripts/instagram/build-qualification-highlights.mjs` を実行する。既存の utm-builder と svg-to-png を使用し、外部サービスには接続しない。コピーはスクリプト、資格名・優先資格・リンクは各正本から取得する。旧 build-stories / build-highlight-materials の廃止済み過去問パックは生成しない。

POP 版の絵は Codex が生成した正方形の pop/<フォルダ>/hero.png（Git 外・生成記録は同じフォルダの pop-image.json）。5 つ揃わないと止まる。カバーはこの絵をそのまま 1080×1080 に縮小する。ストーリーは 1080×1920。日本語フォント Hiragino Sans または Noto Sans CJK JP / Noto Sans JP のある端末で実行する。再生成後は全 PNG を開いて文字と円形カバーの収まりを確認する。今回の確認結果は .tmp/ig-strategy/03-summary.md。
