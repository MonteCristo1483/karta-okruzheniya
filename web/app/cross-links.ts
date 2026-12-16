// Связка «карта ↔ инженерный разбор». Ссылки строятся от корня сайта с
// basePath: статический экспорт живёт в /karta-okruzheniya, а страницы — на
// разной глубине (/ и /map/). Обычные <a href> не добавляют basePath сами,
// поэтому путь всегда собираем хелпером и проверяем юнит-тестом.
import { BASE_PATH } from "./asset-base";

/** Карта: /map/ или /map/?building=<id>, если дом выбран/открыт. */
export function mapHrefForBuilding(id: number | null | undefined): string {
  if (id === null || id === undefined) return `${BASE_PATH}/map/`;
  return `${BASE_PATH}/map/?building=${id}`;
}

/** Терминал (главная): / или /?b=<id>, если дом выбран/открыт. */
export function terminalHrefForBuilding(id: number | null | undefined): string {
  if (id === null || id === undefined) return `${BASE_PATH}/`;
  return `${BASE_PATH}/?b=${id}`;
}

/** Методика и источники: объясняющий слой, доступен из отчёта и карточки. */
export function methodologyHref(): string {
  return `${BASE_PATH}/methodology/`;
}
