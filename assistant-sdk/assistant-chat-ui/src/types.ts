export type ChatRenderItemType = "text" | "image" | "tool" | "reasoning" | "step" | "compaction" | "unknown";

export type ChatCompactionStatus = "running" | "completed" | "failed";

export interface ChatCompactionTokens {
  input?: number;
  output?: number;
  reasoning?: number;
  cacheRead?: number;
  cacheWrite?: number;
}

export interface ChatCompactionMeta {
  status: ChatCompactionStatus;
  reason?: string;
  summary?: string;
  error?: string;
  errorType?: string;
  usageText?: string;
  tokens?: ChatCompactionTokens;
  model?: string;
  native?: boolean;
}

export interface ChatCompactionLabels {
  running?: string;
  completed?: string;
  failed?: string;
  cancelled?: string;
  interrupted?: string;
  reasonAuto?: string;
  reasonManual?: string;
  showSummary?: string;
  hideSummary?: string;
}

export const DEFAULT_CHAT_COMPACTION_LABELS: ChatCompactionLabels = {
  running: "Compacting context…",
  completed: "Context compacted",
  failed: "Context compaction failed",
  cancelled: "Context compaction cancelled",
  interrupted: "Context compaction interrupted",
  reasonAuto: "auto",
  reasonManual: "manual",
  showSummary: "Summary",
  hideSummary: "Hide summary",
};

export interface ChatImageInfo {
  url: string;
  mime: string;
  filename?: string;
  alt?: string;
}

export interface ChatExecuteToolCall {
  tool: string;
  status: "pending" | "running" | "completed" | "error";
  inputPreview?: string;
}

export interface ChatCodeModeMeta {
  toolCalls: ChatExecuteToolCall[];
  code: string;
}

export interface ChatToolDisplayMeta {
  kind: "read" | "write" | "search" | "bash" | "other";
  renderMode: "inline" | "collapsible";
  toolName: string;
  argsText: string;
  argsPreview: string;
  /** When set, argsPreview is clickable and emits file-open with this path. */
  openPath: string;
  fullInputText: string;
  fullOutputText: string;
  fullErrorText: string;
  hasInput: boolean;
  hasOutput: boolean;
  hasError: boolean;
  hasDetails: boolean;
  title: string;
  summary: string;
  detailBody: string;
  detailsText: string;
  command: string;
  outputTail: string;
  diffStat: string;
  patchPreview: string;
  languageHint: string;
  codeLines: string[];
  previewLineCount: number;
  hiddenLineCount: number;
  /** Image attachments from tool results (e.g. MCP screenshots). */
  images?: ChatImageInfo[];
  /** Structured Code Mode (`execute`) inner tool calls and collapsible script. */
  codeMode?: ChatCodeModeMeta;
}

export interface ChatRenderItem {
  id: string;
  type: ChatRenderItemType;
  /** Original raw part type preserved for diagnostics and unknown fallback rendering. */
  partType?: string;
  text?: string;
  tool?: string;
  status?: string;
  reason?: string;
  messageID?: string;
  callID?: string;
  image?: ChatImageInfo;
  toolDisplay?: Partial<ChatToolDisplayMeta>;
  /** Structured compaction metadata when `type === "compaction"`. */
  compaction?: ChatCompactionMeta;
  raw?: unknown;
  isStreaming: boolean;
}

export interface ChatPermissionCard {
  id: string;
  tool: string;
  detail: string;
  status: "pending" | "approved" | "rejected";
}

export interface ChatQuestionOption {
  label: string;
  description: string;
}

export interface ChatQuestionInfo {
  question: string;
  header: string;
  options: ChatQuestionOption[];
  multiple?: boolean;
  custom?: boolean;
}

export interface ChatQuestionCard {
  id: string;
  questions: ChatQuestionInfo[];
}

export interface ChatTodoItem {
  id: string;
  content: string;
  status: string;
}

/** Normalized (epoch ms) creation/completion stamps carried by a projected message. */
export interface ChatMessageTimeMeta {
  createdAt?: number;
  completedAt?: number;
}

/** Start/end stamps of one continuous assistant turn, rendered as a single tail note. */
export interface ChatTurnTimeMeta {
  startedAt: number;
  completedAt?: number;
}

export interface ChatTimelinePart {
  id: string;
  kind: "part";
  role: string;
  item: ChatRenderItem;
  /** Present only when the source message supplied a valid timestamp. */
  time?: ChatMessageTimeMeta;
  /** Present only on the last part of a continuous assistant turn. */
  turnTime?: ChatTurnTimeMeta;
}

export interface ChatTimelineTimeDivider {
  id: string;
  kind: "time-divider";
  /** Epoch ms of the anchored message this divider sits above. */
  at: number;
}

