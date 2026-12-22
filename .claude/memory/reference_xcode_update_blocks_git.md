---
name: reference-xcode-update-blocks-git
description: Xcode の更新直後は使用許諾の同意待ちで /usr/bin/git が全部止まる。Command Line Tools に向ければその場は動く
metadata:
  type: reference
---

2026-12-22 19:18 に Xcode が 27.3 へ自動更新され、`git` がすべて「license」の案内で失敗した（作業の途中で突然起きる）。

- 同意は運営者がターミナルで `sudo xcodebuild -license` を実行する。エージェントは代わりに同意しない
- その場の回避は `export DEVELOPER_DIR=/Library/Developer/CommandLineTools` を各コマンドに付ける（設定は変えない）
- 自動処理（launchd など）の git も止まる可能性があるので、直ったかを運営者に確かめる
