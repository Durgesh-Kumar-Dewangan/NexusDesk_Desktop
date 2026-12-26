import React, { useMemo, useRef, useState } from "react";
import {
  BarChart3,
  BellRing,
  BookOpen,
  Brain,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Compass,
  ExternalLink,
  FileCode2,
  FileDown,
  Globe,
  Layers,
  MailCheck,
  MapPin,
  Maximize2,
  Package,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
  UserCheck,
  Wand2,
} from "lucide-react";
import { useNexus } from "../../context/NexusContext";
import {
  AppliedJobRecord,
  AppliedResponseStatus,
  CompensationType,
  DiscoveredJobItem,
  InterviewRoundStatus,
  InterviewRoundType,
} from "../../types/nexus";
import {
  exportAppliedJobsAnalysisPdf,
  exportAppliedJobsLogPdf,
} from "../../utils/jobAppliedExport";
import { FlashcardsAndPrepPanel } from "../pdf/FlashcardsAndPrepPanel";
import { AtsSkillGapHeatmap } from "./AtsSkillGapHeatmap";
import { VoiceMockInterviewer } from "./VoiceMockInterviewer";
import { getFollowUpCadenceStatus, RecruiterCrmPanel } from "./RecruiterCrmPanel";
import { OfferComparisonPanel } from "./OfferComparisonPanel";
import { ApplicationAnalyticsPanel } from "./ApplicationAnalyticsPanel";
import { ColdOutreachGenerator } from "./ColdOutreachGenerator";
import { SmartPasteParserPanel } from "../workspace/SmartPasteParserPanel";
import { getEmbedUrl } from "../../utils/chromeExtSync";
import { EmbeddedReaderModal } from "../browser/EmbeddedReaderModal";
import {
  PaneViewScaleOverlay,
  usePaneViewPrefs,
} from "../workspace/PaneViewScaleControl";
import {
  GeminiCard,
  GeminiEmptyState,
  GeminiFilterPill,
  GeminiMonogramBadge,
  GeminiPill,
  GeminiSectionHeader,
  MiniIconButton,
  OrvionCapsuleButton,
} from "../BrandAndPrimitives";

type JobScoutSubTab =
  | "SEARCH_APPLY"
  | "COMPANY_INTEL"
  | "APPLIED_RECORDS"
  | "INTERVIEW_PREP"
  | "ATS_HEATMAP"
  | "ANALYTICS"
  | "OFFERS"
  | "OUTREACH"
  | "PASTE_PARSER";

const ROUND_TYPE_OPTIONS: InterviewRoundType[] = [
  "OA / Coding",
  "Technical",
  "System Design",
  "Hiring Manager",
  "HR / Behavioral",
];

const ROUND_STATUS_OPTIONS: InterviewRoundStatus[] = [
  "UPCOMING",
  "PENDING_RESULT",
  "COMPLETED",
  "PASSED",
];

const RESPONSE_STATUS_OPTIONS: AppliedResponseStatus[] = [
  "APPLIED",
  "AUTO_ACK",
  "QUESTION",
  "INTERVIEW",
  "OFFER",
  "REJECTED",
];

function formatBytesText(size?: string): string {
  return size?.trim() || "Competitive";
}

