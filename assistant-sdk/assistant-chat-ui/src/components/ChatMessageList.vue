<template>
  <div ref="messageListRef" class="message-list" @scroll="handleScroll">
    <div v-if="presentedTimelineItems.length === 0 && !props.isStreaming" class="empty-tip">
      {{ mergedLabels.emptyText }}
    </div>

    <template v-for="timeline in presentedTimelineItems" :key="timeline.id">
      <div v-if="timeline.kind === 'time-divider'" class="time-divider" :title="formatChatFullTimestamp(timeline.at)">
        <span class="time-divider-label">{{ dividerLabel(timeline.at) }}</span>
      </div>

      <div
        v-if="timeline.kind === 'part'"
        class="msg-item-row"
        :class="timeline.role === 'user' ? 'user' : 'assistant-flat'"
      >
        <template v-if="timeline.role === 'user'">
          <span class="msg-role">
            <span v-if="userTimeLabel(timeline)" class="msg-time" :title="userTimeTitle(timeline)">{{
              userTimeLabel(timeline)
            }}</span>
            <span class="msg-role-label">{{ mergedLabels.userLabel }}</span>
          </span>
          <div class="msg-item">
            <ChatMessagePartRenderer
              :item="timeline.item"
              :reasoning-expanded="isReasoningExpanded(timeline.item.id, timeline.item.isStreaming)"
              :tool-input-aria-label="mergedLabels.toolInputAriaLabel"
              :tool-input-title="mergedLabels.toolInputTitle"
              :tool-name-label="mergedLabels.toolNameLabel"
              :tool-code-toggle-label="mergedLabels.toolCodeToggleLabel"
              :compaction-labels="compactionLabels"
              @toggle-reasoning="toggleReasoning(timeline.item.id, timeline.item.isStreaming)"
              @file-open="(path) => emit('file-open', path)"
            />
          </div>
        </template>
        <template v-else>
          <ChatMessagePartRenderer
            :item="timeline.item"
            :reasoning-expanded="isReasoningExpanded(timeline.item.id, timeline.item.isStreaming)"
            :tool-input-aria-label="mergedLabels.toolInputAriaLabel"
            :tool-input-title="mergedLabels.toolInputTitle"
            :tool-name-label="mergedLabels.toolNameLabel"
            :tool-code-toggle-label="mergedLabels.toolCodeToggleLabel"
            :compaction-labels="compactionLabels"
            @toggle-reasoning="toggleReasoning(timeline.item.id, timeline.item.isStreaming)"
            @file-open="(path) => emit('file-open', path)"
          />
          <span v-if="turnTimeLabel(timeline)" class="turn-time" :title="turnTimeTitle(timeline)">{{
            turnTimeLabel(timeline)
          }}</span>
        </template>
      </div>

      <ChatQuestionCard
        v-else-if="timeline.kind === 'question'"
        :question="timeline.question"
        :agent-label="mergedLabels.assistantLabel"
        :question-required-label="mergedLabels.questionRequiredLabel"
        :question-label="mergedLabels.questionLabel"
        :custom-answer-label="mergedLabels.customAnswerLabel"
        :submit-label="mergedLabels.submitLabel"
        :reject-label="mergedLabels.rejectLabel"
        @question-reply="(requestID, answers) => emit('question-reply', requestID, answers)"
        @question-reject="(requestID) => emit('question-reject', requestID)"
      />

      <ChatPermissionCard
        v-else-if="timeline.kind === 'permission'"
        :permission="timeline.permission"
        :agent-label="mergedLabels.assistantLabel"
        :permission-required-label="mergedLabels.permissionRequiredLabel"
        :allow-once-label="mergedLabels.allowOnceLabel"
        :always-allow-label="mergedLabels.alwaysAllowLabel"
        :reject-label="mergedLabels.rejectLabel"
        @permission="(id, response, remember) => emit('permission', id, response, remember)"
      />

      <ChatTaskCard
        v-else-if="timeline.kind === 'task'"
        :task="timeline.task"
        :agent-label="mergedLabels.assistantLabel"
        :open-hint-label="mergedLabels.taskOpenHintLabel"
        @task-open="(id) => emit('task-open', id)"
      />

      <ChatFileEditCard
        v-else-if="timeline.kind === 'file-edit'"
        :file-edit="timeline.fileEdit"
        :agent-label="mergedLabels.assistantLabel"
        :expand-label="mergedLabels.fileEditExpandLabel"
        :collapse-label="mergedLabels.fileEditCollapseLabel"
        @file-open="(path) => emit('file-open', path)"
      >
        <template v-if="hasFileEditBodySlot" #body="slotProps">
          <slot name="file-edit-body" v-bind="slotProps" />
        </template>
      </ChatFileEditCard>

      <div v-else-if="timeline.kind === 'todo'" class="todo-timeline-item" :class="{ pinned: isScrollingDown }">
        <ChatTodoDock
          :todos="timeline.todos"
          :title="mergedLabels.todoTitle"
          :collapse-label="mergedLabels.todoCollapseLabel"
          :expand-label="mergedLabels.todoExpandLabel"
        />
      </div>
    </template>

    <ChatAssistantWaiting
      :timeline-items="props.timelineItems"
      :is-streaming="props.isStreaming"
      :has-pending-playback="hasPendingPlayback"
      :text="waitingText"
      :waiting-reason="props.waitingReason"
    />
    <div v-if="showPlanQuickSwitch" class="plan-quick-switch">
      <span class="plan-quick-switch-tip">{{ mergedLabels.planQuickSwitchTip }}</span>
      <button class="plan-quick-switch-btn" type="button" @click="emit('switch-to-build')">
        {{ mergedLabels.planSwitchLabel }}
      </button>
    </div>
    <div v-if="lastError" class="error-tip">
      <div class="error-summary">{{ lastError }}</div>
      <details v-if="showErrorDetails" class="error-details">
        <summary>{{ mergedLabels.errorDetailToggle }}</summary>
        <pre>{{ props.lastErrorRaw }}</pre>
      </details>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useSlots, watch } from "vue";

