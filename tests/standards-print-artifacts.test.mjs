/** 基準書の章の本文に混ざる印刷用の文字と長音の化けの除去（DN-1564） */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DROP_LINE, chouonRepairer, findSequentialFolios, folioTokens, removePrintArtifacts, splitPageNumbers } from '../scripts/lib/standards-print-artifacts.mjs';
import { wrappedTitleRows } from '../scripts/lib/standards-structure.mjs';

test('組版ファイル名・白紙・本文なしを除き、本文の文字は残す', () => {
  const input = [
    '印刷管理情報：25802(CS)21.indd　2', '', '（白　紙）', '', '171（白紙）', '', '施工に関する暫定指針（本文なし）', '',
    'それ以外は無害とする。25802(CS)20.indd', '', '25802（CS）33. indd　2', '', '白紙撤回する。', '',
  ].join('\n');
  assert.equal(removePrintArtifacts(input), '施工に関する暫定指針\n\nそれ以外は無害とする。\n\n白紙撤回する。\n');
});

test('落とした行で切れていた文は前の段落につなぎ、表の後へは移さない', () => {
  assert.equal(
    removePrintArtifacts(['工事箇所として示', '', '（白　紙）', '', 'す必要がある。', ''].join('\n')),
    '工事箇所として示す必要がある。\n',
  );
  assert.equal(
    removePrintArtifacts(['| 示 |', '', `12${DROP_LINE}`, '', 'す必要がある。', ''].join('\n')),
    '| 示 |\n\nす必要がある。\n',
  );
});

test('印刷ページ番号は物理ページと連番の行だけ。表の数値と項番は残す', () => {
  const pages = [10, 11, 12, 13].map((page) => ({ page, lines: ['本文', '200', '1-3', `4 － ${page - 1}`, `-${page + 5}-`] }));
  const folios = findSequentialFolios(pages);
  assert.deepEqual(folios.get(11), ['4 － 10', '-16-']);
  assert.equal(findSequentialFolios(pages.slice(0, 2)).size, 0, '前後 2 ページ分の根拠が無ければ除かない');
});

test('横向きの頁で本文より先に読まれる番号も、前後の頁と連番なら除く', () => {
  const pages = [
    { page: 692, lines: ['本文', '6'] }, { page: 693, lines: ['本文', '7'] },
    { page: 695, lines: ['9', '凡例', '表', '注', '判定', '合格'] },
    { page: 696, lines: ['3', '凡例', '表', '注', '判定', '10'] },
  ];
  const folios = findSequentialFolios(pages);
  assert.deepEqual(folios.get(695), ['9']);
  assert.deepEqual(folios.get(696), ['10'], '連番でない 1 行目の数値は残す');
});

test('長音の化けは実在する語になる箇所だけ直し、区切り・型式・範囲は変えない', () => {
  const repair = chouonRepairer(['コンクリート モニター スリーブ プラスチック デザイン メタクリル データ']);
  assert.equal(repair('コンクリ-ト・モニタ-・スリ-ブソケット・デ－タ'), 'コンクリート・モニター・スリーブソケット・データ');
  for (const kept of ['プラスチック－メタクリル', 'デザイン－道路', 'モニタ-2', 'ア－ウ', 'コンクリ-ト'.replace('コンクリ', 'JIS'), '－5℃']) {
    assert.equal(repair(kept), kept);
  }
});

test('版面の余白に刷られた番号は、番号だけになって出力に残った行も落とす', () => {
  const pages = [
    { page: 361, lines: ['-357-   標準寸法', '本文'] },
    { page: 362, lines: ['－358－      土 砂', '1-3   項目'] },
    { page: 369, lines: ['-365-'] },
    { page: 370, lines: ['-366-'] },
  ];
  const folios = folioTokens(pages, [361]);
  assert.deepEqual([...folios], ['-357-']);
  assert.equal(removePrintArtifacts('表\n\n\\- 357 -\n\n1-3\n\n```text\n-357-\n```\n', folios), '表\n\n1-3\n\n```text\n-357-\n```\n');
  assert.equal(folioTokens(pages, [362]).has('1-3'), false, '連番の根拠が無い項番は番号にしない');
});

test('全文に正しい綴りが無い語は一覧で直し、途中まで直った語を残さない', () => {
  const repair = chouonRepairer([]);
  assert.equal(
    repair('監査チ-ムリ-ダ-・エア-スプレー・オ-バ-コンパクション・べ-スプレ-ト・パ ト ロ－ ル'),
    '監査チームリーダー・エアースプレー・オーバーコンパクション・べースプレート・パ ト ロー ル',
  );
  for (const kept of ['プラスチック－メタクリル', 'デザイン－道路デザイン指針']) assert.equal(repair(kept), kept);
});

test('白紙の頁の番号と、組版の行から切れた頁番号', () => {
  assert.deepEqual(findSequentialFolios([{ page: 466, lines: ['', '2'] }]).get(466), ['2']);
  assert.equal(findSequentialFolios([{ page: 1, lines: ['本文', '2'] }]).size, 0);
  assert.deepEqual([...splitPageNumbers(['26', '20 − 26', '150'])], ['26']);
});

test('折り返した章の題名の続きだけを題名に含め、題名にならない行は本文に残す', () => {
  const title = '土木請負工事における安全・訓練等の実施について';
  assert.deepEqual(wrappedTitleRows(['15．土木請負工事における安全・訓練等の', '   実施について', '', '本文'], 0, title), [1]);
  // 編の名前の後半が章の題名（始まりの行は編の名前の前半）
  assert.deepEqual(wrappedTitleRows(['微破壊・非破壊試験によるコンクリート構造物', 'の強度測定要領（解説）'], 0, '強度測定要領（解説）'), [1]);
  // 1 行で題名が済んでいる・続きが題名にならない・次の章の始まりを越える
  assert.deepEqual(wrappedTitleRows(['第１章 総則', '（目的）'], 0, '総則'), []);
  assert.deepEqual(wrappedTitleRows(['様式－１', '現 場 代 理 人 等 通 知 書', '工事名'], 0, '様式－１〜５（現場代理人等通知書ほか）'), []);
  assert.deepEqual(wrappedTitleRows(['29．RI計器を用いた盛土の', '締固め管理要領（案）'], 0, 'RI計器を用いた盛土の締固め管理要領（案）', (i) => i === 1), []);
});
