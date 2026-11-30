<script setup lang="ts">
import { computed } from "vue";
import type { ContinuationDraft, TaskDetail } from "../../../core/task-center";
import TaskAttachments from "./TaskAttachments.vue";
import KbButton from "../../ui/KbButton.vue";
import TaskAvailabilityNotice from "./TaskAvailabilityNotice.vue";
import { taskAvailability } from "../../../core/task-availability";
const props = defineProps<{
  task: TaskDetail;
  modelValue: ContinuationDraft;
  disabled?: boolean;
  loading?: boolean;
}>();
const emit = defineEmits<{
  "update:modelValue": [value: ContinuationDraft];
  uploading: [value: boolean];
  submit: [];
}>();
const ready = computed(
  () =>
    !!props.modelValue.supplement.trim() ||
    !!props.modelValue.attachments.length,
);
const availability = computed(() =>
  taskAvailability.forType(props.task.specSnapshot.taskType),
);
function text(e: Event) {
  const event = e as Event & {
    detail?: { value?: string };
    target: EventTarget & { value?: string };
  };
  emit("update:modelValue", {
    ...props.modelValue,
    supplement: event.detail?.value ?? event.target?.value ?? "",
  });
}
</script>
<template>
  <view class="client-card continuation">
    <text class="client-title">继续制作</text>
    <text class="client-hint"
      >沿用这次要求、参考资料和历史成品，补充接下来要做的内容即可。</text
    >
    <TaskAvailabilityNotice :task-type="task.specSnapshot.taskType" />
    <text class="client-label">补充要求</text>
    <textarea
      :value="modelValue.supplement"
      class="client-textarea"
      :disabled="disabled"
      maxlength="4000"
      placeholder="例如：沿用上一版排版，再做5次不同练习；第2题多留一点书写空间……"
      @input="text"
    />
    <TaskAttachments
      :model-value="modelValue.attachments"
      label="本次新增参考"
      :disabled="disabled"
      @update:model-value="
        emit('update:modelValue', { ...modelValue, attachments: $event })
      "
      @uploading="emit('uploading', $event)"
    />
    <text v-if="availability.available" class="client-hint">{{
      task.state === "RUNNING"
        ? "本轮继续按已提交要求制作；补充内容排入下一轮。"
        : "提交后进入下一轮队列，历史成品继续保留。"
    }}</text>
    <view class="continue-action"
      ><KbButton
        label="提交下一轮，继续排队"
        :loading="loading"
        :disabled="disabled || !ready || !availability.available"
        @click="availability.available && emit('submit')"
    /></view>
  </view>
</template>
<style scoped>
.continue-action {
  margin-top: 18px;
}
.continuation .client-textarea {
  height: 118px;
}
</style>
