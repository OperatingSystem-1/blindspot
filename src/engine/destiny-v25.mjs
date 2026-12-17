/**
 * Destiny World Model v2.5 Hybrid Inference Engine (Pure ESM, Zero Dependencies).
 *
 * Runs identically in Node.js (stdio MCP) and Cloudflare Workers (remote HTTP MCP).
 * Ported directly from OperatingSystem-1/destiny-onion-risk-trial/scripts/destiny_v25_engine.py:
 *   1. Hierarchical Empirical-Bayes Beta-Binomial pooling across all 7 risk layers
 *      (exact marginal log-likelihood maximization for pooled mu_0 and concentration kappa).
 *   2. Common Random Numbers (CRN) paired Monte Carlo rollouts across candidate strategy paths
 *      plus Pareto capital and founder-hour tie-breaking.
 *   3. Finite-sample 80% split-conformal calibration bands on the recommended path.
 *   4. Dual sensitivity decomposition:
 *      - Global Jansen/Saltelli Sobol S1 and ST indices across the sequential onion gate.
 *      - Local fix-one-factor variance attribution under the recommended path.
 *   5. Proper scoring rules (Brier score, Log Loss, empirical coverage) for 30/60/90-day grading.
 */

import { LAYER_IDS, ONION_TAXONOMY } from "./taxonomy.mjs";

const W90 = [0.30, 0.22, 0.20, 0.16, 0.12];
const DEFAULT_SEED = 20261216;
const TAXONOMY_BY_ID = Object.fromEntries(ONION_TAXONOMY.map((l) => [l.layer_id, l]));

// ---- Deterministic PRNG & Special Functions ----

export function createRng(seed = DEFAULT_SEED) {
  let state = (seed >>> 0) || 1;
  function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  let spareNormal = null;
  function gauss(mean = 0, std = 1) {
    if (spareNormal !== null) {
      const v = spareNormal;
      spareNormal = null;
      return mean + std * v;
    }
    let u = 0;
    let v = 0;
    while (u <= 1e-12) u = random();
    v = random();
    const mag = Math.sqrt(-2.0 * Math.log(u));
    const z0 = mag * Math.cos(2.0 * Math.PI * v);
    const z1 = mag * Math.sin(2.0 * Math.PI * v);
    spareNormal = z1;
    return mean + std * z0;
  }

  // Marsaglia and Tsang's method for Gamma(shape, 1)
  function gamma(shape) {
    if (shape < 1.0) {
      let u = 0;
      while (u <= 1e-12) u = random();
      return gamma(shape + 1.0) * Math.pow(u, 1.0 / shape);
    }
    const d = shape - 1.0 / 3.0;
    const c = 1.0 / Math.sqrt(9.0 * d);
    while (true) {
      let x;
      let v;
      do {
        x = gauss(0, 1);
        v = 1.0 + c * x;
      } while (v <= 0);
      v = v * v * v;
      const u = random();
      if (u < 1.0 - 0.0331 * x * x * x * x) return d * v;
      if (Math.log(Math.max(u, 1e-15)) < 0.5 * x * x + d * (1.0 - v + Math.log(v))) {
        return d * v;
      }
    }
  }

  function beta(alpha, betaParam) {
    const x = gamma(Math.max(1e-4, alpha));
    const y = gamma(Math.max(1e-4, betaParam));
    return x / (x + y);
  }

  function poisson(lam) {
    const L = Math.exp(-Math.min(lam, 50));
    let k = 0;
    let p = 1.0;
    while (p > L) {
      k += 1;
      p *= random();
    }
    return k - 1;
  }

  return { random, gauss, gamma, beta, poisson };
}

