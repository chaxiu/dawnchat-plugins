import { describe, expect, it } from "vitest";

import { projectAgentLoopTranscript, type AgentLoopLikeMessage } from "./agentLoopTranscript";
import type { ChatTimelineItem, ChatTimelinePart } from "../types";

function localMs(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): number {
  return new Date(year, month - 1, day, hour, minute, second).getTime();
}

function textMessage(
  role: "user" | "assistant",
  text: string,
  time?: { createdAt?: number; completedAt?: number }
): AgentLoopLikeMessage {
  return { role, content: text, ...(time ? time : {}) } as AgentLoopLikeMessage;
}

describe("projectAgentLoopTranscript timestamps", () => {
  it("produces the exact 0.1.19 timeline when no timestamps are supplied", () => {
    const transcript: AgentLoopLikeMessage[] = [textMessage("user", "hi"), textMessage("assistant", "hello")];
    const { timelineItems } = projectAgentLoopTranscript(transcript, { isRunning: false });

    expect(timelineItems).toHaveLength(2);
    expect(timelineItems.every((item) => item.kind === "part")).toBe(true);
    expect(timelineItems.some((item) => (item as ChatTimelinePart).time !== undefined)).toBe(false);
  });

  it("normalizes second-based stamps and inserts a leading divider", () => {
    const createdAtSeconds = 1_766_000_000;
    const transcript: AgentLoopLikeMessage[] = [
      textMessage("user", "hi", { createdAt: createdAtSeconds }),
      textMessage("assistant", "hello", { completedAt: createdAtSeconds + 5 }),
    ];
    const { timelineItems } = projectAgentLoopTranscript(transcript, { isRunning: false });

    const divider = timelineItems[0];
    expect(divider.kind).toBe("time-divider");
    expect(divider).toMatchObject({ at: createdAtSeconds * 1000 });

    const userPart = timelineItems.find(
      (item): item is ChatTimelinePart => item.kind === "part" && item.role === "user"
    );
    expect(userPart?.time).toEqual({ createdAt: createdAtSeconds * 1000, completedAt: undefined });

    const assistantPart = timelineItems.find(
      (item): item is ChatTimelinePart => item.kind === "part" && item.role === "assistant"
    );
    expect(assistantPart?.time).toEqual({ createdAt: undefined, completedAt: (createdAtSeconds + 5) * 1000 });
    expect(assistantPart?.turnTime).toEqual({
      startedAt: (createdAtSeconds + 5) * 1000,
      completedAt: (createdAtSeconds + 5) * 1000,
    });
  });

  it("drops invalid timestamps without emitting a divider or invalid dates", () => {
    const transcript: AgentLoopLikeMessage[] = [
      textMessage("user", "hi", { createdAt: Number.NaN }),
      textMessage("assistant", "hello", { createdAt: 0, completedAt: -1 }),
    ];
    const { timelineItems } = projectAgentLoopTranscript(transcript, { isRunning: false });

    expect(timelineItems.filter((item: ChatTimelineItem) => item.kind === "time-divider")).toHaveLength(0);
    expect(timelineItems.every((item) => (item as ChatTimelinePart).time === undefined)).toBe(true);
  });

  it("respects a custom divider gap and keeps the turn tail note out while streaming", () => {
    const base = localMs(2026, 12, 9, 9, 0, 0);
    const transcript: AgentLoopLikeMessage[] = [
      textMessage("user", "hi", { createdAt: base }),
      textMessage("user", "again", { createdAt: base + 10 * 60 * 1000 }),
      textMessage("assistant", "working", { createdAt: base + 11 * 60 * 1000 }),
    ];

    const defaultGap = projectAgentLoopTranscript(transcript, { isRunning: false }).timelineItems;
    expect(defaultGap.filter((item) => item.kind === "time-divider")).toHaveLength(1);

    const tightGap = projectAgentLoopTranscript(transcript, {
      isRunning: false,
      timeDividerGapMs: 5 * 60 * 1000,
    }).timelineItems;
    expect(tightGap.filter((item) => item.kind === "time-divider")).toHaveLength(2);

    const streaming = projectAgentLoopTranscript(transcript, { isRunning: true }).timelineItems;
    const tail = streaming.find(
      (item): item is ChatTimelinePart => item.kind === "part" && item.role === "assistant"
    );
    expect(tail?.turnTime).toBeUndefined();
  });
});
