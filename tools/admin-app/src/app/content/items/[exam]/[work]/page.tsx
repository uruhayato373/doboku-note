import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { DataTable, DetailSheet, DetailText, KeyValueTable, ScreenTabs, StatusBadge, type DataTableColumn, type DataTableRow, type Tone, type UpTo5 } from '@/components/admin';
import { Section, Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import CopyButton from '@/components/CopyButton';
import {
  channelLabel, examLabel, fmtJstAt, itemPublicationGroups, loadItemWork, loadMediaDetails, workKindLabel, type ItemMedia, type ItemPublication, type MediaDetail,
} from '@/lib/content-items';

export const dynamic = 'force-dynamic';

/**
 * /content/items/<exam>/<work> — 作品 1 本と、その公開ごとの素材・文面・承認を 1 画面で見る（read-only）。
 * 素材は「画面が先、音声は後」の順（media-review.mjs の並び）。ボタンはコピーとリンクだけで、書き込みはしない。
 */

const ROLE_LABEL: Record<string, string> = {
  cover: '表紙', cta: '締め', 'preview-metrics': '無音プレビューの数値', 'scene-sheet': '全場面シート', preview: '無音プレビュー', video: '動画', subtitles: '字幕',
};
const roleLabel = (role: string) => ROLE_LABEL[role] ?? (/^scene-\d+$/.test(role) ? `場面 ${Number(role.split('-').pop())}` : /^contact-sheet(-\d+)?$/.test(role) ? `コンタクトシート${role.replace('contact-sheet', '') ? ` ${role.split('-').pop()}` : ''}` : role);

const flagTone = (f: string): Tone => (f === '要復元' ? 'bad' : f === '承認待ち' ? 'info' : 'warn');

const SUBTITLE_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'start', label: '開始' },
  { key: 'end', label: '終了' },
  { key: 'text', label: '本文', wrap: true },
];
const short = (d: string | null) => (d ? d.slice(0, 12) : '—');

function MissingNote({ examId, workId }: { examId: string; workId: string }) {
  const cmd = `npm run media -- pull --work ${examId}/${workId} --commit`;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <StatusBadge tone="bad">手元に無い</StatusBadge>
      <CopyButton text={cmd} label="取り寄せるコマンドをコピー" />
    </span>
  );
}

function MediaBlock({ m, detail, examId, workId }: { m: ItemMedia; detail: MediaDetail; examId: string; workId: string }) {
  const label = roleLabel(m.role);
  const size = m.width && m.height ? `${m.width}×${m.height}` : null;
  const meta = /^scene-\d+$/.test(m.role) ? '' : [size, m.durationSec != null ? `${m.durationSec} 秒` : null]
    .filter(Boolean).join(' · ');
  const isImage = m.type?.startsWith('image/') ?? false;

  let body: ReactNode;
  if (m.role === 'preview-metrics') {
    body = detail.metrics ? (
      <>
        {detail.metrics.notes.length ? (
          <ul className="mb-2 list-disc pl-5 text-sm">
            {detail.metrics.notes.map((n, i) => <li key={i}>{n}</li>)}
          </ul>
        ) : null}
        <KeyValueTable items={detail.metrics.rows.map((r) => ({ label: r.key, value: r.value }))} />
      </>
    ) : m.availability === 'missing' || detail.textMissing ? <MissingNote examId={examId} workId={workId} /> : <span className="text-sm text-muted-foreground">中身を読めない</span>;
  } else if (m.role === 'subtitles') {
    body = detail.subtitles ? (
      <>
        <p className="mb-1 text-sm text-muted-foreground">全 {detail.subtitles.total} 行（先頭 {detail.subtitles.lines.length} 行を表示）</p>
        <DataTable
          columns={SUBTITLE_COLUMNS}
          rows={detail.subtitles.lines.map((l, i): DataTableRow => ({
            id: String(i),
            values: { start: l.start, end: l.end, text: l.text },
            cells: {
              start: <span className="tabular-nums">{l.start}</span>,
              end: <span className="tabular-nums">{l.end}</span>,
            },
          }))}
          pageSize={100}
          filter="字幕を絞り込む"
        />
      </>
    ) : m.availability === 'missing' || detail.textMissing ? <MissingNote examId={examId} workId={workId} /> : <span className="text-sm text-muted-foreground">中身を読めない</span>;
  } else if (!m.src) {
    body = <MissingNote examId={examId} workId={workId} />;
  } else if (isImage) {
    body = (
      <a href={m.src} target="_blank" rel="noopener noreferrer">
        <img src={m.src} alt={label} width={360} loading="lazy" className="w-full max-w-3xl border dark:border-border" />
      </a>
    );
  } else if (m.role === 'preview') {
    body = <video src={m.src} controls preload="none" muted width={360} className="max-w-full" />;
  } else if (m.role === 'video') {
    body = <video src={m.src} controls preload="none" width={360} className="max-w-full" />;
  } else {
    body = <a href={m.src} target="_blank" rel="noopener noreferrer">開く</a>;
  }

  return (
    <div id={m.id} className="flex flex-col gap-1 scroll-mt-4">
      <h4 className="m-0 text-sm font-semibold">
        {label}
        {meta ? <span className="ml-2 font-normal text-muted-foreground">{meta}</span> : null}
        {m.src && isImage ? <a className="ml-2 text-xs font-normal" href={m.src} target="_blank" rel="noopener noreferrer">原寸</a> : null}
      </h4>
      {body}
    </div>
  );
}

