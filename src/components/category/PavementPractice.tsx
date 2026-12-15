import Disclosure from '@/components/ui/Disclosure/Disclosure';
import Link from 'next/link';
import { examYearLabel } from '@/lib/exam-year.mjs';

export const GRADES = [1, 2] as const;
export const REIWA_YEARS = [8, 7, 6, 5, 4] as const; // 新年度は先頭に追加するだけ
export const pastExamHref = (grade: number, year: number) => `/exam/pavement/past-exams/grade-${grade}-r${String(year).padStart(2, '0')}`;

// 数値・条件は演習用の自作例。施工の規格値や協会の出題文を転用しない。
const practice = [
  [
    ['横断勾配', '幅3.5 mの車線を片側に2%下げます。両端の高低差は7 mm、70 mm、700 mmのどれですか。', '70 mmです。勾配2%は水平距離1 mにつき20 mm。3.5 × 0.02 = 0.07 mです。'],
    ['必要な混合物の質量', '延長120 m、幅3.5 m、仕上がり厚さ5 cm、締固め後の密度2.35 t/m³。ロスを除く質量は何tですか。', '厚さを0.05 mに直し、120 × 3.5 × 0.05 = 21 m³。これに密度を掛けて49.35 tです。'],
    ['締固め度', '基準密度2.400 g/cm³、現場密度2.328 g/cm³。締固め度は何%ですか。', '現場密度を基準密度で割り、100を掛けると97%です。数値だけで合否を決めず、問題に示された規格と照合します。'],
    ['運搬計画', '敷均しに毎時60 t必要です。1台8 t、積込みから次の積込みまで48分とすると、待ち時間を除いた最小台数は何台ですか。', '1台の供給量は8 × 60 ÷ 48 = 10 t/時。60 ÷ 10 = 6台です。所要時間に往復が含まれているので、さらに2倍する必要はありません。'],
    ['合成粒度', '同じふるいの通過質量百分率が骨材Aは80%、Bは20%。乾燥質量でAを3、Bを2の割合で混ぜると通過率は何%ですか。', '通過分を質量比で加重平均します。（80 × 3 ＋ 20 × 2）÷ 5 = 56%。それぞれを半量ずつとする単純平均とは異なります。'],
  ],
  [
    ['舗装面積', '長さ80 m、幅4 mの長方形から、施工しない面積12 m²を除きます。施工面積は何m²ですか。', '80 × 4 − 12 = 308 m²です。控除する部分の単位が面積であることを確かめます。'],
    ['路盤の体積', '面積200 m²、仕上がり厚さ15 cmの路盤の完成体積は、3 m³、30 m³、300 m³のどれですか。', '30 m³です。15 cmは0.15 mなので、200 × 0.15とします。運搬時のほぐした体積とは区別します。'],
    ['縦断勾配', '水平距離50 mで高さが1.5 m上がります。上り勾配を%で表してください。', '1.5 ÷ 50 × 100 = 3%です。高さと水平距離を同じ単位にそろえます。'],
    ['測点の数', '起点と終点を含め、延長100 mの区間で20 mごとに厚さを確認します。測点は何か所ですか。', '0、20、40、60、80、100 mの6か所です。区間は5つでも起点を含めるので1を足します。'],
    ['材料の配合', '乾燥質量でAとBを3対2で混ぜ、合計10 tにします。Bは何t必要ですか。', '全体を5等分したうち2つ分なので、10 × 2 ÷ 5 = 4 tです。Aの6 tと足して10 tに戻れば検算できます。'],
  ],
];

export default function PavementPractice() {
  return <div className="mt-3 text-sm leading-6 text-(--ink-body)">
    <nav aria-label="一般試験の年度別解説" className="mb-4">
      <h3 className="font-bold">一般試験の年度別解説</h3>
      <p>協会の問題を開き、下の年度から解き方と根拠を確認できます。分野別の採点は、根拠と解答を確認できた問題に限ります。</p>
      {GRADES.map((grade) => <ul key={grade} className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        <li className="font-bold">{grade}級</li>
        {REIWA_YEARS.map((year) => {
          const href = pastExamHref(grade, year);
          const label = examYearLabel(`r${year}`);
          return <li key={year}>
            <Link href={href} className="focus-ring inline-flex min-h-11 min-w-11 items-center justify-center px-3 text-(--accent) underline"
              aria-label={`${grade}級 ${label}の解説`}
              data-cta="nav" data-cta-label={href} data-cta-placement="pavement-year">{label}</Link>
          </li>;
        })}
      </ul>)}
    </nav>
    <p>一般試験の計算練習用に作った例題です。解説は当サイト独自のものです。実際の出題は
      <a href="https://www.dohkenkyo.or.jp/shikakushiken/pavement/shikakusyutoku/kakomondai/" className="focus-ring text-(--accent) underline">日本道路建設業協会の過去の試験問題</a>で確認できます。</p>
    {practice.map((set, index) => <Disclosure id={'pavement-practice-' + (index + 1)} key={index}
      variant="plain" className="mt-2" summaryClassName="py-2 font-bold text-(--accent)"
      summary={(index + 1) + '級の計算を5問解く'}>
      <ol className="list-decimal space-y-4 pl-5">
        {set.map(([topic, question, answer]) => <li key={topic}>
          <strong>{topic}</strong><p>{question}</p>
          <Disclosure variant="plain" summary="答えと計算手順" summaryClassName="py-2 text-(--accent)">
            <p className="bg-(--accent-fill) p-3">{answer}</p>
          </Disclosure>
        </li>)}
      </ol>
    </Disclosure>)}
  </div>;
}
