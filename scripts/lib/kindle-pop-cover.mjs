/**
 * kindle-pop-cover.mjs — Kindle の POP 表紙（文字まで画像生成で描く）の生成指示を、表紙 spec の pop と共通ルールから組み立てる。
 * 先生の特徴・画風・文字の禁止事項は config/image-generation.json（loadImageRules）から読み、ここへ書かない。
 * 2026-11-10 に C 系 12 冊で承認した型（運営者が c-05 の見本を承認）を、全 Kindle 本の表紙の唯一の作り方にする。
 */

/** spec.pop の必須の文言。どれかが欠けたら生成しない（推測で埋めない） */
export const POP_REQUIRED = ['exam', 'kicker', 'title', 'badge', 'redBand', 'navyBand', 'scene', 'reference']

/** 最下部の帯の既定（運営者の肩書き。正本は src/config/author.ts） */
export const DEFAULT_FOOTER = '技術士（総合技術監理部門）が制作'

/** 既定のポーズ（承認済みの C 系と同じ） */
export const DEFAULT_POSE = '本を持って読者に指さすポーズ'

/** 背景に描かせると施工の描写を誤る題材（2026-12-28 に 6 冊中 2 冊を作り直した・DN-1571） */
const RISKY_SCENE = ['スランプ試験', 'ポンプ車']

/** 誤った絵になりやすい題材が場面にあれば返す。生成の直前だけで見る（採用済みの表紙は止めない）。「描かない」と書く分には構わない */
export function popSceneErrors(pop) {
  const drawn = String(pop?.scene ?? '').split('。').filter((part) => !part.includes('描かない')).join('。')
  return RISKY_SCENE.filter((word) => drawn.includes(word)).map((word) => `pop.scene の「${word}」は誤った絵になりやすい。別の場面にする（描かせないときは「描かない」と書く）`)
}

/** spec.pop の欠けを返す（空なら合格） */
export function popErrors(pop) {
  if (!pop || typeof pop !== 'object') return ['spec に pop が無い']
  const errors = POP_REQUIRED.filter((key) => pop[key] == null || pop[key] === '').map((key) => `pop.${key} が無い`)
  if (pop.badge != null && (!Array.isArray(pop.badge) || pop.badge.length !== 2 || pop.badge.some((s) => !s))) errors.push('pop.badge は [上段, 下段] の 2 つ')
  return errors
}

const normText = (s) => String(s ?? '').normalize('NFKC').replace(/\s/g, '').replace(/元年/g, '1年').replace(/(令和|平成)元/g, '$11')
  .replace(/第一次/g, '第1次').replace(/第二次/g, '第2次')
/** 和暦の年を通し番号にする（平成 N → N、令和 N → 30 + N） */
const yearNo = (era, n) => (era === '令和' ? 30 : 0) + Number(n)
const yearLabel = (no) => (no > 30 ? `令和${no - 30}` : `平成${no}`)
/** 書いてある年度の通し番号。「令和3〜8年度」のような範囲は間を全部含める */
function yearsOf(s) {
  const t = normText(s)
  const out = new Set([...t.matchAll(/(令和|平成)(\d+)/g)].map((m) => yearNo(m[1], m[2])))
  for (const m of t.matchAll(/(令和|平成)(\d+)年?度?[〜～\-–](令和|平成)?(\d+)/g)) {
    for (let y = yearNo(m[1], m[2]); y <= yearNo(m[3] ?? m[1], m[4]); y++) out.add(y)
  }
  return out
}
const SEP = /[・、，,と及び＋+\/／]/g
/** 片方に出たら、もう片方にも同じ組で出ていなければならない語の組（科目の範囲） */
const SCOPE_SETS = [['基礎', '適性', '専門'], ['必須', '選択']]
const STAGE_WORDS = ['第1次検定', '第2次検定', '第1次試験', '第2次試験', '学科試験', '実地試験']

/**
 * 表紙の文字が台帳の書名・副題と食い違っていないか。Codex に頼む前に止める（2026-11-29 運営者の指示）。
 * 元の本の pop を写して年度の巻を作ったとき、「令和 合本」「基礎科目」のような別の本の文字が残り、生成をやり直した。
 * 書名に無い情報（試験名の言い回し・問題数）は、書名の側に同じ種類の情報があるときだけ比べる。
 * @param {object} pop 表紙 spec の pop
 * @param {{ title?: string, subtitle?: string } | null} book loadKindleCatalog() の行
 */
