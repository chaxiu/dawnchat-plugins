import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import {
  formatCompactionUsage,
  formatV2SystemPartNotice,
  parseCompactionPart,
  tryHandleV2SystemPart,
} from "../../adapters/v2ToolAdapters";
import type { ChatTimelineItem } from "../../types";
import ChatMessageList from "../ChatMessageList.vue";
import ChatPartCompaction from "../ChatPartCompaction.vue";

describe("parseCompactionPart", () => {
  it("parses a completed compaction with reason, summary, tokens and usage", () => {
    const meta = parseCompactionPart({
      id: "cmp_1",
      type: "compaction",
      status: "completed",
      reason: "auto",
      summary: "## Summary\n\nLong context folded.",
      tokens: { input: 180000, output: 3200, reasoning: 0, cache: { read: 0, write: 0 } },
    });

    expect(meta.status).toBe("completed");
    expect(meta.reason).toBe("auto");
    expect(meta.summary).toContain("Long context folded.");
    expect(meta.usageText).toBe("180K → 3.2K");
    expect(meta.tokens).toEqual({
      input: 180000,
      output: 3200,
      reasoning: undefined,
      cacheRead: undefined,
      cacheWrite: undefined,
    });
  });

  it("normalizes running aliases and marks the item as streaming", () => {
    expect(parseCompactionPart({ type: "compaction", status: "started" }).status).toBe("running");
    expect(parseCompactionPart({ type: "compaction", status: "delta" }).status).toBe("running");
    expect(parseCompactionPart({ type: "compaction", status: "RUNNING" }).status).toBe("running");
  });

  it("falls back to completed when status is missing (backward compatible)", () => {
    const meta = parseCompactionPart({ type: "compaction", reason: "manual", text: "legacy summary" });
    expect(meta.status).toBe("completed");
    expect(meta.reason).toBe("manual");
    expect(meta.summary).toBe("legacy summary");
  });

  it("drops the summary for failed compaction and keeps error details", () => {
    const meta = parseCompactionPart({
      type: "compaction",
      status: "failed",
      summary: "should not render",
      text: "should not render",
      error: { type: "compaction.interrupted", message: "Compaction was interrupted" },
    });
    expect(meta.status).toBe("failed");
    expect(meta.summary).toBeUndefined();
    expect(meta.error).toBe("Compaction was interrupted");
    expect(meta.errorType).toBe("compaction.interrupted");
  });

  it("accepts a string error and an explicit errorType", () => {
    const meta = parseCompactionPart({
      status: "error",
      error: "aborted by user",
      errorType: "aborted",
    });
    expect(meta.status).toBe("failed");
    expect(meta.error).toBe("aborted by user");
    expect(meta.errorType).toBe("aborted");
  });

  it("reads flat cache token fields and respects an explicit usageText", () => {
    const meta = parseCompactionPart({
      status: "completed",
      tokens: { input: 1000, output: 500, cacheRead: 2000, cacheWrite: 1000 },
      usageText: "custom usage",
    });
    expect(meta.usageText).toBe("custom usage");
    expect(meta.tokens?.cacheRead).toBe(2000);
    expect(meta.tokens?.cacheWrite).toBe(1000);
  });

  it("omits usage text when no token values are present", () => {
    expect(parseCompactionPart({ status: "completed" }).usageText).toBeUndefined();
    expect(formatCompactionUsage({})).toBe("");
    expect(formatCompactionUsage({ input: 1500 })).toBe("in 1.5K");
    expect(formatCompactionUsage({ output: 2500 })).toBe("out 2.5K");
  });
});

describe("formatV2SystemPartNotice compaction", () => {
  it("does not report running or failed compaction as completed", () => {
    expect(formatV2SystemPartNotice({ type: "compaction", status: "running", reason: "auto" })).toBe(
      "Compacting context…",
    );
    expect(formatV2SystemPartNotice({ type: "compaction", status: "failed" })).toBe(
      "Context compaction failed",
    );
    expect(
      formatV2SystemPartNotice({ type: "compaction", status: "failed", errorType: "aborted" }),
    ).toBe("Context compaction cancelled");
    expect(
      formatV2SystemPartNotice({
        type: "compaction",
        status: "failed",
        error: { type: "compaction.interrupted", message: "interrupted" },
      }),
    ).toBe("Context compaction interrupted");
    expect(formatV2SystemPartNotice({ type: "compaction", status: "completed", reason: "auto" })).toBe(
      "Context compacted (auto)",
    );
  });
});

describe("tryHandleV2SystemPart compaction", () => {
  it("emits a first-class compaction item instead of a plain step", () => {
    const items: ChatTimelineItem[] = [];
    const handled = tryHandleV2SystemPart(
      items,
      {
        type: "compaction",
        status: "running",
        reason: "auto",
        summary: "Folding earlier turns",
      },
      "msg_1",
      0,
      1,
    );

    expect(handled).toBe(true);
    expect(items).toHaveLength(1);
    const part = items[0] as Extract<ChatTimelineItem, { kind: "part" }>;
    expect(part.item.type).toBe("compaction");
    expect(part.item.partType).toBe("compaction");
    expect(part.item.isStreaming).toBe(true);
    expect(part.item.compaction?.status).toBe("running");
    expect(part.item.compaction?.summary).toBe("Folding earlier turns");
    expect(part.item.text).toBe("Compacting context…");
  });

  it("keeps other system parts on the step path", () => {
    const items: ChatTimelineItem[] = [];
    tryHandleV2SystemPart(items, { type: "skill", name: "plugin-preview" }, "msg_2", 0, 0);
    const part = items[0] as Extract<ChatTimelineItem, { kind: "part" }>;
    expect(part.item.type).toBe("step");
  });
});

