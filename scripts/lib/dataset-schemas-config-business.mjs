/**
 * dataset-schemas-config-business.mjs — 設定（config/）の型（zod）。dataset-schemas.mjs が export * で束ね、台帳（datasets.mjs）の schema が名前で引く。
 * 型を足す約束は dataset-schemas.mjs の先頭。部品は dataset-schema-parts.mjs。
 *
 * 事業・試験・商品の設定（人が手で書く正本）。基本は .strict()（誤記の欄を止める）。メモ・説明用の欄（_doc・_note など）は
 * 実データどおり書き、読み手が自由な欄として扱う塊だけ record／catchall にする。ファイル間の整合（資格 id の実在・商品 id の実在）は
 * 既存の check-*（check-exam-calendar・check-qualification-market・check-magazine-membership ほか）に残し、型は形と 1 ファイル内の不変条件だけを持つ。
 */
import { z } from 'zod';
import { jstDate, month, yen, flag, uniqueBy, BUSINESS_CHANNELS, METRIC_SUPPLIES } from './dataset-schema-parts.mjs';
import { KINDLE_STATUSES, KINDLE_PLAN_ACTIONS } from './kindle-catalog.mjs';
import { loneEntities } from './competitor-entities.mjs';

/** 資格・ファミリー・テーマなどの id（英小文字・数字・ハイフン） */
const QID = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, '英小文字・数字・ハイフンだけ');
const text = z.string().min(1);
const url = z.url();
const strList = z.array(text);

// ---- 事業方針（config/business-direction.json） ----------------------------------------------

const DIRECTION_STAGES = ['集客', '学習', '送客', '販売', '運営', '品質'];
const DIRECTION_CHANNELS = BUSINESS_CHANNELS;
const DIRECTION_UNITS = ['人', '回', '件', '円', '分', '人日', '%'];

/** 事業方針（重点資格・北極星・指標の定義・レビュー周期）。判定（資格 id の重複・appliesTo の実在）は scripts/lib/business-direction.mjs の direction() が見る */
export const ConfigBusinessDirection = z
  .object({
    schemaVersion: z.literal(1),
    effectiveDate: jstDate('方針の発効日'),
    objective: text.describe('事業の目的'),
    positioning: text.describe('提供価値の 1 文'),
    qualifications: z
      .array(
        z
          .object({
            id: QID.describe('資格 id（qualification-registry.json）'),
            audience: text.describe('想定する受験者'),
            promise: text.describe('学習者に約束する体験'),
            journey: strList.min(1).describe('学習段階の並び'),
            offer: text.describe('提供する商品・サービス'),
          })
          .strict(),
      )
      .min(1)
      .describe('重点資格。名前は qualification-registry.json から引き、ここに写さない'),
    northStar: z
      .object({
        current: z.string().min(1).describe('事業の頂点指標の id（metrics[].id）'),
        role: text,
        candidate: text.describe('将来の頂点指標の候補'),
        readiness: text.describe('候補へ置き換える条件'),
      })
      .strict(),
    review: z
      .object({
        weekly: text.describe('週次レビューの対象期間'),
        monthly: text.describe('月次レビューの対象期間'),
        timezone: z.literal('Asia/Tokyo'),
      })
      .strict(),
    metrics: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-z][A-Za-z0-9]*$/, 'camelCase'),
            stage: z.enum(DIRECTION_STAGES).describe('ファネルの段階'),
            label: text,
            unit: z.enum(DIRECTION_UNITS),
            definition: text.describe('指標の定義（何を数え、何と区別するか）'),
            dataSource: z
              .object({
                report: z.string().min(1).optional().describe('週次レポートの種類（metric-reports.mjs の REPORT_KINDS）'),
                dataset: z.string().min(1).optional().describe('時系列の台帳 id（datasets.mjs）'),
                rows: z.string().min(1).optional().describe('dataset の行の配列のキー'),
                match: z.object({ key: z.string().min(1), value: z.string().min(1) }).strict().optional().describe('行を絞る列と値'),
                campaigns: z.enum(['video-packs', 'x-campaigns']).optional().describe('utm_campaign の集合で行を絞る'),
                field: z.string().min(1).describe('数える列'),
              })
              .strict()
              .refine((s) => Boolean(s.report) !== Boolean(s.dataset), 'report か dataset のどちらか 1 つ')
              .optional()
              .describe('計測の取得元。状態はここから実データで判定する（scripts/lib/metric-status.mjs）。無ければ未計測'),
            channel: z.enum(DIRECTION_CHANNELS).describe('取得元'),
            supply: z.enum(METRIC_SUPPLIES).describe('誰が値を入れるか（ci＝GitHub Actions の定期取得・mac＝土曜の Mac 収集・human＝人が記録・none＝取得しないと決めた）。欠測の理由の表示に使う（business-direction.mjs の buildReport）'),
            appliesTo: z.array(z.string().min(1)).min(1).optional().describe('計測する範囲（all か資格 id）。無ければ全資格が対象'),
          })
          .strict(),
      )
      .min(1),
    rules: strList.min(1).describe('事業判断の規則（数や順位を成果にしない等）'),
  })
  .strict()
  .meta({ title: '事業方針' });

// ---- 出題形式（config/exam-formats.json） ----------------------------------------------------

/** 照合記録。self は主担当が公式原文を読んで照合・agent は調査担当の読み取りだけ */
const verification = z
  .object({
    checkedAt: jstDate('照合日'),
    checkedBy: z.enum(['self', 'agent']),
    unresolved: strList.describe('こちらが確認できていない事項'),
    pending: strList.describe('公式が未発表の事項'),
    notPublished: strList.describe('公式が公表していない事項'),
    viaArchive: strList.optional().describe('公式から削除済みでアーカイブ経由で確認した事項'),
  })
  .strict();

const FORMAT_TYPES = ['mcq', 'written', 'experience', 'essay', 'oral', 'practical'];
const STAGE_KEYS = ['first', 'second', 'written', 'oral', 'practical'];
const PAST_EXAM_LEVELS = ['public', 'partial', 'none', 'unknown'];
const vocab = (keys) => z.object(Object.fromEntries(keys.map((k) => [k, text]))).strict();

/** 試験区分・出題形式・過去問の公開範囲。語彙（formatTypes・stageKeys・pastExamLevels）と資格 id の照合・公開を主張する区分の出典 URL は check-exam-calendar（qualification-registry.mjs）が見る */
export const ConfigExamFormats = z
  .object({
    schemaVersion: z.literal(1),
    verifiedAt: jstDate('最終照合日'),
    policy: text,
    formatTypes: vocab(FORMAT_TYPES).describe('答案の形式の語彙（stages[].types の値）'),
    _formatTypes: text,
    stageKeys: vocab(STAGE_KEYS).describe('試験区分の語彙（stages[].key の値）'),
    pastExamLevels: vocab(PAST_EXAM_LEVELS).describe('過去問の公開範囲の語彙'),
    exams: z.record(
      QID,
      z
        .object({
          stages: z
            .array(
              z
                .object({
                  key: z.enum(STAGE_KEYS),
                  label: text,
                  shortLabel: text.optional(),
                  types: z.array(z.enum(FORMAT_TYPES)).min(1),
                  detail: text,
                })
                .strict(),
            )
            .min(1)
            .describe('試験区分。商品ラインナップ（product-lineup.mjs）もここから区分を読む'),
          pastExams: z
            .object({
              questions: z.enum(PAST_EXAM_LEVELS).describe('問題の公開範囲'),
              answers: z.enum(PAST_EXAM_LEVELS).describe('解答の公開範囲'),
              note: text,
              source: z.union([z.literal(''), url]).describe('公開を確かめた公式 URL（公開・一部公開と書くときは必須。判定は check-exam-calendar）'),
            })
            .strict(),
          verification,
        })
        .strict(),
    ),
  })
  .strict()
  .meta({ title: '出題形式' });

// ---- 受験者数・合格率（config/exam-stats.json） -----------------------------------------------

const personCount = z.number().int().min(0).nullable();
/** 統計の 1 行（区分・部門・全体）。未公表の欄は null。合格率は対受験者の % で、倍率は competitionRatio へ（合格率と合格者÷受験者の一致は check-exam-calendar が見る） */
const statRow = z
  .object({
    label: text.optional(),
    examId: QID.optional().describe('部門別表の行が指す資格 id'),
    applicants: personCount.optional().describe('受験申込者（人）'),
    plannedExaminees: personCount.optional().describe('結果表の受検予定者数（申込者数とは別の公表値）'),
    examinees: personCount.optional().describe('受験者（人）'),
    passers: personCount.optional().describe('合格者（人）'),
    writtenPassers: personCount.optional().describe('筆記合格者（人・技術士第二次）'),
    passRate: z.number().min(0).max(100).nullable().optional().describe('対受験者合格率（%）。採用試験は null'),
    competitionRatio: z.number().min(0).optional().describe('倍率（採用試験）'),
    competitionRatioBasis: text.optional().describe('倍率の分母・分子の定義'),
  })
  .strict();
const statStages = z.record(text, statRow).describe('区分別の行（キーは first・second・firstEarly・firstLate・final など）');
const fiscalYear = z.number().int().min(2000);
const PE_STAGES = ['final', 'written'];

const statLatest = z
  .object({
    year: z.string().regex(/^[RH]\d+$/, '和暦（R7 など）'),
    fiscalYear,
    stage: z.enum(PE_STAGES).optional().describe('技術士第二次: final=筆記+口頭の最終合格・written=筆記のみ'),
    stages: statStages.optional(),
    annualTotalExaminees: personCount.optional().describe('のべ受検者数（2 級土木）'),
    applicants: personCount.optional(),
    examinees: personCount.optional(),
    passers: personCount.optional(),
    writtenPassers: personCount.optional(),
    passRate: z.number().min(0).max(100).nullable().optional(),
    note: text.optional(),
    divisions: z.record(text, statRow).optional().describe('技術部門別の行（技術士第一次）'),
    source: url.optional().describe('この年度だけの出典'),
  })
  .strict();

const statHistoryRow = z
  .object({
    year: z.string().regex(/^[RH]\d+$/, '和暦（R6 など）'),
    fiscalYear,
    annualTotalExaminees: personCount.optional(),
    stages: statStages.optional(),
    applicants: personCount.optional(),
    examinees: personCount.optional(),
    passers: personCount.optional(),
    passRate: z.number().min(0).max(100).nullable().optional(),
    divisions: z.record(text, statRow).optional(),
    source: url.optional(),
  })
  .strict();

const peYearTable = z
  .object({
    fiscalYear,
    stage: z.enum(PE_STAGES),
    stageLabel: text,
    totals: z.object({ all21: statRow, excludingCem20: statRow }).strict().describe('全 21 部門と、総合技術監理を除く 20 部門の合計'),
    source: url.optional(),
    divisions: z.record(text, statRow).describe('技術部門ごとの行（キーは部門名）'),
  })
  .strict();

