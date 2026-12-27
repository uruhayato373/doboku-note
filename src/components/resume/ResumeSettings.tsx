'use client';

import { useEffect, useState } from 'react';
import Button from '@/components/ui/Button/Button';
import { QUIZ_EXAM_LIST } from '@/lib/quiz/exams';
import { clearResume, resumeEnabled, setResumeEnabled } from '@/lib/resume/store';

const storage = () => window.localStorage;

/** プライバシーポリシーの「前回の続き」の設定。止めたあとに戻せる唯一の場所 */
export default function ResumeSettings() {
  const [on, setOn] = useState<boolean | null>(null);
  const [notice, setNotice] = useState('');
  useEffect(() => { setOn(resumeEnabled(storage)); }, []);
  const toggle = () => {
    const next = !on;
    if (!setResumeEnabled(storage, next)) { setNotice('この端末では設定を保存できませんでした。'); return; }
    setOn(next);
    setNotice(next ? 'これから読んだ記事の続きを、この端末に保存します。' : '保存を止め、残っていた続きの履歴を消しました。');
  };
  return (
    <div className="mt-3">
      <p className="text-sm">いまの設定: <strong>{on === null ? '確認中' : on ? 'この端末に保存する' : '保存しない'}</strong></p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="secondary" size="md" onClick={toggle} disabled={on === null}>{on === false ? '再開履歴を保存する' : '再開履歴を保存しない'}</Button>
        <Button variant="secondary" size="md" onClick={() => { clearResume(storage, QUIZ_EXAM_LIST.map((exam) => exam.id)); setNotice('続きの履歴を消しました。演習の正誤と復習の記録は残っています。'); }}>履歴を消す</Button>
      </div>
      <p role="status" className="mt-2 min-h-6 text-sm">{notice}</p>
    </div>
  );
}