describe("ChatPartCompaction", () => {
  it("renders the running state", () => {
    const wrapper = mount(ChatPartCompaction, {
      props: { compaction: { status: "running", reason: "auto" } },
    });
    expect(wrapper.attributes("data-status")).toBe("running");
    expect(wrapper.text()).toContain("Compacting context…");
    expect(wrapper.text()).toContain("auto");
    expect(wrapper.find(".compaction-toggle").exists()).toBe(false);
  });

  it("renders completed with reason and compact usage", () => {
    const wrapper = mount(ChatPartCompaction, {
      props: {
        compaction: {
          status: "completed",
          reason: "manual",
          summary: "summary body",
          usageText: "180K → 3.2K",
        },
      },
    });
    expect(wrapper.attributes("data-status")).toBe("completed");
    expect(wrapper.text()).toContain("Context compacted");
    expect(wrapper.text()).toContain("manual");
    expect(wrapper.find(".compaction-usage").text()).toBe("180K → 3.2K");
  });

  it("keeps the summary collapsed by default and toggles it with markdown rendering", async () => {
    const wrapper = mount(ChatPartCompaction, {
      props: {
        compaction: {
          status: "completed",
          summary: "## Folded turns\n\n- first\n- second",
        },
      },
    });

    expect(wrapper.find(".compaction-summary").exists()).toBe(false);
    const toggle = wrapper.find(".compaction-toggle");
    expect(toggle.exists()).toBe(true);
    expect(toggle.attributes("aria-expanded")).toBe("false");
    expect(toggle.text()).toContain("Summary");

    await toggle.trigger("click");

    const summary = wrapper.find(".compaction-summary");
    expect(summary.exists()).toBe(true);
    expect(summary.find("h2").text()).toBe("Folded turns");
    expect(summary.findAll("li")).toHaveLength(2);
    expect(wrapper.find(".compaction-toggle").attributes("aria-expanded")).toBe("true");

    await wrapper.find(".compaction-toggle").trigger("click");
    expect(wrapper.find(".compaction-summary").exists()).toBe(false);
  });

  it("does not render an expand toggle when there is no summary", () => {
    const wrapper = mount(ChatPartCompaction, {
      props: { compaction: { status: "completed", reason: "auto" } },
    });
    expect(wrapper.find(".compaction-toggle").exists()).toBe(false);
    expect(wrapper.find(".compaction-summary").exists()).toBe(false);
  });

  it("renders failed compaction with alert styling, error detail and no summary", () => {
    const wrapper = mount(ChatPartCompaction, {
      props: {
        compaction: {
          status: "failed",
          errorType: "aborted",
          error: "aborted by user",
          summary: "should never render",
        },
      },
    });

    expect(wrapper.attributes("data-status")).toBe("failed");
    expect(wrapper.classes()).toContain("status-failed");
    expect(wrapper.text()).toContain("Context compaction cancelled");
    expect(wrapper.find(".compaction-error").text()).toBe("aborted by user");
    expect(wrapper.find(".compaction-summary").exists()).toBe(false);
    expect(wrapper.find(".compaction-toggle").exists()).toBe(false);
  });

  it("distinguishes interrupted from generic failures", () => {
    const interrupted = mount(ChatPartCompaction, {
      props: { compaction: { status: "failed", errorType: "compaction.interrupted" } },
    });
    expect(interrupted.text()).toContain("Context compaction interrupted");

    const generic = mount(ChatPartCompaction, {
      props: { compaction: { status: "failed", errorType: "api_error" } },
    });
    expect(generic.text()).toContain("Context compaction failed");
  });

  it("accepts custom labels", () => {
    const wrapper = mount(ChatPartCompaction, {
      props: {
        compaction: { status: "running" },
        labels: { running: "正在压缩上下文…", reasonAuto: "自动" },
      },
    });
    expect(wrapper.text()).toContain("正在压缩上下文…");
  });
});

describe("ChatMessageList compaction integration", () => {
  it("renders a compaction part from the timeline and passes custom labels through", () => {
    const timelineItems: ChatTimelineItem[] = [
      {
        id: "p1",
        kind: "part",
        role: "system",
        item: {
          id: "msg_c",
          type: "compaction",
          partType: "compaction",
          text: "Context compacted (auto)",
          isStreaming: false,
          compaction: { status: "completed", reason: "auto", summary: "folded history" },
        },
      },
    ];

    const wrapper = mount(ChatMessageList, {
      props: {
        timelineItems,
        activeReasoningItemId: "",
        isStreaming: false,
        waitingReason: "",
        canSwitchPlanToBuild: false,
        lastError: null,
        compactionLabels: { completed: "上下文已压缩", showSummary: "查看摘要" },
      },
    });

    const compaction = wrapper.find(".compaction-item");
    expect(compaction.exists()).toBe(true);
    expect(compaction.text()).toContain("上下文已压缩");
    expect(wrapper.find(".compaction-toggle").text()).toContain("查看摘要");
  });
});