/** 受験者数・合格者数・合格率の正本。未確認の資格は latest を null にして note に理由を書く（判定は check-exam-calendar） */
export const ConfigExamStats = z
  .object({
    schemaVersion: z.literal(1),
    verifiedAt: jstDate('最終照合日'),
    policy: text,
    conventions: z.record(text, text).describe('数え方の約束（合格率の分母・段階・単位・未確認の扱い）'),
    peSecondaryDivisions: z
      .object({
        label: text,
        issuer: text,
        sources: z.record(text, url),
        note: text,
      })
      .catchall(peYearTable)
      .describe('技術士第二次の技術部門別の表。年度のキー（R6・R7 ...）ごとに表を持つ'),
    exams: z.record(
      QID,
      z
        .object({
          label: text,
          issuer: text,
          source: url.describe('公式の発表ページ'),
          latest: statLatest.nullable().describe('直近の年度の数値。公式が公表していない資格は null（理由は note）'),
          history: z
            .union([z.array(statHistoryRow), z.record(z.string().regex(/^\d{4}$/), statRow)])
            .optional()
            .describe('過去の年度。配列（年度の行）か、西暦をキーにした辞書'),
          note: text.optional(),
          sources: z.record(text, url).optional().describe('区分別の出典'),
          divisionRef: z.string().regex(/^[A-Za-z]+\.\S+$/, '表.部門名（peSecondaryDivisions.建設 など）').optional().describe('部門別の表の行を指す。同じ年度・段階の値は表と一致する（check-exam-calendar）'),
          verification,
        })
        .strict(),
    ),
  })
  .strict()
  .meta({ title: '受験者数・合格率' });

// ---- 市場スキャン（config/market-scan.json） --------------------------------------------------

const positiveInt = z.number().int().min(1);

/** 資格ごとの市場（競合の混み具合）を取る検索語と閾値。資格 id の実在・見送り以外の全資格に検索語がある・閾値の大小は check-qualification-market が見る */
export const ConfigMarketScan = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    results: z.object({ youtube: positiveInt, note: positiveInt }).strict().describe('検索 1 回で見る上位の件数'),
    _titleMatch: text,
    _density: text,
    density: z
      .object({
        bands: z.object({ low: positiveInt, mid: positiveInt, high: positiveInt }).strict().describe('強い売り手の数の区切り（low ≤ mid ≤ high）'),
        youtube: z.object({ strongViews: positiveInt.describe('強いとみなす動画の再生数') }).strict(),
        coconala: z.object({ strongReviews: positiveInt.describe('強いとみなすサービスの評価件数') }).strict(),
      })
      .strict(),
    queries: z.record(
      QID,
      z
        .object({
          keywords: strList.min(1).describe('YouTube・note で検索する語'),
          probeKeywords: strList.optional().describe('立ち位置の主張を確かめる語。混み具合の判定には入れない'),
          titleMatch: text.optional().describe('その資格のものとみなすタイトルの正規表現（NFKC で半角にそろえて照合）'),
          coconala: strList.min(1).describe('ココナラで検索する語'),
        })
        .strict(),
    ),
  })
  .strict()
  .meta({ title: '市場スキャンの設定' });

// ---- 競合の追跡リスト（config/competitors.json） ---------------------------------------------

const competitorSlot = z
  .object({
    _note: text,
    competitors: z
      .array(
        z
          .object({
            handle: text.describe('取得元での識別子（note・X・Instagram はハンドル、ココナラはユーザー id、YouTube はチャンネル id）'),
            label: text,
            exams: z.array(QID).min(1).describe('競合する資格 id（qualification-registry.json）'),
            note: text.describe('性格（何者か・導線・同一主体）だけを書く。価格・件数・日付などの観測値は data/ の実測へ（tests/competitors-notes.test.mjs）'),
            entity: z
              .string()
              .regex(/^[a-z0-9-]+$/, '小文字・数字・ハイフン')
              .optional()
              .describe('同じ相手がチャネルをまたぐときに各行へ同じ値を書く（scripts/lib/competitor-entities.mjs が束ねる）。単独の相手には書かない'),
          })
          .strict(),
      )
      .superRefine(uniqueBy('handle')),
  })
  .strict();

/** 競合の追跡リスト。取得元（note・ココナラ・Instagram・X・YouTube）の枠ごとに handle・label・exams・note を持つ */
export const ConfigCompetitors = z
  .object({
    schemaVersion: z.literal(1),
    _note: text,
    note: competitorSlot,
    coconala: competitorSlot,
    instagram: competitorSlot,
    x: competitorSlot,
    youtube: competitorSlot,
    courses: competitorSlot.describe('講座の企業。観測は台帳 courses.competitors'),
  })
  .strict()
  .superRefine((c, ctx) => {
    for (const id of loneEntities(c)) flag(ctx, [], `entity ${id} が 1 行にしか無い（束ねる相手が無い。付け忘れか綴り違い）`);
  })
  .meta({ title: '競合の追跡リスト' });

// ---- 資格ごとの競合の立ち位置（config/competitor-positions.json） --------------------------------

const rivalChannel = z.enum(['youtube', 'note', 'coconala', 'x', 'instagram', 'courses']);
const positionText = text.describe('件数・金額・再生数を書かない。数字は取得物から読む');
const repoFileRef = z.string().regex(/^[^\s:]+(:\d+)?$/, 'リポジトリの相対パス（:行番号は任意）');
const rivalRef = z.object({ channel: rivalChannel, handle: text.describe('追跡リストの handle') }).strict();

const positionProbe = z
  .object({
    claim: text.describe('確かめる主張'),
    exam: QID,
    channel: z.enum(['youtube', 'note']).describe('市場の検索の取得元'),
    match: text.describe('題名の正規表現（NFKC 後）。資格の題名の条件は market-scan の titleMatch が先にかかる'),
    paidOnly: z.boolean().optional().describe('note の有料だけを数える'),
    max: z.number().int().nonnegative().describe('この件数を超えたら主張が崩れた扱い'),
  })
  .strict();

const positionStance = z
  .object({
    id: QID,
    stage: text.describe('学習の段階'),
    text: positionText.describe('取る立ち位置'),
    why: positionText.describe('そこを取る理由'),
    state: z.enum(['seen', 'inferred', 'untested']).describe('seen＝データで確認・inferred＝推定・untested＝未検証'),
    channels: z.array(z.enum(['youtube', 'x', 'instagram', 'note', 'coconala', 'site', 'kindle', 'email'])).min(1),
    evidence: z.array(repoFileRef).describe('根拠の文書'),
    probes: z.array(positionProbe).describe('空き・不在の主張を市場の検索で確かめる。空きの主張には必須'),
  })
  .strict();

const competitorPosition = z
  .object({
    id: QID,
    topic: text.optional().describe('資格に結び付かない立ち位置の名前。exams を空にする'),
    exams: z.array(QID).describe('資格 id。名前は qualification-registry から読む。試験の外は空'),
    reviewedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('取得物を読んで分析した日'),
    read: z.array(repoFileRef).min(1).describe('分析で読んだ文書。読んでいないものは書かない'),
    summary: positionText,
    rivals: z
      .array(rivalRef.extend({ holds: positionText.describe('押さえている所') }).strict())
      .min(1),
    dismissed: z
      .array(
        z
          .object({ channel: rivalChannel, handle: text, label: text, why: positionText.describe('市場の検索で目立つが競合と見ない理由') })
          .strict(),
      )
      .describe('検索で目立つが分析から外す相手'),
    avoid: z
      .array(
        z
          .object({
            id: QID,
            text: positionText,
            why: positionText,
            rivals: z.array(rivalRef),
            formats: z.array(text).describe('この所に当たる型の id。年間の枠で使うと止まる'),
          })
          .strict(),
      )
      .describe('勝負しない所'),
    stances: z.array(positionStance).min(1).describe('取る立ち位置。年間の枠の angle が指す'),
    limits: z.array(text).min(1).describe('調査の限界。見ていないものを書く'),
  })
  .strict();

/** 資格ごとの競合の分析結果。数字は写さず、件数と主張は scripts/lib/competitor-positions.mjs が実データで確かめる */
export const ConfigCompetitorPositions = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    self: z.object({ youtube: z.array(text), note: z.array(text) }).strict().describe('自社のアカウント。競合の検出から除く'),
    positions: z.array(competitorPosition).min(1).superRefine(uniqueBy('id')),
  })
  .strict()
  .meta({ title: '資格ごとの競合の立ち位置' });

// ---- 事業イシューマップ（config/issue-map.json） ------------------------------------------------

const dnRef = z.string().regex(/^DN-\d{4}$/, 'DN-####');
const dnRefs = z.array(dnRef).describe('進み具合と判定日の正本（backlog のカード）');
const metricRef = z
  .object({ id: text.describe('business-direction.json の指標 id'), qualification: QID.optional().describe('資格 id。無ければ全体') })
  .strict();
/** 見えている・未検証・判定不能・決まっている・試算のみ */
const issueState = z.enum(['seen', 'open', 'unknown', 'decided', 'estimate']);
/** 判定の時期（DN の無い判定だけ書く）。[時期:] と同じ形 */
const issueWindow = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])(\.\.\d{4}-(0[1-9]|1[0-2]))?$/, 'YYYY-MM か YYYY-MM..YYYY-MM');

const issueLeaf = z
  .object({
    id: text,
    question: text.describe('仮説または問いの文'),
    state: issueState.describe('実測なしに変えない'),
    evidence: text.describe('根拠の一文。数字は asOf 時点の観測'),
    next: text.optional().describe('白黒をつける次の手'),
    focusMonth: month.optional().describe('その月の重点のとき。月が過ぎたら画面に出ない'),
    dns: dnRefs.optional(),
    metrics: z.array(metricRef).optional(),
    proposedMetrics: z.array(text).optional().describe('承認待ちの指標（proposedMetrics の id）'),
    competitors: z.array(z.string().regex(/^(coconala|courses):\S+$/, 'coconala:<handle> か courses:<handle>')).optional(),
    map: text.optional().describe('掘り下げたマップの id'),
  })
  .strict();

const issueCalendarCell = z
  .object({
    mark: z.enum(['hot', 'ok', 'weak', 'open', 'zero', 'prep', 'empty']),
    head: text.optional(),
    text: text.optional(),
    dns: dnRefs.optional(),
  })
  .strict();

const issueCheck = z.object({ state: issueState, hypothesis: text, evidence: text, sketch: text.describe('白黒がつく絵の説明'), judge: text }).strict();

const issueStage = z
  .object({
    title: text,
    lead: text.optional(),
    facts: z
      .array(z.object({ label: text, value: text.optional(), metric: text.optional().describe('現在値を指標から引くとき') }).strict())
      .optional(),
    claim: text.optional(),
    subs: strList.optional(),
    checks: z.array(issueCheck).optional(),
    implications: strList.optional(),
    forks: strList.optional(),
  })
  .strict();

