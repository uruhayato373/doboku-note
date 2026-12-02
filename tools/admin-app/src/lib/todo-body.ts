/**
 * backlog カードの本文を、人が読む形（要約・起点・やること・完了条件）へ分ける。
 * 本文は自由記述なので、行頭が「要約:」「起点:」「やること:」「完了条件:」の行だけをラベルとして扱い、
 * それ以外は rest にそのまま残す（ラベルが無いカードは今までどおり全文を rest に出す）。
 */
export const BODY_LABELS = ['要約', '起点', 'やること', '完了条件'] as const;
export type BodyLabel = (typeof BODY_LABELS)[number];

export type SplitBody = {
  summary: string | null;
  sections: { label: Exclude<BodyLabel, '要約'>; text: string }[];
  rest: string;
};

// 「起点:」「**起点**:」「**起点:**」「- 起点:」のどれも拾う（カードごとに書き方が揺れているため）
const LABEL_LINE = new RegExp(`^(?:[-*]\\s+)?(?:\\*\\*)?(${BODY_LABELS.join('|')})(?:\\*\\*)?[:：](?:\\*\\*)?\\s*(.*)$`);

export function splitTodoBody(body: string): SplitBody {
  const found = new Map<BodyLabel, string[]>();
  const rest: string[] = [];
  let current: BodyLabel | null = null;
  for (const line of body.split('\n')) {
    const m = line.match(LABEL_LINE);
    if (m && !found.has(m[1] as BodyLabel)) {
      current = m[1] as BodyLabel;
      found.set(current, [m[2]!]);
    } else if (current && line.trim()) {
      found.get(current)!.push(line);
    } else if (!current) {
      rest.push(line);
    } else {
      current = null;
    }
  }
  const text = (l: BodyLabel) => found.get(l)?.join('\n').trim() ?? '';
  return {
    summary: text('要約') || null,
    sections: (['起点', 'やること', '完了条件'] as const)
      .filter((l) => text(l))
      .map((label) => ({ label, text: text(label) })),
    rest: rest.join('\n').trim(),
  };
}

/** 「(1) … (2) …」「①…②…」の連番を箇条書きへ分ける。(1) から始まる連番が 2 つ以上なければ null（文章のまま出す）。 */
export function splitNumbered(text: string): string[] | null {
  const marker = /(?:\(|（)(\d{1,2})(?:\)|）)|([①-⑩])/g;
  const marks = [...text.matchAll(marker)].map((m) => ({
    n: m[1] ? Number(m[1]) : (m[2]!.codePointAt(0)! - 0x2460 + 1),
    start: m.index!,
    end: m.index! + m[0].length,
  }));
  // 先頭から 1, 2, 3… と並ぶものだけを連番とみなす（本文中の (2026) や (A) を拾わない）
  const seq: typeof marks = [];
  for (const m of marks) if (m.n === seq.length + 1) seq.push(m);
  if (seq.length < 2 || text.slice(0, seq[0]!.start).trim()) return null;
  return seq.map((m, i) => text.slice(m.end, seq[i + 1]?.start ?? text.length).trim()).filter(Boolean);
}
