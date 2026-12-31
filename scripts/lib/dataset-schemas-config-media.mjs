/**
 * dataset-schemas-config-media.mjs — 設定（config/）の型（zod）。dataset-schemas.mjs が export * で束ね、台帳（datasets.mjs）の schema が名前で引く。
 * 型を足す約束は dataset-schemas.mjs の先頭。部品は dataset-schema-parts.mjs。
 */
import { z } from 'zod';
import { jstDate, offsetTime, utcTime, count, sha256, flag, uniqueBy } from './dataset-schema-parts.mjs';

// ---- 共通の小さな部品 --------------------------------------------------------------------------

/** 説明用の欄（_doc・_comment・_note・description）。人が読む文で、読み手は使わない */
const doc = (what = '説明（読み手は使わない）') => z.string().describe(what);
/** 正規表現として組み立てられる文字列 */
const regexString = (what) =>
  z
    .string()
    .refine((s) => {
      try {
        new RegExp(s);
        return true;
      } catch {
        return false;
      }
    }, '正規表現として読めない')
    .describe(what);
const schemaVersion1 = z.literal(1).describe('設定の版（整数）。形を変えるときに上げる');
const repoPath = (what) => z.string().min(1).describe(`${what}（リポジトリ相対のパス）`);
const pixels = (what) => z.number().int().positive().describe(`${what}（px）`);

// ---- 図版 SVG の固定キャンバス（config/figure-canvas.json） ---------------------------------------------

const FigureCanvas = z
  .object({
    role: z.enum(['master', 'variant']).describe('正本のキャンバスか、そこから派生する別画角か'),
    use: z.array(z.string().min(1)).min(1).describe('このキャンバスを使う場所（site-article・youtube-video など）'),
    viewBox: z.tuple([pixels('viewBox の幅'), pixels('viewBox の高さ')]).describe('SVG の viewBox の幅と高さ'),
    ratio: z.string().regex(/^\d+:\d+$/, 'W:H').describe('縦横比（4:5 など）'),
    render: z.tuple([pixels('PNG の幅'), pixels('PNG の高さ')]).describe('PNG にするときの出力サイズ'),
    embeddable: z.boolean().describe('記事に ArticleImage で埋め込んでよいか'),
    filename: z
      .object({
        match: z.string().min(1).describe('対象のファイル名の glob'),
        excludeSuffix: z.string().optional().describe('この接尾辞を持つファイルは除く'),
        requireSuffix: z.string().optional().describe('この接尾辞を持つファイルだけ対象'),
      })
      .strict(),
    minFontViewBox: z.number().positive().describe('文字の最小サイズ（viewBox 単位）'),
    style: z.string().optional(),
    note: doc().optional(),
  })
  .strict();

export const ConfigFigureCanvas = z
  .object({
    $schema: z.string().optional(),
    schemaVersion: schemaVersion1,
    description: doc(),
    updated: jstDate('最終更新日'),
    canvases: z.object({ feed: FigureCanvas, landscape: FigureCanvas }).strict().describe('キャンバスの種類。feed（4:5・記事とフィード）と landscape（16:9・動画と X）'),
    derived: z
      .record(
        z.string().min(1),
        z
          .object({
            from: z.string().min(1).describe('元にするキャンバス名'),
            render: z.tuple([pixels('幅'), pixels('高さ')]),
            method: z.string(),
            authored: z.boolean().describe('人が描くか（false は自動生成）'),
            use: z.array(z.string().min(1)).min(1),
          })
          .strict(),
      )
      .describe('キャンバスから自動で作る派生の画角'),
    guard: z
      .object({
        script: repoPath('検査スクリプト'),
        scope: z.string().min(1).describe('検査する SVG の glob'),
        rule: z.string().min(1),
        migrationAllowlist: z.array(z.string().min(1)).describe('移行待ちで寸法の検査を免除する SVG のパス。check-figure-canvas が書き換える'),
      })
      .strict(),
    references: z.record(z.string().min(1), z.string().min(1)).describe('関連する文書・スクリプト・状態ファイルの所在'),
  })
  .strict()
  .superRefine((v, ctx) => {
    for (const [name, d] of Object.entries(v.derived)) {
      if (!(d.from in v.canvases)) flag(ctx, ['derived', name, 'from'], `元のキャンバス「${d.from}」が canvases に無い`);
    }
    const dup = v.guard.migrationAllowlist.find((p, i) => v.guard.migrationAllowlist.indexOf(p) !== i);
    if (dup) flag(ctx, ['guard', 'migrationAllowlist'], `「${dup}」が重複`);
  })
  .meta({ title: '図版 SVG の固定キャンバス' });

// ---- 記事図の元素材（config/figure-sources.json） ------------------------------------------------------

const FIGURE_NEEDS = ['ok', 'rescan', 'rescan-need-source', 'rescan-or-svg', 'recrop-urgent', 'recrop', 'recrop-review'];

const FigureSourceCategory = z
  .object({
    source_dir: z.string().min(1).describe('元素材のディレクトリ（content/sources/textbook 配下）'),
    source_kind: z.enum(['pdf-vector', 'pdf-textonly', 'scan-image', 'mixed']).describe('元素材の種類'),
    figure_origin: z.enum(['question-pdf', 'answer-booklet', 'textbook-scan', 'ai-generated', 'unknown']).describe('図クロップの実際の出所'),
    quality: z.enum(['print-clean', 'scan-low', 'mixed']).describe('元素材の品質'),
    rescannable: z.enum(['true', 'needs-source', 'na']).describe('高解像度の再スキャンで改善できるか（文字列の true / needs-source / na）'),
    scanReferences: z
      .array(z.string().regex(/^[a-z0-9][a-z0-9-]*$/))
      .min(1)
      .optional()
      .describe('試験ページの図を切り出す媒体の参考文献 id（公式 PDF に図が無い年度の問題解説集など）。figure-review-queue が原典候補に足す'),
    note: doc('運用メモ'),
  })
  .strict();

/**
 * 記事のラスター画像の出所の種別（check-image-origin が公開記事の全画像に求める）。2026-10-07（DN-0574）
 * kind を省いた記録は pdf-crop（pdf から切り出した図）。試験ページの設問の図は記事の sources: の公式問題から導くので書かなくてよい。
 * 写真は AI で生成した画像だけを使う（CC・自前撮影の実写や、実写を AI で描き直した画像は使わない・2026-10-07 運営者決定）。
 */
export const IMAGE_ORIGIN_KINDS = ['pdf-crop', 'exam-official', 'ai-generated', 'public-data', 'own-book-scan'];
/** 種別ごとに要る欄（出所を辿り直さずに済む最小限） */
const ORIGIN_REQUIRED = {
  'pdf-crop': ['pdf'],
  'exam-official': [],
  'ai-generated': ['tool'],
  'public-data': ['license', 'credit'],
  'own-book-scan': ['ref'],
};

const FigureProvenance = z
  .object({
    kind: z.enum(IMAGE_ORIGIN_KINDS).optional().describe('出所の種別（省略は pdf-crop）'),
    pdf: z.string().regex(/^(?:vault:原資料PDF\/.+|https:\/\/.+)$/, 'vault:原資料PDF/… か https の URL').optional().describe('図を切り出した原典'),
    page: z.number().int().min(1).optional().describe('PDF のページ（特定していなければ書かない）'),
    dpi: z.number().int().min(0).optional().describe('切り出しの解像度（0 は PDF でなく画像から切り出した）'),
    cropBox: z
      .tuple([z.number().int().min(0), z.number().int().min(0), z.number().int().min(1), z.number().int().min(1)])
      .optional()
      .describe('切り出し枠 [left, top, right, bottom]。pdftoppm で dpi 描画し rotate を当てた後のページ画像の画素（DN-0570・scripts/lib/figure-recipe.mjs の手順）'),
    rotate: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).optional().describe('描画したページを時計回りに回す角度（書籍スキャンの逆さページ）。省略は 0'),
    post: z
      .object({
        despeckle: z.number().int().min(1).optional().describe('面積がこの画素数未満の孤立した黒い点を白にする'),
        width: z.number().int().min(1).optional().describe('切り出し後にこの幅へ縮小する（画像の上限を超えたとき）'),
        colors: z.number().int().min(2).max(256).optional().describe('png をこの色数のパレットにする（減色）'),
      })
      .strict()
      .optional()
      .describe('切り出し後の処理（点の除去 → 縮小 → 減色の順）'),
    url: z.string().regex(/^https:\/\/.+/).optional().describe('公的資料の元のページ'),
    basedOn: z.string().regex(/^vault:.+/, 'vault:<Drive vault 内の相対パス>').optional().describe('AI 写真の描き直しの元にした市販書の切り出し図（2026-10-15 運営者決定・image-policy「本の写真を元に描き直す」）'),
    license: z.string().min(1).optional().describe('利用条件（公共データ利用規約 1.0・政府標準利用規約 など）'),
    credit: z.string().min(1).optional().describe('提供者（caption に出典として出す名前）'),
    tool: z.string().min(1).optional().describe('生成に使った AI（Codex（gpt-6-astra）・ChatGPT など）'),
    prompt: z.string().min(1).optional().describe('生成に使った指示（同じ画像を作り直すとき・実物と照らすときに読む）'),
    ref: z.string().regex(/^[a-z0-9][a-z0-9-]*$/).optional().describe('自社書籍スキャンの参考文献 id（参考文献の台帳）'),
    note: doc('補足').optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const kind = v.kind ?? 'pdf-crop';
    for (const k of ORIGIN_REQUIRED[kind]) if (v[k] === undefined) flag(ctx, [k], `${kind} には ${k} が要る`);
    if (kind !== 'pdf-crop' && kind !== 'exam-official' && (v.page !== undefined || v.dpi !== undefined)) flag(ctx, ['page'], 'page・dpi は PDF から切り出した図（pdf-crop・exam-official）だけに書く');
    if (v.cropBox !== undefined) {
      const [l, t, r, b] = v.cropBox;
      if (r <= l || b <= t) flag(ctx, ['cropBox'], 'cropBox は [left, top, right, bottom] で right > left・bottom > top');
      if (v.pdf === undefined || v.page === undefined || !(v.dpi > 0)) flag(ctx, ['cropBox'], 'cropBox は PDF を描画して切った図（pdf・page・dpi が要る）だけに書く');
    }
    if ((v.rotate !== undefined || v.post !== undefined) && v.cropBox === undefined) flag(ctx, ['cropBox'], 'rotate・post は cropBox と一緒に書く（枠なしでは作り直せない）');
  });

export const ConfigFigureSources = z
  .object({
    schemaVersion: schemaVersion1,
    _comment: doc(),
    _updated: jstDate('最終更新日'),
    _fields: z.record(z.string(), z.string()).describe('categories の各欄の意味（人が読む）'),
    _manual_needs_comment: doc(),
    manual_needs: z
      .array(
        z
          .object({
            figure: z.string().min(1).describe('図の識別子（記事の slug/img/名前。拡張子なし）'),
            needs: z.enum(FIGURE_NEEDS).describe('機械監査の判定を上書きする次の作業'),
            reason: z.string().min(1),
            verified: jstDate('目視確認日'),
          })
          .strict(),
      )
      .superRefine(uniqueBy('figure', '図'))
      .describe('機械監査で見つけられない図の欠陥の図ごとの上書き'),
    provenance: z
      .record(
        z.string().regex(/^[a-z0-9-]+\/[^/]+\/img\/[^/]+$/, '資格/記事/img/名前（拡張子なし）'),
        FigureProvenance,
      )
      .describe('図・写真ごとの出所の正本（切り出した原典 PDF・ページ、または AI 生成・公的資料・自社書籍スキャンなどの種別）。figure-review-queue record が PDF の出典を書き、切り出し直し・参考文献の結線検査・check-image-origin が読む'),
    categories: z
      .record(
        z.string().min(1),
        z.union([FigureSourceCategory, z.object({ _alias: z.string().min(1).describe('別の資格の台帳をそのまま使う') }).strict()]),
      )
      .describe('資格（category slug）ごとの元素材の台帳'),
  })
  .strict()
  .superRefine((v, ctx) => {
    for (const [name, c] of Object.entries(v.categories)) {
      if ('_alias' in c && !(c._alias in v.categories && !('_alias' in v.categories[c._alias]))) flag(ctx, ['categories', name, '_alias'], `別名の先「${c._alias}」が実体のある資格として無い`);
    }
  })
  .meta({ title: '記事図の元素材の台帳' });

