<template>
  <div class="tool-wrap" :data-kind="displayModel.kind">
    <div class="tool-anchor">
      <div class="tool-line">
        <div
          class="tool-main"
          :class="{ 'tool-toggle': isCollapsible }"
          :role="isCollapsible ? 'button' : undefined"
          :tabindex="isCollapsible ? 0 : undefined"
          :aria-expanded="isCollapsible ? (expanded ? 'true' : 'false') : undefined"
          @click="onToggleClick"
          @keydown.enter.prevent="onToggleClick"
          @keydown.space.prevent="onToggleClick"
        >
          <Wrench class="tool-icon" :size="13" />
          <span class="tool-name" :title="displayModel.title">{{ displayModel.title }}</span>
          <button
            v-if="displayModel.argsPreview && displayModel.openPath"
            class="tool-args tool-args--link"
            type="button"
            :title="displayModel.argsText || displayModel.openPath"
            @click.stop="emit('file-open', displayModel.openPath)"
          >
            {{ displayModel.argsPreview }}
          </button>
          <span
            v-else-if="displayModel.argsPreview"
            class="tool-args"
            :title="displayModel.argsText"
          >{{ displayModel.argsPreview }}</span>
          <span v-if="isWriteKind && displayModel.diffStat" class="tool-diff">{{ displayModel.diffStat }}</span>
          <ChevronRight
            v-if="isCollapsible"
            class="tool-chevron"
            :size="12"
            :class="{ open: expanded }"
          />
        </div>
        <button
          v-if="displayModel.hasInput"
          ref="infoButtonRef"
          class="tool-info-btn"
          type="button"
          :aria-label="toolInputAriaLabel"
          :aria-expanded="showInputPopover ? 'true' : 'false'"
          @click.stop="showInputPopover = !showInputPopover"
        >
          <Info :size="12" />
        </button>
        <span v-if="showStatus" class="tool-status" :data-status="status || 'pending'">
          {{ status || "pending" }}
        </span>
      </div>
    </div>
    <ChatImageStrip v-if="displayImages.length > 0" :images="displayImages" />
    <div v-if="codeMode" class="tool-codemode">
      <ul v-if="codeMode.toolCalls.length > 0" class="tool-codemode-list">
        <li
          v-for="(call, idx) in codeMode.toolCalls"
          :key="`${call.tool}-${idx}`"
          class="tool-codemode-item"
          :data-status="call.status"
        >
          <span class="tool-codemode-dot" :data-status="call.status" aria-hidden="true" />
          <span class="tool-codemode-name">{{ call.tool }}</span>
          <span v-if="call.inputPreview" class="tool-codemode-input" :title="call.inputPreview">
            {{ call.inputPreview }}
          </span>
        </li>
      </ul>
      <details v-if="codeMode.code" class="tool-code-disclosure">
        <summary class="tool-code-summary">{{ toolCodeToggleLabel }}</summary>
        <pre class="tool-pre tool-code-pre"><code>{{ codeMode.code }}</code></pre>
      </details>
    </div>
    <div v-if="showDetails" class="tool-details">
      <template v-if="isReadKind || isWriteKind">
        <div class="tool-details-scroll">
          <ChatCodeBlock
            :lines="displayModel.codeLines"
            :language="displayModel.languageHint"
            :preview-line-count="displayModel.previewLineCount || 6"
            :collapsible="false"
            :show-toggle="false"
          />
        </div>
      </template>
      <template v-else>
        <pre v-if="displayModel.detailsText" class="tool-pre">{{ displayModel.detailsText }}</pre>
      </template>
    </div>
  </div>
  <FloatingPopover
    :visible="showInputPopover"
    :anchor-el="infoButtonRef"
    :width="520"
    :z-index="TOOL_INPUT_POPOVER_Z_INDEX"
    placement="auto"
    panel-class="tool-input-popover"
    :surface-mix="96"
    @outside-click="showInputPopover = false"
  >
    <div class="tool-input-popover-meta">
      <div><strong>{{ toolNameLabel }}</strong>: {{ displayModel.toolName }}</div>
    </div>
    <div class="tool-input-popover-title">{{ toolInputTitle }}</div>
    <pre class="tool-input-pre">{{ displayModel.fullInputText }}</pre>
  </FloatingPopover>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { ChevronRight, Info, Wrench } from "lucide-vue-next";

import type { ChatCodeModeMeta, ChatImageInfo, ChatToolDisplayMeta } from "../types";
import ChatCodeBlock from "./ChatCodeBlock.vue";
import ChatImageStrip from "./ChatImageStrip.vue";
import FloatingPopover from "./FloatingPopover.vue";

const TOOL_INPUT_POPOVER_Z_INDEX = 1000;

