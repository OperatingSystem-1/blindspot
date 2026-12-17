/**
 * Canonical 7-layer Onion Theory of Risk taxonomy (Marc Andreessen & Andy Rachleff)
 * plus selective startup context checklist and reusable founder presets.
 */

export const LAYER_IDS = ["L1", "L2", "L3", "L4", "L5", "L6", "L7"];

export const ONION_TAXONOMY = [
  {
    layer_id: "L1",
    name: "Founder, Team & Focus Bandwidth",
    short_name: "Founder Focus",
    ring_order: 1,
    core_question: "Can this team execute one decisive priority without fragmenting across side tracks?",
    peel_criterion: "Clear co-founder ownership, single primary bet locked, and active operational holds kept below bottleneck thresholds.",
    selective_signals: [
      "Number of parallel products or GTM tracks currently active",
      "Co-founder alignment on ICP, pricing, and 90-day goal",
      "Founder hours per week spent selling or talking to users vs internal tooling"
    ],
    default_flip_threshold: "Locking one primary bet and cutting active side tracks removes the upstream L1 focus choke point."
  },
  {
    layer_id: "L2",
    name: "Product Definition & Packaging",
    short_name: "Product",
    ring_order: 2,
    core_question: "Is the product concrete, self-explanatory, and deliverable without manual founder heroics?",
    peel_criterion: "Users complete core onboarding and reach first value in under 15 minutes without a bespoke concierge setup.",
    selective_signals: [
      "Time-to-first-value for a cold user",
      "Whether delivery requires founder manual work per customer",
      "Clarity of pricing and scope in one sentence"
    ],
    default_flip_threshold: "Shipping one repeatable self-serve or fixed-scope entry point drops product risk below market risk."
  },
  {
    layer_id: "L3",
    name: "Market & ICP (Product-Market Fit)",
    short_name: "Market & ICP",
    ring_order: 3,
    core_question: "Does a specific buyer segment feel urgent pain and pay real money for this right now?",
    peel_criterion: "At least 3 to 5 non-friend buyers in one narrow ICP pay full price and return organically.",
    selective_signals: [
      "Count of paying customers outside friends/investors",
      "Signed LOIs, pilots, or recurring MRR in one repeatable segment",
      "Verbatim top 3 buyer objections from the last 10 sales calls"
    ],
    default_flip_threshold: "Closing 2+ paid commitments from 20 warm ICP conversations in 14 days peels ICP risk; 0 to 1 triggers an immediate vertical pivot."
  },
  {
    layer_id: "L4",
    name: "Technology, Reliability & Delivery Economics",
    short_name: "Tech & Margin",
    ring_order: 4,
    core_question: "Does the core technical system work reliably with positive unit economics under real load?",
    peel_criterion: "Core workflow passes end-to-end reliability checks, latency/security requirements, and positive gross margin at target price.",
    selective_signals: [
      "Inference, cloud, or COGS burn per active customer vs price",
      "Known technical blockers, security/privacy gaps, or outage frequency",
      "Reproducibility and automated test pass rate"
    ],
    default_flip_threshold: "Verifying positive unit gross margin and zero critical reliability gaps retires technical delivery risk."
  },
  {
    layer_id: "L5",
    name: "Distribution, GTM & Repeatable Acquisition",
    short_name: "Distribution",
    ring_order: 5,
    core_question: "Is there a repeatable, non-heroic channel that puts qualified buyers in front of the product every week?",
    peel_criterion: "One acquisition channel converts >= 3% of qualified visitors or outbound targets into active usage or booked pipeline.",
    selective_signals: [
      "Weekly qualified traffic, installs, or warm outbound replies",
      "Landing page or repo-to-activation conversion rate",
      "CAC payback or organic referral loop performance"
    ],
    default_flip_threshold: "Sustaining >= 3.0% visitor-to-activation conversion in one primary channel flips distribution from unpeeled to partially peeled."
  },
  {
    layer_id: "L6",
    name: "Competition & Defensibility",
    short_name: "Defensibility",
    ring_order: 6,
    core_question: "If this works, what stops a frontier lab or well-funded incumbent from copying it next quarter?",
    peel_criterion: "Compounding context graph, proprietary workflow data, distribution lock-in, or verified switching costs.",
    selective_signals: [
      "What a frontier model release (GPT/Claude/Gemini update) would break",
      "Data, memory, or integration switching costs accumulated per user",
      "Unique positioning or wedge incumbents cannot easily match"
    ],
    default_flip_threshold: "Accumulating persistent user state or workflow integrations that survive base-model upgrades builds real defensibility."
  },
  {
    layer_id: "L7",
    name: "Financing, Runway & Milestone Calibration",
    short_name: "Runway",
    ring_order: 7,
    core_question: "Do cash runway and burn rate cover the exact milestones needed to raise or reach default-alive?",
    peel_criterion: "At least 12 months of runway OR default-alive revenue trajectory aligned to the next fundable proof point.",
    selective_signals: [
      "Current cash in bank and net monthly burn (USD)",
      "Current MRR and month-over-month growth",
      "Hard deadline or target proof point for next financing round"
    ],
    default_flip_threshold: "Extending runway past 12 months via revenue or committed capital removes acute survival compression."
  }
];

