import type { ReactNode } from "react";

// Внутренний таргет-борд immersive-мира /world. Статичная страница без
// MapLibre/WebGL и внешних ассетов: кадры 390×844 нарисованы инлайн SVG/CSS.
// Не линкуется из /world и в прод не идёт (noindex).

type Win = {
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  opacity: number;
};

type Tower = {
  id: string;
  points: string;
  body: { x: number; y: number; w: number; h: number };
  seed: number;
};

const WARM = ["#ffc27a", "#ff9c4a", "#ffb46a", "#ffd9a8"];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Нерегулярные тёплые кластеры окон: ~28% этажей полностью тёмные, на
// горящих этажах светится часть окон с кластеризацией по горизонтали.
// Один стабильный рисунок для всех кадров — без LOD и регулярной сетки.
function makeWindows({
  seed,
  x,
  y,
  w,
  h,
  cellW = 5,
  cellH = 8,
  gapX = 2.5,
  gapY = 4,
}: {
  seed: number;
  x: number;
  y: number;
  w: number;
  h: number;
  cellW?: number;
  cellH?: number;
  gapX?: number;
  gapY?: number;
}): Win[] {
  const rng = mulberry32(seed);
  const out: Win[] = [];
  const cols = Math.max(1, Math.floor((w + gapX) / (cellW + gapX)));
  const rows = Math.max(1, Math.floor((h + gapY) / (cellH + gapY)));
  const offsetX = x + (w - (cols * cellW + (cols - 1) * gapX)) / 2;
  const phase = rng() * Math.PI * 2;
  for (let r = 0; r < rows; r++) {
    const floorDark = rng() < 0.28;
    const floorBright = 0.35 + rng() * 0.65;
    const wy = y + r * (cellH + gapY);
    for (let c = 0; c < cols; c++) {
      const cluster = 0.5 + 0.5 * Math.sin(c * 0.95 + phase + r * 0.35);
      const p = floorDark ? 0.015 : 0.16 + 0.46 * cluster * floorBright;
      if (rng() > p) continue;
      out.push({
        x: Math.round((offsetX + c * (cellW + gapX)) * 10) / 10,
        y: wy,
        w: cellW,
        h: cellH,
        fill: WARM[Math.floor(rng() * WARM.length)],
        opacity: Math.round((0.3 + rng() * 0.62) * 100) / 100,
      });
    }
  }
  return out;
}

const TOWERS: Tower[] = [
  {
    id: "north",
    points:
      "18,640 18,470 30,470 30,416 58,416 58,374 84,374 84,340 104,340 104,640",
    body: { x: 34, y: 398, w: 66, h: 230 },
    seed: 11,
  },
  {
    id: "fed",
    points:
      "102,640 102,320 108,320 114,246 122,246 128,168 134,96 138,96 142,168 148,246 156,246 162,320 168,320 168,640",
    body: { x: 110, y: 336, w: 50, h: 292 },
    seed: 23,
  },
  {
    id: "cap",
    points:
      "166,640 166,440 174,440 174,398 188,398 188,368 200,368 200,398 214,398 214,440 222,440 222,640",
    body: { x: 178, y: 412, w: 38, h: 216 },
    seed: 37,
  },
  {
    id: "oko",
    points:
      "226,640 226,410 230,382 244,366 282,366 296,382 300,410 300,640",
    body: { x: 236, y: 392, w: 54, h: 236 },
    seed: 41,
  },
  {
    id: "oko2",
    points:
      "296,640 296,470 302,448 316,436 326,440 330,452 330,640",
    body: { x: 304, y: 466, w: 20, h: 164 },
    seed: 43,
  },
  {
    id: "evo",
    points:
      "332,640 332,470 338,438 350,414 362,414 374,438 380,470 380,640",
    body: { x: 340, y: 470, w: 34, h: 160 },
    seed: 53,
  },
];

const TOWER_WINDOWS: Win[][] = TOWERS.map((tower) => makeWindows({ seed: tower.seed, ...tower.body }));

const FED_POINTS = TOWERS[1].points;

// Детерминированные блики на воде (без Math.random при рендере).
const SHIMMERS = (() => {
  const rng = mulberry32(97);
  return Array.from({ length: 16 }, (_, i) => ({
    x: 18 + rng() * 300,
    y: 694 + i * 8.4,
    w: 18 + rng() * 46,
    o: Math.round((0.08 + rng() * 0.2) * 100) / 100,
  }));
})();

