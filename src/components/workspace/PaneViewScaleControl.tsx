import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Grip, Minus, Plus, X, ZoomIn } from "lucide-react";

export type PaneViewWidthMode = "auto" | "desktop" | "tablet" | "mobile";

export interface PaneViewPref {
  zoom?: number;
  widthMode?: PaneViewWidthMode;
  heightPx?: number;
  staticCardWidthPx?: number;
}

export const PANE_VIEW_PREFS_KEY = "mecotab_pane_view_prefs";
export const PANE_VIEW_APPLY_ALL_EVENT = "mecotab_pane_view_apply_all";
export const DEFAULT_PANE_VIEW_HEIGHT = 330;

function readPrefsMap(): Record<string, PaneViewPref> {
  try {
    const raw = localStorage.getItem(PANE_VIEW_PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, PaneViewPref>)
      : {};
  } catch {
    return {};
  }
}

function writePrefsMap(map: Record<string, PaneViewPref>): void {
  try {
    localStorage.setItem(PANE_VIEW_PREFS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota
  }
}

function clampZoom(value: number): number {
  return Math.max(0.4, Math.min(1.5, Number(value.toFixed(2))));
}

function clampHeight(value: number): number {
  return Math.max(200, Math.min(760, Math.round(value)));
}

function normalizeCardWidth(value: unknown): number {
  return typeof value === "number" && value >= 280 && value <= 900 ? value : 0;
}

function normalizeWidthMode(value: unknown): PaneViewWidthMode {
  return value === "desktop" || value === "tablet" || value === "mobile"
    ? value
    : "auto";
}

export function buildScaledIframeStyle(
  viewZoom: number,
  viewWidthMode: PaneViewWidthMode
): React.CSSProperties {
  return {
    transform: viewZoom === 1 ? undefined : `scale(${viewZoom})`,
    transformOrigin: "top left",
    width:
      viewWidthMode === "desktop"
        ? "1280px"
        : viewWidthMode === "tablet"
        ? "768px"
        : viewWidthMode === "mobile"
        ? "390px"
        : `${(100 / viewZoom).toFixed(2)}%`,
    height: `${(100 / viewZoom).toFixed(2)}%`,
  };
}

export function useStaticCardWidthPref(): number {
  const [staticCardWidthPx, setStaticCardWidthPx] = useState<number>(() =>
    normalizeCardWidth(readPrefsMap().__default__?.staticCardWidthPx)
  );

  useEffect(() => {
    const onApplyAll = (evt: Event) => {
      const detail = (evt as CustomEvent<PaneViewPref>).detail;
      if (detail && typeof detail.staticCardWidthPx === "number") {
        setStaticCardWidthPx(normalizeCardWidth(detail.staticCardWidthPx));
      }
    };
    window.addEventListener(PANE_VIEW_APPLY_ALL_EVENT, onApplyAll);
    return () =>
      window.removeEventListener(PANE_VIEW_APPLY_ALL_EVENT, onApplyAll);
  }, []);

  return staticCardWidthPx;
}

export interface UsePaneViewPrefsOptions {
  defaultHeight?: number;
  allPaneKeys?: string[];
  onNotify?: (message: string) => void;
}

export function usePaneViewPrefs(
  paneKey: string,
  options?: UsePaneViewPrefsOptions
) {
  const defaultHeight = options?.defaultHeight ?? DEFAULT_PANE_VIEW_HEIGHT;
  const allPaneKeys = options?.allPaneKeys;
  const onNotify = options?.onNotify;

  const [showViewControls, setShowViewControls] = useState(false);

  const [viewZoom, setViewZoom] = useState<number>(() => {
    const map = readPrefsMap();
    const saved = map[paneKey]?.zoom ?? map.__default__?.zoom;
    return typeof saved === "number" && saved >= 0.4 && saved <= 1.5 ? saved : 1;
  });

  const [viewWidthMode, setViewWidthMode] = useState<PaneViewWidthMode>(() => {
    const map = readPrefsMap();
    return normalizeWidthMode(
      map[paneKey]?.widthMode ?? map.__default__?.widthMode
    );
  });

  const [viewHeight, setViewHeight] = useState<number>(() => {
    const map = readPrefsMap();
    const saved = map[paneKey]?.heightPx ?? map.__default__?.heightPx;
    return typeof saved === "number" && saved >= 200 && saved <= 760
      ? saved
      : defaultHeight;
  });

  const [cardWidthPref, setCardWidthPref] = useState<number>(() =>
    normalizeCardWidth(readPrefsMap().__default__?.staticCardWidthPx)
  );

  // Reload per-pane values when paneKey changes
  useEffect(() => {
    const map = readPrefsMap();
    const savedZoom = map[paneKey]?.zoom ?? map.__default__?.zoom;
    setViewZoom(
      typeof savedZoom === "number" && savedZoom >= 0.4 && savedZoom <= 1.5
        ? savedZoom
        : 1
    );
    setViewWidthMode(
      normalizeWidthMode(map[paneKey]?.widthMode ?? map.__default__?.widthMode)
    );
    const savedHeight = map[paneKey]?.heightPx ?? map.__default__?.heightPx;
    setViewHeight(
      typeof savedHeight === "number" && savedHeight >= 200 && savedHeight <= 760
        ? savedHeight
        : defaultHeight
    );
    setCardWidthPref(normalizeCardWidth(map.__default__?.staticCardWidthPx));
  }, [paneKey, defaultHeight]);

  // Listen for global "Apply to All" broadcasts from any hub
  useEffect(() => {
    const onApplyAll = (evt: Event) => {
      const detail = (evt as CustomEvent<PaneViewPref>).detail;
      if (!detail) return;
      if (
        typeof detail.zoom === "number" &&
        detail.zoom >= 0.4 &&
        detail.zoom <= 1.5
      ) {
        setViewZoom(detail.zoom);
      }
      if (
        detail.widthMode === "auto" ||
        detail.widthMode === "desktop" ||
        detail.widthMode === "tablet" ||
        detail.widthMode === "mobile"
      ) {
        setViewWidthMode(detail.widthMode);
      }
      if (
        typeof detail.heightPx === "number" &&
        detail.heightPx >= 200 &&
        detail.heightPx <= 760
      ) {
        setViewHeight(detail.heightPx);
      }
      if (typeof detail.staticCardWidthPx === "number") {
        setCardWidthPref(normalizeCardWidth(detail.staticCardWidthPx));
      }
    };
    window.addEventListener(PANE_VIEW_APPLY_ALL_EVENT, onApplyAll);
    return () =>
      window.removeEventListener(PANE_VIEW_APPLY_ALL_EVENT, onApplyAll);
  }, []);

  const persistPaneView = useCallback(
    (
      nextZoom: number,
      nextWidth: PaneViewWidthMode,
      nextHeight: number = viewHeight
    ) => {
      const clamped = clampZoom(nextZoom);
      const clampedH = clampHeight(nextHeight);
      setViewZoom(clamped);
      setViewWidthMode(nextWidth);
      setViewHeight(clampedH);
      const map = readPrefsMap();
      map[paneKey] = {
        zoom: clamped,
        widthMode: nextWidth,
        heightPx: clampedH,
      };
      writePrefsMap(map);
    },
    [paneKey, viewHeight]
  );

  const applyViewToAllTabs = useCallback(
    (overrideCardWidth?: number) => {
      const clamped = clampZoom(viewZoom);
      const clampedH = clampHeight(viewHeight);
      const nextCardW =
        overrideCardWidth !== undefined
          ? normalizeCardWidth(overrideCardWidth)
          : cardWidthPref;
      setCardWidthPref(nextCardW);
      const map = readPrefsMap();
      map.__default__ = {
        zoom: clamped,
        widthMode: viewWidthMode,
        heightPx: clampedH,
        staticCardWidthPx: nextCardW,
      };
      // Sync all previously saved panes across every tab category
      for (const existingKey of Object.keys(map)) {
        if (existingKey === "__default__") continue;
        map[existingKey] = {
          zoom: clamped,
          widthMode: viewWidthMode,
          heightPx: clampedH,
        };
      }
      map[paneKey] = {
        zoom: clamped,
        widthMode: viewWidthMode,
        heightPx: clampedH,
      };
      if (allPaneKeys) {
        for (const k of allPaneKeys) {
          map[k] = {
            zoom: clamped,
            widthMode: viewWidthMode,
            heightPx: clampedH,
          };
        }
      }
      writePrefsMap(map);
      window.dispatchEvent(
        new CustomEvent<PaneViewPref>(PANE_VIEW_APPLY_ALL_EVENT, {
          detail: {
            zoom: clamped,
            widthMode: viewWidthMode,
            heightPx: clampedH,
            staticCardWidthPx: nextCardW,
          },
        })
      );
      if (onNotify) {
        const widthLabel = nextCardW > 0 ? `${nextCardW}px wide` : "Fluid width";
        onNotify(
          `Locked ${Math.round(clamped * 100)}% zoom • ${clampedH}px tall • ${widthLabel} on all tabs`
        );
      }
    },
    [
      allPaneKeys,
      cardWidthPref,
      onNotify,
      paneKey,
      viewHeight,
      viewWidthMode,
      viewZoom,
    ]
  );

  const resetPaneView = useCallback(() => {
    persistPaneView(1, "auto", defaultHeight);
  }, [defaultHeight, persistPaneView]);

  const iframeStyle = useMemo(
    () => buildScaledIframeStyle(viewZoom, viewWidthMode),
    [viewZoom, viewWidthMode]
  );

  const hasCustomView =
    showViewControls ||
    viewZoom !== 1 ||
    viewWidthMode !== "auto" ||
    viewHeight !== defaultHeight;

  return {
    showViewControls,
    setShowViewControls,
    toggleViewControls: () => setShowViewControls((v) => !v),
    viewZoom,
    viewWidthMode,
    viewHeight,
    cardWidthPref,
    persistPaneView,
    applyViewToAllTabs,
    resetPaneView,
    iframeStyle,
    hasCustomView,
  };
}

export interface PaneViewScaleOverlayProps {
  viewZoom: number;
  viewWidthMode: PaneViewWidthMode;
  viewHeight: number;
  cardWidthPref: number;
  onChange: (
    nextZoom: number,
    nextWidth: PaneViewWidthMode,
    nextHeight: number
  ) => void;
  onApplyAll: (overrideCardWidth?: number) => void;
  onReset: () => void;
  onClose: () => void;
  hideHeightAndCardWidth?: boolean;
  hideCardWidth?: boolean;
  className?: string;
}

export const PaneViewScaleOverlay: React.FC<PaneViewScaleOverlayProps> = ({
  viewZoom,
  viewWidthMode,
  viewHeight,
  cardWidthPref,
  onChange,
  onApplyAll,
  onReset,
  onClose,
  hideHeightAndCardWidth = false,
  hideCardWidth = false,
  className,
}) => {
  return (
    <div
      className={
        className ??
        "absolute top-2 left-2 right-2 z-20 max-h-[calc(100%-16px)] overflow-y-auto rounded-2xl bg-[#111315]/94 backdrop-blur-md border border-[#2B313A] px-3 py-2.5 text-white shadow-xl space-y-2.5"
      }
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold flex items-center gap-1.5">
          <ZoomIn className="w-3.5 h-3.5 text-[#C6F432]" />
          <span>Website View &amp; Static Size</span>
          <span className="text-[#C6F432] font-mono tabular-nums">
            {Math.round(viewZoom * 100)}%
          </span>
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onApplyAll()}
            title="Apply this exact zoom, height & card width to all mini-tabs"
            aria-label="Apply size and zoom to all mini-tabs"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#C6F432] hover:bg-[#D5FA62] text-[#111315] text-[10px] font-bold cursor-pointer transition-colors"
          >
            <Grip className="w-3 h-3" />
            <span>All</span>
          </button>
          <button
            type="button"
            onClick={onReset}
            className="px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/20 text-[10px] font-medium cursor-pointer"
          >
            Reset
          </button>
          <button
            type="button"
            aria-label="Hide resize controls"
            onClick={onClose}
            className="w-6 h-6 rounded-full bg-white/10 hover:bg-[#C6F432] hover:text-[#111315] flex items-center justify-center cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Zoom Slider */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label="Zoom out website view"
          onClick={() => onChange(viewZoom - 0.1, viewWidthMode, viewHeight)}
          className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0"
        >
          <Minus className="w-3 h-3" />
        </button>
        <input
          type="range"
          min={40}
          max={150}
          step={5}
          value={Math.round(viewZoom * 100)}
          onChange={(e) =>
            onChange(Number(e.target.value) / 100, viewWidthMode, viewHeight)
          }
          className="flex-1 accent-[#C6F432] cursor-pointer"
        />
        <button
          type="button"
          aria-label="Zoom in website view"
          onClick={() => onChange(viewZoom + 0.1, viewWidthMode, viewHeight)}
          className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0"
        >
          <Plus className="w-3 h-3" />
        </button>
      </div>

      {/* Zoom Presets + Inner Page Viewport Width */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1">
          {[0.5, 0.65, 0.75, 0.9, 1, 1.25].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => onChange(preset, viewWidthMode, viewHeight)}
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer ${
                Math.abs(viewZoom - preset) < 0.03
                  ? "bg-[#C6F432] text-[#111315]"
                  : "bg-white/10 text-white/80 hover:bg-white/20"
              }`}
            >
              {Math.round(preset * 100)}%
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {(
            [
              { id: "auto", label: "Auto" },
              { id: "desktop", label: "1280px" },
              { id: "tablet", label: "768px" },
              { id: "mobile", label: "390px" },
            ] as const
          ).map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() =>
                onChange(
                  w.id === "desktop" && viewZoom === 1 ? 0.5 : viewZoom,
                  w.id,
                  viewHeight
                )
              }
              className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-semibold cursor-pointer ${
                viewWidthMode === w.id
                  ? "bg-white text-[#111315]"
                  : "bg-white/10 text-white/75 hover:bg-white/20"
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>
      </div>

      {/* Static Window Height + Constant Card Width */}
      {!hideHeightAndCardWidth && (
        <div className="pt-2 border-t border-white/12 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold text-white/75">
              Static Height:{" "}
              <strong className="text-[#C6F432] font-mono tabular-nums">
                {viewHeight}px
              </strong>
            </span>
            <div className="flex items-center gap-1">
              {[260, 330, 420, 520].map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => onChange(viewZoom, viewWidthMode, h)}
                  className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-semibold cursor-pointer ${
                    viewHeight === h
                      ? "bg-[#C6F432] text-[#111315]"
                      : "bg-white/10 text-white/75 hover:bg-white/20"
                  }`}
                >
                  {h}
                </button>
              ))}
            </div>
          </div>
          <input
            type="range"
            min={200}
            max={680}
            step={10}
            value={viewHeight}
            onChange={(e) =>
              onChange(viewZoom, viewWidthMode, Number(e.target.value))
            }
            className="w-full accent-[#C6F432] cursor-pointer"
          />

          {!hideCardWidth && (
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-[10px] font-semibold text-white/75">
                Constant Width (All):
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {[
                  { val: 0, label: "Fluid" },
                  { val: 360, label: "360" },
                  { val: 440, label: "440" },
                  { val: 520, label: "520" },
                  { val: 640, label: "640" },
                ].map((cw) => (
                  <button
                    key={cw.val}
                    type="button"
                    onClick={() => onApplyAll(cw.val)}
                    className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-semibold cursor-pointer ${
                      cardWidthPref === cw.val
                        ? "bg-white text-[#111315]"
                        : "bg-white/10 text-white/75 hover:bg-white/20"
                    }`}
                  >
                    {cw.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
