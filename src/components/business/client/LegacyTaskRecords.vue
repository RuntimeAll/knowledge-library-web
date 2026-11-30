<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";
import KbPage from "../../ui/KbPage.vue";
import KbButton from "../../ui/KbButton.vue";
import TaskCenterSessionNotice from "../task-center/TaskCenterSessionNotice.vue";
import { useClientTasksStore } from "../../../stores/client-tasks";
import {
  clientModeLabels,
  clientStatusLabels,
} from "../../../core/client-task";
import { taskCenterEnabled } from "../../../core/task-center";
import { useTaskCenterSession } from "../../../adapters/platform/task-center-session";
import { ensureSession } from "../../../adapters/platform/auth";
import { go } from "../../../adapters/platform/navigation";

const props = withDefaults(
  defineProps<{ active: boolean; historical?: boolean }>(),
  { historical: false },
);
const client = useClientTasksStore(),
  useTaskCenter = taskCenterEnabled(),
  error = ref("");
const route = () =>
  props.historical ? "/pages/history/index" : "/pages/records/index";
let generation = 0;
function stop() {
  generation++;
}
const { sessionExpired, sessionOwner, enterSession, sessionError } =
  useTaskCenterSession(route, () => client.identity?.username || "", stop);
async function load(page = client.pageNum) {
  if (!props.active || (useTaskCenter && sessionExpired.value)) return;
  const request = ++generation;
  error.value = "";
  try {
    await client.loadPage(page);
  } catch (e) {
    if (request !== generation || !props.active) return;
    if (useTaskCenter && sessionError(e)) return;
    error.value = e instanceof Error ? e.message : "任务记录暂时不可读取";
  }
}
watch(
  () => props.active,
  (active) => {
    stop();
    if (!active) return;
    if (useTaskCenter ? !enterSession() : !ensureSession(route().slice(1)))
      return;
    client.restoreSession();
    void load(client.pageNum);
  },
  { immediate: true },
);
onBeforeUnmount(stop);
function date(value: number) {
  return new Date(value).toLocaleString();
}
</script>
<template>
  <KbPage
    :title="historical ? '之前的制作记录' : '制作记录'"
    :subtitle="`共 ${client.total} 个任务`"
    :compact="historical"
    :backable="historical"
    :back-to="historical ? '/pages/records/index' : undefined"
    ><template #action
      ><button
        class="client-action"
        :disabled="client.loading || (useTaskCenter && sessionExpired)"
        @click="load()"
      >
        刷新
      </button></template
    >
    <TaskCenterSessionNotice
      v-if="useTaskCenter && sessionExpired"
      :route="route()"
      :owner="sessionOwner"
    />
    <template v-else-if="active">
      <text v-if="historical" class="client-hint history-note"
        >之前的任务、制作要求和成品都保留在这里。</text
      >
      <text v-if="error" class="client-error">{{ error }}</text>
      <text v-if="client.loading" class="client-hint">正在读取任务……</text>
      <template v-else>
        <view
          v-for="task in client.rows"
          :key="task.id"
          class="client-card"
          @click="
            go(`/pages/record-detail/index?id=${encodeURIComponent(task.id)}`)
          "
          ><view class="client-row"
            ><text class="client-title">{{ task.displayTitle }}</text
            ><text class="client-status">{{
              clientStatusLabels[task.status] || task.status
            }}</text></view
          ><text class="client-hint"
            >{{ clientModeLabels[task.mode] }} · 第 {{ task.revision }} 版</text
          ><text class="client-hint">{{ date(task.updatedAt) }}</text></view
        >
      </template>
      <view
        v-if="!client.loading && !client.rows.length && !error"
        class="client-empty"
        >{{
          historical
            ? "还没有之前的制作记录"
            : "还没有制作任务，回到工作台开始这一次制作"
        }}</view
      >
      <view class="client-row pager"
        ><button
          class="client-action"
          :disabled="client.pageNum <= 1 || client.loading"
          @click="load(client.pageNum - 1)"
        >
          上一页</button
        ><text
          >{{ client.pageNum }} /
          {{ Math.max(1, Math.ceil(client.total / client.pageSize)) }}</text
        ><button
          class="client-action"
          :disabled="
            client.pageNum * client.pageSize >= client.total || client.loading
          "
          @click="load(client.pageNum + 1)"
        >
          下一页
        </button></view
      >
      <view class="new-task"
        ><KbButton
          :label="historical ? '返回当前制作记录' : '发布新任务'"
          secondary
          @click="
            go(historical ? '/pages/records/index' : '/pages/index/index')
          "
      /></view>
    </template>
  </KbPage>
</template>
<style scoped>
.history-note {
  margin: 0 0 20px;
}
.pager {
  margin: 24px 0;
  font-size: 12px;
  color: #a59caf;
}
.new-task {
  margin: 26px 0;
}
</style>
