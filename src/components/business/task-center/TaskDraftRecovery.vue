<script setup lang="ts">
import { computed, ref } from "vue";
import {
  draftProgressTitle,
  taskTypeLabels,
  type DraftView,
} from "../../../core/task-center";
import { taskAvailability } from "../../../core/task-availability";
const props = withDefaults(
  defineProps<{
    draft: DraftView;
    disabled?: boolean;
    refreshing?: boolean;
    allowEdit?: boolean;
  }>(),
  { disabled: false, refreshing: false, allowEdit: false },
);
const emit = defineEmits<{ refresh: []; edit: []; manual: [type: string] }>();
const selecting = ref(false);
const title = computed(() => draftProgressTitle(props.draft));
const question = computed(() =>
  !props.draft.diagnostic && props.draft.state === "EDITING"
    ? [...props.draft.messages]
        .reverse()
        .find((message) => message.role?.toUpperCase() === "ASSISTANT")
        ?.content || ""
    : "",
);
function choose(type: string) {
  if (props.disabled) return;
  selecting.value = false;
  emit("manual", type);
}
</script>
<template>
  <view class="client-card draft-recovery">
    <text class="client-title">{{ title }}</text>
    <text class="client-hint">{{
      draft.diagnostic
        ? "本次未生成可用建议，原要求与参考资料都已保留。可以补充后再整理，也可以自己选择资料处理类型。"
        : ["PENDING_TRIAGE", "TRIAGING"].includes(draft.state)
          ? "已收到要求与参考资料，但还没有制作任务。建议由制作端异步返回；等待期间可以修改，或自己选择资料处理类型继续配置。"
          : "对话尚未发布为制作任务。补充要求或选择资料处理类型后，再核对本次配置。"
    }}</text>
    <text v-if="question" class="recovery-question">{{ question }}</text>
    <view class="recovery-actions">
      <button
        class="client-action"
        :disabled="refreshing || disabled"
        @click="emit('refresh')"
      >
        刷新建议
      </button>
      <button
        v-if="allowEdit"
        class="client-action"
        :disabled="disabled"
        @click="emit('edit')"
      >
        修改要求和参考
      </button>
      <button
        class="client-action recovery-manual"
        :disabled="disabled"
        @click="selecting = true"
      >
        手动选择资料处理类型
      </button>
    </view>
    <up-popup
      :show="selecting"
      mode="bottom"
      :round="22"
      @close="selecting = false"
    >
      <view class="recovery-sheet">
        <view class="client-row"
          ><text class="client-title">选择本次资料处理类型</text
          ><button class="client-action" @click="selecting = false">
            关闭
          </button></view
        >
        <text class="client-hint"
          >会带入已保存的要求和参考资料。这里仅选择配置，不会自动发布；原对话记录保留。</text
        >
        <view class="recovery-types"
          ><button
            v-for="(label, type) in taskTypeLabels"
            :key="type"
            :disabled="disabled"
            @click="choose(String(type))"
          >
            <text>{{ label }}</text
            ><text
              v-if="!taskAvailability.forType(String(type)).available"
              class="recovery-badge"
              >待接入</text
            >
          </button></view
        >
      </view>
    </up-popup>
  </view>
</template>
<style scoped>
.recovery-question {
  display: block;
  white-space: pre-wrap;
  line-height: 1.8;
  font-size: 14px;
  margin-top: 12px;
  color: #544b64;
}
.recovery-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 9px;
  margin-top: 14px;
}
.recovery-actions > button {
  margin: 0;
  font-size: 12px;
}
.recovery-manual {
  background: #eee7fb;
  color: #8062b6;
}
.recovery-sheet {
  padding: 22px 20px calc(24px + env(safe-area-inset-bottom));
  max-width: 720px;
  margin: auto;
}
.recovery-types {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 9px;
  margin-top: 18px;
}
.recovery-types > button {
  margin: 0;
  padding: 12px 5px;
  border: 1px solid #eee8f6;
  border-radius: 12px;
  background: #faf8fe;
  font-size: 12px;
  line-height: 24px;
  color: #86739e;
}
.recovery-types > button::after {
  border: 0;
}
.recovery-badge {
  display: block;
  font-size: 10px;
  color: #a9916a;
}
</style>
