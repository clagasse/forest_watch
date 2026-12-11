"use client";

import React, { useEffect, useRef, useState, useMemo, useCallback } from "react";
import Link from "next/link";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  BC_REGION_BOOKMARKS,
  CompletedTimeframe,
  CUTBLOCK_STAGE_STYLE_MAP,
  CutblockStage,
  EcologicalRiskCategory,
  FomProjectSummary,
  ForestOverlayKey,
  InspectCutblockRecord,
  InspectResult,
  isFomOpenForComment,
  MapLayerStyleSpec,
  OVERLAY_STYLE_MAP,
} from "@/data/bcForestryData";
import { RISK_BADGE_STYLES, createUnassessedRisk } from "@/lib/riskAssessment";
import { loadFomProjectsShared } from "@/lib/fomClientCache";
import {
  buildPlainEnglishStandSummary,
  CITIZEN_MAP_PRESETS,
  getLifecycleStageGuidance,
  LOGGING_LIFECYCLE_STEPS,
  type CitizenMapPreset,
} from "@/lib/citizenHelpers";
import {
  Layers,
  ExternalLink,
  CheckSquare,
  Square,
  Copy,
  Check,
  RefreshCw,
  X,
  Search,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Loader2,
  Download,
  AlertTriangle,
  Flame,
  HelpCircle,
  Link2,
  Mail,
  Map as MapIcon,
  MapPin,
  List,
  FileText,
  PenLine,
} from "lucide-react";
import InfoTooltip from "@/components/InfoTooltip";
import CommentDraftModal from "@/components/CommentDraftModal";

type BasemapId = "topo" | "satellite";

interface FomBlockOption {
  id: string;
  name: string;
  areaHa: number;
  point: [number, number];
  bounds: [number, number, number, number] | null;
}

const BASEMAPS: Record<
  BasemapId,
  { label: string; tiles: string[]; attribution: string }
> = {
  topo: {
    label: "Topo",
    tiles: [
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
    ],
    attribution:
      "Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ, TomTom, NRCAN | Data: BC Geographic Warehouse (DataBC)",
  },
  satellite: {
    label: "Satellite",
    tiles: [
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    ],
    attribution:
      "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics | Data: BC Geographic Warehouse (DataBC)",
  },
};

const FOREST_OVERLAY_OPTIONS: Array<{
  key: ForestOverlayKey;
  label: string;
  description: string;
  isVri: boolean;
}> = [
  {
    key: "vri_old_growth",
    label: "Old-Growth Forests (250+ yrs wet / 140+ yrs dry)",
    description:
      "Public forest stands meeting BC's ecosystem-specific old-growth age mark (250+ years in coastal/wet-belt and wet subalpine forests; 140+ years in drier interior/northern forests).",
    isVri: true,
  },
  {
    key: "vri_high_si",
    label: "Fertile Big-Tree Sites (High Productivity)",
    description:
      "Public forest stands with Site Index ≥ 20 m (expected tree height at age 50), indicating fertile valley bottoms and lower slopes capable of growing very large trees.",
    isVri: true,
  },
  {
    key: "vri_tall_canopy",
    label: "Tall Tree Canopies (35 m or taller)",
    description:
      "Public forest stands where the dominant upper tree canopy is estimated at 35 meters or taller.",
    isVri: true,
  },
  {
    key: "tap_deferrals",
    label: "Recommended Old-Growth Deferrals (2021 Panel)",
    description:
      "Areas mapped by BC's 2021 Old Growth Technical Advisory Panel for temporary logging pauses (ancient forests, rare remnant ecosystems, and big-treed old growth). Not permanent protection.",
    isVri: false,
  },
  {
    key: "ogma_legal",
    label: "Legally Protected Old-Growth Areas",
    description:
      "Currently active, legally established Old Growth Management Areas restricting commercial timber harvesting.",
    isVri: false,
  },
  {
    key: "bc_parks",
    label: "BC Parks & Protected Areas",
    description:
      "Provincial parks, conservancies, ecological reserves, and permanently protected areas across BC.",
    isVri: false,
  },
  {
    key: "wha_approved",
    label: "Protected Wildlife Habitat (Species at Risk)",
    description:
      "Legally established Wildlife Habitat Areas protecting critical habitat for species at risk such as Marbled Murrelet and Mountain Caribou.",
    isVri: false,
  },
  {
    key: "uwr_approved",
    label: "Protected Winter Wildlife Ranges",
    description:
      "Legally established winter habitat areas regulating forest cover for caribou, moose, deer, elk, and mountain goats.",
    isVri: false,
  },
  {
    key: "community_watersheds",
    label: "Community Drinking-Water Watersheds",
    description:
      "Drainage basins upstream of licensed community drinking-water intakes requiring special watershed management.",
    isVri: false,
  },
  {
    key: "wildfire_recent",
    label: "Recent Wildfire Areas (2017–Present)",
    description:
      "Official BC Wildfire Service burn boundaries from 2017 onward, useful for spotting areas that burned after their last forest survey.",
    isVri: false,
  },
];

const PLANNING_BOUNDARY_OPTIONS: Array<{
  key: ForestOverlayKey;
  label: string;
  description: string;
  isVri: boolean;
}> = [
  {
    key: "nr_regions",
    label: "Natural Resource Regions (8 Regions)",
    description:
      "The 8 official Ministry of Forests administrative regions across British Columbia.",
    isVri: false,
  },
  {
    key: "nr_districts",
    label: "Natural Resource Districts (23 Districts)",
    description:
      "The 23 local operational forestry districts nested inside BC's 8 regions.",
    isVri: false,
  },
  {
    key: "tsa_boundaries",
    label: "Timber Supply Areas",
    description:
      "Provincial forest management units used to set sustainable harvest limits and landscape plans.",
    isVri: false,
  },
];

const ALL_WMS_OVERLAY_OPTIONS = [
  ...FOREST_OVERLAY_OPTIONS,
  ...PLANNING_BOUNDARY_OPTIONS,
];

const WMS_CUTBLOCK_KEYS: Array<{
  stage: CutblockStage;
  wmsKey: string;
}> = [
  { stage: "completed", wmsKey: "completed_cutblocks" },
  { stage: "ften_active", wmsKey: "ften_active" },
  { stage: "ften_pending", wmsKey: "ften_pending" },
  { stage: "fom_proposed", wmsKey: "fom_proposed" },
];

function LayerSwatch({
  styleSpec,
  size = "sm",
}: {
  styleSpec: MapLayerStyleSpec;
  size?: "sm" | "md";
}) {
  const dim = size === "md" ? "w-4 h-3.5" : "w-3.5 h-3";
  const isDashed =
    styleSpec.swatchPattern === "dashed" || Boolean(styleSpec.dashArray);
  const bg =
    styleSpec.outlineOnly || styleSpec.fillOpacity === 0
      ? "transparent"
      : styleSpec.fill;
  const fillAlpha =
    styleSpec.outlineOnly || styleSpec.fillOpacity === 0
      ? 0
      : Math.min(0.85, Math.max(0.35, styleSpec.fillOpacity + 0.2));

  return (
    <span
      aria-hidden="true"
      className={`inline-block ${dim} rounded-[3px] shrink-0`}
      style={{
        backgroundColor:
          bg === "transparent"
            ? "transparent"
            : `color-mix(in srgb, ${bg} ${Math.round(fillAlpha * 100)}%, transparent)`,
        borderWidth: styleSpec.outlineOnly ? "2px" : "1.5px",
        borderStyle: isDashed ? "dashed" : "solid",
        borderColor: styleSpec.stroke,
      }}
    />
  );
}

