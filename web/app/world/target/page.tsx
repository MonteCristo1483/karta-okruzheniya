import type { Metadata } from "next";
import TargetBoard from "./target-board";
import "./target.css";

export const metadata: Metadata = {
  title: "Эталон мира — таргет-борд /world",
  description:
    "Внутренний визуальный эталон immersive-мира /world: кадры 390×844, палитра, типографика, DO/DON'T и чеклист приёмки.",
  robots: { index: false, follow: false },
};

// /world/target — статичный таргет-борд ветки exp/immersive-world.
// Внутренняя страница: не линкуется из /world и в прод не идёт.
export default function Page() {
  return <TargetBoard />;
}
