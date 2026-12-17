/**
 * Server-rendered shareable Risk Onion Report page (/r/<id>).
 * Includes dynamic concentric SVG Risk Onion, Sobol variance bars,
 * CRN paired strategy table, 7-day VoI experiment, and SHA-256 milestone seal.
 */

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function ringColor(p50) {
  if (p50 >= 65) return "#d96b5c";
  if (p50 >= 40) return "#e9b68e";
  return "#7fa88a";
}

export function renderConcentricOnionSvg(riskLayers) {
  // Ordered outermost (rank 1) to innermost (rank 7)
  const cx = 210;
  const cy = 210;
  const maxR = 186;
  const minR = 34;
  const count = riskLayers.length;
  const step = (maxR - minR) / Math.max(1, count - 1);

  const rings = riskLayers.map((r, idx) => {
    const radius = Math.round(maxR - idx * step);
    const stroke = ringColor(r.mortality_prob_p50);
    const fillOpacity = idx === 0 ? "0.14" : "0.06";
    const labelY = cy - radius + 16;
    return [
      `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${stroke}" fill-opacity="${fillOpacity}" stroke="${stroke}" stroke-width="${idx === 0 ? 1.8 : 1.1}" stroke-opacity="${idx === 0 ? 0.95 : 0.65}" />`,
      `<text x="${cx}" y="${labelY}" text-anchor="middle" fill="#f0e8dc" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="10.5" letter-spacing="0.04em">${esc(r.layer_id)} ${esc(r.short_name)} (${esc(r.mortality_prob_p50)}%)</text>`
    ].join("");
  });

  return `<svg viewBox="0 0 420 420" width="100%" role="img" aria-label="Concentric startup risk onion diagram" style="max-width:420px;display:block;margin:0 auto">
    ${rings.join("\n")}
    <circle cx="${cx}" cy="${cy}" r="12" fill="#f0e8dc" fill-opacity="0.9" />
    <text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="#151413" font-family="ui-monospace, monospace" font-size="9" font-weight="600">CORE</text>
  </svg>`;
}

