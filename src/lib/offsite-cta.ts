/**
 * 記事 slug → ココナラ（外部チャネル）CTA のマッピング (Single Source of Truth)
 *
 * note 有料マガジンの magazine-placement.ts と直交する「外部チャネル導線」の SoT。
 * 設計方針:
 * - **高適合ページに限定**して出す（全記事に撒かない）。対象は土木二次（経験記述／年度別過去問／学科記述／
 *   直前対策）と総監 記述系。1ページ最大 3 枚に抑える（クロップ防止）。1級/2級は slug prefix で PDF を出し分け。
 * - 表示の最終可否は coconala-services.ts の status='listed' で決まる
 *   （listed 以外は自動非表示＝出品前の wire-ahead）。ここでは「どのページに何を出すか」だけを定義する。
 * - 外部 URL に UTM は付けない（計測が外部で完結しパラメータが無駄に露出するため。links-hub.md と同方針）。
 *   クリック計測は data-cta="coconala" で AnalyticsProvider が拾う。
 * - ココナラは A8 の商品リンク（coconalaAffiliateHref・会員登録 ¥100）経由で出す（2026-09-24〜）。
 *   affiliate=true の項目は描画側で PR 表記・rel=sponsored・計測ピクセル（1 ページ 1 発）を付ける。
 */
import { listedCoconalaServices } from './coconala-services';
import { coconalaAffiliateHref } from '@/config/affiliate-creatives';
import { beforeExamCatch, isAfterExamDay, withTensakuDeadline } from '@/lib/exam-dates';
import { activeSeason } from '@/lib/cta-surfaces';

export type OffsiteChannel = 'coconala';

export interface OffsiteCtaItem {
  readonly channel: OffsiteChannel;
  readonly href: string;
  readonly shortTitle: string;
  readonly price: string;
  /** 文脈連動の1行コピー（なぜこの記事の読者に効くか） */
  readonly catch: string;
  /** GA4 の data-cta-label */
  readonly trackLabel: string;
  /** A8 経由のアフィリリンクか（PR 表記・rel=sponsored・計測ピクセルの対象） */
  readonly affiliate: boolean;
}

/** 締切つきの文言は now で作る（モジュール読み込み時刻で固定しない） */
type CatchText = string | ((now: number) => string);

interface OffsiteRule {
  readonly test: RegExp;
  readonly coconala?: readonly string[];
  readonly coconalaCatch?: CatchText;
  /** 出品ごとに文言を変えるとき（添削と診断を並べるなど）。無い出品は coconalaCatch */
  readonly coconalaCatchById?: Readonly<Record<string, CatchText>>;
  /** この試験の当日までだけ出す（翌日からのビルドでは出さない）。試験前だけ意味のある導線に使う */
  readonly until?: { readonly examId: string; readonly eventId: string };
  /** この時期だけ出す（偽の間は次のルールへ進む）。口頭試験のように期間で決まる導線に使う */
  readonly active?: (nowMs: number) => boolean;
}