const props = withDefaults(
  defineProps<{
    tool?: string;
    status?: string;
    text?: string;
    display?: Partial<ChatToolDisplayMeta>;
    toolInputAriaLabel?: string;
    toolInputTitle?: string;
    toolNameLabel?: string;
    toolCodeToggleLabel?: string;
  }>(),
  {
    toolInputAriaLabel: "View tool input",
    toolInputTitle: "Tool Input",
    toolNameLabel: "Tool",
    toolCodeToggleLabel: "View code",
  }
);

const emit = defineEmits<{
  "file-open": [path: string];
}>();

const expanded = ref(false);
const showInputPopover = ref(false);
const infoButtonRef = ref<HTMLButtonElement | null>(null);

const isCollapsible = computed(() => {
  if (props.display?.renderMode !== "collapsible") return false;
  return Boolean(displayModel.value.hasDetails);
});

function onToggleClick() {
  if (!isCollapsible.value) return;
  expanded.value = !expanded.value;
}
const displayModel = computed(() => {
  const name = String(props.display?.toolName || props.tool || "tool");
  const args = String(props.display?.argsText || "").trim();
  const argsPreview = String(props.display?.argsPreview || args).trim();
  const openPath = String(props.display?.openPath || "").trim();
  const summary = String(props.display?.summary || props.text || "").trim();
  const title = String(props.display?.title || summary || name).trim() || name;
  const hasError = Boolean(props.display?.hasError);
  const details = String(
    hasError
      ? props.display?.fullErrorText || props.display?.detailBody || props.display?.detailsText || ""
      : props.display?.detailBody ||
          props.display?.detailsText ||
          props.display?.fullOutputText ||
          props.display?.patchPreview ||
          ""
  ).trim();
  const shellOutput = String(props.display?.outputTail || "").trim();
  const hasDetails = Boolean(props.display?.hasDetails || details || shellOutput);
  return {
    kind: String(props.display?.kind || "other"),
    title,
    toolName: name,
    argsText: args,
    argsPreview,
    openPath,
    fullInputText: String(props.display?.fullInputText || "").trim(),
    hasInput: Boolean(props.display?.hasInput),
    hasDetails,
    summary,
    detailsText: details || shellOutput,
    diffStat: String(props.display?.diffStat || "").trim(),
    languageHint: String(props.display?.languageHint || "plaintext"),
    codeLines: Array.isArray(props.display?.codeLines) ? props.display?.codeLines : [],
    previewLineCount: Number(props.display?.previewLineCount || 4),
    hiddenLineCount: Number(props.display?.hiddenLineCount || 0),
  };
});
const displayImages = computed((): ChatImageInfo[] => {
  const images = props.display?.images;
  if (!Array.isArray(images)) return [];
  return images.filter(
    (image): image is ChatImageInfo =>
      Boolean(image)
      && typeof image.url === "string"
      && image.url.length > 0
      && typeof image.mime === "string"
      && image.mime.startsWith("image/"),
  );
});
const codeMode = computed((): ChatCodeModeMeta | null => {
  const meta = props.display?.codeMode;
  if (!meta) return null;
  const toolCalls = Array.isArray(meta.toolCalls) ? meta.toolCalls : [];
  const code = typeof meta.code === "string" ? meta.code.trim() : "";
  if (toolCalls.length === 0 && !code) return null;
  return { toolCalls, code };
});
const isReadKind = computed(() => displayModel.value.kind === "read");
const isWriteKind = computed(() => displayModel.value.kind === "write");
const showStatus = computed(() => {
  const currentStatus = String(props.status || "").toLowerCase();
  return currentStatus === "error" || currentStatus === "failed";
});
const showDetails = computed(() => {
  if (isReadKind.value || isWriteKind.value) {
    if (isCollapsible.value) {
      return expanded.value && Boolean(displayModel.value.codeLines.length || displayModel.value.detailsText);
    }
    return Boolean(displayModel.value.codeLines.length || displayModel.value.detailsText);
  }
  if (isCollapsible.value) {
    return expanded.value && Boolean(displayModel.value.detailsText);
  }
  return displayModel.value.kind === "bash" && Boolean(displayModel.value.detailsText);
});
</script>

<style scoped>
.tool-wrap {
  margin-top: 0.32rem;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.28rem;
}

.tool-anchor {
  position: relative;
  width: fit-content;
  max-width: min(100%, 760px);
}

.tool-line {
  display: flex;
  align-items: center;
  width: fit-content;
  max-width: min(100%, 760px);
  min-width: 0;
  gap: 0.24rem;
  padding: 0.12rem 0.16rem;
  border-radius: 6px;
  color: var(--color-text-secondary);
  line-height: 1.25;
}

.tool-main {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  max-width: min(100%, 640px);
  gap: 0.34rem;
}

.tool-main.tool-toggle {
  cursor: pointer;
  border: none;
  background: transparent;
  padding: 0;
  color: inherit;
}

