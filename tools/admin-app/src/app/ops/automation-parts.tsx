import { DetailList, DetailSheet, StatusBadge } from '@/components/admin';
import type { ListRow } from '@/components/list-page';
import type { Automation, AutomationIssue } from '@/lib/automations';
import { ATTENTION } from '@/lib/list-view';

/** Mac の自動実行（/ops/mac）と CI（/ops/ci）の共通部品（DN-0851）。人が見る画面なので、判断に要る値だけを出す */

/** 台帳の行の「いつ」。JST の書き方があればそれ、無ければ cron、それも無ければ起動条件 */
export const whenOf = (a: Automation) => a.scheduleJst ?? (a.schedule.length ? a.schedule.join(' / ') : a.triggers.join('・'));

/**
 * 開いている自動化の Issue を一覧の行にする（要対応に出す）。台帳のどの自動化にも当たらないもの（自動では閉じない）には
 * 「手で閉じる」を付ける。cols は一覧の列の key（名前・分類・状態・日時）
 */
export function issueRows(issues: AutomationIssue[], cols: { name: string; group: string; state: string; last: string }): ListRow[] {
  return issues.map((i) => {
    const title = i.title.replace(/^\[auto\] /, '');
    const state = i.runner === null ? '手で閉じる' : '未解決';
    return {
      id: `issue:${i.number}`,
      views: [ATTENTION, 'issue'],
      values: { [cols.name]: title, [cols.group]: 'Issue', [cols.state]: state, [cols.last]: null },
      cells: {
        [cols.name]: (
          <DetailSheet trigger={title} title={title}>
            <DetailList items={[{ label: '番号', value: <a href={i.url} target="_blank" rel="noreferrer">#{i.number} を開く</a> }]} />
          </DetailSheet>
        ),
        [cols.state]: <StatusBadge tone="warn">{state}</StatusBadge>,
      },
    };
  });
}
