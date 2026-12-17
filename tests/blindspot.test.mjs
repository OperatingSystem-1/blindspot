import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { DEMO_PRESETS } from "../src/engine/taxonomy.mjs";
import { fitHierarchicalEB, runDestinyOnion, scorePredictions } from "../src/engine/destiny-v25.mjs";
import { handleMcpRequest } from "../src/mcp/protocol.mjs";
import worker from "../src/worker/index.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BIN_PATH = path.resolve(__dirname, "../bin/blindspot-mcp.mjs");

test("Destiny v2.5 engine produces honest epistemic intervals, global Sobol L1 sensitivity, and CRN discrimination", async () => {
  const brief = await runDestinyOnion(DEMO_PRESETS["mitosis-dogfood-t0"]);

  assert.equal(brief.engine, "destiny-v2.5-hybrid");
  assert.equal(brief.risk_layers.length, 7);
  assert.match(brief.prediction_seal_sha256, /^[a-f0-9]{64}$/);
  assert.ok(brief.onion_score && brief.onion_score.score_p50 >= 0 && brief.onion_score.score_p50 <= 100);
  assert.ok(brief.onion_score.score_p10 <= brief.onion_score.score_p50 && brief.onion_score.score_p50 <= brief.onion_score.score_p90);

  // Epistemic width must reflect small-sample uncertainty (no fake <2% error bars)
  for (const layer of brief.risk_layers) {
    assert.ok(layer.uncertainty_width >= 10, `Expected honest epistemic width on ${layer.layer_id}, got ${layer.uncertainty_width}`);
  }

  // Global Sobol should detect upstream L1 focus bottleneck in top 2
  const top2Params = brief.sensitivity_drivers.slice(0, 2).map((d) => d.param);
  assert.ok(
    top2Params.some((p) => p.startsWith("L1")),
    `Expected L1 in top 2 Sobol drivers, got ${top2Params.join(", ")}`
  );

  // Recommended path beats Status Quo P4 in >90% of CRN worlds
  assert.notEqual(brief.recommended_path_id, "P4");
  assert.ok(
    brief.telemetry.paired_win_rates_pct.P4 >= 90,
    `Expected recommended path to beat Status Quo P4 in >=90% of CRN worlds, got ${brief.telemetry.paired_win_rates_pct.P4}`
  );

  // Split-conformal band is well-ordered
  const band = brief.telemetry.calibrated_80pct_band;
  assert.ok(band.p10 <= band.center && band.center <= band.p90);
});

test("Empirical-Bayes hierarchical pooling matches expected range on sparse counts", () => {
  const { mu0, kappa } = fitHierarchicalEB(DEMO_PRESETS["preseed-ai-saas"].layers);
  assert.ok(mu0 > 0.15 && mu0 < 0.60, `Unexpected pooled mu0=${mu0}`);
  assert.ok(kappa >= 1.0 && kappa <= 60.0, `Unexpected kappa=${kappa}`);
});

test("Proper scoring rules compute exact Brier score, Log Loss, and 80% coverage", () => {
  const res = scorePredictions([
    { milestone_id: "M1", kind: "binary", prob: 0.8, outcome: 1 },
    { milestone_id: "M2", kind: "binary", prob: 0.2, outcome: 0 },
    { milestone_id: "M3", kind: "quantile", p10: 2.0, p50: 4.5, p90: 7.0, actual: 5.0 }
  ]);
  assert.equal(res.mean_brier_score, 0.04);
  assert.equal(res.empirical_80pct_coverage_pct, 100);
  assert.match(res.calibration_verdict, /Superforecaster/);
});