// ---- 画像アセットの品質ガード（config/image-limits.json） ---------------------------------------------------

export const ConfigImageLimits = z
  .object({
    schemaVersion: schemaVersion1,
    _doc: doc(),
    roots: z
      .array(z.object({ dir: repoPath('検査するディレクトリ'), match: z.string().min(1).optional().describe('この名前のサブディレクトリの中だけ見る') }).strict())
      .min(1)
      .describe('画像を検査する場所'),
    maxBytes: z
      .record(z.string().regex(/^[a-z0-9]+$/, '小文字の拡張子'), z.number().int().positive())
      .describe('拡張子ごとの最大バイト数。超えると警告（既存の超過は baseline で許す）'),
    filenamePattern: regexString('許すファイル名の正規表現'),
    examDirPattern: regexString('試験の過去問ディレクトリを見分ける正規表現'),
    unreferencedExcludeBasenames: z.array(z.string().min(1)).describe('どの記事からも参照されなくても検査から除くファイル名'),
    unreferencedExcludePattern: regexString('参照されなくても除くファイル名の正規表現'),
    figureMinLongSide: z.number().int().positive().describe('記事の図（切り出し画像）の長辺の下限 px。下回ると figure-review-queue の LOW_RES（判定待ち）になる（2026-10-07・DN-0577）'),
    aiPhoto: z
      .object({
        aspect: z.tuple([z.number().int().positive(), z.number().int().positive()]).describe('幅:高さ（写真はすべてこの比率）'),
        tolerance: z.number().min(0).max(0.05).describe('比率の許容差（割合）'),
        width: z.number().int().positive().describe('配信する幅（px）。gen-article-photo がこの幅に縮める'),
      })
      .strict()
      .describe('記事の写真（AI 生成画像）の形。check-image-origin が比率を検査する（2026-10-07・DN-0578）。生成の指示はデータセット config.image-generation の prompts.articlePhoto（DN-1014）'),
  })
  .strict()
  .meta({ title: '画像アセットの品質ガード' });

// ---- 公開ページの見え方検査の画面幅（config/public-view-breakpoints.json） ---------------------------------------

const PublicViewport = z
  .object({
    name: z.string().min(1).describe('画面幅の名前（sp・tab・pc など）'),
    width: pixels('画面の幅'),
    height: pixels('画面の高さ'),
    device: z.enum(['phone', 'tablet', 'desktop']).describe('端末の種類。UA・タッチ・倍率を決める'),
    _band: z.string().min(1).describe('この画面幅が代表する帯（人が読む）'),
  })
  .strict();

const publicServiceShape = {
  measuredAt: jstDate('CSS を数えた日'),
  measuredOn: z.string().min(1).describe('数えたページ'),
  breakpoints: z.array(pixels('切り替わる幅')).min(1).describe('レイアウトが切り替わる幅（下の帯の最大幅）'),
  _breakpointsNote: doc(),
  viewports: z.array(PublicViewport).min(1).describe('各帯から 1 つずつ選んだ撮影用の画面幅'),
};

export const ConfigPublicViewBreakpoints = z
  .object({
    schemaVersion: schemaVersion1,
    _doc: doc(),
    significantRuleCount: count('主要な切り替わり幅とみなす media query の規則数'),
    note: z.object({ ...publicServiceShape, allPagesViewport: z.string().min(1).describe('全ページの検査に使う画面幅の名前（viewports の name）') }).strict().describe('note の画面幅'),
    youtube: z.object(publicServiceShape).strict().describe('YouTube の画面幅'),
    userAgents: z.object({ phone: z.string().min(1), tablet: z.string().min(1), desktop: z.string().min(1) }).strict().describe('端末の種類ごとの User-Agent'),
    minDeviceWidth: pixels('実機の最小幅'),
  })
  .strict()
  .superRefine((v, ctx) => {
    for (const svc of ['note', 'youtube']) {
      const names = v[svc].viewports.map((p) => p.name);
      const dup = names.find((n, i) => names.indexOf(n) !== i);
      if (dup) flag(ctx, [svc, 'viewports'], `画面幅の名前「${dup}」が重複`);
      const sorted = [...v[svc].breakpoints].sort((a, b) => a - b);
      if (sorted.some((b, i) => b !== v[svc].breakpoints[i])) flag(ctx, [svc, 'breakpoints'], '切り替わる幅が昇順でない');
    }
    if (!v.note.viewports.some((p) => p.name === v.note.allPagesViewport)) flag(ctx, ['note', 'allPagesViewport'], 'note の viewports に無い名前');
  })
  .meta({ title: '公開ページの見え方検査の画面幅' });

// ---- 土木工事共通仕様書の構造化（config/standards-structure.json） ------------------------------------------------

const AGENCY_DOC = /^[a-z0-9-]+\/[a-z0-9-]+$/;
const agencyDoc = z.string().regex(AGENCY_DOC, '機関/文書（kinki/common など）');

const standardsExamLink = z.object({
  article: z.string().regex(/^\d+-\d+-\d+-\d+$/, '条番号（3-2-6-12 の形）').describe('条番号'),
  item: z.number().int().positive().describe('条の項の番号（「12. …」の見出し）'),
  doc: z.string().regex(/^[a-z0-9-]+$/, '記事のスラッグ').describe('過去問の記事'),
  question: z.number().int().positive().describe('設問番号'),
  choice: z.number().int().positive().describe('この項が根拠になる選択肢の番号'),
});

export const ConfigSameTopicRules = z
  .object({
    schemaVersion: schemaVersion1,
    _doc: doc(),
    secondaryTopics: z
      .array(z.object({ id: z.string().min(1), label: z.string().min(1), match: z.array(z.string().min(2)).min(1) }).strict())
      .min(1)
      .describe('第2次検定の論点。冒頭の問いの文に当てる正規表現'),
    composite: z.array(z.string().min(2)).describe('複合問題（結ばない）の正規表現'),
    textbookSections: z
      .array(z.object({ page: z.string().min(1), section: z.string().min(1), match: z.string().min(2) }).strict())
      .describe('教科書の節（H2 の見出し）と、過去問の問題文に当てる正規表現'),
  })
  .strict();

export const ConfigStandardsExamLinks = z
  .object({
    schemaVersion: schemaVersion1,
    _doc: doc(),
    document: agencyDoc.describe('照合した文書（機関/文書）。この文書のページにだけ出す'),
    verifiedEdition: z.string().min(1).describe('照合した版'),
    verifiedAt: jstDate('照合した日'),
    entries: z
      .array(standardsExamLink.extend({
        topic: z.string().min(1).describe('画面に出す論点。答えは書かない'),
        evidence: z.string().min(4).describe('項の本文にある根拠の文言。改定で消えたら check-standards-links が止める'),
      }).strict())
      .min(1)
      .describe('原典と照合して結ぶ組'),
    held: z.array(standardsExamLink.extend({ reason: z.string().min(1).describe('結ばない理由') }).strict()).describe('照合して結ばないと決めた組'),
  })
  .strict()
  .meta({ title: '共通仕様書の条の項 → 過去問の設問' });