// Lanczos approximation for ln(Gamma(z))
export function logGamma(z) {
  const p = [
    676.5203681218851,
    -1259.1392167224028,
    771.3234287776531,
    -176.6150291621406,
    12.507343278686905,
    -0.13857109526572012,
    9.984369578019572e-6,
    1.5056327351493116e-7
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm = z - 1;
  let x = 0.9999999999998099;
  for (let i = 0; i < p.length; i += 1) {
    x += p[i] / (zm + i + 1);
  }
  const t = zm + p.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}

function logBeta(a, b) {
  return logGamma(a) + logGamma(b) - logGamma(a + b);
}

function sigmoid(x) {
  if (x >= 0) {
    const z = Math.exp(-x);
    return 1.0 / (1.0 + z);
  }
  const z = Math.exp(x);
  return z / (1.0 + z);
}

function logit(p) {
  const clamped = Math.min(0.999, Math.max(0.001, p));
  return Math.log(clamped / (1.0 - clamped));
}

function quantile(sortedVals, q) {
  if (!sortedVals.length) return 0;
  const pos = q * (sortedVals.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(sortedVals.length - 1, lo + 1);
  const frac = pos - lo;
  return sortedVals[lo] * (1 - frac) + sortedVals[hi] * frac;
}

function round(val, digits = 1) {
  const m = Math.pow(10, digits);
  return Math.round(val * m) / m;
}

export async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const hashBuf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// ---- Core Statistical Primitives ----

export function fitHierarchicalEB(layersEv) {
  const obs = LAYER_IDS.map((lid) => {
    const L = layersEv[lid];
    const n = Math.max(1, Math.round(Number(L.n_obs ?? 6)));
    const k = Math.min(n, Math.max(0, Math.round(Number(L.k_obs ?? 2))));
    return [k, n];
  });

  function logPost(mu, kappa) {
    const a0 = mu * kappa;
    const b0 = (1.0 - mu) * kappa;
    if (a0 <= 1e-4 || b0 <= 1e-4) return -1e18;
    let lp = 0;
    for (const [k, n] of obs) {
      lp += logBeta(a0 + k, b0 + (n - k)) - logBeta(a0, b0);
    }
    lp -= 0.5 * Math.pow((Math.log(kappa) - Math.log(6.0)) / 1.0, 2);
    lp += Math.log(mu) + Math.log(1.0 - mu);
    return lp;
  }

  let bestMu = 0.35;
  let bestKappa = 6.0;
  let bestVal = -1e18;

  for (let mi = 5; mi < 96; mi += 2) {
    const mu = mi / 100.0;
    for (let ki = 1; ki <= 60; ki += 1) {
      const kappa = 0.5 * ki;
      const val = logPost(mu, kappa);
      if (val > bestVal) {
        bestVal = val;
        bestMu = mu;
        bestKappa = kappa;
      }
    }
  }

  for (const [stepM, stepK] of [[0.005, 0.25], [0.001, 0.05]]) {
    let improved = true;
    while (improved) {
      improved = false;
      for (const dm of [-stepM, 0, stepM]) {
        for (const dk of [-stepK, 0, stepK]) {
          const muC = Math.min(0.98, Math.max(0.02, bestMu + dm));
          const kaC = Math.min(60.0, Math.max(0.5, bestKappa + dk));
          const val = logPost(muC, kaC);
          if (val > bestVal + 1e-12) {
            bestVal = val;
            bestMu = muC;
            bestKappa = kaC;
            improved = true;
          }
        }
      }
    }
  }

  return { mu0: round(bestMu, 4), kappa: round(bestKappa, 4) };
}

function expectedAttainmentGivenPeels(peelProbs, focusStrain, pathScale, coupling = 0.40) {
  let reach = 1.0;
  let score = 0.0;
  for (let j = 0; j < 5; j += 1) {
    const lid = LAYER_IDS[j];
    const basePeel = 1.0 - Math.min(0.999, Math.max(0.001, (1.0 - peelProbs[lid]) * pathScale[lid]));
    const pCond = sigmoid(logit(basePeel) - coupling * focusStrain);
    const pEff = reach * pCond + (1.0 - reach) * (0.45 * pCond);
    score += 100.0 * W90[j] * pEff;
    reach *= pEff;
  }
  return score;
}

export function computeSobolJansen(layerBounds, evalFn, nBase = 256, seed = DEFAULT_SEED + 77) {
  const rng = createRng(seed);
  const names = Object.keys(layerBounds);
  const k = names.length;

  function samplePoint() {
    return names.map((nm) => {
      const [lo, hi] = layerBounds[nm];
      return lo + (hi - lo) * rng.random();
    });
  }

  const A = Array.from({ length: nBase }, samplePoint);
  const B = Array.from({ length: nBase }, samplePoint);

  function callVec(vec) {
    const obj = {};
    for (let i = 0; i < k; i += 1) obj[names[i]] = vec[i];
    return evalFn(obj);
  }

  const yA = A.map(callVec);
  const yB = B.map(callVec);
  const yAll = yA.concat(yB);
  const meanY = yAll.reduce((a, b) => a + b, 0) / yAll.length;
  let varY = yAll.reduce((acc, v) => acc + Math.pow(v - meanY, 2), 0) / Math.max(1, yAll.length - 1);
  if (varY <= 1e-12) varY = 1e-12;

  const rows = [];
  for (let i = 0; i < k; i += 1) {
    const yABi = [];
    for (let r = 0; r < nBase; r += 1) {
      const vec = A[r].slice();
      vec[i] = B[r][i];
      yABi.push(callVec(vec));
    }
    let stSum = 0;
    let s1Sum = 0;
    for (let r = 0; r < nBase; r += 1) {
      stSum += Math.pow(yA[r] - yABi[r], 2);
      s1Sum += Math.pow(yB[r] - yABi[r], 2);
    }
    const st = Math.max(0, (stSum / (2.0 * nBase)) / varY);
    const s1 = Math.max(0, (varY - s1Sum / (2.0 * nBase)) / varY);
    rows.push({ param: names[i], S1: round(s1, 4), ST: round(st, 4) });
  }

  const totalSt = rows.reduce((acc, r) => acc + r.ST, 0) || 1.0;
  for (const r of rows) {
    r.variance_share_pct = round((100.0 * r.ST) / totalSt, 1);
  }
  rows.sort((a, b) => b.ST - a.ST);
  return rows;
}

export function splitConformalBand(expectedScores, realizedScores, alpha = 0.20) {
  const mid = Math.floor(expectedScores.length / 2);
  const calRes = [];
  for (let i = 0; i < mid; i += 1) {
    calRes.push(Math.abs(realizedScores[i] - expectedScores[i]));
  }
  calRes.sort((a, b) => a - b);
  const nCal = calRes.length;
  const idx = Math.min(nCal - 1, Math.max(0, Math.ceil((nCal + 1) * (1.0 - alpha)) - 1));
  const qHat = calRes[idx] ?? 0;
  const evalExp = expectedScores.slice(mid).sort((a, b) => a - b);
  const center = quantile(evalExp, 0.50);
  return {
    center: round(center, 1),
    p10: Math.max(0, round(center - qHat, 1)),
    p90: Math.min(100, round(center + qHat, 1))
  };
}

// ---- Input Normalization & Default Strategy Generator ----

function normalizeLayerInput(rawLayers = {}) {
  const normalized = {};
  for (const lid of LAYER_IDS) {
    const tax = TAXONOMY_BY_ID[lid];
    const src = rawLayers[lid] || {};
    const nObs = Math.max(1, Math.min(50, Math.round(Number(src.n_obs ?? 6))));
    const kObs = Math.max(0, Math.min(nObs, Math.round(Number(src.k_obs ?? 2))));
    const evList = Array.isArray(src.evidence) && src.evidence.length > 0
      ? src.evidence.map((s) => String(s).slice(0, 220)).slice(0, 12)
      : ["No layer-specific evidence provided yet; wide epistemic uncertainty applied."];
    normalized[lid] = {
      layer_id: lid,
      name: String(src.name || tax.name).slice(0, 120),
      k_obs: kObs,
      n_obs: nObs,
      evidence: evList,
      peel_criterion: String(src.peel_criterion || tax.peel_criterion).slice(0, 380)
    };
  }
  return normalized;
}

export function buildDefaultCandidatePaths(rankedLayers, cashUsd = 100000, monthlyBurnUsd = 20000) {
  const outer1 = rankedLayers[0]?.layer_id || "L5";
  const outer2 = rankedLayers[1]?.layer_id || "L3";
  const runwayMonths = monthlyBurnUsd > 0 ? cashUsd / monthlyBurnUsd : 12;
  const tightRunway = runwayMonths < 6;

  function makeScale(overrides) {
    const base = { L1: 0.92, L2: 0.92, L3: 0.92, L4: 0.94, L5: 0.92, L6: 0.96, L7: 0.95 };
    return { ...base, ...overrides };
  }

  return [
    {
      path_id: "P1",
      title: `Surgical Outer-Ring Peel (${outer1} + L1 Focus Lock)`,
      summary: `Freeze non-core tracks for 30 days, lock founder focus (L1), and run bounded 7-day falsifiable experiments aimed strictly at peeling ${outer1} and ${outer2}.`,
      capital_required_usd: Math.min(8000, Math.max(1000, Math.round(cashUsd * 0.08))),
      founder_hours_per_week: 16,
      hard_constraints_pass: true,
      target_layers_peeled: Array.from(new Set(["L1", outer1, outer2])),
      pivot_trigger: `Fewer than 2 verified peel signals on ${outer1} after 14 days triggers an immediate strategy pivot.`,
      hazard_scale: makeScale({ L1: 0.58, [outer1]: 0.54, [outer2]: 0.66, L7: 0.72 })
    },
    {
      path_id: "P2",
      title: "Warm High-Intent Customer Sprint (Fixed-Scope Paid Pilot)",
      summary: "Pause broad marketing and run 25 first-degree warm conversations in one narrow buyer segment with a fixed-scope paid pilot delivered inside 14 days.",
      capital_required_usd: Math.min(12000, Math.max(2000, Math.round(cashUsd * 0.12))),
      founder_hours_per_week: 22,
      hard_constraints_pass: true,
      target_layers_peeled: ["L1", "L2", "L3"],
      pivot_trigger: "Fewer than 2 signed paid pilots from 25 warm calls in 21 days disqualifies this ICP.",
      hazard_scale: makeScale({ L1: 0.64, L2: 0.68, L3: 0.56, L5: 0.74, L7: 0.74 })
    },
    {
      path_id: "P3",
      title: "Premature Paid Acquisition & Feature Expansion",
      summary: "Spend capital on paid ads and broader feature buildout before retiring the outermost risk layer.",
      capital_required_usd: Math.max(25000, Math.round(cashUsd * 0.35)),
      founder_hours_per_week: 32,
      hard_constraints_pass: !tightRunway,
      target_layers_peeled: ["L4", "L5"],
      pivot_trigger: "Zero attributed conversions after first $5k spent.",
      hazard_scale: makeScale({ L1: 0.98, L2: 0.96, L3: 0.98, L5: 0.86, L7: 1.24 })
    },
    {
      path_id: "P4",
      title: "Status-Quo Multi-Track Parallel Execution",
      summary: "Keep running multiple unprioritized initiatives simultaneously without cutting scope or setting hard kill criteria.",
      capital_required_usd: Math.max(18000, Math.round(monthlyBurnUsd * 1.2)),
      founder_hours_per_week: 48,
      hard_constraints_pass: true,
      target_layers_peeled: ["L4"],
      pivot_trigger: "Runway falls below 3 months without repeatable revenue.",
      hazard_scale: makeScale({ L1: 1.20, L2: 1.06, L3: 1.06, L5: 1.10, L7: 1.18 })
    }
  ];
}

export function designVoiExperiment({
  layer_id,
  company_name = "your startup",
  target_icp = "your narrowest warm buyer segment",
  price_point_usd = 2500
}) {
  const lid = LAYER_IDS.includes(layer_id) ? layer_id : "L3";
  const templates = {
    L1: {
      title: "7-Day Single-Bet Focus Lock & Hold Audit",
      protocol: `List every active product, GTM, and internal track inside ${company_name}. Freeze all but ONE primary 14-day bet in writing with your co-founder, clear pending decision holds below 10, and log daily founder hours spent directly with buyers vs internal building.`,
      cost_usd: 0,
      time_days: 7,
      decision_rule: "If >= 60% of founder hours stay locked on the single bet for 7 straight days, L1 focus gate opens. Otherwise resolve co-founder ownership before spending another dollar."
    },
    L2: {
      title: "5 Cold-User 15-Minute First-Value Test",
      protocol: `Put 5 target users from ${target_icp} in front of a single self-serve entry point (no live founder hand-holding, no custom setup). Record screen and time-to-first-value from click to useful output.`,
      cost_usd: 0,
      time_days: 5,
      decision_rule: "If >= 3 of 5 reach first value under 15 minutes and ask what comes next, packaging is peeled. If <= 1 succeeds, strip onboarding down to one single command or tool."
    },
    L3: {
      title: `25 Warm Conversations on One Fixed-Scope $${price_point_usd.toLocaleString("en-US")} Offer`,
      protocol: `Reach out to 25 first-degree warm contacts in ${target_icp} with one concrete, fixed-scope offer priced at $${price_point_usd.toLocaleString("en-US")} delivered within 10 days. Require a written commitment or deposit before work starts. Log every refusal verbatim.`,
      cost_usd: 0,
      time_days: 7,
      decision_rule: "Two or more paid commitments peel ICP risk and justify scaling. Zero or one keeps ICP unpeeled and forces an immediate vertical pivot before any ad spend."
    },
    L4: {
      title: "Deterministic Stress, Security & Unit-Margin Audit",
      protocol: `Run 100 synthetic end-to-end production workloads through ${company_name}'s core pipeline, measure p95 latency, failure rate, and exact token/infra COGS per user against your target price.`,
      cost_usd: 150,
      time_days: 5,
      decision_rule: "Zero unhandled crashes and >= 65% gross margin retire technical delivery risk; otherwise simplify the architecture before onboarding more users."
    },
    L5: {
      title: "One-Channel Distribution Spike (Zero Paid Spend)",
      protocol: `Ship one free, zero-friction diagnostic artifact or MCP tool tailored to ${target_icp} and publish daily proof-of-work posts for 7 days straight with clean UTM tracking to one landing page.`,
      cost_usd: 0,
      time_days: 7,
      decision_rule: ">= 3.0% visitor-to-install conversion and >= 50 active installs validate the distribution wedge. Under 1.0% conversion means the hook or audience is wrong; rework the entry point before spending on ads."
    },
    L6: {
      title: "Frontier-Model Replacement & Switching-Cost Stress Test",
      protocol: `Attempt to replicate ${company_name}'s core output using only a raw frontier LLM prompt + 10 minutes of setup. Ask 5 active users what they would lose if they switched away tomorrow.`,
      cost_usd: 0,
      time_days: 5,
      decision_rule: "If users cite persistent memory, workflow integration, or verified accuracy gaps raw prompts cannot match, defensibility is real. Otherwise invest in persistent context state."
    },
    L7: {
      title: "Default-Alive Burn Cut & 90-Day Milestone Term-Sheet Check",
      protocol: `Audit every recurring vendor line item, cut non-essential spend by 25%, and ask 5 friendly investors one blunt question: 'What exact 60-day metric makes us an obvious yes?'`,
      cost_usd: 0,
      time_days: 7,
      decision_rule: "Aligning burn to >= 9 months of runway around one investor-validated metric peels immediate financing compression."
    }
  };

  return {
    layer_id: lid,
    layer_name: TAXONOMY_BY_ID[lid].name,
    ...templates[lid]
  };
}

// ---- Main Destiny v2.5 Hybrid Simulation Runner ----

export async function runDestinyOnion(input = {}) {
  const t0 = Date.now();
  const companyName = String(input.company_name || "Unnamed Startup").slice(0, 120);
  const stage = String(input.stage || "Pre-Seed").slice(0, 40);
  const cashUsd = Math.max(0, Number(input.cash_usd ?? 100000));
  const monthlyBurnUsd = Math.max(1, Number(input.monthly_burn_usd ?? 20000));
  const mrrUsd = Math.max(0, Number(input.mrr_usd ?? 0));
  const focusStrainBias = Math.max(-1.5, Math.min(2.0, Number(input.focus_strain_bias ?? 0.35)));
  const nRollouts = Math.max(500, Math.min(6000, Math.round(Number(input.n_rollouts ?? 2500))));
  const sobolN = Math.max(64, Math.min(512, Math.round(Number(input.sobol_n ?? 192))));
  const seed = Number.isFinite(Number(input.seed)) ? Math.round(Number(input.seed)) : DEFAULT_SEED;
  const coupling = 0.40;

  const layersEv = normalizeLayerInput(input.layers);
  const rng = createRng(seed);

  // 1. Hierarchical Empirical-Bayes Beta-Binomial pooling
  const { mu0, kappa } = fitHierarchicalEB(layersEv);
  const aPool = mu0 * kappa;
  const bPool = (1.0 - mu0) * kappa;

  // 2. Posterior parameter draws (epistemic) + shared CRN uniform draws
  const thetaDraws = {};
  for (const lid of LAYER_IDS) {
    const L = layersEv[lid];
    const aPost = aPool + L.k_obs;
    const bPost = bPool + (L.n_obs - L.k_obs);
    const draws = new Array(nRollouts);
    for (let s = 0; s < nRollouts; s += 1) {
      draws[s] = rng.beta(aPost, bPost);
    }
    thetaDraws[lid] = draws;
  }

  const focusStrain = new Array(nRollouts);
  const uCrn = new Array(nRollouts);
  for (let s = 0; s < nRollouts; s += 1) {
    focusStrain[s] = rng.gauss(focusStrainBias, 1.0);
    uCrn[s] = LAYER_IDS.map(() => rng.random());
  }

  // 3. Baseline no-intervention epistemic layer mortality
  const layerMortSamples = Object.fromEntries(LAYER_IDS.map((lid) => [lid, new Array(nRollouts)]));
  for (let s = 0; s < nRollouts; s += 1) {
    let reach = 1.0;
    const fs = focusStrain[s];
    for (const lid of LAYER_IDS) {
      const th = thetaDraws[lid][s];
      const pCond = sigmoid(logit(th) - coupling * fs);
      const pEff = reach * pCond + (1.0 - reach) * (0.45 * pCond);
      layerMortSamples[lid][s] = 100.0 * (1.0 - pEff);
      reach *= pEff;
    }
  }

  const layerSummary = {};
  for (const lid of LAYER_IDS) {
    const sorted = layerMortSamples[lid].slice().sort((a, b) => a - b);
    layerSummary[lid] = {
      p10: round(quantile(sorted, 0.10), 1),
      p50: round(quantile(sorted, 0.50), 1),
      p90: round(quantile(sorted, 0.90), 1)
    };
  }

  // Overall Onion Score (0 to 100): higher = more risk layers peeled, derived directly from sequential survival draws
  const onionScoreSamples = new Array(nRollouts);
  for (let s = 0; s < nRollouts; s += 1) {
    let survSum = 0;
    for (const lid of LAYER_IDS) {
      survSum += 100.0 - layerMortSamples[lid][s];
    }
    onionScoreSamples[s] = survSum / LAYER_IDS.length;
  }
  onionScoreSamples.sort((a, b) => a - b);
  const onionScoreP50 = round(quantile(onionScoreSamples, 0.50), 1);
  const onionScoreP10 = round(quantile(onionScoreSamples, 0.10), 1);
  const onionScoreP90 = round(quantile(onionScoreSamples, 0.90), 1);

  const rankedIds = LAYER_IDS.slice().sort((a, b) => layerSummary[b].p50 - layerSummary[a].p50);
  const riskLayers = rankedIds.map((lid, idx) => {
    const L = layersEv[lid];
    const m = layerSummary[lid];
    return {
      layer_id: lid,
      name: L.name,
      short_name: TAXONOMY_BY_ID[lid].short_name,
      peel_rank: idx + 1,
      mortality_prob_p50: m.p50,
      mortality_prob_p10: m.p10,
      mortality_prob_p90: m.p90,
      uncertainty_width: round(m.p90 - m.p10, 1),
      peel_status: m.p50 < 20 ? "peeled" : m.p50 < 45 ? "partially_peeled" : "unpeeled",
      k_obs: L.k_obs,
      n_obs: L.n_obs,
      peel_criterion: L.peel_criterion,
      evidence_refs: L.evidence
    };
  });

  // 4. Evaluate candidate strategy paths with Common Random Numbers (CRN)
  const rawPaths = Array.isArray(input.candidate_paths) && input.candidate_paths.length >= 2
    ? input.candidate_paths
    : buildDefaultCandidatePaths(riskLayers, cashUsd, monthlyBurnUsd);

  const pathExpected = {};
  const pathRealized = {};
  const pathRows = [];

  for (let i = 0; i < rawPaths.length; i += 1) {
    const spec = rawPaths[i];
    const pid = String(spec.path_id || `P${i + 1}`);
    const scale = {};
    for (const lid of LAYER_IDS) {
      const rawVal = spec.hazard_scale?.[lid];
      if (rawVal !== undefined) {
        scale[lid] = Math.max(0.25, Math.min(2.0, Number(rawVal)));
      } else if (Array.isArray(spec.target_layers_peeled) && spec.target_layers_peeled.includes(lid)) {
        scale[lid] = 0.62;
      } else {
        scale[lid] = 0.95;
      }
    }

    const realized = new Array(nRollouts);
    const expected = new Array(nRollouts);
    for (let s = 0; s < nRollouts; s += 1) {
      const fs = focusStrain[s];
      let reachBool = true;
      let reachProb = 1.0;
      let scReal = 0.0;
      let scExp = 0.0;
      for (let j = 0; j < 5; j += 1) {
        const lid = LAYER_IDS[j];
        const th = thetaDraws[lid][s];
        const basePeel = 1.0 - Math.min(0.999, Math.max(0.001, (1.0 - th) * scale[lid]));
        const pCond = sigmoid(logit(basePeel) - coupling * fs);
        const pEffReal = reachBool ? pCond : 0.45 * pCond;
        const peeled = uCrn[s][j] < pEffReal;
        if (peeled) scReal += 100.0 * W90[j];
        reachBool = reachBool && peeled;

        const pEffExp = reachProb * pCond + (1.0 - reachProb) * (0.45 * pCond);
        scExp += 100.0 * W90[j] * pEffExp;
        reachProb *= pEffExp;
      }
      realized[s] = scReal;
      expected[s] = scExp;
    }

    pathRealized[pid] = realized;
    pathExpected[pid] = expected;
    const sExp = expected.slice().sort((a, b) => a - b);
    const sReal = realized.slice().sort((a, b) => a - b);

    pathRows.push({
      path_id: pid,
      title: String(spec.title || `Strategy ${pid}`).slice(0, 140),
      summary: String(spec.summary || "").slice(0, 500),
      success_score_p50: round(quantile(sExp, 0.50), 1),
      success_score_p10: round(quantile(sReal, 0.10), 1),
      success_score_p90: round(quantile(sReal, 0.90), 1),
      hard_constraints_pass: spec.hard_constraints_pass !== false,
      capital_required_usd: Math.max(0, Number(spec.capital_required_usd ?? 5000)),
      founder_hours_per_week: Math.max(1, Math.min(100, Number(spec.founder_hours_per_week ?? 20))),
      target_layers_peeled: Array.isArray(spec.target_layers_peeled) && spec.target_layers_peeled.length
        ? spec.target_layers_peeled
        : [riskLayers[0].layer_id],
      pivot_trigger: String(spec.pivot_trigger || "Re-evaluate at Day 14 checkpoint.").slice(0, 320),
      _scale: scale
    });
  }

  // Pareto tie-breaking among hard-constraint-passing paths within 1.0 pt of top P50
  const eligible = pathRows.filter((p) => p.hard_constraints_pass);
  const pool = eligible.length ? eligible : pathRows;
  const maxP50 = Math.max(...pool.map((p) => p.success_score_p50));
  const nearTop = pool.filter((p) => maxP50 - p.success_score_p50 <= 1.0);
  nearTop.sort((a, b) => {
    if (b.success_score_p50 !== a.success_score_p50) return b.success_score_p50 - a.success_score_p50;
    if (a.capital_required_usd !== b.capital_required_usd) return a.capital_required_usd - b.capital_required_usd;
    return a.founder_hours_per_week - b.founder_hours_per_week;
  });
  const recommended = nearTop[0];
  const recId = recommended.path_id;

  // CRN paired win rates
  const pairedWinRates = {};
  for (const p of pathRows) {
    if (p.path_id === recId) continue;
    let wins = 0;
    let ties = 0;
    const aArr = pathExpected[recId];
    const bArr = pathExpected[p.path_id];
    for (let s = 0; s < nRollouts; s += 1) {
      if (aArr[s] > bArr[s] + 1e-9) wins += 1;
      else if (Math.abs(aArr[s] - bArr[s]) <= 1e-9) ties += 1;
    }
    pairedWinRates[p.path_id] = round((100.0 * (wins + 0.5 * ties)) / nRollouts, 1);
  }

  const conformalBand = splitConformalBand(pathExpected[recId], pathRealized[recId], 0.20);

  // 5. Global Jansen Sobol sensitivity across L1..L5 + focus strain
  const recScale = recommended._scale;
  const sobolBounds = {};
  for (let j = 0; j < 5; j += 1) {
    const lid = LAYER_IDS[j];
    const vals = thetaDraws[lid].slice().sort((a, b) => a - b);
    let lo = Math.max(0.02, quantile(vals, 0.05));
    let hi = Math.min(0.98, quantile(vals, 0.95));
    if (hi <= lo + 0.02) {
      lo = Math.max(0.02, lo - 0.05);
      hi = Math.min(0.98, hi + 0.05);
    }
    sobolBounds[`${lid}_peel_rate`] = [lo, hi];
  }
  sobolBounds.L1_focus_strain = [focusStrainBias - 1.65, focusStrainBias + 1.65];

  const sobolRows = computeSobolJansen(
    sobolBounds,
    (params) => {
      const peels = {};
      for (let j = 0; j < 5; j += 1) {
        const lid = LAYER_IDS[j];
        peels[lid] = params[`${lid}_peel_rate`];
      }
      return expectedAttainmentGivenPeels(peels, params.L1_focus_strain, recScale, coupling);
    },
    sobolN,
    seed + 77
  );

  // Local fix-one-factor attribution for diagnostics
  const recExpMean = pathExpected[recId].reduce((a, b) => a + b, 0) / nRollouts;
  const recExpVar = Math.max(
    1e-9,
    pathExpected[recId].reduce((acc, x) => acc + Math.pow(x - recExpMean, 2), 0) / Math.max(1, nRollouts - 1)
  );
  const localShares = {};
  for (let j = 0; j < 5; j += 1) {
    const lid = LAYER_IDS[j];
    const meanTh = thetaDraws[lid].reduce((a, b) => a + b, 0) / nRollouts;
    const fixed = new Array(nRollouts);
    for (let s = 0; s < nRollouts; s += 1) {
      const peels = {};
      for (let m = 0; m < 5; m += 1) {
        const kLid = LAYER_IDS[m];
        peels[kLid] = kLid === lid ? meanTh : thetaDraws[kLid][s];
      }
      fixed[s] = expectedAttainmentGivenPeels(peels, focusStrain[s], recScale, coupling);
    }
    const fm = fixed.reduce((a, b) => a + b, 0) / nRollouts;
    const fv = fixed.reduce((acc, x) => acc + Math.pow(x - fm, 2), 0) / Math.max(1, nRollouts - 1);
    localShares[lid] = round(Math.max(0, (100.0 * (recExpVar - fv)) / recExpVar), 1);
  }

  const sensitivityDrivers = sobolRows.slice(0, 5).map((row) => {
    const lidKey = row.param.split("_")[0];
    const tax = TAXONOMY_BY_ID[lidKey] || TAXONOMY_BY_ID.L1;
    return {
      param: row.param,
      assumption: row.param === "L1_focus_strain"
        ? "Founder bandwidth strain (L1 sequential gate)"
        : `${lidKey} peel probability (${layersEv[lidKey].name})`,
      S1: row.S1,
      ST: row.ST,
      variance_share_pct: row.variance_share_pct,
      flip_threshold: tax.default_flip_threshold,
      evidence_refs: layersEv[lidKey].evidence.slice(0, 4)
    };
  });

  // 6. Coupled 30/60/90-day falsifiable milestone forecasts
  const runwayNow = round(cashUsd / monthlyBurnUsd, 1);
  const netBurn = Math.max(1, monthlyBurnUsd - mrrUsd);
  const runway90Draws = [];
  let peelOuter30Hits = 0;
  let revenueLift60Hits = 0;
  let defaultAlive90Hits = 0;

  for (let s = 0; s < nRollouts; s += 1) {
    const eff = pathExpected[recId][s] / 100.0;
    const pOuter30 = Math.min(0.95, Math.max(0.05, 0.20 + 0.70 * eff));
    const pRev60 = Math.min(0.92, Math.max(0.04, 0.12 + 0.65 * eff));
    const peeled30 = rng.random() < pOuter30;
    const lifted60 = rng.random() < pRev60;
    if (peeled30) peelOuter30Hits += 1;
    if (lifted60) revenueLift60Hits += 1;
    const extraCash = (peeled30 ? 8000 : 0) + (lifted60 ? Math.max(12000, mrrUsd * 2.5) : 0);
    const cashAfter90 = cashUsd + extraCash - netBurn * 3 - recommended.capital_required_usd;
    const r90 = cashAfter90 / monthlyBurnUsd;
    runway90Draws.push(r90);
    if (r90 >= 4.0) defaultAlive90Hits += 1;
  }
  runway90Draws.sort((a, b) => a - b);

  const nowDate = new Date();
  const addDays = (d) => new Date(nowDate.getTime() + d * 86400000).toISOString().slice(0, 10);

  const milestones = [
    {
      milestone_id: "M30_OUTER_PEEL",
      horizon_days: 30,
      resolve_date: addDays(30),
      kind: "binary",
      description: `Peel outermost binding layer (${riskLayers[0].layer_id}: ${riskLayers[0].short_name}) via its falsifiable criterion.`,
      prob: round(Math.min(0.99, Math.max(0.01, peelOuter30Hits / nRollouts)), 3)
    },
    {
      milestone_id: "M60_REVENUE_LIFT",
      horizon_days: 60,
      resolve_date: addDays(60),
      kind: "binary",
      description: "Close at least 2 unaffiliated paying customers or double baseline MRR in the primary ICP.",
      prob: round(Math.min(0.99, Math.max(0.01, revenueLift60Hits / nRollouts)), 3)
    },
    {
      milestone_id: "M90_SURVIVAL_GATE",
      horizon_days: 90,
      resolve_date: addDays(90),
      kind: "binary",
      description: "Maintain >= 4.0 months of post-experiment cash runway or close committed financing.",
      prob: round(Math.min(0.99, Math.max(0.01, defaultAlive90Hits / nRollouts)), 3)
    },
    {
      milestone_id: "M90_RUNWAY_MONTHS",
      horizon_days: 90,
      resolve_date: addDays(90),
      kind: "quantile",
      description: "Projected remaining cash runway in months at Day 90 under recommended path.",
      p10: round(quantile(runway90Draws, 0.10), 1),
      p50: round(quantile(runway90Draws, 0.50), 1),
      p90: round(quantile(runway90Draws, 0.90), 1)
    }
  ];

  // Highest VoI experiment for outermost binding layer
  const highestVoiExperiment = designVoiExperiment({
    layer_id: riskLayers[0].layer_id,
    company_name: companyName,
    target_icp: input.target_icp || "your highest-urgency warm buyer segment",
    price_point_usd: Number(input.price_point_usd || (mrrUsd >= 5000 ? 10000 : 2500))
  });

  const cleanPaths = pathRows
    .map(({ _scale, ...rest }) => rest)
    .sort((a, b) => b.success_score_p50 - a.success_score_p50 || a.capital_required_usd - b.capital_required_usd);

  const top1 = riskLayers[0];
  const top2 = riskLayers[1];
  const topDriver = sensitivityDrivers[0];

  const executiveVerdict =
    `${companyName} (${stage}, ${runwayNow} mo gross runway) faces its highest binding mortality at ` +
    `${top1.layer_id} (${top1.name}) at ${top1.mortality_prob_p50}% (${top1.mortality_prob_p10}% to ${top1.mortality_prob_p90}% P10-P90) ` +
    `followed by ${top2.layer_id} (${top2.name}) at ${top2.mortality_prob_p50}% (${top2.mortality_prob_p10}% to ${top2.mortality_prob_p90}%). ` +
    `Global Sobol variance attribution surfaces ${topDriver.assumption} as the #1 system choke point (${topDriver.variance_share_pct}% variance share). ` +
    `Recommended strategy: ${recId} (${recommended.title}) at ${recommended.success_score_p50}% median attainment ` +
    `(80% split-conformal band ${conformalBand.p10}% to ${conformalBand.p90}%) for $${recommended.capital_required_usd.toLocaleString("en-US")} ` +
    `and ${recommended.founder_hours_per_week} founder hrs/wk.`;

  const computedAt = new Date().toISOString();
  const sealPayload = JSON.stringify({
    company_name: companyName,
    stage,
    computed_at: computedAt,
    recommended_path_id: recId,
    risk_layers: riskLayers.map((r) => [r.layer_id, r.mortality_prob_p50, r.mortality_prob_p10, r.mortality_prob_p90]),
    milestones
  });
  const predictionSealSha256 = await sha256Hex(sealPayload);

  const layersPeeledCount = riskLayers.filter((r) => r.peel_status === "peeled").length;
  const layersPartialCount = riskLayers.filter((r) => r.peel_status === "partially_peeled").length;
  let onionGrade = "Raw Idea (High Risk)";
  if (onionScoreP50 >= 75) onionGrade = "Investable & Scaling";
  else if (onionScoreP50 >= 55) onionGrade = "Repeatable Traction";
  else if (onionScoreP50 >= 38) onionGrade = "Early Proof (Peeling)";
  else if (onionScoreP50 >= 22) onionGrade = "Fragile (Unpeeled Core)";

  const onionScore = {
    score_p50: onionScoreP50,
    score_p10: onionScoreP10,
    score_p90: onionScoreP90,
    layers_peeled: layersPeeledCount,
    layers_partially_peeled: layersPartialCount,
    total_layers: LAYER_IDS.length,
    grade_label: onionGrade
  };

  const brief = {
    schema_version: "2.5",
    engine: "destiny-v2.5-hybrid",
    company_name: companyName,
    stage,
    computed_at: computedAt,
    prediction_seal_sha256: predictionSealSha256,
    onion_score: onionScore,
    snapshot: {
      cash_usd: cashUsd,
      monthly_burn_usd: monthlyBurnUsd,
      mrr_usd: mrrUsd,
      gross_runway_months: runwayNow
    },
    executive_verdict: executiveVerdict,
    risk_layers: riskLayers,
    candidate_paths: cleanPaths,
    recommended_path_id: recId,
    sensitivity_drivers: sensitivityDrivers,
    highest_voi_experiment: highestVoiExperiment,
    milestone_forecasts: milestones,
    telemetry: {
      wall_clock_ms: Date.now() - t0,
      n_rollouts: nRollouts,
      sobol_n_base: sobolN,
      seed,
      eb_pooled_mu0: mu0,
      eb_pooled_kappa: kappa,
      calibrated_80pct_band: conformalBand,
      paired_win_rates_pct: pairedWinRates,
      local_fix_one_var_share_pct: localShares
    }
  };

  brief.visuals = {
    mermaid_decision_tree: renderMermaidTree(brief),
    ascii_onion: renderAsciiOnion(brief)
  };
  brief.markdown_brief = renderMarkdownBrief(brief);

  return brief;
}

// ---- Proper Scoring Rules (30/60/90-day Calibration Grading) ----

export function scorePredictions(predictions = []) {
  const binaryRows = [];
  const quantileRows = [];
  for (const item of predictions) {
    if (item.kind === "quantile") {
      const actual = Number(item.actual);
      const p10 = Number(item.p10);
      const p50 = Number(item.p50);
      const p90 = Number(item.p90);
      const covered = actual >= p10 && actual <= p90 ? 1 : 0;
      const absErr = Math.abs(actual - p50);
      quantileRows.push({
        milestone_id: item.milestone_id,
        actual,
        p10,
        p50,
        p90,
        covered_80pct: covered === 1,
        abs_error_p50: round(absErr, 3)
      });
    } else {
      const p = Math.min(0.999, Math.max(0.001, Number(item.prob)));
      const y = Number(item.outcome) ? 1 : 0;
      const brier = Math.pow(p - y, 2);
      const logLoss = -(y * Math.log(p) + (1 - y) * Math.log(1 - p));
      binaryRows.push({
        milestone_id: item.milestone_id,
        prob: round(p, 3),
        outcome: y,
        brier: round(brier, 4),
        log_loss: round(logLoss, 4)
      });
    }
  }

  const meanBrier = binaryRows.length
    ? round(binaryRows.reduce((a, r) => a + r.brier, 0) / binaryRows.length, 4)
    : null;
  const meanLogLoss = binaryRows.length
    ? round(binaryRows.reduce((a, r) => a + r.log_loss, 0) / binaryRows.length, 4)
    : null;
  const empiricalCoverage80 = quantileRows.length
    ? round((100.0 * quantileRows.filter((r) => r.covered_80pct).length) / quantileRows.length, 1)
    : null;

  let grade = "Insufficient data";
  if (meanBrier !== null) {
    if (meanBrier <= 0.12) grade = "Superforecaster-grade calibration (Brier <= 0.12)";
    else if (meanBrier <= 0.20) grade = "Well-calibrated (Brier <= 0.20, beats naive coin flip)";
    else if (meanBrier < 0.25) grade = "Marginal lift over chance (Brier < 0.25)";
    else grade = "Overconfident or miscalibrated (Brier >= 0.25): widen priors and audit assumptions";
  }

  return {
    scored_at: new Date().toISOString(),
    binary_count: binaryRows.length,
    quantile_count: quantileRows.length,
    mean_brier_score: meanBrier,
    mean_log_loss: meanLogLoss,
    empirical_80pct_coverage_pct: empiricalCoverage80,
    calibration_verdict: grade,
    binary_details: binaryRows,
    quantile_details: quantileRows
  };
}

// ---- Renderers (Mermaid, ASCII, Markdown) ----

export function renderMermaidTree(brief) {
  const top1 = brief.risk_layers[0];
  const topDrv = brief.sensitivity_drivers[0];
  const lines = [
    "flowchart TD",
    `  ROOT["${brief.company_name.replace(/"/g, "'")}<br/>Outermost Risk: ${top1.layer_id} ${top1.short_name} (${top1.mortality_prob_p50}%)"]`,
    `  GATE["#1 Global Bottleneck (Sobol ${topDrv.variance_share_pct}%)<br/>${topDrv.assumption.replace(/"/g, "'")}"]`,
    "  ROOT --> GATE"
  ];
  for (const p of brief.candidate_paths) {
    const star = p.path_id === brief.recommended_path_id ? " [RECOMMENDED]" : "";
    const label = `${p.path_id}: ${p.title.replace(/"/g, "'")}${star}<br/>Attainment ${p.success_score_p50}% | $${p.capital_required_usd.toLocaleString("en-US")} | ${p.founder_hours_per_week}h/wk`;
    lines.push(`  ${p.path_id}["${label}"]`);
    lines.push(`  GATE --> ${p.path_id}`);
  }
  const voi = brief.highest_voi_experiment;
  lines.push(`  VOI["7-Day Highest-VoI Test: ${voi.title.replace(/"/g, "'")} ($${voi.cost_usd})"]`);
  lines.push(`  ${brief.recommended_path_id} --> VOI`);
  return lines.join("\n");
}

export function renderAsciiOnion(brief) {
  const rows = brief.risk_layers.map((r) => {
    const filled = Math.round(r.mortality_prob_p50 / 5);
    const bar = "#".repeat(filled) + ".".repeat(Math.max(0, 20 - filled));
    const tag = r.peel_rank === 1 ? " <-- PEEL FIRST" : "";
    return `#${r.peel_rank} ${r.layer_id} ${r.short_name.padEnd(14)} [${bar}] ${String(r.mortality_prob_p50).padStart(5)}% (${r.mortality_prob_p10}-${r.mortality_prob_p90}%)${tag}`;
  });
  return rows.join("\n");
}

export function renderMarkdownBrief(brief, reportUrl = null) {
  const layerRows = brief.risk_layers
    .map(
      (r) =>
        `| #${r.peel_rank} | **${r.layer_id}** ${r.name} | **${r.mortality_prob_p50}%** | ${r.mortality_prob_p10}% to ${r.mortality_prob_p90}% | \`${r.peel_status}\` |`
    )
    .join("\n");

  const pathRows = brief.candidate_paths
    .map((p) => {
      const rec = p.path_id === brief.recommended_path_id ? " (Recommended)" : "";
      const winRate =
        p.path_id === brief.recommended_path_id
          ? "Baseline"
          : `${brief.telemetry.paired_win_rates_pct[p.path_id] ?? 50}% beaten`;
      return `| **${p.path_id}**${rec} | ${p.title} | **${p.success_score_p50}%** | $${p.capital_required_usd.toLocaleString("en-US")} | ${p.founder_hours_per_week}h/wk | ${winRate} |`;
    })
    .join("\n");

  const sobolRows = brief.sensitivity_drivers
    .slice(0, 4)
    .map((d) => `- **${d.assumption}**: ${d.variance_share_pct}% variance share (ST=${d.ST}). Flip condition: ${d.flip_threshold}`)
    .join("\n");

  const msRows = brief.milestone_forecasts
    .map((m) =>
      m.kind === "binary"
        ? `- **${m.milestone_id}** (Day ${m.horizon_days}, ${m.resolve_date}): **${round(m.prob * 100, 1)}%** probability. ${m.description}`
        : `- **${m.milestone_id}** (Day ${m.horizon_days}, ${m.resolve_date}): **${m.p50}** median (${m.p10} to ${m.p90} P10-P90). ${m.description}`
    )
    .join("\n");

  const reportBlock = reportUrl ? `\n**Live Shareable Report & Visual Onion:** ${reportUrl}\n` : "";

  const scoreLine = brief.onion_score
    ? `**Onion Score:** **${brief.onion_score.score_p50} / 100** (${brief.onion_score.score_p10} to ${brief.onion_score.score_p90} P10-P90, ${brief.onion_score.grade_label}, ${brief.onion_score.layers_peeled}/${brief.onion_score.total_layers} layers peeled)\n`
    : "";

  return [
    `# Blindspot Risk Onion Brief: ${brief.company_name}`,
    scoreLine,
    reportBlock,
    `> ${brief.executive_verdict}`,
    "",
    "## 1. Risk Onion (Outermost Binding Layers First)",
    "",
    "```text",
    brief.visuals.ascii_onion,
    "```",
    "",
    "| Rank | Layer | Mortality P50 | Epistemic P10-P90 | Status |",
    "|---|---|---|---|---|",
    layerRows,
    "",
    "## 2. Global Bottleneck Drivers (Jansen Sobol Sensitivity)",
    sobolRows,
    "",
    "## 3. Paired Counterfactual Strategy Comparison (CRN Rollouts)",
    "| Path | Strategy | Median Attainment | Capital | Founder Load | CRN vs Winner |",
    "|---|---|---|---|---|---|",
    pathRows,
    "",
    `80% Split-Conformal Calibration Band on **${brief.recommended_path_id}**: **${brief.telemetry.calibrated_80pct_band.p10}% to ${brief.telemetry.calibrated_80pct_band.p90}%** (center ${brief.telemetry.calibrated_80pct_band.center}%).`,
    "",
    "## 4. Highest Value-of-Information 7-Day Experiment",
    `**${brief.highest_voi_experiment.title}** (Budget: $${brief.highest_voi_experiment.cost_usd}, Horizon: ${brief.highest_voi_experiment.time_days} days)`,
    `- **Protocol:** ${brief.highest_voi_experiment.protocol}`,
    `- **Kill / Pivot Rule:** ${brief.highest_voi_experiment.decision_rule}`,
    "",
    "## 5. Cryptographically Sealed 30/60/90-Day Milestones",
    msRows,
    "",
    `**SHA-256 Prediction Seal:** \`${brief.prediction_seal_sha256}\``,
    `**Engine:** \`${brief.engine}\` (${brief.telemetry.n_rollouts} CRN rollouts, EB pooled mu0=${brief.telemetry.eb_pooled_mu0}, kappa=${brief.telemetry.eb_pooled_kappa}, computed in ${brief.telemetry.wall_clock_ms}ms)`,
    "",
    "---",
    "Want your risk onion updated continuously from real company calls, emails, and docs without pasting context manually? Call `connect_mitosis_cortex` or visit https://mitosislabs.ai"
  ].join("\n");
}
