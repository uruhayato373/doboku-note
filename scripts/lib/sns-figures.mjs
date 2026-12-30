/**
 * sns-figures.mjs — SNS の図解（Instagram のカルーセル・X のカード）の原稿の検査・生成指示・工程の判定。
 * 入口は scripts/sns/sns-figures.mjs。人物・配色・安全域・禁止事項は config.image-generation から受け取る。
 */
export const MAX_ATTEMPTS = 3;
const MAX_TEXT = 22;
const BANNED = /合格保証|必ず合格|絶対合格|的中|¥|円(?:で|引)|https?:/u;

/** 描く文字を Codex へ渡す前に検査する。違反の文の配列を返す */
export function figureErrors(spec, formats) {
  const errors = [];
  if (!spec.exam) errors.push('exam が無い');
  if (!['feed', 'xcard'].includes(spec.format) || !formats[spec.format]) errors.push(`format が違う: ${spec.format}`);
  if (!spec.sources?.length) errors.push('sources（根拠の記事）が無い');
  if (!spec.images?.length) errors.push('images が 0 枚');
  const ids = new Set();
  for (const image of spec.images ?? []) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(image.id ?? '') || ids.has(image.id)) errors.push(`id が違うか重複: ${image.id}`);
    ids.add(image.id);
    if (!image.scene) errors.push(`${image.id}: scene が無い`);
    if (!image.texts?.length) errors.push(`${image.id}: texts が無い`);
    if (image.texts?.length > 9) errors.push(`${image.id}: 描く文字が 9 個を超える`);
    for (const text of image.texts ?? []) {
      if ([...text].length > MAX_TEXT) errors.push(`${image.id}: ${MAX_TEXT} 字を超える「${text}」`);
      if (BANNED.test(text)) errors.push(`${image.id}: 使わない表現「${text}」`);
    }
  }
  return errors;
}

/** 1 枚分の生成指示。描く文字は 1 行ずつ渡す */
export function buildFigurePrompt({ image, format, rules, palette }) {
  return [
    `日本の土木系資格の学習者へ向けた図解を1枚描く。${format.frame}`,
    `${rules.popStyle} 資格の色は${palette}。背景は白。図は大きく、線は太く単純に描き、幅360pxに縮めても読めるようにする。`,
    `描く文字は次の行だけ。各1回、一字も変えずに描く。1行目が最も大きい見出し。\n${image.texts.map((t) => `「${t}」`).join('\n')}`,
    `絵: ${image.scene}`,
    image.teacher ? `${rules.teacher.identity} ${rules.teacher.body} 添付は先生の同一性の参照だけに使い、添付の文字と構図は写さない。` : '人物は、絵の指示にあるときだけ描く。',
    '順番や因果の無い項目を矢印でつながない。指示に無い数字・記号・ラベルを足さない。',
    rules.textRule,
  ].join('\n');
}

/** 目標の縦横比から 2% 以内か */
export const ratioOk = ({ width, height }, format) => Math.abs((width / height) / (format.width / format.height) - 1) <= 0.02;

/** 1 枚の工程: generate / audit / ok / exhausted */
export function figureStage(row, promptSha256) {
  if (!row || row.promptSha256 !== promptSha256) return 'generate';
  if (row.verdict === 'ok') return 'ok';
  if (row.verdict === 'fail') return row.attempts >= MAX_ATTEMPTS ? 'exhausted' : 'generate';
  return row.sha256 ? 'audit' : 'generate';
}

/** 回数を戻して作り直しにする */
export const applyFix = (row, fix) => ({ ...(row ?? {}), attempts: 0, verdict: 'fail', reason: '作り直しの指定', fix: fix ?? row?.fix });
