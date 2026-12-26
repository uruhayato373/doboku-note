/**
 * 口頭試験の模擬面接（/tools/oral-practice）の質問と時間の計測。録音もマイクも使わない。
 * 質問と振り返りの観点はサイトが作ったもので、実際の出題ではない。区分の名前は日本技術士会の受験申込み案内の試問事項に合わせる
 * （content/site の口頭試験の記事と同じ）。採点や合否の判定はしない。
 */

export const TRACKS = [
  {
    id: 'construction',
    label: '建設部門',
    article: { href: '/exam/pe-construction/guide/koutou-shiken', title: '建設部門の口頭試験対策', description: '試問事項・配点と、合格発表から当日までの準備の順' },
    questions: [
      {
        id: 'management', area: 'マネジメント・評価',
        question: 'あなたが担当した業務を一つ挙げ、限られた資源や制約の中でどう配分し、結果をどう評価したかを説明してください。',
        followup: 'その配分で後回しにしたものは何ですか。今なら同じ判断をしますか。',
        points: ['制約（工期・費用・人員など）を具体的に言えたか', '自分が判断・提案した範囲と、組織の決定を分けて話せたか', '結果を何で確かめたか、次の改善まで述べたか'],
      },
      {
        id: 'communication', area: 'コミュニケーション・リーダーシップ',
        question: '関係者の利害が合わなかった場面を一つ挙げ、あなたがどう調整したかを説明してください。',
        followup: '反対していた相手は何を心配していましたか。それをどうやって確かめましたか。',
        points: ['相手ごとの立場と関心を分けて説明したか', 'あなたがとった行動が具体的に言えたか', '合意できなかった点や残った課題も正直に述べたか'],
      },
      {
        id: 'ethics', area: '技術者倫理・継続研さん',
        question: '公益や安全と、工期や費用がぶつかった経験はありますか。どう判断しましたか。また、その後何を学び続けていますか。',
        followup: '上司や発注者が別の判断を求めたら、あなたはどう行動しますか。',
        points: ['何を最優先にするかを理由と一緒に言えたか', '一般論ではなく、自分の行動を事実で話したか', '学びを、何を・なぜ続けているかで説明したか'],
      },
    ],
  },
  {
    id: 'comprehensive',
    label: '総合技術監理部門',
    article: { href: '/exam/pe-comprehensive-management/guide/koutou-shiken', title: '総監の口頭試験対策', description: '試問事項・配点と、5つの管理で経歴を説明する型' },
    questions: [
      {
        id: 'career', area: '経歴及び応用能力',
        question: 'これまでの経歴の中で、総合技術監理の視点がいちばん必要だった業務を一つ挙げ、あなたの立場と役割を説明してください。',
        followup: 'その業務で最も重視した管理は何ですか。ほかの管理を優先しなかった理由も教えてください。',
        points: ['目的・立場・役割を最初に短く言えたか', '最も重視した管理を一つ挙げて理由を述べたか', '自分の判断の範囲がわかる言い方をしたか'],
      },
      {
        id: 'tradeoff', area: '経歴及び応用能力',
        question: '経済性、安全、社会環境などの管理がぶつかった事例を挙げ、どう折り合いをつけたかを説明してください。',
        followup: 'その折り合いで新しく生じたリスクは何ですか。どう監視しましたか。',
        points: ['どの管理とどの管理がぶつかったかを言えたか', '片方を良くすると何が悪くなるかを示したか', '決めた基準と、残ったリスクの扱いを述べたか'],
      },
      {
        id: 'knowledge', area: '体系的専門知識',
        question: 'あなたの業務で使ったリスクの洗い出しと評価の進め方を、総合技術監理の5つの管理と関係づけて説明してください。',
        followup: 'その方法では拾えないリスクはありますか。どう補いますか。',
        points: ['用語の説明だけでなく、業務でどう使ったかを話したか', '5つの管理のどれに関わるかを示したか', '方法の限界と補い方を述べたか'],
      },
    ],
  },
];

/** 時間の上限の選択肢（秒。0 は無制限） */
export const LIMITS = [
  { value: 60, label: '1分' },
  { value: 120, label: '2分' },
  { value: 180, label: '3分' },
  { value: 0, label: '無制限' },
];

export const newTimer = () => ({ accumulated: 0, startedAt: null });
export const startTimer = (timer, now) => (timer.startedAt === null ? { ...timer, startedAt: now } : timer);
export const stopTimer = (timer, now) => (timer.startedAt === null ? timer : { accumulated: timer.accumulated + Math.max(0, now - timer.startedAt), startedAt: null });
export const elapsedMs = (timer, now) => timer.accumulated + (timer.startedAt === null ? 0 : Math.max(0, now - timer.startedAt));
export const isOver = (ms, limitSeconds) => limitSeconds > 0 && ms >= limitSeconds * 1000;
export function formatDuration(ms) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
