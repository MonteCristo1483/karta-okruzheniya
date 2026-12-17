// Чистые помощники шторки /world для V2-разбора: классификация ошибок
// загрузки, разбор deep-link ?b= и ссылка на полный разбор /r/?b=.
// Без React и без рантайм-импорта тяжёлых модулей (data-loader/conclusion),
// чтобы /world не утяжелял первый бандл.
import { BASE_PATH } from "../asset-base";
import type { BuildingLoadErrorKind } from "../check/data-loader";
import type { Conclusion } from "../conclusion";

export type WorldIssueKind = BuildingLoadErrorKind | "load-error" | "no-id";

export type WorldIssue = {
  kind: WorldIssueKind;
  title: string;
  text: string;
  retry: boolean;
};

export type WorldSheetDetail =
  | { kind: "loading" }
  | { kind: "ready"; conclusion: Conclusion }
  | { kind: "issue"; issue: WorldIssue };

export const WORLD_NON_RESIDENTIAL_TITLE = "Нежилое здание";
export const WORLD_NON_RESIDENTIAL_TEXT =
  "Индекс окружения и разбор считаются только для жилых домов.";

export const WORLD_NOT_FOUND_TITLE = "Дом не найден в открытых данных";
export const WORLD_NOT_FOUND_TEXT =
  "Возможно, здание нежилое или по нему нет индекса. Разбор доступен для жилых домов с индексом окружения.";

export const WORLD_LOAD_ERROR_TITLE = "Не удалось загрузить разбор";
export const WORLD_LOAD_ERROR_FALLBACK_TEXT =
  "Проверьте соединение и попробуйте ещё раз.";

export const WORLD_NO_ID_ISSUE: WorldIssue = {
  kind: "no-id",
  title: "Не удалось выбрать дом",
  text: "У здания нет ID дома в открытых данных — разбор для него недоступен.",
  retry: false,
};

function loadErrorKind(error: unknown): BuildingLoadErrorKind | null {
  if (typeof error !== "object" || error === null) return null;
  const candidate = error as { name?: unknown; kind?: unknown };
  if (candidate.name !== "BuildingLoadError") return null;
  if (
    candidate.kind === "non-residential" ||
    candidate.kind === "not-found"
  ) {
    return candidate.kind;
  }
  return null;
}

/** Ошибка загрузки дома → честный текст для шторки, без ложных утверждений. */
export function describeWorldLoadError(error: unknown): WorldIssue {
  const kind = loadErrorKind(error);
  if (kind === "non-residential") {
    return {
      kind,
      title: WORLD_NON_RESIDENTIAL_TITLE,
      text: WORLD_NON_RESIDENTIAL_TEXT,
      retry: false,
    };
  }
  if (kind === "not-found") {
    return {
      kind,
      title: WORLD_NOT_FOUND_TITLE,
      text: WORLD_NOT_FOUND_TEXT,
      retry: false,
    };
  }
  const message =
    error instanceof Error && error.message.trim()
      ? error.message.trim()
      : WORLD_LOAD_ERROR_FALLBACK_TEXT;
  return {
    kind: "load-error",
    title: WORLD_LOAD_ERROR_TITLE,
    text: message,
    retry: true,
  };
}

/** ?b=<id> для deep-link шторки /world. */
export function parseWorldBuildingId(
  raw: string | null | undefined,
): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const id = Number(trimmed);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** Полный разбор дома на существующей странице /r/?b=<id> с basePath. */
export function worldReportHref(id: number | null | undefined): string {
  if (id === null || id === undefined) return `${BASE_PATH}/`;
  return `${BASE_PATH}/r/?b=${id}`;
}
