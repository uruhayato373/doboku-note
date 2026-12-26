import Link from 'next/link';
import catalog from '../../../config/products.json';
import calendar from '../../../config/exam-calendar.json';
import { getMagazine, buildMagazineUrl, type MagazineId } from '@/lib/note-magazines';
import { examDayEndUtcMs, examDayStartUtcMs } from '@/lib/exam-dates';
import { partsOf, type Offer } from '@/lib/study-selection';
import PeStudyPicker, { type PeSubjectOffers } from './PeStudyPicker';
import { articlesOf, isAnswer, type PeArticle } from '@/lib/pe-study-offers';
import peArticles from '@/config/pe-construction-articles.json';
import { PE_CONSTRUCTION_SUBJECTS } from '@/lib/pe-construction-subjects';
import { getPublicDocPath } from '@/lib/content-routes';
import PeWaterChoice from './PeWaterChoice';
import OwnedMaterialsPicker from './OwnedMaterialsPicker';
import { ownedData } from '@/lib/owned-materials-data';
import StudyPicker, { ApplicationNotice, type StudyGoal } from './StudyPicker';
import SurveyPractice from './SurveyPractice';
import PavementPractice, { GRADES, REIWA_YEARS, pastExamHref } from './PavementPractice';
import PavementTrainer from './PavementTrainer';
import { readLocalPost } from '@/lib/local-post-reader';
import { parsePavementQuestions } from '@/lib/pavement-questions.mjs';

function AnnualTraining() {
  const questions = GRADES.flatMap(grade => REIWA_YEARS.flatMap(year => {
    const href = pastExamHref(grade, year);
    const source = readLocalPost('pavement/' + href.split('/').pop() + '/article.mdx');
    return source ? parsePavementQuestions(source, grade, year, href) : [];
  }));
  return questions.length ? <PavementTrainer questions={questions} /> : null;
}

const rows = new Map(catalog.products.map(p => [p.id, p]));
const surveyGoals: StudyGoal[] = [
  { label: '士補｜紙で過去問を解く', parts: ['assistant-surveyor-pdf'], help: '測量士補の択一式を年度ごとに印刷できます。' },
  { label: '士補｜一問一答で復習', parts: ['assistant-surveyor-anki-note'], help: '通勤中など、短い時間で用語を確認したい方向けです。' },
  { label: '士補｜過去問と一問一答', parts: ['assistant-surveyor-pdf', 'assistant-surveyor-anki-note'], help: '士補用の2教材のうち、足りない分を表示します。' },
  { label: '士補｜計算を手で解き直す', parts: ['assistant-surveyor-tekeisan-48'], help: '符号・桁・単位のミスを、基本24問と復習24問の筆算で直します。' },
  { label: '士午前｜過去問を印刷', parts: ['surveyor-gozen-pdf'], help: '測量士午前の択一式を紙で解くためのPDFです。' },
  { label: '士午後｜記述を分野別に', parts: ['surveyor-gogo-bunya-magazine'], help: '必須と選択分野の解き方を比べます。1分野だけなら収録記事の単品も確認してください。' },
  { label: '士午後｜計算の途中式', parts: ['surveyor-keisan-20'], help: '計算の手順だけを20の型で復習できます。' },
  { label: '士午後｜No.1の短文を書き直す', parts: ['surveyor-gogo-tanbun-20'], help: '書き出せない短文記述を、基本10題と復習10題で推敲します。' },
  { label: '士午後｜記述と計算', parts: ['surveyor-gogo-bunya-magazine', 'surveyor-keisan-20'], help: '午後の2教材が対象です。午前のPDFは含みません。' },
  { label: '士｜午前と午後の両方', parts: ['surveyor-gozen-pdf','surveyor-gogo-bunya-magazine','surveyor-keisan-20'], help: '測量士の午前と午後から、未購入の範囲だけを表示します。' },
];
const pavementGoals = (['pavement-1', 'pavement-2'] as const).flatMap((key, index) => {
  const grade = (index + 1) + '級｜';
  const essay = key === 'pavement-1' ? 'pavement-1-keiken-magazine' : 'pavement-2-keiken';
  const choice = key + '-sentaku-hinshutsu';
  // 2026-12-20: 1級は経験記述の推敲16事例、2級は選択の穴埋め80空欄を演習の単品として足す（DN-1460）
  const drill = key === 'pavement-1'
    ? { label: grade + '経験記述を書き直す', parts: ['pavement-1-keiken-suikou-16'], help: '書いた答案の課題・対策・結果を、基本8事例と復習8事例で推敲します。' }
    : { label: grade + '選択の穴埋めを解き直す', parts: ['pavement-2-sentaku-anaume-80'], help: '語群から選ぶ空欄を、基本8組と復習8組で解き直します。' };
  return [
    { label: grade + '問1の経験記述', parts: [essay], help: '自分の工事の課題と対策を、答案例と比べて整理できます。' },
    { label: grade + '問2〜5の選択問題', parts: [choice], help: index ? '空欄の前後から用語を選ぶ練習に使えます。' : '計算や短文記述の根拠を確認できます。' },
    { label: grade + '経験記述と選択問題', parts: [essay, choice], help: '応用試験が対象です。一般試験は無料の計算練習を使ってください。' },
    drill,
  ];
});

