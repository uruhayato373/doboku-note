---
name: project_gsc_pivot_2026_04
description: "SEO の判断: impressions=0 を即 noindex にしない、hub は seoTitle とリード文のクエリ整合で外科的に直す、近接トピックは削除せず差別化。AdSense 再申請の経緯と out/ の件数上限"
metadata:
  type: project
---

診断と現状は `.claude/knowledge/reference/gsc-management.md`・`[[reference_gsc_diagnosis_toolkit]]`。施策の効果は Google と Bing の両方で読む（2026-10 の診断では Bing のクリックが Google の約 10 倍。Google 未登録でも Bing の入口になるページがある）。AI 検索のロボットは robots.txt で許可し学習用は拒否（`scripts/lib/robots-txt.mjs`）。

## noindex は時間軸で判断する（運営者の訂正）
- 「index 済みで impressions=0」を価値なしと判定しない。大半はまだ評価されていないだけで、季節性がある。noindex で権威は上がらず、戻すのに数週〜数ヶ月かかる。
- 代わりに: 何もしない／既存 hub の強化／外部被リンク／独自データ。判断は受験期後の実データで。
- 2026-04 の「内部リンクの追加施策はしない」は Issue #29 の効果限界の結論。

## hub の強化は外科的に
- 順位 5〜15 の hub は本文を大きく直さず、seoTitle＋冒頭 200 字を実クエリに合わせる（`fetch-gsc-data` の query を page 指定）。定義文を 1 つ足す程度。主要クエリと無関係な改稿・タイトルの全面変更・FAQ の増減はしない。
- 2〜4 週後に、順位 1〜3 上昇かつ impressions 横ばい以上で判定。

## 近接トピックは削除せず差別化
- 切り口（intent/seoTitle）が違えば差別化＋相互リンクで両方残す。同じクエリの正面競合を実データで確認できて初めて 301 を検討。公開・index 済みの削除や統合は承認を得る。

## AdSense
- 2026-08-26 の撤退を運営者が取り消し、新アカウントで再申請（2026-11-06）。現行の発行者 ID と配置は `src/config/adsense.ts`。重複アカウント規約のリスク（同一受取人名）は運営者へ説明済み。
- 旧「有用性の低いコンテンツ」却下の主因は非インデックスの薄いページ。内部の `quality-scores.json` は Google の索引判定と乖離するので、リライトの QA は本文実測字数と独自散文の密度で見る。
- 自己申告の字数は 2 倍前後過大。frontmatter と空白を除いて数える。

## 技術の制約
- Cloudflare Pages は 20,000 件が上限。out/ を削って対処した（2026-11-06）。layout に `<script>` を直書きすると全ページに `__next._index.txt` が増えて超える。広告スクリプトは useEffect で読み込み、入れる前に out/ の件数を見る。
- `fetch-ga4-data.mjs` の既定は Japan＋参照スパム除外（生は `--include-all`）。2026-05-16 以前の記録と直接比較しない。[[reference_gsc_diagnosis_toolkit]]

## コンテンツの判断
- 設計便覧系 5 記事は `reference-materials` に分けて全て published:false（試験対策ハブの看板を薄めない。再開条件は experiments.json の EXP-002）。
- Civil の 5 ピラーはキーワード紐付け 0 件で過去問掲載は保留（要設計）。

関連: [[feedback_sns_docs_url_flat_slug]]