import {
  DEFAULT_CHAT_MESSAGE_LIST_LABELS,
  type ChatCompactionLabels,
  type ChatMessageListLabels,
  type ChatTimelineItem,
  type ChatTimelinePart,
  type ChatTimestampLabels,
  type ChatWaitingReason,
} from "../types";
import {
  decorateChatTimelineTimestamps,
  formatChatClock,
  formatChatDividerLabel,
  formatChatFullTimestamp,
  formatChatTurnTitle,
} from "../chatTimestamps";
import { useStreamingPresentation } from "../useStreamingPresentation";
import ChatAssistantWaiting from "./ChatAssistantWaiting.vue";
import ChatMessagePartRenderer from "./ChatMessagePartRenderer.vue";
import ChatPermissionCard from "./ChatPermissionCard.vue";
import ChatQuestionCard from "./ChatQuestionCard.vue";
import ChatFileEditCard from "./ChatFileEditCard.vue";
import ChatTaskCard from "./ChatTaskCard.vue";
import ChatTodoDock from "./ChatTodoDock.vue";

const props = withDefaults(
  defineProps<{
    timelineItems: ChatTimelineItem[];
    activeReasoningItemId: string;
    isStreaming: boolean;
    waitingReason: ChatWaitingReason;
    canSwitchPlanToBuild: boolean;
    lastError: string | null;
    lastErrorRaw?: string | null;
    labels?: Partial<ChatMessageListLabels>;
    compactionLabels?: ChatCompactionLabels;
    /** Toggles the minimal timestamp layers (defaults to true; no timestamps means no extra DOM). */
    showTimestamps?: boolean;
    /** Gap before an extra centered divider is inserted (defaults to 30 minutes). */
    timeDividerGapMs?: number;
    /** BCP-47 locale used for clock/date formatting; defaults to the runtime locale. */
    locale?: string;
    /** Overrides for natural timestamp wording (today / yesterday / started / completed). */
    timestampLabels?: Partial<ChatTimestampLabels>;
  }>(),
  { showTimestamps: true }
);

const emit = defineEmits<{
  permission: [id: string, response: "once" | "always" | "reject", remember?: boolean];
  "question-reply": [requestID: string, answers: string[][]];
  "question-reject": [requestID: string];
  "switch-to-build": [];
  "task-open": [taskId: string];
  "file-open": [path: string];
}>();

const slots = useSlots();
const hasFileEditBodySlot = computed(() => Boolean(slots["file-edit-body"]));