export const ConfigStandardsStructure = z
  .object({
    schemaVersion: schemaVersion1,
    _comment: doc(),
    canonical: z.object({ _comment: doc().optional(), commonAgencyId: z.string().min(1).describe('共通仕様書のうち検索インデックス対象にする機関の id') }).strict(),
    build: z.object({ _comment: doc().optional(), documents: z.array(agencyDoc).min(1).superRefine(uniqueBy((d) => d, '文書')).describe('構造化して章記事を作る文書') }).strict(),
    sectionPages: z
      .object({ _comment: doc().optional(), minOutputBytes: z.number().int().positive().describe('章の Markdown がこのバイト数以上なら節ページに分ける') })
      .strict()
      .optional()
      .describe('大きすぎる章を節ページに分ける基準'),
    readabilityBaselines: z
      .object({ _comment: doc().optional() })
      .catchall(
        z
          .object({
            midSentenceBreaks: z.number().int().nonnegative().describe('文の途中の改行の候補の基準（増やさない）'),
            strayTableFragments: z.number().int().nonnegative().describe('表の前後の短い段落の基準（増やさない）'),
            verbatimTables: z.number().int().nonnegative().describe('版面のまま残った表（コードブロック）の基準（増やさない・組み直したら下げる）'),
          })
          .strict(),
      )
      .optional()
      .describe('check-standard-articles 17・18 と表の扱い（版面のまま残った表）の基準（文書ごと）'),
    comparison: z
      .object({
        _comment: doc().optional(),
        baseline: agencyDoc.optional().describe('比較の基準（正本）の文書。国交省の HTML 版 mlit/common。無ければ canonical.commonAgencyId の common'),
        separateDocuments: z
          .array(z.object({ document: agencyDoc, reason: z.string().min(1) }).strict())
          .describe('地域差分の行比較から外す文書（章立てはあるが別の仕様書）'),
      })
      .strict()
      .optional()
      .describe('地域差分（build-standards-comparison）の設定'),
    skipped: z
      .object({
        _comment: doc().optional(),
        reasons: z
          .record(
            z.string().min(1),
            z.object({ label: z.string().min(1), documents: z.union([z.literal('*').describe('残りの全文書'), z.array(agencyDoc).min(1)]) }).strict(),
          )
          .describe('構造化しない理由ごとの文書（被覆の検査は check-standard-articles）'),
      })
      .strict(),
    documents: z
      .record(
        agencyDoc,
        z
          .object({
            _comment: doc().optional(),
            tableLayout: z.literal('grouped').optional().describe('章の表を見出しと3列以下の表で表示する（配布Markdownは保持）'),
            bodyStartPage: z.number().int().positive().optional().describe('本文の開始ページ（自動検出を上書きする）'),
            runningHeaderCorrections: z
              .array(
                z
                  .object({
                    page: z.number().int().positive(),
                    chapterId: z.string().regex(/^\d+-\d+$/, '編-章（10-13 など）'),
                    reason: z.string().min(1),
                  })
                  .strict(),
              )
              .optional()
              .describe('原本の柱の誤植の補正（そのページを指定の章に帰属させる）'),
            acceptedReview: z
              .array(
                z
                  .object({
                    page: z.number().int().positive(),
                    kind: z.string().min(1),
                    match: z.string().min(1).describe('review の detail に含まれる文字列'),
                    reason: z.string().min(1).describe('原本どおりと判断した根拠'),
                  })
                  .strict(),
              )
              .optional()
              .describe('原本どおりと確かめて受け入れる review（当たらなくなったら reject される）'),
            // 版面の方言（共通仕様書以外の文書）。意味は scripts/lib/standards-structure.mjs の dialectOf
            runningHeaderPrefix: z.string().min(1).optional().describe('柱の前の語（特仕 第1編 …）'),
            articleNumberPrefix: z.string().min(1).optional().describe('条番号の前の語（特仕1-1-1-1）'),
            articleNumberParts: z.literal(3).optional().describe('条番号を 章-節-条 の 3 段で読む'),
            printPageNumber: z
              .union([z.enum(['plain', 'dashed', 'none']), z.array(z.enum(['plain', 'dashed', 'default'])).min(2)])
              .optional()
              .describe('印刷ページ番号の形（7 / - 3 - / 持たない）。配列は複数の形を認める'),
            printPagePattern: z.string().min(1).optional().describe('印刷ページ番号の形（正規表現の文字列）'),
            printPageRequired: z.literal(false).optional().describe('印刷ページ番号の無いページを review に出さない'),
            chapterSource: z.enum(['headings', 'outline']).optional().describe('章を柱でなく本文中の見出し（headings）か設定の目次（outline）で切る'),
            runningHeaderPattern: z.string().min(1).optional().describe('各ページ先頭の柱の形（正規表現の文字列・outline の文書）'),
            articleStyle: z.enum(['dai', 'none']).optional().describe('dai＝要綱の「第１ 目的」を条の見出しにする・none＝条を読まない'),
            fullWidthClauses: z.literal(true).optional().describe('全角数字の項番号も項として読む'),
            tablePages: z.array(z.tuple([z.number().int().positive(), z.number().int().positive()])).optional().describe('1 ページ全体を 1 つの表の版面にする PDF ページの範囲'),
            outlineBook: z.string().min(1).optional().describe('編を持たない文書の編の名前（既定は文書の題名）'),
            outline: z
              .array(
                z
                  .object({
                    page: z.number().int().positive(),
                    match: z.string().min(1).describe('そのページのちょうど 1 行（空白を無視）'),
                    occurrence: z.number().int().positive().optional().describe('同じ行が複数あるときの何番目か'),
                    book: z.literal(true).optional().describe('編の見出し'),
                    chapter: z.literal(true).optional().describe('編と同時にその題名の章も始める'),
                    item: z.number().int().positive().optional().describe('冊子の項目番号（編の項目に付ける・editionCanonical の item と結ぶ）'),
                    plainArticles: z.literal(true).optional().describe('その章では要綱の第N を条の見出しにしない'),
                    keepLine: z.literal(true).optional().describe('章を始めた行を除かず本文の 1 行目に残す（図の題名が章の境目にあるとき）'),
                    keepTitleRows: z.literal(true).optional().describe('折り返した題名の続きの行を除かない（組み直した表がその行を含むとき）'),
                    front: z.literal(true).optional().describe('次の項目までを中扉・目次として章に入れない'),
                    title: z.string().min(1).optional().describe('表示する題名（原本の誤読・折り返しを正す）'),
                    bookTitle: z.string().min(1).optional().describe('編兼章の項目の編の名前'),
                    label: z.string().optional().describe('表示する番号の語（第1章・Ⅰ．など）'),
                  })
                  .strict(),
              )
              .min(1)
              .optional()
              .describe('章の始まり（chapterSource=outline）'),
            runningHeaderText: z.string().min(1).optional().describe('各ページの先頭の定型の行（chapterSource=headings）'),
            clauseTitleMaxLength: z.number().int().positive().optional().describe('これを超えるか読点を含む項は段落にする'),
            clauseSequence: z.literal('sparse').optional().describe('項番号の連番を検査しない'),
            sectionIndentMax: z.number().int().nonnegative().optional().describe('節の見出しとして認める字下げの上限'),
            noTables: z.string().min(1).optional().describe('表を持たない文書の理由（check-standard-articles 14 が表 0 件を確かめる）'),
            ogpLabel: z.string().min(1).optional().describe('章 OGP の右上の札（既定は共通仕様書）'),
            standardFigureTitles: z.literal(true).optional().describe('保安施設の標準図の題名（Ａ―３型 標準図 …）を図のキャプションにし、図の台帳の画像を差し込む（DN-1053）'),
            amendments: z
              .object({
                document: agencyDoc.describe('訂正・追加を定める文書（各ページ先頭に【第N編 … 第M章 関係】を刷る）'),
                label: z.string().min(1).describe('案内文の発行者名'),
              })
              .strict()
              .optional()
              .describe('章の冒頭に地方の訂正・追加のページへの案内を出す'),
          })
          .strict(),
      )
      .describe('文書ごとの例外補正'),
    editionCanonical: z
      .object({
        _comment: doc().optional(),
        groups: z.array(
          z
            .object({
              title: z.string().min(1).describe('要綱・要領の名前'),
              canonical: z
                .object({ document: agencyDoc, item: z.number().int().positive().optional(), edition: z.string().min(1) })
                .strict()
                .describe('検索に載せる 1 本（版の新しいもの）'),
              others: z
                .array(
                  z
                    .object({
                      document: agencyDoc,
                      item: z.number().int().positive().optional().describe('冊子の中の項目（近畿の必携の総目次の番号）'),
                      edition: z.string().min(1),
                      reason: z.string().min(1),
                    })
                    .strict(),
                )
                .min(1)
                .describe('noindex, follow にする他の収録'),
            })
            .strict(),
        ),
      })
      .strict()
      .optional()
      .describe('同じ要綱を複数の機関・版で収録しているときの索引の 1 本（src/lib/standards-editions.mjs）'),
  })
  .strict()
  .superRefine((v, ctx) => {
    const built = new Set(v.build.documents);
    for (const [reason, r] of Object.entries(v.skipped.reasons)) {
      if (r.documents === '*') continue;
      for (const d of r.documents) if (built.has(d)) flag(ctx, ['skipped', 'reasons', reason, 'documents'], `「${d}」は build.documents にも入っている`);
    }
    if (Object.values(v.skipped.reasons).filter((r) => r.documents === '*').length > 1) flag(ctx, ['skipped', 'reasons'], '残りの全文書（*）を理由にできるのは 1 つだけ');
  })
  .meta({ title: '土木工事共通仕様書の構造化の設定' });

// ---- OGP の設定（config/ogp/settings.json） -----------------------------------------------------------------

const photoRef = z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/).describe('写真を借りる記事（<資格>/<記事>）。site-thumbnails.json に写真の版があるもの');
const photoRefs = z.array(photoRef).min(1);

export const ConfigOgpSettings = z
  .object({
    schemaVersion: schemaVersion1,
    _note: doc(),
    rules: z
      .object({
        version: z.number().int().describe('rules 部分の版（ogp-create 内部の履歴。ファイル全体の版は schemaVersion）'),
        description: doc(),
        default: z.string().min(1).describe('どの規則にも当たらないときのテンプレート id（templates.templates のキー）'),
        rules: z
          .array(
            z
              .object({
                match: z
                  .object({
                    category: z.string().min(1).optional().describe('記事の category（資格の slug）'),
                    tags_any: z.array(z.string().min(1)).optional().describe('どれか 1 つのタグを持つ'),
                    tags_all: z.array(z.string().min(1)).optional().describe('全てのタグを持つ'),
                  })
                  .strict(),
                template: z.string().min(1).describe('当たったときのテンプレート id'),
              })
              .strict(),
          )
          .describe('上から順に評価する規則。空なら default だけ'),
      })
      .strict(),
    templates: z
      .object({
        version: z.number().int().describe('templates 部分の版（ogp-create 内部の履歴）'),
        description: doc(),
        templates: z
          .record(
            z.string().min(1),
            z
              .object({
                name: z.string().min(1),
                category: z.string().min(1),
                backgroundImage: z.string().min(1).nullable().describe('テンプレート固有の背景画像（リポジトリ相対）。無ければ null'),
                promptSource: z.string().min(1),
                notes: doc(),
              })
              .strict(),
          )
          .describe('テンプレートの定義。描画の実装は ogp-templates.mjs'),
      })
      .strict(),
    text: z
      .object({
        version: z.number().int().describe('text 部分の版（ogp-text 内部の履歴）'),
        description: doc(),
        safetyWidth: pixels('タイトルを収める幅'),
        safetyHeightForTitle: pixels('タイトルを収める高さ'),
        maxLines: z.number().int().positive().describe('タイトルの最大行数'),
        fontSizeTable: z.array(pixels('文字の大きさ')).min(1).describe('試す文字の大きさ（大きい順）。最長行が safetyWidth に収まる最大を選ぶ'),
        _fontSizeTable_note: doc().optional(),
        breakBefore: z.array(z.string().min(1)).describe('この文字の直前で改行する（文字は次の行に残す）'),
        breakAt: z.array(z.string().min(1)).describe('この文字の位置で改行する（文字は捨てる）'),
        _breakAt_note: doc().optional(),
        charCountFallback: z.number().int().positive().describe('1 行の文字数の目安（BudouX が使えないときの折り返し）'),
        _charCountFallback_note: doc().optional(),
        budouX: z.object({ enabled: z.boolean().describe('BudouX で意味の切れ目に改行するか'), _comment: doc().optional() }).strict(),
      })
      .strict()
      .superRefine((t, ctx) => {
        if (t.fontSizeTable.some((n, i) => i > 0 && n >= t.fontSizeTable[i - 1])) flag(ctx, ['fontSizeTable'], '文字の大きさが大きい順（重複なし）でない');
      }),
    sharedPhotos: z
      .object({
        description: doc(),
        default: photoRefs.describe('資格の指定が無いときの候補'),
        categories: z.record(
          z.string().min(1),
          z
            .object({
              photos: photoRefs,
              byTag: z.array(z.object({ match: z.array(z.string().min(1)).min(1), photos: photoRefs }).strict()).optional().describe('上から順に、タグ（章は編名）が当たった最初の組を使う'),
            })
            .strict(),
        ),
      })
      .strict(),
    hubs: z
      .object({
        description: doc(),
        pages: z.array(
          z
            .object({
              id: z.string().regex(/^[a-z0-9-]+$/).describe('画像の置き場（content/site/hubs/<id>/ogp.png）'),
              path: z.string().regex(/^(\/[a-z0-9-]+)*$/).describe('ページのパス。default は空'),
              kicker: z.string().min(1),
              title: z.string().min(1).optional().describe('主題。改行は \\n で明示する。省くと categories.json の category の資格名を使う'),
              subtitle: z.string().min(1),
              photo: photoRef,
              category: z.string().min(1).nullable().describe('色を借りるカテゴリ。null なら共通の色'),
            })
            .strict(),
        ),
      })
      .strict()
      .superRefine((h, ctx) => {
        for (const key of ['id', 'path']) {
          if (new Set(h.pages.map((p) => p[key])).size !== h.pages.length) flag(ctx, ['pages'], `${key} が重複している`);
        }
        h.pages.forEach((p, i) => {
          if (!p.title && !p.category) flag(ctx, ['pages', i, 'title'], 'title か category のどちらかが要る');
        });
        if (!h.pages.some((p) => p.id === 'default')) flag(ctx, ['pages'], 'default（サイト既定）が無い');
      }),
  })
  .strict()
  .superRefine((v, ctx) => {
    const ids = Object.keys(v.templates.templates);
    if (!ids.includes(v.rules.default)) flag(ctx, ['rules', 'default'], `テンプレート「${v.rules.default}」が templates に無い`);
    v.rules.rules.forEach((r, i) => {
      if (!ids.includes(r.template)) flag(ctx, ['rules', 'rules', i, 'template'], `テンプレート「${r.template}」が templates に無い`);
    });
  })
  .meta({ title: 'OGP の設定' });

// ---- X・Instagram のアカウント（config/x-account.json・config/ig-account.json） ---------------------------------

const accountRefs = z.record(z.string().min(1), z.string().min(1)).describe('関連する正本・文書の所在（リポジトリ相対）');
const lengthLimits = z.object({ displayName: z.number().int().positive().describe('表示名の最大字数'), bio: z.number().int().positive().describe('自己紹介の最大字数') }).strict();
const checkProfileLengths = (v, ctx) => {
  if ([...v.profile.displayName].length > v.limits.displayName) flag(ctx, ['profile', 'displayName'], `表示名が ${v.limits.displayName} 字を超える`);
  if ([...v.profile.bio].length > v.limits.bio) flag(ctx, ['profile', 'bio'], `自己紹介が ${v.limits.bio} 字を超える`);
};

