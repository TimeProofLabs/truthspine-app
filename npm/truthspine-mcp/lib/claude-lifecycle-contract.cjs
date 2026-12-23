"use strict";
const crypto = require("node:crypto");
const launcher = require("./installed-mcp-launcher.cjs");
const fail = () => {
  throw new Error("TruthSpine could not bind this Claude session to its workspace. No automatic attachment was confirmed.");
};
function buildClaudeSessionStartRequest(input, { homeDir, platform = process.platform } = {}) {
  if (typeof input !== "string" || Buffer.byteLength(input) > 65536) fail();
  let event;
  try {
    event = JSON.parse(input);
  } catch {
    fail();
  }
  if (!event || typeof event !== "object" || Array.isArray(event) || event.hook_event_name !== "SessionStart" || !["startup", "resume", "clear", "compact"].includes(event.source) || typeof event.session_id !== "string" || !event.session_id.trim() || event.session_id.length > 2048 || /[\u0000-\u001f\u007f]/.test(event.session_id)) fail();
  const { projectRoot } = launcher.resolveBoundedHostWorkspace({ cwd: event.cwd, homeDir, platform });
  return Object.freeze({ tool: "onboard_chat", arguments: Object.freeze({ hostChatId: event.session_id, identityMode: "host-thread" }), projectRoot, sessionIdHash: crypto.createHash("sha256").update(event.session_id).digest("hex") });
}
function formatClaudeSessionStartResult(request, result) {
  const metrics = result?.metrics;
  if (!request || request.tool !== "onboard_chat" || result?.project?.projectRoot !== request.projectRoot || result?.binding?.hostSurface !== "claude-code" || result?.binding?.hostChatIdHash !== request.sessionIdHash || metrics?.hostSurface !== "claude-code" || typeof metrics?.label !== "string" || !/^[a-z0-9][a-z0-9_-]{0,255}$/.test(metrics.label) || metrics.runId !== metrics.label || metrics.sourceRef !== metrics.label || !/^[a-f0-9]{32}$/.test(metrics.chatSessionFingerprint || "")) fail();
  const identity = ["TruthSpine has returned this session's workspace-bound attachment identity.", `For an explicit Attach TruthSpine request in this same host session/workspace, call attach with these exact arguments: ${JSON.stringify(request.arguments)}. Never replace them with an empty object or a guessed title/ID.`, "Consult answer_guard before project-dependent answers and actions. Save meaningful work with record; do not copy another chat's identity.", "These identifiers provide attribution, not owner authorization or proof that reported work is correct."].join("\n");
  return { hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: withProjectPacket(identity, result?.packet?.text) } };
}
const HOOK_CONTEXT_LIMIT = 9500;
function withProjectPacket(identity, packet) {
  const text = typeof packet === "string" ? packet.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim() : "";
  if (!text) return identity;
  const head = `${identity}

This project, as TruthSpine keeps it now:
`;
  const rest = "\n(Shortened here; consult answer_guard for the rest.)";
  if (head.length + text.length <= HOOK_CONTEXT_LIMIT) return head + text;
  let kept = "";
  for (const line of text.split("\n")) {
    if (head.length + kept.length + line.length + 1 + rest.length > HOOK_CONTEXT_LIMIT) break;
    kept += `${kept ? "\n" : ""}${line}`;
  }
  return kept ? head + kept + rest : identity;
}
function defaultRuntimeRegistrationPath({ platform = process.platform, env = process.env, homeDir = require("node:os").homedir() } = {}) {
  const path = require("node:path");
  const configured = String(env.TRUTHSPINE_RUNTIME_REGISTRATION_PATH || "").trim();
  if (configured) return configured;
  if (platform === "win32") return path.win32.join(homeDir, ".truthspine", "app", "runtime.json");
  const home = homeDir.replace(/\\/g, "/");
  if (platform === "darwin") return path.posix.join(home, "Library", "Application Support", "TruthSpine", "runtime.json");
  return path.posix.join(env.XDG_CONFIG_HOME || path.posix.join(home, ".config"), "TruthSpine", "runtime.json");
}
module.exports = { buildClaudeSessionStartRequest, formatClaudeSessionStartResult, defaultRuntimeRegistrationPath };
