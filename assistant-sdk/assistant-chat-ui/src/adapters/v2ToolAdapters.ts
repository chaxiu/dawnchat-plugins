import type {
  ChatCodeModeMeta,
  ChatCompactionMeta,
  ChatCompactionStatus,
  ChatCompactionTokens,
  ChatExecuteToolCall,
  ChatImageInfo,
  ChatTaskInfo,
  ChatTimelineItem,
  ChatToolDisplayMeta,
} from "../types";

export interface ParsedSubagentReport {
  childSessionId: string;
  agent?: string;
  status: "completed" | "failed" | "running";
  summary?: string;
}

const SUBAGENT_TOOL_NAMES = new Set(["task", "subagent"]);
const SHELL_TOOL_NAMES = new Set(["bash", "shell"]);
const V2_SYSTEM_PART_TYPES = new Set([
  "subagent-report",
  "skill",
  "compaction",
  "agent-switched",
  "model-switched",
  "location-switched",
]);

const PREVIEW_MAX = 92;
const CALL_INPUT_MAX = 64;
const SUMMARY_MAX = 320;

function toRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function oneLine(text: string, max: number): string {
  const compact = text.replace(/\s+/g, " ").trim();
  if (!compact) return "";
  if (compact.length <= max) return compact;
  return `${compact.slice(0, max).trimEnd()}...`;
}

function parseJsonRecord(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string" && raw.trim().startsWith("{")) {
    try {
      return toRecord(JSON.parse(raw));
    } catch {
      return {};
    }
  }
  return {};
}

export function isSubagentToolName(name: unknown): boolean {
  const normalized = asString(name).toLowerCase();
  return normalized.length > 0 && SUBAGENT_TOOL_NAMES.has(normalized);
}

export function isShellToolName(name: unknown): boolean {
  const normalized = asString(name).toLowerCase();
  return normalized.length > 0 && SHELL_TOOL_NAMES.has(normalized);
}

export function isV2SystemPartType(type: unknown): boolean {
  const normalized = asString(type).toLowerCase();
  return normalized.length > 0 && V2_SYSTEM_PART_TYPES.has(normalized);
}

function normalizeTaskStatus(toolName: string, rawStatus: string, metaStatus: string): string {
  const lower = rawStatus.toLowerCase();
  if (lower === "error" || lower === "failed" || lower === "failure") return "failed";
  if (lower === "pending" || lower === "streaming") return "pending";
  if (toolName === "subagent") {
    const metaLower = metaStatus.toLowerCase();
    if (metaLower === "error" || metaLower === "failed" || metaLower === "failure") return "failed";
    if (metaLower === "completed" || metaLower === "complete" || metaLower === "done" || metaLower === "success") {
      return "completed";
    }
    if (metaLower === "pending" || metaLower === "streaming") return "pending";
    return "running";
  }
  if (lower === "completed" || lower === "complete" || lower === "done" || lower === "success") {
    return "completed";
  }
  return "running";
}

export function extractSubagentTaskInfo(partOrItem: unknown): ChatTaskInfo | null {
  const root = toRecord(partOrItem);
  const raw = Object.keys(toRecord(root.raw)).length > 0 ? toRecord(root.raw) : root;
  const toolName = asString(raw.tool || root.tool || raw.name).toLowerCase();
  if (!isSubagentToolName(toolName)) {
    return null;
  }

  const state = toRecord(raw.state);
  const input = parseJsonRecord(state.input ?? raw.input);
  const metadata = toRecord(state.metadata);
  const outputObj = parseJsonRecord(state.output ?? raw.output);

  const childSessionId = asString(
    metadata.sessionID ||
      metadata.sessionId ||
      outputObj.sessionID ||
      outputObj.sessionId ||
      state.sessionID ||
      state.sessionId ||
      raw.sessionID ||
      raw.sessionId,
  );
  const agentLabel = asString(
    input.agent ||
      input.subagent_type ||
      input.subagentType ||
      metadata.agent,
  );
  const title =
    asString(input.description || input.title || state.title || raw.title) || "Task";
  const rawStatus = asString(state.status || raw.status || root.status) || "running";
  const metaStatus = asString(metadata.status || metadata.state || outputObj.status);
  const status = normalizeTaskStatus(toolName, rawStatus, metaStatus);

  const modelRec = toRecord(metadata.model);
  const providerID = asString(modelRec.providerID || modelRec.providerId);
  const modelID = asString(modelRec.modelID || modelRec.modelId || modelRec.id);
  const modelLabel = modelID || undefined;
  const modelTitle = providerID && modelID ? `${providerID}/${modelID}` : modelLabel;

  const summary =
    asString(outputObj.summary) ||
    (toolName !== "subagent" || status === "completed" || status === "failed"
      ? (typeof state.output === "string" ? state.output.trim() : "")
      : "");

  const id =
    asString(raw.callID || raw.callId || root.callID || raw.id || root.id) ||
    childSessionId ||
    "subagent-task";

  return {
    id,
    title,
    status,
    ...(childSessionId ? { childSessionId } : {}),
    ...(agentLabel ? { agentLabel } : {}),
    ...(summary ? { summary } : {}),
    ...(modelLabel ? { modelLabel } : {}),
    ...(modelTitle ? { modelTitle } : {}),
  };
}

