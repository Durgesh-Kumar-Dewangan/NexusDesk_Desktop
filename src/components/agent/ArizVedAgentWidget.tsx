import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Globe,
  KeyRound,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { useNexus } from "../../context/NexusContext";
import { PrimaryHub } from "../../types/nexus";
import {
  AgentActiveTabInfo,
  AgentFillResult,
  getActiveRealChromeTab,
  isChromeExtensionRuntime,
  openInChromeTab,
  smartAutofillActiveWebsite,
} from "../../utils/chromeExtSync";
import {
  AutofillPersona,
  buildPersonaOverrides,
  getAutofillPersona,
  getPersonaMeta,
  setAutofillPersona,
  subscribeAutofillPersona,
} from "../../utils/autofillPersona";
import { AutofillPersonaToggle } from "../workspace/AutofillPersonaToggle";

interface ArizVedAgentWidgetProps {
  open: boolean;
  onOpenChange: (next: boolean) => void;
}

interface ChatMessage {
  id: string;
  role: "user" | "agent";
  text: string;
  timestamp: number;
  metaBadge?: string;
}

interface ExtraKeywordRow {
  id: string;
  keyword: string;
  value: string;
}

const QUICK_CHIPS = [
  "Fill this page",
  "Auto-login saved site",
  "Open Manual Form",
  "Show my saved info",
  "Open Jobs",
];

