// basePath из next.config.ts: статический экспорт на GitHub Pages живёт в
// подпапке /karta-okruzheniya. Страницы у нас на разной глубине (/ ,
// /check/ , /map/), поэтому пути данных считаем от корня сайта, а не от
// адреса текущей страницы — относительные «data/…» с /map/ дали бы
// /karta-okruzheniya/map/data/… и 404.
export const BASE_PATH = "/karta-okruzheniya";

/**
 * Путь ассета внутри basePath: "data/x.json" → "/karta-okruzheniya/data/x.json".
 * Абсолютные URL (http:, //host, /путь) возвращаются как есть.
 */
export function assetUrl(path: string): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith("//") || path.startsWith(BASE_PATH)) {
    return path;
  }
  return `${BASE_PATH}/${path.replace(/^\/+/, "")}`;
}