test("MCP protocol router handles initialize, tools/list, tools/call, prompts, and resources", async () => {
  const init = await handleMcpRequest({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } });
  assert.equal(init.result.serverInfo.name, "blindspot");

  const listed = await handleMcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.equal(listed.result.tools.length, 9);

  const tax = await handleMcpRequest({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_onion_taxonomy", arguments: {} } });
  assert.equal(tax.result.isError, false);
  assert.equal(tax.result.structuredContent.layers.length, 7);

  const peeled = await handleMcpRequest(
    { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "peel_startup_onion", arguments: { preset: "preseed-ai-saas" } } },
    { saveReport: async () => "https://blindspot.mitosislabs.ai/r/test123" }
  );
  assert.equal(peeled.result.isError, false);
  assert.equal(peeled.result.structuredContent.shareable_report_url, "https://blindspot.mitosislabs.ai/r/test123");

  const prompt = await handleMcpRequest({ jsonrpc: "2.0", id: 5, method: "prompts/get", params: { name: "audit-my-startup", arguments: { company_name: "Acme" } } });
  assert.equal(prompt.result.messages.length, 1);

  const resource = await handleMcpRequest({ jsonrpc: "2.0", id: 6, method: "resources/read", params: { uri: "onion://taxonomy/7-layers" } });
  assert.equal(resource.result.contents[0].mimeType, "application/json");
});

test("Local stdio binary executes full MCP JSON-RPC session cleanly", async () => {
  const proc = spawn(process.execPath, [BIN_PATH], { stdio: ["pipe", "pipe", "pipe"] });
  let out = "";
  proc.stdout.on("data", (chunk) => {
    out += chunk.toString("utf8");
  });

  proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 10, method: "initialize", params: {} }) + "\n");
  proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 11, method: "tools/call", params: { name: "design_voi_experiment", arguments: { layer_id: "L3", company_name: "TestCo" } } }) + "\n");
  proc.stdin.end();

  await new Promise((resolve) => proc.on("close", resolve));
  const lines = out.trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.length, 2);
  assert.equal(lines[0].id, 10);
  assert.equal(lines[0].result.serverInfo.name, "blindspot");
  assert.equal(lines[1].id, 11);
  assert.equal(lines[1].result.structuredContent.layer_id, "L3");
});

test("Cloudflare Worker serves /healthz, /.well-known/mcp.json, /llms.txt, POST /mcp, and POST /api/peel", async () => {
  const env = { SITE_URL: "https://blindspot.mitosislabs.ai" };

  const health = await worker.fetch(new Request("https://blindspot.mitosislabs.ai/healthz"), env);
  assert.equal(health.status, 200);

  const wellKnown = await worker.fetch(new Request("https://blindspot.mitosislabs.ai/.well-known/mcp.json"), env);
  const wkJson = await wellKnown.json();
  assert.equal(wkJson.transport.url, "https://blindspot.mitosislabs.ai/mcp");

  const mcpRes = await worker.fetch(
    new Request("https://blindspot.mitosislabs.ai/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 99, method: "tools/list" })
    }),
    env
  );
  const mcpJson = await mcpRes.json();
  assert.equal(mcpJson.result.tools.length, 9);

  const peelRes = await worker.fetch(
    new Request("https://blindspot.mitosislabs.ai/api/peel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preset: "seed-devtools-plateau", save_shareable_report: false })
    }),
    env
  );
  const peelJson = await peelRes.json();
  assert.equal(peelJson.risk_layers.length, 7);
  assert.ok(typeof peelJson.onion_score.score_p50 === "number");
});

