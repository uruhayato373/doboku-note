/**
 * 施工の確認票（型枠の取り外し・ポンプ圧送・鉄筋の継手）の中身。画面は src/app/tools/site-checksheet。
 *
 * 基準値は「国土交通省 土木工事共通仕様書（案）」「土木工事施工管理基準」（このサイトの /standards/ に掲載している版）と、
 * 土木学会の示方書・指針の目安（当サイトの記事と計算ツールで使っている値）。2026-12-26 に照合。
 * 安全や合否の判断はしない。現場では設計図書・特記仕様書が優先する。
 */

import { generateHeadingId } from './heading-id.mjs';

export const CHECKED_ON = '2026-12-26';

export const SOURCES = {
  spec: { label: '国土交通省 土木工事共通仕様書（案）第1編第3章', version: '令和8年3月版', href: '/standards/mlit/common/1-3' },
  kanri: { label: '国土交通省 土木工事施工管理基準（品質管理基準・ガス圧接）', version: '令和8年3月版', href: '/standards/mlit/sekou-kanri-kijun/9-2' },
  jsceSpec: { label: '土木学会 コンクリート標準示方書［施工編］の参考値（当サイトの解説）', version: '版は当サイトで未確認', href: '/practice/formwork-removal-timing' },
  jsceTime: { label: '土木学会 コンクリート標準示方書の打重ね時間間隔（時間管理チェッカー）', version: '版は当サイトで未確認', href: '/tools/concrete-time-check' },
  jscePump: { label: '土木学会 コンクリートのポンプ施工指針の目安（当サイトの解説）', version: '版は当サイトで未確認', href: '/practice/concrete-pump-capacity' },
};

/** 紙面に残す記入欄。入力は端末の画面の中だけに置き、共有リンクにも外部にも出さない */
export const NOTE_FIELDS = [
  { key: 'result', label: '計算結果（使ったツールと値）' },
  { key: 'assumption', label: '前提にした条件・仮定' },
  { key: 'unchecked', label: '未確認の事項と確認先' },
];

const section = (path, heading, label) => ({ path, heading, label, href: `${path}#${generateHeadingId(heading)}` });

/** 用語と図がある解説の節（見出しの実在は tests/site-checksheet.test.mjs が確かめる） */
export const TERM_SECTIONS = {
  formwork: [
    section('/practice/formwork-removal-timing', '取り外してよい圧縮強度の3区分', '部材の面の区分と必要な圧縮強度（図）'),
    section('/practice/formwork-removal-timing', '強度をどの供試体で確かめるか', '現場封かん養生・積算温度（用語）'),
  ],
  pumping: [
    section('/practice/concrete-pump-capacity', '圧送距離は届くか — 水平換算長で確かめる', '水平換算長（用語と図）'),
    section('/practice/concrete-pump-capacity', 'アジテータ車は何台で回すか', 'アジテータ車の回し方（図）'),
  ],
  splice: [
    section('/practice/rebar-splice-selection', '重ね継手が現実的な条件', '継手位置のずらし方（図）'),
    section('/practice/rebar-splice-selection', '3方式をどう比較するか', '3方式の比較（図）'),
  ],
};

/** 画面の条件。共有リンクにもこの key と value だけを入れる */
export const SHEETS = {
  formwork: {
    label: '型枠・支保の取り外し',
    conditions: {
      face: { label: '部材の面', options: { thick: '厚い部材の鉛直面（フーチング側面など）', thin: '薄い部材の鉛直面（柱・壁・はり側面）', bottom: 'スラブ・はりの底面' } },
    },
  },
  pumping: {
    label: 'コンクリートのポンプ圧送',
    conditions: {
      temp: { label: '外気温（打ち終わりの限度）', options: { le25: '25℃以下', gt25: '25℃を超える' } },
      agg: { label: '粗骨材の最大寸法', options: { 20: '20mm', 25: '25mm', 40: '40mm' } },
    },
  },
  splice: {
    label: '鉄筋の継手',
    conditions: {
      method: { label: '継手の方法', options: { lap: '重ね継手', gas: 'ガス圧接継手', mech: '機械式継手' } },
      steel: { label: '鉄筋の種類（圧接の外観の値）', options: { sd345: 'SD345以下', sd490: 'SD490を含む' } },
      finish: { label: '圧接の仕上げ', options: { normal: '熱間押抜法以外', push: '熱間押抜法' } },
    },
  },
};

