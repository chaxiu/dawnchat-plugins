import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import { projectAgentLoopTranscript } from "../../adapters/agentLoopTranscript";
import ChatMessageList from "../ChatMessageList.vue";
import ChatPartTool from "../ChatPartTool.vue";
import ChatPartUnknown from "../ChatPartUnknown.vue";

describe("OpenCode v2 rendering components", () => {
  it("ChatPartTool renders execute Code Mode inner tool calls and collapsible code disclosure", () => {
    const wrapper = mount(ChatPartTool, {
      props: {
        tool: "execute",
        status: "completed",
        toolCodeToggleLabel: "View code",
        display: {
          title: "execute",
          argsPreview: "2 calls · ✓ playwright_click, ⋯ playwright_snapshot",
          renderMode: "collapsible",
          codeMode: {
            code: "await tools.playwright_click({ selector: '#go' });",
            toolCalls: [
              { tool: "playwright_click", status: "completed", inputPreview: "selector=#go" },
              { tool: "playwright_snapshot", status: "running" },
            ],
          },
        },
      },
    });

    const items = wrapper.findAll(".tool-codemode-item");
    expect(items).toHaveLength(2);
    expect(items[0]?.text()).toContain("playwright_click");
    expect(items[0]?.text()).toContain("selector=#go");
    expect(items[0]?.attributes("data-status")).toBe("completed");
    expect(items[1]?.attributes("data-status")).toBe("running");

    const disclosure = wrapper.find("details.tool-code-disclosure");
    expect(disclosure.exists()).toBe(true);
    expect(disclosure.find("summary").text()).toBe("View code");
    expect(disclosure.find("code").text()).toContain("playwright_click");
  });

  it("ChatPartTool falls back gracefully when Code Mode toolCalls is empty", () => {
    const wrapper = mount(ChatPartTool, {
      props: {
        tool: "execute",
        status: "pending",
        display: {
          title: "execute",
          argsPreview: "script",
          renderMode: "collapsible",
          codeMode: {
            code: "return 42;",
            toolCalls: [],
          },
        },
      },
    });

    expect(wrapper.find(".tool-codemode-list").exists()).toBe(false);
    expect(wrapper.find("details.tool-code-disclosure code").text()).toBe("return 42;");
  });

  it("ChatPartUnknown renders compact fallback when text is missing", () => {
    const withTypeAndDetail = mount(ChatPartUnknown, {
      props: {
        partType: "checkpoint",
        raw: { type: "checkpoint", summary: "Saved state" },
      },
    });
    expect(withTypeAndDetail.text()).toBe("checkpoint: Saved state");

    const typeOnly = mount(ChatPartUnknown, {
      props: { partType: "custom-event" },
    });
    expect(typeOnly.text()).toBe("[custom-event]");

    const completelyEmpty = mount(ChatPartUnknown, { props: {} });
    expect(completelyEmpty.text()).toBe("Unsupported part");
  });

  it("ChatMessageList emits task-open for subagent cards projected from transcript", async () => {
    const projected = projectAgentLoopTranscript(
      [
        {
          role: "assistant",
          content: "",
          parts: [
            {
              id: "prt_sub",
              type: "tool",
              tool: "subagent",
              callID: "call_sub_open",
              state: {
                status: "running",
                input: { agent: "scout", description: "Check CI" },
                metadata: { sessionID: "ses_child_open" },
              },
            },
          ],
        },
      ],
      { isRunning: false },
    );

    const wrapper = mount(ChatMessageList, {
      props: {
        timelineItems: projected.timelineItems,
        activeReasoningItemId: projected.activeReasoningItemId,
        isStreaming: false,
        waitingReason: "",
        canSwitchPlanToBuild: false,
        lastError: null,
      },
    });

    await wrapper.find(".task-card").trigger("click");
    expect(wrapper.emitted("task-open")).toEqual([["call_sub_open"]]);
  });
});
