<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import KbPage from "../../ui/KbPage.vue";
import PendingTaskCommand from "../task-center/PendingTaskCommand.vue";
import TaskCenterSessionNotice from "../task-center/TaskCenterSessionNotice.vue";
import { taskStateLabels, taskTypeLabels } from "../../../core/task-center";
import { useTaskCenterStore } from "../../../stores/task-center";
import { useTaskCenterSession } from "../../../adapters/platform/task-center-session";
import { go } from "../../../adapters/platform/navigation";
const props = defineProps<{ active: boolean }>();
const center = useTaskCenterStore(),
  error = ref(""),
  filter = ref("");
const states = [
  { value: "", label: "全部" },
  ...Object.entries(taskStateLabels).map(([value, label]) => ({
    value,
    label,
  })),
];
const rows = computed(() =>
  center.stateFilter === filter.value ? center.rows : [],
);
const total = computed(() =>
  center.stateFilter === filter.value ? center.total : 0,
);
const pages = computed(() => Math.max(1, Math.ceil(total.value / 10)));
let generation = 0,
  timer: ReturnType<typeof setTimeout> | undefined;
function stop() {
  generation++;
  if (timer) clearTimeout(timer);
  timer = undefined;
}
const { sessionExpired, sessionOwner, enterSession, sessionError } =
  useTaskCenterSession(
    () => "/pages/records/index",
    () => center.owner,
    stop,
  );
async function load(page = center.pageNum, state = filter.value) {
  if (!props.active || sessionExpired.value) return;
  const request = ++generation;
  if (timer) clearTimeout(timer);
  filter.value = state;
  error.value = "";
  try {
    await center.loadPage(page, state);
  } catch (e) {
    if (request === generation && !sessionError(e))
      error.value = e instanceof Error ? e.message : "任务记录暂时无法读取";
  } finally {
    if (
      request === generation &&
      props.active &&
      !sessionExpired.value &&
      rows.value.some((task) => ["PENDING", "RUNNING"].includes(task.state))
    )
      timer = setTimeout(load, 6000);
  }
}
watch(
  () => props.active,
  (active) => {
    stop();
    if (!active || !enterSession()) return;
    center.syncSession();
    filter.value = center.stateFilter;
    void load(center.pageNum, filter.value);
  },
  { immediate: true },
);
onBeforeUnmount(stop);
function date(value: number) {
  return new Date(value).toLocaleString();
}
</script>
<template>
  <KbPage title="制作记录" :subtitle="`共 ${total} 个任务`" compact>
    <template #action
      ><button
        class="client-action"
        :disabled="center.loading || sessionExpired"
        @click="load()"
      >
        刷新
      </button></template
    >
    <TaskCenterSessionNotice
      v-if="sessionExpired"
      route="/pages/records/index"
      :owner="sessionOwner"
    />
    <template v-else>
      <PendingTaskCommand @resolved="load" @session-expired="sessionError" />
      <scroll-view scroll-x class="records-filter-scroll"
        ><view class="records-filters"
          ><button
            v-for="state in states"
            :key="state.value"
            :class="{ selected: filter === state.value }"
            @click="load(1, state.value)"
          >
            {{ state.label }}
          </button></view
        ></scroll-view
      >
      <text v-if="error" class="client-error">{{ error }}</text
      ><text v-if="center.loading" class="client-hint">正在读取任务……</text>
      <template v-if="!center.loading"
        ><view
          v-for="task in rows"
          :key="task.taskId"
          class="client-card records-task"
          @click="go(`/pages/task-center/task?id=${task.taskId}`)"
          ><view class="client-row"
            ><text class="client-title">{{ task.displayTitle }}</text
            ><text class="client-status" :class="`state-${task.state}`">{{
              taskStateLabels[task.state]
            }}</text></view
          ><text class="client-hint"
            >{{ taskTypeLabels[task.taskType || ""] || "制作任务" }} · 第{{
              task.revision
            }}轮制作{{ task.queuedContinuation ? " · 下一轮已排队" : "" }}</text
          ><text v-if="task.stageMessage" class="client-hint">{{
            task.stageMessage
          }}</text
          ><text class="records-date">{{ date(task.updatedAt) }}</text></view
        ></template
      >
      <view
        v-if="!center.loading && !rows.length && !error"
        class="client-empty"
        >{{
          filter
            ? "这个状态还没有制作任务"
            : "还没有制作任务，回到工作台写下这次要求吧"
        }}</view
      >
      <view v-if="total" class="client-row records-pager"
        ><button
          class="client-action"
          :disabled="center.loading || center.pageNum <= 1"
          @click="load(center.pageNum - 1)"
        >
          上一页</button
        ><text>{{ center.pageNum }} / {{ pages }}</text
        ><button
          class="client-action"
          :disabled="center.loading || center.pageNum >= pages"
          @click="load(center.pageNum + 1)"
        >
          下一页
        </button></view
      >
      <button class="records-history" @click="go('/pages/history/index')">
        查看之前的制作记录
      </button>
      <button class="records-new" @click="go('/pages/index/index')">
        回到工作台，开始制作
      </button>
    </template>
  </KbPage>
</template>
<style scoped>
.records-filter-scroll {
  margin: 0 0 16px;
  white-space: nowrap;
}
.records-filters {
  display: inline-flex;
  gap: 8px;
  padding: 2px 0;
}
.records-filters > button {
  display: inline-block;
  flex-shrink: 0;
  margin: 0;
  padding: 8px 14px;
  line-height: 24px;
  font-size: 12px;
  background: white;
  color: #a194b2;
  border-radius: 11px;
  border: 1px solid #eee7f5;
}
.records-filters > button::after,
.records-history::after,
.records-new::after {
  border: 0;
}
.records-filters > button.selected {
  background: #eee7fb;
  color: #8767b9;
  border-color: #d9cceb;
}
.records-task {
  padding: 17px;
  cursor: pointer;
}
.records-task .client-title {
  min-width: 0;
  flex: 1;
  font-size: 14px;
}
.records-task .client-hint {
  font-size: 11px;
  margin-top: 6px;
}
.records-date {
  display: block;
  font-size: 10px;
  color: #b6abc2;
  margin-top: 9px;
}
.state-AWAITING_CONFIRMATION,
.state-COMPLETED {
  background: #e9f5ef;
  color: #568e79;
}
.state-TERMINATED {
  background: #f5eded;
  color: #a56a70;
}
.records-pager {
  margin: 24px 0;
  font-size: 12px;
  color: #a59caf;
}
.records-new {
  font-size: 12px;
  line-height: 35px;
  color: #a38bbb;
  background: none;
  margin: 15px auto;
}
.records-history {
  margin: 24px 0 10px;
  padding: 10px 16px;
  border: 1px solid #ded5ed;
  border-radius: 12px;
  color: #8767b9;
  background: #fff;
  font-size: 13px;
  line-height: 24px;
}
</style>