const STARS = (() => {
  const rng = mulberry32(7);
  return Array.from({ length: 18 }, () => ({
    x: Math.round(rng() * 3900) / 10,
    y: Math.round(rng() * 3000) / 10,
    r: Math.round((0.5 + rng() * 0.8) * 100) / 100,
    o: Math.round((0.18 + rng() * 0.4) * 100) / 100,
  }));
})();

function CityScene({ uid, selected = false }: { uid: string; selected?: boolean }) {
  const id = (name: string) => `${uid}-${name}`;
  const ref = (name: string) => `url(#${uid}-${name})`;
  return (
    <svg
      className="tb-scene"
      viewBox="0 0 390 844"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
      focusable="false"
    >
      <defs>
        <linearGradient id={id("sky")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#04080f" />
          <stop offset="42%" stopColor="#081524" />
          <stop offset="76%" stopColor="#10253a" />
          <stop offset="100%" stopColor="#163044" />
        </linearGradient>
        <radialGradient id={id("haze")} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ff9c4a" stopOpacity="0.2" />
          <stop offset="55%" stopColor="#ffb46a" stopOpacity="0.07" />
          <stop offset="100%" stopColor="#ffb46a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id("coolfog")} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#5b89b8" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#5b89b8" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id("tower")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1a2e42" />
          <stop offset="52%" stopColor="#0c1724" />
          <stop offset="100%" stopColor="#070d15" />
        </linearGradient>
        <linearGradient id={id("water")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0a1a2c" />
          <stop offset="45%" stopColor="#06121f" />
          <stop offset="100%" stopColor="#030a13" />
        </linearGradient>
        <linearGradient id={id("refl")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffb46a" stopOpacity="0.5" />
          <stop offset="55%" stopColor="#ff9c4a" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#ff9c4a" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id("road")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#ff9c4a" stopOpacity="0.15" />
          <stop offset="35%" stopColor="#ffb46a" stopOpacity="0.85" />
          <stop offset="72%" stopColor="#ffe3b8" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#ffc27a" stopOpacity="0.35" />
        </linearGradient>
        <linearGradient id={id("ground")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0b141f" />
          <stop offset="100%" stopColor="#050a12" />
        </linearGradient>
        <radialGradient id={id("vignette")} cx="50%" cy="47%" r="74%">
          <stop offset="52%" stopColor="#010307" stopOpacity="0" />
          <stop offset="100%" stopColor="#010307" stopOpacity="0.86" />
        </radialGradient>
        <filter id={id("glow")} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        <filter id={id("soft")} x="-60%" y="-20%" width="220%" height="140%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
        {TOWERS.map((tower) => (
          <clipPath key={tower.id} id={id(tower.id)}>
            <polygon points={tower.points} />
          </clipPath>
        ))}
      </defs>

      {/* Небо */}
      <rect x="0" y="0" width="390" height="660" fill={ref("sky")} />
      {STARS.map((star, i) => (
        <circle
          key={i}
          cx={star.x}
          cy={star.y}
          r={star.r}
          fill="#dbe8f6"
          opacity={star.o}
        />
      ))}
      <ellipse cx="196" cy="596" rx="270" ry="120" fill={ref("haze")} />
      <ellipse cx="196" cy="610" rx="240" ry="62" fill={ref("coolfog")} />

      {/* Земля и набережная */}
      <rect x="0" y="608" width="390" height="104" fill={ref("ground")} />

      {/* Башни: холодный силуэт + нерегулярные тёплые окна */}
      <g>
        {TOWERS.map((tower, index) => (
          <g key={tower.id}>
            <polygon
              points={tower.points}
              fill={ref("tower")}
              stroke="rgba(140,180,220,0.08)"
              strokeWidth="0.6"
            />
            <g clipPath={ref(tower.id)}>
              {TOWER_WINDOWS[index].map((win, wi) => (
                <rect
                  key={wi}
                  x={win.x}
                  y={win.y}
                  width={win.w}
                  height={win.h}
                  fill={win.fill}
                  opacity={win.opacity}
                />
              ))}
              {/* Холодный блик на левой грани — объём фасада */}
              <rect
                x={tower.body.x}
                y={tower.body.y}
                width="2"
                height={tower.body.h}
                fill="#8fb4d6"
                opacity="0.1"
              />
            </g>
            <line
              x1={tower.body.x}
              y1={tower.body.y - 8}
              x2={tower.body.x + tower.body.w}
              y2={tower.body.y - 8}
              stroke="#ffc27a"
              strokeOpacity="0.28"
              strokeWidth="0.8"
            />
          </g>
        ))}
        {/* Короны и шпили */}
        <circle cx="138" cy="96" r="2.2" fill="#faf4ea" opacity="0.9" />
        <circle cx="138" cy="96" r="7" fill="#ffc27a" opacity="0.25" filter={ref("glow")} />
        <rect x="137.2" y="102" width="1.6" height="48" fill="#ffd9a8" opacity="0.55" />
        <rect x="128" y="166" width="20" height="1" fill="#ffc27a" opacity="0.5" />
        <rect x="114" y="244" width="40" height="1" fill="#ffc27a" opacity="0.35" />
        <line x1="232" y1="380" x2="294" y2="380" stroke="#ffc27a" strokeOpacity="0.4" strokeWidth="0.9" />
        <line x1="82" y1="340" x2="104" y2="340" stroke="#ffc27a" strokeOpacity="0.32" strokeWidth="0.8" />
      </g>

      {/* Дороги: широкое свечение + горячее ядро */}
      <g fill="none" strokeLinecap="round">
        <path
          d="M -12 668 C 92 646 224 654 402 626"
          stroke="#ff9c4a"
          strokeWidth="12"
          opacity="0.34"
          filter={ref("glow")}
        />
        <path
          d="M -12 668 C 92 646 224 654 402 626"
          stroke={ref("road")}
          strokeWidth="2.2"
        />
        <path
          d="M 128 844 C 174 764 256 724 404 690"
          stroke="#ff9c4a"
          strokeWidth="10"
          opacity="0.28"
          filter={ref("glow")}
        />
        <path
          d="M 128 844 C 174 764 256 724 404 690"
          stroke={ref("road")}
          strokeWidth="1.7"
          opacity="0.85"
        />
        <path
          d="M 20 720 C 56 704 96 700 140 702"
          stroke="#ffb46a"
          strokeWidth="1"
          opacity="0.45"
        />
      </g>
      {[
        [38, 659],
        [92, 652],
        [150, 650],
        [216, 646],
        [282, 638],
        [338, 631],
        [182, 762],
        [240, 733],
        [302, 712],
      ].map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r="1.5" fill="#fff1d6" opacity="0.85" />
      ))}

      {/* Река: тёмная вода + размытые тёплые отблески */}
      <rect x="0" y="676" width="390" height="168" fill={ref("water")} />
      <rect x="0" y="676" width="390" height="1.4" fill="#12263c" opacity="0.8" />
      <g filter={ref("soft")} opacity="0.48">
        <rect x="48" y="682" width="26" height="132" fill={ref("refl")} />
        <rect x="122" y="682" width="34" height="150" fill={ref("refl")} />
        <rect x="186" y="682" width="26" height="124" fill={ref("refl")} />
        <rect x="254" y="682" width="36" height="146" fill={ref("refl")} />
        <rect x="304" y="682" width="20" height="112" fill={ref("refl")} />
        <rect x="344" y="682" width="28" height="132" fill={ref("refl")} />
      </g>
      {SHIMMERS.map((line, i) => (
        <rect
          key={i}
          x={line.x}
          y={line.y}
          width={line.w}
          height="1.2"
          rx="0.6"
          fill="#ffc27a"
          opacity={line.o}
        />
      ))}

      {/* Выбранная башня: только acid-контур, без заливки */}
      {selected ? (
        <g>
          <polygon
            points={FED_POINTS}
            fill="none"
            stroke="#c0fe04"
            strokeOpacity="0.22"
            strokeWidth="5"
            strokeLinejoin="round"
          />
          <polygon
            points={FED_POINTS}
            fill="none"
            stroke="#c0fe04"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
        </g>
      ) : null}

      <rect x="0" y="0" width="390" height="844" fill={ref("vignette")} />
    </svg>
  );
}

function HudCorners() {
  return (
    <div className="tb-corners" aria-hidden>
      <span className="tb-corner tb-corner--tl" />
      <span className="tb-corner tb-corner--tr" />
      <span className="tb-corner tb-corner--bl" />
      <span className="tb-corner tb-corner--br" />
    </div>
  );
}

function Frame({
  id,
  index,
  title,
  caption,
  children,
}: {
  id: string;
  index: string;
  title: string;
  caption: string;
  children: ReactNode;
}) {
  return (
    <figure className="tb-frame" data-testid="target-frame" data-frame={id}>
      <div className="tb-phone">{children}</div>
      <figcaption className="tb-frame-caption">
        <span className="tb-frame-index">{index}</span>
        <span className="tb-frame-title">{title}</span>
        <span className="tb-frame-text">{caption}</span>
      </figcaption>
    </figure>
  );
}

const PALETTE = [
  { name: "ink", hex: "#050505", note: "база фона" },
  { name: "graphite", hex: "#1c1c1c", note: "панели и шторка" },
  { name: "paper", hex: "#faf4ea", note: "текст" },
  { name: "muted", hex: "#717171", note: "второстепенный" },
  { name: "acid", hex: "#c0fe04", note: "единственный UI-акцент ≤10%" },
  { name: "alarm", hex: "#f24723", note: "только ошибки" },
  { name: "warm", hex: "#ffc27a", note: "свет сцены" },
  { name: "copper", hex: "#ff9c4a", note: "свет сцены" },
  { name: "amber", hex: "#ffb46a", note: "отблеск, дымка" },
];

const DO_LIST = [
  "Нерегулярные тёплые кластеры окон: часть этажей тёмная, 25–35% горящих.",
  "Один стабильный рисунок фасада на всех дистанциях: без LOD-переключений.",
  "Холодный сине-графитовый фон + тёплый янтарь/медь только в свете сцены.",
  "Дороги с горячим ядром и мягким свечением; тёмная река с отблеском.",
  "Один акцент acid локально: балл, CTA, focus/active, контур выбора.",
  "Угловые метки 1px и mono-строки 11px; центр кадра свободен.",
  "Шторка V2 ≤56dvh со скроллом; карта сверху остаётся видимой.",
  "Тач-таргеты ≥44px, текст ≥11px, инпут поиска 16px.",
];

const DONT_LIST = [
  "LOD-скачки окон/паттернов при зуме и подлёте (антипример M2a2).",
  "Регулярная LED-сетка: ровные яркие ряды окон на всех этажах.",
  "Пересвет и клиппинг белым; «молоко» вместо дымки и отблеска.",
  "Дешёвый тайлинг, заметный на близком зуме.",
  "Бирюза/emerald/второй акцент; лайм как заливка объекта.",
  "Тяжёлые эффекты: grain, CA, scanlines, бесконечные анимации, blur поверх сцены.",
  "Новые зависимости и изменения `globals.css`, `/design`, `config/scoring.json`.",
  "Ломать 390×844, safe-area и e2e-контракт `/world`.",
];

const CHECKLIST = [
  "390×844 без горизонтального скролла; safe-area; башни читаются; центр не перекрыт HUD.",
  "Ночная Москва-Сити узнаваема; холодный фон, тёплый свет, дымка, виньетка, без пересвета.",
  "Окна: нерегулярные кластеры 25–35%, тёмные этажи; при зуме нет скачков LOD/паттерна.",
  "UI: acid ≤10% локально; alarm только ошибки; warm/copper только сцена; radius 2/12/16.",
  "Шторка V2: eyebrow, балл/«мало данных», достоверность, минусы, проверки, CTA `/r/?b=`, OSM, дисклеймер; ≤56dvh + скролл.",
  "Поиск: 16px инпут, ≥44px, дропдаун, ошибка с «Повторить», ленивый `index.json.gz`.",
  "Интро 5–7 с, skip сразу, repeat, один раз, reduced-motion, без тяжёлых эффектов.",
  "`tsc`, `build`, unit, e2e smoke + `world` + `target` зелёные; ошибок консоли 0.",
  "Дифф: только ожидаемые файлы; нет новых зависимостей и бинарников.",
  "Скриншоты 390×844 «до/после» и вердикт «ближе к эталону» приложены.",
];

export default function TargetBoard() {
  return (
    <main className="tb-root" data-testid="target-board">
      <header className="tb-head">
        <p className="tb-eyebrow">WORLD // TARGET BOARD</p>
        <h1 className="tb-title">
          ЭТАЛОН
          <br />
          МИРА
        </h1>
        <p className="tb-lead">
          Ночная стилизованная Москва-Сити: диорама, а не фотореализм. Внутренний
          таргет для ветки <code>exp/immersive-world</code>; в прод не идёт и из{" "}
          <code>/world</code> не линкуется. Каждая правка сверяется с этими кадрами:
          2 скриншота 390×844 «до/после» и вердикт «ближе к эталону / нет».
        </p>
        <p className="tb-meta">
          BASELINE // world-baseline-m2a1 · 726e27e19 · M2a1 · 17.12.2026
        </p>
        <nav className="tb-nav" aria-label="Разделы таргет-борда">
          <a href="#frames">01 Кадры</a>
          <a href="#palette">02 Палитра</a>
          <a href="#type">03 Типографика</a>
          <a href="#do-dont">04 DO / DON&apos;T</a>
          <a href="#checklist">05 Чеклист</a>
          <a href="#links">06 Файлы</a>
        </nav>
      </header>

      <section id="frames" className="tb-section">
        <h2 className="tb-section-title">
          <span>01</span> Эталонные кадры 390×844
        </h2>
        <p className="tb-section-lead">
          Четыре кадра одного мира: hero, выбранный дом со шторкой V2, поиск, титр
          интро. Рамка масштабируется по ширине экрана; на десктопе — сетка 2×2.
        </p>

        <div className="tb-frames">
          <Frame
            id="hero"
            index="01"
            title="Hero после интро"
            caption="Москва-Сити сверху/сбоку: холодное небо, дымка, тёплые окна кластерами, дороги с горячим ядром, тёмная река с отблеском. HUD — только угловые метки и две mono-строки."
          >
            <CityScene uid="hero" />
            <HudCorners />
            <div className="tb-hud-line tb-hud-line--bl">СЕКТОР // МОСКВА-СИТИ</div>
            <div className="tb-hud-line tb-hud-line--br">M1 // ПРОТОТИП</div>
          </Frame>

          <Frame
            id="sheet"
            index="02"
            title="Выбранный дом + шторка V2"
            caption="Выбранная башня обведена acid-контуром без заливки. Нижняя шторка ≤56dvh: eyebrow «РАЗБОР ДОМА // M1», балл 5.9, строка достоверности, «Главные минусы», «Проверить лично», CTA, OSM и дисклеймер SPEC §2."
          >
            <CityScene uid="sheet" selected />
            <HudCorners />
            <div className="tb-mock-sheet">
              <span className="tb-sheet-handle" aria-hidden />
              <p className="tb-sheet-eyebrow">РАЗБОР ДОМА // M1</p>
              <div className="tb-sheet-head">
                <h3 className="tb-sheet-title">Разбор дома</h3>
                <span className="tb-sheet-close">Назад в мир</span>
              </div>
              <p className="tb-sheet-address">Пресненская набережная, 12</p>
              <p className="tb-sheet-meta">ID дома: 28121119</p>
              <p className="tb-sheet-term">Индекс окружения</p>
              <div className="tb-sheet-score">
                <span className="tb-sheet-score-num">5.9</span>
                <span className="tb-sheet-score-unit">из 10</span>
              </div>
              <p className="tb-sheet-reliability">
                ≈ 5.9 · авторская эвристика · учтено 5 из 7 · не входит: шум, воздух,
                солнце, парковка, ДТП, капремонт · данные на 15.12.2026
              </p>
              <div className="tb-sheet-cta">Полный разбор ↗</div>
              <div className="tb-sheet-section">
                <p className="tb-sheet-section-title">Главные минусы</p>
                <p className="tb-sheet-item">
                  <span aria-hidden>−</span> Магистраль в 60 м: шум круглосуточно
                </p>
                <p className="tb-sheet-item">
                  <span aria-hidden>−</span> Плотная застройка: мало зелени во дворе
                </p>
              </div>
              <div className="tb-sheet-section">
                <p className="tb-sheet-section-title">Проверить лично</p>
                <p className="tb-sheet-item">
                  <span aria-hidden>01</span> Шум у окон в час пик
                </p>
                <p className="tb-sheet-item">
                  <span aria-hidden>02</span> Тень соседних башен зимой
                </p>
              </div>
              <p className="tb-sheet-source">
                ДАННЫЕ // © OpenStreetMap contributors
              </p>
              <p className="tb-sheet-disclaimer">
                Справочная информация по открытым данным, не является замером или
                оценкой стоимости.
              </p>
            </div>
          </Frame>

          <Frame
            id="search"
            index="03"
            title="Поиск / результаты"
            caption="Сцена приглушена, сверху бренд и «↺ Повторить интро». Поле «Поиск дома по адресу» 16px и дропдаун с результатами: индекс, адрес, id дома. Тач-таргеты ≥44px."
          >
            <CityScene uid="search" />
            <div className="tb-dim" aria-hidden />
            <HudCorners />
            <div className="tb-mock-topbar">
              <div className="tb-mock-brand">
                <span className="tb-brand-eyebrow">МИР // M1</span>
                <span className="tb-brand-title">МОСКВА</span>
              </div>
              <span className="tb-auto-btn">↺ Повторить интро</span>
            </div>
            <div className="tb-mock-search">
              <div className="tb-mock-search-field">
                <span className="tb-search-tag">ПОИСК</span>
                <span className="tb-search-query">Пресненская 12</span>
              </div>
              <div className="tb-mock-results">
                <div className="tb-mock-result">
                  <span className="tb-result-index">01</span>
                  <span className="tb-result-address">
                    Пресненская набережная, 12
                  </span>
                  <span className="tb-result-id">28121119</span>
                </div>
                <div className="tb-mock-result">
                  <span className="tb-result-index">02</span>
                  <span className="tb-result-address">
                    Пресненская набережная, 10
                  </span>
                  <span className="tb-result-id">28121102</span>
                </div>
                <div className="tb-mock-result">
                  <span className="tb-result-index">03</span>
                  <span className="tb-result-address">
                    Пресненская набережная, 8 стр. 1
                  </span>
                  <span className="tb-result-id">28121088</span>
                </div>
              </div>
            </div>
            <div className="tb-hud-line tb-hud-line--bl">СЕКТОР // МОСКВА-СИТИ</div>
            <div className="tb-hud-line tb-hud-line--br">ДАННЫЕ // 15.12.2026</div>
          </Frame>

          <Frame
            id="intro"
            index="04"
            title="Титр интро"
            caption="Тьма, редкие огни и силуэт города, плакатный Unbounded «МОСКВА-СИТИ», mono «НОЧНАЯ ДИОРАМА // M1», координаты, «Пропустить» ≥44px и угловые метки. Общая длительность интро ~5–7 с."
          >
            <div className="tb-intro-bg" aria-hidden />
            <CityScene uid="intro" />
            <div className="tb-intro-veil" aria-hidden />
            <HudCorners />
            <span className="tb-intro-coords">55.7492° N / 37.5387° E</span>
            <span className="tb-skip">Пропустить</span>
            <div className="tb-intro-sector">
              <span className="tb-intro-mark" aria-hidden />
              СЕКТОР // МОСКВА-СИТИ
            </div>
            <div className="tb-intro-poster">
              <span className="tb-intro-title">МОСКВА-СИТИ</span>
              <span className="tb-intro-sub">НОЧНАЯ ДИОРАМА // M1</span>
            </div>
          </Frame>
        </div>
      </section>

      <section id="palette" className="tb-section">
        <h2 className="tb-section-title">
          <span>02</span> Палитра
        </h2>
        <div className="tb-swatches">
          {PALETTE.map((swatch) => (
            <div key={swatch.name} className="tb-swatch">
              <span
                className="tb-swatch-chip"
                style={{ background: swatch.hex }}
                aria-hidden
              />
              <span className="tb-swatch-name">
                {swatch.name}
                <em>{swatch.hex}</em>
              </span>
              <span className="tb-swatch-note">{swatch.note}</span>
            </div>
          ))}
        </div>
        <p className="tb-note">
          Hairline: <code>#242424</code> и <code>rgba(255,255,255,.14)</code>. Радиусы:
          2 — данные/чипы/кнопки, 12 — error-панель, 16 — шторка. Токены локальные
          для <code>/world</code>; <code>globals.css</code> не меняется.
        </p>
      </section>

      <section id="type" className="tb-section">
        <h2 className="tb-section-title">
          <span>03</span> Типографика
        </h2>
        <div className="tb-type-grid">
          <div className="tb-type-card">
            <p className="tb-type-label">UNBOUNDED // DISPLAY</p>
            <p className="tb-type-display">МОСКВА-СИТИ 5.9</p>
            <p className="tb-type-caption">
              Только крупные смысловые заголовки и числа: титр интро, h2 шторки, балл.
            </p>
          </div>
          <div className="tb-type-card">
            <p className="tb-type-label">IBM PLEX MONO // ДАННЫЕ И HUD</p>
            <p className="tb-type-mono">
              РАЗБОР ДОМА // M1 · 55.7492° N · 11px
            </p>
            <p className="tb-type-caption">
              Лейблы, HUD-строки, кнопки, адреса-коды, строка достоверности. ≥11px.
            </p>
          </div>
          <div className="tb-type-card">
            <p className="tb-type-label">MANROPE // ПОЯСНЕНИЯ</p>
            <p className="tb-type-ui">
              Справочная информация по открытым данным, не является замером или оценкой
              стоимости.
            </p>
            <p className="tb-type-caption">
              Только длинные пояснения и адрес. Инпут поиска — 16px.
            </p>
          </div>
        </div>
      </section>

      <section id="do-dont" className="tb-section">
        <h2 className="tb-section-title">
          <span>04</span> DO / DON&apos;T
        </h2>
        <div className="tb-do-grid">
          <div className="tb-list-card tb-list-card--do">
            <p className="tb-list-title">DO · ближе к эталону</p>
            <ul>
              {DO_LIST.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div className="tb-list-card tb-list-card--dont">
            <p className="tb-list-title">DON&apos;T · антипримеры</p>
            <ul>
              {DONT_LIST.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
        <div className="tb-antipattern" data-testid="target-antipattern">
          <div className="tb-anti-sample" aria-hidden>
            <span className="tb-anti-lod">
              <i />
              <i />
              <i />
              <i />
              <i />
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
          </div>
          <p>
            <strong>Антипример M2a2:</strong> регулярная LED-сетка и LOD-переключения
            окон/паттернов — при масштабе окна «скачут» и вспыхивают. Эталон — один
            стабильный язык фасада: нерегулярные тёплые кластеры, тёмные этажи, без
            переключений.
          </p>
        </div>
      </section>

      <section id="checklist" className="tb-section">
        <h2 className="tb-section-title">
          <span>05</span> Чеклист приёмки правки
        </h2>
        <ol className="tb-checklist" data-testid="target-checklist">
          {CHECKLIST.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
        <p className="tb-note">
          Процесс: эталон утверждает владелец; правка — маленькая, с 2 скриншотами
          390×844 «до/после» в <code>web/.shot/</code> (не коммитить) и вердиктом
          «ближе к эталону / нет»; если не приближает — откат; в прод/merge/deploy —
          только по явному решению.
        </p>
      </section>

      <section id="links" className="tb-section">
        <h2 className="tb-section-title">
          <span>06</span> Файлы и ссылки
        </h2>
        <ul className="tb-links">
          <li>
            <code>docs/plans/immersive-world-target.md</code> — спека эталона
          </li>
          <li>
            <code>web/app/world/target/page.tsx</code>,{" "}
            <code>target-board.tsx</code>, <code>target.css</code> — эта страница
          </li>
          <li>
            <code>web/e2e/target.spec.ts</code> — e2e проверка таргет-борда
          </li>
          <li>
            <code>web/app/world/*</code> — текущая сцена M2a1 (в этом пакете не
            меняется)
          </li>
          <li>
            <code>docs/plans/immersive-world-brief.md</code> — арт-бриф;{" "}
            <code>docs/design-bridge.md</code> — мост канона;{" "}
            <code>/design/README.md</code> — макеты (только чтение)
          </li>
          <li>
            baseline ветки: тег <code>world-baseline-m2a1</code> на{" "}
            <code>726e27e19</code>
          </li>
        </ul>
        <p className="tb-foot">
          WORLD-TARGET-BOARD // exp/immersive-world // внутренняя страница, noindex
        </p>
      </section>
    </main>
  );
}
