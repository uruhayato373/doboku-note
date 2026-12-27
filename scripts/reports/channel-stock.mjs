#!/usr/bin/env node
/**
 * channel-stock.mjs — 全チャネルの「保管中・出すと決めた・予約済み」を一覧にする（読むだけ・外部通信なし）。
 * 作る作業は保管まで、出す日は予約の作業（週次レビュー）で保管から選ぶ。決まりは .claude/knowledge/reference/make-and-schedule.md。
 * 判定は scripts/lib/channel-stock.mjs（週次レビューの下書きと管理画面 /sns?tab=stock も同じ関数を読む）。
 *
 *   npm run stock                 # チャネルごとの本数と、保管中・出すと決めた作品の一覧
 *   npm run stock -- --json       # 機械向け
 *   npm run stock -- --channel x  # 1 チャネルだけ（youtube-longform・youtube-short・x・instagram）
 *
 * npm run stock — 全チャネル（YouTube 通常動画・ショート・X・Instagram）の保管中・出すと決めた・予約済みの本数と一覧。予約はしない
 * 罠: 保管に数えるのは完成品だけ（通常動画は画面確認と音声の照合が今の動画で合格、X は台帳に draft で載った投稿、Instagram は status: stock）。作りかけは出ない
 */
import { loadChannelStock, STOCK_CHANNELS, stockCounts } from '../lib/channel-stock.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { jstLabel } from '../lib/jst-date.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';

const args = parseCliArgs({ json: { type: 'boolean' }, channel: { type: 'string' } });
if (args.channel && !STOCK_CHANNELS.some((c) => c.id === args.channel)) {
  console.error(`--channel は ${STOCK_CHANNELS.map((c) => c.id).join('・')} のどれか`);
  process.exitCode = 2;
} else {
  const channels = loadChannelStock(REPO_ROOT).filter((c) => !args.channel || c.id === args.channel);
  if (args.json) console.log(JSON.stringify(channels, null, 2));
  else {
    const when = (at) => jstLabel(at) || '日時なし';
    for (const c of channels) {
      console.log(`${c.label}: ${stockCounts(c)}`);
      for (const s of c.stock) console.log(`  保管\t${s.id}\t${s.title}`);
      for (const s of c.decided) console.log(`  決定\t${s.id}\t${when(s.at)}\t${s.title}`);
      if (c.scheduled.length) console.log(`  予約済みの最後: ${when(c.scheduled.at(-1).at)}`);
      console.log(`  出すと決めたら: ${c.decide}`);
    }
    console.log(`全 ${channels.length} チャネルを集計（保管 ${channels.reduce((n, c) => n + c.stock.length, 0)} 本）`);
  }
}
