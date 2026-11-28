<template>
  <p class="unknown-part">{{ displayLabel }}</p>
</template>

<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{
  text?: string;
  partType?: string;
  raw?: unknown;
}>();

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readNonEmpty(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

const displayLabel = computed(() => {
  const direct = readNonEmpty(props.text);
  if (direct) return direct;

  const raw = asRecord(props.raw);
  const resolvedType = readNonEmpty(props.partType) || readNonEmpty(raw?.type);
  const detail =
    readNonEmpty(raw?.summary) ||
    readNonEmpty(raw?.title) ||
    readNonEmpty(raw?.name) ||
    readNonEmpty(raw?.agent) ||
    readNonEmpty(raw?.reason);

  if (resolvedType && detail) return `${resolvedType}: ${detail}`;
  if (resolvedType) return `[${resolvedType}]`;
  if (detail) return detail;
  return "Unsupported part";
});
</script>

<style scoped>
.unknown-part {
  margin: 0.25rem 0 0 0;
  color: var(--color-text-secondary);
  font-size: 0.8rem;
}
</style>
