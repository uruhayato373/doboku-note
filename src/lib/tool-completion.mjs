/**
 * 無料ツールを使い始めたか（tool_start）、結果まで進んだか（tool_complete）を 1 閲覧につき各 1 回だけ数える。差が「途中でやめた・結果が出なかった」。
 * 入力した値・計算結果は送らない。送るのはツールの名前だけ。演習と転職診断は専用のイベントがあり、書き直し・用紙・確認票は計算の結果が無いので対象外。
 * 結果の欄は data-tool-result の印で見つける（ToolParts の ToolResultValue・ToolStatus は付いている）。
 */
export const TOOL_START_EVENT = 'tool_start';
export const TOOL_COMPLETE_EVENT = 'tool_complete';
/** 入力が止まってから結果を見るまでの待ち [ms] */
export const TOOL_SETTLE_MS = 1000;
const NOT_TRACKED = ['kakomon-quiz', 'career-check', 'answer-rewrite', 'lesson-sheets', 'site-checksheet'];

/** 数えるツールの名前。対象外なら null */
export function trackedTool(pathname) {
  const match = pathname.match(/^\/tools\/([a-z0-9-]+)\/?$/);
  return match && !NOT_TRACKED.includes(match[1]) ? match[1] : null;
}

/** 結果の欄に値が出ているか（空と「—」だけの欄は出ていない） */
export const hasToolResult = (texts) => texts.some((t) => /[^\s—―–-]/.test(t ?? ''));

/**
 * @param {{ read: () => (string | null)[], send: (action: string) => void, setTimer: (fn: () => void, ms: number) => unknown, clearTimer: (id: any) => void }} env
 */
export function createToolCompletion({ read, send, setTimer, clearTimer }) {
  const sent = new Set();
  let timer;
  const once = (action) => {
    if (sent.has(action)) return;
    sent.add(action);
    send(action);
  };
  return {
    /** 入力・選択・ボタンの操作があった */
    touch() {
      once(TOOL_START_EVENT);
      if (sent.has(TOOL_COMPLETE_EVENT)) return;
      clearTimer(timer);
      timer = setTimer(() => { if (hasToolResult(read())) once(TOOL_COMPLETE_EVENT); }, TOOL_SETTLE_MS);
    },
    dispose() { clearTimer(timer); },
  };
}
