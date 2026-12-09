import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";

import ChatMessageList from "../ChatMessageList.vue";
import type { ChatTimelineItem } from "../../types";

function localMs(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): number {
  return new Date(year, month - 1, day, hour, minute, second).getTime();
}

const start = localMs(2026, 12, 9, 14, 23, 15);
const end = localMs(2026, 12, 9, 14, 25, 2);

function buildTimeline(): ChatTimelineItem[] {
  return [
    {
      id: "user-0",
      kind: "part",
      role: "user",
      item: { id: "user-text-0", type: "text", text: "帮我看看构建", isStreaming: false },
      time: { createdAt: start - 60 * 1000 },
    },
    {
      id: "assistant-1",
      kind: "part",
      role: "assistant",
      item: { id: "assistant-text-1", type: "text", text: "构建通过", isStreaming: false },
      time: { createdAt: start, completedAt: end },
    },
  ];
}

function mountList(timelineItems: ChatTimelineItem[], overrides: Record<string, unknown> = {}) {
  return mount(ChatMessageList, {
    props: {
      timelineItems,
      activeReasoningItemId: "",
      isStreaming: false,
      waitingReason: "",
      canSwitchPlanToBuild: false,
      lastError: null,
      locale: "en-US",
      ...overrides,
    },
  });
}

describe("ChatMessageList timestamps", () => {
  it("renders the centered divider, inline user clock and assistant tail note", () => {
    const wrapper = mountList(buildTimeline(), { locale: "zh-CN" });

    expect(wrapper.find(".time-divider").exists()).toBe(true);
    expect(wrapper.find(".time-divider-label").text()).toContain("14:22");

    const userClock = wrapper.find(".msg-time");
    expect(userClock.exists()).toBe(true);
    expect(userClock.text()).toBe("14:22");
    expect(wrapper.find(".msg-role").text()).toContain("You");

    const tail = wrapper.find(".turn-time");
    expect(tail.exists()).toBe(true);
    expect(tail.text()).toBe("14:25");
  });

  it("titles hover targets with precise local times", () => {
    const wrapper = mountList(buildTimeline());

    expect(wrapper.find(".time-divider").attributes("title")).toBe("2026-12-09 14:22:15");
    expect(wrapper.find(".msg-time").attributes("title")).toBe("2026-12-09 14:22:15");
    expect(wrapper.find(".turn-time").attributes("title")).toBe(
      "Started 14:23:15 · Completed 14:25:02 (1m 47s)"
    );
  });

  it("renders a single tail note across a multi-part assistant turn", () => {
    const timeline: ChatTimelineItem[] = [
      {
        id: "assistant-1",
        kind: "part",
        role: "assistant",
        item: { id: "assistant-reasoning-1", type: "reasoning", text: "thinking", isStreaming: false },
        time: { createdAt: start },
      },
      {
        id: "assistant-2",
        kind: "part",
        role: "assistant",
        item: { id: "assistant-text-2", type: "text", text: "done", isStreaming: false },
        time: { createdAt: start + 20 * 1000, completedAt: end },
      },
    ];
    const wrapper = mountList(timeline);

    expect(wrapper.findAll(".turn-time")).toHaveLength(1);
  });

  it("keeps the pre-existing DOM when no message carries a timestamp", () => {
    const timeline: ChatTimelineItem[] = [
      {
        id: "user-0",
        kind: "part",
        role: "user",
        item: { id: "user-text-0", type: "text", text: "hi", isStreaming: false },
      },
    ];
    const wrapper = mountList(timeline);

    expect(wrapper.find(".time-divider").exists()).toBe(false);
    expect(wrapper.find(".msg-time").exists()).toBe(false);
    expect(wrapper.find(".turn-time").exists()).toBe(false);
  });

  it("can be switched off entirely", () => {
    const wrapper = mountList(buildTimeline(), { showTimestamps: false });

    expect(wrapper.find(".time-divider").exists()).toBe(false);
    expect(wrapper.find(".msg-time").exists()).toBe(false);
    expect(wrapper.find(".turn-time").exists()).toBe(false);
  });

  it("accepts custom divider wording and a custom gap threshold", () => {
    const timeline = buildTimeline();
    const withGap: ChatTimelineItem[] = [
      timeline[0],
      {
        ...(timeline[1] as Extract<ChatTimelineItem, { kind: "part" }>),
        time: { createdAt: start + 5 * 60 * 1000, completedAt: end + 5 * 60 * 1000 },
      },
    ];

    const defaultGap = mountList(withGap, { locale: "en-US" });
    expect(defaultGap.findAll(".time-divider")).toHaveLength(1);

    const tightGap = mountList(withGap, {
      locale: "en-US",
      timeDividerGapMs: 60 * 1000,
      timestampLabels: { today: "Today@", started: "Begin" },
    });
    expect(tightGap.findAll(".time-divider")).toHaveLength(2);
    expect(tightGap.find(".time-divider-label").text()).toBe("Today@ 14:22");
    expect(tightGap.find(".turn-time").attributes("title")).toContain("Begin 14:28:15");
  });
});
