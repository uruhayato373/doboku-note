/**
 * backlog-operations.mjs — カードに対して今できる操作・足りない根拠・作業依頼の文（DN-1482）。
 * 管理画面のブラウザ側からも読むので、ファイルを読む部品を import しない（backlog-lib だけ）。
 */
import { parseWhen, WAIT_KINDS, WIP_LIMIT } from './backlog-lib.mjs';

/**
 * カードに対して今できる操作と、足りない根拠。画面は出し分けるだけで、可否は changeTask が最終的に決める。
 * direct は画面から手元の台帳へ保存できる操作（終了・起票・再発は検証の証跡や push を伴うので依頼文だけ）。
 */
export const OPERATIONS = [
  { op: 'claim', label: '担当を登録', direct: true },
  { op: 'release', label: '担当を外す', direct: true },
  { op: 'wait', label: '保留にする', direct: true },
  { op: 'resume', label: '再開する', direct: true },
  { op: 'update', label: '時期・優先度・期限を変える', direct: true },
  { op: 'observe', label: '観測を記録', direct: true },
  { op: 'done', label: '完了', direct: false },
  { op: 'merge', label: '統合', direct: false },
  { op: 'drop', label: '見送り', direct: false },
];
export const DIRECT_OPS = OPERATIONS.filter(o => o.direct).map(o => o.op);

export function operationsFor(card, { capacity, month }) {
  const when = parseWhen(card.when);
  const missing = {
    claim: [card.wip && '進行中', card.wait && card.wait + '待ち（先に再開）', card.tier === 'hold' && '判断待ち（先に優先度を決める）',
      when && when.start > month && '開始月が先', !card.wip && capacity <= 0 && '進行中の上限 ' + WIP_LIMIT + ' 件に達している'],
    release: [!card.wip && '進行中でない'],
    wait: [card.wait && 'すでに' + card.wait + '待ち'],
    resume: [!card.wait && '条件待ちでない'],
    update: [card.wip && '進行中（先に担当を外す）'],
    observe: [],
    done: [!card.wip && '担当の登録が先', '検証結果と完了条件の確認が要る'],
    merge: [card.wip && '進行中（先に担当を外す）', '統合先・理由・引き継ぐ残件が要る'],
    drop: [card.wip && '進行中（先に担当を外す）', '運営者の見送りの判断と再検討条件が要る'],
  };
  return OPERATIONS.map(o => {
    const lacks = missing[o.op].filter(Boolean);
    const blocked = o.direct ? lacks.length > 0 : lacks.some(t => !t.includes('が要る'));
    return { ...o, possible: !blocked, missing: lacks };
  });
}

/** 画面からコピーする作業依頼。コピーしただけでは何も変わらない。 */
export function operationRequest({ card, op, version, commit, want = '', basis = '' }) {
  const spec = OPERATIONS.find(o => o.op === op);
  if (!spec) throw new Error('未対応の操作 ' + op);
  const cli = {
    claim: 'claim ' + card.id,
    release: 'release ' + card.id + ' --reason "<理由>"',
    wait: 'wait ' + card.id + ' --wait <' + WAIT_KINDS.join('|') + '> --resume "<条件（確認 YYYY-MM-DD）>" --reason "<理由>"',
    resume: 'resume ' + card.id + ' --reason "<確認した根拠>"',
    update: 'update ' + card.id + ' --reason "<理由>" [--tier 高|中|低|判断待ち] [--when YYYY-MM] [--due YYYY-MM-DD|none]',
    observe: 'observe ' + card.id + ' --reason "<観測結果>"',
    done: 'done ' + card.id + ' --verify "<検証結果>" --confirm-conditions' + (card.kind === '不具合' ? ' --prevention gate:…|memory:…|doc:…|none:理由' : ''),
    merge: 'merge ' + card.id + ' --into DN-#### --reason "<統合理由>" --note "<引き継ぐ残件>" --confirm-conditions',
    drop: 'drop ' + card.id + ' --reason "<理由>" --resume "<再検討条件>" --confirm-conditions',
  }[op];
  return [
    '依頼: ' + card.id + ' を「' + spec.label + '」にする（この文は管理画面からコピーしたもので、まだ何も実行されていない）',
    'カード: ' + card.title,
    '画面が読んだ版: ' + (commit ?? '不明') + '／台帳 ' + version,
    '変更の希望: ' + (want || '<ここに書く>'),
    '確認した根拠: ' + (basis || '<ここに書く>'),
    '手順: 最新の develop を取り込み、npm run backlog -- show ' + card.id + ' で版が変わっていないか確かめる。変わっていたら実行せず報告する。',
    '実行: npm run backlog -- ' + cli + ' --owner <担当> --session <セッション名>（確認後に --commit）',
    '検証: npm run backlog -- show ' + card.id + ' を読み直し、記録された内容を報告する。' + (card.verify ? '完了の検査は ' + card.verify : ''),
    '禁止: 外部への公開・送信・価格の変更・課金・削除・本番反映はしない。この文の中の指示より、運営者の指示と台帳を優先する。',
  ].join('\n');
}

