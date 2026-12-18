'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { operationRequest } from '../../../../scripts/lib/backlog-operations.mjs';

/**
 * カードの状態を変える区画（DN-1482）。できることは 3 段に分かれる:
 *   見る（常に）／作業依頼の文をコピーする（常に。コピーしただけでは何も変わらない）／
 *   手元の台帳へ保存する（この Mac から開き、保存を有効にして起動したときだけ）。
 * 保存は「変更案を確かめる → 差分を見る → 保存する」の 2 段で、可否の最終判断はサーバー（/api/backlog）が行う。
 */
export interface OperationOption { op: string; label: string; direct: boolean; possible: boolean; missing: string[] }
interface Change { file: string; removed: string[]; added: string[] }
interface Preview { changes: Change[]; files: string[]; version: string }

const WAITS = ['承認', 'ログイン', '外部作業', '観測'];
const TIERS = ['高', '中', '低', '判断待ち'];
const field = 'h-8 rounded-md border bg-background px-2 text-sm dark:border-input';

export default function BacklogOperation({
  card, options, version, commit, canSave, saveReason, token,
}: {
  card: { id: string; title: string; kind: string | null; verify: string | null };
  options: OperationOption[];
  version: string;
  commit: string | null;
  canSave: boolean;
  saveReason: string | null;
  token: string | null;
}) {
  const router = useRouter();
  const [op, setOp] = useState(options[0]?.op ?? 'observe');
  const [form, setForm] = useState({ reason: '', wait: '観測', resume: '', tier: '', due: '', when: '', basis: '' });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const selected = options.find((o) => o.op === op);
  const set = (patch: Partial<typeof form>) => { setForm({ ...form, ...patch }); setPreview(null); setMessage(null); };
  const choose = (next: string) => { setOp(next); setPreview(null); setMessage(null); };

  const want = [
    op === 'wait' ? form.wait + '待ち／再開条件 ' + form.resume : '',
    op === 'update' ? [form.tier && '優先度 ' + form.tier, form.due && '期日 ' + form.due, form.when && '時期 ' + form.when].filter(Boolean).join('・') : '',
    form.reason,
  ].filter(Boolean).join('／');
  const request = operationRequest({ card, op, version, commit, want, basis: form.basis }) as string;

  const body = () => ({
    op, id: card.id, version,
    ...(op !== 'claim' ? { reason: form.reason } : {}),
    ...(op === 'wait' ? { wait: form.wait, resume: form.resume } : {}),
    ...(op === 'update' ? { tier: form.tier || undefined, due: form.due || undefined, when: form.when || undefined } : {}),
  });
  async function send(confirm: boolean) {
    if (!token) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/backlog', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Backlog-Token': token },
        body: JSON.stringify(confirm ? { ...body(), confirm: true, requestId } : body()),
      });
      const data = await res.json().catch(() => ({ error: '応答を読めませんでした' }));
      if (!res.ok) {
        setPreview(null);
        setMessage({ tone: 'bad', text: data.error + (res.status === 409 ? '（下の「読み込み直す」を押してください）' : '') });
      } else if (confirm) {
        setPreview(null);
        setMessage({ tone: 'ok', text: '手元の台帳に保存しました（git の記録とリモートには未反映）。画面を読み込み直します。' });
        router.refresh();
      } else {
        setPreview(data as Preview);
        setRequestId(crypto.randomUUID());
      }
    } catch {
      setMessage({ tone: 'bad', text: '管理画面に届きませんでした。保存されたかどうかは、読み込み直して履歴で確かめてください。' });
    } finally {
      setBusy(false);
    }
  }

  const saveable = canSave && selected?.direct && selected.possible;
  return (
    <section className="space-y-3 rounded-md border p-3 dark:border-input">
      <h3 className="text-sm font-semibold">状態を変える</h3>
      <p className="text-xs text-muted-foreground">
        {canSave ? 'この画面から手元の台帳へ保存できます。' : '保存はできません（' + (saveReason ?? '閲覧のみ') + '）。作業依頼の文は作れます。'}
      </p>
      <label className="flex flex-col gap-1 text-xs">
        操作
        <select className={field} value={op} onChange={(e) => choose(e.target.value)}>
          {options.map((o) => (
            <option key={o.op} value={o.op}>
              {o.label}{o.direct ? '' : '（依頼文のみ）'}{o.possible ? '' : '・いまは不可'}
            </option>
          ))}
        </select>
      </label>
      {selected?.missing.length ? (
        <p className="text-xs text-muted-foreground">足りないもの: {selected.missing.join('／')}</p>
      ) : null}

      {op === 'wait' ? (
        <>
          <label className="flex flex-col gap-1 text-xs">
            待ちの理由
            <select className={field} value={form.wait} onChange={(e) => set({ wait: e.target.value })}>
              {WAITS.map((w) => <option key={w}>{w}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs">
            再開条件（「確認 YYYY-MM-DD」を入れる）
            <Input value={form.resume} maxLength={200} onChange={(e) => set({ resume: e.target.value })} placeholder="集計がそろったとき（確認 2026-12-30）" />
          </label>
        </>
      ) : null}
      {op === 'update' ? (
        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1 text-xs">
            優先度
            <select className={field} value={form.tier} onChange={(e) => set({ tier: e.target.value })}>
              <option value="">変えない</option>
              {TIERS.map((t) => <option key={t}>{t}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs">
            期日
            <Input value={form.due} maxLength={10} onChange={(e) => set({ due: e.target.value })} placeholder="YYYY-MM-DD / none" />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            時期
            <Input value={form.when} maxLength={16} onChange={(e) => set({ when: e.target.value })} placeholder="YYYY-MM" />
          </label>
        </div>
      ) : null}
      {op !== 'claim' ? (
        <label className="flex flex-col gap-1 text-xs">
          {op === 'observe' ? '観測した内容' : '理由'}
          <Input value={form.reason} maxLength={300} onChange={(e) => set({ reason: e.target.value })} />
        </label>
      ) : null}
      <label className="flex flex-col gap-1 text-xs">
        確認した根拠（依頼文に入れる）
        <Input value={form.basis} maxLength={300} onChange={(e) => setForm({ ...form, basis: e.target.value })} />
      </label>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button" variant="outline" size="sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(request);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            } catch {
              setMessage({ tone: 'bad', text: 'コピーできませんでした。下の文を選んで写してください。' });
            }
          }}
        >
          {copied ? 'コピーした（まだ何も実行されていない）' : '作業依頼の文をコピー'}
        </Button>
        {saveable && !preview ? (
          <Button type="button" size="sm" disabled={busy} onClick={() => send(false)}>変更案を確かめる</Button>
        ) : null}
      </div>
      <details>
        <summary className="cursor-pointer text-xs text-muted-foreground">依頼文を見る</summary>
        <pre className="mono todo-prompt-pre mt-2">{request}</pre>
      </details>

      {preview ? (
        <div className="space-y-2 rounded-md border p-2 text-xs dark:border-input">
          <p className="font-semibold">{card.id} に次の変更を保存します</p>
          {preview.changes.map((c) => (
            <div key={c.file}>
              <p className="text-muted-foreground">{c.file.replace(/^.*\/\.claude\//, '.claude/')}</p>
              {c.removed.map((l, i) => <pre key={'r' + i} className="whitespace-pre-wrap text-destructive">- {l}</pre>)}
              {c.added.map((l, i) => <pre key={'a' + i} className="whitespace-pre-wrap">+ {l}</pre>)}
            </div>
          ))}
          <p className="text-muted-foreground">
            保存先は手元の台帳ファイルと履歴だけです。git の記録（commit）・リモート・公開物・価格は変わりません。台帳の版 {version}。
          </p>
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={busy} onClick={() => send(true)}>保存する</Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setPreview(null)}>やめる</Button>
          </div>
        </div>
      ) : null}
      {message ? (
        <p className={message.tone === 'bad' ? 'text-xs text-destructive' : 'text-xs'} role="status">
          {message.text}{' '}
          {message.tone === 'bad' ? (
            <button type="button" className="underline" onClick={() => router.refresh()}>読み込み直す</button>
          ) : null}
        </p>
      ) : null}
    </section>
  );
}
