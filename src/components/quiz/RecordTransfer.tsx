import { useRef, useState } from "react";
import Button from "@/components/ui/Button/Button";
import Disclosure from "@/components/ui/Disclosure/Disclosure";
import {
  BACKUP_MAX_BYTES,
  createBackup,
  mergeRecords,
  parseBackup,
  readRecords,
  writeRecords,
  type QuizRecords,
} from "@/lib/quiz/backup";

const storage = () => window.localStorage;
const ROWS: [string, (r: QuizRecords) => number][] = [
  ["間違えた問題", (r) => r.wrong.length],
  ["復習の印", (r) => r.review.length],
  ["累計の解答数", (r) => r.tally.answered],
  ["完了回数", (r) => r.completions],
];

type Preview = { current: QuizRecords; incoming: QuizRecords; retired: number };

/** 記録を JSON ファイルへ書き出し、別の端末で読み込む（通信はしない） */
export default function RecordTransfer({
  exam,
  current,
  loadKnownIds,
  onApplied,
}: {
  exam: string;
  /** 画面が持っている記録（保存できない端末でも書き出せる） */
  current: () => QuizRecords;
  loadKnownIds: () => Promise<ReadonlySet<string> | null>;
  onApplied: () => void;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [message, setMessage] = useState("");
  const input = useRef<HTMLInputElement>(null);

  function download() {
    const url = URL.createObjectURL(new Blob([createBackup(exam, current())], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `quiz-records-${exam}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage("書き出しました。");
  }

  async function read(file: File) {
    setPreview(null);
    if (file.size > BACKUP_MAX_BYTES) return setMessage("ファイルが大きすぎます。");
    const known = await loadKnownIds();
    if (!known) return setMessage("問題データを読み込めないため、確認できません。通信を確かめてください。");
    let text: string;
    try {
      text = await file.text();
    } catch {
      return setMessage("ファイルを読めませんでした。");
    }
    const parsed = parseBackup(text, exam, known);
    if (!parsed.ok) return setMessage(parsed.error);
    setMessage("");
    setPreview({ current: readRecords(storage, exam), incoming: parsed.records, retired: parsed.retired });
  }

  function close(text: string) {
    setPreview(null);
    setMessage(text);
    if (input.current) input.current.value = "";
  }

  function apply(records: QuizRecords) {
    if (!writeRecords(storage, exam, records)) return close("この端末に保存できないため、読み込めませんでした。記録は変えていません。");
    onApplied();
    close("読み込みました。");
  }

  const merged = preview ? mergeRecords(preview.current, preview.incoming) : null;
  return (
    <Disclosure summary="記録の書き出し・読み込み" summaryClassName="text-sm font-semibold text-(--ink)" className="mt-6">
      <div className="px-4 pb-4">
        <p className="text-sm leading-6 text-(--ink-body)">
          問題の番号と進み具合だけをファイルにします。別の端末のこのページで読み込めます。
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button variant="soft" onClick={download}>書き出す</Button>
          <label className="text-sm text-(--ink-body)">
            <span className="block text-px-12 text-(--ink-muted)">読み込むファイル</span>
            <input
              ref={input}
              type="file"
              accept="application/json,.json"
              className="focus-ring max-w-full text-sm"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void read(file);
              }}
            />
          </label>
        </div>
        {preview && merged && (
          <div className="mt-4">
            <table className="w-full text-sm text-(--ink-body)">
              <caption className="sr-only">読み込む前の件数の比較</caption>
              <thead>
                <tr className="text-px-12 text-(--ink-muted)">
                  <th scope="col" className="py-1 text-left">項目</th>
                  <th scope="col" className="py-1 text-right">この端末</th>
                  <th scope="col" className="py-1 text-right">ファイル</th>
                  <th scope="col" className="py-1 text-right">足した後</th>
                </tr>
              </thead>
              <tbody>
                {ROWS.map(([label, count]) => (
                  <tr key={label} className="border-t border-(--rule-soft) dark:border-(--rule-soft)">
                    <th scope="row" className="py-1 text-left font-bold">{label}</th>
                    <td className="py-1 text-right tabular-nums">{count(preview.current)}</td>
                    <td className="py-1 text-right tabular-nums">{count(preview.incoming)}</td>
                    <td className="py-1 text-right tabular-nums">{count(merged)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {preview.retired > 0 && (
              <p className="mt-2 text-sm text-(--ink-body)">いまの問題に無い {preview.retired}問は読み込みません。</p>
            )}
            <p className="mt-2 text-px-12 text-(--ink-muted)">
              足す: 問題と印を合わせ、累計と回数は多い方にします。置き換える: この端末の記録をファイルの内容にします。
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="soft" onClick={() => apply(merged)}>足す</Button>
              <Button variant="secondary" onClick={() => apply(preview.incoming)}>置き換える</Button>
              <Button variant="text" onClick={() => close("やめました。記録は変えていません。")}>やめる</Button>
            </div>
          </div>
        )}
        {message && <p role="status" className="mt-3 text-sm font-bold text-(--ink)">{message}</p>}
      </div>
    </Disclosure>
  );
}