export function popCatalogErrors(pop, book) {
  if (!book?.title) return ['台帳にこの本の書名が無い。表紙の文字と照合できないので生成しない']
  const catalog = normText(`${book.title}／${book.subtitle ?? ''}`)
  const drawn = normText(popTexts(pop).join('／'))
  const errors = []
  if (!catalog.replace(SEP, '').includes(normText(pop.title).replace(SEP, ''))) errors.push(`pop.title「${pop.title}」が書名・副題に無い`)
  const bookYears = yearsOf(catalog)
  const popYears = yearsOf(drawn)
  if (bookYears.size) {
    for (const y of popYears) if (!bookYears.has(y)) errors.push(`表紙の年度「${yearLabel(y)}」が書名・副題の年度（${[...bookYears].map(yearLabel).join('・')}）に無い`)
    if (bookYears.size === 1 && !popYears.size) errors.push(`書名の年度「${yearLabel([...bookYears][0])}」が表紙の文字に無い（丸い印か帯に入れる）`)
  }
  if (drawn.includes('合本') !== catalog.includes('合本')) errors.push(`「合本」の表示が食い違う（表紙 ${drawn.includes('合本') ? 'あり' : 'なし'}・書名 ${catalog.includes('合本') ? 'あり' : 'なし'}）`)
  for (const [mark, words] of [['上', ['上巻', '（上）']], ['下', ['下巻', '（下）']]]) {
    const inPop = words.some((w) => drawn.includes(normText(w)))
    const inBook = words.some((w) => catalog.includes(normText(w)))
    if (inPop !== inBook) errors.push(`${mark}巻の表示が食い違う（表紙 ${inPop ? 'あり' : 'なし'}・書名 ${inBook ? 'あり' : 'なし'}）`)
  }
  const bookStages = STAGE_WORDS.filter((w) => catalog.includes(w))
  if (bookStages.length) for (const w of STAGE_WORDS) if (drawn.includes(w) && !bookStages.includes(w)) errors.push(`表紙の「${w}」が書名の「${bookStages.join('・')}」と違う`)
  const bookCounts = [...catalog.matchAll(/全(\d+)問/g)].map((m) => m[0])
  if (bookCounts.length) for (const m of drawn.matchAll(/全(\d+)問/g)) if (!bookCounts.includes(m[0])) errors.push(`表紙の「${m[0]}」が書名・副題の「${bookCounts.join('・')}」と違う`)
  for (const set of SCOPE_SETS) {
    const b = set.filter((w) => catalog.includes(w))
    if (!b.length) continue
    const a = set.filter((w) => drawn.includes(w))
    if (a.join() !== b.join()) errors.push(`科目の範囲が食い違う（表紙 ${a.join('・') || 'なし'}／書名 ${b.join('・')}）`)
  }
  return errors
}

/** 表紙に描く文字の全部（目視の照合表に使う） */
export function popTexts(pop) {
  return [pop.kicker, pop.title, pop.titleSub, ...(pop.badge ?? []), pop.redBand, pop.navyBand, pop.footer ?? DEFAULT_FOOTER].filter(Boolean)
}

/**
 * 生成指示の全文。
 * @param {object} pop 表紙 spec の pop
 * @param {{ teacher: { identity: string, body: string }, popStyle: string, textRule: string, formats: { kindle: { frame: string } } }} rules loadImageRules() の戻り値
 * @param {string} palette examPalette(pop.exam) の戻り値（「主色 #xxx と濃色 #yyy」）
 */
export function buildKindlePopPrompt(pop, rules, palette) {
  const errors = popErrors(pop)
  if (errors.length) throw new Error(errors.join(' / '))
  const [badgeTop, badgeBottom] = pop.badge
  return [
    '添付の承認済みKindle表紙は、先生の同一性と文字組・帯・丸い印の意匠の参考にだけ使う。背景の構造物（橋など）や構図は写さず、下の場面で描き直す。doboku-noteの資格学習用POP表紙を作る。',
    rules.formats.kindle.frame,
    `最上部の資格名の帯（画面の幅いっぱい・題名の半分ほどの高さの太字。どの資格の本かがサムネイルでひと目で分かる大きさ）: 「${pop.kicker}」。`,
    pop.titleSub
      ? `最も大きく見せる題名: 「${pop.title}」。その下に大きく「${pop.titleSub}」。`
      : `最も大きく見せる題名: 「${pop.title}」。`,
    `年度や分量を目立たせる大きな丸い印（黄色地に資格の濃色の極太文字・太い輪郭）: 上段「${badgeTop}」、下段に特大で「${badgeBottom}」。`,
    `赤い帯に白の極太文字: 「${pop.redBand}」。`,
    `補足の帯（資格の濃色の地に黄色文字）: 「${pop.navyBand}」。`,
    `最下部の黄色の帯に資格の濃色の文字: 「${pop.footer ?? DEFAULT_FOOTER}」。`,
    `文字列は上記の指定どおりだけ。${rules.textRule}評価の星も入れない。`,
    `${rules.popStyle}資格の色は${palette}。`,
    `背景は${pop.scene}の明るいイラストで、四辺まで連続させる。下半分を絵で埋めすぎず、文字と印を大きくする。`,
    `参照画像の先生を右側に大きく、${pop.pose ?? DEFAULT_POSE}で描く。${rules.teacher.identity}${rules.teacher.body}丸い印と人物の顔を重ねない。`,
  ].join('\n')
}

/** 生成された原本の縦横比が Kindle（5:8）から 1% 以内か。外れたら引き伸ばさずに作り直す */
export function kindleRatioOk(width, height, target = { width: 1600, height: 2560 }) {
  const want = target.width / target.height
  return Math.abs(width / height - want) / want <= 0.01
}
