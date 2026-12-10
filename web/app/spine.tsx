// Общий корешок трёх уровней: объект · версия · дата документа.
//
// Одна строка на карточку и отчёт, чтобы уровни читались как части одного
// документа, хотя поверхности у них разные. Никаких других вариантов текста:
// порядок и разделители фиксированы, дата — из сборки (next.config.ts env).
const RAW_DATE = (process.env.NEXT_PUBLIC_REPORT_DATE_DISPLAY ?? "").trim();

function reportDate(value: string): string {
  if (!value) return "дата неизвестна";
  if (/^\d{2}\.\d{2}\.\d{4}$/.test(value)) return value;
  const parts = value.split("-");
  if (parts.length !== 3 || parts.some((part) => part === "")) {
    return "дата неизвестна";
  }
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

const DATE = reportDate(RAW_DATE);

export default function Spine({
  id,
  version,
  tone,
}: {
  id: string;
  version: "v1" | "v2";
  tone: "light" | "dark";
}) {
  return (
    <span
      data-testid="spine"
      data-tone={tone}
      className="block whitespace-nowrap font-mono text-[9px] uppercase leading-none tracking-[0.16em] sm:text-[10px]"
      style={{ color: tone === "light" ? "rgba(11,11,11,0.6)" : "#8a8a8a" }}
    >
      ОБЪЕКТ {id} · {version} · {DATE}
    </span>
  );
}
