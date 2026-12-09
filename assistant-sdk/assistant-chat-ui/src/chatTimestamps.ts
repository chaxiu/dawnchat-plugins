import type {
  ChatMessageTimeMeta,
  ChatTimelineItem,
  ChatTimelinePart,
  ChatTimestampLabels,
  ChatTurnTimeMeta,
} from "./types";

/** Default gap (30 minutes) that promotes a time divider between two anchored messages. */
export const DEFAULT_TIME_DIVIDER_GAP_MS = 30 * 60 * 1000;

export const DEFAULT_CHAT_TIMESTAMP_LABELS: ChatTimestampLabels = {
  today: "Today",
  yesterday: "Yesterday",
  started: "Started",
  completed: "Completed",
};

export interface ChatTimestampFormatOptions {
  locale?: string;
  labels?: Partial<ChatTimestampLabels>;
  /** Injected reference time (epoch ms) used to resolve today/yesterday deterministically. */
  now?: number;
}

export interface ChatTimelineTimestampOptions {
  /** When false, dividers and time decorations are stripped (default true). */
  enabled?: boolean;
  timeDividerGapMs?: number;
  /** When the assistant turn sits at the list tail while streaming, the tail note waits. */
  isStreaming?: boolean;
}

/**
 * Normalizes a caller supplied timestamp into epoch milliseconds.
 * Accepts finite positive numbers only; values below 1e12 are treated as seconds.
 * Anything else (undefined/null/NaN/<=0/non-finite) is treated as missing.
 */
export function normalizeChatTimestamp(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  return value < 1_000_000_000_000 ? Math.round(value * 1000) : Math.round(value);
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Full precise local time, e.g. `2026-12-09 14:23:15`, used for hover titles. */
export function formatChatFullTimestamp(ms: number): string {
  const date = new Date(ms);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(
    date.getMinutes()
  )}:${pad2(date.getSeconds())}`;
}

function clockFormatter(locale: string | undefined, withSeconds: boolean): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(locale || undefined, {
    hour: "2-digit",
    minute: "2-digit",
    ...(withSeconds ? { second: "2-digit" } : {}),
    hourCycle: "h23",
  });
}

/** Compact local clock, e.g. `14:23`. */
export function formatChatClock(ms: number, locale?: string): string {
  return clockFormatter(locale, false).format(ms);
}

/** Local clock with seconds, e.g. `14:23:15`. */
export function formatChatClockWithSeconds(ms: number, locale?: string): string {
  return clockFormatter(locale, true).format(ms);
}

/** Human duration, e.g. `<1s`, `18s`, `1m 47s`, `1h 5m`. */
export function formatChatDuration(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs < 0) return "";
  if (durationMs < 1000) return "<1s";
  const totalSeconds = Math.round(durationMs / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) return seconds ? `${minutes}m ${seconds}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes ? `${hours}h ${remainingMinutes}m` : `${hours}h`;
}