const FACE_STRENGTH = { thick: '3.5', thin: '5.0', bottom: '14.0' };

const row = (item, standard, source) => ({ item, standard, source });

/** その条件で出す条件欄（圧接以外は圧接の条件を出さない） */
export function conditionKeys(sheet, values) {
  const keys = Object.keys(SHEETS[sheet].conditions);
  if (sheet !== 'splice') return keys;
  if (values.method !== 'gas') return ['method'];
  return values.finish === 'push' ? keys : ['method', 'finish', 'steel'];
}

/** 値が無い・未知の条件は先頭の選択肢にする */
export function normalizeValues(sheet, values = {}) {
  return Object.fromEntries(Object.entries(SHEETS[sheet].conditions).map(([key, c]) => {
    const options = Object.keys(c.options);
    return [key, options.includes(String(values[key])) ? String(values[key]) : options[0]];
  }));
}

/**
 * @param {'formwork' | 'pumping' | 'splice'} sheet
 * @param {Record<string, string>} input
 * @returns {{ title: string, scope: string, conditions: string[], rows: { item: string, standard: string, source: string }[], records: string[] }}
 */
export function buildSheet(sheet, input) {
  const v = normalizeValues(sheet, input);
  const conditions = conditionKeys(sheet, v).map((k) => `${SHEETS[sheet].conditions[k].label}: ${SHEETS[sheet].conditions[k].options[v[k]]}`);
  const scopeBase = '国土交通省の土木工事共通仕様書を適用する工事の確認項目です。ほかの発注者の工事では、その仕様書と特記仕様書に読み替えてください。';

  if (sheet === 'formwork') {
    return {
      title: '型枠・支保の取り外し確認票',
      scope: scopeBase,
      conditions,
      rows: [
        row('取り外しの計画', '時期と順序が設計図書に無ければ、構造物と同じような状態で養生した供試体の圧縮強度をもとに施工計画書へ記載している', 'spec'),
        row('必要な圧縮強度', `${FACE_STRENGTH[v.face]} N/mm²（示方書の参考値。設計図書・特記仕様書の値があればそれに従う）`, 'jsceSpec'),
        row('供試体の養生', '標準養生の供試体ではなく、構造物と同じような状態で養生した供試体で確かめた', 'spec'),
        row('荷重への備え', '自重と施工中の荷重を受けるのに必要な強度に達するまで取り外さない', 'spec'),
        row('締付け材の穴', 'ボルト・壁つなぎの穴は本体と同等以上の品質のモルタル等で補修し、締付け材を表面に残さない', 'spec'),
      ],
      records: ['供試体の圧縮強度（N/mm²）', '材齢（日）と養生の方法', '取り外した日時と順序'],
    };
  }

  if (sheet === 'pumping') {
    const hot = v.temp === 'gt25';
    return {
      title: 'コンクリートのポンプ圧送 確認票',
      scope: scopeBase,
      conditions,
      rows: [
        row('ポンプの施工方法', '「コンクリートのポンプ施工指針［2012年版］」5章圧送による。これにより難い場合は監督職員の承諾を得る', 'spec'),
        row('配管径', `${v.agg === '40' ? '125A以上' : '100A以上'}（粗骨材の最大寸法 ${v.agg}mm の目安）`, 'jscePump'),
        row('練混ぜから打ち終わりまで', `${hot ? '1.5時間' : '2時間'}以内（原則。これ以外は監督職員と協議）`, 'spec'),
        row('運搬時間（練混ぜ開始から荷卸し地点まで）', '1.5時間以内', 'spec'),
        row('許容打重ね時間間隔', `${hot ? '2.0時間' : '2.5時間'}以内（示方書）`, 'jsceTime'),
        row('打込みの気温', hot
          ? '日平均気温が25℃を超える予想なら暑中コンクリートとする。打込み時のコンクリート温度は35℃以下（品質を確保できる場合は38℃）'
          : '日平均気温4℃を超え25℃以下の予想で打ち込む。範囲外は暑中・寒中コンクリートの規定による', 'spec'),
        row('打込み中', '型枠のずれ・浮き上がりと鉄筋の配置を乱さず、打ち込んだコンクリートを型枠内で横移動させない', 'spec'),
        row('締固め', '二層以上に分ける場合は、棒状バイブレータを下層へ10cm程度挿入する', 'spec'),
      ],
      records: ['練混ぜ開始時刻と荷卸し到着時刻', '打ち終わりの時刻', '外気温とコンクリート温度', '閉塞・中断の有無と処置'],
    };
  }

  if (v.method === 'lap') {
    return {
      title: '鉄筋の重ね継手 確認票',
      scope: scopeBase,
      conditions,
      rows: [
        row('重ね合わせ長さ', '設計図書に示す長さを重ね合わせている', 'spec'),
        row('緊結', '直径0.8mm以上の焼なまし鉄線で数か所緊結している', 'spec'),
        row('継手位置のずらし', '同一断面に集めず、軸方向の距離を「継手の長さ＋鉄筋直径の25倍」以上ずらす', 'spec'),
        row('避ける位置', '引張応力の大きい断面を避けている', 'spec'),
        row('あき', '継手部と隣の鉄筋、継手部どうしのあきが粗骨材の最大寸法以上', 'spec'),
        row('図面に無い継手', '位置と方法について施工前に監督職員の承諾を得た', 'spec'),
      ],
      records: ['部材と鉄筋の呼び名', '継手の長さとずらした距離（mm）', '手直しの内容'],
    };
  }
  if (v.method === 'mech') {
    return {
      title: '鉄筋の機械式継手 確認票',
      scope: scopeBase,
      conditions,
      rows: [
        row('工法の証明', '必要な性能について公的機関等の技術的な確認を受けた証明書の写しを提出し、監督職員の承諾を得た', 'spec'),
        row('施工要領', '工法の施工要領を施工計画書に記載している', 'spec'),
        row('品質管理', '確認項目・頻度・方法・合否判定基準を施工計画書に明示し、そのとおり確認する（工法で異なる）', 'spec'),
        row('継手位置のずらし', '同一断面に集めず、「継手の長さ＋鉄筋直径の25倍」以上ずらす', 'spec'),
        row('避ける位置とあき', '引張応力の大きい断面を避け、あきを粗骨材の最大寸法以上とする', 'spec'),
      ],
      records: ['工法名と継手の等級', '挿入長さなど工法で定める確認値', '不合格と手直しの内容'],
    };
  }

  const sd490 = v.steel === 'sd490';
  const appearance = v.finish === 'push'
    ? [
        row('外観（押抜き面）', 'ふくらみを押し抜いた後の圧接面に対応する位置に、割れ・へこみがない', 'kanri'),
        row('ふくらみの長さ', `鉄筋径の${sd490 ? '1.2' : '1.1'}倍以上`, 'kanri'),
        row('表面', 'オーバーヒートによる表面の不整や、その他の有害な欠陥がない', 'kanri'),
      ]
    : [
        row('軸心の偏心', '鉄筋径の1/5以下（径が異なる場合は細い方。以下同じ）', 'kanri'),
        row('ふくらみの直径', `鉄筋径の${sd490 ? '1.5' : '1.4'}倍以上`, 'kanri'),
        row('ふくらみの長さ', `鉄筋径の${sd490 ? '1.2' : '1.1'}倍以上`, 'kanri'),
        row('頂点と圧接部のずれ', '鉄筋径の1/4以下', 'kanri'),
        row('折れ曲がり', '2°以下', 'kanri'),
        row('片ふくらみの差', '鉄筋径の1/5以下', 'kanri'),
        row('欠陥', '垂れ下がり・へこみ・焼き割れが著しくなく、その他の有害な欠陥がない', 'kanri'),
      ];
  return {
    title: '鉄筋のガス圧接継手 確認票',
    scope: scopeBase,
    conditions,
    rows: [
      row('圧接工の資格', 'JIS Z 3881の、作業に該当する技量を持つ（熱間押抜法は監督職員の承諾も必要）', 'spec'),
      row('径の差', '径の差が7mmを超える場合は手動ガス圧接をしない（D41とD51の組合せを除く）', 'spec'),
      row('圧接面', '認定された鉄筋冷間直角切断機で切断し（直角で平滑な端面などは研削）、付着物を除く。突合せのすきまは2mm以下', 'spec'),
      row('天候', '降雪雨や強風のときは作業しない（防風対策で適切に作業できると確認した場合を除く）', 'spec'),
      ...appearance,
    ],
    records: ['圧接工と資格の番号', '鉄筋の呼び名と圧接箇所数', '外観の測定値（mm）', '不合格と処置（監督職員の承諾）'],
  };
}