export const SELECTIVE_INGESTION_CHECKLIST = {
  principle:
    "Selective reality-proofing: never dump an entire Google Drive or repo blindly, and never fabricate traction. Inspect only the high-signal local files and tools you already have access to, verify every claim against real evidence, and ask the founder on the live page whenever critical facts are missing.",
  recommended_sources: [
    { source: "README / pitch deck / landing page / notes", extracts: "Product definition and packaging (L2), target ICP (L3), competitive wedge (L6)" },
    { source: "Financials, Stripe, bank/burn sheet, or investor update", extracts: "Cash on hand, monthly burn, MRR, runway (L7), real paid conversion (L5)" },
    { source: "Customer call notes, CRM, support inbox, or lost-deal logs", extracts: "Buyer urgency, willingness to pay, real paying users vs friendly demos, top objections (L3)" },
    { source: "Git repo, issue tracker, calendar, or sprint board", extracts: "Parallel side tracks and founder focus bandwidth (L1), delivery reliability and unit economics (L4)" }
  ],
  reality_proofing_rules: [
    "Count only verifiable proof toward k_obs (paid invoices, signed LOIs, live metrics, working code, shipped tests). Friendly compliments and unshipped plans do not peel a layer.",
    "Never guess cash on hand, monthly burn, MRR, or paying customer counts. If missing from local files, ask the founder on the live page via ask_founder_question.",
    "Report each layer's findings to the live session as soon as you evaluate it so the founder sees their onion score populate in real time.",
    "Run the Destiny v2.5 computation locally on the founder's machine whenever Node.js is available instead of offloading compute to the cloud."
  ],
  max_clarifying_questions: 5,
  scoring_guide: {
    k_obs_meaning: "Number of verified positive proof signals observed for this layer (integer >= 0).",
    n_obs_meaning: "Total evidence checks evaluated for this layer (integer >= 1, typically 4 to 10). Thin evidence (small n_obs) intentionally widens P10 to P90 uncertainty bounds."
  }
};