function startOfLocalDay(ms: number): number {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function capitalizeFirst(word: string): string {
  return word ? word.charAt(0).toUpperCase() + word.slice(1) : word;
}

function relativeDayWord(locale: string | undefined, offsetDays: 0 | -1): string {
  try {
    const relative = new Intl.RelativeTimeFormat(locale || undefined, { numeric: "auto" });
    return capitalizeFirst(relative.format(offsetDays, "day"));
  } catch {
    return "";
  }
}

/**
 * Centered divider label for a time anchor, picking today / yesterday / same-year date / cross-year date.
 * Hover titles use {@link formatChatFullTimestamp} separately.
 */
export function formatChatDividerLabel(ms: number, options: ChatTimestampFormatOptions = {}): string {
  const labels = { ...DEFAULT_CHAT_TIMESTAMP_LABELS, ...(options.labels || {}) };
  const clock = formatChatClock(ms, options.locale);
  const now = normalizeChatTimestamp(options.now) ?? Date.now();
  const dayDelta = Math.round((startOfLocalDay(now) - startOfLocalDay(ms)) / 86_400_000);

  if (dayDelta === 0) {
    return `${options.labels?.today || relativeDayWord(options.locale, 0) || labels.today} ${clock}`;
  }
  if (dayDelta === 1) {
    return `${options.labels?.yesterday || relativeDayWord(options.locale, -1) || labels.yesterday} ${clock}`;
  }

  const sameYear = new Date(ms).getFullYear() === new Date(now).getFullYear();
  const monthDay = new Intl.DateTimeFormat(options.locale || undefined, {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(ms);
  return `${monthDay} ${clock}`;
}

/** Hover title for an assistant turn tail note: start/end clock plus duration, or a single point. */
export function formatChatTurnTitle(turn: ChatTurnTimeMeta, options: ChatTimestampFormatOptions = {}): string {
  const labels = { ...DEFAULT_CHAT_TIMESTAMP_LABELS, ...(options.labels || {}) };
  const { startedAt, completedAt } = turn;
  if (completedAt === undefined || completedAt === startedAt) {
    return formatChatFullTimestamp(startedAt);
  }
  const started = formatChatClockWithSeconds(startedAt, options.locale);
  const completed = formatChatClockWithSeconds(completedAt, options.locale);
  const duration = formatChatDuration(completedAt - startedAt);
  return `${labels.started} ${started} · ${labels.completed} ${completed}${duration ? ` (${duration})` : ""}`;
}

function clearDerivedDecoration(item: ChatTimelineItem): ChatTimelineItem {
  if (item.kind !== "part" || item.turnTime === undefined) return item;
  const next: ChatTimelinePart = { ...item };
  delete next.turnTime;
  return next;
}

function stripTimestampMeta(item: ChatTimelineItem): ChatTimelineItem {
  if (item.kind !== "part") return item;
  if (item.time === undefined && item.turnTime === undefined) return item;
  const next: ChatTimelinePart = { ...item };
  delete next.time;
  delete next.turnTime;
  return next;
}

function isAssistantRunItem(item: ChatTimelineItem): item is ChatTimelinePart {
  return item.kind === "part" && item.role === "assistant" && item.item.type !== "compaction";
}

/**
 * Decorates a projected timeline with the minimal three-layer timestamps:
 * centered time dividers, per-user-message time metadata and a single assistant turn tail note.
 * The operation is idempotent — existing dividers/decorations are rebuilt from message metadata.
 * When nothing carries a valid timestamp the original array is returned untouched (zero new DOM).
 */
export function decorateChatTimelineTimestamps(
  items: ChatTimelineItem[],
  options: ChatTimelineTimestampOptions = {}
): ChatTimelineItem[] {
  const base = items.filter((item) => item.kind !== "time-divider");

  if (options.enabled === false) {
    const stripped = base.map(stripTimestampMeta);
    const changed = base.length !== items.length || stripped.some((item, index) => item !== base[index]);
    return changed ? stripped : items;
  }

  const cleaned = base.map(clearDerivedDecoration);
  let changed = base.length !== items.length || cleaned.some((item, index) => item !== base[index]);

  const gapMs =
    typeof options.timeDividerGapMs === "number" && Number.isFinite(options.timeDividerGapMs) && options.timeDividerGapMs > 0
      ? options.timeDividerGapMs
      : DEFAULT_TIME_DIVIDER_GAP_MS;

  const out: ChatTimelineItem[] = [];
  let previousAnchor: number | undefined;
  let runItems: ChatTimelinePart[] = [];
  let runIndices: number[] = [];

  const flushTurn = (endOfList: boolean) => {
    if (runItems.length === 0) return;
    const createdAts: number[] = [];
    const completedAts: number[] = [];
    for (const item of runItems) {
      const createdAt = item.time?.createdAt;
      const completedAt = item.time?.completedAt;
      if (createdAt !== undefined) createdAts.push(createdAt);
      if (completedAt !== undefined) completedAts.push(completedAt);
    }

    const tailAt =
      completedAts.length > 0
        ? Math.max(...completedAts)
        : createdAts.length > 0
          ? Math.max(...createdAts)
          : undefined;
    const startedAt = createdAts.length > 0 ? Math.min(...createdAts) : tailAt;
    const lastIndex = runIndices[runIndices.length - 1];

    if (startedAt !== undefined && tailAt !== undefined && !(endOfList && options.isStreaming)) {
      const turnTime: ChatTurnTimeMeta = {
        startedAt: Math.min(startedAt, tailAt),
        completedAt: Math.max(startedAt, tailAt),
      };
      out[lastIndex] = { ...(out[lastIndex] as ChatTimelinePart), turnTime };
      changed = true;
    }

    runItems = [];
    runIndices = [];
  };

  for (const item of cleaned) {
    const anchor = item.kind === "part" ? item.time?.createdAt : undefined;
    if (anchor !== undefined) {
      const crossesDay = previousAnchor !== undefined && startOfLocalDay(previousAnchor) !== startOfLocalDay(anchor);
      const gapExceeded = previousAnchor !== undefined && anchor - previousAnchor >= gapMs;
      if (previousAnchor === undefined || crossesDay || gapExceeded) {
        out.push({ id: `time-divider-${item.id}`, kind: "time-divider", at: anchor });
        changed = true;
      }
      previousAnchor = anchor;
    }

    if (isAssistantRunItem(item)) {
      runItems.push(item);
    } else {
      flushTurn(false);
    }

    out.push(item);
    if (runItems.length > 0) {
      runIndices.push(out.length - 1);
    }
  }

  flushTurn(true);

  return changed ? out : items;
}
