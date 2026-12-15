// Единый share для терминала, сравнения, отчёта и карточки на карте.
// Канонические URL: одиночный дом — /r/?b=<id>, сравнение — /r/?cmp=<A>,<B>;
// /r/ сам переводит их в рабочие маршруты приложения. PUBLIC_BASE уже
// содержит basePath (/karta-okruzheniya), поэтому ссылки не зависят от того,
// на какой странице нажали «Поделиться».

import { PUBLIC_BASE, shareUrlForReport } from "./report-model";

/** Каноническая ссылка на один дом: /r/?b=<id>. */
export function shareUrlForBuilding(id: number): string {
  return shareUrlForReport(id);
}

/** Каноническая ссылка на сравнение: /r/?cmp=<A>,<B>. */
export function shareUrlForCompare(aId: number, bId: number): string {
  return `${PUBLIC_BASE}/r/?cmp=${aId},${bId}`;
}

export type SharePayload = {
  url: string;
  title?: string;
  text?: string;
};

export type ShareStatus = "shared" | "copied" | "manual" | "cancelled";

export type ShareResult = {
  status: ShareStatus;
  url: string;
  message?: string;
};

/**
 * Одна последовательность для всех кнопок «Поделиться»:
 * navigator.share (если браузер умеет) → clipboard → видимая ссылка вручную.
 * Отмена системного окна (AbortError) — не ошибка: ничего не показываем.
 */
export async function shareLink(payload: SharePayload): Promise<ShareResult> {
  const { url, title, text } = payload;

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      const data: ShareData = { url };
      if (title) data.title = title;
      if (text) data.text = text;
      await navigator.share(data);
      return { status: "shared", url };
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        return { status: "cancelled", url };
      }
      // Прочие ошибки нативного share не блокируют копирование ссылки.
    }
  }

  try {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      throw new Error("clipboard недоступен");
    }
    await navigator.clipboard.writeText(url);
    return { status: "copied", url };
  } catch (err: unknown) {
    return {
      status: "manual",
      url,
      message: err instanceof Error ? err.message : "Не удалось скопировать ссылку",
    };
  }
}
