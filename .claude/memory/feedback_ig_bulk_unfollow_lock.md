---
name: feedback-ig-bulk-unfollow-lock
description: 内部ブラウザで IG のフォロー解除を10件（約1分）続けたらアカウントがロックされた
metadata:
  node_type: memory
  type: feedback
  originSessionId: 42305bed-e78b-4144-ae7d-c65b0cec1ea0
  modified: 2026-12-13T22:33:18.306Z
---

2026-12-14、内部ブラウザ（Claude_Browser）で @dobokunotecom のフォロー解除を、1件あたり約5秒の間隔で10件続けた。その直後にプロフィールを開き直すと「不正アクセスの可能性から保護するため、あなたのアカウントはロックされました」と出て、SMS かメールで回復するよう求められた（フォロー中は1539件あった）。

**Why:** 自動ブラウザでの連続操作は、件数がごく少なくても不正アクセスとして検知される。「1日100〜150件なら安全」という目安は、この経路では当てはまらなかった。
**How to apply:** IG のフォロー・解除・いいねをブラウザ自動操作でまとめて行わない。頼まれたら、運営者が自分の端末で手作業する方法を案内する。回復コードの入力は運営者に任せる。関連: [[reference_iphone_mirroring_instagram]]
