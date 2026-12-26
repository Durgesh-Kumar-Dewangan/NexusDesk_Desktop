import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  BookOpen,
  Columns2,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Folder,
  GitBranch,
  Globe,
  LayoutGrid,
  Maximize2,
  Minimize2,
  PanelTopClose,
  PanelTopOpen,
  Pencil,
  Plus,
  RotateCcw,
  Rows2,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  UserCheck,
  Wand2,
  X,
} from "lucide-react";
import {
  ApplicationStage,
  JobListingEntity,
  PlatformCategory,
  PlatformEntity,
  PrimaryHub,
} from "../../types/nexus";
import { useNexus } from "../../context/NexusContext";
import { getEmbedUrl } from "../../utils/chromeExtSync";
import { recordActivity } from "../../utils/activityHistory";
import { EmbeddedReaderModal } from "../browser/EmbeddedReaderModal";
import {
  GeminiCard,
  GeminiEmptyState,
  GeminiFilterPill,
  GeminiHeroCard,
  GeminiMonogramBadge,
  GeminiPill,
  GeminiScoreBadge,
  GeminiSearchBar,
  GeminiSectionHeader,
  GeminiSegmentedBar,
  MiniIconButton,
  OrvionCapsuleButton,
  OrvionHatchBarChart,
} from "../BrandAndPrimitives";
import { PlatformManagerModal } from "./PlatformManagerModal";
import { JobAiAutofillModal } from "./JobAiAutofillModal";
import { CandidateVaultPanel } from "./CandidateVaultPanel";
import { SocialPublisherPanel } from "./SocialPublisherPanel";
import { FullAutofillModal } from "./FullAutofillModal";
import { DailyProductivitySuite } from "./DailyProductivitySuite";
import { PowerSuiteHub } from "../power/PowerSuiteHub";
import {
  PaneViewScaleOverlay,
  usePaneViewPrefs,
  useStaticCardWidthPref,
} from "./PaneViewScaleControl";