function studyOffers(category: 'surveyor' | 'pavement'): Offer[] {
  const scopes = category === 'surveyor' ? ['surveyor','assistant-surveyor'] : ['pavement-1','pavement-2'];
  return catalog.products.flatMap(p => {
    if (p.channel !== 'note' || !scopes.includes(p.qualification)) return [];
    const item = getMagazine(p.id as MagazineId);
    if (!item || item.retiredAt) return [];
    return [{ id: p.id, title: item.shortTitle ?? item.title, parts: partsOf(rows, p.id),
      href: buildMagazineUrl(item, category + '-selector-' + p.id) }];
  });
}

const sortKey = (a: PeArticle) => [a.year, a.kind, a.section, a.theme].join('|');

/** 収録記事の年度・区分・note キー。表に無い記事は構成の誤りなので、案内を作らずに止める */
function peArticlesOf(id: string): PeArticle[] {
  const table: Record<string, { kind: string | null }> = peArticles.articles;
  return articlesOf(rows, id).map((ref) => {
    if (!table[ref]) throw new Error('npm run build-pe-study-articles を実行してください ' + ref);
    return table[ref];
  }).filter(isAnswer).map((row) => row as PeArticle).sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
}

/** 建設部門の教材。年度のセットは公開中の科目だけ。収録は products.json の members / includes から数える */
function peStudy(): { required: PeArticle[]; subjects: PeSubjectOffers[] } {
  const offerOf = (id: string): Offer | null => {
    const item = rows.has(id) ? getMagazine(id as MagazineId) : undefined;
    if (!item || item.retiredAt) return null;
    return { id, title: item.shortTitle ?? item.title, parts: peArticlesOf(id).map((a) => a.id), href: buildMagazineUrl(item, 'pe-construction-selector-' + id) };
  };
  const REQUIRED = 'pe-construction-required-magazine';
  const required = offerOf(REQUIRED);
  if (!required) return { required: [], subjects: [] };
  const subjects = PE_CONSTRUCTION_SUBJECTS.flatMap(({ key, label }) => {
    if (key === 'required') return [];
    const magazineId = `pe-construction-${key}-magazine`;
    const [elective, pack, r08, r07] = ['magazine', 'pack', 'r08-set', 'r07-set'].map((kind) => offerOf(`pe-construction-${key}-${kind}`));
    if (!elective || !pack) return [];
    return [{
      key, label, elective: peArticlesOf(magazineId),
      offers: [required, elective, r08, r07, pack].filter((o): o is Offer => !!o),
      samples: [
        { label: `令和8年度 ${label}の過去問`, href: getPublicDocPath(`pe-construction-r08-${key}`) },
        { label: '令和8年度 必須科目Iの過去問', href: getPublicDocPath('pe-construction-r08-required') },
      ],
    }];
  });
  return { required: peArticlesOf(REQUIRED), subjects };
}

