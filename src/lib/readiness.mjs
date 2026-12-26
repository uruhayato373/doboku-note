/**
 * 独学の準備診断。既習の自己申告と例題の回答から「最初に学ぶ単元」を決める。画面は src/app/tools/readiness-check。
 * 合格の確率は出さない。日数の計算はしない（学習計画は /tools/study-plan）。
 * 例題は当サイトで作ったもので、公式の試験問題ではない。
 */

const unit = (id, label, href, question, choices, answer, why) => ({ id, label, href, question, choices, answer, why });
const C1 = '/exam/civil-construction-1';
const PE = '/exam/pe-construction';

export const COURSES = {
  civil: {
    qualification: 'civil-construction-1',
    units: [
      unit('earthwork', '土工', `${C1}/guide/earthwork-key-points`, '盛土の締固めで、同じ締固め方法なら乾燥密度がもっとも大きくなる含水比はどれですか。', ['最適含水比', '液性限界', 'できるだけ乾いた状態'], 0, '締固め曲線の頂点が最大乾燥密度で、そのときの含水比が最適含水比です。'),
      unit('concrete', 'コンクリート', `${C1}/guide/concrete-key-points`, 'コンクリートを2層に分けて打ち込むとき、棒状バイブレータの扱いとして適切なものはどれですか。', ['上層だけに挿入する', '下層へ10cm程度挿入する', '型枠の外からだけ振動を与える'], 1, '下層へ挿入して上層と下層を一体にします。'),
      unit('foundation', '基礎工', `${C1}/guide/foundation`, '場所打ち杭のオールケーシング工法で、掘削中の孔壁を主に保つものはどれですか。', ['ベントナイト安定液', '鋼製のケーシングチューブ', '掘削した土の水圧'], 1, 'ケーシングチューブを圧入しながら、内側の土をハンマーグラブで掘ります。'),
      unit('law', '法規', `${C1}/guide/law-key-points`, '労働基準法の法定労働時間の原則はどれですか。', ['1日8時間・1週40時間', '1日8時間・1週48時間', '1日10時間・1週40時間'], 0, '労働基準法第32条の原則です。'),
      unit('schedule', '工程管理', `${C1}/guide/schedule-management`, 'ネットワーク式工程表のクリティカルパスの説明として正しいものはどれですか。', ['作業数がもっとも多い経路', '余裕日数がもっとも大きい経路', '開始から終了までの所要日数がもっとも長い経路'], 2, 'もっとも長い経路の日数が全体の工期になります。'),
      unit('safety', '安全管理', `${C1}/guide/safety-management`, '墜落のおそれがある箇所で、作業床を設けることが原則として求められる高さはどれですか。', ['1.5m以上', '2m以上', '5m以上'], 1, '労働安全衛生規則第518条は、高さ2m以上の箇所を対象にしています。'),
    ],
    writing: { id: 'writing', label: '第二次検定の経験記述', href: `${C1}/secondary/experience-writing-guide` },
    practice: { id: 'practice', label: '出題傾向と過去問の進め方', href: `${C1}/guide/strategy` },
  },
  pe: {
    qualification: 'pe-construction',
    units: [
      unit('task', '課題の抽出（必須科目I 設問1）', `${PE}/guide/required-essay`, '「多面的な観点から3つの課題を抽出し、観点を明記したうえで示せ」への書き方として適切なものはどれですか。', ['同じ観点の課題を3つ並べる', '課題ごとに異なる観点を先に示し、その観点の課題を書く', '最初から解決策を3つ書く'], 1, '観点を明記し、異なる観点から課題を立てます。'),
      unit('solution', '最重要課題と解決策（設問2）', `${PE}/guide/required-essay`, '設問2の書き方として適切なものはどれですか。', ['最重要とした理由を示し、その課題に対する解決策を複数書く', '3つの課題すべてに解決策を1つずつ書く', '理由は書かずに解決策を1つ書く'], 0, '1つの課題を理由とともに選び、複数の解決策を示します。'),
      unit('risk', '新たに生じる懸念と対策（設問3）', `${PE}/guide/required-essay`, '週休2日の確保を解決策にしたとき、設問3の懸念として論理がつながるものはどれですか。', ['解決策と関係のない地震の発生', '小規模工事で費用が増え、受注を避けられる', '設問1の課題をもう一度挙げる'], 1, '自分が示した解決策を実行して生じる副作用を書き、対策を対応させます。'),
      unit('ethics', '技術者倫理と社会の持続性（設問4）', `${PE}/guide/required-essay`, '設問4の書き方として適切なものはどれですか。', ['倫理綱領の条文だけを写す', '解答した解決策を進める場面に即して、公益の確保と持続性の留意点を書く', '自分の資格取得の抱負を書く'], 1, '自分の答案の業務場面に結び付けて、要件と留意点を述べます。'),
    ],
    writing: { id: 'writing', label: '答案を通しで書く練習', href: `${PE}/guide/pe-secondary-essay-guide` },
    practice: { id: 'practice', label: '年度別の過去問', href: `${PE}/past-exams/r08-required` },
  },
};

/**
 * @param {keyof typeof COURSES} courseKey
 * @param {{ learned?: string[], answers?: Record<string, number | undefined>, written?: boolean }} input
 */
export function diagnose(courseKey, { learned = [], answers = {}, written = false }) {
  const course = COURSES[courseKey];
  const units = course.units.map((u) => {
    const answer = answers[u.id];
    return { id: u.id, label: u.label, result: answer === undefined ? 'unanswered' : answer === u.answer ? 'correct' : 'wrong', learned: learned.includes(u.id) };
  });
  const missed = units.find((u) => u.result !== 'correct');
  if (missed) {
    const state = missed.learned ? '学習済みの単元ですが、' : '';
    const reason = missed.result === 'wrong' ? `${state}例題の答えが違いました。解説と記事を読み直します。` : `${state}例題が未回答です。分からない場合はこの単元から始めます。`;
    return { next: course.units.find((u) => u.id === missed.id), reason, units };
  }
  const unlearned = units.find((u) => !u.learned);
  if (unlearned) return { next: course.units.find((u) => u.id === unlearned.id), reason: '例題は正解しましたが、範囲をまだ学習していません。1問では範囲全体を確かめられないので、ここから通します。', units };
  if (!written) return { next: course.writing, reason: '全単元が学習済みで例題も正解です。次は自分の言葉で書く練習に進みます。', units };
  return { next: course.practice, reason: '全単元と記述の経験がそろっています。過去問で抜けを確かめます。', units };
}
