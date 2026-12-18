import { applyChange, authorize, parseChange, WriteRefused } from '../../../../../../scripts/lib/backlog-admin-write.mjs';
import { writeEnabled, writeEnv, writeState } from '@/lib/todo-snapshot';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * バックログの状態を手元の台帳へ保存する受け口（DN-1482）。可否はすべて scripts/lib/backlog-admin-write.mjs が決める:
 * 起動時に有効にしてあること・この Mac のブラウザから直接来たこと・合言葉・操作と入力の制約・画面が読んだ版の一致・
 * 同じ送信の繰り返し。書くのは手元のファイルだけで、git の commit・push、公開・送信・価格の変更には一切つながらない。
 */
export async function POST(req: Request) {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  try {
    authorize({ enabled: writeEnabled(), headers: req.headers, token: writeState().token });
    const raw = await req.text();
    if (raw.length > 4096) throw new WriteRefused(413, '入力が長すぎます');
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new WriteRefused(400, '入力が読めません');
    }
    return json(200, applyChange(writeEnv(), parseChange(body)));
  } catch (error) {
    if (error instanceof WriteRefused) return json(error.status, { error: error.message });
    return json(500, { error: '保存できませんでした。台帳は変えていません' });
  }
}