const issueMapOne = z
  .object({
    id: QID,
    label: text,
    title: text,
    asOf: jstDate('根拠の数字を観測した日'),
    parentIssue: text.optional().describe('このマップが掘り下げる全体のサブイシューの id'),
    question: text,
    stance: text,
    criteria: strList,
    branches: z
      .array(z.object({ id: text, tag: text, title: text, lead: text.optional(), premise: z.boolean().optional(), leaves: z.array(issueLeaf).min(1) }).strict())
      .min(1)
      .superRefine(uniqueBy('id')),
    calendar: z
      .object({
        columns: z.array(z.object({ id: text, label: text, sub: text }).strict()).min(1),
        rows: z
          .array(
            z
              .object({
                id: text,
                qualifications: z.array(QID).optional().describe('行の資格。名前と累計の手取りは正本から引く'),
                label: text.optional().describe('資格で指せない行だけ'),
                sub: text.optional(),
                cells: z.array(issueCalendarCell),
              })
              .strict(),
          )
          .min(1),
        notes: strList,
      })
      .strict()
      .optional(),
    comparison: z
      .object({
        title: text,
        salesFrom: jstDate('売上の集計の開始日'),
        qualifications: z.array(QID).min(1),
        rows: z
          .array(
            z
              .object({ label: text, live: z.enum(['examinees', 'passRate', 'sales', 'salesPerExaminee']).optional().describe('正本から計算する行'), cells: strList.optional() })
              .strict(),
          )
          .min(1),
        note: text,
      })
      .strict()
      .optional(),
    tables: z.array(z.object({ title: text, columns: strList, rows: z.array(strList), note: text.optional() }).strict()).optional(),
    judgments: z
      .array(
        z
          .object({
            issues: strList.min(1),
            dns: dnRefs.optional(),
            window: issueWindow.optional().describe('DN の無い判定の時期'),
            metrics: z.array(metricRef).optional(),
            picture: text.describe('白黒がつく絵'),
          })
          .strict(),
      )
      .min(1),
    storyline: z.array(issueStage).length(4).describe('本の 4 段'),
    notes: z.array(z.object({ title: text, body: text }).strict()),
    asks: text.optional(),
  })
  .strict()
  .superRefine((m, ctx) => {
    const leafIds = m.branches.flatMap((b) => b.leaves.map((l) => l.id));
    const known = new Set([...leafIds, ...m.branches.map((b) => b.id)]);
    if (known.size !== leafIds.length + m.branches.length) flag(ctx, ['branches'], 'サブイシューの id が重複している');
    m.judgments.forEach((j, i) => {
      for (const id of j.issues) if (!known.has(id)) flag(ctx, ['judgments', i, 'issues'], `サブイシュー ${id} が無い`);
      if (!j.dns?.length === !j.window) flag(ctx, ['judgments', i], 'dns か window のどちらか一方だけを書く（DN があれば日付は DN から引く）');
    });
    m.calendar?.rows.forEach((r, i) => {
      if (r.cells.length !== m.calendar.columns.length) flag(ctx, ['calendar', 'rows', i, 'cells'], `列の数（${m.calendar.columns.length}）と合わない`);
      if (!r.qualifications?.length && !r.label) flag(ctx, ['calendar', 'rows', i], 'qualifications か label が要る');
    });
    m.comparison?.rows.forEach((r, i) => {
      if (!r.live === !r.cells) flag(ctx, ['comparison', 'rows', i], 'live か cells のどちらか一方だけを書く');
      if (r.cells && r.cells.length !== m.comparison.qualifications.length) flag(ctx, ['comparison', 'rows', i, 'cells'], '資格の数と合わない');
    });
    m.tables?.forEach((t, i) => t.rows.forEach((r, j) => r.length !== t.columns.length && flag(ctx, ['tables', i, 'rows', j], '列の数と合わない')));
  });

/** 事業イシューマップの正本。判定日と進み具合は DN、現在値は指標 id で参照する。ファイルをまたぐ整合は npm run check-issue-map */
export const ConfigIssueMap = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    proposedMetrics: z
      .array(
        z
          .object({
            id: text,
            label: text,
            stage: z.enum(DIRECTION_STAGES),
            unit: z.enum(DIRECTION_UNITS),
            channel: z.enum(DIRECTION_CHANNELS),
            definition: text,
            why: text,
            dn: dnRef.describe('承認を決めるカード'),
          })
          .strict(),
      )
      .superRefine(uniqueBy('id'))
      .describe('承認待ちの指標。承認されたら business-direction.json へ移し、ここから消す'),
    maps: z.array(issueMapOne).min(1).superRefine(uniqueBy('id')),
  })
  .strict()
  .superRefine((c, ctx) => {
    const ids = new Set(c.maps.map((m) => m.id));
    const proposed = new Set(c.proposedMetrics.map((m) => m.id));
    c.maps.forEach((m, i) =>
      m.branches.forEach((b, j) =>
        b.leaves.forEach((l, k) => {
          if (l.map && !ids.has(l.map)) flag(ctx, ['maps', i, 'branches', j, 'leaves', k, 'map'], `マップ ${l.map} が無い`);
          for (const p of l.proposedMetrics ?? []) if (!proposed.has(p)) flag(ctx, ['maps', i, 'branches', j, 'leaves', k, 'proposedMetrics'], `承認待ちの指標 ${p} が無い`);
        }),
      ),
    );
  })
  .meta({ title: '事業イシューマップ' });

// ---- 年間ロードマップ（config/annual-roadmap.json） -------------------------------------------

/** 年間ロードマップの設定。重点の中身はバックログのカード（[時期:]）が正本で、ここは期間と買い場の週数だけ */
export const ConfigAnnualRoadmap = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    description: text,
    period: z.object({ start: month.describe('表示の開始月（YYYY-MM）'), end: month.describe('表示の終了月（YYYY-MM）') }).strict(),
    buyWindowWeeks: positiveInt.describe('試験日の何週間前から買い場として塗るか（週）'),
    _buyWindowNote: text,
  })
  .strict()
  .superRefine((c, ctx) => {
    if (c.period.start > c.period.end) flag(ctx, ['period'], '開始月が終了月より後');
  })
  .meta({ title: '年間ロードマップの設定' });

/** 試験日・合格発表日の当日ページの対応表（config/exam-day-pages.json）。events の実在と記事の実在は check-exam-day-pages が見る */
export const ConfigExamDayPages = z
  .object({
    schemaVersion: z.literal(1),
    $comment: text,
    windowDays: positiveInt.describe('今日から何日先までの試験日・合格発表日を点検するか'),
    entries: z
      .array(
        z
          .object({
            qualification: QID.describe('資格 id（exam-calendar.json の exams の id）'),
            event: text.describe('exam-calendar.json の events の id'),
            page: z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/, '<資格>/<slug>（content/site からの相対）').optional().describe('当日ページの記事'),
            card: dnRef.optional().describe('作ると決めて起票したカード'),
            skip: text.optional().describe('作らない理由'),
          })
          .strict()
          .superRefine((e, ctx) => {
            const set = ['page', 'card', 'skip'].filter((k) => e[k] !== undefined);
            if (!set.length) flag(ctx, [], 'page・card・skip のどれかが要る');
            if (e.skip !== undefined && set.length > 1) flag(ctx, ['skip'], 'skip は page・card と同時に書かない');
          }),
      )
      .superRefine(uniqueBy((e) => `${e.qualification}/${e.event}`, '資格×日付')),
  })
  .strict()
  .meta({ title: '試験日・合格発表日の当日ページの対応表' });

const assumedNumber = z.number().min(0).nullable().describe('仮定の値（未計測は null。0 と書かない）');
const capacityMinutes = z.object({ first: assumedNumber, resubmit: assumedNumber, contact: assumedNumber }).strict();

/** 添削の受注余力と制作費の回収件数の試算に使う仮定（npm run report-business-scenarios）。実績は入れない */
export const ConfigBusinessScenarios = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    basis: text.describe('仮定の根拠と、実測へ置き換える条件'),
    capacity: z
      .object({
        common: z.object({ hoursPerWeek: assumedNumber, reserveRatio: assumedNumber, backlogMinutes: assumedNumber, minutes: capacityMinutes }).strict(),
        scenarios: z.array(z.object({ name: text, minutes: capacityMinutes.optional(), weeks: z.array(z.object({ orders: assumedNumber, resubmits: assumedNumber }).strict()).min(1) }).strict()).min(1),
      })
      .strict(),
    perHour: z
      .array(z.object({ name: text, productId: QID, variableYen: assumedNumber, minutes: assumedNumber, source: text.describe('仮定・未計測・実測の別') }).strict())
      .optional()
      .describe('添削 1 件の 1 時間当たりの残額の入力。価格は商品の正本から引く'),
    allocation: z
      .object({
        hourlyYen: assumedNumber,
        candidates: z.array(z.object({ name: text, unit: z.enum(['ad-1000pv', 'note-sale']), hours: assumedNumber, fixedYen: assumedNumber, variablePerUnit: assumedNumber, lostPerUnit: assumedNumber, assumedReceivedPerUnit: assumedNumber }).strict()).min(1),
      })
      .strict()
      .optional()
      .describe('実務・試験期・通常期で比べる候補'),
    investment: z
      .array(z.object({ name: text, fixedYen: assumedNumber, hours: assumedNumber, hourlyYen: assumedNumber, receivedPerUnit: assumedNumber.describe('手数料を引いた後の受取額'), variablePerUnit: assumedNumber, lostPerUnit: assumedNumber.describe('1 件で既刊の受取が減る見込み') }).strict())
      .min(1),
    provision: z
      .object({
        hourlyYen: assumedNumber,
        adoption: z.object({ status: text, adoptIf: text, declineReason: text }).strict().describe('採る条件と見送る理由（案）'),
        sensitivity: z.object({ people: z.array(z.number()).min(1), updatesPerYear: z.array(z.number()).min(1), inquiryMinutesPerPerson: z.array(z.number()).min(1) }).strict(),
        conditions: z.array(z.object({ name: text, terms: text, setupHours: assumedNumber, hoursPerUpdate: assumedNumber, contractHours: assumedNumber, receivedPerContract: assumedNumber, receivedPerPerson: assumedNumber, people: assumedNumber, updatesPerYear: assumedNumber, inquiryMinutesPerPerson: assumedNumber }).strict()).min(2),
      })
      .strict()
      .optional()
      .describe('学校・社内研修向けの提供条件の仮定。公開ページに出さない'),
  })
  .strict();