function Publication({ p, detail, examId, workId }: { p: ItemPublication; detail: MediaDetail; examId: string; workId: string }) {
  const copy = p.copy;
  const prov = p.media.filter((m) => m.provenance);
  const booking = itemPublicationGroups([{ ...p, month: null }])[0]!;
  const { visual, final } = p.approval;
  const scenes = p.media.filter((m) => /^scene-\d+$/.test(m.role));
  return (
    <Stack gap="lg">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <StatusBadge tone={booking.tone}>{booking.label}</StatusBadge>
        {p.flags.map((x) => <StatusBadge key={x} tone={flagTone(x)}>{x}</StatusBadge>)}
        <span>{p.publishAtJst ?? '日時未設定'}</span>
        {p.platform?.url ? <a href={p.platform.url} target="_blank" rel="noopener noreferrer">公開先を開く</a> : null}
        <StatusBadge tone={visual.valid ? 'good' : 'warn'}>画面確認 {visual.valid ? '済' : 'まだ'}</StatusBadge>
        <StatusBadge tone={final.valid ? 'good' : 'warn'}>最終承認 {final.valid ? '済' : final.by ? '無効' : 'まだ'}</StatusBadge>
        <DetailSheet trigger="承認と操作の詳細" title="承認と操作の詳細">
          <DetailText title="アカウント" items={[p.account]} />
          <DetailText title="止めた理由" items={[p.stopReason]} />
          <DetailText title="公開先の ID" items={[p.platform?.id, p.platform?.privacy]} />
          <DetailText title="画面確認" items={[visual.status, visual.at ? fmtJstAt(visual.at) : null, visual.reason, `承認した中身 ${short(visual.digest)} / 今の中身 ${short(visual.current)}`]} />
          <DetailText title="最終承認" items={[final.by ? `${final.by} ${fmtJstAt(final.at)}` : null, final.reason, `承認した中身 ${short(final.contentSha256)} / 今の中身 ${short(final.current)}`]} />
          {p.commands.length ? (
            <section>
              <h3 className="mb-1 text-sm font-semibold">次の操作（コピーして実行する）</h3>
              {p.commands.map((c) => (
                <div key={c.cmd} className="mb-2 flex flex-wrap items-center gap-2">
                  <span>{c.label}</span>
                  <CopyButton text={c.cmd} label="コマンドをコピー" />
                </div>
              ))}
            </section>
          ) : null}
          <DetailText title="素材の来歴" items={prov.map((m) => `${roleLabel(m.role)}: ${[m.provenance?.kind, m.provenance?.by, m.provenance?.spec].filter(Boolean).join(' / ')}`)} />
        </DetailSheet>
      </div>

      <Section title="文面">
        {copy ? (
          <KeyValueTable
            items={[
              ...(copy.title ? [{ label: 'タイトル', value: copy.title }] : []),
              ...(copy.description ? [{ label: '説明', value: <pre className="m-0 whitespace-pre-wrap text-sm">{copy.description}</pre> }] : []),
              ...(copy.tags?.length ? [{ label: 'タグ', value: copy.tags.join(' / ') }] : []),
              ...(copy.caption ? [{ label: 'キャプション', value: <pre className="m-0 whitespace-pre-wrap text-sm">{copy.caption}</pre> }] : []),
              ...(copy.text ? [{ label: '本文', value: <pre className="m-0 whitespace-pre-wrap text-sm">{copy.text}</pre> }] : []),
            ]}
          />
        ) : <p className="m-0 text-sm text-muted-foreground">文面を読めない。</p>}
      </Section>

      <Section title="表紙・画像・動画">
        {p.media.length === 0 ? <p className="m-0 text-sm text-muted-foreground">素材がありません。</p> : null}
        <Media media={p.media} detail={detail} examId={examId} workId={workId} />
        {scenes.length ? <p className="m-0 text-xs text-muted-foreground">画像は再生順・押すと原寸</p> : null}
      </Section>
    </Stack>
  );
}

