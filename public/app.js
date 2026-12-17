(() => {
  const REMOTE_MCP_URL = `${window.location.origin}/mcp`;

  const INSTALL_SNIPPETS = {
    "claude-code": `claude mcp add --transport http destiny-onion ${REMOTE_MCP_URL}`,
    "cursor": JSON.stringify(
      {
        mcpServers: {
          "destiny-onion": {
            url: REMOTE_MCP_URL
          }
        }
      },
      null,
      2
    ),
    "claude-desktop": JSON.stringify(
      {
        mcpServers: {
          "destiny-onion": {
            command: "npx",
            args: ["-y", "mcp-remote", REMOTE_MCP_URL]
          }
        }
      },
      null,
      2
    ),
    "local-stdio": `# 100% air-gapped local execution (zero network calls)
git clone https://github.com/OperatingSystem-1/destiny-onion-mcp.git
claude mcp add destiny-onion -- node ./destiny-onion-mcp/bin/destiny-onion-mcp.mjs`
  };

  const LAYERS_META = [
    { id: "L1", name: "Founder & Focus Bandwidth" },
    { id: "L2", name: "Product Definition & Packaging" },
    { id: "L3", name: "Market & ICP (PMF)" },
    { id: "L4", name: "Tech, Reliability & Margin" },
    { id: "L5", name: "Distribution & Repeatable GTM" },
    { id: "L6", name: "Competition & Defensibility" },
    { id: "L7", name: "Financing & Runway" }
  ];

  let presetsCache = {};
  let currentPresetKey = "preseed-ai-saas";
  let lastReportId = null;

  // ---- Install Tabs ----
  const codeEl = document.getElementById("install-code");
  const copyBtn = document.getElementById("copy-config-btn");
  let activeTab = "claude-code";

  function renderInstallTab(tabKey) {
    activeTab = tabKey;
    codeEl.textContent = INSTALL_SNIPPETS[tabKey] || INSTALL_SNIPPETS["claude-code"];
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tabKey);
    });
  }

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => renderInstallTab(btn.dataset.tab));
  });

  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(INSTALL_SNIPPETS[activeTab]);
      copyBtn.textContent = "Copied";
      setTimeout(() => {
        copyBtn.textContent = "Copy snippet";
      }, 1600);
    } catch {
      copyBtn.textContent = "Select & copy";
    }
  });

  renderInstallTab("claude-code");

  // ---- Live Stats ----
  async function loadStats() {
    try {
      const res = await fetch("/api/stats");
      if (!res.ok) return;
      const s = await res.json();
      document.getElementById("stat-reports").textContent = String(s.reports_computed ?? 0);
      document.getElementById("stat-calls").textContent = String(s.mcp_tool_calls ?? 0);
    } catch {
      // Non-fatal
    }
  }

  // ---- Layer Sliders ----
  const slidersWrap = document.getElementById("layer-sliders");

  function renderSliders(layersObj = {}) {
    slidersWrap.innerHTML = "";
    for (const meta of LAYERS_META) {
      const L = layersObj[meta.id] || { k_obs: 2, n_obs: 6 };
      const kVal = Number(L.k_obs ?? 2);
      const nVal = Number(L.n_obs ?? 6);
      const row = document.createElement("div");
      row.className = "layer-slider-row";
      row.innerHTML = `
        <div class="layer-slider-head">
          <span><strong class="mono">${meta.id}</strong> ${meta.name}</span>
          <span class="mono" id="lbl-${meta.id}">${kVal} / ${nVal} proofs</span>
        </div>
        <input type="range" id="range-${meta.id}" min="0" max="${nVal}" step="1" value="${kVal}" data-n="${nVal}" aria-label="${meta.id} ${meta.name} proofs" />
      `;
      slidersWrap.appendChild(row);
      const input = row.querySelector("input");
      input.addEventListener("input", () => {
        document.getElementById(`lbl-${meta.id}`).textContent = `${input.value} / ${input.dataset.n} proofs`;
      });
    }
  }

  function applyPreset(key) {
    const p = presetsCache[key];
    if (!p) return;
    currentPresetKey = key;
    document.getElementById("in-name").value = p.company_name;
    document.getElementById("in-stage").value = p.stage;
    document.getElementById("in-strain").value = p.focus_strain_bias;
    document.getElementById("in-cash").value = p.cash_usd;
    document.getElementById("in-burn").value = p.monthly_burn_usd;
    document.getElementById("in-mrr").value = p.mrr_usd;
    renderSliders(p.layers);
    document.querySelectorAll(".preset-btn").forEach((b) => {
      b.style.borderColor = b.dataset.preset === key ? "var(--amber)" : "";
      b.style.color = b.dataset.preset === key ? "var(--amber)" : "";
    });
  }

  function ringColor(p50) {
    if (p50 >= 65) return "#d96b5c";
    if (p50 >= 40) return "#e9b68e";
    return "#7fa88a";
  }

  function buildConcentricSvg(riskLayers) {
    const cx = 130;
    const cy = 130;
    const maxR = 118;
    const minR = 24;
    const step = (maxR - minR) / Math.max(1, riskLayers.length - 1);
    const rings = riskLayers
      .map((r, idx) => {
        const rad = Math.round(maxR - idx * step);
        const stroke = ringColor(r.mortality_prob_p50);
        const fillOp = idx === 0 ? "0.16" : "0.06";
        const y = cy - rad + 12;
        return `
          <circle cx="${cx}" cy="${cy}" r="${rad}" fill="${stroke}" fill-opacity="${fillOp}" stroke="${stroke}" stroke-width="${idx === 0 ? 1.8 : 1.1}" />
          <text x="${cx}" y="${y}" text-anchor="middle" fill="#f0e8dc" font-family="JetBrains Mono, monospace" font-size="8.2">${r.layer_id} ${r.mortality_prob_p50}%</text>
        `;
      })
      .join("");
    return `<svg viewBox="0 0 260 260" width="260" height="260" role="img" aria-label="Risk onion rings" style="max-width:100%;height:auto;display:block;margin:0 auto">${rings}<circle cx="${cx}" cy="${cy}" r="10" fill="#f0e8dc"/><text x="${cx}" y="${cy + 3}" text-anchor="middle" fill="#151413" font-family="JetBrains Mono, monospace" font-size="7" font-weight="600">CORE</text></svg>`;
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderOutput(brief) {
    document.getElementById("out-kicker").textContent = `DESTINY V2.5 BRIEF | ${brief.stage.toUpperCase()} | ${brief.snapshot.gross_runway_months} MO RUNWAY`;
    document.getElementById("out-verdict").textContent = brief.executive_verdict;
    document.getElementById("out-svg-wrap").innerHTML = buildConcentricSvg(brief.risk_layers);
    document.getElementById("sim-latency").textContent = `Computed in ${brief.telemetry.wall_clock_ms}ms (${brief.telemetry.n_rollouts} CRN rollouts)`;

    const reportBar = document.getElementById("out-report-bar");
    const reportLink = document.getElementById("out-report-link");
    if (brief.shareable_report_url) {
      reportBar.hidden = false;
      reportLink.href = brief.shareable_report_url;
      reportLink.textContent = brief.shareable_report_url;
      const parts = brief.shareable_report_url.split("/r/");
      lastReportId = parts[1] || null;
    } else {
      reportBar.hidden = true;
    }

    // Sync signup form defaults to user's audit
    const top1 = brief.risk_layers[0];
    if (top1) {
      document.getElementById("su-layer").value = top1.layer_id;
    }

    document.getElementById("out-layers").innerHTML = brief.risk_layers
      .map(
        (r) => `<tr>
          <td class="mono">#${r.peel_rank}</td>
          <td><strong>${esc(r.layer_id)}</strong> ${esc(r.short_name)}</td>
          <td class="mono" style="color:${ringColor(r.mortality_prob_p50)}">${esc(r.mortality_prob_p50)}%</td>
          <td class="mono muted">${esc(r.mortality_prob_p10)}-${esc(r.mortality_prob_p90)}%</td>
          <td class="mono" style="font-size:0.74rem">${esc(r.peel_status.replace("_", " "))}</td>
        </tr>`
      )
      .join("");

    document.getElementById("out-sobol").innerHTML = brief.sensitivity_drivers
      .slice(0, 4)
      .map(
        (d) => `<div class="sobol-bar">
          <div class="sobol-bar-top"><span>${esc(d.assumption)}</span><span class="mono">${esc(d.variance_share_pct)}%</span></div>
          <div class="sobol-track"><div class="sobol-fill" style="width:${Math.min(100, d.variance_share_pct)}%"></div></div>
        </div>`
      )
      .join("");

    document.getElementById("out-paths").innerHTML = brief.candidate_paths
      .map((p) => {
        const isRec = p.path_id === brief.recommended_path_id;
        const wr = isRec ? "RECOMMENDED" : `Beaten ${brief.telemetry.paired_win_rates_pct?.[p.path_id] ?? 50}% CRN`;
        return `<div class="path-item ${isRec ? "rec" : ""}">
          <div class="path-item-head">
            <span><span class="mono">${esc(p.path_id)}</span> ${esc(p.title)}</span>
            <span class="mono" style="color:${isRec ? "var(--amber)" : "var(--muted)"};font-size:0.74rem">${esc(wr)}</span>
          </div>
          <div class="mono muted" style="font-size:0.76rem">Attainment ${esc(p.success_score_p50)}% | $${Number(p.capital_required_usd).toLocaleString("en-US")} | ${esc(p.founder_hours_per_week)}h/wk</div>
        </div>`;
      })
      .join("");

    const voi = brief.highest_voi_experiment;
    document.getElementById("out-voi").innerHTML = `
      <div class="mono" style="font-size:0.74rem;color:var(--amber);margin-bottom:6px">${esc(voi.layer_id)} | $${esc(voi.cost_usd)} BUDGET | ${esc(voi.time_days)} DAYS</div>
      <div style="font-weight:500;margin-bottom:6px">${esc(voi.title)}</div>
      <div class="muted" style="margin-bottom:6px">${esc(voi.protocol)}</div>
      <div><strong>Kill / Pivot Rule:</strong> ${esc(voi.decision_rule)}</div>
    `;

    document.getElementById("out-seal").innerHTML = `
      <strong>SHA-256 Milestone Seal:</strong> ${esc(brief.prediction_seal_sha256)}<br/>
      80% Split-Conformal Band on ${esc(brief.recommended_path_id)}: ${esc(brief.telemetry.calibrated_80pct_band.p10)}% to ${esc(brief.telemetry.calibrated_80pct_band.p90)}% | EB pooled mu0=${esc(brief.telemetry.eb_pooled_mu0)}, kappa=${esc(brief.telemetry.eb_pooled_kappa)}
    `;
  }

  async function runSimulation(saveReport = false) {
    const btn = document.getElementById("run-sim-btn");
    btn.disabled = true;
    btn.textContent = "Computing...";
    try {
      const basePreset = presetsCache[currentPresetKey] || {};
      const layers = {};
      for (const meta of LAYERS_META) {
        const rangeEl = document.getElementById(`range-${meta.id}`);
        const orig = basePreset.layers?.[meta.id] || {};
        layers[meta.id] = {
          k_obs: Number(rangeEl.value),
          n_obs: Number(rangeEl.dataset.n || 6),
          evidence: orig.evidence || []
        };
      }

      const payload = {
        preset: currentPresetKey,
        company_name: document.getElementById("in-name").value.trim() || "Unnamed Startup",
        stage: document.getElementById("in-stage").value,
        focus_strain_bias: Number(document.getElementById("in-strain").value),
        cash_usd: Number(document.getElementById("in-cash").value),
        monthly_burn_usd: Number(document.getElementById("in-burn").value),
        mrr_usd: Number(document.getElementById("in-mrr").value),
        layers,
        save_shareable_report: saveReport
      };

      const res = await fetch("/api/peel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const brief = await res.json();
      renderOutput(brief);
      if (saveReport) loadStats();
    } catch (e) {
      document.getElementById("out-verdict").textContent = `Simulation error: ${e.message}`;
    } finally {
      btn.disabled = false;
      btn.textContent = "Compute Risk Onion & Seal";
    }
  }

  document.getElementById("sim-form").addEventListener("submit", (e) => {
    e.preventDefault();
    runSimulation(true);
  });

  document.getElementById("copy-report-btn").addEventListener("click", async () => {
    const href = document.getElementById("out-report-link").href;
    if (!href) return;
    await navigator.clipboard.writeText(href);
    const btn = document.getElementById("copy-report-btn");
    btn.textContent = "Copied";
    setTimeout(() => {
      btn.textContent = "Copy URL";
    }, 1500);
  });

  // ---- Signup Form with UTM Capture ----
  document.getElementById("signup-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const statusEl = document.getElementById("signup-status");
    statusEl.textContent = "Submitting...";
    const params = new URLSearchParams(window.location.search);
    try {
      const res = await fetch("/api/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: document.getElementById("su-email").value.trim(),
          company_name: document.getElementById("su-company").value.trim(),
          x_handle: document.getElementById("su-handle").value.trim(),
          outermost_layer: document.getElementById("su-layer").value,
          report_id: lastReportId,
          utm_source: params.get("utm_source") || "",
          utm_medium: params.get("utm_medium") || "",
          utm_campaign: params.get("utm_campaign") || "",
          utm_content: params.get("utm_content") || ""
        })
      });
      const data = await res.json();
      if (!res.ok) {
        statusEl.style.color = "var(--crimson)";
        statusEl.textContent = data.error || "Could not submit.";
        return;
      }
      statusEl.style.color = "var(--sage)";
      statusEl.textContent = data.message;
      e.target.reset();
    } catch {
      statusEl.style.color = "var(--crimson)";
      statusEl.textContent = "Network error. Please retry.";
    }
  });

  // ---- Bootstrap ----
  async function init() {
    loadStats();
    try {
      const res = await fetch("/api/presets");
      const data = await res.json();
      presetsCache = data.presets || {};
      document.querySelectorAll(".preset-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          applyPreset(btn.dataset.preset);
          runSimulation(false);
        });
      });
      applyPreset("preseed-ai-saas");
      runSimulation(false);
    } catch {
      renderSliders();
    }
  }

  init();
})();
