"use client";

import { adGuard } from '@/config/ad-guard';
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/cn";

/** 貼り付けた長文で索引の検索を重くしない上限。問題文の 1 文は十分に入る */
const MAX_QUERY_LENGTH = 200;
/** 続けて打っている間は候補を引かない */
const SUGGEST_DELAY_MS = 160;

interface SearchBoxProps {
  /** 入力欄の名前（読み上げと見えるラベルの両方に使う） */
  label?: string;
  placeholder?: string;
  value?: string;
  onChange?: (query: string) => void;
  /** 渡せば画面内で検索する。無ければ GET /search?q=… へ移る（JS が動かなくても同じ行き先） */
  onSearch?: (query: string) => void;
  className?: string;
}

/**
 * サイト内検索の入力欄（検索ページとトップで同じもの）。素の GET フォームなので、JS の読込み前・無効でも検索ページへ移れる。
 * 候補は 2 文字以上打ってから索引を読む（初期表示では Pagefind を読まない）。
 */
export function SearchBox({
  label = "用語・過去問を検索",
  placeholder = label,
  value,
  onChange,
  onSearch,
  className,
}: SearchBoxProps) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [ownValue, setOwnValue] = useState("");
  const rootRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);
  // 最後に頼んだ候補だけを出す（遅れて届いた古い応答で上書きしない）
  const latest = useRef("");
  const router = useRouter();
  const id = useId();
  const inputId = `${id}-input`;
  const listId = `${id}-list`;
  const inputValue = value ?? ownValue;
  const expanded = open && suggestions.length > 0;

  const setValue = useCallback((next: string) => {
    if (onChange) onChange(next);
    else setOwnValue(next);
  }, [onChange]);

  // 読込み前に打った文字・「戻る」でブラウザが戻した文字を捨てない（画面内の値を正とする）
  useEffect(() => {
    const typed = inputRef.current?.value;
    if (value === undefined && typed) setOwnValue(typed);
    return () => window.clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 表示した直後の 1 回だけ
  }, []);

  const close = () => {
    window.clearTimeout(timer.current);
    latest.current = "";
    setOpen(false);
    setActive(-1);
  };

  const suggest = (input: string) => {
    window.clearTimeout(timer.current);
    const q = input.trim();
    latest.current = q;
    setActive(-1);
    if (q.length < 2) {
      setSuggestions([]);
      setOpen(false);
      return;
    }
    timer.current = window.setTimeout(async () => {
      let found: string[] = [];
      try {
        const { getSuggestions } = await import("@/lib/search/search-client");
        found = [...new Set(await getSuggestions(q, 5))];
      } catch { /* 候補が出ないだけ。検索そのものは送信で行う */ }
      if (latest.current !== q) return;
      setSuggestions(found);
      setOpen(found.length > 0);
    }, SUGGEST_DELAY_MS);
  };

  const submit = (query: string) => {
    const q = query.trim();
    if (!q) {
      inputRef.current?.focus();
      return;
    }
    close();
    if (onSearch) {
      onSearch(q);
      inputRef.current?.blur();
    } else {
      router.push(`/search?${new URLSearchParams({ q })}`);
    }
  };

  const choose = (suggestion: string) => {
    setValue(suggestion);
    submit(suggestion);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // 変換中の Enter・矢印・Esc は IME のもの（Safari は確定の Enter を変換後に keyCode 229 で送る）
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Escape" && expanded) {
      e.preventDefault();
      close();
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && suggestions.length > 0) {
      e.preventDefault();
      setOpen(true);
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => i < 0 && step < 0 ? suggestions.length - 1 : i + step >= suggestions.length ? -1 : Math.max(-1, i + step));
    } else if (e.key === "Enter" && expanded && active >= 0) {
      e.preventDefault();
      choose(suggestions[active]!);
    }
  };

  const clear = () => {
    setSuggestions([]);
    close();
    setValue("");
    onSearch?.("");
    inputRef.current?.focus();
  };

  return (
    <form
      ref={rootRef}
      role="search"
      action="/search"
      method="get"
      className={cn(adGuard("search"), "relative", className)}
      onSubmit={(e) => {
        e.preventDefault();
        submit(inputValue);
      }}
      onBlur={(e) => {
        if (!rootRef.current?.contains(e.relatedTarget)) close();
      }}
    >
      <label htmlFor={inputId} className="sr-only">{label}</label>
      <div className="flex min-h-12 items-stretch overflow-hidden rounded-card-content border border-(--ink-muted) bg-(--paper) focus-within:border-(--accent) focus-within:ring-2 focus-within:ring-(--accent)">
        <Search className="pointer-events-none ml-3 h-5 w-5 shrink-0 self-center text-(--ink-muted)" aria-hidden="true" />
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          name="q"
          value={inputValue}
          maxLength={MAX_QUERY_LENGTH}
          autoComplete="off"
          enterKeyHint="search"
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined}
          onChange={(e) => {
            setValue(e.target.value);
            suggest(e.target.value);
          }}
          onKeyDown={handleKeyDown}
          onFocus={() => { if (suggestions.length > 0 && inputValue.trim().length >= 2) setOpen(true); }}
          placeholder={placeholder}
          className="min-w-0 flex-1 appearance-none bg-transparent px-2.5 text-base text-(--ink) outline-none placeholder:text-(--ink-muted) [&::-webkit-search-cancel-button]:hidden"
        />
        {inputValue && (
          <button
            type="button"
            onClick={clear}
            aria-label="検索語を消去"
            className="focus-ring flex w-11 shrink-0 items-center justify-center rounded-card-inline text-(--ink-muted) transition-colors hover:text-(--ink)"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        <button
          type="submit"
          className="focus-ring shrink-0 rounded-r-card-content bg-(--accent) px-4 text-px-14 font-bold text-white transition-[filter] hover:brightness-110 dark:text-(--bg) sm:px-6"
        >
          検索
        </button>
      </div>
      <p className="sr-only" role="status">
        {expanded ? `候補が${suggestions.length}件あります。上下の矢印キーで選べます。` : ""}
      </p>
      <ul
        id={listId}
        role="listbox"
        aria-label="検索の候補"
        hidden={!expanded}
        className="card-surface-content absolute inset-x-0 z-50 mt-1 max-h-[50vh] overflow-y-auto py-1 shadow-lift"
      >
        {suggestions.map((suggestion, index) => (
          <li
            key={suggestion}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === active}
            // 押した瞬間に入力欄がぼけて候補が閉じるのを防ぐ
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(suggestion)}
            className={cn(
              "flex min-h-11 cursor-pointer items-center gap-2 px-4 py-2 text-left text-sm text-(--ink-body) hover:bg-(--accent-fill) hover:text-(--accent)",
              index === active && "bg-(--accent-fill) text-(--accent)",
            )}
          >
            <Search className="h-4 w-4 shrink-0 text-(--ink-muted)" aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{suggestion}</span>
          </li>
        ))}
      </ul>
    </form>
  );
}
