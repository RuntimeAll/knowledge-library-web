<script setup lang="ts">
import { ref } from "vue";
import { onShow } from "@dcloudio/uni-app";
import KbPage from "../../components/ui/KbPage.vue";
import KbButton from "../../components/ui/KbButton.vue";
import KbSelect from "../../components/ui/KbSelect.vue";
import PendingTaskCommand from "../../components/business/task-center/PendingTaskCommand.vue";
import { useTaskCenterStore } from "../../stores/task-center";
import { useClientTasksStore } from "../../stores/client-tasks";
import {
  taskCenterEnabled,
  taskStateLabels,
  taskTypeLabels,
} from "../../core/task-center";
import { useTaskCenterSession } from "../../adapters/platform/task-center-session";
import TaskCenterSessionNotice from "../../components/business/task-center/TaskCenterSessionNotice.vue";
import { go } from "../../adapters/platform/navigation";
const center = useTaskCenterStore(),
  client = useClientTasksStore(),
  error = ref("");
const useTaskCenter = taskCenterEnabled();
const modes = [
  {
    type: "PRACTICE",
    icon: "file-text",
    description: "同样的要求，多次不同练习",
  },
  { type: "VARIANT", icon: "plus-circle", description: "按母题逐组制作变式" },
  { type: "INTAKE", icon: "folder", description: "整理原件，保存处理回执" },
  {
    type: "ERROR_COLLECTION",
    icon: "edit-pen",
    description: "收集整道错题，归组整理",
  },
];
const stateOptions = [
  { value: "", label: "全部状态" },
  ...Object.entries(taskStateLabels).map(([value, label]) => ({
    value,
    label,
  })),
];
const pageRoute = "/pages/task-center/index";
const { sessionExpired, sessionOwner, enterSession, sessionError } =
  useTaskCenterSession(
    () => pageRoute,
    () => center.owner,
  );
