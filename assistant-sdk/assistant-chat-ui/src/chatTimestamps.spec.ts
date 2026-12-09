import { describe, expect, it } from "vitest";

import {
  DEFAULT_TIME_DIVIDER_GAP_MS,
  decorateChatTimelineTimestamps,
  formatChatClock,
  formatChatDividerLabel,
  formatChatDuration,
  formatChatFullTimestamp,
  formatChatTurnTitle,
  normalizeChatTimestamp,
} from "./chatTimestamps";
import type { ChatRenderItemType, ChatTimelineItem, ChatTimelinePart } from "./types";

const MINUTE = 60 * 1000;

function localMs(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): number {
  return new Date(year, month - 1, day, hour, minute, second).getTime();
}

function part(
  id: string,
  role: string,
  type: ChatRenderItemType = "text",
  time?: { createdAt?: number; completedAt?: number }
): ChatTimelinePart {
  return {
    id,
    kind: "part",
    role,
    item: { id: `${id}-item`, type, text: id, isStreaming: false },
    ...(time ? { time } : {}),
  };
}

function dividers(items: ChatTimelineItem[]) {
  return items.filter((item): item is Extract<ChatTimelineItem, { kind: "time-divider" }> =>
    item.kind === "time-divider"
  );
}

describe("normalizeChatTimestamp", () => {
  it("keeps epoch milliseconds and upgrades epoch seconds", () => {
    expect(normalizeChatTimestamp(1_766_000_000_000)).toBe(1_766_000_000_000);
    expect(normalizeChatTimestamp(1_766_000_000)).toBe(1_766_000_000_000);
    expect(normalizeChatTimestamp(1_766_000_000.4)).toBe(1_766_000_000_400);
  });

  it("treats invalid or missing values as absent", () => {
    for (const value of [undefined, null, 0, -1, Number.NaN, Number.POSITIVE_INFINITY, "1766000000", {}, []]) {
      expect(normalizeChatTimestamp(value)).toBeUndefined();
    }
  });
});

describe("formatChatDuration", () => {
  it("formats sub-second, seconds, minutes and hours", () => {
    expect(formatChatDuration(0)).toBe("<1s");
    expect(formatChatDuration(999)).toBe("<1s");
    expect(formatChatDuration(18_000)).toBe("18s");
    expect(formatChatDuration(107_000)).toBe("1m 47s");
    expect(formatChatDuration(120_000)).toBe("2m");
    expect(formatChatDuration(3_600_000)).toBe("1h");
    expect(formatChatDuration(3_900_000)).toBe("1h 5m");
    expect(formatChatDuration(-1)).toBe("");
  });
});

describe("local time formatting", () => {
  it("renders a precise full local timestamp", () => {
    expect(formatChatFullTimestamp(localMs(2026, 12, 9, 14, 23, 5))).toBe("2026-12-09 14:23:05");
    expect(formatChatFullTimestamp(localMs(2026, 1, 2, 3, 4, 5))).toBe("2026-01-02 03:04:05");
  });

  it("renders a compact clock", () => {
    expect(formatChatClock(localMs(2026, 12, 9, 14, 23, 5), "en-US")).toBe("14:23");
  });
});

describe("formatChatDividerLabel", () => {
  const now = localMs(2026, 12, 9, 15, 0, 0);

  it("labels today, yesterday, same-year and cross-year anchors", () => {
    expect(formatChatDividerLabel(localMs(2026, 12, 9, 14, 20), { locale: "en-US", now })).toBe("Today 14:20");
    expect(formatChatDividerLabel(localMs(2026, 12, 8, 23, 5), { locale: "en-US", now })).toBe("Yesterday 23:05");

    const sameYear = formatChatDividerLabel(localMs(2026, 12, 7, 9, 30), { locale: "en-US", now });
    expect(sameYear).toContain("Dec 7");
    expect(sameYear).toContain("09:30");
    expect(sameYear).not.toContain("2026");

    const crossYear = formatChatDividerLabel(localMs(2025, 12, 7, 9, 30), { locale: "en-US", now });
    expect(crossYear).toContain("2025");
    expect(crossYear).toContain("09:30");
  });

  it("uses locale wording and caller label overrides", () => {
    expect(formatChatDividerLabel(localMs(2026, 12, 9, 14, 20), { locale: "zh-CN", now })).toBe("今天 14:20");
    expect(formatChatDividerLabel(localMs(2026, 12, 9, 14, 20), { locale: "en-US", now, labels: { today: "Now" } })).toBe(
      "Now 14:20"
    );
  });
});

