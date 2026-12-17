import type { Metadata } from "next";
import MoodBoard from "./mood-board";
import "./mood.css";

export const metadata: Metadata = {
  title: "Мгла — мудборд /world",
  description:
    "Внутренний мудборд дизайн-фундамента immersive-мира /world: состояния времени и погоды (ясный день — дефолт, пасмурный день, ночь-мгла), кадры, шторки, типографика, палитра и материалы.",
  robots: { index: false, follow: false },
};

// /world/mood — статичный мудборд ветки exp/immersive-world.
// Внутренняя страница: не линкуется из /world и в прод не идёт.
export default function Page() {
  return <MoodBoard />;
}
