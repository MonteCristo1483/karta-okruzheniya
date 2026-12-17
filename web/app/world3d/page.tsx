import type { Metadata } from "next";
import World3dStage from "./world3d-stage";

export const metadata: Metadata = {
  title: "Мир 3D — Москва-Сити",
  description:
    "Экспериментальная 3D-сцена Москвы на Three.js: дома, дороги, зелень и вода из наших PMTiles.",
  robots: { index: false, follow: false },
};

// /world3d — P1 порта Three.js-сцены v3d на наши данные (ветка exp/immersive-world).
export default function Page() {
  return <World3dStage />;
}
