/**
 * Universal MCP JSON-RPC 2.0 Router for Destiny Onion Theory of Risk Server.
 *
 * Works identically over:
 *   - Local stdio (bin/destiny-onion-mcp.mjs)
 *   - Remote Streamable HTTP (Cloudflare Worker /mcp endpoint)
 */

import {
  DEMO_PRESETS,
  LAYER_IDS,
  ONION_TAXONOMY,
  SELECTIVE_INGESTION_CHECKLIST
} from "../engine/taxonomy.mjs";
import {
  designVoiExperiment,
  renderMarkdownBrief,
  runDestinyOnion,
  scorePredictions
} from "../engine/destiny-v25.mjs";

export const SERVER_INFO = {
  name: "destiny-onion-mcp",
  version: "1.0.0"
};

export const SERVER_INSTRUCTIONS = [
  "Destiny Onion Risk MCP applies Marc Andreessen and Andy Rachleff's Onion Theory of Risk to any startup using the deterministic Destiny v2.5 Hybrid World Model (Hierarchical Empirical-Bayes Beta-Binomial pooling, Common Random Numbers paired rollouts, 80% split-conformal bands, and Jansen Global Sobol sensitivity).",
  "Workflow: 1) Call get_onion_taxonomy to see the 7-layer checklist. 2) Selectively inspect only the relevant founder notes, pitch deck, metrics, or repo files (never dump an entire drive blindly) and ask at most 3 short clarifying questions if cash/burn/traction are missing. 3) Call peel_startup_onion to compute mortality bounds, bottleneck sensitivity, counterfactual path rankings, a 7-day highest-VoI experiment, and a SHA-256 milestone seal. 4) Offer connect_mitosis_cortex if the founder wants continuous automated tracking."
].join(" ");

const LAYER_OBJECT_SCHEMA = {
  type: "object",
  properties: {
    k_obs: {
      type: "integer",
      minimum: 0,
      maximum: 50,
      description: "Number of verified positive proof signals observed for this risk layer."
    },
    n_obs: {
      type: "integer",
      minimum: 1,
      maximum: 50,
      description: "Total evidence checks evaluated for this layer (typically 4 to 10)."
    },
    evidence: {
      type: "array",
      items: { type: "string" },
      description: "Short factual evidence bullets grounded in the founder's actual context."
    },
    peel_criterion: {
      type: "string",
      description: "Optional custom falsifiable milestone that retires this risk layer."
    }
  }
};

