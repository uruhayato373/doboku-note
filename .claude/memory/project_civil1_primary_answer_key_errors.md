---
name: project_civil1_primary_answer_key_errors
description: "1級土木 一次過去問の転記破損（誤答理由の欠落・正答キー・本文の別問題化）の教訓と照合の正本。H26〜R2 の公式正答照合は 2026-12-22 に解消。過去問図の答え漏れ・見切れの直し方"
metadata:
  type: project
---

## 正本
- 公式正答: 問題台帳 `data/pastexams/questions/civil-construction-1.json`（1 問ごとの原典 PDF・ページ・公式正答・照合）。`npm run check-past-exam-ledger`（CI）が不一致を止め、iOS の書き出しは未照合を止める。
- 原典は全年度そろった（H26 問題A・H29 問題A/B は許諾明記の再配布 dobokujira、H26・H29・R01〜R07 の正答肢は JCTC の Wayback 保存版）。
- 公式キー 24 件は 2026-12-22 に解消（DN-1338 で平成26〜令和2年度を公式の正答 PDF と全件照合。backlog）。残る原典待ちは DN-1409。
- 手順: `.claude/knowledge/reference/exam-content-policy.md`。

## 教訓
- pre-H30 の記事は逐語でなく再構成バンクだった。別論点の問題が入るスロット・解説のプレースホルダ・正答キーと極性の転記ミスが混在した。別論点にキーだけ反転すると壊れる。原典で設問と 4 肢を照合してから直す。
- 答えが合っていても本文を疑う。「適当／適当でない」の極性を必ず確かめる。
- 正しくない肢の理由が欠けた解説は、書き足すときに正答キーの誤りが見つかる。
- 図の問題は画像を開いて判定する（記事の図が別物だった例がある）。
- 過去問の解説にも転記ミスがある。過去問解説を「正」として記事を書くと誤りが移る。
- 港則法などの条番号は e-Gov で照合する（係留等の制限は第8条・第9条は移動命令）。
- 未解決: r04-a 問34（RCD の降雨中止 2 mm/h）と r06-a 問39 の選択肢 4（2 mm/h を適当）が矛盾する。原典未確認（2026-09-12 時点）。

## 原典の入手
- dobokujira.com の年度別問題冊子（テキスト層あり・全建の許諾明記）。`https://dobokujira.com/wp-content/uploads/2021/05/h29_1dobokuA_gakka_doboku.pdf` の形。curl は `--ssl-no-revoke`。
- 旧問題集 PDF（H26〜R2・地域開発研究所）は git 履歴 `175945884:_backup/` にある。PDF index 270 以降（H29 以前）はページが欠けている。欠けは印刷ページ番号から分からない。

## 過去問の図
- 図に「(N)は適当である」などの解答本文が写り込むと答え漏れ（image-policy 違反）。`/figure-recrop` と `[[reference_figure_provenance_system]]`。自動クロップは凡例を切るので目視で切る。MDX の width/height も新寸法に直す。
- 「見切れ図＝再取得が要る」は誤りだった。元 PDF（`docs/textbook/{資格}/`・gitignore）は大半が実在し、ベクターから再抽出できる。出所は `figure-sources.json` の manual_needs の `source_pdf`/`page`/`dpi`。[[reference_civil_pdfs]]
- サイトの教科書図は原典の翻案のことがある（過去問図と違い「切れの補完」ではない）。
- worker の自己検証だけでは足りない。親が新旧比較で全図を目視する（余白過多・底切れ・劣化版への差し替えが出た）。
- macOS の sed は `\|` に非対応で、置換が無音で失敗する。zsh は変数を語分割しない。

関連: [[reference_quality_audit_system]] [[feedback_gate_zero_coverage_false_pass]]
