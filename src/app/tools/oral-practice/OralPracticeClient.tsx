'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LIMITS, TRACKS, elapsedMs, formatDuration, isOver, newTimer, startTimer, stopTimer } from '@/lib/oral-practice.mjs';
import Button, { ButtonLink } from '@/components/ui/Button/Button';
import { TOOL_LABEL, ToolLayout, ToolNotice, ToolPanel, ToolResultValue, ToolSources, toolChoiceClass } from '@/components/tools/ToolParts';

type Phase = 'setup' | 'answer' | 'followup' | 'review' | 'done';

export default function OralPracticeClient({ related }: { related?: ReactNode }) {
  const [trackId, setTrackId] = useState(TRACKS[0]!.id);
  const [limit, setLimit] = useState(120);
  const [phase, setPhase] = useState<Phase>('setup');
  const [index, setIndex] = useState(0);
  const [timer, setTimer] = useState(newTimer);
  const [now, setNow] = useState(0);
  const [answerMs, setAnswerMs] = useState(0);
  const [followupMs, setFollowupMs] = useState(0);
  const [hiddenStop, setHiddenStop] = useState(false);
  const [checked, setChecked] = useState<boolean[]>([]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const track = TRACKS.find((t) => t.id === trackId) ?? TRACKS[0]!;
  const question = track.questions[index]!;
  const running = timer.startedAt !== null;
  const answering = phase === 'answer' || phase === 'followup';
  const ms = elapsedMs(timer, now);
  const over = answering && isOver(ms, limit);

  useEffect(() => {
    if (moved.current) headingRef.current?.focus();
  }, [phase, index]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [running]);

  // 画面を離れた（別のタブ・別のアプリ・画面ロック）間は数えない。戻ったら本人が再開する
  useEffect(() => {
    if (!running) return;
    const onHide = () => {
      if (document.visibilityState !== 'hidden') return;
      const t = Date.now();
      setNow(t);
      setTimer((current) => stopTimer(current, t));
      setHiddenStop(true);
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [running]);

  const go = (next: Phase) => {
    moved.current = true;
    setPhase(next);
  };
  const begin = (next: 'answer' | 'followup') => {
    const t = Date.now();
    setNow(t);
    setTimer(startTimer(newTimer(), t));
    setHiddenStop(false);
    go(next);
  };
  const toggle = () => {
    const t = Date.now();
    setNow(t);
    setHiddenStop(false);
    setTimer(running ? stopTimer(timer, t) : startTimer(timer, t));
  };
  const finish = () => {
    const taken = elapsedMs(timer, Date.now());
    setTimer(newTimer());
    if (phase === 'answer') {
      setAnswerMs(taken);
      begin('followup');
    } else {
      setFollowupMs(taken);
      setChecked([]);
      go('review');
    }
  };
  const backToSetup = () => {
    setTimer(newTimer());
    setIndex(0);
    go('setup');
  };
  const last = index + 1 >= track.questions.length;

  return (
    <ToolLayout>
      <ToolPanel>
        {phase === 'setup' && (
          <div>
            <h2 ref={headingRef} tabIndex={-1} className="focus-ring font-bold text-(--ink)">練習の設定</h2>
            <div className={`${TOOL_LABEL} mt-4 mb-2`}>部門</div>
            <div role="group" aria-label="部門" className="flex flex-wrap gap-2">
              {TRACKS.map((t) => (
                <button key={t.id} type="button" aria-pressed={t.id === track.id} className={toolChoiceClass(t.id === track.id)} onClick={() => setTrackId(t.id)}>{t.label}</button>
              ))}
            </div>
            <div className={`${TOOL_LABEL} mt-4 mb-2`}>1回の回答の上限（練習用）</div>
            <div role="group" aria-label="1回の回答の上限" className="flex flex-wrap gap-2">
              {LIMITS.map((l) => (
                <button key={l.value} type="button" aria-pressed={limit === l.value} className={toolChoiceClass(limit === l.value)} onClick={() => setLimit(l.value)}>{l.label}</button>
              ))}
            </div>
            <p className="mt-3 text-sm leading-6 text-(--ink-body)">上限は本番の制限ではありません。全{track.questions.length}問です。画面を離れた間は時間を止めます。</p>
            <Button className="mt-4" size="md" onClick={() => begin('answer')}>最初の質問を始める</Button>
          </div>
        )}

        {answering && (
          <div>
            <p className="text-sm text-(--ink-muted)">{track.label}・{index + 1} / {track.questions.length}問・{question.area}</p>
            <h2 ref={headingRef} tabIndex={-1} className="focus-ring mt-2 font-bold leading-8 text-(--ink)">
              <span className="block text-sm text-(--accent)">{phase === 'answer' ? '質問' : '掘り下げの質問'}</span>
              {phase === 'answer' ? question.question : question.followup}
            </h2>
            <div role="timer" aria-live="off" className="mt-4">
              <ToolResultValue label={running ? '経過時間' : '経過時間（停止中）'} size="xl">
                {formatDuration(ms)}{limit > 0 && <span className="text-px-18 text-(--ink-muted)"> / {formatDuration(limit * 1000)}</span>}
              </ToolResultValue>
            </div>
            <div role="status">
              {over && <ToolNotice className="mt-3">上限の時間になりました。結論をまとめて終えましょう。</ToolNotice>}
              {hiddenStop && !running && <ToolNotice className="mt-3">画面を離れたので時間を止めました。離れていた時間は数えていません。</ToolNotice>}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={finish}>{phase === 'answer' ? '回答を終えて掘り下げへ' : '回答を終えて振り返る'}</Button>
              <Button variant="secondary" onClick={toggle}>{running ? '一時停止' : '再開'}</Button>
              <Button variant="secondary" onClick={() => begin('answer')}>この質問をやり直す</Button>
              <Button variant="text" onClick={backToSetup}>中止して設定へ</Button>
            </div>
          </div>
        )}

        {phase === 'review' && (
          <div>
            <h2 ref={headingRef} tabIndex={-1} className="focus-ring font-bold text-(--ink)">振り返り（{index + 1} / {track.questions.length}問）</h2>
            <p className="mt-2 leading-7 text-(--ink-body)">{question.question}</p>
            <p className="mt-2 text-sm text-(--ink-body) tabular-nums">回答 {formatDuration(answerMs)}・掘り下げ {formatDuration(followupMs)}</p>
            <fieldset className="mt-3">
              <legend className="font-bold text-(--ink)">できたことに印を付けてください</legend>
              {question.points.map((point, i) => (
                <label key={point} className="flex min-h-11 cursor-pointer items-center gap-3 text-(--ink-body)">
                  <input type="checkbox" checked={checked[i] ?? false} onChange={(e) => { const next = [...checked]; next[i] = e.target.checked; setChecked(next); }} className="focus-ring h-5 w-5 shrink-0" />
                  {point}
                </label>
              ))}
            </fieldset>
            <p className="mt-2 text-sm text-(--ink-muted)">印の数は採点ではありません。付かなかった点を次の回答で試します。</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={() => { if (last) go('done'); else { setIndex(index + 1); begin('answer'); } }}>{last ? '練習を終える' : '次の質問へ'}</Button>
              <Button variant="secondary" onClick={() => begin('answer')}>この質問をやり直す</Button>
              <Button variant="text" onClick={backToSetup}>中止して設定へ</Button>
            </div>
          </div>
        )}

        {phase === 'done' && (
          <div>
            <h2 ref={headingRef} tabIndex={-1} className="focus-ring font-bold text-(--ink)">{track.label}の{track.questions.length}問が終わりました</h2>
            <p className="mt-2 leading-7 text-(--ink-body)">答えに詰まった質問は、自分の業務の事実を一つ決めて話し直してみてください。準備の順は無料の記事で確認できます。</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <ButtonLink href={track.article.href}>{track.article.title}を読む</ButtonLink>
              <Button variant="secondary" onClick={backToSetup}>最初からやり直す</Button>
            </div>
          </div>
        )}
      </ToolPanel>

      <ToolSources title="質問と観点について">
        <li>質問・掘り下げ・振り返りの観点は、このサイトで作った練習用です。実際の出題ではありません。</li>
        <li>区分の名前は、日本技術士会の受験申込み案内が示す口頭試験の試問事項に合わせています。採点や合否の判定はしません。</li>
      </ToolSources>
      {related}
    </ToolLayout>
  );
}
