import Link from 'next/link';
import Arrow from '@/components/ui/Arrow/Arrow';
import { quizExam } from '@/lib/quiz/exams';
import { QUIZ_TOPICS, type QuizTopicId } from '@/lib/quiz/topics';

/** 記事の節に置く、同じ論点の 3 問への入口。問題は src/lib/quiz/topics.ts が決める */
export default function TopicQuiz({ id }: { id: QuizTopicId }) {
  const topic = QUIZ_TOPICS[id];
  if (!topic) throw new Error(`TopicQuiz: 論点 ${String(id)} が無い`);
  return (
    <aside aria-label={`${topic.label}の過去問`} className="not-prose my-6 rounded-card-content border border-(--rule-soft) bg-(--paper) p-4 text-sm leading-7 text-(--ink-body) dark:border-(--rule-soft) print:hidden">
      <p className="font-bold text-(--ink)">この節の論点を過去問{topic.ids.length}問で確かめる</p>
      <p>{topic.label}。1問ずつ正解と理由が出ます。途中でやめても続きから解けます。</p>
      <Link href={`${quizExam(topic.exam).href}?topic=${id}`} className="focus-ring inline-flex min-h-11 items-center gap-1 font-bold text-(--accent) underline"
        data-cta="nav" data-cta-label={`topic-quiz-${id}`} data-cta-placement="article-topic-quiz">
        {topic.ids.length}問を解く<Arrow />
      </Link>
    </aside>
  );
}