const links: Record<"surveyor" | "pavement", readonly (readonly [string, string, string, string, string])[]> = {
  surveyor: [
    ['測量士補', '電卓なしで最確値を出す', '/exam/surveyor/primary/r07#no3', '角度で解き直す', '/exam/surveyor/primary/r04#no3'],
    ['測量士 午前', '水準測量で標高を求める', '/exam/surveyor/past-exams/gozen-r08#no13', '分野から選ぶ', '/exam/surveyor/guide/gozen-bunya'],
    ['測量士 午後', '必須と選択4分野を比べる', '/exam/surveyor/guide/gogo-bunya', '令和8年の問題を解く', '/exam/surveyor/past-exams/gogo-r08'],
  ],
  pavement: [
    ['問1 経験記述', '自分の工事の課題と対策を書く', '/exam/pavement/guide/keiken-kijutsu', '答案の組み立て', '/exam/pavement/guide/ouyou-kotaekata'],
    ['問2〜5 選択', '設計・材料・施工・補修を比べる', '/exam/pavement/guide/sentaku-hinshutsu', '学習の順番', '/exam/pavement/guide/study-plan'],
  ],
} as const;

export default function StudyRoutes({ category }: { category: string }) {
  if (category === 'pe-construction') return <section id="study-path" aria-label="教材の選び方" className="mt-5 scroll-mt-24">
    <PeStudyPicker {...peStudy()} />
  </section>;
  if (category === 'pe-water-supply') return <section id="study-path" aria-label="教材の選び方" className="mt-5 scroll-mt-24">
    <PeWaterChoice />
  </section>;
  if (category === 'pe-comprehensive-management' || category === 'civil-construction-1' || category === 'civil-construction-2') {
    return <section id="study-path" aria-label="教材の選び方" className="mt-5 scroll-mt-24">
      <OwnedMaterialsPicker scope={category} {...ownedData(category)} />
    </section>;
  }
  if (category !== 'surveyor' && category !== 'pavement') return null;
  const survey = category === 'surveyor';
  const exam = calendar.exams.surveyor;
  const [year, month, day] = exam.events.applicationDeadline.date.split('-');
  return <section id="study-path" aria-labelledby="path-title" className="mt-5 scroll-mt-24">
    {survey && <ApplicationNotice start={examDayStartUtcMs('surveyor','applicationOpen')} end={examDayEndUtcMs('surveyor','applicationDeadline')}
      date={year + '年' + Number(month) + '月' + Number(day) + '日'} source={exam.source} />}
    <h2 className="mt-5 text-lg font-bold text-(--ink)" id="path-title">{survey ? '受ける区分から一問試す' : '一般と応用、どこから始める？'}</h2>
    <Link className="focus-ring inline-flex min-h-11 items-center font-bold text-(--accent) underline"
      href={survey ? '/exam/surveyor/guide/start-study' : '/exam/pavement/guide/study-plan'}>
      {survey ? '30日・60日・90日の学習計画を選ぶ' : '1級・2級別に学習の順番を決める'}
    </Link>
    {survey && <SurveyPractice />}
    {!survey && <>
      <p className="mt-2 text-sm leading-6 text-(--ink-body)">一般試験の免除は合格年度と申請の有無で変わります。
        <Link className="focus-ring text-(--accent) underline" href="/exam/pavement/guide/overview">受験区分を確認</Link>し、応用のみ受ける方は問1から始めましょう。</p>
      <PavementPractice />
      <AnnualTraining />
    </>}
    <ul className="mt-2 divide-y divide-(--rule-soft)" data-cta="nav" data-cta-label={category + '-study-route'}>
      {links[category].map(([label, text, href, next, other]) => <li key={label} className="py-2 text-sm sm:flex sm:items-center sm:gap-4">
        <strong className="block text-(--ink) sm:w-28">{label}</strong>
        <Link data-cta-label={href} href={href} className="focus-ring flex min-h-11 flex-1 items-center font-bold text-(--accent) hover:underline">{text} →</Link>
        <Link data-cta-label={other} href={other} className="focus-ring inline-flex min-h-11 items-center text-(--ink-body) underline">{next}</Link>
      </li>)}
    </ul>
    <StudyPicker scope={category} offers={studyOffers(category)} goals={survey ? surveyGoals : pavementGoals} />
  </section>;
}