export const ConfigXReplyTrial = z
  .object({
    schemaVersion: schemaVersion1,
    experiment: z.string().regex(/^EXP-\d{3}$/),
    backlog: z.string().regex(/^DN-\d{4}$/),
    trial: z
      .object({ from: z.string(), to: z.string().optional() })
      .strict()
      .describe('返信を送ってよい期間（JST の日付）。to が無ければ終わりを決めない（2026-11-11 に運営者の判断で試行から継続の運用へ）'),
    limits: z
      .object({
        minIntervalMinutes: z.number().int().positive(),
        maxIntervalMinutes: z
          .number()
          .int()
          .positive()
          .describe('送信の間隔のばらつきの上限。minIntervalMinutes〜この値の間で毎回変える（2026-11-17 スパム判定のタグの後に運営者の判断）'),
        maxPerDay: z.number().int().positive().describe('1 日（JST）に送る返信の上限。質問への答えも数える（2026-11-17 運営者の判断で 5 件、2026-11-23 に 10 件へ引き上げ）'),
        candidatesPerRun: z.number().int().positive(),
        lookbackHours: z.number().int().positive(),
        perTopic: z.number().int().positive().describe('1 つの話題（資格）から出す候補の上限。偏りを防ぐ'),
        yahooMaxPages: z
          .number()
          .int()
          .positive()
          .describe('Yahoo!リアルタイム検索の続き（10 件ずつ）をたどる回数の上限。1 ページ目は約 40 件で止まるため（2026-11-10〜）'),
      })
      .strict(),
    topics: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-z0-9-]+$/),
            qualifications: z.array(z.string().min(1)).min(1).describe('qualification-registry の資格 id'),
            queries: z.array(z.string().min(1)).min(1).describe('Yahoo!リアルタイム検索で使う語（続きをたどるので 1 語の広い語にする）。1 語目は X の検索（最新）にも使う'),
            match: z.array(z.string().min(1)).min(1).describe('タイムラインの投稿をこの話題に振り分ける語'),
          })
          .strict(),
      )
      .min(1)
      .superRefine((topics, ctx) => {
        const ids = topics.map((t) => t.id);
        if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: '話題の id が重複しています' });
      }),
    askWords: z.array(z.string().min(1)),
    passWords: z.array(z.string().min(1)),
    failWords: z.array(z.string().min(1)),
    failPatterns: z
      .array(z.string().refine((s) => { try { new RegExp(s, 'u'); return true; } catch { return false; } }, '正規表現として読めない'))
      .optional()
      .describe('不合格と判定する正規表現（技術士二次の成績 BBA・CCC など。2026-11-08〜）'),
    studyWords: z.array(z.string().min(1)).describe('試験前の勉強・直前の悩みの語（2026-11-08〜）'),
    careWords: z.array(z.string().min(1)).min(1),
    supplierWords: z.array(z.string().min(1)),
    supplierSoftWords: z
      .array(z.string().min(1))
      .optional()
      .describe('受験者本人も書く宣伝寄りの語（添削・講座など）。結果を書いた投稿では宣伝にしない（2026-11-09〜・DN-1059）'),
    resultWords: z
      .array(z.string().min(1))
      .optional()
      .describe('合否を書かずに試験の結果に触れる語（試験結果など）。勉強・直前と同じ扱いで候補にする（2026-11-09〜・DN-1059）'),
    toneWords: z
      .array(z.string().min(1))
      .min(1)
      .describe('返信の下書きに使わない、相手を評価する・指図する言い方。x-reply-sheet が含む下書きを止める（2026-11-09〜）'),
    excludeAccounts: z.array(z.string().min(1)),
    nameContextWords: z
      .array(z.string().min(1))
      .min(1)
      .describe('表示名に資格の語がある人の投稿を、本文に資格の語が無くても話題に振り分ける条件の語（筆記・口頭など。2026-11-10〜）'),
    xScreens: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-z0-9-]+$/),
            label: z.string().min(1),
            url: z.string().url(),
            tab: z.string().min(1).optional().describe('開いたあとに選ぶタブ（フォロー中・おすすめ）'),
            scrolls: z.number().int().min(1).max(10),
          })
          .strict(),
      )
      .describe('内蔵ブラウザで読むタイムライン（npm run x-reply-screens。2026-11-10〜）'),
    xSearch: z
      .object({
        suffix: z.string().describe('X の検索語に足す条件（lang:ja -filter:retweets など）'),
        scrolls: z.number().int().min(1).max(10),
      })
      .strict()
      .describe('話題ごとの X の検索（最新）。検索語は topics の queries の 1 語目'),
  })
  .strict();

export const ConfigXAccount = z
  .object({
    schemaVersion: schemaVersion1,
    platform: z.literal('x'),
    handle: z.string().regex(/^[A-Za-z0-9_]{1,15}$/, '@ 抜きの X のハンドル').describe('運用アカウントのハンドル（@ なし）'),
    profileUrl: z.url().describe('プロフィールの URL'),
    authService: z.literal('x').describe('Playwright の認証プロファイルの名前'),
    profile: z
      .object({
        displayName: z.string().min(1).describe('表示名'),
        bio: z.string().min(1).describe('自己紹介（正本。x-profile-sync が実アカウントへ反映する）'),
        websiteUrl: z.url().describe('プロフィールのリンク先'),
        headerCopy: z.string().min(1).describe('ヘッダー画像のコピー'),
        pinnedPost: z
          .object({
            status: z.string().min(1).describe('固定ポストの状態（pinned など）'),
            campaign: z.string().min(1).describe('utm_campaign に使うキャンペーン名'),
            source: z.string().min(1).describe('固定ポストの出どころ（人が読む）'),
            postUrl: z.url(),
            postedAt: offsetTime('投稿した時刻（手で書く台帳のため +09:00 を含む）'),
            reviewAfter: jstDate('差し替えを見直す日'),
            _note: doc().optional(),
          })
          .strict(),
        location: z.string().min(1).describe('所在地の表示'),
      })
      .strict(),
    limits: lengthLimits,
    references: accountRefs,
    _note: doc(),
  })
  .strict()
  .superRefine(checkProfileLengths)
  .meta({ title: 'X のアカウントとプロフィール' });

export const ConfigIgAccount = z
  .object({
    schemaVersion: schemaVersion1,
    platform: z.literal('instagram'),
    handle: z.string().regex(/^[A-Za-z0-9._]{1,30}$/, '@ 抜きの Instagram のハンドル').describe('運用アカウントのハンドル（@ なし）'),
    fbPageName: z.string().min(1).describe('Meta Business Suite のページ名'),
    profileUrl: z.url(),
    graph: z
      .object({
        apiVersion: z.string().regex(/^v\d+\.\d+$/, 'v23.0 の形'),
        businessAccountId: z.string().min(1).nullable().describe('Instagram のビジネスアカウント id。未設定は null（Secrets の IG_BUSINESS_ACCOUNT_ID が優先）'),
        _note: doc().optional(),
      })
      .strict(),
    profile: z
      .object({
        displayName: z.string().min(1),
        bio: z.string().min(1).describe('自己紹介（正本）'),
        websiteUrl: z.url(),
        pinnedPosts: z
          .array(
            z
              .object({
                order: z.number().int().positive().describe('固定の順番（1 から）'),
                key: z.string().min(1),
                title: z.string().min(1),
                status: z.enum(['planned', 'scheduled', 'published', 'pinned']).describe('固定投稿の状態。実表示を確かめてから pinned にする'),
                url: z.url().optional().describe('公開・固定した投稿の実表示URL'),
              })
              .strict(),
          )
          .superRefine(uniqueBy('order', '順番'))
          .describe('プロフィールに固定する投稿'),
        highlights: z.array(z.string().min(1)).describe('ハイライトの名前（表示順）'),
      })
      .strict(),
    limits: lengthLimits,
    references: accountRefs,
    _note: doc(),
  })
  .strict()
  .superRefine(checkProfileLengths)
  .meta({ title: 'Instagram のアカウントとプロフィール' });

// ---- X の引用リポスト（config/x-repost.json） ----------------------------------------------------------------

const hashtag = z.string().regex(/^#\S+$/, '# で始まる 1 語');

export const ConfigXRepost = z
  .object({
    schemaVersion: schemaVersion1,
    _comment: doc(),
    maxPerRun: z.number().int().positive().describe('1 回の実行で引用リポストする最大件数'),
    _maxPerRun_note: doc().optional(),
    minDelaySec: z.number().int().min(0).describe('引用リポストの間のランダム待機の下限（秒）'),
    maxDelaySec: z.number().int().min(0).describe('同上限（秒）'),
    _delay_note: doc().optional(),
    maxCandidates: z.number().int().positive().describe('discover が集める候補の最大数'),
    _maxCandidates_note: doc().optional(),
    handleCooldownDays: z.number().int().min(0).describe('同じハンドルをリポストする間隔（日）'),
    _handleCooldownDays_note: doc().optional(),
    queries: z
      .array(
        z
          .object({
            exam: z.string().min(1).describe('試験の区分（baseTags のキー）'),
            q: z.string().min(1).describe('X の検索語'),
            minFaves: z.number().int().min(0).describe('最低のいいね数'),
          })
          .strict(),
      )
      .min(1)
      .describe('候補を探す検索'),
    _query_note: doc().optional(),
    blocklist: z
      .object({
        handles: z.array(z.string().min(1)).describe('リポストしない相手のハンドル（@ なし）'),
        _handles_note: doc().optional(),
        bannedKeywords: z.array(z.string().min(1)).describe('本文に含まれたら候補から除くキーワード'),
        _bannedKeywords_note: doc().optional(),
      })
      .strict(),
    baseTags: z.record(z.string().min(1), z.array(hashtag).min(1)).describe('試験の区分ごとのハッシュタグ'),
    _baseTags_note: doc().optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.minDelaySec > v.maxDelaySec) flag(ctx, ['minDelaySec'], '待機の下限が上限を超えている');
  })
  .meta({ title: 'X の引用リポストの設定' });

// ---- キャラクター素材（config/character-poses.json） -----------------------------------------------------------

const vocabulary = z.record(z.string().regex(/^[a-z0-9-]+$/), z.string().min(1));
const box = z
  .tuple([z.number(), z.number(), z.number(), z.number()])
  .describe('原画像に対する切り取り範囲 [x, y, 幅, 高さ]（0〜1 の割合）');
const frameVariant = z.object({ box: box.nullable().describe('切り取り範囲。full 以外は切り取らない（null）こともある'), note: z.string().min(1) }).strict();
const poseSlug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'kebab-case');
const reviewedAt = jstDate('確認日');

const CharacterPose = z
  .object({
    slug: poseSlug.describe('ポーズの id（ポーズ内容の kebab-case）'),
    file: z.string().regex(/^(?:_source\/)?[a-z0-9-]+\.png$/, '小文字・数字・ハイフンの .png（原本は _source/ 可）').describe('素材の画像ファイル名'),
    framing: z
      .object({
        source: z.object({ width: pixels('原画像の幅'), height: pixels('原画像の高さ'), sha256 }).strict().describe('切り取りの元にした原画像'),
        reviewedAt,
        variants: z.object({ full: frameVariant, waist: frameVariant, bust: frameVariant }).strict().describe('全身・腰上・胸上の切り取り'),
      })
      .strict()
      .optional(),
    label: z.string().min(1).describe('管理画面に出る名前'),
    category: z.string().min(1).describe('分類（categories のどれか）'),
    beats: z.array(z.string().min(1)).min(1).describe('台本の流れのどこで使うか（beats のどれか）'),
    verified: z.boolean().describe('実画像を目視確認済みか'),
    siteCta: z.boolean().optional().describe('サイトの note ヒーロー CTA で使うポーズか（配信するポーズの正本）'),
    composition: z
      .object({
        uses: z.array(z.string().min(1)).min(1).describe('用途（catalog.uses のキー）'),
        facing: z.string().min(1).describe('体の向き（catalog.facings のキー）'),
        gestureDirection: z.string().min(1).describe('ジェスチャーの向き（catalog.gestures のキー）'),
        placements: z.array(z.string().min(1)).min(1).describe('画面での置き場所（catalog.placements のキー）'),
        crops: z.array(z.string().min(1)).min(1).describe('使える切り取り（catalog.crops のキー）'),
        note: z.string().min(1),
        reviewedAt,
      })
      .strict()
      .optional(),
    quality: z.object({ status: z.string().min(1).describe('画像品質の状態（catalog.qualities のキー）'), note: z.string().min(1), reviewedAt }).strict().optional(),
  })
  .strict();

