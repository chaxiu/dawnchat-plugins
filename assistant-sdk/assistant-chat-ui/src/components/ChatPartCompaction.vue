<template>
  <div class="compaction-item" :class="`status-${status}`" :data-status="status">
    <div class="compaction-divider">
      <span class="compaction-line" />
      <div class="compaction-pill" :title="text || undefined">
        <LoaderCircle v-if="status === 'running'" class="compaction-icon spinning" :size="13" />
        <TriangleAlert v-else-if="status === 'failed'" class="compaction-icon" :size="13" />
        <Minimize2 v-else class="compaction-icon" :size="13" />
        <span class="compaction-label">{{ statusLabel }}</span>
        <span v-if="reasonLabel" class="compaction-chip">{{ reasonLabel }}</span>
        <span v-if="status === 'completed' && meta.usageText" class="compaction-usage">
          {{ meta.usageText }}
        </span>
        <button
          v-if="hasSummary"
          class="compaction-toggle"
          type="button"
          :aria-expanded="expanded"
          @click="expanded = !expanded"
        >
          {{ expanded ? labels.hideSummary : labels.showSummary }}
          <ChevronRight class="compaction-chevron" :class="{ open: expanded }" :size="12" />
        </button>
      </div>
      <span class="compaction-line" />
    </div>
    <ChatPartText v-if="expanded && hasSummary" class="compaction-summary" :text="meta.summary || ''" />
    <p v-if="status === 'failed' && meta.error" class="compaction-error">{{ meta.error }}</p>
  </div>
</template>

<script setup lang="ts">
import { ChevronRight, LoaderCircle, Minimize2, TriangleAlert } from "lucide-vue-next";
import { computed, ref } from "vue";

import {
  DEFAULT_CHAT_COMPACTION_LABELS,
  type ChatCompactionLabels,
  type ChatCompactionMeta,
} from "../types";
import ChatPartText from "./ChatPartText.vue";

const props = withDefaults(
  defineProps<{
    compaction?: ChatCompactionMeta;
    text?: string;
    labels?: ChatCompactionLabels;
  }>(),
  {
    compaction: () => ({ status: "completed" }),
    text: "",
    labels: () => ({}),
  },
);

const expanded = ref(false);

const labels = computed(
  () =>
    ({
      ...DEFAULT_CHAT_COMPACTION_LABELS,
      ...(props.labels || {}),
    }) as Required<ChatCompactionLabels>,
);

const meta = computed<ChatCompactionMeta>(() => props.compaction || { status: "completed" });

const status = computed(() => meta.value.status);

const hasSummary = computed(() => status.value !== "failed" && Boolean(meta.value.summary));

const reasonLabel = computed(() => {
  const reason = (meta.value.reason || "").toLowerCase();
  if (!reason) return "";
  if (reason === "auto") return labels.value.reasonAuto;
  if (reason === "manual") return labels.value.reasonManual;
  return meta.value.reason || "";
});

const statusLabel = computed(() => {
  if (status.value === "running") return labels.value.running;
  if (status.value === "failed") {
    const errorType = (meta.value.errorType || "").toLowerCase();
    if (errorType === "aborted") return labels.value.cancelled;
    if (errorType === "compaction.interrupted") return labels.value.interrupted;
    return labels.value.failed;
  }
  return labels.value.completed;
});
</script>

<style scoped>
.compaction-item {
  margin: 0.55rem 0;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.compaction-divider {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  min-width: 0;
}

.compaction-line {
  flex: 1 1 auto;
  height: 1px;
  background: var(--color-border);
}

.compaction-item.status-failed .compaction-line {
  background: color-mix(in srgb, var(--color-danger, #d9534f) 40%, var(--color-border));
}

.compaction-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.34rem;
  min-width: 0;
  color: var(--color-text-secondary);
  font-size: 0.78rem;
  line-height: 1.25;
}

.compaction-icon {
  flex: 0 0 auto;
  color: color-mix(in srgb, var(--color-primary) 65%, var(--color-text-secondary));
}

.compaction-item.status-failed .compaction-icon {
  color: var(--color-danger, #d9534f);
}

.compaction-icon.spinning {
  animation: compaction-spin 1s linear infinite;
}

@keyframes compaction-spin {
  to {
    transform: rotate(360deg);
  }
}

.compaction-label {
  color: var(--color-text);
  white-space: nowrap;
}

.compaction-chip {
  padding: 0.02rem 0.32rem;
  border-radius: 999px;
  border: 1px solid var(--color-border);
  color: var(--color-text-secondary);
  font-size: 0.72rem;
  white-space: nowrap;
}

.compaction-usage {
  color: var(--color-text-secondary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.compaction-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.04rem 0.24rem;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: color-mix(in srgb, var(--color-primary) 70%, var(--color-text-secondary));
  font-size: 0.74rem;
  cursor: pointer;
  white-space: nowrap;
}

.compaction-toggle:hover {
  background: color-mix(in srgb, var(--color-primary) 8%, transparent);
}

.compaction-chevron {
  transition: transform 120ms ease;
}

.compaction-chevron.open {
  transform: rotate(90deg);
}

.compaction-summary {
  margin: 0;
  padding: 0.5rem 0.7rem;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: color-mix(in srgb, var(--color-text) 3%, transparent);
  max-height: 22rem;
  overflow-y: auto;
}

.compaction-error {
  margin: 0;
  padding: 0 0.2rem;
  color: var(--color-danger, #d9534f);
  font-size: 0.76rem;
  line-height: 1.35;
}
</style>
