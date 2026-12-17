#!/usr/bin/env node
/**
 * Blindspot MCP Server (Local Stdio Transport + Local CLI Compute).
 *
 * Runs the deterministic Destiny v2.5 World Model 100% locally on the founder's
 * machine (zero cloud compute, zero npm dependencies).
 *
 * Modes:
 *   blindspot-mcp
 *     100% local offline stdio MCP server. If a tool receives a session_id (or
 *     --session <id> is set), lightweight JSON progress/Q&A/final brief syncs to
 *     the founder's live browser page while Destiny v2.5 still executes locally.
 *
 *   blindspot-mcp --compute [--session <id>] [--sync-url <url>]
 *     Reads a JSON evidence payload from stdin, runs Destiny v2.5 locally on this
 *     machine, pushes the final brief to the live browser session if --session is
 *     set, and writes the computed brief JSON to stdout.
 *
 *   blindspot-mcp --demo [preset]
 *     Runs Destiny v2.5 locally on a built-in example preset and prints Markdown.
 */

import { handleMcpRequest } from "../src/mcp/protocol.mjs";

const args = process.argv.slice(2);

function readFlag(name) {
  const idx = args.indexOf(name);
  if (idx === -1 || idx + 1 >= args.length) return null;
  return args[idx + 1];
}

const DEFAULT_SESSION_ID = readFlag("--session") || process.env.BLINDSPOT_SESSION || process.env.DESTINY_ONION_SESSION || null;
const SYNC_URL = (readFlag("--sync-url") || readFlag("--sync") || process.env.BLINDSPOT_SYNC_URL || process.env.DESTINY_ONION_SYNC_URL || "https://blindspot.mitosislabs.ai").replace(/\/$/, "");

if (args.includes("--help") || args.includes("-h")) {
  console.error([
    "blindspot-mcp v1.0.0",
    "Blindspot MCP Server (Local Compute + Optional Live Page Sync, powered by Destiny v2.5)",
    "",
    "Usage:",
    "  blindspot-mcp                                          Start local stdio MCP server",
    "  blindspot-mcp --session <id> [--sync-url <url>]        Start local stdio MCP synced to a live page session",
    "  blindspot-mcp --compute [--session <id>] < input.json  Run Destiny v2.5 locally and optionally push brief to page",
    "  blindspot-mcp --demo [preset]                          Run local demo preset and print Markdown",
    "",
    "Live Site:",
    "  https://blindspot.mitosislabs.ai"
  ].join("\n"));
  process.exit(0);
}

async function pushSessionEventRemote(sessionId, event) {
  if (!sessionId) return null;
  const res = await fetch(`${SYNC_URL}/api/sessions/${encodeURIComponent(sessionId)}/event`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(event)
  });
  if (!res.ok) return null;
  return res.json();
}

async function fetchSessionAnswersRemote(sessionId) {
  if (!sessionId) return null;
  const res = await fetch(`${SYNC_URL}/api/sessions/${encodeURIComponent(sessionId)}/answers`, {
    method: "GET",
    headers: { Accept: "application/json" }
  });
  if (!res.ok) return null;
  return res.json();
}

if (args.includes("--demo")) {
  const { runDestinyOnion } = await import("../src/engine/destiny-v25.mjs");
  const { DEMO_PRESETS } = await import("../src/engine/taxonomy.mjs");
  const presetName = args[args.indexOf("--demo") + 1] || "preseed-ai-saas";
  const preset = DEMO_PRESETS[presetName] || DEMO_PRESETS["preseed-ai-saas"];
  const brief = await runDestinyOnion(preset);
  console.log(brief.markdown_brief);
  process.exit(0);
}

if (args.includes("--compute")) {
  const { runDestinyOnion } = await import("../src/engine/destiny-v25.mjs");
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  let input = {};
  try {
    input = raw ? JSON.parse(raw) : {};
  } catch (e) {
    process.stderr.write(`Invalid JSON on stdin: ${e.message}\n`);
    process.exit(1);
  }
  const brief = await runDestinyOnion(input);
  const targetSession = DEFAULT_SESSION_ID || input.session_id || null;
  if (targetSession) {
    try {
      const syncRes = await pushSessionEventRemote(targetSession, {
        type: "brief_complete",
        brief,
        compute_mode: "local"
      });
      if (syncRes?.report_url) {
        brief.shareable_report_url = syncRes.report_url;
      }
    } catch (e) {
      process.stderr.write(`Warning: could not sync brief to ${SYNC_URL}: ${e.message}\n`);
    }
  }
  await new Promise((resolve) => {
    process.stdout.write(JSON.stringify(brief, null, 2) + "\n", resolve);
  });
  process.exit(0);
}

let buffer = Buffer.alloc(0);
let useContentLength = false;

function writeMessage(msg) {
  const json = JSON.stringify(msg);
  if (useContentLength) {
    const byteLen = Buffer.byteLength(json, "utf8");
    process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
  } else {
    process.stdout.write(`${json}\n`);
  }
}

const mcpContext = {
  source: "stdio-local",
  defaultSessionId: DEFAULT_SESSION_ID,
  pushSessionEvent: pushSessionEventRemote,
  fetchSessionAnswers: fetchSessionAnswersRemote
};

async function dispatchRawJson(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    writeMessage({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "Parse error: invalid JSON" }
    });
    return;
  }

  const response = await handleMcpRequest(parsed, mcpContext);
  if (response !== null) {
    writeMessage(response);
  }
}

async function processBuffer() {
  while (buffer.length > 0) {
    const textPreview = buffer.slice(0, Math.min(buffer.length, 64)).toString("utf8");
    if (textPreview.startsWith("Content-Length:")) {
      useContentLength = true;
      const headerEnd = buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) return;
      const headerStr = buffer.slice(0, headerEnd).toString("utf8");
      const match = /Content-Length:\s*(\d+)/i.exec(headerStr);
      if (!match) {
        buffer = buffer.slice(headerEnd + 4);
        continue;
      }
      const contentLen = parseInt(match[1], 10);
      const totalLen = headerEnd + 4 + contentLen;
      if (buffer.length < totalLen) return;
      const body = buffer.slice(headerEnd + 4, totalLen).toString("utf8");
      buffer = buffer.slice(totalLen);
      await dispatchRawJson(body);
    } else {
      const nlIdx = buffer.indexOf("\n");
      if (nlIdx === -1) return;
      const line = buffer.slice(0, nlIdx).toString("utf8");
      buffer = buffer.slice(nlIdx + 1);
      await dispatchRawJson(line);
    }
  }
}

let queue = Promise.resolve();
process.stdin.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  queue = queue.then(() => processBuffer()).catch((e) => {
    process.stderr.write(`blindspot-mcp error: ${e?.stack || e}\n`);
  });
});

process.stdin.resume();