const messageListRef = ref<HTMLElement | null>(null);
const reasoningExpanded = ref<Record<string, boolean>>({});
const shouldAutoScroll = ref(true);
const isScrollingDown = ref(false);
const lastScrollTop = ref(0);
const timelineItemsRef = computed(() => props.timelineItems);
const { presentedTimelineItems: presentedRawTimelineItems, hasPendingPlayback } =
  useStreamingPresentation(timelineItemsRef);

const presentedTimelineItems = computed<ChatTimelineItem[]>(() =>
  decorateChatTimelineTimestamps(presentedRawTimelineItems.value, {
    enabled: props.showTimestamps,
    timeDividerGapMs: props.timeDividerGapMs,
    isStreaming: props.isStreaming,
  })
);

function dividerLabel(at: number): string {
  return formatChatDividerLabel(at, { locale: props.locale, labels: props.timestampLabels });
}

function userTimeLabel(timeline: ChatTimelinePart): string {
  const createdAt = timeline.time?.createdAt;
  return createdAt === undefined ? "" : formatChatClock(createdAt, props.locale);
}

function userTimeTitle(timeline: ChatTimelinePart): string {
  const createdAt = timeline.time?.createdAt;
  return createdAt === undefined ? "" : formatChatFullTimestamp(createdAt);
}

function turnTimeLabel(timeline: ChatTimelinePart): string {
  const turn = timeline.turnTime;
  if (!turn) return "";
  return formatChatClock(turn.completedAt ?? turn.startedAt, props.locale);
}

function turnTimeTitle(timeline: ChatTimelinePart): string {
  const turn = timeline.turnTime;
  if (!turn) return "";
  return formatChatTurnTitle(turn, { locale: props.locale, labels: props.timestampLabels });
}

const mergedLabels = computed<ChatMessageListLabels>(() => ({
  ...DEFAULT_CHAT_MESSAGE_LIST_LABELS,
  ...(props.labels || {}),
}));

const waitingText = computed(() => {
  if (props.waitingReason === "waiting_permission") return mergedLabels.value.waitingPermissionText;
  if (props.waitingReason === "waiting_question") return mergedLabels.value.waitingQuestionText;
  if (props.waitingReason === "stalled") return mergedLabels.value.waitingStalledText;
  return mergedLabels.value.waitingGeneratingText || mergedLabels.value.streamingText;
});

const hasAssistantReply = computed(() => {
  return presentedTimelineItems.value.some((item) => {
    if (item.kind !== "part" || item.role === "user") return false;
    if (item.item.type === "text" || item.item.type === "reasoning") {
      return String(item.item.text || "").length > 0;
    }
    return true;
  });
});

const showPlanQuickSwitch = computed(() => {
  if (props.isStreaming) return false;
  return props.canSwitchPlanToBuild && hasAssistantReply.value;
});

const showErrorDetails = computed(() => {
  if (!props.lastError || !props.lastErrorRaw) return false;
  const readable = String(props.lastError).trim();
  const raw = String(props.lastErrorRaw).trim();
  return Boolean(raw) && raw !== readable;
});

const renderActivitySignature = computed(() => {
  const last = presentedTimelineItems.value[presentedTimelineItems.value.length - 1];
  if (!last) {
    return `empty:${props.isStreaming ? "1" : "0"}:${hasPendingPlayback.value ? "1" : "0"}`;
  }
  if (last.kind === "part") {
    return [
      "part",
      presentedTimelineItems.value.length,
      props.isStreaming ? "1" : "0",
      last.id,
      last.item.type,
      String(last.item.text || "").length,
      String(last.item.status || ""),
      last.item.isStreaming ? "1" : "0",
    ].join(":");
  }
  if (last.kind === "todo") {
    return [
      "todo",
      presentedTimelineItems.value.length,
      props.isStreaming ? "1" : "0",
      last.id,
      last.todos.length,
      last.todos.map((item) => `${item.id}:${item.status}`).join("|"),
    ].join(":");
  }
  if (last.kind === "permission") {
    return [
      "permission",
      presentedTimelineItems.value.length,
      props.isStreaming ? "1" : "0",
      last.id,
      last.permission.status,
    ].join(":");
  }
  if (last.kind === "task") {
    return [
      "task",
      presentedTimelineItems.value.length,
      props.isStreaming ? "1" : "0",
      last.id,
      last.task.status || "",
      String(last.task.summary || "").length,
    ].join(":");
  }
  if (last.kind === "file-edit") {
    return [
      "file-edit",
      presentedTimelineItems.value.length,
      props.isStreaming ? "1" : "0",
      last.id,
      last.fileEdit.status || "",
      last.fileEdit.files.map((file) => `${file.path}:${file.unifiedDiff.length}`).join("|"),
    ].join(":");
  }
  if (last.kind === "time-divider") {
    return ["time-divider", presentedTimelineItems.value.length, last.id, String(last.at)].join(":");
  }
  return [
    "question",
    presentedTimelineItems.value.length,
    props.isStreaming ? "1" : "0",
    last.id,
    last.question.id,
  ].join(":");
});

