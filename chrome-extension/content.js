(function () {
  if (window.__mecotabContentLoaded) return;
  window.__mecotabContentLoaded = true;

  const isTopFrame = window === window.top;
  let lastReportedUrl = "";

  function reportNavigated() {
    if (isTopFrame) return;
    const href = window.location.href;
    if (!href || href === lastReportedUrl || href === "about:blank") return;
    lastReportedUrl = href;
    try {
      window.parent.postMessage(
        {
          type: "NEXUS_NAVIGATED",
          url: href,
          title: document.title || window.location.hostname,
        },
        "*"
      );
    } catch {
      // Parent unavailable
    }
  }

  function showToast(text) {
    if (!isTopFrame) return;
    const existing = document.getElementById("mecotab-toast-host");
    if (existing) existing.remove();

    const host = document.createElement("div");
    host.id = "mecotab-toast-host";
    host.style.cssText =
      "position:fixed;bottom:20px;right:20px;z-index:2147483647;pointer-events:none;";
    const shadow = host.attachShadow({ mode: "open" });
    const box = document.createElement("div");
    box.textContent = text;
    box.style.cssText =
      "background:#111315;color:#F3F5F7;border:1.5px solid #C6F432;border-radius:999px;padding:10px 16px;font-family:system-ui,-apple-system,sans-serif;font-size:12px;font-weight:600;box-shadow:0 12px 30px rgba(0,0,0,0.35);max-width:360px;";
    shadow.appendChild(box);
    document.documentElement.appendChild(host);
    setTimeout(() => host.remove(), 3400);
  }

  function cleanHost(rawUrl) {
    try {
      return new URL(rawUrl).hostname.replace(/^www\./i, "").toLowerCase();
    } catch {
      return "";
    }
  }

  function normalizeText(str) {
    return String(str || "")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/[’']/g, "'")
      .replace(/[_-]+/g, " ")
      .replace(/[*:()\[\]{}?.,;!/\\|]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function splitPersonName(rawFullName) {
    const tokens = String(rawFullName || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (tokens.length === 0) {
      return { full: "", first: "", middle: "", last: "", initials: "" };
    }
    if (tokens.length === 1) {
      return {
        full: tokens[0],
        first: tokens[0],
        middle: "",
        last: "",
        initials: tokens[0][0].toUpperCase(),
      };
    }
    if (tokens.length === 2) {
      return {
        full: tokens.join(" "),
        first: tokens[0],
        middle: "",
        last: tokens[1],
        initials: (tokens[0][0] + tokens[1][0]).toUpperCase(),
      };
    }
    return {
      full: tokens.join(" "),
      first: tokens[0],
      middle: tokens.slice(1, -1).join(" "),
      last: tokens[tokens.length - 1],
      initials: tokens.map((t) => t[0].toUpperCase()).join(""),
    };
  }

  function isSearchLikeInput(el) {
    if (!el) return false;
    if (el.type === "search") return true;
    const role = String(el.getAttribute("role") || "").toLowerCase();
    if (role === "searchbox") return true;
    if (el.closest && el.closest('[role="search"], form[role="search"], .search-bar, .search-box')) {
      return true;
    }
    const hint = normalizeText(
      [
        el.name || "",
        el.id || "",
        el.placeholder || "",
        el.getAttribute("aria-label") || "",
        el.getAttribute("data-testid") || "",
      ].join(" ")
    );
    if (
      /\b(search|searchbox|find jobs|job search|filter|lookup|query|keyword|search role|search company|search location)\b/.test(
        hint
      )
    ) {
      return true;
    }
    return false;
  }

  function isElementVisible(el) {
    if (!el || el.disabled || el.readOnly) return false;
    if (el.type === "hidden") return false;
    if (isSearchLikeInput(el)) return false;
    try {
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
        return false;
      }
    } catch {
      // Keep element
    }
    return true;
  }

  function setNativeValue(el, value) {
    const tag = el.tagName;
    if (tag === "SELECT") {
      const target = String(value).trim().toLowerCase();
      const targetTokens = target.split(/\s+/).filter((t) => t.length > 1);
      let matched = null;
      for (const opt of Array.from(el.options)) {
        const optVal = String(opt.value || "").trim().toLowerCase();
        const optText = String(opt.textContent || "").trim().toLowerCase();
        if (optVal === target || optText === target) {
          matched = opt;
          break;
        }
      }
      if (!matched) {
        for (const opt of Array.from(el.options)) {
          const optText = String(opt.textContent || "").trim().toLowerCase();
          if (
            optText &&
            (optText.includes(target) ||
              (target.length > 2 && target.includes(optText)) ||
              (targetTokens.length > 0 && targetTokens.every((t) => optText.includes(t))))
          ) {
            matched = opt;
            break;
          }
        }
      }
      if (!matched) return false;
      el.value = matched.value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      el.style.outline = "2px solid #C6F432";
      el.style.outlineOffset = "1px";
      return true;
    }

    if (el.isContentEditable || el.getAttribute("role") === "textbox") {
      if (tag !== "INPUT" && tag !== "TEXTAREA") {
        el.focus();
        el.textContent = String(value);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        el.style.outline = "2px solid #C6F432";
        el.style.outlineOffset = "2px";
        return true;
      }
    }

    const proto =
      tag === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, "value");
    if (desc && desc.set) {
      desc.set.call(el, String(value));
    } else {
      el.value = String(value);
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
    el.style.outline = "2px solid #C6F432";
    el.style.outlineOffset = "1px";
    return true;
  }

  function extractShortText(node) {
    if (!node) return "";
    const txt = (node.innerText || node.textContent || "").replace(/\s+/g, " ").trim();
    return txt.length <= 120 ? txt : txt.slice(0, 120);
  }

  function findNearbyScreenLabel(el) {
    const pieces = [];
    // 1. Google Forms / ARIA listitem question heading
    const listItem = el.closest('[role="listitem"], [data-automation-id="formField"], .freebirdFormviewerComponentsQuestionBaseRoot, .form-group, .field, .input-group, .form-field, .mb-3, .mb-4');
    if (listItem) {
      const heading = listItem.querySelector('[role="heading"], .freebirdFormviewerComponentsQuestionBaseTitle, label, legend, h3, h4, h5, .label, .field-label');
      if (heading && !heading.contains(el)) {
        pieces.push(extractShortText(heading));
      }
    }

    // 2. Table row header (<th> or preceding <td>)
    const cell = el.closest("td");
    if (cell && cell.parentElement) {
      const th = cell.parentElement.querySelector("th");
      if (th) pieces.push(extractShortText(th));
      if (cell.previousElementSibling && cell.previousElementSibling.tagName === "TD") {
        pieces.push(extractShortText(cell.previousElementSibling));
      }
    }

    // 3. Direct previous sibling text (very common in custom div forms)
    let prev = el.previousElementSibling;
    let steps = 0;
    while (prev && steps < 2) {
      if (["LABEL", "SPAN", "DIV", "P", "H3", "H4", "STRONG"].includes(prev.tagName)) {
        const t = extractShortText(prev);
        if (t && t.length <= 70) {
          pieces.push(t);
          break;
        }
      }
      prev = prev.previousElementSibling;
      steps += 1;
    }

    // 4. Parent wrapper previous sibling (e.g. <div><label>Father's Name</label></div><div><input></div>)
    const parent = el.parentElement;
    if (parent && parent.previousElementSibling) {
      const tag = parent.previousElementSibling.tagName;
      if (["LABEL", "SPAN", "DIV", "P", "TH", "H3", "H4"].includes(tag)) {
        const t = extractShortText(parent.previousElementSibling);
        if (t && t.length <= 70) pieces.push(t);
      }
    }

    return pieces.filter(Boolean).join(" ");
  }

  function getFieldDescriptor(el) {
    let explicitLabel = "";
    if (el.id) {
      try {
        const lbl = document.querySelector('label[for="' + el.id.replace(/"/g, '\\"') + '"]');
        if (lbl) explicitLabel += " " + extractShortText(lbl);
      } catch {
        // Ignore invalid selector
      }
    }

    const labelledBy = el.getAttribute("aria-labelledby");
    if (labelledBy) {
      labelledBy
        .split(/\s+/)
        .map((id) => extractShortText(document.getElementById(id)))
        .forEach((txt) => {
          if (txt) explicitLabel += " " + txt;
        });
    }

    const describedBy = el.getAttribute("aria-describedby");
    let helperText = "";
    if (describedBy) {
      describedBy
        .split(/\s+/)
        .map((id) => extractShortText(document.getElementById(id)))
        .forEach((txt) => {
          if (txt) helperText += " " + txt;
        });
    }

    const parentLabel = el.closest("label");
    if (parentLabel) explicitLabel += " " + extractShortText(parentLabel);

    const fieldsetLegend = extractShortText(el.closest("fieldset")?.querySelector("legend"));
    const nearbyLabel = explicitLabel.trim() ? "" : findNearbyScreenLabel(el);

    const primaryLabel = (
      explicitLabel.trim() ||
      nearbyLabel.trim() ||
      el.getAttribute("aria-label") ||
      el.placeholder ||
      el.name ||
      el.id ||
      el.getAttribute("autocomplete") ||
      el.type ||
      "field"
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 48);

    const visibleLabelNorm = normalizeText(
      [explicitLabel, nearbyLabel, el.getAttribute("aria-label") || "", el.placeholder || ""].join(" ")
    );

    const meta = normalizeText(
      [
        explicitLabel,
        nearbyLabel,
        fieldsetLegend,
        helperText,
        el.name || "",
        el.id || "",
        el.placeholder || "",
        el.getAttribute("aria-label") || "",
        el.getAttribute("autocomplete") || "",
        el.getAttribute("data-testid") || "",
        el.getAttribute("data-qa") || "",
        el.getAttribute("data-automation-id") || "",
        el.getAttribute("data-field") || "",
      ].join(" ")
    );

    return { meta, visibleLabelNorm, displayName: primaryLabel };
  }

  /**
   * Determines WHO the field is asking about so Father's Name, Mother's Name,
   * Spouse's Name, Company Name, College Name, etc. NEVER get confused with Candidate's Name!
   */
  function detectFieldOwner(meta) {
    if (/\b(father|father's|fathers|papa|dad|s o|son of|d o|daughter of|c o)\b/.test(meta)) return "FATHER";
    if (/\b(mother|mother's|mothers|mama|mom)\b/.test(meta)) return "MOTHER";
    if (/\b(guardian|guardian's|parent|parent's)\b/.test(meta)) return "GUARDIAN";
    if (/\b(spouse|spouse's|husband|wife|partner)\b/.test(meta)) return "SPOUSE";
    if (/\b(emergency|nominee|next of kin)\b/.test(meta)) return "EMERGENCY";
    if (/\b(reference|referee|reporting manager|supervisor|mentor|recommender)\b/.test(meta)) return "REFERENCE";
    if (/\b(company|employer|organization|organisation|firm|business|startup|agency|client)\b/.test(meta)) {
      if (!/\b(why (this )?company|about company)\b/.test(meta)) return "COMPANY";
    }
    if (/\b(school|college|university|institute|institution|campus|academy|highschool|tenth|twelfth)\b/.test(meta)) {
      return "EDUCATION";
    }
    if (/\b(project|bank|account holder|branch|department|exam|course|degree|city|state|country|district|village|street|road|building|landmark|file|document)\b/.test(meta)) {
      return "OTHER_ENTITY";
    }
    return "CANDIDATE";
  }

  function collectInputsDeep(root) {
    const out = [];
    const seen = new Set();
    const walker = (node) => {
      if (!node || !node.querySelectorAll) return;
      node
        .querySelectorAll(
          'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select, [contenteditable="true"], [role="textbox"]'
        )
        .forEach((el) => {
          if (!seen.has(el)) {
            seen.add(el);
            out.push(el);
          }
        });
      node.querySelectorAll("*").forEach((el) => {
        if (el.shadowRoot) walker(el.shadowRoot);
      });
    };
    walker(root);
    return out;
  }

  function scoreKeywordMatch(meta, phrase) {
    const clean = normalizeText(phrase);
    if (!clean) return 0;
    if (meta === clean) return 220;
    const paddedMeta = ` ${meta} `;
    const paddedClean = ` ${clean} `;
    if (paddedMeta.includes(paddedClean)) return 140 + clean.length;
    if (clean.length >= 4 && meta.includes(clean)) return 110 + clean.length;
    const tokens = clean.split(/\s+/).filter((t) => t.length >= 2);
    if (tokens.length === 0) return 0;
    let hits = 0;
    for (const tk of tokens) {
      if (paddedMeta.includes(` ${tk} `) || (tk.length >= 4 && meta.includes(tk))) hits += 1;
    }
    if (hits === tokens.length) return 85 + hits * 8;
    if (tokens.length >= 2 && hits >= 2 && hits / tokens.length >= 0.65) return 55 + hits * 5;
    return 0;
  }

  function findMatchingSavedSignup(savedSignups, pageUrl) {
    if (!Array.isArray(savedSignups) || savedSignups.length === 0) return null;
    const pageHost = cleanHost(pageUrl);
    if (!pageHost) return null;

    for (const rec of savedSignups) {
      const recHost = cleanHost(rec.signupUrl || rec.domain || "");
      const recName = String(rec.platformName || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      if (
        recHost &&
        (pageHost === recHost ||
          pageHost.endsWith("." + recHost) ||
          recHost.endsWith("." + pageHost))
      ) {
        return rec;
      }
      if (recName && recName.length >= 3 && pageHost.replace(/\./g, "").includes(recName)) {
        return rec;
      }
    }
    return null;
  }

  /**
   * Matches explicit family/owner fields (Father's Name, Mother's Name, Father's Phone, etc.)
   * ONLY against saved overrides/customColumns that carry the same owner keyword.
   */
  function matchScopedOwnerValue(owner, meta, sources) {
    const ownerTokens = {
      FATHER: ["father", "papa", "dad"],
      MOTHER: ["mother", "mama", "mom"],
      GUARDIAN: ["guardian", "parent"],
      SPOUSE: ["spouse", "husband", "wife", "partner"],
      EMERGENCY: ["emergency", "nominee"],
      REFERENCE: ["reference", "referee", "supervisor", "manager"],
      COMPANY: ["company", "employer", "organization", "organisation"],
      EDUCATION: ["school", "college", "university", "institute"],
    }[owner];
    if (!ownerTokens) return "";

    const wantsPhone = /\b(phone|mobile|contact|number|tel|whatsapp|cell)\b/.test(meta);
    const wantsEmail = /\b(email|e mail|gmail|mail)\b/.test(meta);
    const wantsOccupation = /\b(occupation|job|profession|work|business)\b/.test(meta);
    const wantsIncome = /\b(income|salary|ctc)\b/.test(meta);

    let bestScore = 0;
    let bestVal = "";

    const checkPair = (rawKey, rawVal, bonus) => {
      const val = String(rawVal || "").trim();
      if (!val) return;
      const k = normalizeText(rawKey);
      if (!ownerTokens.some((ot) => k.includes(ot))) return;
      if (wantsPhone && !/\b(phone|mobile|contact|number|tel|whatsapp|cell)\b/.test(k)) return;
      if (wantsEmail && !/\b(email|e mail|gmail|mail)\b/.test(k)) return;
      if (wantsOccupation && !/\b(occupation|job|profession|work|business)\b/.test(k)) return;
      if (wantsIncome && !/\b(income|salary|ctc)\b/.test(k)) return;
      const sc = scoreKeywordMatch(meta, k) + bonus;
      if (sc > bestScore) {
        bestScore = sc;
        bestVal = val;
      }
    };

    if (sources.overrideFields) {
      for (const [k, v] of Object.entries(sources.overrideFields)) checkPair(k, v, 30);
    }
    if (Array.isArray(sources.customColumns)) {
      for (const c of sources.customColumns) checkPair(c.title || c.columnTitle, c.value, 20);
    }

    // Fallback for generic education field like "College" / "University"
    if (!bestVal && owner === "EDUCATION" && sources.fields?.educationSummary) {
      if (!wantsEmail && !wantsPhone && /\b(college|university|school|institute|institution)\b/.test(meta)) {
        return String(sources.fields.educationSummary).trim();
      }
    }

    return bestScore >= 60 ? bestVal : "";
  }

  function resolveFieldValue(el, descriptor, context) {
    const { meta, visibleLabelNorm } = descriptor;
    const {
      fields,
      customColumns,
      answerVault,
      overrideFields,
      loginCredentials,
      matchedSignup,
      includePassword,
    } = context;

    const isPassword = el.tagName === "INPUT" && el.type === "password";
    if (isPassword) {
      if (!includePassword) return "";
      if (loginCredentials?.password) return String(loginCredentials.password);
      if (overrideFields?.password) return String(overrideFields.password);
      return "";
    }

    const owner = detectFieldOwner(meta);

    // Non-candidate owners (Father, Mother, Guardian, Spouse, Emergency, Reference, Company, Education)
    // MUST NEVER receive candidate's own fullName / firstName / lastName / email / phone!
    if (owner !== "CANDIDATE" && owner !== "OTHER_ENTITY") {
      return matchScopedOwnerValue(owner, meta, { overrideFields, customColumns, fields });
    }

    // 1. Direct manual override key-value pairs from AI Agent Manual Form (highest priority)
    let bestScore = 0;
    let bestValue = "";

    if (overrideFields && typeof overrideFields === "object") {
      for (const [rawKey, rawVal] of Object.entries(overrideFields)) {
        const v = String(rawVal || "").trim();
        if (!v || rawKey.toLowerCase() === "password") continue;
        if (detectFieldOwner(normalizeText(rawKey)) !== "CANDIDATE") continue;
        const sc = scoreKeywordMatch(meta, rawKey);
        if (sc > bestScore) {
          bestScore = sc;
          bestValue = v;
        }
      }
      if (bestValue && bestScore >= 85) return bestValue;
    }

    // 2. Domain-matched saved login for email / username inputs
    const activeEmail = loginCredentials?.usernameOrEmail || matchedSignup?.emailOrGmail || "";
    const activeHandle = loginCredentials?.usernameOrEmail || matchedSignup?.usernameOrHandle || "";
    if (
      activeEmail &&
      (el.type === "email" ||
        el.getAttribute("autocomplete") === "email" ||
        el.getAttribute("autocomplete") === "username" ||
        meta.includes("login email") ||
        meta.includes("sign in") ||
        meta.includes("signin"))
    ) {
      return activeEmail;
    }
    if (
      activeHandle &&
      (/\b(username|user name|userid|user id)\b/.test(meta))
    ) {
      return activeHandle;
    }

    // 3. Saved Custom Columns (keyword-wise weighted match — candidate scope)
    if (Array.isArray(customColumns)) {
      for (const col of customColumns) {
        const title = String(col.title || col.columnTitle || "").trim();
        const colVal = String(col.value || "").trim();
        if (!title || !colVal) continue;
        const colOwner = detectFieldOwner(normalizeText(title));
        if (colOwner !== owner && colOwner !== "OTHER_ENTITY") continue;
        const sc = scoreKeywordMatch(meta, title) + 10;
        if (sc > bestScore) {
          bestScore = sc;
          bestValue = colVal;
        }
      }
      if (bestValue && bestScore >= 85) return bestValue;
    }

    // Skip generic candidate person-name fallbacks for non-person fields like City / State / Bank / Branch
    if (owner === "OTHER_ENTITY") {
      // Still allow exact address / city / state / country matches!
      if (/\b(city|town|district|state|province|country|pincode|pin code|zip|postal)\b/.test(meta)) {
        const locStr = String(fields.location || "").trim();
        if (/\b(city|town)\b/.test(meta) && locStr) return locStr.split(",")[0].trim();
        if (/\b(state|province)\b/.test(meta) && locStr.includes(",")) return locStr.split(",")[1].trim();
        if (/\b(country)\b/.test(meta) && locStr.split(",").length >= 3) return locStr.split(",").slice(-1)[0].trim();
      }
      return bestScore >= 85 ? bestValue : "";
    }

    // 4. Answer Vault pattern rules (ideal for application questions / textareas)
    if (Array.isArray(answerVault)) {
      for (const rule of answerVault) {
        const pattern = String(rule.questionPattern || rule.title || "").trim();
        const ans = String(rule.approvedAnswer || rule.value || "").trim();
        if (!pattern || !ans) continue;
        const sc = scoreKeywordMatch(meta, pattern);
        if (sc > bestScore && (el.tagName === "TEXTAREA" || el.isContentEditable || sc >= 110)) {
          bestScore = sc;
          bestValue = ans;
        }
      }
      if (bestValue && bestScore >= 85) return bestValue;
    }

    // 5. Intelligent Candidate Name Disambiguation (First / Middle / Last / Standalone "Name"!)
    const rawFullName = String(overrideFields?.["full name"] || fields.fullName || "").trim();
    const parsedName = splitPersonName(rawFullName);
    const explicitFirst = String(overrideFields?.["first name"] || fields.firstName || parsedName.first || "").trim();
    const explicitMiddle = String(overrideFields?.["middle name"] || fields.middleName || parsedName.middle || "").trim();
    const explicitLast = String(overrideFields?.["last name"] || fields.lastName || parsedName.last || "").trim();
    const ac = String(el.getAttribute("autocomplete") || "").toLowerCase();

    // Exact semantic name slot detection
    if (
      ac === "additional-name" ||
      /\b(middle name|middlename|mname|m name|middle initial|second name)\b/.test(meta)
    ) {
      return explicitMiddle;
    }
    if (
      ac === "given-name" ||
      /\b(first name|firstname|fname|f name|given name|forename)\b/.test(meta)
    ) {
      return explicitFirst;
    }
    if (
      ac === "family-name" ||
      /\b(last name|lastname|lname|l name|surname|family name|second surname)\b/.test(meta)
    ) {
      return explicitLast;
    }

    // Standalone "Name" / "Enter Name" / "Your Name" / "Full Name" / "Applicant" / "Candidate" / "Student Name"
    const isStandaloneNameLabel =
      /^(name|full name|your name|enter name|enter your name|applicant|applicant name|candidate|candidate name|student|student name|legal name|my name|person name|complete name|official name|user full name)$/.test(
        visibleLabelNorm
      );
    if (
      isStandaloneNameLabel ||
      ac === "name" ||
      /\b(full name|fullname|your name|candidate name|applicant name|student name|legal name|complete name|name of applicant|name of candidate|name of student)\b/.test(
        meta
      )
    ) {
      return rawFullName;
    }

    // Last-resort standalone "name" word inside meta (when NOT middle/first/last/user/file/company/father/mother)
    if (
      /\bname\b/.test(meta) &&
      !/\b(first|middle|last|sur|family|given|user|nick|display|file|domain|host|company|org|school|college|bank|father|mother|spouse|guardian|project|card|account)\b/.test(
        meta
      )
    ) {
      return rawFullName;
    }

    // 6. Standard Candidate Profile Alias Dictionary (Persona-Aware!)
    const persona = String(fields.autofillPersona || "ALL").toUpperCase();
    const githubUrl = String(fields.githubUrl || fields.github || "").trim();
    const linkedinUrl = String(fields.linkedinUrl || fields.linkedin || "").trim();
    const portfolioUrl = String(fields.portfolioUrl || fields.portfolio || "").trim();
    const preferredWebsite =
      persona === "DEVELOPER"
        ? portfolioUrl || githubUrl || linkedinUrl
        : persona === "PROFESSIONAL"
          ? linkedinUrl || portfolioUrl || githubUrl
          : portfolioUrl || linkedinUrl || githubUrl;
    const isRichField =
      el.tagName === "TEXTAREA" || el.isContentEditable || el.getAttribute("role") === "textbox";
    const preferredBio =
      persona === "DEVELOPER"
        ? [fields.headline || "Software Developer", fields.skillsCsv ? `Stack: ${fields.skillsCsv}` : "", fields.experienceSummary || fields.summary].filter(Boolean).join(" | ")
        : persona === "STUDENT"
          ? [fields.educationSummary, fields.skillsCsv ? `Skills: ${fields.skillsCsv}` : "", fields.summary].filter(Boolean).join(" | ")
          : persona === "PROFESSIONAL"
            ? [fields.experienceSummary || fields.summary, fields.skillsCsv ? `Core Skills: ${fields.skillsCsv}` : ""].filter(Boolean).join(" | ")
            : fields.summary || "";

    const aliases = [
      { keys: ["email", "e mail", "gmail", "mail address", "email address", "email id"], val: fields.email || activeEmail, exactBonus: el.type === "email" || ac === "email" ? 90 : 0 },
      { keys: ["phone", "mobile", "telephone", "contact number", "phone number", "mobile number", "whatsapp", "cell"], val: fields.phone || "", exactBonus: el.type === "tel" || ac === "tel" ? 90 : 0 },
      { keys: ["linkedin", "linked in", "linkedin url", "linkedin profile"], val: linkedinUrl },
      { keys: ["github", "git hub", "github url", "github profile"], val: githubUrl },
      { keys: ["portfolio", "personal website", "personal site", "website", "blog url", "portfolio url", "profile url", "link"], val: preferredWebsite },
      { keys: ["username", "user name", "handle", "login id", "login"], val: activeHandle || fields.githubHandle || fields.handle || fields.email || "" },
      { keys: ["location", "current city", "city", "address", "current location", "residence", "hometown"], val: fields.location || "" },
      { keys: ["headline", "current title", "job title", "designation", "current role", "title"], val: fields.headline || "" },
      { keys: ["skills", "tech stack", "technologies", "expertise", "key skills", "technical skills"], val: fields.skillsCsv || "" },
      { keys: ["education", "qualification", "academic background", "degree"], val: fields.educationSummary || "" },
      { keys: ["experience", "work history", "background", "previous role", "work experience"], val: fields.experienceSummary || "" },
      {
        keys: ["cover letter", "cover note", "why should we hire", "why this company", "about yourself", "tell us about", "summary", "bio", "additional information", "message"],
        val: isRichField ? preferredBio : "",
      },
    ];

    for (const entry of aliases) {
      if (!entry.val) continue;
      let sc = entry.exactBonus || 0;
      for (const k of entry.keys) {
        sc = Math.max(sc, scoreKeywordMatch(meta, k));
      }
      if (sc > bestScore && sc >= 85) {
        bestScore = sc;
        bestValue = String(entry.val);
      }
    }

    return bestValue;
  }

  function findSubmitButton() {
    const candidates = Array.from(
      document.querySelectorAll('button[type="submit"], input[type="submit"], form button')
    ).filter((btn) => {
      if (btn.disabled) return false;
      const txt = (
        (btn.textContent || btn.value || "") +
        " " +
        (btn.getAttribute("aria-label") || "")
      ).toLowerCase();
      return /sign\s*in|log\s*in|login|submit|continue|next|apply/.test(txt);
    });
    return candidates[0] || document.querySelector('button[type="submit"], input[type="submit"]');
  }

  function applyAutofillValues(options) {
    const fields = options.fields || {};
    const customColumns = Array.isArray(options.customColumns) ? options.customColumns : [];
    const answerVault = Array.isArray(options.answerVault) ? options.answerVault : [];
    const savedSignups = Array.isArray(options.savedSignups) ? options.savedSignups : [];
    const overrideFields =
      options.overrideFields && typeof options.overrideFields === "object"
        ? options.overrideFields
        : null;
    const includePassword = Boolean(options.includePassword);
    const submitForm = Boolean(options.submitForm);
    const loginCredentials = options.loginCredentials || null;

    const matchedSignup = findMatchingSavedSignup(savedSignups, window.location.href);
    const inputs = collectInputsDeep(document);
    let filledCount = 0;
    const filledFields = [];

    inputs.forEach((el) => {
      if (!isElementVisible(el)) return;
      const descriptor = getFieldDescriptor(el);
      const val = resolveFieldValue(el, descriptor, {
        fields,
        customColumns,
        answerVault,
        overrideFields,
        loginCredentials,
        matchedSignup,
        includePassword,
      });

      if (val && setNativeValue(el, val)) {
        filledCount += 1;
        if (filledFields.length < 20) filledFields.push(descriptor.displayName);
      }
    });

    let submitted = false;
    const btn = findSubmitButton();
    if (btn && filledCount > 0) {
      btn.style.outline = "2px solid #C6F432";
      btn.style.outlineOffset = "2px";
      if (submitForm) {
        setTimeout(() => btn.click(), 120);
        submitted = true;
      }
    }

    return {
      filledCount,
      filledFields,
      matchedLogin: matchedSignup
        ? matchedSignup.platformName || matchedSignup.emailOrGmail || ""
        : "",
      submitted,
      url: window.location.href,
      title: document.title || window.location.hostname,
    };
  }

  async function runAutofillFromStorage(extraOptions) {
    const data = await chrome.storage.local.get(["zaqdesk_autofill_profile"]);
    const profile = data.zaqdesk_autofill_profile || {};
    const extra = extraOptions || {};
    const hasOverrides = extra.overrideFields && Object.keys(extra.overrideFields).length > 0;
    const hasLoginCreds =
      extra.loginCredentials &&
      (extra.loginCredentials.usernameOrEmail || extra.loginCredentials.password);

    if (!profile.email && !profile.fullName && !hasOverrides && !hasLoginCreds) {
      showToast("Open MecoTab once to sync your Candidate Profile first.");
      return { filledCount: 0, filledFields: [], matchedLogin: "", submitted: false };
    }

    const effectiveProfile = extra.autofillPersona
      ? { ...profile, autofillPersona: extra.autofillPersona }
      : profile;

    const result = applyAutofillValues({
      fields: effectiveProfile,
      customColumns:
        Array.isArray(extra.customColumns) && extra.customColumns.length > 0
          ? extra.customColumns
          : Array.isArray(profile.customColumns)
          ? profile.customColumns
          : [],
      answerVault:
        Array.isArray(extra.answerVault) && extra.answerVault.length > 0
          ? extra.answerVault
          : Array.isArray(profile.answerVault)
          ? profile.answerVault
          : [],
      savedSignups: Array.isArray(profile.savedSignups) ? profile.savedSignups : [],
      overrideFields: extra.overrideFields || null,
      loginCredentials: extra.loginCredentials || null,
      includePassword: Boolean(extra.includePassword),
      submitForm: Boolean(extra.submitForm),
    });

    if (result.filledCount > 0 || isTopFrame) {
      if (result.filledCount > 0) {
        showToast(
          `MecoTab filled ${result.filledCount} field${result.filledCount === 1 ? "" : "s"}${
            result.submitted ? " & submitting" : ""
          }!`
        );
      }
    }
    return result;
  }

  function inspectUnfilledFields() {
    const inputs = collectInputsDeep(document);
    const out = [];
    let counter = 0;
    inputs.forEach((el) => {
      if (!isElementVisible(el)) return;
      if (el.type === "password" || el.type === "hidden" || el.type === "file") return;
      if (el.disabled || el.readOnly) return;
      const curVal =
        el.isContentEditable || el.getAttribute("role") === "textbox"
          ? (el.textContent || "").trim()
          : String(el.value || "").trim();
      if (curVal && el.tagName !== "SELECT") return;
      if (isSearchLikeInput(el)) return;

      const descriptor = getFieldDescriptor(el);
      const fid = el.getAttribute("data-mecotab-fid") || `mf_${counter++}_${Math.random().toString(36).slice(2, 5)}`;
      el.setAttribute("data-mecotab-fid", fid);

      const entry = {
        id: fid,
        label: descriptor.displayName || descriptor.visibleLabel || "",
        type: el.tagName === "SELECT" ? "select" : el.tagName === "TEXTAREA" ? "textarea" : el.type || "text",
        placeholder: el.getAttribute("placeholder") || "",
      };
      if (el.tagName === "SELECT") {
        entry.options = Array.from(el.options || [])
          .map((o) => (o.textContent || o.value || "").trim())
          .filter(Boolean)
          .slice(0, 25);
      }
      if (entry.label || entry.placeholder) {
        out.push(entry);
      }
      if (out.length >= 30) return;
    });
    return out;
  }

  function applyFieldMapById(mapping) {
    if (!mapping || typeof mapping !== "object") {
      return { filledCount: 0, filledFields: [] };
    }
    let filledCount = 0;
    const filledFields = [];
    for (const [fid, rawVal] of Object.entries(mapping)) {
      if (!rawVal) continue;
      const el = document.querySelector(`[data-mecotab-fid="${CSS.escape(fid)}"]`);
      if (!el || !isElementVisible(el)) continue;
      if (setNativeValue(el, String(rawVal))) {
        filledCount += 1;
        const d = getFieldDescriptor(el);
        filledFields.push(d.displayName || fid);
      }
    }
    if (filledCount > 0) {
      showToast(`AI Smart-Fill filled ${filledCount} extra field${filledCount === 1 ? "" : "s"}!`);
    }
    return { filledCount, filledFields };
  }

  // Expose synchronous/async hooks for chrome.scripting.executeScript across all frames
  try {
    window.__mecotabRunAutofill = (opts) => runAutofillFromStorage(opts || {});
    window.__mecotabInspectFields = () => inspectUnfilledFields();
    window.__mecotabApplyFieldMap = (mapping) => applyFieldMapById(mapping);
  } catch {
    // Ignore read-only window edge cases
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg.type !== "string") return false;
    if (
      msg.type === "MECOTAB_AUTOFILL_NOW" ||
      msg.type === "ZAQDESK_AUTOFILL_NOW" ||
      msg.type === "MECOTAB_AGENT_AUTOFILL"
    ) {
      runAutofillFromStorage(msg.type === "MECOTAB_AGENT_AUTOFILL" ? msg : {}).then((res) =>
        sendResponse(res)
      );
      return true;
    }
    if (msg.type === "MECOTAB_INSPECT_FIELDS") {
      sendResponse({ ok: true, fields: inspectUnfilledFields() });
      return false;
    }
    if (msg.type === "MECOTAB_APPLY_FIELD_MAP") {
      sendResponse({ ok: true, ...applyFieldMapById(msg.mapping) });
      return false;
    }
    return false;
  });

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || typeof data.type !== "string") return;

    if (data.type === "NEXUS_AUTOFILL" || data.type === "MECOTAB_AGENT_AUTOFILL") {
      const result = applyAutofillValues({
        fields: data.fields || {},
        customColumns: Array.isArray(data.columns)
          ? data.columns
          : Array.isArray(data.customColumns)
          ? data.customColumns
          : [],
        answerVault: Array.isArray(data.answerVault) ? data.answerVault : [],
        savedSignups: Array.isArray(data.savedSignups) ? data.savedSignups : [],
        overrideFields: data.overrideFields || null,
        loginCredentials: data.loginCredentials || null,
        includePassword: Boolean(data.includePassword),
        submitForm: Boolean(data.submitForm),
      });
      if (!isTopFrame) {
        window.parent.postMessage(
          { type: "NEXUS_AUTOFILL_RESULT", requestId: data.requestId || "", ...result },
          "*"
        );
      }
    } else if (data.type === "NEXUS_SCAN_SIGNUP" && !isTopFrame) {
      let email = "";
      let handle = "";
      collectInputsDeep(document).forEach((inp) => {
        if (inp.tagName !== "INPUT") return;
        const { meta } = getFieldDescriptor(inp);
        if (!email && inp.value && (inp.type === "email" || meta.includes("email"))) {
          email = inp.value;
        } else if (
          !handle &&
          inp.value &&
          (meta.includes("user") || meta.includes("handle") || meta.includes("name"))
        ) {
          handle = inp.value;
        }
      });
      window.parent.postMessage(
        {
          type: "NEXUS_DETECTED_SIGNUP",
          email,
          handle,
          url: window.location.href,
          title: document.title,
        },
        "*"
      );
    } else if (data.type === "NEXUS_GET_READER_TEXT" && !isTopFrame) {
      const rawText = (document.body?.innerText || "").replace(/\n{3,}/g, "\n\n").trim();
      window.parent.postMessage(
        {
          type: "NEXUS_READER_TEXT_RESULT",
          title: document.title || window.location.hostname,
          url: window.location.href,
          text: rawText.slice(0, 18000),
        },
        "*"
      );
    }
  });

  if (!isTopFrame) {
    reportNavigated();
    window.addEventListener("popstate", reportNavigated);
    window.addEventListener("hashchange", reportNavigated);

    try {
      const origPush = history.pushState.bind(history);
      history.pushState = function (...args) {
        const ret = origPush(...args);
        setTimeout(reportNavigated, 50);
        return ret;
      };
      const origReplace = history.replaceState.bind(history);
      history.replaceState = function (...args) {
        const ret = origReplace(...args);
        setTimeout(reportNavigated, 50);
        return ret;
      };
    } catch {
      // History API immutable in strict frames
    }

    document.addEventListener("click", () => setTimeout(reportNavigated, 120), true);
    setInterval(reportNavigated, 1500);

    document.addEventListener(
      "submit",
      (e) => {
        const form = e.target;
        if (!form || !form.querySelectorAll) return;
        let email = "";
        let handle = "";
        form.querySelectorAll("input").forEach((inp) => {
          const { meta } = getFieldDescriptor(inp);
          if (!email && (inp.type === "email" || meta.includes("email"))) {
            email = inp.value || "";
          } else if (
            !handle &&
            (meta.includes("user") || meta.includes("handle") || meta.includes("login"))
          ) {
            handle = inp.value || "";
          }
        });
        if (email || handle) {
          window.parent.postMessage(
            {
              type: "NEXUS_DETECTED_SIGNUP",
              email,
              handle,
              url: window.location.href,
              title: document.title,
            },
            "*"
          );
        }
      },
      true
    );
  }
})();