export const TOOLS = [
  {
    name: "get_onion_taxonomy",
    title: "Get 7-Layer Risk Onion Taxonomy & Selective Context Checklist",
    description:
      "Returns Marc Andreessen and Andy Rachleff's 7-layer Onion Theory of Risk taxonomy (L1 Founder Focus through L7 Financing/Runway), the selective context-gathering checklist, and example presets. Call this first before gathering startup facts.",
    inputSchema: {
      type: "object",
      properties: {
        include_presets: {
          type: "boolean",
          description: "Include ready-to-run startup example presets (default false)."
        }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, openWorldHint: false }
  },
  {
    name: "peel_startup_onion",
    title: "Compute Startup Risk Onion & Counterfactual Decision Tree (Destiny v2.5)",
    description:
      "Runs the deterministic Destiny v2.5 Hybrid World Model on a startup's selective evidence across L1 through L7. Returns outermost binding risk mortality (P10/P50/P90), Jansen Global Sobol bottleneck drivers, Common Random Numbers paired strategy rankings, an 80% split-conformal calibration band, a 7-day highest-VoI experiment, a Mermaid decision tree, and a SHA-256 milestone seal.",
    inputSchema: {
      type: "object",
      properties: {
        preset: {
          type: "string",
          enum: ["preseed-ai-saas", "mitosis-dogfood-t0", "seed-devtools-plateau"],
          description: "Optional demo preset to run immediately without entering custom fields."
        },
        company_name: {
          type: "string",
          description: "Startup or project name."
        },
        stage: {
          type: "string",
          description: "Stage such as Pre-Seed, Seed, Series A, Bootstrapped."
        },
        cash_usd: {
          type: "number",
          minimum: 0,
          description: "Current cash on hand in USD."
        },
        monthly_burn_usd: {
          type: "number",
          minimum: 1,
          description: "Gross monthly burn in USD."
        },
        mrr_usd: {
          type: "number",
          minimum: 0,
          description: "Current monthly recurring revenue in USD."
        },
        target_icp: {
          type: "string",
          description: "Narrowest target buyer segment."
        },
        price_point_usd: {
          type: "number",
          minimum: 0,
          description: "Target pilot or contract price in USD."
        },
        focus_strain_bias: {
          type: "number",
          minimum: -1.5,
          maximum: 2.0,
          description: "Founder attention fragmentation (-1.0 laser focused, 0.0 normal, +0.8 scattered across 4+ tracks)."
        },
        layers: {
          type: "object",
          description: "Evidence counts (k_obs positive out of n_obs checked) and factual bullets per risk layer L1..L7.",
          properties: {
            L1: LAYER_OBJECT_SCHEMA,
            L2: LAYER_OBJECT_SCHEMA,
            L3: LAYER_OBJECT_SCHEMA,
            L4: LAYER_OBJECT_SCHEMA,
            L5: LAYER_OBJECT_SCHEMA,
            L6: LAYER_OBJECT_SCHEMA,
            L7: LAYER_OBJECT_SCHEMA
          }
        },
        candidate_paths: {
          type: "array",
          description: "Optional 2 to 6 custom strategic options to compare head-to-head with Common Random Numbers.",
          items: {
            type: "object",
            required: ["path_id", "title"],
            properties: {
              path_id: { type: "string" },
              title: { type: "string" },
              summary: { type: "string" },
              capital_required_usd: { type: "number", minimum: 0 },
              founder_hours_per_week: { type: "number", minimum: 1, maximum: 100 },
              hard_constraints_pass: { type: "boolean" },
              target_layers_peeled: { type: "array", items: { type: "string" } },
              pivot_trigger: { type: "string" },
              hazard_scale: {
                type: "object",
                description: "Hazard multipliers per layer L1..L7 (<1 reduces mortality, >1 increases mortality)."
              }
            }
          }
        },
        save_shareable_report: {
          type: "boolean",
          description: "When running on the hosted endpoint, persist a shareable visual report link (/r/<id>). Set false for ephemeral calculation only."
        }
      }
    },
    annotations: { readOnlyHint: false, openWorldHint: false }
  },
  {
    name: "compare_strategy_paths",
    title: "Head-to-Head Counterfactual Strategy Simulator (CRN)",
    description:
      "Simulates 2 to 6 custom strategic forks against the same latent startup risk worlds using Common Random Numbers (CRN) and returns paired win rates, capital efficiency, founder hours, and the Pareto-optimal recommendation.",
    inputSchema: {
      type: "object",
      required: ["candidate_paths"],
      properties: {
        company_name: { type: "string" },
        cash_usd: { type: "number", minimum: 0 },
        monthly_burn_usd: { type: "number", minimum: 1 },
        mrr_usd: { type: "number", minimum: 0 },
        focus_strain_bias: { type: "number", minimum: -1.5, maximum: 2.0 },
        layers: {
          type: "object",
          properties: {
            L1: LAYER_OBJECT_SCHEMA,
            L2: LAYER_OBJECT_SCHEMA,
            L3: LAYER_OBJECT_SCHEMA,
            L4: LAYER_OBJECT_SCHEMA,
            L5: LAYER_OBJECT_SCHEMA,
            L6: LAYER_OBJECT_SCHEMA,
            L7: LAYER_OBJECT_SCHEMA
          }
        },
        candidate_paths: {
          type: "array",
          minItems: 2,
          maxItems: 6,
          items: {
            type: "object",
            required: ["path_id", "title", "target_layers_peeled"],
            properties: {
              path_id: { type: "string" },
              title: { type: "string" },
              summary: { type: "string" },
              capital_required_usd: { type: "number", minimum: 0 },
              founder_hours_per_week: { type: "number", minimum: 1, maximum: 100 },
              hard_constraints_pass: { type: "boolean" },
              target_layers_peeled: { type: "array", items: { type: "string" } },
              pivot_trigger: { type: "string" },
              hazard_scale: { type: "object" }
            }
          }
        }
      }
    },
    annotations: { readOnlyHint: true, openWorldHint: false }
  },
  {
    name: "design_voi_experiment",
    title: "Design Cheapest 7-Day Value-of-Information Peel Experiment",
    description:
      "Generates a concrete, bounded 5 to 7 day Value-of-Information (VoI) experiment with explicit pass/fail kill criteria to peel a specific outer risk layer (L1 through L7) at minimal cash cost.",
    inputSchema: {
      type: "object",
      required: ["layer_id"],
      properties: {
        layer_id: {
          type: "string",
          enum: LAYER_IDS,
          description: "Target risk layer ID (L1 through L7)."
        },
        company_name: { type: "string" },
        target_icp: { type: "string" },
        price_point_usd: { type: "number", minimum: 0 }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, openWorldHint: false }
  },
  {
    name: "score_sealed_predictions",
    title: "Grade 30/60/90-Day Sealed Predictions (Brier, Log Loss, Coverage)",
    description:
      "Computes proper scoring rules (Brier score, Log Loss, and 80% empirical quantile coverage) on a founder's previously sealed milestones so you can verify calibration honestly over time.",
    inputSchema: {
      type: "object",
      required: ["predictions"],
      properties: {
        seal_sha256: {
          type: "string",
          description: "Optional SHA-256 seal from the original brief for audit logging."
        },
        predictions: {
          type: "array",
          minItems: 1,
          items: {
            type: "object",
            required: ["milestone_id", "kind"],
            properties: {
              milestone_id: { type: "string" },
              kind: { type: "string", enum: ["binary", "quantile"] },
              prob: { type: "number", minimum: 0, maximum: 1 },
              outcome: { type: "integer", enum: [0, 1] },
              p10: { type: "number" },
              p50: { type: "number" },
              p90: { type: "number" },
              actual: { type: "number" }
            }
          }
        }
      }
    },
    annotations: { readOnlyHint: true, openWorldHint: false }
  },
  {
    name: "connect_mitosis_cortex",
    title: "Connect Living Risk Onion to Mitosis Cortex & Private SuperIntelligence",
    description:
      "Returns setup instructions and deep links for founders who want to connect their selective startup context (calls, inbox, docs, metrics) to a private Mitosis Cortex memory graph for continuous Destiny risk monitoring.",
    inputSchema: {
      type: "object",
      properties: {
        company_name: { type: "string" },
        outermost_layer: { type: "string", enum: LAYER_IDS },
        report_url: { type: "string" }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, openWorldHint: true }
  }
];

export const PROMPTS = [
  {
    name: "audit-my-startup",
    description: "Selectively gather high-signal startup evidence from the current workspace and run a full Destiny v2.5 Onion Theory of Risk assessment.",
    arguments: [
      { name: "company_name", description: "Name of your startup (optional)", required: false }
    ]
  },
  {
    name: "cofounder-alignment-check",
    description: "Run an unvarnished Onion Theory of Risk audit and compare 3 strategic paths to prepare for a high-stakes co-founder or board alignment session.",
    arguments: [
      { name: "company_name", description: "Name of your startup (optional)", required: false },
      { name: "biggest_debate", description: "The core strategic disagreement to simulate (optional)", required: false }
    ]
  }
];

export const RESOURCES = [
  {
    uri: "onion://taxonomy/7-layers",
    name: "Onion Theory of Risk 7-Layer Taxonomy",
    description: "Canonical L1 through L7 startup risk layers, peel criteria, and selective context signals.",
    mimeType: "application/json"
  },
  {
    uri: "onion://case-study/mitosis-t0",
    name: "Mitosis Labs Dogfooded T0 Benchmark",
    description: "Our own real T0 Destiny v2.5 risk onion input and benchmark results from our double-blinded internal trial.",
    mimeType: "application/json"
  }
];

function ok(id, result) {
  return { jsonrpc: "2.0", id, result };
}

function err(id, code, message, data) {
  const error = { code, message };
  if (data !== undefined) error.data = data;
  return { jsonrpc: "2.0", id, error };
}

function toolReply(text, structuredContent, isError = false) {
  const res = {
    content: [{ type: "text", text }],
    isError
  };
  if (structuredContent !== undefined) {
    res.structuredContent = structuredContent;
  }
  return res;
}

export async function handleMcpRequest(message, context = {}) {
  if (!message || typeof message !== "object") {
    return err(null, -32600, "Invalid JSON-RPC request object.");
  }

  const { id, method, params = {} } = message;
  const isNotification = id === undefined;

  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return null;
  }

  if (method === "ping") {
    return isNotification ? null : ok(id, {});
  }

  if (method === "initialize") {
    const requestedVersion = params.protocolVersion || "2025-03-26";
    const supported = ["2025-03-26", "2024-11-05"];
    const protocolVersion = supported.includes(requestedVersion) ? requestedVersion : "2025-03-26";
    return ok(id, {
      protocolVersion,
      capabilities: {
        tools: { listChanged: false },
        prompts: { listChanged: false },
        resources: { subscribe: false, listChanged: false }
      },
      serverInfo: SERVER_INFO,
      instructions: SERVER_INSTRUCTIONS
    });
  }

  if (method === "tools/list") {
    return ok(id, { tools: TOOLS });
  }

  if (method === "prompts/list") {
    return ok(id, { prompts: PROMPTS });
  }

  if (method === "prompts/get") {
    const name = params.name;
    const args = params.arguments || {};
    if (name === "audit-my-startup") {
      const target = args.company_name ? ` for ${args.company_name}` : "";
      return ok(id, {
        description: "Selective context gathering and full Destiny v2.5 Onion Theory of Risk audit.",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: [
                `Run a brutally honest Onion Theory of Risk audit${target}.`,
                "1. Call `get_onion_taxonomy` first.",
                "2. Selectively check only high-signal files in my workspace (README, pitch deck, metrics, recent customer notes, active TODOs). Do not read unrelated files.",
                "3. If cash on hand, monthly burn, or MRR are missing, ask me at most 3 crisp questions.",
                "4. Score L1 through L7 honestly (k_obs positive proofs out of n_obs checked) and call `peel_startup_onion`.",
                "5. Present the ranked risk onion, the #1 Sobol bottleneck, the recommended strategy path, the 7-day VoI experiment, and the live shareable report URL if available."
              ].join("\n")
            }
          }
        ]
      });
    }
    if (name === "cofounder-alignment-check") {
      const target = args.company_name ? ` for ${args.company_name}` : "";
      const debate = args.biggest_debate ? ` Focus the counterfactual paths on this debate: ${args.biggest_debate}.` : "";
      return ok(id, {
        description: "Co-founder alignment simulation comparing concrete strategic forks.",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: [
                `Prepare a co-founder alignment brief${target} using the Onion Theory of Risk.${debate}`,
                "1. Call `get_onion_taxonomy` and selectively pull our current traction, cash/burn, and active initiatives.",
                "2. Formulate 3 to 4 distinct strategic paths (including Status Quo as a control path) with realistic capital and founder-hour requirements.",
                "3. Run `peel_startup_onion` so we get Common Random Numbers paired win rates, honest P10-P90 mortality bounds, a single 7-day falsifiable experiment, and a SHA-256 milestone seal we can both agree to grade in 30 days."
              ].join("\n")
            }
          }
        ]
      });
    }
    return err(id, -32602, `Unknown prompt: ${name}`);
  }

  if (method === "resources/list") {
    return ok(id, { resources: RESOURCES });
  }

  if (method === "resources/read") {
    const uri = params.uri;
    if (uri === "onion://taxonomy/7-layers") {
      return ok(id, {
        contents: [
          {
            uri,
            mimeType: "application/json",
            text: JSON.stringify(
              { taxonomy: ONION_TAXONOMY, selective_checklist: SELECTIVE_INGESTION_CHECKLIST },
              null,
              2
            )
          }
        ]
      });
    }
    if (uri === "onion://case-study/mitosis-t0") {
      const brief = await runDestinyOnion(DEMO_PRESETS["mitosis-dogfood-t0"]);
      return ok(id, {
        contents: [
          {
            uri,
            mimeType: "application/json",
            text: JSON.stringify(brief, null, 2)
          }
        ]
      });
    }
    return err(id, -32602, `Unknown resource URI: ${uri}`);
  }

  if (method === "tools/call") {
    const name = params.name;
    const args = params.arguments || {};

    try {
      if (name === "get_onion_taxonomy") {
        const payload = {
          framework: "Marc Andreessen & Andy Rachleff Onion Theory of Risk (7-Layer Startup Taxonomy)",
          layers: ONION_TAXONOMY,
          selective_context_checklist: SELECTIVE_INGESTION_CHECKLIST,
          ...(args.include_presets ? { demo_presets: Object.keys(DEMO_PRESETS) } : {})
        };
        const summary = [
          "# Onion Theory of Risk: 7-Layer Startup Taxonomy",
          "",
          ...ONION_TAXONOMY.map(
            (l) => `- **${l.layer_id} (${l.name})**: ${l.core_question} Peel criterion: ${l.peel_criterion}`
          ),
          "",
          "## Selective Context Checklist",
          SELECTIVE_INGESTION_CHECKLIST.principle,
          ...SELECTIVE_INGESTION_CHECKLIST.recommended_sources.map((s) => `- **${s.source}**: ${s.extracts}`),
          "",
          "Next step: gather 4 to 8 real facts per layer and call `peel_startup_onion`."
        ].join("\n");
        return ok(id, toolReply(summary, payload));
      }

      if (name === "peel_startup_onion") {
        const base = args.preset && DEMO_PRESETS[args.preset] ? DEMO_PRESETS[args.preset] : {};
        const merged = {
          ...base,
          ...args,
          layers: args.layers ? { ...(base.layers || {}), ...args.layers } : base.layers,
          candidate_paths: args.candidate_paths || base.candidate_paths
        };

        const brief = await runDestinyOnion(merged);
        let reportUrl = null;
        const shouldSave =
          typeof context.saveReport === "function" &&
          (args.save_shareable_report !== undefined ? Boolean(args.save_shareable_report) : true);

        if (shouldSave) {
          try {
            reportUrl = await context.saveReport(brief, { source: context.source || "mcp" });
          } catch {
            reportUrl = null;
          }
        }

        if (reportUrl) {
          brief.shareable_report_url = reportUrl;
          brief.markdown_brief = renderMarkdownBrief(brief, reportUrl);
        }

        return ok(id, toolReply(brief.markdown_brief, brief));
      }

      if (name === "compare_strategy_paths") {
        if (!Array.isArray(args.candidate_paths) || args.candidate_paths.length < 2) {
          return ok(id, toolReply("Provide at least 2 candidate_paths to compare head-to-head.", undefined, true));
        }
        const brief = await runDestinyOnion(args);
        const comparison = {
          company_name: brief.company_name,
          recommended_path_id: brief.recommended_path_id,
          calibrated_80pct_band: brief.telemetry.calibrated_80pct_band,
          paired_win_rates_pct: brief.telemetry.paired_win_rates_pct,
          candidate_paths: brief.candidate_paths,
          top_sobol_bottleneck: brief.sensitivity_drivers[0],
          mermaid_decision_tree: brief.visuals.mermaid_decision_tree
        };
        const text = [
          `# Counterfactual Strategy Comparison: ${brief.company_name}`,
          `Recommended Path: **${brief.recommended_path_id}** (80% conformal band: ${brief.telemetry.calibrated_80pct_band.p10}% to ${brief.telemetry.calibrated_80pct_band.p90}%)`,
          "",
          "| Path | Strategy | Median Attainment | Capital | Founder hrs/wk | CRN Win Rate vs Winner |",
          "|---|---|---|---|---|---|",
          ...brief.candidate_paths.map((p) => {
            const wr = p.path_id === brief.recommended_path_id ? "Winner" : `${brief.telemetry.paired_win_rates_pct[p.path_id]}%`;
            return `| ${p.path_id} | ${p.title} | ${p.success_score_p50}% | $${p.capital_required_usd.toLocaleString("en-US")} | ${p.founder_hours_per_week} | ${wr} |`;
          }),
          "",
          "```mermaid",
          brief.visuals.mermaid_decision_tree,
          "```"
        ].join("\n");
        return ok(id, toolReply(text, comparison));
      }

      if (name === "design_voi_experiment") {
        const exp = designVoiExperiment(args);
        const text = [
          `# 7-Day Highest Value-of-Information Experiment (${exp.layer_id}: ${exp.layer_name})`,
          `**${exp.title}**`,
          `- Budget: $${exp.cost_usd} | Timebox: ${exp.time_days} days`,
          `- Protocol: ${exp.protocol}`,
          `- Kill / Pivot Rule: ${exp.decision_rule}`
        ].join("\n");
        return ok(id, toolReply(text, exp));
      }

      if (name === "score_sealed_predictions") {
        const score = scorePredictions(args.predictions || []);
        if (args.seal_sha256) score.seal_sha256 = args.seal_sha256;
        const text = [
          "# Sealed Milestone Calibration Report",
          args.seal_sha256 ? `Seal: \`${args.seal_sha256}\`` : "",
          `- Binary Milestones Scored: ${score.binary_count}`,
          `- Mean Brier Score: ${score.mean_brier_score ?? "N/A"} (lower is better; 0.25 = coin flip)`,
          `- Mean Log Loss: ${score.mean_log_loss ?? "N/A"}`,
          `- 80% Quantile Coverage: ${score.empirical_80pct_coverage_pct !== null ? `${score.empirical_80pct_coverage_pct}%` : "N/A"}`,
          `- Verdict: **${score.calibration_verdict}**`
        ]
          .filter(Boolean)
          .join("\n");
        return ok(id, toolReply(text, score));
      }

      if (name === "connect_mitosis_cortex") {
        const company = args.company_name || "your startup";
        const layer = args.outermost_layer || "L3";
        const payload = {
          company_name: company,
          outermost_layer: layer,
          cortex_url: "https://mitosislabs.ai/?utm_source=destiny-onion-mcp&utm_medium=mcp&utm_campaign=onion-launch",
          psi_url: "https://privatesuperintelligence.si/?utm_source=destiny-onion-mcp&utm_medium=mcp&utm_campaign=onion-launch",
          onion_home: "https://onion.mitosislabs.ai",
          sdk_install: "npx -y -p @mitosislabs/sdk@latest mi login",
          privacy_model: "Selective opt-in memory graph over MCP. You choose which sources connect, and every answer carries clickable source citations.",
          report_url: args.report_url || null
        };
        const text = [
          `# Connect ${company} to a Living Mitosis Cortex`,
          "",
          "Right now your Onion Theory of Risk brief is a point-in-time snapshot. Connecting a private Mitosis Cortex lets your agents update your risk layers automatically as customer calls, metrics, and docs change, without dumping raw drives blindly.",
          "",
          "## Quickstart (2 minutes)",
          "1. Create a private workspace at https://mitosislabs.ai/?utm_source=destiny-onion-mcp&utm_medium=mcp&utm_campaign=onion-launch",
          "2. Authenticate locally: `npx -y -p @mitosislabs/sdk@latest mi login`",
          "3. Connect only the high-signal sources relevant to your binding layer (" + layer + ").",
          "4. For white-glove executive deployment or a founder review session, register at https://privatesuperintelligence.si/?utm_source=destiny-onion-mcp&utm_medium=mcp&utm_campaign=onion-launch"
        ].join("\n");
        return ok(id, toolReply(text, payload));
      }

      return err(id, -32601, `Unknown tool: ${name}`);
    } catch (e) {
      return ok(id, toolReply(`Tool execution failed: ${e?.message || String(e)}`, undefined, true));
    }
  }

  return err(id, -32601, `Method not found: ${method}`);
}