test("Live session lifecycle: create -> guide -> layer stream -> blank-filling Q&A -> local compute brief_complete", async () => {
  const env = { SITE_URL: "https://blindspot.mitosislabs.ai" };

  // 1. Create live session
  const createRes = await worker.fetch(
    new Request("https://blindspot.mitosislabs.ai/api/sessions", { method: "POST" }),
    env
  );
  assert.equal(createRes.status, 200);
  const created = await createRes.json();
  const sid = created.session_id;
  assert.match(sid, /^on_[a-f0-9]{10}$/);
  assert.ok(created.prompt.includes(sid));
  assert.equal(created.state.status, "waiting");

  // 2. Agent opens runbook -> session flips to active immediately
  const guideRes = await worker.fetch(
    new Request(`https://blindspot.mitosislabs.ai/api/sessions/${sid}/guide`),
    env
  );
  assert.equal(guideRes.status, 200);
  const guideText = await guideRes.text();
  assert.ok(guideText.includes("--compute"));

  const afterGuide = await (
    await worker.fetch(new Request(`https://blindspot.mitosislabs.ai/api/sessions/${sid}`), env)
  ).json();
  assert.equal(afterGuide.status, "active");

  // 3. Agent streams L3 layer progress
  const layerRes = await worker.fetch(
    new Request(`https://blindspot.mitosislabs.ai/api/sessions/${sid}/event`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "layer_update",
        layer_id: "L3",
        k_obs: 2,
        n_obs: 6,
        summary: "2 paying pilots found in billing notes.",
        evidence: ["2 paid pilots at $1,500/mo"],
        source_checked: "stripe-export.csv"
      })
    }),
    env
  );
  assert.equal(layerRes.status, 200);
  const afterLayer = await layerRes.json();
  assert.equal(afterLayer.state.layers.L3.k_obs, 2);
  assert.equal(afterLayer.state.preliminary_score.layers_scored, 1);

  // 4. Agent asks two blank-filling questions -> queued FIFO after layer finding
  const qRes = await worker.fetch(
    new Request(`https://blindspot.mitosislabs.ai/api/sessions/${sid}/event`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "ask_question",
        question_id: "q_runway",
        layer_id: "L7",
        question: "What is your current cash on hand and monthly burn?"
      })
    }),
    env
  );
  const afterQ = await qRes.json();
  assert.equal(afterQ.state.status, "needs_input");
  assert.equal(afterQ.state.questions.length, 1);

  await worker.fetch(
    new Request(`https://blindspot.mitosislabs.ai/api/sessions/${sid}/event`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "ask_question",
        question_id: "q_objection",
        layer_id: "L3",
        question: "What is the top reason prospects say no?"
      })
    }),
    env
  );

  // 5. Founder answers first question and skips second question one by one
  const ansRes = await worker.fetch(
    new Request(`https://blindspot.mitosislabs.ai/api/sessions/${sid}/answers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question_id: "q_runway", answer: "$120k cash, $15k/mo burn" })
    }),
    env
  );
  const afterAns = await ansRes.json();
  assert.equal(afterAns.state.status, "needs_input");

  const skipRes = await worker.fetch(
    new Request(`https://blindspot.mitosislabs.ai/api/sessions/${sid}/answers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question_id: "q_objection", skipped: true })
    }),
    env
  );
  const afterSkip = await skipRes.json();
  assert.equal(afterSkip.state.status, "active");

  // 6. Agent reads founder answers (answered + skipped both resolved)
  const readAns = await (
    await worker.fetch(new Request(`https://blindspot.mitosislabs.ai/api/sessions/${sid}/answers`), env)
  ).json();
  assert.equal(readAns.unanswered_count, 0);
  assert.equal(readAns.questions[0].answer, "$120k cash, $15k/mo burn");
  assert.equal(readAns.questions[1].skipped, true);

  // 7. Compute Destiny v2.5 locally via CLI --compute and push brief_complete
  const cliProc = spawn(process.execPath, [BIN_PATH, "--compute"], { stdio: ["pipe", "pipe", "pipe"] });
  let cliOut = "";
  cliProc.stdout.on("data", (c) => {
    cliOut += c.toString("utf8");
  });
  cliProc.stdin.write(JSON.stringify(DEMO_PRESETS["preseed-ai-saas"]));
  cliProc.stdin.end();
  await new Promise((resolve) => cliProc.on("close", resolve));
  const localBrief = JSON.parse(cliOut);
  assert.ok(localBrief.onion_score.score_p50 > 0);

  const doneRes = await worker.fetch(
    new Request(`https://blindspot.mitosislabs.ai/api/sessions/${sid}/event`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "brief_complete", brief: localBrief, compute_mode: "local" })
    }),
    env
  );
  const doneJson = await doneRes.json();
  assert.equal(doneJson.state.status, "completed");
  assert.equal(doneJson.state.compute_mode, "local");
  assert.equal(doneJson.state.brief.onion_score.score_p50, localBrief.onion_score.score_p50);
});
