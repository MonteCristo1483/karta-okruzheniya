import type { ReactNode } from "react";

// /world/mood — статичный мудборд фундамента «Тягучая ночь / Мгла».
// Иллюстрации — инлайн SVG/CSS, без WebGL и внешних ассетов.

type FrameId = "night" | "day" | "sheet-dark" | "sheet-light" | "type";

const NIGHT_WINDOWS: Array<[number, number, number]> = [
  [135, 360, 0.75],
  [142, 380, 0.5],
  [152, 348, 0.85],
  [183, 342, 0.7],
  [190, 370, 0.55],
  [197, 398, 0.8],
  [187, 420, 0.5],
  [205, 356, 0.65],
  [214, 386, 0.85],
  [200, 440, 0.45],
  [240, 374, 0.55],
  [248, 402, 0.8],
  [259, 366, 0.6],
  [266, 392, 0.5],
  [252, 430, 0.7],
  [273, 414, 0.45],
  [294, 398, 0.65],
  [305, 424, 0.5],
  [299, 442, 0.75],
  [101, 522, 0.6],
  [112, 536, 0.45],
  [306, 512, 0.55],
  [342, 528, 0.5],
  [24, 510, 0.55],
];

const DAY_WINDOWS: Array<[number, number, number]> = [
  [168, 424, 0.55],
  [184, 446, 0.45],
  [198, 470, 0.6],
  [206, 436, 0.4],
  [224, 468, 0.5],
  [236, 448, 0.4],
  [246, 480, 0.55],
  [186, 492, 0.4],
  [212, 504, 0.45],
];

