import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  BookOpen,
  ChevronDown,
  ExternalLink,
  Lock,
  Monitor,
  MoreVertical,
  Plus,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Star,
  X,
} from "lucide-react";
import { useNexus } from "../../context/NexusContext";
import {
  getEmbedUrl,
  getSandboxDevPreviewHtmlAsync,
  isChromeExtensionRuntime,
  isSandboxRunnerUrl,
  openInChromeTab,
  setChromeDesktopMode,
} from "../../utils/chromeExtSync";
import {
  GeminiFilterPill,
  OrvionCapsuleButton,
} from "../BrandAndPrimitives";
import { BrowserActionsModal, BrowserLibraryModal } from "./BrowserLibraryModals";
import { RecentTabsSwitcher } from "./RecentTabsSwitcher";
import { FullAutofillModal } from "../workspace/FullAutofillModal";
import {
  PaneViewScaleOverlay,
  usePaneViewPrefs,
} from "../workspace/PaneViewScaleControl";

function displayHostOrUrl(raw: string, focused: boolean): string {
  if (focused) return raw;
  if (raw.startsWith("/api/dev/preview/")) return "mecotab.local/preview";
  if (isSandboxRunnerUrl(raw)) return "mecotab.local/sandbox";
  try {
    return new URL(raw).hostname.replace(/^www\./, "");
  } catch {
    return raw;
  }
}

