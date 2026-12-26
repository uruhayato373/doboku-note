/**
 * 答案の書き直し比較（/tools/answer-rewrite）の差分。句読点・改行で区切った「句」の単位で、初稿と改稿の違いを出す。
 * 本文はブラウザの中だけで扱い、保存も送信もしない。字数は keiken-charcount.mjs の countAnswerChars。
 */

/** 1 欄に入れられる上限（長文でも比較の表が重くならない範囲） */
export const MAX_DRAFT_LENGTH = 6000;

/** 句点・読点・改行などの直後で区切る。つなぎ直すと元の文字列になる。 */
export function splitClauses(text) {
  return String(text).replace(/\r\n?/g, '\n').match(/\n|[^、。！？!?\n]*[、。！？!?]+|[^、。！？!?\n]+/g) ?? [];
}

/** @returns {{ type: 'same' | 'removed' | 'added', text: string }[]} 削除は追加より先に並ぶ */
export function diffClauses(before, after) {
  const a = splitClauses(before);
  const b = splitClauses(after);
  const n = a.length;
  const m = b.length;
  // table[i][j] = a の i 以降と b の j 以降の共通する句の数
  const table = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const parts = [];
  const push = (type, text) => {
    const last = parts[parts.length - 1];
    if (last && last.type === type) last.text += text;
    else parts.push({ type, text });
  };
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { push('same', a[i]); i++; j++; }
    else if (i < n && (j >= m || table[i + 1][j] >= table[i][j + 1])) push('removed', a[i++]);
    else push('added', b[j++]);
  }
  return parts;
}

/** 変更箇所の数（続いた削除・追加はまとめて 1 箇所） */
export function countChanges(parts) {
  return parts.filter((part, i) => part.type !== 'same' && (i === 0 || parts[i - 1].type === 'same')).length;
}

/** 本人が点検する観点。点数や合否は出さない。 */
export const CHECK_ITEMS = [
  { id: 'task', group: '中身', label: '課題', question: '何が問題で、なぜ放置できないかが書いてある' },
  { id: 'reason', group: '中身', label: '理由', question: 'その対策を選んだ理由が書いてある' },
  { id: 'measure', group: '中身', label: '対策', question: '自分が何をしたか（するか）が行動として書いてある' },
  { id: 'result', group: '中身', label: '結果', question: '確かめた結果、または確かめる方法が書いてある' },
  { id: 'specificity', group: '書き方', label: '具体性', question: '場所・条件・数量など、自分の現場の言葉がある' },
  { id: 'evidence', group: '書き方', label: '根拠', question: '判断の根拠（基準・測定値・記録）を示している' },
  { id: 'causal', group: '書き方', label: '因果', question: '課題→対策→結果が「だから」でつながる' },
  { id: 'length', group: '書き方', label: '字数', question: '指定の字数・解答欄に収まっている' },
];

/** そのまま試せる架空の見本（実在の工事・実績ではない） */
export const SAMPLES = {
  essay: {
    before: '近年、コンクリート工事では暑さ対策が重要である。当社でも暑中コンクリートに気を付けている。打込みは早めに行い、養生をしっかり実施した。今後も品質の確保に努めたい。',
    after: '夏季の打込みでは、運搬中のスランプ低下とコールドジョイントが課題である。私が担当した架空の擁壁工事では、午後の打込みで荷卸し時の温度が上限に近づくと予想した。\nそこで打込みを早朝に変え、打重ね時間の間隔を打設計画書に明記して、配車間隔を工場と調整した。\n打込み後に表面を確認し、打重ね部に不具合がないことを記録した。今後は気温の予報を前日に確認し、打込み時刻を決める手順を社内で共有する。',
  },
  experience: {
    before: '品質管理が課題であった。盛土の締固めに注意して施工した。その結果、良い品質を確保できた。',
    after: '盛土材の含水比が降雨で高くなり、締固め度が規格値を下回るおそれがあった。\nそこで、使う前に含水比を測り、高い土はばっ気して乾かすことを検討し、実施した。まき出し厚は試験施工で決めた。\nその結果、現場密度試験の全測点が規格値を満たし、締固めの品質を確保できた。',
  },
};
