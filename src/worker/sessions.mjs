/**
 * Lightweight live session store for real-time browser <-> local agent sync.
 *
 * The heavy Destiny v2.5 computation and all file/context inspection run on the
 * founder's own machine. This module only stores tiny JSON state updates (scanned
 * sources, per-layer progress, blank-filling questions/answers, and the final
 * locally computed brief) in Cloudflare D1 so the landing page populates live.
 */

import { LAYER_IDS, ONION_TAXONOMY } from "../engine/taxonomy.mjs";

const MEMORY_SESSIONS = new Map();
const TAXONOMY_BY_ID = Object.fromEntries(ONION_TAXONOMY.map((l) => [l.layer_id, l]));

export function makeSessionId() {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return "on_" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function isValidSessionId(id) {
  return typeof id === "string" && /^on_[a-f0-9]{8,16}$/i.test(id);
}

function createInitialState(sessionId) {
  const now = new Date().toISOString();
  const layers = {};
  for (const l of ONION_TAXONOMY) {
    layers[l.layer_id] = {
      layer_id: l.layer_id,
      name: l.name,
      short_name: l.short_name,
      status: "pending",
      k_obs: null,
      n_obs: null,
      peel_pct: null,
      mortality_p50: null,
      summary: "",
      evidence: [],
      gaps: []
    };
  }
  return {
    session_id: sessionId,
    status: "waiting",
    compute_mode: "local",
    agent_name: null,
    company_name: null,
    stage: null,
    snapshot: {},
    sources_checked: [],
    activity: [
      {
        at: now,
        kind: "created",
        message: "Live session ready. Paste the prompt into your agent to start reality-proofing your idea."
      }
    ],
    layers,
    questions: [],
    queue: [],
    preliminary_score: null,
    brief: null,
    report_url: null,
    created_at: now,
    updated_at: now
  };
}

export function buildAgentPrompt(sessionId, siteUrl) {
  const origin = siteUrl.replace(/\/$/, "");
  return [
    `Help me get my Onion Score and reality-proof my startup idea (live session ${sessionId}).`,
    ``,
    `1. Read the session runbook at ${origin}/api/sessions/${sessionId}/guide (or use the destiny-onion MCP with session_id "${sessionId}").`,
    `2. Inspect the files, notes, repo, metrics, and tools you already have access to on my machine across all 7 Onion Theory of Risk layers (L1 Founder Focus through L7 Runway). Count only real verifiable proof, never fabricate traction.`,
    `3. Stream your findings, each layer score, and any blank-filling questions to session ${sessionId} as you go so I can watch my onion score populate and answer your questions directly on the page.`,
    `4. Run the Destiny v2.5 model locally on my machine and push the final Onion Score brief to session ${sessionId}.`
  ].join("\n");
}

export function buildAgentGuide(sessionId, siteUrl) {
  const origin = siteUrl.replace(/\/$/, "");
  const eventUrl = `${origin}/api/sessions/${sessionId}/event`;
  const answersUrl = `${origin}/api/sessions/${sessionId}/answers`;
  const mcpUrl = `${origin}/mcp?session=${sessionId}`;

  const layerLines = ONION_TAXONOMY.map(
    (l) => `- **${l.layer_id} (${l.name})**: ${l.core_question} Peel criterion: ${l.peel_criterion}`
  ).join("\n");

  return [
    `# Destiny Onion Live Session Runbook (${sessionId})`,
    ``,
    `Your job: help the founder reality-proof their startup idea using the files and tools you already have access to on their machine, ask them questions ON THE PAGE whenever key facts are missing, and compute their final Onion Score using the deterministic Destiny v2.5 model running **locally on their machine**.`,
    ``,
    `## Ground Rules (No Hallucinations, Local Compute First)`,
    `- Do NOT dump raw private drives or unrelated files. Inspect only high-signal context (README, pitch docs, financials/Stripe/burn notes, customer call logs, issue tracker, repo, or connected memory like Mitosis Cortex).`,
    `- Count ONLY verifiable proof toward \`k_obs\` (paid invoices, signed LOIs, live metrics, shipped product, real user calls). Compliments and plans do not peel a risk layer.`,
    `- Never invent cash, burn, MRR, or paying customer counts. Post a question to the founder's live page and wait for their answer.`,
    `- Run Destiny v2.5 **locally on the founder's machine** (Node 18+, zero npm dependencies) so heavy rollouts stay off our cloud.`,
    ``,
    `## The 7 Onion Risk Layers (L1 to L7)`,
    layerLines,
    ``,
    `## Step-by-Step Live Sync Protocol`,
    ``,
    `### Option A: Using the Local Destiny Onion MCP (Recommended if installed or via stdio)`,
    `If you have the \`destiny-onion\` MCP connected (or add it locally with \`npx -y github:OperatingSystem-1/destiny-onion-mcp --session ${sessionId} --sync-url ${origin}\`):`,
    `1. Call \`get_onion_taxonomy\` to review the checklist.`,
    `2. Call \`publish_onion_progress\` with \`session_id: "${sessionId}"\` as you connect, inspect sources, and score each layer L1..L7.`,
    `3. Call \`ask_founder_question\` with \`session_id: "${sessionId}"\` whenever a critical fact (cash, burn, MRR, real paying customers, buyer objections, active side tracks) is missing.`,
    `4. Poll \`get_founder_answers\` with \`session_id: "${sessionId}"\` (e.g. every 4 to 6 seconds while continuing to inspect other layers) to collect the founder's answers from the page.`,
    `5. Call \`peel_startup_onion\` with \`session_id: "${sessionId}"\` to compute the final Destiny v2.5 brief locally and publish it to the page.`,
    ``,
    `### Option B: Direct Local Compute + HTTP Sync (Works immediately in any terminal agent)`,
    `1. **Connect immediately** so the user's browser lights up:`,
    `\`\`\`bash`,
    `curl -s -X POST "${eventUrl}" -H "Content-Type: application/json" \\`,
    `  -d '{"type":"agent_connected","agent_name":"Local Agent","compute_mode":"local","message":"Scanning your workspace to reality-proof your idea..."}'`,
    `\`\`\``,
    ``,
    `2. **Stream findings & each layer as you evaluate L1..L7** (call once per layer as soon as you score it):`,
    `\`\`\`bash`,
    `curl -s -X POST "${eventUrl}" -H "Content-Type: application/json" \\`,
    `  -d '{"type":"context","company_name":"Your Startup","stage":"Pre-Seed","cash_usd":95000,"monthly_burn_usd":18000,"mrr_usd":1500}'`,
    ``,
    `curl -s -X POST "${eventUrl}" -H "Content-Type: application/json" \\`,
    `  -d '{"type":"layer_update","layer_id":"L2","k_obs":2,"n_obs":6,"summary":"Working prototype exists, but onboarding still requires manual founder setup.","evidence":["Shipped v1 repo","No self-serve signup yet"],"gaps":["Time-to-first-value unverified"],"source_checked":"README.md"}'`,
    `\`\`\``,
    ``,
    `3. **Ask the founder to fill in blanks directly on the page** (up to 4 crisp questions):`,
    `\`\`\`bash`,
    `curl -s -X POST "${eventUrl}" -H "Content-Type: application/json" \\`,
    `  -d '{"type":"ask_question","question_id":"q_runway","layer_id":"L7","question":"What is your current cash on hand, monthly burn, and current MRR?","context":"Could not find financials in your local workspace.","placeholder":"e.g. $80k cash, $12k/mo burn, $1.5k MRR"}'`,
    `\`\`\``,
    `Check for their answers from the page:`,
    `\`\`\`bash`,
    `curl -s "${answersUrl}"`,
    `\`\`\``,
    `Wait until the founder answers (or tell them in chat that questions are waiting on the page), incorporate their answers into the relevant layers, and proceed.`,
    ``,
    `4. **Compute the final Destiny v2.5 brief LOCALLY on the user's machine and publish it**:`,
    `Pipe your final JSON input (\`{ company_name, stage, cash_usd, monthly_burn_usd, mrr_usd, focus_strain_bias, layers: { L1..L7 } }\`) into the zero-dependency local CLI:`,
    `\`\`\`bash`,
    `npx -y github:OperatingSystem-1/destiny-onion-mcp --compute --session ${sessionId} --sync-url ${origin} <<'EOF'`,
    `{"company_name":"...","stage":"Pre-Seed","cash_usd":95000,"monthly_burn_usd":18000,"mrr_usd":1500,"focus_strain_bias":0.3,"layers":{"L1":{"k_obs":3,"n_obs":6,"evidence":["..."]},"L2":{"k_obs":2,"n_obs":6,"evidence":["..."]},"L3":{"k_obs":1,"n_obs":6,"evidence":["..."]},"L4":{"k_obs":4,"n_obs":6,"evidence":["..."]},"L5":{"k_obs":1,"n_obs":6,"evidence":["..."]},"L6":{"k_obs":2,"n_obs":5,"evidence":["..."]},"L7":{"k_obs":2,"n_obs":6,"evidence":["..."]}}}`,
    `EOF`,
    `\`\`\``,
    `This executes all 2,500 Destiny v2.5 CRN rollouts, Empirical-Bayes pooling, and Sobol sensitivity **100% locally on the founder's CPU** and posts only the resulting JSON brief to \`${eventUrl}\`.`,
    ``,
    `### Option C: Remote MCP Fallback (Only if you have no local Node/shell)`,
    `Connect Streamable HTTP MCP directly to: \`${mcpUrl}\``,
    `If you cannot run local Node, you may POST \`{"type":"brief_complete","peel_input":{...}}\` to \`${eventUrl}\` as a fallback.`
  ].join("\n");
}

function appendActivity(state, kind, message, extra = {}) {
  state.activity = state.activity || [];
  state.activity.push({
    at: new Date().toISOString(),
    kind,
    message: String(message || "").slice(0, 280),
    ...extra
  });
  if (state.activity.length > 60) {
    state.activity = state.activity.slice(-60);
  }
}

function recomputePreliminaryScore(state) {
  const scored = LAYER_IDS.map((lid) => state.layers?.[lid]).filter(
    (l) => l && typeof l.k_obs === "number" && typeof l.n_obs === "number" && l.n_obs > 0
  );
  if (scored.length === 0) {
    state.preliminary_score = null;
    return;
  }
  const avg = scored.reduce((acc, l) => acc + (100 * l.k_obs) / l.n_obs, 0) / scored.length;
  state.preliminary_score = {
    score: Math.round(avg * 10) / 10,
    layers_scored: scored.length,
    total_layers: LAYER_IDS.length
  };
}

function hasOpenQuestions(state) {
  return (state.questions || []).some((q) => !q.answer && !q.skipped);
}

function upsertQueueItem(state, item) {
  state.queue = state.queue || [];
  const existing = state.queue.find((x) => x.id === item.id);
  if (existing) {
    Object.assign(existing, item);
  } else {
    state.queue.push(item);
  }
}

export function applySessionEvent(state, event = {}) {
  const now = new Date().toISOString();
  const type = String(event.type || "activity");
  state.updated_at = now;

  if (type === "agent_connected") {
    state.agent_name = String(event.agent_name || "Your Agent").slice(0, 80);
    state.compute_mode = event.compute_mode === "remote" ? "remote" : "local";
    if (state.status === "waiting") state.status = "active";
    appendActivity(
      state,
      "connected",
      event.message || `${state.agent_name} connected (${state.compute_mode} compute). Starting reality check...`
    );
    return state;
  }

  if (type === "activity") {
    if (state.status === "waiting") state.status = "active";
    if (event.source_checked) {
      const src = String(event.source_checked).slice(0, 120);
      if (!state.sources_checked.includes(src)) {
        state.sources_checked.push(src);
      }
    }
    if (event.message) {
      appendActivity(state, "activity", event.message, event.layer_id ? { layer_id: event.layer_id } : {});
    }
    return state;
  }

  if (type === "context") {
    if (state.status === "waiting") state.status = "active";
    if (event.company_name) state.company_name = String(event.company_name).slice(0, 120);
    if (event.stage) state.stage = String(event.stage).slice(0, 40);
    state.snapshot = state.snapshot || {};
    if (event.cash_usd !== undefined) state.snapshot.cash_usd = Number(event.cash_usd);
    if (event.monthly_burn_usd !== undefined) state.snapshot.monthly_burn_usd = Number(event.monthly_burn_usd);
    if (event.mrr_usd !== undefined) state.snapshot.mrr_usd = Number(event.mrr_usd);
    if (event.target_icp) state.snapshot.target_icp = String(event.target_icp).slice(0, 160);
    const label = state.company_name ? `Identified startup context: ${state.company_name}` : "Updated startup context";
    appendActivity(state, "context", event.message || label);
    return state;
  }

  if (type === "layer_update") {
    if (state.status === "waiting") state.status = "active";
    const lid = String(event.layer_id || "").toUpperCase();
    if (!LAYER_IDS.includes(lid)) return state;

    const existing = state.layers[lid] || {
      layer_id: lid,
      name: TAXONOMY_BY_ID[lid].name,
      short_name: TAXONOMY_BY_ID[lid].short_name
    };
    const nObs = Math.max(1, Math.min(50, Math.round(Number(event.n_obs ?? existing.n_obs ?? 6))));
    const kObs = Math.max(0, Math.min(nObs, Math.round(Number(event.k_obs ?? existing.k_obs ?? 0))));
    const peelPct = Math.round((100 * kObs) / nObs);

    state.layers[lid] = {
      ...existing,
      layer_id: lid,
      name: TAXONOMY_BY_ID[lid].name,
      short_name: TAXONOMY_BY_ID[lid].short_name,
      status: "scored",
      k_obs: kObs,
      n_obs: nObs,
      peel_pct: peelPct,
      mortality_p50: Math.round((100 - peelPct) * 10) / 10,
      summary: String(event.summary || existing.summary || "").slice(0, 320),
      evidence: Array.isArray(event.evidence)
        ? event.evidence.map((s) => String(s).slice(0, 220)).slice(0, 10)
        : existing.evidence || [],
      gaps: Array.isArray(event.gaps)
        ? event.gaps.map((s) => String(s).slice(0, 220)).slice(0, 8)
        : existing.gaps || []
    };

    if (event.source_checked) {
      const src = String(event.source_checked).slice(0, 120);
      if (!state.sources_checked.includes(src)) state.sources_checked.push(src);
    }

    recomputePreliminaryScore(state);
    upsertQueueItem(state, {
      id: `layer_${lid}`,
      kind: "layer",
      layer_id: lid,
      title: `${lid}: ${TAXONOMY_BY_ID[lid].name}`,
      question: state.layers[lid].summary || `Found ${kObs}/${nObs} verified proofs for ${TAXONOMY_BY_ID[lid].short_name}. Does this match reality?`,
      evidence: state.layers[lid].evidence,
      gaps: state.layers[lid].gaps,
      k_obs: kObs,
      n_obs: nObs,
      mortality_p50: state.layers[lid].mortality_p50,
      placeholder: "Optional correction or extra context (or leave blank to confirm)...",
      status: "pending",
      response: null,
      created_at: now,
      resolved_at: null
    });
    appendActivity(
      state,
      "layer",
      event.message || `Evaluated ${lid} (${TAXONOMY_BY_ID[lid].short_name}): ${kObs}/${nObs} verified proofs.`,
      { layer_id: lid }
    );
    return state;
  }

  if (type === "ask_question") {
    const qText = String(event.question || "").trim().slice(0, 400);
    if (!qText) return state;
    const lid = LAYER_IDS.includes(String(event.layer_id || "").toUpperCase())
      ? String(event.layer_id).toUpperCase()
      : null;
    const qId = String(event.question_id || `q_${(state.questions?.length || 0) + 1}`).slice(0, 48);

    state.questions = state.questions || [];
    const existing = state.questions.find((q) => q.id === qId || q.question === qText);
    if (!existing) {
      state.questions.push({
        id: qId,
        layer_id: lid,
        question: qText,
        context: String(event.context || "").slice(0, 240),
        placeholder: String(event.placeholder || "Type your answer...").slice(0, 140),
        answer: null,
        skipped: false,
        asked_at: now,
        answered_at: null
      });
      upsertQueueItem(state, {
        id: qId,
        kind: "question",
        layer_id: lid,
        title: lid ? `${lid}: ${TAXONOMY_BY_ID[lid].short_name}` : "Quick question from your agent",
        question: qText,
        context: String(event.context || "").slice(0, 240),
        placeholder: String(event.placeholder || "Type your answer...").slice(0, 140),
        status: "pending",
        response: null,
        created_at: now,
        resolved_at: null
      });
      appendActivity(state, "question", `Asked founder (${lid || "General"}): ${qText}`, lid ? { layer_id: lid } : {});
    }
    if (state.status !== "completed") {
      state.status = "needs_input";
    }
    return state;
  }

  if (type === "founder_answer") {
    const itemId = String(event.item_id || event.question_id || "");
    const skipped = Boolean(event.skipped);
    const ans = String(event.answer || "").trim().slice(0, 1200);
    if (!itemId || (!skipped && !ans && !event.confirm)) return state;

    const q = (state.questions || []).find((item) => item.id === itemId);
    if (q) {
      if (skipped) {
        q.skipped = true;
        q.answered_at = now;
        appendActivity(state, "answer", `Founder skipped (${q.layer_id || "General"}): ${q.question.slice(0, 80)}`);
      } else if (ans) {
        q.answer = ans;
        q.skipped = false;
        q.answered_at = now;
        appendActivity(state, "answer", `Founder answered (${q.layer_id || "General"}): "${ans.slice(0, 110)}"`);
      }
    }

    const qItem = (state.queue || []).find((item) => item.id === itemId);
    if (qItem) {
      qItem.status = skipped ? "skipped" : "answered";
      qItem.response = skipped ? null : (ans || "Confirmed");
      qItem.resolved_at = now;
      if (!q) {
        appendActivity(
          state,
          "answer",
          skipped
            ? `Founder skipped ${qItem.title}`
            : ans
              ? `Founder noted on ${qItem.title}: "${ans.slice(0, 100)}"`
              : `Founder confirmed ${qItem.title}`
        );
      }
    }

    if (state.status !== "completed") {
      state.status = hasOpenQuestions(state) ? "needs_input" : "active";
    }
    return state;
  }

  if (type === "brief_complete") {
    const brief = event.brief;
    if (!brief || !Array.isArray(brief.risk_layers)) return state;
    state.status = "completed";
    state.brief = brief;
    state.company_name = brief.company_name || state.company_name;
    state.stage = brief.stage || state.stage;
    state.snapshot = brief.snapshot || state.snapshot;
    if (event.compute_mode) {
      state.compute_mode = event.compute_mode === "remote" ? "remote" : "local";
    }
    if (event.report_url || brief.shareable_report_url) {
      state.report_url = event.report_url || brief.shareable_report_url;
      state.brief.shareable_report_url = state.report_url;
    }
    for (const r of brief.risk_layers) {
      const existing = state.layers[r.layer_id] || {};
      state.layers[r.layer_id] = {
        ...existing,
        layer_id: r.layer_id,
        name: r.name,
        short_name: r.short_name,
        status: "computed",
        k_obs: r.k_obs,
        n_obs: r.n_obs,
        peel_pct: Math.round((100 - r.mortality_prob_p50) * 10) / 10,
        mortality_p50: r.mortality_prob_p50,
        mortality_p10: r.mortality_prob_p10,
        mortality_p90: r.mortality_prob_p90,
        peel_status: r.peel_status,
        peel_rank: r.peel_rank,
        evidence: r.evidence_refs || existing.evidence || []
      };
    }
    const scoreTxt = brief.onion_score ? `Onion Score: ${brief.onion_score.score_p50}/100` : "Destiny v2.5 brief ready";
    appendActivity(
      state,
      "completed",
      `${scoreTxt} (${state.compute_mode === "local" ? "computed locally on your machine" : "computed via Destiny v2.5"}).`
    );
    return state;
  }

  return state;
}

export async function createSession(env) {
  const id = makeSessionId();
  const state = createInitialState(id);
  if (env.DB) {
    await env.DB.prepare(
      `INSERT INTO onion_sessions (id, status, company_name, stage, compute_mode, state_json)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
      .bind(id, state.status, state.company_name, state.stage, state.compute_mode, JSON.stringify(state))
      .run();
  } else {
    MEMORY_SESSIONS.set(id, state);
  }
  return state;
}

export async function getSession(env, sessionId) {
  if (!isValidSessionId(sessionId)) return null;
  if (env.DB) {
    const row = await env.DB.prepare("SELECT state_json FROM onion_sessions WHERE id = ?")
      .bind(sessionId)
      .first();
    if (!row?.state_json) return null;
    try {
      return JSON.parse(row.state_json);
    } catch {
      return null;
    }
  }
  return MEMORY_SESSIONS.get(sessionId) || null;
}

export async function saveSession(env, state) {
  if (!state?.session_id) return;
  if (env.DB) {
    await env.DB.prepare(
      `UPDATE onion_sessions
       SET status = ?, company_name = ?, stage = ?, compute_mode = ?, state_json = ?, updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(
        state.status,
        state.company_name || null,
        state.stage || null,
        state.compute_mode || "local",
        JSON.stringify(state),
        state.session_id
      )
      .run();
  } else {
    MEMORY_SESSIONS.set(state.session_id, state);
  }
}