export const InAppBrowserOverlay: React.FC = () => {
  const {
    browserTabs,
    activeTabId,
    isBrowserVisible,
    showRecentTabsSwitcher,
    browserBookmarks,
    platforms,
    minimizeInAppBrowser,
    openRecentTabsSwitcher,
    openInAppTab,
    navigateTabUrl,
    syncTabNavigatedUrl,
    tabHistoryStep,
    toggleTabDesktopMode,
    cycleTabZoom,
    toggleBookmarkForTab,
    exportReaderMarkdownDownload,
    captureTabAsJob,
    buildAutofillMessagePayload,
    notifyStatus,
  } = useNexus();

  const activeTab = browserTabs.find((t) => t.id === activeTabId) ?? null;
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const [urlInput, setUrlInput] = useState(activeTab?.url ?? "");
  const [urlFocused, setUrlFocused] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [readerOpen, setReaderOpen] = useState(false);
  const [readerTheme, setReaderTheme] = useState<"Paper" | "Sepia" | "Night">("Night");
  const [readerFontPx, setReaderFontPx] = useState(16);
  const [liveReaderText, setLiveReaderText] = useState<string>("");
  const [showActionsModal, setShowActionsModal] = useState(false);
  const [showFullAutofill, setShowFullAutofill] = useState(false);
  const [detectedSignup, setDetectedSignup] = useState<{
    email?: string;
    handle?: string;
    url?: string;
  } | null>(null);
  const [libraryTab, setLibraryTab] = useState<
    "bookmarks" | "history" | "downloads" | "cookies" | null
  >(null);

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
  } = usePaneViewPrefs(activeTab ? `inapp_${activeTab.id}` : "inapp_default", {
    defaultHeight: 420,
    onNotify: notifyStatus,
  });

  useEffect(() => {
    if (activeTab) {
      setUrlInput(activeTab.url);
      setDetectedSignup(null);
      setLiveReaderText("");
      if (isChromeExtensionRuntime()) {
        void setChromeDesktopMode(
          activeTab.isDesktopMode ? "desktop" : "mobile",
          activeTab.url
        );
      }
    }
  }, [activeTab?.id, activeTab?.url, activeTab?.isDesktopMode]);

  const matchedPlatform =
    platforms.find(
      (p) =>
        p.cookieContextId === activeTab?.cookieContextId ||
        p.name.toLowerCase() === activeTab?.sourcePlatform.toLowerCase()
    ) ?? null;

  // Listen for iframe navigation / autofill / signup detection events
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const data = event.data as {
        type?: string;
        requestId?: string;
        url?: string;
        title?: string;
        runId?: string;
        filledCount?: number;
        email?: string;
        handle?: string;
        text?: string;
      };
      if (data?.type === "MECOTAB_RUNNER_READY" && data.runId) {
        void getSandboxDevPreviewHtmlAsync(data.runId).then((html) => {
          if (html) {
            iframeRef.current?.contentWindow?.postMessage({ type: "MECOTAB_RUN_HTML", html }, "*");
          }
        });
      } else if (data?.type === "NEXUS_NAVIGATED" && data.url) {
        setUrlInput(data.url);
        if (activeTab && data.url !== activeTab.url) {
          syncTabNavigatedUrl(activeTab.id, data.url, data.title);
        }
      } else if (data?.type === "NEXUS_AUTOFILL_RESULT") {
        // Skip agent-wide broadcast fills; the Agent widget emits a single aggregated receipt.
        if (data.requestId) return;
        notifyStatus(
          data.filledCount
            ? `Autofilled ${data.filledCount} fields on this page`
            : "No matching form inputs detected — open Signups & Full View to copy columns"
        );
      } else if (data?.type === "NEXUS_DETECTED_SIGNUP" && (data.email || data.handle)) {
        setDetectedSignup({ email: data.email, handle: data.handle, url: data.url });
      } else if (data?.type === "NEXUS_READER_TEXT_RESULT" && data.text) {
        setLiveReaderText(data.text);
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [activeTab, notifyStatus, syncTabNavigatedUrl]);

  if (!isBrowserVisible) return null;

  if (showRecentTabsSwitcher || !activeTab) {
    return (
      <div className="fixed inset-0 z-40 bg-[#ECEEEF] dark:bg-[#0E1012] overflow-y-auto">
        <RecentTabsSwitcher />
      </div>
    );
  }

  const isBookmarked = browserBookmarks.some((b) => b.url === activeTab.url);
  const canBack = activeTab.historyIndex > 0;
  const canForward = activeTab.historyIndex < activeTab.historyStack.length - 1;
  const isChromeExt = isChromeExtensionRuntime();
  const proxyUrl = getEmbedUrl(activeTab.url, activeTab.cookieContextId, {
    desktop: activeTab.isDesktopMode,
    nonce: reloadNonce,
  });

  const triggerFill = (customEmail?: string, customHandle?: string) => {
    if (!iframeRef.current?.contentWindow) return;
    const payload = buildAutofillMessagePayload(matchedPlatform);
    if (customEmail) payload.fields.email = customEmail;
    if (customHandle) payload.fields.handle = customHandle;
    iframeRef.current.contentWindow.postMessage(payload, "*");
  };

  const readerArticleText = liveReaderText
    ? `${activeTab.title}\n${activeTab.url}\n\n${liveReaderText}`
    : `Role & Signal Brief: ${activeTab.title}
Platform: ${activeTab.sourcePlatform}
Cookie Context: ${activeTab.cookieContextId}
URL: ${activeTab.url}

Highlights captured for MecoTab Reader Mode:
• Live page text loads automatically when Reader Mode opens inside the Chrome extension.
• Tap the Autofill wand in the address bar to inject your selected column titles & Gmail ID.
• Tap the Bookmark-Check button in the bottom dock to capture this JD into your local archive.`;

  const matchCount =
    findQuery.trim().length > 0
      ? readerArticleText.toLowerCase().split(findQuery.toLowerCase()).length - 1
      : 0;

  return (
    <div className="fixed inset-0 z-40 bg-[#ECEEEF] dark:bg-[#0E1012] flex flex-col">
      {/* Sleek Minimal Top Address Bar matching screenshot */}
      <div className="bg-[#0E1012] border-b border-[#1E2229] px-3 py-2 flex items-center gap-1.5 text-[#F3F5F7]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            navigateTabUrl(activeTab.id, urlInput);
            setUrlFocused(false);
          }}
          className="flex-1 min-w-0 h-9 flex items-center gap-2 rounded-full bg-[#16191D] border border-[#2B313A] px-3.5"
        >
          {activeTab.isIncognito ? (
            <Lock className="w-3.5 h-3.5 text-[#C6F432] shrink-0" />
          ) : (
            <Shield className="w-3.5 h-3.5 text-[#98A0AA] shrink-0" />
          )}
          <input
            type="text"
            value={urlFocused ? urlInput : displayHostOrUrl(urlInput, false)}
            onFocus={() => setUrlFocused(true)}
            onBlur={() => setUrlFocused(false)}
            onChange={(e) => setUrlInput(e.target.value)}
            aria-label="Website address"
            className="flex-1 min-w-0 bg-transparent text-[13px] text-[#F3F5F7] focus:outline-none truncate"
          />
        </form>

        <button
          type="button"
          onClick={() => toggleTabDesktopMode(activeTab.id)}
          title="Toggle Desktop / Mobile viewport"
          className={`w-9 h-9 rounded-full border flex items-center justify-center shrink-0 cursor-pointer ${
            activeTab.isDesktopMode
              ? "bg-white text-[#111315] border-transparent"
              : "bg-[#16191D] border-[#2B313A] text-[#F3F5F7]"
          }`}
        >
          {activeTab.isDesktopMode ? (
            <Monitor className="w-4 h-4" />
          ) : (
            <Smartphone className="w-4 h-4" />
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            const stops = [0.75, 0.9, 1, 1.15, 1.25];
            const idx = stops.findIndex((s) => Math.abs(s - viewZoom) < 0.04);
            const next = stops[(idx + 1) % stops.length];
            persistPaneView(next, viewWidthMode, viewHeight);
            cycleTabZoom(activeTab.id);
          }}
          title="Cycle Page Zoom"
          className="w-9 h-9 rounded-full bg-[#16191D] border border-[#2B313A] text-[10px] font-semibold tabular-nums shrink-0 cursor-pointer text-[#98A0AA] flex items-center justify-center"
        >
          {Math.round(viewZoom * 100)}%
        </button>

        {!readerOpen && (
          <button
            type="button"
            onClick={toggleViewControls}
            title={`Website View & Scale Settings (${Math.round(viewZoom * 100)}%)`}
            className={`w-9 h-9 rounded-full border flex items-center justify-center shrink-0 cursor-pointer ${
              hasCustomView
                ? "bg-white text-[#111315] border-transparent"
                : "bg-[#16191D] border-[#2B313A] text-[#F3F5F7]"
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={() => toggleBookmarkForTab(activeTab)}
          title="Toggle Bookmark"
          className={`w-9 h-9 rounded-full border flex items-center justify-center shrink-0 cursor-pointer ${
            isBookmarked
              ? "bg-[#C6F432] text-[#111315] border-transparent"
              : "bg-[#16191D] border-[#2B313A] text-[#F3F5F7]"
          }`}
        >
          <Star className="w-4 h-4" />
        </button>

        {isChromeExt && /^https?:\/\//i.test(activeTab.url) && (
          <button
            type="button"
            onClick={() => {
              if (!openInChromeTab(activeTab.url)) {
                notifyStatus("Use your browser address bar to open this link.");
              }
            }}
            title="Open in Real Chrome Tab"
            className="w-9 h-9 rounded-full bg-[#16191D] border border-[#2B313A] text-[#C6F432] flex items-center justify-center shrink-0 cursor-pointer hover:bg-[#1D2126]"
          >
            <ExternalLink className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowActionsModal(true)}
          title="Autofill, Signups & Browser Tools"
          className="w-9 h-9 rounded-full bg-[#16191D] border border-[#2B313A] text-[#F3F5F7] flex items-center justify-center shrink-0 cursor-pointer"
        >
          <MoreVertical className="w-4 h-4" />
        </button>
      </div>

      {/* Detected Signup Banner */}
      {detectedSignup && (
        <div className="bg-[#EFFCC2] dark:bg-[#2B3510] border-b border-[#C6F432]/40 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <span className="font-medium text-[#111315] dark:text-[#C6F432]">
            Captured form credentials: {detectedSignup.email || detectedSignup.handle}
          </span>
          <OrvionCapsuleButton
            label="Save Signup to Platform"
            limeFill
            onClick={() => setShowFullAutofill(true)}
          />
        </div>
      )}

      {/* Find-in-Page Bar */}
      {findOpen && (
        <div className="bg-white dark:bg-[#16191D] border-b border-[#E0E3E6] dark:border-[#2B313A] px-4 py-2 flex items-center gap-2">
          <input
            type="text"
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            placeholder="Find in reader brief..."
            className="flex-1 rounded-full border border-[#E0E3E6] dark:border-[#2B313A] bg-[#F6F7F7] dark:bg-[#1D2126] px-3 py-1 text-[12px]"
          />
          <span className="text-[11px] text-[#757B82] tabular-nums">{matchCount} matches</span>
          <button type="button" onClick={() => setFindOpen(false)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Edge-to-Edge Live Proxied Website or Reader Viewport (Always Full Screen Width) */}
      <div className="flex-1 min-h-0 overflow-auto flex justify-center bg-[#0E1012]">
        <div
          className={`w-full h-full flex flex-col transition-all ${
            activeTab.isDesktopMode ? "min-w-[1080px]" : ""
          } ${activeTab.forceDark ? "invert hue-rotate-180" : ""}`}
        >
          {readerOpen ? (
            <div
              className={`p-5 sm:p-6 space-y-4 overflow-y-auto h-full ${
                readerTheme === "Paper"
                  ? "bg-white text-[#111315]"
                  : readerTheme === "Sepia"
                    ? "bg-[#FBF3E4] text-[#3B2F1E]"
                    : "bg-[#121417] text-[#E6E9EC]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1.5">
                  {(["Paper", "Sepia", "Night"] as const).map((t) => (
                    <GeminiFilterPill
                      key={t}
                      label={t}
                      selected={readerTheme === t}
                      onClick={() => setReaderTheme(t)}
                    />
                  ))}
                  <GeminiFilterPill
                    label="A-"
                    selected={false}
                    onClick={() => setReaderFontPx((p) => Math.max(12, p - 2))}
                  />
                  <GeminiFilterPill
                    label="A+"
                    selected={false}
                    onClick={() => setReaderFontPx((p) => Math.min(24, p + 2))}
                  />
                </div>
                <div className="flex gap-2">
                  <OrvionCapsuleButton
                    label="Export .MD"
                    limeFill
                    onClick={() =>
                      exportReaderMarkdownDownload(
                        activeTab.title,
                        activeTab.url,
                        readerArticleText
                      )
                    }
                  />
                  <OrvionCapsuleButton
                    label="Exit Reader"
                    leadingIcon={<BookOpen className="w-3.5 h-3.5" />}
                    onClick={() => setReaderOpen(false)}
                  />
                </div>
              </div>
              <pre
                style={{ fontSize: `${Math.round(readerFontPx * (activeTab.textZoom / 100))}px` }}
                className="font-sans whitespace-pre-wrap leading-relaxed"
              >
                {readerArticleText}
              </pre>
            </div>
          ) : (
            <div className="relative w-full h-full overflow-hidden">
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
                  hideHeightAndCardWidth
                />
              )}
              <div className="w-full h-full overflow-auto">
                <iframe
                  key={`${activeTab.id}-${activeTab.isDesktopMode ? "d" : "m"}-${reloadNonce}`}
                  ref={iframeRef}
                  src={proxyUrl}
                  title={activeTab.title}
                  style={
                    viewZoom !== 1 || viewWidthMode !== "auto"
                      ? iframeStyle
                      : activeTab.textZoom !== 100
                      ? {
                          width: `${Math.round(10000 / activeTab.textZoom)}%`,
                          height: `${Math.round(10000 / activeTab.textZoom)}%`,
                          transform: `scale(${activeTab.textZoom / 100})`,
                          transformOrigin: "top left",
                        }
                      : undefined
                  }
                  className="w-full h-full border-0 bg-white block"
                  sandbox={
                    isSandboxRunnerUrl(activeTab.url)
                      ? "allow-scripts allow-forms allow-modals allow-popups"
                      : "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals"
                  }
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Browser Navigation Dock matching screenshot */}
      <div className="bg-[#0E1012] border-t border-[#1E2229] px-3 py-2 flex items-center justify-around sm:justify-center sm:gap-4 text-[#F3F5F7]">
        <button
          type="button"
          disabled={!canBack}
          onClick={() => tabHistoryStep(activeTab.id, -1)}
          title="Back"
          className="w-10 h-10 rounded-full bg-[#16191D] border border-[#2B313A] flex items-center justify-center disabled:opacity-35 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          disabled={!canForward}
          onClick={() => tabHistoryStep(activeTab.id, 1)}
          title="Forward"
          className="w-10 h-10 rounded-full bg-[#16191D] border border-[#2B313A] flex items-center justify-center disabled:opacity-35 cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            setReloadNonce((n) => n + 1);
            navigateTabUrl(activeTab.id, urlInput);
          }}
          title="Reload Page"
          className="w-10 h-10 rounded-full bg-[#16191D] border border-[#2B313A] flex items-center justify-center cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
        </button>

        {/* Center Lime Square Tab Counter Badge matching screenshot */}
        <button
          type="button"
          onClick={openRecentTabsSwitcher}
          title={`Recent Tabs (${browserTabs.length})`}
          className="w-11 h-11 rounded-full bg-[#C6F432] text-[#111315] flex items-center justify-center cursor-pointer hover:bg-[#D7FA66] shadow-md"
        >
          <span className="w-5 h-5 rounded-[5px] border-[1.8px] border-[#111315] flex items-center justify-center text-[11px] font-bold tabular-nums leading-none">
            {browserTabs.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => openInAppTab("https://www.google.com", "Google", "New Tab")}
          title="Open New Tab"
          className="w-10 h-10 rounded-full bg-[#16191D] border border-[#2B313A] flex items-center justify-center cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => captureTabAsJob(activeTab)}
          title="Capture JD / Save Page"
          className="w-10 h-10 rounded-full bg-[#16191D] border border-[#2B313A] flex items-center justify-center cursor-pointer hover:border-[#C6F432]"
        >
          <BookmarkCheck className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={minimizeInAppBrowser}
          title="Minimize Browser"
          className="w-10 h-10 rounded-full bg-[#16191D] border border-[#2B313A] flex items-center justify-center cursor-pointer"
        >
          <ChevronDown className="w-4 h-4" />
        </button>
      </div>

      {showActionsModal && (
        <BrowserActionsModal
          tab={activeTab}
          onOpenFind={() => setFindOpen(true)}
          onToggleReader={() => {
            if (!readerOpen && iframeRef.current?.contentWindow) {
              iframeRef.current.contentWindow.postMessage({ type: "NEXUS_GET_READER_TEXT" }, "*");
            }
            setReaderOpen((v) => !v);
          }}
          onOpenLibrary={(sub) => setLibraryTab(sub)}
          onAutofill={() => triggerFill()}
          onOpenSignups={() => setShowFullAutofill(true)}
          onClose={() => setShowActionsModal(false)}
        />
      )}

      {libraryTab && (
        <BrowserLibraryModal
          initialTab={libraryTab}
          activeTab={activeTab}
          onClose={() => setLibraryTab(null)}
        />
      )}

      {showFullAutofill && (
        <FullAutofillModal
          platform={matchedPlatform}
          detectedSignup={detectedSignup}
          onFillWebsite={triggerFill}
          onClose={() => setShowFullAutofill(false)}
        />
      )}
    </div>
  );
};
