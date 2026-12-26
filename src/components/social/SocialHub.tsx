import React, { useMemo, useRef, useState } from "react";
import {
  Activity,
  BookOpen,
  ExternalLink,
  Globe,
  KeyRound,
  Maximize2,
  Pencil,
  RefreshCw,
  Send,
  SlidersHorizontal,
} from "lucide-react";
import { PlatformCategory, PlatformEntity } from "../../types/nexus";
import { useNexus } from "../../context/NexusContext";
import {
  GeminiCard,
  GeminiFilterPill,
  GeminiMonogramBadge,
  GeminiPill,
  MiniIconButton,
  OrvionCapsuleButton,
} from "../BrandAndPrimitives";
import { PlatformManagerModal } from "../workspace/PlatformManagerModal";
import { FullAutofillModal } from "../workspace/FullAutofillModal";
import { SocialPublisherPanel } from "../workspace/SocialPublisherPanel";
import { getEmbedUrl } from "../../utils/chromeExtSync";
import { EmbeddedReaderModal } from "../browser/EmbeddedReaderModal";
import {
  PaneViewScaleOverlay,
  usePaneViewPrefs,
  useStaticCardWidthPref,
} from "../workspace/PaneViewScaleControl";

export const SocialHub: React.FC = () => {
  const { platforms, openInAppTab, setShowAnalysisModal, notifyStatus } = useNexus();

  const socialPlatforms = useMemo(
    () => platforms.filter((p) => p.category === PlatformCategory.SOCIAL && p.isEnabled),
    [platforms]
  );
  const allSocialIds = useMemo(
    () => socialPlatforms.map((p) => p.id),
    [socialPlatforms]
  );
  const staticCardWidthPx = useStaticCardWidthPref();

  const [socialTab, setSocialTab] = useState<"APPS" | "BROADCAST">("APPS");
  const [selectedId, setSelectedId] = useState<string>("ALL");
  const [refreshMap, setRefreshMap] = useState<Record<string, number>>({});
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>({});
  const [autofillApp, setAutofillApp] = useState<PlatformEntity | null>(null);
  const [editingApp, setEditingApp] = useState<PlatformEntity | null>(null);
  const [showAddSocial, setShowAddSocial] = useState(false);
  const [readerApp, setReaderApp] = useState<PlatformEntity | null>(null);
  const miniIframeRefs = useRef<Record<string, HTMLIFrameElement | null>>({});
  const activeReaderRef = useRef<HTMLIFrameElement | null>(null);

  const displayed = useMemo(() => {
    if (selectedId === "ALL") return socialPlatforms;
    return socialPlatforms.filter((p) => p.id === selectedId);
  }, [selectedId, socialPlatforms]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#757B82]">
            Social & Media Hub / Isolated Sessions • Broadcasts
          </p>
          <h1 className="text-[28px] font-bold tracking-tight text-[#111315] dark:text-[#F3F5F7]">
            Social & Media
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <OrvionCapsuleButton
            label="Analytics"
            leadingIcon={<Activity className="w-3.5 h-3.5" />}
            onClick={() => setShowAnalysisModal(true)}
          />
          <OrvionCapsuleButton
            label="+ Add Social App"
            limeFill
            onClick={() => setShowAddSocial(true)}
          />
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <GeminiFilterPill
          label={`Social & Media Apps (${socialPlatforms.length})`}
          selected={socialTab === "APPS"}
          onClick={() => setSocialTab("APPS")}
        />
        <GeminiFilterPill
          label="Broadcast & Schedule"
          selected={socialTab === "BROADCAST"}
          onClick={() => setSocialTab("BROADCAST")}
        />
      </div>

      {socialTab === "APPS" ? (
        <div className="space-y-4">
          {/* App Selector Icons */}
          <GeminiCard className="p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <GeminiFilterPill
                label="All Media Apps"
                selected={selectedId === "ALL"}
                onClick={() => setSelectedId("ALL")}
              />
              {socialPlatforms.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => setSelectedId((cur) => (cur === app.id ? "ALL" : app.id))}
                  className={`inline-flex items-center gap-2 h-9 px-3 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                    selectedId === app.id
                      ? "bg-[#111315] text-white dark:bg-[#C6F432] dark:text-[#111315]"
                      : "bg-[#F6F7F7] dark:bg-[#1D2126] text-[#111315] dark:text-[#F3F5F7] border border-[#E0E3E6] dark:border-[#2B313A]"
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-[#C6F432] text-[#111315] text-[10px] font-bold flex items-center justify-center">
                    {app.name.slice(0, 2).toUpperCase()}
                  </span>
                  <span>{app.name}</span>
                </button>
              ))}
            </div>
          </GeminiCard>

          {/* Mini Browser Cards */}
          <div
            style={
              staticCardWidthPx > 0
                ? {
                    gridTemplateColumns: `repeat(auto-fill, minmax(0, ${staticCardWidthPx}px))`,
                  }
                : undefined
            }
            className={`grid gap-4 ${
              staticCardWidthPx > 0
                ? "justify-start"
                : "grid-cols-1 lg:grid-cols-2"
            }`}
          >
            {displayed.map((app) => (
              <SocialMiniBrowserCard
                key={app.id}
                app={app}
                allSocialIds={allSocialIds}
                nonce={refreshMap[app.id] || 0}
                collapsed={Boolean(collapsedMap[app.id])}
                onRefresh={() =>
                  setRefreshMap((m) => ({ ...m, [app.id]: (m[app.id] || 0) + 1 }))
                }
                onToggleCollapsed={() =>
                  setCollapsedMap((prev) => ({ ...prev, [app.id]: !prev[app.id] }))
                }
                onOpenTab={(url) =>
                  openInAppTab(url, app.name, app.name, app.cookieContextId)
                }
                onOpenAutofill={() => setAutofillApp(app)}
                onEdit={() => setEditingApp(app)}
                onOpenReader={(el) => {
                  activeReaderRef.current = el;
                  setReaderApp(app);
                }}
                onComposeBroadcast={() => setSocialTab("BROADCAST")}
                registerIframe={(el) => {
                  miniIframeRefs.current[app.id] = el;
                }}
                onNotify={notifyStatus}
              />
            ))}
          </div>
        </div>
      ) : (
        <SocialPublisherPanel />
      )}

      {(showAddSocial || editingApp) && (
        <PlatformManagerModal
          existing={editingApp}
          defaultCategory={PlatformCategory.SOCIAL}
          onClose={() => {
            setShowAddSocial(false);
            setEditingApp(null);
          }}
        />
      )}
      {autofillApp && (
        <FullAutofillModal platform={autofillApp} onClose={() => setAutofillApp(null)} />
      )}
      {readerApp && (
        <EmbeddedReaderModal
          title={readerApp.name}
          url={readerApp.profileUrl || readerApp.url}
          iframeRef={activeReaderRef}
          onClose={() => setReaderApp(null)}
        />
      )}
    </div>
  );
};

interface SocialMiniBrowserCardProps {
  app: PlatformEntity;
  allSocialIds: string[];
  nonce: number;
  collapsed: boolean;
  onRefresh: () => void;
  onToggleCollapsed: () => void;
  onOpenTab: (url: string) => void;
  onOpenAutofill: () => void;
  onEdit: () => void;
  onOpenReader: (el: HTMLIFrameElement | null) => void;
  onComposeBroadcast: () => void;
  registerIframe: (el: HTMLIFrameElement | null) => void;
  onNotify: (msg: string) => void;
}

const SocialMiniBrowserCard: React.FC<SocialMiniBrowserCardProps> = ({
  app,
  allSocialIds,
  nonce,
  collapsed,
  onRefresh,
  onToggleCollapsed,
  onOpenTab,
  onOpenAutofill,
  onEdit,
  onOpenReader,
  onComposeBroadcast,
  registerIframe,
  onNotify,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const targetUrl = app.profileUrl || app.url;
  const proxySrc = getEmbedUrl(targetUrl, app.cookieContextId, { nonce });
  const sigCount = app.savedSignups?.length ?? 0;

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
  } = usePaneViewPrefs(app.id, {
    defaultHeight: 330,
    allPaneKeys: allSocialIds,
    onNotify,
  });

  return (
    <GeminiCard className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <GeminiMonogramBadge
            initials={app.name.slice(0, 2).toUpperCase()}
            lime={app.isPinned}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[15px] font-semibold truncate">{app.name}</span>
              {app.secondaryMetricValue && (
                <GeminiPill text={app.secondaryMetricValue} tone="lime" />
              )}
              {sigCount > 0 && (
                <GeminiPill text={`${sigCount} Signup${sigCount > 1 ? "s" : ""}`} />
              )}
            </div>
            <p className="text-[11px] text-[#757B82] truncate">
              {app.handle || targetUrl}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
          <MiniIconButton
            icon={<ExternalLink className="w-3.5 h-3.5" />}
            title="Open Full Tab"
            onClick={() => onOpenTab(targetUrl)}
          />
          {!collapsed && (
            <MiniIconButton
              icon={<BookOpen className="w-3.5 h-3.5" />}
              title="Reader Mode (Live Page Text)"
              onClick={() => onOpenReader(iframeRef.current)}
            />
          )}
          {!collapsed && (
            <MiniIconButton
              icon={<SlidersHorizontal className="w-3.5 h-3.5" />}
              title={`Website View & Static Size (${Math.round(viewZoom * 100)}%)`}
              selected={hasCustomView}
              onClick={toggleViewControls}
            />
          )}
          <MiniIconButton
            icon={<Globe className="w-3.5 h-3.5" />}
            title={collapsed ? "Show Live Mini Browser" : "Hide Live Mini Browser"}
            selected={!collapsed}
            onClick={onToggleCollapsed}
          />
          <MiniIconButton
            icon={<KeyRound className="w-3.5 h-3.5" />}
            title="Saved Signups & Autofill"
            onClick={onOpenAutofill}
          />
          <MiniIconButton
            icon={<Maximize2 className="w-3.5 h-3.5" />}
            title="Expand Fullscreen Browser"
            onClick={() => onOpenTab(targetUrl)}
          />
          <MiniIconButton
            icon={<Pencil className="w-3.5 h-3.5" />}
            title="Edit Social App"
            onClick={onEdit}
          />
        </div>
      </div>

      {!collapsed && (
        <div className="rounded-[18px] overflow-hidden border border-[#E0E3E6] dark:border-[#2B313A] bg-white dark:bg-[#0E1012]">
          <div className="px-3 py-1.5 bg-[#F6F7F7] dark:bg-[#16191D] border-b border-[#E0E3E6] dark:border-[#2B313A] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Globe className="w-3 h-3 text-[#C6F432] shrink-0" />
              <span className="text-[11px] text-[#757B82] truncate">{targetUrl}</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                title="Reload Mini Browser"
                onClick={onRefresh}
                className="p-1 rounded-md hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
              </button>
              <button
                type="button"
                title="Expand Fullscreen Browser"
                onClick={() => onOpenTab(targetUrl)}
                className="p-1 rounded-md hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div
            style={{ height: `${viewHeight}px` }}
            className="relative bg-white overflow-hidden"
          >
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
                ref={(el) => {
                  iframeRef.current = el;
                  registerIframe(el);
                }}
                src={proxySrc}
                title={`${app.name} Mini Browser`}
                style={iframeStyle}
                className="border-0 bg-white block"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              />
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={onComposeBroadcast}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] cursor-pointer"
        >
          <Send className="w-3 h-3" />
          Compose Broadcast
        </button>
        <button
          type="button"
          onClick={onToggleCollapsed}
          className="text-[11px] text-[#757B82] hover:underline cursor-pointer"
        >
          {collapsed ? "Show Mini Browser" : "Collapse Mini Browser"}
        </button>
      </div>
    </GeminiCard>
  );
};
