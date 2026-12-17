import type { Metadata } from "next";
import World3dLab from "./world3d-lab";

export const metadata: Metadata = {
  title: "Мир 3D — lab: мгла",
  description:
    "Look-dev эксперимент Lab-1a: Москва-Сити в настроении мудборда «Тягучая ночь / Мгла» на движке v3d и наших PMTiles.",
  robots: { index: false, follow: false },
};

// /world3d/lab — Lab-1a: look-dev маршрут (ветка exp/immersive-world, noindex).
export default function Page() {
  return <World3dLab />;
}