// slug は category prefix 付きの完全形（例: civil-construction-1-secondary-experience-writing-guide）。
// OFFSITE_RULES は上から最初にマッチした1件のみ採用（find）。パターンは相互排他に保つ。
// 2026-09-30: 出品中（listed）の 6 件を配線。旧ルールは恒久廃止（retired）3件と試験後まで一時休止の出品だけを指し、
// 主任技士のルールも無かったため、2級・主任技士のページにココナラ導線が 1 枚も出ていなかった。retired を指すルールは tests/offsite-cta.test.mjs が落とす。
// 試験後まで一時休止（pauseReason:'absence'）の PDF はルールに残し、復帰したら自動で出す。総監 記述系は分析 PDF が retired でルールごと外した。
// coconala-2kyu-tensaku（absence）は 3 テーマ版と同じ添削なので載せない（復帰時に添削が 2 枚並ぶ）。
// 2026-10-26: 経験記述の添削・作成を 1級・2級とも coconala-tensaku-4theme（services/4418735）の 1 本へ集約した（DN-0538）。
// 2026-11-12: 1級・2級の教材フルパック（4341188・4341191）を販売実績 0・評価なしのままアーカイブした（retired）。来季は新しく出品し直す。
// 級・テーマ数・骨子の相談はオプションで選ぶ。予想模試 PDF 2 本はアーカイブし、模試は note の予想模試へ一本化した（DN-0442）。
const OFFSITE_RULES: readonly OffsiteRule[] = [
  {
    // 施工経験記述（1級）: 読者が自分の工事で答案を書く高 intent ページ。人の添削と骨子からの指導が最も刺さる。
    test: /^civil-construction-1-secondary-experience-writing-(guide|examples)$/,
    coconala: ['coconala-tensaku-4theme'],
    coconalaCatch: (now) => beforeExamCatch('civil-construction-1', 'second', '全5テーマの答案を24時間で見てほしい方へ。', now),
  },
  {
    // 施工経験記述（2級）。
    test: /^civil-construction-2-secondary-experience-writing-(guide|examples|by-theme)$/,
    coconala: ['coconala-tensaku-4theme'],
    coconalaCatch: (now) => beforeExamCatch('civil-construction-2', 'second', '全3テーマの答案を24時間で見てほしい方へ。', now),
  },
  {
    // 1級 二次 年度別過去問（secondary-r03〜r09）: 模範答案を読んだあとに自分の答案を見てもらう。
    test: /^civil-construction-1-secondary-r0[3-9]$/,
    coconala: ['coconala-tensaku-4theme'],
    coconalaCatch: '過去問の模範答案を読んだら、次は自分の答案を見てもらう番です。',
  },
  {
    // 2級 二次 年度別過去問。
    test: /^civil-construction-2-secondary-r0[3-9]$/,
    coconala: ['coconala-tensaku-4theme'],
    coconalaCatch: '過去問の模範答案を読んだら、次は自分の答案を見てもらう番です。',
  },
  {
    // 1級 二次 入門・直前対策。
    test: /^civil-construction-1-(secondary-getting-started|guide-last-minute-2026)$/,
    coconala: ['coconala-tensaku-4theme'],
    coconalaCatch: '直前の総仕上げに、自分の答案を24時間で見てもらう。',
  },
  {
    // 2級 二次 入門・直前2週間。
    test: /^civil-construction-2-secondary-(getting-started|last-two-weeks-plan)$/,
    coconala: ['coconala-tensaku-4theme'],
    coconalaCatch: '直前の総仕上げに、自分の答案を24時間で見てもらう。',
  },
  {
    // 資格トップ（カテゴリ hub・slug はカテゴリ名そのもの）。SNS から着地する入口（2026-09-27 配線監査 DN-0364）。
    test: /^civil-construction-1$/,
    coconala: ['coconala-tensaku-4theme'],
    coconalaCatch: '自分の答案を見てほしい方・まだ書けていない方へ。',
  },
  {
    test: /^civil-construction-2$/,
    coconala: ['coconala-tensaku-4theme'],
    coconalaCatch: '自分の答案を見てほしい方・まだ書けていない方へ。',
  },
  {
    // 施工経験記述 文字数チェッカー（/tools/keiken-charcount）。答案を書いている最中の人が来る。
    test: /^tools-keiken-charcount$/,
    coconala: ['coconala-tensaku-4theme'],
    coconalaCatch: '字数が収まったら、次は中身。自分の答案を見てほしい方へ。',
  },
  {
    test: /^civil-construction-2-secondary-grading-and-partial-credit$/,
    coconala: ['coconala-tensaku-4theme'],
    coconalaCatch: '施工経験記述の答案を、設問への適合と具体性から確かめたい方へ。',
  },
  {
    test: /^concrete-chief-engineer-guide-trends$/,
    coconala: ['coconala-cce-monthly'],
    coconalaCatch: (now) => withTensakuDeadline('concrete-chief-engineer', 'exam', '傾向を確認したら、小論文を人の目で確かめたい方へ。', now),
  },
  {
    // コンクリート主任技士: 資格トップと小論文ガイド。月額の添削（書き直しの確認つき）。
    // 2026-11-16: 診断（1本・A/B/C 判定のみ・¥2,000）を添削の隣に足す。/links にしか出ていなかった（DN-1222）
    test: /^concrete-chief-engineer(-guide-(essay|overview))?$/,
    coconala: ['coconala-cce-monthly', 'coconala-cce-essay-shindan'],
    coconalaCatch: (now) => withTensakuDeadline('concrete-chief-engineer', 'exam', '小論文を毎月、書き直しまで人の目で確かめたい方へ。', now),
    coconalaCatchById: {
      'coconala-cce-essay-shindan': (now) => withTensakuDeadline('concrete-chief-engineer', 'exam', '書いた小論文1本の出来と、減点の大きい箇所だけを知りたい方へ。', now),
    },
  },
  {
    // 技術士 建設部門の口頭試験ガイド: 筆記合格者が「業務経歴をコンピテンシーの言葉で説明できない」と迷うページ（2026-11-12 運営者指示）。
    // note の口頭試験対策は magazine-placement が出す。こちらは本人の経歴から想定質問を作るテキスト完結のサービス。
    // 口頭試験の日付は exam-calendar に無いので until は付けない（出品を休止すれば listed から外れて消える）。
    test: /^pe-construction-koutou-shiken$/,
    coconala: ['coconala-pe-construction-monthly'],
    coconalaCatch: '口頭試験の想定問答も、月額の添削で見ます。',
  },
  {
    // 技術士 建設部門の論文の入口（必須Iの解答例・論文の書き方・選択科目の書き分け・論点キーワード）: 自分の答案を直してほしい読者（2026-11-12 出品）。
    test: /^pe-construction-(guide-required-essay|hissu-kamoku-kaitourei|pe-secondary-essay-guide|sentaku-kamoku-kakiwake|[a-z-]+-ronbun-keyword)$/,
    coconala: ['coconala-pe-construction-tensaku'],
    coconalaCatch: '読んだ型で自分の答案を書いたら、発注者の目で1問ずつ赤入れします。',
  },
  {
    // 技術士 総監の記述式（戦略・ペルソナ・年度別とパターンの模範論文）。
    test: /^pe-comprehensive-management-(essay-exam-strategy|essay-persona-guide|essay-pattern-cross-year-application|(?:h\d{2}|r\d{2}|pattern)-essay-[a-z-]+)$/,
    coconala: ['coconala-pe-sokan-tensaku'],
    coconalaCatch: '模範論文を読んだら、自分の記述式を管理の視点とトレードオフまで添削します。',
  },
  {
    // 技術士 総監・上下水道の口頭試験: 筆記合格発表から 1 月末まで、資格トップと総監の令和の記述式の過去問に出す。
    // note の口頭試験の教材と同じ期間（config/site-cta-surfaces.json の after-event）だけ出す。
    test: /^pe-comprehensive-management(-r0[1-9]-secondary)?$/,
    coconala: ['coconala-pe-sokan-monthly'],
    coconalaCatch: '口頭試験の想定問答も、月額の添削で見ます。',
    active: (now) => activeSeason('pe-comprehensive-management', now, 'after-event') !== null,
  },
  {
    test: /^pe-water-supply$/,
    coconala: ['coconala-pe-water-monthly'],
    coconalaCatch: '口頭試験の想定問答も、月額の添削で見ます。',
    active: (now) => activeSeason('pe-water-supply', now, 'after-event') !== null,
  },
  {
    // 技術士 総監の出願（業務経歴票）。業務内容の詳細は総監の月額の添削の対象（2026-11-30・単独の添削は休止）。
    test: /^pe-comprehensive-management-exam-application-guide$/,
    coconala: ['coconala-pe-sokan-monthly'],
    coconalaCatch: '業務内容の詳細も、月額の添削で課題と成果のつながりまで見ます。',
  },
  {
    // 技術士 上下水道部門の必須科目・選択科目のガイド。
    test: /^pe-water-supply-guide-(hissu-kamoku|sentaku-kamoku)$/,
    coconala: ['coconala-pe-water-tensaku'],
    coconalaCatch: '上水道・下水道の答案を、1問ずつ添削します。',
  },
  {
    // コンクリート主任技士: 択一の過去問・教科書（流入は資格トップに次いで多い）。択一と小論文は同じ日に受けるので、
    // 本試験の当日までだけ小論文の添削へ送る（2026-11-02 運営者承認・docs/strategy/03「ココナラ: 入口と月額の 2 段」）。
    test: /^concrete-chief-engineer-(primary|textbook)-/,
    coconala: ['coconala-cce-monthly'],
    coconalaCatch: (now) => withTensakuDeadline('concrete-chief-engineer', 'exam', '小論文も同じ日の本試験です。択一の仕上げと並行して、小論文を人の目で確かめたい方へ。', now),
    until: { examId: 'concrete-chief-engineer', eventId: 'exam' },
  },
];

function resolveCatch(text: CatchText, now: number): string {
  return typeof text === 'function' ? text(now) : text;
}

/**
 * 記事 slug に対して出す外部チャネル CTA を解決する。
 * 非対象ページ・未 listed の商品は空配列（＝非表示）。
 */
export function resolveOffsiteCta(slug: string, now: number = Date.now()): OffsiteCtaItem[] {
  const rule = OFFSITE_RULES.find((r) => r.test.test(slug) && !(r.until && isAfterExamDay(r.until.examId, r.until.eventId, now)) && (!r.active || r.active(now)));
  if (!rule) return [];
  const items: OffsiteCtaItem[] = [];

  if (rule.coconala?.length) {
    const listed = listedCoconalaServices();
    for (const id of rule.coconala) {
      const svc = listed.find((s) => s.id === id);
      if (!svc) continue;
      items.push({
        channel: 'coconala',
        href: coconalaAffiliateHref(svc.serviceUrl),
        shortTitle: svc.shortTitle,
        price: svc.price,
        catch: resolveCatch(rule.coconalaCatchById?.[id] ?? rule.coconalaCatch ?? '', now),
        trackLabel: `offsite-${id}`,
        affiliate: true,
      });
    }
  }

  return items;
}
