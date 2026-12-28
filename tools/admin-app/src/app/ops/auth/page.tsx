import { DetailList, DetailSheet, StatusBadge } from '@/components/admin';
import { ListPage, type ListColumns, type ListRow } from '@/components/list-page';
import { authCredentialsView, type CollectAuthStage, type CredentialRow } from '@/lib/auth-credentials';
import { jstDateTime } from '@/lib/format';
import { ATTENTION } from '@/lib/list-view';

export const dynamic = 'force-dynamic';

/**
 * /ops/auth — ログインが必要な全サービスについて、人が見るべきことだけを出す:
 * ログイン ID・この PC の登録・自動ログインの有無・要対応・土曜の Mac 収集の直近のログイン確認（auth 段）。
 * CI（GitHub Actions）はログインしない。正本は .claude/config/playwright-auth-profiles.json の credential、ID とパスワードは各 PC の資格情報ストア（パスワードは読まない）。
 */
const MACHINE_LABEL = { windows: 'Windows', mac: 'Mac', other: 'この PC' } as const;

/** 人が手を打つべきこと（無ければ null）。 */
function action(r: CredentialRow): { text: string; detail?: string } | null {
  const registered = r.storePresent === true || r.sharedPresent === true;
  if (r.storePresent === false && !registered) return { text: '未登録' };
  if (r.failMarks.length > 0) return { text: 'ログインし直す', detail: `npm run auth:login -- --service ${r.id} の後、失敗印を消す:\n${r.failMarks.join('\n')}` };
  return null;
}

const COLUMNS: ListColumns = [
  { key: 'service', label: 'サービス' },
  { key: 'user', label: 'ログイン ID', wrap: true },
  { key: 'registered', label: 'この PC' },
  { key: 'autoLogin', label: '自動ログイン' },
  { key: 'action', label: '要対応' },
];

const COLLECT_LABEL = { ok: '成功', warn: '注意', skipped: '省略', failed: '失敗' } as const;

/** 土曜の収集の auth 段の結果を 1 行で（日時は JST 表示）。 */
function collectLine(c: CollectAuthStage): string {
  const label = c.status ? COLLECT_LABEL[c.status] : '記録なし';
  if (!c.finishedAt) return `土曜の収集のログイン確認: ${label}（${c.reason}）`;
  return `土曜の収集のログイン確認: ${label}（${jstDateTime(c.finishedAt, { short: true })}${c.reason ? `・${c.reason}` : ''}）`;
}

export default async function AuthCredentialsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams;
  const v = authCredentialsView();
  const registerCmd = v.machine === 'mac' ? v.register.mac : v.register.windows;
  const rows = v.rows.map((r): ListRow => {
    const a = action(r);
    const user = r.storeUser ?? (r.sharedPresent ? r.sharedUser : null);
    const registered = r.storePresent === true || r.sharedPresent === true;
    const unknown = r.storePresent === null && r.sharedPresent === null;
    return {
      id: r.id,
      views: a ? [ATTENTION] : [],
      values: { service: r.label, user, registered: unknown ? '?' : registered ? '済' : '未', autoLogin: r.autoLogin ? 'する' : 'しない', action: a ? a.text : null },
      cells: {
        service: (
          <DetailSheet trigger={r.label} title={r.label}>
            <DetailList
              items={[
                { label: '自動ログインの方針', value: r.policyNote },
                { label: '直し方', value: a?.detail ? <span className="whitespace-pre-wrap break-all">{a.detail}</span> : null },
                { label: '登録のコマンド', value: a?.text === '未登録' && registerCmd ? <code className="break-all text-xs">{registerCmd.replace('<storeItem>', r.storeItem)}</code> : null },
              ]}
            />
          </DetailSheet>
        ),
        registered: unknown ? '?' : registered ? <StatusBadge tone="good">済</StatusBadge> : <StatusBadge tone="warn">未</StatusBadge>,
        action: a ? <StatusBadge tone="bad">{a.text}</StatusBadge> : '—',
      },
    };
  });
  const collectBad = v.collectAuth.status === 'failed' || v.collectAuth.status === 'warn' || !v.collectAuth.status;
  return (
    <ListPage
      title="ログインと資格情報"
      sub={`${MACHINE_LABEL[v.machine]}・登録 ${v.rows.length - v.rows.filter((r) => action(r)?.text === '未登録').length}/${v.rows.length}`}
      href={(x) => `/ops/auth?view=${x}`}
      view={view}
      model={{
        columns: COLUMNS,
        rows,
        views: [],
        attention: { checked: collectLine(v.collectAuth), problems: collectBad ? [collectLine(v.collectAuth)] : [] },
        search: 'サービス名で絞り込む',
      }}
    />
  );
}
