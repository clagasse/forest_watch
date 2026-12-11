import type {
  CutblockStage,
  ForestOverlayKey,
  InspectDesignations,
  InspectForestProperties,
} from "@/data/bcForestryData";

export interface CitizenMapPreset {
  id: "old_growth" | "water_wildlife" | "fire_salvage";
  label: string;
  subtitle: string;
  overlays: ForestOverlayKey[];
  ensureStages?: CutblockStage[];
}

export const CITIZEN_MAP_PRESETS: CitizenMapPreset[] = [
  {
    id: "old_growth",
    label: "Old Growth Check",
    subtitle: "Old-growth age, 2021 deferrals & legal OGMAs",
    overlays: ["vri_old_growth", "tap_deferrals", "ogma_legal"],
  },
  {
    id: "water_wildlife",
    label: "Water & Wildlife",
    subtitle: "Drinking-water basins, species at risk, winter ranges & parks",
    overlays: [
      "community_watersheds",
      "wha_approved",
      "uwr_approved",
      "bc_parks",
    ],
  },
  {
    id: "fire_salvage",
    label: "Fire & Salvage",
    subtitle: "Recent wildfires (2017+) with proposed & pending blocks",
    overlays: ["wildfire_recent"],
    ensureStages: ["fom_proposed", "ften_pending"],
  },
];

function parseTopSpeciesNames(forest: InspectForestProperties): string[] {
  if (forest.speciesComposition) {
    const parts = forest.speciesComposition
      .split(",")
      .map((item) => item.replace(/\s*\(?\d+%\)?\s*$/i, "").trim())
      .filter(Boolean);
    if (parts.length > 0) return parts.slice(0, 2);
  }
  if (forest.dominantSpecies) {
    return [forest.dominantSpecies.trim()];
  }
  return [];
}

/**
 * Deterministically translates official VRI & BEC fields into a concise,
 * plain-English summary without extrapolating beyond the underlying record.
 */
export function buildPlainEnglishStandSummary(
  forest: InspectForestProperties,
  designations: InspectDesignations
): string | null {
  if (!forest.hasInventory) return null;

  const zoneLabel = forest.becZoneName
    ? `${forest.becZoneName} forest`
    : forest.becZone
    ? `${forest.becZone} zone forest`
    : "public Crown forest";

  let agePhrase = "";
  if (forest.standAgeYears !== null) {
    if (forest.isOldGrowth) {
      agePhrase = `old-growth stand (~${forest.standAgeYears} yrs old)`;
    } else if (forest.standAgeYears >= 80) {
      agePhrase = `mature stand (~${forest.standAgeYears} yrs old)`;
    } else if (forest.standAgeYears >= 40) {
      agePhrase = `second-growth stand (~${forest.standAgeYears} yrs old)`;
    } else {
      agePhrase = `young regenerating stand (~${forest.standAgeYears} yrs old)`;
    }
  } else {
    agePhrase = "forested stand";
  }

  let heightPhrase = "";
  if (
    forest.canopyHeightMeters !== null &&
    forest.canopyHeightMeters >= 6
  ) {
    const storeys = Math.max(2, Math.round(forest.canopyHeightMeters / 3));
    heightPhrase = ` (~${forest.canopyHeightMeters} m tall, ~${storeys} storeys)`;
  }

  const speciesList = parseTopSpeciesNames(forest);
  const speciesPhrase =
    speciesList.length >= 2
      ? `, led by ${speciesList[0]} and ${speciesList[1]}`
      : speciesList.length === 1
      ? `, led by ${speciesList[0]}`
      : "";

  let soilPhrase = "";
  if (forest.siteIndexMeters !== null) {
    if (forest.siteIndexMeters >= 25) {
      soilPhrase = " on very fertile valley-bottom soil";
    } else if (forest.siteIndexMeters >= 20) {
      soilPhrase = " on fertile, high-productivity soil";
    } else if (forest.siteIndexMeters <= 12) {
      soilPhrase = " on slow-growing alpine or boggy soil";
    } else if (forest.isHighProdForBec) {
      soilPhrase = " on above-average soil for this zone";
    }
  }

  let benchmarkPhrase = "";
  if (
    forest.isOldGrowth !== null &&
    forest.oldGrowthThresholdYears !== undefined
  ) {
    benchmarkPhrase = forest.isOldGrowth
      ? ` — exceeding BC's ${forest.oldGrowthThresholdYears}-year old-growth benchmark for this ecosystem.`
      : ` — below BC's ${forest.oldGrowthThresholdYears}-year old-growth benchmark for this ecosystem.`;
  } else {
    benchmarkPhrase = ".";
  }

  const article = agePhrase.startsWith("old-growth") ? "an" : "a";
  const mainSentence = `This is a ${zoneLabel}: ${article} ${agePhrase}${heightPhrase}${speciesPhrase}${soilPhrase}${benchmarkPhrase}`;

  const wf = designations.recentWildfire;
  const postFireCaveat =
    wf?.postDatesVri &&
    (!wf.burnSeverity ||
      wf.burnSeverity === "High" ||
      wf.burnSeverity === "Medium")
      ? " Note: a wildfire burned here after the last forest survey, so actual standing trees may have changed."
      : "";

  return `${mainSentence}${postFireCaveat}`;
}

export interface LifecycleStep {
  stage: CutblockStage;
  stepNum: number;
  label: string;
  sublabel: string;
}

export const LOGGING_LIFECYCLE_STEPS: LifecycleStep[] = [
  {
    stage: "fom_proposed",
    stepNum: 1,
    label: "Proposed",
    sublabel: "30d review",
  },
  {
    stage: "ften_pending",
    stepNum: 2,
    label: "Pending",
    sublabel: "Permit",
  },
  {
    stage: "ften_active",
    stepNum: 3,
    label: "Active",
    sublabel: "Approved",
  },
  {
    stage: "completed",
    stepNum: 4,
    label: "Harvested",
    sublabel: "Logged",
  },
];

export function getLifecycleStageGuidance(
  stage: CutblockStage,
  isCommentOpen: boolean
): string {
  if (stage === "fom_proposed") {
    return isCommentOpen
      ? "Currently in its 30-day public review — submit formal comments on the official BC FOM Portal before the deadline."
      : "Public review window has ended or closed; you can still raise concerns with your local MLA or the Minister of Forests.";
  }
  if (stage === "ften_pending") {
    return "Public FOM comment has closed and a cutting permit is awaiting ministry approval — contact your MLA or the Minister of Forests.";
  }
  if (stage === "ften_active") {
    return "Harvesting is already approved; report suspected forestry compliance or watershed issues to the Forest Practices Board.";
  }
  return "Logging is recorded as completed; useful for checking cumulative clearcutting and post-harvest recovery in the watershed.";
}
