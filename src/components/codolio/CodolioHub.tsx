import React, { useMemo, useRef, useState } from "react";
import {
  Activity,
  Award,
  BookMarked,
  BookOpen,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileCode2,
  FilePlus2,
  Folder,
  FolderPlus,
  Globe,
  KeyRound,
  Maximize2,
  Minimize2,
  MoreVertical,
  Pencil,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  AppThemeMode,
  LanguageBookEntry,
  LanguageFunctionTypeItem,
  PlatformCategory,
  PlatformEntity,
} from "../../types/nexus";
import { useNexus } from "../../context/NexusContext";
import { getEmbedUrl } from "../../utils/chromeExtSync";
import { EmbeddedReaderModal } from "../browser/EmbeddedReaderModal";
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
import {
  PaneViewScaleOverlay,
  usePaneViewPrefs,
  useStaticCardWidthPref,
} from "../workspace/PaneViewScaleControl";
import { DsaTrackerPanel } from "./DsaTrackerPanel";
import {
  exportFolderAsZip,
  exportSavedFileAsPdf,
  exportSingleFileAsZip,
} from "../../utils/zipExporter";

type DevTab = "CODING" | "LANGUAGES_FOLDERS" | "BOOKS" | "DSA_TRACKER";

export const CodolioHub: React.FC = () => {
  const {
    platforms,
    proofSnippets,
    settings,
    programmingLanguages,
    languageBooks,
    customBookTabs,
    devFolders,
    dsaProblems,
    syncCodingPlatform,
    promoteCodingPlatformToProof,
    openInAppTab,
    openPdfInStudyHub,
    importPdfFile,
    addProgrammingLanguage,
    addFrameworkToLanguage,
    addFunctionTypeToLanguage,
    deleteFunctionTypeFromLanguage,
    addCustomBookTab,
    deleteCustomBookTab,
    addLanguageBook,
    deleteLanguageBook,
    toggleLanguageBookPinned,
    createDevFolder,
    renameDevFolder,
    deleteDevFolder,
    addFilesToDevFolder,
    updateDevFolderFileContent,
    deleteDevFolderFile,
    runDevFolderInBrowser,
    setShowAnalysisModal,
    notifyStatus,
  } = useNexus();

  const isDarkTheme = settings.themeMode === AppThemeMode.DARK;

  const codingPlatforms = useMemo(
    () => platforms.filter((p) => p.category === PlatformCategory.CODING && p.isEnabled),
    [platforms]
  );
  const allCodingIds = useMemo(
    () => codingPlatforms.map((p) => p.id),
    [codingPlatforms]
  );
  const staticCardWidthPx = useStaticCardWidthPref();
  const runPreviewView = usePaneViewPrefs("codolio_live_run", {
    defaultHeight: 340,
    allPaneKeys: allCodingIds,
    onNotify: notifyStatus,
  });

  // Top-level Developer Hub tabs
  const [devTab, setDevTab] = useState<DevTab>("CODING");

  // Coding Sites states
  const [selectedSiteId, setSelectedSiteId] = useState<string>("ALL");
  const [showAddSiteModal, setShowAddSiteModal] = useState(false);
  const [editingSite, setEditingSite] = useState<PlatformEntity | null>(null);
  const [autofillSite, setAutofillSite] = useState<PlatformEntity | null>(null);
  const [showAnalyticsPanel, setShowAnalyticsPanel] = useState(false);
  const [miniRefreshMap, setMiniRefreshMap] = useState<Record<string, number>>({});
  const [hiddenMiniIds, setHiddenMiniIds] = useState<Record<string, boolean>>({});
  const [readerSite, setReaderSite] = useState<PlatformEntity | null>(null);
  const miniIframeRefs = useRef<Record<string, HTMLIFrameElement | null>>({});
  const activeReaderRef = useRef<HTMLIFrameElement | null>(null);

  // Languages & Folders Mother Tab states
  const [selectedLangId, setSelectedLangId] = useState<string>(
    () => programmingLanguages[0]?.id || "lang_ts"
  );
  const [langSearch, setLangSearch] = useState("");
  const [showAddLangForm, setShowAddLangForm] = useState(false);
  const [newLangName, setNewLangName] = useState("");
  const [newLangParadigm, setNewLangParadigm] = useState("");
  const [newLangSummary, setNewLangSummary] = useState("");
  const [newLangFrameworks, setNewLangFrameworks] = useState("");

  const [newFrameworkText, setNewFrameworkText] = useState("");
  const [showAddFnForm, setShowAddFnForm] = useState(false);
  const [fnName, setFnName] = useState("");
  const [fnKind, setFnKind] = useState<LanguageFunctionTypeItem["kind"]>("Function");
  const [fnSignature, setFnSignature] = useState("");
  const [fnLib, setFnLib] = useState("");
  const [fnDesc, setFnDesc] = useState("");
  const [fnExample, setFnExample] = useState("");

  // Developer Folder Tabs states
  const [activeFolderId, setActiveFolderId] = useState<string>(
    () => devFolders[0]?.id || ""
  );
  const [activeFileId, setActiveFileId] = useState<string>("");
  const [folderMenuOpenId, setFolderMenuOpenId] = useState<string | null>(null);
  const [showNewFolderForm, setShowNewFolderForm] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [newFolderLang, setNewFolderLang] = useState("TypeScript / JavaScript");
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderInput, setRenameFolderInput] = useState("");
  const [showNewFileForm, setShowNewFileForm] = useState(false);
  const [newFileName, setNewFileName] = useState("script.js");
  const [newFileContent, setNewFileContent] = useState("// Write code here\nconsole.log('Hello from NexusDev');");
  const [isRunningFolder, setIsRunningFolder] = useState(false);
  const [folderRunOutput, setFolderRunOutput] = useState<{
    previewUrl: string;
    commandSummary?: string;
    providerLabel?: string;
    stdout?: string;
    stderr?: string;
  } | null>(null);
  const [inlinePreviewFullscreen, setInlinePreviewFullscreen] = useState(false);
  const folderUploadRef = useRef<HTMLInputElement>(null);

  // Books & Custom Created Book Tabs states
  const [activeCustomBookTabId, setActiveCustomBookTabId] = useState<string>("ALL");
  const [bookLangFilter, setBookLangFilter] = useState<string>("ALL");
  const [bookSearch, setBookSearch] = useState("");
  const [showNewBookTabForm, setShowNewBookTabForm] = useState(false);
  const [newBookTabName, setNewBookTabName] = useState("");
  const [newBookTabLang, setNewBookTabLang] = useState("TypeScript / JavaScript");
  const [showAddBookForm, setShowAddBookForm] = useState(false);
  const [bookTitle, setBookTitle] = useState("");
  const [bookAuthor, setBookAuthor] = useState("");
  const [bookCategory, setBookCategory] = useState<LanguageBookEntry["category"]>("Book");
  const [bookLanguageName, setBookLanguageName] = useState("TypeScript / JavaScript");
  const [bookUrl, setBookUrl] = useState("");
  const [bookNotes, setBookNotes] = useState("");
  const bookPdfUploadRef = useRef<HTMLInputElement>(null);
  const bookCodeUploadRef = useRef<HTMLInputElement>(null);

  // Derived active language
  const activeLanguage =
    programmingLanguages.find((l) => l.id === selectedLangId) ?? programmingLanguages[0];

  const filteredLanguageItems = useMemo(() => {
    if (!activeLanguage) return [];
    const q = langSearch.trim().toLowerCase();
    if (!q) return activeLanguage.items;
    return activeLanguage.items.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.frameworkOrLib.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.signature.toLowerCase().includes(q)
    );
  }, [activeLanguage, langSearch]);

  // Derived active folder & active file
  const activeFolder =
    devFolders.find((f) => f.id === activeFolderId) ?? devFolders[0] ?? null;
  const activeFolderFile =
    activeFolder?.files.find((f) => f.id === activeFileId) ?? activeFolder?.files[0] ?? null;

  // Derived coding sites list
  const displayedSites = useMemo(() => {
    if (selectedSiteId === "ALL") return codingPlatforms;
    return codingPlatforms.filter((p) => p.id === selectedSiteId);
  }, [codingPlatforms, selectedSiteId]);

  // Derived books list
  const filteredBooks = useMemo(() => {
    return languageBooks.filter((b) => {
      if (activeCustomBookTabId !== "ALL" && b.customTabId !== activeCustomBookTabId) {
        return false;
      }
      if (bookLangFilter !== "ALL" && b.languageName !== bookLangFilter) {
        return false;
      }
      if (bookSearch.trim()) {
        const q = bookSearch.toLowerCase();
        return (
          b.title.toLowerCase().includes(q) ||
          b.author.toLowerCase().includes(q) ||
          b.notes.toLowerCase().includes(q) ||
          b.languageName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [activeCustomBookTabId, bookLangFilter, bookSearch, languageBooks]);

  // Analytics metrics for toggleable Codolio panel
  const streakDays = [2, 4, 3, 6, 5, 1, 7, 4, 8, 6, 5, 9, 4, 7];
  const topicBuckets = [
    { name: "Dynamic Programming", count: 164, color: "#111315" },
    { name: "Graphs & Trees", count: 192, color: "#3A424E" },
    { name: "Arrays & Binary Search", count: 248, color: "#757B82" },
    { name: "System Design & Kotlin", count: 138, color: "#C6F432" },
  ];

  // Upload arbitrary programming files or PDFs into active Folder Tab
  const handleUploadToFolder = async (files: FileList | null) => {
    if (!files || !activeFolder) return;
    const prepared: Array<{
      name: string;
      content: string;
      language?: string;
      mimeType?: string;
      sizeBytes?: number;
      linkedPdfId?: string;
    }> = [];

    for (const file of Array.from(files)) {
      if (file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf") {
        const importedDoc = await importPdfFile(file, {
          tagsCsv: `${activeFolder.languageName},${activeFolder.name}`,
          author: activeFolder.name,
        });
        prepared.push({
          name: file.name,
          content: `PDF Document linked to Study PDF Reader (${importedDoc?.pageCount ?? 1} pages).\nClick "Open in Study PDF" to read & annotate.`,
          language: "PDF",
          mimeType: "application/pdf",
          sizeBytes: file.size,
          linkedPdfId: importedDoc?.id,
        });
      } else {
        const text = await file.text();
        prepared.push({
          name: file.name,
          content: text,
          language: file.name.split(".").pop()?.toUpperCase() || "CODE",
          mimeType: file.type || "text/plain",
          sizeBytes: file.size,
        });
      }
    }

    if (prepared.length > 0) {
      addFilesToDevFolder(activeFolder.id, prepared);
    }
  };

  const handleRunFolder = async (folderId: string, openFullscreenTab: boolean) => {
    setIsRunningFolder(true);
    setFolderMenuOpenId(null);
    const res = await runDevFolderInBrowser(folderId, openFullscreenTab);
    setIsRunningFolder(false);
    if (res.ok && res.previewUrl) {
      setFolderRunOutput({
        previewUrl: res.previewUrl,
        commandSummary: res.commandSummary,
        providerLabel: res.providerLabel,
        stdout: res.stdout,
        stderr: res.stderr,
      });
    }
  };

  const handleJumpToLanguageBooks = (languageName: string) => {
    setActiveCustomBookTabId("ALL");
    setBookLangFilter(languageName);
    setDevTab("BOOKS");
  };

  const handleUploadBookPdf = async (file: File | undefined) => {
    if (!file) return;
    const targetLang =
      bookLangFilter !== "ALL"
        ? bookLangFilter
        : customBookTabs.find((t) => t.id === activeCustomBookTabId)?.languageName ||
          "TypeScript / JavaScript";
    const doc = await importPdfFile(file, {
      tagsCsv: `${targetLang},Developer Book`,
      author: `${targetLang} Library`,
    });
    if (doc) {
      addLanguageBook({
        languageName: targetLang,
        customTabId: activeCustomBookTabId !== "ALL" ? activeCustomBookTabId : undefined,
        title: doc.title,
        author: doc.author,
        category: "Book",
        notes: `Uploaded PDF (${doc.pageCount} pages). Saved locally & opens in Study PDF.`,
        linkedPdfId: doc.id,
        isPinned: false,
      });
    }
  };

  const handleUploadBookCodeOrText = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    const targetLang =
      bookLangFilter !== "ALL"
        ? bookLangFilter
        : customBookTabs.find((t) => t.id === activeCustomBookTabId)?.languageName ||
          "TypeScript / JavaScript";
    addLanguageBook({
      languageName: targetLang,
      customTabId: activeCustomBookTabId !== "ALL" ? activeCustomBookTabId : undefined,
      title: file.name,
      author: "Local Uploaded File",
      category: "Code File",
      notes: `Uploaded ${file.name} (${text.length} chars). Exportable as structured PDF or ZIP.`,
      fileName: file.name,
      fileContent: text,
      isPinned: false,
    });
  };

  const buildBookExportContent = (book: LanguageBookEntry) => {
    if (book.fileContent) return book.fileContent;
    return [
      `Title: ${book.title}`,
      `Language: ${book.languageName}`,
      `Category: ${book.category}`,
      `Author: ${book.author}`,
      book.referenceUrl ? `Reference URL: ${book.referenceUrl}` : "",
      book.linkedPdfId ? `Linked Study PDF ID: ${book.linkedPdfId}` : "",
      "",
      "Notes & Summary:",
      book.notes || "No notes recorded.",
    ]
      .filter(Boolean)
      .join("\n");
  };

  return (
    <div className="space-y-4">
      {/* Developer Hub Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#757B82]">
            Developer Workspace / Coding • Languages • Folders • Books
          </p>
          <h1 className="text-[28px] font-bold tracking-tight text-[#111315] dark:text-[#F3F5F7]">
            Developer Studio
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <OrvionCapsuleButton
            label="Analytics"
            leadingIcon={<Activity className="w-3.5 h-3.5" />}
            onClick={() => setShowAnalysisModal(true)}
          />
          <OrvionCapsuleButton
            label="Study PDF"
            leadingIcon={<BookOpen className="w-3.5 h-3.5" />}
            onClick={() => openPdfInStudyHub("pdf_sample_0")}
          />
          {devTab === "CODING" && (
            <OrvionCapsuleButton
              label="+ Add Coding Site"
              limeFill
              onClick={() => setShowAddSiteModal(true)}
            />
          )}
        </div>
      </div>

      {/* Primary 3-Tab Developer Switcher */}
      <div className="flex flex-wrap items-center gap-2">
        <GeminiFilterPill
          label={`Coding Sites (${codingPlatforms.length})`}
          selected={devTab === "CODING"}
          onClick={() => setDevTab("CODING")}
        />
        <GeminiFilterPill
          label={`Languages & Folders (${devFolders.length})`}
          selected={devTab === "LANGUAGES_FOLDERS"}
          onClick={() => setDevTab("LANGUAGES_FOLDERS")}
        />
        <GeminiFilterPill
          label={`Books & Custom Tabs (${languageBooks.length})`}
          selected={devTab === "BOOKS"}
          onClick={() => setDevTab("BOOKS")}
        />
        <GeminiFilterPill
          label={`DSA Tracker (${dsaProblems.length})`}
          selected={devTab === "DSA_TRACKER"}
          onClick={() => setDevTab("DSA_TRACKER")}
        />
      </div>

      {/* ============================================================
          TAB 1: COMPETITIVE CODING SITES WITH MINI + FULL BROWSERS
         ============================================================ */}
      {devTab === "CODING" && (
        <div className="space-y-4">
          {/* Interactive Multi-Icon Coding Platform Selector */}
          <GeminiCard className="p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <GeminiFilterPill
                  label="All Platforms"
                  selected={selectedSiteId === "ALL"}
                  onClick={() => setSelectedSiteId("ALL")}
                />
                {codingPlatforms.map((plat) => (
                  <button
                    key={plat.id}
                    type="button"
                    onClick={() =>
                      setSelectedSiteId((cur) => (cur === plat.id ? "ALL" : plat.id))
                    }
                    className={`inline-flex items-center gap-2 h-9 px-3 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                      selectedSiteId === plat.id
                        ? "bg-[#111315] text-white dark:bg-[#C6F432] dark:text-[#111315]"
                        : "bg-[#F6F7F7] dark:bg-[#1D2126] text-[#111315] dark:text-[#F3F5F7] border border-[#E0E3E6] dark:border-[#2B313A]"
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-[#C6F432] text-[#111315] text-[10px] font-bold flex items-center justify-center">
                      {plat.name.slice(0, 2).toUpperCase()}
                    </span>
                    <span>{plat.name}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowAnalyticsPanel((v) => !v)}
                className="text-[12px] font-semibold text-[#111315] dark:text-[#C6F432] hover:underline cursor-pointer"
              >
                {showAnalyticsPanel ? "Hide Codolio Charts" : "Show Codolio Charts"}
              </button>
            </div>
          </GeminiCard>

          {/* Optional Toggleable Codolio Analytics Drawer */}
          {showAnalyticsPanel && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <GeminiCard>
                <p className="text-[14px] font-semibold mb-3">14-Day Coding Streak</p>
                <div className="flex items-end gap-1.5 h-24">
                  {streakDays.map((cnt, idx) => (
                    <div key={idx} className="flex-1 flex flex-col items-center gap-1">
                      <div
                        className="w-full rounded-t-md bg-[#C6F432]"
                        style={{ height: `${Math.max(12, Math.round((cnt / 9) * 72))}px` }}
                      />
                      <span className="text-[9px] text-[#757B82]">{cnt}</span>
                    </div>
                  ))}
                </div>
              </GeminiCard>
              <GeminiCard>
                <p className="text-[14px] font-semibold mb-3">Track Distribution</p>
                <div className="space-y-2.5">
                  {topicBuckets.map((b) => (
                    <div key={b.name} className="space-y-1">
                      <div className="flex justify-between text-[12px]">
                        <span>{b.name}</span>
                        <span className="font-semibold">{b.count}</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#ECEEEF] dark:bg-[#232830] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.round((b.count / 260) * 100)}%`,
                            backgroundColor: b.color,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </GeminiCard>
            </div>
          )}

          {/* Coding Platform Mini-Browser Cards */}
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
            {displayedSites.map((plat) => (
              <CodingPlatformMiniCard
                key={plat.id}
                plat={plat}
                allCodingIds={allCodingIds}
                nonce={miniRefreshMap[plat.id] || 0}
                miniCollapsed={Boolean(hiddenMiniIds[plat.id])}
                proofCount={proofSnippets.length}
                onRefresh={() =>
                  setMiniRefreshMap((m) => ({
                    ...m,
                    [plat.id]: (m[plat.id] || 0) + 1,
                  }))
                }
                onToggleCollapsed={() =>
                  setHiddenMiniIds((prev) => ({
                    ...prev,
                    [plat.id]: !prev[plat.id],
                  }))
                }
                onOpenTab={(url) =>
                  openInAppTab(url, plat.name, plat.name, plat.cookieContextId)
                }
                onOpenAutofill={() => setAutofillSite(plat)}
                onEdit={() => setEditingSite(plat)}
                onOpenReader={(el) => {
                  activeReaderRef.current = el;
                  setReaderSite(plat);
                }}
                onSync={() => syncCodingPlatform(plat)}
                onPromoteProof={() => promoteCodingPlatformToProof(plat)}
                registerIframe={(el) => {
                  miniIframeRefs.current[plat.id] = el;
                }}
                onNotify={notifyStatus}
              />
            ))}
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 2: MOTHER TAB (LANGUAGES + CUSTOM RUNNABLE FOLDER TABS)
         ============================================================ */}
      {devTab === "LANGUAGES_FOLDERS" && (
        <div className="space-y-5">
          {/* SECTION A: CUSTOM PROJECT FOLDER TABS WITH 3-DOT MENU & GEMINI AUTO-RUN */}
          <GeminiCard className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Folder className="w-4 h-4 text-[#C6F432]" />
                  <h2 className="text-[17px] font-bold">
                    Project & Program Folder Tabs
                  </h2>
                </div>
                <p className="text-[12px] text-[#757B82]">
                  Create folder tabs, upload code or PDFs, open the 3-dot menu to auto-run in browser via Gemini AI, or export as PDF & ZIP.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <OrvionCapsuleButton
                  label="+ New Folder Tab"
                  limeFill
                  leadingIcon={<FolderPlus className="w-3.5 h-3.5" />}
                  onClick={() => setShowNewFolderForm((v) => !v)}
                />
              </div>
            </div>

            {showNewFolderForm && (
              <div className="p-3 rounded-2xl bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="Folder Tab Name (e.g. Portfolio UI)"
                  className="h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                />
                <select
                  value={newFolderLang}
                  onChange={(e) => setNewFolderLang(e.target.value)}
                  className="h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                >
                  {programmingLanguages.map((l) => (
                    <option key={l.id} value={l.name}>
                      {l.name}
                    </option>
                  ))}
                  <option value="HTML / CSS / JS">HTML / CSS / JS</option>
                </select>
                <div className="flex gap-2">
                  <OrvionCapsuleButton
                    label="Create Tab"
                    filledDark
                    onClick={() => {
                      if (!newFolderName.trim()) return;
                      const created = createDevFolder(newFolderName, newFolderLang);
                      setActiveFolderId(created.id);
                      setNewFolderName("");
                      setShowNewFolderForm(false);
                    }}
                  />
                  <OrvionCapsuleButton
                    label="Cancel"
                    onClick={() => setShowNewFolderForm(false)}
                  />
                </div>
              </div>
            )}

            {/* Folder Tab Strip with 3-Dot Action Menu */}
            <div className="flex flex-wrap items-center gap-2">
              {devFolders.map((folder) => {
                const isSelected = activeFolder?.id === folder.id;
                const menuOpen = folderMenuOpenId === folder.id;
                return (
                  <div key={folder.id} className="relative flex items-center">
                    <div
                      className={`inline-flex items-center rounded-full border transition-colors ${
                        isSelected
                          ? "bg-[#111315] text-white dark:bg-[#C6F432] dark:text-[#111315] border-transparent"
                          : "bg-[#F6F7F7] dark:bg-[#1D2126] text-[#111315] dark:text-[#F3F5F7] border-[#E0E3E6] dark:border-[#2B313A]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveFolderId(folder.id);
                          setActiveFileId(folder.files[0]?.id || "");
                          setFolderMenuOpenId(null);
                        }}
                        className="pl-3.5 pr-2 py-2 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Folder className="w-3.5 h-3.5" />
                        <span>{folder.name}</span>
                        <span className="opacity-70 text-[10px]">({folder.files.length})</span>
                      </button>

                      {/* Folder 3-Dot Button */}
                      <button
                        type="button"
                        title="Folder 3-Dot Menu (Run Folder, Upload, Export ZIP)"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveFolderId(folder.id);
                          setFolderMenuOpenId((cur) => (cur === folder.id ? null : folder.id));
                        }}
                        className="pr-2.5 pl-1 py-2 opacity-80 hover:opacity-100 cursor-pointer"
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Folder 3-Dot Popover Menu */}
                    {menuOpen && (
                      <div className="absolute left-0 top-11 z-30 w-60 rounded-2xl bg-white dark:bg-[#16191D] border border-[#E0E3E6] dark:border-[#2B313A] shadow-2xl p-1.5 space-y-1">
                        <button
                          type="button"
                          onClick={() => handleRunFolder(folder.id, false)}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-[12px] font-semibold bg-[#C6F432] text-[#111315] hover:bg-[#D7FA66] cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Run Folder (Auto in Browser)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRunFolder(folder.id, true)}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-[12px] font-medium hover:bg-[#F6F7F7] dark:hover:bg-[#1D2126] cursor-pointer"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span>Run Fullscreen Browser Tab</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFolderMenuOpenId(null);
                            folderUploadRef.current?.click();
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-[12px] font-medium hover:bg-[#F6F7F7] dark:hover:bg-[#1D2126] cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Upload Code / Book Files</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFolderMenuOpenId(null);
                            setShowNewFileForm(true);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-[12px] font-medium hover:bg-[#F6F7F7] dark:hover:bg-[#1D2126] cursor-pointer"
                        >
                          <FilePlus2 className="w-3.5 h-3.5" />
                          <span>New Code File</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFolderMenuOpenId(null);
                            const zipName = exportFolderAsZip(folder.name, folder.files);
                            notifyStatus(`Exported ${zipName}`);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-[12px] font-medium hover:bg-[#F6F7F7] dark:hover:bg-[#1D2126] cursor-pointer"
                        >
                          <FileArchive className="w-3.5 h-3.5" />
                          <span>Export Folder (.zip)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFolderMenuOpenId(null);
                            setRenamingFolderId(folder.id);
                            setRenameFolderInput(folder.name);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-[12px] font-medium hover:bg-[#F6F7F7] dark:hover:bg-[#1D2126] cursor-pointer"
                        >
                          <Code2 className="w-3.5 h-3.5" />
                          <span>Rename Folder</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFolderMenuOpenId(null);
                            deleteDevFolder(folder.id);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-[12px] font-medium text-red-500 hover:bg-red-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete Folder</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {renamingFolderId && (
              <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-[#F6F7F7] dark:bg-[#1D2126]">
                <input
                  value={renameFolderInput}
                  onChange={(e) => setRenameFolderInput(e.target.value)}
                  className="h-8 px-3 rounded-lg bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                />
                <OrvionCapsuleButton
                  label="Save Name"
                  limeFill
                  onClick={() => {
                    renameDevFolder(renamingFolderId, renameFolderInput);
                    setRenamingFolderId(null);
                  }}
                />
                <OrvionCapsuleButton
                  label="Cancel"
                  onClick={() => setRenamingFolderId(null)}
                />
              </div>
            )}

            {/* Hidden File Input for Uploading into Active Folder */}
            <input
              ref={folderUploadRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleUploadToFolder(e.target.files);
                e.target.value = "";
              }}
            />

            {/* Active Folder Workspace */}
            {activeFolder && (
              <div className="space-y-3 pt-1">
                {/* Action Toolbar inside Active Folder */}
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A]">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[14px] font-bold">{activeFolder.name}</span>
                      <GeminiPill text={activeFolder.languageName} />
                      {activeFolder.lastRunSummary && (
                        <GeminiPill text={activeFolder.lastRunSummary} tone="lime" />
                      )}
                    </div>
                    <p className="text-[11px] text-[#757B82]">{activeFolder.description}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <OrvionCapsuleButton
                      label={isRunningFolder ? "Running..." : "Run Folder"}
                      limeFill
                      disabled={isRunningFolder}
                      leadingIcon={<Play className="w-3.5 h-3.5" />}
                      onClick={() => void handleRunFolder(activeFolder.id, false)}
                    />
                    <OrvionCapsuleButton
                      label="Run Fullscreen"
                      leadingIcon={<Maximize2 className="w-3.5 h-3.5" />}
                      disabled={isRunningFolder}
                      onClick={() => void handleRunFolder(activeFolder.id, true)}
                    />
                    <OrvionCapsuleButton
                      label="Upload Files"
                      leadingIcon={<Upload className="w-3.5 h-3.5" />}
                      onClick={() => folderUploadRef.current?.click()}
                    />
                    <OrvionCapsuleButton
                      label="+ File"
                      leadingIcon={<FilePlus2 className="w-3.5 h-3.5" />}
                      onClick={() => setShowNewFileForm((v) => !v)}
                    />
                    <OrvionCapsuleButton
                      label="Folder ZIP"
                      leadingIcon={<FileArchive className="w-3.5 h-3.5" />}
                      onClick={() => {
                        const zip = exportFolderAsZip(activeFolder.name, activeFolder.files);
                        notifyStatus(`Exported ${zip}`);
                      }}
                    />
                  </div>
                </div>

                {showNewFileForm && (
                  <div className="p-3 rounded-2xl bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] space-y-2">
                    <div className="flex flex-wrap gap-2">
                      <input
                        value={newFileName}
                        onChange={(e) => setNewFileName(e.target.value)}
                        placeholder="File name (e.g. index.html, main.py, App.tsx)"
                        className="flex-1 min-w-[200px] h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                      />
                      <OrvionCapsuleButton
                        label="Add File"
                        limeFill
                        onClick={() => {
                          if (!newFileName.trim()) return;
                          addFilesToDevFolder(activeFolder.id, [
                            { name: newFileName.trim(), content: newFileContent },
                          ]);
                          setShowNewFileForm(false);
                        }}
                      />
                    </div>
                    <textarea
                      value={newFileContent}
                      onChange={(e) => setNewFileContent(e.target.value)}
                      rows={4}
                      className="w-full p-2.5 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] font-mono text-[12px]"
                    />
                  </div>
                )}

                {/* File Explorer + Code Editor / Viewer Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                  {/* File List */}
                  <div className="lg:col-span-4 space-y-1.5">
                    {activeFolder.files.length === 0 && (
                      <p className="text-[12px] text-[#757B82] p-3">
                        No files yet. Click Upload Files or + File above.
                      </p>
                    )}
                    {activeFolder.files.map((file) => {
                      const selected = activeFolderFile?.id === file.id;
                      return (
                        <div
                          key={file.id}
                          className={`p-2.5 rounded-xl border transition-colors ${
                            selected
                              ? "bg-[#111315] text-white dark:bg-[#1D242B] border-[#C6F432]"
                              : "bg-[#F6F7F7] dark:bg-[#16191D] border-[#E0E3E6] dark:border-[#2B313A]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setActiveFileId(file.id)}
                              className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <FileCode2 className="w-4 h-4 text-[#C6F432] shrink-0" />
                              <div className="min-w-0">
                                <p className="text-[12px] font-semibold truncate">{file.name}</p>
                                <p className="text-[10px] opacity-70">
                                  {file.language} • {file.sizeBytes} bytes
                                </p>
                              </div>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                title="Export File as Structured PDF (Top-Left Logo Header)"
                                onClick={() => {
                                  const name = exportSavedFileAsPdf({
                                    title: file.name,
                                    subtitle: `${activeFolder.name} • ${file.language}`,
                                    content: file.content,
                                    darkTheme: isDarkTheme,
                                  });
                                  notifyStatus(`Exported ${name}`);
                                }}
                                className="px-2 py-1 rounded-md text-[10px] font-semibold bg-white/10 hover:bg-[#C6F432] hover:text-[#111315] border border-current/20 cursor-pointer"
                              >
                                PDF
                              </button>
                              <button
                                type="button"
                                title="Export File as ZIP Archive"
                                onClick={() => {
                                  const zipName = exportSingleFileAsZip(file.name, file.content);
                                  notifyStatus(`Exported ${zipName}`);
                                }}
                                className="px-2 py-1 rounded-md text-[10px] font-semibold bg-white/10 hover:bg-[#C6F432] hover:text-[#111315] border border-current/20 cursor-pointer"
                              >
                                ZIP
                              </button>
                              <button
                                type="button"
                                title="Delete File"
                                onClick={() => deleteDevFolderFile(activeFolder.id, file.id)}
                                className="p-1 text-red-400 hover:text-red-500 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Active File Viewer / Editor */}
                  <div className="lg:col-span-8">
                    {activeFolderFile ? (
                      <div className="rounded-2xl border border-[#E0E3E6] dark:border-[#2B313A] bg-[#0E1012] text-[#F3F5F7] overflow-hidden">
                        <div className="px-3 py-2 bg-[#16191D] border-b border-[#2B313A] flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[12px] font-mono font-semibold text-[#C6F432]">
                            {activeFolderFile.name}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {activeFolderFile.linkedPdfId && (
                              <button
                                type="button"
                                onClick={() => openPdfInStudyHub(activeFolderFile.linkedPdfId!)}
                                className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#C6F432] text-[#111315] cursor-pointer"
                              >
                                Open in Study PDF
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(activeFolderFile.content);
                                notifyStatus("Copied file source");
                              }}
                              className="px-2.5 py-1 rounded-full text-[11px] bg-[#1D2126] border border-[#2B313A] cursor-pointer"
                            >
                              Copy
                            </button>
                          </div>
                        </div>
                        <textarea
                          value={activeFolderFile.content}
                          onChange={(e) =>
                            updateDevFolderFileContent(
                              activeFolder.id,
                              activeFolderFile.id,
                              e.target.value
                            )
                          }
                          rows={10}
                          spellCheck={false}
                          className="w-full p-3 bg-[#0E1012] text-[#E6EDF3] font-mono text-[12px] leading-relaxed focus:outline-none resize-y"
                        />
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-dashed border-[#E0E3E6] dark:border-[#2B313A] p-8 text-center text-[13px] text-[#757B82]">
                        Select or upload a file to view, edit, run, or export as PDF / ZIP.
                      </div>
                    )}
                  </div>
                </div>

                {/* Live Hidden-Command + Gemini Auto-Run Browser Output Preview */}
                {(folderRunOutput || activeFolder.lastRunUrl) && (
                  <div
                    className={
                      inlinePreviewFullscreen
                        ? "fixed inset-0 z-50 bg-[#0E1012] flex flex-col"
                        : "rounded-2xl border border-[#C6F432]/60 bg-[#0E1012] overflow-hidden"
                    }
                  >
                    <div className="px-3.5 py-2 bg-[#16191D] border-b border-[#2B313A] flex flex-wrap items-center justify-between gap-2 text-white">
                      <div className="flex items-center gap-2 min-w-0">
                        <Sparkles className="w-3.5 h-3.5 text-[#C6F432] shrink-0" />
                        <span className="text-[12px] font-semibold truncate">
                          Live Browser Run — {activeFolder.name}
                        </span>
                        <span className="text-[11px] text-[#98A0AA] truncate">
                          ({folderRunOutput?.providerLabel || activeFolder.lastRunSummary})
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            openInAppTab(
                              folderRunOutput?.previewUrl || activeFolder.lastRunUrl!,
                              `${activeFolder.name} (Live)`,
                              activeFolder.name,
                              `dev_${activeFolder.id}`
                            )
                          }
                          className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#C6F432] text-[#111315] cursor-pointer"
                        >
                          Pop to Browser Tab
                        </button>
                        <button
                          type="button"
                          title={`Website View & Static Size (${Math.round(runPreviewView.viewZoom * 100)}%)`}
                          onClick={runPreviewView.toggleViewControls}
                          className={`p-1.5 rounded-full cursor-pointer ${
                            runPreviewView.hasCustomView
                              ? "bg-white text-[#111315]"
                              : "bg-[#232830] text-white"
                          }`}
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setInlinePreviewFullscreen((v) => !v)}
                          className="p-1.5 rounded-full bg-[#232830] text-white cursor-pointer"
                        >
                          {inlinePreviewFullscreen ? (
                            <Minimize2 className="w-3.5 h-3.5" />
                          ) : (
                            <Maximize2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div
                      style={
                        inlinePreviewFullscreen
                          ? undefined
                          : { height: `${runPreviewView.viewHeight}px` }
                      }
                      className={`relative overflow-hidden bg-[#0E1012] ${
                        inlinePreviewFullscreen ? "flex-1" : ""
                      }`}
                    >
                      {runPreviewView.showViewControls && (
                        <PaneViewScaleOverlay
                          viewZoom={runPreviewView.viewZoom}
                          viewWidthMode={runPreviewView.viewWidthMode}
                          viewHeight={runPreviewView.viewHeight}
                          cardWidthPref={runPreviewView.cardWidthPref}
                          onChange={runPreviewView.persistPaneView}
                          onApplyAll={runPreviewView.applyViewToAllTabs}
                          onReset={runPreviewView.resetPaneView}
                          onClose={() => runPreviewView.setShowViewControls(false)}
                          hideCardWidth={inlinePreviewFullscreen}
                        />
                      )}
                      <div className="w-full h-full overflow-auto">
                        <iframe
                          src={folderRunOutput?.previewUrl || activeFolder.lastRunUrl}
                          title={`${activeFolder.name} Runtime`}
                          style={runPreviewView.iframeStyle}
                          className="border-0 bg-[#0E1012] block"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </GeminiCard>

          {/* SECTION B: PROGRAMMING LANGUAGES MOTHER REFERENCE */}
          <GeminiCard className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[17px] font-bold">
                  Programming Languages, Frameworks, Functions & Types
                </h2>
                <p className="text-[12px] text-[#757B82]">
                  Mother reference vault organized by language with frameworks, libraries, signatures & direct jump to books.
                </p>
              </div>
              <OrvionCapsuleButton
                label="+ Add Language"
                onClick={() => setShowAddLangForm((v) => !v)}
              />
            </div>

            {showAddLangForm && (
              <div className="p-3 rounded-2xl bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  value={newLangName}
                  onChange={(e) => setNewLangName(e.target.value)}
                  placeholder="Language Name (e.g. Rust, Go)"
                  className="h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                />
                <input
                  value={newLangParadigm}
                  onChange={(e) => setNewLangParadigm(e.target.value)}
                  placeholder="Paradigm (e.g. Systems • Ownership)"
                  className="h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                />
                <input
                  value={newLangFrameworks}
                  onChange={(e) => setNewLangFrameworks(e.target.value)}
                  placeholder="Frameworks comma-separated (Tokio, Axum, Serde)"
                  className="h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                />
                <input
                  value={newLangSummary}
                  onChange={(e) => setNewLangSummary(e.target.value)}
                  placeholder="Short language summary"
                  className="h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                />
                <div className="sm:col-span-2 flex gap-2">
                  <OrvionCapsuleButton
                    label="Save Language"
                    limeFill
                    onClick={() => {
                      addProgrammingLanguage({
                        name: newLangName,
                        paradigm: newLangParadigm,
                        summary: newLangSummary,
                        frameworksCsv: newLangFrameworks,
                      });
                      setNewLangName("");
                      setNewLangParadigm("");
                      setNewLangSummary("");
                      setNewLangFrameworks("");
                      setShowAddLangForm(false);
                    }}
                  />
                  <OrvionCapsuleButton label="Cancel" onClick={() => setShowAddLangForm(false)} />
                </div>
              </div>
            )}

            {/* Language Filter Tabs */}
            <div className="flex flex-wrap items-center gap-1.5">
              {programmingLanguages.map((lang) => (
                <GeminiFilterPill
                  key={lang.id}
                  label={lang.name}
                  selected={activeLanguage?.id === lang.id}
                  onClick={() => setSelectedLangId(lang.id)}
                />
              ))}
            </div>

            {activeLanguage && (
              <div className="space-y-4">
                {/* Language Overview + Frameworks + Jump to Books */}
                <div className="p-4 rounded-2xl bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-[18px] font-bold">{activeLanguage.name}</h3>
                        <GeminiPill text={activeLanguage.paradigm} />
                      </div>
                      <p className="text-[13px] text-[#757B82] mt-1">{activeLanguage.summary}</p>
                    </div>
                    <OrvionCapsuleButton
                      label={`Jump to ${activeLanguage.name} Books`}
                      limeFill
                      leadingIcon={<BookOpen className="w-3.5 h-3.5" />}
                      onClick={() => handleJumpToLanguageBooks(activeLanguage.name)}
                    />
                  </div>

                  {/* Frameworks & Libraries */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[#757B82] mr-1">
                      Frameworks & Libs:
                    </span>
                    {activeLanguage.frameworksAndLibs.map((fw) => (
                      <GeminiPill key={fw} text={fw} />
                    ))}
                    <div className="inline-flex items-center gap-1 ml-1">
                      <input
                        value={newFrameworkText}
                        onChange={(e) => setNewFrameworkText(e.target.value)}
                        placeholder="+ Add framework"
                        className="h-7 w-32 px-2.5 rounded-full bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newFrameworkText.trim()) return;
                          addFrameworkToLanguage(activeLanguage.id, newFrameworkText);
                          setNewFrameworkText("");
                        }}
                        className="w-7 h-7 rounded-full bg-[#C6F432] text-[#111315] flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Search + Add Function/Type */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="relative flex-1 min-w-[220px]">
                    <Search className="w-4 h-4 text-[#757B82] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={langSearch}
                      onChange={(e) => setLangSearch(e.target.value)}
                      placeholder={`Search functions, hooks, classes, or types in ${activeLanguage.name}...`}
                      className="w-full h-9 pl-9 pr-3 rounded-full bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                    />
                  </div>
                  <OrvionCapsuleButton
                    label="+ Add Function / Type"
                    filledDark
                    onClick={() => setShowAddFnForm((v) => !v)}
                  />
                </div>

                {showAddFnForm && (
                  <div className="p-3 rounded-2xl bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        value={fnName}
                        onChange={(e) => setFnName(e.target.value)}
                        placeholder="Name (e.g. useEffect, HashMap)"
                        className="h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                      />
                      <select
                        value={fnKind}
                        onChange={(e) =>
                          setFnKind(e.target.value as LanguageFunctionTypeItem["kind"])
                        }
                        className="h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                      >
                        <option value="Function">Function</option>
                        <option value="Type">Type</option>
                        <option value="Hook">Hook</option>
                        <option value="Class / Interface">Class / Interface</option>
                        <option value="Pattern">Pattern</option>
                      </select>
                      <input
                        value={fnLib}
                        onChange={(e) => setFnLib(e.target.value)}
                        placeholder="Library (e.g. React, STL)"
                        className="h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                      />
                    </div>
                    <input
                      value={fnSignature}
                      onChange={(e) => setFnSignature(e.target.value)}
                      placeholder="Signature"
                      className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] font-mono text-[12px]"
                    />
                    <input
                      value={fnDesc}
                      onChange={(e) => setFnDesc(e.target.value)}
                      placeholder="Description"
                      className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                    />
                    <textarea
                      value={fnExample}
                      onChange={(e) => setFnExample(e.target.value)}
                      rows={2}
                      placeholder="Code example..."
                      className="w-full p-2.5 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] font-mono text-[12px]"
                    />
                    <div className="flex gap-2">
                      <OrvionCapsuleButton
                        label="Save Entry"
                        limeFill
                        onClick={() => {
                          addFunctionTypeToLanguage(activeLanguage.id, {
                            name: fnName,
                            kind: fnKind,
                            signature: fnSignature || fnName,
                            frameworkOrLib: fnLib || activeLanguage.name,
                            description: fnDesc,
                            exampleCode: fnExample,
                          });
                          setFnName("");
                          setFnSignature("");
                          setFnDesc("");
                          setFnExample("");
                          setShowAddFnForm(false);
                        }}
                      />
                      <OrvionCapsuleButton label="Cancel" onClick={() => setShowAddFnForm(false)} />
                    </div>
                  </div>
                )}

                {/* Functions & Types Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredLanguageItems.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-2xl bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[14px] font-bold">{item.name}</span>
                            <GeminiPill text={item.kind} tone="lime" />
                            <GeminiPill text={item.frameworkOrLib} />
                          </div>
                          <p className="text-[11px] font-mono text-[#757B82] mt-1 break-all">
                            {item.signature}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            title="Export Reference as Structured PDF"
                            onClick={() => {
                              const name = exportSavedFileAsPdf({
                                title: `${activeLanguage.name} — ${item.name}`,
                                subtitle: `${item.kind} • ${item.frameworkOrLib}`,
                                content: `Signature:\n${item.signature}\n\nDescription:\n${item.description}\n\nExample:\n${item.exampleCode}`,
                                darkTheme: isDarkTheme,
                              });
                              notifyStatus(`Exported ${name}`);
                            }}
                            className="px-2 py-1 rounded-md text-[10px] font-semibold bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] cursor-pointer"
                          >
                            PDF
                          </button>
                          <button
                            type="button"
                            title="Export Snippet as ZIP"
                            onClick={() => {
                              const zip = exportSingleFileAsZip(
                                `${item.name.replace(/[^\w.-]+/g, "_")}.txt`,
                                `${item.signature}\n\n${item.description}\n\n${item.exampleCode}`
                              );
                              notifyStatus(`Exported ${zip}`);
                            }}
                            className="px-2 py-1 rounded-md text-[10px] font-semibold bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] cursor-pointer"
                          >
                            ZIP
                          </button>
                          <button
                            type="button"
                            title="Copy Snippet"
                            onClick={() => {
                              void navigator.clipboard?.writeText(item.exampleCode || item.signature);
                              notifyStatus(`Copied ${item.name}`);
                            }}
                            className="p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Delete"
                            onClick={() =>
                              deleteFunctionTypeFromLanguage(activeLanguage.id, item.id)
                            }
                            className="p-1.5 text-red-500 hover:bg-red-500/10 rounded-full cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-[12px] text-[#757B82]">{item.description}</p>
                      {item.exampleCode && (
                        <pre className="p-2.5 rounded-xl bg-[#0E1012] text-[#E6EDF3] text-[11px] font-mono overflow-x-auto">
                          {item.exampleCode}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </GeminiCard>
        </div>
      )}

      {/* ============================================================
          TAB 3: BOOKS BY LANGUAGE & MULTIPLE CUSTOM CREATED BOOK TABS
         ============================================================ */}
      {devTab === "BOOKS" && (
        <div className="space-y-4">
          {/* Custom Created Book Tabs Header */}
          <GeminiCard className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[17px] font-bold">
                  Custom Book Tabs & Language Library
                </h2>
                <p className="text-[12px] text-[#757B82]">
                  Create multiple custom Book Tabs, upload PDFs or code guides, jump directly into Study PDF Reader, or export any item as PDF / ZIP.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <OrvionCapsuleButton
                  label="+ New Book Tab"
                  limeFill
                  onClick={() => setShowNewBookTabForm((v) => !v)}
                />
                <OrvionCapsuleButton
                  label="Upload Book PDF"
                  leadingIcon={<Upload className="w-3.5 h-3.5" />}
                  onClick={() => bookPdfUploadRef.current?.click()}
                />
                <OrvionCapsuleButton
                  label="Upload Code/Note"
                  leadingIcon={<FileCode2 className="w-3.5 h-3.5" />}
                  onClick={() => bookCodeUploadRef.current?.click()}
                />
                <OrvionCapsuleButton
                  label="+ Add Link/Book"
                  onClick={() => setShowAddBookForm((v) => !v)}
                />
              </div>
            </div>

            <input
              ref={bookPdfUploadRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                void handleUploadBookPdf(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <input
              ref={bookCodeUploadRef}
              type="file"
              accept=".txt,.md,.js,.ts,.tsx,.py,.cpp,.c,.java,.kt,.sql,.json,.html,.css"
              className="hidden"
              onChange={(e) => {
                void handleUploadBookCodeOrText(e.target.files?.[0]);
                e.target.value = "";
              }}
            />

            {showNewBookTabForm && (
              <div className="p-3 rounded-2xl bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] flex flex-wrap items-center gap-2">
                <input
                  value={newBookTabName}
                  onChange={(e) => setNewBookTabName(e.target.value)}
                  placeholder="Custom Book Tab Title (e.g. Interview Prep)"
                  className="flex-1 min-w-[200px] h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                />
                <select
                  value={newBookTabLang}
                  onChange={(e) => setNewBookTabLang(e.target.value)}
                  className="h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                >
                  {programmingLanguages.map((l) => (
                    <option key={l.id} value={l.name}>
                      {l.name}
                    </option>
                  ))}
                  <option value="All">All Languages</option>
                </select>
                <OrvionCapsuleButton
                  label="Create Book Tab"
                  limeFill
                  onClick={() => {
                    if (!newBookTabName.trim()) return;
                    const created = addCustomBookTab(newBookTabName, newBookTabLang);
                    setActiveCustomBookTabId(created.id);
                    setNewBookTabName("");
                    setShowNewBookTabForm(false);
                  }}
                />
              </div>
            )}

            {/* Custom Created Book Tabs Bar */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <GeminiFilterPill
                label={`All Custom Tabs (${languageBooks.length})`}
                selected={activeCustomBookTabId === "ALL"}
                onClick={() => setActiveCustomBookTabId("ALL")}
              />
              {customBookTabs.map((tab) => {
                const count = languageBooks.filter((b) => b.customTabId === tab.id).length;
                const selected = activeCustomBookTabId === tab.id;
                return (
                  <div
                    key={tab.id}
                    className={`inline-flex items-center rounded-full border ${
                      selected
                        ? "bg-[#111315] text-white dark:bg-[#C6F432] dark:text-[#111315] border-transparent"
                        : "bg-[#F6F7F7] dark:bg-[#1D2126] text-[#111315] dark:text-[#F3F5F7] border-[#E0E3E6] dark:border-[#2B313A]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveCustomBookTabId(tab.id)}
                      className="pl-3 pr-2 py-1.5 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: tab.accentHex }}
                      />
                      <span>{tab.name}</span>
                      <span className="opacity-70 text-[10px]">({count})</span>
                    </button>
                    <button
                      type="button"
                      title="Delete Custom Book Tab"
                      onClick={() => {
                        if (activeCustomBookTabId === tab.id) {
                          setActiveCustomBookTabId("ALL");
                        }
                        deleteCustomBookTab(tab.id);
                      }}
                      className="pr-2.5 pl-0.5 py-1.5 opacity-60 hover:opacity-100 cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Language-wise Filter + Search */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <GeminiFilterPill
                  label="All Languages"
                  selected={bookLangFilter === "ALL"}
                  onClick={() => setBookLangFilter("ALL")}
                />
                {programmingLanguages.map((lang) => (
                  <GeminiFilterPill
                    key={lang.id}
                    label={lang.name}
                    selected={bookLangFilter === lang.name}
                    onClick={() => setBookLangFilter(lang.name)}
                  />
                ))}
              </div>
              <div className="relative min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-[#757B82] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={bookSearch}
                  onChange={(e) => setBookSearch(e.target.value)}
                  placeholder="Filter books..."
                  className="h-8 pl-8 pr-3 rounded-full bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                />
              </div>
            </div>

            {showAddBookForm && (
              <div className="p-3 rounded-2xl bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  value={bookTitle}
                  onChange={(e) => setBookTitle(e.target.value)}
                  placeholder="Book / Doc Title"
                  className="h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                />
                <input
                  value={bookAuthor}
                  onChange={(e) => setBookAuthor(e.target.value)}
                  placeholder="Author / Source"
                  className="h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                />
                <select
                  value={bookLanguageName}
                  onChange={(e) => setBookLanguageName(e.target.value)}
                  className="h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                >
                  {programmingLanguages.map((l) => (
                    <option key={l.id} value={l.name}>
                      {l.name}
                    </option>
                  ))}
                </select>
                <select
                  value={bookCategory}
                  onChange={(e) =>
                    setBookCategory(e.target.value as LanguageBookEntry["category"])
                  }
                  className="h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                >
                  <option value="Book">Book</option>
                  <option value="Official Docs">Official Docs</option>
                  <option value="Cheatsheet">Cheatsheet</option>
                  <option value="Course Notes">Course Notes</option>
                  <option value="Code File">Code File</option>
                </select>
                <input
                  value={bookUrl}
                  onChange={(e) => setBookUrl(e.target.value)}
                  placeholder="Reference Docs URL (optional)"
                  className="sm:col-span-2 h-9 px-3 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                />
                <textarea
                  value={bookNotes}
                  onChange={(e) => setBookNotes(e.target.value)}
                  rows={2}
                  placeholder="Key chapters or study notes..."
                  className="sm:col-span-2 p-2.5 rounded-xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px]"
                />
                <div className="sm:col-span-2 flex gap-2">
                  <OrvionCapsuleButton
                    label="Save Book"
                    limeFill
                    onClick={() => {
                      if (!bookTitle.trim()) return;
                      addLanguageBook({
                        title: bookTitle.trim(),
                        author: bookAuthor.trim() || "Saved Library",
                        languageName: bookLanguageName,
                        customTabId:
                          activeCustomBookTabId !== "ALL" ? activeCustomBookTabId : undefined,
                        category: bookCategory,
                        referenceUrl: bookUrl.trim() || undefined,
                        notes: bookNotes.trim(),
                        isPinned: false,
                      });
                      setBookTitle("");
                      setBookAuthor("");
                      setBookUrl("");
                      setBookNotes("");
                      setShowAddBookForm(false);
                    }}
                  />
                  <OrvionCapsuleButton label="Cancel" onClick={() => setShowAddBookForm(false)} />
                </div>
              </div>
            )}
          </GeminiCard>

          {/* Organized Books Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredBooks.map((book) => {
              const tabName = customBookTabs.find((t) => t.id === book.customTabId)?.name;
              return (
                <GeminiCard key={book.id} className="flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <GeminiPill text={book.languageName} tone="lime" />
                          <GeminiPill text={book.category} />
                          {tabName && <GeminiPill text={tabName} />}
                        </div>
                        <h3 className="text-[15px] font-bold">{book.title}</h3>
                        <p className="text-[11px] text-[#757B82]">{book.author}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          title="Pin Book"
                          onClick={() => toggleLanguageBookPinned(book.id)}
                          className={`p-1.5 rounded-full cursor-pointer ${
                            book.isPinned ? "text-[#C6F432]" : "text-[#757B82]"
                          }`}
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete Book"
                          onClick={() => deleteLanguageBook(book.id)}
                          className="p-1.5 rounded-full text-red-500 hover:bg-red-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-[12px] text-[#757B82] leading-relaxed">{book.notes}</p>
                  </div>

                  {/* Direct Jump & Structured Export Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E0E3E6] dark:border-[#2B313A]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {book.linkedPdfId && (
                        <OrvionCapsuleButton
                          label="Open in Study PDF"
                          limeFill
                          leadingIcon={<BookMarked className="w-3.5 h-3.5" />}
                          onClick={() => openPdfInStudyHub(book.linkedPdfId!)}
                        />
                      )}
                      {book.referenceUrl && (
                        <OrvionCapsuleButton
                          label="Open Docs"
                          leadingIcon={<Globe className="w-3.5 h-3.5" />}
                          onClick={() =>
                            openInAppTab(
                              book.referenceUrl!,
                              book.title,
                              book.languageName,
                              `docs_${book.id}`
                            )
                          }
                        />
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const name = exportSavedFileAsPdf({
                            title: book.title,
                            subtitle: `${book.languageName} • ${book.category}`,
                            content: buildBookExportContent(book),
                            darkTheme: isDarkTheme,
                          });
                          notifyStatus(`Exported ${name}`);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const zip = exportSingleFileAsZip(
                            book.fileName || `${book.title.replace(/[^\w.-]+/g, "_")}.txt`,
                            buildBookExportContent(book)
                          );
                          notifyStatus(`Exported ${zip}`);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] cursor-pointer"
                      >
                        <FileArchive className="w-3 h-3" />
                        ZIP
                      </button>
                    </div>
                  </div>
                </GeminiCard>
              );
            })}
          </div>
        </div>
      )}

      {devTab === "DSA_TRACKER" && <DsaTrackerPanel />}

      {/* Modals */}
      {(showAddSiteModal || editingSite) && (
        <PlatformManagerModal
          existing={editingSite}
          defaultCategory={PlatformCategory.CODING}
          onClose={() => {
            setShowAddSiteModal(false);
            setEditingSite(null);
          }}
        />
      )}
      {autofillSite && (
        <FullAutofillModal
          platform={autofillSite}
          onClose={() => setAutofillSite(null)}
        />
      )}
      {readerSite && (
        <EmbeddedReaderModal
          title={readerSite.name}
          url={readerSite.profileUrl || readerSite.url}
          iframeRef={activeReaderRef}
          onClose={() => setReaderSite(null)}
        />
      )}
    </div>
  );
};

interface CodingPlatformMiniCardProps {
  plat: PlatformEntity;
  allCodingIds: string[];
  nonce: number;
  miniCollapsed: boolean;
  proofCount: number;
  onRefresh: () => void;
  onToggleCollapsed: () => void;
  onOpenTab: (url: string) => void;
  onOpenAutofill: () => void;
  onEdit: () => void;
  onOpenReader: (el: HTMLIFrameElement | null) => void;
  onSync: () => void;
  onPromoteProof: () => void;
  registerIframe: (el: HTMLIFrameElement | null) => void;
  onNotify: (msg: string) => void;
}

const CodingPlatformMiniCard: React.FC<CodingPlatformMiniCardProps> = ({
  plat,
  allCodingIds,
  nonce,
  miniCollapsed,
  proofCount,
  onRefresh,
  onToggleCollapsed,
  onOpenTab,
  onOpenAutofill,
  onEdit,
  onOpenReader,
  onSync,
  onPromoteProof,
  registerIframe,
  onNotify,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const targetUrl = plat.profileUrl || plat.url;
  const proxySrc = getEmbedUrl(targetUrl, plat.cookieContextId, { nonce });
  const sigCount = plat.savedSignups?.length ?? 0;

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
  } = usePaneViewPrefs(plat.id, {
    defaultHeight: 330,
    allPaneKeys: allCodingIds,
    onNotify,
  });

  return (
    <GeminiCard className="flex flex-col gap-3">
      {/* Site Header matching workspace dashboard */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <GeminiMonogramBadge
            initials={plat.name.slice(0, 2).toUpperCase()}
            lime={plat.isPinned}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[15px] font-semibold truncate">{plat.name}</span>
              <GeminiPill text={plat.primaryMetricValue || "Active"} tone="lime" />
              {sigCount > 0 && (
                <GeminiPill text={`${sigCount} Signup${sigCount > 1 ? "s" : ""}`} />
              )}
            </div>
            <p className="text-[11px] text-[#757B82] truncate">
              {plat.handle || targetUrl}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
          <MiniIconButton
            icon={<ExternalLink className="w-3.5 h-3.5" />}
            title="Open Full Tab"
            onClick={() => onOpenTab(targetUrl)}
          />
          {!miniCollapsed && (
            <MiniIconButton
              icon={<BookOpen className="w-3.5 h-3.5" />}
              title="Reader Mode (Live Page Text)"
              onClick={() => onOpenReader(iframeRef.current)}
            />
          )}
          {!miniCollapsed && (
            <MiniIconButton
              icon={<SlidersHorizontal className="w-3.5 h-3.5" />}
              title={`Website View & Static Size (${Math.round(viewZoom * 100)}%)`}
              selected={hasCustomView}
              onClick={toggleViewControls}
            />
          )}
          <MiniIconButton
            icon={<Globe className="w-3.5 h-3.5" />}
            title={miniCollapsed ? "Show Live Mini Browser" : "Hide Live Mini Browser"}
            selected={!miniCollapsed}
            onClick={onToggleCollapsed}
          />
          <MiniIconButton
            icon={<KeyRound className="w-3.5 h-3.5" />}
            title="Saved Signups & Full Autofill"
            onClick={onOpenAutofill}
          />
          <MiniIconButton
            icon={<Maximize2 className="w-3.5 h-3.5" />}
            title="Expand Fullscreen Browser"
            onClick={() => onOpenTab(targetUrl)}
          />
          <MiniIconButton
            icon={<Pencil className="w-3.5 h-3.5" />}
            title="Edit Site"
            onClick={onEdit}
          />
        </div>
      </div>

      {/* Mini Browser Viewport */}
      {!miniCollapsed && (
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
                title={`${plat.name} Mini Browser`}
                style={iframeStyle}
                className="border-0 bg-white block"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              />
            </div>
          </div>
        </div>
      )}

      {/* Quick Actions Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onSync}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-medium bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Sync
          </button>
          <button
            type="button"
            onClick={onPromoteProof}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-medium bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] cursor-pointer"
          >
            <Award className="w-3 h-3" />
            Proof ({proofCount})
          </button>
        </div>
        <button
          type="button"
          onClick={onToggleCollapsed}
          className="text-[11px] text-[#757B82] hover:underline cursor-pointer"
        >
          {miniCollapsed ? "Show Mini Browser" : "Collapse Mini Browser"}
        </button>
      </div>
    </GeminiCard>
  );
};