function extractXmlAttr(text: string, attr: string): string {
  const match = new RegExp(
    `<background-result\\b[^>]*\\b${attr}\\s*=\\s*(?:"([^"]+)"|'([^']+)'|([^\\s>]+))`,
    "i",
  ).exec(text);
  return asString(match?.[1] ?? match?.[2] ?? match?.[3]);
}

function stripBackgroundResultXml(text: string): string {
  const cleaned = text
    .replace(/<background-result\b[^>]*>/gi, "")
    .replace(/<\/background-result>/gi, "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!cleaned) return "";
  return cleaned.length <= SUMMARY_MAX ? cleaned : `${cleaned.slice(0, SUMMARY_MAX).trimEnd()}…`;
}

export function parseSubagentReport(part: unknown): ParsedSubagentReport | null {
  const rec = toRecord(part);
  if (Object.keys(rec).length === 0) return null;
  const meta = toRecord(rec.metadata);
  const rawText = typeof rec.text === "string" ? rec.text : "";
  const isTaggedXml = /<background-result\b[^>]*\bkind\s*=\s*["']?subagent["']?/i.test(rawText);
  if (rec.type !== "subagent-report" && meta.source !== "subagent" && !isTaggedXml) {
    return null;
  }

  const childSessionId = asString(
    rec.childSessionId ||
      rec.childID ||
      meta.childID ||
      meta.childSessionId ||
      meta.sessionID ||
      meta.sessionId ||
      (rawText ? extractXmlAttr(rawText, "sessionID") || extractXmlAttr(rawText, "sessionId") : ""),
  );
  if (!childSessionId) return null;

  const agent = asString(rec.agent || meta.agent || (rawText ? extractXmlAttr(rawText, "agent") : ""));
  const rawState = asString(
    rec.status ||
      meta.state ||
      meta.status ||
      (rawText ? extractXmlAttr(rawText, "state") || extractXmlAttr(rawText, "status") : ""),
  ).toLowerCase();
  const status: ParsedSubagentReport["status"] =
    rawState === "error" || rawState === "failed" || rawState === "failure" || rawState === "aborted"
      ? "failed"
      : rawState === "running" || rawState === "pending"
        ? "running"
        : "completed";
  const summary = asString(rec.summary) || (rawText ? stripBackgroundResultXml(rawText) : "");

  return {
    childSessionId,
    ...(agent ? { agent } : {}),
    status,
    ...(summary ? { summary } : {}),
  };
}

export function reconcileSubagentReportInItems(
  items: ChatTimelineItem[],
  report: ParsedSubagentReport,
): boolean {
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const entry = items[i];
    if (entry.kind !== "task") continue;
    if (entry.task.childSessionId !== report.childSessionId) continue;
    entry.task = {
      ...entry.task,
      status: report.status,
      ...(report.summary ? { summary: report.summary } : {}),
      ...(!entry.task.agentLabel && report.agent ? { agentLabel: report.agent } : {}),
    };
    return true;
  }
  return false;
}

export function parseCompactionPart(part: Record<string, unknown>): ChatCompactionMeta {
  const rawStatus = asString(part.status).toLowerCase();
  const status: ChatCompactionStatus =
    rawStatus === "running" || rawStatus === "started" || rawStatus === "delta"
      ? "running"
      : rawStatus === "failed" || rawStatus === "error"
        ? "failed"
        : "completed";
  const reason = asString(part.reason) || undefined;
  const errorRecord = toRecord(part.error);
  const errorText =
    status === "failed"
      ? asString(part.error) || asString(errorRecord.message) || undefined
      : undefined;
  const errorType =
    asString(part.errorType) ||
    asString(errorRecord.type) ||
    undefined;
  const summary =
    status === "failed" ? undefined : asString(part.summary) || asString(part.text) || undefined;
  const tokens = parseCompactionTokens(part.tokens);
  const usageText =
    asString(part.usageText) || formatCompactionUsage(tokens) || undefined;
  const model = asString(part.model) || undefined;
  const meta: ChatCompactionMeta = {
    status,
    ...(reason ? { reason } : {}),
    ...(summary ? { summary } : {}),
    ...(errorText ? { error: errorText } : {}),
    ...(errorType ? { errorType } : {}),
    ...(usageText ? { usageText } : {}),
    ...(tokens ? { tokens } : {}),
    ...(model ? { model } : {}),
    ...(part.native === true ? { native: true } : {}),
  };
  return meta;
}

function parseCompactionTokens(value: unknown): ChatCompactionTokens | undefined {
  const record = toRecord(value);
  if (Object.keys(record).length === 0) return undefined;
  const cache = toRecord(record.cache);
  const pick = (...candidates: unknown[]): number | undefined => {
    for (const candidate of candidates) {
      const numeric = typeof candidate === "number" ? candidate : Number(asString(candidate));
      if (Number.isFinite(numeric) && numeric > 0) return numeric;
    }
    return undefined;
  };
  const tokens: ChatCompactionTokens = {
    input: pick(record.input),
    output: pick(record.output),
    reasoning: pick(record.reasoning),
    cacheRead: pick(cache.read, record.cacheRead),
    cacheWrite: pick(cache.write, record.cacheWrite),
  };
  const hasValue = Object.values(tokens).some((entry) => typeof entry === "number");
  return hasValue ? tokens : undefined;
}

function formatCompactionTokenCount(value: number): string {
  if (value >= 1_000_000) return `${trimTrailingZero(value / 1_000_000)}M`;
  if (value >= 1_000) return `${trimTrailingZero(value / 1_000)}K`;
  return String(Math.round(value));
}

function trimTrailingZero(value: number): string {
  const fixed = value >= 100 ? Math.round(value).toString() : value.toFixed(1);
  return fixed.endsWith(".0") ? fixed.slice(0, -2) : fixed;
}

export function formatCompactionUsage(tokens: ChatCompactionTokens | undefined): string {
  if (!tokens) return "";
  const totalIn = (tokens.input ?? 0) + (tokens.cacheRead ?? 0) + (tokens.cacheWrite ?? 0);
  const totalOut = (tokens.output ?? 0) + (tokens.reasoning ?? 0);
  if (totalIn > 0 && totalOut > 0) {
    return `${formatCompactionTokenCount(totalIn)} → ${formatCompactionTokenCount(totalOut)}`;
  }
  if (totalIn > 0) return `in ${formatCompactionTokenCount(totalIn)}`;
  if (totalOut > 0) return `out ${formatCompactionTokenCount(totalOut)}`;
  return "";
}

export function tryHandleV2SystemPart(
  items: ChatTimelineItem[],
  part: Record<string, unknown>,
  id: string,
  index: number,
  partIndex: number,
): boolean {
  const rawType = asString(part.type).toLowerCase();
  const subagentReport = parseSubagentReport(part);
  if (subagentReport) {
    if (!reconcileSubagentReportInItems(items, subagentReport)) {
      items.push({
        id: `system-step-${index}-${partIndex}`,
        kind: "part",
        role: "system",
        item: {
          id,
          type: "step",
          partType: "subagent-report",
          text: formatV2SystemPartNotice({ ...part, type: "subagent-report" }),
          raw: part,
          isStreaming: false,
        },
      });
    }
    return true;
  }
  if (!isV2SystemPartType(rawType)) return false;
  if (rawType === "compaction") {
    const compaction = parseCompactionPart(part);
    items.push({
      id: `system-${rawType}-${index}-${partIndex}`,
      kind: "part",
      role: "system",
      item: {
        id,
        type: "compaction",
        partType: rawType,
        compaction,
        text: formatV2SystemPartNotice(part),
        raw: part,
        isStreaming: compaction.status === "running",
      },
    });
    return true;
  }
  items.push({
    id: `system-step-${index}-${partIndex}`,
    kind: "part",
    role: "system",
    item: {
      id,
      type: "step",
      partType: rawType,
      text: formatV2SystemPartNotice(part),
      raw: part,
      isStreaming: false,
    },
  });
  return true;
}

function formatModelRef(model: unknown): string {
  if (typeof model === "string") return model.trim();
  const rec = toRecord(model);
  const provider = asString(rec.providerID || rec.providerId);
  const id = asString(rec.id || rec.modelID || rec.modelId);
  if (provider && id) return `${provider}/${id}`;
  return id || provider;
}

export function formatV2SystemPartNotice(part: Record<string, unknown>): string {
  const type = asString(part.type).toLowerCase();
  if (type === "skill") {
    const meta = toRecord(part.metadata);
    const name = asString(part.name || part.skill || meta.skill || meta.name);
    return name ? `Skill loaded · ${name}` : "Skill loaded";
  }
  if (type === "compaction") {
    const meta = parseCompactionPart(part);
    if (meta.status === "running") return "Compacting context…";
    if (meta.status === "failed") {
      if (meta.errorType === "aborted") return "Context compaction cancelled";
      if (meta.errorType === "compaction.interrupted") return "Context compaction interrupted";
      return "Context compaction failed";
    }
    return meta.reason ? `Context compacted (${meta.reason})` : "Context compacted";
  }
  if (type === "agent-switched") {
    const agent = asString(part.agent);
    return agent ? `Switched agent to ${agent}` : asString(part.text) || "Agent switched";
  }
  if (type === "model-switched") {
    const label = formatModelRef(part.model);
    return label ? `Switched model to ${label}` : asString(part.text) || "Model switched";
  }
  if (type === "location-switched") {
    const loc = toRecord(part.location);
    const dir = asString(part.directory || loc.directory);
    return dir ? `Switched workspace to ${dir}` : asString(part.text) || "Workspace switched";
  }
  if (type === "subagent-report") {
    const report = parseSubagentReport(part);
    if (report) {
      const target = report.agent ? `@${report.agent}` : report.childSessionId;
      const base = `Subagent ${target} ${report.status}`;
      return report.summary ? `${base} — ${oneLine(report.summary, 140)}` : base;
    }
  }
  return asString(part.text) || type || "System event";
}

function normalizeExecuteCallStatus(raw: unknown): ChatExecuteToolCall["status"] {
  const lower = asString(raw).toLowerCase();
  if (lower === "completed" || lower === "complete" || lower === "done" || lower === "success") {
    return "completed";
  }
  if (lower === "error" || lower === "failed" || lower === "failure") {
    return "error";
  }
  if (lower === "pending" || lower === "streaming") {
    return "pending";
  }
  return "running";
}

function formatCompactInput(input: unknown): string {
  if (input === undefined || input === null) return "";
  if (typeof input === "string") return oneLine(input, CALL_INPUT_MAX);
  const rec = toRecord(input);
  const entries = Object.entries(rec).filter(([, value]) => value !== undefined && value !== null);
  if (entries.length > 0) {
    return oneLine(
      entries
        .slice(0, 3)
        .map(([key, value]) => {
          const rendered =
            typeof value === "string"
              ? value
              : typeof value === "number" || typeof value === "boolean"
                ? String(value)
                : JSON.stringify(value);
          return `${key}=${oneLine(rendered ?? "", 28)}`;
        })
        .join(", "),
      CALL_INPUT_MAX,
    );
  }
  try {
    return oneLine(JSON.stringify(input), CALL_INPUT_MAX);
  } catch {
    return "";
  }
}

function callStatusGlyph(status: ChatExecuteToolCall["status"]): string {
  if (status === "completed") return "✓";
  if (status === "error") return "✗";
  return "⋯";
}

export function buildExecuteCodeModeDisplay(opts: {
  input?: unknown;
  metadata?: unknown;
  resultText: string;
  isError: boolean;
  images?: ChatImageInfo[];
}): Partial<ChatToolDisplayMeta> {
  const inputRec = parseJsonRecord(opts.input);
  const metaRec = toRecord(opts.metadata);
  const rawCalls = Array.isArray(metaRec.toolCalls) ? metaRec.toolCalls : [];
  const toolCalls: ChatExecuteToolCall[] = [];
  for (const entry of rawCalls) {
    const rec = toRecord(entry);
    const tool = asString(rec.tool || rec.name);
    if (!tool) continue;
    const inputPreview = formatCompactInput(rec.input);
    toolCalls.push({
      tool,
      status: normalizeExecuteCallStatus(rec.status),
      ...(inputPreview ? { inputPreview } : {}),
    });
  }

  const code =
    typeof inputRec.code === "string"
      ? inputRec.code
      : typeof opts.input === "string"
        ? opts.input
        : "";

  const codeMode: ChatCodeModeMeta = { toolCalls, code };
  const hasCalls = toolCalls.length > 0;
  const argsText = hasCalls
    ? toolCalls.map((c) => `${c.tool}${c.inputPreview ? `(${c.inputPreview})` : ""}`).join(", ")
    : "script";
  const argsPreview = hasCalls
    ? toolCalls.length === 1
      ? oneLine(
          `${callStatusGlyph(toolCalls[0].status)} ${toolCalls[0].tool}${
            toolCalls[0].inputPreview ? ` (${toolCalls[0].inputPreview})` : ""
          }`,
          PREVIEW_MAX,
        )
      : oneLine(
          `${toolCalls.length} calls · ${toolCalls
            .slice(0, 3)
            .map((c) => `${callStatusGlyph(c.status)} ${c.tool}`)
            .join(", ")}${toolCalls.length > 3 ? ` +${toolCalls.length - 3}` : ""}`,
          PREVIEW_MAX,
        )
    : "script";

  const fullInputText = code.trim() || (opts.input === undefined ? "" : JSON.stringify(opts.input, null, 2));

  return {
    kind: "other",
    renderMode: "collapsible",
    toolName: "execute",
    argsText,
    argsPreview,
    openPath: "",
    fullInputText,
    fullOutputText: opts.resultText,
    fullErrorText: opts.isError ? opts.resultText : "",
    hasInput: Boolean(fullInputText),
    hasOutput: Boolean(opts.resultText),
    hasError: opts.isError,
    hasDetails: Boolean(opts.resultText),
    title: "execute",
    summary: argsPreview || "execute",
    detailBody: opts.resultText,
    detailsText: opts.resultText,
    diffStat: "",
    command: "",
    outputTail: "",
    patchPreview: "",
    languageHint: "javascript",
    codeLines: code ? code.split(/\r?\n/) : [],
    previewLineCount: 4,
    hiddenLineCount: 0,
    codeMode,
    ...(opts.images && opts.images.length > 0 ? { images: opts.images } : {}),
  };
}

export function buildShellToolDisplay(opts: {
  toolName: string;
  input?: unknown;
  resultText: string;
  title: string;
  isError: boolean;
  images?: ChatImageInfo[];
}): Partial<ChatToolDisplayMeta> {
  const inputRec = parseJsonRecord(opts.input);
  const command = asString(inputRec.command || inputRec.cmd || (typeof opts.input === "string" ? opts.input : ""));
  const fullInputText = command || (opts.input === undefined ? "" : JSON.stringify(opts.input, null, 2));
  const argsPreview = oneLine(command, PREVIEW_MAX);

  return {
    kind: "bash",
    renderMode: "collapsible",
    toolName: opts.toolName,
    argsText: command,
    argsPreview,
    openPath: "",
    fullInputText,
    fullOutputText: opts.resultText,
    fullErrorText: opts.isError ? opts.resultText : "",
    hasInput: Boolean(fullInputText),
    hasOutput: Boolean(opts.resultText),
    hasError: opts.isError,
    hasDetails: Boolean(opts.resultText),
    title: opts.title,
    summary: argsPreview || opts.title,
    detailBody: opts.resultText,
    detailsText: opts.resultText,
    diffStat: "",
    command,
    outputTail: opts.resultText,
    patchPreview: "",
    languageHint: "bash",
    codeLines: [],
    previewLineCount: 4,
    hiddenLineCount: 0,
    ...(opts.images && opts.images.length > 0 ? { images: opts.images } : {}),
  };
}
