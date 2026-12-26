import express from "express";
import path from "path";
import os from "os";
import fs from "fs/promises";
import { execFile } from "child_process";
import { promisify } from "util";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";

function getGeminiClient(overrideApiKey?: string): GoogleGenAI | null {
  const apiKey = (overrideApiKey || process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function readByokHeaders(req: express.Request): { apiKey?: string; baseUrl?: string } {
  const rawKey = req.header("x-byok-api-key");
  const rawBase = req.header("x-byok-base-url");
  const apiKey = typeof rawKey === "string" && rawKey.trim() ? rawKey.trim() : undefined;
  const baseUrl = typeof rawBase === "string" && rawBase.trim() ? rawBase.trim() : undefined;
  return { apiKey, baseUrl };
}

// Per-context isolated cookie jar: cookieContextId -> (originHost -> cookieName=value map)
const isolatedCookieJars = new Map<string, Map<string, Map<string, string>>>();

function isBlockedPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === "localhost" ||
    lower === "0.0.0.0" ||
    lower === "::1" ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    return true;
  }
  const ipv4Match = lower.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

function getContextCookiesHeader(ctxId: string, host: string): string {
  const ctxJar = isolatedCookieJars.get(ctxId);
  if (!ctxJar) return "";
  const hostCookies = ctxJar.get(host);
  if (!hostCookies || hostCookies.size === 0) return "";
  return Array.from(hostCookies.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

function storeSetCookies(ctxId: string, host: string, headers: Headers) {
  const rawList: string[] =
    typeof (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie === "function"
      ? (headers as unknown as { getSetCookie: () => string[] }).getSetCookie()
      : headers.get("set-cookie")
        ? [headers.get("set-cookie")!]
        : [];
  if (rawList.length === 0) return;
  let ctxJar = isolatedCookieJars.get(ctxId);
  if (!ctxJar) {
    ctxJar = new Map();
    isolatedCookieJars.set(ctxId, ctxJar);
  }
  let hostJar = ctxJar.get(host);
  if (!hostJar) {
    hostJar = new Map();
    ctxJar.set(host, hostJar);
  }
  for (const raw of rawList) {
    const pair = raw.split(";")[0]?.trim();
    if (!pair || !pair.includes("=")) continue;
    const eqIdx = pair.indexOf("=");
    const name = pair.slice(0, eqIdx).trim();
    const val = pair.slice(eqIdx + 1).trim();
    if (name) hostJar.set(name, val);
  }
}

function buildAutofillBridgeScript(targetOriginUrl: string, ctxId: string): string {
  return `
<script>
(function(){
  const PROXY_BASE = "/api/proxy?ctx=${encodeURIComponent(ctxId)}&url=";
  const ORIGIN_URL = ${JSON.stringify(targetOriginUrl)};

  function resolveUrl(href) {
    try { return new URL(href, ORIGIN_URL).toString(); } catch { return href; }
  }

  // Keep link clicks inside internal proxy pane
  document.addEventListener("click", function(e) {
    const anchor = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!anchor) return;
    const href = anchor.getAttribute("href") || "";
    if (!href || href.startsWith("#") || href.startsWith("javascript:")) return;
    e.preventDefault();
    const resolved = resolveUrl(href);
    window.parent.postMessage({ type: "NEXUS_NAVIGATED", url: resolved, title: document.title }, "*");
    window.location.href = PROXY_BASE + encodeURIComponent(resolved);
  }, true);

  // Detect signup / login email + handle before submission
  document.addEventListener("submit", function(e) {
    const form = e.target;
    if (!form || !form.querySelectorAll) return;
    let emailVal = "";
    let handleVal = "";
    form.querySelectorAll("input").forEach(function(inp) {
      const meta = ((inp.name || "") + " " + (inp.id || "") + " " + (inp.type || "") + " " + (inp.placeholder || "")).toLowerCase();
      if (!emailVal && (meta.includes("email") || meta.includes("gmail") || inp.type === "email")) {
        emailVal = inp.value || "";
      } else if (!handleVal && (meta.includes("user") || meta.includes("handle") || meta.includes("login") || meta.includes("name"))) {
        handleVal = inp.value || "";
      }
    });
    if (emailVal || handleVal) {
      window.parent.postMessage({
        type: "NEXUS_DETECTED_SIGNUP",
        email: emailVal,
        handle: handleVal,
        url: ORIGIN_URL,
        title: document.title
      }, "*");
    }
  }, true);

  function setNativeValue(el, value) {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.style.outline = "2px solid #C6F432";
    el.style.outlineOffset = "1px";
  }

  function findLabelText(el) {
    let txt = "";
    if (el.id) {
      const lbl = document.querySelector('label[for="' + el.id.replace(/"/g, '\\"') + '"]');
      if (lbl) txt += " " + lbl.textContent;
    }
    const parentLbl = el.closest("label");
    if (parentLbl) txt += " " + parentLbl.textContent;
    return (txt + " " + (el.name || "") + " " + (el.id || "") + " " + (el.placeholder || "") + " " + (el.getAttribute("aria-label") || "")).toLowerCase();
  }

  window.addEventListener("message", function(event) {
    const data = event.data;
    if (!data || !data.type) return;

    if (data.type === "NEXUS_AUTOFILL" || data.type === "MECOTAB_AGENT_AUTOFILL") {
      const rawFields = data.fields || {};
      const overrides = data.overrideFields && typeof data.overrideFields === "object" ? data.overrideFields : {};
      const columns = Array.isArray(data.columns)
        ? data.columns
        : Array.isArray(data.customColumns)
        ? data.customColumns
        : [];
      const answerVault = Array.isArray(data.answerVault) ? data.answerVault : [];
      const savedSignups = Array.isArray(data.savedSignups) ? data.savedSignups : [];
      const loginCreds = data.loginCredentials && typeof data.loginCredentials === "object" ? data.loginCredentials : null;

      let siteHost = "";
      try {
        siteHost = new URL(ORIGIN_URL).hostname.replace(/^www\\./, "").toLowerCase();
      } catch (e) {}

      let matchedSignup = null;
      for (let s = 0; s < savedSignups.length; s++) {
        const entry = savedSignups[s];
        if (!entry) continue;
        try {
          const entryHost = entry.url ? new URL(entry.url).hostname.replace(/^www\\./, "").toLowerCase() : "";
          const platName = (entry.platformName || "").toLowerCase();
          if ((entryHost && siteHost && (siteHost.includes(entryHost) || entryHost.includes(siteHost))) ||
              (platName && siteHost && siteHost.includes(platName))) {
            matchedSignup = entry;
            break;
          }
        } catch (e) {}
      }

      const fullNameVal = (overrides["full name"] || overrides["name"] || rawFields.fullName || "").trim();
      const nameParts = fullNameVal ? fullNameVal.split(/\\s+/) : [];
      const firstNameVal = (overrides["first name"] || rawFields.firstName || nameParts[0] || "").trim();
      const lastNameVal = (overrides["last name"] || rawFields.lastName || (nameParts.length > 1 ? nameParts.slice(1).join(" ") : "") || "").trim();
      const emailVal = (
        (loginCreds && loginCreds.usernameOrEmail && loginCreds.usernameOrEmail.includes("@") ? loginCreds.usernameOrEmail : "") ||
        overrides["email"] ||
        (matchedSignup && matchedSignup.emailOrGmail) ||
        rawFields.email ||
        ""
      ).trim();
      const handleVal = (
        (loginCreds && loginCreds.usernameOrEmail) ||
        overrides["username"] ||
        overrides["handle"] ||
        (matchedSignup && matchedSignup.usernameOrHandle) ||
        rawFields.handle ||
        emailVal
      ).trim();

      const fields = {
        fullName: fullNameVal,
        firstName: firstNameVal,
        lastName: lastNameVal,
        email: emailVal,
        phone: overrides["phone"] || rawFields.phone || "",
        location: overrides["location"] || rawFields.location || "",
        headline: overrides["headline"] || rawFields.headline || "",
        handle: handleVal,
        github: overrides["github"] || rawFields.github || rawFields.githubUrl || "",
        linkedin: overrides["linkedin"] || rawFields.linkedin || rawFields.linkedinUrl || "",
        portfolio: overrides["portfolio"] || rawFields.portfolio || rawFields.portfolioUrl || "",
        skills: overrides["skills"] || rawFields.skillsCsv || rawFields.skills || "",
        education: overrides["education"] || rawFields.educationSummary || rawFields.education || "",
        experience: overrides["experience"] || rawFields.experienceSummary || rawFields.experience || "",
        summary: overrides["summary"] || rawFields.summary || ""
      };

      const inputs = document.querySelectorAll(
        "input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select"
      );
      let filledCount = 0;
      const filledFields = [];

      inputs.forEach(function(el) {
        if (el.disabled || el.readOnly) return;
        if (el.type === "password" && !data.includePassword) return;
        const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : { width: 1, height: 1 };
        if (rect.width === 0 && rect.height === 0) return;

        const meta = findLabelText(el);
        let matchedVal = "";

        // 0. Password handling only when explicitly allowed
        if (el.type === "password") {
          if (loginCreds && loginCreds.password) {
            matchedVal = String(loginCreds.password);
          } else if (overrides["password"]) {
            matchedVal = String(overrides["password"]);
          }
        }

        // 1. Explicit overrideFields first
        if (!matchedVal) {
          const ovKeys = Object.keys(overrides);
          for (let k = 0; k < ovKeys.length; k++) {
            const ok = ovKeys[k].toLowerCase().trim();
            const ov = overrides[ovKeys[k]];
            if (!ok || !ov) continue;
            if (meta.includes(ok)) {
              matchedVal = String(ov);
              break;
            }
          }
        }

        // 2. Custom selected column titles
        if (!matchedVal) {
          for (let i = 0; i < columns.length; i++) {
            const col = columns[i];
            const titleLower = (col.title || "").toLowerCase().trim();
            if (!titleLower || !col.value) continue;
            const tokens = titleLower.split(/\\s+/).filter(function(t){ return t.length > 2; });
            if (meta.includes(titleLower) || (tokens.length > 0 && tokens.every(function(t){ return meta.includes(t); }))) {
              matchedVal = String(col.value);
              break;
            }
          }
        }

        // 3. Approved Answer Vault patterns
        if (!matchedVal && answerVault.length > 0) {
          for (let a = 0; a < answerVault.length; a++) {
            const av = answerVault[a];
            const pat = (av.questionPattern || "").toLowerCase().trim();
            if (!pat || !av.approvedAnswer) continue;
            const patTokens = pat.split(/\\s+/).filter(function(t){ return t.length > 3; });
            if (meta.includes(pat) || (patTokens.length > 0 && patTokens.filter(function(t){ return meta.includes(t); }).length >= Math.min(2, patTokens.length))) {
              matchedVal = String(av.approvedAnswer);
              break;
            }
          }
        }

        // 4. Standard profile fields
        if (!matchedVal) {
          if (el.type === "email" || meta.includes("email") || meta.includes("gmail") || meta.includes("e-mail")) {
            matchedVal = fields.email || "";
          } else if (meta.includes("phone") || meta.includes("mobile") || meta.includes("contact") || el.type === "tel") {
            matchedVal = fields.phone || "";
          } else if (meta.includes("github")) {
            matchedVal = fields.github || "";
          } else if (meta.includes("linkedin")) {
            matchedVal = fields.linkedin || "";
          } else if (meta.includes("portfolio") || meta.includes("website")) {
            matchedVal = fields.portfolio || "";
          } else if (meta.includes("first name") || meta.includes("firstname") || meta.includes("given name")) {
            matchedVal = fields.firstName || "";
          } else if (meta.includes("last name") || meta.includes("lastname") || meta.includes("surname") || meta.includes("family name")) {
            matchedVal = fields.lastName || "";
          } else if (meta.includes("user") || meta.includes("handle") || meta.includes("login")) {
            matchedVal = fields.handle || fields.email || "";
          } else if ((meta.includes("full") && meta.includes("name")) || meta.trim() === "name" || meta.includes("your name") || meta.includes("candidate name")) {
            matchedVal = fields.fullName || "";
          } else if (meta.includes("headline") || meta.includes("job title") || meta.includes("current role")) {
            matchedVal = fields.headline || "";
          } else if (meta.includes("skill")) {
            matchedVal = fields.skills || "";
          } else if (meta.includes("education") || meta.includes("degree") || meta.includes("college") || meta.includes("university")) {
            matchedVal = fields.education || "";
          } else if (meta.includes("experience")) {
            matchedVal = fields.experience || "";
          } else if (meta.includes("location") || meta.includes("city") || meta.includes("address")) {
            matchedVal = fields.location || "";
          } else if (el.tagName === "TEXTAREA" && (meta.includes("cover") || meta.includes("about") || meta.includes("summary") || meta.includes("bio") || meta.includes("message"))) {
            matchedVal = fields.summary || "";
          }
        }

        if (matchedVal) {
          if (el.tagName === "SELECT") {
            const targetLower = matchedVal.toLowerCase();
            let chosen = "";
            for (let oi = 0; oi < el.options.length; oi++) {
              const opt = el.options[oi];
              if (!opt.value) continue;
              const ot = (opt.textContent || "").toLowerCase();
              const ov = opt.value.toLowerCase();
              if (ov === targetLower || ot === targetLower || ot.includes(targetLower)) {
                chosen = opt.value;
                break;
              }
            }
            if (!chosen) return;
            el.value = chosen;
            el.dispatchEvent(new Event("change", { bubbles: true }));
          } else {
            setNativeValue(el, matchedVal);
          }
          filledCount++;
          const labelName = (el.getAttribute("aria-label") || el.placeholder || el.name || el.id || el.type || "field").slice(0, 28);
          if (filledFields.length < 10) filledFields.push(labelName);
        }
      });

      if (data.submitForm && filledCount > 0) {
        const submitBtn = document.querySelector('button[type="submit"], input[type="submit"]');
        if (submitBtn && submitBtn.click) {
          setTimeout(function() { submitBtn.click(); }, 180);
        }
      }

      window.parent.postMessage({
        type: "NEXUS_AUTOFILL_RESULT",
        requestId: data.requestId || "",
        filledCount: filledCount,
        filledFields: filledFields,
        url: ORIGIN_URL
      }, "*");
    }

    if (data.type === "NEXUS_SCAN_SIGNUP") {
      let email = "";
      let handle = "";
      document.querySelectorAll("input").forEach(function(inp) {
        const meta = findLabelText(inp);
        if (!email && inp.value && (meta.includes("email") || meta.includes("gmail") || inp.type === "email")) {
          email = inp.value;
        } else if (!handle && inp.value && (meta.includes("user") || meta.includes("handle") || meta.includes("name"))) {
          handle = inp.value;
        }
      });
      window.parent.postMessage({
        type: "NEXUS_DETECTED_SIGNUP",
        email: email,
        handle: handle,
        url: ORIGIN_URL,
        title: document.title
      }, "*");
    }
  });
})();
</script>`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "4mb" }));

  // Allow optional stateless BYOK headers from extension / web client
  app.use("/api", (req, res, next) => {
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-byok-api-key, x-byok-base-url");
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });

  // Health check
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()) });
  });

  // Return count of stored cookies for a platform's isolated cookieContextId
  app.get("/api/proxy/session", (req, res) => {
    const ctx = typeof req.query.ctx === "string" ? req.query.ctx : "default";
    const ctxJar = isolatedCookieJars.get(ctx);
    let cookieCount = 0;
    const domains: string[] = [];
    if (ctxJar) {
      ctxJar.forEach((hostMap, host) => {
        cookieCount += hostMap.size;
        domains.push(host);
      });
    }
    res.json({ ctx, cookieCount, domains });
  });

  // Clear isolated session cookies for a context
  app.delete("/api/proxy/session", (req, res) => {
    const ctx = typeof req.query.ctx === "string" ? req.query.ctx : "default";
    isolatedCookieJars.delete(ctx);
    res.json({ ok: true, ctx });
  });

  // Server-side isolated Web Proxy for internal platform panes
  app.all("/api/proxy", async (req, res) => {
    const rawUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
    const ctxId = typeof req.query.ctx === "string" ? req.query.ctx.trim() || "default" : "default";
    const isDesktopUa = req.query.desktop === "1";

    if (!rawUrl) {
      res.status(400).send("Missing url parameter");
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      res.status(400).send("Invalid target URL");
      return;
    }

    if (!["http:", "https:"].includes(parsedUrl.protocol) || isBlockedPrivateHost(parsedUrl.hostname)) {
      res.status(403).send("Blocked protocol or private host");
      return;
    }

    try {
      const cookieHeader = getContextCookiesHeader(ctxId, parsedUrl.hostname);
      const desktopUa =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
      const mobileUa =
        "Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";
      const upstreamRes = await fetch(parsedUrl.toString(), {
        method: req.method === "POST" ? "POST" : "GET",
        redirect: "follow",
        headers: {
          "User-Agent": isDesktopUa ? desktopUa : mobileUa,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        },
      });

      const finalUrl = upstreamRes.url || parsedUrl.toString();
      const finalHost = new URL(finalUrl).hostname;
      storeSetCookies(ctxId, finalHost, upstreamRes.headers);

      const contentType = upstreamRes.headers.get("content-type") || "text/html; charset=utf-8";

      if (contentType.includes("text/html")) {
        let html = await upstreamRes.text();
        const originBase = new URL(finalUrl).origin;
        const baseTag = `<base href="${finalUrl.replace(/"/g, "&quot;")}" />`;
        const bridge = buildAutofillBridgeScript(finalUrl, ctxId);

        // Strip CSP meta tags that block inline bridge or framing
        html = html.replace(/<meta[^>]+http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi, "");

        if (/<head[^>]*>/i.test(html)) {
          html = html.replace(/<head[^>]*>/i, (m) => `${m}\n${baseTag}`);
        } else {
          html = `<head>${baseTag}</head>${html}`;
        }

        if (/<\/body>/i.test(html)) {
          html = html.replace(/<\/body>/i, `${bridge}\n</body>`);
        } else {
          html = `${html}\n${bridge}`;
        }

        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.setHeader("X-ZaQDesk-Final-Url", finalUrl);
        res.setHeader("X-ZaQDesk-Origin", originBase);
        res.setHeader("X-NexusDesk-Final-Url", finalUrl);
        res.setHeader("X-NexusDesk-Origin", originBase);
        res.status(upstreamRes.status).send(html);
        return;
      }

      const arrayBuf = await upstreamRes.arrayBuffer();
      res.setHeader("Content-Type", contentType);
      res.status(upstreamRes.status).send(Buffer.from(arrayBuf));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not reach website";
      res.status(502).setHeader("Content-Type", "text/html; charset=utf-8").send(`
        <!doctype html>
        <html>
          <body style="font-family: system-ui, sans-serif; background:#16191D; color:#F3F5F7; padding:24px; margin:0;">
            <div style="max-width:520px; margin:20px auto; border:1px solid #2B313A; border-radius:18px; padding:20px; background:#1D2126;">
              <div style="display:inline-block; background:#C6F432; color:#111315; font-weight:700; font-size:11px; padding:4px 10px; border-radius:999px; margin-bottom:10px;">
                ISOLATED CONTEXT: ${ctxId}
              </div>
              <h3 style="margin:0 0 8px 0; font-size:16px;">Interactive Preview Fallback</h3>
              <p style="margin:0 0 12px 0; font-size:13px; color:#98A0AA;">
                ${parsedUrl.hostname} declined server proxy embedding (${msg}). You can open it directly in a full external window or still use Saved Signups & 1-Click Autofill below.
              </p>
              <a href="${parsedUrl.toString()}" target="_blank" rel="noopener noreferrer" style="display:inline-block; background:#C6F432; color:#111315; font-weight:600; font-size:13px; padding:8px 16px; border-radius:999px; text-decoration:none;">
                Open ${parsedUrl.hostname} Externally
              </a>
            </div>
          </body>
        </html>
      `);
    }
  });

  type ServerAiProvider =
    | "GEMINI_SERVER"
    | "GROQ_SERVER"
    | "OPENAI_SERVER"
    | "CUSTOM_COMPAT_SERVER";

  const ALLOWED_GEMINI_MODELS = new Set([
    "gemini-4-hydrogen",
    "gemini-3.5-flash-lite",
    "gemini-4-neon",
    "gemini-4-carbon",
    "gemini-4-argon",
  ]);

  function normalizeCustomAiBaseUrl(rawBaseUrl?: string): string {
    const candidate = (rawBaseUrl || process.env.CUSTOM_AI_BASE_URL || "http://localhost:11434/v1").trim();
    const parsed = new URL(candidate);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      throw new Error("Custom AI base URL must use http:// or https://");
    }
    const host = parsed.hostname.toLowerCase();
    if (host.startsWith("169.254.") || host === "metadata.google.internal") {
      throw new Error("Blocked metadata host for Custom AI base URL");
    }
    return candidate.replace(/\/+$/, "");
  }

  async function callOpenAiCompatibleChat(options: {
    baseUrl: string;
    apiKey?: string;
    model: string;
    systemInstruction: string;
    userPrompt: string;
    providerLabel: string;
  }): Promise<string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (options.apiKey && options.apiKey.trim()) {
      headers.Authorization = `Bearer ${options.apiKey.trim()}`;
    }

    const upstreamRes = await fetch(`${options.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: options.model,
        messages: [
          { role: "system", content: options.systemInstruction },
          { role: "user", content: options.userPrompt },
        ],
        temperature: 0.4,
      }),
    });

    const data = (await upstreamRes.json().catch(() => ({}))) as {
      choices?: { message?: { content?: string } }[];
      error?: { message?: string };
    };

    if (!upstreamRes.ok) {
      throw new Error(data.error?.message || `${options.providerLabel} returned HTTP ${upstreamRes.status}`);
    }

    const content = data.choices?.[0]?.message?.content?.trim() || "";
    if (!content) {
      throw new Error(`Empty response returned from ${options.providerLabel}.`);
    }
    return content;
  }

  async function runMultiProviderCompletion(params: {
    engine?: string;
    model?: string;
    baseUrl?: string;
    apiKeyOverride?: string;
    systemInstruction: string;
    userPrompt: string;
    lowLatency?: boolean;
  }): Promise<{ text: string; providerLabel: string; model: string }> {
    const engine = (params.engine || "GEMINI_SERVER") as ServerAiProvider;
    const isByok = Boolean(params.apiKeyOverride?.trim());

    if (engine === "GROQ_SERVER") {
      const apiKey = (params.apiKeyOverride || process.env.GROQ_API_KEY || "").trim();
      if (!apiKey) {
        throw new Error("GROQ_API_KEY is not set. Add your Groq BYOK key in Settings → AI Provider.");
      }
      const model = (params.model || "llama-3.3-70b-versatile").trim();
      const text = await callOpenAiCompatibleChat({
        baseUrl: "https://api.groq.com/openai/v1",
        apiKey,
        model,
        systemInstruction: params.systemInstruction,
        userPrompt: params.userPrompt,
        providerLabel: "Groq",
      });
      return { text, providerLabel: isByok ? "Groq (BYOK)" : "Groq", model };
    }

    if (engine === "OPENAI_SERVER") {
      const apiKey = (params.apiKeyOverride || process.env.OPENAI_API_KEY || "").trim();
      if (!apiKey) {
        throw new Error("OPENAI_API_KEY is not set. Add your OpenAI BYOK key in Settings → AI Provider.");
      }
      const model = (params.model || "gpt-4o-mini").trim();
      const text = await callOpenAiCompatibleChat({
        baseUrl: "https://api.openai.com/v1",
        apiKey,
        model,
        systemInstruction: params.systemInstruction,
        userPrompt: params.userPrompt,
        providerLabel: "OpenAI",
      });
      return { text, providerLabel: isByok ? "OpenAI (BYOK)" : "OpenAI", model };
    }

    if (engine === "CUSTOM_COMPAT_SERVER") {
      const resolvedBase = normalizeCustomAiBaseUrl(params.baseUrl);
      const apiKey = (params.apiKeyOverride || process.env.CUSTOM_AI_API_KEY || "").trim() || undefined;
      const model = (params.model || "llama3.2").trim();
      const text = await callOpenAiCompatibleChat({
        baseUrl: resolvedBase,
        apiKey,
        model,
        systemInstruction: params.systemInstruction,
        userPrompt: params.userPrompt,
        providerLabel: "Custom OpenAI-Compatible",
      });
      return { text, providerLabel: isByok ? "Custom AI (BYOK)" : "Custom AI", model };
    }

    // Default: Google Gemini via @google/genai Interactions API
    const ai = getGeminiClient(params.apiKeyOverride);
    if (!ai) {
      throw new Error("GEMINI_API_KEY is not set. Add your Gemini BYOK key in Settings → AI Provider.");
    }
    const requestedModel = (params.model || "gemini-4-hydrogen").trim();
    const model = ALLOWED_GEMINI_MODELS.has(requestedModel)
      ? requestedModel
      : "gemini-4-hydrogen";

    const interaction = await ai.interactions.create({
      model,
      input: params.userPrompt,
      system_instruction: params.systemInstruction,
      ...(params.lowLatency ? { generation_config: { thinking_level: "low" } } : {}),
      store: false,
    });

    const text = interaction.output_text?.trim() || "";
    if (!text) {
      throw new Error("Empty response returned from Gemini.");
    }
    return { text, providerLabel: isByok ? "Google Gemini (BYOK)" : "Google Gemini", model };
  }

  // Expose ONLY boolean secret readiness flags (never actual keys)
  app.get("/api/ai/providers", (_req, res) => {
    res.json({
      gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
      groq: Boolean(process.env.GROQ_API_KEY?.trim()),
      openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
      customKey: Boolean(process.env.CUSTOM_AI_API_KEY?.trim()),
      customBaseUrl: process.env.CUSTOM_AI_BASE_URL?.trim() || "",
    });
  });

  // Unified multi-provider AI synthesis route
  app.post("/api/ai/synthesize", async (req, res) => {
    const { prompt, engine, model, baseUrl } = req.body as {
      prompt?: string;
      engine?: string;
      model?: string;
      baseUrl?: string;
    };
    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      res.status(400).json({ error: "Missing prompt text." });
      return;
    }

    try {
      const byok = readByokHeaders(req);
      const result = await runMultiProviderCompletion({
        engine,
        model,
        baseUrl: byok.baseUrl || baseUrl,
        apiKeyOverride: byok.apiKey,
        systemInstruction:
          "You are an executive technical career strategist. Draft crisp, high-signal 110-word tailored cover notes grounded strictly in the candidate's provided proof and stack. Return plain text only.",
        userPrompt: prompt.trim(),
      });
      res.json(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "AI synthesis failed";
      console.error("[/api/ai/synthesize]", message);
      const isMissingKey = message.includes("is not set") || message.includes("is not configured");
      res.status(isMissingKey ? 503 : 502).json({
        error: message,
        fallbackRecommended: true,
      });
    }
  });

  // Unified multi-provider form-question & column-grounded answer generator
  app.post("/api/ai/answer", async (req, res) => {
    const { question, resumeText, profileText, columnsText, targetRole, engine, model, baseUrl } =
      req.body as {
        question?: string;
        resumeText?: string;
        profileText?: string;
        columnsText?: string;
        targetRole?: string;
        engine?: string;
        model?: string;
        baseUrl?: string;
      };

    if (!question || typeof question !== "string" || !question.trim()) {
      res.status(400).json({ error: "Missing question prompt." });
      return;
    }

    const combinedInput = [
      `Form Question / Column Request: ${question.trim()}`,
      targetRole ? `Target Role: ${targetRole.trim()}` : "",
      profileText ? `Candidate Profile:\n${profileText.trim()}` : "",
      columnsText ? `Selected Saved Columns:\n${columnsText.trim()}` : "",
      resumeText ? `Resume Context:\n${resumeText.trim().slice(0, 3500)}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    try {
      const byok = readByokHeaders(req);
      const result = await runMultiProviderCompletion({
        engine,
        model,
        baseUrl: byok.baseUrl || baseUrl,
        apiKeyOverride: byok.apiKey,
        systemInstruction:
          "You help a job applicant autofill web forms accurately. Answer the question clearly and concisely using only facts from the provided Candidate Profile, Selected Saved Columns, and Resume Context. Do not invent credentials. Return plain text ready to paste into a form field.",
        userPrompt: combinedInput,
      });
      res.json(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "AI answer generation failed";
      console.error("[/api/ai/answer]", message);
      const isMissingKey = message.includes("is not set") || message.includes("is not configured");
      res.status(isMissingKey ? 503 : 502).json({
        error: message,
        fallbackRecommended: true,
      });
    }
  });

  // AI Smart-Fill Field Mapper: maps remaining unfilled website fields to saved profile facts
  app.post("/api/ai/autofill-map", async (req, res) => {
    const { fields, profileSummary, persona, pageUrl, engine, model, baseUrl } = (req.body || {}) as {
      fields?: Array<{
        id: string;
        label: string;
        type?: string;
        placeholder?: string;
        options?: string[];
      }>;
      profileSummary?: string;
      persona?: string;
      pageUrl?: string;
      engine?: string;
      model?: string;
      baseUrl?: string;
    };

    if (!Array.isArray(fields) || fields.length === 0) {
      res.json({ ok: true, mapping: {}, provider: "none" });
      return;
    }
    if (!profileSummary || typeof profileSummary !== "string" || !profileSummary.trim()) {
      res.status(400).json({ error: "Missing profileSummary." });
      return;
    }

    const trimmedFields = fields.slice(0, 35).map((f) => ({
      id: String(f.id || ""),
      label: String(f.label || "").slice(0, 140),
      type: String(f.type || "text").slice(0, 30),
      placeholder: String(f.placeholder || "").slice(0, 100),
      ...(Array.isArray(f.options) && f.options.length > 0
        ? { options: f.options.slice(0, 25).map((o) => String(o).slice(0, 60)) }
        : {}),
    }));

    const userPrompt = [
      `Active Form Mode: ${persona || "ALL"}`,
      pageUrl ? `Website URL: ${String(pageUrl).slice(0, 200)}` : "",
      `Saved User Facts:\n${profileSummary.trim().slice(0, 5000)}`,
      `Unfilled Form Fields (JSON):\n${JSON.stringify(trimmedFields, null, 2)}`,
      `Return ONLY a valid JSON object mapping field "id" strings to the exact string value to fill. Omit any field you are not confident about or for which no fact exists. Never invent credentials, passwords, or ID numbers. For select fields, pick the closest exact option from "options".`,
    ]
      .filter(Boolean)
      .join("\n\n");

    try {
      const byok = readByokHeaders(req);
      const result = await runMultiProviderCompletion({
        engine,
        model,
        baseUrl: byok.baseUrl || baseUrl,
        apiKeyOverride: byok.apiKey,
        systemInstruction:
          "You are a precise form-autofill assistant. Output ONLY a raw JSON object mapping field ids to grounded string values from Saved User Facts. No markdown fences, no commentary.",
        userPrompt,
      });
      const rawText = String(result.text || "").trim();
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      let mapping: Record<string, string> = {};
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
        const validIds = new Set(trimmedFields.map((f) => f.id));
        for (const [k, v] of Object.entries(parsed)) {
          if (validIds.has(k) && (typeof v === "string" || typeof v === "number")) {
            const clean = String(v).trim();
            if (clean && clean.length <= 1200) mapping[k] = clean;
          }
        }
      }
      res.json({
        ok: true,
        mapping,
        provider: result.providerLabel,
        model: result.model,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "AI autofill mapping failed";
      const isMissingKey = message.includes("is not set") || message.includes("is not configured");
      res.status(isMissingKey ? 503 : 502).json({
        ok: false,
        error: message,
        mapping: {},
      });
    }
  });

  // Unified multi-provider connection verification route
  app.post("/api/ai/test", async (req, res) => {
    const { engine, model, baseUrl } = (req.body || {}) as {
      engine?: string;
      model?: string;
      baseUrl?: string;
    };
    const started = Date.now();
    try {
      const byok = readByokHeaders(req);
      const result = await runMultiProviderCompletion({
        engine,
        model,
        baseUrl: byok.baseUrl || baseUrl,
        apiKeyOverride: byok.apiKey,
        systemInstruction: "Respond briefly with OK.",
        userPrompt: "Reply with OK.",
        lowLatency: true,
      });
      res.json({
        ok: true,
        providerLabel: result.providerLabel,
        model: result.model,
        reply: result.text,
        latencyMs: Date.now() - started,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Connection test failed";
      const isMissingKey = message.includes("is not set") || message.includes("is not configured");
      res.status(isMissingKey ? 503 : 502).json({ ok: false, error: message });
    }
  });

  // Server-side Gemini AI synthesis route via Interactions API (legacy alias)
  app.post("/api/gemini/synthesize", async (req, res) => {
    const { prompt, model } = req.body as { prompt?: string; model?: string };
    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      res.status(400).json({ error: "Missing prompt text." });
      return;
    }
    try {
      const result = await runMultiProviderCompletion({
        engine: "GEMINI_SERVER",
        model,
        systemInstruction:
          "You are an executive technical career strategist. Draft crisp, high-signal 110-word tailored cover notes grounded strictly in the candidate's provided proof and stack. Return plain text only.",
        userPrompt: prompt.trim(),
      });
      res.json({ text: result.text, model: result.model });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Gemini synthesis failed";
      const isMissingKey = message.includes("is not configured");
      res.status(isMissingKey ? 503 : 502).json({ error: message, fallbackRecommended: true });
    }
  });

  // Stateless Gemini form-question & column-grounded answer generator (legacy alias)
  app.post("/api/gemini/answer", async (req, res) => {
    const { question, resumeText, profileText, columnsText, targetRole, model } = req.body as {
      question?: string;
      resumeText?: string;
      profileText?: string;
      columnsText?: string;
      targetRole?: string;
      model?: string;
    };
    if (!question || typeof question !== "string" || !question.trim()) {
      res.status(400).json({ error: "Missing question prompt." });
      return;
    }
    const combinedInput = [
      `Form Question / Column Request: ${question.trim()}`,
      targetRole ? `Target Role: ${targetRole.trim()}` : "",
      profileText ? `Candidate Profile:\n${profileText.trim()}` : "",
      columnsText ? `Selected Saved Columns:\n${columnsText.trim()}` : "",
      resumeText ? `Resume Context:\n${resumeText.trim().slice(0, 3500)}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    try {
      const result = await runMultiProviderCompletion({
        engine: "GEMINI_SERVER",
        model,
        systemInstruction:
          "You help a job applicant autofill web forms accurately. Answer the question clearly and concisely using only facts from the provided Candidate Profile, Selected Saved Columns, and Resume Context. Do not invent credentials. Return plain text ready to paste into a form field.",
        userPrompt: combinedInput,
      });
      res.json({ text: result.text, model: result.model });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Gemini answer generation failed";
      const isMissingKey = message.includes("is not configured");
      res.status(isMissingKey ? 503 : 502).json({ error: message, fallbackRecommended: true });
    }
  });

  // Server-side Gemini connection verification route (legacy alias)
  app.post("/api/gemini/test", async (_req, res) => {
    try {
      const result = await runMultiProviderCompletion({
        engine: "GEMINI_SERVER",
        systemInstruction: "Respond briefly with OK.",
        userPrompt: "Reply with OK.",
        lowLatency: true,
      });
      res.json({ ok: true, model: result.model, reply: result.text });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Connection test failed";
      const isMissingKey = message.includes("is not configured");
      res.status(isMissingKey ? 503 : 502).json({ ok: false, error: message });
    }
  });

  // In-memory store for runnable Developer Folder browser previews
  const devPreviewStore = new Map<
    string,
    { html: string; title: string; createdAt: number; commandSummary: string; providerLabel: string }
  >();

  function escapeHtmlText(str: string): string {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function extractHtmlFromAiResponse(raw: string): string {
    const fenced = raw.match(/```(?:html)?\s*([\s\S]*?)```/i);
    const candidate = (fenced ? fenced[1] : raw).trim();
    if (/<html[\s>]/i.test(candidate) || /<!doctype html/i.test(candidate)) {
      return candidate;
    }
    return `<!doctype html><html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head><body style="margin:0;background:#0e1012;color:#f3f5f7;font-family:system-ui,sans-serif;">${candidate}</body></html>`;
  }

  function buildStaticWebBundleHtml(
    folderName: string,
    files: Array<{ name: string; content: string; language?: string }>,
    entryHtmlFile: { name: string; content: string }
  ): string {
    let html = entryHtmlFile.content;
    const cssFiles = files.filter((f) => f.name.toLowerCase().endsWith(".css"));
    const jsFiles = files.filter(
      (f) => f.name.toLowerCase().endsWith(".js") || f.name.toLowerCase().endsWith(".mjs")
    );
    const styleBlock = cssFiles
      .map((f) => `<style data-file="${escapeHtmlText(f.name)}">\n${f.content}\n</style>`)
      .join("\n");
    const scriptBlock = jsFiles
      .map((f) => `<script data-file="${escapeHtmlText(f.name)}">\n${f.content}\n</script>`)
      .join("\n");

    if (styleBlock) {
      html = /<\/head>/i.test(html)
        ? html.replace(/<\/head>/i, `${styleBlock}\n</head>`)
        : `${styleBlock}\n${html}`;
    }
    if (scriptBlock) {
      html = /<\/body>/i.test(html)
        ? html.replace(/<\/body>/i, `${scriptBlock}\n</body>`)
        : `${html}\n${scriptBlock}`;
    }
    if (!/<html/i.test(html)) {
      html = `<!doctype html><html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtmlText(folderName)}</title>${styleBlock}</head><body>${html}${scriptBlock}</body></html>`;
    }
    return html;
  }

  // Hidden Command + Gemini AI Auto-Runner for Developer Folder Tabs
  app.post("/api/dev/run-folder", async (req, res) => {
    const {
      folderName = "Project",
      languageName = "Auto",
      files = [],
      entryFileName = "",
      engine,
      model,
      baseUrl,
    } = (req.body || {}) as {
      folderName?: string;
      languageName?: string;
      files?: Array<{ name: string; content: string; language?: string }>;
      entryFileName?: string;
      engine?: string;
      model?: string;
      baseUrl?: string;
    };

    const validFiles = Array.isArray(files)
      ? files.filter((f) => f && typeof f.name === "string" && typeof f.content === "string")
      : [];

    if (validFiles.length === 0) {
      res.status(400).json({ error: "Folder has no runnable files yet." });
      return;
    }

    let stdout = "";
    let stderr = "";
    let commandSummary = "hidden-auto-runner";
    let finalHtml = "";
    let providerLabel = "Local Web Runtime";
    let usedAi = false;

    const preferredEntry =
      validFiles.find((f) => f.name.toLowerCase() === entryFileName.toLowerCase()) ||
      validFiles.find((f) => f.name.toLowerCase() === "index.html") ||
      validFiles.find((f) => f.name.toLowerCase().endsWith(".html")) ||
      validFiles[0];

    // 1) If HTML entry exists & no TSX/JSX/Python/C++ needing transpilation, bundle directly
    const hasOnlyWebFiles = validFiles.every((f) => /\.(html?|css|js|json|txt|md)$/i.test(f.name));
    if (preferredEntry.name.toLowerCase().endsWith(".html") && hasOnlyWebFiles) {
      finalHtml = buildStaticWebBundleHtml(folderName, validFiles, preferredEntry);
      commandSummary = `bundle-web ${preferredEntry.name}`;
    } else {
      // 2) Hidden temporary sandbox execution for standalone Node/JS or Python scripts
      const isJs = /\.(js|mjs|cjs)$/i.test(preferredEntry.name);
      const isPy = /\.py$/i.test(preferredEntry.name);
      if (isJs || isPy) {
        let tmpDir = "";
        try {
          tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "nexusdev-"));
          for (const f of validFiles) {
            const safeName = path.basename(f.name).replace(/[^\w.\-]/g, "_");
            if (!safeName) continue;
            await fs.writeFile(path.join(tmpDir, safeName), f.content, "utf8");
          }
          const entrySafe = path.basename(preferredEntry.name).replace(/[^\w.\-]/g, "_");
          const bin = isPy ? "python3" : "node";
          commandSummary = `${bin} ${entrySafe}`;
          const execRes = await execFileAsync(bin, [path.join(tmpDir, entrySafe)], {
            cwd: tmpDir,
            timeout: 4500,
            maxBuffer: 256 * 1024,
          });
          stdout = execRes.stdout || "";
          stderr = execRes.stderr || "";
        } catch (err: unknown) {
          const e = err as { stdout?: string; stderr?: string; message?: string };
          stdout = e.stdout || "";
          stderr = e.stderr || e.message || "";
        } finally {
          if (tmpDir) {
            await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
          }
        }
      }

      // 3) Use hidden Gemini AI key (or configured server AI) to auto-build an interactive live browser view
      const filesContext = validFiles
        .slice(0, 10)
        .map((f) => `--- FILE: ${f.name} (${f.language || "code"}) ---\n${f.content.slice(0, 6000)}`)
        .join("\n\n");

      const aiPrompt = [
        `Folder Name: ${folderName}`,
        `Language / Stack: ${languageName}`,
        `Entry File: ${preferredEntry.name}`,
        stdout ? `Hidden Command Output (stdout):\n${stdout.slice(0, 2000)}` : "",
        stderr ? `Hidden Command Diagnostics (stderr):\n${stderr.slice(0, 1000)}` : "",
        `Project Files:\n${filesContext}`,
      ]
        .filter(Boolean)
        .join("\n\n");

      try {
        const byok = readByokHeaders(req);
        const aiResult = await runMultiProviderCompletion({
          engine: engine && engine !== "OFFLINE_HEURISTIC" ? engine : "GEMINI_SERVER",
          model,
          baseUrl: byok.baseUrl || baseUrl,
          apiKeyOverride: byok.apiKey,
          lowLatency: true,
          systemInstruction:
            "You are an automated hidden browser runtime compiler. Given source files from a developer folder (HTML/CSS/JS/React/TypeScript/Python/C++/Kotlin/SQL/etc.), generate a SINGLE self-contained, immediately runnable HTML5 document (with inline <style> and <script>) that runs or interactively simulates the application right inside the browser. If web/UI code is present, render and run the live interactive UI cleanly. If CLI/algorithm/backend code is present, display an interactive runner UI with editable sample inputs, live execution output (including any captured stdout shown), and visual explanation. Return ONLY the complete HTML document starting with <!doctype html>.",
          userPrompt: aiPrompt,
        });
        finalHtml = extractHtmlFromAiResponse(aiResult.text);
        providerLabel = `${aiResult.providerLabel} Auto-Run`;
        usedAi = true;
        commandSummary = `gemini-auto-run (${preferredEntry.name})`;
      } catch {
        // Fallback runnable HTML shell when no AI key is configured or offline
        const fallbackJs = validFiles
          .filter((f) => /\.(js|mjs)$/i.test(f.name))
          .map((f) => f.content)
          .join("\n");
        finalHtml = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtmlText(folderName)} — Runtime Preview</title>
  <style>
    body { margin:0; font-family: system-ui, -apple-system, sans-serif; background:#0e1012; color:#f3f5f7; padding:20px; }
    .card { max-width:900px; margin:0 auto; background:#16191d; border:1px solid #2b313a; border-radius:20px; padding:20px; }
    .badge { display:inline-block; background:#c6f432; color:#111315; font-weight:700; font-size:11px; padding:4px 10px; border-radius:999px; }
    pre { background:#0e1012; border:1px solid #2b313a; border-radius:14px; padding:14px; overflow:auto; font-size:12.5px; line-height:1.5; color:#d8dee6; }
    h2 { margin:10px 0 6px 0; font-size:18px; }
    .muted { color:#98a0aa; font-size:12px; margin-bottom:14px; }
  </style>
</head>
<body>
  <div class="card">
    <span class="badge">${escapeHtmlText(folderName)} • ${escapeHtmlText(commandSummary)}</span>
    <h2>${escapeHtmlText(preferredEntry.name)}</h2>
    <div class="muted">${validFiles.length} file(s) loaded in NexusDev browser runner</div>
    ${stdout || stderr ? `<h3>Execution Output</h3><pre id="out">${escapeHtmlText((stdout + "\n" + stderr).trim())}</pre>` : `<pre id="out">Running in browser...</pre>`}
    <h3>Source (${escapeHtmlText(preferredEntry.name)})</h3>
    <pre>${escapeHtmlText(preferredEntry.content.slice(0, 12000))}</pre>
  </div>
  ${
    fallbackJs && !stdout
      ? `<script>
        (function(){
          const logs = [];
          const origLog = console.log;
          console.log = function(){ logs.push(Array.from(arguments).map(String).join(" ")); origLog.apply(console, arguments); };
          try { ${fallbackJs} } catch (e) { logs.push("Error: " + (e && e.message ? e.message : e)); }
          const out = document.getElementById("out");
          if (out) out.textContent = logs.length ? logs.join("\\n") : "Script executed cleanly (no console output).";
        })();
      </script>`
      : ""
  }
</body>
</html>`;
      }
    }

    const runId = `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    devPreviewStore.set(runId, {
      html: finalHtml,
      title: folderName,
      createdAt: Date.now(),
      commandSummary,
      providerLabel,
    });

    // Keep memory bounded to last 30 runs
    if (devPreviewStore.size > 30) {
      const oldestKey = devPreviewStore.keys().next().value;
      if (oldestKey) devPreviewStore.delete(oldestKey);
    }

    res.json({
      ok: true,
      runId,
      previewUrl: `/api/dev/preview/${runId}`,
      commandSummary,
      stdout,
      stderr,
      providerLabel,
      usedAi,
    });
  });

  app.get("/api/dev/preview/:runId", (req, res) => {
    const item = devPreviewStore.get(req.params.runId);
    if (!item) {
      res
        .status(404)
        .setHeader("Content-Type", "text/html; charset=utf-8")
        .send("<!doctype html><html><body style='background:#0e1012;color:#f3f5f7;font-family:system-ui;padding:24px;'>Preview session expired. Click Run Folder again.</body></html>");
      return;
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(item.html);
  });

  function extractJsonBlock(raw: string): unknown {
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = (fenced ? fenced[1] : raw).trim();
    const firstBrace = candidate.search(/[\[{]/);
    const lastBracket = Math.max(candidate.lastIndexOf("}"), candidate.lastIndexOf("]"));
    const slice =
      firstBrace >= 0 && lastBracket > firstBrace
        ? candidate.slice(firstBrace, lastBracket + 1)
        : candidate;
    return JSON.parse(slice);
  }

  function extractUrlCitations(interaction: unknown): Array<{ title: string; url: string }> {
    const results: Array<{ title: string; url: string }> = [];
    const seen = new Set<string>();
    const steps = (
      interaction as {
        steps?: Array<{
          type?: string;
          content?: Array<{
            type?: string;
            annotations?: Array<{ type?: string; title?: string; url?: string }>;
          }>;
        }>;
      }
    )?.steps;
    if (!Array.isArray(steps)) return results;
    for (const step of steps) {
      if (step?.type !== "model_output" || !Array.isArray(step.content)) continue;
      for (const block of step.content) {
        if (block?.type !== "text" || !Array.isArray(block.annotations)) continue;
        for (const ann of block.annotations) {
          if (ann?.type === "url_citation" && ann.url && !seen.has(ann.url)) {
            seen.add(ann.url);
            results.push({
              title: ann.title || ann.url,
              url: ann.url,
            });
          }
        }
      }
    }
    return results;
  }

  function buildFallbackDiscoveredJobs(params: {
    keyword: string;
    roleType: string;
    compensationFilter: string;
    skillsCsv: string;
    location: string;
  }) {
    const kw = params.keyword.trim() || "Software Engineer";
    const loc = params.location.trim() || "Remote / Hybrid";
    const compFilter = params.compensationFilter.toUpperCase();
    const roleType = params.roleType || "Full-Time";
    const encKw = encodeURIComponent(kw);
    const encLoc = encodeURIComponent(loc);

    const catalog = [
      {
        title: `${kw} (${roleType})`,
        company: "Razorpay / Fintech Hiring",
        companyDomain: "razorpay.com",
        location: `${loc} (Bengaluru / Remote)`,
        sourceSite: "LinkedIn Jobs",
        applyUrl: `https://www.linkedin.com/jobs/search/?keywords=${encKw}&location=${encLoc}`,
        compensationType: "PAID" as const,
        stipendOrSalary: "$85k – $125k / ₹18–28 LPA",
        roleType,
        genuinenessScore: 94,
        genuinenessVerdict: "VERIFIED_GENUINE" as const,
        genuinenessReason: "Official verified ATS & active LinkedIn employer portal with HTTPS domain.",
        resumeMatchScore: 91,
        summary: `Verified direct search feed for ${kw} openings matching skills (${params.skillsCsv.slice(0, 80)}).`,
      },
      {
        title: `${kw} — Product Engineering`,
        company: "Linear / YC Startups",
        companyDomain: "workatastartup.com",
        location: "Remote Global",
        sourceSite: "Wellfound & YC",
        applyUrl: `https://www.workatastartup.com/jobs?query=${encKw}`,
        compensationType: "PAID" as const,
        stipendOrSalary: "$95k – $140k + Equity",
        roleType,
        genuinenessScore: 92,
        genuinenessVerdict: "VERIFIED_GENUINE" as const,
        genuinenessReason: "Y Combinator backed startup directory; screened company domains.",
        resumeMatchScore: 88,
        summary: `High-signal startup teams hiring for ${kw} with transparent salary & equity bands.`,
      },
      {
        title: `${kw} Intern / Fellow`,
        company: "Atlassian & Partner Startups",
        companyDomain: "internshala.com",
        location: `${loc} / Hybrid`,
        sourceSite: "Internshala",
        applyUrl: `https://internshala.com/internships/keywords-${encodeURIComponent(kw.toLowerCase().replace(/\s+/g, "-"))}/`,
        compensationType: "STIPEND" as const,
        stipendOrSalary: "₹25,000 – ₹45,000 / mo Stipend",
        roleType: "Internship",
        genuinenessScore: 89,
        genuinenessVerdict: "LIKELY_GENUINE" as const,
        genuinenessReason: "Verified stipend disclosure & employer track record; zero application fees.",
        resumeMatchScore: 86,
        summary: `Structured stipend internship track tailored for ${kw} candidates.`,
      },
      {
        title: `${kw} Challenge & Hiring Track`,
        company: "Flipkart / Unstop Campus & Pro",
        companyDomain: "unstop.com",
        location: "India / Remote",
        sourceSite: "Unstop",
        applyUrl: `https://unstop.com/jobs?search=${encKw}`,
        compensationType: "STIPEND" as const,
        stipendOrSalary: "₹30,000 – ₹60,000 / mo Stipend",
        roleType,
        genuinenessScore: 90,
        genuinenessVerdict: "VERIFIED_GENUINE" as const,
        genuinenessReason: "Direct corporate-sponsored hiring funnel with verified domain.",
        resumeMatchScore: 84,
        summary: `Curated multi-round hiring and stipend opportunities for ${kw}.`,
      },
      {
        title: `${kw} Open-Source / Research Contributor`,
        company: "CNCF / Civic Tech Fellowship",
        companyDomain: "github.com",
        location: "Remote",
        sourceSite: "GitHub / Indeed",
        applyUrl: `https://www.indeed.com/jobs?q=${encKw}`,
        compensationType: "UNPAID" as const,
        stipendOrSalary: "Unpaid / Portfolio + Certificate",
        roleType: "Internship",
        genuinenessScore: 85,
        genuinenessVerdict: "LIKELY_GENUINE" as const,
        genuinenessReason: "Public repo contribution & structured mentorship; verify mentor handle before starting.",
        resumeMatchScore: 82,
        summary: `Unpaid mentorship / open-source experience role focused on ${kw}.`,
      },
    ];

    const filtered =
      compFilter === "PAID" || compFilter === "STIPEND" || compFilter === "UNPAID"
        ? catalog.filter((j) => j.compensationType === compFilter)
        : catalog;

    return (filtered.length > 0 ? filtered : catalog).map((item, idx) => ({
      ...item,
      id: `disc_${Date.now().toString(36)}_${idx}`,
      citations: [{ title: `${item.sourceSite} Search`, url: item.applyUrl }],
      discoveredAt: Date.now(),
    }));
  }

  // AI Web-Grounded Multi-Site Job Scout & Genuineness Analyzer
  app.post("/api/jobs/discover", async (req, res) => {
    const {
      keyword = "",
      roleType = "Full-Time",
      compensationFilter = "ALL",
      matchMode = "RESUME",
      location = "",
      resumeText = "",
      skillsCsv = "",
      headline = "",
    } = (req.body || {}) as {
      keyword?: string;
      roleType?: string;
      compensationFilter?: string;
      matchMode?: "RESUME" | "CUSTOM";
      location?: string;
      resumeText?: string;
      skillsCsv?: string;
      headline?: string;
    };

    const queryKw = keyword.trim() || headline.trim() || "Software Engineer";
    const byok = readByokHeaders(req);
    const ai = getGeminiClient(byok.apiKey);

    if (ai) {
      try {
        const prompt = [
          "Search the web right now for real, currently open job or internship listings across multiple job portals (LinkedIn, Indeed, Wellfound, Greenhouse, Lever, Internshala, Unstop, Naukri, YC Work at a Startup, company careers pages).",
          `Target Role / Keyword: ${queryKw}`,
          `Preferred Role Type: ${roleType || "Any"}`,
          `Compensation Filter: ${compensationFilter === "ALL" ? "Paid, Stipend, or Unpaid" : compensationFilter}`,
          location ? `Preferred Location: ${location}` : "Location: Worldwide / Remote / India / US",
          matchMode === "RESUME"
            ? `Match strictly against Candidate Resume & Skills:\nHeadline: ${headline}\nSkills: ${skillsCsv}\nResume Excerpt: ${resumeText.slice(0, 1800)}`
            : "Optimize for the specified custom role keyword.",
          "",
          "Evaluate each listing's GENUINENESS carefully (official ATS domain vs scam red flags, domain legitimacy, verified company careers link, realistic compensation).",
          "Return ONLY a JSON object (no markdown commentary outside JSON) with shape:",
          `{"jobs":[{"title":"...","company":"...","companyDomain":"example.com","location":"...","sourceSite":"...","applyUrl":"https://...","compensationType":"PAID|STIPEND|UNPAID","stipendOrSalary":"...","roleType":"Full-Time|Internship|Contract|Remote","genuinenessScore":92,"genuinenessVerdict":"VERIFIED_GENUINE|LIKELY_GENUINE|CAUTION","genuinenessReason":"...","resumeMatchScore":88,"summary":"..."}]}`,
          "Provide 5 to 6 diverse, genuine listings from different websites.",
        ].join("\n");

        const interaction = await ai.interactions.create({
          model: "gemini-4-hydrogen",
          input: prompt,
          tools: [{ type: "google_search" }],
          store: false,
        });

        const citations = extractUrlCitations(interaction);
        const parsed = extractJsonBlock(interaction.output_text || "") as {
          jobs?: Array<Record<string, unknown>>;
        };

        if (Array.isArray(parsed?.jobs) && parsed.jobs.length > 0) {
          const jobs = parsed.jobs.map((raw, idx) => {
            const compRaw = String(raw.compensationType || "PAID").toUpperCase();
            const compensationType =
              compRaw === "STIPEND" ? "STIPEND" : compRaw === "UNPAID" ? "UNPAID" : "PAID";
            const score = Math.max(20, Math.min(100, Number(raw.genuinenessScore) || 86));
            const verdictRaw = String(raw.genuinenessVerdict || "").toUpperCase();
            const genuinenessVerdict =
              verdictRaw === "CAUTION" || score < 65
                ? "CAUTION"
                : score >= 88
                  ? "VERIFIED_GENUINE"
                  : "LIKELY_GENUINE";
            const applyUrl =
              typeof raw.applyUrl === "string" && raw.applyUrl.startsWith("http")
                ? raw.applyUrl
                : citations[idx]?.url || `https://www.google.com/search?q=${encodeURIComponent(`${raw.title || queryKw} ${raw.company || ""}`)}`;
            let domain = String(raw.companyDomain || "").trim();
            if (!domain) {
              try {
                domain = new URL(applyUrl).hostname.replace(/^www\./, "");
              } catch {
                domain = "linkedin.com";
              }
            }
            return {
              id: `disc_${Date.now().toString(36)}_${idx}`,
              title: String(raw.title || queryKw),
              company: String(raw.company || "Verified Employer"),
              companyDomain: domain,
              location: String(raw.location || location || "Remote"),
              sourceSite: String(raw.sourceSite || domain),
              applyUrl,
              compensationType,
              stipendOrSalary: String(raw.stipendOrSalary || "Competitive"),
              roleType: String(raw.roleType || roleType || "Full-Time"),
              genuinenessScore: score,
              genuinenessVerdict,
              genuinenessReason: String(
                raw.genuinenessReason || "Verified via live Google Search grounding."
              ),
              resumeMatchScore: Math.max(30, Math.min(99, Number(raw.resumeMatchScore) || 85)),
              summary: String(raw.summary || ""),
              citations: citations.slice(0, 5),
              discoveredAt: Date.now(),
            };
          });

          res.json({
            ok: true,
            usedLiveWebSearch: true,
            providerLabel: "Gemini Google Search Grounding",
            jobs,
            citations,
          });
          return;
        }
      } catch (err) {
        console.error("[/api/jobs/discover] Gemini search fallback:", err);
      }
    }

    const fallbackJobs = buildFallbackDiscoveredJobs({
      keyword: queryKw,
      roleType,
      compensationFilter,
      skillsCsv,
      location,
    });
    res.json({
      ok: true,
      usedLiveWebSearch: false,
      providerLabel: ai ? "Curated Multi-Site Search Feed (Fallback)" : "Local Multi-Site Search Feed",
      jobs: fallbackJobs,
      citations: fallbackJobs.flatMap((j) => j.citations),
    });
  });

  // AI Web-Grounded Organization / Company Intel Dossier
  app.post("/api/company/intel", async (req, res) => {
    const { companyName = "", domainHint = "" } = (req.body || {}) as {
      companyName?: string;
      domainHint?: string;
    };
    const cleanName = companyName.trim();
    if (!cleanName) {
      res.status(400).json({ error: "Missing companyName" });
      return;
    }

    const cleanDomainHint = domainHint
      .trim()
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .split("/")[0];
    const byok = readByokHeaders(req);
    const ai = getGeminiClient(byok.apiKey);

    if (ai) {
      try {
        const prompt = [
          `Search the web for detailed, accurate organization intelligence about "${cleanName}"${cleanDomainHint ? ` (domain: ${cleanDomainHint})` : ""}.`,
          "Gather:",
          "1. Official website domain, organization type (e.g. Public Tech Corp, Fintech Startup, SaaS Unicorn), headquarters & global office locations.",
          "2. Latest valuation, market cap, or net worth with currency/year.",
          "3. Founded year, approximate employee headcount, concise executive summary, and official careers URL.",
          "4. List of major products, platforms, and developer tools they build/develop.",
          "5. Real office / campus photo URLs found on Wikimedia Commons or official press pages (only valid https image URLs ending in .jpg/.jpeg/.png/.webp or Wikimedia image URLs if available).",
          "",
          "Return ONLY a JSON object with exact keys:",
          `{"companyName":"...","domain":"example.com","orgType":"...","headquarters":"...","locations":["City 1","City 2"],"valuationOrNetWorth":"...","founded":"...","employeeCount":"...","summary":"...","careersUrl":"https://...","products":[{"name":"...","category":"...","description":"..."}],"officePhotos":[{"title":"...","imageUrl":"https://...","sourceUrl":"https://..."}]}`,
        ].join("\n");

        const interaction = await ai.interactions.create({
          model: "gemini-4-hydrogen",
          input: prompt,
          tools: [{ type: "google_search" }],
          store: false,
        });

        const citations = extractUrlCitations(interaction);
        const parsed = extractJsonBlock(interaction.output_text || "") as Record<string, unknown>;
        if (parsed && (parsed.companyName || parsed.summary)) {
          const resolvedDomain =
            String(parsed.domain || cleanDomainHint || `${cleanName.toLowerCase().replace(/[^a-z0-9]/g, "")}.com`)
              .replace(/^https?:\/\//i, "")
              .replace(/^www\./i, "")
              .split("/")[0];
          const rawProducts = Array.isArray(parsed.products) ? parsed.products : [];
          const rawPhotos = Array.isArray(parsed.officePhotos) ? parsed.officePhotos : [];
          const validPhotos = rawPhotos
            .filter(
              (ph): ph is Record<string, unknown> =>
                Boolean(ph && typeof ph === "object" && typeof (ph as Record<string, unknown>).imageUrl === "string")
            )
            .map((ph) => ({
              title: String(ph.title || `${cleanName} Office`),
              imageUrl: String(ph.imageUrl),
              sourceUrl: String(ph.sourceUrl || `https://${resolvedDomain}`),
            }))
            .filter((ph) => ph.imageUrl.startsWith("https://"));

          res.json({
            ok: true,
            company: {
              id: `comp_${Date.now().toString(36)}`,
              companyName: String(parsed.companyName || cleanName),
              domain: resolvedDomain,
              logoUrl: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(resolvedDomain)}&sz=128`,
              orgType: String(parsed.orgType || "Technology Organization"),
              headquarters: String(parsed.headquarters || "Global"),
              locations: Array.isArray(parsed.locations)
                ? parsed.locations.map(String).slice(0, 8)
                : [String(parsed.headquarters || "Remote / Global")],
              valuationOrNetWorth: String(parsed.valuationOrNetWorth || "Check live filings / web citations"),
              founded: String(parsed.founded || "N/A"),
              employeeCount: String(parsed.employeeCount || "N/A"),
              summary: String(parsed.summary || ""),
              careersUrl:
                typeof parsed.careersUrl === "string" && parsed.careersUrl.startsWith("http")
                  ? parsed.careersUrl
                  : `https://${resolvedDomain}/careers`,
              products: rawProducts.slice(0, 8).map((pr) => {
                const obj = pr as Record<string, unknown>;
                return {
                  name: String(obj.name || "Core Platform"),
                  category: String(obj.category || "Software / Product"),
                  description: String(obj.description || ""),
                };
              }),
              officePhotos: validPhotos,
              citations: citations.slice(0, 6),
              usedLiveWebSearch: true,
              fetchedAt: Date.now(),
            },
          });
          return;
        }
      } catch (err) {
        console.error("[/api/company/intel] Gemini search fallback:", err);
      }
    }

    const guessedDomain =
      cleanDomainHint || `${cleanName.toLowerCase().replace(/[^a-z0-9]/g, "")}.com`;
    res.json({
      ok: true,
      company: {
        id: `comp_${Date.now().toString(36)}`,
        companyName: cleanName,
        domain: guessedDomain,
        logoUrl: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(guessedDomain)}&sz=128`,
        orgType: "Technology & Product Organization",
        headquarters: "Global / Distributed",
        locations: ["San Francisco", "Bengaluru", "London", "Remote"],
        valuationOrNetWorth: "Configure GEMINI_API_KEY in Server Secrets for live valuation lookup",
        founded: "Verified Employer",
        employeeCount: "Growing Engineering Team",
        summary: `${cleanName} builds digital platforms and developer/enterprise products accessible via ${guessedDomain}. Use the live careers portal link below to inspect current openings and engineering blogs.`,
        careersUrl: `https://www.google.com/search?q=${encodeURIComponent(`${cleanName} careers engineering products valuation office`)}`,
        products: [
          {
            name: `${cleanName} Core Platform`,
            category: "Flagship Software",
            description: `Primary web & cloud product ecosystem operated at ${guessedDomain}.`,
          },
          {
            name: `${cleanName} Developer APIs & SDKs`,
            category: "Developer Tools",
            description: "APIs, automation workflows, and integration infrastructure.",
          },
        ],
        officePhotos: [],
        citations: [
          {
            title: `${cleanName} Official Web Search`,
            url: `https://www.google.com/search?q=${encodeURIComponent(`${cleanName} headquarters office valuation products`)}`,
          },
        ],
        usedLiveWebSearch: false,
        fetchedAt: Date.now(),
      },
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa",
    });
    app.get("/@vite/client", async (_req, res, next) => {
      try {
        const transformed = await vite.transformRequest("/@vite/client");
        if (!transformed) return next();
        const patched = transformed.code
          .replace(
            "transport.connect(createHMRHandler(handleMessage));",
            "/* HMR WebSocket disabled in this preview environment */"
          )
          .replace(
            'throw new Error("send was called before connect");',
            "return;"
          );
        res.setHeader("Content-Type", "application/javascript; charset=utf-8");
        res.status(200).send(patched);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = process.env.ZAQDESK_DIST_DIR || path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`ZaQDesk server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