export const JobScoutHub: React.FC = () => {
  const {
    profile,
    settings,
    discoveredJobs,
    companyIntels,
    appliedRecords,
    flashcards,
    discoverLiveJobs,
    fetchCompanyIntel,
    markDiscoveredJobApplied,
    updateAppliedRecordStatus,
    deleteAppliedRecord,
    addInterviewRound,
    updateInterviewRound,
    deleteInterviewRound,
    updateAppliedPrepSummary,
    generateInterviewFlashcardsForRecord,
    openLatexResumeBuilder,
    checkAndNotifyGmailResponses,
    buildAutofillMessagePayload,
    openInAppTab,
    overdueFollowUpCount,
    notifyStatus,
  } = useNexus();

  const [subTab, setSubTab] = useState<JobScoutSubTab>("SEARCH_APPLY");
  const [expandedCrmRecordId, setExpandedCrmRecordId] = useState<string | null>(null);

  // Sub-tab 1: Search & Sequential Mini-Browser Apply State
  const [keyword, setKeyword] = useState("Android & Full-Stack Engineer");
  const [roleType, setRoleType] = useState("Full-Time");
  const [compensationFilter, setCompensationFilter] = useState<"ALL" | CompensationType>("ALL");
  const [matchMode, setMatchMode] = useState<"RESUME" | "CUSTOM">("RESUME");
  const [locationQuery, setLocationQuery] = useState("Remote / India / Global");
  const [isSearchingJobs, setIsSearchingJobs] = useState(false);
  const [searchMetaLabel, setSearchMetaLabel] = useState<string>("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [showMiniBrowser, setShowMiniBrowser] = useState(true);
  const [applyNote, setApplyNote] = useState("");
  const miniIframeRef = useRef<HTMLIFrameElement | null>(null);

  // Sub-tab 2: Company Intel State
  const [companyQuery, setCompanyQuery] = useState("Stripe");
  const [companyDomainHint, setCompanyDomainHint] = useState("stripe.com");
  const [isLoadingCompany, setIsLoadingCompany] = useState(false);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);
  const [brokenLogoMap, setBrokenLogoMap] = useState<Record<string, boolean>>({});
  const [brokenPhotoMap, setBrokenPhotoMap] = useState<Record<string, boolean>>({});

  // Sub-tab 3: Applied Records Filters & Auto Gmail Response Trace
  const [monthFilter, setMonthFilter] = useState<string>("ALL");
  const [dateFilter, setDateFilter] = useState<string>("ALL");
  const [appliedCompFilter, setAppliedCompFilter] = useState<string>("ALL");
  const [appliedRoleFilter, setAppliedRoleFilter] = useState<string>("ALL");
  const [isCheckingResponses, setIsCheckingResponses] = useState(false);
  const [showPasteReply, setShowPasteReply] = useState(false);
  const [pastedReplyText, setPastedReplyText] = useState("");
  const [pastedCompanyHint, setPastedCompanyHint] = useState("");
  const [showMiniReader, setShowMiniReader] = useState(false);

  // Sub-tab 4: Interview Prep & Company Rounds State
  const [selectedPrepRecordId, setSelectedPrepRecordId] = useState<string | null>(null);
  const [showAddRoundForm, setShowAddRoundForm] = useState(false);
  const [newRoundName, setNewRoundName] = useState("");
  const [newRoundType, setNewRoundType] = useState<InterviewRoundType>("Technical");
  const [newRoundDate, setNewRoundDate] = useState("");
  const [newRoundNotes, setNewRoundNotes] = useState("");
  const [newRoundQuestions, setNewRoundQuestions] = useState("");
  const [isGeneratingRoleCards, setIsGeneratingRoleCards] = useState(false);

  const totalInterviewRounds = useMemo(
    () =>
      appliedRecords.reduce(
        (acc, rec) => acc + (rec.interviewRounds?.length ?? 0),
        0
      ),
    [appliedRecords]
  );

  const activePrepRecord = useMemo(() => {
    if (appliedRecords.length === 0) return null;
    if (selectedPrepRecordId) {
      return (
        appliedRecords.find((r) => r.id === selectedPrepRecordId) ??
        appliedRecords[0]
      );
    }
    return appliedRecords[0];
  }, [appliedRecords, selectedPrepRecordId]);

  const activeJob: DiscoveredJobItem | null =
    discoveredJobs.length > 0
      ? discoveredJobs[Math.min(activeIndex, discoveredJobs.length - 1)]
      : null;

  const [miniRefreshNonce, setMiniRefreshNonce] = useState(0);
  const jobMiniView = usePaneViewPrefs(
    activeJob ? `jobscout_${activeJob.companyDomain}` : "jobscout_default",
    {
      defaultHeight: 420,
      onNotify: notifyStatus,
    }
  );

  const activeCompany = useMemo(() => {
    if (companyIntels.length === 0) return null;
    if (selectedCompanyId) {
      return companyIntels.find((c) => c.id === selectedCompanyId) ?? companyIntels[0];
    }
    return companyIntels[0];
  }, [companyIntels, selectedCompanyId]);

  const isDarkTheme = useMemo(() => {
    if (typeof document === "undefined") return false;
    return document.documentElement.classList.contains("dark");
  }, [settings.themeMode]);

  const handleRunJobDiscovery = async () => {
    setIsSearchingJobs(true);
    try {
      const res = await discoverLiveJobs({
        keyword,
        roleType,
        compensationFilter,
        matchMode,
        location: locationQuery,
      });
      setSearchMetaLabel(res.providerLabel);
      setActiveIndex(0);
    } finally {
      setIsSearchingJobs(false);
    }
  };

  const handleOpenCompanyDossier = async (name: string, domain = "") => {
    setCompanyQuery(name);
    if (domain) setCompanyDomainHint(domain);
    setSubTab("COMPANY_INTEL");
    setIsLoadingCompany(true);
    try {
      const res = await fetchCompanyIntel(name, domain);
      if (res.ok && res.company) {
        setSelectedCompanyId(res.company.id);
      }
    } finally {
      setIsLoadingCompany(false);
    }
  };

  const handleMiniAutofill = () => {
    const win = miniIframeRef.current?.contentWindow;
    if (!win) {
      notifyStatus("Mini-browser loading — or open fullscreen to autofill.");
      return;
    }
    win.postMessage(buildAutofillMessagePayload(null), "*");
    notifyStatus("Sent Resume + Profile + Selected Columns to mini-browser!");
  };

  // Applied records grouping & filter options
  const distinctMonths = useMemo(
    () => Array.from(new Set(appliedRecords.map((r) => r.monthKey))).sort().reverse(),
    [appliedRecords]
  );
  const distinctDates = useMemo(
    () => Array.from(new Set(appliedRecords.map((r) => r.dateLabel))).sort().reverse(),
    [appliedRecords]
  );
  const distinctRoles = useMemo(
    () => Array.from(new Set(appliedRecords.map((r) => r.roleType))).sort(),
    [appliedRecords]
  );

  const filteredApplied = useMemo(() => {
    return appliedRecords
      .filter((r) => (monthFilter === "ALL" ? true : r.monthKey === monthFilter))
      .filter((r) => (dateFilter === "ALL" ? true : r.dateLabel === dateFilter))
      .filter((r) => (appliedCompFilter === "ALL" ? true : r.compensationType === appliedCompFilter))
      .filter((r) => (appliedRoleFilter === "ALL" ? true : r.roleType === appliedRoleFilter))
      .sort((a, b) => b.appliedAt - a.appliedAt);
  }, [appliedCompFilter, appliedRecords, appliedRoleFilter, dateFilter, monthFilter]);

  const monthGroupedApplied = useMemo(() => {
    const map = new Map<string, AppliedJobRecord[]>();
    filteredApplied.forEach((rec) => {
      const list = map.get(rec.monthKey) ?? [];
      list.push(rec);
      map.set(rec.monthKey, list);
    });
    return Array.from(map.entries());
  }, [filteredApplied]);

  const appliedStats = useMemo(() => {
    const paid = filteredApplied.filter((r) => r.compensationType === "PAID").length;
    const stipend = filteredApplied.filter((r) => r.compensationType === "STIPEND").length;
    const unpaid = filteredApplied.filter((r) => r.compensationType === "UNPAID").length;
    const responses = filteredApplied.filter((r) => r.responseStatus !== "APPLIED").length;
    return { paid, stipend, unpaid, responses };
  }, [filteredApplied]);

  return (
    <div className="space-y-4">
      {/* Top Job Scout Hero & Sub-Icon Switcher */}
      <GeminiCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#111315] dark:bg-white text-[#C6F432] dark:text-[#111315] flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-[18px] font-semibold tracking-tight text-[#111315] dark:text-[#F3F5F7]">
                Job Scout, Company Intel & Applied Tracker
              </h2>
              <p className="text-[12px] text-[#757B82] dark:text-[#98A0AA]">
                Web-grounded multi-site job discovery, genuineness check, org dossiers & zero-OAuth Gmail response trace
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSubTab("SEARCH_APPLY")}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[12px] font-medium cursor-pointer transition-colors ${
                subTab === "SEARCH_APPLY"
                  ? "bg-[#C6F432] text-[#111315] font-semibold"
                  : "bg-[#F6F7F7] dark:bg-[#1D2126] text-[#757B82] dark:text-[#98A0AA] border border-[#E0E3E6] dark:border-[#2B313A]"
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Job Search & Mini-Browser ({discoveredJobs.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setSubTab("COMPANY_INTEL")}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[12px] font-medium cursor-pointer transition-colors ${
                subTab === "COMPANY_INTEL"
                  ? "bg-[#C6F432] text-[#111315] font-semibold"
                  : "bg-[#F6F7F7] dark:bg-[#1D2126] text-[#757B82] dark:text-[#98A0AA] border border-[#E0E3E6] dark:border-[#2B313A]"
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Company Intel</span>
            </button>

            <button
              type="button"
              onClick={() => setSubTab("APPLIED_RECORDS")}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[12px] font-medium cursor-pointer transition-colors ${
                subTab === "APPLIED_RECORDS"
                  ? "bg-[#C6F432] text-[#111315] font-semibold"
                  : "bg-[#F6F7F7] dark:bg-[#1D2126] text-[#757B82] dark:text-[#98A0AA] border border-[#E0E3E6] dark:border-[#2B313A]"
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Applied & PDF ({appliedRecords.length})</span>
              {overdueFollowUpCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-amber-500 text-[#111315] text-[10px] font-bold leading-none">
                  {overdueFollowUpCount} due
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSubTab("INTERVIEW_PREP")}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[12px] font-medium cursor-pointer transition-colors ${
                subTab === "INTERVIEW_PREP"
                  ? "bg-[#C6F432] text-[#111315] font-semibold"
                  : "bg-[#F6F7F7] dark:bg-[#1D2126] text-[#757B82] dark:text-[#98A0AA] border border-[#E0E3E6] dark:border-[#2B313A]"
              }`}
            >
              <Brain className="w-3.5 h-3.5" />
              <span>Interview Prep ({totalInterviewRounds} • {flashcards.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setSubTab("ATS_HEATMAP")}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[12px] font-medium cursor-pointer transition-colors ${
                subTab === "ATS_HEATMAP"
                  ? "bg-[#C6F432] text-[#111315] font-semibold"
                  : "bg-[#F6F7F7] dark:bg-[#1D2126] text-[#757B82] dark:text-[#98A0AA] border border-[#E0E3E6] dark:border-[#2B313A]"
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>ATS & Skill Gap</span>
            </button>

            <button
              type="button"
              onClick={() => setSubTab("ANALYTICS")}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[12px] font-medium cursor-pointer transition-colors ${
                subTab === "ANALYTICS"
                  ? "bg-[#C6F432] text-[#111315] font-semibold"
                  : "bg-[#F6F7F7] dark:bg-[#1D2126] text-[#757B82] dark:text-[#98A0AA] border border-[#E0E3E6] dark:border-[#2B313A]"
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Analytics</span>
            </button>

            <button
              type="button"
              onClick={() => setSubTab("OFFERS")}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[12px] font-medium cursor-pointer transition-colors ${
                subTab === "OFFERS"
                  ? "bg-[#C6F432] text-[#111315] font-semibold"
                  : "bg-[#F6F7F7] dark:bg-[#1D2126] text-[#757B82] dark:text-[#98A0AA] border border-[#E0E3E6] dark:border-[#2B313A]"
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Offers</span>
            </button>

            <button
              type="button"
              onClick={() => setSubTab("OUTREACH")}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[12px] font-medium cursor-pointer transition-colors ${
                subTab === "OUTREACH"
                  ? "bg-[#C6F432] text-[#111315] font-semibold"
                  : "bg-[#F6F7F7] dark:bg-[#1D2126] text-[#757B82] dark:text-[#98A0AA] border border-[#E0E3E6] dark:border-[#2B313A]"
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>Outreach</span>
            </button>

            <button
              type="button"
              onClick={() => setSubTab("PASTE_PARSER")}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[12px] font-medium cursor-pointer transition-colors ${
                subTab === "PASTE_PARSER"
                  ? "bg-[#C6F432] text-[#111315] font-semibold"
                  : "bg-[#F6F7F7] dark:bg-[#1D2126] text-[#757B82] dark:text-[#98A0AA] border border-[#E0E3E6] dark:border-[#2B313A]"
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Clean &amp; Fill</span>
            </button>
          </div>
        </div>
      </GeminiCard>

      {/* SUB-TAB 1: AI JOB DISCOVERY & SEQUENTIAL MINI-BROWSER APPLY */}
      {subTab === "SEARCH_APPLY" && (
        <div className="space-y-4">
          <GeminiCard subtle className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-5 space-y-1">
                <label className="text-[11px] font-medium text-[#757B82] dark:text-[#98A0AA]">
                  Job Role / Keyword
                </label>
                <input
                  type="text"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="e.g. Android Engineer, React Intern, ML Analyst"
                  className="w-full h-10 rounded-xl border border-[#E0E3E6] dark:border-[#2B313A] bg-white dark:bg-[#16191D] px-3 text-[13px]"
                />
              </div>

              <div className="sm:col-span-4 space-y-1">
                <label className="text-[11px] font-medium text-[#757B82] dark:text-[#98A0AA]">
                  Location / Region
                </label>
                <input
                  type="text"
                  value={locationQuery}
                  onChange={(e) => setLocationQuery(e.target.value)}
                  placeholder="Remote, Bengaluru, San Francisco..."
                  className="w-full h-10 rounded-xl border border-[#E0E3E6] dark:border-[#2B313A] bg-white dark:bg-[#16191D] px-3 text-[13px]"
                />
              </div>

              <div className="sm:col-span-3 flex items-end">
                <OrvionCapsuleButton
                  label={isSearchingJobs ? "Scanning Web..." : "Find & Verify Jobs"}
                  limeFill
                  disabled={isSearchingJobs}
                  leadingIcon={<Search className="w-3.5 h-3.5" />}
                  className="w-full justify-center h-10"
                  onClick={() => void handleRunJobDiscovery()}
                />
              </div>
            </div>

            {/* Filter Pills: Match Mode + Compensation Type + Role Type */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[#757B82] dark:text-[#98A0AA]">Mode:</span>
                <GeminiFilterPill
                  label="As Per My Resume"
                  selected={matchMode === "RESUME"}
                  onClick={() => setMatchMode("RESUME")}
                />
                <GeminiFilterPill
                  label="Custom Role"
                  selected={matchMode === "CUSTOM"}
                  onClick={() => setMatchMode("CUSTOM")}
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[#757B82] dark:text-[#98A0AA]">Pay:</span>
                {(["ALL", "PAID", "STIPEND", "UNPAID"] as const).map((comp) => (
                  <GeminiFilterPill
                    key={comp}
                    label={comp === "ALL" ? "All Pay" : comp}
                    selected={compensationFilter === comp}
                    onClick={() => setCompensationFilter(comp)}
                  />
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[#757B82] dark:text-[#98A0AA]">Role:</span>
                {["Full-Time", "Internship", "Contract", "Remote"].map((rt) => (
                  <GeminiFilterPill
                    key={rt}
                    label={rt}
                    selected={roleType === rt}
                    onClick={() => setRoleType(rt)}
                  />
                ))}
              </div>
            </div>

            {matchMode === "RESUME" && (
              <p className="text-[11px] text-[#757B82] dark:text-[#98A0AA]">
                Using Resume Stack: <strong className="text-[#111315] dark:text-[#F3F5F7]">{profile.headline}</strong> • {profile.skillsCsv}
                {searchMetaLabel ? ` • Source: ${searchMetaLabel}` : ""}
              </p>
            )}
          </GeminiCard>

          {discoveredJobs.length === 0 ? (
            <GeminiEmptyState
              icon={<Compass className="w-5 h-5" />}
              title="Ready to scout verified multi-site roles"
              message="Choose Paid, Stipend, or Unpaid and click Find & Verify Jobs to pull live listings with AI genuineness scoring and sequential mini-browser apply."
              action={
                <OrvionCapsuleButton
                  label="Scan Web Jobs Now"
                  limeFill
                  leadingIcon={<Sparkles className="w-3.5 h-3.5" />}
                  onClick={() => void handleRunJobDiscovery()}
                />
              }
            />
          ) : (
            <div className="space-y-3">
              {/* Sequential Strip Selector */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {discoveredJobs.map((job, idx) => {
                  const selected = idx === activeIndex;
                  const alreadyApplied = appliedRecords.some(
                    (a) => a.jobId === job.id || (a.company === job.company && a.title === job.title)
                  );
                  return (
                    <button
                      key={job.id}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className={`shrink-0 rounded-2xl px-3 py-2 border text-left transition-colors cursor-pointer min-w-[205px] max-w-[240px] ${
                        selected
                          ? "bg-[#111315] text-white dark:bg-white dark:text-[#111315] border-transparent"
                          : "bg-white dark:bg-[#16191D] border-[#E0E3E6] dark:border-[#2B313A]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
                        <span>#{idx + 1} • {job.sourceSite}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full ${
                            selected
                              ? "bg-[#C6F432] text-[#111315]"
                              : "bg-[#E9ECEE] dark:bg-[#232830] text-[#111315] dark:text-[#F3F5F7]"
                          }`}
                        >
                          {job.compensationType}
                        </span>
                      </div>
                      <p className="text-[12px] font-semibold truncate mt-1">{job.title}</p>
                      <div className="flex items-center justify-between gap-1 text-[10px] opacity-80 mt-0.5">
                        <span className="truncate">{job.company}</span>
                        <span>{alreadyApplied ? "Applied ✓" : `${job.genuinenessScore}% Genuine`}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Active Sequential Job + Mini Browser Apply Workspace */}
              {activeJob && (
                <GeminiCard className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <GeminiPill
                          text={`Queue #${activeIndex + 1} of ${discoveredJobs.length}`}
                          tone="lime"
                        />
                        <GeminiPill
                          text={`${activeJob.genuinenessScore}% ${activeJob.genuinenessVerdict.replace("_", " ")}`}
                          tone={activeJob.genuinenessVerdict === "CAUTION" ? "danger" : "lime"}
                        />
                        <GeminiPill text={`${activeJob.resumeMatchScore}% Resume Match`} />
                        <GeminiPill text={`${activeJob.compensationType} • ${formatBytesText(activeJob.stipendOrSalary)}`} />
                      </div>
                      <h3 className="text-[18px] font-semibold text-[#111315] dark:text-[#F3F5F7]">
                        {activeJob.title}
                      </h3>
                      <p className="text-[12px] text-[#757B82] dark:text-[#98A0AA]">
                        {activeJob.company} • {activeJob.location} • Portal: {activeJob.sourceSite} • {activeJob.roleType}
                      </p>
                      <p className="text-[12px] text-[#111315] dark:text-[#D5DBE1]">
                        {activeJob.summary}
                      </p>
                      <div className="rounded-xl bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] px-3 py-2 text-[11px] text-[#757B82] dark:text-[#98A0AA] flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0" />
                        <span>
                          <strong className="text-[#111315] dark:text-[#F3F5F7]">Genuineness Check:</strong>{" "}
                          {activeJob.genuinenessReason}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <OrvionCapsuleButton
                        label="Prev"
                        disabled={activeIndex <= 0}
                        leadingIcon={<ChevronLeft className="w-3.5 h-3.5" />}
                        onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                      />
                      <OrvionCapsuleButton
                        label="Next"
                        disabled={activeIndex >= discoveredJobs.length - 1}
                        leadingIcon={<ChevronRight className="w-3.5 h-3.5" />}
                        onClick={() =>
                          setActiveIndex((i) => Math.min(discoveredJobs.length - 1, i + 1))
                        }
                      />
                    </div>
                  </div>

                  {/* Quick Apply Action Bar + Notes */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#E0E3E6] dark:border-[#2B313A]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <OrvionCapsuleButton
                        label="Company Intel"
                        leadingIcon={<Building2 className="w-3.5 h-3.5" />}
                        onClick={() =>
                          void handleOpenCompanyDossier(activeJob.company, activeJob.companyDomain)
                        }
                      />
                      <OrvionCapsuleButton
                        label="1-Click Autofill"
                        leadingIcon={<Wand2 className="w-3.5 h-3.5" />}
                        onClick={handleMiniAutofill}
                      />
                      <OrvionCapsuleButton
                        label="LaTeX Resume"
                        leadingIcon={<FileCode2 className="w-3.5 h-3.5" />}
                        onClick={() =>
                          openLatexResumeBuilder({
                            targetRole: activeJob.title,
                            targetCompany: activeJob.company,
                            jobDescription: activeJob.summary,
                          })
                        }
                      />
                      <OrvionCapsuleButton
                        label="Fullscreen Browser"
                        leadingIcon={<Maximize2 className="w-3.5 h-3.5" />}
                        onClick={() =>
                          openInAppTab(
                            activeJob.applyUrl,
                            `${activeJob.title} • ${activeJob.company}`,
                            activeJob.sourceSite,
                            `ctx_job_${activeJob.companyDomain}`
                          )
                        }
                      />
                      <a
                        href={activeJob.applyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full border border-[#E0E3E6] dark:border-[#2B313A] bg-white dark:bg-[#16191D] text-[12px] font-medium"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Direct Site</span>
                      </a>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      <input
                        type="text"
                        value={applyNote}
                        onChange={(e) => setApplyNote(e.target.value)}
                        placeholder="Optional apply note..."
                        className="h-9 rounded-full border border-[#E0E3E6] dark:border-[#2B313A] bg-[#F6F7F7] dark:bg-[#1D2126] px-3 text-[12px] w-full sm:w-44"
                      />
                      <OrvionCapsuleButton
                        label="Mark Applied & Save Record"
                        limeFill
                        leadingIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
                        onClick={() => {
                          markDiscoveredJobApplied(activeJob, applyNote);
                          setApplyNote("");
                          if (activeIndex < discoveredJobs.length - 1) {
                            setActiveIndex((i) => i + 1);
                          }
                        }}
                      />
                    </div>
                  </div>

                  {/* Embedded Mini-Browser Viewport */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#757B82] dark:text-[#98A0AA]">
                      <span className="truncate font-mono min-w-0 flex-1">
                        Mini-Browser: {activeJob.applyUrl}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {showMiniBrowser && (
                          <>
                            <MiniIconButton
                              icon={<BookOpen className="w-3.5 h-3.5" />}
                              title="Reader Mode (Live Page Text)"
                              onClick={() => setShowMiniReader(true)}
                            />
                            <MiniIconButton
                              icon={<SlidersHorizontal className="w-3.5 h-3.5" />}
                              title={`Website View & Static Size (${Math.round(jobMiniView.viewZoom * 100)}%)`}
                              selected={jobMiniView.hasCustomView}
                              onClick={jobMiniView.toggleViewControls}
                            />
                            <MiniIconButton
                              icon={<RefreshCw className="w-3.5 h-3.5" />}
                              title="Reload Mini-Browser"
                              onClick={() => setMiniRefreshNonce((n) => n + 1)}
                            />
                            <MiniIconButton
                              icon={<Maximize2 className="w-3.5 h-3.5" />}
                              title="Open Full In-App Browser Tab"
                              onClick={() =>
                                openInAppTab(
                                  activeJob.applyUrl,
                                  `${activeJob.company} — ${activeJob.title}`,
                                  activeJob.company,
                                  `jobscout_${activeJob.companyDomain}`
                                )
                              }
                            />
                          </>
                        )}
                        <MiniIconButton
                          icon={<Globe className="w-3.5 h-3.5" />}
                          title={showMiniBrowser ? "Hide Mini-Browser" : "Show Mini-Browser"}
                          selected={showMiniBrowser}
                          onClick={() => setShowMiniBrowser((v) => !v)}
                        />
                      </div>
                    </div>
                    {showMiniBrowser && (
                      <div
                        style={{ height: `${jobMiniView.viewHeight}px` }}
                        className="relative rounded-[18px] overflow-hidden border border-[#E0E3E6] dark:border-[#2B313A] bg-white"
                      >
                        {jobMiniView.showViewControls && (
                          <PaneViewScaleOverlay
                            viewZoom={jobMiniView.viewZoom}
                            viewWidthMode={jobMiniView.viewWidthMode}
                            viewHeight={jobMiniView.viewHeight}
                            cardWidthPref={jobMiniView.cardWidthPref}
                            onChange={jobMiniView.persistPaneView}
                            onApplyAll={jobMiniView.applyViewToAllTabs}
                            onReset={jobMiniView.resetPaneView}
                            onClose={() => jobMiniView.setShowViewControls(false)}
                            hideCardWidth
                          />
                        )}
                        <div className="w-full h-full overflow-auto">
                          <iframe
                            ref={miniIframeRef}
                            key={`${activeJob.id}-${miniRefreshNonce}`}
                            title={`Apply - ${activeJob.title}`}
                            src={getEmbedUrl(
                              activeJob.applyUrl,
                              `jobscout_${activeJob.companyDomain}`,
                              { nonce: miniRefreshNonce }
                            )}
                            style={jobMiniView.iframeStyle}
                            className="border-0 bg-white block"
                            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                  {showMiniReader && (
                    <EmbeddedReaderModal
                      title={`${activeJob.company} — ${activeJob.title}`}
                      url={activeJob.applyUrl}
                      iframeRef={miniIframeRef}
                      onClose={() => setShowMiniReader(false)}
                    />
                  )}
                </GeminiCard>
              )}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: ORGANIZATION / COMPANY INTEL DOSSIER */}
      {subTab === "COMPANY_INTEL" && (
        <div className="space-y-4">
          <GeminiCard subtle className="space-y-3">
            <div className="flex flex-wrap items-end gap-2.5">
              <div className="flex-1 min-w-[200px] space-y-1">
                <label className="text-[11px] font-medium text-[#757B82] dark:text-[#98A0AA]">
                  Organization / Company Name
                </label>
                <input
                  type="text"
                  value={companyQuery}
                  onChange={(e) => setCompanyQuery(e.target.value)}
                  placeholder="e.g. Stripe, Google, Linear, Razorpay, OpenAI"
                  className="w-full h-10 rounded-xl border border-[#E0E3E6] dark:border-[#2B313A] bg-white dark:bg-[#16191D] px-3 text-[13px]"
                />
              </div>
              <div className="w-full sm:w-48 space-y-1">
                <label className="text-[11px] font-medium text-[#757B82] dark:text-[#98A0AA]">
                  Domain Hint (optional)
                </label>
                <input
                  type="text"
                  value={companyDomainHint}
                  onChange={(e) => setCompanyDomainHint(e.target.value)}
                  placeholder="e.g. stripe.com"
                  className="w-full h-10 rounded-xl border border-[#E0E3E6] dark:border-[#2B313A] bg-white dark:bg-[#16191D] px-3 text-[13px]"
                />
              </div>
              <OrvionCapsuleButton
                label={isLoadingCompany ? "Researching Web..." : "Fetch Organization Intel"}
                limeFill
                disabled={isLoadingCompany}
                leadingIcon={<Globe className="w-3.5 h-3.5" />}
                className="h-10"
                onClick={() => void handleOpenCompanyDossier(companyQuery, companyDomainHint)}
              />
            </div>

            {/* Quick Company History Chips */}
            {(companyIntels.length > 0 || discoveredJobs.length > 0) && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[#757B82] dark:text-[#98A0AA]">Quick Select:</span>
                {companyIntels.map((c) => (
                  <GeminiFilterPill
                    key={c.id}
                    label={c.companyName}
                    selected={activeCompany?.id === c.id}
                    onClick={() => setSelectedCompanyId(c.id)}
                  />
                ))}
                {discoveredJobs
                  .filter(
                    (dj) =>
                      !companyIntels.some(
                        (ci) => ci.companyName.toLowerCase() === dj.company.toLowerCase()
                      )
                  )
                  .slice(0, 4)
                  .map((dj) => (
                    <GeminiFilterPill
                      key={dj.id}
                      label={`+ ${dj.company}`}
                      selected={false}
                      onClick={() => void handleOpenCompanyDossier(dj.company, dj.companyDomain)}
                    />
                  ))}
              </div>
            )}
          </GeminiCard>

          {!activeCompany ? (
            <GeminiEmptyState
              icon={<Building2 className="w-5 h-5" />}
              title="Organization & Product Dossier"
              message="Enter any company name above (or click Company Intel on any discovered job) to fetch logo, org type, locations, valuation/net worth, developer products, and office photos."
              action={
                <OrvionCapsuleButton
                  label="Inspect Stripe Example"
                  limeFill
                  onClick={() => void handleOpenCompanyDossier("Stripe", "stripe.com")}
                />
              }
            />
          ) : (
            <div className="space-y-4">
              {/* Organization Summary Header Card */}
              <GeminiCard className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    {!brokenLogoMap[activeCompany.id] && activeCompany.logoUrl ? (
                      <img
                        src={activeCompany.logoUrl}
                        alt={activeCompany.companyName}
                        onError={() =>
                          setBrokenLogoMap((prev) => ({ ...prev, [activeCompany.id]: true }))
                        }
                        className="w-14 h-14 rounded-2xl object-contain bg-white border border-[#E0E3E6] dark:border-[#2B313A] p-2 shrink-0"
                      />
                    ) : (
                      <GeminiMonogramBadge
                        initials={activeCompany.companyName.slice(0, 2)}
                        lime
                        sizeClass="w-14 h-14 text-[16px]"
                      />
                    )}

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[20px] font-semibold text-[#111315] dark:text-[#F3F5F7]">
                          {activeCompany.companyName}
                        </h3>
                        <GeminiPill text={activeCompany.orgType} tone="lime" />
                        <GeminiPill
                          text={activeCompany.usedLiveWebSearch ? "Live Web Grounded" : "Directory Profile"}
                        />
                      </div>
                      <p className="text-[12px] text-[#757B82] dark:text-[#98A0AA]">
                        Domain: <span className="font-mono">{activeCompany.domain}</span> • HQ: {activeCompany.headquarters} • Team: {activeCompany.employeeCount} • Founded: {activeCompany.founded}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <OrvionCapsuleButton
                      label="Apply / Open Careers"
                      limeFill
                      leadingIcon={<ExternalLink className="w-3.5 h-3.5" />}
                      onClick={() =>
                        openInAppTab(
                          activeCompany.careersUrl,
                          `${activeCompany.companyName} Careers`,
                          activeCompany.companyName,
                          `ctx_comp_${activeCompany.domain}`
                        )
                      }
                    />
                    <OrvionCapsuleButton
                      label="Find Roles Here"
                      leadingIcon={<Search className="w-3.5 h-3.5" />}
                      onClick={() => {
                        setKeyword(activeCompany.companyName);
                        setSubTab("SEARCH_APPLY");
                        void discoverLiveJobs({
                          keyword: activeCompany.companyName,
                          roleType,
                          compensationFilter,
                          matchMode: "CUSTOM",
                          location: locationQuery,
                        });
                      }}
                    />
                  </div>
                </div>

                {/* Valuation / Net Worth & Locations KPIs */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="rounded-2xl bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] p-3">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#757B82] dark:text-[#98A0AA]">
                      <TrendingUp className="w-3.5 h-3.5 text-[#C6F432]" />
                      <span>Valuation / Net Worth</span>
                    </div>
                    <p className="text-[14px] font-semibold mt-1 text-[#111315] dark:text-[#F3F5F7]">
                      {activeCompany.valuationOrNetWorth}
                    </p>
                  </div>

                  <div className="rounded-2xl bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] p-3 md:col-span-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#757B82] dark:text-[#98A0AA]">
                      <MapPin className="w-3.5 h-3.5 text-[#C6F432]" />
                      <span>Office & Engineering Locations</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {activeCompany.locations.map((loc, idx) => (
                        <GeminiPill key={idx} text={loc} />
                      ))}
                    </div>
                  </div>
                </div>

                <p className="text-[13px] leading-relaxed text-[#111315] dark:text-[#D5DBE1]">
                  {activeCompany.summary}
                </p>
              </GeminiCard>

              {/* Products & Platforms Developed */}
              <GeminiCard className="space-y-3">
                <GeminiSectionHeader
                  title="Products & Platforms Built"
                  subtitle={`Major software, tools, and products developed by ${activeCompany.companyName}`}
                />
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {activeCompany.products.map((prod, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl border border-[#E0E3E6] dark:border-[#2B313A] bg-[#F6F7F7] dark:bg-[#1D2126] p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-semibold text-[13px]">
                          <Package className="w-3.5 h-3.5 text-[#C6F432]" />
                          <span>{prod.name}</span>
                        </div>
                        <GeminiPill text={prod.category} />
                      </div>
                      <p className="text-[12px] text-[#757B82] dark:text-[#98A0AA]">
                        {prod.description}
                      </p>
                    </div>
                  ))}
                </div>
              </GeminiCard>

              {/* Office Photos Gallery & Citations */}
              <GeminiCard className="space-y-3">
                <GeminiSectionHeader
                  title="Office & Campus Photos"
                  subtitle="Grounded workspace photography and official web sources"
                />
                {activeCompany.officePhotos.filter((_, idx) => !brokenPhotoMap[`${activeCompany.id}_${idx}`])
                  .length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {activeCompany.officePhotos.map((ph, idx) => {
                      const key = `${activeCompany.id}_${idx}`;
                      if (brokenPhotoMap[key]) return null;
                      return (
                        <a
                          key={key}
                          href={ph.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group rounded-2xl overflow-hidden border border-[#E0E3E6] dark:border-[#2B313A] bg-[#0E1012] block"
                        >
                          <img
                            src={ph.imageUrl}
                            alt={ph.title}
                            onError={() =>
                              setBrokenPhotoMap((prev) => ({ ...prev, [key]: true }))
                            }
                            className="w-full h-44 object-cover group-hover:scale-105 transition-transform"
                          />
                          <div className="px-3 py-2 bg-[#16191D] text-[11px] text-[#F3F5F7] truncate">
                            {ph.title}
                          </div>
                        </a>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-[#E0E3E6] dark:border-[#2B313A] p-4 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#757B82] dark:text-[#98A0AA]">
                    <span>
                      Inspect official {activeCompany.companyName} office photos & newsroom gallery on web search:
                    </span>
                    <a
                      href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${activeCompany.companyName} headquarters office interior`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#C6F432] text-[#111315] font-semibold text-[12px]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Office Gallery</span>
                    </a>
                  </div>
                )}

                {activeCompany.citations.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {activeCompany.citations.map((cit, idx) => (
                      <a
                        key={idx}
                        href={cit.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] hover:border-[#C6F432]"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span className="truncate max-w-[200px]">{cit.title}</span>
                      </a>
                    ))}
                  </div>
                )}
              </GeminiCard>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: APPLIED RECORDS (MONTH/DATE/TYPE/ROLE), PDF EXPORT & ZERO-DEPENDENCY GMAIL TRACE */}
      {subTab === "APPLIED_RECORDS" && (
        <div className="space-y-4">
          {/* Analytics Summary Strip + PDF Export Actions */}
          <GeminiCard className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-[16px] font-semibold text-[#111315] dark:text-[#F3F5F7]">
                  Submitted Applications Ledger & Analytics
                </h3>
                <p className="text-[12px] text-[#757B82] dark:text-[#98A0AA]">
                  Tracked Month-wise, Date-wise, Type-wise, and Role-wise • Automatic response notifications enabled
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <OrvionCapsuleButton
                  label="Export Applied Log PDF"
                  leadingIcon={<FileDown className="w-3.5 h-3.5" />}
                  onClick={() => {
                    const f = exportAppliedJobsLogPdf(
                      filteredApplied,
                      isDarkTheme,
                      `Month: ${monthFilter}, Type: ${appliedCompFilter}, Role: ${appliedRoleFilter}`
                    );
                    notifyStatus(`Exported structured Applied Log (${f})`);
                  }}
                />
                <OrvionCapsuleButton
                  label="Export Applied Analysis PDF"
                  limeFill
                  leadingIcon={<Layers className="w-3.5 h-3.5" />}
                  onClick={() => {
                    const f = exportAppliedJobsAnalysisPdf(filteredApplied, isDarkTheme);
                    notifyStatus(`Exported Applied Analytics Report (${f})`);
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { label: "Total Recorded", value: filteredApplied.length },
                { label: "Paid / Stipend", value: `${appliedStats.paid} Paid • ${appliedStats.stipend} Stipend` },
                { label: "Unpaid Track", value: appliedStats.unpaid },
                { label: "Responses Traced", value: appliedStats.responses },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] p-3"
                >
                  <p className="text-[11px] text-[#757B82] dark:text-[#98A0AA]">{stat.label}</p>
                  <p className="text-[16px] font-semibold mt-0.5 text-[#111315] dark:text-[#F3F5F7]">
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>
          </GeminiCard>

          {/* Zero-Dependency Automatic Gmail & Response Watcher */}
          <GeminiCard subtle className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BellRing className="w-4 h-4 text-[#C6F432]" />
                <div>
                  <h4 className="text-[14px] font-semibold">
                    Auto Gmail & Application Response Tracer
                  </h4>
                  <p className="text-[11px] text-[#757B82] dark:text-[#98A0AA]">
                    {settings.gmailOAuthConnected
                      ? `Live Gmail connected (${settings.gmailConnectedEmail}) + autonomous matcher active`
                      : "No Gmail OAuth required — automatically correlates updates & notifies replies, or paste any recruiter email snippet"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <OrvionCapsuleButton
                  label={showPasteReply ? "Hide Email Paste" : "Trace Pasted Email"}
                  leadingIcon={<MailCheck className="w-3.5 h-3.5" />}
                  onClick={() => setShowPasteReply((v) => !v)}
                />
                <OrvionCapsuleButton
                  label={isCheckingResponses ? "Checking..." : "Auto-Check & Notify"}
                  limeFill
                  disabled={isCheckingResponses}
                  leadingIcon={<RefreshCw className="w-3.5 h-3.5" />}
                  onClick={async () => {
                    setIsCheckingResponses(true);
                    try {
                      await checkAndNotifyGmailResponses();
                    } finally {
                      setIsCheckingResponses(false);
                    }
                  }}
                />
              </div>
            </div>

            {showPasteReply && (
              <div className="rounded-2xl bg-white dark:bg-[#16191D] border border-[#E0E3E6] dark:border-[#2B313A] p-3 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={pastedCompanyHint}
                    onChange={(e) => setPastedCompanyHint(e.target.value)}
                    placeholder="Company hint (optional, e.g. Stripe)"
                    className="h-9 rounded-xl border border-[#E0E3E6] dark:border-[#2B313A] bg-[#F6F7F7] dark:bg-[#1D2126] px-3 text-[12px]"
                  />
                  <input
                    type="text"
                    value={pastedReplyText}
                    onChange={(e) => setPastedReplyText(e.target.value)}
                    placeholder="Paste Gmail reply text (e.g. 'We would love to schedule an interview...')"
                    className="sm:col-span-2 h-9 rounded-xl border border-[#E0E3E6] dark:border-[#2B313A] bg-[#F6F7F7] dark:bg-[#1D2126] px-3 text-[12px]"
                  />
                </div>
                <div className="flex justify-end">
                  <OrvionCapsuleButton
                    label="Match & Auto-Notify"
                    limeFill
                    onClick={async () => {
                      if (!pastedReplyText.trim()) return;
                      await checkAndNotifyGmailResponses(pastedReplyText, pastedCompanyHint);
                      setPastedReplyText("");
                      setPastedCompanyHint("");
                      setShowPasteReply(false);
                    }}
                  />
                </div>
              </div>
            )}
          </GeminiCard>

          {/* Month / Date / Compensation Type / Role Filters */}
          <GeminiCard subtle className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-[#757B82] dark:text-[#98A0AA]">Month:</span>
              <GeminiFilterPill
                label="All Months"
                selected={monthFilter === "ALL"}
                onClick={() => setMonthFilter("ALL")}
              />
              {distinctMonths.map((m) => (
                <GeminiFilterPill
                  key={m}
                  label={m}
                  selected={monthFilter === m}
                  onClick={() => setMonthFilter(m)}
                />
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-[#757B82] dark:text-[#98A0AA]">Date:</span>
              <GeminiFilterPill
                label="All Dates"
                selected={dateFilter === "ALL"}
                onClick={() => setDateFilter("ALL")}
              />
              {distinctDates.slice(0, 6).map((d) => (
                <GeminiFilterPill
                  key={d}
                  label={d}
                  selected={dateFilter === d}
                  onClick={() => setDateFilter(d)}
                />
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-[#757B82] dark:text-[#98A0AA]">Type & Role:</span>
              {(["ALL", "PAID", "STIPEND", "UNPAID"] as const).map((ct) => (
                <GeminiFilterPill
                  key={ct}
                  label={ct === "ALL" ? "All Types" : ct}
                  selected={appliedCompFilter === ct}
                  onClick={() => setAppliedCompFilter(ct)}
                />
              ))}
              {distinctRoles.map((role) => (
                <GeminiFilterPill
                  key={role}
                  label={role}
                  selected={appliedRoleFilter === role}
                  onClick={() =>
                    setAppliedRoleFilter((cur) => (cur === role ? "ALL" : role))
                  }
                />
              ))}
            </div>
          </GeminiCard>

          {/* Month-Grouped Records List */}
          {monthGroupedApplied.length === 0 ? (
            <GeminiEmptyState
              icon={<ClipboardCheck className="w-5 h-5" />}
              title="No matching applied records"
              message="Apply to a discovered listing using 'Mark Applied & Save Record' or reset filters above."
            />
          ) : (
            monthGroupedApplied.map(([mKey, recs]) => (
              <div key={mKey} className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[12px] font-bold uppercase tracking-wider text-[#757B82] dark:text-[#98A0AA]">
                    Month: {mKey} ({recs.length})
                  </span>
                </div>

                {recs.map((rec) => {
                  const crmCadence = getFollowUpCadenceStatus(rec);
                  const isCrmOpen = expandedCrmRecordId === rec.id;
                  return (
                    <GeminiCard key={rec.id} className="space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <GeminiPill text={rec.dateLabel} />
                            <GeminiPill text={rec.compensationType} tone="lime" />
                            <GeminiPill text={rec.roleType} />
                            <GeminiPill text={`${rec.genuinenessScore}% Genuine`} />
                            {crmCadence.label && (
                              <GeminiPill text={crmCadence.label} tone={crmCadence.tone} />
                            )}
                          </div>
                          <h4 className="text-[15px] font-semibold text-[#111315] dark:text-[#F3F5F7]">
                            {rec.title}
                          </h4>
                          <p className="text-[12px] text-[#757B82] dark:text-[#98A0AA]">
                            <button
                              type="button"
                              onClick={() =>
                                void handleOpenCompanyDossier(rec.company, rec.companyDomain)
                              }
                              className="font-semibold text-[#111315] dark:text-[#C6F432] underline cursor-pointer"
                            >
                              {rec.company}
                            </button>{" "}
                            • {rec.platformName} • {rec.stipendOrSalary} • {rec.location}
                          </p>
                          {rec.responseSnippet && (
                            <p className="text-[11px] text-[#10B981] font-medium">
                              Response Trace: {rec.responseSnippet}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCrmRecordId((prev) =>
                                prev === rec.id ? null : rec.id
                              )
                            }
                            title="Recruiter CRM & Follow-Up Cadence"
                            className={`h-8 px-2.5 rounded-full border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                              isCrmOpen
                                ? "border-[#C6F432] bg-[#C6F432]/20 text-[#111315] dark:text-[#C6F432]"
                                : "border-[#E0E3E6] dark:border-[#2B313A] bg-[#F6F7F7] dark:bg-[#1D2126] hover:border-[#C6F432]"
                            }`}
                          >
                            <UserCheck className="w-3 h-3" />
                            <span>CRM</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openLatexResumeBuilder({
                                targetRole: rec.title,
                                targetCompany: rec.company,
                                jobDescription: rec.notes,
                              })
                            }
                            title="Tailor LaTeX Resume PDF"
                            className="h-8 px-2.5 rounded-full border border-[#E0E3E6] dark:border-[#2B313A] bg-[#F6F7F7] dark:bg-[#1D2126] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer hover:border-[#C6F432]"
                          >
                            <FileCode2 className="w-3 h-3" />
                            <span>LaTeX</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPrepRecordId(rec.id);
                              setSubTab("INTERVIEW_PREP");
                            }}
                            title="Open Company Interview Rounds"
                            className="h-8 px-2.5 rounded-full border border-[#E0E3E6] dark:border-[#2B313A] bg-[#F6F7F7] dark:bg-[#1D2126] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer hover:border-[#C6F432]"
                          >
                            <Brain className="w-3 h-3" />
                            <span>Prep ({rec.interviewRounds?.length ?? 0})</span>
                          </button>
                          <select
                            aria-label="Response status"
                            value={rec.responseStatus}
                            onChange={(e) =>
                              updateAppliedRecordStatus(
                                rec.id,
                                e.target.value as AppliedResponseStatus
                              )
                            }
                            className="h-8 rounded-full border border-[#E0E3E6] dark:border-[#2B313A] bg-[#F6F7F7] dark:bg-[#1D2126] px-2.5 text-[11px] font-semibold"
                          >
                            {RESPONSE_STATUS_OPTIONS.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => deleteAppliedRecord(rec.id)}
                            title="Delete applied record"
                            className="w-8 h-8 rounded-full border border-[#E0E3E6] dark:border-[#2B313A] flex items-center justify-center text-[#757B82] hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      {isCrmOpen && <RecruiterCrmPanel record={rec} />}
                    </GeminiCard>
                  );
                })}
              </div>
            ))
          )}
        </div>
      )}

      {/* SUB-TAB 4: COMPANY-SPECIFIC INTERVIEW ROUNDS & SPACED-REPETITION FLASHCARDS */}
      {subTab === "INTERVIEW_PREP" && (
        <div className="space-y-4">
          <GeminiCard className="space-y-3">
            <GeminiSectionHeader
              title="Applied Job Interview Rounds & Prep Notes"
              subtitle="Pair every applied application with structured interview stages, round prep notes, and tailored flashcards"
              trailing={
                activePrepRecord ? (
                  <div className="flex flex-wrap gap-2">
                    <OrvionCapsuleButton
                      label={
                        isGeneratingRoleCards
                          ? "Generating..."
                          : "Generate Role Flashcards"
                      }
                      limeFill
                      disabled={isGeneratingRoleCards}
                      leadingIcon={<Sparkles className="w-3.5 h-3.5" />}
                      onClick={async () => {
                        setIsGeneratingRoleCards(true);
                        try {
                          await generateInterviewFlashcardsForRecord(
                            activePrepRecord.id
                          );
                        } finally {
                          setIsGeneratingRoleCards(false);
                        }
                      }}
                    />
                    <OrvionCapsuleButton
                      label="Tailor LaTeX Resume PDF"
                      filledDark
                      leadingIcon={<FileCode2 className="w-3.5 h-3.5" />}
                      onClick={() =>
                        openLatexResumeBuilder({
                          targetRole: activePrepRecord.title,
                          targetCompany: activePrepRecord.company,
                          jobDescription:
                            activePrepRecord.prepSummary ||
                            activePrepRecord.notes,
                        })
                      }
                    />
                  </div>
                ) : undefined
              }
            />

            {appliedRecords.length === 0 ? (
              <GeminiEmptyState
                icon={<Brain className="w-5 h-5" />}
                title="No Applied Roles Yet"
                message="Mark any discovered job as Applied first to pair it with company-specific interview rounds and prep notes."
              />
            ) : (
              <>
                {/* Role Selector Pills */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {appliedRecords.map((rec) => {
                    const isSelected = activePrepRecord?.id === rec.id;
                    const roundsCount = rec.interviewRounds?.length ?? 0;
                    return (
                      <button
                        key={rec.id}
                        type="button"
                        onClick={() => setSelectedPrepRecordId(rec.id)}
                        className={`shrink-0 rounded-2xl px-3.5 py-2 border text-left transition-colors cursor-pointer min-w-[180px] max-w-[240px] ${
                          isSelected
                            ? "bg-[#111315] text-white dark:bg-white dark:text-[#111315] border-transparent"
                            : "bg-[#F6F7F7] dark:bg-[#1D2126] border-[#E0E3E6] dark:border-[#2B313A]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
                          <span className="truncate">{rec.company}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-full ${
                              isSelected
                                ? "bg-[#C6F432] text-[#111315]"
                                : "bg-white dark:bg-[#16191D]"
                            }`}
                          >
                            {roundsCount} Rounds
                          </span>
                        </div>
                        <p className="text-[12px] font-semibold truncate mt-0.5">
                          {rec.title}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {activePrepRecord && (
                  <div className="space-y-3 pt-2 border-t border-[#E0E3E6] dark:border-[#2B313A]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <GeminiPill
                            text={activePrepRecord.company}
                            tone="lime"
                          />
                          <GeminiPill text={activePrepRecord.responseStatus} />
                          <GeminiPill text={activePrepRecord.roleType} />
                        </div>
                        <h3 className="text-[16px] font-semibold mt-1 text-[#111315] dark:text-[#F3F5F7]">
                          {activePrepRecord.title}
                        </h3>
                      </div>

                      <OrvionCapsuleButton
                        label={
                          showAddRoundForm ? "Close Form" : "Add Interview Round"
                        }
                        limeFill={!showAddRoundForm}
                        leadingIcon={<Plus className="w-3.5 h-3.5" />}
                        onClick={() => setShowAddRoundForm((v) => !v)}
                      />
                    </div>

                    {/* Editable Overall Role Prep Summary */}
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#757B82] dark:text-[#98A0AA]">
                        Company-Specific Strategy & Prep Summary
                      </label>
                      <textarea
                        rows={2}
                        value={activePrepRecord.prepSummary ?? ""}
                        onChange={(e) =>
                          updateAppliedPrepSummary(
                            activePrepRecord.id,
                            e.target.value
                          )
                        }
                        placeholder="Key architecture topics, recruiter tips, STAR stories, and tech focus areas for this company..."
                        className="w-full rounded-xl border border-[#E0E3E6] dark:border-[#2B313A] bg-[#F6F7F7] dark:bg-[#1D2126] px-3 py-2 text-[12px]"
                      />
                    </div>

                    {/* Add Interview Round Inline Form */}
                    {showAddRoundForm && (
                      <div className="rounded-2xl bg-[#F6F7F7] dark:bg-[#1D2126] border border-[#E0E3E6] dark:border-[#2B313A] p-3.5 space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={newRoundName}
                            onChange={(e) => setNewRoundName(e.target.value)}
                            placeholder="Round Name (e.g. Round 2: Architecture)"
                            className="rounded-xl border border-[#E0E3E6] dark:border-[#2B313A] bg-white dark:bg-[#16191D] px-3 py-2 text-[12px]"
                          />
                          <select
                            aria-label="Interview round type"
                            value={newRoundType}
                            onChange={(e) =>
                              setNewRoundType(
                                e.target.value as InterviewRoundType
                              )
                            }
                            className="rounded-xl border border-[#E0E3E6] dark:border-[#2B313A] bg-white dark:bg-[#16191D] px-3 py-2 text-[12px]"
                          >
                            {ROUND_TYPE_OPTIONS.map((rt) => (
                              <option key={rt} value={rt}>
                                {rt}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={newRoundDate}
                            onChange={(e) => setNewRoundDate(e.target.value)}
                            placeholder="Date/Time (e.g. Dec 22, 2:00 PM)"
                            className="rounded-xl border border-[#E0E3E6] dark:border-[#2B313A] bg-white dark:bg-[#16191D] px-3 py-2 text-[12px]"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <textarea
                            rows={2}
                            value={newRoundNotes}
                            onChange={(e) => setNewRoundNotes(e.target.value)}
                            placeholder="Prep notes & study topics for this round..."
                            className="rounded-xl border border-[#E0E3E6] dark:border-[#2B313A] bg-white dark:bg-[#16191D] px-3 py-2 text-[12px]"
                          />
                          <textarea
                            rows={2}
                            value={newRoundQuestions}
                            onChange={(e) =>
                              setNewRoundQuestions(e.target.value)
                            }
                            placeholder="Questions asked / expected prompts..."
                            className="rounded-xl border border-[#E0E3E6] dark:border-[#2B313A] bg-white dark:bg-[#16191D] px-3 py-2 text-[12px]"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <OrvionCapsuleButton
                            label="Save Round"
                            limeFill
                            onClick={() => {
                              if (!newRoundName.trim()) {
                                notifyStatus("Enter a round name first");
                                return;
                              }
                              addInterviewRound(activePrepRecord.id, {
                                roundName: newRoundName.trim(),
                                roundType: newRoundType,
                                status: "UPCOMING",
                                scheduledDate:
                                  newRoundDate.trim() || "TBD",
                                prepNotes: newRoundNotes.trim(),
                                questionsAsked: newRoundQuestions.trim(),
                              });
                              setNewRoundName("");
                              setNewRoundDate("");
                              setNewRoundNotes("");
                              setNewRoundQuestions("");
                              setShowAddRoundForm(false);
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Paired Interview Rounds List */}
                    {(activePrepRecord.interviewRounds?.length ?? 0) === 0 ? (
                      <div className="rounded-2xl border border-dashed border-[#E0E3E6] dark:border-[#2B313A] p-4 text-center text-[12px] text-[#757B82] dark:text-[#98A0AA]">
                        No interview rounds paired with {activePrepRecord.company} yet. Click "Add Interview Round" above to map OA, Technical, System Design, or HR stages.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {(activePrepRecord.interviewRounds ?? []).map((rd) => (
                          <div
                            key={rd.id}
                            className="rounded-2xl border border-[#E0E3E6] dark:border-[#2B313A] bg-[#F6F7F7] dark:bg-[#1D2126] p-3.5 space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <GeminiPill text={rd.roundType} tone="lime" />
                                <span className="text-[13px] font-semibold text-[#111315] dark:text-[#F3F5F7]">
                                  {rd.roundName}
                                </span>
                                {rd.scheduledDate && (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-[#757B82] dark:text-[#98A0AA]">
                                    <Calendar className="w-3 h-3" />
                                    {rd.scheduledDate}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5">
                                <select
                                  aria-label="Round status"
                                  value={rd.status}
                                  onChange={(e) =>
                                    updateInterviewRound(
                                      activePrepRecord.id,
                                      rd.id,
                                      {
                                        status: e.target
                                          .value as InterviewRoundStatus,
                                      }
                                    )
                                  }
                                  className="h-8 rounded-full border border-[#E0E3E6] dark:border-[#2B313A] bg-white dark:bg-[#16191D] px-2.5 text-[11px] font-semibold"
                                >
                                  {ROUND_STATUS_OPTIONS.map((st) => (
                                    <option key={st} value={st}>
                                      {st.replace("_", " ")}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  title="Delete interview round"
                                  onClick={() =>
                                    deleteInterviewRound(
                                      activePrepRecord.id,
                                      rd.id
                                    )
                                  }
                                  className="w-8 h-8 rounded-full border border-[#E0E3E6] dark:border-[#2B313A] bg-white dark:bg-[#16191D] flex items-center justify-center text-[#757B82] hover:text-red-500 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div className="space-y-1">
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#757B82]">
                                  Prep Notes
                                </span>
                                <textarea
                                  rows={2}
                                  value={rd.prepNotes}
                                  onChange={(e) =>
                                    updateInterviewRound(
                                      activePrepRecord.id,
                                      rd.id,
                                      { prepNotes: e.target.value }
                                    )
                                  }
                                  className="w-full rounded-xl border border-[#E0E3E6] dark:border-[#2B313A] bg-white dark:bg-[#16191D] px-2.5 py-1.5 text-[11px]"
                                />
                              </div>
                              <div className="space-y-1">
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#757B82]">
                                  Questions Asked / Prompts
                                </span>
                                <textarea
                                  rows={2}
                                  value={rd.questionsAsked}
                                  onChange={(e) =>
                                    updateInterviewRound(
                                      activePrepRecord.id,
                                      rd.id,
                                      { questionsAsked: e.target.value }
                                    )
                                  }
                                  className="w-full rounded-xl border border-[#E0E3E6] dark:border-[#2B313A] bg-white dark:bg-[#16191D] px-2.5 py-1.5 text-[11px]"
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </GeminiCard>

          {activePrepRecord && (
            <VoiceMockInterviewer record={activePrepRecord} />
          )}

          <FlashcardsAndPrepPanel
            compactTitle="Interview & Study Spaced-Repetition Deck"
            initialFilter="INTERVIEW"
          />
        </div>
      )}

      {/* SUB-TAB 5: JD SKILL-GAP & ATS KEYWORD HEATMAP */}
      {subTab === "ATS_HEATMAP" && <AtsSkillGapHeatmap />}

      {/* SUB-TAB 6: APPLICATION FUNNEL & PLATFORM ANALYTICS */}
      {subTab === "ANALYTICS" && <ApplicationAnalyticsPanel />}

      {/* SUB-TAB 7: OFFER COMPARISON & TAKE-HOME CALCULATOR */}
      {subTab === "OFFERS" && <OfferComparisonPanel />}

      {/* SUB-TAB 8: COLD DM, REFERRAL & THANK-YOU GENERATOR */}
      {subTab === "OUTREACH" && <ColdOutreachGenerator />}

      {/* SUB-TAB 9: SMART FORM PASTE-PARSER ("CLEAN & FILL") */}
      {subTab === "PASTE_PARSER" && <SmartPasteParserPanel />}
    </div>
  );
};