.tool-main.tool-toggle:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--color-primary) 55%, transparent);
  outline-offset: 2px;
  border-radius: 4px;
}

.tool-line:hover {
  background: color-mix(in srgb, var(--color-primary) 8%, transparent);
}

.tool-icon {
  flex: 0 0 auto;
  color: color-mix(in srgb, var(--color-primary) 65%, var(--color-text-secondary));
}

.tool-name {
  flex: 0 0 auto;
  flex-shrink: 0;
  color: var(--color-text);
  font-size: 0.78rem;
  white-space: nowrap;
}

.tool-wrap[data-kind="write"] .tool-name {
  color: color-mix(in srgb, var(--color-primary) 68%, var(--color-text));
}

.tool-args {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 0.77rem;
  color: var(--color-text-secondary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: min(52vw, 460px);
}

.tool-args--link {
  border: 0;
  background: transparent;
  padding: 0;
  font: inherit;
  font-size: 0.77rem;
  color: color-mix(in srgb, var(--color-primary) 78%, var(--color-text-secondary));
  cursor: pointer;
  text-align: left;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.tool-args--link:hover {
  color: var(--color-primary);
}

.tool-chevron {
  flex: 0 0 auto;
  color: var(--color-text-secondary);
  transition: transform 120ms ease;
}

.tool-chevron.open {
  transform: rotate(90deg);
}

.tool-status {
  flex: 0 0 auto;
  font-size: 0.74rem;
  color: var(--color-primary);
  text-transform: lowercase;
}

.tool-status[data-status="error"],
.tool-status[data-status="failed"] {
  color: #d9534f;
}

.tool-diff {
  flex: 0 0 auto;
  border: 1px solid color-mix(in srgb, var(--color-primary) 34%, var(--color-border));
  border-radius: 10px;
  padding: 0 0.35rem;
  font-size: 0.7rem;
  color: var(--color-primary);
}

.tool-info-btn {
  flex: 0 0 auto;
  width: 20px;
  height: 20px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--color-border) 80%, transparent);
  background: transparent;
  color: var(--color-text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.tool-info-btn:hover {
  background: color-mix(in srgb, var(--color-primary) 10%, transparent);
  color: var(--color-primary);
}

.tool-info-btn[aria-expanded="true"] {
  background: color-mix(in srgb, var(--color-primary) 16%, transparent);
  color: var(--color-primary);
  border-color: color-mix(in srgb, var(--color-primary) 42%, var(--color-border));
}

.tool-input-popover {
  max-width: min(520px, calc(100vw - 16px));
  max-height: 320px;
}

.tool-input-popover-title {
  margin: 0.35rem 0 0.35rem;
  font-size: 0.72rem;
  color: var(--color-text-secondary);
}

.tool-input-popover-meta {
  font-size: 0.73rem;
  line-height: 1.35;
  color: var(--color-text-secondary);
}

.tool-input-pre {
  margin: 0;
  font-size: 0.73rem;
  line-height: 1.42;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
}

.tool-details {
  margin-left: 1.15rem;
  max-width: min(100%, 760px);
  width: min(100%, 760px);
}

.tool-details-scroll {
  max-height: 280px;
  overflow: auto;
  border-radius: 8px;
}

.tool-pre {
  margin: 0.25rem 0 0 0;
  padding: 0.45rem 0.52rem;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--color-border) 80%, transparent);
  background: color-mix(in srgb, var(--color-surface-2) 92%, transparent);
  color: var(--color-text-secondary);
  font-size: 0.74rem;
  line-height: 1.42;
  max-height: 280px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
}

.tool-codemode {
  margin-left: 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  max-width: min(100%, 740px);
  width: min(100%, 740px);
}

.tool-codemode-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.18rem;
}

.tool-codemode-item {
  display: flex;
  align-items: center;
  gap: 0.36rem;
  font-size: 0.75rem;
  color: var(--color-text-secondary);
  min-width: 0;
}

.tool-codemode-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  flex: 0 0 auto;
  background: var(--color-text-secondary);
}

.tool-codemode-dot[data-status="completed"] {
  background: #2f855a;
}

.tool-codemode-dot[data-status="error"] {
  background: #d9534f;
}

.tool-codemode-dot[data-status="running"],
.tool-codemode-dot[data-status="pending"] {
  background: var(--color-primary);
}

.tool-codemode-name {
  flex: 0 0 auto;
  color: var(--color-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
}

.tool-codemode-input {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  opacity: 0.85;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
}

.tool-code-disclosure {
  font-size: 0.74rem;
  color: var(--color-text-secondary);
}

.tool-code-summary {
  cursor: pointer;
  user-select: none;
  width: fit-content;
}

.tool-code-summary:hover {
  color: var(--color-text);
}
</style>
