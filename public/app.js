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
  let lastRenderedQuestionSig = "";

  const workspaceEl = document.getElementById("live-workspace");
  const promptBoxEl = document.getElementById("agent-prompt-box");
  const copyPromptBtn = document.getElementById("copy-prompt-btn");
  const newSessionBtn = document.getElementById("new-session-btn");
  const statusDotEl = document.getElementById("session-status-dot");
  const statusLabelEl = document.getElementById("session-status-label");
  const sessionMetaEl = document.getElementById("session-meta-line");
  const mcpSnippetEl = document.getElementById("mcp-install-snippet");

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

  function renderQuestions(state) {
    const panel = document.getElementById("questions-panel");
    const listEl = document.getElementById("questions-list");
    const countEl = document.getElementById("questions-count");
    const questions = state?.questions || [];

    if (!questions.length) {
      panel.hidden = true;
      lastRenderedQuestionSig = "";
      return;
    }

    panel.hidden = false;
    const openCount = questions.filter((q) => !q.answer).length;
    countEl.textContent = openCount > 0 ? `${openCount} waiting for your reply` : "All answered";

    // Avoid blowing away user input while they are typing if question list/answers have not changed
    const sig = JSON.stringify(questions.map((q) => [q.id, q.question, q.answer]));
    if (sig === lastRenderedQuestionSig) return;
    lastRenderedQuestionSig = sig;

    listEl.innerHTML = "";
    for (const q of questions) {
      const card = document.createElement("div");
      card.className = `question-card ${q.answer ? "answered" : ""}`;
      const badge = q.layer_id ? `<span class="layer-badge mono">${esc(q.layer_id)}</span>` : "";
      const statusTxt = q.answer
        ? `<span class="mono" style="color:var(--sage)">Answered · sent to agent</span>`
        : `<span class="mono" style="color:var(--amber)">Needs your input</span>`;

      card.innerHTML = `
        <div class="question-meta">${badge}${statusTxt}</div>
        <p class="question-text">${esc(q.question)}</p>
        ${q.context ? `<p class="question-context">${esc(q.context)}</p>` : ""}
      `;

      if (q.answer) {
        const echo = document.createElement("p");
        echo.className = "answer-echo";
        echo.textContent = `Your answer: ${q.answer}`;
        card.appendChild(echo);
      } else {
        const form = document.createElement("form");
        form.className = "question-form";
        const input = document.createElement("input");
        input.type = "text";
        input.required = true;
        input.placeholder = q.placeholder || "Type your answer...";
        input.setAttribute("aria-label", q.question);

        const submit = document.createElement("button");
        submit.type = "submit";
        submit.className = "btn btn-primary btn-sm";
        submit.textContent = "Send to agent";

        form.appendChild(input);
        form.appendChild(submit);
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          const val = input.value.trim();
          if (!val) return;
          submit.disabled = true;
          submit.textContent = "Sending...";
          try {
            const res = await fetch(`/api/sessions/${encodeURIComponent(activeSessionId)}/answers`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ question_id: q.id, answer: val })
            });
            if (res.ok) {
              const data = await res.json();
              renderSession(data.state);
            }
          } finally {
            submit.disabled = false;
            submit.textContent = "Send to agent";
          }
        });
        card.appendChild(form);
      }
      listEl.appendChild(card);
    }
  }

  function renderSession(state) {
    if (!state) return;

    // Status pill
    statusDotEl.className = `status-dot ${state.status || "waiting"}`;
    const statusMap = {
      waiting: "Waiting for your agent...",
      active: `${state.agent_name || "Your agent"} is working in real time...`,
      needs_input: "Your agent has a question on the page below",
      completed: "Onion Score ready (Destiny v2.5)"
    };
    statusLabelEl.textContent = statusMap[state.status] || "Live session active";

    const computeLabel = state.compute_mode === "remote" ? "Remote Fallback" : "Local Compute";
    document.getElementById("live-compute-badge").textContent = computeLabel;
    sessionMetaEl.textContent = `Session ${state.session_id} · ${computeLabel} · Destiny v2.5`;

    // Company header & score
    const kickerEl = document.getElementById("live-company-kicker");
    const scoreValEl = document.getElementById("live-score-value");
    const scoreGradeEl = document.getElementById("live-score-grade");

    if (state.company_name) {
      kickerEl.textContent = `${state.company_name.toUpperCase()}${state.stage ? ` · ${state.stage.toUpperCase()}` : ""}`;
    } else {
      kickerEl.textContent = "LIVE ONION SCORE";
    }

    if (state.brief?.onion_score) {
      const os = state.brief.onion_score;
      scoreValEl.textContent = String(os.score_p50);
      scoreGradeEl.textContent = `${os.grade_label} (${os.score_p10} to ${os.score_p90} P10-P90 · ${os.layers_peeled}/${os.total_layers} layers peeled)`;
    } else if (state.preliminary_score) {
      scoreValEl.textContent = String(state.preliminary_score.score);
      scoreGradeEl.textContent = `Live preliminary score (${state.preliminary_score.layers_scored} of ${state.preliminary_score.total_layers} layers checked so far)`;
    } else {
      scoreValEl.textContent = "--";
      scoreGradeEl.textContent =
        state.status === "waiting"
          ? "Paste the prompt above into your agent to start populating live."
          : "Agent connected. Inspecting your workspace to reality-proof L1 through L7...";
    }

    // Concentric Onion SVG
    document.getElementById("live-onion-svg").innerHTML = buildLiveOnionSvg(state);

    // Sources inspected
    const sourcesWrap = document.getElementById("live-sources-strip");
    if (state.sources_checked && state.sources_checked.length > 0) {
      sourcesWrap.hidden = false;
      sourcesWrap.innerHTML = state.sources_checked
        .map((s) => `<span class="source-chip">${esc(s)}</span>`)
        .join("");
    } else {
      sourcesWrap.hidden = true;
    }

    // Activity feed (newest first)
    const feedEl = document.getElementById("live-activity-feed");
    const items = (state.activity || []).slice().reverse().slice(0, 12);
    feedEl.innerHTML = items
      .map(
        (ev) => `<li class="activity-item">
          <span>${esc(ev.message)}</span>
          <span class="activity-time">${esc(formatTime(ev.at))}</span>
        </li>`
      )
      .join("");

    // Blank-filling questions
    renderQuestions(state);

    // Per-layer live cards
    const layersWrap = document.getElementById("live-layers-list");
    const layerRows = LAYERS_META.map((m) => {
      const L = state.layers?.[m.id] || {};
      const scored = L.status === "scored" || L.status === "computed";
      const mort = typeof L.mortality_p50 === "number" ? L.mortality_p50 : null;
      const color = ringColor(mort ?? 50, scored);
      const rightText = scored
        ? `${mort}% risk (${L.k_obs}/${L.n_obs} proofs)`
        : "Waiting...";
      const evHtml =
        Array.isArray(L.evidence) && L.evidence.length
          ? `<ul class="live-layer-evidence">${L.evidence
              .slice(0, 3)
              .map((b) => `<li>${esc(b)}</li>`)
              .join("")}</ul>`
          : "";
      return `<div class="live-layer-row ${scored ? "scored" : ""}">
        <div class="live-layer-top">
          <span class="live-layer-name"><span class="mono" style="color:var(--amber)">${m.id}</span> ${esc(m.name)}</span>
          <span class="live-layer-score" style="color:${color}">${esc(rightText)}</span>
        </div>
        ${L.summary ? `<p class="live-layer-summary">${esc(L.summary)}</p>` : ""}
        ${evHtml}
      </div>`;
    });
    layersWrap.innerHTML = layerRows.join("");

    // Final Destiny v2.5 Brief
    const finalBlock = document.getElementById("final-brief-block");
    if (state.brief) {
      const b = state.brief;
      finalBlock.hidden = false;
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
    } else {
      finalBlock.hidden = true;
    }
  }

  function buildPromptFallback(sessionId) {
    const origin = window.location.origin;
    return [
      `Help me get my Onion Score and reality-proof my startup idea (live session ${sessionId}).`,
      ``,
      `1. Read the session runbook at ${origin}/api/sessions/${sessionId}/guide (or use the destiny-onion MCP with session_id "${sessionId}").`,
      `2. Inspect the files, notes, repo, metrics, and tools you already have access to on my machine across all 7 Onion Theory of Risk layers (L1 Founder Focus through L7 Runway). Count only real verifiable proof, never fabricate traction.`,
      `3. Stream your findings, each layer score, and any blank-filling questions to session ${sessionId} as you go so I can watch my onion score populate and answer your questions directly on the page.`,
      `4. Run the Destiny v2.5 model locally on my machine and push the final Onion Score brief to session ${sessionId}.`
    ].join("\n");
  }

  function updateMcpSnippet(sessionId) {
    const origin = window.location.origin;
    mcpSnippetEl.textContent = `# 100% local compute MCP synced to this live page:\nclaude mcp add destiny-onion -- npx -y github:OperatingSystem-1/destiny-onion-mcp --session ${sessionId} --sync-url ${origin}`;
  }

  async function pollOnce() {
    if (!activeSessionId) return;
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(activeSessionId)}`, { cache: "no-store" });
      if (!res.ok) return;
      const state = await res.json();
      renderSession(state);
    } catch {
      // Transient network hiccup; retry next tick
    }
  }

  function startPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollOnce();
    pollTimer = setInterval(pollOnce, 1800);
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

  async function openLiveSession(forceNew = false) {
    workspaceEl.hidden = false;
    workspaceEl.scrollIntoView({ behavior: "smooth", block: "start" });

    if (!forceNew && activeSessionId) {
      return;
    }

    promptBoxEl.textContent = "Creating your live session...";
    try {
      const res = await fetch("/api/sessions", { method: "POST" });
      const data = await res.json();
      activeSessionId = data.session_id;
      activePromptText = data.prompt || buildPromptFallback(activeSessionId);
      promptBoxEl.textContent = activePromptText;
      updateMcpSnippet(activeSessionId);
      setUrlSession(activeSessionId);
      lastRenderedQuestionSig = "";
      renderSession(data.state);
      startPolling();
    } catch (e) {
      promptBoxEl.textContent = `Could not start live session: ${e.message}. Please refresh and retry.`;
    }
  }

  async function resumeSession(sessionId) {
    activeSessionId = sessionId;
    activePromptText = buildPromptFallback(sessionId);
    workspaceEl.hidden = false;
    promptBoxEl.textContent = activePromptText;
    updateMcpSnippet(sessionId);
    startPolling();
  }

  // Bind all primary CTAs
  document.querySelectorAll(".js-start-onion").forEach((btn) => {
    btn.addEventListener("click", () => openLiveSession(false));
  });

  newSessionBtn.addEventListener("click", () => openLiveSession(true));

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

  // Auto-resume if user refreshes with ?session=on_...
  const urlSession = new URLSearchParams(window.location.search).get("session");
  if (urlSession && /^on_[a-f0-9]{8,16}$/i.test(urlSession)) {
    resumeSession(urlSession);
  }
})();