export const ConfigCharacterPoses = z
  .object({
    schemaVersion: schemaVersion1,
    character: z.string().min(1).describe('キャラクターの id'),
    spec: repoPath('キャラクター仕様'),
    policy: repoPath('素材の運用方針'),
    assetsDir: repoPath('素材ディレクトリ'),
    identity: z
      .object({
        name: z.string().min(1),
        age: z.string().min(1),
        helmetText: z.string().min(1),
        voicevoxSpeaker: z.number().int().min(0).describe('VOICEVOX の話者 id'),
        brandColors: z.object({ main: z.array(z.string().regex(/^#[0-9A-Fa-f]{6}$/)).min(1), sub: z.array(z.string().regex(/^#[0-9A-Fa-f]{6}$/)).min(1) }).strict().describe('ブランド色（16 進）。main[0] が紺背景・sub[0] が紙の背景'),
      })
      .strict(),
    naming: doc(),
    categories: z.array(z.string().min(1)).min(1).describe('ポーズの分類'),
    beats: z.array(z.string().min(1)).min(1).describe('台本の流れ'),
    siteCta: doc(),
    poses: z.array(CharacterPose).min(1).superRefine(uniqueBy('slug', 'ポーズ')),
    sourceGrids: z.array(z.string().min(1)).describe('ポーズを切り出した元のグリッド画像'),
    catalog: z
      .object({
        uses: vocabulary.describe('用途の語彙（キー → 表示名）'),
        facings: vocabulary.describe('体の向きの語彙'),
        gestures: vocabulary.describe('ジェスチャーの向きの語彙'),
        placements: vocabulary.describe('置き場所の語彙'),
        crops: vocabulary.describe('切り取りの語彙'),
        qualities: vocabulary.describe('画像品質の語彙'),
      })
      .strict(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const has = (vocab, key) => Object.hasOwn(vocab, key);
    v.poses.forEach((p, i) => {
      const at = (...path) => ['poses', i, ...path];
      if (!v.categories.includes(p.category)) flag(ctx, at('category'), `分類「${p.category}」が categories に無い`);
      p.beats.forEach((b, j) => !v.beats.includes(b) && flag(ctx, at('beats', j), `「${b}」が beats に無い`));
      const q = p.quality;
      if (q && !has(v.catalog.qualities, q.status)) flag(ctx, at('quality', 'status'), `「${q.status}」が catalog.qualities に無い`);
      const c = p.composition;
      if (c) {
        for (const [field, vocab] of [['uses', 'uses'], ['placements', 'placements'], ['crops', 'crops']]) {
          c[field].forEach((k, j) => !has(v.catalog[vocab], k) && flag(ctx, at('composition', field, j), `「${k}」が catalog.${vocab} に無い`));
        }
        if (!has(v.catalog.facings, c.facing)) flag(ctx, at('composition', 'facing'), `「${c.facing}」が catalog.facings に無い`);
        if (!has(v.catalog.gestures, c.gestureDirection)) flag(ctx, at('composition', 'gestureDirection'), `「${c.gestureDirection}」が catalog.gestures に無い`);
      }
      for (const [kind, variant] of Object.entries(p.framing?.variants ?? {})) {
        const b = variant.box;
        if (!b) {
          if (kind === 'full') flag(ctx, at('framing', 'variants', kind, 'box'), 'full は切り取らない（null にできない）');
          continue;
        }
        const [x, y, w, h] = b;
        if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > 1 || y + h > 1) flag(ctx, at('framing', 'variants', kind, 'box'), '切り取り範囲が画像の外');
        if (kind === 'full' && b.join(',') !== '0,0,1,1') flag(ctx, at('framing', 'variants', kind, 'box'), 'full は原画像全体（0,0,1,1）');
      }
    });
  })
  .meta({ title: 'キャラクター素材のポーズと命名' });

// ---- 動画（config/video-brand.json・video-content.json・youtube-*.json） ---------------------------------------

const videoAsset = z
  .object({
    path: z.string().min(1).describe('画像のパス（リポジトリ相対）'),
    sha256: sha256.describe('画像の SHA-256。読み込み時に実体と照合する'),
    width: pixels('幅'),
    height: pixels('高さ'),
  })
  .strict();

const imageFormat = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  minWidth: z.number().int().positive().optional().describe('生成の原本に許す最小の幅'),
  bottomZone: z.number().min(0).max(1).describe('下端の字幕帯の高さの比率'),
  frame: z.string().min(1).describe('構図と安全域の生成指示'),
  bodyFrame: z.string().min(1).optional().describe('本文の画面で、ラベル・見出し・図を収める範囲の生成指示（字幕と操作ボタンの外）'),
}).strict();

export const ConfigSiteThumbnails = z
  .object({
    schemaVersion: schemaVersion1,
    _doc: z.string().min(1),
    version: z.number().int().positive().describe('台帳の版'),
    styleVersion: z.number().int().positive().describe('画風の版。上げると古い版の絵が作り直しの対象になる'),
    imageFile: z.string().min(1).describe('記事の隣に置くカード用の画像のファイル名'),
    photoFile: z.string().min(1).describe('記事の隣に置く原寸の写真のファイル名（1200×630・OGP の背景）'),
    style: z.string().min(1).describe('ページ別の絵の画風'),
    ledgerRules: z.string().min(1).describe('Codex が台帳を書くときの規則'),
    spec: z.object({
      photo: z.object({ width: z.number().int().positive(), height: z.number().int().positive(), quality: z.number().int().min(1).max(100), maxKB: z.number().positive() }).strict().describe('原寸の写真（OGP の背景）'),
      card: z.object({ width: z.number().int().positive(), height: z.number().int().positive(), quality: z.number().int().min(1).max(100), maxKB: z.number().positive() }).strict().describe('カード用の縮小（原寸と同じ比率）'),
      rawMinAspect: z.number().positive().describe('Codex の生の出力の幅÷高さの下限。下回れば採用しない'),
      brightLevel: z.number().int().min(0).max(255).describe('明るい面と数える画素の輝度（0-255）'),
      brightMaxRatio: z.number().min(0).max(1).describe('明るい面の割合の上限（ダークモードで浮かない）'),
      meanLuminance: z.tuple([z.number().min(0).max(255), z.number().min(0).max(255)]).describe('平均輝度の範囲（暗すぎ・明るすぎを止める）'),
      bottomStripMinStd: z.number().min(0).describe('写真の下端 15% の明暗のばらつきの下限。下回れば黒や無地の帯が描き込まれている'),
      nearDuplicateMaxDistance: z.number().int().min(0).max(64).describe('dHash（64 ビット）の距離がこれ以下なら似た画像として二次監査へ回す'),
      bandOverlapRatio: z.number().min(0).max(0.5).describe('カードで下端に帯が重なる割合'),
      bandTextMaxWidth: z.number().positive().describe('帯の文字の幅の上限（全角 1・半角 0.5）'),
      bandContrastMin: z.number().positive().describe('帯の白文字と帯の色のコントラスト比の下限（WCAG）'),
    }).strict().describe('画像の規格と機械の検査の閾値。生成・機械の検査・CI のテストが同じ値を読む'),
    review: z.object({
      sampleRate: z.number().min(0).max(1), similarScene: z.number().min(0).max(1), riskWords: z.array(z.string().min(1)),
      criteria: z.array(z.object({ id: z.string().min(1), text: z.string().min(1) }).strict()).min(1).describe('目の監査の基準（Codex の一次監査と Claude の二次監査が同じ文を使う）'),
    }).strict().describe('二次監査の絞り込みの基準と、目の監査の基準'),
    excluded: z.array(z.object({ qualification: z.string().min(1), reason: z.string().min(1) }).strict()).describe('写真にしない資格（カテゴリの slug）と、決めた日・理由（site-thumbs はこの資格を作らない）'),
    pages: z.record(z.string().min(1), z.record(z.string().min(1), z.object({ text: z.string().min(1), short: z.string().min(1).optional().describe('狭い枠（外枠 124px）で帯に出す短い名前。正式な名前は text と隣の題名に残す'), scene: z.string().min(1), version: z.string().min(1).optional() }).strict())).describe('資格ごと、ページごとの帯の文字と絵の題材'),
  })
  .strict()
  .describe('サイト内サムネイルの正本');

export const ConfigImageGeneration = z
  .object({
    schemaVersion: schemaVersion1,
    policy: z.string().min(1).describe('方針の文書'),
    codexModel: z.string().min(1).nullable().describe('codex exec に渡す既定のモデル（-m）。null なら codex の設定（~/.codex/config.toml）に任せる。設定のモデルがアカウントで使えないとき（DN-0991）と、画像を描くのは画像ツールなので軽いモデルで足りるとき（2026-11-25・利用上限の節約）に指定する'),
    teacher: z.object({ identity: z.string().min(1), body: z.string().min(1) }).strict().describe('先生の同一性と身体の指示'),
    popStyle: z.string().min(1).describe('POP の画風'),
    textRule: z.string().min(1).describe('文字の禁止事項'),
    diagramLedExams: z.array(z.string().min(1)).describe('POP ではなく図解主体にする資格'),
    references: z.object({ coverStyle: z.string().min(1), character: z.string().min(1), bodyStyle: z.string().min(1) }).strict().describe('参照画像'),
    antiAi: z.object({ version: z.number().int().positive(), avoid: z.string().min(1), real: z.string().min(1), tone: z.string().min(1) }).strict().describe('AI っぽく見せないための指示の部品'),
    formats: z.object({ longform: imageFormat, shorts: imageFormat, kindle: imageFormat, note: imageFormat, feed: imageFormat, xcard: imageFormat }).strict().describe('媒体別の寸法と安全域'),
    routes: z.array(z.object({
      id: z.string().min(1), label: z.string().min(1), kind: z.enum(['script', 'manual']),
      entry: z.string().min(1).describe('入口のファイル'), audit: z.string().min(1).describe('独立監査の担当。無ければ none'),
    }).strict()).min(1).describe('AI 画像を作る経路の全一覧'),
    prompts: z.object({
      articlePhoto: z.object({
        style: z.string().min(40).describe('記事の写真すべてに共通する生成の指示（比率・写実・文字やロゴを入れない・実在の機種の形）。写真ごとの被写体は provenance の prompt'),
        redraw: z.string().min(40).describe('市販書の写真を元に描き直すときに足す指示（構図・配置をなぞらない・元の文字や注記を写さない）。gen-article-photo --based-on が使う'),
      }).strict(),
      notePop: z.object({
        lines: z.array(z.string().min(1)).min(1).describe('note 記事の POP 見出し画像の指示。{frame}・{lead}・{headline}・{proofLine}・{benefitLine}・{badgeLine}・{textRule}・{popStyle}・{palette}・{scene}・{pose}・{teacherIdentity}・{teacherBody} を差し込む（scripts/lib/note-pop-cover.mjs）'),
        proofLine: z.string().min(1).describe('強調の行（{proof}）。原稿に hi が無ければ行ごと出さない'),
        benefitLine: z.string().min(1).describe('読後価値の帯の行（{benefit}）。原稿に benefit が無ければ行ごと出さない'),
        badgeLine: z.string().min(1).describe('左下の帯の行（{badge}）。原稿が cover.badge: false なら行ごと出さない'),
        defaultScene: z.string().min(1).describe('原稿に cover.scene が無いときの場面'),
        defaultPose: z.string().min(1).describe('原稿に cover.pose が無いときの先生の姿勢'),
        reference: z.string().min(1).describe('添付する承認済みの POP 画像（リポジトリ相対。手元に無ければ Drive vault から読む）'),
      }).strict(),
      ogpBackground: z.object({
        lines: z.array(z.string().min(1)).min(1).describe('OGP の資格別の背景（mono-tag の下地）の指示。{label}・{motif}・{color} を差し込む'),
        motifs: z.array(z.object({ palette: z.string().min(1).describe('note-cover-tokens の exams のキー（色の鍵）'), motif: z.string().min(1) }).strict()).min(1).describe('色の鍵ごとの背景のモチーフ'),
      }).strict(),
    }).strict().describe('経路ごとの生成の指示。コードに指示文を書かない（DN-1014）'),
  })
  .strict()
  .describe('AI 画像の共通ルールと生成経路の正本');

export const ConfigVideoBrand = z
  .object({
    schemaVersion: schemaVersion1,
    design: z.string().min(1).describe('採用したブランドデザインの名前（読み込み時に既知の名前か検査される）'),
    adoptedAt: jstDate('採用日'),
    logo: videoAsset.describe('ロゴ（透過 PNG）'),
    longformBackground: videoAsset.describe('長尺動画の背景'),
    shorts: videoAsset.describe('ショート動画の CTA 画面'),
    shortsNarration: z.string().min(1).describe('ショート動画の最後に読む CTA のナレーション'),
  })
  .strict()
  .meta({ title: '動画のブランド' });

export const ConfigYoutubeDelivery = z
  .object({
    schemaVersion: schemaVersion1,
    enabled: z.boolean().describe('YouTube への配信を動かすか'),
    planSha256: sha256.describe('配信計画（非公開ストレージの plans/<sha>.json）の SHA-256。実体と照合する'),
    dailyLimits: z
      .object(
        Object.fromEntries(
          ['upload', 'audit', 'thumbnail', 'activate', 'delete', 'schedule'].map((phase) => [phase, z.number().int().min(0).max(100).describe(`${phase} の 1 日の上限回数（0〜100）`)]),
        ),
      )
      .strict()
      .describe('工程ごとの 1 日の上限（YouTube API のクォータ）'),
    deleteOldVersions: z.boolean().describe('差し替え後に旧版の動画を削除するか'),
  })
  .strict()
  .meta({ title: 'YouTube 配信の設定' });

export const ConfigAuthorQualifications = z
  .object({
    schemaVersion: schemaVersion1,
    qualifications: z.array(z.string().min(1)).min(1).describe('保有資格の qualification-registry の id（表示の順）'),
  })
  .strict()
  .meta({ title: '著者の保有資格' });

export const ConfigYoutubeProductionDisclosure = z
  .object({
    schemaVersion: schemaVersion1,
    profile: z.string().min(1).describe('制作の開示の区分（author-led-ai-assisted など）'),
    containsSyntheticMedia: z.boolean().describe('YouTube の「合成メディアを含む」の申告'),
    authorityNotice: z.string().min(1).describe('動画の説明欄に入れる制作の開示文'),
  })
  .strict()
  .meta({ title: 'YouTube の制作の開示' });

const durationRange = (extra = {}) => z.object({ min: count('最小の秒数'), max: count('最大の秒数'), ...extra }).strict();
const canvasSpec = z.object({ ratio: z.string().regex(/^\d+:\d+$/), render: z.tuple([pixels('幅'), pixels('高さ')]) }).strict();
const stringList = (what) => z.array(z.string().min(1)).min(1).describe(what);

export const ConfigVideoContent = z
  .object({
    $schema: z.string().optional(),
    schemaVersion: schemaVersion1,
    description: doc(),
    updated: jstDate('最終更新日'),
    paths: z.object({ packsRoot: repoPath('動画パックを置くディレクトリ') }).strict(),
    manifest: z
      .object({
        schemaVersion: z.number().int().positive().describe('video-pack.json の版（パック側の schemaVersion と一致が必須）'),
        requiredFields: stringList('video-pack.json の必須の欄'),
        packIdPattern: regexString('packId の形'),
        painPromiseMaxChars: z.number().int().positive().describe('pain・promise の字数の目安（超えると警告）'),
        examEnum: stringList('exam に書ける資格 id'),
        intentEnum: stringList('intent に書ける値'),
        outputsKeys: stringList('outputs に書ける派生物の種類'),
      })
      .strict(),
    sourceRef: z.object({ typeEnum: stringList('sourceRefs の type'), note_: doc() }).strict(),
    cta: z.object({ kindEnum: stringList('primaryCta の kind'), catalogs: z.record(z.string().min(1), repoPath('id を解決するカタログ')), note_: doc() }).strict(),
    canvas: z.object({ longform: canvasSpec, vertical: canvasSpec }).strict().describe('動画の画角（長尺 16:9・縦 9:16）'),
    storyboard: z
      .object({
        formatEnum: stringList('storyboard の format'),
        captionMaxChars: z.number().int().positive().describe('字幕 1 つの最大字数'),
        durationSeconds: z
          .object({
            longform: durationRange(),
            compilation: durationRange().describe('総まとめ（compilation.json を持つ聞き流しパック）の総尺'),
            shorts: durationRange({ recommendedMin: count('推奨の最小秒数'), recommendedMax: count('推奨の最大秒数') }),
          })
          .strict(),
        note_: doc(),
      })
      .strict(),
    verbatim: z.object({ windowChars: z.number().int().positive().describe('これだけ連続一致したら逐語転用とみなす字数'), note_: doc() }).strict(),
    visualCheck: z
      .object({
        contactSheetEverySec: z.number().positive().describe('コンタクトシートに 1 コマ取る間隔（秒）'),
        contactSheetCols: z.number().int().positive(),
        contactSheetRows: z.number().int().positive(),
        contactSheetWidth: z.number().int().positive().describe('1 コマの幅（px）'),
        previewFps: z.number().int().positive().describe('無音プレビューのフレームレート'),
        maxOpeningCoverSec: z.number().positive().describe('冒頭の表紙の秒数の上限（超えると注意）'),
        maxRepeatFrameRatio: z.number().min(0).max(1).describe('直前と同じ画面が続く秒数の割合の上限（超えると注意）'),
        longStaticSec: z.number().positive().describe('同じ画面がこの秒数以上続く箇所を出す'),
        note_: doc(),
      })
      .strict()
      .describe('音声の前の画面確認（npm run media -- preview・DN-0603）'),
    forbiddenBinaryExtensions: z.array(z.string().regex(/^\.[a-z0-9]+$/, '.mp4 の形')).describe('Git に置かない動画・音声・字幕の拡張子'),
    state: z
      .object({
        schemaVersion: z.number().int().positive().describe('状態ファイルの版'),
        statusEnum: stringList('派生物の状態（進む順）'),
        transitions: z.record(z.string().min(1), z.array(z.string().min(1))).describe('状態ごとの遷移先'),
        approvalRequiredFrom: z.string().min(1).describe('この状態以降は承認者（approvedBy）が必須'),
        publishedRequires: z.array(z.string().min(1)).describe('published に要る実体（url|videoId は「どちらか」）'),
        shortsPublishedRequires: z.array(z.string().min(1)),
        derivativeKeys: stringList('状態を持つ派生物の種類'),
        note_: doc(),
      })
      .strict(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const s = v.state;
    const statuses = new Set(s.statusEnum);
    if (statuses.size !== s.statusEnum.length) flag(ctx, ['state', 'statusEnum'], '状態が重複');
    for (const st of s.statusEnum) if (!(st in s.transitions)) flag(ctx, ['state', 'transitions'], `状態「${st}」の遷移が書かれていない`);
    for (const [from, tos] of Object.entries(s.transitions)) {
      if (!statuses.has(from)) flag(ctx, ['state', 'transitions', from], `状態「${from}」が statusEnum に無い`);
      tos.forEach((to, i) => !statuses.has(to) && flag(ctx, ['state', 'transitions', from, i], `遷移先「${to}」が statusEnum に無い`));
    }
    if (!statuses.has(s.approvalRequiredFrom)) flag(ctx, ['state', 'approvalRequiredFrom'], `「${s.approvalRequiredFrom}」が statusEnum に無い`);
    const d = v.storyboard.durationSeconds;
    if (d.longform.min > d.longform.max) flag(ctx, ['storyboard', 'durationSeconds', 'longform'], '最小が最大を超えている');
    if (d.compilation.min > d.compilation.max) flag(ctx, ['storyboard', 'durationSeconds', 'compilation'], '最小が最大を超えている');
    if (d.shorts.min > d.shorts.max) flag(ctx, ['storyboard', 'durationSeconds', 'shorts'], '最小が最大を超えている');
    if (!(d.shorts.min <= d.shorts.recommendedMin && d.shorts.recommendedMin <= d.shorts.recommendedMax && d.shorts.recommendedMax <= d.shorts.max)) {
      flag(ctx, ['storyboard', 'durationSeconds', 'shorts'], '推奨の範囲が許す範囲（min〜max）に収まっていない');
    }
    for (const k of Object.keys(v.cta.catalogs)) if (!v.cta.kindEnum.includes(k)) flag(ctx, ['cta', 'catalogs', k], `「${k}」が kindEnum に無い`);
  })
  .meta({ title: '動画パックの契約' });

// ---- 参考文献（config/reference-sources.json） ----------------------------------------------------------------

/** e-Gov 法令検索の法令 ID（例 327AC1000000180＝道路法） */
const EGOV_LAW_ID = /^[0-9]{3}[A-Z0-9]{2,}[0-9A-Z]+$/;

const ReferenceClass = z
  .object({
    label: z.string().min(1),
    verbatim: z.enum(['allowed', 'question-only', 'short-quote', 'forbidden']).describe('逐語転載の可否'),
    figureReuse: z.boolean().describe('図を流用してよいか'),
    transcriptPublic: z.boolean().nullable().describe('文字起こしを公開してよいか。null は原本ごとに決める'),
    citation: z.enum(['page', 'title-url', 'section', 'title', 'name']).describe('出典を書く粒度'),
    note: z.string().min(1),
  })
  .strict();

const ReferenceOrigin = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('drive'), vaultDir: z.string().min(1).describe('Drive vault の中のディレクトリ') }).strict(),
  z.object({ kind: z.literal('catalog'), catalog: repoPath('公的基準の catalog.json') }).strict(),
  z.object({ kind: z.literal('external'), url: z.url().optional().describe('公開元の URL') }).strict(),
  z.object({ kind: z.literal('none').describe('原本を持たない') }).strict(),
]);

