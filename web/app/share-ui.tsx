"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { shareLink } from "./share";
import type { SharePayload, ShareResult } from "./share";

/** Состояние и действие для кнопки «Поделиться»; таймер успеха чистится. */
export function useShareAction() {
  const [result, setResult] = useState<ShareResult | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const share = useCallback(async (payload: SharePayload) => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    const next = await shareLink(payload);
    setResult(next);
    if (next.status === "copied" || next.status === "shared") {
      timer.current = window.setTimeout(() => setResult(null), 3000);
    }
    return next;
  }, []);

  return { result, share };
}

/** Видимое сообщение об успехе/ошибке и ссылка для ручного копирования. */
export function ShareFeedback({
  result,
  dark = false,
  testId,
}: {
  result: ShareResult | null;
  dark?: boolean;
  testId?: string;
}) {
  if (!result || result.status === "cancelled") return null;

  if (result.status === "copied" || result.status === "shared") {
    return (
      <div
        role="status"
        data-testid={testId}
        className="mt-2 text-[11px]"
        style={{ color: dark ? "#FAF4EA" : "#111210" }}
      >
        {result.status === "shared" ? "Ссылка отправлена" : "Ссылка скопирована"}
      </div>
    );
  }

  return (
    <div
      role="status"
      data-testid={testId}
      className="mt-2 max-w-full rounded-2xl bg-amber-50 px-4 py-3 dark:bg-amber-950/50"
    >
      <p className="text-[12px] font-medium text-amber-800 dark:text-amber-200">
        Не удалось скопировать автоматически — скопируйте ссылку вручную:
      </p>
      <input
        readOnly
        value={result.url}
        data-testid={testId ? `${testId}-url` : undefined}
        aria-label="Ссылка для копирования"
        onFocus={(event) => event.target.select()}
        className="mt-2 w-full break-all rounded-lg border border-amber-200 bg-white px-2 py-1.5 font-mono text-xs text-slate-700 dark:border-amber-900 dark:bg-slate-900 dark:text-slate-200"
      />
    </div>
  );
}
