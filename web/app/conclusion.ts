// Единое «заключение» по дому для шаринга (/r/) и PNG-постеров.
// Чистый модуль без React/DOM: собирает всё из report-model, locationBalance,
// siteChecks и compareDossiers, чтобы экран и картинка показывали одни и те же
// числа и формулировки (балл, достоверность, минусы, проверки, «не знаем»).
import type { BuildingDossier, Comparison } from "./check/data-loader";
import { compareDossiers, locationBalance, siteChecks } from "./check/data-loader";
import {
  formatHumanReason,
  humanReasonPhrase,
  humanReasonSign,
} from "./check/terminal-helpers";
import {
  PENALTY_LABELS,
  buildReportModel,
  distancePhrase,
  formatLowDataLine,
  formatReliabilityLine,
  formatSigned,
} from "./report-model";
import type { VerdictTone } from "./report-model";
import { formatBuildingYearLabelWithSource } from "./year";

export type ConclusionMinus = {
  key: string;
  sign: string;
  text: string;
};

export type ConclusionBalanceRow = {
  key: string;
  label: string;
  tone: "good" | "warn" | "bad";
  fact: string;
  norm: string;
};

export type ConclusionCheck = {
  key: string;
  text: string;
};

export type ConclusionWhyRow = {
  key: string;
  sign: string;
  text: string;
  gap: boolean;
};

export type Conclusion = {
  id: number;
  address: string;
  districtName: string;
  districtHomes: number;
  yearLine: string;
  /** Числовой балл только если его разрешено показывать (порог B2). */
  score: number | null;
  showScore: boolean;
  reliabilityLine: string;
  knownCount: number;
  totalCount: number;
  verdictTitle: string;
  verdictText: string;
  tone: VerdictTone;
  percentile: number | null;
  mainMinuses: ConclusionMinus[];
  minusesEmptyText: string;
  hasFactorData: boolean;
  balance: ConclusionBalanceRow[];
  checks: ConclusionCheck[];
  whyScore: ConclusionWhyRow[];
  unknown: { key: string; text: string }[];
  /** Человеческие формулировки факторов — для сравнения без дельт. */
  factorPhrases: Record<string, string>;
};

function unknownLines(
  missingFactors: { key: string; label: string; reason: string }[],
  missing: string[],
): { key: string; text: string }[] {
  const rows: { key: string; text: string }[] = [];
  for (const item of missingFactors) {
    rows.push({
      key: item.key,
      text: `${item.label} — ${item.reason} · фактор не участвует`,
    });
  }
  for (const item of missing) {
    if (rows.some((row) => row.text.includes(item))) continue;
    rows.push({ key: `missing-${rows.length}`, text: item });
  }
  return rows;
}

/** Заключение по одному дому: те же числа, что в паспорте, отчёте и PNG. */
export function buildConclusion(dossier: BuildingDossier): Conclusion {
  const building = dossier.building;
  const model = buildReportModel(building);
  const reliability = model.reliability;
  const showScore = reliability.showScore && reliability.score !== null;
  const score = showScore ? reliability.score : null;
  const breakdown = building.breakdown;

  const minuses: ConclusionMinus[] = model.compact
    ? model.mainMinuses.map((reason) => ({
        key: reason.key,
        sign: humanReasonSign(reason),
        text: humanReasonPhrase(reason, breakdown),
      }))
    : model.redFlags.map(([kind, entry]) => ({
        key: kind,
        sign: "−",
        text: `${PENALTY_LABELS[kind] ?? kind} — ${distancePhrase(entry.distance_m)}`,
      }));

  const minusesEmptyText = model.hasFactorData
    ? "Существенных минусов по этим данным не нашли — проверьте пункты ниже лично."
    : "Недостаточно данных, чтобы назвать главные минусы.";

  const whyScore: ConclusionWhyRow[] = (model.compactInfo?.reasons ?? []).map(
    (reason) => ({
      key: reason.key,
      sign: humanReasonSign(reason),
      text: formatHumanReason(reason, breakdown),
      gap: reason.gap,
    }),
  );

  const factorPhrases: Record<string, string> = {};
  if (model.compactInfo) {
    for (const reason of model.compactInfo.reasons) {
      factorPhrases[reason.key] = humanReasonPhrase(reason, breakdown);
    }
  } else {
    for (const factor of model.factors) {
      factorPhrases[factor.key] =
        factor.amount !== null
          ? `${factor.label}: ${formatSigned(factor.amount)}`
          : factor.label;
    }
  }

  return {
    id: building.id,
    address: building.address ?? `Дом ${building.id}`,
    districtName: dossier.districtName,
    districtHomes: dossier.districtHomes,
    yearLine: formatBuildingYearLabelWithSource(
      building.year,
      building.yearSource,
    ),
    score,
    showScore,
    reliabilityLine:
      showScore && score !== null
        ? formatReliabilityLine(score, reliability.knownCount)
        : formatLowDataLine(reliability.knownCount),
    knownCount: reliability.knownCount,
    totalCount: reliability.totalCount,
    verdictTitle: model.verdict.title,
    verdictText: model.verdict.text,
    tone: model.verdict.tone,
    percentile: dossier.overallPercentile ?? null,
    mainMinuses: minuses,
    minusesEmptyText,
    hasFactorData: model.hasFactorData,
    balance: locationBalance(dossier),
    checks: siteChecks(dossier),
    whyScore,
    unknown: unknownLines(reliability.missingFactors, model.missing),
    factorPhrases,
  };
}

export type CompareConclusionFactor = {
  key: string;
  label: string;
  aKnown: boolean;
  bKnown: boolean;
  favor: "A" | "B" | "tie";
  aText: string;
  bText: string;
};

export type CompareConclusion = {
  headline: string;
  a: Conclusion;
  b: Conclusion;
  coverageNote: string | null;
  differentCoverage: boolean;
  aKnownCount: number;
  bKnownCount: number;
  commonCount: number;
  totalCount: number;
  aStronger: string[];
  bStronger: string[];
  same: string[];
  unknown: string[];
  factors: CompareConclusionFactor[];
};

/** «Чем дома отличаются»: два заключения + различия без победителя и дельт. */
export function buildCompareConclusion(
  aDossier: BuildingDossier,
  bDossier: BuildingDossier,
  comparison: Comparison = compareDossiers(aDossier, bDossier),
): CompareConclusion {
  const a = buildConclusion(aDossier);
  const b = buildConclusion(bDossier);
  const factors: CompareConclusionFactor[] = comparison.factors.map((factor) => ({
    key: factor.key,
    label: factor.label,
    aKnown: factor.aKnown,
    bKnown: factor.bKnown,
    favor: factor.favor,
    aText: factor.aKnown
      ? (a.factorPhrases[factor.key] ?? "нет данных")
      : "нет данных — не сравниваем",
    bText: factor.bKnown
      ? (b.factorPhrases[factor.key] ?? "нет данных")
      : "нет данных — не сравниваем",
  }));
  return {
    headline: comparison.headline,
    a,
    b,
    coverageNote: comparison.coverageNote,
    differentCoverage: comparison.differentCoverage,
    aKnownCount: comparison.aKnownCount,
    bKnownCount: comparison.bKnownCount,
    commonCount: comparison.commonCount,
    totalCount: comparison.totalCount,
    aStronger: comparison.aStronger,
    bStronger: comparison.bStronger,
    same: comparison.same,
    unknown: comparison.unknown,
    factors,
  };
}