function NightScene() {
  return (
    <svg
      className="mb-scene"
      viewBox="0 0 390 844"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
    >
      <defs>
        <linearGradient id="mn-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#05090d" />
          <stop offset="0.34" stopColor="#0a1319" />
          <stop offset="0.58" stopColor="#13252d" />
          <stop offset="0.74" stopColor="#1f3941" />
          <stop offset="1" stopColor="#182d34" />
        </linearGradient>
        <linearGradient id="mn-fog" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9fb4ba" stopOpacity="0" />
          <stop offset="0.5" stopColor="#9fb4ba" stopOpacity="0.16" />
          <stop offset="1" stopColor="#9fb4ba" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mn-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0d1d25" />
          <stop offset="1" stopColor="#081218" />
        </linearGradient>
        <linearGradient id="mn-road" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a0f12" />
          <stop offset="1" stopColor="#06090b" />
        </linearGradient>
        <linearGradient id="mn-refl-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#132a33" stopOpacity="0.55" />
          <stop offset="1" stopColor="#132a33" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mn-refl-warm" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d9a35c" stopOpacity="0.5" />
          <stop offset="1" stopColor="#d9a35c" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mn-refl-cyan" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#58d6d8" stopOpacity="0.55" />
          <stop offset="1" stopColor="#58d6d8" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mn-refl-mag" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b05a8a" stopOpacity="0.45" />
          <stop offset="1" stopColor="#b05a8a" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="mn-vig" cx="0.5" cy="0.42" r="0.78">
          <stop offset="0.45" stopColor="#030608" stopOpacity="0" />
          <stop offset="1" stopColor="#030608" stopOpacity="0.62" />
        </radialGradient>
      </defs>

      <rect width="390" height="844" fill="url(#mn-sky)" />

      {/* Верхняя мгла и подсветка горизонта за башнями */}
      <rect x="0" y="150" width="390" height="120" fill="url(#mn-fog)" opacity="0.5" />
      <rect x="0" y="356" width="390" height="230" fill="url(#mn-fog)" opacity="0.9" />

      {/* Дальний план в тумане */}
      <g fill="#0a161d" opacity="0.75">
        <rect x="0" y="492" width="46" height="84" />
        <rect x="44" y="474" width="34" height="102" />
        <rect x="86" y="504" width="52" height="72" />
        <rect x="146" y="462" width="28" height="114" />
        <rect x="284" y="470" width="36" height="106" />
        <rect x="326" y="494" width="64" height="82" />
      </g>

      {/* Силуэты башен Москва-Сити */}
      <g fill="#050b10">
        <rect x="203" y="168" width="4" height="62" />
        <rect x="128" y="330" width="34" height="247" />
        <rect x="136" y="300" width="18" height="32" />
        <path d="M176 577 L176 318 L184 296 L194 292 L196 236 L202 214 L208 236 L210 292 L220 296 L228 318 L228 577 Z" />
        <path d="M232 577 L232 362 L238 352 L242 302 L249 286 L253 250 L258 238 L263 250 L267 286 L274 302 L280 352 L286 362 L286 577 Z" />
        <rect x="290" y="372" width="30" height="205" />
        <rect x="298" y="344" width="14" height="30" />
      </g>

      {/* Редкие тёплые окна — нерегулярные кластеры */}
      <g fill="#d9a35c">
        {NIGHT_WINDOWS.map(([x, y, o]) => (
          <rect
            key={`${x}-${y}`}
            x={x}
            y={y}
            width="2.2"
            height="1.6"
            opacity={o * 0.78}
          />
        ))}
      </g>

      {/* Слои мглы поверх башен */}
      <rect x="0" y="286" width="390" height="100" fill="url(#mn-fog)" opacity="0.6" />
      <rect x="0" y="420" width="390" height="120" fill="url(#mn-fog)" opacity="0.5" />
      <rect x="0" y="520" width="390" height="64" fill="url(#mn-fog)" opacity="0.4" />

      {/* Набережная и река */}
      <rect x="0" y="574" width="390" height="2" fill="#1c2d34" />
      <rect x="0" y="576" width="390" height="22" fill="#0a1217" />
      <rect x="0" y="598" width="390" height="112" fill="url(#mn-water)" />

      {/* Отражения башен */}
      <path d="M128 600 L162 600 L156 690 L134 690 Z" fill="url(#mn-refl-water)" />
      <path d="M176 600 L228 600 L218 712 L186 712 Z" fill="url(#mn-refl-water)" />
      <path d="M232 600 L286 600 L276 700 L242 700 Z" fill="url(#mn-refl-water)" />
      <g fill="url(#mn-refl-warm)">
        <rect x="136" y="600" width="8" height="62" opacity="0.6" />
        <rect x="188" y="600" width="10" height="74" opacity="0.65" />
        <rect x="247" y="600" width="8" height="58" opacity="0.5" />
        <rect x="296" y="600" width="7" height="52" opacity="0.45" />
      </g>

      {/* Редкие неоновые вывески вдали и их отблески */}
      <rect x="44" y="530" width="22" height="14" fill="#58d6d8" opacity="0.08" />
      <rect x="48" y="538" width="14" height="4" fill="#58d6d8" opacity="0.85" />
      <rect x="46" y="600" width="18" height="72" fill="url(#mn-refl-cyan)" />
      <rect x="322" y="520" width="9" height="3" fill="#b05a8a" opacity="0.6" />
      <rect x="321" y="600" width="11" height="48" fill="url(#mn-refl-mag)" />

      {/* Мост */}
      <rect x="0" y="626" width="390" height="1.5" fill="#172b33" />
      <g fill="#e0a24e" opacity="0.75">
        <circle cx="104" cy="626" r="1.4" />
        <circle cx="168" cy="626" r="1.4" />
        <circle cx="242" cy="626" r="1.4" />
        <circle cx="308" cy="626" r="1.4" />
      </g>

      {/* Мокрый асфальт */}
      <rect x="0" y="698" width="390" height="2" fill="#162026" />
      <rect x="0" y="700" width="390" height="144" fill="url(#mn-road)" />
      <rect x="34" y="742" width="122" height="3" fill="#93a7ad" opacity="0.06" />
      <rect x="214" y="776" width="140" height="2" fill="#58d6d8" opacity="0.08" />
      <rect x="62" y="808" width="92" height="2" fill="#d9a35c" opacity="0.07" />
      <rect x="340" y="640" width="1.5" height="132" fill="#16242b" />
      <rect x="334" y="646" width="13" height="2" fill="#e0a24e" opacity="0.5" />

      <rect width="390" height="844" fill="url(#mn-vig)" />
    </svg>
  );
}