export function renderReportHtml(brief, reportId, siteUrl = "https://blindspot.mitosislabs.ai") {
  const top1 = brief.risk_layers[0];
  const reportUrl = `${siteUrl}/r/${encodeURIComponent(reportId)}`;
  const svg = renderConcentricOnionSvg(brief.risk_layers);
  const recPath = brief.candidate_paths.find((p) => p.path_id === brief.recommended_path_id) || brief.candidate_paths[0];

  const layerRows = brief.risk_layers
    .map(
      (r) => `<tr>
        <td class="mono">#${r.peel_rank}</td>
        <td><strong>${esc(r.layer_id)}</strong> ${esc(r.name)}</td>
        <td class="mono" style="color:${ringColor(r.mortality_prob_p50)}">${esc(r.mortality_prob_p50)}%</td>
        <td class="mono muted">${esc(r.mortality_prob_p10)}% to ${esc(r.mortality_prob_p90)}%</td>
        <td><span class="pill pill-${esc(r.peel_status)}">${esc(r.peel_status.replace("_", " "))}</span></td>
      </tr>`
    )
    .join("");

  const sobolRows = brief.sensitivity_drivers
    .slice(0, 5)
    .map(
      (d) => `<div class="bar-row">
        <div class="bar-head"><span>${esc(d.assumption)}</span><span class="mono">${esc(d.variance_share_pct)}%</span></div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, d.variance_share_pct)}%"></div></div>
        <p class="bar-note">${esc(d.flip_threshold)}</p>
      </div>`
    )
    .join("");

  const pathCards = brief.candidate_paths
    .map((p) => {
      const isRec = p.path_id === brief.recommended_path_id;
      const winRate = isRec ? "Recommended Winner" : `Beaten in ${brief.telemetry.paired_win_rates_pct?.[p.path_id] ?? 50}% of CRN worlds`;
      return `<div class="path-card ${isRec ? "path-card--rec" : ""}">
        <div class="path-top">
          <span class="mono">${esc(p.path_id)}</span>
          <span class="path-badge">${esc(winRate)}</span>
        </div>
        <h3>${esc(p.title)}</h3>
        <p class="muted">${esc(p.summary)}</p>
        <div class="path-metrics mono">
          <span>Attainment: <strong>${esc(p.success_score_p50)}%</strong></span>
          <span>Capital: <strong>$${Number(p.capital_required_usd).toLocaleString("en-US")}</strong></span>
          <span>Load: <strong>${esc(p.founder_hours_per_week)}h/wk</strong></span>
        </div>
        <p class="pivot-line"><strong>Pivot rule:</strong> ${esc(p.pivot_trigger)}</p>
      </div>`;
    })
    .join("");

  const msRows = brief.milestone_forecasts
    .map((m) => {
      const val = m.kind === "binary" ? `${Math.round(m.prob * 1000) / 10}% prob` : `${m.p50} (${m.p10} to ${m.p90})`;
      return `<tr>
        <td class="mono">${esc(m.milestone_id)}</td>
        <td class="mono">Day ${esc(m.horizon_days)} (${esc(m.resolve_date)})</td>
        <td class="mono"><strong>${esc(val)}</strong></td>
        <td>${esc(m.description)}</td>
      </tr>`;
    })
    .join("");

  const shareText = encodeURIComponent(
    `Ran our startup through Blindspot (${brief.company_name}). Outermost mortality layer: ${top1.layer_id} ${top1.short_name} (${top1.mortality_prob_p50}%). Sealed with SHA-256 for 30-day grading: ${reportUrl}`
  );

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Blindspot Report: ${esc(brief.company_name)} | Blindspot by Mitosis Labs</title>
  <meta name="description" content="${esc(brief.executive_verdict.slice(0, 180))}" />
  <meta property="og:type" content="article" />
  <meta property="og:title" content="Blindspot: ${esc(brief.company_name)} | Outermost Risk: ${esc(top1.layer_id)} (${esc(top1.mortality_prob_p50)}%)" />
  <meta property="og:description" content="${esc(brief.executive_verdict.slice(0, 200))}" />
  <meta property="og:url" content="${esc(reportUrl)}" />
  <meta name="twitter:card" content="summary" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <style>
    :root { --ink:#151413; --surface:#1c1a18; --paper:#f0e8dc; --muted:#b7aaa0; --line:rgba(205,185,164,0.2); --amber:#e9b68e; --crimson:#d96b5c; --sage:#7fa88a; }
    * { box-sizing:border-box; }
    body { margin:0; background:var(--ink); color:var(--paper); font-family:"Geist","Inter",-apple-system,BlinkMacSystemFont,sans-serif; line-height:1.6; -webkit-font-smoothing:antialiased; }
    a { color:var(--amber); text-decoration:none; }
    a:hover { text-decoration:underline; }
    .wrap { max-width:1080px; margin:0 auto; padding:32px 24px 80px; }
    .topbar { display:flex; justify-content:space-between; align-items:center; padding-bottom:24px; border-bottom:1px solid var(--line); gap:16px; flex-wrap:wrap; }
    .brand { font-size:0.9rem; letter-spacing:0.06em; text-transform:uppercase; color:var(--paper); font-weight:500; }
    .actions { display:flex; gap:12px; flex-wrap:wrap; }
    .btn { display:inline-block; padding:10px 16px; border:1px solid var(--line); border-radius:8px; color:var(--paper); font-size:0.875rem; background:transparent; cursor:pointer; }
    .btn-primary { background:var(--paper); color:var(--ink); border-color:var(--paper); font-weight:500; }
    .hero { display:grid; grid-template-columns:1.15fr 0.85fr; gap:36px; align-items:center; padding:40px 0; border-bottom:1px solid var(--line); }
    .kicker { font-size:0.75rem; text-transform:uppercase; letter-spacing:0.1em; color:var(--amber); margin:0 0 10px; }
    h1 { margin:0 0 14px; font-size:clamp(1.8rem,3.5vw,2.7rem); font-weight:400; letter-spacing:-0.03em; line-height:1.15; }
    .verdict { font-size:1.05rem; color:#dfd6c9; margin:0 0 20px; }
    .meta-strip { display:flex; flex-wrap:wrap; gap:16px; font-size:0.82rem; color:var(--muted); }
    .mono { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; }
    .muted { color:var(--muted); }
    section { padding:36px 0; border-bottom:1px solid var(--line); }
    h2 { margin:0 0 20px; font-size:1.35rem; font-weight:400; letter-spacing:-0.02em; }
    table { width:100%; border-collapse:collapse; font-size:0.92rem; }
    th, td { text-align:left; padding:12px 10px; border-bottom:1px solid var(--line); vertical-align:top; }
    th { font-size:0.75rem; text-transform:uppercase; letter-spacing:0.08em; color:var(--muted); font-weight:500; }
    .pill { display:inline-block; padding:2px 8px; border-radius:999px; font-size:0.75rem; border:1px solid var(--line); text-transform:capitalize; }
    .pill-unpeeled { color:var(--crimson); border-color:rgba(217,107,92,0.4); }
    .pill-partially_peeled { color:var(--amber); border-color:rgba(233,182,142,0.4); }
    .pill-peeled { color:var(--sage); border-color:rgba(127,168,138,0.4); }
    .bar-row { margin-bottom:18px; }
    .bar-head { display:flex; justify-content:space-between; font-size:0.92rem; margin-bottom:6px; gap:12px; }
    .bar-track { height:8px; background:rgba(240,232,220,0.08); border-radius:4px; overflow:hidden; }
    .bar-fill { height:100%; background:var(--amber); border-radius:4px; }
    .bar-note { margin:6px 0 0; font-size:0.82rem; color:var(--muted); }
    .path-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(290px,1fr)); gap:18px; }
    .path-card { padding:20px; border:1px solid var(--line); border-radius:12px; background:var(--surface); }
    .path-card--rec { border-color:var(--amber); box-shadow:0 0 0 1px rgba(233,182,142,0.35); }
    .path-top { display:flex; justify-content:space-between; font-size:0.78rem; color:var(--amber); margin-bottom:8px; }
    .path-card h3 { margin:0 0 8px; font-size:1.05rem; font-weight:500; }
    .path-metrics { display:flex; flex-wrap:wrap; gap:12px; font-size:0.82rem; padding:10px 0; border-top:1px solid var(--line); border-bottom:1px solid var(--line); margin:12px 0; }
    .pivot-line { font-size:0.83rem; margin:0; color:#d8cfc2; }
    .voi-box { padding:24px; border:1px solid var(--amber); border-radius:12px; background:rgba(233,182,142,0.06); }
    .seal-box { padding:16px; border:1px solid var(--line); border-radius:8px; background:var(--surface); font-size:0.82rem; overflow-wrap:anywhere; }
    @media(max-width:820px){ .hero { grid-template-columns:1fr; } }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="topbar">
      <a class="brand" href="/">Blindspot by Mitosis Labs</a>
      <div class="actions">
        <a class="btn" href="https://x.com/intent/tweet?text=${shareText}" target="_blank" rel="noopener">Share on X</a>
        <a class="btn btn-primary" href="/#install">Run on your startup</a>
      </div>
    </div>

    <div class="hero">
      <div>
        <p class="kicker">Blindspot | Destiny World Model v2.5 Report | ${esc(brief.stage)}</p>
        <h1>${esc(brief.company_name)}</h1>
        ${brief.onion_score ? `<p class="mono" style="margin:0 0 14px;font-size:1.05rem;color:var(--amber)">Onion Score: <strong>${esc(brief.onion_score.score_p50)} / 100</strong> <span class="muted">(${esc(brief.onion_score.score_p10)} to ${esc(brief.onion_score.score_p90)} P10-P90, ${esc(brief.onion_score.grade_label)})</span></p>` : ""}
        <p class="verdict">${esc(brief.executive_verdict)}</p>
        <div class="meta-strip mono">
          <span>Cash: $${Number(brief.snapshot.cash_usd).toLocaleString("en-US")}</span>
          <span>Burn: $${Number(brief.snapshot.monthly_burn_usd).toLocaleString("en-US")}/mo</span>
          <span>MRR: $${Number(brief.snapshot.mrr_usd).toLocaleString("en-US")}</span>
          <span>Runway: ${esc(brief.snapshot.gross_runway_months)} mo</span>
        </div>
      </div>
      <div>${svg}</div>
    </div>

    <section>
      <h2>1. Ranked Risk Layers (Outermost Mortality First)</h2>
      <table>
        <thead><tr><th>Rank</th><th>Layer</th><th>Mortality P50</th><th>Epistemic P10-P90</th><th>Status</th></tr></thead>
        <tbody>${layerRows}</tbody>
      </table>
    </section>

    <section>
      <h2>2. Global Bottleneck Drivers (Jansen Sobol Variance Share)</h2>
      ${sobolRows}
    </section>

    <section>
      <h2>3. Counterfactual Strategy Paths (Common Random Numbers)</h2>
      <p class="muted">80% Split-Conformal Calibration Band on <strong>${esc(recPath.path_id)}</strong>: <span class="mono">${esc(brief.telemetry.calibrated_80pct_band.p10)}% to ${esc(brief.telemetry.calibrated_80pct_band.p90)}%</span> (center ${esc(brief.telemetry.calibrated_80pct_band.center)}%).</p>
      <div class="path-grid">${pathCards}</div>
    </section>

    <section>
      <h2>4. Highest Value-of-Information 7-Day Experiment</h2>
      <div class="voi-box">
        <p class="kicker">Target: ${esc(brief.highest_voi_experiment.layer_id)} | Budget: $${esc(brief.highest_voi_experiment.cost_usd)} | ${esc(brief.highest_voi_experiment.time_days)} days</p>
        <h3 style="margin:0 0 10px;font-weight:500">${esc(brief.highest_voi_experiment.title)}</h3>
        <p style="margin:0 0 10px"><strong>Protocol:</strong> ${esc(brief.highest_voi_experiment.protocol)}</p>
        <p style="margin:0"><strong>Kill / Pivot Rule:</strong> ${esc(brief.highest_voi_experiment.decision_rule)}</p>
      </div>
    </section>

    <section>
      <h2>5. Cryptographically Sealed 30/60/90-Day Milestones</h2>
      <table>
        <thead><tr><th>ID</th><th>Resolution</th><th>Forecast</th><th>Criterion</th></tr></thead>
        <tbody>${msRows}</tbody>
      </table>
      <div class="seal-box mono" style="margin-top:18px">
        <div><strong>SHA-256 Seal:</strong> ${esc(brief.prediction_seal_sha256)}</div>
        <div class="muted" style="margin-top:6px">Engine: ${esc(brief.engine)} | ${esc(brief.telemetry.n_rollouts)} CRN rollouts | EB pooled mu0=${esc(brief.telemetry.eb_pooled_mu0)}, kappa=${esc(brief.telemetry.eb_pooled_kappa)} | Computed ${esc(brief.computed_at)}</div>
      </div>
    </section>

    <section style="border-bottom:none">
      <h2>Keep your Blindspot monitor alive automatically</h2>
      <p class="muted">Connect your selective company context to a private Mitosis Cortex memory graph over MCP, or install the free Blindspot MCP server in Claude Code or Cursor in 10 seconds.</p>
      <div class="actions" style="margin-top:16px">
        <a class="btn btn-primary" href="/#install">Install Blindspot MCP</a>
        <a class="btn" href="https://mitosislabs.ai/?utm_source=blindspot-report&utm_medium=web&utm_campaign=blindspot-launch" target="_blank" rel="noopener">Connect Mitosis Cortex</a>
      </div>
    </section>
  </div>
</body>
</html>`;
}
