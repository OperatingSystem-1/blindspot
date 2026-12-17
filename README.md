# Blindspot

[![Live App](https://img.shields.io/badge/Live_App-blindspot.mitosislabs.ai-e9b68e?style=flat-square)](https://blindspot.mitosislabs.ai)
[![MCP Endpoint](https://img.shields.io/badge/MCP-Local_Stdio_%2B_Streamable_HTTP-7fa88a?style=flat-square)](https://blindspot.mitosislabs.ai/mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-f0e8dc?style=flat-square)](LICENSE)

**Reality-proof your startup idea and manage your risk like a seasoned entrepreneur, directly from Claude, Cursor, Windsurf, Codex, or Antigravity.**

Blindspot applies **Marc Andreessen and Andy Rachleff's Onion Theory of Risk** to your company using the deterministic **Destiny World Model v2.5** running locally on your own machine (zero npm dependencies, zero cloud compute required).

- **Live App & Interactive Session:** https://blindspot.mitosislabs.ai
- **Remote MCP Endpoint (zero install):** `https://blindspot.mitosislabs.ai/mcp`
- **Live Example Report (our own dogfooded audit):** https://blindspot.mitosislabs.ai/r/f1c561579a17

---

## Install in 10 Seconds

### Option 1: Live Browser Session (Recommended)

Visit [https://blindspot.mitosislabs.ai](https://blindspot.mitosislabs.ai), click **Get your onion score now**, and paste the generated prompt into Claude Code, Cursor, Codex, Windsurf, or Antigravity. Watch your Onion Score populate in real time as your agent inspects your workspace and queues blank-filling questions one by one on the page.

### Option 2: Claude Code (Remote Hosted MCP, Zero Install)

```bash
claude mcp add --transport http blindspot https://blindspot.mitosislabs.ai/mcp
```

### Option 3: Cursor (`.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "blindspot": {
      "url": "https://blindspot.mitosislabs.ai/mcp"
    }
  }
}
```

### Option 4: Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "blindspot": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://blindspot.mitosislabs.ai/mcp"]
    }
  }
}
```

### Option 5: 100% Air-Gapped Local Stdio (Zero Network Calls)

Requires Node.js 18+. Zero npm dependencies.

```bash
git clone https://github.com/OperatingSystem-1/blindspot.git
claude mcp add blindspot -- node ./blindspot/bin/blindspot-mcp.mjs
```

Run a quick CLI demo right now:

```bash
node bin/blindspot-mcp.mjs --demo preseed-ai-saas
```

---

## How Blindspot Works

1. **Selective Context Gathering (No Blind Drive Dumps):** Your agent calls `get_onion_taxonomy` and selectively inspects only the high-signal facts across L1 through L7 (README, pitch docs, burn/runway, recent customer objections, active tracks).
2. **One-by-One Blank-Filling Q&A:** Whenever key facts are missing (real cash, burn, MRR, or unaffiliated paying customers), Blindspot queues crisp questions one by one on your `/live` page so you can answer or skip them cleanly.
3. **Deterministic Destiny v2.5 World Model (Local Compute):** `peel_startup_onion` executes locally in under 30 milliseconds:
   - **Hierarchical Empirical-Bayes Beta-Binomial pooling** across all 7 risk layers (honest wide P10 to P90 epistemic bounds when evidence is thin).
   - **Common Random Numbers (CRN) paired rollouts** across candidate strategy paths with Pareto capital and founder-hour tie-breaking.
   - **80% split-conformal calibration bands** on the recommended strategy.
   - **Jansen / Saltelli Global Sobol sensitivity** (`S1` / `ST`) surfacing upstream sequential-gate bottlenecks like founder attention fragmentation.
4. **Actionable Outputs:**
   - Live concentric Risk Onion score + ranked 7-layer mortality table + Mermaid decision tree + shareable `/r/<id>` report URL.
   - Single cheapest **7-day Value-of-Information (VoI) experiment** with an explicit kill/pivot rule.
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

## Privacy & Architecture

- **Local Stdio Mode:** 100% offline. Zero network calls, zero telemetry, zero external dependencies.
- **Live Browser Sync Mode:** Runs Destiny v2.5 locally on your CPU and syncs only lightweight JSON layer scores, Q&A, and the final brief to your session.
- **Living Memory Upgrade:** If you want Blindspot updated continuously from real calls, emails, and docs inside an isolated workspace you control, visit [Mitosis Labs](https://mitosislabs.ai) or [Private SuperIntelligence](https://privatesuperintelligence.si).

---

## Local Development & Tests

```bash
npm test
node bin/blindspot-mcp.mjs --demo mitosis-dogfood-t0
```

Built by [Mitosis Labs](https://mitosislabs.ai) in San Francisco. MIT Licensed.
