/**
 * quiz-pack.mjs — 過去問記事から一問一答の候補を抜き出し、quiz.json を storyboard・台本へ組み立てる純関数（DN-0600）。
 *
 * 流れ: 過去問の article.mdx → 候補（機械・編集の下書き）→ quiz.json（人が編集する正本）→ storyboard.json・script.md（生成物）。
 * Red Line: 過去問の問題文・選択肢は写さない（docs/marketing/06 §10）。問いと答えは解説の事実から作り直し、
 * 連続一致が MAX_VERBATIM_RUN を超える候補は落とす。
 */

/**
 * 問いの本文・選択肢と、空白と句読点を除いて連続で一致してよい最大の文字数。
 * 「労働安全衛生法令上」（9字）や「つり足場（ゴンドラのつり足場を除く）」（17字）のような法令の用語は一致を避けられないので
 * 20 字までは許し、それより長い一致は文の丸写しとみなす。
 */
export const MAX_VERBATIM_RUN = 20;

/** 二次の記述問題から作る動画（quiz.kind='written'）は、連続 20 字未満にする */
export const WRITTEN_MAX_VERBATIM_RUN = 19;

/** 考える間の秒数の許容範囲。3秒未満は読み終える前に答えが出て、15秒超は間延びする */
export const THINK_SEC_RANGE = { min: 3, max: 15, default: 5 };

/** 設計尺の見積もりに使う読み上げの速さ（VOICEVOX 話者13 の実測は 6〜7 字/秒） */
const CHARS_PER_SEC = 6.5;

export const siteUrlOf = (articlePath) => {
  const m = articlePath.match(/content\/site\/([^/]+)\/(primary)-([^/]+)\/article\.mdx$/);
  if (!m) throw new Error(`過去問記事の URL を作れない: ${articlePath}`);
  return `https://doboku-note.com/exam/${m[1]}/${m[2]}/${m[3]}`;
};

const plain = (text) => text.replace(/<ExamPoint>[\s\S]*?<\/ExamPoint>/g, '').replace(/\*\*|[✅❌$]/g, '').trim();
const norm = (text) => text.replace(/[\s　，、,。．.*$「」『』]/g, '');

/** 過去問記事の本文 → [{ no, stem, options: [{ n, text }], answer, explanations: [{ n, text }], points: [] }] */
export function parseQuestions(mdx) {
  return mdx.replace(/\r\n/g, '\n').split(/^## 問題 No\./m).slice(1).map((block) => {
    const no = Number(block.match(/^\d+/)?.[0]);
    const [head, tail = ''] = block.split(/<details>/);
    const lines = head.split('\n').slice(1);
    const numbered = (source) => source.map((line) => line.match(/^\s*(\d)\.\s+(.+)$/)).filter(Boolean)
      .map(([, n, text]) => ({ n: Number(n), text: plain(text) }));
    const stem = plain(lines.filter((line) => line.trim() && !/^\s*(\d\.|\||<|-)/.test(line)).join(''));
    const tableRows = lines.map((line) => line.match(/^\|\s*\((\d)\)\s*\|(.+)\|\s*$/)).filter(Boolean)
      .map(([, n, text]) => ({ n: Number(n), text: plain(text.replace(/\|/g, ' ')) }));
    const options = numbered(lines);
    return {
      no, stem, options: options.length ? options : tableRows,
      answer: Number(tail.match(/正答[：:]\s*(\d)/)?.[1]) || null,
      explanations: numbered(tail.split('\n')),
      points: [...tail.matchAll(/<ExamPoint>([\s\S]*?)<\/ExamPoint>/g)].map((m) => m[1].trim()),
    };
  });
}