const BookBundle = z
  .object({
    directory: z.string().min(1).describe('書籍バンドルのディレクトリ名'),
    transcriptDir: z.string().startsWith('content/sources/').describe('文字起こしの置き場（リポジトリ相対）'),
    renderProfile: z.looseObject({ mode: z.string().min(1).describe('ページ画像の作り方（pdfimages-auto-spread など）') }).describe('ページ画像・OCR の設定（作り方ごとに欄が違う）'),
    sourceFiles: z
      .array(z.looseObject({ order: z.number().int().positive().describe('並び順'), originalName: z.string().min(1).describe('原本の元のファイル名') }))
      .min(1)
      .describe('原本の PDF（巻ごと）'),
    ocrPending: z
      .union([
        z.object({ backlogId: z.string().regex(/^DN-\d{4}$/).describe('文字起こしの残りを追うカード（backlog に残っている間だけ有効）') }).strict(),
        z.object({ reason: z.string().min(1).describe('残りを文字起こししないと決めた理由') }).strict(),
      ])
      .optional()
      .describe('文字起こしの残り（complete・not-needed 以外のページ）を誰が追うか。残りがあるのに無いと check-reference-book-pages が止める'),
    coverageSiteDirs: z
      .array(z.string().regex(/^[a-z0-9-]+$/, '資格ディレクトリ'))
      .min(1)
      .optional()
      .describe('網羅の候補表（audit-reference-book-coverage）で比べるサイトの資格ディレクトリ（content/site/<dir>/）。sources にこの本を書いた記事の資格に足す'),
  })
  .strict();

