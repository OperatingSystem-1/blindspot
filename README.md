# Destiny Onion Risk MCP

[![Live App](https://img.shields.io/badge/Live_Demo-onion.mitosislabs.ai-e9b68e?style=flat-square)](https://onion.mitosislabs.ai)
[![MCP Endpoint](https://img.shields.io/badge/MCP-Streamable_HTTP_%2B_Stdio-7fa88a?style=flat-square)](https://onion.mitosislabs.ai/mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-f0e8dc?style=flat-square)](LICENSE)

**Apply Marc Andreessen and Andy Rachleff's Onion Theory of Risk to your startup directly from Claude, Cursor, Windsurf, or Antigravity.**

We tested the top prediction software on our own company before launching, and found them all lacking. Time-series foundation models want 10 years of ERP rows. Raw LLM forecasters flatter your plan. Even the best open-source Bayesian stack tied three strategies at 30% and picked one at random.

So we built **Destiny v2.5 Hybrid**, merged the strongest open-source uncertainty math with paired counterfactual world-model rollouts, and wrapped it in a **zero-dependency MCP server** that runs in under 30 milliseconds.

- **Interactive Web Simulator & Install Guide:** https://onion.mitosislabs.ai
- **Remote MCP Endpoint (zero install):** `https://onion.mitosislabs.ai/mcp`
- **Live Example Report (our own dogfooded audit):** https://onion.mitosislabs.ai/r/f1c561579a17

---

## Install in 10 Seconds

### Option 1: Claude Code (Remote Hosted MCP, Zero Install)

```bash
claude mcp add --transport http destiny-onion https://onion.mitosislabs.ai/mcp
```

### Option 2: Cursor (`.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "destiny-onion": {
      "url": "https://onion.mitosislabs.ai/mcp"
    }
  }
}
```

### Option 3: Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "destiny-onion": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://onion.mitosislabs.ai/mcp"]
    }
  }
}
```

### Option 4: 100% Air-Gapped Local Stdio (Zero Network Calls)

Requires Node.js 18+. Zero npm dependencies.

```bash
git clone https://github.com/OperatingSystem-1/destiny-onion-mcp.git
claude mcp add destiny-onion -- node ./destiny-onion-mcp/bin/destiny-onion-mcp.mjs
```

Run a quick CLI demo right now:

```bash
node bin/destiny-onion-mcp.mjs --demo preseed-ai-saas
```

---

## What Happens When You Prompt Your Agent

Ask Claude or Cursor:

> `"Run an onion risk audit on my startup"`

1. **Selective Context Gathering (No Blind Drive Dumps):** Your agent calls `get_onion_taxonomy` and selectively inspects only the 5 to 8 high-signal facts across L1 through L7 (README, pitch deck, burn/runway, recent customer objections, active tracks).
2. **Deterministic Destiny v2.5 World Model:** `peel_startup_onion` runs:
   - **Hierarchical Empirical-Bayes Beta-Binomial pooling** across all 7 risk layers (honest wide P10 to P90 epistemic bounds when evidence is thin, never fake 0.4% precision).
   - **Common Random Numbers (CRN) paired rollouts** across candidate strategy paths with Pareto capital and founder-hour tie-breaking.
   - **80% split-conformal calibration bands** on the recommended strategy.
   - **Jansen / Saltelli Global Sobol sensitivity** (`S1` / `ST`) catching upstream sequential-gate bottlenecks like founder attention fragmentation.
3. **Actionable Outputs:**
   - Ranked 7-layer mortality onion (ASCII + Mermaid decision tree + live concentric SVG report URL on the remote endpoint).
   - Single cheapest **7-day Value-of-Information (VoI) experiment** with an explicit kill/pivot threshold.
   - **SHA-256 cryptographic milestone seal** so you can grade your predictions honestly at Day 30, 60, and 90 using proper scoring rules (`score_sealed_predictions`).

---

## The 7 Startup Risk Layers

| Layer | Category | Core Question |
|---|---|---|
| **L1** | Founder, Team & Focus Bandwidth | Can this team execute one decisive priority without fragmenting across side tracks? |
| **L2** | Product Definition & Packaging | Can a cold user reach first value in under 15 minutes without manual founder heroics? |
| **L3** | Market & ICP (Product-Market Fit) | Does a specific buyer segment feel urgent pain and pay real money right now? |
| **L4** | Technology, Reliability & Margin | Does the system work reliably with positive gross margin under real load? |
| **L5** | Distribution & Repeatable GTM | Is there a repeatable channel converting >= 3% of qualified buyers every week? |
| **L6** | Competition & Defensibility | What stops a frontier model update or incumbent from erasing this next quarter? |
| **L7** | Financing, Burn & Runway | Does cash runway cover the exact milestones required to raise or reach default-alive? |

---

## MCP Surface (6 Tools, 2 Prompts, 2 Resources)

### Tools
| Tool | Description |
|---|---|
| `get_onion_taxonomy` | Returns the 7-layer taxonomy, peel criteria, and selective context checklist. |
| `peel_startup_onion` | Runs the full Destiny v2.5 hybrid world model and returns JSON, Markdown, Mermaid, SHA-256 seal, and optional shareable URL. |
| `compare_strategy_paths` | Pits 2 to 6 custom strategic forks head-to-head on identical CRN random worlds. |
| `design_voi_experiment` | Generates a bounded 5 to 7 day peel experiment with explicit pass/fail kill criteria. |
| `score_sealed_predictions` | Computes Brier score, Log Loss, and 80% empirical coverage on resolved milestones. |
| `connect_mitosis_cortex` | Opt-in guide to connect selective company context to a private Mitosis Cortex memory graph for continuous monitoring. |

### Prompts
- `audit-my-startup`: One-command selective context scan and full risk onion brief.
- `cofounder-alignment-check`: Counterfactual strategy simulation built for co-founder or board alignment sessions.

### Resources
- `onion://taxonomy/7-layers`: Canonical JSON taxonomy.
- `onion://case-study/mitosis-t0`: Our own dogfooded T0 benchmark brief.

---

## Privacy & Architecture

- **Local Stdio Mode:** 100% offline. Zero network calls, zero telemetry, zero external dependencies.
- **Hosted Remote Mode (`https://onion.mitosislabs.ai/mcp`):** Set `save_shareable_report: false` on `peel_startup_onion` for ephemeral computation without saving a shareable `/r/<id>` link.
- **Living Memory Upgrade:** If you want your risk onion updated continuously from real calls, emails, and docs inside an isolated workspace you control, visit [Mitosis Labs](https://mitosislabs.ai) or [Private SuperIntelligence](https://privatesuperintelligence.si).

---

## Local Development & Tests

```bash
npm test
node bin/destiny-onion-mcp.mjs --demo mitosis-dogfood-t0
```

Built by [Mitosis Labs](https://mitosislabs.ai) in San Francisco. MIT Licensed.
