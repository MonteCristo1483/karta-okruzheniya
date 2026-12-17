import type { Metadata } from "next";
import WorldShell from "./world-shell";

export const metadata: Metadata = {
  title: "Мир — Москва-Сити ночью",
  description:
    "Стилизованная ночная сцена Москва-Сити: интерактивный 3D-мир и каркас разбора дома.",
};

// /world — прототип immersive-мира (M0). Отдельный маршрут, не связан с / и /map/.
export default function Page() {
  return <WorldShell />;
}
