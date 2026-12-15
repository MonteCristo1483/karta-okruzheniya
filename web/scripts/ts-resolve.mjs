// Node 24 умеет запускать .ts без сборки, но не добавляет расширение к
// относительным импортам без расширения (как в Next/tsconfig). Хук ищет .ts/.tsx.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, resolve } from "node:path";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier.startsWith(".") &&
      !/\.(ts|tsx|mts|cts|js|mjs|cjs|json)$/i.test(specifier) &&
      context.parentURL
    ) {
      const base = resolve(dirname(fileURLToPath(context.parentURL)), specifier);
      for (const ext of [".ts", ".tsx", ".js", ".mjs"]) {
        if (existsSync(base + ext)) {
          return { url: pathToFileURL(base + ext).href, shortCircuit: true };
        }
      }
    }
    return nextResolve(specifier, context);
  },
});