/** 二次の過去問記事 → 問題ごとの問題文（解答・ポイントより前）。丸写しの照合先 */
export function statementTexts(mdx) {
  return mdx.replace(/\r\n/g, '\n').split(/^## 問題 /m).slice(1)
    .map((block) => plain(block.split('<details>')[0].replace(/^\d+/, '').replace(/<[^>]*>|&#x[0-9a-f]+;/gi, '')));
}

/** 2 つの文字列の、連続して一致する最長の文字数（空白・句読点を除いて比べる） */
export function longestCommonRun(a, b) {
  const x = [...norm(a)], y = [...norm(b)];
  let best = 0;
  let prev = new Array(y.length + 1).fill(0);
  for (let i = 1; i <= x.length; i++) {
    const row = new Array(y.length + 1).fill(0);
    for (let j = 1; j <= y.length; j++) {
      if (x[i - 1] === y[j - 1]) { row[j] = prev[j - 1] + 1; if (row[j] > best) best = row[j]; }
    }
    prev = row;
  }
  return best;
}

/** 丸写しの照合先＝問題文と選択肢（解説は自社の文なので含めない） */
export const originalTexts = (questions) => questions.flatMap((q) => [q.stem, ...q.options.map((o) => o.text)]);

export const verbatimRun = (text, originals) => originals.reduce((max, original) => Math.max(max, longestCommonRun(text, original)), 0);

const NUMBER_UNIT = /(\d+(?:[.,]\d+)?\s*(?:分の\s*\d+|分の|m2|m²|m3|kg|dB|か月|ヶ月|箇月|時間|分|秒|日|週|年|歳|人|m|km|％|%|パーセント|万円|円|割|回|度|t)(?:以上|以下|未満|超|以内|前)?)/;
const CITATION = /（(?:同法|[^（）]*(?:法|令|規則))[^（）]*第?\d+条[^（）]*）/;

/**
 * 解説 1 行を候補にする。数値がある行だけ: 最初の数値を「〇〇」に置き換えた文が問い、数値が答え。
 * 「…は誤り」の後ろ（正誤の説明）は根拠に残さない。数値が無い行は機械では問いにできないので null。
 */
export function candidateFromExplanation(explanation) {
  const citation = explanation.match(CITATION)?.[0]?.slice(1, -1) ?? '';
  const body = explanation.replace(new RegExp(CITATION.source, 'g'), '')
    .replace(/[，、]?\s*「[^」]*」は誤り.*$/, '')
    .replace(/(?:ので|であり|ため)[，、][^，、]*(?:誤り|正しい).*$/, '')
    .replace(/(?:の規定どおりで)?(?:正しい|誤り|適当|適当でない)。?$/, '').trim();
  const answer = body.match(NUMBER_UNIT)?.[1];
  if (!answer) return null;
  const sentence = body.split('。').find((s) => s.includes(answer));
  return {
    question: `${sentence.replace(answer, '〇〇')}。〇〇に入るのは？`,
    answer,
    basis: citation || `${sentence}。`,
  };
}

/**
 * 記事の問題群から候補を作る。
 * @returns {{ candidates: Array, rejected: number }} rejected は丸写し（連続一致が上限超）で落とした数
 */
export function extractCandidates(questions, { articlePath, filter = () => true }) {
  const originals = originalTexts(questions);
  const candidates = [];
  let rejected = 0;
  for (const q of questions.filter(filter)) {
    for (const exp of q.explanations) {
      const found = candidateFromExplanation(exp.text);
      if (!found) continue;
      if ([found.question, found.basis].some((t) => verbatimRun(t, originals) > MAX_VERBATIM_RUN)) { rejected += 1; continue; }
      candidates.push({
        ...found,
        point: q.points[0] ?? null,
        source: { article: articlePath, url: siteUrlOf(articlePath), no: q.no, option: exp.n },
      });
    }
  }
  return { candidates, rejected };
}

/** quiz.json の誤り（人が編集した後にも走らせる）。originals は全記事の問題文と選択肢 */
export function quizProblems(quiz, originals, maxRun = MAX_VERBATIM_RUN) {
  const problems = [];
  if (!quiz.items?.length) return ['items が空'];
  const { min, max } = THINK_SEC_RANGE;
  if (!(Number.isInteger(quiz.thinkSec) && quiz.thinkSec >= min && quiz.thinkSec <= max)) problems.push(`thinkSec は ${min}〜${max} の整数`);
  const ids = new Set();
  for (const item of quiz.items) {
    for (const key of ['id', 'chapter', 'question', 'answer', 'basis']) if (!item[key]) problems.push(`${item.id}: ${key} が無い`);
    // 記述問題の模試は、過去問の問番号（no）の代わりにガイドの見出し（section）でもよい
    const place = item.source?.no || (quiz.kind === 'written' && item.source?.section);
    if (!item.source?.article || !place || !item.source?.url) problems.push(`${item.id}: source（article・no・url）が無い`);
    if (item.thinkSec !== undefined && !(Number.isInteger(item.thinkSec) && item.thinkSec >= min && item.thinkSec <= max)) problems.push(`${item.id}: thinkSec は ${min}〜${max} の整数`);
    if (ids.has(item.id)) problems.push(`${item.id}: id が重複`);
    ids.add(item.id);
    for (const key of ['question', 'answer', 'basis']) {
      const run = verbatimRun(item[key] ?? '', originals);
      if (run > maxRun) problems.push(`${item.id}: ${key} が過去問の文と ${run} 字連続で一致（上限 ${maxRun}）`);
    }
  }
  return problems;
}

const speechSecOf = (text) => Math.ceil([...text].length / CHARS_PER_SEC) + 1;
const sentence = (text) => (/[。？！]$/.test(text) ? text : `${text}。`);
const withReading = (narration, speech) => (speech && speech !== narration ? { narration, speech } : { narration });

/** quiz.json → storyboard。item.say の question・answer・basis は読み仮名を直すときだけ書く（画面と字幕は元の表記） */
export function quizStoryboard(quiz) {
  const scenes = [];
  let at = 0;
  const push = (scene, sec) => { scenes.push({ ...scene, start: at, end: at + sec }); at += sec; };
  const sourceRef = quiz.items[0].source.article;
  push({ sceneId: 'cover', chapter: 'はじめに', ...withReading(quiz.intro.narration, quiz.intro.speech), caption: quiz.intro.heading,
    visual: { kind: 'cover', heading: quiz.intro.heading, items: [quiz.intro.sub] }, sourceRef }, speechSecOf(quiz.intro.narration));
  let chapter = null;
  quiz.items.forEach((item, i) => {
    const common = { number: i + 1, total: quiz.items.length, field: quiz.field, chapter: item.chapter, ...(quiz.header && { title: quiz.header }) };
    const thinkSec = item.thinkSec ?? quiz.thinkSec;
    const n = String(i + 1).padStart(2, '0');
    const askOf = (v) => `第${i + 1}問。${sentence(v.question)}`;
    const replyOf = (v) => `${item.replyLead ?? '答えは、'}${sentence(v.answer.replaceAll('\n', '。'))}${sentence(v.basis)}`;
    const ask = askOf(item), reply = replyOf(item);
    const said = { ...item, ...item.say };
    push({
      sceneId: `q${n}-ask`, ...(item.chapter !== chapter ? { chapter: item.chapter } : {}),
      ...withReading(ask, askOf(said)),
      caption: `第${i + 1}問　${item.chapter}`, thinkSec,
      visual: { kind: 'quiz', phase: 'question', ...common, heading: item.question }, sourceRef: item.source.article,
    }, speechSecOf(ask) + thinkSec);
    chapter = item.chapter;
    push({
      sceneId: `q${n}-answer`, ...withReading(reply, replyOf(said)),
      caption: `第${i + 1}問の答え`,
      visual: { kind: 'quiz', phase: 'answer', ...common, heading: item.question, answer: item.answer, basis: item.basis, ...(item.answerLabel && { answerLabel: item.answerLabel }) },
      sourceRef: item.source.article,
    }, speechSecOf(reply));
  });
  push({ sceneId: 'cta', chapter: 'まとめ', ...withReading(quiz.outro.narration, quiz.outro.speech), caption: quiz.outro.heading,
    visual: { kind: 'points', heading: quiz.outro.heading, items: quiz.outro.items }, sourceRef }, speechSecOf(quiz.outro.narration));
  return { format: 'longform-16x9', scenes };
}

export const timeLabel = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/** chapter を持つ場面の開始時刻。durations（音声の実尺）が無ければ設計尺 */
export function chaptersOf(scenes, durations) {
  const chapters = [];
  let at = 0;
  scenes.forEach((scene, i) => {
    if (scene.chapter) chapters.push({ startSec: at, at: timeLabel(at), title: scene.chapter });
    at += durations?.[i] ?? (scene.end - scene.start);
  });
  return chapters;
}

/** quiz.json と storyboard → 台本（生成物） */
export function quizScript(quiz, storyboard, manifest) {
  const sections = storyboard.scenes.map((s) =>
    `## ${timeLabel(s.start)}–${timeLabel(s.end)} ${s.caption}\n\n${s.narration}${s.thinkSec ? `\n\n（考える間 ${s.thinkSec}秒）` : ''}\n`);
  const sources = [...new Set(quiz.items.map((i) => i.source.article))].sort().map((article) => {
    const used = quiz.items.filter((i) => i.source.article === article);
    if (quiz.kind === 'written') return `- \`${article}\`：公開済みの記事（${used.map((i) => (i.source.no ? `問題${i.source.no}` : i.source.section)).join('・')}）`;
    const nos = used.map((i) => `No.${i.source.no}`).join('・');
    return `- \`${article}\`：公開済みの過去問解説（${nos}）`;
  });
  return `# ${manifest.title}

対象：${manifest.audience}。設計尺 ${timeLabel(storyboard.scenes.at(-1).end)}、${storyboard.scenes.length}場面。

このファイルは \`quiz.json\` から \`npm run build-quiz-pack\` が作る生成物。直すときは \`quiz.json\` を編集して作り直す。${quiz.kind === 'written' ? '問いは動画用に作り直したもので、過去問の問題文と有料教材の問題・答案は写さない' : '過去問の問題文と選択肢は写さず、解説の事実から問いを作り直している'}。数値と条文は記事の作成時点のもので、受ける年度の法令で確かめる。

${sections.join('\n')}
## 主CTA

\`${manifest.primaryCta.kind}\`：\`${manifest.primaryCta.targetId}\`。概要欄で案内するだけにし、価格・合格・実績は言わない。

## 出典

${sources.join('\n')}
`;
}

/** PCM の WAV の末尾に無音を足す（考える間）。VOICEVOX の 16bit PCM を想定 */
export function padWavSilence(wav, seconds) {
  if (wav.toString('ascii', 0, 4) !== 'RIFF') throw new Error('WAV でない');
  let offset = 12, byteRate = 0, blockAlign = 0;
  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    if (id === 'fmt ') { byteRate = wav.readUInt32LE(offset + 16); blockAlign = wav.readUInt16LE(offset + 20); }
    if (id === 'data') {
      if (!byteRate) throw new Error('WAV の fmt が無い');
      const silence = Buffer.alloc(Math.round(byteRate * seconds / blockAlign) * blockAlign);
      const out = Buffer.concat([wav.subarray(0, offset + 8 + size), silence]);
      out.writeUInt32LE(size + silence.length, offset + 4);
      out.writeUInt32LE(out.length - 8, 4);
      return out;
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error('WAV の data が無い');
}
