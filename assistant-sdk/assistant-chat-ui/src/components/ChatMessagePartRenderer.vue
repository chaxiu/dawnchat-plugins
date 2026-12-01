<template>
  <ChatPartText v-if="item.type === 'text'" :text="item.text" />
  <ChatPartImage v-else-if="item.type === 'image' && item.image" :image="item.image" />
  <ChatPartTool
    v-else-if="item.type === 'tool'"
    :tool="item.tool"
    :status="item.status"
    :text="item.text"
    :display="item.toolDisplay"
    :tool-input-aria-label="toolInputAriaLabel"
    :tool-input-title="toolInputTitle"
    :tool-name-label="toolNameLabel"
    :tool-code-toggle-label="toolCodeToggleLabel"
    @file-open="(path) => emit('file-open', path)"
  />
  <ChatPartReasoning
    v-else-if="item.type === 'reasoning'"
    :text="item.text"
    :expanded="reasoningExpanded"
    @toggle="emit('toggle-reasoning')"
  />
  <ChatPartStep v-else-if="item.type === 'step'" :text="item.text" />
  <ChatPartCompaction
    v-else-if="item.type === 'compaction'"
    :compaction="item.compaction"
    :text="item.text"
    :labels="compactionLabels"
  />
  <ChatPartUnknown v-else :text="item.text" :part-type="item.partType" :raw="item.raw" />
</template>

<script setup lang="ts">
import type { ChatCompactionLabels, ChatRenderItem } from "../types";
import ChatPartCompaction from "./ChatPartCompaction.vue";
import ChatPartImage from "./ChatPartImage.vue";
import ChatPartReasoning from "./ChatPartReasoning.vue";
import ChatPartStep from "./ChatPartStep.vue";
import ChatPartText from "./ChatPartText.vue";
import ChatPartTool from "./ChatPartTool.vue";
import ChatPartUnknown from "./ChatPartUnknown.vue";

defineProps<{
  item: ChatRenderItem;
  reasoningExpanded: boolean;
  toolInputAriaLabel?: string;
  toolInputTitle?: string;
  toolNameLabel?: string;
  toolCodeToggleLabel?: string;
  compactionLabels?: ChatCompactionLabels;
}>();

const emit = defineEmits<{
  "toggle-reasoning": [];
  "file-open": [path: string];
}>();
</script>
