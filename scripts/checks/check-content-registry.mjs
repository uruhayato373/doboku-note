#!/usr/bin/env node
/**
 * check-content-registry.mjs — コンテンツ台帳（content/registry）の検査 R01〜R13（content-registry.md「検査」）。
 * 実装は scripts/lib/content-registry-check.mjs。型（zod）は check-datasets が見る。
 *
 *   npm run check-content-registry [-- --base <git ref>] [--json] [--verbose]
 *
 * exit: 0 合格（WARN・INFO はあってよい）/ 1 FAIL あり（台帳が 0 件も FAIL＝検査不成立を合格と呼ばない）
 *
 * npm run check-content-registry — コンテンツ台帳の検査 R01〜R13（0 件・ID・予約以上の削除〔--base <ref>〕・参照・件数・Drive の sha・状態と承認ハッシュ・外部 ID・AI 素材の判定・別作品IDの通常動画の台本重複・完成動画/改訂入力の結線・YouTube の概要欄の VOICEVOX クレジット〔対象・照合・文面なしの行数を出す〕）。FAIL で exit 1
 */
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { checkRegistry } from '../lib/content-registry-check.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';

const { values: args } = parseArgs({ options: { base: { type: 'string' }, root: { type: 'string' }, json: { type: 'boolean' }, verbose: { type: 'boolean' } } });
const ROOT = args.root ?? REPO_ROOT; // --root はコミットされる中身の写し（scripts/lib/index-snapshot.mjs）で見るとき
// 比較元: --base か、CI が用意する REGISTRY_BASE（PR は base ブランチ・develop への push は直前のコミット。.github/workflows/ci.yml）
const { issues, counts } = checkRegistry(ROOT, { base: args.base ?? process.env.REGISTRY_BASE ?? null });
const by = (sev) => issues.filter((i) => i.severity === sev);
if (args.json) {
  process.stdout.write(JSON.stringify({ counts, issues }, null, 2) + '\n');
} else {
  const ch = Object.entries(counts.byChannel).map(([k, v]) => `${k} ${v}`).join('・') || 'なし';
  console.log(`check-content-registry: 作品 ${counts.works}・公開 ${counts.publications}（${ch}）・素材 ${counts.media} を実検査 / 動画パック ${counts.videoPacks} 本のうち台帳に無い ${counts.videoPacksWithoutWork} 本 / 通常動画 ${counts.checkedLongformPairs} 組を台本比較 / 完成動画の制作入力 ${counts.checkedRenderInputs} 本を照合（旧成果物を除く） / 改訂投稿入力 ${counts.checkedRevisionInputs} 件を照合`);
  console.log(`  R13 VOICEVOX のクレジット: 対象 ${counts.voicevoxTargets} 行（YouTube・stopped 以外）/ 概要欄を照合 ${counts.voicevoxChecked} 行 / 文面が無く照合できず ${counts.voicevoxNoCopy} 行 / 違反 ${issues.filter((i) => i.code === 'R13' && i.severity === 'FAIL').length} 件`);
  for (const i of [...by('FAIL'), ...by('WARN'), ...(args.verbose ? by('INFO') : [])]) console.log(`  [${i.severity}] ${i.code} ${i.id ?? '-'}: ${i.message}`);
  console.log(`結果: ${by('FAIL').length ? 'FAIL' : 'PASS'}（FAIL ${by('FAIL').length} / WARN ${by('WARN').length} / INFO ${by('INFO').length}${args.verbose ? '' : '・INFO の内訳は --verbose'}）`);
}
process.exitCode = by('FAIL').length ? 1 : 0;