function DayScene() {
  return (
    <svg
      className="mb-scene"
      viewBox="0 0 390 844"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
    >
      <defs>
        <linearGradient id="md-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c3cbc1" />
          <stop offset="0.46" stopColor="#d0d4c9" />
          <stop offset="0.64" stopColor="#dbdccf" />
          <stop offset="1" stopColor="#cfd2c6" />
        </linearGradient>
        <linearGradient id="md-fog" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e4e4d8" stopOpacity="0" />
          <stop offset="0.5" stopColor="#e4e4d8" stopOpacity="0.7" />
          <stop offset="1" stopColor="#e4e4d8" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="md-ground" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7e857f" />
          <stop offset="1" stopColor="#5d645f" />
        </linearGradient>
        <linearGradient id="md-amber" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d19a4f" stopOpacity="0.38" />
          <stop offset="1" stopColor="#d19a4f" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="md-vig" cx="0.5" cy="0.44" r="0.8">
          <stop offset="0.5" stopColor="#2f332c" stopOpacity="0" />
          <stop offset="1" stopColor="#2f332c" stopOpacity="0.38" />
        </radialGradient>
      </defs>

      <rect width="390" height="844" fill="url(#md-sky)" />

      {/* Дальняя мгла и приглушённые башни */}
      <g fill="#a4afa8" opacity="0.55">
        <rect x="0" y="486" width="52" height="92" />
        <rect x="50" y="464" width="36" height="114" />
        <rect x="318" y="478" width="72" height="100" />
      </g>
      <g fill="#83918c">
        <rect x="120" y="404" width="24" height="176" />
        <rect x="142" y="384" width="14" height="196" />
        <rect x="160" y="358" width="4" height="54" />
        <path d="M156 580 L156 404 L164 388 L176 384 L178 344 L184 330 L190 344 L192 384 L204 388 L212 404 L212 580 Z" />
        <path d="M214 580 L214 418 L220 410 L224 372 L230 360 L236 372 L240 410 L246 418 L246 580 Z" />
        <rect x="248" y="430" width="26" height="150" />
        <rect x="256" y="408" width="12" height="24" />
      </g>
      <g fill="#d8a45c">
        {DAY_WINDOWS.map(([x, y, o]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width="2.4" height="1.8" opacity={o} />
        ))}
      </g>

      {/* Нижний туман */}
      <rect x="0" y="360" width="390" height="96" fill="url(#md-fog)" opacity="0.5" />
      <rect x="0" y="446" width="390" height="120" fill="url(#md-fog)" opacity="0.75" />

      {/* Тёмная хвоя: дальний и ближний планы */}
      <path
        d="M0 704 L0 474 L12 508 L26 440 L38 512 L52 470 L64 524 L80 482 L92 532 L108 494 L122 542 L138 506 L152 560 L170 522 L186 588 L200 652 L200 704 Z"
        fill="#2f4038"
      />
      <path
        d="M390 704 L390 458 L378 496 L362 444 L350 510 L334 462 L322 520 L306 480 L292 530 L278 488 L264 538 L248 504 L232 554 L216 518 L202 572 L188 612 L188 704 Z"
        fill="#2b3b34"
      />
      <path
        d="M0 704 L0 548 L14 588 L30 536 L46 600 L62 552 L78 614 L96 572 L112 628 L132 592 L150 650 L172 704 Z"
        fill="#1c2a25"
      />
      <path
        d="M390 704 L390 552 L376 590 L360 540 L346 602 L330 556 L314 616 L296 576 L278 630 L260 596 L240 654 L222 704 Z"
        fill="#1d2b26"
      />
      <rect x="0" y="520" width="390" height="120" fill="url(#md-fog)" opacity="0.4" />

      {/* Мокрый бетон и набережная */}
      <rect x="0" y="642" width="390" height="3" fill="#a3aaa2" opacity="0.55" />
      <rect x="0" y="645" width="390" height="199" fill="url(#md-ground)" />
      <rect x="36" y="690" width="130" height="4" fill="#aeb6ad" opacity="0.2" />
      <rect x="230" y="724" width="118" height="3" fill="#c3cbc1" opacity="0.22" />
      <ellipse cx="118" cy="762" rx="58" ry="5" fill="#b7c0b6" opacity="0.26" />
      <ellipse cx="292" cy="806" rx="48" ry="4" fill="#b7c0b6" opacity="0.2" />
      <rect x="0" y="752" width="390" height="1" fill="#4f5652" opacity="0.6" />
      <rect x="306" y="558" width="2" height="206" fill="#333b37" />
      <rect x="298" y="562" width="18" height="3" fill="#d19a4f" opacity="0.85" />
      <rect x="296" y="646" width="14" height="140" fill="url(#md-amber)" />

      <rect width="390" height="844" fill="url(#md-vig)" />
    </svg>
  );
}