const ReferenceSource = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'kebab-case').describe('参考文献の id。記事の frontmatter sources: はこの id で指す'),
    title: z.string().min(1),
    shortTitle: z.string().min(1).optional().describe('サイドバーの短い表示名'),
    shelf: z.string().min(1).optional().describe('教材一覧の棚'),
    class: z.string().min(1).describe('区分（classes のキー）。使い方の可否を決める'),
    origin: ReferenceOrigin,
    transcriptDir: z.string().startsWith('content/sources/').optional().describe('既存配置の文字起こしの置き場'),
    transcriptVaultDir: z.string().min(1).optional().describe('Drive vault に留める文字起こしの置き場'),
    bookBundle: BookBundle.optional(),
    vaultCopies: z
      .array(
        z
          .object({
            path: z.string().startsWith('原資料PDF/').describe('Drive vault の中のパス（台帳 drive-manifest に載っていること。版はファイル名が持つ）'),
          })
          .strict(),
      )
      .min(1)
      .optional()
      .describe('公開元から取得して Drive vault に置いた写し（白書など）。図の切り出し直しの原典候補になる'),
    appliesTo: z.array(z.string().startsWith('content/')).optional().describe('この原本から作った記事の glob。一致する記事は sources が必須'),
    aliases: z.record(z.string().min(1), z.string().min(1)).optional().describe('移行前の書名 → 正しい参照（id か id#詳細）'),
    officialTexts: z
      .array(
        z
          .object({
            text: z.string().min(30).describe('公的資料の文（定義など）を原文のまま。書籍も同じ文を載せ、言い換えられないもの'),
            note: z.string().min(1).optional(),
          })
          .strict(),
      )
      .min(1)
      .optional()
      .describe('書籍との逐語一致から差し引く公式の文章（DN-0617）。この資料を sources に挙げた記事にだけ効く。市販書籍には書かない'),
    egov: z
      .union([
        z.object({ lawId: z.string().regex(EGOV_LAW_ID, 'e-Gov の法令 ID').describe('e-Gov 法令検索の法令 ID（台帳 config.egov-laws の写しに条の一覧と改正の施行日がある）') }).strict(),
        z.object({ none: z.string().min(1).describe('e-Gov に単独の法令として無い理由（改正法の通称など）') }).strict(),
      ])
      .optional()
      .describe('法令（id が -act・-order・-rules か japan-constitution）の e-Gov の法令 ID。法令には必須（egov-laws が止める）'),
    notes: z.string().min(1).optional(),
  })
  .strict();

export const ConfigReferenceSources = z
  .object({
    schemaVersion: schemaVersion1,
    description: doc(),
    invariants: z.array(z.string().min(1)).min(1).describe('運用の約束（人が読む）'),
    classes: z.record(z.string().regex(/^[a-z0-9-]+$/), ReferenceClass).describe('区分ごとの扱い'),
    sources: z.array(ReferenceSource).min(1).superRefine(uniqueBy('id', 'id')),
  })
  .strict()
  .superRefine((v, ctx) => {
    v.sources.forEach((s, i) => {
      if (!(s.class in v.classes)) flag(ctx, ['sources', i, 'class'], `区分「${s.class}」が classes に無い`);
      if (s.officialTexts && v.classes[s.class]?.verbatim === 'forbidden') flag(ctx, ['sources', i, 'officialTexts'], '逐語禁止の区分の原本に公式の文章は置けない');
    });
  })
  .meta({ title: '参考文献の区分と扱い' });

// ---- サイト記事のシリーズ企画（config/content-series.json） ------------------------------------------------------
// 状態（公開・下書き・未着手）は持たない。記事の実体から scripts/lib/content-series.mjs が出す。中身の検査（根拠 id・記事の実在）も同じ lib。

const seriesArticlePath = z.string().regex(/^content\/site\/[a-z0-9-]+\/(?:[a-z0-9-]+\/article\.mdx|[a-z0-9-]+\.mdx)$/, '記事のパス（content/site/<資格>/<dir>/article.mdx か <資格>/<name>.mdx）');

const SeriesItem = z
  .object({
    id: z.string().regex(/^[A-Za-z0-9-]+$/).describe('シリーズ内の項目 id（A-5 など）'),
    title: z.string().min(1).describe('記事の題（仮題でよい）'),
    plan: z.enum(['new', 'strengthen', 'existing', 'excluded']).describe('新規・既存の補強・既存のまま・対象外'),
    paths: z.array(seriesArticlePath).optional().describe('この項目を担う記事。新規は書くと決めたパス（無くてよい）、既存・補強は必須'),
    links: z.array(seriesArticlePath).optional().describe('詳しい説明を任せる関連記事（教科書記事など）'),
    sources: z.array(z.string().regex(/^[a-z0-9][a-z0-9-]*(?:#.+)?$/)).optional().describe('根拠の参考文献 id（参考文献の台帳 reference-sources.json）'),
    wave: z.number().int().positive().optional().describe('何波目に書くか'),
    note: z.string().min(1).optional(),
    reason: z.string().min(1).optional().describe('対象外にした理由（plan=excluded のとき必須）'),
    visuals: z
      .array(
        z
          .object({
            kind: z.enum(['figure', 'photo']).describe('図（自作の SVG）か写真（AI で生成・gen-article-photo）'),
            subject: z.string().min(1).describe('何を見せるか'),
            figKey: z.string().regex(/^[a-z0-9-]+\/[^/]+\/img\/[^/.]+$/).optional().describe('置き場（<資格>/<記事>/img/<名前>・拡張子なし）。記事の場所が決まったら書く'),
            crop: z
              .object({ book: z.string().regex(/^[a-z0-9][a-z0-9-]*$/), id: z.string().min(1) })
              .strict()
              .optional()
              .describe('元にした本の切り出し図（書籍の台帳 book-manifest の crops の id）'),
            skip: z.string().min(1).optional().describe('切り出し図を使わないと決めた理由（crop と組で書く）'),
          })
          .strict(),
      )
      .optional()
      .describe('図・写真の計画。状態は画像の実体と出所の台帳・AI 画像の台帳から出す'),
  })
  .strict();

const ContentSeries = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/).describe('シリーズの id。バックログのカードの本文に書くと管理画面がつなぐ'),
    title: z.string().min(1),
    audience: z.string().min(1).describe('読者'),
    area: z.enum(['practice', 'exam', 'standards', 'topics']).describe('記事を置く公開領域（04_情報アーキテクチャ）'),
    policy: z.string().startsWith('docs/').describe('判断の記録（置き場・根拠資料の扱い・着手の条件）'),
    gate: z.string().min(1).optional().describe('着手の条件（満たすまで新規記事を書かない）'),
    entry: z
      .object({
        hubItem: z.string().min(1).optional().describe('入口のハブ記事にする項目 id'),
        curriculum: z.string().regex(/^[a-z0-9-]+:[a-z0-9-]+$/).optional().describe('入口にする工種別ノートのブロック（資格:ブロック id。新しいブロックでもよい）'),
      })
      .strict()
      .optional(),
    sections: z
      .array(z.object({ title: z.string().min(1), items: z.array(SeriesItem).min(1) }).strict())
      .min(1),
  })
  .strict();

const basisValue = z.union([
  z.string().regex(/^[a-z0-9-]+\/[A-Za-z0-9-]+$/).describe('シリーズ id/項目 id'),
  z.object({ article: seriesArticlePath.describe('シリーズの外の記事で使う') }).strict(),
  z.object({
    excluded: z.string().min(1).describe('使わない理由'),
    revisit: z.literal(true).optional().describe('当時のサイトの範囲の外として使わなかった項目。シリーズを作るときに判定し直す候補（目次・索引・重複・過去問など記事にしないものには付けない）'),
  }).strict(),
]);

/** 書籍の全項目の割り当て（config/content-series-basis.json）。項目 id は Drive の候補表の id で、見出しは持たない */
export const ConfigContentSeriesBasis = z
  .object({
    schemaVersion: schemaVersion1,
    description: doc(),
    books: z.record(
      z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
      z
        .object({
          units: z.record(z.string().regex(/^u\d{4}$/), basisValue),
          pages: z
            .record(z.string().regex(/^u\d{4}$/), z.array(z.string().regex(/^p\d{4}$/)))
            .describe('項目 → 本の頁（book-manifest の pages の id）。図・写真はこの頁から切り出すので、章と図をつなぐ'),
        })
        .strict(),
    ),
  })
  .strict()
  .meta({ title: '書籍の全項目の割り当て' });

/** サイト記事のシリーズ企画の台帳。サイト記事の企画の正本（todo-standards §1-2） */
export const ConfigContentSeries = z
  .object({
    schemaVersion: schemaVersion1,
    description: doc(),
    series: z.array(ContentSeries).min(1).superRefine(uniqueBy('id', 'シリーズの id')),
  })
  .strict()
  .meta({ title: 'サイト記事のシリーズ企画' });

const kebabId = (what) => z.string().regex(/^[a-z0-9-]+$/).describe(what);
const PracticeHandbook = z
  .object({
    id: kebabId('手引きの id'),
    slug: kebabId('手引きの URL（/practice/<slug>）'),
    published: z.boolean().describe('公開するか。false の間は公開画面のどこにも出ない'),
    title: z.string().min(1).describe('手引きの名前'),
    seoTitle: z.string().min(1).describe('検索結果の題'),
    lead: z.string().min(1).describe('手引きのトップの説明'),
    topic: kebabId('つなぐ横断テーマの slug'),
    chapters: z.array(z
      .object({
        id: kebabId('章の id'),
        title: z.string().min(1).describe('章の題'),
        summary: z.string().min(1).describe('章の説明'),
        slugs: z.array(kebabId('実務記事の slug')).min(1).describe('章の記事（読む順）'),
        laws: z.array(kebabId('法令ページの slug')).optional().describe('章の終わりに出す法令'),
        drills: z.array(kebabId('演習記事の slug')).optional().describe('章の終わりに出す演習'),
      })
      .strict()).min(1).superRefine(uniqueBy('id', '章の id')),
  })
  .strict();

/** 実務の手引きと、実務トップの棚（config/practice-handbooks.json）。読み手は src/lib/practice-handbook.ts */
export const ConfigPracticeHandbooks = z
  .object({
    schemaVersion: schemaVersion1,
    description: doc(),
    handbooks: z.array(PracticeHandbook).min(1).superRefine(uniqueBy('id', '手引きの id')),
    shelves: z
      .object({
        published: z.boolean().describe('棚を公開するか。false の間は従来の並び'),
        items: z.array(z
          .object({
            id: kebabId('棚の id'),
            title: z.string().min(1).describe('棚の名前'),
            description: z.string().min(1).describe('棚の説明'),
            handbooks: z.array(kebabId('手引きの id')).optional().describe('棚の先頭に出す手引き'),
            blocks: z.array(kebabId('カリキュラムの区分の id')).min(1).describe('棚に並べる区分'),
          })
          .strict()).min(1).superRefine(uniqueBy('id', '棚の id')),
      })
      .strict()
      .describe('実務トップの棚'),
  })
  .strict()
  .meta({ title: '実務の手引きと棚' });

// ---- YouTube の動画の型 --------------------------------------------------------------------

const youtubeFormat = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/).describe('型の id（kebab-case）'),
    label: z.string().min(1).describe('型の名前'),
    status: z.enum(['active', 'trial', 'proposed', 'paused', 'rejected']).describe('採否の状態（active 公開中・trial 試作・proposed 未承認の提案・paused 止めた・rejected やらない）'),
    role: z.enum(['発見', '理解', '送客']).describe('ファネルでの役割'),
    lengthMinutes: z.object({ min: z.number().positive().describe('最短（分）'), max: z.number().positive().describe('最長（分）') }).strict().refine((r) => r.min <= r.max, '最短が最長を超えている').describe('尺の目安（分）'),
    ctaKinds: z.array(z.string().min(1)).describe('主CTA の種類（台帳 config.video-content の cta.kindEnum）。Shorts のように関連動画で送る型は空'),
    producedBy: z.string().min(1).describe('作り方（レンダラー・未実装ならその旨）'),
    packIds: z.array(z.string().min(1)).optional().describe('この型で作った動画パックの packId（試作・置き換えの対象）'),
    evidence: z.array(repoPath('根拠の文書')).describe('採否の根拠'),
    decision: z.string().regex(/^DN-\d{4}$/).nullable().describe('採否を決める backlog カード。未起票なら null'),
    note: z.string().describe('現状の数字と次の判断'),
  })
  .strict();

/** YouTube の動画の型と採否・自社チャンネル（config/youtube-formats.json）。読み手は youtube-own-metrics・scout-youtube-competitors */
export const ConfigYoutubeFormats = z
  .object({
    _doc: doc(),
    schemaVersion: schemaVersion1,
    updated: jstDate('最終更新日'),
    description: doc(),
    channel: z
      .object({
        id: z.string().regex(/^UC[A-Za-z0-9_-]{22}$/).describe('自社チャンネルの ID（UC…）'),
        handle: z.string().regex(/^@/).describe('自社チャンネルのハンドル（@…）'),
        title: z.string().min(1).describe('チャンネル名'),
      })
      .strict()
      .describe('自社チャンネル'),
    titleSignals: z.array(z.string().min(1)).min(1).describe('題名で型・題材を見分ける語。取得スクリプトが語ごとの再生中央値を集計する'),
    formats: z.array(youtubeFormat).min(1).superRefine(uniqueBy('id', 'id')).describe('動画の型'),
  })
  .strict()
  .meta({ title: 'YouTube の動画の型' });

