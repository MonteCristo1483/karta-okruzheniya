import type { Metadata } from "next";
import HeroFrame from "./hero-frame";
import "./hero.css";

export const metadata: Metadata = {
  title: "Мгла — hero-кадр /world",
  description:
    "Внутренний прототип hero-кадра immersive-мира /world: реальные здания Пресни и Москва-Сити с противоположного берега, состояния погоды.",
  robots: { index: false, follow: false },
};

// /world/hero — H1: статичный SVG-кадр 390×844 из данных Пресни в композиции
// мудборда /world/mood. Внутренняя страница: не линкуется из /world.
export default function Page() {
  return (
    <main className="hero-page">
      <HeroFrame />
    </main>
  );
}
