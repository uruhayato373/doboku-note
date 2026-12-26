import { useEffect, useState } from "react";
import { deviceToday } from "@/lib/quiz/review";

/** 端末の今日。開いたまま日付をまたいでも、1 分ごとと画面に戻ったときに切り替わる */
export function useDeviceToday(): string {
  const [today, setToday] = useState(() => deviceToday());
  useEffect(() => {
    const update = () => setToday(deviceToday());
    const timer = window.setInterval(update, 60_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return today;
}
