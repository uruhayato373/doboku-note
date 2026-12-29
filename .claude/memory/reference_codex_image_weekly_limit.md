---
name: codex-image-weekly-limit
description: Codex の画像生成は利用上限があり、長尺動画を一度に十数本作ると途中で尽きて約1週間止まる
metadata:
  type: reference
---

Codex の画像生成（通常動画の本文と表紙）には利用上限がある。2026-12-27 に長尺14本（1本あたり約90〜120枚・作り直しを含めて合計1,500枚前後）を1日で流したところ、残り数枚の時点で「You've hit your usage limit ... try again at Jan 3rd, 2027 8:56 AM」で止まった（解除は約1週間後）。画像を作れる手段はほかに無い（[[feedback_gemini_text_public_only]]）。

**How to apply:** 長尺を一度に流すのは8〜10本まで。作り直しが多い題材（力学・測量・断面の図）は最初から表（`sheet` と `art.type`）で書かせて回数を使わない。上限のエラーでも生成の回数は減るので、解除後は `plan --retry <場面>` で戻してから流す。止まった作品は DN カードに修正の値と手順を書いて残す（例: DN-1569）。

**画像が1枚も出ないのに上限の表示も無いとき（2026-12-29）**: `config/image-generation.json` の `codexModel` が提供終了になっていることがある（gpt-5.6-sol が一覧から消え、「not supported when using Codex with a ChatGPT account」で全滅）。工場は標準エラーを捨てるので「画像が出なかった・unreachable」としか出ない。
**How to apply:** `~/.codex/models_cache.json` の一覧と照合し、同じ系列の後継へ替えて1枚だけ試してから再開する（gpt-6.2-sol で復旧）。