function Hud({
  phase,
  time,
  signal,
}: {
  phase: string;
  time: string;
  signal: string;
}) {
  return (
    <div className="mb-hud" aria-hidden>
      <span className="mb-tick mb-tick--tl" />
      <span className="mb-tick mb-tick--tr" />
      <span className="mb-tick mb-tick--bl" />
      <span className="mb-tick mb-tick--br" />
      <div className="mb-hud-row mb-hud-row--top">
        <span>МГЛА // {phase}</span>
        <span>{time}</span>
      </div>
      <div className="mb-hud-row mb-hud-row--bottom">
        <span className="mb-hud-signal">СИГНАЛ // {signal}</span>
        <span>МОСКВА-СИТИ</span>
      </div>
    </div>
  );
}

function Frame({
  id,
  index,
  title,
  caption,
  children,
  tone = "night",
  testid = "mood-frame",
}: {
  id: FrameId;
  index: string;
  title: string;
  caption: string;
  children: ReactNode;
  tone?: "night" | "day" | "type" | "sheet-dark" | "sheet-light";
  testid?: string;
}) {
  return (
    <figure className="mb-figure">
      <div
        className={`mb-frame mb-frame--${tone}`}
        data-testid={testid}
        data-frame={id}
      >
        {children}
      </div>
      <figcaption className="mb-cap">
        <span className="mb-cap-index">{index}</span>
        <span className="mb-cap-body">
          <strong>{title}.</strong> {caption}
        </span>
      </figcaption>
    </figure>
  );
}

