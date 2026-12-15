// Сетевые помощники терминала: таймаут с AbortController и общий дедлайн.

export const DEFAULT_FETCH_TIMEOUT_MS = 12_000;

export class FetchTimeoutError extends Error {
  constructor(
    message = "Превышено время ожидания загрузки. Проверьте соединение и попробуйте ещё раз.",
  ) {
    super(message);
    this.name = "FetchTimeoutError";
  }
}

export type FetchWithTimeoutOptions = {
  timeoutMs?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
};

/**
 * fetch + чтение тела под общим таймаутом: запрос обрывается AbortController,
 * чтобы терминал не висел вечно на медленной/оборванной сети.
 */
export async function fetchWithTimeout<T>(
  url: string,
  read: (response: Response) => Promise<T>,
  options: FetchWithTimeoutOptions = {},
): Promise<T> {
  const {
    timeoutMs = DEFAULT_FETCH_TIMEOUT_MS,
    signal,
    fetchImpl = globalThis.fetch,
  } = options;
  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }
  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const response = await fetchImpl(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status} — ${url}`);
    return await read(response);
  } catch (error) {
    if (timedOut) throw new FetchTimeoutError();
    throw error;
  } finally {
    globalThis.clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

/** Общий дедлайн на цепочку загрузок (например, досье дома). */
export function withDeadline<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => reject(new FetchTimeoutError()), timeoutMs);
    promise.then(
      (value) => {
        globalThis.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        globalThis.clearTimeout(timer);
        reject(error);
      },
    );
  });
}