/** 収益カレンダーの設定（試験日からの週数・日数）。資格 id の実在と examEvent の実在は mapRevenueCalendar（revenue-calendar.mjs）が見る */
export const ConfigRevenueCalendar = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    description: text,
    targets: z
      .array(
        z
          .object({
            qualification: QID.describe('資格 id（qualification-registry）'),
            examEvent: text.describe('exam-calendar.json の events の id（起点にする試験日）'),
            productionStartWeeks: positiveInt.describe('制作の開始（試験の何週前）'),
            ctaSwitchWeeks: positiveInt.describe('サイトの CTA と note 導線の切り替え（試験の何週前）'),
            peakFromWeeks: positiveInt.describe('販売の山の始まり（試験の何週前）'),
            peakToWeeks: z.number().int().min(0).describe('販売の山の終わり（試験の何週前。0 は試験日まで）'),
            judgmentDaysAfter: positiveInt.describe('判定（試験の何日後）'),
            coconalaServices: z.array(QID).min(1).optional().describe('この試験に合わせて開閉するココナラの添削の出品 id（CTA の切り替えの日に再開・試験の翌日に休止）'),
            note: text.describe('値の根拠（実績の山）'),
          })
          .strict()
          .superRefine((t, ctx) => {
            if (!(t.productionStartWeeks > t.ctaSwitchWeeks)) flag(ctx, ['ctaSwitchWeeks'], '制作の開始は切り替えより前（週数が大きい）');
            if (!(t.ctaSwitchWeeks >= t.peakFromWeeks)) flag(ctx, ['peakFromWeeks'], '切り替えは販売の山の始まり以前');
            if (!(t.peakFromWeeks > t.peakToWeeks)) flag(ctx, ['peakToWeeks'], '山の始まりは終わりより前');
          }),
      )
      .min(1)
      .superRefine(uniqueBy((t) => `${t.qualification}/${t.examEvent}`, '資格×起点')),
    seasonRows: z
      .array(z.object({
        qualification: QID.describe('重点資格の id'),
        stage: z.enum(['first', 'second', 'written', 'oral']).describe('商品の試験区分'),
        examEvent: text.describe('exam-calendar.json の events の id（無ければ未発表として出す）'),
        freeEntry: z.string().startsWith('/').describe('無料の入口のパス'),
        nextAdd: text.describe('次に足す内容（案）'),
        owner: text.describe('担当'),
      }).strict())
      .min(1)
      .optional()
      .describe('重点資格×試験区分の季節別の表（report-demand-map）'),
    horizonItems: z
      .array(z.object({ decideBy: jstDate('判断期限'), qualification: z.string().min(1), item: text, dropIf: text.describe('見送り条件') }).strict())
      .optional()
      .describe('30・60・90日の着手項目（案）'),
  })
  .strict()
  .meta({ title: '収益カレンダーの設定' });

// ---- 制作物のテーマ（config/content-themes.json） ---------------------------------------------

const themeRule = z
  .object({
    theme: QID.describe('テーマ id（資格 id・ファミリー id・topics の id）'),
    pathPrefix: text.optional().describe('制作物のパスの接頭辞'),
    utmCampaignPrefix: text.optional().describe('utmCampaign の接頭辞'),
    why: text.optional(),
  })
  .strict()
  .superRefine((r, ctx) => {
    if (!r.pathPrefix && !r.utmCampaignPrefix) flag(ctx, [], 'pathPrefix か utmCampaignPrefix のどちらかが要る');
  });

/** 制作物のテーマの語彙と、チャネルごとの制作物をテーマへ写すルール（上から順に評価し最初の一致）。テーマの実在・区分の実在は buildThemes（content-theme.mjs）が見る */
export const ConfigContentThemes = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    topics: z.array(z.object({ id: QID, label: text }).strict()).superRefine(uniqueBy('id')).describe('資格以外の話題'),
    rules: z.record(text, z.array(themeRule).min(1)).describe('チャネル（note など）ごとの写し方'),
    splitByStage: z.array(QID).describe('試験区分ごとに分けるテーマ'),
    stageCommonLabel: text.describe('区分に決まらない制作物の名前'),
    stageRules: z.record(text, z.array(z.object({ pattern: text.describe('正規表現'), stage: text.describe('区分 id（exam-formats.json の stageKeys）') }).strict()).min(1)),
  })
  .strict()
  .meta({ title: '制作物のテーマ' });

// ---- マガジン収録の期待値（config/note-magazine-membership.json） ------------------------------

const docKey = z.object({ _doc: z.string() });
const magazinePack = z
  .object({
    labels: z.array(text).describe('この束ねに含める記事ラベル（noteMagazine）'),
    fromMagazines: z
      .record(text, z.union([z.literal('all'), z.number().int().min(1)]))
      .optional()
      .describe('別のマガジンを丸ごと（all）か一部（本数）同梱する'),
    reason: text,
    partialReason: text.optional().describe('一部だけ同梱する理由'),
    _history: text.optional(),
  })
  .strict();

/** マガジン収録の期待値。期待収録数 = Σ(紐づくラベルの公開記事数) + extras。三軸の突合は check-magazine-membership が見る */
export const ConfigNoteMagazineMembership = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    _why: text,
    _sections: text,
    labels: z.record(text, text).describe('記事ラベル（noteMagazine）→ マガジン id（src/lib/note-magazines.ts）'),
    packs: docKey.catchall(magazinePack).describe('複数ラベルを束ねる商品（キーはマガジン id）'),
    excluded: docKey.catchall(z.object({ reason: text }).strict()).describe('マガジンに対応しないことが正しいラベル（キーはラベル）'),
    extras: z.record(text, z.object({ count: z.number().int().min(0), reason: text }).strict()).describe('ラベル外から収録する本数の例外（キーはマガジン id）'),
    staleLive: z.record(text, z.object({ count: z.number().int().min(1), reason: text }).strict()).optional().describe('旧版を外す判断待ちでライブにだけ残る本数（キーはマガジン id・reason に DN 番号）。正本の本数には足さない'),
  })
  .strict()
  .meta({ title: 'マガジン収録の期待値' });

// ---- 単品価格の一貫性ゲートの設定（config/note-price-consistency.json） --------------------------

/** 単品価格のずれを止める検査（check-note-price-consistency）の設定 */
export const ConfigNotePriceConsistency = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    _uniformSeries: text,
    uniformSeries: z.record(text, z.object({ price: yen('配下の全マガジンの単品価格'), reason: text }).strict()).describe('配下が同一価格であるべきシリーズ（キーは content/note/ からのパス）'),
    _allowMagazines: text,
    allowMagazines: z.record(text, text).describe('マガジン内に複数価格が同居してよい例外（キーは noteMagazine・値は理由）'),
  })
  .strict()
  .meta({ title: '単品価格の一貫性' });

// ---- note 記事の冒頭の標準（config/note-intro-standard.json） ----------------------------------

const introMagazine = z.object({ url, title: text, desc: text }).strict();
const introVariant = z
  .object({
    _doc: text,
    root: text.describe('対象記事のディレクトリ（リポジトリ相対）'),
    banner: text.describe('著者バナーの画像ファイル名'),
    include: strList.min(1).optional().describe('root 直下のうち対象にする記事（無ければ root 配下すべて）'),
    coconala: z
      .object({
        urls: z.array(url).describe('冒頭に並べるココナラのサービス。空なら案内そのものを出さない（休止中・2026-10-15 に 1級の添削・骨子を外した）'),
        lead: z.object({ default: text, ichiji: text.optional() }).strict().describe('案内文。ichiji は一次の記事向け'),
      })
      .strict(),
    magazines: z.record(text, introMagazine).describe('マガジン id → 導線の url・題名・説明'),
    entryLead: z.record(text, text).optional().describe('入口商品（rules[].entry）ごとの案内文。入口→上位パックの順に 1 つの案内として出す'),
    rules: z
      .array(
        z
          .object({
            match: z.string().describe('記事のパスに含まれる文字列。上から順に最初の一致（空文字は全記事に一致）'),
            home: z.string().nullable().describe('この記事が収録されているマガジン id（無ければ null）'),
            upper: z.string().nullable().describe('上位の束ね商品のマガジン id（無ければ null）'),
            entry: z.string().optional().describe('上位パックより先に案内する入口の商品のマガジン id（低価格先出し。upper と一緒に 1 つの案内にする）'),
            dq: z.boolean().describe('失格注意の段落を持つか'),
            coconalaLead: z.string().optional().describe('coconala.lead のキー（無ければ default）'),
            coconala: z.literal(false).optional().describe('false ならこの記事にはココナラの案内を出さない（答案を書く前の段階の読者向け・2026-10-15）'),
            _why: text.optional(),
            _generated: z.literal(true).optional().describe('npm run product -- gen が正本の persona・members から作った規則（手で直さない。置き場は最初の _generated の位置）'),
          })
          .strict(),
      )
      .min(1),
  })
  .strict()
  .superRefine((v, ctx) => {
    v.rules.forEach((r, i) => {
      for (const k of ['home', 'upper']) if (r[k] !== null && !(r[k] in v.magazines)) flag(ctx, ['rules', i, k], `magazines に無いマガジン id「${r[k]}」`);
      if (r.coconalaLead !== undefined && !(r.coconalaLead in v.coconala.lead)) flag(ctx, ['rules', i, 'coconalaLead'], `coconala.lead に無いキー「${r.coconalaLead}」`);
      if (r.entry !== undefined) {
        if (!(r.entry in v.magazines)) flag(ctx, ['rules', i, 'entry'], `magazines に無いマガジン id「${r.entry}」`);
        if (!v.entryLead || !(r.entry in v.entryLead)) flag(ctx, ['rules', i, 'entry'], `entryLead に「${r.entry}」の案内文が無い`);
        if (r.upper === null) flag(ctx, ['rules', i, 'entry'], '入口の商品（entry）は上位パック（upper）と組で使う');
        if (r.home !== null) flag(ctx, ['rules', i, 'entry'], '入口の商品（entry）は収録元マガジン（home）の無い記事にだけ使う');
      }
    });
  });

/** note 記事の冒頭（著者バナー・ココナラ・マガジン導線）の標準。資格ごとの型を variants に持つ */
export const ConfigNoteIntroStandard = z
  .object({ schemaVersion: z.literal(1), _doc: text, variants: z.record(text, introVariant).describe('型（civil1・civil2・civil-cross）ごとの標準') })
  .strict()
  .meta({ title: 'note 記事の冒頭の標準' });

// ---- note カバー（config/note-covers.json） ----------------------------------------------------

const coverText = z
  .object({ photo: z.string().min(1).optional().describe('写真カバーの元写真のファイル名'), qualifier: text.describe('試験名の行'), magazineName: text.describe('マガジン名'), proof: text.describe('実績・範囲の行'), benefit: text.describe('得られるものの行') })
  .strict();

