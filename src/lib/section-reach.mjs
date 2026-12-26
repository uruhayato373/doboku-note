/**
 * 記事の「節の到達」。いちばん深く画面に入った H2 の順番と総数だけを、1 閲覧につき 1 回送る。
 * 本文・見出しの文字は扱わない。H2 の無いページは何も送らない。
 */
export const SECTION_REACH_EVENT = 'section_reach';

/** @param {{ total: number, send: (label: string) => void }} env */
export function createSectionReach({ total, send }) {
  let deepest = 0;
  let sent = false;
  return {
    /** 画面に入った H2 の位置（0 始まり） */
    see(index) {
      if (Number.isInteger(index) && index >= 0 && index < total) deepest = Math.max(deepest, index + 1);
    },
    /** ページを離れる。2 回目からは何もしない */
    flush() {
      if (sent || total < 1) return;
      sent = true;
      send(`${deepest}/${total}`);
    },
  };
}
