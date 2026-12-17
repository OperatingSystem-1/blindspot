(() => {
  const LAYERS_META = [
    { id: "L1", name: "Founder & Focus", short_name: "Founder Focus" },
    { id: "L2", name: "Product Definition", short_name: "Product" },
    { id: "L3", name: "Market & ICP", short_name: "Market & ICP" },
    { id: "L4", name: "Technology & Delivery", short_name: "Tech & Margin" },
    { id: "L5", name: "Distribution & Acquisition", short_name: "Distribution" },
    { id: "L6", name: "Competition & Defensibility", short_name: "Defensibility" },
    { id: "L7", name: "Financing & Runway", short_name: "Runway" }
  ];

  let activeSessionId = null;
  let activePromptText = "";
  let pollTimer = null;
  let currentItemId = null;
  let currentItemKind = null;
  let promptAutoCollapsed = false;
  let submitting = false;

  const statusDotEl = document.getElementById("session-status-dot");
  const statusLabelEl = document.getElementById("session-status-label");
  const promptBoxEl = document.getElementById("agent-prompt-box");
  const promptCollapsibleEl = document.getElementById("prompt-collapsible");
  const togglePromptBtn = document.getElementById("toggle-prompt-btn");
  const copyPromptBtn = document.getElementById("copy-prompt-btn");
  const newSessionBtn = document.getElementById("new-session-btn");
  const sessionMetaEl = document.getElementById("session-meta-line");
  const mcpSnippetEl = document.getElementById("mcp-install-snippet");

  const spotlightWaitingEl = document.getElementById("spotlight-waiting");
  const waitingHeadlineEl = document.getElementById("waiting-headline");
  const waitingSubEl = document.getElementById("waiting-sub");
  const spotlightItemEl = document.getElementById("spotlight-item");
  const itemLayerBadgeEl = document.getElementById("item-layer-badge");
  const itemKindLabelEl = document.getElementById("item-kind-label");
  const queueCounterPillEl = document.getElementById("queue-counter-pill");
  const itemQuestionTextEl = document.getElementById("item-question-text");
  const itemContextTextEl = document.getElementById("item-context-text");
  const itemEvidenceListEl = document.getElementById("item-evidence-list");
  const spotlightFormEl = document.getElementById("spotlight-form");
  const spotlightInputEl = document.getElementById("spotlight-input");
  const spotlightAnswerBtn = document.getElementById("spotlight-answer-btn");
  const spotlightSkipBtn = document.getElementById("spotlight-skip-btn");

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function ringColor(mortalityP50, scored) {
    if (!scored) return "rgba(205, 185, 164, 0.35)";
    if (mortalityP50 >= 65) return "#d96b5c";
    if (mortalityP50 >= 40) return "#e9b68e";
    return "#7fa88a";
  }

  function buildLiveOnionSvg(state) {
    const cx = 150;
    const cy = 150;
    const maxR = 136;
    const minR = 26;
    const step = (maxR - minR) / (LAYERS_META.length - 1);

    const ordered = state?.brief?.risk_layers
      ? state.brief.risk_layers.map((r) => ({
          layer_id: r.layer_id,
          short_name: r.short_name,
          mortality: r.mortality_prob_p50,
          scored: true
        }))
      : LAYERS_META.map((m) => {
          const L = state?.layers?.[m.id];
          const scored = L && (L.status === "scored" || L.status === "computed") && typeof L.mortality_p50 === "number";
          return {
            layer_id: m.id,
            short_name: m.short_name,
            mortality: scored ? L.mortality_p50 : null,
            scored
          };
        }).sort((a, b) => {
          if (a.scored && b.scored) return b.mortality - a.mortality;
          if (a.scored) return -1;
          if (b.scored) return 1;
          return 0;
        });

    const rings = ordered
      .map((item, idx) => {
        const rad = Math.round(maxR - idx * step);
        const color = ringColor(item.mortality ?? 50, item.scored);
        const fillOp = item.scored ? (idx === 0 ? "0.17" : "0.08") : "0.02";
        const dash = item.scored ? "" : ' stroke-dasharray="4 4"';
        const label = item.scored
          ? `${item.layer_id} ${item.short_name} (${item.mortality}% risk)`
          : `${item.layer_id} ${item.short_name}`;
        const y = cy - rad + 13;
        return `
          <circle cx="${cx}" cy="${cy}" r="${rad}" fill="${color}" fill-opacity="${fillOp}" stroke="${color}" stroke-width="${item.scored && idx === 0 ? 1.8 : 1.1}"${dash} />
          <text x="${cx}" y="${y}" text-anchor="middle" fill="${item.scored ? "#f0e8dc" : "#8d8278"}" font-family="JetBrains Mono, monospace" font-size="8.4">${esc(label)}</text>
        `;
      })
      .join("");

    return `<svg viewBox="0 0 300 300" width="300" height="300" role="img" aria-label="Live concentric startup risk onion" style="max-width:100%;height:auto;display:block;margin:0 auto">${rings}<circle cx="${cx}" cy="${cy}" r="11" fill="#f0e8dc" /><text x="${cx}" y="${cy + 3}" text-anchor="middle" fill="#151413" font-family="JetBrains Mono, monospace" font-size="7" font-weight="600">CORE</text></svg>`;
  }

  function formatTime(iso) {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    } catch {
      return "";
    }
  }

  function buildPromptFallback(sessionId) {
    const origin = window.location.origin;
    return [
      `Help me run Blindspot to get my Onion Score and reality-proof my startup idea (live session ${sessionId}).`,
      ``,
      `1. Read the session runbook at ${origin}/api/sessions/${sessionId}/guide (or use the blindspot MCP with session_id "${sessionId}").`,
      `2. Inspect the files, notes, repo, metrics, and tools you already have access to on my machine across all 7 Onion Theory of Risk layers (L1 Founder Focus through L7 Runway). Count only real verifiable proof, never fabricate traction.`,
      `3. Stream your findings, each layer score, and any blank-filling questions to session ${sessionId} as you go so I can watch my onion score populate and answer your questions directly on the page.`,
      `4. Run the Destiny v2.5 model locally on my machine and push the final Onion Score brief to session ${sessionId}.`
    ].join("\n");
  }

  function getPendingQueue(state) {
    if (Array.isArray(state?.queue) && state.queue.length > 0) {
      return state.queue.filter((item) => item.status === "pending");
    }
    // Backwards compatibility for any session created before queue existed
    return (state?.questions || [])
      .filter((q) => !q.answer && !q.skipped)
      .map((q) => ({
        id: q.id,
        kind: "question",
        layer_id: q.layer_id,
        title: q.layer_id ? `${q.layer_id} Question` : "Question",
        question: q.question,
        context: q.context,
        placeholder: q.placeholder,
        status: "pending"
      }));
  }

  function renderSpotlight(state) {
    const pending = getPendingQueue(state);

    if (pending.length === 0) {
      currentItemId = null;
      currentItemKind = null;
      spotlightItemEl.hidden = true;
      spotlightWaitingEl.hidden = false;

      if (state.status === "completed") {
        waitingHeadlineEl.textContent = "All caught up. Your Onion Score is ready.";
        waitingSubEl.textContent = "Review your Destiny v2.5 breakdown below, or run another session anytime as you peel your outermost risk layer.";
      } else if (state.status === "waiting") {
        waitingHeadlineEl.textContent = "Waiting for your agent to connect...";
        waitingSubEl.textContent = "Copy the prompt above and paste it into Claude Code, Cursor, Codex, Windsurf, or Antigravity. Items will pop up here one by one for you to answer or skip.";
      } else {
        const lastEv = (state.activity || [])[(state.activity || []).length - 1];
        waitingHeadlineEl.textContent = "Your agent is working...";
        waitingSubEl.textContent = lastEv?.message || "Scanning your local context. The next finding or question will appear here automatically.";
      }
      return;
    }

    // Show ONLY the first pending item so the user interacts one by one
    const first = pending[0];
    spotlightWaitingEl.hidden = true;
    spotlightItemEl.hidden = false;

    if (pending.length > 1) {
      queueCounterPillEl.hidden = false;
      queueCounterPillEl.textContent = `1 of ${pending.length}`;
    } else {
      queueCounterPillEl.hidden = true;
    }

    // Only reset the input box when advancing to a different item so we never wipe what the user is typing
    const isNewItem = first.id !== currentItemId;
    currentItemId = first.id;
    currentItemKind = first.kind || "question";

    itemLayerBadgeEl.textContent = first.layer_id || "INFO";
    if (first.kind === "layer") {
      itemKindLabelEl.textContent = `${first.title} · ${first.k_obs}/${first.n_obs} proofs (${first.mortality_p50}% risk)`;
    } else {
      itemKindLabelEl.textContent = first.layer_id ? `${first.title} · Question` : "Question from your agent";
    }

    itemQuestionTextEl.textContent = first.question;

    if (first.context) {
      itemContextTextEl.hidden = false;
      itemContextTextEl.textContent = first.context;
    } else {
      itemContextTextEl.hidden = true;
    }

    if (Array.isArray(first.evidence) && first.evidence.length > 0) {
      itemEvidenceListEl.hidden = false;
      itemEvidenceListEl.innerHTML = first.evidence
        .slice(0, 4)
        .map((e) => `<li>${esc(e)}</li>`)
        .join("");
    } else {
      itemEvidenceListEl.hidden = true;
    }

    if (isNewItem) {
      spotlightInputEl.value = "";
      spotlightInputEl.placeholder = first.placeholder || "Type your answer...";
      spotlightAnswerBtn.textContent = "Answer";
      spotlightInputEl.focus();
    }
  }

  function renderFinalBrief(state) {
    const card = document.getElementById("final-brief-card");
    if (!state?.brief) {
      card.hidden = true;
      return;
    }

    const b = state.brief;
    card.hidden = false;
    document.getElementById("final-verdict").textContent = b.executive_verdict;

    const reportBar = document.getElementById("final-report-bar");
    const reportLink = document.getElementById("final-report-link");
    const rUrl = state.report_url || b.shareable_report_url;
    if (rUrl) {
      reportBar.hidden = false;
      reportLink.href = rUrl;
      reportLink.textContent = rUrl;
    } else {
      reportBar.hidden = true;
    }

    document.getElementById("final-sobol").innerHTML = (b.sensitivity_drivers || [])
      .slice(0, 3)
      .map(
        (d) => `<div class="sobol-bar">
          <div class="sobol-bar-top"><span>${esc(d.assumption)}</span><span class="mono">${esc(d.variance_share_pct)}%</span></div>
          <div class="sobol-track"><div class="sobol-fill" style="width:${Math.min(100, d.variance_share_pct)}%"></div></div>
        </div>`
      )
      .join("");

    document.getElementById("final-paths").innerHTML = (b.candidate_paths || [])
      .slice(0, 3)
      .map((p) => {
        const isRec = p.path_id === b.recommended_path_id;
        const wr = isRec ? "RECOMMENDED" : `Beaten ${b.telemetry?.paired_win_rates_pct?.[p.path_id] ?? 50}% CRN`;
        return `<div class="path-item ${isRec ? "rec" : ""}">
          <div class="path-item-head">
            <span><span class="mono">${esc(p.path_id)}</span> ${esc(p.title)}</span>
            <span class="mono" style="color:${isRec ? "var(--amber)" : "var(--muted)"};font-size:0.74rem">${esc(wr)}</span>
          </div>
          <div class="mono muted" style="font-size:0.76rem">Attainment ${esc(p.success_score_p50)}% | $${Number(p.capital_required_usd).toLocaleString("en-US")} | ${esc(p.founder_hours_per_week)}h/wk</div>
        </div>`;
      })
      .join("");

    const voi = b.highest_voi_experiment;
    if (voi) {
      document.getElementById("final-voi").innerHTML = `
        <div class="mono" style="font-size:0.74rem;color:var(--amber);margin-bottom:6px">${esc(voi.layer_id)} · $${esc(voi.cost_usd)} BUDGET · ${esc(voi.time_days)} DAYS</div>
        <div style="font-weight:500;margin-bottom:6px">${esc(voi.title)}</div>
        <div class="muted" style="margin-bottom:6px">${esc(voi.protocol)}</div>
        <div><strong>Kill / Pivot Rule:</strong> ${esc(voi.decision_rule)}</div>
      `;
    }

    document.getElementById("final-seal").innerHTML = `
      <strong>SHA-256 Milestone Seal:</strong> ${esc(b.prediction_seal_sha256)}<br/>
      Engine: ${esc(b.engine)} · ${esc(b.telemetry?.n_rollouts ?? 2500)} CRN rollouts · ${esc(state.compute_mode === "remote" ? "Remote fallback" : "Computed locally on your machine")}
    `;
  }

  function renderSession(state) {
    if (!state) return;

    const pendingCount = getPendingQueue(state).length;
    const effectiveStatus = pendingCount > 0 && state.status !== "completed" ? "needs_input" : state.status || "waiting";

    statusDotEl.className = `status-dot ${effectiveStatus}`;
    const statusMap = {
      waiting: "Waiting for your agent...",
      active: `${state.agent_name || "Your agent"} is scanning...`,
      needs_input: `${pendingCount} item${pendingCount === 1 ? "" : "s"} waiting for you`,
      completed: "Onion Score ready"
    };
    statusLabelEl.textContent = statusMap[effectiveStatus] || "Live session";

    // Once the agent connects, tuck the prompt away neatly so the 1-by-1 flow owns the page
    if (state.status !== "waiting" && !promptAutoCollapsed) {
      promptAutoCollapsed = true;
      promptCollapsibleEl.hidden = true;
      togglePromptBtn.hidden = false;
      togglePromptBtn.textContent = "Show prompt";
    }

    const computeLabel = state.compute_mode === "remote" ? "Remote Fallback" : "Local Compute";
    document.getElementById("live-compute-badge").textContent = computeLabel;
    sessionMetaEl.textContent = `Session ${state.session_id} · ${computeLabel} · Destiny v2.5`;

    const kickerEl = document.getElementById("live-company-kicker");
    const scoreValEl = document.getElementById("live-score-value");
    const scoreGradeEl = document.getElementById("live-score-grade");

    kickerEl.textContent = state.company_name
      ? `${state.company_name.toUpperCase()}${state.stage ? ` · ${state.stage.toUpperCase()}` : ""}`
      : "LIVE ONION SCORE";

    if (state.brief?.onion_score) {
      const os = state.brief.onion_score;
      scoreValEl.textContent = String(os.score_p50);
      scoreGradeEl.textContent = `${os.grade_label} (${os.score_p10} to ${os.score_p90} P10-P90 · ${os.layers_peeled}/${os.total_layers} peeled)`;
    } else if (state.preliminary_score) {
      scoreValEl.textContent = String(state.preliminary_score.score);
      scoreGradeEl.textContent = `Live preliminary (${state.preliminary_score.layers_scored}/${state.preliminary_score.total_layers} layers checked)`;
    } else {
      scoreValEl.textContent = "--";
      scoreGradeEl.textContent = "Populates in real time as your agent works.";
    }

    document.getElementById("live-onion-svg").innerHTML = buildLiveOnionSvg(state);

    const sourcesWrap = document.getElementById("live-sources-strip");
    if (state.sources_checked && state.sources_checked.length > 0) {
      sourcesWrap.hidden = false;
      sourcesWrap.innerHTML = state.sources_checked.map((s) => `<span class="source-chip">${esc(s)}</span>`).join("");
    } else {
      sourcesWrap.hidden = true;
    }

    const feedEl = document.getElementById("live-activity-feed");
    const items = (state.activity || []).slice().reverse().slice(0, 8);
    feedEl.innerHTML = items
      .map(
        (ev) => `<li class="activity-item">
          <span>${esc(ev.message)}</span>
          <span class="activity-time">${esc(formatTime(ev.at))}</span>
        </li>`
      )
      .join("");

    renderSpotlight(state);
    renderFinalBrief(state);
  }

  async function respondToCurrentItem({ skipped = false } = {}) {
    if (!activeSessionId || !currentItemId || submitting) return;
    const rawAnswer = spotlightInputEl.value.trim();

    // For a direct question, require text on Answer (unless clicking Skip)
    if (!skipped && currentItemKind === "question" && !rawAnswer) {
      spotlightInputEl.focus();
      return;
    }

    submitting = true;
    spotlightAnswerBtn.disabled = true;
    spotlightSkipBtn.disabled = true;
    try {
      const payload = skipped
        ? { item_id: currentItemId, question_id: currentItemId, skipped: true }
        : {
            item_id: currentItemId,
            question_id: currentItemId,
            answer: rawAnswer,
            confirm: currentItemKind === "layer" && !rawAnswer
          };

      const res = await fetch(`/api/sessions/${encodeURIComponent(activeSessionId)}/answers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        const data = await res.json();
        renderSession(data.state);
      }
    } finally {
      submitting = false;
      spotlightAnswerBtn.disabled = false;
      spotlightSkipBtn.disabled = false;
    }
  }

  spotlightFormEl.addEventListener("submit", (e) => {
    e.preventDefault();
    respondToCurrentItem({ skipped: false });
  });

  spotlightSkipBtn.addEventListener("click", () => {
    respondToCurrentItem({ skipped: true });
  });

  togglePromptBtn.addEventListener("click", () => {
    const isHidden = promptCollapsibleEl.hidden;
    promptCollapsibleEl.hidden = !isHidden;
    togglePromptBtn.textContent = isHidden ? "Hide prompt" : "Show prompt";
  });

  copyPromptBtn.addEventListener("click", async () => {
    if (!activePromptText) return;
    try {
      await navigator.clipboard.writeText(activePromptText);
      copyPromptBtn.textContent = "Copied!";
      setTimeout(() => {
        copyPromptBtn.textContent = "Copy prompt";
      }, 1800);
    } catch {
      copyPromptBtn.textContent = "Select & copy";
    }
  });

  document.getElementById("copy-report-url-btn").addEventListener("click", async () => {
    const href = document.getElementById("final-report-link").href;
    if (!href) return;
    try {
      await navigator.clipboard.writeText(href);
      const btn = document.getElementById("copy-report-url-btn");
      btn.textContent = "Copied";
      setTimeout(() => {
        btn.textContent = "Copy URL";
      }, 1500);
    } catch {
      // Ignore
    }
  });

  function updateMcpSnippet(sessionId) {
    const origin = window.location.origin;
    mcpSnippetEl.textContent = `claude mcp add blindspot -- npx -y github:OperatingSystem-1/blindspot --session ${sessionId} --sync-url ${origin}`;
  }

  function setUrlSession(sessionId) {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("session", sessionId);
      window.history.replaceState({}, "", url.toString());
    } catch {
      // Non-fatal
    }
  }

  async function pollOnce() {
    if (!activeSessionId || submitting) return;
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(activeSessionId)}`, { cache: "no-store" });
      if (!res.ok) return;
      const state = await res.json();
      renderSession(state);
    } catch {
      // Retry next tick
    }
  }

  function startPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollOnce();
    pollTimer = setInterval(pollOnce, 1600);
  }

  async function createFreshSession() {
    promptAutoCollapsed = false;
    promptCollapsibleEl.hidden = false;
    togglePromptBtn.hidden = true;
    currentItemId = null;
    promptBoxEl.textContent = "Creating your live session...";
    try {
      const res = await fetch("/api/sessions", { method: "POST" });
      const data = await res.json();
      activeSessionId = data.session_id;
      activePromptText = data.prompt || buildPromptFallback(activeSessionId);
      promptBoxEl.textContent = activePromptText;
      updateMcpSnippet(activeSessionId);
      setUrlSession(activeSessionId);
      renderSession(data.state);
      startPolling();
    } catch (e) {
      promptBoxEl.textContent = `Could not start live session: ${e.message}. Please refresh.`;
    }
  }

  newSessionBtn.addEventListener("click", () => createFreshSession());

  // Boot: resume ?session=... or create a fresh live session immediately
  const urlSession = new URLSearchParams(window.location.search).get("session");
  if (urlSession && /^on_[a-f0-9]{8,16}$/i.test(urlSession)) {
    activeSessionId = urlSession;
    activePromptText = buildPromptFallback(urlSession);
    promptBoxEl.textContent = activePromptText;
    updateMcpSnippet(urlSession);
    startPolling();
  } else {
    createFreshSession();
  }
})();
