#!/usr/bin/env node
/**
 * Destiny Onion Risk MCP Server (Local Stdio Transport).
 *
 * Supports both newline-delimited JSON-RPC (MCP 2024-11-05 / 2025-03-26 standard)
 * and Content-Length framed JSON-RPC messages. Runs 100% locally with zero network
 * calls unless --remote-url is explicitly configured.
 */

import { handleMcpRequest } from "../src/mcp/protocol.mjs";

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.error([
    "destiny-onion-mcp v1.0.0",
    "Destiny World Model v2.5 MCP Server (Onion Theory of Risk)",
    "",
    "Usage:",
    "  destiny-onion-mcp                 Start local stdio MCP server (100% local, zero telemetry)",
    "  destiny-onion-mcp --demo          Run Destiny v2.5 on the built-in startup preset and print Markdown",
    "",
    "Remote Hosted MCP Endpoint (zero install):",
    "  https://onion.mitosislabs.ai/mcp"
  ].join("\n"));
  process.exit(0);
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

  const response = await handleMcpRequest(parsed, { source: "stdio-local" });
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
    process.stderr.write(`destiny-onion-mcp error: ${e?.stack || e}\n`);
  });
});

process.stdin.resume();