export interface ChatTimestampLabels {
  today: string;
  yesterday: string;
  started: string;
  completed: string;
}

export interface ChatTimelinePermission {
  id: string;
  kind: "permission";
  permission: ChatPermissionCard;
}

export interface ChatTimelineQuestion {
  id: string;
  kind: "question";
  question: ChatQuestionCard;
}

export interface ChatTimelineTodo {
  id: string;
  kind: "todo";
  todos: ChatTodoItem[];
}

export interface ChatTaskInfo {
  id: string;
  title: string;
  status?: "pending" | "running" | "completed" | "failed" | string;
  /** Child OpenCode session ID for subagent/task drill-down inspection. */
  childSessionId?: string;
  summary?: string;
  agentLabel?: string;
  /** Short model name shown as a badge on the task card, e.g. "gpt-5.1". */
  modelLabel?: string;
  /** Full provider/model identifier used as the badge tooltip; falls back to modelLabel. */
  modelTitle?: string;
  /** When true, clicking the card toggles inline inspection of prompt & live/historical CLI output. */
  expandableInline?: boolean;
  prompt?: string;
  output?: string;
  writeScope?: string[];
  mode?: string;
  durationMs?: number;
  exitCode?: number | null;
}

export interface ChatTimelineTask {
  id: string;
  kind: "task";
  task: ChatTaskInfo;
}

export interface ChatFileEditFile {
  path: string;
  displayName: string;
  unifiedDiff: string;
  additions: number;
  deletions: number;
  previewMode: "diff" | "content";
  contentPreview?: string;
}

export interface ChatFileEditInfo {
  id: string;
  callId: string | null;
  tool: "edit" | "write" | "apply_patch";
  status: string;
  files: ChatFileEditFile[];
}

export interface ChatTimelineFileEdit {
  id: string;
  kind: "file-edit";
  fileEdit: ChatFileEditInfo;
}

export type ChatTimelineItem =
  | ChatTimelinePart
  | ChatTimelinePermission
  | ChatTimelineQuestion
  | ChatTimelineTodo
  | ChatTimelineTask
  | ChatTimelineFileEdit
  | ChatTimelineTimeDivider;

export type ChatWaitingReason =
  | ""
  | "generating"
  | "waiting_permission"
  | "waiting_question"
  | "stalled";

export interface ChatMessageListLabels {
  userLabel: string;
  assistantLabel: string;
  emptyText: string;
  streamingText: string;
  errorLabel: string;
  errorDetailToggle: string;
  toolInputAriaLabel: string;
  toolInputTitle: string;
  toolNameLabel: string;
  toolCodeToggleLabel?: string;
  planSwitchLabel: string;
  planQuickSwitchTip: string;
  permissionRequiredLabel: string;
  allowOnceLabel: string;
  alwaysAllowLabel: string;
  rejectLabel: string;
  questionRequiredLabel: string;
  questionLabel: string;
  customAnswerLabel: string;
  submitLabel: string;
  todoTitle: string;
  todoCollapseLabel: string;
  todoExpandLabel: string;
  taskOpenHintLabel: string;
  fileEditExpandLabel: string;
  fileEditCollapseLabel: string;
  waitingGeneratingText: string;
  waitingPermissionText: string;
  waitingQuestionText: string;
  waitingStalledText: string;
}

export const DEFAULT_CHAT_MESSAGE_LIST_LABELS: ChatMessageListLabels = {
  userLabel: "You",
  assistantLabel: "Assistant",
  emptyText: "No messages yet.",
  streamingText: "Generating",
  errorLabel: "Error",
  errorDetailToggle: "View error details",
  toolInputAriaLabel: "View tool input",
  toolInputTitle: "Tool Input",
  toolNameLabel: "Tool",
  toolCodeToggleLabel: "View code",
  planSwitchLabel: "Switch to Build",
  planQuickSwitchTip: "Once planning is complete, switch to Build to execute.",
  permissionRequiredLabel: "Permission required",
  allowOnceLabel: "Allow once",
  alwaysAllowLabel: "Always allow",
  rejectLabel: "Reject",
  questionRequiredLabel: "Input required",
  questionLabel: "Question",
  customAnswerLabel: "Custom answer",
  submitLabel: "Submit",
  todoTitle: "Todo",
  todoCollapseLabel: "Collapse",
  todoExpandLabel: "Expand",
  taskOpenHintLabel: "View details",
  fileEditExpandLabel: "Expand",
  fileEditCollapseLabel: "Collapse",
  waitingGeneratingText: "Thinking...",
  waitingPermissionText: "Waiting for permission to continue",
  waitingQuestionText: "Waiting for your answer to continue",
  waitingStalledText: "Connected, waiting for the run result...",
};