export const MultiPaneHub: React.FC = () => {
  const {
    platforms,
    jobs,
    presets,
    filter,
    browserTabs,
    appliedRecords,
    setCurrentHub,
    updateSearchQuery,
    updateCategoryFilter,
    updateMinRating,
    updateSortMode,
    toggleSplitPaneMode,
    focusPlatform,
    applyWorkspacePreset,
    saveCurrentPreset,
    deletePreset,
    togglePlatformEnabled,
    togglePlatformLivePreview,
    updatePlatformOverrides,
    captureWebPageAsJob,
    openInAppTab,
    switchToRecentTab,
    closeInAppTab,
    openRecentTabsSwitcher,
    updateJobStage,
    simulateJdRevision,
    markJobFollowedUp,
    notifyStatus,
  } = useNexus();

  const [subTab, setSubTab] = useState(0); // 0 Panes, 1 Autofill, 2 Pipeline, 3 Social, 4 Today, 5 Power
  const PANEL_OPTIONS = ["Panes", "Autofill", "Pipeline", "Social", "Today", "Power"] as const;
  const [showVisibilityManager, setShowVisibilityManager] = useState(false);
  const visibilityMenuRef = useRef<HTMLDivElement | null>(null);
  const [visibilityPrefs, setVisibilityPrefs] = useState<{
    hidePanelsBar: boolean;
    hiddenPanels: number[];
    hideBrowserTabsStrip: boolean;
    hiddenBrowserTabIds: string[];
  }>(() => {
    try {
      const raw = localStorage.getItem("mecotab_workspace_visibility_v1");
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<{
          hidePanelsBar: boolean;
          hiddenPanels: number[];
          hideBrowserTabsStrip: boolean;
          hiddenBrowserTabIds: string[];
        }>;
        const hiddenPanels = Array.isArray(parsed.hiddenPanels)
          ? parsed.hiddenPanels.filter((n) => typeof n === "number" && n >= 0 && n < 6)
          : [];
        return {
          hidePanelsBar: Boolean(parsed.hidePanelsBar),
          hiddenPanels: hiddenPanels.length >= 6 ? [] : hiddenPanels,
          hideBrowserTabsStrip: Boolean(parsed.hideBrowserTabsStrip),
          hiddenBrowserTabIds: Array.isArray(parsed.hiddenBrowserTabIds)
            ? parsed.hiddenBrowserTabIds.filter((s) => typeof s === "string")
            : [],
        };
      }
    } catch {
      // ignore corrupted local preference
    }
    return {
      hidePanelsBar: false,
      hiddenPanels: [],
      hideBrowserTabsStrip: false,
      hiddenBrowserTabIds: [],
    };
  });

  const persistVisibility = (next: {
    hidePanelsBar: boolean;
    hiddenPanels: number[];
    hideBrowserTabsStrip: boolean;
    hiddenBrowserTabIds: string[];
  }) => {
    setVisibilityPrefs(next);
    try {
      localStorage.setItem("mecotab_workspace_visibility_v1", JSON.stringify(next));
    } catch {
      // ignore quota error
    }
  };

  useEffect(() => {
    if (!showVisibilityManager) return;
    const onDown = (e: MouseEvent) => {
      if (visibilityMenuRef.current && !visibilityMenuRef.current.contains(e.target as Node)) {
        setShowVisibilityManager(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowVisibilityManager(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [showVisibilityManager]);

  const visiblePanelIndices = useMemo(() => {
    const indices = PANEL_OPTIONS.map((_, i) => i).filter(
      (i) => !visibilityPrefs.hiddenPanels.includes(i)
    );
    return indices.length > 0 ? indices : [0];
  }, [visibilityPrefs.hiddenPanels]);

  useEffect(() => {
    if (!visiblePanelIndices.includes(subTab)) {
      setSubTab(visiblePanelIndices[0]);
    }
  }, [visiblePanelIndices, subTab]);

  const togglePanelVisible = (panelIndex: number) => {
    const isHidden = visibilityPrefs.hiddenPanels.includes(panelIndex);
    if (!isHidden && visiblePanelIndices.length <= 1) {
      notifyStatus("At least one workspace panel must stay visible.");
      return;
    }
    const nextHidden = isHidden
      ? visibilityPrefs.hiddenPanels.filter((i) => i !== panelIndex)
      : [...visibilityPrefs.hiddenPanels, panelIndex];
    persistVisibility({ ...visibilityPrefs, hiddenPanels: nextHidden });
  };

  const hideBrowserTabCard = (tabId: string) => {
    if (visibilityPrefs.hiddenBrowserTabIds.includes(tabId)) return;
    persistVisibility({
      ...visibilityPrefs,
      hiddenBrowserTabIds: [...visibilityPrefs.hiddenBrowserTabIds, tabId],
    });
  };

  const restoreBrowserTabCard = (tabId: string) => {
    persistVisibility({
      ...visibilityPrefs,
      hiddenBrowserTabIds: visibilityPrefs.hiddenBrowserTabIds.filter((id) => id !== tabId),
    });
  };

  const visibleBrowserTabs = useMemo(
    () => browserTabs.filter((t) => !visibilityPrefs.hiddenBrowserTabIds.includes(t.id)),
    [browserTabs, visibilityPrefs.hiddenBrowserTabIds]
  );

  const hiddenBrowserTabs = useMemo(
    () => browserTabs.filter((t) => visibilityPrefs.hiddenBrowserTabIds.includes(t.id)),
    [browserTabs, visibilityPrefs.hiddenBrowserTabIds]
  );

  const totalHiddenCount =
    (visibilityPrefs.hidePanelsBar ? 1 : 0) +
    visibilityPrefs.hiddenPanels.length +
    (visibilityPrefs.hideBrowserTabsStrip && browserTabs.length > 0 ? 1 : 0) +
    hiddenBrowserTabs.length;

  const resetAllVisibility = () => {
    persistVisibility({
      hidePanelsBar: false,
      hiddenPanels: [],
      hideBrowserTabsStrip: false,
      hiddenBrowserTabIds: [],
    });
    notifyStatus("All workspace panels and open browser tabs restored.");
  };

  const [showSearchInput, setShowSearchInput] = useState(false);
  const [showPresetDrawer, setShowPresetDrawer] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");
  const [editingPlatform, setEditingPlatform] = useState<PlatformEntity | null | undefined>(undefined);
  const [modalJob, setModalJob] = useState<JobListingEntity | null>(null);
  const [autofillTarget, setAutofillTarget] = useState<{
    platform: PlatformEntity | null;
    detected?: { email?: string; handle?: string; url?: string } | null;
    fillFn?: (customEmail?: string, customHandle?: string) => void;
  } | null>(null);
  const [showGridMenu, setShowGridMenu] = useState(false);
  const [gridPrefs, setGridPrefs] = useState<{
    mode: "auto" | "fixed";
    cols: number;
    equalHeight: boolean;
  }>(() => {
    try {
      const raw = localStorage.getItem("mecotab_pane_grid_prefs");
      if (raw) {
        const p = JSON.parse(raw) as { mode?: string; cols?: number; equalHeight?: boolean };
        return {
          mode: p.mode === "fixed" ? "fixed" : "auto",
          cols: typeof p.cols === "number" ? Math.max(1, Math.min(8, Math.round(p.cols))) : 2,
          equalHeight: p.equalHeight !== false,
        };
      }
    } catch {
      // default below
    }
    return { mode: "auto", cols: 2, equalHeight: true };
  });
  const staticCardWidthPx = useStaticCardWidthPref();
  const updateGridPrefs = (
    patch: Partial<{ mode: "auto" | "fixed"; cols: number; equalHeight: boolean }>
  ) => {
    if (!filter.splitPaneMode && (patch.mode || patch.cols !== undefined)) {
      toggleSplitPaneMode();
    }
    setGridPrefs((prev) => {
      const next = {
        ...prev,
        ...patch,
        cols: Math.max(1, Math.min(8, Math.round(patch.cols ?? prev.cols))),
      };
      try {
        localStorage.setItem("mecotab_pane_grid_prefs", JSON.stringify(next));
      } catch {
        // ignore quota
      }
      return next;
    });
  };

  const visiblePlatforms = useMemo(() => {
    let list = platforms.filter((p) => p.isEnabled);
    if (filter.selectedCategory !== "ALL") {
      list = list.filter((p) => p.category === filter.selectedCategory);
    }
    if (filter.focusedPlatformId) {
      list = list.filter((p) => p.id === filter.focusedPlatformId);
    }
    return list;
  }, [filter.focusedPlatformId, filter.selectedCategory, platforms]);

  const disabledPlatforms = useMemo(
    () => platforms.filter((p) => !p.isEnabled),
    [platforms]
  );

  const filteredJobs = useMemo(() => {
    const q = filter.searchQuery.trim().toLowerCase();
    let list = jobs.filter((j) => {
      if (filter.minRating > 0 && j.rating < filter.minRating) return false;
      if (
        q &&
        !j.title.toLowerCase().includes(q) &&
        !j.company.toLowerCase().includes(q) &&
        !j.requirementsCsv.toLowerCase().includes(q) &&
        !j.platformName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    if (filter.sortMode === "Highest Rating") {
      list = [...list].sort((a, b) => b.rating - a.rating);
    } else if (filter.sortMode === "Newest") {
      list = [...list].sort((a, b) => a.postedDaysAgo - b.postedDaysAgo);
    } else {
      list = [...list].sort((a, b) => b.matchScore - a.matchScore);
    }
    return list;
  }, [filter.minRating, filter.searchQuery, filter.sortMode, jobs]);

  const activeJobsCount = useMemo(
    () =>
      jobs.filter(
        (j) =>
          j.stage === ApplicationStage.APPLIED || j.stage === ApplicationStage.INTERVIEW
      ).length,
    [jobs]
  );

  const avgMatchScore = useMemo(() => {
    if (jobs.length === 0) return 0;
    return Math.round(jobs.reduce((acc, j) => acc + j.matchScore, 0) / jobs.length);
  }, [jobs]);

  return (
    <div className="space-y-4">
      {/* Breadcrumb + Workspace Header matching screenshots */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 text-[12px] text-[#757B82] dark:text-[#98A0AA]">
          <Folder className="w-3.5 h-3.5" />
          <span>Workspace</span>
          <span>/</span>
          <span>Multi-Pane Hub</span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[24px] sm:text-[28px] font-semibold tracking-tight text-[#111315] dark:text-[#F3F5F7] truncate">
            Workspace Performance
          </h2>
          <OrvionCapsuleButton
            label="+ Pane"
            filledDark
            onClick={() => setEditingPlatform(null)}
          />
        </div>

        {/* Circular Icon Quick-Actions + Category Pills Row */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <MiniIconButton
            icon={<Search className="w-4 h-4" />}
            title="Broadcast Search"
            selected={showSearchInput || Boolean(filter.searchQuery)}
            onClick={() => setShowSearchInput((v) => !v)}
          />
          <MiniIconButton
            icon={<Star className="w-4 h-4" />}
            title="Filter 4.5+ Rating"
            selected={filter.minRating >= 4.5}
            onClick={() => updateMinRating(filter.minRating >= 4.5 ? 0 : 4.5)}
          />
          <MiniIconButton
            icon={filter.splitPaneMode ? <Columns2 className="w-4 h-4" /> : <Rows2 className="w-4 h-4" />}
            title="Toggle Split / Stack Panes"
            selected={filter.splitPaneMode}
            onClick={toggleSplitPaneMode}
          />
          <MiniIconButton
            icon={<Bookmark className="w-4 h-4" />}
            title="Saved Layout Presets"
            selected={showPresetDrawer}
            onClick={() => setShowPresetDrawer((v) => !v)}
          />

          {[
            { key: "ALL", label: "All" },
            { key: PlatformCategory.JOB, label: "Job" },
            { key: PlatformCategory.SOCIAL, label: "Social" },
            { key: PlatformCategory.CODING, label: "Coding" },
            { key: PlatformCategory.CUSTOM, label: "Custom" },
          ].map((cat) => (
            <GeminiFilterPill
              key={cat.key}
              label={cat.label}
              selected={filter.selectedCategory === cat.key}
              onClick={() => updateCategoryFilter(cat.key)}
            />
          ))}
        </div>
      </div>

      {/* Expandable Search & Presets */}
      {(showSearchInput || filter.searchQuery) && (
        <GeminiSearchBar
          query={filter.searchQuery}
          onQueryChange={updateSearchQuery}
          placeholder="Broadcast search across all active platform panes & jobs..."
        />
      )}

      {showPresetDrawer && (
        <GeminiCard subtle className="space-y-2.5 !p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] font-semibold text-[#111315] dark:text-[#F3F5F7]">
              Saved Workspace Presets
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                placeholder="Preset name..."
                className="rounded-full border border-[#E0E3E6] dark:border-[#2B313A] bg-white dark:bg-[#16191D] px-3 py-1 text-[12px]"
              />
              <OrvionCapsuleButton
                label="Save Current"
                limeFill
                onClick={() => {
                  saveCurrentPreset(newPresetName);
                  setNewPresetName("");
                }}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {presets.map((preset) => (
              <div
                key={preset.id}
                className="inline-flex items-center gap-1.5 rounded-full bg-white dark:bg-[#16191D] border border-[#E0E3E6] dark:border-[#2B313A] pl-3 pr-1.5 py-1"
              >
                <button
                  type="button"
                  onClick={() => applyWorkspacePreset(preset)}
                  className="text-[12px] font-medium text-[#111315] dark:text-[#F3F5F7] cursor-pointer"
                >
                  {preset.name}
                </button>
                <button
                  type="button"
                  aria-label="Delete preset"
                  onClick={() => deletePreset(preset.id)}
                  className="text-[#757B82] hover:text-[#DC2626] p-0.5 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </GeminiCard>
      )}

      {/* Workspace Panels Bar + Independent Hide & Manage Controls */}
      <div className="flex items-center gap-2">
        {!visibilityPrefs.hidePanelsBar ? (
          <div className="flex-1 min-w-0">
            <GeminiSegmentedBar
              options={visiblePanelIndices.map((idx) => PANEL_OPTIONS[idx])}
              selectedIndex={Math.max(0, visiblePanelIndices.indexOf(subTab))}
              onSelect={(pos) => setSubTab(visiblePanelIndices[pos] ?? 0)}
            />
          </div>
        ) : (
          <div className="flex-1" aria-hidden="true" />
        )}

        {/* Quick Hide/Show All Open Browser Tabs Icon */}
        {browserTabs.length > 0 && (
          <button
            type="button"
            onClick={() =>
              persistVisibility({
                ...visibilityPrefs,
                hideBrowserTabsStrip: !visibilityPrefs.hideBrowserTabsStrip,
              })
            }
            title={
              visibilityPrefs.hideBrowserTabsStrip
                ? `Show open browser tabs (${browserTabs.length})`
                : `Hide all open browser tabs (${browserTabs.length})`
            }
            aria-label={
              visibilityPrefs.hideBrowserTabsStrip
                ? "Show all open browser tabs"
                : "Hide all open browser tabs"
            }
            className={`shrink-0 h-10 w-10 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
              visibilityPrefs.hideBrowserTabsStrip
                ? "bg-[#111315] text-[#C6F432] border-[#C6F432] dark:bg-[#C6F432] dark:text-[#111315]"
                : "bg-white dark:bg-[#16191D] border-[#E0E3E6] dark:border-[#2B313A] text-[#757B82] dark:text-[#98A0AA] hover:text-[#111315] dark:hover:text-[#F3F5F7] hover:border-[#C6F432]"
            }`}
          >
            {visibilityPrefs.hideBrowserTabsStrip ? (
              <PanelTopOpen className="w-4 h-4" />
            ) : (
              <PanelTopClose className="w-4 h-4" />
            )}
          </button>
        )}

        {/* Separate Hide / Show Panels Bar Icon */}
        <button
          type="button"
          onClick={() =>
            persistVisibility({
              ...visibilityPrefs,
              hidePanelsBar: !visibilityPrefs.hidePanelsBar,
            })
          }
          title={
            visibilityPrefs.hidePanelsBar
              ? `Show panels bar (Active: ${PANEL_OPTIONS[subTab]})`
              : "Hide panels bar (Panes / Autofill / Pipeline / Social / Today / Power)"
          }
          aria-label={visibilityPrefs.hidePanelsBar ? "Show panels bar" : "Hide panels bar"}
          className={`shrink-0 h-10 w-10 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
            visibilityPrefs.hidePanelsBar
              ? "bg-[#111315] text-[#C6F432] border-[#C6F432] dark:bg-[#C6F432] dark:text-[#111315]"
              : "bg-white dark:bg-[#16191D] border-[#E0E3E6] dark:border-[#2B313A] text-[#757B82] dark:text-[#98A0AA] hover:text-[#111315] dark:hover:text-[#F3F5F7] hover:border-[#C6F432]"
          }`}
        >
          {visibilityPrefs.hidePanelsBar ? (
            <Eye className="w-4 h-4" />
          ) : (
            <EyeOff className="w-4 h-4" />
          )}
        </button>

        {/* Manage Hidden Tabs & Panels Space / Popover */}
        <div ref={visibilityMenuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setShowVisibilityManager((v) => !v)}
            title="Manage hidden browser tabs & workspace panels"
            aria-label="Manage hidden browser tabs and workspace panels"
            className={`inline-flex items-center gap-1.5 h-10 px-3 rounded-full border text-[12px] font-semibold transition-colors cursor-pointer ${
              showVisibilityManager || totalHiddenCount > 0
                ? "bg-[#111315] text-white border-[#C6F432] dark:bg-[#16191D] dark:text-[#C6F432]"
                : "bg-white dark:bg-[#16191D] border-[#E0E3E6] dark:border-[#2B313A] text-[#111315] dark:text-[#F3F5F7] hover:border-[#C6F432]"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Manage</span>
            {totalHiddenCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#C6F432] text-[#111315] text-[10px] font-bold flex items-center justify-center tabular-nums">
                {totalHiddenCount}
              </span>
            )}
          </button>

          {showVisibilityManager && (
            <div className="absolute right-0 mt-2 z-40 w-[300px] sm:w-[320px] rounded-2xl bg-white dark:bg-[#16191D] border border-[#E0E3E6] dark:border-[#2B313A] shadow-2xl p-3.5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[13px] font-bold text-[#111315] dark:text-[#F3F5F7]">
                    Tabs &amp; Panels Manager
                  </p>
                  <p className="text-[11px] text-[#757B82] dark:text-[#98A0AA]">
                    Hide or restore open browser tabs &amp; panels
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowVisibilityManager(false)}
                  aria-label="Close manager"
                  className="w-7 h-7 rounded-full border border-[#E0E3E6] dark:border-[#2B313A] flex items-center justify-center text-[#757B82] hover:text-[#111315] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Strip Master Toggles */}
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#757B82] dark:text-[#98A0AA]">
                  Quick Hide / Show Strips
                </p>
                <button
                  type="button"
                  onClick={() =>
                    persistVisibility({
                      ...visibilityPrefs,
                      hideBrowserTabsStrip: !visibilityPrefs.hideBrowserTabsStrip,
                    })
                  }
                  className="w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px] font-medium text-[#111315] dark:text-[#F3F5F7] hover:border-[#C6F432] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    {visibilityPrefs.hideBrowserTabsStrip ? (
                      <EyeOff className="w-3.5 h-3.5 text-[#757B82]" />
                    ) : (
                      <Eye className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#C6F432]" />
                    )}
                    Open Browser Tabs ({browserTabs.length})
                  </span>
                  <span className="text-[10px] font-bold uppercase text-[#757B82] dark:text-[#C6F432]">
                    {visibilityPrefs.hideBrowserTabsStrip ? "Hidden" : "Shown"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    persistVisibility({
                      ...visibilityPrefs,
                      hidePanelsBar: !visibilityPrefs.hidePanelsBar,
                    })
                  }
                  className="w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px] font-medium text-[#111315] dark:text-[#F3F5F7] hover:border-[#C6F432] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    {visibilityPrefs.hidePanelsBar ? (
                      <EyeOff className="w-3.5 h-3.5 text-[#757B82]" />
                    ) : (
                      <Eye className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#C6F432]" />
                    )}
                    Workspace Panels Bar
                  </span>
                  <span className="text-[10px] font-bold uppercase text-[#757B82] dark:text-[#C6F432]">
                    {visibilityPrefs.hidePanelsBar ? "Hidden" : "Shown"}
                  </span>
                </button>
              </div>

              {/* Separate Individual Panel Toggles */}
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#757B82] dark:text-[#98A0AA]">
                  Individual Panels
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {PANEL_OPTIONS.map((label, idx) => {
                    const isHidden = visibilityPrefs.hiddenPanels.includes(idx);
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => togglePanelVisible(idx)}
                        className={`flex items-center justify-between gap-1.5 rounded-xl px-2.5 py-1.5 border text-[11.5px] font-semibold cursor-pointer transition-colors ${
                          isHidden
                            ? "bg-[#F6F7F7] dark:bg-[#111315] border-dashed border-[#CBD5E1] dark:border-[#2B313A] text-[#757B82] line-through"
                            : "bg-white dark:bg-[#1D2126] border-[#E0E3E6] dark:border-[#2B313A] text-[#111315] dark:text-[#F3F5F7] hover:border-[#C6F432]"
                        }`}
                      >
                        <span className="truncate">{label}</span>
                        {isHidden ? (
                          <EyeOff className="w-3 h-3 shrink-0" />
                        ) : (
                          <Eye className="w-3 h-3 shrink-0 text-[#65A30D] dark:text-[#C6F432]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Individually Hidden Open Browser Tabs */}
              {hiddenBrowserTabs.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#757B82] dark:text-[#98A0AA]">
                    Hidden Open Tabs ({hiddenBrowserTabs.length})
                  </p>
                  <div className="max-h-[120px] overflow-y-auto space-y-1 pr-0.5">
                    {hiddenBrowserTabs.map((tab) => (
                      <div
                        key={tab.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[#F6F7F7] dark:bg-[#1D2126] px-2.5 py-1.5 border border-[#E0E3E6] dark:border-[#2B313A]"
                      >
                        <span className="text-[11.5px] font-medium text-[#111315] dark:text-[#F3F5F7] truncate">
                          {tab.title}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => restoreBrowserTabCard(tab.id)}
                            title={`Restore ${tab.title}`}
                            className="inline-flex items-center gap-1 rounded-full bg-white dark:bg-[#16191D] border border-[#E0E3E6] dark:border-[#2B313A] px-2 py-0.5 text-[10px] font-semibold text-[#111315] dark:text-[#C6F432] cursor-pointer"
                          >
                            <RotateCcw className="w-2.5 h-2.5" />
                            Show
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              restoreBrowserTabCard(tab.id);
                              closeInAppTab(tab.id);
                            }}
                            title={`Close ${tab.title}`}
                            className="p-0.5 text-[#757B82] hover:text-[#DC2626] cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Hidden Platform Panes shortcut */}
              {disabledPlatforms.length > 0 && (
                <div className="text-[11px] text-[#757B82] dark:text-[#98A0AA] pt-1 border-t border-[#E0E3E6] dark:border-[#2B313A]">
                  {disabledPlatforms.length} platform pane{disabledPlatforms.length > 1 ? "s" : ""} hidden below in Panes.
                </div>
              )}

              {totalHiddenCount > 0 && (
                <button
                  type="button"
                  onClick={resetAllVisibility}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#C6F432] text-[#111315] py-2 text-[12px] font-bold hover:bg-[#D7FA66] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Show All Tabs &amp; Panels
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {subTab === 0 && (
        <div className="space-y-4">
          {/* Open Browser Tabs Strip (individually hideable & bulk-hideable) */}
          {browserTabs.length > 0 && !visibilityPrefs.hideBrowserTabsStrip && visibleBrowserTabs.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <div className="flex items-center gap-2 text-[11px] font-semibold text-[#757B82] dark:text-[#98A0AA]">
                  <span>
                    Open Browser Tabs ({visibleBrowserTabs.length}
                    {hiddenBrowserTabs.length > 0 ? ` • ${hiddenBrowserTabs.length} hidden` : ""})
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {hiddenBrowserTabs.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        persistVisibility({ ...visibilityPrefs, hiddenBrowserTabIds: [] })
                      }
                      className="inline-flex items-center gap-1 rounded-full bg-white dark:bg-[#16191D] border border-[#E0E3E6] dark:border-[#2B313A] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#111315] dark:text-[#C6F432] hover:border-[#C6F432] cursor-pointer"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      Restore Hidden ({hiddenBrowserTabs.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      persistVisibility({ ...visibilityPrefs, hideBrowserTabsStrip: true })
                    }
                    title="Hide all open browser tabs"
                    className="inline-flex items-center gap-1 rounded-full bg-white dark:bg-[#16191D] border border-[#E0E3E6] dark:border-[#2B313A] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#757B82] dark:text-[#98A0AA] hover:text-[#111315] dark:hover:text-[#F3F5F7] hover:border-[#C6F432] cursor-pointer"
                  >
                    <EyeOff className="w-3 h-3" />
                    Hide All Tabs
                  </button>
                </div>
              </div>

              <div className="flex gap-3 overflow-x-auto pb-1">
                {visibleBrowserTabs.map((tab, idx) => {
                  const isLimeBadge = idx === 0;
                  return (
                    <div
                      key={tab.id}
                      onClick={() => switchToRecentTab(tab.id)}
                      className="shrink-0 w-[210px] rounded-[18px] overflow-hidden border border-[#E0E3E6] dark:border-[#2B313A] bg-white dark:bg-[#16191D] cursor-pointer hover:border-[#C6F432] transition-colors"
                    >
                      {/* Mini Website Preview Thumbnail */}
                      <div className="relative h-[88px] w-full bg-[#F6F7F7] dark:bg-[#1D2126] overflow-hidden border-b border-[#E0E3E6] dark:border-[#2B313A]">
                        <iframe
                          src={getEmbedUrl(tab.url, tab.cookieContextId)}
                          title={`Preview ${tab.title}`}
                          loading="lazy"
                          tabIndex={-1}
                          className="pointer-events-none origin-top-left w-[420px] h-[240px] scale-50 border-0 bg-white"
                        />
                      </div>
                      {/* Card Footer */}
                      <div className="p-2.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <GeminiMonogramBadge
                            initials={tab.sourcePlatform.slice(0, 2) || "WB"}
                            lime={isLimeBadge}
                            sizeClass="w-8 h-8"
                          />
                          <div className="min-w-0">
                            <p className="text-[12px] font-semibold text-[#111315] dark:text-[#F3F5F7] truncate">
                              {tab.title}
                            </p>
                            <p className="text-[10px] text-[#757B82] dark:text-[#98A0AA] truncate">
                              {tab.sourcePlatform}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            aria-label={`Hide ${tab.title}`}
                            title={`Hide ${tab.title} (keep open)`}
                            onClick={(e) => {
                              e.stopPropagation();
                              hideBrowserTabCard(tab.id);
                            }}
                            className="w-6 h-6 rounded-full border border-[#E0E3E6] dark:border-[#2B313A] flex items-center justify-center text-[#757B82] hover:text-[#111315] dark:hover:text-[#C6F432] cursor-pointer"
                          >
                            <EyeOff className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Close ${tab.title}`}
                            title={`Close ${tab.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              closeInAppTab(tab.id);
                            }}
                            className="w-6 h-6 rounded-full border border-[#E0E3E6] dark:border-[#2B313A] flex items-center justify-center text-[#757B82] hover:text-[#DC2626] cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {disabledPlatforms.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-[#F6F7F7] dark:bg-[#1D2126] px-3.5 py-2">
              <span className="text-[11px] text-[#757B82] dark:text-[#98A0AA]">
                Hidden panes:
              </span>
              {disabledPlatforms.map((plat) => (
                <button
                  key={plat.id}
                  type="button"
                  onClick={() => togglePlatformEnabled(plat)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white dark:bg-[#16191D] border border-[#E0E3E6] dark:border-[#2B313A] text-[11px] font-medium cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Restore {plat.name}
                </button>
              ))}
            </div>
          )}

          {/* Platform Panes Header */}
          <GeminiSectionHeader
            title="Platform Panes"
            subtitle={
              filter.focusedPlatformId
                ? "Focused isolated pane"
                : `${visiblePlatforms.length} active • isolated contexts`
            }
            trailing={
              <div className="relative flex items-center gap-2">
                {filter.focusedPlatformId && (
                  <OrvionCapsuleButton
                    label="Show All Panes"
                    onClick={() => focusPlatform(null)}
                  />
                )}

                {/* Custom Tab Grid Layout Icon & Popover */}
                <button
                  type="button"
                  onClick={() => setShowGridMenu((v) => !v)}
                  title="Custom Pane Grid Layout (Auto, 2, 4, or any count)"
                  aria-label="Custom Pane Grid Layout"
                  className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-full border text-[12px] font-semibold cursor-pointer transition-colors ${
                    showGridMenu
                      ? "bg-[#111315] text-[#C6F432] border-[#C6F432] dark:bg-[#C6F432] dark:text-[#111315]"
                      : "bg-white dark:bg-[#16191D] border-[#E0E3E6] dark:border-[#2B313A] text-[#111315] dark:text-[#F3F5F7] hover:border-[#C6F432]"
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span className="tabular-nums">
                    {gridPrefs.mode === "auto" ? "Auto" : `${gridPrefs.cols} Grid`}
                  </span>
                </button>

                {showGridMenu && (
                  <div className="absolute right-0 top-11 z-30 w-[264px] rounded-2xl bg-white dark:bg-[#16191D] border border-[#E0E3E6] dark:border-[#2B313A] shadow-2xl p-3 space-y-2.5 text-[11.5px]">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#111315] dark:text-white">
                        Pane Grid Layout
                      </span>
                      <button
                        type="button"
                        aria-label="Close grid menu"
                        onClick={() => setShowGridMenu(false)}
                        className="w-6 h-6 rounded-full hover:bg-[#ECEEEF] dark:hover:bg-[#232830] flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => updateGridPrefs({ mode: "auto" })}
                      className={`w-full h-8 rounded-xl font-semibold flex items-center justify-center gap-1.5 cursor-pointer border ${
                        gridPrefs.mode === "auto"
                          ? "bg-[#C6F432] text-[#111315] border-transparent"
                          : "bg-[#F6F7F7] dark:bg-[#1D2126] border-[#E0E3E6] dark:border-[#2B313A]"
                      }`}
                    >
                      Auto-Fit Grid (As Per Screen Size)
                    </button>

                    <div className="space-y-1">
                      <span className="text-[10.5px] text-[#757B82] font-medium">
                        Columns Per Row:
                      </span>
                      <div className="grid grid-cols-6 gap-1">
                        {[1, 2, 3, 4, 5, 6].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => updateGridPrefs({ mode: "fixed", cols: n })}
                            className={`h-8 rounded-lg font-bold tabular-nums cursor-pointer border ${
                              gridPrefs.mode === "fixed" && gridPrefs.cols === n
                                ? "bg-[#111315] text-[#C6F432] border-[#C6F432] dark:bg-[#C6F432] dark:text-[#111315]"
                                : "bg-[#F6F7F7] dark:bg-[#1D2126] border-[#E0E3E6] dark:border-[#2B313A]"
                            }`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-[10.5px] text-[#757B82] font-medium">
                        Custom count (1–8):
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateGridPrefs({ mode: "fixed", cols: gridPrefs.cols - 1 })
                          }
                          className="w-7 h-7 rounded-lg bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] font-bold cursor-pointer"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={8}
                          value={gridPrefs.cols}
                          onChange={(e) =>
                            updateGridPrefs({
                              mode: "fixed",
                              cols: Number(e.target.value) || 1,
                            })
                          }
                          className="w-11 h-7 rounded-lg bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] text-center font-bold tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateGridPrefs({ mode: "fixed", cols: gridPrefs.cols + 1 })
                          }
                          className="w-7 h-7 rounded-lg bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] font-bold cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <label className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#E0E3E6] dark:border-[#2B313A] cursor-pointer select-none">
                      <span className="text-[11px] font-medium">Keep Uniform Pane Size</span>
                      <input
                        type="checkbox"
                        checked={gridPrefs.equalHeight}
                        onChange={(e) => updateGridPrefs({ equalHeight: e.target.checked })}
                        className="accent-[#C6F432]"
                      />
                    </label>
                  </div>
                )}

                <OrvionCapsuleButton
                  label="All Autofill"
                  limeFill
                  leadingIcon={<Wand2 className="w-3.5 h-3.5" />}
                  onClick={() => setAutofillTarget({ platform: null })}
                />
              </div>
            }
          />

          {/* Active Platform Panes Grid */}
          {visiblePlatforms.length === 0 ? (
            <GeminiEmptyState
              icon={<Globe className="w-5 h-5" />}
              title="No matching panes enabled"
              message="Add a new job, social, or coding platform, or restore a hidden pane."
              action={
                <OrvionCapsuleButton
                  label="Add Platform"
                  filledDark
                  onClick={() => setEditingPlatform(null)}
                />
              }
            />
          ) : (
            <div
              style={
                !filter.focusedPlatformId && filter.splitPaneMode
                  ? staticCardWidthPx > 0
                    ? {
                        gridTemplateColumns: `repeat(auto-fill, minmax(0, ${staticCardWidthPx}px))`,
                      }
                    : gridPrefs.mode === "auto"
                    ? {
                        gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))",
                      }
                    : {
                        gridTemplateColumns: `repeat(${gridPrefs.cols}, minmax(0, 1fr))`,
                      }
                  : undefined
              }
              className={
                filter.splitPaneMode && !filter.focusedPlatformId
                  ? `grid gap-4 ${staticCardWidthPx > 0 ? "justify-start" : ""} ${
                      gridPrefs.equalHeight ? "items-stretch" : "items-start"
                    }`
                  : "space-y-4"
              }
            >
              {visiblePlatforms.map((plat) => (
                <PlatformPaneCard
                  key={plat.id}
                  platform={plat}
                  isFocused={filter.focusedPlatformId === plat.id}
                  searchQuery={filter.searchQuery}
                  matchingJobs={filteredJobs.filter((j) => j.platformId === plat.id)}
                  onToggleFocus={() =>
                    focusPlatform(filter.focusedPlatformId === plat.id ? null : plat.id)
                  }
                  onToggleLivePreview={() => togglePlatformLivePreview(plat.id)}
                  onEdit={() => setEditingPlatform(plat)}
                  onOpenTab={(url, title) =>
                    openInAppTab(url, title || plat.name, plat.name, plat.cookieContextId)
                  }
                  onCaptureJob={(title, url) => captureWebPageAsJob(plat, title, url)}
                  onUpdateOverride={(sortOv, filterOv) =>
                    updatePlatformOverrides(plat, sortOv, filterOv)
                  }
                  onSelectJob={(job) => setModalJob(job)}
                  onOpenFullAutofill={(detected, fillFn) =>
                    setAutofillTarget({ platform: plat, detected, fillFn })
                  }
                  onNotify={notifyStatus}
                />
              ))}
            </div>
          )}

          {/* Hero + Activity Analytics Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
            <GeminiHeroCard>
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[12px] font-medium text-[#757B82] dark:text-[#98A0AA]">
                      Broadcast Workspace
                    </p>
                    <p className="text-[28px] font-semibold tracking-tight text-[#111315] dark:text-[#F3F5F7] tabular-nums">
                      {visiblePlatforms.length} Panes
                    </p>
                  </div>
                  <GeminiScoreBadge scorePercent={avgMatchScore} />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { label: "Active Roles", value: String(jobs.length) },
                    { label: "In Pipeline", value: String(activeJobsCount) },
                    { label: "Open Tabs", value: String(browserTabs.length) },
                    {
                      label: "Applied Log",
                      value: String(appliedRecords.length),
                      onClick: () => setCurrentHub(PrimaryHub.JOB_SCOUT),
                    },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      onClick={stat.onClick}
                      className={`rounded-xl bg-[#F6F7F7] dark:bg-[#1D2126] px-3 py-2 ${
                        stat.onClick
                          ? "cursor-pointer hover:ring-1 hover:ring-[#C6F432] transition-all"
                          : ""
                      }`}
                    >
                      <p className="text-[10px] text-[#757B82] dark:text-[#98A0AA]">{stat.label}</p>
                      <p className="text-[15px] font-semibold text-[#111315] dark:text-[#F3F5F7] tabular-nums">
                        {stat.value}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </GeminiHeroCard>

            <GeminiCard>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div>
                  <p className="text-[12px] font-medium text-[#757B82] dark:text-[#98A0AA]">
                    Weekly Capture Velocity
                  </p>
                  <p className="text-[22px] font-semibold text-[#111315] dark:text-[#F3F5F7] tabular-nums">
                    {jobs.length + browserTabs.length} Signals
                  </p>
                </div>
                <GeminiPill text="Live Sync" tone="lime" />
              </div>
              <OrvionHatchBarChart
                labels={["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]}
                values={[4, 7, 5, 9, 6, 8]}
                highlightIndex={3}
                highlightBadgeText="+32%"
              />
            </GeminiCard>
          </div>

          {/* Curated Roles */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <GeminiSectionHeader
              title="Curated & Archived Roles"
              subtitle={`${filteredJobs.length} roles matching current filters`}
            />
            <div className="flex flex-wrap gap-1.5">
              {["Match Score", "Highest Rating", "Newest"].map((sort) => (
                <GeminiFilterPill
                  key={sort}
                  label={sort}
                  selected={filter.sortMode === sort}
                  onClick={() => updateSortMode(sort)}
                />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredJobs.map((job) => (
              <GeminiCard
                key={job.id}
                onClick={() => setModalJob(job)}
                className="space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <GeminiMonogramBadge initials={job.company.slice(0, 2)} lime={job.matchScore >= 90} />
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-semibold text-[#111315] dark:text-[#F3F5F7] truncate">
                        {job.title}
                      </h3>
                      <p className="text-[12px] text-[#757B82] dark:text-[#98A0AA] truncate">
                        {job.company} • {job.location}
                      </p>
                    </div>
                  </div>
                  <GeminiScoreBadge scorePercent={job.matchScore} />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <GeminiPill text={job.platformName} tone="neutral" />
                  <GeminiPill
                    text={job.stage}
                    tone={job.stage === ApplicationStage.APPLIED ? "lime" : "dark"}
                  />
                  <GeminiPill text={`★ ${job.rating.toFixed(1)}`} tone="neutral" />
                  {job.isSaved && <GeminiPill text="Archived MD" tone="lime" />}
                </div>

                <p className="text-[12px] text-[#757B82] dark:text-[#98A0AA] line-clamp-2">
                  {job.description}
                </p>

                <div className="flex items-center justify-between text-[11px] text-[#757B82] dark:text-[#98A0AA] pt-1">
                  <span className="font-medium text-[#111315] dark:text-[#F3F5F7]">{job.salaryRange}</span>
                  <span>{job.postedDaysAgo === 0 ? "Just captured" : `${job.postedDaysAgo}d ago`}</span>
                </div>
              </GeminiCard>
            ))}
          </div>
        </div>
      )}

      {subTab === 1 && <CandidateVaultPanel />}

      {subTab === 2 && (
        <div className="space-y-3">
          <GeminiSectionHeader
            title="Application Pipeline & Follow-Up Tracker"
            subtitle="Track stages, log JD revisions, detect stale roles & schedule follow-ups"
          />
          {jobs.map((job) => {
            const now = Date.now();
            const isOverdue =
              job.followUpDueAt > 0 &&
              job.followUpDueAt < now &&
              job.stage === ApplicationStage.APPLIED;
            const isStale = now - job.lastActivityAt > 6 * 86_400_000;
            return (
              <GeminiCard key={job.id} className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[16px] font-semibold text-[#111315] dark:text-[#F3F5F7]">
                        {job.title}
                      </h3>
                      <GeminiScoreBadge scorePercent={job.matchScore} />
                    </div>
                    <p className="text-[12px] text-[#757B82] dark:text-[#98A0AA]">
                      {job.company} • {job.platformName} • JD v{job.jdVersion}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {isOverdue && <GeminiPill text="Follow-up Overdue" tone="danger" />}
                    {isStale && <GeminiPill text="Stale >6d" tone="amber" />}
                    {job.isSaved && <GeminiPill text="Archived" tone="lime" />}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {Object.values(ApplicationStage).map((stage) => (
                    <GeminiFilterPill
                      key={stage}
                      label={stage}
                      selected={job.stage === stage}
                      onClick={() => updateJobStage(job, stage)}
                    />
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <OrvionCapsuleButton
                    label="Inspect & AI Autofill"
                    limeFill
                    leadingIcon={<Sparkles className="w-3.5 h-3.5" />}
                    onClick={() => setModalJob(job)}
                  />
                  <OrvionCapsuleButton
                    label="Log JD Revision"
                    leadingIcon={<GitBranch className="w-3.5 h-3.5" />}
                    onClick={() => simulateJdRevision(job)}
                  />
                  <OrvionCapsuleButton
                    label="Mark Followed Up (+5d)"
                    onClick={() => markJobFollowedUp(job)}
                  />
                </div>
              </GeminiCard>
            );
          })}
        </div>
      )}

      {subTab === 3 && <SocialPublisherPanel />}

      {subTab === 4 && <DailyProductivitySuite />}

      {subTab === 5 && <PowerSuiteHub />}

      {editingPlatform !== undefined && (
        <PlatformManagerModal
          existing={editingPlatform}
          onClose={() => setEditingPlatform(undefined)}
        />
      )}

      {modalJob && (
        <JobAiAutofillModal job={modalJob} onClose={() => setModalJob(null)} />
      )}

      {autofillTarget && (
        <FullAutofillModal
          platform={autofillTarget.platform}
          detectedSignup={autofillTarget.detected}
          onFillWebsite={autofillTarget.fillFn}
          onClose={() => setAutofillTarget(null)}
        />
      )}
    </div>
  );
};

const PlatformPaneCard: React.FC<{
  platform: PlatformEntity;
  isFocused: boolean;
  searchQuery: string;
  matchingJobs: JobListingEntity[];
  onToggleFocus: () => void;
  onToggleLivePreview: () => void;
  onEdit: () => void;
  onOpenTab: (url: string, title?: string) => void;
  onCaptureJob: (title: string, url: string) => void;
  onUpdateOverride: (sortOv: string, filterOv: string) => void;
  onSelectJob: (job: JobListingEntity) => void;
  onOpenFullAutofill: (
    detected?: { email?: string; handle?: string; url?: string } | null,
    fillFn?: (customEmail?: string, customHandle?: string) => void
  ) => void;
  onNotify: (msg: string) => void;
}> = ({
  platform,
  isFocused,
  searchQuery,
  matchingJobs,
  onToggleFocus,
  onToggleLivePreview,
  onEdit,
  onOpenTab,
  onCaptureJob,
  onUpdateOverride,
  onSelectJob,
  onOpenFullAutofill,
  onNotify,
}) => {
  const { platforms, buildAutofillMessagePayload } = useNexus();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [captureTitle, setCaptureTitle] = useState("");
  const [showCaptureInput, setShowCaptureInput] = useState(false);
  const [showReader, setShowReader] = useState(false);
  const [detectedSignup, setDetectedSignup] = useState<{
    email?: string;
    handle?: string;
    url?: string;
  } | null>(null);
  const allPlatformIds = useMemo(() => platforms.map((p) => p.id), [platforms]);
  const {
    showViewControls,
    setShowViewControls,
    toggleViewControls,
    viewZoom,
    viewWidthMode,
    viewHeight,
    cardWidthPref,
    persistPaneView,
    applyViewToAllTabs,
    resetPaneView,
    iframeStyle,
    hasCustomView,
  } = usePaneViewPrefs(platform.id, {
    defaultHeight: 330,
    allPaneKeys: allPlatformIds,
    onNotify,
  });

  const livePreviewActive = platform.livePreviewEnabled ?? true;

  const effectiveUrl = useMemo(() => {
    if (!searchQuery.trim() || !platform.broadcastSearchEnabled) return platform.url;
    const q = encodeURIComponent(searchQuery.trim());
    if (platform.name.toLowerCase().includes("linkedin")) {
      return `https://www.linkedin.com/jobs/search/?keywords=${q}`;
    }
    if (platform.name.toLowerCase().includes("indeed")) {
      return `https://www.indeed.com/jobs?q=${q}`;
    }
    if (platform.name.toLowerCase().includes("x")) {
      return `https://x.com/search?q=${q}`;
    }
    return `${platform.url}${platform.url.includes("?") ? "&" : "?"}q=${q}`;
  }, [platform.broadcastSearchEnabled, platform.name, platform.url, searchQuery]);

  const proxyUrl = useMemo(
    () => getEmbedUrl(effectiveUrl, platform.cookieContextId),
    [effectiveUrl, platform.cookieContextId]
  );

  // Listen for iframe autofill results & detected signups from THIS card's iframe
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const data = event.data as {
        type?: string;
        requestId?: string;
        filledCount?: number;
        email?: string;
        handle?: string;
        url?: string;
      };
      if (data?.type === "NEXUS_AUTOFILL_RESULT") {
        // Skip agent-wide broadcast fills; the Agent widget emits a single aggregated receipt.
        if (data.requestId) return;
        onNotify(
          data.filledCount
            ? `Autofilled ${data.filledCount} fields in ${platform.name}`
            : `No matching form inputs found on current ${platform.name} page — use Full Autofill`
        );
      } else if (data?.type === "NEXUS_DETECTED_SIGNUP" && (data.email || data.handle)) {
        setDetectedSignup({ email: data.email, handle: data.handle, url: data.url });
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [onNotify, platform.name]);

  const triggerIframeAutofill = (customEmail?: string, customHandle?: string) => {
    if (!iframeRef.current?.contentWindow) {
      onNotify(`Enable the live view globe on ${platform.name} to autofill directly`);
      return;
    }
    const payload = buildAutofillMessagePayload(platform);
    if (customEmail) payload.fields.email = customEmail;
    if (customHandle) payload.fields.handle = customHandle;
    iframeRef.current.contentWindow.postMessage(payload, "*");
    recordActivity({
      category: "AUTOFILL",
      title: `Autofill triggered on ${platform.name}`,
      target: platform.name,
    });
  };

  const categoryLabel =
    platform.category.charAt(0) + platform.category.slice(1).toLowerCase();
  const adapterLabel =
    platform.adapterMode === "DEDICATED" ? "Dedicated" : "Generic";
  const signupsCount = platform.savedSignups?.length ?? 0;

  return (
    <GeminiCard className="space-y-3">
      {/* Header matching attached screenshots */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <GeminiMonogramBadge initials={platform.name.slice(0, 2)} lime={isFocused} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-[16px] font-semibold text-[#111315] dark:text-[#F3F5F7] truncate">
                {platform.name}
              </h3>
              {signupsCount > 0 && (
                <GeminiPill text={`${signupsCount} signup`} tone="lime" />
              )}
            </div>
            <p className="text-[11px] text-[#757B82] dark:text-[#98A0AA] truncate">
              {categoryLabel} • {adapterLabel}
              {platform.savedSignups?.[0]?.emailOrGmail
                ? ` • ${platform.savedSignups[0].emailOrGmail}`
                : ""}
            </p>
          </div>
        </div>

        {/* 4 Circular Header Action Buttons matching screenshots */}
        <div className="flex items-center gap-1.5 shrink-0">
          <MiniIconButton
            icon={<ExternalLink className="w-3.5 h-3.5" />}
            title="Open Full Tab"
            onClick={() => onOpenTab(effectiveUrl, platform.name)}
          />
          {livePreviewActive && (
            <MiniIconButton
              icon={<BookOpen className="w-3.5 h-3.5" />}
              title="Reader Mode (Live Page Text)"
              onClick={() => setShowReader(true)}
            />
          )}
          {livePreviewActive && (
            <MiniIconButton
              icon={<SlidersHorizontal className="w-3.5 h-3.5" />}
              title={`Resize Website View (${Math.round(viewZoom * 100)}%)`}
              selected={hasCustomView}
              onClick={toggleViewControls}
            />
          )}
          <MiniIconButton
            icon={<Globe className="w-3.5 h-3.5" />}
            title="Toggle Internal Live Web View"
            selected={livePreviewActive}
            onClick={onToggleLivePreview}
          />
          <MiniIconButton
            icon={isFocused ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            title={isFocused ? "Restore split view" : "Focus pane"}
            selected={isFocused}
            onClick={onToggleFocus}
          />
          <MiniIconButton
            icon={<Pencil className="w-3.5 h-3.5" />}
            title="Edit Platform & Signups"
            onClick={onEdit}
          />
        </div>
      </div>

      {/* Embedded Live Website Frame inside Platform Pane (Fixed outer box size!) */}
      {livePreviewActive && (
        <div className="space-y-2">
          <div
            style={{ height: `${isFocused ? Math.max(460, viewHeight) : viewHeight}px` }}
            className="relative rounded-[18px] overflow-hidden border border-[#E0E3E6] dark:border-[#2B313A] bg-white"
          >
            {/* Zoom/resize controls open cleanly from the pane header sliders button (no floating badge overlapping website corners). */}

            {/* Collapsible Overlay Resize Controls INSIDE pane — zero layout shift! */}
            {showViewControls && (
              <PaneViewScaleOverlay
                viewZoom={viewZoom}
                viewWidthMode={viewWidthMode}
                viewHeight={viewHeight}
                cardWidthPref={cardWidthPref}
                onChange={persistPaneView}
                onApplyAll={applyViewToAllTabs}
                onReset={resetPaneView}
                onClose={() => setShowViewControls(false)}
              />
            )}

            <div className="w-full h-full overflow-auto">
              <iframe
                ref={iframeRef}
                src={proxyUrl}
                title={`${platform.name} internal live pane`}
                style={iframeStyle}
                className="border-0 bg-white block"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              />
            </div>
          </div>

          {detectedSignup && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#EFFCC2] dark:bg-[#2B3510] px-3 py-2 text-[12px]">
              <span className="font-medium text-[#111315] dark:text-[#C6F432]">
                Detected signup: {detectedSignup.email || detectedSignup.handle}
              </span>
              <OrvionCapsuleButton
                label="Save in Platform"
                limeFill
                onClick={() => onOpenFullAutofill(detectedSignup, triggerIframeAutofill)}
              />
            </div>
          )}
        </div>
      )}

      {showReader && (
        <EmbeddedReaderModal
          title={platform.name}
          url={effectiveUrl}
          iframeRef={iframeRef}
          onClose={() => setShowReader(false)}
        />
      )}

      {/* Matched feeds inside pane (shown compactly when preview is collapsed or focused) */}
      {!livePreviewActive && matchingJobs.length > 0 && (
        <div className="space-y-1.5">
          {matchingJobs.slice(0, isFocused ? 5 : 2).map((job) => (
            <button
              key={job.id}
              type="button"
              onClick={() => onSelectJob(job)}
              className="w-full text-left rounded-xl bg-[#F6F7F7] dark:bg-[#1D2126] px-3 py-2 flex items-center justify-between gap-2 hover:ring-1 hover:ring-[#C6F432]/50 cursor-pointer"
            >
              <div className="min-w-0">
                <p className="text-[12px] font-semibold text-[#111315] dark:text-[#F3F5F7] truncate">
                  {job.title}
                </p>
                <p className="text-[11px] text-[#757B82] dark:text-[#98A0AA] truncate">
                  {job.company} • {job.salaryRange}
                </p>
              </div>
              <GeminiScoreBadge scorePercent={job.matchScore} />
            </button>
          ))}
        </div>
      )}

      {showCaptureInput && (
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={captureTitle}
            onChange={(e) => setCaptureTitle(e.target.value)}
            placeholder={`Role title on ${platform.name}...`}
            className="flex-1 rounded-full border border-[#E0E3E6] dark:border-[#2B313A] bg-[#F6F7F7] dark:bg-[#1D2126] px-3 py-1.5 text-[12px]"
          />
          <OrvionCapsuleButton
            label="Save"
            limeFill
            onClick={() => {
              onCaptureJob(captureTitle || `${platform.name} Role`, effectiveUrl);
              setCaptureTitle("");
              setShowCaptureInput(false);
            }}
          />
        </div>
      )}

      {/* Primary Action Buttons matching screenshots (Full Tab + Capture JD + Autofill/Signups) */}
      <div className="flex flex-wrap items-center justify-center sm:justify-between gap-2 pt-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <OrvionCapsuleButton
            label="Autofill"
            leadingIcon={<Wand2 className="w-3.5 h-3.5" />}
            onClick={() => triggerIframeAutofill()}
          />
          <OrvionCapsuleButton
            label={`Signups & View (${signupsCount})`}
            leadingIcon={<UserCheck className="w-3.5 h-3.5" />}
            onClick={() => onOpenFullAutofill(detectedSignup, triggerIframeAutofill)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <OrvionCapsuleButton
            label="Full Tab"
            leadingIcon={<ExternalLink className="w-3.5 h-3.5" />}
            onClick={() => onOpenTab(effectiveUrl, platform.name)}
          />
          <OrvionCapsuleButton
            label="Capture JD"
            limeFill
            leadingIcon={<FileText className="w-3.5 h-3.5" />}
            onClick={() => setShowCaptureInput((v) => !v)}
          />
        </div>
      </div>

      {/* Bottom Broadcast + Filter/Sort Footer matching screenshots */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E0E3E6]/70 dark:border-[#2B313A]">
        <span className="inline-flex items-center gap-1.5 text-[11px] text-[#757B82] dark:text-[#98A0AA]">
          <span
            className={`w-2 h-2 rounded-full ${
              platform.broadcastSearchEnabled ? "bg-[#C6F432]" : "bg-[#757B82]"
            }`}
          />
          {platform.broadcastSearchEnabled ? "Broadcast" : "Standalone"}
        </span>

        <div className="flex items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => {
              const next =
                platform.filterOverride === "All"
                  ? "Remote"
                  : platform.filterOverride === "Remote"
                    ? "Full-time"
                    : "All";
              onUpdateOverride(platform.sortOverride, next);
            }}
            className="px-3 py-1 rounded-full bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] text-[#111315] dark:text-[#F3F5F7] cursor-pointer"
          >
            {platform.filterOverride}
          </button>
          <button
            type="button"
            onClick={() => {
              const next =
                platform.sortOverride === "Default"
                  ? "Newest"
                  : platform.sortOverride === "Newest"
                    ? "Relevant"
                    : "Default";
              onUpdateOverride(next, platform.filterOverride);
            }}
            className="px-3 py-1 rounded-full bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] text-[#111315] dark:text-[#F3F5F7] cursor-pointer"
          >
            {platform.sortOverride}
          </button>
        </div>
      </div>
    </GeminiCard>
  );
};
