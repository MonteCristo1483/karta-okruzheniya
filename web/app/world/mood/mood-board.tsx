import type { ReactNode } from "react";

// /world/mood — статичный мудборд фундамента «Тягучая ночь / Мгла».
// Иллюстрации — инлайн SVG/CSS, без WebGL и внешних ассетов.

type FrameId = "night" | "day" | "sunny" | "sheet-dark" | "sheet-light" | "type";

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

const SUNNY_WINDOWS: Array<[number, number, number]> = [
  [168, 404, 0.45],
  [184, 428, 0.35],
  [198, 452, 0.5],
  [206, 416, 0.35],
  [224, 450, 0.45],
  [236, 430, 0.35],
  [246, 462, 0.45],
  [186, 476, 0.35],
  [212, 488, 0.4],
  [258, 468, 0.4],
  [264, 506, 0.35],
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

function SunnyScene() {
  return (
    <svg
      className="mb-scene"
      viewBox="0 0 390 844"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
    >
      <defs>
        <linearGradient id="ms-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#97b9cd" />
          <stop offset="0.34" stopColor="#b6cfd9" />
          <stop offset="0.54" stopColor="#c9dbe0" />
          <stop offset="0.68" stopColor="#e7e3d6" />
          <stop offset="1" stopColor="#e3dac8" />
        </linearGradient>
        <linearGradient id="ms-haze" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f4ecda" stopOpacity="0" />
          <stop offset="0.5" stopColor="#f4ecda" stopOpacity="0.62" />
          <stop offset="1" stopColor="#f4ecda" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="ms-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c4d5da" />
          <stop offset="0.48" stopColor="#8a9ba2" />
          <stop offset="1" stopColor="#5f7078" />
        </linearGradient>
        <linearGradient id="ms-river" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8fb0ba" />
          <stop offset="0.5" stopColor="#6b909d" />
          <stop offset="1" stopColor="#7fa3b0" />
        </linearGradient>
        <linearGradient id="ms-road" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7d8280" />
          <stop offset="1" stopColor="#5c6264" />
        </linearGradient>
        <linearGradient id="ms-sunpath" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe3ad" stopOpacity="0.85" />
          <stop offset="0.55" stopColor="#f5cf90" stopOpacity="0.35" />
          <stop offset="1" stopColor="#f5cf90" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="ms-sunglow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#fff4d8" stopOpacity="0.95" />
          <stop offset="0.35" stopColor="#f8d99c" stopOpacity="0.45" />
          <stop offset="1" stopColor="#f8d99c" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="ms-vig" cx="0.5" cy="0.44" r="0.8">
          <stop offset="0.55" stopColor="#3a403f" stopOpacity="0" />
          <stop offset="1" stopColor="#3a403f" stopOpacity="0.26" />
        </radialGradient>
      </defs>

      <rect width="390" height="844" fill="url(#ms-sky)" />

      {/* Солнце и мягкий тёплый ореол */}
      <circle cx="302" cy="148" r="128" fill="url(#ms-sunglow)" />
      <circle cx="302" cy="148" r="19" fill="#fff7e2" opacity="0.95" />

      {/* Лёгкие облака и дымка у горизонта */}
      <g fill="#f7f4ea">
        <ellipse cx="82" cy="116" rx="58" ry="11" opacity="0.55" />
        <ellipse cx="138" cy="102" rx="34" ry="8" opacity="0.42" />
        <ellipse cx="58" cy="244" rx="48" ry="8" opacity="0.32" />
        <ellipse cx="250" cy="218" rx="70" ry="9" opacity="0.34" />
        <ellipse cx="318" cy="244" rx="44" ry="7" opacity="0.28" />
      </g>
      <rect x="0" y="296" width="390" height="176" fill="url(#ms-haze)" opacity="0.55" />

      {/* Дальний план в светлой дымке */}
      <g fill="#aebfc3" opacity="0.65">
        <rect x="0" y="470" width="48" height="110" />
        <rect x="46" y="448" width="34" height="132" />
        <rect x="292" y="460" width="40" height="120" />
        <rect x="330" y="482" width="60" height="98" />
      </g>

      {/* Башни Москва-Сити: стекло с отражениями неба */}
      <g fill="url(#ms-glass)">
        <rect x="122" y="398" width="26" height="182" />
        <rect x="160" y="336" width="3" height="44" fill="#74868e" />
        <path d="M154 580 L154 396 L162 380 L176 376 L178 330 L184 314 L190 330 L192 376 L204 380 L212 396 L212 580 Z" />
        <path d="M214 580 L214 414 L220 406 L224 364 L230 350 L236 364 L240 406 L246 414 L246 580 Z" />
        <rect x="248" y="426" width="28" height="154" />
        <rect x="256" y="402" width="14" height="24" />
      </g>
      {/* Солнечные грани и стеклянные блики */}
      <g fill="#e9f0ea" opacity="0.5">
        <rect x="144" y="398" width="3" height="182" />
        <rect x="207" y="396" width="4" height="184" />
        <rect x="241" y="414" width="4" height="166" />
        <rect x="271" y="426" width="4" height="154" />
      </g>
      <g fill="#f8e2b6" opacity="0.72">
        <rect x="209" y="396" width="1.3" height="184" />
        <rect x="243" y="414" width="1.3" height="166" />
        <rect x="273" y="426" width="1.3" height="154" />
      </g>
      <g fill="#e4efef" opacity="0.2">
        <path d="M176 376 L192 376 L212 502 L196 502 Z" />
        <path d="M230 350 L240 406 L246 522 L236 522 Z" />
      </g>

      {/* Редкие тёплые окна */}
      <g fill="#e0b06a">
        {SUNNY_WINDOWS.map(([x, y, o]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width="2.4" height="1.8" opacity={o} />
        ))}
      </g>

      <rect x="0" y="430" width="390" height="110" fill="url(#ms-haze)" opacity="0.3" />

      {/* Светлый бетон набережной в просвете между парками */}
      <rect x="150" y="580" width="100" height="54" fill="#b3c2c4" opacity="0.9" />
      <rect x="150" y="596" width="100" height="1.5" fill="#d8d2c2" opacity="0.7" />

      {/* Зелёные парки и хвоя по краям */}
      <path
        d="M0 700 L0 500 L10 532 L22 468 L34 534 L48 482 L62 544 L78 498 L92 552 L110 516 L126 568 L146 532 L160 594 L188 560 L194 590 L194 700 Z"
        fill="#3f6e54"
      />
      <path
        d="M390 700 L390 486 L378 520 L364 466 L350 528 L334 480 L320 540 L306 500 L292 548 L276 512 L260 558 L244 526 L228 574 L212 540 L194 598 L194 700 Z"
        fill="#3f6e54"
      />
      <path
        d="M0 724 L0 548 L14 590 L30 538 L46 614 L62 558 L78 630 L96 580 L112 648 L132 604 L150 674 L172 630 L190 700 L190 724 Z"
        fill="#4f7a52"
      />
      <path
        d="M390 724 L390 548 L376 592 L360 540 L346 616 L330 558 L314 630 L296 578 L280 650 L262 604 L242 674 L222 628 L202 700 L202 724 Z"
        fill="#4f7a52"
      />
      <path
        d="M0 748 L0 628 L12 668 L26 616 L40 678 L54 640 L66 706 L80 672 L92 736 L100 748 Z"
        fill="#3a6448"
        opacity="0.92"
      />
      <path
        d="M390 748 L390 628 L378 668 L364 616 L350 678 L336 640 L324 706 L310 672 L298 736 L290 748 Z"
        fill="#3a6448"
        opacity="0.92"
      />
      {/* Солнечные блики на листве */}
      <g fill="#7ba368" opacity="0.35">
        <path d="M22 468 L34 534 L48 482 L62 544 L54 512 L42 476 L32 506 Z" />
        <path d="M364 466 L350 528 L334 480 L320 540 L330 506 L342 474 L356 512 Z" />
        <path d="M14 590 L30 538 L46 614 L38 572 L28 548 Z" />
        <path d="M376 592 L360 540 L346 616 L354 572 L366 550 Z" />
      </g>

      {/* Набережная и река */}
      <rect x="0" y="632" width="390" height="1.4" fill="#6b7679" opacity="0.7" />
      <rect x="0" y="634" width="390" height="4" fill="#ded7c6" />
      <rect x="0" y="638" width="390" height="82" fill="url(#ms-river)" />

      {/* Отражения башен в воде */}
      <g fill="#b9cdd1" opacity="0.34">
        <path d="M154 640 L212 640 L206 704 L160 704 Z" />
        <path d="M214 640 L246 640 L242 700 L218 700 Z" />
        <rect x="126" y="640" width="18" height="52" opacity="0.7" />
      </g>
      <g fill="#e0b06a" opacity="0.22">
        <rect x="180" y="644" width="4" height="42" />
        <rect x="228" y="644" width="4" height="36" />
        <rect x="134" y="646" width="3" height="30" />
      </g>

      {/* Солнечная дорожка и блики на реке */}
      <path d="M286 640 L312 640 L356 718 L236 718 Z" fill="url(#ms-sunpath)" opacity="0.82" />
      <g fill="#fff1cf">
        <ellipse cx="299" cy="649" rx="14" ry="1.6" opacity="0.85" />
        <ellipse cx="300" cy="661" rx="18" ry="1.8" opacity="0.75" />
        <ellipse cx="301" cy="675" rx="22" ry="2" opacity="0.65" />
        <ellipse cx="302" cy="692" rx="28" ry="2.2" opacity="0.55" />
        <ellipse cx="303" cy="708" rx="34" ry="2.4" opacity="0.45" />
      </g>

      {/* Асфальт/набережная с длинными тенями и бликами */}
      <rect x="0" y="718" width="390" height="2" fill="#d5d0c1" opacity="0.65" />
      <rect x="0" y="720" width="390" height="124" fill="url(#ms-road)" />
      <path d="M188 720 L238 720 L122 844 L44 844 Z" fill="#2f373a" opacity="0.16" />
      <path d="M92 720 L126 720 L58 844 L0 844 L0 814 Z" fill="#2f373a" opacity="0.12" />
      <path d="M246 720 L330 720 L390 786 L390 844 L328 844 Z" fill="#f6e2bd" opacity="0.16" />
      <ellipse cx="94" cy="778" rx="54" ry="6" fill="#cfe0e2" opacity="0.28" />
      <ellipse cx="92" cy="777" rx="30" ry="3" fill="#f6d8a0" opacity="0.35" />
      <ellipse cx="300" cy="812" rx="58" ry="6" fill="#cfe0e2" opacity="0.24" />
      <ellipse cx="302" cy="811" rx="32" ry="3" fill="#f6d8a0" opacity="0.3" />
      <rect x="0" y="768" width="390" height="1" fill="#4c5457" opacity="0.35" />

      <rect width="390" height="844" fill="url(#ms-vig)" />
    </svg>
  );
}

function Hud({
  phase,
  time,
  signal,
  label = "МГЛА",
}: {
  phase: string;
  time: string;
  signal: string;
  label?: string;
}) {
  return (
    <div className="mb-hud" aria-hidden>
      <span className="mb-tick mb-tick--tl" />
      <span className="mb-tick mb-tick--tr" />
      <span className="mb-tick mb-tick--bl" />
      <span className="mb-tick mb-tick--br" />
      <div className="mb-hud-row mb-hud-row--top">
        <span>{label} // {phase}</span>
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
  tone?: "night" | "day" | "sunny" | "type" | "sheet-dark" | "sheet-light";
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

const SUNNY_SWATCHES: Array<[string, string]> = [
  ["air sky", "#a9c4d2"],
  ["light sky", "#c9dbe2"],
  ["horizon haze", "#e8e3d2"],
  ["sun warm", "#f2c37a"],
  ["glass", "#8a9ba2"],
  ["glass light", "#bfd0d5"],
  ["park green", "#4f7a52"],
  ["pine green", "#2f5440"],
  ["river", "#7fa3b0"],
  ["warm window", "#e0b06a"],
  ["ink", "#1b1a17"],
  ["signal terracotta", "#b5601f"],
];

type WeatherState = {
  id: string;
  name: string;
  note: string;
  colors: string[];
  hex: string;
  fallback?: boolean;
};

const WEATHER_STATES: WeatherState[] = [
  {
    id: "sunny",
    name: "Ясный день",
    note: "Дефолт: воздушное небо, тёплый свет, зелень, блики; сигнал — янтарь/терракота.",
    colors: ["#a9c4d2", "#e8e3d2", "#4f7a52", "#b5601f"],
    hex: "#a9c4d2 · #4f7a52 · #b5601f",
    fallback: true,
  },
  {
    id: "golden",
    name: "Золотой час",
    note: "Опционально: низкое солнце, длинные тени, тёплый контражур.",
    colors: ["#c98f5c", "#f0c48a", "#6a5a55", "#b06a1e"],
    hex: "#c98f5c · #f0c48a · #b06a1e",
  },
  {
    id: "overcast",
    name: "Пасмурный день",
    note: "Погодное настроение: overcast, мгла, хвоя, мокрый бетон.",
    colors: ["#c9cdc4", "#aeb6ad", "#2f4038", "#b06a1e"],
    hex: "#c9cdc4 · #2f4038 · #b06a1e",
  },
  {
    id: "clear-night",
    name: "Ночь ясная",
    note: "Чистое тёмное небо, холодный свет, циан — сигнал.",
    colors: ["#0b1a26", "#23425a", "#9fb6c2", "#58d6d8"],
    hex: "#0b1a26 · #23425a · #58d6d8",
  },
  {
    id: "night-fog",
    name: "Ночь-мгла",
    note: "Погодное настроение: туман, мокрый асфальт, максимум контраста.",
    colors: ["#070d12", "#0f2a33", "#93a7ad", "#58d6d8"],
    hex: "#070d12 · #0f2a33 · #58d6d8",
  },
  {
    id: "rain",
    name: "Дождь",
    note: "Опционально: серо-стальной город, отражения, приглушённый свет.",
    colors: ["#66727a", "#8e9aa0", "#2f4038", "#c9995a"],
    hex: "#66727a · #2f4038 · #c9995a",
  },
];

const MATERIALS: Array<[string, string, string]> = [
  ["matte-graphite", "Матовый графит", "ночь · досье-пластина, без блика"],
  ["metal", "Металл", "ночь · гравировка, шлифовка, язычок"],
  ["paper", "Бумага/картон", "день · тёплая папка, чернила, штамп"],
  ["wet-asphalt", "Мокрый асфальт", "мир · отражения, лужи, редкий неон"],
];

const DOS: string[] = [
  "90–95% кадра — мир; UI только по краям и в физической шторке.",
  "Один сигнал на состояние: cyan ночью, янтарь/терракота днём и на солнце.",
  "Тёплые окна — нерегулярные кластеры, редкие.",
  "Шторка — матовая пластина или бумага, с язычком и штампом.",
  "Туман, глубина, силуэты башен и хвои, медленная камера.",
  "Типографика: display-якорь + mono; текст ≥ 11px, тач ≥ 44px.",
  "Дефолт — ясный день: свет, зелень, жизнь; мрак и туман — по погоде/выбору.",
  "Солнце тёплое и воздушное: длинные тени, зелень, блики — без глянца.",
];

const DONTS: string[] = [
  "Лайм, кислотные обводки, неон в UI.",
  "Стекло, blur, полупрозрачные карточки, пилюли.",
  "Диорамная игрушечность и мультяшные окна.",
  "LED-сетка окон, равномерная заливка, LOD-скачки.",
  "Пересвет, два и более акцента, панели поверх мира.",
  "Вечный нуар: мрак и туман по умолчанию, а не как погодное состояние.",
  "Глянцевое/кислотное солнце, «рекламная открытка», пересвет.",
  "Третий шрифт в основе, текст мелче 11px.",
];

const CHECKLIST: string[] = [
  "Мир занимает 90–95% кадра; 390×844 без горизонтального скролла.",
  "Ночь-мгла: мгла, башни, мокрые отражения, редкие окна, cyan — один сигнал.",
  "Пасмурный день: overcast, хвоя, мокрый бетон, янтарь — сигнал (погода, не дефолт).",
  "Ясный день (дефолт): светлое небо, тёплый свет, зелень, блики на реке, янтарь/терракота.",
  "Система состояний: ясный день, золотой час, пасмурный, ночь ясная, ночь-мгла, дождь.",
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
          Один язык — состояния времени и погоды. Дефолт — ясный день: воздушное небо,
          тёплый свет, зелень и жизнь. Мгла и туман — погодные настроения, а не
          постоянный мир: ночью холодная мгла и мокрый асфальт, пасмурный день —
          северный overcast. Мир занимает 90–95% кадра, UI подчинён. Лайм убран,
          стекло запрещено: шторка — физическая досье-пластина или бумажная папка.
        </p>
        <p className="mb-meta">
          Ветка exp/immersive-world · baseline world-baseline-m2a1 · 390×844 mobile-first ·
          noindex
        </p>
        <nav className="mb-nav" aria-label="Разделы мудборда">
          <a href="#frame-night">Ночь</a>
          <a href="#frame-day">Пасмурно</a>
          <a href="#frame-sunny">Солнце</a>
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
            title="Кадр «Пасмурный день»"
            caption="Пасмурное небо, туман, хвоя по краям, мокрый бетон, редкие тёплые окна и фонарь; янтарный сигнал точечно; тихо и тревожно. Погодное настроение, не дефолт."
            tone="day"
          >
            <DayScene />
            <Hud phase="ДЕНЬ" time="07:40" signal="ЯНТАРЬ" />
          </Frame>
        </div>
      </section>

      <section className="mb-section" aria-labelledby="mb-s-sunny">
        <div className="mb-section-head">
          <span className="mb-section-num">03</span>
          <h2 id="mb-s-sunny" className="mb-section-title">
            Ясный день — солнце и жизнь
          </h2>
        </div>
        <p className="mb-section-lead">
          Позитивный дефолт продукта: воздушное чуть прохладное небо с лёгкими облаками
          и дымкой у горизонта, тёплый солнечный свет и длинные тени, стекло башен с
          отражениями неба, зелёные парки и хвоя, солнечная дорожка на реке, блики на
          асфальте, редкие тёплые окна. Без кислотного голубого, «рекламного глянца» и
          мультяшности; сигнал — тёплый янтарь/терракота на тёмных чернилах.
        </p>
        <div id="frame-sunny">
          <Frame
            id="sunny"
            index="C"
            title="Кадр «Ясный день / Солнце»"
            caption="Светлое небо, солнце и тёплый ореол, стекло с отражениями неба, зелёные парки и хвоя, солнечная дорожка на реке, длинные мягкие тени, редкие тёплые окна; HUD — тёмные чернила и терракотовый сигнал."
            tone="sunny"
          >
            <SunnyScene />
            <Hud label="ЯСНО" phase="ДЕНЬ" time="10:20" signal="ЯНТАРЬ" />
          </Frame>
        </div>

        <div className="mb-states-block" data-testid="mood-states">
          <h3 className="mb-sub-title">Состояния времени и погоды</h3>
          <p className="mb-section-lead mb-states-lead">
            Синхронизация с реальной погодой/временем Москвы — позже и опционально
            (ручной переключатель + фолбэк); в статичном мудборде сетевых вызовов нет.
            Дефолт всегда позитивный — ясный день; мрак и туман — только по погоде/выбору.
          </p>
          <ul className="mb-states">
            {WEATHER_STATES.map((state) => (
              <li
                key={state.id}
                className={`mb-state${state.fallback ? " mb-state--default" : ""}`}
                data-testid="mood-state"
                data-state={state.id}
              >
                <span className="mb-state-bar" aria-hidden>
                  {state.colors.map((color) => (
                    <span key={color} style={{ background: color }} />
                  ))}
                </span>
                <span className="mb-state-head">
                  <strong className="mb-state-name">{state.name}</strong>
                  {state.fallback ? (
                    <span className="mb-state-badge">ДЕФОЛТ</span>
                  ) : null}
                </span>
                <code className="mb-state-hex">{state.hex}</code>
                <span className="mb-state-note">{state.note}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mb-section" aria-labelledby="mb-s-sheet">
        <div className="mb-section-head">
          <span className="mb-section-num">04</span>
          <h2 id="mb-s-sheet" className="mb-section-title">
            Шторка — физический предмет
          </h2>
        </div>
        <p className="mb-section-lead">
          Два варианта одной анатомии: тёмная досье-пластина для ночи/мглы и светлая
          бумага/картон для дня. Без стекла, blur, полупрозрачных карточек и пилюль:
          язычок, кант, штамп, hairline-секции, тяжёлый выезд. Вопрос выбора открыт:
          переключать тёмную/светлую по состоянию или всегда светлая бумага-«документ».
        </p>

        <div id="frame-sheet-dark">
          <Frame
            id="sheet-dark"
            index="D"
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
            index="E"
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
          <span className="mb-section-num">05</span>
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
            index="F"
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
          <span className="mb-section-num">06</span>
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
          <h3 className="mb-sub-title">Day (пасмурный)</h3>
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

        <div className="mb-palette-group" data-testid="mood-palette-sunny">
          <h3 className="mb-sub-title">Sunny day (дефолт)</h3>
          <ul className="mb-swatches">
            {SUNNY_SWATCHES.map(([name, hex]) => (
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
