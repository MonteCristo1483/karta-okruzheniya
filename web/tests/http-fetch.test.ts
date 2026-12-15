import assert from "node:assert/strict";
import test from "node:test";
import { FetchTimeoutError, fetchWithTimeout, withDeadline } from "../app/check/http";

test("fetchWithTimeout: читает успешный ответ и пробрасывает HTTP-ошибку", async () => {
  const ok = await fetchWithTimeout(
    "https://example.test/data.json",
    async (res) => (await res.json()) as { v: number },
    {
      fetchImpl: (async () => new Response('{"v":1}', { status: 200 })) as typeof fetch,
    },
  );
  assert.deepEqual(ok, { v: 1 });

  await assert.rejects(
    fetchWithTimeout(
      "https://example.test/missing.json",
      async (res) => (await res.json()) as unknown,
      {
        fetchImpl: (async () => new Response("no", { status: 404 })) as typeof fetch,
      },
    ),
    /HTTP 404/,
  );
});

test("fetchWithTimeout: обрывает зависший запрос через AbortController", async () => {
  let aborted = false;
  const hangingFetch = ((
    _url: string,
    init?: RequestInit,
  ) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        aborted = true;
        reject(new DOMException("Aborted", "AbortError"));
      });
    })) as typeof fetch;
  await assert.rejects(
    fetchWithTimeout("https://example.test/slow", async (res) => res.json(), {
      timeoutMs: 20,
      fetchImpl: hangingFetch,
    }),
    (error: unknown) => error instanceof FetchTimeoutError,
  );
  assert.equal(aborted, true);
});

test("fetchWithTimeout: внешний сигнал отмены тоже прерывает загрузку", async () => {
  const controller = new AbortController();
  const hangingFetch = ((
    _url: string,
    init?: RequestInit,
  ) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        reject(new DOMException("Aborted", "AbortError"));
      });
    })) as typeof fetch;
  const pending = fetchWithTimeout("https://example.test/slow", async (res) => res.json(), {
    timeoutMs: 1000,
    signal: controller.signal,
    fetchImpl: hangingFetch,
  });
  controller.abort();
  await assert.rejects(pending);
});

test("withDeadline: отклоняет общий дедлайн с понятной ошибкой", async () => {
  await assert.rejects(
    withDeadline(new Promise<never>(() => {}), 15),
    (error: unknown) =>
      error instanceof FetchTimeoutError && /Превышено время ожидания/.test(error.message),
  );
});
