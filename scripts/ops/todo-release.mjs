#!/usr/bin/env node
// 旧コマンドも担当照合と検査を共通化。
process.argv.splice(2, 0, 'release');
await import('./backlog.mjs');