function getDaysRemaining(
  closeDate?: string,
  workflowState?: string
): {
  pillText: string;
  detailText: string;
  isOpen: boolean;
  daysLeft: number | null;
} {
  if (!closeDate) {
    const isOpenState = isFomOpenForComment({ workflowState });
    return {
      pillText: isOpenState ? "Open" : workflowState || "Listed",
      detailText: workflowState || "Check official portal",
      isOpen: isOpenState,
      daysLeft: null,
    };
  }
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const parsed = new Date(`${closeDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return {
      pillText: `Closes ${closeDate}`,
      detailText: `Closes ${closeDate}`,
      isOpen: true,
      daysLeft: null,
    };
  }
  const diffDays = Math.ceil(
    (parsed.getTime() - todayUtc) / (1000 * 60 * 60 * 24)
  );
  if (diffDays > 0) {
    return {
      pillText: `Open · ${diffDays}d left`,
      detailText: `${diffDays} day${diffDays === 1 ? "" : "s"} left to comment`,
      isOpen: true,
      daysLeft: diffDays,
    };
  }
  if (diffDays === 0) {
    return {
      pillText: "Closes today",
      detailText: "Closes today",
      isOpen: true,
      daysLeft: 0,
    };
  }
  return {
    pillText: "Closed",
    detailText: "Review window ended",
    isOpen: false,
    daysLeft: diffDays,
  };
}

function formatShortDateRange(openDate?: string, closeDate?: string): string {
  const fmt = (iso?: string) => {
    if (!iso) return "N/A";
    const d = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-CA", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
  };
  return `${fmt(openDate)} – ${fmt(closeDate)}`;
}

function buildInspectSummary(
  inspect: InspectResult,
  activeCutblock: InspectCutblockRecord | null,
  activeFomProject: FomProjectSummary | null
): string {
  const lines: string[] = [
    "BC Forestry Watch — Technical Location & Audit Summary",
    "-------------------------------------------------------",
    `Coordinates: ${inspect.coordinates[1].toFixed(5)}°N, ${inspect.coordinates[0].toFixed(5)}°W (${inspect.matchType} match)`,
    `Queried (UTC): ${inspect.queryHealth?.queriedAt || new Date().toISOString()}`,
    `Methodology: ${inspect.riskAssessment?.methodologyVersion || "v2.0"}`,
  ];

  if (activeCutblock) {
    lines.push(`Cutblock / Proposal: ${activeCutblock.name} (${activeCutblock.id})`);
    lines.push(`Stage: ${activeCutblock.stageLabel}`);
    if (activeCutblock.licensee || activeFomProject?.fspHolder) {
      lines.push(
        `Licensee / Tenure: ${activeCutblock.licensee || activeFomProject?.fspHolder}`
      );
    }
    if (activeCutblock.district || activeFomProject?.district) {
      lines.push(
        `Natural Resource District: ${activeCutblock.district || activeFomProject?.district}`
      );
    }
    if (activeCutblock.areaHa !== undefined) {
      lines.push(`Area: ${activeCutblock.areaHa} ha`);
    }
    if (activeCutblock.commentOpenDate || activeCutblock.commentCloseDate) {
      lines.push(
        `Public Comment Window: ${activeCutblock.commentOpenDate || "N/A"} to ${activeCutblock.commentCloseDate || "N/A"}`
      );
    }
    if (activeCutblock.harvestYear) {
      lines.push(`Harvest Year: ${activeCutblock.harvestYear}`);
    }
    lines.push(`Cutblock Source: ${activeCutblock.sourceLayer}`);
  } else {
    lines.push("Cutblock / Proposal: None recorded at this coordinate");
  }

  lines.push("");
  const risk = inspect.riskAssessment || createUnassessedRisk();
  lines.push(
    `Old-Growth & Habitat Sensitivity (${risk.methodologyVersion || "v2.0"}): ${risk.label}${risk.isPartialAssessment ? " [PARTIAL ASSESSMENT]" : ""}`
  );
  for (const r of risk.reasons) {
    lines.push(`- ${r}`);
  }

  if (inspect.designations.recentWildfire) {
    const wf = inspect.designations.recentWildfire;
    lines.push("");
    lines.push(
      `Wildfire Overlap: ${wf.fireYear}${wf.fireNumber ? ` (Fire #${wf.fireNumber})` : ""} [${wf.source}]${wf.postDatesVri ? " — POST-DATES VRI BASELINE" : ""}`
    );
  }

  lines.push("");
  lines.push("Standing Forest Properties (VRI):");
  if (inspect.forest.hasInventory) {
    if (inspect.forest.vriFeatureId) {
      lines.push(`- VRI Feature ID: ${inspect.forest.vriFeatureId}`);
    }
    lines.push(
      `- Stand Age (PROJ_AGE_1): ${inspect.forest.standAgeYears ?? "N/A"} years (Old-Growth Threshold: ≥${inspect.forest.oldGrowthThresholdYears ?? "N/A"} yrs)`
    );
    lines.push(
      `- Canopy Height (PROJ_HEIGHT_1): ${inspect.forest.canopyHeightMeters ?? "N/A"} m`
    );
    lines.push(
      `- Site Index (SITE_INDEX): ${inspect.forest.siteIndexMeters ?? "N/A"} m @ 50 yrs`
    );
    lines.push(
      `- Species Composition: ${inspect.forest.speciesComposition || inspect.forest.dominantSpecies || "N/A"}`
    );
    if (inspect.forest.crownClosurePct !== null) {
      lines.push(`- Crown Closure: ${inspect.forest.crownClosurePct}%`);
    }
    lines.push(
      `- BEC / Disturbance Regime: ${inspect.forest.becZone || "N/A"}${inspect.forest.ndt ? ` (${inspect.forest.ndt})` : ""}`
    );
    if (inspect.forest.referenceYear || inspect.forest.projectedDate) {
      lines.push(
        `- Inventory Baseline: Ref. ${inspect.forest.referenceYear ?? "N/A"} · Projected ${inspect.forest.projectedDate ?? "N/A"}`
      );
    }
  } else {
    lines.push("- No Crown VRI forest inventory at this location");
  }

  const desigs: string[] = [];
  if (inspect.designations.legalOgma) {
    desigs.push(
      `Current Legal OGMA: ${inspect.designations.legalOgma}${inspect.designations.legalOgmaId ? ` (${inspect.designations.legalOgmaId})` : ""}`
    );
  }
  if (inspect.designations.protectedPark) {
    desigs.push(`BC Park / Protected Area: ${inspect.designations.protectedPark}`);
  }
  if (inspect.designations.wildlifeHabitatArea) {
    desigs.push(`Wildlife Habitat Area: ${inspect.designations.wildlifeHabitatArea}`);
  }
  if (inspect.designations.ungulateWinterRange) {
    desigs.push(`Ungulate Winter Range: ${inspect.designations.ungulateWinterRange}`);
  }
  if (inspect.designations.communityWatershed) {
    desigs.push(`Community Watershed: ${inspect.designations.communityWatershed}`);
  }
  if (inspect.designations.tapPriorityDeferral) {
    const subs =
      inspect.designations.tapSubcategories?.length > 0
        ? ` [${inspect.designations.tapSubcategories.join(", ")}]`
        : "";
    desigs.push(
      `TAP Recommended Deferral (2021): ${inspect.designations.tapPriorityDeferral}${subs}`
    );
  }
  if (desigs.length > 0) {
    lines.push("");
    lines.push(`Designations: ${desigs.join(" | ")}`);
  }

  if (inspect.queryHealth?.failedLayers?.length > 0) {
    lines.push("");
    lines.push(
      `Partial Query Notice: ${inspect.queryHealth.succeededLayers.length}/${inspect.queryHealth.totalLayers} DataBC layers responded; unavailable: ${inspect.queryHealth.failedLayers.join(", ")}.`
    );
  }

  return lines.join("\n");
}

function getStageBadgeStyle(stage: CutblockStage): string {
  switch (stage) {
    case "fom_proposed":
      return "text-sky-800";
    case "ften_pending":
      return "text-amber-800";
    case "ften_active":
      return "text-orange-800";
    case "completed":
      return "text-rose-800";
  }
}

function haversineKm(
  lng1: number,
  lat1: number,
  lng2: number,
  lat2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default function ForestryMapExplorer() {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const layersPopoverRef = useRef<HTMLDivElement | null>(null);
  const placePopoverRef = useRef<HTMLDivElement | null>(null);

  const [basemap, setBasemap] = useState<BasemapId>("topo");
  const [mapLoaded, setMapLoaded] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(true);
  const [draftModalOpen, setDraftModalOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState<"map" | "proposals" | "details">(
    "map"
  );
  const [mobileBannerDismissed, setMobileBannerDismissed] = useState(false);
  const [overlayOpacity, setOverlayOpacity] = useState<number>(0.82);

  // "What's Near Me?" BC town/address search state
  const [placeQuery, setPlaceQuery] = useState("");
  const [placeResults, setPlaceResults] = useState<
    Array<{
      label: string;
      locality: string;
      lng: number;
      lat: number;
      precision: string;
    }>
  >([]);
  const [placeLoading, setPlaceLoading] = useState(false);
  const [placeOpen, setPlaceOpen] = useState(false);
  const [nearLocation, setNearLocation] = useState<{
    label: string;
    lng: number;
    lat: number;
    radiusKm: number;
  } | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setLegendOpen(false);
    }
  }, []);

  useEffect(() => {
    if (mobilePane === "map") {
      requestAnimationFrame(() => {
        mapRef.current?.resize();
      });
    }
  }, [mobilePane]);
  const [selectedRegionId, setSelectedRegionId] = useState<string>("all-bc");
  const [mapZoom, setMapZoom] = useState<number>(5.3);

  // Cutblock Lifecycle Stage Checkboxes (Default: Proposed + Pending ON; Active + Completed OFF)
  const [stageVisibility, setStageVisibility] = useState<
    Record<CutblockStage, boolean>
  >({
    fom_proposed: true,
    ften_pending: true,
    ften_active: false,
    completed: false,
  });
  const [completedSince, setCompletedSince] =
    useState<CompletedTimeframe>("2020");

  // Stackable BC-wide VRI, Protected Area & Planning Boundary Overlays (all default OFF)
  const [forestOverlays, setForestOverlays] = useState<
    Record<ForestOverlayKey, boolean>
  >({
    vri_old_growth: false,
    vri_high_si: false,
    vri_tall_canopy: false,
    tap_deferrals: false,
    ogma_legal: false,
    bc_parks: false,
    wha_approved: false,
    uwr_approved: false,
    community_watersheds: false,
    wildfire_recent: false,
    nr_regions: false,
    nr_districts: false,
    tsa_boundaries: false,
  });

  // Live BC-wide FOM Projects Sidebar State
  const [fomProjects, setFomProjects] = useState<FomProjectSummary[]>([]);
  const [fomLoading, setFomLoading] = useState<boolean>(true);
  const [fomError, setFomError] = useState<string | null>(null);
  const [fomSource, setFomSource] = useState<string>("");
  const [preassessedAt, setPreassessedAt] = useState<string | null>(null);
  const [fomSearch, setFomSearch] = useState<string>("");
  const [fomOnlyOpen, setFomOnlyOpen] = useState<boolean>(true);
  const [closingSoonOnly, setClosingSoonOnly] = useState<boolean>(false);
  const [fomSort, setFomSort] = useState<
    "risk" | "deadline" | "size_desc" | "size_asc"
  >("risk");
  const [riskFilter, setRiskFilter] = useState<"ALL" | EcologicalRiskCategory>(
    "ALL"
  );
  const [selectedFomProject, setSelectedFomProject] =
    useState<FomProjectSummary | null>(null);
  const [activeFomBlocks, setActiveFomBlocks] = useState<FomBlockOption[]>([]);
  const [activeFomBounds, setActiveFomBounds] = useState<
    [number, number, number, number] | null
  >(null);
  const [selectedBlockId, setSelectedBlockId] = useState<string>("");

  // Live Click-to-Inspect State
  const [inspectLoading, setInspectLoading] = useState<boolean>(false);
  const [inspectResult, setInspectResult] = useState<InspectResult | null>(
    null
  );
  const [overlapIndex, setOverlapIndex] = useState<number>(0);
  const [copiedSummary, setCopiedSummary] = useState<boolean>(false);
  const [copiedShareLink, setCopiedShareLink] = useState<boolean>(false);
  const deepLinkAppliedRef = useRef<boolean>(false);

  // Close popover on outside click
  useEffect(() => {
    if (!layersOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        layersPopoverRef.current &&
        !layersPopoverRef.current.contains(e.target as Node)
      ) {
        setLayersOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [layersOpen]);

  // Fetch live BC-wide FOM projects on mount (deduplicated & slim by default)
  const fetchFomProjects = useCallback(
    async (force = false, scopeOverride?: "default" | "all") => {
      setFomLoading(true);
      setFomError(null);
      try {
        const scope = scopeOverride ?? (fomOnlyOpen ? "default" : "all");
        const data = await loadFomProjectsShared({ scope, force });
        setFomProjects(data.projects);
        setFomSource(data.source || "preassessed_snapshot");
        setPreassessedAt(data.preassessedAt || null);
      } catch {
        setFomError("Unable to load live BC FOM proposals");
        setFomProjects([]);
      } finally {
        setFomLoading(false);
      }
    },
    [fomOnlyOpen]
  );

  useEffect(() => {
    fetchFomProjects(false);
  }, [fetchFomProjects]);

  useEffect(() => {
    if (fomProjects.length === 0) return;
    window.dispatchEvent(
      new CustomEvent("bc-forestry:foms-updated", {
        detail: { projects: fomProjects, preassessedAt },
      })
    );
  }, [fomProjects, preassessedAt]);

  useEffect(() => {
    if (!placeOpen) return;
    const handleOutsidePlace = (e: MouseEvent) => {
      if (
        placePopoverRef.current &&
        !placePopoverRef.current.contains(e.target as Node)
      ) {
        setPlaceOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsidePlace);
    return () => document.removeEventListener("mousedown", handleOutsidePlace);
  }, [placeOpen]);

  useEffect(() => {
    const trimmed = placeQuery.trim();
    if (trimmed.length < 2) {
      setPlaceResults([]);
      setPlaceLoading(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setPlaceLoading(true);
      try {
        const resp = await fetch(
          `/api/geocode?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        if (resp.ok) {
          const data = await resp.json();
          setPlaceResults(Array.isArray(data.results) ? data.results : []);
          setPlaceOpen(true);
        }
      } catch {
        // Ignore aborted or failed geocode requests
      } finally {
        setPlaceLoading(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [placeQuery]);

  // Base FOM list filtered by open status, closing-soon, search text, and optional Near-Me radius
  const { baseFomProjects, closingSoonCount } = useMemo(() => {
    const q = fomSearch.trim().toLowerCase();
    const matchingSearchAndRadius = fomProjects.filter((p) => {
      if (nearLocation) {
        if (!p.center) return false;
        const dist = haversineKm(
          nearLocation.lng,
          nearLocation.lat,
          p.center[0],
          p.center[1]
        );
        if (dist > nearLocation.radiusKm) return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.district.toLowerCase().includes(q) ||
        p.fspHolder.toLowerCase().includes(q) ||
        p.fomId.toLowerCase().includes(q)
      );
    });

    let soonCount = 0;
    const filtered = matchingSearchAndRadius.filter((p) => {
      const deadline = getDaysRemaining(p.commentCloseDate, p.workflowState);
      if (
        deadline.isOpen &&
        deadline.daysLeft !== null &&
        deadline.daysLeft <= 7
      ) {
        soonCount += 1;
      }
      if (closingSoonOnly) {
        return (
          deadline.isOpen &&
          deadline.daysLeft !== null &&
          deadline.daysLeft <= 7
        );
      }
      if (fomOnlyOpen) {
        return deadline.isOpen;
      }
      return true;
    });

    return { baseFomProjects: filtered, closingSoonCount: soonCount };
  }, [fomProjects, fomSearch, fomOnlyOpen, closingSoonOnly, nearLocation]);

  const riskCounts = useMemo(() => {
    const counts: Record<EcologicalRiskCategory, number> = {
      very_high: 0,
      high: 0,
      moderate: 0,
      low: 0,
      unassessed: 0,
    };
    for (const p of baseFomProjects) {
      const cat = p.riskAssessment?.category || "unassessed";
      counts[cat] += 1;
    }
    return counts;
  }, [baseFomProjects]);

  // Filtered + Sorted FOM projects for Left Pane
  const filteredFomProjects = useMemo(() => {
    const filtered =
      riskFilter === "ALL"
        ? baseFomProjects
        : baseFomProjects.filter(
            (p) => (p.riskAssessment?.category || "unassessed") === riskFilter
          );

    return [...filtered].sort((a, b) => {
      if (fomSort === "size_desc" || fomSort === "size_asc") {
        const hasA =
          typeof a.totalPlannedHa === "number" && a.totalPlannedHa > 0;
        const hasB =
          typeof b.totalPlannedHa === "number" && b.totalPlannedHa > 0;
        if (hasA !== hasB) return hasA ? -1 : 1;
        if (hasA && hasB && a.totalPlannedHa !== b.totalPlannedHa) {
          return fomSort === "size_desc"
            ? b.totalPlannedHa! - a.totalPlannedHa!
            : a.totalPlannedHa! - b.totalPlannedHa!;
        }
        const blocksA = a.blockCount ?? 0;
        const blocksB = b.blockCount ?? 0;
        if (blocksA !== blocksB) {
          return fomSort === "size_desc"
            ? blocksB - blocksA
            : blocksA - blocksB;
        }
      }
      if (fomSort === "risk") {
        const rankA = a.riskAssessment?.rank ?? 0;
        const rankB = b.riskAssessment?.rank ?? 0;
        if (rankA !== rankB) return rankB - rankA;
      }
      const dateA = a.commentCloseDate || "9999-12-31";
      const dateB = b.commentCloseDate || "9999-12-31";
      return dateA.localeCompare(dateB);
    });
  }, [baseFomProjects, riskFilter, fomSort]);

  // Update vector highlight & clicked marker helper
  const updateMapHighlight = useCallback(
    (
      geometry?: GeoJSON.Geometry | null,
      coords?: [number, number] | null
    ) => {
      const map = mapRef.current;
      if (!map || !map.isStyleLoaded()) return;

      const highlightSrc = map.getSource(
        "inspected-highlight"
      ) as maplibregl.GeoJSONSource | undefined;
      if (highlightSrc) {
        highlightSrc.setData({
          type: "FeatureCollection",
          features: geometry
            ? [{ type: "Feature", geometry, properties: {} }]
            : [],
        });
      }

      const pointSrc = map.getSource(
        "clicked-point-marker"
      ) as maplibregl.GeoJSONSource | undefined;
      if (pointSrc) {
        pointSrc.setData({
          type: "FeatureCollection",
          features: coords
            ? [
                {
                  type: "Feature",
                  geometry: { type: "Point", coordinates: coords },
                  properties: {},
                },
              ]
            : [],
        });
      }
    },
    []
  );

  const syncUrlParams = useCallback(
    (opts: {
      fomId?: string | null;
      lat?: number | null;
      lng?: number | null;
      z?: number | null;
    }) => {
      if (typeof window === "undefined") return;
      try {
        const url = new URL(window.location.href);
        if (opts.fomId) {
          url.searchParams.set("fomId", opts.fomId);
          url.searchParams.delete("lat");
          url.searchParams.delete("lng");
          url.searchParams.delete("z");
        } else if (
          typeof opts.lat === "number" &&
          Number.isFinite(opts.lat) &&
          typeof opts.lng === "number" &&
          Number.isFinite(opts.lng)
        ) {
          url.searchParams.delete("fomId");
          url.searchParams.set("lat", opts.lat.toFixed(4));
          url.searchParams.set("lng", opts.lng.toFixed(4));
          if (typeof opts.z === "number" && Number.isFinite(opts.z)) {
            url.searchParams.set("z", opts.z.toFixed(1));
          }
        }
        window.history.replaceState(null, "", url.toString());
      } catch {
        // Ignore URL history errors
      }
    },
    []
  );

  // Live click-to-inspect anywhere in BC
  const runLiveInspect = useCallback(
    async (lng: number, lat: number, skipUrlSync = false) => {
      if (!skipUrlSync) {
        setActiveFomBlocks([]);
        setActiveFomBounds(null);
        setSelectedBlockId("");
        syncUrlParams({
          lat,
          lng,
          z: mapRef.current?.getZoom() ?? 12.2,
        });
      }
      setMobileBannerDismissed(false);
      setInspectLoading(true);
      setOverlapIndex(0);
      updateMapHighlight(null, [lng, lat]);

      try {
        const qLng = Number(lng.toFixed(4));
        const qLat = Number(lat.toFixed(4));
        const resp = await fetch(
          `/api/inspect?lng=${encodeURIComponent(qLng)}&lat=${encodeURIComponent(qLat)}`
        );
        const data: InspectResult = await resp.json();
        setInspectResult(data);
        const targetGeom =
          data.cutblock?.geometry || data.forest?.geometry || null;
        updateMapHighlight(targetGeom, [lng, lat]);
      } catch {
        setInspectResult({
          coordinates: [lng, lat],
          matchType: "exact",
          cutblock: null,
          allOverlappingCutblocks: [],
          forest: {
            hasInventory: false,
            standAgeYears: null,
            canopyHeightMeters: null,
            siteIndexMeters: null,
            dominantSpecies: null,
            speciesComposition: null,
            crownClosurePct: null,
            referenceYear: null,
            projectedDate: null,
            landCoverClass: null,
            vriFeatureId: null,
            becZone: null,
            becZoneCode: null,
            becZoneName: null,
            becSubzone: null,
            ndt: null,
            ndtLabel: null,
            plainDisturbanceLabel: null,
            becRelativeHighSiThreshold: null,
            isHighProdForBec: null,
            ecologicalNote: null,
            areaHa: null,
            oldGrowthThresholdYears: null,
            isOldGrowth: null,
          },
          designations: {
            tapPriorityDeferral: null,
            tapSubcategories: [],
            legalOgma: null,
            legalOgmaId: null,
            protectedPark: null,
            wildlifeHabitatArea: null,
            ungulateWinterRange: null,
            communityWatershed: null,
            recentWildfire: null,
          },
          riskAssessment: createUnassessedRisk("Unable to query DataBC at this location."),
          queryHealth: {
            queriedAt: new Date().toISOString(),
            succeededLayers: [],
            failedLayers: ["All DataBC WFS layers"],
            totalLayers: 13,
          },
          rawAuditRecords: {},
          error: "Unable to query DataBC at this location.",
        });
      } finally {
        setInspectLoading(false);
      }
    },
    [updateMapHighlight]
  );

  // Initialize MapLibre GL map centered on British Columbia
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const initialWmsSources: Record<string, maplibregl.RasterSourceSpecification> =
      {};
    const initialWmsLayers: maplibregl.RasterLayerSpecification[] = [];

    // Register Forest, Protected Area & Planning Boundary WMS overlays (below cutblocks)
    for (const opt of ALL_WMS_OVERLAY_OPTIONS) {
      const srcId = `wms-${opt.key}`;
      initialWmsSources[srcId] = {
        type: "raster",
        tiles: [`/api/wms?layerKey=${opt.key}&bbox={bbox-epsg-3857}`],
        tileSize: 256,
      };
      initialWmsLayers.push({
        id: `layer-${srcId}`,
        type: "raster",
        source: srcId,
        layout: { visibility: "none" },
        paint: { "raster-opacity": overlayOpacity },
      });
    }

    // Register Cutblock Lifecycle WMS layers (above forest overlays)
    for (const item of WMS_CUTBLOCK_KEYS) {
      const srcId = `wms-${item.wmsKey}`;
      const extra =
        item.wmsKey === "completed_cutblocks" ? "&completedSince=2020" : "";
      initialWmsSources[srcId] = {
        type: "raster",
        tiles: [`/api/wms?layerKey=${item.wmsKey}&bbox={bbox-epsg-3857}${extra}`],
        tileSize: 256,
      };
      const defaultVis =
        item.stage === "fom_proposed" || item.stage === "ften_pending"
          ? "visible"
          : "none";
      initialWmsLayers.push({
        id: `layer-${srcId}`,
        type: "raster",
        source: srcId,
        layout: { visibility: defaultVis },
        paint: { "raster-opacity": 0.85 },
      });
    }

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: {
        version: 8,
        sources: {
          "basemap-topo": {
            type: "raster",
            tiles: BASEMAPS.topo.tiles,
            tileSize: 256,
            attribution: BASEMAPS.topo.attribution,
          },
          "basemap-satellite": {
            type: "raster",
            tiles: BASEMAPS.satellite.tiles,
            tileSize: 256,
            attribution: BASEMAPS.satellite.attribution,
          },
          ...initialWmsSources,
        },
        layers: [
          {
            id: "background-color",
            type: "background",
            paint: { "background-color": "#F3F0E8" },
          },
          {
            id: "layer-topo",
            type: "raster",
            source: "basemap-topo",
            layout: { visibility: "visible" },
          },
          {
            id: "layer-satellite",
            type: "raster",
            source: "basemap-satellite",
            layout: { visibility: "none" },
          },
          ...initialWmsLayers,
        ],
      },
      center: BC_REGION_BOOKMARKS[0].center,
      zoom: BC_REGION_BOOKMARKS[0].zoom,
      pitch: 0,
      bearing: 0,
    });

    map.addControl(new maplibregl.NavigationControl(), "top-right");
    map.addControl(
      new maplibregl.ScaleControl({ maxWidth: 120, unit: "metric" }),
      "bottom-left"
    );

    map.on("load", () => {
      // Selected FOM Project's real cutblocks vector overlay
      map.addSource("active-fom-blocks", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "active-fom-fill",
        type: "fill",
        source: "active-fom-blocks",
        paint: { "fill-color": "#0284c7", "fill-opacity": 0.45 },
      });
      map.addLayer({
        id: "active-fom-outline",
        type: "line",
        source: "active-fom-blocks",
        paint: { "line-color": "#0369a1", "line-width": 2.2 },
      });

      // Inspected polygon highlight casing + dark outline
      map.addSource("inspected-highlight", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "inspected-highlight-casing",
        type: "line",
        source: "inspected-highlight",
        paint: { "line-color": "#ffffff", "line-width": 5.5 },
      });
      map.addLayer({
        id: "inspected-highlight-outline",
        type: "line",
        source: "inspected-highlight",
        paint: { "line-color": "#1c1917", "line-width": 2.5 },
      });

      // Clicked coordinate marker
      map.addSource("clicked-point-marker", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "clicked-point-circle",
        type: "circle",
        source: "clicked-point-marker",
        paint: {
          "circle-radius": 5.5,
          "circle-color": "#065f46",
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2,
        },
      });

      // Open FOM Proposal Pins & Sensitivity Clusters (no glyph/font URL needed)
      map.addSource("fom-proposal-pins", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
        cluster: true,
        clusterMaxZoom: 10,
        clusterRadius: 42,
        clusterProperties: {
          maxRank: ["max", ["get", "rank"]],
        },
      });

      const rankColorExpr: maplibregl.ExpressionSpecification = [
        "match",
        ["coalesce", ["get", "maxRank"], ["get", "rank"], 0],
        4,
        "#be123c",
        3,
        "#b45309",
        2,
        "#a16207",
        1,
        "#15803d",
        "#64748b",
      ];

      map.addLayer({
        id: "fom-cluster-halo",
        type: "circle",
        source: "fom-proposal-pins",
        filter: ["has", "point_count"],
        paint: {
          "circle-color": rankColorExpr,
          "circle-opacity": 0.24,
          "circle-radius": [
            "step",
            ["get", "point_count"],
            16,
            5,
            20,
            15,
            24,
          ],
        },
      });

      map.addLayer({
        id: "fom-clusters",
        type: "circle",
        source: "fom-proposal-pins",
        filter: ["has", "point_count"],
        paint: {
          "circle-color": rankColorExpr,
          "circle-radius": [
            "step",
            ["get", "point_count"],
            10,
            5,
            13,
            15,
            16,
          ],
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ffffff",
        },
      });

      map.addLayer({
        id: "fom-unclustered-point",
        type: "circle",
        source: "fom-proposal-pins",
        filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-color": rankColorExpr,
          "circle-radius": 6.5,
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ffffff",
        },
      });

      const hoverPopup = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        offset: 12,
      });

      map.on("mouseenter", "fom-clusters", (e) => {
        map.getCanvas().style.cursor = "pointer";
        const feat = e.features?.[0];
        if (!feat || feat.geometry.type !== "Point") return;
        const count = Number(feat.properties?.point_count || 0);
        hoverPopup
          .setLngLat(feat.geometry.coordinates as [number, number])
          .setText(`${count} open proposals · Click to expand`)
          .addTo(map);
      });

      map.on("mouseleave", "fom-clusters", () => {
        map.getCanvas().style.cursor = "crosshair";
        hoverPopup.remove();
      });

      map.on("mouseenter", "fom-unclustered-point", (e) => {
        map.getCanvas().style.cursor = "pointer";
        const feat = e.features?.[0];
        if (!feat || feat.geometry.type !== "Point") return;
        const name = String(feat.properties?.name || "Open Proposal");
        const risk = String(feat.properties?.riskLabel || "");
        const district = String(feat.properties?.district || "");
        hoverPopup
          .setLngLat(feat.geometry.coordinates as [number, number])
          .setText(`${risk ? `${risk} · ` : ""}${name}${district ? ` (${district})` : ""}`)
          .addTo(map);
      });

      map.on("mouseleave", "fom-unclustered-point", () => {
        map.getCanvas().style.cursor = "crosshair";
        hoverPopup.remove();
      });

      setMapLoaded(true);
    });

    map.on("zoomend", () => {
      setMapZoom(map.getZoom());
    });

    map.on("click", async (e) => {
      const hitPins = map.queryRenderedFeatures(e.point, {
        layers: ["fom-clusters", "fom-unclustered-point"],
      });
      if (hitPins.length > 0) {
        const top = hitPins[0];
        if (top.layer.id === "fom-clusters" && top.geometry.type === "Point") {
          const clusterId = Number(top.properties?.cluster_id);
          const src = map.getSource("fom-proposal-pins") as
            | maplibregl.GeoJSONSource
            | undefined;
          if (src && Number.isFinite(clusterId)) {
            try {
              const zoom = await src.getClusterExpansionZoom(clusterId);
              map.easeTo({
                center: top.geometry.coordinates as [number, number],
                zoom: Math.min(zoom + 0.6, 13),
                duration: 500,
              });
            } catch {
              // Ignore cluster zoom errors
            }
          }
          return;
        }
        if (top.layer.id === "fom-unclustered-point") {
          const fomId = String(top.properties?.fomId || "");
          const proj = fomProjectsRef.current.find((p) => p.fomId === fomId);
          if (proj) {
            void handleSelectFomProjectRef.current(proj);
            return;
          }
        }
      }
      runLiveInspect(e.lngLat.lng, e.lngLat.lat);
    });

    map.getCanvas().style.cursor = "crosshair";
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [runLiveInspect]);

  // Switch Basemap
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const mapping: Record<BasemapId, string> = {
      topo: "layer-topo",
      satellite: "layer-satellite",
    };
    (Object.keys(mapping) as BasemapId[]).forEach((k) => {
      if (map.getLayer(mapping[k])) {
        map.setLayoutProperty(
          mapping[k],
          "visibility",
          basemap === k ? "visible" : "none"
        );
      }
    });
  }, [basemap]);

  // Sync Cutblock Lifecycle WMS Visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    for (const item of WMS_CUTBLOCK_KEYS) {
      const layerId = `layer-wms-${item.wmsKey}`;
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(
          layerId,
          "visibility",
          stageVisibility[item.stage] ? "visible" : "none"
        );
      }
    }
  }, [stageVisibility]);

  // Recreate Completed Cutblocks WMS source when completedSince timeframe changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const srcId = "wms-completed_cutblocks";
    const layerId = "layer-wms-completed_cutblocks";
    const vis = stageVisibility.completed ? "visible" : "none";

    if (map.getLayer(layerId)) map.removeLayer(layerId);
    if (map.getSource(srcId)) map.removeSource(srcId);

    map.addSource(srcId, {
      type: "raster",
      tiles: [
        `/api/wms?layerKey=completed_cutblocks&bbox={bbox-epsg-3857}&completedSince=${completedSince}`,
      ],
      tileSize: 256,
    });
    map.addLayer(
      {
        id: layerId,
        type: "raster",
        source: srcId,
        layout: { visibility: vis },
        paint: { "raster-opacity": 0.72 },
      },
      "layer-wms-ften_active"
    );
  }, [completedSince, stageVisibility.completed]);

  // Sync BC-wide Forest & Planning Overlay WMS Visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    for (const opt of ALL_WMS_OVERLAY_OPTIONS) {
      const layerId = `layer-wms-${opt.key}`;
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(
          layerId,
          "visibility",
          forestOverlays[opt.key] ? "visible" : "none"
        );
      }
    }
  }, [forestOverlays]);

  // Sync Overlay Raster Opacity across all Forest & Planning Overlay WMS layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    for (const opt of ALL_WMS_OVERLAY_OPTIONS) {
      const layerId = `layer-wms-${opt.key}`;
      if (map.getLayer(layerId)) {
        map.setPaintProperty(layerId, "raster-opacity", overlayOpacity);
      }
    }
  }, [overlayOpacity]);

  const handleJumpToRegion = useCallback((regionId: string) => {
    setSelectedRegionId(regionId);
    const region = BC_REGION_BOOKMARKS.find((r) => r.id === regionId);
    if (!region || !mapRef.current) return;
    mapRef.current.flyTo({
      center: region.center,
      zoom: region.zoom,
      duration: 1300,
    });
  }, []);

  useEffect(() => {
    const onJumpRegion = (e: Event) => {
      const detail = (e as CustomEvent<{ regionId?: string }>).detail;
      if (detail?.regionId) {
        handleJumpToRegion(detail.regionId);
        mapContainerRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      }
    };
    window.addEventListener("bc-forestry:jump-region", onJumpRegion);
    return () =>
      window.removeEventListener("bc-forestry:jump-region", onJumpRegion);
  }, [handleJumpToRegion]);

  const fomProjectsRef = useRef<FomProjectSummary[]>([]);
  useEffect(() => {
    fomProjectsRef.current = fomProjects;
  }, [fomProjects]);

  const handleSelectFomProjectRef = useRef<
    (project: FomProjectSummary) => Promise<void>
  >(async () => {});

  // Select FOM project from Left Pane -> fetch real polygons + VRI properties
  const handleSelectFomProject = useCallback(
    async (project: FomProjectSummary) => {
      syncUrlParams({ fomId: project.fomId });
      setMobileBannerDismissed(false);
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        setMobilePane("map");
      }
      setSelectedFomProject(project);
      setInspectLoading(true);
      setOverlapIndex(0);
      setStageVisibility((prev) => ({ ...prev, fom_proposed: true }));

    try {
      const resp = await fetch(
        `/api/fom-blocks?fomId=${encodeURIComponent(project.fomId)}`
      );
      const data = await resp.json();
      const map = mapRef.current;

      const blockList: FomBlockOption[] = Array.isArray(data.blocks)
        ? data.blocks
        : [];
      const projectBounds: [number, number, number, number] | null =
        Array.isArray(data.bounds) && data.bounds.length === 4
          ? (data.bounds as [number, number, number, number])
          : null;
      setActiveFomBlocks(blockList);
      setActiveFomBounds(projectBounds);

      if (map && map.isStyleLoaded()) {
        const fomSrc = map.getSource("active-fom-blocks") as
          | maplibregl.GeoJSONSource
          | undefined;
        if (fomSrc && data.featureCollection) {
          fomSrc.setData(data.featureCollection);
        }

        const isWidelyScattered =
          projectBounds !== null &&
          (Math.abs(projectBounds[2] - projectBounds[0]) > 0.45 ||
            Math.abs(projectBounds[3] - projectBounds[1]) > 0.3);

        if (isWidelyScattered && Array.isArray(data.centroid)) {
          map.flyTo({
            center: data.centroid as [number, number],
            zoom: 12.8,
            duration: 1200,
          });
        } else if (projectBounds) {
          map.fitBounds(
            [
              [projectBounds[0], projectBounds[1]],
              [projectBounds[2], projectBounds[3]],
            ],
            { padding: 80, maxZoom: 13.5, duration: 1200 }
          );
        } else if (project.center) {
          map.flyTo({ center: project.center, zoom: 12.2, duration: 1200 });
        }
      }

      if (data.inspection) {
        setInspectResult(data.inspection);
        const inspectedId = data.inspection.cutblock?.id
          ? String(data.inspection.cutblock.id).replace(/^FOM-\d+-/, "")
          : "";
        if (inspectedId && blockList.some((b) => b.id === inspectedId)) {
          setSelectedBlockId(inspectedId);
        } else {
          setSelectedBlockId(blockList[0]?.id || "");
        }
        if (data.inspection.riskAssessment) {
          setFomProjects((prev) =>
            prev.map((p) =>
              p.fomId === project.fomId
                ? {
                    ...p,
                    riskAssessment: data.inspection.riskAssessment,
                    projectScreening: data.projectScreening || undefined,
                    forestPreview: {
                      standAgeYears:
                        data.inspection.forest?.standAgeYears ?? null,
                      siteIndexMeters:
                        data.inspection.forest?.siteIndexMeters ?? null,
                      canopyHeightMeters:
                        data.inspection.forest?.canopyHeightMeters ?? null,
                      becZone: data.inspection.forest?.becZone ?? null,
                    },
                  }
                : p
            )
          );
        }
        const geom =
          data.inspection.cutblock?.geometry ||
          data.inspection.forest?.geometry ||
          null;
        updateMapHighlight(geom, data.centroid || project.center || null);
      } else if (project.center) {
        await runLiveInspect(project.center[0], project.center[1], true);
      }
    } catch {
      if (project.center) {
        await runLiveInspect(project.center[0], project.center[1], true);
      }
    } finally {
      setInspectLoading(false);
    }
  },
  [runLiveInspect, syncUrlParams, updateMapHighlight]
  );

  useEffect(() => {
    handleSelectFomProjectRef.current = handleSelectFomProject;
  }, [handleSelectFomProject]);

  // Sync Open FOM Proposal Pins GeoJSON on the map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    const src = map.getSource("fom-proposal-pins") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!src) return;

    if (!stageVisibility.fom_proposed) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }

    const features: GeoJSON.Feature<GeoJSON.Point>[] = filteredFomProjects
      .filter((p) => isFomOpenForComment(p) && Array.isArray(p.center))
      .map((p) => {
        const cat = p.riskAssessment?.category || "unassessed";
        const baseShort = RISK_BADGE_STYLES[cat].shortLabel;
        const pinRiskLabel =
          (p.blockCount ?? 0) > 1 && cat !== "unassessed"
            ? `Peak: ${baseShort}`
            : baseShort;
        return {
          type: "Feature",
          geometry: {
            type: "Point",
            coordinates: p.center!,
          },
          properties: {
            fomId: p.fomId,
            name: p.name,
            district: p.district,
            rank: p.riskAssessment?.rank ?? 0,
            riskLabel: pinRiskLabel,
          },
        };
      });

    src.setData({ type: "FeatureCollection", features });
  }, [mapLoaded, filteredFomProjects, stageVisibility.fom_proposed]);

  // Apply shareable deep link (?fomId=... or ?lat=...&lng=...&z=...) once on load
  useEffect(() => {
    if (deepLinkAppliedRef.current || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const fomIdParam = params.get("fomId")?.trim();
    const latParam = params.get("lat");
    const lngParam = params.get("lng");
    const zParam = params.get("z");

    if (fomIdParam && /^\d+$/.test(fomIdParam)) {
      if (fomLoading) return;
      deepLinkAppliedRef.current = true;
      const matched = fomProjects.find((p) => p.fomId === fomIdParam);
      const target: FomProjectSummary = matched || {
        fomId: fomIdParam,
        name: `Proposal #${fomIdParam}`,
        fspHolder: "Forest Stewardship Plan Holder",
        district: "BC Natural Resource District",
        workflowState: "Public Review",
        fomProjectUrl: `https://fom.nrs.gov.bc.ca/public/projects#splash?id=${fomIdParam}`,
      };
      void handleSelectFomProject(target);
      return;
    }

    if (latParam !== null && lngParam !== null) {
      const lat = Number(latParam);
      const lng = Number(lngParam);
      if (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= 48 &&
        lat <= 61 &&
        lng >= -140 &&
        lng <= -113
      ) {
        deepLinkAppliedRef.current = true;
        const parsedZ = zParam !== null ? Number(zParam) : 12.2;
        const zoom = Number.isFinite(parsedZ)
          ? Math.min(16, Math.max(5, parsedZ))
          : 12.2;
        mapRef.current?.flyTo({
          center: [lng, lat],
          zoom,
          duration: 1200,
        });
        void runLiveInspect(lng, lat, true);
      }
    }
  }, [fomLoading, fomProjects, handleSelectFomProject, runLiveInspect]);

  // Active cutblock record from inspectResult (respecting overlap switcher)
  const activeCutblock: InspectCutblockRecord | null = useMemo(() => {
    if (!inspectResult) return null;
    if (inspectResult.allOverlappingCutblocks.length > 0) {
      const safeIdx = Math.min(
        overlapIndex,
        inspectResult.allOverlappingCutblocks.length - 1
      );
      return inspectResult.allOverlappingCutblocks[safeIdx];
    }
    return inspectResult.cutblock;
  }, [inspectResult, overlapIndex]);

  // Update highlight if user cycles through overlapping cutblocks
  useEffect(() => {
    if (!inspectResult) return;
    const geom =
      activeCutblock?.geometry || inspectResult.forest?.geometry || null;
    updateMapHighlight(geom, inspectResult.coordinates);
  }, [activeCutblock, inspectResult, updateMapHighlight]);

  const handleCopySummary = async () => {
    if (!inspectResult) return;
    const text = buildInspectSummary(
      inspectResult,
      activeCutblock,
      selectedFomProject
    );
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2500);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleCopyShareLink = async () => {
    if (!inspectResult || typeof window === "undefined") return;
    const url = new URL(`${window.location.origin}${window.location.pathname}`);
    const fomId = selectedFomProject?.fomId || activeCutblock?.fomId;
    if (fomId) {
      url.searchParams.set("fomId", fomId);
    } else if (inspectResult.coordinates?.length === 2) {
      url.searchParams.set("lat", inspectResult.coordinates[1].toFixed(4));
      url.searchParams.set("lng", inspectResult.coordinates[0].toFixed(4));
      url.searchParams.set(
        "z",
        (mapRef.current?.getZoom() ?? 12.2).toFixed(1)
      );
    }
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopiedShareLink(true);
      setTimeout(() => setCopiedShareLink(false), 2500);
    } catch {
      // Ignore clipboard errors
    }
  };

  const buildMinisterMailto = (): string => {
    if (!inspectResult) return "mailto:FOR.Minister@gov.bc.ca";
    const title =
      selectedFomProject?.name ||
      activeCutblock?.name ||
      `BC Forest Location (${inspectResult.coordinates[1].toFixed(4)}, ${inspectResult.coordinates[0].toFixed(4)})`;
    const subject = `Forestry Stewardship Inquiry: ${title}`;
    const origin =
      typeof window !== "undefined"
        ? `${window.location.origin}${window.location.pathname}`
        : "";
    const shareUrl = selectedFomProject?.fomId
      ? `${origin}?fomId=${selectedFomProject.fomId}`
      : activeCutblock?.fomId
      ? `${origin}?fomId=${activeCutblock.fomId}`
      : `${origin}?lat=${inspectResult.coordinates[1].toFixed(4)}&lng=${inspectResult.coordinates[0].toFixed(4)}`;

    const rawSummary = buildInspectSummary(
      inspectResult,
      activeCutblock,
      selectedFomProject
    );
    const trimmedSummary =
      rawSummary.length > 900 ? `${rawSummary.slice(0, 900)}...` : rawSummary;

    const body = [
      "Dear Minister of Forests,",
      "",
      "I am writing as a BC resident regarding the following forestry area:",
      shareUrl,
      "",
      trimmedSummary,
      "",
      "[Add your comments or questions here]",
    ].join("\n");

    return `mailto:FOR.Minister@gov.bc.ca?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const handleDownloadEvidenceJson = () => {
    if (!inspectResult) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      methodologyVersion:
        inspectResult.riskAssessment?.methodologyVersion || "v2.0",
      coordinates: inspectResult.coordinates,
      matchType: inspectResult.matchType,
      queryHealth: inspectResult.queryHealth,
      sensitivityAssessment: inspectResult.riskAssessment,
      projectScreening: inspectResult.projectScreening || null,
      activeCutblock: activeCutblock
        ? { ...activeCutblock, geometry: undefined }
        : null,
      forestProperties: { ...inspectResult.forest, geometry: undefined },
      designations: inspectResult.designations,
      rawAuditRecords: inspectResult.rawAuditRecords,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const idSlug = (activeCutblock?.id || "location").replace(/[^a-zA-Z0-9_-]/g, "_");
    a.href = url;
    a.download = `bc-forestry-evidence-${idSlug}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activePresetId = useMemo(() => {
    const enabledKeys = (
      Object.keys(forestOverlays) as ForestOverlayKey[]
    ).filter((k) => forestOverlays[k]);
    const match = CITIZEN_MAP_PRESETS.find(
      (preset) =>
        preset.overlays.length === enabledKeys.length &&
        preset.overlays.every((k) => forestOverlays[k])
    );
    return match?.id ?? null;
  }, [forestOverlays]);

  const applyCitizenPreset = (preset: CitizenMapPreset) => {
    const isAlreadyActive = activePresetId === preset.id;
    const nextOverlays: Record<ForestOverlayKey, boolean> = {
      vri_old_growth: false,
      vri_high_si: false,
      vri_tall_canopy: false,
      tap_deferrals: false,
      ogma_legal: false,
      bc_parks: false,
      wha_approved: false,
      uwr_approved: false,
      community_watersheds: false,
      wildfire_recent: false,
      nr_regions: false,
      nr_districts: false,
      tsa_boundaries: false,
    };
    if (!isAlreadyActive) {
      for (const k of preset.overlays) {
        nextOverlays[k] = true;
      }
      if (preset.ensureStages?.length) {
        setStageVisibility((prev) => {
          const updated = { ...prev };
          for (const st of preset.ensureStages!) {
            updated[st] = true;
          }
          return updated;
        });
      }
    }
    setForestOverlays(nextOverlays);
  };

  const anyVriOverlayEnabled =
    forestOverlays.vri_old_growth ||
    forestOverlays.vri_high_si ||
    forestOverlays.vri_tall_canopy;
  const showVriZoomHint = anyVriOverlayEnabled && mapZoom < 9.5;

  const activeCommentDates =
    activeCutblock?.commentOpenDate ||
    activeCutblock?.commentCloseDate ||
    selectedFomProject?.commentOpenDate ||
    selectedFomProject?.commentCloseDate;

  const activeCommentDeadline = getDaysRemaining(
    activeCutblock?.commentCloseDate || selectedFomProject?.commentCloseDate,
    selectedFomProject?.workflowState
  );

  return (
    <div className="space-y-4">
      {/* ===================================================================
          COMPACT WORKSPACE TOOLBAR (LIFECYCLE FILTERS + REGION + BASEMAP + LAYERS)
         =================================================================== */}
      <div className="flex flex-col lg:flex-row lg:flex-wrap lg:items-center justify-between gap-2.5 lg:gap-3 bg-white border border-[#D8D1C2] rounded-lg px-3 sm:px-4 py-2.5">
        {/* Left: Cutblock Lifecycle Stage Checkboxes */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-1 px-1 flex-nowrap sm:flex-wrap w-full lg:w-auto">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-stone-500 mr-1 shrink-0">
            <span>Cutblocks:</span>
            <InfoTooltip
              label="About logging stages"
              title="Logging Stages"
              content="Proposed = 30-day public review before a permit request. Pending Permit = awaiting government approval. Active = approved for harvesting. Completed = already logged."
              href="/about"
              linkText="Full stage guide →"
            />
          </span>

          <button
            type="button"
            aria-pressed={stageVisibility.fom_proposed}
            title={
              stageVisibility.fom_proposed
                ? "Click to hide Proposed cutblocks on map"
                : "Click to show Proposed cutblocks on map"
            }
            onClick={() =>
              setStageVisibility((p) => ({
                ...p,
                fom_proposed: !p.fom_proposed,
              }))
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:py-1 rounded-lg text-xs font-medium border transition-all shrink-0 ${
              stageVisibility.fom_proposed
                ? "bg-[#0369a1] text-white border-[#0369a1] shadow-sm"
                : "bg-white/70 text-stone-500 border-stone-300 border-dashed hover:border-stone-400 hover:text-stone-800 hover:bg-[#F8F5EE]"
            }`}
          >
            {stageVisibility.fom_proposed ? (
              <Check className="w-3 h-3 stroke-[2.75] shrink-0" />
            ) : (
              <span className="w-2.5 h-2.5 rounded-full border-[1.5px] border-[#0284c7] bg-transparent opacity-75 shrink-0" />
            )}
            <span>Proposed</span>
          </button>

          <button
            type="button"
            aria-pressed={stageVisibility.ften_pending}
            title={
              stageVisibility.ften_pending
                ? "Click to hide Pending Permit cutblocks on map"
                : "Click to show Pending Permit cutblocks on map"
            }
            onClick={() =>
              setStageVisibility((p) => ({
                ...p,
                ften_pending: !p.ften_pending,
              }))
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:py-1 rounded-lg text-xs font-medium border transition-all shrink-0 ${
              stageVisibility.ften_pending
                ? "bg-[#b45309] text-white border-[#b45309] shadow-sm"
                : "bg-white/70 text-stone-500 border-stone-300 border-dashed hover:border-stone-400 hover:text-stone-800 hover:bg-[#F8F5EE]"
            }`}
          >
            {stageVisibility.ften_pending ? (
              <Check className="w-3 h-3 stroke-[2.75] shrink-0" />
            ) : (
              <span className="w-2.5 h-2.5 rounded-full border-[1.5px] border-[#d97706] bg-transparent opacity-75 shrink-0" />
            )}
            <span>Pending Permit</span>
          </button>

          <button
            type="button"
            aria-pressed={stageVisibility.ften_active}
            title={
              stageVisibility.ften_active
                ? "Click to hide Active cutblocks on map"
                : "Click to show Active cutblocks on map"
            }
            onClick={() =>
              setStageVisibility((p) => ({
                ...p,
                ften_active: !p.ften_active,
              }))
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:py-1 rounded-lg text-xs font-medium border transition-all shrink-0 ${
              stageVisibility.ften_active
                ? "bg-[#c2410c] text-white border-[#c2410c] shadow-sm"
                : "bg-white/70 text-stone-500 border-stone-300 border-dashed hover:border-stone-400 hover:text-stone-800 hover:bg-[#F8F5EE]"
            }`}
          >
            {stageVisibility.ften_active ? (
              <Check className="w-3 h-3 stroke-[2.75] shrink-0" />
            ) : (
              <span className="w-2.5 h-2.5 rounded-full border-[1.5px] border-[#ea580c] bg-transparent opacity-75 shrink-0" />
            )}
            <span>Active</span>
          </button>

          <button
            type="button"
            aria-pressed={stageVisibility.completed}
            title={
              stageVisibility.completed
                ? "Click to hide Completed cutblocks on map"
                : "Click to show Completed cutblocks on map"
            }
            onClick={() =>
              setStageVisibility((p) => ({
                ...p,
                completed: !p.completed,
              }))
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:py-1 rounded-lg text-xs font-medium border transition-all shrink-0 ${
              stageVisibility.completed
                ? "bg-[#b91c1c] text-white border-[#b91c1c] shadow-sm"
                : "bg-white/70 text-stone-500 border-stone-300 border-dashed hover:border-stone-400 hover:text-stone-800 hover:bg-[#F8F5EE]"
            }`}
          >
            {stageVisibility.completed ? (
              <Check className="w-3 h-3 stroke-[2.75] shrink-0" />
            ) : (
              <span className="w-2.5 h-2.5 rounded-full border-[1.5px] border-[#dc2626] bg-transparent opacity-75 shrink-0" />
            )}
            <span>Completed</span>
          </button>

          {stageVisibility.completed && (
            <select
              aria-label="Completed cutblock timeframe"
              value={completedSince}
              onChange={(e) =>
                setCompletedSince(e.target.value as CompletedTimeframe)
              }
              className="bg-rose-50 text-rose-950 text-xs font-medium px-2 py-1.5 sm:py-1 rounded-lg border border-rose-300 focus:outline-none shrink-0"
            >
              <option value="2020">2020–Present</option>
              <option value="2015">2015–Present</option>
              <option value="all">All Years</option>
            </select>
          )}
        </div>

        {/* Right: Place Search, Region Jump, Basemap Switcher, Forest & Data Layers Popover */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full lg:w-auto">
          <div
            ref={placePopoverRef}
            className="relative col-span-2 sm:col-span-1 w-full sm:w-48"
          >
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={placeQuery}
              onFocus={() => {
                if (placeResults.length > 0) setPlaceOpen(true);
              }}
              onChange={(e) => setPlaceQuery(e.target.value)}
              placeholder="Find BC town or address..."
              aria-label="Search BC town or address"
              className="w-full min-h-[36px] bg-[#FAF8F4] text-stone-800 text-xs pl-8 pr-7 py-1.5 rounded-lg border border-stone-200 focus:outline-none focus:border-emerald-700"
            />
            {(placeQuery || nearLocation) && (
              <button
                type="button"
                aria-label="Clear place search"
                onClick={() => {
                  setPlaceQuery("");
                  setPlaceResults([]);
                  setPlaceOpen(false);
                  setNearLocation(null);
                }}
                className="absolute right-2 top-2 text-stone-400 hover:text-stone-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            {placeOpen && (placeLoading || placeResults.length > 0) && (
              <div className="absolute left-0 right-0 mt-1 bg-white border border-stone-200 shadow-xl rounded-xl py-1 z-50 max-h-60 overflow-y-auto">
                {placeLoading ? (
                  <div className="px-3 py-2 text-xs text-stone-500 flex items-center gap-2">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Searching BC locations...</span>
                  </div>
                ) : (
                  placeResults.map((res, idx) => (
                    <button
                      key={`${res.label}-${idx}`}
                      type="button"
                      onClick={() => {
                        setNearLocation({
                          label: res.locality || res.label,
                          lng: res.lng,
                          lat: res.lat,
                          radiusKm: nearLocation?.radiusKm ?? 50,
                        });
                        setPlaceQuery(res.locality || res.label);
                        setPlaceOpen(false);
                        mapRef.current?.flyTo({
                          center: [res.lng, res.lat],
                          zoom: 10.2,
                          duration: 1100,
                        });
                      }}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-[#F8F5EE] flex items-start gap-2 transition-colors"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#143929] shrink-0 mt-0.5" />
                      <span className="text-stone-800 leading-snug">
                        {res.label}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <select
            aria-label="Jump to BC region"
            value={selectedRegionId}
            onChange={(e) => handleJumpToRegion(e.target.value)}
            className="col-span-2 sm:col-span-1 w-full sm:w-auto min-h-[36px] bg-[#FAF8F4] text-stone-800 text-xs font-medium px-3 py-1.5 rounded-lg border border-stone-200 focus:outline-none focus:border-emerald-700"
          >
            {BC_REGION_BOOKMARKS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>

          <div className="col-span-2 sm:col-span-1 grid grid-cols-2 sm:flex items-center gap-0.5 bg-[#FAF8F4] border border-stone-200 p-0.5 rounded-lg">
            {(Object.keys(BASEMAPS) as BasemapId[]).map((bmKey) => (
              <button
                key={bmKey}
                onClick={() => setBasemap(bmKey)}
                className={`px-2.5 py-1.5 sm:py-1 rounded-md text-xs font-medium transition-colors text-center ${
                  basemap === bmKey
                    ? "bg-white text-stone-900 shadow-sm border border-stone-200/80"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                {BASEMAPS[bmKey].label}
              </button>
            ))}
          </div>

          <div className="relative" ref={layersPopoverRef}>
            <button
              onClick={() => setLayersOpen((o) => !o)}
              className={`w-full sm:w-auto min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                layersOpen
                  ? "bg-[#143929] text-white border-[#143929]"
                  : "bg-[#F8F5EE] text-stone-800 border-[#D8D1C2] hover:bg-[#F2EDE2]"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Map Layers</span>
              {ALL_WMS_OVERLAY_OPTIONS.some((o) => forestOverlays[o.key]) && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-semibold tabular-nums ${
                    layersOpen
                      ? "bg-white/20 text-white"
                      : "bg-[#143929] text-white"
                  }`}
                >
                  {
                    ALL_WMS_OVERLAY_OPTIONS.filter(
                      (o) => forestOverlays[o.key]
                    ).length
                  }
                </span>
              )}
            </button>

            {layersOpen && (
              <>
                <div
                  className="fixed inset-0 bg-black/25 z-40 sm:hidden"
                  onClick={() => setLayersOpen(false)}
                />
                <div className="fixed inset-x-3 bottom-3 sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:mt-2 sm:w-96 bg-white border border-stone-200 shadow-2xl sm:shadow-xl rounded-2xl sm:rounded-xl p-4 z-50 space-y-4 max-h-[75dvh] sm:max-h-[80vh] overflow-y-auto">
                <div className="flex items-center justify-between border-b border-stone-100 pb-2 gap-2">
                  <span className="text-xs font-semibold text-stone-900">
                    Forest, Conservation &amp; Boundary Layers
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {ALL_WMS_OVERLAY_OPTIONS.some(
                      (o) => forestOverlays[o.key]
                    ) && (
                      <button
                        type="button"
                        onClick={() =>
                          setForestOverlays({
                            vri_old_growth: false,
                            vri_high_si: false,
                            vri_tall_canopy: false,
                            tap_deferrals: false,
                            ogma_legal: false,
                            bc_parks: false,
                            wha_approved: false,
                            uwr_approved: false,
                            community_watersheds: false,
                            wildfire_recent: false,
                            nr_regions: false,
                            nr_districts: false,
                            tsa_boundaries: false,
                          })
                        }
                        className="text-[11px] font-medium text-[#143929] hover:underline"
                      >
                        Clear all
                      </button>
                    )}
                    <button
                      onClick={() => setLayersOpen(false)}
                      className="text-stone-400 hover:text-stone-700"
                      aria-label="Close layers menu"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* One-Click Citizen Map Presets */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500">
                    Quick Presets
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {CITIZEN_MAP_PRESETS.map((preset) => {
                      const isActive = activePresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyCitizenPreset(preset)}
                          className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors ${
                            isActive
                              ? "bg-[#143929] text-white border-[#143929]"
                              : "bg-[#FAF8F4] text-stone-800 border-[#D8D1C2] hover:bg-[#F2EDE2]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                            <span>{preset.label}</span>
                            {isActive && (
                              <span className="text-[10px] font-medium opacity-85">
                                Active
                              </span>
                            )}
                          </div>
                          <div
                            className={`text-[11px] mt-0.5 ${
                              isActive ? "text-emerald-100" : "text-stone-500"
                            }`}
                          >
                            {preset.subtitle}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Stackable BC-Wide VRI & Protected Area Overlays */}
                <div className="border-t border-stone-100 pt-3 space-y-1.5">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500">
                    Standing Forest &amp; Conservation Layers
                  </div>
                  {FOREST_OVERLAY_OPTIONS.map((opt) => {
                    const isOn = forestOverlays[opt.key];
                    return (
                      <div
                        key={opt.key}
                        className="w-full flex items-center justify-between gap-2 py-1 px-1.5 rounded-md hover:bg-[#FAF8F4] transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setForestOverlays((prev) => ({
                              ...prev,
                              [opt.key]: !prev[opt.key],
                            }))
                          }
                          className="flex-1 flex items-center gap-2 text-left text-xs min-w-0"
                        >
                          {isOn ? (
                            <CheckSquare className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          ) : (
                            <Square className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                          )}
                          <LayerSwatch styleSpec={OVERLAY_STYLE_MAP[opt.key]} />
                          <span
                            className={`truncate ${
                              isOn ? "text-stone-900 font-medium" : "text-stone-600"
                            }`}
                          >
                            {opt.label}
                          </span>
                        </button>
                        <InfoTooltip
                          label={`About ${opt.label}`}
                          title={opt.label}
                          content={opt.description}
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Forestry Planning Boundaries */}
                <div className="border-t border-stone-100 pt-3 space-y-1.5">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500">
                    Forestry Planning Boundaries
                  </div>
                  {PLANNING_BOUNDARY_OPTIONS.map((opt) => {
                    const isOn = forestOverlays[opt.key];
                    return (
                      <div
                        key={opt.key}
                        className="w-full flex items-center justify-between gap-2 py-1 px-1.5 rounded-md hover:bg-[#FAF8F4] transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setForestOverlays((prev) => ({
                              ...prev,
                              [opt.key]: !prev[opt.key],
                            }))
                          }
                          className="flex-1 flex items-center gap-2 text-left text-xs min-w-0"
                        >
                          {isOn ? (
                            <CheckSquare className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          ) : (
                            <Square className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                          )}
                          <LayerSwatch styleSpec={OVERLAY_STYLE_MAP[opt.key]} />
                          <span
                            className={`truncate ${
                              isOn ? "text-stone-900 font-medium" : "text-stone-600"
                            }`}
                          >
                            {opt.label}
                          </span>
                        </button>
                        <InfoTooltip
                          label={`About ${opt.label}`}
                          title={opt.label}
                          content={opt.description}
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Overlay Layer Opacity Control */}
                <div className="border-t border-stone-100 pt-3 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium uppercase tracking-wider text-stone-500">
                      Overlay Opacity
                    </span>
                    <span className="font-semibold text-stone-700 tabular-nums">
                      {Math.round(overlayOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.35}
                    max={1}
                    step={0.05}
                    value={overlayOpacity}
                    onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                    aria-label="Overlay layer opacity"
                    className="w-full accent-[#143929] cursor-pointer h-1.5"
                  />
                </div>
              </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setGuideOpen((g) => !g)}
            className={`w-full sm:w-auto min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              guideOpen
                ? "bg-[#143929] text-white border-[#143929]"
                : "bg-[#F8F5EE] text-stone-800 border-[#D8D1C2] hover:bg-[#F2EDE2]"
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Quick Guide</span>
          </button>
        </div>
      </div>

      {/* Collapsible 4-Step Interactive Quick Guide */}
      {guideOpen && (
        <div className="bg-white border border-[#D8D1C2] rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-serif text-sm font-semibold text-[#11241C]">
                How to Inspect Proposed Logging &amp; Standing Forests
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="text-stone-400 hover:text-stone-700 p-1 rounded"
              aria-label="Close Quick Guide"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="bg-[#F8F5EE] border border-[#E5DFD2] rounded-lg p-3 space-y-1">
              <div className="font-semibold text-[#11241C]">
                1. Pick a Proposal or Click Map
              </div>
              <p className="text-stone-600 leading-relaxed">
                Select any open proposal on the left to zoom to its cutblocks,
                or click any spot in BC to inspect the standing forest.
              </p>
            </div>
            <div className="bg-[#F8F5EE] border border-[#E5DFD2] rounded-lg p-3 space-y-1">
              <div className="font-semibold text-[#11241C]">
                2. Compare Logging Stages
              </div>
              <p className="text-stone-600 leading-relaxed">
                Toggle <em>Proposed</em> (30-day comment window),{" "}
                <em>Pending Permit</em>, <em>Active</em>, and <em>Completed</em>{" "}
                cutblocks in the top bar.
              </p>
            </div>
            <div className="bg-[#F8F5EE] border border-[#E5DFD2] rounded-lg p-3 space-y-1">
              <div className="font-semibold text-[#11241C]">
                3. Overlay Forest &amp; Habitat Maps
              </div>
              <p className="text-stone-600 leading-relaxed">
                Open <em>Map Layers</em> to reveal old growth, fertile big-tree
                sites, wildlife habitat, drinking-water watersheds, and recent
                wildfires.
              </p>
            </div>
            <div className="bg-[#F8F5EE] border border-[#E5DFD2] rounded-lg p-3 space-y-1">
              <div className="font-semibold text-[#11241C]">
                4. Submit an Informed Comment
              </div>
              <p className="text-stone-600 leading-relaxed">
                Use <em>Copy Forest Summary</em> in the right panel and paste it
                into the official BC comment portal before the deadline.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs border-t border-stone-100">
            <div className="flex flex-wrap items-center gap-4">
              <Link
                href="/forest-metrics"
                className="font-medium text-[#143929] hover:underline"
              >
                How old growth &amp; ratings work &rarr;
              </Link>
              <Link
                href="/about"
                className="font-medium text-[#143929] hover:underline"
              >
                Full About &amp; Help guide &rarr;
              </Link>
            </div>
            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="text-stone-500 hover:text-stone-800 font-medium"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Sticky Mobile Pane Switcher */}
      <div className="grid grid-cols-3 gap-1 bg-white border border-[#D8D1C2] p-1 rounded-lg lg:hidden sticky top-[60px] z-30">
        <button
          type="button"
          onClick={() => setMobilePane("map")}
          className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-colors ${
            mobilePane === "map"
              ? "bg-[#143929] text-white shadow-sm"
              : "text-stone-600 hover:text-stone-900"
          }`}
        >
          <MapIcon className="w-3.5 h-3.5 shrink-0" />
          <span>Map</span>
        </button>
        <button
          type="button"
          onClick={() => setMobilePane("proposals")}
          className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-colors ${
            mobilePane === "proposals"
              ? "bg-[#143929] text-white shadow-sm"
              : "text-stone-600 hover:text-stone-900"
          }`}
        >
          <List className="w-3.5 h-3.5 shrink-0" />
          <span>Proposals</span>
          <span
            className={`text-[10px] px-1.5 py-0.2 rounded-full tabular-nums ${
              mobilePane === "proposals"
                ? "bg-white/20 text-white"
                : "bg-[#F2EDE2] text-stone-700"
            }`}
          >
            {filteredFomProjects.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobilePane("details")}
          className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-colors ${
            mobilePane === "details"
              ? "bg-[#143929] text-white shadow-sm"
              : "text-stone-600 hover:text-stone-900"
          }`}
        >
          <FileText className="w-3.5 h-3.5 shrink-0" />
          <span>Details</span>
          {(inspectResult || inspectLoading) && (
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                inspectLoading
                  ? "bg-amber-400 animate-pulse"
                  : mobilePane === "details"
                  ? "bg-emerald-300"
                  : "bg-emerald-600"
              }`}
            />
          )}
        </button>
      </div>

      {/* ===================================================================
          3-PANE WORKSPACE: LIVE BC FOM FEED | BC-WIDE MAP | LIVE INSPECTOR
         =================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)_340px] gap-4">
        {/* LEFT PANE: Open Logging Proposals */}
        <aside
          className={`${
            mobilePane === "proposals" ? "flex" : "hidden"
          } lg:flex bg-white border border-[#D8D1C2] rounded-lg flex-col h-[70dvh] min-h-[440px] lg:h-[680px] overflow-hidden`}
        >
          <div className="px-4 py-3 border-b border-[#E3DDD0] bg-[#F4F0E6]/85 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-1.5">
                <h2 className="font-serif text-sm font-semibold text-[#11241C]">
                  Open Logging Proposals
                </h2>
                <InfoTooltip
                  label="About Open Logging Proposals"
                  title="30-Day Public Review"
                  content="Forestry companies must post proposed cutblocks for 30 days of public comment before requesting a logging permit. Open proposals are pre-assessed across up to 5 representative cutblocks so you can sort by sensitivity immediately; click any proposal for full details."
                  href="/about"
                  linkText="How to comment →"
                />
              </div>
              <span className="text-xs text-stone-500 tabular-nums">
                {filteredFomProjects.length} shown
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={fomSearch}
                onChange={(e) => setFomSearch(e.target.value)}
                placeholder="Search by district, company, or ID..."
                className="w-full bg-white text-xs text-stone-800 pl-8 pr-3 py-1.5 rounded-lg border border-stone-200 focus:outline-none focus:border-emerald-700"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setFomOnlyOpen(true);
                    setClosingSoonOnly(false);
                  }}
                  className={`px-2 py-0.5 rounded font-medium ${
                    fomOnlyOpen && !closingSoonOnly
                      ? "bg-sky-100 text-sky-900"
                      : "text-stone-500 hover:text-stone-800"
                  }`}
                >
                  Open
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFomOnlyOpen(true);
                    setClosingSoonOnly((v) => !v);
                  }}
                  className={`px-2 py-0.5 rounded font-medium tabular-nums ${
                    closingSoonOnly
                      ? "bg-amber-100 text-amber-950 border border-amber-300"
                      : "text-stone-500 hover:text-stone-800"
                  }`}
                >
                  Closing ≤7d ({closingSoonCount})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFomOnlyOpen(false);
                    setClosingSoonOnly(false);
                  }}
                  className={`px-2 py-0.5 rounded font-medium ${
                    !fomOnlyOpen && !closingSoonOnly
                      ? "bg-stone-200 text-stone-900"
                      : "text-stone-500 hover:text-stone-800"
                  }`}
                >
                  All
                </button>
              </div>

              <select
                aria-label="Sort proposals"
                value={fomSort}
                onChange={(e) =>
                  setFomSort(
                    e.target.value as
                      | "risk"
                      | "deadline"
                      | "size_desc"
                      | "size_asc"
                  )
                }
                className="bg-white text-stone-700 text-[11px] font-medium px-2 py-0.5 rounded border border-stone-200 focus:outline-none focus:border-emerald-700"
              >
                <option value="risk">Sort: Highest Sensitivity</option>
                <option value="deadline">Sort: Soonest Deadline</option>
                <option value="size_desc">Sort: Largest Area (ha)</option>
                <option value="size_asc">Sort: Smallest Area (ha)</option>
              </select>
            </div>

            {/* Ecological Risk Filter Chips */}
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              <button
                onClick={() => setRiskFilter("ALL")}
                className={`px-2 py-0.5 rounded-full text-[10px] font-medium border transition-colors ${
                  riskFilter === "ALL"
                    ? "bg-stone-800 text-white border-stone-800"
                    : "bg-white text-stone-600 border-stone-200 hover:bg-stone-50"
                }`}
              >
                All ({baseFomProjects.length})
              </button>
              {(
                ["very_high", "high", "moderate", "low"] as EcologicalRiskCategory[]
              ).map((cat) => {
                const style = RISK_BADGE_STYLES[cat];
                const count = riskCounts[cat];
                const isActive = riskFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setRiskFilter(cat)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] border transition-all ${
                      isActive
                        ? `${style.badgeClass} ring-2 ring-stone-700/70 font-semibold shadow-sm`
                        : "bg-white text-stone-500 border-stone-200 font-medium hover:bg-stone-50 hover:text-stone-800"
                    }`}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: style.dotColor }}
                    />
                    <span>
                      {style.shortLabel} ({count})
                    </span>
                  </button>
                );
              })}
              <InfoTooltip
                label="About Sensitivity Categories"
                title="Sensitivity Filter"
                content="Ratings group proposals by old-growth age, soil productivity, parks, legally protected old growth, wildlife habitat, winter ranges, and drinking-water watersheds."
                href="/forest-metrics#risk-methodology"
                linkText="Rating rules →"
              />
            </div>
            {nearLocation && (
              <div className="flex items-center justify-between gap-2 bg-emerald-50/80 border border-emerald-200 rounded-lg px-2.5 py-1.5 text-[11px] text-emerald-950">
                <div className="flex items-center gap-1 min-w-0">
                  <MapPin className="w-3 h-3 text-emerald-700 shrink-0" />
                  <span className="truncate font-medium">
                    Near {nearLocation.label}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {[25, 50, 100].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() =>
                        setNearLocation((prev) =>
                          prev ? { ...prev, radiusKm: r } : prev
                        )
                      }
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        nearLocation.radiusKm === r
                          ? "bg-[#143929] text-white"
                          : "bg-white text-emerald-900 border border-emerald-200"
                      }`}
                    >
                      {r}km
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setNearLocation(null);
                      setPlaceQuery("");
                    }}
                    aria-label="Clear location filter"
                    className="text-emerald-700 hover:text-emerald-950 ml-0.5"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}
            {fomSource && (
              <div className="flex items-center justify-between gap-2 text-[10px] text-stone-500">
                <span>
                  Pre-assessed ·{" "}
                  {
                    baseFomProjects.filter(
                      (p) => (p.riskAssessment?.rank ?? 0) > 0
                    ).length
                  }
                  /{baseFomProjects.length} scored
                  {preassessedAt
                    ? ` · Updated ${(() => {
                        const ms = Date.now() - Date.parse(preassessedAt);
                        if (!Number.isFinite(ms) || ms < 0) return "";
                        const mins = Math.floor(ms / 60000);
                        if (mins < 2) return "just now";
                        if (mins < 60) return `${mins}m ago`;
                        const hrs = Math.floor(mins / 60);
                        if (hrs < 24) return `${hrs}h ago`;
                        return new Date(preassessedAt).toLocaleDateString(
                          "en-CA",
                          {
                            month: "short",
                            day: "numeric",
                          }
                        );
                      })()}`
                    : ""}
                </span>
                <button
                  type="button"
                  onClick={() => fetchFomProjects(true)}
                  disabled={fomLoading}
                  title="Refresh proposals list"
                  aria-label="Refresh proposals list"
                  className="inline-flex items-center gap-1 text-stone-500 hover:text-[#143929] disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-2.5 h-2.5 ${fomLoading ? "animate-spin" : ""}`}
                  />
                </button>
              </div>
            )}
          </div>

          <div className="divide-y divide-stone-100 overflow-y-auto flex-1">
            {fomLoading ? (
              <div className="p-4 space-y-3">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-16 rounded-lg bg-[#FAF8F4] animate-pulse border border-stone-100"
                  />
                ))}
              </div>
            ) : fomError ? (
              <div className="p-4 text-xs text-stone-600 space-y-2">
                <p>{fomError}</p>
                <button
                  onClick={() => fetchFomProjects(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF8F4] border border-stone-300 text-stone-800 font-medium hover:bg-stone-100"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              </div>
            ) : filteredFomProjects.length === 0 ? (
              <div className="p-4 text-xs text-stone-500">
                No matching FOM proposals found. Try clearing your filter or
                switching to &ldquo;All Listed&rdquo;.
              </div>
            ) : (
              filteredFomProjects.slice(0, 250).map((proj) => {
                const isSelected = selectedFomProject?.fomId === proj.fomId;
                const deadline = getDaysRemaining(
                  proj.commentCloseDate,
                  proj.workflowState
                );
                const riskCat = proj.riskAssessment?.category || "unassessed";
                const riskStyle = RISK_BADGE_STYLES[riskCat];
                const agePreview = proj.forestPreview?.standAgeYears;
                const siPreview = proj.forestPreview?.siteIndexMeters;

                return (
                  <button
                    key={proj.fomId}
                    onClick={() => handleSelectFomProject(proj)}
                    className={`w-full text-left px-4 py-3 transition-colors border-l-[3px] ${
                      isSelected
                        ? "bg-[#F2EFE4] border-l-[#1B4332]"
                        : "bg-white hover:bg-[#F9F6EF] border-l-transparent"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium text-stone-900 leading-snug">
                        {proj.name}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <span
                        title={
                          (proj.blockCount ?? 0) > 1 && riskCat !== "unassessed"
                            ? "Peak sensitivity found across up to 5 sampled cutblocks in this multi-block proposal"
                            : undefined
                        }
                        className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${riskStyle.badgeClass}`}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: riskStyle.dotColor }}
                        />
                        {(proj.blockCount ?? 0) > 1 && riskCat !== "unassessed"
                          ? `Peak: ${riskStyle.shortLabel}`
                          : riskStyle.shortLabel}
                      </span>
                      <span
                        className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${
                          deadline.isOpen
                            ? "bg-sky-50 text-sky-800 border-sky-200"
                            : "bg-stone-100 text-stone-600 border-stone-200"
                        }`}
                      >
                        {deadline.pillText}
                      </span>
                    </div>

                    <div className="text-xs text-stone-500 mt-1.5 truncate">
                      {proj.district}
                      {proj.totalPlannedHa
                        ? ` · ${proj.totalPlannedHa.toLocaleString()} ha${
                            (proj.blockCount ?? 0) > 1 ? " total" : ""
                          }`
                        : fomSort === "size_desc" || fomSort === "size_asc"
                        ? " · Area N/A"
                        : ""}
                      {proj.blockCount ? ` · ${proj.blockCount} blocks` : ""}
                      {nearLocation && proj.center
                        ? ` · ${Math.round(
                            haversineKm(
                              nearLocation.lng,
                              nearLocation.lat,
                              proj.center[0],
                              proj.center[1]
                            )
                          )} km away`
                        : ""}
                    </div>

                    <div className="text-[11px] text-stone-700 mt-0.5 truncate">
                      {agePreview !== null && agePreview !== undefined
                        ? `${agePreview} yrs${siPreview ? ` · Productivity ${siPreview}m` : ""} · `
                        : ""}
                      {proj.fspHolder}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* CENTER PANE: BC-Wide Live Map */}
        <div
          className={`${
            mobilePane === "map" ? "block" : "hidden"
          } lg:block relative h-[62dvh] min-h-[420px] lg:h-[680px] rounded-lg overflow-hidden border border-[#CFC8B8] bg-[#EFECE2]`}
        >
          <div ref={mapContainerRef} className="w-full h-full" />

          {showVriZoomHint && (
            <div className="absolute top-3 left-3 bg-[#FAF8F2]/95 backdrop-blur-sm border border-[#DDD7C9] rounded-lg px-3 py-1.5 text-xs text-stone-700 shadow-sm pointer-events-none">
              Zoom in closer to see detailed forest stand layers
            </div>
          )}

          {/* Dynamic, Collapsible Active Map Legend */}
          <div
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            className={`absolute right-3 z-20 max-w-[calc(100%-24px)] sm:max-w-[275px] bg-[#FAF8F2]/95 backdrop-blur-sm border border-[#D8D1C2] rounded-lg shadow-md text-[11px] text-stone-700 pointer-events-auto overflow-hidden transition-all ${
              (inspectResult || inspectLoading) && !mobileBannerDismissed
                ? "bottom-[84px] lg:bottom-3"
                : "bottom-3"
            }`}
          >
            <button
              type="button"
              onClick={() => setLegendOpen((o) => !o)}
              className="w-full flex items-center justify-between gap-3 px-3 py-1.5 bg-[#F4F0E6]/90 hover:bg-[#ECE6D8] transition-colors text-left"
            >
              <span className="font-semibold text-[#11241C] flex items-center gap-1.5">
                <Layers className="w-3 h-3 text-[#143929]" />
                <span>Map Legend</span>
                {ALL_WMS_OVERLAY_OPTIONS.some((o) => forestOverlays[o.key]) && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#143929] text-white text-[10px] font-semibold tabular-nums">
                    +
                    {
                      ALL_WMS_OVERLAY_OPTIONS.filter(
                        (o) => forestOverlays[o.key]
                      ).length
                    }
                  </span>
                )}
              </span>
              {legendOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-stone-500 shrink-0" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5 text-stone-500 shrink-0" />
              )}
            </button>

            {legendOpen && (
              <div className="px-3 py-2 space-y-2.5 max-h-[290px] overflow-y-auto">
                {/* Cutblock Lifecycle */}
                <div className="space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                    Cutblock Lifecycle
                  </div>
                  <div className="grid grid-cols-2 gap-x-2.5 gap-y-1">
                    {(
                      [
                        { stage: "fom_proposed", label: "Proposed" },
                        { stage: "ften_pending", label: "Pending" },
                        { stage: "ften_active", label: "Active" },
                        { stage: "completed", label: "Completed" },
                      ] as Array<{ stage: CutblockStage; label: string }>
                    ).map((item) => (
                      <div
                        key={item.stage}
                        className={`inline-flex items-center gap-1.5 ${
                          stageVisibility[item.stage]
                            ? "text-stone-800 font-medium"
                            : "text-stone-400 line-through"
                        }`}
                      >
                        <LayerSwatch
                          styleSpec={CUTBLOCK_STAGE_STYLE_MAP[item.stage]}
                        />
                        <span>{item.label}</span>
                      </div>
                    ))}
                  </div>
                  {stageVisibility.fom_proposed && (
                    <div className="text-[10px] text-stone-500 pt-0.5">
                      Pins &amp; clusters mark open proposals colored by
                      sensitivity.
                    </div>
                  )}
                </div>

                {/* Active Map Layers */}
                {ALL_WMS_OVERLAY_OPTIONS.some((o) => forestOverlays[o.key]) && (
                  <div className="border-t border-[#E5DFD2] pt-2 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                        Active Map Layers
                      </span>
                      <span className="text-[10px] text-stone-500 tabular-nums">
                        {Math.round(overlayOpacity * 100)}%
                      </span>
                    </div>
                    <div className="space-y-1">
                      {ALL_WMS_OVERLAY_OPTIONS.filter(
                        (opt) => forestOverlays[opt.key]
                      ).map((opt) => (
                        <div
                          key={opt.key}
                          className="flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <LayerSwatch
                              styleSpec={OVERLAY_STYLE_MAP[opt.key]}
                            />
                            <span className="truncate text-stone-800 font-medium">
                              {opt.label}
                            </span>
                            {opt.isVri && mapZoom < 9.5 && (
                              <span
                                title="Zoom in closer (z9.5+) to view detailed forest inventory stands"
                                className="px-1 py-0.2 rounded bg-amber-100 text-amber-800 text-[9px] font-medium shrink-0"
                              >
                                z9.5+
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setForestOverlays((prev) => ({
                                ...prev,
                                [opt.key]: false,
                              }))
                            }
                            aria-label={`Hide ${opt.label}`}
                            className="text-stone-400 hover:text-stone-700 shrink-0"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <input
                      type="range"
                      min={0.35}
                      max={1}
                      step={0.05}
                      value={overlayOpacity}
                      onChange={(e) =>
                        setOverlayOpacity(Number(e.target.value))
                      }
                      aria-label="Active overlay opacity"
                      className="w-full accent-[#143929] cursor-pointer h-1"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Mobile Floating Inspection Preview Bar */}
          {(inspectLoading || inspectResult) && !mobileBannerDismissed && (
            <div
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              className="lg:hidden absolute bottom-3 inset-x-3 z-20 bg-white/95 backdrop-blur-sm border border-[#DDD7C9] rounded-xl shadow-lg px-3 py-2.5 flex items-center justify-between gap-2 pointer-events-auto"
            >
              {inspectLoading ? (
                <div className="flex items-center gap-2 text-xs text-stone-700 font-medium">
                  <Loader2 className="w-4 h-4 text-[#143929] animate-spin shrink-0" />
                  <span>Inspecting forest records...</span>
                </div>
              ) : inspectResult ? (
                <>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            RISK_BADGE_STYLES[
                              inspectResult.riskAssessment?.category ||
                                "unassessed"
                            ].dotColor,
                        }}
                      />
                      <span className="text-[11px] font-semibold text-stone-900 truncate">
                        {
                          RISK_BADGE_STYLES[
                            inspectResult.riskAssessment?.category ||
                              "unassessed"
                          ].shortLabel
                        }
                        {inspectResult.forest?.standAgeYears
                          ? ` · ${inspectResult.forest.standAgeYears} yrs`
                          : ""}
                      </span>
                    </div>
                    <div className="text-xs text-stone-600 truncate mt-0.5">
                      {selectedFomProject?.name ||
                        activeCutblock?.name ||
                        (inspectResult.forest?.dominantSpecies
                          ? `Standing Forest (${inspectResult.forest.dominantSpecies})`
                          : `${inspectResult.coordinates[1].toFixed(3)}, ${inspectResult.coordinates[0].toFixed(3)}`)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setMobilePane("details")}
                      className="px-2.5 py-1.5 rounded-lg bg-[#143929] text-white text-xs font-semibold hover:bg-[#1D523B] transition-colors"
                    >
                      Full Details &rarr;
                    </button>
                    <button
                      type="button"
                      onClick={() => setMobileBannerDismissed(true)}
                      aria-label="Dismiss preview"
                      className="p-1 text-stone-400 hover:text-stone-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          )}
        </div>

        {/* RIGHT PANE: Live Cutblock + Standing Forest Properties Inspector */}
        <aside
          className={`${
            mobilePane === "details" ? "flex" : "hidden"
          } lg:flex bg-white border border-[#D8D1C2] rounded-lg p-4 sm:p-5 min-h-[420px] lg:h-[680px] overflow-y-auto flex-col justify-between`}
        >
          <div className="lg:hidden mb-3 pb-2 border-b border-stone-100 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setMobilePane("map")}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#143929] hover:underline"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Back to Map</span>
            </button>
            <button
              type="button"
              onClick={() => setMobilePane("proposals")}
              className="text-xs font-medium text-stone-500 hover:text-stone-800"
            >
              Browse Proposals &rarr;
            </button>
          </div>
          {inspectLoading ? (
            <div className="flex flex-col items-center justify-center flex-1 text-center py-12 space-y-2.5">
              <Loader2 className="w-5 h-5 text-emerald-800 animate-spin" />
              <div className="text-xs font-medium text-stone-700">
                Checking live BC Government forest records...
              </div>
            </div>
          ) : !inspectResult ? (
            <div className="flex flex-col items-center justify-center flex-1 text-center py-10 px-3 space-y-4">
              <div className="space-y-1.5">
                <div className="font-serif text-base font-semibold text-[#11241C]">
                  Select a proposal or click the map
                </div>
                <p className="text-xs text-stone-500 leading-relaxed">
                  Select an open proposal on the left or click anywhere on the
                  map to see logging plans and standing forest details.
                </p>
              </div>
              <ul className="w-full text-left text-[11px] text-stone-600 bg-[#F8F5EE] border border-[#E5DFD2] rounded-lg p-3 space-y-1.5">
                <li>
                  • <strong>Blue blocks:</strong> Proposed for 30-day public
                  comment
                </li>
                <li>
                  • <strong>Amber / Orange:</strong> Pending permits or active
                  logging
                </li>
                <li>
                  • <strong>Map Layers:</strong> Turn on old growth, wildlife
                  habitat, drinking water, or wildfire overlays
                </li>
              </ul>
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#143929] hover:underline"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>Open 4-Step Quick Guide</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Section 1: Cutblock / Proposal Record */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-xs font-semibold ${
                      activeCutblock
                        ? getStageBadgeStyle(activeCutblock.stage)
                        : "text-stone-500"
                    }`}
                  >
                    {activeCutblock
                      ? activeCutblock.stageLabel
                      : "No Cutblock Recorded"}
                    {activeCutblock && inspectResult.matchType === "nearby"
                      ? " (Nearby edge)"
                      : ""}
                  </span>

                  {inspectResult.allOverlappingCutblocks.length > 1 && (
                    <div className="inline-flex items-center gap-1 text-[11px] bg-[#FAF8F4] border border-stone-200 rounded-md px-1.5 py-0.5">
                      <button
                        onClick={() =>
                          setOverlapIndex((i) => Math.max(0, i - 1))
                        }
                        disabled={overlapIndex === 0}
                        className="disabled:opacity-30 text-stone-700"
                        aria-label="Previous overlapping cutblock"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-stone-700 font-medium">
                        {overlapIndex + 1} of{" "}
                        {inspectResult.allOverlappingCutblocks.length}
                      </span>
                      <button
                        onClick={() =>
                          setOverlapIndex((i) =>
                            Math.min(
                              inspectResult.allOverlappingCutblocks.length - 1,
                              i + 1
                            )
                          )
                        }
                        disabled={
                          overlapIndex >=
                          inspectResult.allOverlappingCutblocks.length - 1
                        }
                        className="disabled:opacity-30 text-stone-700"
                        aria-label="Next overlapping cutblock"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {activeCutblock ? (
                  <>
                    <h2 className="text-base font-semibold text-stone-900 mt-1 leading-snug">
                      {activeCutblock.name}
                    </h2>

                    {/* 4-Stage Logging Lifecycle Progress Bar */}
                    {(() => {
                      const activeStepIdx = LOGGING_LIFECYCLE_STEPS.findIndex(
                        (s) => s.stage === activeCutblock.stage
                      );
                      const guidance = getLifecycleStageGuidance(
                        activeCutblock.stage,
                        activeCommentDeadline.isOpen
                      );
                      return (
                        <div className="mt-2.5 bg-[#FAF8F4] border border-[#E5DFD2] rounded-lg p-2.5 space-y-1.5">
                          <div className="grid grid-cols-4 gap-1">
                            {LOGGING_LIFECYCLE_STEPS.map((step, idx) => {
                              const isCurrent = idx === activeStepIdx;
                              const isPast =
                                activeStepIdx >= 0 && idx < activeStepIdx;
                              return (
                                <div
                                  key={step.stage}
                                  className={`rounded px-1.5 py-1 text-center border ${
                                    isCurrent
                                      ? "bg-[#143929] text-white border-[#143929]"
                                      : isPast
                                      ? "bg-[#ECE7DA] text-stone-700 border-[#D8D1C2]"
                                      : "bg-white text-stone-400 border-stone-200"
                                  }`}
                                >
                                  <div className="text-[10px] font-semibold leading-tight truncate">
                                    {step.label}
                                  </div>
                                  <div
                                    className={`text-[9px] leading-tight truncate mt-0.5 ${
                                      isCurrent
                                        ? "text-emerald-100"
                                        : isPast
                                        ? "text-stone-500"
                                        : "text-stone-400"
                                    }`}
                                  >
                                    {step.sublabel}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          <p className="text-[11px] text-stone-600 leading-snug">
                            {guidance}
                          </p>
                        </div>
                      );
                    })()}

                    {/* Pinpoint Stand & Multi-Block Selector */}
                    <div className="mt-2.5 space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            mapRef.current?.flyTo({
                              center: inspectResult.coordinates,
                              zoom: 13.5,
                              duration: 900,
                            });
                            if (
                              typeof window !== "undefined" &&
                              window.innerWidth < 1024
                            ) {
                              setMobilePane("map");
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F4F1E8] hover:bg-[#EAE4D4] text-[#143929] border border-[#D8D1C2] text-[11px] font-medium transition-colors"
                        >
                          <MapPin className="w-3 h-3" />
                          <span>Zoom to This Stand</span>
                        </button>
                        {activeFomBounds && activeFomBlocks.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              mapRef.current?.fitBounds(
                                [
                                  [activeFomBounds[0], activeFomBounds[1]],
                                  [activeFomBounds[2], activeFomBounds[3]],
                                ],
                                { padding: 60, maxZoom: 13.5, duration: 900 }
                              );
                              if (
                                typeof window !== "undefined" &&
                                window.innerWidth < 1024
                              ) {
                                setMobilePane("map");
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-stone-50 text-stone-700 border border-stone-200 text-[11px] font-medium transition-colors"
                          >
                            <span>Show All {activeFomBlocks.length} Blocks</span>
                          </button>
                        )}
                      </div>

                      {activeFomBlocks.length > 1 && (
                        <div className="space-y-1">
                          <label
                            htmlFor="fom-block-picker"
                            className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500"
                          >
                            Jump to Cutblock ({activeFomBlocks.length} in
                            proposal)
                          </label>
                          <select
                            id="fom-block-picker"
                            value={selectedBlockId}
                            onChange={(e) => {
                              const blk = activeFomBlocks.find(
                                (b) => b.id === e.target.value
                              );
                              if (!blk) return;
                              setSelectedBlockId(blk.id);
                              if (blk.bounds) {
                                mapRef.current?.fitBounds(
                                  [
                                    [blk.bounds[0], blk.bounds[1]],
                                    [blk.bounds[2], blk.bounds[3]],
                                  ],
                                  { padding: 90, maxZoom: 13.8, duration: 900 }
                                );
                              } else {
                                mapRef.current?.flyTo({
                                  center: blk.point,
                                  zoom: 13.5,
                                  duration: 900,
                                });
                              }
                              void runLiveInspect(
                                blk.point[0],
                                blk.point[1],
                                true
                              );
                            }}
                            className="w-full bg-white text-stone-800 text-xs px-2.5 py-1.5 rounded-md border border-[#D8D1C2] focus:outline-none focus:border-emerald-700"
                          >
                            {activeFomBlocks.map((blk) => (
                              <option key={blk.id} value={blk.id}>
                                {blk.name} ({blk.areaHa.toLocaleString()} ha)
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    <div className="mt-3 divide-y divide-stone-100 text-xs">
                      {(activeCutblock.licensee ||
                        selectedFomProject?.fspHolder) && (
                        <div className="py-2 flex justify-between gap-3">
                          <span className="text-stone-500 shrink-0">
                            Licensee / Holder
                          </span>
                          <span className="text-stone-900 font-medium text-right">
                            {activeCutblock.licensee ||
                              selectedFomProject?.fspHolder}
                          </span>
                        </div>
                      )}
                      {(activeCutblock.district ||
                        selectedFomProject?.district) && (
                        <div className="py-2 flex justify-between gap-3">
                          <span className="text-stone-500 shrink-0">
                            Resource District
                          </span>
                          <span className="text-stone-900 text-right">
                            {activeCutblock.district ||
                              selectedFomProject?.district}
                          </span>
                        </div>
                      )}
                      {activeCutblock.areaHa !== undefined && (
                        <div className="py-2 flex justify-between gap-3">
                          <span className="text-stone-500 shrink-0">
                            {(selectedFomProject?.blockCount ?? 0) > 1
                              ? "This Cutblock Area"
                              : "Cutblock Area"}
                          </span>
                          <span className="text-stone-900 font-medium text-right">
                            {activeCutblock.areaHa.toLocaleString()} ha (
                            {(activeCutblock.areaHa * 2.471).toFixed(0)} acres)
                          </span>
                        </div>
                      )}
                      {selectedFomProject?.totalPlannedHa !== undefined &&
                        (selectedFomProject.blockCount ?? 0) > 1 && (
                          <div className="py-2 flex justify-between gap-3">
                            <span className="text-stone-500 shrink-0">
                              Full Proposal Total
                            </span>
                            <span className="text-stone-900 font-medium text-right">
                              {selectedFomProject.totalPlannedHa.toLocaleString()}{" "}
                              ha ({selectedFomProject.blockCount} blocks)
                            </span>
                          </div>
                        )}
                      {activeCutblock.harvestYear && (
                        <div className="py-2 flex justify-between gap-3">
                          <span className="text-stone-500 shrink-0">
                            Harvest Year
                          </span>
                          <span className="text-stone-900 font-medium text-right">
                            {activeCutblock.harvestYear}
                          </span>
                        </div>
                      )}
                    </div>

                    {activeCommentDates && (
                      <div className="mt-3 bg-sky-50 border border-sky-200 rounded-lg p-3 space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-sky-900">
                            Public Comment Window
                          </span>
                          <span className="font-medium text-sky-800">
                            {activeCommentDeadline.detailText}
                          </span>
                        </div>
                        <div className="text-xs text-sky-900/80">
                          {formatShortDateRange(
                            activeCutblock.commentOpenDate ||
                              selectedFomProject?.commentOpenDate,
                            activeCutblock.commentCloseDate ||
                              selectedFomProject?.commentCloseDate
                          )}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-stone-600 mt-1">
                    No logging cutblock or permit recorded at{" "}
                    {inspectResult.coordinates[1].toFixed(4)}°N,{" "}
                    {inspectResult.coordinates[0].toFixed(4)}°W.
                  </p>
                )}
              </div>

              {/* Section 1A: Partial Query or Wildfire Warnings */}
              {inspectResult.queryHealth?.failedLayers?.length > 0 && (
                <div className="rounded-lg border border-amber-300 bg-amber-50/90 px-3 py-2.5 text-xs text-amber-950 flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">
                        Incomplete Check ({inspectResult.queryHealth.succeededLayers.length} of{" "}
                        {inspectResult.queryHealth.totalLayers} government map layers responded)
                      </div>
                      <div className="text-[11px] text-amber-900/90 mt-0.5">
                        Temporarily unavailable: {inspectResult.queryHealth.failedLayers.join(", ")}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      runLiveInspect(
                        inspectResult.coordinates[0],
                        inspectResult.coordinates[1]
                      )
                    }
                    className="text-[11px] font-semibold underline shrink-0"
                  >
                    Retry
                  </button>
                </div>
              )}

              {inspectResult.designations.recentWildfire && (
                <div className="rounded-lg border border-orange-300 bg-orange-50/90 px-3 py-2.5 text-xs text-orange-950 flex items-start gap-2">
                  <Flame className="w-4 h-4 text-orange-700 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">
                      Wildfire Area Overlap ({inspectResult.designations.recentWildfire.fireYear}
                      {inspectResult.designations.recentWildfire.fireNumber
                        ? ` · Fire #${inspectResult.designations.recentWildfire.fireNumber}`
                        : ""}
                      {inspectResult.designations.recentWildfire.burnSeverity
                        ? ` · ${inspectResult.designations.recentWildfire.burnSeverity} severity`
                        : inspectResult.designations.recentWildfire.postDatesVri
                        ? " · Severity unmapped"
                        : ""}
                      )
                    </div>
                    <div className="text-[11px] text-orange-900/90 mt-0.5">
                      {!inspectResult.designations.recentWildfire.postDatesVri
                        ? "Past wildfire mapped here prior to the current forest survey."
                        : inspectResult.designations.recentWildfire.burnSeverity === "Low" ||
                          inspectResult.designations.recentWildfire.burnSeverity === "Unburned"
                        ? "Mapped as low-intensity or unburned surface fire—canopy trees often survive, so intact forest age is retained. Check Satellite view to confirm."
                        : inspectResult.designations.recentWildfire.burnSeverity === "High" ||
                          inspectResult.designations.recentWildfire.burnSeverity === "Medium"
                        ? "Mapped as moderate-to-high burn severity after the last forest survey—canopy mortality is likely. Switch to Satellite view to check for post-fire salvage logging."
                        : "This area burned after the last forest survey (burn severity unmapped), so recorded tree ages may pre-date the fire. Switch to Satellite view to check for post-fire salvage logging."}
                    </div>
                  </div>
                </div>
              )}

              {/* Section 1B: Old-Growth & Habitat Sensitivity Card */}
              {(() => {
                const risk =
                  inspectResult.riskAssessment || createUnassessedRisk();
                const style = RISK_BADGE_STYLES[risk.category];
                const ps = inspectResult.projectScreening;
                return (
                  <div
                    className={`rounded-lg border p-3.5 space-y-2 ${style.cardClass}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: style.dotColor }}
                        />
                        <span>
                          {ps && ps.totalBlocks > 1 && risk.category !== "unassessed"
                            ? `Peak: ${risk.label}`
                            : risk.label}
                        </span>
                        <InfoTooltip
                          label="About Sensitivity Rating"
                          title="BC Forestry Watch Sensitivity Screening Methods (v2.1)"
                          content="Screening method combining tree age, growing productivity, ecosystem rarity, parks, protected old growth, wildlife habitat, winter ranges, drinking-water watersheds, and burn-severity-checked wildfires. Lower sensitivity does not mean zero impact."
                          href="/forest-metrics#risk-methodology"
                          linkText="See full rating table →"
                        />
                      </div>
                      <span className="text-[10px] opacity-75">
                        {risk.assessmentScope === "multi_block_screening"
                          ? "Multi-block check"
                          : risk.assessmentScope === "full_inspection"
                          ? "Full check"
                          : risk.assessmentScope === "centroid_screening"
                          ? "Quick preview"
                          : "Unassessed"}{" "}
                        · Methods {risk.methodologyVersion || "v2.1"}
                      </span>
                    </div>

                    {ps && ps.totalBlocks > 1 && (
                      <div className="text-[11px] bg-white/60 rounded px-2.5 py-1.5 border border-black/10 space-y-0.5">
                        <div className="font-medium">
                          Sampled {ps.sampledBlocks} of {ps.totalBlocks} cutblocks
                          {ps.minStandAge !== null && ps.maxStandAge !== null
                            ? ` · tree ages ${ps.minStandAge}–${ps.maxStandAge} yrs`
                            : ""}
                        </div>
                        <div className="text-[10px] opacity-85">
                          Breakdown:{" "}
                          {(
                            [
                              ["very_high", "Very High"],
                              ["high", "High"],
                              ["moderate", "Moderate"],
                              ["low", "Lower"],
                            ] as const
                          )
                            .filter(([k]) => (ps.categoryCounts?.[k] ?? 0) > 0)
                            .map(
                              ([k, lbl]) => `${ps.categoryCounts[k]} ${lbl}`
                            )
                            .join(" · ") || "Assessed"}
                          {" — "}showing highest-sensitivity block; select or click
                          any block to rate it individually.
                        </div>
                      </div>
                    )}

                    <ul className="list-disc pl-4 space-y-1 text-xs leading-snug">
                      {risk.reasons.map((reason, idx) => (
                        <li key={idx}>{reason}</li>
                      ))}
                    </ul>

                    <div className="pt-1.5 text-[10px] leading-relaxed opacity-85 border-t border-black/10 space-y-0.5">
                      <div>
                        <strong>Checked automatically:</strong> Tree age &amp; productivity, ecosystem rarity, parks, legally protected old growth, 2021 deferral recommendations, wildlife habitat, winter ranges, drinking-water watersheds, and burn-severity-checked wildfires.
                      </div>
                      <div>
                        <strong>Not checked here:</strong> Harvest method (clearcut vs. partial retention or fuel-mitigation thinning), fish-bearing streams, landslide risk, watershed clearcut totals (ECA), Indigenous cultural sites, and private forest land.{" "}
                        <Link
                          href="/forest-metrics#risk-methodology"
                          className="underline font-medium"
                        >
                          How ratings work &rarr;
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Section 2: Standing Forest Properties (Live VRI) */}
              <div className="border-t border-stone-200 pt-4 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Standing Forest Properties
                </h3>

                {inspectResult.forest.hasInventory ? (
                  <>
                    {(() => {
                      const plainSummary = buildPlainEnglishStandSummary(
                        inspectResult.forest,
                        inspectResult.designations
                      );
                      if (!plainSummary) return null;
                      return (
                        <div className="bg-[#F4F1E8] border border-[#DCD5C5] rounded-md px-3 py-2.5 text-xs text-stone-800 leading-relaxed">
                          <span className="font-semibold text-[#11241C]">
                            In plain English:{" "}
                          </span>
                          <span>{plainSummary}</span>
                        </div>
                      );
                    })()}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="bg-[#F8F5EE] border border-[#E5DFD2] border-l-2 border-l-[#2D624B]/60 rounded-lg p-3">
                        <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                          <span>Stand Age</span>
                          <InfoTooltip
                            label="About Stand Age"
                            title="Stand Age & Old Growth"
                            content="Estimated age of the main tree canopy, projected from the last survey year. BC defines old growth at 250+ years in wet coastal/mountain forests and 140+ years in drier interior/northern forests."
                            href="/forest-metrics"
                          />
                        </div>
                        <div className="text-base font-semibold text-stone-900 mt-0.5 tabular-nums">
                          {inspectResult.forest.standAgeYears !== null
                            ? `${inspectResult.forest.standAgeYears} yrs`
                            : "N/A"}
                        </div>
                        {inspectResult.forest.isOldGrowth !== null && (
                          <div className="text-[11px] text-stone-600 mt-0.5">
                            {inspectResult.forest.isOldGrowth
                              ? `Old growth (${inspectResult.forest.oldGrowthThresholdYears}+ yrs)`
                              : `Younger than ${inspectResult.forest.oldGrowthThresholdYears}-yr mark`}
                          </div>
                        )}
                      </div>

                      <div className="bg-[#F8F5EE] border border-[#E5DFD2] border-l-2 border-l-[#2D624B]/60 rounded-lg p-3">
                        <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                          <span>Canopy Height</span>
                          <InfoTooltip
                            label="About Canopy Height"
                            title="Canopy Height & Cover"
                            content="Projected height of the tallest dominant trees in the upper canopy, alongside the percentage of ground shaded by tree crowns."
                          />
                        </div>
                        <div className="text-base font-semibold text-stone-900 mt-0.5 tabular-nums">
                          {inspectResult.forest.canopyHeightMeters !== null
                            ? `${inspectResult.forest.canopyHeightMeters} m`
                            : "N/A"}
                        </div>
                        <div className="text-[11px] text-stone-600 mt-0.5">
                          {inspectResult.forest.crownClosurePct !== null
                            ? `${inspectResult.forest.crownClosurePct}% tree cover`
                            : "Estimated tree height"}
                        </div>
                      </div>

                      <div className="bg-[#F8F5EE] border border-[#E5DFD2] border-l-2 border-l-[#2D624B]/60 rounded-lg p-3">
                        <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                          <span>Growing Productivity</span>
                          <InfoTooltip
                            label="About Growing Productivity"
                            title="Growing Productivity (Site Index)"
                            content="Expected height (in meters) of dominant trees at age 50. Scores ≥20 m indicate fertile big-tree valley bottoms; <12 m indicates slow-growing alpine or bog sites. Note: Site Index can understate fertility in ancient stands."
                            href="/forest-metrics"
                          />
                        </div>
                        <div className="text-base font-semibold text-stone-900 mt-0.5 tabular-nums">
                          {inspectResult.forest.siteIndexMeters !== null
                            ? `${inspectResult.forest.siteIndexMeters} m`
                            : "N/A"}
                        </div>
                        <div className="text-[11px] text-stone-600 mt-0.5">
                          Height by age 50 (Site Index)
                          {inspectResult.forest.isHighProdForBec &&
                          (inspectResult.forest.siteIndexMeters ?? 0) < 20
                            ? " · High for this forest"
                            : ""}
                        </div>
                      </div>

                      <div className="bg-[#F8F5EE] border border-[#E5DFD2] border-l-2 border-l-[#2D624B]/60 rounded-lg p-3">
                        <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                          <span>Forest Ecosystem</span>
                          <InfoTooltip
                            label="About Forest Ecosystem"
                            title="BC Ecosystem Zone"
                            content="Official BC Biogeoclimatic zone classifying regional climate, moisture, and natural wildfire frequency—which determines whether old growth begins at 140 or 250 years."
                            href="/forest-metrics"
                          />
                        </div>
                        <div className="text-sm font-semibold text-stone-900 mt-0.5 leading-snug">
                          {inspectResult.forest.becZoneName ||
                            inspectResult.forest.becZone ||
                            "N/A"}
                        </div>
                        <div className="text-[11px] text-stone-600 mt-0.5">
                          {inspectResult.forest.becZone
                            ? `${inspectResult.forest.becZone}${inspectResult.forest.plainDisturbanceLabel ? ` · ${inspectResult.forest.plainDisturbanceLabel}` : ""}`
                            : "Provincial ecosystem zone"}
                        </div>
                      </div>
                    </div>

                    <div className="divide-y divide-stone-100 text-xs pt-1">
                      <div className="py-1.5 flex justify-between gap-4">
                        <span className="text-stone-500 shrink-0">
                          Main Tree Species
                        </span>
                        <span className="text-stone-900 font-medium text-right">
                          {inspectResult.forest.speciesComposition ||
                            inspectResult.forest.dominantSpecies ||
                            "N/A"}
                        </span>
                      </div>
                      {(inspectResult.forest.referenceYear ||
                        inspectResult.forest.projectedDate) && (
                        <div className="py-1.5 flex justify-between gap-4">
                          <span className="inline-flex items-center gap-1 text-stone-500 shrink-0">
                            <span>Forest Survey Year</span>
                            <InfoTooltip
                              label="About Forest Survey Year"
                              title="Aerial Survey Currency"
                              content="Year the original aerial photo or field survey was interpreted, before tree age was projected forward. Recent wildfires are cross-checked separately in case a fire happened after this survey."
                            />
                          </span>
                          <span className="text-stone-700 text-right">
                            {inspectResult.forest.referenceYear
                              ? `${inspectResult.forest.referenceYear}`
                              : "N/A"}
                            {inspectResult.forest.projectedDate
                              ? ` (updated to ${inspectResult.forest.projectedDate.slice(0, 4)})`
                              : ""}
                            {inspectResult.forest.referenceYear &&
                            new Date().getUTCFullYear() -
                              inspectResult.forest.referenceYear >
                              15
                              ? " · older aerial survey"
                              : ""}
                          </span>
                        </div>
                      )}
                    </div>

                    {inspectResult.forest.ecologicalNote && (
                      <p className="text-[11px] text-stone-600 bg-[#FAF8F4] border border-stone-200/80 rounded-lg px-2.5 py-2 leading-relaxed">
                        {inspectResult.forest.ecologicalNote}
                      </p>
                    )}

                    {inspectResult.forest.landscapeRarityNote && (
                      <p className="text-[11px] text-amber-950 bg-amber-50/70 border border-amber-200 rounded-lg px-2.5 py-2 leading-relaxed">
                        <strong>
                          {inspectResult.forest.landscapeRarityLabel ||
                            "Landscape Rarity Context"}
                          :
                        </strong>{" "}
                        {inspectResult.forest.landscapeRarityNote}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-stone-600 bg-[#FAF8F4] border border-stone-200/80 rounded-lg p-3 leading-relaxed">
                    No public provincial forest inventory at this location (it may
                    be private land, water, alpine, or non-forested).
                  </p>
                )}

                {/* Conservation & Habitat Designations (Statutory vs. Recommended Deferral) */}
                {(inspectResult.designations.legalOgma ||
                  inspectResult.designations.protectedPark ||
                  inspectResult.designations.wildlifeHabitatArea ||
                  inspectResult.designations.ungulateWinterRange ||
                  inspectResult.designations.communityWatershed ||
                  inspectResult.designations.tapPriorityDeferral) && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                      <span>Protected &amp; Sensitive Overlays</span>
                      <InfoTooltip
                        label="About Protected and Sensitive Overlays"
                        title="Permanent vs. Temporary"
                        content="BC Parks, Current Old Growth Management Areas, and Wildlife Habitat Areas are legally regulated. 2021 Old-Growth Panel deferrals are temporary harvest-pause recommendations, not permanent protection."
                        href="/forest-metrics"
                      />
                    </div>
                    {inspectResult.designations.legalOgma && (
                      <div className="text-xs bg-teal-50 text-teal-900 border border-teal-200 rounded-lg px-2.5 py-1.5">
                        <strong>Legally Protected Old-Growth Area (Permanent):</strong>{" "}
                        {inspectResult.designations.legalOgma}
                      </div>
                    )}
                    {inspectResult.designations.protectedPark && (
                      <div className="text-xs bg-emerald-50 text-emerald-900 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                        <strong>BC Park or Protected Area (Permanent):</strong>{" "}
                        {inspectResult.designations.protectedPark}
                      </div>
                    )}
                    {inspectResult.designations.wildlifeHabitatArea && (
                      <div className="text-xs bg-rose-50 text-rose-900 border border-rose-200 rounded-lg px-2.5 py-1.5">
                        <strong>Protected Wildlife Habitat (Legally Regulated):</strong>{" "}
                        {inspectResult.designations.wildlifeHabitatArea}
                      </div>
                    )}
                    {inspectResult.designations.ungulateWinterRange && (
                      <div className="text-xs bg-amber-50 text-amber-900 border border-amber-200 rounded-lg px-2.5 py-1.5">
                        <strong>Winter Wildlife Range (Legally Regulated):</strong>{" "}
                        {inspectResult.designations.ungulateWinterRange}
                      </div>
                    )}
                    {inspectResult.designations.communityWatershed && (
                      <div className="text-xs bg-sky-50 text-sky-900 border border-sky-200 rounded-lg px-2.5 py-1.5">
                        <strong>Community Drinking-Water Watershed:</strong>{" "}
                        {inspectResult.designations.communityWatershed}
                      </div>
                    )}
                    {inspectResult.designations.tapPriorityDeferral && (
                      <div className="text-xs bg-emerald-50/70 text-emerald-900 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                        <strong>Recommended Old-Growth Deferral (2021 Panel — Temporary):</strong>{" "}
                        {inspectResult.designations.tapPriorityDeferral}
                        {inspectResult.designations.tapSubcategories?.length > 0 && (
                          <span className="block text-[11px] text-emerald-800/90 mt-0.5">
                            Reasons: {inspectResult.designations.tapSubcategories.join(" · ")} (temporary pause recommendation, not permanent protection)
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Collapsible Audit & Raw Official Record Drawer */}
                <details className="border border-stone-200 rounded-lg bg-[#FAF8F4]/70 px-3 py-2 text-xs">
                  <summary className="cursor-pointer font-medium text-stone-700 hover:text-stone-950 select-none">
                    Technical Audit &amp; Official Government Record
                  </summary>
                  <div className="mt-2.5 space-y-2 text-[11px] text-stone-600">
                    <div className="grid grid-cols-1 gap-1 font-mono bg-white border border-stone-200 rounded p-2">
                      <div>
                        Queried: {inspectResult.queryHealth?.queriedAt || "N/A"}
                      </div>
                      <div>
                        Layers OK: {inspectResult.queryHealth?.succeededLayers.length ?? 0}/
                        {inspectResult.queryHealth?.totalLayers ?? 13}
                      </div>
                      {inspectResult.forest.vriFeatureId && (
                        <div>VRI Feature ID: {inspectResult.forest.vriFeatureId}</div>
                      )}
                      {activeCutblock && <div>Cutblock ID: {activeCutblock.id}</div>}
                    </div>
                    <pre className="max-h-40 overflow-auto bg-white border border-stone-200 rounded p-2 text-[10px] text-stone-700 leading-tight">
                      {JSON.stringify(inspectResult.rawAuditRecords, null, 2)}
                    </pre>
                    <button
                      onClick={handleDownloadEvidenceJson}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 text-[11px] font-medium transition-colors"
                    >
                      <Download className="w-3 h-3" />
                      <span>Download Evidence JSON</span>
                    </button>
                  </div>
                </details>
              </div>
            </div>
          )}

          {/* Actions Footer */}
          <div className="border-t border-stone-200 pt-4 mt-5 space-y-2">
            {activeCutblock &&
              (activeCutblock.stage === "fom_proposed" ||
                activeCutblock.stage === "ften_pending") && (
                <a
                  href={
                    activeCutblock.fomProjectUrl ||
                    selectedFomProject?.fomProjectUrl ||
                    "https://fom.nrs.gov.bc.ca/public/projects"
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#143929] hover:bg-[#1D523B] text-white text-xs font-semibold transition-colors shadow-sm"
                >
                  <span>
                    {activeCutblock.stage === "fom_proposed"
                      ? "Open Official BC Comment Portal"
                      : "View Original FOM Record"}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}

            {inspectResult && (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setDraftModalOpen(true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#F2EDE2] hover:bg-[#E7E0D0] text-[#11241C] border border-[#D4CCB8] text-xs font-semibold transition-colors"
                >
                  <PenLine className="w-3.5 h-3.5 text-[#143929]" />
                  <span>Draft Comment / MLA Letter</span>
                </button>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    onClick={handleCopySummary}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#FAF8F4] hover:bg-stone-100 text-stone-800 border border-stone-300 text-xs font-medium transition-colors"
                  >
                    {copiedSummary ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        <span className="text-emerald-800 font-semibold">
                          Copied
                        </span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-stone-600" />
                        <span>Copy Summary</span>
                      </>
                    )}
                  </button>
                  <button
                    onClick={handleCopyShareLink}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#FAF8F4] hover:bg-stone-100 text-stone-800 border border-stone-300 text-xs font-medium transition-colors"
                  >
                    {copiedShareLink ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        <span className="text-emerald-800 font-semibold">
                          Link Copied
                        </span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3.5 h-3.5 text-stone-600" />
                        <span>Copy Share Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {inspectResult && (
              <div className="bg-[#F8F5EE] border border-[#E5DFD2] rounded-lg p-2.5 space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                  Raise This Beyond Consultation
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                  <a
                    href={buildMinisterMailto()}
                    className="inline-flex items-center gap-1 text-[#143929] hover:underline font-medium"
                  >
                    <Mail className="w-3 h-3" />
                    <span>Email Minister of Forests</span>
                  </a>
                  <a
                    href="https://www.leg.bc.ca/members"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#143929] hover:underline font-medium"
                  >
                    <span>Find Your MLA</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                  <Link
                    href="/about#take-action"
                    className="text-stone-600 hover:text-[#143929] hover:underline font-medium"
                  >
                    More ways to act &rarr;
                  </Link>
                </div>
              </div>
            )}

            <div className="pt-1 text-center">
              <Link
                href="/about"
                className="text-xs text-stone-500 hover:text-stone-800 transition-colors"
              >
                About &amp; Help &rarr;
              </Link>
            </div>
          </div>
        </aside>
      </div>
      {inspectResult && (
        <CommentDraftModal
          open={draftModalOpen}
          onClose={() => setDraftModalOpen(false)}
          inspectResult={inspectResult}
          activeCutblock={activeCutblock}
          selectedFomProject={selectedFomProject}
          shareUrl={
            typeof window !== "undefined"
              ? (() => {
                  const base = `${window.location.origin}${window.location.pathname}`;
                  const fomId =
                    selectedFomProject?.fomId || activeCutblock?.fomId;
                  return fomId
                    ? `${base}?fomId=${fomId}`
                    : `${base}?lat=${inspectResult.coordinates[1].toFixed(4)}&lng=${inspectResult.coordinates[0].toFixed(4)}`;
                })()
              : ""
          }
        />
      )}
    </div>
  );
}