/** ショートの型と、表紙・題名・冒頭のコピーで使ってよい線（config/youtube-shorts-formats.json・2026-11-11）。読み手は shorts-factory・yt-shorts-publisher-qa */
const SHORT_ANGLES = ['conclusion', 'reason', 'experience', 'counter', 'number', 'howto'];
export const ConfigYoutubeShortsFormats = z
  .object({
    _doc: doc(),
    schemaVersion: schemaVersion1,
    updated: jstDate('最終更新日'),
    description: doc(),
    roles: z.object({ longform: z.string().min(1), short: z.string().min(1) }).strict().describe('通常動画とショートの役割の分担'),
    rules: z
      .object({
        hookMaxChars: z.number().int().positive(), hook: z.string().min(1), end: z.string().min(1),
        narration: z.string().min(1), oneShort: z.string().min(1), cover: z.string().min(1), variety: z.string().min(1), cta: z.string().min(1),
      })
      .strict()
      .describe('全部の型に共通の決まり'),
    types: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-z0-9-]+$/), label: z.string().min(1),
            angle: z.enum(SHORT_ANGLES).describe('content-angle-policy の切り口'),
            fits: z.string().min(1).describe('向く通常動画'), hook: z.string().min(1), body: z.string().min(1), end: z.string().min(1),
            beats: z.object({ min: z.number().int().min(1), max: z.number().int().min(1) }).strict(),
            cover: z.object({ headline: z.string().min(1).describe('表紙の見出しの形'), visual: z.string().min(1).describe('表紙の生成指示に入れる図の形') }).strict(),
          })
          .strict(),
      )
      .min(1)
      .superRefine(uniqueBy('id', 'id')),
    hookForms: z
      .array(z.object({ id: z.string().regex(/^[a-z0-9-]+$/), label: z.string().min(1), pattern: z.string().min(1).describe('冒頭の一文の末尾を見分ける正規表現') }).strict())
      .min(1)
      .superRefine(uniqueBy('id', 'id'))
      .describe('冒頭の一文の形。上から順に当てて最初に合った形とする。同じ枠で半分を超えて同じ形にしない'),
    gestures: z
      .array(z.object({ id: z.string().regex(/^[a-z0-9-]+$/), label: z.string().min(1), pose: z.string().min(1).describe('表紙の生成指示に入れる先生の手と体の形') }).strict())
      .min(2)
      .superRefine(uniqueBy('id', 'id'))
      .describe('表紙の先生の仕草。各ショートが gesture で 1 つ選び、同じ枠で半分を超えて同じにしない'),
    copy: z
      .array(z.object({ id: z.string().regex(/^[a-z0-9-]+$/), label: z.string().min(1), allowed: z.string().min(1), forbidden: z.string().min(1) }).strict())
      .min(1)
      .superRefine(uniqueBy('id', 'id'))
      .describe('コピーの技法と使ってよい線'),
  })
  .strict()
  .meta({ title: 'YouTube ショートの型' });

// ---- e-Gov の法令（config/egov-laws.json） -------------------------------------------------------------------

export const ConfigEgovLaws = z
  .object({
    schemaVersion: schemaVersion1,
    description: doc(),
    fetchedAt: utcTime('e-Gov 法令 API から取り直した時刻'),
    laws: z
      .record(
        z.string().regex(EGOV_LAW_ID, 'e-Gov の法令 ID'),
        z
          .object({
            title: z.string().min(1).describe('法令名（e-Gov の現行の題名）'),
            lawNum: z.string().min(1).describe('法令番号（昭和二十七年法律第百八十号 など）'),
            enforced: jstDate('取り直した時点の最新の改正の施行日').nullable(),
            articles: z.array(z.string().regex(/^\d+(?:_\d+)*(?::\d+(?:_\d+)*)?$/, '条の番号（第32条の2 は 32_2・削除された条の範囲は 39:41）')).describe('本則の条の番号。リンクの #Mp-At_<番号> が実在するかを見る'),
          })
          .strict(),
      )
      .describe('記事がリンクする法令と、参考文献の台帳が指す法令'),
  })
  .strict();

/**
 * 国の計画・施策・審議会の台帳（制度の地図・DN-0731 の続き）。分野・立場のテーマのページと法令ページに、根拠法とセットで出す。
 * 中身は一次資料（所管の公式ページ）で確かめたものだけ。checkedAt が古いものは report-taxonomy-wiring が要確認に出す。
 */
export const ConfigPolicyRegistry = z
  .object({
    schemaVersion: schemaVersion1,
    description: doc(),
    policies: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'kebab-case の英語 id'),
            kind: z.enum(['council', 'plan', 'policy']).describe('council＝審議会とその答申・建議／plan＝閣議決定・法定の計画／policy＝施策・制度の運用'),
            title: z.string().min(1).describe('正式名称（一次資料の表記どおり）'),
            shortTitle: z.string().min(1).max(30).describe('画面に出す短い名前'),
            owner: z.string().min(1).describe('所管・策定主体'),
            decidedAt: z.string().regex(/^\d{4}-\d{2}(?:-\d{2})?$/, 'YYYY-MM-DD か YYYY-MM').describe('策定・決定・答申の日'),
            period: z.string().min(1).optional().describe('計画期間'),
            basisLaws: z.array(z.string().regex(EGOV_LAW_ID, 'e-Gov の法令 ID')).describe('根拠法（e-Gov の法令の写し config.egov-laws にある法令だけ）'),
            basisLawTitles: z.array(z.string().min(1)).optional().describe('根拠法の名前（写しに無い法令も名前で書く）'),
            topics: z.array(z.string().min(1)).min(1).describe('関わる横断テーマ（src/config/topics.json の slug）'),
            summary: z.string().min(20).describe('何を決めた・何を目指すか（2〜3 文。数値は一次資料にあるものだけ）'),
            url: z.string().url().startsWith('https://').describe('一次資料の URL'),
            checkedAt: jstDate('一次資料で確かめた日'),
          })
          .strict(),
      )
      .superRefine(uniqueBy('id', '計画・施策')),
  })
  .strict();

/** Instagram の「現場の実務」系列を投稿待ちへ自動で入れる方針（config/ig-genba-reels.json）。読み手は scripts/instagram/genba-reel.mjs */
export const ConfigIgGenbaReels = z.object({
  schemaVersion: z.literal(1),
  enabled: z.boolean().describe('false の間は投稿待ちに入れない'),
  decidedBy: z.string().min(1),
  slot: z.string().min(1).describe('年間の枠（config.channel-annual-plan の instagram）'),
  startOn: z.iso.date().describe('最初の投稿日の下限（JST）'),
  weekday: z.number().int().min(0).max(6).describe('投稿予定の曜日（0 = 日）。Muse が下書きを出す月曜の後にする'),
  timeJst: z.string().regex(/^\d{2}:\d{2}$/),
  leadDays: z.number().int().min(3).describe('投稿日の何日前から投稿待ちに入れてよいか'),
  trialCount: z.number().int().positive().describe('この本数を出したら止まる'),
  continueRule: z.object({
    afterPosted: z.number().int().positive().describe('この本数を出したら数字を見る'),
    minWeeks: z.number().int().positive().describe('判定に要る GA4 の週の数'),
    minWeeklyUsers: z.number().min(0).describe('Instagram からサイトに来た人（GA4・日本）の週平均の下限。届かなければ止まる'),
  }).strict(),
  waitWarnDays: z.number().int().positive().describe('予定日からこの日数を過ぎても投稿されなければ知らせる'),
  items: z.array(z.string().regex(/^genba-[a-z0-9-]+$/)).min(1).superRefine(uniqueBy((x) => x, '台本')).describe('出す順の台本の id'),
}).strict();

/** 通常動画を人の承認なしで予約へ進める方針と関門の閾値（config/video-auto-publish.json）。読み手は video-publish-gate */
export const ConfigVideoAutoPublish = z.object({
  schemaVersion: z.literal(1),
  enabled: z.boolean(),
  decidedBy: z.string().min(1),
  scope: z.object({ channel: z.literal('youtube'), format: z.literal('longform') }).strict(),
  minQaAvg: z.number(),
  maxBlocks: z.number().int(),
  minLeadHours: z.number(),
  slot: z.object({ timesJst: z.array(z.string().regex(/^\d{2}:\d{2}$/)).min(1).describe('通常動画の公開の時刻（JST・早い順）'), maxPerDay: z.number().int().positive() }).strict()
    .refine((x) => x.maxPerDay <= x.timesJst.length, '1 日の本数が時刻の数を超える'),
  shorts: z.object({
    autoApprove: z.boolean().describe('関門（画面確認・音声・画像の判定・在庫）を通ったショートを方針で承認する'),
    timesJst: z.array(z.string().regex(/^\d{2}:\d{2}$/)).min(1).describe('ショートの公開の時刻（JST・早い順）'),
    maxPerDay: z.number().int().positive(),
    decidedBy: z.string().min(1),
  }).strict(),
  maxPublishPerDay: z.number().int().positive().describe('通常動画とショートを合わせた 1 日の公開の上限'),
  hold: z.array(z.object({ pack: z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/), reason: z.string().min(1), card: z.string().regex(/^DN-\d{4}$/) }).strict()).describe('毎日の予約で出さない作品（直すまでの保留）。直したら行を消す'),
  release: z.object({
    decidedBy: z.string().min(1),
    packs: z.array(z.object({
      pack: z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/),
      decidedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('運営者が出すと決めた日（JST）'),
      notBefore: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().describe('この日より前に公開しない（JST）。null は最初の空き枠'),
      note: z.string().min(1).describe('運営者の言葉か、出す理由'),
    }).strict()).superRefine(uniqueBy((r) => r.pack, '出すと決めた作品')),
    shorts: z.array(z.object({
      pack: z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/).describe('ショートを出すと決めた作品。その作品の在庫のショートを、親の通常動画が予約・公開に進んでから順に出す'),
      decidedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('運営者が出すと決めた日（JST）'),
      note: z.string().min(1).describe('運営者の言葉か、出す理由'),
    }).strict()).superRefine(uniqueBy((r) => r.pack, 'ショートを出すと決めた作品')),
  }).strict().describe('運営者が出すと決めた通常動画（packs）とショート（shorts）。ここに無い完成品は保管のまま予約しない（scripts/lib/video-stock.mjs）。公開・投稿が済んだら行を消す'),
  uploadPriority: z.enum(['longform', 'balanced']).describe('投稿の割当の配り方。longform＝在庫の通常動画が尽きるまで割当を全部通常動画に使う（先の日付の予約を早く埋める・2026-11-12 運営者の決定）、balanced＝通常動画は 1 日 slot.maxPerDay 本まで'),
  retireSuperseded: z.object({
    enabled: z.boolean().describe('改訂版が予約・公開へ進んだ旧通常動画（まだ非公開）の行を、方針で superseded として止める（video-factory retire-superseded）'),
    decidedBy: z.string().min(1),
  }).strict().optional(),
  metadataRepair: z.object({
    enabled: z.boolean().describe('公開済み動画の概要欄の行の並べ替えを、機械の検査とエージェントの監査で承認する（registry auto-approve-metadata・lib/youtube-metadata-repair.mjs）'),
    decidedBy: z.string().min(1),
  }).strict().optional(),
  audio: z.object({ model: z.string().min(1), language: z.string().min(1), minSimilarity: z.number(), minSceneSimilarity: z.number(), maxTokenMisreads: z.number().int().min(0).nullable(), minMaxVolumeDb: z.number(), maxMaxVolumeDb: z.number(), maxDurationGapSec: z.number() }).strict(),
}).strict();
