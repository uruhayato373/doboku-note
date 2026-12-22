---
name: reference_browser_transition_measure_artifact
description: "内部ブラウザ検証の測定アーティファクト。transition が進まず getComputedStyle が開始値を返す・scroll イベント不発火・resize 後の media query 遅延。Tailwind の変種が効かないと誤診しやすい"
metadata:
  type: reference
---
「CSS が効かない」と診断する前に、ペインの測定アーティファクトを疑う。

- **transition が進まない**（タブが `document.hidden` のことがある・2026-07-14）: `getComputedStyle().transform` が開始値 `matrix(1,0,0,1,0,0)` を返し続け、`setTimeout` で待っても `!important` を付けても同じ。測る直前に `el.style.transition='none'`（擬似要素は `<style>` で `transition:none!important`）。`visibilityState` も一緒に記録する。
- **scroll イベントが発火しない**: `scrollLeft` は動くが listener が呼ばれない。`el.dispatchEvent(new Event('scroll'))` で手動発火して検証する。
- **`resize_window` 後に既存要素が再スタイルされない**（`innerWidth` が 0 の過渡もある）: **resize → `location.reload()` → 測定**。矛盾したら新規の test 要素と比べる。
- **生成 CSS の grep**: arbitrary クラスはエスケープされて出る（`.\[transform\:rotate\(90deg\)\]`）。`grep 'transform:rotate'` が当たらないだけで「未生成」と即断しない。

**誤診の記録**: 「Tailwind の transform 変種（`group-open:rotate-90`）や arbitrary 幅の変種が本 build で効かない」は 2 件とも上のアーティファクトだった（2026-07-15・08-20 に測り直して正常）。アコーディオンの矢印は `DisclosureChevron` と globals.css の `.disclosure-chevron` が現行の実装。
