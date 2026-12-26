/**
 * 試験日程の予定ファイル（iCalendar・RFC 5545）を作る。日付の正本は config/exam-calendar.json の events（公表済みの日だけ）。
 * UID を日程の項目ごとに固定するので、日程が変わったあとに同じファイルを読み直すと、予定が増えずに更新される。
 * 中止・延期（events の status）の日は、同じ UID の取消（STATUS:CANCELLED）として出す。
 */

const escapeText = (text) => String(text).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');

const utf8Length = (char) => { const c = char.codePointAt(0); return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; };

/** 1 行は 75 オクテットまで。続きの行は空白で始める（文字の途中では切らない） */
export function foldLine(line) {
  const out = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const bytes = utf8Length(char);
    if (size + bytes > 75) {
      out.push(current);
      current = ' ';
      size = 1;
    }
    current += char;
    size += bytes;
  }
  return [...out, current].join('\r\n');
}

const compact = (date) => date.replaceAll('-', '');
/** 終日の予定の DTEND は「翌日」（その日を含まない） */
export function nextDay(date) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

/** 取り消された日程の呼び方。該当しなければ空 */
export const cancelledLabel = (status) => ({ cancelled: '中止', postponed: '延期' })[status] ?? '';

/** 今日以降の日程だけを日付順に返す。日付の無いもの（未発表）は出さない */
export function upcomingEvents(exam, today) {
  return Object.entries(exam.events)
    .filter(([, event]) => /^\d{4}-\d{2}-\d{2}$/.test(event.date ?? '') && event.date >= today)
    .map(([id, event]) => ({ id, label: event.label, date: event.date, kind: event.kind, status: event.status }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * @param {{ examId: string, examLabel: string, source: string, verifiedAt: string, events: { id: string, label: string, date: string, status?: string, page?: string }[] }} input page は予定から戻るサイトのページ（絶対 URL）
 */
export function buildIcs({ examId, examLabel, source, verifiedAt, events }) {
  const stamp = `${compact(verifiedAt)}T000000Z`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//doboku-note//exam-calendar//JA', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const event of events) {
    const cancelled = cancelledLabel(event.status);
    const back = event.page ? `\nこのサイトの次の行き先: ${event.page}` : '';
    lines.push(
      'BEGIN:VEVENT',
      `UID:${examId}-${event.id}@doboku-note.com`,
      `DTSTAMP:${stamp}`,
      `LAST-MODIFIED:${stamp}`,
      // 日程を確認した日を版にする。変更後のファイルを読み直したとき、新しい方が残る
      `SEQUENCE:${Math.floor(Date.parse(`${verifiedAt}T00:00:00Z`) / 86_400_000)}`,
      `DTSTART;VALUE=DATE:${compact(event.date)}`,
      `DTEND;VALUE=DATE:${compact(nextDay(event.date))}`,
      `SUMMARY:${escapeText(`${cancelled ? `【${cancelled}】` : ''}${examLabel} ${event.label}`)}`,
      `DESCRIPTION:${escapeText(`確認日 ${verifiedAt}。${cancelled ? `この日程は${cancelled}になりました。` : '変更されることがあるので、'}公式の案内で確かめてください。\n${source}${back}`)}`,
      ...(event.page ? [`URL:${event.page}`] : []),
      ...(cancelled ? ['STATUS:CANCELLED'] : []),
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  }
  return `${[...lines, 'END:VCALENDAR'].map(foldLine).join('\r\n')}\r\n`;
}