const isReasoningExpanded = (id: string, isStreamingItem: boolean) => {
  if (isStreamingItem) return true;
  return Boolean(reasoningExpanded.value[id]);
};

const toggleReasoning = (id: string, isStreamingItem: boolean) => {
  if (isStreamingItem) return;
  reasoningExpanded.value[id] = !reasoningExpanded.value[id];
};

watch(
  () => props.activeReasoningItemId,
  (activeId) => {
    const nextState: Record<string, boolean> = {};
    if (activeId) {
      nextState[activeId] = true;
    }
    reasoningExpanded.value = nextState;
  }
);

watch(
  () => renderActivitySignature.value,
  async () => {
    await nextTick();
    const element = messageListRef.value;
    if (element && shouldAutoScroll.value) {
      element.scrollTop = element.scrollHeight;
    }
  }
);

const handleScroll = () => {
  const element = messageListRef.value;
  if (!element) return;
  const top = element.scrollTop;
  isScrollingDown.value = top > lastScrollTop.value;
  lastScrollTop.value = top;
  const distanceToBottom = element.scrollHeight - (element.scrollTop + element.clientHeight);
  shouldAutoScroll.value = distanceToBottom <= 72;
};
</script>

<style scoped>
.message-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  background: var(--color-surface-1);
}

.empty-tip {
  color: var(--color-text-secondary);
  font-size: 0.85rem;
}

.msg-item-row {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.msg-item-row.user {
  align-items: flex-end;
}

.msg-item-row.assistant-flat {
  align-items: stretch;
}

.msg-role {
  display: block;
  font-size: 0.75rem;
  color: var(--color-text-secondary);
  padding: 0 0.1rem;
}

.msg-time,
.turn-time {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-secondary);
  opacity: 0.65;
  transition: opacity 0.15s ease;
  white-space: nowrap;
}

.msg-time {
  margin-right: 0.4rem;
}

.msg-time:hover,
.turn-time:hover {
  opacity: 1;
}

.turn-time {
  align-self: flex-start;
  padding: 0 0.1rem;
}

.time-divider {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.1rem 0;
  color: var(--color-text-secondary);
}

.time-divider::before,
.time-divider::after {
  content: "";
  flex: 1;
  height: 1px;
  background: color-mix(in srgb, var(--color-border) 70%, transparent);
}

.time-divider-label {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
  opacity: 0.85;
}

.msg-item {
  max-width: 92%;
  min-width: 0;
  border-radius: 10px;
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--color-border);
  background: var(--color-surface-2);
}

.msg-item-row.user .msg-item {
  background: color-mix(in srgb, var(--color-primary) 14%, var(--color-surface-2));
}

.todo-timeline-item {
  width: min(760px, 100%);
}

.todo-timeline-item.pinned {
  position: sticky;
  top: 0;
  z-index: 2;
}

.plan-quick-switch {
  border: 1px solid color-mix(in srgb, var(--color-primary) 30%, var(--color-border));
  border-radius: 8px;
  padding: 0.55rem 0.65rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  background: color-mix(in srgb, var(--color-primary) 8%, var(--color-surface-2));
}

.plan-quick-switch-tip {
  font-size: 0.78rem;
  color: var(--color-text-secondary);
}

.plan-quick-switch-btn {
  border: 1px solid var(--color-border);
  border-radius: 6px;
  background: var(--color-surface-3);
  color: var(--color-text);
  height: 30px;
  padding: 0 0.65rem;
  font-size: 0.78rem;
  cursor: pointer;
}

.error-tip {
  color: #d9534f;
  font-size: 0.85rem;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.error-summary {
  line-height: 1.35;
}

.error-details {
  color: color-mix(in srgb, #d9534f 90%, var(--color-text));
}

.error-details summary {
  cursor: pointer;
  user-select: none;
}

.error-details pre {
  margin: 0.35rem 0 0;
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.35;
}
</style>