function Sheet({ variant }: { variant: "dark" | "light" }) {
  return (
    <div
      className={`mb-sheet mb-sheet--${variant}`}
      data-testid={`mood-sheet-${variant}`}
    >
      <div className="mb-sheet-tab">28121119 // ДОСЬЕ</div>
      <div className="mb-sheet-top">
        <span className="mb-sheet-kicker">ЖИЛОЙ ДОМ // ДОСЬЕ</span>
        <div className="mb-sheet-stamp">ДЕЛО // 28121119</div>
      </div>
      <div className="mb-sheet-head">
        <h3 className="mb-sheet-title">Разбор дома</h3>
        <p className="mb-sheet-address">Пресненская набережная, 12</p>
      </div>
      <div className="mb-sheet-score">
        <span className="mb-score-value">5.9</span>
        <span className="mb-score-meta">
          <span>ИНДЕКС ОКРУЖЕНИЯ</span>
          <span>ДОСТОВЕРНОСТЬ: 5 ИЗ 7</span>
        </span>
      </div>
      <div className="mb-sheet-rule" />
      <div className="mb-sheet-section">
        <div className="mb-sheet-label">ГЛАВНЫЕ МИНУСЫ</div>
        <p className="mb-sheet-text">
          Шум магистрали у окон · мало зелени во дворе · долгий выход к метро
        </p>
      </div>
      <div className="mb-sheet-section">
        <div className="mb-sheet-label">ПРОВЕРИТЬ ЛИЧНО</div>
        <ul className="mb-sheet-checks">
          <li>
            <span className="mb-check-box" aria-hidden />
            Шум у окон вечером
          </li>
          <li>
            <span className="mb-check-box" aria-hidden />
            Зелень во дворе
          </li>
          <li>
            <span className="mb-check-box" aria-hidden />
            Дорога до метро
          </li>
        </ul>
      </div>
      <div className="mb-sheet-cta-row">
        <span className="mb-sheet-cta">Полный разбор ↗</span>
        <span className="mb-sheet-cta-note">ID 28121119</span>
      </div>
      <p className="mb-sheet-disclaimer">
        Оценка окружения — не оценка квартиры. Данные:{" "}
        <span>© OpenStreetMap contributors</span>
      </p>
    </div>
  );
}

function TypeVariant({
  mark,
  name,
  className,
  caption,
  note,
  verdict,
}: {
  mark: string;
  name: string;
  className: string;
  caption: string;
  note: string;
  verdict: "base" | "candidate" | "no";
}) {
  return (
    <div className="mb-type-card" data-testid="mood-type-variant" data-variant={mark}>
      <div className="mb-type-meta">
        <span>{mark}</span>
        <span>{name}</span>
        <span className={`mb-type-verdict mb-type-verdict--${verdict}`}>
          {verdict === "base" ? "БАЗА" : verdict === "candidate" ? "КАНДИДАТ" : "НЕ БЕРЁМ"}
        </span>
      </div>
      <div className={`mb-type-sample ${className}`}>
        <span className="mb-type-line">МОСКВА-СИТИ</span>
        <span className="mb-type-line">ТЯГУЧАЯ НОЧЬ</span>
      </div>
      <div className="mb-type-caption">{caption}</div>
      <p className="mb-type-note">{note}</p>
    </div>
  );
}

const NIGHT_SWATCHES: Array<[string, string]> = [
  ["ink", "#070d12"],
  ["graphite", "#11181d"],
  ["wet asphalt", "#0b1014"],
  ["petrol", "#0f2a33"],
  ["pine", "#12231f"],
  ["fog", "#93a7ad"],
  ["warm window", "#d9a35c"],
  ["signal cyan", "#58d6d8"],
  ["alarm", "#c2402b"],
];

const DAY_SWATCHES: Array<[string, string]> = [
  ["milky overcast", "#c9cdc4"],
  ["overcast", "#aeb6ad"],
  ["wet concrete", "#7e857f"],
  ["pine", "#2f4038"],
  ["muted", "#6f7872"],
  ["paper", "#e6dcc8"],
  ["ink", "#1b1a17"],
  ["signal amber", "#b06a1e"],
  ["warm window", "#d8a45c"],
];

const MATERIALS: Array<[string, string, string]> = [
  ["matte-graphite", "Матовый графит", "ночь · досье-пластина, без блика"],
  ["metal", "Металл", "ночь · гравировка, шлифовка, язычок"],
  ["paper", "Бумага/картон", "день · тёплая папка, чернила, штамп"],
  ["wet-asphalt", "Мокрый асфальт", "мир · отражения, лужи, редкий неон"],
];

