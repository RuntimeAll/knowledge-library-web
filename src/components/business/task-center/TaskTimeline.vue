<script setup lang="ts">
import { ref, watch, onUnmounted } from "vue";
import { taskCenterApi } from "../../../adapters/client/task-center";
import { readClientSession } from "../../../adapters/client/session";
import { isTaskCenterSessionError } from "../../../adapters/platform/task-center-navigation";
import type { TaskAction } from "../../../core/task-center";
const props = defineProps<{ taskId: string; rowVersion: string }>();
const emit = defineEmits<{ "session-expired": [error: unknown] }>();
const rows = ref<TaskAction[]>([]),
  page = ref(1),
  total = ref(0),
  loading = ref(false),
  error = ref("");
let generation = 0;
const labels: Record<string, string> = {
  SUBMITTED: "任务已提交",
  CLAIMED: "Mac 已领取",
  STARTED: "开始执行",
  PROGRESS: "进度更新",
  RESULT_RETURNED: "成品已回传",
  RESULT_READY: "成品已回传",
  CONFIRMED: "已确认完成",
  REWORKED: "已回调重做",
  INPUT_RESOLVED: "本轮要求已锁定",
  CONTINUATION_QUEUED: "下一轮已排队",
  CONTINUATION_ACTIVATED: "下一轮等待领取",
  CONTINUED: "已继续制作",
  CONTINUED_FROM: "已沿用上一轮历史",
  FEEDBACK: "修改意见",
  TERMINATED: "任务已终止",
  REASSIGNED: "已手动重派",
  FAILED: "执行未完成",
};
function message(action: TaskAction): string {
  const detail = action.detail || {};
  for (const key of ["supplement", "text", "feedbackText", "message", "reason"])
    if (typeof detail[key] === "string") return detail[key] as string;
  return "";
}
async function load(value = 1) {
  const request = ++generation,
    token = readClientSession()?.token;
  loading.value = true;
  error.value = "";
  try {
    const result = await taskCenterApi.events(props.taskId, value);
    if (generation !== request || readClientSession()?.token !== token) return;
    rows.value = result.rows;
    total.value = result.total;
    page.value = result.pageNum;
  } catch (e) {
    if (isTaskCenterSessionError(e)) emit("session-expired", e);
    if (generation === request)
      error.value = e instanceof Error ? e.message : "记录暂不可读取";
  } finally {
    if (generation === request) loading.value = false;
  }
}
watch(
  () => [props.taskId, props.rowVersion],
  () => {
    rows.value = [];
    total.value = 0;
    void load();
  },
  { immediate: true },
);
onUnmounted(() => generation++);
</script>
<template>
  <view class="client-card">
    <text class="client-title">任务记录</text>
    <text v-if="error" class="client-error">{{ error }}</text>
    <text v-if="!loading && !error && !rows.length" class="client-hint"
      >暂未产生记录</text
    >
    <view v-for="action in rows" :key="action.actionId" class="tc-event">
      <view class="client-row"
        ><text class="tc-label">{{ labels[action.action] || "任务记录" }}</text
        ><text class="tc-date">{{
          new Date(action.createdAt).toLocaleString()
        }}</text></view
      >
      <text v-if="message(action)" class="client-hint">{{
        message(action)
      }}</text>
    </view>
    <view v-if="total > 10" class="client-row">
      <button
        class="client-action"
        :disabled="loading || page <= 1"
        @click="load(page - 1)"
      >
        上一页
      </button>
      <text class="client-hint">{{ page }} / {{ Math.ceil(total / 10) }}</text>
      <button
        class="client-action"
        :disabled="loading || page * 10 >= total"
        @click="load(page + 1)"
      >
        下一页
      </button>
    </view>
  </view>
</template>
<style scoped>
.tc-event {
  padding: 14px 0;
  border-bottom: 1px solid #f0edf7;
}
.tc-label {
  font-size: 14px;
  color: #514a6c;
}
.tc-date {
  font-size: 11px;
  color: #9d94b1;
}
</style>
