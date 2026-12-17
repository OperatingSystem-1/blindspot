/**
 * Cloudflare Worker hosting:
 *   1. Remote Streamable HTTP MCP endpoint (/mcp)
 *   2. Interactive Onion Theory of Risk landing page (public/)
 *   3. Live Destiny v2.5 calculation API (/api/peel)
 *   4. Shareable visual risk reports (/r/:id) backed by D1
 *   5. Opt-in founder signup capture (/api/signup) & aggregate counters (/api/stats)
 *   6. Agent discovery surfaces (/.well-known/mcp.json, /llms.txt)
 */

import { DEMO_PRESETS, ONION_TAXONOMY } from "../engine/taxonomy.mjs";
import { runDestinyOnion } from "../engine/destiny-v25.mjs";
import { handleMcpRequest, SERVER_INFO, TOOLS } from "../mcp/protocol.mjs";
import { renderReportHtml } from "./report-html.mjs";
import {
  applySessionEvent,
  buildAgentGuide,
  buildAgentPrompt,
  createSession,
  getSession,
  isValidSessionId,
  saveSession
} from "./sessions.mjs";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version",
  "Access-Control-Expose-Headers": "Mcp-Session-Id"
};

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extraHeaders
    }
  });
}

function makeReportId() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function persistReport(env, brief, meta = {}) {
  if (!env.DB) return null;
  const id = makeReportId();
  const top1 = brief.risk_layers?.[0]?.layer_id || "L1";
  await env.DB.prepare(
    `INSERT INTO onion_reports (id, company_name, stage, outermost_layer, recommended_path_id, seal_sha256, source, brief_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      brief.company_name,
      brief.stage,
      top1,
      brief.recommended_path_id,
      brief.prediction_seal_sha256,
      meta.source || "web",
      JSON.stringify(brief)
    )
    .run();
  const siteUrl = (env.SITE_URL || "https://blindspot.mitosislabs.ai").replace(/\/$/, "");
  return `${siteUrl}/r/${id}`;
}

async function recordEvent(env, eventType, toolName = null, source = "http") {
  if (!env.DB) return;
  try {
    await env.DB.prepare(
      "INSERT INTO mcp_events (event_type, tool_name, source) VALUES (?, ?, ?)"
    )
      .bind(eventType, toolName, source)
      .run();
  } catch {
    // Non-fatal telemetry
  }
}

function buildLlmsTxt(siteUrl, githubUrl) {
  return [
    "# Blindspot MCP (Mitosis Labs / Private SuperIntelligence)",
    "",
    "> Find the startup risk layer killing your company before you burn another quarter. Apply Marc Andreessen and Andy Rachleff's Onion Theory of Risk directly from Claude, Cursor, Windsurf, Codex, or Antigravity using the deterministic Destiny v2.5 Hybrid World Model.",
    "",
    `## Remote MCP Endpoint (Zero Install)`,
    `- Streamable HTTP JSON-RPC 2.0: ${siteUrl}/mcp`,
    `- MCP Discovery Metadata: ${siteUrl}/.well-known/mcp.json`,
    `- GitHub Repository (Local Stdio + Source): ${githubUrl}`,
    "",
    "## Available MCP Tools",
    ...TOOLS.map((t) => `- ${t.name}: ${t.description}`),
    "",
    "## Mathematical Engine (Destiny v2.5 Hybrid)",
    "- Hierarchical Empirical-Bayes Beta-Binomial pooling across 7 startup risk layers (L1..L7)",
    "- Common Random Numbers (CRN) paired counterfactual rollouts with Pareto capital and founder-hour tie-breaking",
    "- Finite-sample 80% split-conformal calibration bands",
    "- Jansen / Saltelli Global Sobol S1 and ST sensitivity decomposition",
    "- SHA-256 cryptographic milestone sealing and proper scoring rules (Brier, Log Loss, empirical coverage)",
    "",
    "## Links",
    `- Interactive Calculator & Install Guide: ${siteUrl}`,
    "- Mitosis Cortex Persistent Memory Graph: https://mitosislabs.ai",
    "- Private SuperIntelligence: https://privatesuperintelligence.si"
  ].join("\n");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    const siteUrl = (env.SITE_URL || url.origin).replace(/\/$/, "");
    const githubUrl = env.GITHUB_URL || "https://github.com/OperatingSystem-1/blindspot";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (pathname === "/healthz") {
      return jsonResponse({ ok: true, server: SERVER_INFO, timestamp: new Date().toISOString() });
    }

    if (pathname === "/llms.txt") {
      return new Response(buildLlmsTxt(siteUrl, githubUrl), {
        headers: { "Content-Type": "text/plain; charset=utf-8", ...CORS_HEADERS }
      });
    }

    if (pathname === "/.well-known/mcp.json") {
      return jsonResponse({
        name: SERVER_INFO.name,
        version: SERVER_INFO.version,
        description: "Blindspot MCP server: Onion Theory of Risk for startups powered by the Destiny v2.5 World Model.",
        transport: {
          type: "streamable-http",
          url: `${siteUrl}/mcp`
        },
        repository: githubUrl,
        homepage: siteUrl,
        tools: TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description }))
      });
    }

    // ---- Remote Streamable HTTP MCP Endpoint ----
    if (pathname === "/mcp") {
      if (request.method === "GET") {
        return jsonResponse({
          status: "ready",
          server: SERVER_INFO,
          transport: "streamable-http",
          endpoint: `${siteUrl}/mcp`,
          usage: "Send MCP JSON-RPC 2.0 POST requests here, or add this URL in Claude Code, Cursor, Windsurf, or Antigravity.",
          tools: TOOLS.map((t) => t.name)
        });
      }

      if (request.method !== "POST") {
        return jsonResponse({ error: "Method not allowed" }, 405);
      }

      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse(
          { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error: invalid JSON" } },
          400
        );
      }

      const urlSessionId = url.searchParams.get("session");
      const defaultSessionId = isValidSessionId(urlSessionId) ? urlSessionId : null;

      const context = {
        source: "mcp-http",
        defaultSessionId,
        saveReport: async (brief, meta) => persistReport(env, brief, meta),
        pushSessionEvent: async (sid, ev) => {
          const targetId = sid || defaultSessionId;
          if (!isValidSessionId(targetId)) return null;
          const st = await getSession(env, targetId);
          if (!st) return null;
          applySessionEvent(st, ev);
          await saveSession(env, st);
          return st;
        },
        fetchSessionAnswers: async (sid) => {
          const targetId = sid || defaultSessionId;
          if (!isValidSessionId(targetId)) return null;
          const st = await getSession(env, targetId);
          if (!st) return null;
          const questions = st.questions || [];
          const layerNotes = (st.queue || [])
            .filter((x) => x.kind === "layer" && x.status === "answered" && x.response && x.response !== "Confirmed")
            .map((x) => ({ layer_id: x.layer_id, note: x.response }));
          return {
            session_id: st.session_id,
            status: st.status,
            unanswered_count: questions.filter((q) => !q.answer && !q.skipped).length,
            questions,
            layer_notes: layerNotes
          };
        }
      };

      const sessionId = request.headers.get("Mcp-Session-Id") || crypto.randomUUID();
      const extraHeaders = { "Mcp-Session-Id": sessionId };

      if (Array.isArray(body)) {
        const responses = [];
        for (const msg of body) {
          if (msg?.method === "tools/call") {
            await recordEvent(env, "tool_call", msg?.params?.name || "unknown", "mcp-http");
          } else if (msg?.method === "initialize") {
            await recordEvent(env, "initialize", null, "mcp-http");
          }
          const res = await handleMcpRequest(msg, context);
          if (res !== null) responses.push(res);
        }
        if (responses.length === 0) {
          return new Response(null, { status: 202, headers: { ...CORS_HEADERS, ...extraHeaders } });
        }
        return jsonResponse(responses, 200, extraHeaders);
      }

      if (body?.method === "tools/call") {
        await recordEvent(env, "tool_call", body?.params?.name || "unknown", "mcp-http");
      } else if (body?.method === "initialize") {
        await recordEvent(env, "initialize", null, "mcp-http");
      }

      const response = await handleMcpRequest(body, context);
      if (response === null) {
        return new Response(null, { status: 202, headers: { ...CORS_HEADERS, ...extraHeaders } });
      }
      return jsonResponse(response, 200, extraHeaders);
    }

    // ---- Live Agent Session Endpoints (Browser <-> Local Agent Real-Time Sync) ----
    if (pathname === "/api/sessions" && request.method === "POST") {
      const state = await createSession(env);
      await recordEvent(env, "session_created", null, "web");
      return jsonResponse({
        session_id: state.session_id,
        prompt: buildAgentPrompt(state.session_id, siteUrl),
        guide_url: `${siteUrl}/api/sessions/${state.session_id}/guide`,
        mcp_url: `${siteUrl}/mcp?session=${state.session_id}`,
        session_url: `${siteUrl}/live?session=${state.session_id}`,
        state
      });
    }

    const sessionMatch = pathname.match(/^\/api\/sessions\/(on_[a-f0-9]{8,16})(?:\/(guide|event|answers))?$/i);
    if (sessionMatch) {
      const sessionId = sessionMatch[1];
      const subroute = sessionMatch[2] || "";
      const state = await getSession(env, sessionId);
      if (!state) {
        return jsonResponse({ error: "Session not found" }, 404);
      }

      if (subroute === "" && request.method === "GET") {
        return jsonResponse(state);
      }

      if (subroute === "guide" && request.method === "GET") {
        if (state.status === "waiting") {
          applySessionEvent(state, {
            type: "agent_connected",
            agent_name: "Your Agent",
            compute_mode: "local",
            message: "Agent opened the reality-proofing runbook. Scanning your local context..."
          });
          await saveSession(env, state);
        }
        return new Response(buildAgentGuide(sessionId, siteUrl), {
          headers: { "Content-Type": "text/markdown; charset=utf-8", ...CORS_HEADERS }
        });
      }

      if (subroute === "answers" && request.method === "GET") {
        const questions = state.questions || [];
        const layerNotes = (state.queue || [])
          .filter((x) => x.kind === "layer" && x.status === "answered" && x.response && x.response !== "Confirmed")
          .map((x) => ({ layer_id: x.layer_id, note: x.response }));
        return jsonResponse({
          session_id: state.session_id,
          status: state.status,
          unanswered_count: questions.filter((q) => !q.answer && !q.skipped).length,
          questions,
          layer_notes: layerNotes
        });
      }

      if (subroute === "answers" && request.method === "POST") {
        let body;
        try {
          body = await request.json();
        } catch {
          return jsonResponse({ error: "Invalid JSON payload" }, 400);
        }
        const itemId = String(body.item_id || body.question_id || "").trim();
        const answer = String(body.answer || "").trim();
        const skipped = Boolean(body.skipped);
        const confirm = Boolean(body.confirm);
        if (!itemId || (!skipped && !answer && !confirm)) {
          return jsonResponse({ error: "item_id (or question_id) and answer, confirm, or skipped=true are required" }, 400);
        }
        applySessionEvent(state, {
          type: "founder_answer",
          item_id: itemId,
          question_id: itemId,
          answer,
          skipped,
          confirm
        });
        await saveSession(env, state);
        return jsonResponse({ ok: true, state });
      }

      if (subroute === "event" && request.method === "POST") {
        let body;
        try {
          body = await request.json();
        } catch {
          return jsonResponse({ error: "Invalid JSON payload" }, 400);
        }

        // Allow locally computed Destiny v2.5 brief directly (zero cloud compute),
        // or fallback to running Destiny v2.5 here only if agent sent raw peel_input.
        if (body.type === "brief_complete") {
          let finalBrief = body.brief;
          let computeMode = body.compute_mode || "local";
          if (!finalBrief && body.peel_input) {
            finalBrief = await runDestinyOnion(body.peel_input);
            computeMode = "remote";
          }
          if (!finalBrief || !Array.isArray(finalBrief.risk_layers)) {
            return jsonResponse({ error: "brief_complete requires a valid Destiny brief or peel_input" }, 400);
          }
          let reportUrl = finalBrief.shareable_report_url || null;
          if (!reportUrl && env.DB) {
            try {
              reportUrl = await persistReport(env, finalBrief, { source: `session-${computeMode}` });
            } catch {
              reportUrl = null;
            }
          }
          applySessionEvent(state, {
            type: "brief_complete",
            brief: finalBrief,
            compute_mode: computeMode,
            report_url: reportUrl
          });
          await saveSession(env, state);
          await recordEvent(env, "session_completed", "peel_startup_onion", `session-${computeMode}`);
          return jsonResponse({ ok: true, report_url: reportUrl, state });
        }

        applySessionEvent(state, body);
        await saveSession(env, state);
        return jsonResponse({ ok: true, state });
      }

      return jsonResponse({ error: "Method not allowed" }, 405);
    }

    // ---- Interactive Browser Calculator API ----
    if (pathname === "/api/presets" && request.method === "GET") {
      return jsonResponse({ taxonomy: ONION_TAXONOMY, presets: DEMO_PRESETS });
    }

    if (pathname === "/api/peel" && request.method === "POST") {
      let input;
      try {
        input = await request.json();
      } catch {
        return jsonResponse({ error: "Invalid JSON payload" }, 400);
      }

      const base = input.preset && DEMO_PRESETS[input.preset] ? DEMO_PRESETS[input.preset] : {};
      const merged = {
        ...base,
        ...input,
        layers: input.layers ? { ...(base.layers || {}), ...input.layers } : base.layers,
        candidate_paths: input.candidate_paths || base.candidate_paths
      };

      const brief = await runDestinyOnion(merged);
      await recordEvent(env, "web_peel", "peel_startup_onion", "web");

      let reportUrl = null;
      if (input.save_shareable_report !== false) {
        try {
          reportUrl = await persistReport(env, brief, { source: "web" });
        } catch {
          reportUrl = null;
        }
      }
      if (reportUrl) {
        brief.shareable_report_url = reportUrl;
      }

      return jsonResponse(brief);
    }

    // ---- Opt-in Signup Capture (Weekly 10 Briefs / Cortex Upgrade) ----
    if (pathname === "/api/signup" && request.method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: "Invalid JSON payload" }, 400);
      }

      const email = String(body.email || "").trim().toLowerCase();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return jsonResponse({ error: "Please enter a valid work email address." }, 400);
      }

      if (env.DB) {
        await env.DB.prepare(
          `INSERT INTO onion_signups (email, x_handle, company_name, outermost_layer, report_id, utm_source, utm_medium, utm_campaign, utm_content)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            email.slice(0, 200),
            String(body.x_handle || "").trim().slice(0, 80) || null,
            String(body.company_name || "").trim().slice(0, 120) || null,
            String(body.outermost_layer || "").trim().slice(0, 12) || null,
            String(body.report_id || "").trim().slice(0, 40) || null,
            String(body.utm_source || "").trim().slice(0, 80) || null,
            String(body.utm_medium || "").trim().slice(0, 80) || null,
            String(body.utm_campaign || "").trim().slice(0, 80) || null,
            String(body.utm_content || "").trim().slice(0, 80) || null
          )
          .run();
      }

      return jsonResponse({
        ok: true,
        message: "Registered. You are queued for the next weekly computed Destiny brief and Mitosis Cortex early access."
      });
    }

    // ---- Aggregate Live Counters ----
    if (pathname === "/api/stats" && request.method === "GET") {
      if (!env.DB) {
        return jsonResponse({ reports_computed: 0, mcp_initializations: 0, mcp_tool_calls: 0, founder_signups: 0 });
      }
      const [reports, inits, calls, signups] = await Promise.all([
        env.DB.prepare("SELECT COUNT(*) as c FROM onion_reports").first(),
        env.DB.prepare("SELECT COUNT(*) as c FROM mcp_events WHERE event_type = 'initialize'").first(),
        env.DB.prepare("SELECT COUNT(*) as c FROM mcp_events WHERE event_type = 'tool_call'").first(),
        env.DB.prepare("SELECT COUNT(*) as c FROM onion_signups").first()
      ]);
      return jsonResponse({
        reports_computed: Number(reports?.c || 0),
        mcp_initializations: Number(inits?.c || 0),
        mcp_tool_calls: Number(calls?.c || 0),
        founder_signups: Number(signups?.c || 0)
      });
    }

    // ---- Shareable Report Page (/r/:id) ----
    if (pathname.startsWith("/r/") && request.method === "GET") {
      const reportId = pathname.slice(3).replace(/[^a-zA-Z0-9_-]/g, "");
      if (!reportId || !env.DB) {
        return new Response("Report not found", { status: 404 });
      }
      const row = await env.DB.prepare("SELECT brief_json FROM onion_reports WHERE id = ?").bind(reportId).first();
      if (!row?.brief_json) {
        return new Response("Report not found", { status: 404 });
      }
      const brief = JSON.parse(row.brief_json);
      return new Response(renderReportHtml(brief, reportId, siteUrl), {
        headers: { "Content-Type": "text/html; charset=utf-8" }
      });
    }

    // ---- Static Landing Page Assets ----
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response("Not found", { status: 404 });
  }
};