const DOS: string[] = [
  "90–95% кадра — мир; UI только по краям и в физической шторке.",
  "Один сигнал на состояние: cyan ночью, янтарь днём.",
  "Тёплые окна — нерегулярные кластеры, редкие.",
  "Шторка — матовая пластина или бумага, с язычком и штампом.",
  "Туман, глубина, силуэты башен и хвои, медленная камера.",
  "Типографика: display-якорь + mono; текст ≥ 11px, тач ≥ 44px.",
  "День — пасмурный, мокрый, молочно-серо-зелёный.",
];

const DONTS: string[] = [
  "Лайм, кислотные обводки, неон в UI.",
  "Стекло, blur, полупрозрачные карточки, пилюли.",
  "Диорамная игрушечность и мультяшные окна.",
  "LED-сетка окон, равномерная заливка, LOD-скачки.",
  "Пересвет, два и более акцента, панели поверх мира.",
  "Дневной режим «солнце + голубое небо».",
  "Третий шрифт в основе, текст мелче 11px.",
];

const CHECKLIST: string[] = [
  "Мир занимает 90–95% кадра; 390×844 без горизонтального скролла.",
  "Ночь: мгла, башни, мокрые отражения, редкие окна, cyan — один сигнал.",
  "День: overcast, хвоя, мокрый бетон, янтарь — сигнал; не солнечно.",
  "Неон только в мире/отражениях, очень сдержанно.",
  "Шторка: два варианта (графит/металл, бумага/картон), без blur/стекла.",
  "Анатомия шторки: язычок, штамп ДЕЛО // 28121119, секции, CTA, OSM.",
  "Типографика: display + mono, 3 treatment'а проверены, кириллица OK.",
  "Движение: выезд 500–800 мс, интро 1 раз + skip + повтор, reduced-motion.",
  "Доступность: тач ≥ 44px, focus, aria-label, контраст, текст ≥ 11px.",
  "Старый /world/target — архив; в прод только после решения владельца.",
];

