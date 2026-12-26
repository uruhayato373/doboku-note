'use client';

import { useEffect, useState } from 'react';
import {
  announcementMessage, announcementPhase, nextPhaseChangeMs,
  type AnnouncementInput, type AnnouncementPhase,
} from '@/lib/exam-announcement';

export default function ExamDateStatusView({ input, source, upcoming, past }: {
  input: AnnouncementInput; source: string; upcoming?: string | undefined; past?: string | undefined;
}) {
  // 静的配信なので、状態は閲覧時の時刻で決める。開きっぱなしの画面も日付が変わったら切り替える。
  const [phase, setPhase] = useState<AnnouncementPhase | null>(null);
  const { date, status } = input;
  useEffect(() => {
    let timer: number;
    const update = () => {
      window.clearTimeout(timer);
      const now = Date.now();
      setPhase(announcementPhase({ date, status }, now));
      const next = nextPhaseChangeMs({ date, status }, now);
      if (next !== null) timer = window.setTimeout(update, Math.min(next - now, 86_400_000));
    };
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [date, status]);

  const { officialFirst, text } = announcementMessage(input, phase);
  const extra = phase === 'before' || phase === 'day' ? upcoming : phase === 'after' ? past : undefined;
  const link = (label: string) => (
    <a className="focus-ring font-bold text-(--accent) underline" href={source} target="_blank" rel="noopener noreferrer">{label}</a>
  );
  return (
    <p className="my-4 border-l-2 border-(--accent) pl-3 text-sm leading-7 break-words text-(--ink-body)">
      {officialFirst && <><strong>{link('公式ページで確認')}してください。</strong>{' '}</>}
      {text}
      {!officialFirst && <>{' '}{link('公式ページ')}で確認してください。</>}
      {extra && <>{' '}{extra}</>}
    </p>
  );
}