onShow(async () => {
  if (useTaskCenter) {
    go("/pages/index/index");
    return;
  }
  if (!enterSession()) return;
  center.syncSession();
  await load();
});
async function load(page = center.pageNum, filter = center.stateFilter) {
  if (sessionExpired.value) return;
  error.value = "";
  const results = await Promise.allSettled([
    center.loadSkills(),
    center.loadPage(page, filter),
  ]);
  const failed = results.find((r) => r.status === "rejected");
  if (failed?.status === "rejected" && !sessionError(failed.reason))
    error.value =
      failed.reason instanceof Error
        ? failed.reason.message
        : "任务暂时无法读取";
}
function start(type: string) {
  try {
    center.startSpec(type);
    go("/pages/task-center/compose");
  } catch (e) {
    error.value = e instanceof Error ? e.message : "请先核对上次请求";
  }
}
function logout() {
  client.logout();
  center.syncSession();
  uni.reLaunch({ url: "/pages/login/index" });
}
</script>
<template>
  <KbPage v-if="!useTaskCenter" title="任务发布台" eyebrow="教学资料空间">
    <template #action
      ><button class="client-action" @click="logout">退出</button></template
    >
    <TaskCenterSessionNotice
      v-if="sessionExpired"
      :route="pageRoute"
      :owner="sessionOwner"
    />
    <template v-else>
      <view class="tc-intro"
        ><text class="tc-hero"
          >把要求交给 Mac，<text>成品在这里确认。</text></text
        ><text class="client-hint"
          >选择一个功能，或先聊聊这次想做什么。</text
        ></view
      >
      <PendingTaskCommand @resolved="load(1)" @session-expired="sessionError" />
      <view class="client-card tc-scope">
        <text class="client-title">当前本地验证范围</text>
        <text class="client-hint"
          >先验证临时文档任务。以下四类教学任务可以发布，正式制作需等待对应能力接入；带原件的任务还需要原件识别能力。</text
        >
      </view>
      <view class="tc-modes"
        ><button
          v-for="mode in modes"
          :key="mode.type"
          class="tc-mode"
          :disabled="center.busy || !!center.pending"
          @click="start(mode.type)"
        >
          <up-icon :name="mode.icon" size="25" color="#8670c7" /><text
            class="client-title"
            >{{ taskTypeLabels[mode.type] }}</text
          ><text class="client-hint">{{ mode.description }}</text>
          <text class="tc-capability">正式制作待接入</text>
        </button></view
      >
      <view class="client-card tc-chat"
        ><text class="client-title">还没选好功能？</text
        ><text class="client-hint"
          >先对话，Mac Agent 会给出规格建议；你确认后才发布制作任务。</text
        ><view class="tc-gap"
          ><KbButton
            label="聊聊制作要求"
            secondary
            :disabled="center.busy || !!center.pending"
            @click="go('/pages/task-center/conversation')"
        /></view>
        <view class="tc-gap"
          ><KbButton
            label="直接填写临时任务"
            secondary
            :disabled="center.busy || !!center.pending"
            @click="start('ADHOC')"
        /></view>
      </view>
      <view class="client-row tc-list-head"
        ><text class="client-title">我的任务</text
        ><button
          class="client-action"
          :disabled="center.loading"
          @click="load()"
        >
          刷新
        </button></view
      >
      <view class="tc-filter"
        ><KbSelect
          :model-value="center.stateFilter"
          :options="stateOptions"
          control-label="任务状态筛选"
          variant="field"
          @update:model-value="load(1, $event)"
      /></view>
      <text v-if="error" class="client-error">{{ error }}</text>
      <text v-if="center.loading" class="client-hint">正在读取任务……</text>
      <view
        v-for="task in center.rows"
        :key="task.taskId"
        class="client-card tc-task"
        @click="go(`/pages/task-center/task?id=${task.taskId}`)"
        ><view class="client-row"
          ><text class="client-title">{{ task.displayTitle }}</text
          ><text class="client-status" :class="`tc-status-${task.state}`">{{
            taskStateLabels[task.state] || task.state
          }}</text></view
        ><text class="client-hint"
          >第 {{ task.revision }} 次规格 ·
          {{ task.attemptNo ? `执行 ${task.attemptNo}` : "已有成品记录" }}</text
        ><text v-if="task.stageMessage" class="client-hint">{{
          task.stageMessage
        }}</text></view
      >
      <view
        v-if="!center.loading && !error && !center.rows.length"
        class="client-empty"
        >这个范围还没有任务，从上方发布第一次制作吧。</view
      >
      <view v-if="center.total" class="tc-pagination"
        ><button
          class="client-action"
          :disabled="center.pageNum <= 1 || center.loading"
          @click="load(center.pageNum - 1)"
        >
          上一页</button
        ><text
          >{{ center.pageNum }} /
          {{ Math.max(1, Math.ceil(center.total / 10)) }} · 共
          {{ center.total }} 项</text
        ><button
          class="client-action"
          :disabled="center.pageNum * 10 >= center.total || center.loading"
          @click="load(center.pageNum + 1)"
        >
          下一页
        </button></view
      >
    </template>
  </KbPage>
</template>
<style scoped>
.tc-intro {
  margin: 4px 3px 22px;
}
.tc-hero {
  display: block;
  font-size: 27px;
  font-weight: 700;
  line-height: 1.6;
  color: #33354e;
}
.tc-hero > text {
  display: block;
  color: #7963c9;
}
.tc-modes {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-bottom: 16px;
}
.tc-mode {
  padding: 20px 15px;
  margin: 0;
  border-radius: 18px;
  background: white;
  text-align: left;
  border: 1px solid #eee9f5;
  line-height: 1.6;
}
.tc-mode::after {
  border: 0;
}
.tc-mode .client-title {
  font-size: 15px;
  margin-top: 10px;
}
.tc-mode .client-hint {
  font-size: 11px;
  margin-top: 4px;
}
.tc-scope {
  background: #faf8f0;
  border-color: #eee7cf;
}
.tc-capability {
  display: block;
  margin-top: 8px;
  font-size: 10px;
  color: #a18e61;
}
.tc-chat {
  background: #f0ebfb;
  border-color: #e7dff5;
}
.tc-gap {
  margin-top: 16px;
}
.tc-list-head {
  margin: 26px 0 14px;
}
.tc-filter {
  margin-bottom: 14px;
  max-width: 210px;
}
.tc-task {
  cursor: pointer;
}
.tc-status-AWAITING_CONFIRMATION {
  background: #e9f5ef;
  color: #4a8d75;
}
.tc-status-TERMINATED {
  background: #f5eded;
  color: #a56a70;
}
.tc-pagination {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  align-items: center;
  font-size: 11px;
  color: #9289a3;
  margin: 20px 0;
}
.tc-pagination .client-action {
  padding: 5px 10px;
}
</style>