/** note カバーの設定。記事の上書き・退役／追加マガジン・分類の語彙とルール・マガジンの文言。字数の収まりは check-note-cover-fit が実測する */
export const ConfigNoteCovers = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    characterCovers: z
      .object({
        _doc: text,
        articleOverrides: z
          .record(text, z.object({ leadIn: text, headline: text, hi: text, hiSuffix: text, benefit: text }).strict())
          .describe('記事のカバー文言の上書き（キーは記事のパス）'),
        retiredMagazineIds: z.record(text, text).describe('カバー対象から外したマガジン id → 理由'),
        additionalMagazines: z
          .array(coverText.extend({ id: text.describe('マガジン id'), magazineDir: text.describe('マガジンのディレクトリ（リポジトリ相対）') }).strict())
          .superRefine(uniqueBy('id'))
          .describe('note-magazines.ts に無いが、カバーを作るマガジン'),
      })
      .strict(),
    categories: z
      .object({
        _doc: text,
        categories: z
          .array(z.object({ id: QID, label: text, description: text, styleHint: text }).strict())
          .min(1)
          .superRefine(uniqueBy('id'))
          .describe('カバー分類の語彙'),
        rules: z
          .record(
            text,
            z.array(
              z
                .object({ category: QID, pathPrefix: text.optional(), noteSeries: text.optional() })
                .strict()
                .superRefine((r, ctx) => {
                  if (!r.pathPrefix && !r.noteSeries) flag(ctx, [], 'pathPrefix か noteSeries のどちらかが要る');
                }),
            ),
          )
          .describe('チャネル（note）ごとの分類ルール。上から順に最初の一致'),
        defaults: z
          .object({
            themeIds: z.record(text, QID).describe('テーマ id → 分類（career・common）'),
            qualification: z.object({ free: QID, paid: QID }).strict().describe('資格の記事の無料・有料ごとの分類'),
          })
          .strict(),
      })
      .strict(),
    magazineText: z
      .object({ $comment: text })
      .catchall(coverText.extend({ examKey: text.describe('背景の写真プールの系列（brand-image-system）') }).strict())
      .describe('マガジンカバーの文言（キーはマガジンの短い識別子）'),
  })
  .strict()
  .meta({ title: 'note カバーの設定' });

// ---- ココナラのアカウント（config/coconala-account.json） ---------------------------------------

/** ココナラの出品アカウント。sellerName は Playwright 自動操作の account assert に使う */
export const ConfigCoconalaAccount = z
  .object({
    schemaVersion: z.literal(1),
    sellerName: z.string().describe('出品者名（マイページに含まれるか照合する。空ならログイン済みだけ確認）'),
    profileUrl: z.union([z.literal(''), url]).describe('プロフィール URL。出品後に埋める（出品済みなら非空: check-coconala-wiring）'),
    listedAt: jstDate('初めて出品した日').optional(),
    _note: text,
    profile: z
      .object({
        avatarImage: text.describe('アイコン画像（リポジトリ相対）'),
        coverImage: text.describe('カバー画像（リポジトリ相対）'),
        job: text.describe('職業欄'),
        appeal: text.describe('ひとこと'),
        schedule: text.describe('対応時間・不在の案内'),
        bio: text.describe('自己紹介の本文'),
      })
      .strict(),
  })
  .strict()
  .meta({ title: 'ココナラのアカウント' });

// ---- ココナラブログの偵察（config/coconala-blog.json） ------------------------------------------

/** ココナラブログ（記事型）の偵察対象と運用値。scripts/coconala/scout-coconala-blogs.mjs が読む */
export const ConfigCoconalaBlog = z
  .object({
    schemaVersion: z.literal(1),
    _note: text,
    cadenceDays: positiveInt.describe('偵察の間隔（日）'),
    queries: z
      .array(z.object({ q: text.describe('検索語'), exam: text.describe('対象の系統（civil・pe・pe-sokan）'), note: text.optional() }).strict())
      .superRefine(uniqueBy('q')),
    watchUsers: z
      .array(z.object({ id: z.string().regex(/^\d+$/, 'ココナラのユーザー id（数字）'), label: text, exams: strList.min(1), note: text.optional() }).strict())
      .superRefine(uniqueBy('id')),
    watchUsersTodo: text.optional().describe('まだ特定できていない追跡対象のメモ'),
  })
  .strict()
  .meta({ title: 'ココナラブログの偵察' });

// ---- KDP 入稿（config/kdp-memo.json） ----------------------------------------------------------

const AI_AMOUNT = ['NONE', 'FEW_AND_MINIMAL', 'FEW_AND_EXTENSIVE', 'MANY_AND_MINIMAL', 'MANY_AND_EXTENSIVE', 'PARTIAL_AND_MINIMAL', 'PARTIAL_AND_EXTENSIVE', 'ENTIRE_AND_MINIMAL', 'ENTIRE_AND_EXTENSIVE'];
const KDP_ACCESSIBILITY = ['unknown', 'not_readable', 'partially_readable', 'readable'];
const aiShape = z.object({ text: z.enum(AI_AMOUNT), images: z.enum(AI_AMOUNT), translations: z.enum(AI_AMOUNT), imageTool: text }).strict();
const aiDeclaration = aiShape.describe('AI 生成コンテンツの申告（量と編集度の語彙は kdp-common.mjs の AI_AMOUNT_LABELS）');

const kdpDefaults = z
  .object({
    _comment: text,
    accountEmail: z.email().nullable().describe('本棚 assert 用のアカウント。null なら照合しない'),
    author: text,
    authorKana: text,
    authorRomaji: text,
    label: text.describe('レーベル'),
    labelKana: text,
    labelRomaji: text,
    category: text.describe('カテゴリー（一覧表示用）'),
    issuer: text.describe('既定の出典元（spec.creditIssuer が無いとき）'),
    kdpSelect: z.boolean().describe('KDP セレクトに登録するか'),
    accessibility: z.enum(KDP_ACCESSIBILITY),
    aiDeclaration,
    categoryPaths: z
      .record(text, z.object({ dropdowns: strList.min(1).describe('カテゴリー選択の階層'), leaf: text, verified: z.boolean().describe('実機で掲載経路を確かめたか') }).strict())
      .describe('カテゴリー系統 → 掲載経路'),
    categoryAssign: z.record(text, strList.min(1)).describe('カテゴリー系統 → 本の id の接頭辞（全冊の登録漏れは check-kdp-category-coverage）'),
  })
  .strict()
  .superRefine((d, ctx) => {
    for (const track of Object.keys(d.categoryAssign)) if (!(track in d.categoryPaths)) flag(ctx, ['categoryAssign', track], `categoryPaths に無い系統「${track}」`);
  });

const kdpBook = z
  .object({
    titleKana: text,
    titleRomaji: text,
    subKana: text,
    subRomaji: text,
    series: text,
    seriesKana: text,
    seriesRomaji: text,
    volume: z.string().optional().describe('シリーズの巻（合本は空欄）'),
    kdp: z
      .object({
        kdpSelect: z.boolean().optional(),
        accessibility: z.enum(KDP_ACCESSIBILITY).optional(),
        aiDeclaration: aiShape.partial().optional(),
        categoryDropdowns: strList.min(1).optional(),
        categoryLeaf: text.optional(),
      })
      .strict()
      .optional()
      .describe('既定を上書きする出版申告・カテゴリー'),
    keywords: z.array(text).min(1).max(7).describe('検索キーワード（KDP は 7 つまで）'),
    description: text.describe('商品説明'),
    liveDescription: text.optional().describe('いま販売中の版の商品説明。原稿を差し替える予定で description が次の版向けのときだけ置き、差し替えたら消す'),
    previewNote: text.describe('プレビューで確かめる点'),
    note: text.optional(),
  })
  .strict();

/** KDP 入稿の既定値と各本の固有値。題名・価格は content/kindle/books/<id>/spec.json が正本で、ここには読み・シリーズ・キーワード・説明を置く */
export const ConfigKdpMemo = z
  .object({
    schemaVersion: z.literal(1),
    _comment: text,
    defaults: kdpDefaults,
    books: z.record(z.string().regex(/^[A-Za-z]-[A-Za-z0-9-]+$/, '本の id（a-01・A-00・c-I など。A 系は catalog の id が大文字）'), kdpBook),
  })
  .strict()
  .meta({ title: 'KDP 入稿の設定' });

// ---- 技術士 第二次 筆記の答案用紙（config/pe-answer-sheets.json） ----------------------------------

/** 技術士 第二次試験 筆記の答案用紙 1 枚の字数と、区分ごとの枚数。check-note-charlimits・essay-shisaku-charcount が読む */
export const ConfigPeAnswerSheets = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    charsPerSheet: positiveInt.describe('答案用紙 1 枚の字数'),
    targetRatio: z.number().gt(0).max(1).describe('上限のこの割合を超えたら警告する'),
    _targetRatio: text,
    sheets: z.record(QID, z.record(text, positiveInt)).describe('資格 id → 区分 → 枚数'),
    _sheets: text,
    sources: z.array(z.string().url()).min(1),
  })
  .strict()
  .meta({ title: '技術士の答案用紙' });

// ---- 経験記述の解答欄の字数上限（config/keiken-answer-sheet-limits.json） -------------------------

const LIMIT_KEYS = ['current2_q1', 'current2_q2', 'legacy3_q1', 'legacy3_q2', 'legacy3_q3', 'yosou'];
const limitEntry = z.object({ maxChars: positiveInt.describe('解答欄の字数上限'), label: text }).strict();

/** 1級・2級土木 第二次検定 問題 1（施工経験記述）の解答欄しきい値。キーは scripts/content/keiken-charcount.mjs が読む snake_case */
export const ConfigKeikenAnswerSheetLimits = z
  .object({
    schemaVersion: z.literal(1),
    _meta: z
      .object({
        purpose: text,
        borderline_tolerance: z.number().min(0).max(1).describe('maxChars の何割増しまでを borderline として許すか'),
        borderline_note: text,
        grade_detection: text,
        default_grade: text.describe('級が決まらないときの級（grades のキー）'),
        format_detection: text,
        char_count_rule: text,
      })
      .strict(),
    grades: z
      .record(
        text,
        z
          .object({
            qualification: QID.describe('資格 id'),
            char_per_line: positiveInt.describe('1 行の字数'),
            minimum_fill_ratio: z.number().min(0).max(1).describe('解答欄を埋めるべき割合'),
            provisional: z.boolean().describe('公式の行数が未確定の暫定値か'),
            basis: text,
            sources: z.record(text, text),
            limits: z.object(Object.fromEntries(LIMIT_KEYS.map((k) => [k, limitEntry]))).strict().describe('設問の形式ごとの上限（現行 2 テーマ・旧 3 項目・予想問題）'),
          })
          .strict(),
      )
      .describe('級別のしきい値（キーは civil-1・civil-2）'),
  })
  .strict()
  .superRefine((c, ctx) => {
    if (!(c._meta.default_grade in c.grades)) flag(ctx, ['_meta', 'default_grade'], `grades に無い級「${c._meta.default_grade}」`);
  })
  .meta({ title: '経験記述の解答欄の字数上限' });

// ---- コンクリート主任技士 小論文の出題履歴（config/cce-essay-history.json） ------------------------

const cceRange = z.tuple([z.number().int().min(1), z.number().int().min(1)]).refine(([lo, hi]) => lo <= hi, '下限が上限より大きい');
/** 西暦から和暦（H24〜H30・R1〜）。1 ファイルの中で決まる */
const eraOf = (year) => (year >= 2019 ? `R${year - 2018}` : `H${year - 1988}`);