function parseSaveFactCommands(input: string): Array<{ title: string; value: string }> {
  const cleaned = input.trim().replace(/^(please\s+)?(save|remember|store|add|update)\s+(my\s+)?/i, "").replace(/^my\s+/i, "");
  const segments = cleaned
    .split(/\s*(?:,|;|\band\b)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const pairs: Array<{ title: string; value: string }> = [];
  for (const seg of segments) {
    // Pattern 1: "father name = Rajesh Sharma" or "dob: 2003-05-14" or "mother name is Sunita"
    let m = seg.match(/^([a-zA-Z][a-zA-Z0-9\s'_-]{1,28}?)\s*(?:=|:|\bis\b)\s*(.+)$/i);
    if (m) {
      const k = m[1].trim().replace(/\s+/g, " ");
      const v = m[2].trim().replace(/^["']|["']$/g, "");
      if (k && v) {
        pairs.push({ title: k.replace(/\b\w/g, (c) => c.toUpperCase()), value: v });
        continue;
      }
    }
    // Pattern 2: "father name Rajesh Sharma" (known keyword prefix)
    m = seg.match(
      /^(father(?:'s)?\s*(?:name|phone|mobile|email|occupation)|mother(?:'s)?\s*(?:name|phone|mobile|email|occupation)|guardian\s*name|spouse\s*name|middle\s*name|first\s*name|last\s*name|surname|full\s*name|dob|date\s*of\s*birth|gender|nationality|category|cgpa|gpa|percentage|roll\s*no|usn|branch|degree|college|university|graduation\s*year|expected\s*ctc|current\s*ctc|notice\s*period|pincode|pin\s*code|zip|city|state|country|address|permanent\s*address|phone|mobile|email|whatsapp)\s+(.+)$/i
    );
    if (m) {
      const k = m[1].trim().replace(/\s+/g, " ");
      const v = m[2].trim().replace(/^["']|["']$/g, "");
      if (k && v) {
        pairs.push({ title: k.replace(/\b\w/g, (c) => c.toUpperCase()), value: v });
      }
    }
  }
  return pairs;
}

function parseInlineKeyValues(input: string): Record<string, string> {
  const out: Record<string, string> = {};
  // Support: fill email=foo@bar.com name="John Doe" phone: 9999999999
  const rx = /([a-zA-Z][a-zA-Z0-9_\s]{1,22})\s*[:=]\s*(?:"([^"]+)"|'([^']+)'|([^\s,;]+))/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(input)) !== null) {
    const rawKey = m[1].replace(/^(fill|set|enter|put|with|and)\s+/i, "").trim().toLowerCase();
    const val = (m[2] || m[3] || m[4] || "").trim();
    if (rawKey && val) out[rawKey] = val;
  }
  return out;
}

interface IframeFillReceipt {
  url?: string;
  filledCount: number;
  filledFields: string[];
}

function broadcastAutofillAndCollectReceipts(
  payload: Record<string, unknown>,
  timeoutMs = 1100
): Promise<{
  sentCount: number;
  receipts: IframeFillReceipt[];
  totalFilled: number;
  filledPanes: IframeFillReceipt[];
}> {
  const frames = Array.from(document.querySelectorAll("iframe")).filter((frame) => {
    // Skip mini preview thumbnails in the Open Browser Tabs strip
    if (frame.tabIndex === -1) return false;
    if (frame.className && frame.className.includes("pointer-events-none")) return false;
    const title = (frame.getAttribute("title") || "").toLowerCase();
    if (title.startsWith("preview ")) return false;
    return true;
  });

  if (frames.length === 0) {
    return Promise.resolve({
      sentCount: 0,
      receipts: [],
      totalFilled: 0,
      filledPanes: [],
    });
  }

  const requestId = `fill_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const taggedPayload = { ...payload, requestId };

  return new Promise((resolve) => {
    const receipts: IframeFillReceipt[] = [];
    const seenSources = new Set<MessageEventSource>();
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      window.removeEventListener("message", onReply);
      window.clearTimeout(timer);
      const filledPanes = receipts.filter((r) => r.filledCount > 0);
      const totalFilled = filledPanes.reduce((sum, r) => sum + r.filledCount, 0);
      resolve({
        sentCount: sent,
        receipts,
        totalFilled,
        filledPanes,
      });
    };

    const onReply = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        requestId?: string;
        filledCount?: number;
        filledFields?: unknown;
        url?: string;
      } | null;
      if (!data || data.type !== "NEXUS_AUTOFILL_RESULT") return;
      if (data.requestId && data.requestId !== requestId) return;
      if (event.source) {
        if (seenSources.has(event.source)) return;
        seenSources.add(event.source);
      }
      receipts.push({
        url: typeof data.url === "string" ? data.url : undefined,
        filledCount: Number(data.filledCount || 0),
        filledFields: Array.isArray(data.filledFields)
          ? data.filledFields.filter((f): f is string => typeof f === "string")
          : [],
      });
      if (receipts.length >= sent && sent > 0) {
        finish();
      }
    };

    let sent = 0;
    window.addEventListener("message", onReply);
    const timer = window.setTimeout(finish, timeoutMs);

    frames.forEach((frame) => {
      try {
        if (!frame.contentWindow) return;
        frame.contentWindow.postMessage(taggedPayload, "*");
        sent += 1;
      } catch {
        // Cross-origin frame skipped gracefully
      }
    });

    if (sent === 0) {
      finish();
    }
  });
}

function cleanHostname(raw: string): string {
  try {
    return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname
      .replace(/^www\./i, "")
      .toLowerCase();
  } catch {
    return "";
  }
}

function formatGithubUrl(raw?: string): string {
  const val = (raw || "").trim();
  if (!val) return "";
  if (/^https?:\/\//i.test(val)) return val;
  if (/^(www\.)?github\.com\//i.test(val)) return `https://${val.replace(/^www\./i, "")}`;
  return `https://github.com/${val.replace(/^@/, "")}`;
}

export const ArizVedAgentWidget: React.FC<ArizVedAgentWidgetProps> = ({
  open,
  onOpenChange,
}) => {
  const {
    profile,
    answerVault,
    platforms,
    settings,
    browserTabs,
    activeTabId,
    setCurrentHub,
    setShowSetupScreen,
    openInAppTab,
    saveCandidateProfile,
    addCustomColumn,
    generateAnswerForPrompt,
    notifyStatus,
  } = useNexus();

  const [tab, setTab] = useState<"CHAT" | "FORM">("CHAT");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [activeChromeTab, setActiveChromeTab] = useState<AgentActiveTabInfo>({
    ok: false,
    tabId: null,
    url: "",
    title: "",
  });
  const [lastReceipt, setLastReceipt] = useState<string>("");
  const [persona, setPersona] = useState<AutofillPersona>(() => getAutofillPersona());

  useEffect(() => {
    return subscribeAutofillPersona((next) => setPersona(next));
  }, []);

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: "welcome",
      role: "agent",
      text: "Hi! I'm the ArizVed Agent. Ask me to autofill the open website, match saved logins, open any hub or link, answer application questions, or switch to the Manual Form tab to type details right here and inject them into the website.",
      timestamp: Date.now(),
      metaBadge: "Ready",
    },
  ]);

  // Manual Form state (initialized from saved profile)
  const [formFullName, setFormFullName] = useState(profile.fullName || "");
  const [formMiddleName, setFormMiddleName] = useState("");
  const [formFatherName, setFormFatherName] = useState("");
  const [formMotherName, setFormMotherName] = useState("");
  const [formEmail, setFormEmail] = useState(profile.email || "");
  const [formPhone, setFormPhone] = useState(profile.phone || "");
  const [formLocation, setFormLocation] = useState(profile.location || "");
  const [formHeadline, setFormHeadline] = useState(profile.headline || "");
  const [formLinkedin, setFormLinkedin] = useState(profile.linkedinUrl || "");
  const [formGithub, setFormGithub] = useState(() =>
    formatGithubUrl(profile.githubHandle)
  );
  const [formPortfolio, setFormPortfolio] = useState(profile.portfolioUrl || "");
  const [formSkills, setFormSkills] = useState(profile.skillsCsv || "");
  const [formEducation, setFormEducation] = useState(profile.educationSummary || "");
  const [formExperience, setFormExperience] = useState(profile.experienceSummary || "");
  const [formSummary, setFormSummary] = useState(profile.summary || "");

  // Extra custom keyword rows (editable inside chat form)
  const [extraRows, setExtraRows] = useState<ExtraKeywordRow[]>(() =>
    (profile.customColumns || []).map((c) => ({
      id: c.id,
      keyword: c.columnTitle,
      value: c.value,
    }))
  );

  // Explicit login override section (password stays session-only, never persisted)
  const [loginDomain, setLoginDomain] = useState("");
  const [loginUser, setLoginUser] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [submitAfterFill, setSubmitAfterFill] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);

  const activeEmbeddedTab = useMemo(
    () => browserTabs.find((t) => t.id === activeTabId) || browserTabs[0] || null,
    [browserTabs, activeTabId]
  );

  const isExt = isChromeExtensionRuntime();

  const refreshTargetTab = useCallback(async () => {
    if (!isExt) return;
    const info = await getActiveRealChromeTab();
    setActiveChromeTab(info);
  }, [isExt]);

  useEffect(() => {
    if (!open) return;
    void refreshTargetTab();
    // Keep manual form synced with latest saved profile when opened
    setFormFullName(profile.fullName || "");
    const findSavedCol = (rx: RegExp) =>
      (profile.customColumns || []).find((c) => rx.test(c.columnTitle.toLowerCase()))?.value || "";
    const parts = (profile.fullName || "").trim().split(/\s+/).filter(Boolean);
    setFormMiddleName(findSavedCol(/\bmiddle\s*name\b/) || (parts.length >= 3 ? parts.slice(1, -1).join(" ") : ""));
    setFormFatherName(findSavedCol(/\bfather/));
    setFormMotherName(findSavedCol(/\bmother/));
    setFormEmail(profile.email || "");
    setFormPhone(profile.phone || "");
    setFormLocation(profile.location || "");
    setFormHeadline(profile.headline || "");
    setFormLinkedin(profile.linkedinUrl || "");
    setFormGithub(formatGithubUrl(profile.githubHandle));
    setFormPortfolio(profile.portfolioUrl || "");
    setFormSkills(profile.skillsCsv || "");
    setFormEducation(profile.educationSummary || "");
    setFormExperience(profile.experienceSummary || "");
    setFormSummary(profile.summary || "");
    if ((profile.customColumns || []).length > 0) {
      setExtraRows(
        (profile.customColumns || []).map((c) => ({
          id: c.id,
          keyword: c.columnTitle,
          value: c.value,
        }))
      );
    }
  }, [open, profile, refreshTargetTab]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open]);

  // Listen for iframe autofill result receipts
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.data && e.data.type === "NEXUS_AUTOFILL_RESULT") {
        const count = Number(e.data.filledCount || 0);
        const fields = Array.isArray(e.data.filledFields) ? e.data.filledFields : [];
        if (count > 0) {
          const summary = `Filled ${count} field${count === 1 ? "" : "s"} in embedded frame${
            fields.length ? `: ${fields.slice(0, 6).join(", ")}` : ""
          }`;
          setLastReceipt(summary);
        }
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  const appendMsg = useCallback((role: "user" | "agent", text: string, metaBadge?: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `${role}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role,
        text,
        timestamp: Date.now(),
        metaBadge,
      },
    ]);
  }, []);

  const savedLoginsList = useMemo(() => {
    return platforms.flatMap((p) =>
      (p.savedSignups || []).map((s) => ({
        platformName: p.name,
        url: s.signupUrl || p.url,
        emailOrGmail: s.emailOrGmail,
        usernameOrHandle: s.usernameOrHandle,
        label: s.accountLabel,
      }))
    );
  }, [platforms]);

  const executeWebsiteFill = useCallback(
    async (options: {
      overrideFields?: Record<string, string>;
      extraColumns?: Array<{ title: string; value: string }>;
      autoLogin?: boolean;
      includePassword?: boolean;
      submitForm?: boolean;
      loginCredentials?: { usernameOrEmail?: string; password?: string };
    }): Promise<string> => {
      const overrideFields = options.overrideFields || {};
      const cols =
        options.extraColumns && options.extraColumns.length > 0
          ? options.extraColumns
          : (profile.customColumns || [])
              .filter((c) => c.selectedForFill !== false && c.columnTitle && c.value)
              .map((c) => ({ title: c.columnTitle, value: c.value }));

      const vaultPayload = answerVault
        .filter((a) => a.questionPattern && a.approvedAnswer)
        .map((a) => ({
          questionPattern: a.questionPattern,
          approvedAnswer: a.approvedAnswer,
        }));

      const fullFields = {
        fullName: overrideFields["full name"] || profile.fullName || "",
        email: overrideFields.email || profile.email || "",
        phone: overrideFields.phone || profile.phone || "",
        location: overrideFields.location || profile.location || "",
        headline: overrideFields.headline || profile.headline || "",
        linkedinUrl: overrideFields.linkedin || profile.linkedinUrl || "",
        githubUrl: overrideFields.github
          ? formatGithubUrl(overrideFields.github)
          : formatGithubUrl(profile.githubHandle),
        portfolioUrl: overrideFields.portfolio || profile.portfolioUrl || "",
        skillsCsv: overrideFields.skills || profile.skillsCsv || "",
        educationSummary: overrideFields.education || profile.educationSummary || "",
        experienceSummary: overrideFields.experience || profile.experienceSummary || "",
        summary: overrideFields.summary || profile.summary || "",
        autofillPersona: persona,
      };
      const mergedOverrides = {
        ...buildPersonaOverrides(persona, profile),
        ...overrideFields,
      };

      const iframeResult = await broadcastAutofillAndCollectReceipts({
        type: "MECOTAB_AGENT_AUTOFILL",
        fields: fullFields,
        columns: cols,
        answerVault: vaultPayload,
        savedSignups: savedLoginsList,
        overrideFields: mergedOverrides,
        loginCredentials: options.loginCredentials,
        includePassword: Boolean(options.includePassword),
        submitForm: Boolean(options.submitForm),
      });

      let chromeRes: AgentFillResult | null = null;
      if (isExt) {
        const mergedCols = [
          ...(profile.customColumns || []),
          ...cols
            .filter(
              (c) =>
                !(profile.customColumns || []).some(
                  (pc) => pc.columnTitle.toLowerCase() === c.title.toLowerCase()
                )
            )
            .map((c, idx) => ({
              id: `extra_${idx}`,
              columnTitle: c.title,
              value: c.value,
              category: "Manual",
              selectedForFill: true,
              createdAt: Date.now(),
            })),
        ];
        chromeRes = await smartAutofillActiveWebsite({
          profile: { ...profile, customColumns: mergedCols },
          answerVault,
          platforms,
          persona,
          overrideFields: mergedOverrides,
          aiSettings: {
            engine: settings.aiEngine,
            model: settings.aiModel,
            baseUrl: settings.aiCustomBaseUrl,
          },
          allowAiFallback: !options.autoLogin,
          autoLogin: Boolean(options.autoLogin),
          includePassword: Boolean(options.includePassword),
          submitForm: Boolean(options.submitForm),
          loginCredentials: options.loginCredentials,
        });
        await refreshTargetTab();
      }

      if (chromeRes && chromeRes.ok && chromeRes.filledCount > 0) {
        const host = cleanHostname(chromeRes.tabUrl || "") || "active tab";
        const previewFields = chromeRes.filledFields.slice(0, 8).join(", ");
        const aiNote =
          chromeRes.aiFilledCount && chromeRes.aiFilledCount > 0
            ? ` (+${chromeRes.aiFilledCount} AI-mapped${
                chromeRes.aiProvider ? ` via ${chromeRes.aiProvider}` : ""
              })`
            : "";
        const msg = `Filled ${chromeRes.filledCount} field${
          chromeRes.filledCount === 1 ? "" : "s"
        } on ${host}${aiNote}${previewFields ? ` (${previewFields})` : ""}${
          chromeRes.matchedLogin ? ` • Matched login: ${chromeRes.matchedLogin}` : ""
        }${chromeRes.submitted ? " • Submit triggered." : "."}`;
        setLastReceipt(msg);
        notifyStatus(msg);
        return msg;
      }

      if (iframeResult.totalFilled > 0) {
        const hostDetails = iframeResult.filledPanes
          .slice(0, 3)
          .map((p) => {
            const h = cleanHostname(p.url || "") || "pane";
            const f = p.filledFields.slice(0, 4).join(", ");
            return f ? `${h} (${f})` : `${h} (${p.filledCount})`;
          })
          .join(" • ");
        const msg = `Filled ${iframeResult.totalFilled} field${
          iframeResult.totalFilled === 1 ? "" : "s"
        } across ${iframeResult.filledPanes.length} embedded website pane${
          iframeResult.filledPanes.length === 1 ? "" : "s"
        }${hostDetails ? `: ${hostDetails}` : "."}`;
        setLastReceipt(msg);
        notifyStatus(msg);
        return msg;
      }

      if (iframeResult.receipts.length > 0) {
        const msg = `Checked ${iframeResult.receipts.length} embedded website pane${
          iframeResult.receipts.length === 1 ? "" : "s"
        } — no matching editable form inputs found on the open pages.${
          chromeRes?.error ? ` (Chrome tab note: ${chromeRes.error})` : ""
        }`;
        setLastReceipt(msg);
        notifyStatus("No matching form inputs found on open panes.");
        return msg;
      }

      if (iframeResult.sentCount > 0) {
        const msg = `No embedded panes responded (${iframeResult.sentCount} checked). External sites may still be loading or block autofill inside frames — use the Chrome extension or open a form page directly.${
          chromeRes?.error ? ` (${chromeRes.error})` : ""
        }`;
        setLastReceipt(msg);
        notifyStatus("No matching embedded panes responded.");
        return msg;
      }

      const fallbackMsg =
        chromeRes?.error ||
        (isExt
          ? "No matching form fields detected on the open Chrome tab. Open a form or use the Manual Form tab with custom field keywords."
          : "Sent autofill signal. To fill external websites live, open MecoTab inside the Chrome extension.");
      setLastReceipt(fallbackMsg);
      return fallbackMsg;
    },
    [answerVault, isExt, notifyStatus, persona, platforms, profile, refreshTargetTab, savedLoginsList, settings.aiCustomBaseUrl, settings.aiEngine, settings.aiModel]
  );

  const handleChatSend = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || busy) return;
    if (!rawText) setInput("");
    appendMsg("user", text);
    setBusy(true);

    try {
      const lower = text.toLowerCase();

      // 1. Show Manual Form
      if (/manual form|open form|fill form manually|type.*form/.test(lower)) {
        setTab("FORM");
        appendMsg("agent", "Opened the Manual Form tab. Edit any field or add custom keyword rows, then click Fill Website Now.", "Form Ready");
        return;
      }

      // 1b. Save / Remember personal or family info straight into Profile Custom Columns
      if (/^(please\s+)?(save|remember|store|update)\b|^my\s+[a-z][a-z\s']+\s+(?:is|=|:)\s+/i.test(text)) {
        const savedPairs = parseSaveFactCommands(text);
        if (savedPairs.length > 0) {
          savedPairs.forEach((p) => {
            addCustomColumn(p.title, p.value, "Agent Saved");
          });
          // Sync updated standard profile fields immediately if saved via chat
          const lowerMap = Object.fromEntries(savedPairs.map((p) => [p.title.toLowerCase(), p.value]));
          if (lowerMap["full name"] || lowerMap.email || lowerMap.phone || lowerMap.city) {
            saveCandidateProfile({
              ...profile,
              fullName: lowerMap["full name"] || profile.fullName,
              email: lowerMap.email || profile.email,
              phone: lowerMap.phone || lowerMap.mobile || profile.phone,
              location: lowerMap.city || profile.location,
            });
          }
          const receipt = savedPairs.map((p) => `• ${p.title}: ${p.value}`).join("\n");
          appendMsg(
            "agent",
            `Saved to your profile & synced to MecoTab autofill:\n${receipt}\n\nSay "fill this page" anytime to use it!`,
            "Saved"
          );
          notifyStatus(`Saved ${savedPairs.length} field${savedPairs.length === 1 ? "" : "s"} to profile.`);
          return;
        }
      }

      // 2. Inline key=value fill command
      const inlineOverrides = parseInlineKeyValues(text);
      if (Object.keys(inlineOverrides).length > 0 && /fill|enter|put|set|inject|type/.test(lower)) {
        const receipt = await executeWebsiteFill({ overrideFields: inlineOverrides });
        appendMsg("agent", receipt, "Injected");
        return;
      }

      // 3. Auto-login command
      if (/auto\s*-?\s*login|log\s*in|sign\s*in/.test(lower)) {
        const matched = savedLoginsList.find((l) => {
          const pName = l.platformName.toLowerCase();
          const host = cleanHostname(l.url);
          return (pName && lower.includes(pName)) || (host && lower.includes(host.split(".")[0]));
        });
        if (matched) {
          const receipt = await executeWebsiteFill({
            autoLogin: true,
            includePassword: false,
            submitForm: false,
            loginCredentials: { usernameOrEmail: matched.emailOrGmail || matched.usernameOrHandle },
          });
          appendMsg(
            "agent",
            `Matched saved login for ${matched.platformName} (${matched.emailOrGmail || matched.usernameOrHandle}). ${receipt} For password entry, switch to Manual Form and enter it securely for this session.`,
            "Auto-Login"
          );
          return;
        }
        const receipt = await executeWebsiteFill({ autoLogin: true, includePassword: false });
        appendMsg(
          "agent",
          `Ran saved-login autofill by domain match. ${receipt}`,
          "Auto-Login"
        );
        return;
      }

      // 4. Generic Fill Page / Autofill
      if (/^(fill|autofill|auto fill|fill this|fill page|fill form|fill website|fill my info)/.test(lower) || /autofill/.test(lower)) {
        const receipt = await executeWebsiteFill({});
        appendMsg("agent", receipt, "Autofill");
        return;
      }

      // 5. Saved info / logins inspection
      if (/saved info|my info|my profile|show profile|list logins|saved logins|my columns|saved keywords/.test(lower)) {
        const cols = (profile.customColumns || [])
          .filter((c) => c.columnTitle && c.value)
          .map((c) => `• ${c.columnTitle}: ${c.value}`)
          .join("\n");
        const logins = savedLoginsList
          .slice(0, 8)
          .map((l) => `• ${l.platformName}: ${l.emailOrGmail || l.usernameOrHandle || "saved"}`)
          .join("\n");
        appendMsg(
          "agent",
          `Profile: ${profile.fullName || "—"} | ${profile.email || "—"} | ${profile.phone || "—"}\nLocation: ${
            profile.location || "—"
          }\n\nCustom Keywords (${(profile.customColumns || []).length}):\n${
            cols || "• None yet — add them in Manual Form or Profile."
          }\n\nSaved Site Logins (${savedLoginsList.length}):\n${
            logins || "• None saved yet."
          }\n\nAnswer Vault Rules: ${answerVault.length}`,
          "Saved Data"
        );
        return;
      }

      // 6. Open hub or website
      if (/^(open|go to|navigate|launch|show)\s+/i.test(lower)) {
        const urlMatch = text.match(/https?:\/\/[^\s]+/i) || text.match(/\b([a-z0-9-]+\.(?:com|io|org|in|dev|net|ai|co)[^\s]*)\b/i);
        if (urlMatch) {
          const targetUrl = /^https?:\/\//i.test(urlMatch[0]) ? urlMatch[0] : `https://${urlMatch[0]}`;
          if (isExt) {
            openInChromeTab(targetUrl);
          } else {
            openInAppTab(targetUrl, targetUrl, "Agent");
          }
          appendMsg("agent", `Opening ${targetUrl}. Once it loads, say "fill this page" or use Manual Form.`, "Opened");
          return;
        }
        if (/job|scout|career/.test(lower)) {
          setCurrentHub(PrimaryHub.JOB_SCOUT);
          appendMsg("agent", "Switched to Job Scout Hub.", "Navigation");
          return;
        }
        if (/dev|codolio|coding|leetcode/.test(lower)) {
          setCurrentHub(PrimaryHub.CODOLIO);
          appendMsg("agent", "Switched to Developer Hub.", "Navigation");
          return;
        }
        if (/social|linkedin|twitter|x\b/.test(lower)) {
          setCurrentHub(PrimaryHub.SOCIAL);
          appendMsg("agent", "Switched to Social Hub.", "Navigation");
          return;
        }
        if (/gmail|mail|inbox|alert/.test(lower)) {
          setCurrentHub(PrimaryHub.GMAIL);
          appendMsg("agent", "Switched to Gmail Alerts Hub.", "Navigation");
          return;
        }
        if (/pdf|study|note/.test(lower)) {
          setCurrentHub(PrimaryHub.STUDY_PDF);
          appendMsg("agent", "Switched to Study PDF Studio.", "Navigation");
          return;
        }
        if (/profile|resume|vault/.test(lower)) {
          setCurrentHub(PrimaryHub.PROFILE);
          appendMsg("agent", "Switched to Candidate Profile & Vault.", "Navigation");
          return;
        }
        if (/setting|setup|security|backup/.test(lower)) {
          setShowSetupScreen(true);
          appendMsg("agent", "Opened Setup & Security settings.", "Navigation");
          return;
        }
        if (/workspace|home|pane/.test(lower)) {
          setCurrentHub(PrimaryHub.WORKSPACE);
          appendMsg("agent", "Switched to Multi-Pane Workspace.", "Navigation");
          return;
        }
      }

      // 7. Job search helper
      const jobSearchMatch = text.match(/search\s+jobs?\s+(?:for\s+)?(.+)/i);
      if (jobSearchMatch && jobSearchMatch[1]) {
        const kw = jobSearchMatch[1].trim();
        setCurrentHub(PrimaryHub.JOB_SCOUT);
        appendMsg(
          "agent",
          `Switched to Job Scout Hub. You can search "${kw}" across live public boards there, or ask me to open a direct LinkedIn/Indeed search tab.`,
          "Jobs"
        );
        return;
      }

      // 8. Grounded Answer Engine (uses live backend AI if configured, otherwise local deterministic)
      const res = await generateAnswerForPrompt(text);
      appendMsg("agent", res.answer, res.providerLabel);
    } catch {
      appendMsg("agent", "I hit an error running that command. Try phrasing it as 'fill this page' or use the Manual Form tab.", "Error");
    } finally {
      setBusy(false);
    }
  };

  const buildOverrideMapFromForm = () => {
    const overrides: Record<string, string> = {};
    if (formFullName.trim()) overrides["full name"] = formFullName.trim();
    if (formMiddleName.trim()) overrides["middle name"] = formMiddleName.trim();
    if (formFatherName.trim()) overrides["father name"] = formFatherName.trim();
    if (formMotherName.trim()) overrides["mother name"] = formMotherName.trim();
    if (formEmail.trim()) overrides.email = formEmail.trim();
    if (formPhone.trim()) overrides.phone = formPhone.trim();
    if (formLocation.trim()) overrides.location = formLocation.trim();
    if (formHeadline.trim()) overrides.headline = formHeadline.trim();
    if (formLinkedin.trim()) overrides.linkedin = formLinkedin.trim();
    if (formGithub.trim()) overrides.github = formGithub.trim();
    if (formPortfolio.trim()) overrides.portfolio = formPortfolio.trim();
    if (formSkills.trim()) overrides.skills = formSkills.trim();
    if (formEducation.trim()) overrides.education = formEducation.trim();
    if (formExperience.trim()) overrides.experience = formExperience.trim();
    if (formSummary.trim()) overrides.summary = formSummary.trim();

    const extraCols: Array<{ title: string; value: string }> = [];
    extraRows.forEach((row) => {
      const k = row.keyword.trim();
      const v = row.value.trim();
      if (k && v) {
        overrides[k] = v;
        extraCols.push({ title: k, value: v });
      }
    });

    if (loginDomain.trim() && loginUser.trim()) {
      overrides.username = loginUser.trim();
      if (!overrides.email && loginUser.includes("@")) overrides.email = loginUser.trim();
    }

    return { overrides, extraCols };
  };

  const handleManualFillNow = async (saveFirst: boolean) => {
    setBusy(true);
    try {
      const { overrides, extraCols } = buildOverrideMapFromForm();

      if (saveFirst) {
        const ghHandle = formGithub
          .trim()
          .replace(/^https?:\/\/(www\.)?github\.com\//i, "")
          .replace(/\/.*$/, "");

        const upsertRow = (list: typeof extraRows, title: string, value: string) => {
          const cleanVal = value.trim();
          if (!cleanVal) return list;
          const idx = list.findIndex((r) => r.keyword.trim().toLowerCase() === title.toLowerCase());
          if (idx >= 0) {
            return list.map((r, i) => (i === idx ? { ...r, value: cleanVal } : r));
          }
          return [...list, { id: `col_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, keyword: title, value: cleanVal }];
        };

        let mergedRows = extraRows.filter((r) => r.keyword.trim() && r.value.trim());
        mergedRows = upsertRow(mergedRows, "Middle Name", formMiddleName);
        mergedRows = upsertRow(mergedRows, "Father Name", formFatherName);
        mergedRows = upsertRow(mergedRows, "Mother Name", formMotherName);

        const mergedCustomColumns = mergedRows.map((r) => ({
          id: r.id || `col_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          columnTitle: r.keyword.trim(),
          value: r.value.trim(),
          category: "Agent Form",
          selectedForFill: true,
        }));

        saveCandidateProfile({
          ...profile,
          fullName: formFullName.trim(),
          email: formEmail.trim(),
          phone: formPhone.trim(),
          location: formLocation.trim(),
          headline: formHeadline.trim(),
          linkedinUrl: formLinkedin.trim(),
          githubHandle: ghHandle || profile.githubHandle,
          portfolioUrl: formPortfolio.trim(),
          skillsCsv: formSkills.trim(),
          educationSummary: formEducation.trim(),
          experienceSummary: formExperience.trim(),
          summary: formSummary.trim(),
          customColumns: mergedCustomColumns.length > 0 ? mergedCustomColumns : profile.customColumns,
        });

        // Also ensure brand-new rows are tracked cleanly
        const existingTitles = new Set((profile.customColumns || []).map((c) => c.columnTitle.toLowerCase()));
        extraCols.forEach((c) => {
          if (!existingTitles.has(c.title.toLowerCase())) {
            addCustomColumn(c.title, c.value, "Agent Form");
          }
        });
      }

      const receipt = await executeWebsiteFill({
        overrideFields: overrides,
        extraColumns: extraCols,
        autoLogin: Boolean(loginUser.trim() || loginPassword),
        includePassword: Boolean(loginPassword),
        submitForm: submitAfterFill,
        loginCredentials:
          loginUser.trim() || loginPassword
            ? { usernameOrEmail: loginUser.trim(), password: loginPassword }
            : undefined,
      });

      // Clear session password after injection for safety
      if (loginPassword) setLoginPassword("");

      appendMsg(
        "agent",
        `${saveFirst ? "Saved to Profile & synced to extension. " : ""}${receipt}`,
        saveFirst ? "Saved + Filled" : "Manual Fill"
      );
      setTab("CHAT");
    } finally {
      setBusy(false);
    }
  };

  const targetSummary = activeChromeTab.ok
    ? cleanHostname(activeChromeTab.url) || activeChromeTab.title || "Active Chrome Tab"
    : activeEmbeddedTab
    ? cleanHostname(activeEmbeddedTab.url) || activeEmbeddedTab.title
    : isExt
    ? "No web tab detected yet"
    : "Embedded Panes";

  return (
    <>
      {/* Floating Bottom-Right AI Agent Icon Button */}
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        title="Open ArizVed AI Agent (Chat & Manual Autofill Form)"
        aria-label="Open ArizVed AI Agent"
        className={`fixed bottom-20 md:bottom-5 right-4 z-40 w-12 h-12 rounded-full flex items-center justify-center shadow-2xl transition-transform hover:scale-105 active:scale-95 cursor-pointer no-print ${
          open
            ? "bg-[#C6F432] text-[#111315] border-2 border-[#111315]"
            : "bg-[#111315] dark:bg-[#C6F432] text-[#C6F432] dark:text-[#111315] border border-[#C6F432]/50"
        }`}
      >
        {open ? <X className="w-5 h-5" /> : <Bot className="w-5 h-5" />}
        {!open && (
          <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#C6F432] dark:bg-[#111315] border-2 border-[#111315] dark:border-[#C6F432]" />
        )}
      </button>

      {/* Expandable Agent Drawer */}
      {open && (
        <aside
          aria-label="ArizVed AI Agent"
          className="fixed bottom-36 md:bottom-20 right-3 sm:right-4 z-40 w-[calc(100vw-24px)] sm:w-[400px] h-[min(580px,calc(100vh-140px))] rounded-3xl bg-white dark:bg-[#111315] border border-[#E0E3E6] dark:border-[#2B313A] shadow-2xl flex flex-col overflow-hidden no-print"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-[#111315] text-white border-b border-[#2B313A] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-full bg-[#C6F432] text-[#111315] flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-bold leading-tight truncate">
                  ArizVed Agent
                </div>
                <div className="text-[10px] text-[#98A0AA] flex items-center gap-1 truncate">
                  <Globe className="w-2.5 h-2.5 shrink-0 text-[#C6F432]" />
                  <span className="truncate">Target: {targetSummary}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowSetupScreen(true)}
                title="AI Provider Settings & Test Connection"
                className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-[#98A0AA] hover:text-[#C6F432] cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5" />
              </button>
              {isExt && (
                <button
                  type="button"
                  onClick={() => void refreshTargetTab()}
                  title="Refresh detected active Chrome tab"
                  className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-[#98A0AA] hover:text-white cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label="Close Agent"
                className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-[#98A0AA] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Mode Tabs: Chat | Manual Form */}
          <div className="grid grid-cols-2 p-1.5 bg-[#F6F7F7] dark:bg-[#16191D] border-b border-[#E0E3E6] dark:border-[#2B313A] gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setTab("CHAT")}
              className={`h-8 rounded-xl text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                tab === "CHAT"
                  ? "bg-[#111315] text-white dark:bg-[#C6F432] dark:text-[#111315]"
                  : "text-[#757B82] dark:text-[#98A0AA] hover:text-[#111315] dark:hover:text-white"
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Agent Chat
            </button>
            <button
              type="button"
              onClick={() => setTab("FORM")}
              className={`h-8 rounded-xl text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                tab === "FORM"
                  ? "bg-[#111315] text-white dark:bg-[#C6F432] dark:text-[#111315]"
                  : "text-[#757B82] dark:text-[#98A0AA] hover:text-[#111315] dark:hover:text-white"
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              Manual Form
            </button>
          </div>

          {/* Compact Form Mode Toggle (Dev / Student / Job / All) */}
          <div className="px-2.5 py-1.5 bg-[#FAFBFD] dark:bg-[#111419] border-b border-[#E0E3E6] dark:border-[#242A32] shrink-0">
            <AutofillPersonaToggle
              compact
              value={persona}
              onChange={(next) => {
                setPersona(next);
                setAutofillPersona(next);
                notifyStatus(`Autofill mode: ${getPersonaMeta(next).label}`);
              }}
            />
          </div>

          {/* Last Receipt Banner */}
          {lastReceipt && (
            <div className="px-3 py-1.5 bg-[#C6F432]/15 border-b border-[#C6F432]/30 text-[10.5px] font-medium text-[#111315] dark:text-[#E7FBB0] flex items-start gap-1.5 shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#5A7500] dark:text-[#C6F432] shrink-0 mt-0.5" />
              <span className="leading-snug flex-1">{lastReceipt}</span>
              <button
                type="button"
                aria-label="Dismiss autofill status"
                onClick={() => setLastReceipt("")}
                className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* CHAT TAB */}
          {tab === "CHAT" ? (
            <>
              <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-3 py-2 text-[12px] leading-relaxed whitespace-pre-wrap ${
                        m.role === "user"
                          ? "bg-[#111315] text-white dark:bg-[#C6F432] dark:text-[#111315] font-medium"
                          : "bg-[#F4F6F7] dark:bg-[#1A1E24] text-[#111315] dark:text-[#E5E9EF] border border-[#E0E3E6] dark:border-[#2B313A]"
                      }`}
                    >
                      {m.text}
                    </div>
                    {m.metaBadge && m.role === "agent" && (
                      <span className="mt-1 px-1.5 text-[9.5px] text-[#757B82] dark:text-[#8E96A0]">
                        {m.metaBadge}
                      </span>
                    )}
                  </div>
                ))}
                {busy && (
                  <div className="text-[11px] text-[#757B82] dark:text-[#98A0AA] px-2">
                    Working on it…
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Quick Command Chips */}
              <div className="px-3 py-1.5 border-t border-[#E0E3E6] dark:border-[#2B313A] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
                {QUICK_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => void handleChatSend(chip)}
                    className="shrink-0 px-2.5 py-1 rounded-full bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] text-[10.5px] font-medium text-[#111315] dark:text-[#D5DBE3] hover:border-[#C6F432] cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              {/* Input Row */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleChatSend();
                }}
                className="p-2.5 border-t border-[#E0E3E6] dark:border-[#2B313A] flex items-center gap-1.5 bg-white dark:bg-[#111315] shrink-0"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder='Ask or command: "fill this page" or "open github.com"'
                  className="flex-1 h-9 px-3 rounded-xl bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] text-[12px] text-[#111315] dark:text-white placeholder:text-[#8E96A0] focus:outline-none focus:border-[#C6F432]"
                />
                <button
                  type="submit"
                  disabled={busy || !input.trim()}
                  aria-label="Send command"
                  className="w-9 h-9 rounded-xl bg-[#C6F432] text-[#111315] flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0 hover:bg-[#D7FA66]"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          ) : (
            /* MANUAL FORM TAB (inside chat) */
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3 text-[11.5px]">
                <p className="text-[11px] text-[#757B82] dark:text-[#98A0AA] leading-snug">
                  Enter or edit details below and inject them directly into the open website&apos;s matching keyword fields.
                </p>

                <div className="grid grid-cols-2 gap-2">
                  <label className="col-span-2 space-y-1">
                    <span className="font-semibold text-[#4B525A] dark:text-[#C5CCD6]">Full Name</span>
                    <input
                      value={formFullName}
                      onChange={(e) => setFormFullName(e.target.value)}
                      placeholder="Your full name (e.g. Durgesh Kumar Verma)"
                      className="w-full h-8 px-2.5 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] focus:outline-none focus:border-[#C6F432]"
                    />
                  </label>
                  <label className="col-span-2 space-y-1">
                    <span className="font-semibold text-[#4B525A] dark:text-[#C5CCD6]">Middle Name</span>
                    <input
                      value={formMiddleName}
                      onChange={(e) => setFormMiddleName(e.target.value)}
                      placeholder="Optional (auto-detected from Full Name)"
                      className="w-full h-8 px-2.5 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] focus:outline-none focus:border-[#C6F432]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#4B525A] dark:text-[#C5CCD6]">Father&apos;s Name</span>
                    <input
                      value={formFatherName}
                      onChange={(e) => setFormFatherName(e.target.value)}
                      placeholder="Father's full name"
                      className="w-full h-8 px-2.5 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] focus:outline-none focus:border-[#C6F432]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#4B525A] dark:text-[#C5CCD6]">Mother&apos;s Name</span>
                    <input
                      value={formMotherName}
                      onChange={(e) => setFormMotherName(e.target.value)}
                      placeholder="Mother's full name"
                      className="w-full h-8 px-2.5 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] focus:outline-none focus:border-[#C6F432]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#4B525A] dark:text-[#C5CCD6]">Email / Gmail</span>
                    <input
                      type="email"
                      value={formEmail}
                      onChange={(e) => setFormEmail(e.target.value)}
                      placeholder="you@gmail.com"
                      className="w-full h-8 px-2.5 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] focus:outline-none focus:border-[#C6F432]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#4B525A] dark:text-[#C5CCD6]">Phone</span>
                    <input
                      value={formPhone}
                      onChange={(e) => setFormPhone(e.target.value)}
                      placeholder="+91 ..."
                      className="w-full h-8 px-2.5 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] focus:outline-none focus:border-[#C6F432]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#4B525A] dark:text-[#C5CCD6]">Location / City</span>
                    <input
                      value={formLocation}
                      onChange={(e) => setFormLocation(e.target.value)}
                      placeholder="City, Country"
                      className="w-full h-8 px-2.5 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] focus:outline-none focus:border-[#C6F432]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#4B525A] dark:text-[#C5CCD6]">Headline / Role</span>
                    <input
                      value={formHeadline}
                      onChange={(e) => setFormHeadline(e.target.value)}
                      placeholder="Software Engineer"
                      className="w-full h-8 px-2.5 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] focus:outline-none focus:border-[#C6F432]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#4B525A] dark:text-[#C5CCD6]">LinkedIn URL</span>
                    <input
                      value={formLinkedin}
                      onChange={(e) => setFormLinkedin(e.target.value)}
                      placeholder="https://linkedin.com/in/..."
                      className="w-full h-8 px-2.5 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] focus:outline-none focus:border-[#C6F432]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#4B525A] dark:text-[#C5CCD6]">GitHub URL</span>
                    <input
                      value={formGithub}
                      onChange={(e) => setFormGithub(e.target.value)}
                      placeholder="https://github.com/..."
                      className="w-full h-8 px-2.5 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] focus:outline-none focus:border-[#C6F432]"
                    />
                  </label>
                  <label className="col-span-2 space-y-1">
                    <span className="font-semibold text-[#4B525A] dark:text-[#C5CCD6]">Portfolio / Website</span>
                    <input
                      value={formPortfolio}
                      onChange={(e) => setFormPortfolio(e.target.value)}
                      placeholder="https://..."
                      className="w-full h-8 px-2.5 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] focus:outline-none focus:border-[#C6F432]"
                    />
                  </label>
                  <label className="col-span-2 space-y-1">
                    <span className="font-semibold text-[#4B525A] dark:text-[#C5CCD6]">Skills</span>
                    <input
                      value={formSkills}
                      onChange={(e) => setFormSkills(e.target.value)}
                      placeholder="React, TypeScript, Python..."
                      className="w-full h-8 px-2.5 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] focus:outline-none focus:border-[#C6F432]"
                    />
                  </label>
                  <label className="col-span-2 space-y-1">
                    <span className="font-semibold text-[#4B525A] dark:text-[#C5CCD6]">Education / College</span>
                    <input
                      value={formEducation}
                      onChange={(e) => setFormEducation(e.target.value)}
                      placeholder="B.Tech CSE, University Name"
                      className="w-full h-8 px-2.5 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] focus:outline-none focus:border-[#C6F432]"
                    />
                  </label>
                  <label className="col-span-2 space-y-1">
                    <span className="font-semibold text-[#4B525A] dark:text-[#C5CCD6]">Experience</span>
                    <input
                      value={formExperience}
                      onChange={(e) => setFormExperience(e.target.value)}
                      placeholder="2 years Full-Stack / Internships"
                      className="w-full h-8 px-2.5 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] focus:outline-none focus:border-[#C6F432]"
                    />
                  </label>
                  <label className="col-span-2 space-y-1">
                    <span className="font-semibold text-[#4B525A] dark:text-[#C5CCD6]">Summary / Cover Note</span>
                    <textarea
                      rows={2}
                      value={formSummary}
                      onChange={(e) => setFormSummary(e.target.value)}
                      placeholder="Short bio or cover note for textareas..."
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] focus:outline-none focus:border-[#C6F432] resize-none"
                    />
                  </label>
                </div>

                {/* Custom Keyword Fields */}
                <div className="pt-2 border-t border-[#E0E3E6] dark:border-[#2B313A] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#111315] dark:text-white">
                      Custom Keyword Fields
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setExtraRows((prev) => [
                          ...prev,
                          { id: `extra_${Date.now()}`, keyword: "", value: "" },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#C6F432]/20 text-[#111315] dark:text-[#C6F432] text-[10.5px] font-semibold cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      Add Field
                    </button>
                  </div>

                  {extraRows.length === 0 ? (
                    <p className="text-[10.5px] text-[#8E96A0]">
                      Add exact labels like &quot;CGPA&quot;, &quot;Expected CTC&quot;, &quot;Notice Period&quot;, or &quot;Roll No&quot;.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {extraRows.map((row) => (
                        <div key={row.id} className="flex items-center gap-1.5">
                          <input
                            value={row.keyword}
                            onChange={(e) =>
                              setExtraRows((prev) =>
                                prev.map((r) => (r.id === row.id ? { ...r, keyword: e.target.value } : r))
                              )
                            }
                            placeholder="Keyword (e.g. CGPA)"
                            className="w-[42%] h-7 px-2 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] text-[11px] focus:outline-none focus:border-[#C6F432]"
                          />
                          <input
                            value={row.value}
                            onChange={(e) =>
                              setExtraRows((prev) =>
                                prev.map((r) => (r.id === row.id ? { ...r, value: e.target.value } : r))
                              )
                            }
                            placeholder="Value"
                            className="flex-1 h-7 px-2 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] text-[11px] focus:outline-none focus:border-[#C6F432]"
                          />
                          <button
                            type="button"
                            aria-label="Remove row"
                            onClick={() => setExtraRows((prev) => prev.filter((r) => r.id !== row.id))}
                            className="w-7 h-7 rounded-lg hover:bg-red-500/15 text-[#8E96A0] hover:text-red-500 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Optional Session-Only Login Helper */}
                <div className="pt-2 border-t border-[#E0E3E6] dark:border-[#2B313A] space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-[#111315] dark:text-white">
                    <KeyRound className="w-3.5 h-3.5 text-[#5A7500] dark:text-[#C6F432]" />
                    <span>One-Time Login Helper</span>
                    <span className="text-[9.5px] font-normal text-[#8E96A0] ml-auto">
                      Password never saved
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      value={loginDomain}
                      onChange={(e) => setLoginDomain(e.target.value)}
                      placeholder="Site (optional)"
                      className="h-7 px-2 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] text-[11px] focus:outline-none focus:border-[#C6F432]"
                    />
                    <input
                      value={loginUser}
                      onChange={(e) => setLoginUser(e.target.value)}
                      placeholder="Email / Username"
                      className="h-7 px-2 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] text-[11px] focus:outline-none focus:border-[#C6F432]"
                    />
                    <input
                      type="password"
                      autoComplete="off"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Password (session-only, cleared after fill)"
                      className="col-span-2 h-7 px-2 rounded-lg bg-[#F4F6F7] dark:bg-[#1A1E24] border border-[#E0E3E6] dark:border-[#2B313A] text-[11px] focus:outline-none focus:border-[#C6F432]"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-[10.5px] text-[#757B82] dark:text-[#98A0AA] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={submitAfterFill}
                      onChange={(e) => setSubmitAfterFill(e.target.checked)}
                      className="accent-[#C6F432]"
                    />
                    Click the website&apos;s Submit / Login button after filling
                  </label>
                </div>
              </div>

              {/* Sticky Form Footer Buttons */}
              <div className="p-2.5 border-t border-[#E0E3E6] dark:border-[#2B313A] bg-[#F6F7F7] dark:bg-[#16191D] grid grid-cols-2 gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleManualFillNow(false)}
                  className="h-9 rounded-xl bg-[#C6F432] text-[#111315] text-[11.5px] font-bold flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#D7FA66] disabled:opacity-50"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Fill Website Now
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleManualFillNow(true)}
                  className="h-9 rounded-xl bg-[#111315] text-white dark:bg-white dark:text-[#111315] text-[11.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-50"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Save &amp; Fill
                </button>
              </div>
            </div>
          )}
        </aside>
      )}
    </>
  );
};