describe("formatChatTurnTitle", () => {
  it("renders start, completion and duration", () => {
    const title = formatChatTurnTitle(
      { startedAt: localMs(2026, 12, 9, 14, 23, 15), completedAt: localMs(2026, 12, 9, 14, 25, 2) },
      { locale: "en-US" }
    );
    expect(title).toBe("Started 14:23:15 · Completed 14:25:02 (1m 47s)");
  });

  it("falls back to a single precise timestamp", () => {
    const at = localMs(2026, 12, 9, 14, 23, 15);
    expect(formatChatTurnTitle({ startedAt: at, completedAt: at }, { locale: "en-US" })).toBe("2026-12-09 14:23:15");
    expect(formatChatTurnTitle({ startedAt: at }, { locale: "en-US" })).toBe("2026-12-09 14:23:15");
  });

  it("honours localized labels", () => {
    const title = formatChatTurnTitle(
      { startedAt: localMs(2026, 12, 9, 14, 23, 15), completedAt: localMs(2026, 12, 9, 14, 25, 2) },
      { locale: "en-US", labels: { started: "开始", completed: "完成" } }
    );
    expect(title.startsWith("开始 14:23:15 · 完成 14:25:02")).toBe(true);
  });
});

describe("decorateChatTimelineTimestamps", () => {
  it("returns the original array untouched when nothing carries a timestamp", () => {
    const items: ChatTimelineItem[] = [part("user-0", "user"), part("assistant-1", "assistant")];
    expect(decorateChatTimelineTimestamps(items)).toBe(items);
  });

  it("places a divider before the first anchored message only", () => {
    const base = localMs(2026, 12, 9, 14, 20);
    const items: ChatTimelineItem[] = [
      part("user-0", "user", "text", { createdAt: base }),
      part("assistant-1", "assistant", "text", { createdAt: base + 5 * MINUTE }),
    ];
    const decorated = decorateChatTimelineTimestamps(items);

    expect(decorated).toHaveLength(3);
    expect(decorated[0]).toMatchObject({ kind: "time-divider", at: base });
    expect(dividers(decorated)).toHaveLength(1);
    expect(decorated[1]).toBe(items[0]);
  });

  it("ignores anchor-less messages without breaking the previous anchor", () => {
    const base = localMs(2026, 12, 9, 14, 0);
    const items: ChatTimelineItem[] = [
      part("user-0", "user", "text", { createdAt: base }),
      part("assistant-1", "assistant"),
      part("user-2", "user", "text", { createdAt: base + 45 * MINUTE }),
    ];
    const decorated = decorateChatTimelineTimestamps(items);

    expect(dividers(decorated)).toHaveLength(2);
    expect(dividers(decorated)[1]).toMatchObject({ at: base + 45 * MINUTE });
  });

  it("inserts a divider at the 30 minute default gap and honours a custom threshold", () => {
    const base = localMs(2026, 12, 9, 10, 0);
    const items: ChatTimelineItem[] = [
      part("user-0", "user", "text", { createdAt: base }),
      part("user-1", "user", "text", { createdAt: base + DEFAULT_TIME_DIVIDER_GAP_MS }),
    ];
    expect(dividers(decorateChatTimelineTimestamps(items))).toHaveLength(2);

    const shortGap: ChatTimelineItem[] = [
      part("user-0", "user", "text", { createdAt: base }),
      part("user-1", "user", "text", { createdAt: base + 15 * MINUTE }),
    ];
    expect(dividers(decorateChatTimelineTimestamps(shortGap))).toHaveLength(1);
    expect(dividers(decorateChatTimelineTimestamps(shortGap, { timeDividerGapMs: 10 * MINUTE }))).toHaveLength(2);
    expect(
      dividers(decorateChatTimelineTimestamps(shortGap, { timeDividerGapMs: 30 * MINUTE }))
    ).toHaveLength(1);
  });

  it("inserts a divider on a local calendar day change even below the gap", () => {
    const items: ChatTimelineItem[] = [
      part("user-0", "user", "text", { createdAt: localMs(2026, 12, 8, 23, 58) }),
      part("user-1", "user", "text", { createdAt: localMs(2026, 12, 9, 0, 2) }),
    ];
    expect(dividers(decorateChatTimelineTimestamps(items, { timeDividerGapMs: 24 * 60 * MINUTE }))).toHaveLength(2);
  });

  it("attaches one tail note to a multi-step assistant turn", () => {
    const started = localMs(2026, 12, 9, 14, 23, 15);
    const items: ChatTimelineItem[] = [
      part("user-0", "user", "text", { createdAt: started - MINUTE }),
      part("assistant-1", "assistant", "reasoning", { createdAt: started }),
      part("assistant-2", "assistant", "tool", { createdAt: started + 20_000 }),
      part("assistant-3", "assistant", "text", { createdAt: started + 100_000, completedAt: started + 107_000 }),
    ];
    const decorated = decorateChatTimelineTimestamps(items);
    const withTurn = decorated.filter((item): item is ChatTimelinePart => item.kind === "part" && Boolean(item.turnTime));

    expect(withTurn).toHaveLength(1);
    expect(withTurn[0].id).toBe("assistant-3");
    expect(withTurn[0].turnTime).toEqual({ startedAt: started, completedAt: started + 107_000 });
  });

  it("falls back to the latest creation time when completion is missing", () => {
    const first = localMs(2026, 12, 9, 14, 0, 0);
    const items: ChatTimelineItem[] = [
      part("assistant-0", "assistant", "text", { createdAt: first }),
      part("assistant-1", "assistant", "text", { createdAt: first + 2 * MINUTE }),
    ];
    const decorated = decorateChatTimelineTimestamps(items);

    expect((decorated[decorated.length - 1] as ChatTimelinePart).turnTime).toEqual({
      startedAt: first,
      completedAt: first + 2 * MINUTE,
    });
  });

  it("waits for the turn to finish before rendering a tail note at the streaming tail", () => {
    const at = localMs(2026, 12, 9, 14, 0, 0);
    const items: ChatTimelineItem[] = [part("assistant-0", "assistant", "text", { createdAt: at })];
    expect((decorateChatTimelineTimestamps(items, { isStreaming: true })[0] as ChatTimelinePart).turnTime).toBeUndefined();

    const finished: ChatTimelineItem[] = [
      part("assistant-0", "assistant", "text", { createdAt: at }),
      part("user-1", "user", "text", { createdAt: at + 5 * MINUTE }),
    ];
    const decorated = decorateChatTimelineTimestamps(finished, { isStreaming: true });
    expect((decorated.find((item) => item.id === "assistant-0") as ChatTimelinePart).turnTime).toEqual({
      startedAt: at,
      completedAt: at,
    });
  });

  it("splits the assistant turn on compaction and user boundaries", () => {
    const at = localMs(2026, 12, 9, 14, 0, 0);
    const items: ChatTimelineItem[] = [
      part("assistant-0", "assistant", "text", { createdAt: at }),
      part("compaction-1", "assistant", "compaction", { createdAt: at + 1_000 }),
      part("assistant-2", "assistant", "text", { createdAt: at + 2_000 }),
      part("user-3", "user", "text", { createdAt: at + 3_000 }),
      part("assistant-4", "assistant", "text", { createdAt: at + 4_000 }),
    ];
    const decorated = decorateChatTimelineTimestamps(items);
    const tails = decorated.filter((item): item is ChatTimelinePart => item.kind === "part" && Boolean(item.turnTime));

    expect(tails.map((item) => item.id)).toEqual(["assistant-0", "assistant-2", "assistant-4"]);
  });

  it("is idempotent", () => {
    const at = localMs(2026, 12, 9, 14, 0, 0);
    const items: ChatTimelineItem[] = [
      part("user-0", "user", "text", { createdAt: at }),
      part("assistant-1", "assistant", "text", { createdAt: at + 2 * MINUTE, completedAt: at + 3 * MINUTE }),
    ];
    const once = decorateChatTimelineTimestamps(items);
    const twice = decorateChatTimelineTimestamps(once);
    expect(JSON.stringify(twice)).toBe(JSON.stringify(once));
  });

  it("strips every timestamp layer when disabled", () => {
    const at = localMs(2026, 12, 9, 14, 0, 0);
    const items: ChatTimelineItem[] = [part("user-0", "user", "text", { createdAt: at })];
    const decorated = decorateChatTimelineTimestamps(items);
    const stripped = decorateChatTimelineTimestamps(decorated, { enabled: false });

    expect(stripped).toHaveLength(1);
    expect(stripped[0].kind).toBe("part");
    expect((stripped[0] as ChatTimelinePart).time).toBeUndefined();
    expect((stripped[0] as ChatTimelinePart).turnTime).toBeUndefined();
  });
});
