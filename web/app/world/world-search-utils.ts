// Чистые помощники поиска адреса в /world. Без React и без рантайм-импорта
// data-loader, чтобы поиск не тянул тяжёлый индекс до фокуса/ввода.
import type { SearchEntry } from "../check/data-loader";

export const WORLD_SEARCH_RESULT_LIMIT = 8;
// Берём с запасом: после дедупа по нормализованному адресу должно остаться
// до 8 разных домов (корпуса/строения имеют разные norm и не схлопываются).
export const WORLD_SEARCH_QUERY_LIMIT = 32;
export const WORLD_SEARCH_MIN_QUERY = 2;
export const WORLD_SEARCH_DEBOUNCE_MS = 140;

/**
 * Дедуп только при полном совпадении нормализованного адреса: в индексе
 * один и тот же адрес встречается у нескольких osm/id (например, части
 * одного здания). Порядок сохраняем — остаётся первый (лучший по скору).
 */
export function dedupeSearchResults(items: SearchEntry[]): SearchEntry[] {
  const seen = new Set<string>();
  const unique: SearchEntry[] = [];
  for (const item of items) {
    const key = item.norm || item.address;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  return unique;
}

export function searchWorldResults(
  searchAddresses: (
    entries: SearchEntry[],
    query: string,
    limit?: number,
  ) => SearchEntry[],
  entries: SearchEntry[],
  query: string,
): SearchEntry[] {
  const trimmed = query.trim();
  if (trimmed.length < WORLD_SEARCH_MIN_QUERY) return [];
  return dedupeSearchResults(
    searchAddresses(entries, trimmed, WORLD_SEARCH_QUERY_LIMIT),
  ).slice(0, WORLD_SEARCH_RESULT_LIMIT);
}
