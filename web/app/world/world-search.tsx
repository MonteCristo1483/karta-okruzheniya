"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { KeyboardEvent } from "react";
import type {
  SearchEntry,
} from "../check/data-loader";
import {
  WORLD_SEARCH_DEBOUNCE_MS,
  WORLD_SEARCH_MIN_QUERY,
  searchWorldResults,
} from "./world-search-utils";

type DataLoaderModule = typeof import("../check/data-loader");

type WorldSearchProps = {
  onSelect: (entry: SearchEntry) => void;
  /** Инкремент от оболочки: закрыть дропдаун и очистить строку. */
  resetToken: number;
};

function searchErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return "Не удалось загрузить индекс адресов";
}

export default function WorldSearch({ onSelect, resetToken }: WorldSearchProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const mountedRef = useRef(true);
  const pendingRef = useRef(false);
  const [loader, setLoader] = useState<DataLoaderModule | null>(null);
  const [entries, setEntries] = useState<SearchEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Индекс (data/index.json.gz) ленивый: динамический импорт data-loader и
  // loadSearchEntries только при фокусе/вводе ≥2 символов. Кэш модуля сам
  // не даст скачать индекс повторно.
  const ensureEntries = useCallback(() => {
    if (entries || pendingRef.current) return;
    pendingRef.current = true;
    setLoading(true);
    setLoadError(null);
    void (async () => {
      try {
        const mod = await import("../check/data-loader");
        if (!mountedRef.current) return;
        setLoader(mod);
        const items = await mod.loadSearchEntries();
        if (!mountedRef.current) return;
        setEntries(items);
      } catch (error: unknown) {
        if (!mountedRef.current) return;
        setLoadError(searchErrorMessage(error));
      } finally {
        pendingRef.current = false;
        if (mountedRef.current) setLoading(false);
      }
    })();
  }, [entries]);

  // Сброс от оболочки (повтор интро, закрытие шторки, тап по карте).
  useEffect(() => {
    if (resetToken === 0) return;
    setOpen(false);
    setQuery("");
    setDebouncedQuery("");
    setLoadError(null);
  }, [resetToken]);

  // Debounce запроса, чтобы не гонять поиск по 140k адресов на каждый ввод.
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < WORLD_SEARCH_MIN_QUERY) {
      setDebouncedQuery("");
      return;
    }
    const timer = window.setTimeout(
      () => setDebouncedQuery(trimmed),
      WORLD_SEARCH_DEBOUNCE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [query]);

  const results = useMemo(() => {
    if (!loader || !entries) return [];
    return searchWorldResults(loader.searchAddresses, entries, debouncedQuery);
  }, [loader, entries, debouncedQuery]);

  // Клик/тап вне поиска закрывает дропдаун, не трогая карту.
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      const root = rootRef.current;
      if (!root) return;
      if (event.target instanceof Node && root.contains(event.target)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    return () =>
      document.removeEventListener("pointerdown", handlePointerDown, true);
  }, [open]);

  const trimmedQuery = query.trim();
  const showDropdown = open && trimmedQuery.length >= WORLD_SEARCH_MIN_QUERY;
  const searching = trimmedQuery !== debouncedQuery;

  const choose = useCallback(
    (entry: SearchEntry) => {
      setOpen(false);
      setQuery(entry.address);
      setDebouncedQuery(entry.address.trim());
      onSelect(entry);
    },
    [onSelect],
  );

  const clearQuery = useCallback(() => {
    setQuery("");
    setDebouncedQuery("");
    setOpen(false);
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      if (!showDropdown || loading || loadError || results.length === 0) return;
      event.preventDefault();
      choose(results[0]);
      return;
    }
    if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        setOpen(false);
      } else if (query) {
        event.preventDefault();
        clearQuery();
      }
    }
  };

  return (
    <div
      ref={rootRef}
      className="world-search"
      data-testid="world-search"
      data-open={showDropdown ? "1" : "0"}
    >
      <div className="world-search-field">
        <span className="world-search-tag" aria-hidden>
          ПОИСК
        </span>
        <input
          className="world-search-input"
          data-testid="world-search-input"
          type="search"
          value={query}
          placeholder="Адрес дома — улица, дом"
          aria-label="Поиск дома по адресу"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          inputMode="search"
          enterKeyHint="search"
          role="combobox"
          aria-expanded={showDropdown}
          aria-autocomplete="list"
          aria-controls="world-search-results"
          onFocus={() => {
            setOpen(true);
            ensureEntries();
          }}
          onChange={(event) => {
            const next = event.target.value;
            setQuery(next);
            setOpen(true);
            if (next.trim().length >= WORLD_SEARCH_MIN_QUERY) ensureEntries();
          }}
          onKeyDown={handleKeyDown}
        />
        {query ? (
          <button
            type="button"
            className="world-search-clear"
            data-testid="world-search-clear"
            onClick={clearQuery}
          >
            Сброс
          </button>
        ) : null}
      </div>

      {showDropdown ? (
        <div
          className="world-search-results"
          id="world-search-results"
          data-testid="world-search-results"
          role="listbox"
          aria-label="Найденные дома"
        >
          {loading ? (
            <div
              className="world-search-state"
              data-testid="world-search-loading"
              role="status"
            >
              Загружаем индекс адресов…
            </div>
          ) : loadError ? (
            <div
              className="world-search-state world-search-state--error"
              data-testid="world-search-error"
              role="alert"
            >
              <span className="world-search-error-text">
                {loadError || "Не удалось загрузить индекс адресов"}
              </span>
              <button
                type="button"
                className="world-search-retry"
                data-testid="world-search-retry"
                onClick={ensureEntries}
              >
                Повторить
              </button>
            </div>
          ) : searching && results.length === 0 ? (
            <div
              className="world-search-state"
              data-testid="world-search-searching"
              role="status"
            >
              Ищем по индексу адресов…
            </div>
          ) : results.length === 0 ? (
            <div
              className="world-search-state"
              data-testid="world-search-empty"
            >
              Ничего не найдено. Попробуйте «Пресненская 12».
            </div>
          ) : (
            results.map((item, index) => (
              <button
                key={item.id}
                type="button"
                className="world-search-result"
                data-testid="world-search-result"
                data-result-id={item.id}
                role="option"
                aria-selected={false}
                onClick={() => choose(item)}
              >
                <span className="world-search-result-index" aria-hidden>
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="world-search-result-address">
                  {item.address}
                </span>
                <span className="world-search-result-id">#{item.id}</span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
