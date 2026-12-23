import Disclosure from '@/components/ui/Disclosure/Disclosure';
import { NOTE_LINK_REL } from '@/lib/external-link-rel';
import { getMagazine, buildMagazineUrl } from '@/lib/note-magazines';
import { withNoteUtm } from '@/lib/note-utm';

// 上下水道部門の口頭試験と申込の教材の違い。価格は持たず、販売先で確かめてもらう。
// 収録内容の出所は content/note/技術士上下水道部門 の各原稿と、共通版は商品の正本（pe-oral-general-guide）。
const PLACEMENT = 'pe-water-supply-selector';
const note = (noteId: string) => withNoteUtm(`https://note.com/dobokunote/n/${noteId}`, 'magazine', { content: `${PLACEMENT}-${noteId}` });
const LINK = 'focus-ring inline-flex min-h-11 items-center text-(--accent) underline';

type Item = {
  id: string; name: string; href: string; target: string; scope: string; format: string;
  sample: { id: string; label: string }; skip: string;
};

function Card({ item }: { item: Item }) {
  return (
    <li className="border-t border-(--rule-soft) py-3 dark:border-(--rule-soft)">
      <a className={`${LINK} font-bold`} href={item.href} target="_blank" rel={NOTE_LINK_REL}
        data-cta="note" data-cta-label={item.id} data-cta-placement={PLACEMENT}>{item.name}をnoteで確認 ↗</a>
      <ul className="list-disc pl-5">
        <li>対象: {item.target}</li>
        <li>収録: {item.scope}</li>
        <li>形式: {item.format}</li>
        <li>買い足し: {item.skip}</li>
      </ul>
      <a className={LINK} href={note(item.sample.id)} target="_blank" rel={NOTE_LINK_REL}
        data-cta="note-article" data-cta-label={item.sample.id} data-cta-placement={PLACEMENT}>{item.sample.label} ↗</a>
    </li>
  );
}

export default function PeWaterChoice() {
  const common = getMagazine('pe-oral-general-guide');
  const oralSample = { id: 'n3013d48a2864', label: '無料で想定問答8問を試す（水道・下水道の発注者向け）' };
  const oral: Item[] = [
    {
      id: 'nb6b847a9979c', name: '上下水道部門の口頭試験対策（専用版）', href: note('nb6b847a9979c'),
      target: '上下水道部門の口頭試験を受ける方', scope: '想定問答33問と、事業体職員・コンサルタント・施工者の立場別の答え方', format: 'note の有料記事',
      sample: oralSample, skip: '共通版と内容が一部重なります。まずはどちらか一方で足ります',
    },
    ...(common ? [{
      id: common.id, name: '口頭試験対策（全部門共通版）', href: buildMagazineUrl(common, `${PLACEMENT}-${common.id}`),
      target: '総合技術監理部門を除く全部門の口頭試験を受ける方', scope: '想定問答24問と、上下水道を含む5部門の当てはめ例', format: 'note の有料記事と印刷用PDF',
      sample: oralSample, skip: '専用版や建設部門版を持っている方は内容が重なります',
    }] : []),
  ];
  const application: Item = {
    id: 'n9c4694bf79c9', name: '業務内容の詳細720字の模範例集', href: note('n9c4694bf79c9'),
    target: '次の受験申込書をこれから書く方', scope: '架空の設定で作った8例（上水道4例・下水道4例）と、自分の業務への置き換え方', format: 'note の有料記事',
    sample: { id: 'n6cd69bf307ba', label: '無料で業務経歴票の書き方を読む' },
    skip: '口頭試験の練習だけなら不要です。提出済みの経歴票を説明する練習にも買い足しは要りません',
  };
  return (
    <Disclosure summary="口頭試験と申込の教材の違いを比べる" variant="plain"
      className="mt-4 border-y border-(--rule-soft) py-2 dark:border-(--rule-soft)" summaryClassName="py-2 text-sm font-bold text-(--ink)">
      <div className="pb-3 text-sm leading-6 text-(--ink-body)">
        <p>目的と、持っている教材から選びます。価格はnoteの各ページでご確認ください。総合技術監理部門の口頭試験はここの教材の対象外です。</p>
        <h3 className="mt-3 font-bold text-(--ink)">筆記に合格し、口頭試験を練習する</h3>
        <ul>{oral.map((item) => <Card key={item.id} item={item} />)}</ul>
        <h3 className="mt-3 font-bold text-(--ink)">次の受験申込書を書く</h3>
        <ul><Card item={application} /></ul>
      </div>
    </Disclosure>
  );
}
