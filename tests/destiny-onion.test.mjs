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
const BIN_PATH = path.resolve(__dirname, "../bin/destiny-onion-mcp.mjs");

test("Destiny v2.5 engine produces honest epistemic intervals, global Sobol L1 sensitivity, and CRN discrimination", async () => {
  const brief = await runDestinyOnion(DEMO_PRESETS["mitosis-dogfood-t0"]);

  assert.equal(brief.engine, "destiny-v2.5-hybrid");
  assert.equal(brief.risk_layers.length, 7);
  assert.match(brief.prediction_seal_sha256, /^[a-f0-9]{64}$/);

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
  assert.equal(init.result.serverInfo.name, "destiny-onion-mcp");

  const listed = await handleMcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.equal(listed.result.tools.length, 6);

  const tax = await handleMcpRequest({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_onion_taxonomy", arguments: {} } });
  assert.equal(tax.result.isError, false);
  assert.equal(tax.result.structuredContent.layers.length, 7);

  const peeled = await handleMcpRequest(
    { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "peel_startup_onion", arguments: { preset: "preseed-ai-saas" } } },
    { saveReport: async () => "https://onion.mitosislabs.ai/r/test123" }
  );
  assert.equal(peeled.result.isError, false);
  assert.equal(peeled.result.structuredContent.shareable_report_url, "https://onion.mitosislabs.ai/r/test123");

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
  assert.equal(lines[0].result.serverInfo.name, "destiny-onion-mcp");
  assert.equal(lines[1].id, 11);
  assert.equal(lines[1].result.structuredContent.layer_id, "L3");
});

test("Cloudflare Worker serves /healthz, /.well-known/mcp.json, /llms.txt, POST /mcp, and POST /api/peel", async () => {
  const env = { SITE_URL: "https://onion.mitosislabs.ai" };

  const health = await worker.fetch(new Request("https://onion.mitosislabs.ai/healthz"), env);
  assert.equal(health.status, 200);

  const wellKnown = await worker.fetch(new Request("https://onion.mitosislabs.ai/.well-known/mcp.json"), env);
  const wkJson = await wellKnown.json();
  assert.equal(wkJson.transport.url, "https://onion.mitosislabs.ai/mcp");

  const mcpRes = await worker.fetch(
    new Request("https://onion.mitosislabs.ai/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 99, method: "tools/list" })
    }),
    env
  );
  const mcpJson = await mcpRes.json();
  assert.equal(mcpJson.result.tools.length, 6);

  const peelRes = await worker.fetch(
    new Request("https://onion.mitosislabs.ai/api/peel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preset: "seed-devtools-plateau", save_shareable_report: false })
    }),
    env
  );
  const peelJson = await peelRes.json();
  assert.equal(peelJson.risk_layers.length, 7);
});
