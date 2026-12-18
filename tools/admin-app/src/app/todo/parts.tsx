import Link from 'next/link';
import { splitNumbered, splitTodoBody } from '@/lib/todo-body';
import { renderMarkdown } from '@/lib/markdown';

// タスク画面の中で、バックログの一覧（backlog-view.tsx）と月間・週間（page.tsx）が共有する表示の部品。

export function vscodeLink(abs: string, line: number): string {
  return 'vscode://file/' + abs.replace(/\\/g, '/') + ':' + line;
}

/** 本文を「要約・起点・やること・完了条件」の見出し付きで出す。ラベルが無いカードは全文をそのまま出す。 */
export function BodySections({ body }: { body: string }) {
  if (!body) return null;
  const { summary, sections, rest } = splitTodoBody(body);
  return (
    <>
      {summary ? <p className="text-base font-medium leading-relaxed">{summary}</p> : null}
      {sections.map(({ label, text }) => {
        const steps = label === 'やること' ? splitNumbered(text) : null;
        return (
          <section key={label}>
            <h3 className="mb-1 text-sm font-semibold">{label}</h3>
            {steps ? (
              <ol className="list-decimal space-y-1 pl-5 leading-relaxed">
                {steps.map((t) => <li key={t}>{t}</li>)}
              </ol>
            ) : (
              <div className="md-prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />
            )}
          </section>
        );
      })}
      {rest ? (
        <section>
          {summary || sections.length ? <h3 className="mb-1 text-sm font-semibold">補足</h3> : <h3 className="mb-1 text-sm font-semibold">詳細</h3>}
          <div className="md-prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(rest) }} />
        </section>
      ) : null}
    </>
  );
}

/** .claude/plans/ の実装契約パスを /plans/[...path] ビューアの URL へ変換する（.md 拡張子は落とす）。 */
export function planHref(planPath: string): string {
  const rel = planPath.replace(/^\.claude\/plans\//, '').replace(/\.md$/, '');
  return '/plans/' + rel.split('/').map(encodeURIComponent).join('/');
}

/**
 * このタスクを参照している恒久文書（`docs/**` の `DN-####`）。
 *
 * docs → TODO の片方向だけだと「この戦略はどのタスクで動くのか」は追えても、
 * 「このタスクは何を根拠に立っているのか」が追えない。**往復できることが要件**。
 * この往復を固定する自動テストは今は無い（以前の e2e は撤去済み）。
 */
export function DocRefs({ refs }: { refs?: { slug: string; title: string }[] }) {
  if (!refs?.length) return null;
  return (
    <>
      {refs.map((ref) => (
        <Link className="todo-doc-ref" href={`/docs/${ref.slug}`} key={ref.slug} title={ref.title}>
          {ref.title}
        </Link>
      ))}
    </>
  );
}