export const DEMO_PRESETS = {
  "preseed-ai-saas": {
    company_name: "Veloce AI (Pre-Seed AI SaaS Example)",
    stage: "Pre-Seed",
    cash_usd: 95000,
    monthly_burn_usd: 22000,
    mrr_usd: 1800,
    runway_hard_stop_days: 90,
    focus_strain_bias: 0.45,
    layers: {
      L1: { k_obs: 3, n_obs: 7, evidence: ["2 technical co-founders shipping fast", "4 parallel experiments competing for attention", "0 dedicated sales blocks on calendar"] },
      L2: { k_obs: 2, n_obs: 6, evidence: ["Working web prototype", "Setup still requires 45-min founder onboarding call", "Pricing changed 3 times in 60 days"] },
      L3: { k_obs: 1, n_obs: 7, evidence: ["18 friendly demos completed", "1 paid pilot at $1,800/mo from investor intro", "Buyers say 'cool demo' but delay procurement"] },
      L4: { k_obs: 4, n_obs: 6, evidence: ["Core LLM pipeline live and tested", "API margin ~68%", "Occasional latency spikes under burst"] },
      L5: { k_obs: 0, n_obs: 6, evidence: ["620 paid ad clicks -> 0 signups", "No repeatable outbound sequence", "Landing page bounce rate 81%"] },
      L6: { k_obs: 2, n_obs: 5, evidence: ["Workflow prompt chain could be copied in 2 weeks", "Early customer data lock-in untested"] },
      L7: { k_obs: 1, n_obs: 6, evidence: ["$95k cash, $22k/mo net burn (~4.3 mo runway)", "Investors asking for 5+ unaffiliated paying logos"] }
    },
    candidate_paths: [
      {
        path_id: "P1",
        title: "Single-Entry MCP Launch + 14-Day Founder Blitz",
        summary: "Freeze side tracks, ship one 60-second MCP entry point that delivers immediate value, and push daily in founder communities for 14 days to hit 500+ installs and 5 paid upgrades.",
        capital_required_usd: 2500,
        founder_hours_per_week: 28,
        hard_constraints_pass: true,
        target_layers_peeled: ["L1", "L2", "L5"],
        pivot_trigger: "Fewer than 150 active installs or 2 paid pilots in 14 days triggers an immediate vertical pivot.",
        hazard_scale: { L1: 0.58, L2: 0.62, L3: 0.78, L4: 0.90, L5: 0.55, L6: 0.88, L7: 0.80 }
      },
      {
        path_id: "P2",
        title: "Warm Enterprise Design-Partner Sprint ($10k Pilots)",
        summary: "Pause public marketing and run 25 targeted warm founder-led conversations in one regulated vertical offering a fixed-scope $10k 14-day pilot.",
        capital_required_usd: 4000,
        founder_hours_per_week: 32,
        hard_constraints_pass: true,
        target_layers_peeled: ["L1", "L3", "L7"],
        pivot_trigger: "Fewer than 2 signed $10k pilots from 25 warm calls in 21 days disqualifies this vertical.",
        hazard_scale: { L1: 0.62, L2: 0.78, L3: 0.54, L4: 0.88, L5: 0.74, L6: 0.84, L7: 0.65 }
      },
      {
        path_id: "P3",
        title: "Paid Search + Waitlist Funnel Expansion",
        summary: "Increase Google/X ad spend to $12k/mo and rebuild multi-step onboarding forms to feed top-of-funnel.",
        capital_required_usd: 24000,
        founder_hours_per_week: 22,
        hard_constraints_pass: false,
        target_layers_peeled: ["L5"],
        pivot_trigger: "CPA > $400 with zero paid conversion after $3k spent.",
        hazard_scale: { L1: 0.95, L2: 0.95, L3: 0.98, L4: 1.00, L5: 0.88, L6: 1.00, L7: 1.25 }
      },
      {
        path_id: "P4",
        title: "Status Quo Multi-Track Parallel Execution",
        summary: "Keep all 4 product experiments running while casually pitching VCs and polishing features.",
        capital_required_usd: 18000,
        founder_hours_per_week: 55,
        hard_constraints_pass: true,
        target_layers_peeled: ["L4"],
        pivot_trigger: "Cash falls below 2 months of runway without a signed term sheet.",
        hazard_scale: { L1: 1.18, L2: 1.05, L3: 1.05, L4: 0.95, L5: 1.08, L6: 1.00, L7: 1.15 }
      }
    ]
  },

  "mitosis-dogfood-t0": {
    company_name: "Mitosis Labs / PSI (Dogfooded T0 Blinded Benchmark)",
    stage: "Pre-Seed",
    cash_usd: 75000,
    monthly_burn_usd: 30000,
    mrr_usd: 2486,
    runway_hard_stop_days: 90,
    focus_strain_bias: 0.65,
    layers: {
      L1: { k_obs: 3, n_obs: 8, evidence: ["Complementary co-founders + working agents", "Extreme attention fragmentation across 6+ parallel tracks", "High active hold backlog"] },
      L2: { k_obs: 2, n_obs: 7, evidence: ["Multiple competing product shapes in market", "Needs crisp self-onboarding entry point rather than bespoke concierge"] },
      L3: { k_obs: 2, n_obs: 8, evidence: ["Family offices mostly hobbyists on cloud AI", "Regulated advisers & VCs feel acute privacy deal-breakers", "Early MOU traction"] },
      L4: { k_obs: 4, n_obs: 7, evidence: ["Cortex hybrid RRF memory verified (92.0 benchmark)", "Destiny v2.5 deterministic engine shipped", "Packet egress proof still needed"] },
      L5: { k_obs: 0, n_obs: 6, evidence: ["425 paid clicks -> 0 tracked signups", "Warm trust referrals outperform cold ads", "Needs zero-friction MCP viral entry point"] },
      L6: { k_obs: 3, n_obs: 6, evidence: ["Sovereign portable Cortex graph creates compounding switching cost", "Unproven at 1,000-user scale"] },
      L7: { k_obs: 1, n_obs: 6, evidence: ["Flat $2,486 MRR", "Pre-seed milestone calibration tightly coupled to L1/L3/L5 proof points"] }
    },
    candidate_paths: [
      {
        path_id: "P1",
        title: "Regulated Advisers & VCs Direct ($10k Fixed Diagnostic)",
        summary: "Run 25 warm first-degree outreach calls offering one fixed-scope $10k sovereignty diagnostic delivered in 10 days.",
        capital_required_usd: 12000,
        founder_hours_per_week: 12,
        hard_constraints_pass: true,
        target_layers_peeled: ["L1", "L3", "L7"],
        pivot_trigger: "Fewer than 2 signed paid diagnostics in 30 days flips vertical.",
        hazard_scale: { L1: 0.65, L2: 0.72, L3: 0.58, L4: 0.85, L5: 0.76, L6: 0.82, L7: 0.70 }
      },
      {
        path_id: "P2",
        title: "Deep-Tech VC Portfolio Wedge",
        summary: "Partner with 2 defense/deep-tech funds to onboard portfolio companies into private Cortex workspaces.",
        capital_required_usd: 15000,
        founder_hours_per_week: 16,
        hard_constraints_pass: true,
        target_layers_peeled: ["L3", "L5"],
        pivot_trigger: "Zero portfolio intros converted to pilots by Day 30.",
        hazard_scale: { L1: 0.72, L2: 0.80, L3: 0.66, L4: 0.84, L5: 0.70, L6: 0.80, L7: 0.78 }
      },
      {
        path_id: "P3",
        title: "Blindspot MCP Viral Entry + Cortex Bridge",
        summary: "Ship a zero-friction public Blindspot Onion Risk MCP server for Claude/Cursor founders to drive 1,000 installs, GitHub stars, and opt-in Cortex upgrades before Jan 15.",
        capital_required_usd: 9000,
        founder_hours_per_week: 10,
        hard_constraints_pass: true,
        target_layers_peeled: ["L1", "L2", "L5"],
        pivot_trigger: "Fewer than 200 active installs or 20 Cortex conversions by Day 14.",
        hazard_scale: { L1: 0.56, L2: 0.58, L3: 0.68, L4: 0.82, L5: 0.54, L6: 0.78, L7: 0.68 }
      },
      {
        path_id: "P4",
        title: "Status-Quo Multi-Track Parallel Execution",
        summary: "Continue running 6+ disconnected initiatives simultaneously without killing non-core lanes.",
        capital_required_usd: 28000,
        founder_hours_per_week: 48,
        hard_constraints_pass: true,
        target_layers_peeled: ["L4"],
        pivot_trigger: "Zero new paid logos by January 15 hard stop.",
        hazard_scale: { L1: 1.22, L2: 1.08, L3: 1.06, L4: 0.96, L5: 1.12, L6: 1.00, L7: 1.18 }
      }
    ]
  },

  "seed-devtools-plateau": {
    company_name: "Kestrel DevTools (Seed Growth Plateau Example)",
    stage: "Seed",
    cash_usd: 620000,
    monthly_burn_usd: 68000,
    mrr_usd: 14500,
    runway_hard_stop_days: 90,
    focus_strain_bias: 0.25,
    layers: {
      L1: { k_obs: 5, n_obs: 7, evidence: ["Tight 5-person eng team", "Founders aligned on enterprise move", "Mild distraction from open-source support load"] },
      L2: { k_obs: 4, n_obs: 6, evidence: ["Strong CLI adoption (4k stars)", "Paid team tier lacks SSO/audit logs requested by buyers"] },
      L3: { k_obs: 3, n_obs: 7, evidence: ["$14.5k MRR from self-serve devs", "Churned 2 mid-market pilots over SOC2/RBAC", "High expansion pull inside 3 Fortune 1000 teams"] },
      L4: { k_obs: 5, n_obs: 6, evidence: ["99.94% uptime", "Clean multi-tenant architecture", "Zero-downtime deploy pipeline"] },
      L5: { k_obs: 2, n_obs: 6, evidence: ["Organic GitHub traffic steady", "No repeatable top-down security buyer motion"] },
      L6: { k_obs: 4, n_obs: 6, evidence: ["Embedded in CI pipelines of 400+ repos", "Strong CLI muscle memory moat"] },
      L7: { k_obs: 3, n_obs: 6, evidence: ["9.1 months runway ($620k cash / $68k burn)", "Need $40k+ MRR for Series A readiness"] }
    },
    candidate_paths: [
      {
        path_id: "P1",
        title: "Ship Enterprise RBAC/SSO + Convert Top 15 Bottom-Up Teams",
        summary: "Freeze new OSS features for 45 days, ship SSO/audit logs, and convert the 15 largest active corporate domains already using the free CLI.",
        capital_required_usd: 18000,
        founder_hours_per_week: 20,
        hard_constraints_pass: true,
        target_layers_peeled: ["L2", "L3", "L7"],
        pivot_trigger: "Fewer than 4 annual contracts ($15k+ ACV) signed in 45 days.",
        hazard_scale: { L1: 0.72, L2: 0.52, L3: 0.56, L4: 0.88, L5: 0.68, L6: 0.80, L7: 0.62 }
      },
      {
        path_id: "P2",
        title: "Hire 2 Outbound SDRs + Cold Enterprise Campaign",
        summary: "Increase burn by $22k/mo to stand up cold enterprise outbound before shipping SSO/RBAC.",
        capital_required_usd: 66000,
        founder_hours_per_week: 24,
        hard_constraints_pass: false,
        target_layers_peeled: ["L5"],
        pivot_trigger: "Burn exceeds $90k/mo with < 3 qualified demos/wk.",
        hazard_scale: { L1: 0.96, L2: 1.05, L3: 0.92, L4: 1.00, L5: 0.78, L6: 1.00, L7: 1.30 }
      },
      {
        path_id: "P3",
        title: "Launch Usage-Based Cloud Hosting Tier",
        summary: "Build managed cloud runners to capture more spend from small self-serve teams.",
        capital_required_usd: 35000,
        founder_hours_per_week: 30,
        hard_constraints_pass: true,
        target_layers_peeled: ["L2", "L4"],
        pivot_trigger: "Self-serve ARPU fails to lift by 50% in 60 days.",
        hazard_scale: { L1: 0.88, L2: 0.74, L3: 0.82, L4: 0.92, L5: 0.80, L6: 0.88, L7: 0.88 }
      }
    ]
  }
};
