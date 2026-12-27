import { useEffect } from 'react';

/** 「ページを離れると消えます」の欄を、戻るで画面ごと復元されたとき（bfcache）にも空にする */
export function useClearOnRestore(clear: () => void) {
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => { if (event.persisted) clear(); };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, [clear]);
}
