---
name: r2-overwrite-breaks-other-branches
description: 同じキーの配布ファイル（Kindle の dist など）を上げ直すと、古い台帳を持つ develop や他の PR の CI の復元が失敗する
metadata:
  node_type: memory
  type: feedback
  originSessionId: be386daf-0523-4eed-9649-eb515b9866bb
  modified: 2026-12-01T12:03:57.024Z
---

`asset-offload --group kindle-dist` は R2 の同じキー（`kindle/dist/<id>.epub|jpg`）を上書きする。台帳 `.claude/state/assets/manifest.json` の sha256 が古いままのブランチ（develop・他の PR）は、CI の audit の `asset-hydrate` で全部落ちる。

**Why:** 2026-12-01、未マージの feature ブランチから分冊の本 23 ファイルを上げ直し、無関係な PR (#1815) の audit が赤になった。develop も次の run で赤になる状態だった。

**How to apply:** develop の台帳に載っているキーを上げ直すときは、上げた直後に manifest の該当行だけを develop へ入れる（台帳は develop 直 push で可）。確かめ方は `git diff origin/develop -- .claude/state/assets/manifest.json` の sha256 の差が 0。新しいキー（初めての id）は影響しない。関連: [[sh-direct-push-ci-gate]]
