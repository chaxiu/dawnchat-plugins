import { describe, expect, it } from "vitest";

import {
  agentLoopTranscriptToTimelineItems,
  extractLocalCliTaskInfo,
  projectAgentLoopTranscript,
  type AgentLoopLikeMessage,
} from "./agentLoopTranscript";

describe("agentLoopTranscriptToTimelineItems", () => {
  it("maps user, assistant, and pending tool call messages", () => {
    const transcript: AgentLoopLikeMessage[] = [
      { role: "user", content: "hello" },
      { role: "assistant", content: "working on it" },
      {
        role: "assistant",
        content: { status: "tool_calls_requested" },
        toolCalls: [
          {
            id: "call-1",
            name: "view.capability.invoke",
            input: { shape: "circle" },
          },
        ],
      },
    ];

    const items = agentLoopTranscriptToTimelineItems(transcript, {
      isRunning: true,
      getToolDescription: () => "Invoke view capability",
    });

    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({
      kind: "part",
      role: "user",
      item: { type: "text", text: "hello", isStreaming: false },
    });
    expect(items[1]).toMatchObject({
      kind: "part",
      role: "assistant",
      item: { type: "text", text: "working on it", isStreaming: false },
    });
    expect(items[2]).toMatchObject({
      kind: "part",
      role: "assistant",
      item: {
        type: "tool",
        status: "pending",
        isStreaming: true,
        toolDisplay: {
          title: "Invoke view capability",
          argsText: "",
          argsPreview: "",
          hasInput: true,
        },
      },
    });
    expect(items[2]?.kind === "part" && items[2].item.toolDisplay?.fullInputText).toContain('"shape": "circle"');
  });

  it("merges tool result into pending tool item by toolCallId", () => {
    const transcript: AgentLoopLikeMessage[] = [
      {
        role: "assistant",
        content: { status: "tool_calls_requested" },
        toolCalls: [
          {
            id: "call-1",
            name: "dawnchat.ui.capability.invoke",
            input: { action: "draw-circle" },
          },
        ],
      },
      {
        role: "tool",
        name: "dawnchat.ui.capability.invoke",
        toolCallId: "call-1",
        content: {
          ok: true,
          display: { title: "Circle Drawn" },
          data: { id: "shape-1" },
        },
      },
    ];

    const items = agentLoopTranscriptToTimelineItems(transcript, {
      isRunning: false,
      getToolDescription: () => "Invoke capability",
    });

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "part",
      role: "assistant",
      item: {
        type: "tool",
        status: "completed",
        isStreaming: false,
        toolDisplay: {
          title: "Circle Drawn",
          hasOutput: true,
          hasError: false,
        },
      },
    });
    expect(items[0]?.kind === "part" && items[0].item.toolDisplay?.fullInputText).toContain("draw-circle");
    expect(items[0]?.kind === "part" && items[0].item.toolDisplay?.fullOutputText).toContain("shape-1");
  });

  it("keeps full error details and preserves input for failed tools", () => {
    const transcript: AgentLoopLikeMessage[] = [
      {
        role: "assistant",
        content: { status: "tool_calls_requested" },
        toolCalls: [
          {
            id: "call-err",
            name: "assistant.session.start",
            input: { session: "abc" },
          },
        ],
      },
      {
        role: "tool",
        name: "assistant.session.start",
        toolCallId: "call-err",
        content: {
          ok: false,
          error: {
            code: "session_failed",
            message: "Session start failed",
          },
        },
      },
    ];

    const items = agentLoopTranscriptToTimelineItems(transcript, {
      isRunning: false,
      getToolDescription: () => "Start session",
    });

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "part",
      role: "assistant",
      item: {
        type: "tool",
        status: "error",
        toolDisplay: {
          title: "Start session",
          hasError: true,
          hasInput: true,
        },
      },
    });
    expect(items[0]?.kind === "part" && items[0].item.toolDisplay?.fullInputText).toContain('"session": "abc"');
    expect(items[0]?.kind === "part" && items[0].item.toolDisplay?.fullErrorText).toContain("Session start failed");
  });

  it("falls back to tool name when description is unavailable", () => {
    const transcript: AgentLoopLikeMessage[] = [
      {
        role: "tool",
        name: "assistant.unknown",
        content: { ok: true, result: "done" },
      },
    ];

    const items = agentLoopTranscriptToTimelineItems(transcript, {
      isRunning: false,
    });

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "part",
      role: "assistant",
      item: {
        type: "tool",
        toolDisplay: {
          title: "assistant.unknown",
        },
      },
    });
  });

  it("keeps only live-turn reasoning streaming until text/tool appears", () => {
    const transcript: AgentLoopLikeMessage[] = [
      {
        role: "assistant",
        content: "",
        parts: [
          {
            id: "reasoning-hist",
            type: "reasoning",
            text: "历史推理",
          },
          {
            id: "text-hist",
            type: "text",
            text: "历史正文",
          },
        ],
      },
      {
        role: "user",
        content: "继续",
      },
      {
        role: "assistant",
        content: "",
        parts: [
          {
            id: "reasoning-1",
            type: "reasoning",
            text: "先判断当前页面是否可控",
          },
          {
            id: "text-1",
            type: "text",
            text: "我先检查当前页面状态。",
          },
          {
            id: "tool-1",
            type: "tool",
            tool: "host.get_current_page",
            callID: "call-1",
            state: {
              status: "running",
              input: {},
            },
          },
        ],
      },
      {
        role: "tool",
        content: "",
        parts: [
          {
            id: "tool-result-1",
            type: "tool",
            tool: "host.get_current_page",
            callID: "call-1",
            state: {
              status: "completed",
              output: {
                page_id: "host.apps_home",
              },
            },
          },
        ],
      },
    ];

    const projection = projectAgentLoopTranscript(transcript, {
      isRunning: true,
    });

    expect(projection.activeReasoningItemId).toBe("");
    expect(projection.timelineItems[0]).toMatchObject({
      item: {
        id: "reasoning-hist",
        type: "reasoning",
        isStreaming: false,
      },
    });
    expect(projection.timelineItems[3]).toMatchObject({
      item: {
        id: "reasoning-1",
        type: "reasoning",
        isStreaming: false,
      },
    });
    expect(projection.timelineItems[4]).toMatchObject({
      item: {
        id: "text-1",
        type: "text",
        isStreaming: true,
      },
    });
    expect(projection.timelineItems[5]).toMatchObject({
      item: {
        id: "tool-1",
        type: "tool",
        status: "completed",
        isStreaming: false,
      },
    });
  });

  it("marks live reasoning streaming before text starts", () => {
    const transcript: AgentLoopLikeMessage[] = [
      {
        role: "assistant",
        content: "",
        parts: [
          {
            id: "reasoning-live",
            type: "reasoning",
            text: "思考中",
          },
        ],
      },
    ];

    const projection = projectAgentLoopTranscript(transcript, {
      isRunning: true,
    });

    expect(projection.activeReasoningItemId).toBe("reasoning-live");
    expect(projection.timelineItems[0]).toMatchObject({
      item: {
        id: "reasoning-live",
        type: "reasoning",
        isStreaming: true,
      },
    });
  });

  it("does not stream historical reasoning while a newer turn is running", () => {
    const transcript: AgentLoopLikeMessage[] = [
      {
        role: "assistant",
        content: "",
        parts: [
          {
            id: "reasoning-old",
            type: "reasoning",
            text: "旧推理",
          },
          {
            id: "text-old",
            type: "text",
            text: "旧正文",
          },
        ],
      },
      {
        role: "user",
        content: "下一轮",
      },
    ];

    const projection = projectAgentLoopTranscript(transcript, {
      isRunning: true,
    });

    expect(projection.activeReasoningItemId).toBe("");
    expect(projection.timelineItems[0]).toMatchObject({
      item: {
        id: "reasoning-old",
        isStreaming: false,
      },
    });
  });

  it("maps image file parts to image timeline items", () => {
    const transcript: AgentLoopLikeMessage[] = [
      {
        role: "user",
        content: "",
        parts: [
          {
            id: "file-1",
            type: "file",
            mime: "image/png",
            filename: "shot.png",
            url: "data:image/png;base64,abc",
          },
        ],
      },
    ];

    const items = agentLoopTranscriptToTimelineItems(transcript, { isRunning: false });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "part",
      role: "user",
      item: {
        type: "image",
        image: {
          url: "data:image/png;base64,abc",
          mime: "image/png",
          filename: "shot.png",
        },
      },
    });
  });

  it("maps non-image file parts to attachment text chips", () => {
    const transcript: AgentLoopLikeMessage[] = [
      {
        role: "user",
        content: "",
        parts: [
          {
            id: "file-2",
            type: "file",
            mime: "application/pdf",
            filename: "spec.pdf",
            url: "data:application/pdf;base64,abc",
          },
        ],
      },
    ];

    const items = agentLoopTranscriptToTimelineItems(transcript, { isRunning: false });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "part",
      role: "user",
      item: {
        type: "text",
        text: "📎 spec.pdf",
      },
    });
  });

  it("projects tool state.attachments into toolDisplay.images", () => {
    const transcript: AgentLoopLikeMessage[] = [
      {
        role: "assistant",
        content: "",
        parts: [
          {
            id: "tool-1",
            type: "tool",
            tool: "session_observe",
            callID: "call-obs",
            status: "completed",
            state: {
              status: "completed",
              output: { ok: true },
              attachments: [
                {
                  type: "file",
                  mime: "image/png",
                  filename: "observe.png",
                  url: "data:image/png;base64,xyz",
                },
                {
                  type: "file",
                  mime: "text/plain",
                  filename: "note.txt",
                  url: "data:text/plain;base64,abc",
                },
              ],
            },
          },
        ],
      },
    ];

    const items = agentLoopTranscriptToTimelineItems(transcript, { isRunning: false });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "part",
      item: {
        type: "tool",
        toolDisplay: {
          images: [
            {
              url: "data:image/png;base64,xyz",
              mime: "image/png",
              filename: "observe.png",
            },
          ],
        },
      },
    });
  });

  it("accepts mediaType alias on file parts", () => {
    const transcript: AgentLoopLikeMessage[] = [
      {
        role: "user",
        content: "",
        parts: [
          {
            id: "file-3",
            type: "file",
            mediaType: "image/webp",
            url: "data:image/webp;base64,abc",
          },
        ],
      },
    ];

    const items = agentLoopTranscriptToTimelineItems(transcript, { isRunning: false });
    expect(items[0]).toMatchObject({
      item: {
        type: "image",
        image: { mime: "image/webp", url: "data:image/webp;base64,abc" },
      },
    });
  });

  it("extractLocalCliTaskInfo truncates multi-line or long summary from munk_local_cli_exec", () => {
    const hugeOutput = Array.from({ length: 100 }, (_, i) => `Step ${i + 1}: ${"x".repeat(220)}`).join("\n");
    const info = extractLocalCliTaskInfo({
      id: "part-cli-1",
      tool: "munk_local_cli_exec",
      callID: "call-cli-1",
      state: {
        status: "completed",
        input: {
          provider: "claude-cli",
          mode: "readonly",
          description: "Inspect repository",
          prompt: "Check all files",
        },
        output: JSON.stringify({
          status: "completed",
          provider: "claude-cli",
          model: "sonnet",
          exitCode: 0,
          durationMs: 4200,
          output: hugeOutput,
        }),
      },
    });

    expect(info).not.toBeNull();
    expect(info?.summary).toBeDefined();
    expect(info?.summary?.includes("\n")).toBe(false);
    expect((info?.summary ?? "").length).toBeLessThanOrEqual(180);
  });

  it("projects v2 subagent tool parts as task cards and reconciles subagent-report", () => {
    const transcript: AgentLoopLikeMessage[] = [
      {
        role: "assistant",
        content: "",
        parts: [
          {
            id: "prt_sub_1",
            type: "tool",
            tool: "subagent",
            callID: "call_sub_1",
            state: {
              status: "completed",
              input: { agent: "scout", description: "Audit plugins" },
              metadata: {
                sessionID: "ses_scout_10",
                model: { providerID: "anthropic", modelID: "claude-sonnet-4" },
              },
            },
          },
        ],
      },
      {
        role: "system",
        content: "",
        parts: [
          {
            id: "rep_1",
            type: "subagent-report",
            childSessionId: "ses_scout_10",
            agent: "scout",
            status: "completed",
            summary: "Found 2 outdated hooks.",
            text: '<background-result kind="subagent" sessionID="ses_scout_10">Found 2 outdated hooks.</background-result>',
          },
        ],
      },
    ];

    const items = agentLoopTranscriptToTimelineItems(transcript, { isRunning: false });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "task",
      task: {
        id: "call_sub_1",
        childSessionId: "ses_scout_10",
        title: "Audit plugins",
        agentLabel: "scout",
        modelLabel: "claude-sonnet-4",
        modelTitle: "anthropic/claude-sonnet-4",
        status: "completed",
        summary: "Found 2 outdated hooks.",
      },
    });
  });

  it("projects execute (Code Mode) tool parts with metadata.toolCalls and collapsible code", () => {
    const transcript: AgentLoopLikeMessage[] = [
      {
        role: "assistant",
        content: "",
        parts: [
          {
            id: "prt_exec_1",
            type: "tool",
            tool: "execute",
            callID: "call_exec_1",
            state: {
              status: "completed",
              input: { code: "return await tools.playwright_click({ selector: '#ok' });" },
              metadata: {
                toolCalls: [
                  { tool: "playwright_click", status: "completed", input: { selector: "#ok" } },
                ],
              },
              output: "done",
            },
          },
        ],
      },
    ];

    const items = agentLoopTranscriptToTimelineItems(transcript, { isRunning: false });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "part",
      item: {
        type: "tool",
        tool: "execute",
        toolDisplay: {
          title: "execute",
          argsPreview: "✓ playwright_click (selector=#ok)",
          codeMode: {
            code: "return await tools.playwright_click({ selector: '#ok' });",
            toolCalls: [
              { tool: "playwright_click", status: "completed", inputPreview: "selector=#ok" },
            ],
          },
        },
      },
    });
  });

  it("recognizes shell alongside bash as kind=bash tool display", () => {
    const transcript: AgentLoopLikeMessage[] = [
      {
        role: "assistant",
        content: "",
        parts: [
          {
            id: "prt_sh_1",
            type: "tool",
            tool: "shell",
            callID: "call_sh_1",
            state: {
              status: "completed",
              input: { command: "git status -s" },
              output: "M src/types.ts",
            },
          },
        ],
      },
    ];

    const items = agentLoopTranscriptToTimelineItems(transcript, { isRunning: false });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "part",
      item: {
        type: "tool",
        toolDisplay: {
          kind: "bash",
          command: "git status -s",
          argsPreview: "git status -s",
        },
      },
    });
  });

  it("maps v2 system parts (skill, compaction, switched) to compact system step items", () => {
    const transcript: AgentLoopLikeMessage[] = [
      {
        role: "system",
        content: "",
        parts: [
          { id: "p_sk", type: "skill", name: "vue", text: "skill prompt" },
          { id: "p_cmp", type: "compaction", reason: "auto" },
          { id: "p_ag", type: "agent-switched", agent: "coding" },
          {
            id: "p_md",
            type: "model-switched",
            model: { providerID: "openai", id: "gpt-5" },
          },
          { id: "p_loc", type: "location-switched", location: { directory: "/repo" } },
        ],
      },
    ];

    const items = agentLoopTranscriptToTimelineItems(transcript, { isRunning: false });
    expect(items.map((item) => (item.kind === "part" ? `${item.role}:${item.item.type}:${item.item.text}` : item.kind))).toEqual([
      "system:step:Skill loaded · vue",
      "system:compaction:Context compacted (auto)",
      "system:step:Switched agent to coding",
      "system:step:Switched model to openai/gpt-5",
      "system:step:Switched workspace to /repo",
    ]);
    const compaction = items[1];
    expect(compaction?.kind === "part" ? compaction.item.compaction?.status : null).toBe("completed");
  });
});
