/**
 * 試験日程の予定ファイル（iCalendar・RFC 5545）を作る。日付の正本は config/exam-calendar.json の events（公表済みの日だけ）。
 * UID を日程の項目ごとに固定するので、日程が変わったあとに同じファイルを読み直すと、予定が増えずに更新される。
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

/** 今日以降の日程だけを日付順に返す。日付の無いもの（未発表）は出さない */
export function upcomingEvents(exam, today) {
  return Object.entries(exam.events)
    .filter(([, event]) => /^\d{4}-\d{2}-\d{2}$/.test(event.date ?? '') && event.date >= today)
    .map(([id, event]) => ({ id, label: event.label, date: event.date, kind: event.kind }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * @param {{ examId: string, examLabel: string, source: string, verifiedAt: string, events: { id: string, label: string, date: string }[] }} input
 */
export function buildIcs({ examId, examLabel, source, verifiedAt, events }) {
  const stamp = `${compact(verifiedAt)}T000000Z`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//doboku-note//exam-calendar//JA', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const event of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${examId}-${event.id}@doboku-note.com`,
      `DTSTAMP:${stamp}`,
      `LAST-MODIFIED:${stamp}`,
      // 日程を確認した日を版にする。変更後のファイルを読み直したとき、新しい方が残る
      `SEQUENCE:${Math.floor(Date.parse(`${verifiedAt}T00:00:00Z`) / 86_400_000)}`,
      `DTSTART;VALUE=DATE:${compact(event.date)}`,
      `DTEND;VALUE=DATE:${compact(nextDay(event.date))}`,
      `SUMMARY:${escapeText(`${examLabel} ${event.label}`)}`,
      `DESCRIPTION:${escapeText(`確認日 ${verifiedAt}。変更されることがあるので、公式の案内で確かめてください。\n${source}`)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  }
  return `${[...lines, 'END:VCALENDAR'].map(foldLine).join('\r\n')}\r\n`;
}
