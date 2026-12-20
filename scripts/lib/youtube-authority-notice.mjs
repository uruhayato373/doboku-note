// youtube-authority-notice.mjs — YouTube の説明欄に入れる制作表記（著者の保有資格つき）を作る（DN-0110）。
//
// 保有資格は config/author-qualifications.json（サイトのプロフィールと同じ正本）から作り、書き写さない。
// 技術士の部門は「技術士（建設部門・上下水道部門・総合技術監理部門）」に束ね、ほかの資格は「…も保有しています」に並べる。
//
// 罠: config/youtube-production-disclosure.json の authorityNotice（旧表記）は書き換えない。投稿の照合の digest がこの
// 設定の中身を含み、承認済み・予約済みの動画の照合が崩れるため（2026-12-21 運営者判断: 新表記は未承認と今後の動画だけ）。
// 公開前の照合は acceptedAuthorityNotices のどれかを含めば通す。
import { readDataset } from './dataset-io.mjs';
import { qualificationLabel } from './qualification-names.mjs';

const HEADER = '【この動画の制作について】';
const TAIL = 'AIはナレーション音声や映像制作の補助に限定して使用しています。解説内容の確認と最終判断は著者が行っています。';

/** 保有資格の id の並びから制作表記の本文を作る（純関数・テスト用に registry と id を受ける） */
export function renderAuthorityNotice(registry, ids) {
  const labels = ids.map((id) => qualificationLabel(registry, id));
  const pe = labels.filter((l) => /^技術士（.+）$/.test(l)).map((l) => l.slice('技術士（'.length, -1));
  const others = labels.filter((l) => !/^技術士（.+）$/.test(l));
  if (!pe.length) throw new Error('保有資格に技術士の部門が無い（制作表記の主語が作れない）');
  const lead = `本動画は、技術士（${pe.join('・')}）の著者が、実務経験と公的資料に基づいて企画・監修しています。`;
  const held = others.length ? `著者はほかに、${others.join('・')}を保有しています。` : '';
  return `${HEADER}\n${lead}${held}${TAIL}`;
}

/** 新しく作る説明欄に入れる制作表記 */
export function authorityNotice(root) {
  const registry = readDataset(root, 'config.qualification-registry');
  return renderAuthorityNotice(registry, readDataset(root, 'config.author-qualifications').qualifications);
}

/** 公開前の照合で認める制作表記（新表記と、承認済みの動画が持つ旧表記） */
export function acceptedAuthorityNotices(root) {
  return [authorityNotice(root), readDataset(root, 'config.youtube-production-disclosure').authorityNotice];
}