export default function MoodBoard() {
  return (
    <main className="mb-root" data-testid="mood-board">
      <header className="mb-head">
        <p className="mb-eyebrow">МГЛА // WORLD FOUNDATION</p>
        <h1 className="mb-title">
          ТЯГУЧАЯ
          <br />
          НОЧЬ
        </h1>
        <p className="mb-lead">
          Один язык — два состояния. Тихий тягучий мир: ночью холодная мгла и мокрый
          асфальт, днём северный overcast, туман и тёмная хвоя. Мир занимает 90–95%
          кадра, UI подчинён. Лайм убран, стекло запрещено: шторка — физическая
          досье-пластина или бумажная папка.
        </p>
        <p className="mb-meta">
          Ветка exp/immersive-world · baseline world-baseline-m2a1 · 390×844 mobile-first ·
          noindex
        </p>
        <nav className="mb-nav" aria-label="Разделы мудборда">
          <a href="#frame-night">Ночь</a>
          <a href="#frame-day">День</a>
          <a href="#frame-sheet-dark">Шторка 1</a>
          <a href="#frame-sheet-light">Шторка 2</a>
          <a href="#frame-type">Типографика</a>
          <a href="#palette">Палитра</a>
        </nav>
      </header>

      <section className="mb-section" aria-labelledby="mb-s-night">
        <div className="mb-section-head">
          <span className="mb-section-num">01</span>
          <h2 id="mb-s-night" className="mb-section-title">
            Ночь — холодная мгла
          </h2>
        </div>
        <p className="mb-section-lead">
          Силуэты Москва-Сити в тумане, мокрый асфальт и река с отражениями, редкие
          тёплые окна, дальние неоновые отблески — очень сдержанно. Единственный сигнал
          ночи — холодный циан.
        </p>
        <div id="frame-night">
          <Frame
            id="night"
            index="A"
            title="Кадр «Ночь»"
            caption="Холодная мгла, башни в тумане, мокрые отражения; редкие тёплые окна, дальний циан и малиновый отблеск только в мире; HUD — угловые метки и mono-строки."
          >
            <NightScene />
            <Hud phase="НОЧЬ" time="02:14" signal="ЦИАН" />
          </Frame>
        </div>
      </section>

      <section className="mb-section" aria-labelledby="mb-s-day">
        <div className="mb-section-head">
          <span className="mb-section-num">02</span>
          <h2 id="mb-s-day" className="mb-section-title">
            День — северный overcast
          </h2>
        </div>
        <p className="mb-section-lead">
          Молочно-серо-зелёное небо, низкий туман, тёмная хвоя и парк, мокрый бетон,
          приглушённые башни. Не солнце: тихо, сыро и немного тревожно — Twin Peaks /
          Alan Wake 2. Сигнал дня — тёплый янтарь.
        </p>
        <div id="frame-day">
          <Frame
            id="day"
            index="B"
            title="Кадр «День»"
            caption="Пасмурное небо, туман, хвоя по краям, мокрый бетон, редкие тёплые окна и фонарь; янтарный сигнал точечно; тихо и тревожно."
            tone="day"
          >
            <DayScene />
            <Hud phase="ДЕНЬ" time="07:40" signal="ЯНТАРЬ" />
          </Frame>
        </div>
      </section>

      <section className="mb-section" aria-labelledby="mb-s-sheet">
        <div className="mb-section-head">
          <span className="mb-section-num">03</span>
          <h2 id="mb-s-sheet" className="mb-section-title">
            Шторка — физический предмет
          </h2>
        </div>
        <p className="mb-section-lead">
          Два варианта одной анатомии: тёмная досье-пластина для ночи и светлая
          бумага/картон для дня. Без стекла, blur, полупрозрачных карточек и пилюль:
          язычок, кант, штамп, hairline-секции, тяжёлый выезд.
        </p>

        <div id="frame-sheet-dark">
          <Frame
            id="sheet-dark"
            index="C"
            title="Шторка 1 — тёмная досье-пластина"
            caption="Матовый графит/металл, без блюра; язычок, штамп ДЕЛО // 28121119, крупный display-якорь, mono-секции; cyan-сигнал точечно; балл 5.9, минусы, проверка, CTA, OSM."
            tone="sheet-dark"
          >
            <div className="mb-sheet-world" aria-hidden>
              <NightScene />
            </div>
            <Sheet variant="dark" />
          </Frame>
        </div>

        <div id="frame-sheet-light">
          <Frame
            id="sheet-light"
            index="D"
            title="Шторка 2 — светлая бумага/картон"
            caption="Та же анатомия на тёплой бумаге: тёмные чернила, янтарный сигнал, штамп и линии; физическая папка-досье, сгиб и кант."
            tone="sheet-light"
          >
            <div className="mb-sheet-world" aria-hidden>
              <DayScene />
            </div>
            <Sheet variant="light" />
          </Frame>
        </div>
      </section>

      <section className="mb-section" aria-labelledby="mb-s-type">
        <div className="mb-section-head">
          <span className="mb-section-num">04</span>
          <h2 id="mb-s-type" className="mb-section-title">
            Типографика — три treatment'а
          </h2>
        </div>
        <p className="mb-section-lead">
          В основе два семейства: Unbounded (display-якорь) и IBM Plex Mono (данные);
          Manrope — только длинные пояснения или убрать. Новые шрифты не добавляем —
          варианты показаны на существующих.
        </p>
        <div id="frame-type">
          <Frame
            id="type"
            index="E"
            title="Варианты якоря"
            caption="A — плотный Unbounded (база); B — условный condensed для крупных титров; C — тяжёлый гротеск-кандидат (Manrope), в базу не берём."
            tone="type"
          >
            <div className="mb-type-wrap">
              <div className="mb-type-head">
                <span>КИРИЛЛИЦА // ПРОВЕРЕНО</span>
                <span>390×844</span>
              </div>
              <TypeVariant
                mark="A"
                name="Unbounded 700 · плотный якорь"
                className="mb-type-a"
                caption="55.7492 N / 37.5387 E // МГЛА"
                note="Берём как базу: узнаваемо, держит вертикаль, уже в сборке. Tracking −0.03em, lh 0.88."
                verdict="base"
              />
              <TypeVariant
                mark="B"
                name="Unbounded 800 · узкий плакат"
                className="mb-type-b"
                caption="55.7492 N / 37.5387 E // МГЛА"
                note="Кандидат для крупных титров/интро: условный condensed (scaleX 0.82) экономит ширину 390px. В интерфейсные заголовки не берём."
                verdict="candidate"
              />
              <TypeVariant
                mark="C"
                name="Manrope 800 · тяжёлый гротеск"
                className="mb-type-c"
                caption="55.7492 N / 37.5387 E // МГЛА"
                note="Не берём в основу: третий шрифт не нужен. Manrope остаётся для длинных пояснений; это запасной путь, если владелец захочет нейтральнее."
                verdict="no"
              />
            </div>
          </Frame>
        </div>
      </section>

      <section className="mb-section" id="palette" aria-labelledby="mb-s-palette">
        <div className="mb-section-head">
          <span className="mb-section-num">05</span>
          <h2 id="mb-s-palette" className="mb-section-title">
            Палитра, материалы, правила
          </h2>
        </div>
        <p className="mb-section-lead">
          Пропорции 70/20/10: фон и материал · текст и линии · один сигнал. Неон — только
          в мире и отражениях, не в UI. Alarm — только ошибки.
        </p>

        <div className="mb-palette-group" data-testid="mood-palette">
          <h3 className="mb-sub-title">Night</h3>
          <ul className="mb-swatches">
            {NIGHT_SWATCHES.map(([name, hex]) => (
              <li key={name} className="mb-swatch">
                <span className="mb-chip" style={{ background: hex }} aria-hidden />
                <span className="mb-swatch-name">{name}</span>
                <code className="mb-swatch-hex">{hex}</code>
              </li>
            ))}
          </ul>
        </div>

        <div className="mb-palette-group">
          <h3 className="mb-sub-title">Day</h3>
          <ul className="mb-swatches">
            {DAY_SWATCHES.map(([name, hex]) => (
              <li key={name} className="mb-swatch">
                <span className="mb-chip" style={{ background: hex }} aria-hidden />
                <span className="mb-swatch-name">{name}</span>
                <code className="mb-swatch-hex">{hex}</code>
              </li>
            ))}
          </ul>
        </div>

        <div className="mb-materials" data-testid="mood-materials">
          <h3 className="mb-sub-title">Материалы</h3>
          <ul className="mb-material-list">
            {MATERIALS.map(([kind, name, note]) => (
              <li key={kind} className={`mb-material mb-material--${kind}`}>
                <span className="mb-material-swatch" aria-hidden />
                <span className="mb-material-text">
                  <strong>{name}</strong>
                  <span>{note}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mb-rules">
          <div className="mb-rule-col mb-rule-col--do" data-testid="mood-do">
            <h3 className="mb-sub-title">DO</h3>
            <ul>
              {DOS.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div className="mb-rule-col mb-rule-col--dont" data-testid="mood-dont">
            <h3 className="mb-sub-title">DON'T</h3>
            <ul>
              {DONTS.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mb-checklist-wrap" data-testid="mood-checklist">
          <h3 className="mb-sub-title">Чеклист приёмки</h3>
          <ol className="mb-checklist">
            {CHECKLIST.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ol>
        </div>

        <p className="mb-footer-note">
          Новый эталон утверждает владелец. Старый /world/target — архив. Каждая правка
          /world — 2 скриншота 390×844 до/после. Baseline: world-baseline-m2a1. В прод —
          только после явного решения. ·{" "}
          <span>© OpenStreetMap contributors</span>
        </p>
      </section>
    </main>
  );
}
