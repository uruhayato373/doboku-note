import { useState } from "react";
import Button from "@/components/ui/Button/Button";

/** この端末の演習記録を消す（2 段階で確かめる） */
export default function ClearRecords({ onClear }: { onClear: () => void }) {
  const [confirming, setConfirming] = useState(false);
  // ボタンが入れ替わるとキーボードの位置が失われるので、出た側のボタンへ移す（最初の表示では動かさない）
  const [cancelled, setCancelled] = useState(false);
  return (
    <div className="mt-6 flex flex-wrap items-center gap-3 text-px-12 text-(--ink-muted)">
      {confirming ? (
        <>
          <span>間違えた問題・累計・完了回数・復習の予定・中断した3問を消します。元に戻せません。</span>
          <Button
            variant="soft"
            onClick={() => {
              onClear();
              setConfirming(false);
            }}
          >
            記録を消す
          </Button>
          <Button
            variant="text"
            autoFocus
            onClick={() => {
              setCancelled(true);
              setConfirming(false);
            }}
          >
            やめる
          </Button>
        </>
      ) : (
        <Button variant="text" autoFocus={cancelled} onClick={() => setConfirming(true)}>
          この端末の演習記録を消す
        </Button>
      )}
    </div>
  );
}