/** 素材の並び: 表紙 → 場面の画像（格子） → 残り */
function Media({ media, detail, examId, workId }: { media: ItemMedia[]; detail: MediaDetail; examId: string; workId: string }) {
  const block = (m: ItemMedia) => <MediaBlock key={m.id} m={m} detail={detail} examId={examId} workId={workId} />;
  const scenes = media.filter((m) => /^scene-\d+$/.test(m.role));
  return (
    <div className="flex flex-col gap-4">
      {media.filter((m) => m.role === 'cover').map(block)}
      {scenes.length ? <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{scenes.map(block)}</div> : null}
      {media.filter((m) => m.role !== 'cover' && !/^scene-\d+$/.test(m.role)).map(block)}
    </div>
  );
}

export default async function ItemDetailPage({ params, searchParams }: { params: Promise<{ exam: string; work: string }>; searchParams: Promise<{ p?: string }> }) {
  // Next の params はデコード済み（二重に decodeURIComponent すると不正な % で 500 になる）
  const { exam, work: workId } = await params;
  const { p: tab } = await searchParams;
  const w = loadItemWork(exam, workId);
  if (!w) notFound();
  const details = await loadMediaDetails(w);
  const qa = w.work.qa;
  const pubs = w.channels.flatMap((ch) => ch.publications);
  const candidate = w.candidateMedia.length > 0;
  const current = tab === 'candidate' && candidate ? null : pubs.find((p) => p.id === tab) ?? pubs[0] ?? null;
  const base = `/content/items/${encodeURIComponent(exam)}/${encodeURIComponent(workId)}`;
  const tabs = [
    ...pubs.map((p) => ({ label: `${channelLabel(p.channel, p.format)}${p.variant ? `・${p.variant}` : ''}`, href: `${base}?p=${encodeURIComponent(p.id)}`, active: p === current })),
    ...(candidate ? [{ label: '改訂版（未反映）', href: `${base}?p=candidate`, active: !current }] : []),
  ];

  return (
    <>
      <PageHead title={w.title} />
      <Stack>
        <ScreenTabs tabs={tabs} links={[{ label: '作品と公開の一覧', href: '/content/items' }]} />
        <p className="m-0 text-sm text-muted-foreground">
          {examLabel(exam)} · {workKindLabel(w.work.kind, w.work.format)}
          {qa ? ` · 品質の採点 平均 ${qa.avg ?? '—'}・差し戻し ${qa.blocks ?? '—'}（${fmtJstAt(qa.at)}）` : ''}
        </p>
        {current ? (
          <Publication key={current.id} p={current} detail={details[current.id] ?? {}} examId={exam} workId={w.work.id} />
        ) : (
          <Media media={w.candidateMedia} detail={details.candidate ?? {}} examId={exam} workId={w.work.id} />
        )}
      </Stack>
    </>
  );
}
