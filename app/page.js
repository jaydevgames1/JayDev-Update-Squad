"use client";
import { useState, useEffect, useRef, useCallback } from "react";

export default function CampaignManager() {
  // ── Credentials ──
  const [apiKey, setApiKey] = useState("");
  const [jwtSecret, setJwtSecret] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [showJwtSecret, setShowJwtSecret] = useState(false);

  // ── Contacts ──
  const [contacts, setContacts] = useState([]);
  const [selectedContacts, setSelectedContacts] = useState(new Set());

  // ── Templates ──
  const [templates, setTemplates] = useState([]);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [htmlContent, setHtmlContent] = useState("");
  const [viewMode, setViewMode] = useState("preview"); // 'preview' | 'html'

  // ── Email Config ──
  const [emailSubject, setEmailSubject] = useState(
    "Big News is Here! – JayDev Games",
  );

  // ── Campaign State ──
  const [campaignStatus, setCampaignStatus] = useState("idle"); // idle | running | paused | finished | terminated
  const [campaignStats, setCampaignStats] = useState({
    total: 0,
    sent: 0,
    failed: 0,
    current: 0,
  });
  const [logs, setLogs] = useState([
    { type: "info", text: "[SYSTEM] Console active. Ready for campaign..." },
  ]);

  // ── Refs ──
  const campaignRef = useRef({
    running: false,
    paused: false,
    queue: [],
    idx: 0,
    stats: {},
    subject: "",
    html: "",
    apiKey: "",
    jwtSecret: "",
  });
  const timerRef = useRef(null);
  const logsEndRef = useRef(null);
  const processNextRef = useRef(null);
  const iframeRef = useRef(null);
  const htmlEditorRef = useRef(null);
  const lineNumbersRef = useRef(null);

  // ── Logger ──
  const log = useCallback((text, type = "info") => {
    const time = new Date().toLocaleTimeString();
    setLogs((prev) => [...prev, { type, text: `[${time}] ${text}` }]);
  }, []);

  // Auto-scroll terminal
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  // ── Load from localStorage & fetch templates ──
  useEffect(() => {
    setApiKey(localStorage.getItem("jd-api-key") || "");
    setJwtSecret(localStorage.getItem("jd-jwt-secret") || "");
    setEmailSubject(
      localStorage.getItem("jd-subject") || "Big News is Here! – JayDev Games",
    );

    fetch("/api/templates")
      .then((r) => r.json())
      .then((d) => setTemplates(d.templates || []));
  }, []);

  // ── Persist ──
  const saveApiKey = (v) => {
    setApiKey(v);
    localStorage.setItem("jd-api-key", v);
  };
  const saveJwtSecret = (v) => {
    setJwtSecret(v);
    localStorage.setItem("jd-jwt-secret", v);
  };
  const saveSubject = (v) => {
    setEmailSubject(v);
    localStorage.setItem("jd-subject", v);
  };

  // ── Preview iframe update ──
  useEffect(() => {
    if (viewMode === "preview" && iframeRef.current && htmlContent) {
      const doc =
        iframeRef.current.contentDocument ||
        iframeRef.current.contentWindow.document;
      doc.open();
      doc.write(
        htmlContent.replace(
          /\{\{UNSUBSCRIBE_URL\}\}/g,
          "https://jaydev.games/unsubscribe?token=PREVIEW",
        ),
      );
      doc.close();
    }
  }, [viewMode, htmlContent]);

  // ── Load Template ──
  const loadTemplate = async (id) => {
    setSelectedTemplate(id);
    try {
      const res = await fetch(`/api/templates/${id}`);
      const data = await res.json();
      if (data.html) {
        setHtmlContent(data.html);
        setViewMode("preview");
        log(`Template ${id} loaded.`, "success");
      }
    } catch (err) {
      log(`Failed to load template: ${err.message}`, "error");
    }
  };

  const fetchContacts = async () => {
    if (!apiKey) {
      alert("Enter your Resend API Key first!");
      return;
    }
    log("Fetching global contacts from Resend...");
    try {
      const res = await fetch("/api/resend/contacts", {
        headers: { "x-api-key": apiKey },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || JSON.stringify(data));

      const list = data.data || [];
      if (list.length === 0) {
        log("No contacts found. Loading demo contacts.", "warning");
        loadDemoContacts();
        return;
      }

      setContacts(list);
      setSelectedContacts(
        new Set(list.filter((c) => !c.unsubscribed).map((c) => c.email)),
      );
      log(`Loaded ${list.length} contact(s).`, "success");
    } catch (err) {
      log(`Contacts fetch failed: ${err.message}`, "error");
    }
  };

  const loadDemoContacts = () => {
    const demo = [
      { id: "1", email: "tester.jaydev@gmail.com", unsubscribed: false },
      { id: "2", email: "gamer.legend@outlook.com", unsubscribed: false },
      { id: "3", email: "opted.out.guy@domain.com", unsubscribed: true },
      { id: "4", email: "indie.developer@protonmail.com", unsubscribed: false },
    ];
    setContacts(demo);
    setSelectedContacts(
      new Set(demo.filter((c) => !c.unsubscribed).map((c) => c.email)),
    );
    log("Demo contacts loaded.", "info");
  };

  const toggleContact = (email, disabled) => {
    if (disabled) return;
    setSelectedContacts((prev) => {
      const next = new Set(prev);
      if (next.has(email)) next.delete(email);
      else next.add(email);
      return next;
    });
  };

  const toggleAll = (checked) => {
    if (checked)
      setSelectedContacts(
        new Set(contacts.filter((c) => !c.unsubscribed).map((c) => c.email)),
      );
    else setSelectedContacts(new Set());
  };

  // ── Campaign ──
  const processNext = useCallback(async () => {
    const c = campaignRef.current;
    if (!c.running || c.paused) return;

    if (c.idx >= c.queue.length) {
      c.running = false;
      setCampaignStatus("finished");
      log(
        `[COMPLETE] Done! Sent: ${c.stats.sent} | Failed: ${c.stats.failed}`,
        "success",
      );
      return;
    }

    const email = c.queue[c.idx];
    log(`[${c.idx + 1}/${c.queue.length}] Sending to ${email}...`);

    try {
      const res = await fetch("/api/resend/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          subject: c.subject,
          html: c.html,
          apiKey: c.apiKey,
          jwtSecret: c.jwtSecret,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg =
          data.error?.message || data.error?.name || JSON.stringify(data.error);
        throw new Error(`HTTP ${res.status} — ${msg}`);
      }
      c.stats.sent++;
      log(`[SUCCESS] Sent to ${email} (ID: ${data.id})`, "success");
    } catch (err) {
      c.stats.failed++;
      log(`[FAILED] ${email}: ${err.message}`, "error");
    }

    c.idx++;
    setCampaignStats({
      total: c.queue.length,
      sent: c.stats.sent,
      failed: c.stats.failed,
      current: c.idx,
    });
    timerRef.current = setTimeout(() => processNextRef.current(), 600);
  }, [log]);

  processNextRef.current = processNext;

  const startCampaign = async () => {
    // Resume if paused
    if (campaignStatus === "paused") {
      campaignRef.current.paused = false;
      setCampaignStatus("running");
      log("Campaign resumed.", "success");
      processNextRef.current();
      return;
    }

    const queue = Array.from(selectedContacts);
    if (queue.length === 0) {
      alert("Select at least one recipient!");
      return;
    }
    if (!apiKey) {
      alert("Enter your Resend API Key!");
      return;
    }
    if (!htmlContent) {
      alert("Load a template first!");
      return;
    }
    if (!emailSubject.trim()) {
      alert("Enter an email subject!");
      return;
    }

    if (
      !confirm(
        `Send to ${queue.length} recipient(s)?\n\nRate: ~1.6 emails/sec (600ms gap)\n\nProceed?`,
      )
    )
      return;

    campaignRef.current = {
      running: true,
      paused: false,
      queue,
      idx: 0,
      stats: { total: queue.length, sent: 0, failed: 0 },
      subject: emailSubject,
      html: htmlContent,
      apiKey,
      jwtSecret,
    };

    setCampaignStatus("running");
    setCampaignStats({ total: queue.length, sent: 0, failed: 0, current: 0 });
    log(
      `[START] Initiating campaign to ${queue.length} player(s)...`,
      "success",
    );
    processNextRef.current();
  };

  const pauseCampaign = () => {
    campaignRef.current.paused = true;
    clearTimeout(timerRef.current);
    setCampaignStatus("paused");
    log("[PAUSE] Campaign paused safely.", "warning");
  };

  const cancelCampaign = () => {
    if (!confirm("Terminate campaign? Sent emails cannot be recalled.")) return;
    campaignRef.current.running = false;
    clearTimeout(timerRef.current);
    setCampaignStatus("terminated");
    log("[CANCEL] Campaign terminated by user.", "error");
  };

  // ── Derived ──
  const progress =
    campaignStats.total > 0
      ? Math.round((campaignStats.current / campaignStats.total) * 100)
      : 0;
  const activeCount = contacts.filter((c) => !c.unsubscribed).length;
  const allChecked =
    contacts.length > 0 && selectedContacts.size === activeCount;

  const statusBadgeClass =
    {
      idle: "badge pink",
      running: "badge lime",
      paused: "badge blue",
      finished: "badge lime",
      terminated: "badge red",
    }[campaignStatus] || "badge pink";

  const statusLabel =
    {
      idle: "Idle",
      running: "Sending",
      paused: "Paused",
      finished: "Finished",
      terminated: "Terminated",
    }[campaignStatus] || "Idle";

  return (
    <div className="app-container">
      {/* ── HEADER ── */}
      <header>
        <div className="logo-container">
          <div className="logo-icon">✉</div>
          <div className="logo-text">JayDev Games Campaign Manager</div>
        </div>
        <span className="badge lime">v2.0 Next.js</span>
      </header>

      <div className="grid-main">
        {/* ── LEFT PANEL ── */}
        <div>
          {/* 1. CREDENTIALS */}
          <div className="neobrutal-card">
            <div className="section-title">
              <span>Connection & Auth</span>
              <span className="badge blue">Credentials</span>
            </div>

            <div className="form-group">
              <label>Resend API Key</label>
              <div className="input-wrapper">
                <input
                  type={showApiKey ? "text" : "password"}
                  value={apiKey}
                  onChange={(e) => saveApiKey(e.target.value)}
                  placeholder="re_xxxxxxxxxxxxxxxxxxxxxx"
                />
                <button
                  className="input-toggle-btn"
                  onClick={() => setShowApiKey((v) => !v)}
                >
                  <span
                    className="material-symbols-sharp"
                    style={{ fontSize: "20px" }}
                  >
                    {showApiKey ? "visibility_off" : "visibility"}
                  </span>
                </button>
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>JWT Secret (for Unsubscribe Signing)</label>
              <div className="input-wrapper">
                <input
                  type={showJwtSecret ? "text" : "password"}
                  value={jwtSecret}
                  onChange={(e) => saveJwtSecret(e.target.value)}
                  placeholder="Your JWT Secret Key"
                />
                <button
                  className="input-toggle-btn"
                  onClick={() => setShowJwtSecret((v) => !v)}
                >
                  <span
                    className="material-symbols-sharp"
                    style={{ fontSize: "20px" }}
                  >
                    {showJwtSecret ? "visibility_off" : "visibility"}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* 2. CONTACTS */}
          <div className="neobrutal-card">
            <div className="section-title">
              <span>Recipient Contacts</span>
              <button
                className="neobrutal-btn lime"
                style={{
                  fontSize: "11px",
                  padding: "6px 12px",
                  borderWidth: "2px",
                  boxShadow: "2px 2px 0 0 #000",
                }}
                onClick={fetchContacts}
              >
                Fetch Contacts
              </button>
            </div>

            <div className="contacts-table-container">
              <table className="contacts-table">
                <thead>
                  <tr>
                    <th className="checkbox-cell">
                      <input
                        type="checkbox"
                        checked={allChecked}
                        onChange={(e) => toggleAll(e.target.checked)}
                      />
                    </th>
                    <th>Recipient Email</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {contacts.length === 0 ? (
                    <tr>
                      <td
                        colSpan={3}
                        style={{
                          textAlign: "center",
                          padding: "24px",
                          color: "var(--color-outline)",
                        }}
                      >
                        Click "Fetch Contacts" to load Resend subscribers
                      </td>
                    </tr>
                  ) : (
                    contacts.map((c) => (
                      <tr
                        key={c.id}
                        className={c.unsubscribed ? "suppressed" : ""}
                      >
                        <td className="checkbox-cell">
                          <input
                            type="checkbox"
                            disabled={c.unsubscribed}
                            checked={selectedContacts.has(c.email)}
                            onChange={() =>
                              toggleContact(c.email, c.unsubscribed)
                            }
                          />
                        </td>
                        <td>
                          <strong>{c.email}</strong>
                        </td>
                        <td>
                          <span
                            className={
                              c.unsubscribed ? "badge red" : "badge lime"
                            }
                          >
                            {c.unsubscribed ? "Unsubscribed" : "Active"}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div
              style={{
                fontSize: "11px",
                fontWeight: 700,
                textTransform: "uppercase",
                color: "var(--color-outline)",
                textAlign: "right",
              }}
            >
              Selected: {selectedContacts.size} / Total: {contacts.length}
            </div>
          </div>

          {/* 3. CAMPAIGN EXECUTION */}
          <div className="neobrutal-card">
            <div className="section-title">
              <span>Campaign Execution</span>
              <span className={statusBadgeClass}>{statusLabel}</span>
            </div>

            <div className="row-grid-2">
              <button
                className="neobrutal-btn lime"
                onClick={startCampaign}
                disabled={campaignStatus === "running"}
              >
                <span className="material-symbols-sharp">
                  {campaignStatus === "paused" ? "play_arrow" : "send"}
                </span>
                {campaignStatus === "paused" ? "Resume" : "Send Campaign"}
              </button>
              <button
                className="neobrutal-btn secondary"
                onClick={pauseCampaign}
                disabled={campaignStatus !== "running"}
              >
                <span className="material-symbols-sharp">pause</span> Pause
              </button>
            </div>

            <button
              className="neobrutal-btn danger"
              onClick={cancelCampaign}
              style={{ width: "100%", marginTop: "12px" }}
              disabled={
                campaignStatus !== "running" && campaignStatus !== "paused"
              }
            >
              <span className="material-symbols-sharp">stop</span> Terminate
              Campaign
            </button>

            <div className="progress-bar-wrapper">
              <div
                className="progress-bar-fill"
                style={{ width: `${progress}%` }}
              />
              <div className="progress-text">{progress}% Completed</div>
            </div>

            <div className="stats-summary">
              <div className="stat-box total">
                Total<span>{campaignStats.total}</span>
              </div>
              <div className="stat-box pending">
                Queue
                <span>
                  {Math.max(0, campaignStats.total - campaignStats.current)}
                </span>
              </div>
              <div className="stat-box sent">
                Sent<span>{campaignStats.sent}</span>
              </div>
              <div className="stat-box failed">
                Failed<span>{campaignStats.failed}</span>
              </div>
            </div>

            <div className="terminal-container">
              {logs.map((l, i) => (
                <div key={i} className={`terminal-line ${l.type}`}>
                  {l.text}
                </div>
              ))}
              <div ref={logsEndRef} />
            </div>
          </div>
        </div>

        {/* ── RIGHT PANEL ── */}
        <div className="neobrutal-card" style={{ marginBottom: 0 }}>
          <div className="section-title">
            <span>Email Template</span>
            <span className="badge blue">File-Based</span>
          </div>

          {/* Subject */}
          <div className="form-group">
            <label>Email Subject Line</label>
            <input
              type="text"
              value={emailSubject}
              onChange={(e) => saveSubject(e.target.value)}
              placeholder="Your email subject..."
            />
          </div>

          {/* Template Selector */}
          <div className="form-group">
            <label>Select Template</label>
            {templates.length === 0 ? (
              <p
                style={{
                  fontSize: "13px",
                  color: "var(--color-outline)",
                  padding: "8px 0",
                }}
              >
                No templates found. Add HTML files to the{" "}
                <code
                  style={{
                    fontFamily: "Fira Code, monospace",
                    fontSize: "12px",
                  }}
                >
                  templates/
                </code>{" "}
                folder (e.g.{" "}
                <code
                  style={{
                    fontFamily: "Fira Code, monospace",
                    fontSize: "12px",
                  }}
                >
                  1-my-email.html
                </code>
                ).
              </p>
            ) : (
              <div className="template-grid">
                {templates.map((t) => (
                  <button
                    key={t.id}
                    className={`template-btn${selectedTemplate === t.id ? " selected" : ""}`}
                    onClick={() => loadTemplate(t.id)}
                  >
                    <span className="tpl-num">{t.id}</span>
                    <span className="tpl-name">{t.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* View Mode Buttons */}
          <div className="mode-btns">
            <button
              className={`neobrutal-btn${viewMode === "preview" ? " active-mode" : " secondary"}`}
              style={{ padding: "10px 20px", fontSize: "13px" }}
              onClick={() => setViewMode("preview")}
              disabled={!htmlContent}
            >
              <span
                className="material-symbols-sharp"
                style={{ fontSize: "18px" }}
              >
                visibility
              </span>
              Preview
            </button>
            <button
              className={`neobrutal-btn${viewMode === "html" ? " active-mode" : " secondary"}`}
              style={{ padding: "10px 20px", fontSize: "13px" }}
              onClick={() => setViewMode("html")}
              disabled={!htmlContent}
            >
              <span
                className="material-symbols-sharp"
                style={{ fontSize: "18px" }}
              >
                code
              </span>
              HTML
            </button>
          </div>

          {/* Preview / HTML Editor */}
          {!htmlContent ? (
            <div
              style={{
                border: "var(--border-thick)",
                minHeight: "560px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "#f9f9f9",
                color: "var(--color-outline)",
                fontSize: "14px",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.05em",
              }}
            >
              ← Select a template to begin
            </div>
          ) : viewMode === "preview" ? (
            <div className="preview-frame-wrapper">
              <iframe
                ref={iframeRef}
                className="preview-frame"
                title="Email Preview"
              />
            </div>
          ) : (
            <div className="html-editor-container">
              <div className="html-editor-line-numbers" ref={lineNumbersRef}>
                {htmlContent.split("\n").map((_, i) => (
                  <div key={i} className="line-number">
                    {i + 1}
                  </div>
                ))}
              </div>
              <textarea
                ref={htmlEditorRef}
                className="html-editor"
                value={htmlContent}
                onChange={(e) => setHtmlContent(e.target.value)}
                onScroll={(e) => {
                  if (lineNumbersRef.current) {
                    lineNumbersRef.current.scrollTop = e.target.scrollTop;
                  }
                }}
                spellCheck={false}
              />
            </div>
          )}

          {htmlContent && (
            <p
              style={{
                marginTop: "10px",
                fontSize: "11px",
                color: "var(--color-outline)",
                fontWeight: 600,
              }}
            >
              💡 Edit files in{" "}
              <code style={{ fontFamily: "Fira Code, monospace" }}>
                templates/
              </code>{" "}
              with your code editor and reload, or edit inline above in HTML
              mode. Use{" "}
              <code
                style={{ fontFamily: "Fira Code, monospace" }}
              >{`{{UNSUBSCRIBE_URL}}`}</code>{" "}
              as a placeholder — it gets replaced per-recipient at send time.
            </p>
          )}
        </div>
      </div>

      <footer>
        Made with ❤️ by{" "}
        <a href="https://shimpi.dev" target="_blank" rel="noopener noreferrer">
          Sahas
        </a>
      </footer>
    </div>
  );
}