/** コンクリート主任技士 小論文の出題履歴・テーマ分類・模範答案の型。SSOT として check-cce-essay（scripts/lib/cce-essay.mjs）が使う */
export const ConfigCceEssayHistory = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    policy: text,
    verifiedAt: jstDate('最終照合日'),
    checkedBy: z.enum(['self', 'agent']),
    charsPerLine: z
      .object({ value: positiveInt.describe('1 行の字数'), confidence: z.enum(['high', 'medium', 'low']), note: text })
      .strict(),
    themes: z
      .record(QID, z.object({ label: text, aliases: strList.min(1).describe('同じテーマとみなす言い回し') }).strict())
      .describe('テーマ分類（キーは記事 frontmatter の cceEssayTheme）'),
    years: z
      .array(
        z
          .object({
            year: z.number().int().min(2000).describe('実施年度（西暦）'),
            era: z.string().regex(/^(H\d+|R\d+)$/).describe('和暦。year から決まる'),
            questionCount: positiveInt.describe('小論文の問題数'),
            choice: z.boolean().describe('テーマを選択する形式か'),
            options: z
              .array(z.object({ label: text, theme: QID.nullable().describe('themes のキー。テーマに分類しない選択肢（自由選択・問 1 の経験記述）は null'), kind: text.optional().describe('experience=経験記述の設問') }).strict())
              .min(1)
              .describe('出題テーマの選択肢。theme は themes のキー'),
            optionThemes: z.array(QID).optional().describe('options に載せない補助のテーマ'),
            items: z.array(z.object({ name: text.describe('設問項目'), lines: z.string().min(1).nullable().describe('行数（1・15-20 など）。出典で確認できなければ null') }).strict()).describe('設問の構成。出典が設問項目を示さない年度は空'),
            confidence: z.enum(['high', 'medium', 'low']).describe('high=書籍で確認・medium=複数出典・low=1 出典のみ'),
            sources: strList.min(1),
            note: text.optional(),
          })
          .strict(),
      )
      .min(1)
      .superRefine(uniqueBy('year')),
    answerModel: z
      .object({
        _doc: text,
        parts: z
          .array(
            z
              .object({
                key: z.string().regex(/^[a-z][a-zA-Z]*$/),
                heading: text.describe('模範答案の見出し'),
                chars: cceRange.describe('字数帯 [下限, 上限]'),
                scope: z.enum(['common', 'persona']).describe('common=全立場共通・persona=立場ごとに書き分ける'),
              })
              .strict(),
          )
          .min(1)
          .superRefine(uniqueBy('key')),
        totalChars: cceRange.describe('組み立てた答案全体の字数帯'),
        requiredH2: strList.min(1).describe('記事に必須の H2'),
        personaArticle: z
          .object({
            _doc: text,
            requiredH2: strList.min(1).describe('立場別記事（1立場×1テーマ）に必須の H2'),
            distinctParts: strList.min(1).describe('同じテーマの立場別記事どうしで文面が一致してはいけない parts の key'),
          })
          .strict()
          .optional()
          .describe('立場別記事（frontmatter cceEssayPersona）の型'),
        personas: strList.min(1).superRefine(uniqueBy((p) => p, '立場')).describe('書き分ける立場'),
      })
      .strict(),
  })
  .strict()
  .superRefine((c, ctx) => {
    c.years.forEach((y, i) => {
      if (y.era !== eraOf(y.year)) flag(ctx, ['years', i, 'era'], `${y.year} 年度の和暦は ${eraOf(y.year)}`);
      for (const t of [...y.options.map((o) => o.theme), ...(y.optionThemes ?? [])]) if (t !== null && !(t in c.themes)) flag(ctx, ['years', i], `themes に無いテーマ「${t}」`);
    });
    if (c.answerModel.parts.filter((p) => p.scope === 'persona').length !== 1) flag(ctx, ['answerModel', 'parts'], 'persona の部分はちょうど 1 つ（立場ごとに書き分ける設問）');
    const keys = new Set(c.answerModel.parts.map((p) => p.key));
    for (const k of c.answerModel.personaArticle?.distinctParts ?? []) if (!keys.has(k)) flag(ctx, ['answerModel', 'personaArticle', 'distinctParts'], `parts に無い key「${k}」`);
  })
  .meta({ title: 'コンクリート主任技士 小論文の出題履歴' });

// ---- サイト記事の機械品質ルール（config/content-rules.json） -------------------------------------

const RULE_ID = z.string().regex(/^\d+-\d+$/, 'ルール id（0-1 など）');
const SEVERITY = z.enum(['HIGH', 'MEDIUM', 'LOW']);
const ruleOverride = z.object({ enabled: z.literal(false).optional().describe('false でこのルールを無効化'), severity: SEVERITY.optional().describe('重大度の上書き') }).strict();

/** サイト記事（content/site/**）の機械品質ルールの重大度・適用範囲。scripts/checks/lint-mdx-mobile.mjs・check-content-quality・管理画面が読む */
export const ConfigContentRules = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    _usage: text,
    defaults: z.record(RULE_ID, SEVERITY).describe('ルールの基準の重大度'),
    scopes: docKey.catchall(z.object({ applies: text.describe('適用条件'), note: text }).strict()).describe('各ルールの適用条件（記述的な対応表）。キーは defaults のルール id'),
    overrides: docKey
      .catchall(z.record(text, z.object({ _note: text.optional() }).catchall(ruleOverride)))
      .describe('資格（category）×種別（group か *）ごとの無効化・重大度の上書き。overrides[資格][種別][ルール id]'),
    fullScan: z.object({ _doc: text, rules: z.array(RULE_ID).min(1).superRefine(uniqueBy((r) => r, 'ルール')) }).strict().describe('週次 CI のラチェットが追跡するルール'),
    lengths: z.object({ _doc: text, guideMinChars: positiveInt.describe('ガイド記事の本文の下限（字）') }).strict().describe('本文の長さの下限'),
  })
  .strict()
  .superRefine((c, ctx) => {
    for (const id of Object.keys(c.scopes)) if (id !== '_doc' && !(id in c.defaults)) flag(ctx, ['scopes', id], `defaults に無いルール「${id}」`);
    c.fullScan.rules.forEach((id, i) => {
      if (!(id in c.defaults)) flag(ctx, ['fullScan', 'rules', i], `defaults に無いルール「${id}」`);
    });
    for (const [exam, groups] of Object.entries(c.overrides)) {
      if (exam === '_doc' || typeof groups !== 'object') continue;
      for (const [group, rules] of Object.entries(groups)) {
        for (const id of Object.keys(rules)) if (id !== '_note' && !(id in c.defaults)) flag(ctx, ['overrides', exam, group, id], `defaults に無いルール「${id}」`);
      }
    }
  })
  .meta({ title: '記事の機械品質ルール' });

// ---- 販売チャネルの設計（config/channel-strategy.json・2026-11-02） ------------------------------

const CHANNEL_ID = z.enum(['note', 'kindle', 'coconala']);
/** 4P＝売る側の決めごと（商品・価格・売り場・販促）。4C は同じ 4 つを買う側から見直したもの */
const fourP = z.object({ product: text, price: text, place: text, promotion: text }).strict();
const fourC = z.object({ customerValue: text, cost: text, convenience: text, communication: text }).strict();

export const ConfigChannelStrategy = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    fees: z.record(CHANNEL_ID, z.object({ label: text, keepRate: z.number().gt(0).lt(1).describe('販売額に対する手取りの割合（公表料率）'), basis: text, source: url, checkedAt: jstDate('料率を公式で確かめた日') }).strict()),
    channels: z.array(z.object({ id: CHANNEL_ID, role: text, sells: strList, notSell: strList, fourP, fourC }).strict()).min(1).superRefine(uniqueBy((c) => c.id, 'チャネル')),
    swot: z.object({ strengths: strList, weaknesses: strList, opportunities: strList, threats: strList }).strict(),
    kgi: z.object({ metric: text, label: text, targetYen: yen('月の目標'), source: text }).strict(),
    kpis: z
      .array(
        z
          .object({
            id: QID,
            channel: CHANNEL_ID,
            label: text,
            unit: text,
            target: z.number().nonnegative(),
            status: z.enum(['proposed', 'approved']).describe('proposed は運営者の承認前'),
            why: text,
          })
          .strict(),
      )
      .superRefine(uniqueBy((k) => k.id, 'KPI')),
  })
  .strict()
  .superRefine((c, ctx) => {
    for (const ch of c.channels) if (!c.fees[ch.id]) flag(ctx, ['fees'], `チャネル「${ch.id}」の手数料が無い`);
  })
  .meta({ title: '販売チャネルの設計' });

// ---- ページの種類ごとの採点プロファイル（config/page-quality-profiles.json・DN-0936） ----------------

const PAGE_METRIC = z.enum(['chars', 'h2', 'images', 'tables', 'internalLinks', 'tableCaptions', 'figureCaptions', 'rawTextBlocks']);
const regexText = text.refine((s) => { try { new RegExp(s); return true; } catch { return false; } }, '正規表現として読めない');

export const ConfigPageQualityProfiles = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    metricsVocabulary: z.record(PAGE_METRIC, text).describe('指標の id と意味'),
    profiles: z
      .array(
        z
          .object({
            id: QID,
            label: text,
            match: z.union([
              z.object({ area: z.enum(['exam', 'practice', 'standards', 'laws']), groups: z.array(text).min(1) }).strict().describe('MDX 記事: 領域 × 記事型'),
              z.object({ paths: z.array(text).min(1), file: regexText.describe('ファイル名の正規表現') }).strict().describe('置き場で決める（基準書）'),
            ]),
            focus: text.describe('この種類で何を大事に見るか'),
            machineChecks: strList.describe('quality-audit の検査 id'),
            metrics: z.array(PAGE_METRIC).min(1),
            evaluators: z
              .array(
                z
                  .object({
                    agent: QID.describe('.claude/agents の名前'),
                    role: z.enum(['rubric', 'facts', 'figures', 'tables', 'render']),
                    categories: z.array(QID).min(1).optional().describe('対象の資格（省略は全資格）'),
                  })
                  .strict(),
              )
              .describe('評価役。空は評価役の無い種類'),
            evaluatorGap: text.optional().describe('評価役を置けない理由と、埋めるカード'),
            notApplicable: strList.describe('この種類に当てはめない規則'),
          })
          .strict(),
      )
      .min(1)
      .superRefine(uniqueBy((p) => p.id, 'プロファイル')),
  })
  .strict()
  .superRefine((c, ctx) => {
    c.profiles.forEach((p, i) => {
      p.metrics.forEach((m, j) => {
        if (!(m in c.metricsVocabulary)) flag(ctx, ['profiles', i, 'metrics', j], `metricsVocabulary に無い指標「${m}」`);
      });
    });
  })
  .meta({ title: 'ページの種類ごとの採点プロファイル' });

// ---- 商品の正本（config/products.json・DN-0492） ----------------------------------------------

/** note-magazines.ts の 1 エントリ（キーの並びは保持する。id / published / noteUrl の順は読み手との契約） */
const productCatalogValue = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const productCatalog = z
  .object({ id: z.string(), published: z.boolean(), noteUrl: z.string() })
  .catchall(z.union([productCatalogValue, z.array(productCatalogValue), z.record(z.string(), productCatalogValue)]));

