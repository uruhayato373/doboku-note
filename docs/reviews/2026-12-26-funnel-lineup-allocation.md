---
title: 案内の内訳・品揃え・19組の判定・時間配分の案（2026-12-26）
updated: 2026-12-26
---

# 案内の内訳・品揃え・19組の判定・時間配分の案（2026-12-26）

> [!note] 結論
> 表示とクリックの差は計測の定義と置き場所の範囲の違いで説明できる。19組の扱いと時間配分はいずれも案で、運営者の決定ではない。金額を使う結果は Git に置かず、下のコマンドで `.tmp/ad-revenue/` に出す。

## 2商品の表示・クリックの差（GA4 2026-11-27〜12-24・日本のみ）

出所は `data/ga4/reports/2026-12-25.json` の product-referrals と cta-clicks-by-label。再計算は `npm run report-product-funnel -- --reconcile <商品id>`。

| 商品・数え方 | 表示／クリック | 内訳 |
|---|---|---|
| ce-chokuzen-pack・リンク単位 | 15,974／49 | 本文内 14,144／47、本文外 1,830／2 |
| ce-chokuzen-pack・枠単位 | 16,025／44 | 本文内だけ |
| pe-construction-required-magazine・リンク単位 | 559／18 | 本文内だけ |
| pe-construction-required-magazine・枠単位 | 709／18 | 本文内だけ |

- 別名と形式: 商品 id と note のラベルの接頭辞は一致し、取りこぼしの別名は無い。
- 位置: リンク単位には本文外（右欄・カテゴリ・リンク集）が入る。
- 数え方: リンク単位はリンクの半分が1秒見えたとき、枠単位は枠の半分が見えた瞬間に数える。
- 国・時刻・重複・計測開始日: 同じ窓・日本のみ。重複はどちらもページ表示ごとに1回。両方とも窓の前から計測している。
- 販売との突合: 販売は暦月で GA4 の窓とずれる。2026-12 は未確定。閲覧と手取りの取得可否と台帳の更新日は `npm run report-product-funnel` の出力で読む。

## 全商品の照合と次の改訂順（H7）

`npm run report-lineup-gaps`（全件は `-- --all`）で、対象・残りの順・適用外の理由を出す。2026-12-26 の実行は全381件、対象294件、適用外87件（出品終了31、KDP 停止21、後継版へ置換3、退役16、棚から外した16）。

順は試験日が近い区分から（2027-05 の測量士・測量士補、06 の2級一次、07 の1級一次・診断士、12 の管工事）。1級二次・総監・建設部門などの2027年の二次・筆記は日程が未登録で、登録するまで順を決めない。

## 表示300以上でクリック0の19組（L3・案）

2026-12-26 の時点の設定と `npm run report-product-funnel -- --zero-click 300` の19組。

| 商品・置き場所（表示） | 他の面のクリック | 扱い（案） | 理由 |
|---|---|---|---|
| rsg-kensetsu article-rail-2（9025） | なし | 休止 | どの面でも反応なし。2027-01-07 で閉じる設定済み |
| dx-consulting article-rail（2807） | あり | 維持 | 別の面で反応がある |
| myvision-agent article-rail-2（1909） | なし | 休止 | 2027-01-07 で閉じる設定済み |
| ce-chokuzen-pack article-sidebar（1765） | あり | 時期変更 | 直前パックは試験後。次の直前期に戻す |
| dainishinsotsu-agent-neo article-banner-end（1677） | なし | 休止 | 2027-01-07 で閉じる設定済み |
| buildjob standards-rail（1302） | あり | 維持 | 別の面で反応がある |
| kensetsu-jobs standards-rail-2（969） | なし | 休止 | 2027-01-07 で閉じる設定済み |
| buildjob article-banner-end（704） | あり | 維持 | 別の面で反応がある |
| cce-takuitsu-chokuzen-pack article-sidebar（697） | あり | 時期変更 | 直前パックは試験後 |
| buildjob standards-list-rail（687） | あり | 維持 | 別の面で反応がある |
| kensetsu-jobs article-rail（672） | なし | 維持して再判定 | 2級だけの枠。合格発表（2027-02-03）の後に読む |
| constwork article-banner-end（648） | あり | 維持 | 別の面で反応がある |
| buildjob article-rail-2（638） | あり | 維持 | 別の面で反応がある |
| dainishinsotsu-agent-neo standards-list-end（463） | なし | 休止 | 2027-01-07 で閉じる設定済み |
| cce-takuitsu-chokuzen-pack article-footer（456） | あり | 時期変更 | 直前パックは試験後 |
| rsg-kensetsu article-banner-3（453） | なし | 終了済み | 2026-12-04 に終了（EXP-071） |
| civil-2-niji-marugoto-pack article-top（394） | なし | 時期変更 | 合格発表待ちの間は学科記述（反映済み） |
| buildjob category-sidebar（356） | あり | 維持 | 別の面で反応がある |
| buildjob standards-inline（304） | あり | 終了済み | 2026-12-04 に枠を終了 |

数字は変更前の窓のもの。変えた面は次の28日の窓で読み直す。

## 学校・社内研修向け（O6・案）

条件・仮定・採る条件・見送る理由は `config/business-scenarios.json` の `provision`。非公開の説明資料は `npm run report-business-scenarios -- --brief` で出す。現時点の案は「今は募集も制作もしない」。

## 時間の配分（O8・案）

実務・試験期・通常期ごとに、広告のみ・無料例を改善・既刊の見本を改善の3候補を比べる。仮定は `npm run report-business-scenarios`、実測の受取を使う結果は `-- --measured`（`.tmp/ad-revenue/allocation.md`）。

- 案: 改善の時間は、受取を販売へ結び付けて読める試験期・通常期の「無料例を改善」から使う。工数が少なく、回収に要る件数が既刊の見本より少ない（工数は仮定）。
- 案: 広告のみの候補は、ページ別の28日分の収益がそろうまで比べない。
- 実務の教材は販売を実務の読者に分けられないので帰属不能とし、件数を出さない。
- 判断日: 2027-01-25 の月次レビュー。
