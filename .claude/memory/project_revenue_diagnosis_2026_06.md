---
name: project_revenue_diagnosis_2026_06
description: "収益の診断: 稼ぐのは note 内の発見性と note の検索順位で、サイトSEO・X の寄与は小さい。売上記録の二重計上の回避、資格で流入と転換が逆"
metadata:
  type: project
---

数字は古くなる。今の値は `npm run sales-summary`・`check-sales-freshness`、流入元は note-traffic-analyst の記録で見る。

## 残る判断
- 詰まりは単価・導線でなく流入と勝ちパターンの偏り。実証した型を運営者が合格した科目へ横展開するのが、ゼロから資格を足すより速い（建設部門で効いた）。
- 稼ぐのは高単価の有料コンテンツ×高ペインのニッチ。PV が多くても広告モデルは天井が低い（stats47 との対照）。
- **note の流入元の実測（2026-09-15）**: 流入は note 内の回遊と note 記事への検索直が 7〜8 割、X は 0.2%。収益エンジンは note 内の発見性と note の検索順位。時間配分は note 側、X は直前期の告知に縮小。サイトは別（流入の大半は organic search）。
- 資格で流入と転換が逆（2026-07 の STP: 転換は建設部門＞総監＞2級土木＞1級土木 0%。1級土木は最大流入で売上ゼロが穴だった）。
- サイト→note が note 側で見えなかった原因は CTA の `noreferrer`。note.com だけ `noopener` にした（`src/lib/external-link-rel.ts`）。合格条件は流入元に `doboku-note.com` が出ること（未確認）。
- 2026-09-26 運営者判断: Brain チャネルから完全撤退（売上 0・試験対策の購買の場でない）。経験記述の AI キットはココナラで継続。

## 売上の記録
- 正本は `data/note/sales.json`（記録スキル `record-sales`・`sales-tracking.md`）。購入者名は記録しない。
- **月途中の手動ログに追記せず、月次 export で当月を全面再構築**（二重計上の回避）。
- 社会的証明は生のスクショでなく匿名の実績カード。

## note の流入元の取り方
- note ダッシュボード → 期間 → 「時系列」→ データテーブル。no referrer の急増は水増しの疑い（DN-0958・未確認）。

関連: [[project_note_revenue_strategy_2026]] [[project_pe_construction_secondary]] [[project_access_funnel_phase_2026_11]]
