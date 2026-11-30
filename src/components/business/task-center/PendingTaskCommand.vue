<script setup lang="ts">
import { computed, ref } from "vue";
import KbButton from "../../ui/KbButton.vue";
import { useTaskCenterStore } from "../../../stores/task-center";
import { isTaskCenterSessionError } from "../../../adapters/platform/task-center-navigation";
import { go } from "../../../adapters/platform/navigation";
import { taskAvailability } from "../../../core/task-availability";
const center = useTaskCenterStore(),
  error = ref("");
const availability = computed(() =>
  center.pending
    ? taskAvailability.forCommand(
        center.pending,
        center.pending.taskId
          ? center.details[center.pending.taskId]?.specSnapshot.taskType
          : "",
      )
    : null,
);
const emit = defineEmits<{
  resolved: [];
  "session-expired": [error: unknown];
}>();
async function resolve(replay: boolean) {
  if (replay && availability.value && !availability.value.available) return;
  error.value = "";
  try {
    const receipt = await (replay
      ? center.replayPending()
      : center.findPending());
    emit("resolved");
    if ("newTaskId" in receipt && receipt.newTaskId)
      go(`/pages/task-center/task?id=${receipt.newTaskId}`);
    else if ("taskId" in receipt && receipt.taskId)
      go(`/pages/task-center/task?id=${receipt.taskId}`);
    else if ("draftId" in receipt && receipt.draftId)
      go(
        receipt.state === "EDITING" && !receipt.messages.length
          ? "/pages/index/index"
          : `/pages/configure/index?draft=${receipt.draftId}`,
      );
  } catch (e) {
    if (isTaskCenterSessionError(e)) emit("session-expired", e);
    error.value = e instanceof Error ? e.message : "暂未查到结果";
  }
}
</script>
<template>
  <view v-if="center.pending" class="client-card pending-command">
    <text class="client-title">上一次请求的结果待核对</text
    ><text class="client-hint"
      >已保留原请求和操作键。先查回结果；确认尚未收到时，可手动原样补交。</text
    >
    <text v-if="error" class="client-error">{{ error }}</text>
    <text v-if="availability && !availability.available" class="client-hint"
      >{{ availability.message }} 仍可查回原请求的结果。</text
    >
    <view class="client-buttons"
      ><view
        ><KbButton
          label="查回本次请求"
          secondary
          :loading="center.busy"
          @click="resolve(false)" /></view
      ><view
        ><KbButton
          label="原样补交"
          secondary
          :disabled="center.busy || (!!availability && !availability.available)"
          @click="resolve(true)" /></view
    ></view>
  </view>
</template>
<style scoped>
.pending-command {
  background: #f8f5ff;
  border-color: #dcd4f0;
}
</style>
