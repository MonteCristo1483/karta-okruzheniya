# План: три уровня продукта (карта / карточка / отчёт)

## База
- Ветка feat/three-levels от origin/main 1a6205c10, worktree ../karta-okruzheniya-three-levels.
- design/marathon-canon — референс, не база.

## Решения
- Роутинг: static export (`output:"export"`, basePath `/karta-okruzheniya`, trailingSlash). Динамические `/b/[id]` невозможны (153 280 домов). Deep link: `/?building=<id>&view=report` + тонкая статика `/b/?id=` + редирект в `404.html`. Per-building OG невозможен.
- Тема: тумблер день/ночь убирается, карта всегда светлая. Отчёт — отдельный scope (локальный атрибут на контейнере), НЕ глобальный `data-theme`.
- Состояние: `view: map | brief | report`. Выбор дома сохраняется при переходах.
- Данные: только реальные breakdown/index/percentiles. Нет данных -> «Недостаточно данных», не 0.
- Скоринг не меняем; формула переиспользуется из существующих вычислений.

## Данные (аудит)
- Есть: index, база 5, 5 бонусов (distance_m/minutes/multiplier/bonus), 4 штрафа (distance_m/class/weight/penalty), адрес 100%, is_home.
- Нет: год у ~33%, высота у ~16% (фолбэк 9 м), перцентили на диске но не проброшены, источники/даты отсутствуют.
- Нежилые: index=null -> «Индекс окружения считается только для жилых».
- Риск: compact-v2 уберёт расстояния/классы -> report-model поддерживает legacy+compact, иначе «Недостаточно данных».

## Пакеты работ
- P1: контракт `report-model.ts` + расширение `SelectedBuilding` (height, center, isHome, percentiles) + проброс из `map.tsx`.
- P2: состояние view + `?view=report` + сохранение выбора + удаление тумблера темы.
- P3: карточка (стекло+ink, лаймовый таб, Unbounded-адрес, Plex Mono-данные, чёрная CTA с лаймовой стрелкой).
- P4: отчёт `building-report.tsx` + `building-silhouette.tsx`, Esc/focus trap/focus return, `prefers-reduced-motion`, share, дисклеймер SPEC §2.
- P5: карта — светлая палитра, mono-коды слоёв, без лаймовых заливок, ink/mint контур + бейдж индекса выбранного.
- P6: QA — e2e report, скриншоты 390/1440, docs.

## Вертикальный срез
Один дом end-to-end: карта -> клик -> карточка с реальным индексом -> «Полная информация» -> отчёт с реальными данными -> «Назад» (выбор сохранён) -> share открывает отчёт. Mobile 390 и desktop 1440. Только потом все дома и P5.

## Открытые вопросы
- SPEC.md не содержит «Инженерный отчёт» (вне MVP по правилу 5 CLAUDE.md) — ждёт решения владельца о правке SPEC §4.
- Дисклеймер в `building-sheet.tsx` не совпадает с SPEC.md §2 — исправить на дословный.
- Перцентили/height не доходят до `SelectedBuilding` — исправить в P1.

## Команды проверки
- tsc: `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` (в web)
- build: `npm run build` (в web)
- e2e: `npm run e2e` (в web)
- pipeline тесты не затрагиваем (скоринг не меняется).

## Статус

- P1 — сделано: контракт `report-model.ts`, `SelectedBuilding` (height, center, isHome, percentiles), проброс из `map.tsx`.
- P2 — сделано: `view: map | brief | report`, `?view=report`, сохранение выбора, тумблер темы удалён.
- P3 — сделано: карточка (стекло+ink, лаймовый таб, Unbounded-адрес, Plex Mono-данные, чёрная CTA).
- P4 — сделано: `building-report.tsx` + `building-silhouette.tsx`, Esc/focus trap/focus return, `prefers-reduced-motion`, share, дисклеймер SPEC §2.
- P5 — сделано: светлая палитра, mono-коды слоёв, ink/mint контур + бейдж индекса выбранного, без неона.
- P6 — сделано: e2e report 9/9, tsc/build зелёные, скриншоты 390/1440, docs; уборка временных скриптов.
- Осталось: полный контент перцентилей (на диске есть, в карточке/отчёте не весь), e2e свайпов карточки, report-payload под compact-v2.
