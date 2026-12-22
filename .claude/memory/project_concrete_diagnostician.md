---
name: project_concrete_diagnostician
description: "コンクリート診断士（第5資格）。記述式は2019年度から構造物の診断の問題だけ（問題Aは廃止）。権利確認は2026-09-12に運営者が確定。写真・図の出所ラベルの注意"
metadata:
  type: project
---

slug `concrete-diagnostician`。groups は guide / textbook / primary。択一はサイト、記述式の模範答案は note の有料マガジン（記事には「思考フレーム」H2 だけ置き答案例は書かない）。状態・価格は `config/products.json`、原稿は `content/note/コンクリート診断士/`。

## 試験の形式（2026-10-11 是正・DN-0661）
- 記述式は 2019 年度から**構造物の診断の問題**（建築物・土木構造物から 1 つ選ぶ）だけ。旧「問題A」は 2018 年度で廃止。試験は 3 時間（択一 40 問込み）。
- 字数「1000 字程度」は受験対策資料だけで JCI 要領に無い。採点基準は非公開なので断定しない。
- note のディレクトリ名は同期のため「問題A-…」のまま。
- 新しい商品・記事の前に、市販書や自社原稿でなく **JCI の当年度要領**で形式を確かめる。
- 有料境界の見出しを変えた記事は `--sync` が止まるので `note-update-body --article <path> --commit`。

## 権利と出所（2026-09-12 運営者が確定）
- 演習はオリジナル設問（冒頭 Callout で明示）。旧スキャン図は削除済み。raster は AI 生成（MDX の `{/* source: AI 生成画像 */}` が真実源）。
- `figure-provenance.json` の `textbook-scan` ラベルは推定で実体と一致しないことがある。実見で確認する。
- Kindle: 写真のライセンス特定が済むまで提出を保留した（DN-0117・状態は台帳）。コンクリート主任技士の Kindle の図は本物の印刷ページのスキャンで、自作 SVG への描き直しが要る。

## 事実の注意
- jsce id=3359 は「維持管理編」（設計編は 3358）。腐食発生限界 1.2 kg/m³ は旧一般値で、現行式と港湾 2.0 kg/m³ を基準別に併記する。JIS A 1191 は 2021 年改正（kikakurui は 2004 版）。

## 転記の知見
- 原典は技報堂のスキャン（`docs/textbook/コンクリート診断士/`）。テキスト・解説は写さず独自執筆。回転はページごとに不統一。[[reference_scanned_pdf_pipeline]]

関連: [[project_concrete_chief_engineer]] [[project_note_write_automation]] [[feedback_session_start_git_sync]]
