# Аудит и пакеты правок (2026-12-15)

## Пакет 1 — статус: выполнен (5f0023cc4)

Изменены файлы:
- `web/app/check/synthetic.ts` — честная этажность/высота (`height >= 3 ? height : 36`, `round(H/3)`), главный сосед сектора по max `atan2(H, dist)`, `noisyOccluded` только для капитального перекрывающего дома (`>= 15 м` и `>= 0.5 * selfH`), `worstDir` только при `CRITICAL`.
- `web/app/check/terminal.tsx` — единая этажность в паспорте/степпере (без минимума 16), клэмп `targetFloor` в `1..floors`, обработка `recommendedFloor > floors`, склонения этажей, мягкое предупреждение «МЕНЬШЕ СОЛНЦА» вместо «НЕ БРАТЬ» без `CRITICAL`, синхронизация карточек со сторонами/радаром, фильтр «тихой стороны».
- `web/app/check/graphics.tsx` — радар: приоритет стены < 30 м над дорогой, главный сосед по `atan2`, русские стороны света в генплане (С/Ю/З/В), обработка `recommendedFloor > floors`, склонения этажей, «обзор открыт/тихо» только при соседе >= 15 м и дороге >= 100 м.
- `web/app/check/data-loader.ts` — `homeFact` без «— года» + склонения, падежи сторон света, обработка тени на всех этажах в чек-листе.
- `web/app/check/poster-export.ts` — этажность/склонения, «ТЕНЬ НА ВСЕХ ЭТ.» при `recommendedFloor > floors`, клэмп целевого этажа.

Проверки:
- `cd web && node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` — OK.
- `cd web && npm run build` — OK.
- Playwright на `?b=1180386050`, `?b=56131648`, `?b=28121119` — OK на данных релиза `data` (`docs/DATA_RELEASE.md`; в локальном `dist` этих данных нет — `data/index.json.gz` и `data/districts/` в `.gitignore`).

## Пакет 2 — статус: выполнен (19942a249)

Изменены файлы:
- `web/app/check/synthetic.ts` — шум разделён на дорогу и ж/д (`noisyKind`, `activeNoiseM`), сам дом учитывается в парковке и дворе, наезды ДТП на общем участке маршрутов не считаются дважды, добавлен признак доступности слоя ДТП.
- `web/app/check/data-loader.ts` — «Тишина у дома (дороги/ж-д)» и «Близость метро/МЦК» разделены на две строки, формулировки шума и отсутствия маршрутов честные (без нулей вместо отсутствующих данных).
- `web/app/check/graphics.tsx`, `web/app/check/poster-export.ts` — радар и генплан различают дорогу и ж/д, пустой слой ДТП подписан «нет данных».
- `web/app/check/terminal.tsx` — вердикты и подписи карточек по шуму/ж-д/ДТП.
- `web/package.json`, `web/scripts/ts-resolve.mjs`, `web/tests/synthetic.test.ts` — скрипт `test:unit` и 3 юнит-теста.

Проверки: tsc, `npm run build`, `npm run test:unit` — OK.

## Пакет 3 — статус: выполнен (a1b0b1f79)

Изменены файлы:
- `web/app/check/terminal-helpers.ts` — параметры URL без учёта регистра, `?cmp=<A>,<B>`, реальные минуты маршрутов (`walkTimes`) вместо максимального крюка.
- `web/app/check/terminal.tsx` — сравнение двух домов, ссылка `?cmp=`, минуты из реальных маршрутов.
- `web/app/check/graphics.tsx`, `web/app/building-portrait.tsx` — мелкие правки, портрет без пустого поля (`min-h` убран).
- `web/tests/terminal-helpers.test.ts` — 3 юнит-теста.

Проверки: tsc, `npm run build`, `npm run test:unit`, Playwright — OK.

## Аудит (кратко)
- Выявлены: искусственные 36 м/12 эт. при высоте 9 м и минимум 16 этажей; «с 107-го этажа» при 3 этажах (`recommendedFloor > floors`); ложное «стена впритык/НЕ БРАТЬ» без `CRITICAL`; рассинхрон главного соседа сектора (tall/low) с тенью; «почти не слышно» за низкой 4-этажкой; «обзор открыт/тихо» при близком соседе/дороге; кривые падежи сторон света и склонения этажей; «Дом — года»; латиница W/E/N/S в генплане.