/** note の 1 商品（マガジン・パック・単品 SKU・会員） */
export const NoteProduct = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, '英小文字・数字・ハイフンだけ'),
    channel: z.literal('note'),
    qualification: z.string(),
    stage: z.enum(STAGE_KEYS).describe('試験区分（exam-formats.json の stageKeys と同じ語彙）'),
    /** 系列: 経験記述・学科記述・横断・一次 など */
    series: z.enum(['keiken', 'gakka', 'cross', 'first', 'other']),
    /** 設計上の層 */
    tier: z.enum(['pack', 'magazine', 'single', 'membership']),
    persona: z.string().nullable().default(null),
    /**
     * ペルソナ別パック（persona 付きの note マガジン）の導線・カバー・掲載文の入力（DN-0493）。
     * cover があれば config/note-covers.json の additionalMagazines の 1 行、note-intro-standard.json の
     * 冒頭導線（magazines の 1 件と、収録記事ごとの rules）と、cover.magazineDir/note掲載文.txt を npm run product -- gen が作る
     */
    cover: z
      .object({
        magazineDir: z.string().describe('マガジンのディレクトリ（リポジトリ相対）。カバー画像と note掲載文.txt の置き場'),
        qualifier: z.string(),
        magazineName: z.string(),
        proof: z.string(),
        benefit: z.string(),
      })
      .strict()
      .optional(),
    /** note掲載文.txt の「アピールポイント」。題名・価格・説明は catalog から作る */
    listing: z.object({ appeal: z.string().min(1) }).strict().optional(),
    /** 冒頭導線の「この記事の収録元」の決め方。複数のパックに入る記事は、ペルソナの順で最初のパックを収録元にする。例外だけここに書く */
    intro: z.object({ notHome: z.array(z.string()).min(1).describe('このパックを収録元にしない members（別のパックを収録元にする）') }).strict().optional(),
    /** note-magazines.ts の該当エントリ（そのまま書き出す） */
    catalog: productCatalog,
    /**
     * note 上で収録すべき記事（リポジトリ相対の article.md パス）。原稿の noteId と結び付かない note 上の記事は
     * `note:<noteId>`（同じ題名の別 ID が収録されているなど。check-products が件数を出す）
     */
    members: z.array(z.string()).default([]),
    /** 丸ごと含む商品の id（パックが含むマガジン・単品） */
    includes: z.array(z.string()).default([]),
    /** 経緯のメモ（旧 note-magazines.ts のコメント） */
    memo: z.array(z.string()).default([]),
  })
  .strict();

/**
 * Kindle の 1 冊の行（kindle-catalog.mjs の loadKindleCatalog がそのまま返す）。
 * 型で宣言するのは先頭キーの id だけにして、ほかの欄は入力の並びのまま通す（欄の順を変えない）
 */
const kindleBook = z
  .object({ id: z.string().min(1) })
  .catchall(z.unknown())
  .superRefine((b, ctx) => {
    if (b.priceJpy !== undefined && !(Number.isInteger(b.priceJpy) && b.priceJpy > 0)) flag(ctx, ['priceJpy'], 'priceJpy は正の整数（円）');
    if (b.status !== undefined && !KINDLE_STATUSES.includes(b.status)) flag(ctx, ['status'], `status は ${KINDLE_STATUSES.join(' / ')} のどれか`);
    if (b.plans !== undefined) {
      if (!Array.isArray(b.plans)) flag(ctx, ['plans'], 'plans は配列');
      else b.plans.forEach((p, i) => {
        if (!KINDLE_PLAN_ACTIONS.includes(p?.action)) flag(ctx, ['plans', i, 'action'], `action は ${KINDLE_PLAN_ACTIONS.join(' / ')} のどれか`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p?.date ?? ''))) flag(ctx, ['plans', i, 'date'], 'date は JST の日付（YYYY-MM-DD）');
        if (p?.price !== undefined && !(Number.isInteger(p.price) && p.price > 0)) flag(ctx, ['plans', i, 'price'], 'price は正の整数（円）');
        if (p?.done !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(p.done))) flag(ctx, ['plans', i, 'done'], 'done は済んだ日（JST の YYYY-MM-DD）');
      });
    }
    for (const k of ['supersedes', 'supersededBy']) {
      if (b[k] !== undefined && !(Array.isArray(b[k]) && b[k].every((x) => typeof x === 'string' && x))) flag(ctx, [k], `${k} は書籍 id の配列`);
    }
  });

/** Kindle の 1 冊（id は kindle-<書籍 id の小文字>） */
export const KindleProduct = z
  .object({
    id: z.string().regex(/^kindle-[a-z0-9-]+$/, 'kindle- ＋英小文字・数字・ハイフン'),
    channel: z.literal('kindle'),
    qualification: z.string(),
    stage: z.enum(STAGE_KEYS).describe('試験区分（exam-formats.json の stageKeys と同じ語彙）'),
    series: z.enum(['keiken', 'gakka', 'cross', 'first', 'other']),
    tier: z.literal('book'),
    persona: z.string().nullable().default(null),
    /** catalog.json の books[] の並び（人が決めた順を保つ） */
    order: z.number().int().nonnegative(),
    catalog: kindleBook,
    members: z.array(z.string()).default([]),
    includes: z.array(z.string()).default([]),
    memo: z.array(z.string()).default([]),
  })
  .strict();

/**
 * ココナラの 1 サービスの行（src/lib/coconala-services.ts の SERVICES_RAW の生成ブロックへそのまま書き出す）。
 * 型で宣言するのは先頭キーの id だけにして、ほかの欄は入力の並びのまま通す（生成物の欄の順を変えない）
 */
const coconalaService = z
  .object({ id: z.string().min(1) })
  .catchall(z.unknown())
  .superRefine((s, ctx) => {
    if (!(Number.isInteger(s.priceYen) && s.priceYen > 0)) flag(ctx, ['priceYen'], 'priceYen は正の整数（円）。ココナラの価格の正本');
  });

/** ココナラの 1 サービス（id は catalog.id と同じ coconala-…） */
export const CoconalaProduct = z
  .object({
    id: z.string().regex(/^coconala-[a-z0-9-]+$/, 'coconala- ＋英小文字・数字・ハイフン'),
    channel: z.literal('coconala'),
    qualification: z.string(),
    stage: z.enum(STAGE_KEYS).describe('試験区分（exam-formats.json の stageKeys と同じ語彙）'),
    series: z.enum(['keiken', 'gakka', 'cross', 'first', 'other']),
    tier: z.literal('service'),
    persona: z.string().nullable().default(null),
    /** SERVICES_RAW の並び（サイトの表示順を保つ） */
    order: z.number().int().nonnegative(),
    catalog: coconalaService,
    members: z.array(z.string()).default([]),
    includes: z.array(z.string()).default([]),
    /** 経緯のメモ（旧 coconala-services.ts のエントリのコメント） */
    memo: z.array(z.string()).default([]),
  })
  .strict();

/** 1 商品（読み書きの実装は scripts/lib/product-registry.mjs） */
export const Product = z.discriminatedUnion('channel', [NoteProduct, KindleProduct, CoconalaProduct]);

/** チャネルごとの生成物の付帯情報（商品の行に属さない欄） */
const productChannels = z
  .object({
    kindle: z
      .object({ catalogComment: text, catalogSchemaVersion: z.number().int(), updatedAt: text })
      .strict()
      .describe('Kindle の書籍全体の付帯情報（updateKindleCatalog が受け渡す _comment・schemaVersion・updatedAt）'),
  })
  .partial()
  .strict();

/** 全チャネルの商品を 1 ファイルに集めた正本（並びは channel → id。書き換えは npm run product） */
export const ConfigProducts = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    channels: productChannels.optional(),
    products: z.array(Product).superRefine(uniqueBy('id', '商品 id')),
    /**
     * note の記事 1 本ごとの単品価格（円）。キーはリポジトリ相対の article.md パス。記事の frontmatter の price は
     * ここからの写し（npm run product -- gen が書く）。新しい記事の price は gen がここへ取り込む
     */
    articlePrices: z
      .record(z.string().regex(/^content\/note\/.+\/article(-[^/]+)?\.md$/, 'content/note/…/article.md'), z.number().int().nonnegative())
      .optional()
      .describe('note の記事ごとの単品価格（キーは記事のパス・値は円）'),
  })
  .strict()
  .meta({ title: '商品の正本' });

// ---- 悩みと商品候補の地図（config/demand-map.json） --------------------------------------------

const HARM = z.enum(['H', 'A', 'R', 'M']);
const harmList = z.array(HARM).min(1).superRefine((xs, ctx) => {
  if (new Set(xs).size !== xs.length) flag(ctx, [], 'HARM が重複している');
});

/** 需要の証拠 1 件（観測した事実だけ。仮説は hypothesis 欄へ）。取れなかった値は value を書かず unverified に回す */
const demandEvidence = z
  .object({
    kind: z.enum(['gsc', 'ga4', 'sales', 'competitor', 'review', 'qa', 'video', 'research', 'owner']).describe('出所の種類（owner は運営者の実務経験・判断）'),
    summary: text.describe('何が観測されたか（1 文）'),
    value: text.optional().describe('数値（表示・クリック・販売数・価格・件数など。単位つき）'),
    source: text.describe('出典（データのパス#節・URL・文書のパス）'),
    observedAt: jstDate('観測日'),
  })
  .strict();

