"use client";

import { useCallback, useEffect, useState } from "react";
import HeroScene, {
  HERO_STATES,
  HERO_STATE_META,
  type HeroState,
} from "./hero-scene";

// Клиентская обёртка /world/hero: query ?state=<state>, review-кнопки под
// кадром (не часть эталонного кадра 390×844) и HUD из 4 засечек + 2 строк.

function isHeroState(value: string | null): value is HeroState {
  return value !== null && (HERO_STATES as readonly string[]).includes(value);
}

function readStateFromQuery(): HeroState | null {
  if (typeof window === "undefined") return null;
  const raw = new URLSearchParams(window.location.search).get("state");
  return isHeroState(raw) ? raw : null;
}

export default function HeroFrame() {
  const [state, setState] = useState<HeroState>("sunny");

  useEffect(() => {
    const fromQuery = readStateFromQuery();
    if (fromQuery) setState(fromQuery);
  }, []);

  const selectState = useCallback((next: HeroState) => {
    setState(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "sunny") url.searchParams.delete("state");
      else url.searchParams.set("state", next);
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }, []);

  const meta = HERO_STATE_META[state];

  return (
    <div
      className="hero-root"
      data-testid="hero-root"
      data-state={state}
    >
      <div
        className="hero-frame"
        data-testid="hero-frame"
        data-state={state}
      >
        <HeroScene />
        <div className="hero-hud" data-testid="hero-hud" aria-hidden="true">
          <span className="hero-tick hero-tick--tl" />
          <span className="hero-tick hero-tick--tr" />
          <span className="hero-tick hero-tick--bl" />
          <span className="hero-tick hero-tick--br" />
          <div className="hero-hud-row hero-hud-row--top">
            <span>{meta.label}</span>
            <span>{meta.time}</span>
          </div>
          <div className="hero-hud-row hero-hud-row--bottom">
            <span className="hero-hud-signal">{meta.signal}</span>
            <span>МОСКВА-СИТИ</span>
          </div>
        </div>
      </div>

      <div className="hero-review" data-testid="hero-review">
        <p className="hero-review-note">
          H1 // HERO-КАДР // ПРЕСНЯ · 390×844 · состояние: {meta.name}
        </p>
        <div className="hero-review-buttons" role="group" aria-label="Состояние погоды hero-кадра">
          {HERO_STATES.map((id) => (
            <button
              key={id}
              type="button"
              className={
                id === state
                  ? "hero-review-btn hero-review-btn--active"
                  : "hero-review-btn"
              }
              data-testid="hero-state-btn"
              data-state={id}
              aria-pressed={id === state}
              aria-label={`Показать состояние: ${HERO_STATE_META[id].name}`}
              onClick={() => selectState(id)}
            >
              {HERO_STATE_META[id].name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