const painHub = z
  .object({
    title: text.describe('ハブの見出し（検索される言い方）'),
    status: z.enum(['idea', 'decided', 'live', 'dropped']).describe('idea=AI の候補 / decided=運営者が決めた / live=公開 / dropped=作らない'),
    path: z.string().regex(/^\//).optional().describe('公開した URL のパス'),
    positions: z.array(QID).describe('主に向ける立場（positions[].id）'),
    note: text.optional(),
  })
  .strict();

/** 悩みと商品候補の地図。配線は「悩み → 立場 → 資格・テーマ・法令 → 商品」。打ち手（ハブ・導線の実験）は experiments.json の demand.painId がこの悩みを指す */
export const ConfigDemandMap = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    updatedAt: jstDate('最終更新'),
    pains: z
      .array(
        z
          .object({
            id: QID,
            label: text.describe('悩み（読者の言葉）'),
            harm: harmList,
            depth: z.enum(['core', 'shallow']).describe('core=お金が動く主軸 / shallow=kazu-note と読者が重なるので深追いしない'),
            why: text.describe('この深さにした理由'),
            phrases: strList.describe('検索・相談で使われる言い方'),
            evidence: z.array(demandEvidence).describe('需要の証拠'),
            hypothesis: text.optional().describe('仮説（証拠と分ける）'),
            hubs: z.array(painHub).optional().describe('悩みごとのハブの候補'),
          })
          .strict(),
      )
      .min(1)
      .superRefine(uniqueBy('id')),
    positions: z
      .array(
        z
          .object({
            id: QID,
            label: text,
            status: z.enum(['live', 'candidate', 'hold']).describe('live=テーマ（topics.json の facet: audience）として公開 / candidate=証拠を見て検討中 / hold=見送り'),
            topic: QID.optional().describe('公開したテーマの slug（src/config/topics.json）'),
            pains: z.array(QID).min(1).describe('この立場で強い悩み（pains[].id）'),
            evidence: z.array(demandEvidence),
            note: text.optional(),
          })
          .strict(),
      )
      .min(1)
      .superRefine(uniqueBy('id')),
    candidates: z
      .array(
        z
          .object({
            id: z.string().regex(/^PC-\d{3}$/, 'PC-000 の形'),
            title: text,
            qualification: QID.describe('資格 id（qualification-registry.json）。資格をまたぐ商品は family の id'),
            pain: QID.describe('pains[].id'),
            positions: z.array(QID).describe('positions[].id'),
            axis: z.enum(['similar', 'differentiated']).describe('similar=類似商品（競合で売れている需要を品質・新しさ・形式・価格で取る）/ differentiated=差別商品（誰も満たしていない悩みを当事者の権威で取る）'),
            harm: harmList,
            readerProblem: text.describe('読者の課題'),
            value: text.describe('提供価値'),
            payReason: text.describe('無料との違い・支払う理由'),
            format: text.describe('形式（note マガジン・ココナラ・Kindle など）'),
            priceIdea: text.optional().describe('価格の案（確定値は商品の正本）'),
            demandEvidence: z.array(demandEvidence).min(1).describe('需要の証拠（類似＝競合の販売数・価格・レビュー / 差別＝悩みの一次情報と競合の論点の空白）'),
            unverified: strList.describe('未確認の点'),
            metric: text.describe('指標'),
            judgeDate: jstDate('判定日'),
            stopCondition: text.describe('停止条件'),
            nextCheck: text.describe('次の検証'),
            status: z.enum(['idea', 'decided', 'building', 'live', 'hold', 'stopped']).describe('idea=候補 / decided=運営者が作ると決めた / building=制作中 / live=販売中 / hold=保留（方針が変わるまで見送る・判定日の知らせから外す） / stopped=停止（作らない）'),
            productIds: z.array(text).optional().describe('販売を始めた商品 id（商品の正本の id）。実売の比較はこの id で売上を引く'),
            salesIds: z.array(text).optional().describe('売上記録（note の販売履歴）の productId が商品の id と違うときの id（bk-* など 売上台帳の旧系統）。productIds と合わせて実売を引く'),
            experimentId: z.string().regex(/^EXP-\d{3}$/).optional().describe('計測する実験（experiments.json）'),
            card: z.string().regex(/^DN-\d{4}$/).optional().describe('作業のカード（backlog）'),
          })
          .strict(),
      )
      .superRefine(uniqueBy('id')),
    research: z
      .object({
        intervalDays: z.number().int().positive().describe('外の調査（ディープリサーチ・競合の論点地図・需要の証拠）を回す間隔（日）。check-competitor-scan-due の demand が読む'),
        rotation: z.array(QID).min(1).describe('調査する資格の順番（1 回に 1 資格。買われる時期の 2〜3 か月前に番が来るように並べる）'),
        runs: z
          .array(
            z
              .object({
                date: jstDate('調査した日'),
                qualification: QID,
                scope: text.describe('何を調べたか'),
                notes: strList.describe('調査の記録の置き場（文書の節・調査メモ）'),
              })
              .strict(),
          )
          .describe('調査した回（古い順に追記）'),
      })
      .strict()
      .describe('四半期の外の調査の順番と記録（月次は台帳を読んで判定するだけ）'),
  })
  .strict()
  .superRefine((m, ctx) => {
    const pains = new Set(m.pains.map((p) => p.id));
    const positions = new Set(m.positions.map((p) => p.id));
    m.pains.forEach((p, i) =>
      (p.hubs ?? []).forEach((h, j) =>
        h.positions.forEach((id) => { if (!positions.has(id)) flag(ctx, ['pains', i, 'hubs', j, 'positions'], `立場 ${id} が positions に無い`); }),
      ),
    );
    m.positions.forEach((p, i) => p.pains.forEach((id) => { if (!pains.has(id)) flag(ctx, ['positions', i, 'pains'], `悩み ${id} が pains に無い`); }));
    m.candidates.forEach((c, i) => {
      if (!pains.has(c.pain)) flag(ctx, ['candidates', i, 'pain'], `悩み ${c.pain} が pains に無い`);
      c.positions.forEach((id) => { if (!positions.has(id)) flag(ctx, ['candidates', i, 'positions'], `立場 ${id} が positions に無い`); });
      if (c.status === 'live' && !(c.productIds ?? []).length) flag(ctx, ['candidates', i, 'productIds'], '販売中なのに商品 id が無い（実売を比べられない）');
    });
    m.positions.forEach((p, i) => { if (p.status === 'live' && !p.topic) flag(ctx, ['positions', i, 'topic'], '公開した立場はテーマの slug が要る'); });
    m.research.runs.forEach((r, i) => {
      if (i > 0 && r.date < m.research.runs[i - 1].date) flag(ctx, ['research', 'runs', i, 'date'], '調査の回は古い順に追記する');
      if (!m.research.rotation.includes(r.qualification)) flag(ctx, ['research', 'runs', i, 'qualification'], `${r.qualification} が rotation に無い`);
    });
  })
  .meta({ title: '悩みと商品候補の地図' });

/** 運営の固定費の表。月ごとに繰り返す費用だけを持ち、土曜の収集が月の費用（costYen）の計測記録を作る（scripts/fetch/record-operating-costs.mjs） */
export const ConfigOperatingCosts = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    items: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-z][a-z0-9-]*$/, '英小文字・数字・ハイフン'),
            label: text.describe('何の費用か'),
            monthlyYen: yen('税込の月額（年払いは 12 で割る）'),
            from: month.describe('計上を始める月'),
            to: month.optional().describe('計上を終える月（続いていれば書かない）'),
            note: text.optional().describe('金額の出どころ・契約の単位'),
          })
          .strict(),
      )
      .superRefine(uniqueBy('id'))
      .describe('固定費の行（空なら記録しない＝費用は欠測のまま）'),
  })
  .strict()
  .superRefine((m, ctx) => {
    m.items.forEach((x, i) => { if (x.to && x.to < x.from) flag(ctx, ['items', i, 'to'], '終える月が始める月より前'); });
  })
  .meta({ title: '運営の固定費の表' });

// ---- サイトの広い面の案内先（config/site-cta-surfaces.json・DN-1223） ------------------------------

const surfaceTile = z.object({ title1: text, title2: text }).strict();
const surfaceSeason = z
  .object({
    kind: z.enum(['before-exam', 'after-event']).describe('before-exam＝行事の日の終わりまで（days 日前から）、after-event＝行事の日の始めから days 日'),
    event: text.describe('exam-calendar.json の events の id'),
    days: z.number().int().positive().optional(),
    product: QID.describe('products.json の note の商品 id'),
    title: text.optional(),
    sub: text,
  })
  .strict()
  .superRefine((s, ctx) => {
    if (s.kind === 'after-event' && s.days === undefined) flag(ctx, ['days'], 'after-event は days（何日間）が要る');
  });

/** 資格トップ・記事の横の欄・記事末のタイル・/links の先頭から、note のどこへ案内するか。商品・行事・もくじの実在は check-cta-surfaces が見る */
export const ConfigSiteCtaSurfaces = z
  .object({
    _doc: text,
    _rules: text,
    schemaVersion: z.literal(1),
    qualifications: z.record(
      QID,
      z
        .object({
          lead: z.enum(['mokuji', 'product', 'none']),
          product: QID.optional(),
          reason: text.optional(),
          tile: surfaceTile.optional(),
          tileFirstStage: surfaceTile.optional(),
          seasons: z.array(surfaceSeason).optional(),
        })
        .strict()
        .superRefine((r, ctx) => {
          if (r.lead === 'mokuji' && !r.tile) flag(ctx, ['tile'], 'mokuji は tile（もくじタイルの見出し 2 行）が要る');
          if (r.lead === 'product' && !r.product) flag(ctx, ['product'], 'product は product（案内する商品 id）が要る');
          if (r.lead !== 'product' && r.product) flag(ctx, ['product'], 'product を書けるのは lead: product だけ');
          if (r.lead === 'none' && !r.reason) flag(ctx, ['reason'], 'none は reason（出さない理由）が要る');
          if (r.lead === 'none' && r.seasons?.length) flag(ctx, ['seasons'], 'none に季節の商品は書かない');
          for (const kind of ['before-exam', 'after-event']) {
            if ((r.seasons ?? []).filter((s) => s.kind === kind).length > 1) flag(ctx, ['seasons'], `${kind} は 1 資格に 1 つまで（売上の帰属の utm が種類ごとに 1 つ）`);
          }
        }),
    ),
  })
  .strict();

// ---- 買う前に試せる無料の見本（config/material-samples.json・DN-1563） ------------------------------

/** 商品 id の型 → 無料の見本。記事・見出しの実在と販売中の商品の網羅は check-learning-entry が見る */
export const ConfigMaterialSamples = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    rules: z
      .array(
        z
          .object({
            match: text.describe('商品 id の正規表現。上から最初に当たった行を使う'),
            doc: text.describe('見本を置いた記事の slug'),
            hash: text.optional().describe('記事の見出しの id'),
            kind: z.enum(['choice', 'written', 'oral', 'revision', 'figure']),
            label: text,
            fit: z.enum(['same', 'example']).describe('same=商品と同じ範囲の問題・解説、example=商品には入っていない練習例'),
            sample: text.optional().describe('src/lib/practice-samples.ts の ID'),
          })
          .strict()
          .superRefine((r, ctx) => {
            if (r.hash && r.sample) flag(ctx, ['hash'], '行き先は hash か sample のどちらか一方');
            try { new RegExp(r.match); } catch { flag(ctx, ['match'], '正規表現として読めない'); }
          }),
      )
      .min(1),
  })
  .strict();

// ---- 売上の商品名 → productId の対応表（config/sales-product-map.json） --------------------------

const salesMapEntry = z
  .object({
    names: z.array(text).min(1).describe('販売履歴に出る商品名（部分一致の目印。{} は可変部分）'),
    productId: text.describe('売上台帳（台帳 note.sales）の productId。{N}・{subject} などの可変部分を持てる'),
    note: text.optional().describe('価格・新設日などの補足'),
    examples: z.array(text).optional().describe('productId の具体例（check-sales-mapping が照合に使う）'),
  })
  .strict();

/** 売上の商品名 → productId の対応表。check-sales-mapping が台帳の productId・公開済み単品との照合に読む */
export const ConfigSalesProductMap = z
  .object({
    schemaVersion: z.literal(1),
    _doc: text,
    namingNote: text,
    unknownRule: text,
    sections: z
      .array(
        z
          .object({
            id: z.enum(['magazine', 'article', 'membership', 'coconala']),
            label: text,
            note: text.optional(),
            entries: z.array(salesMapEntry).min(1),
          })
          .strict(),
      )
      .superRefine(uniqueBy('id')),
    looseIds: z.array(text).describe('表の行に入らないが台帳に出てよい id（ワイルドカード・廃止済みの商品）'),
  })
  .strict()
  .meta({ title: '売上の productId 対応表' });
