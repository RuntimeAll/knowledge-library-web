<script setup lang="ts">
import { computed, ref } from "vue";
import { onHide, onLoad, onShow, onUnload } from "@dcloudio/uni-app";
import TaskConfiguration from "../../components/business/client/TaskConfiguration.vue";
import KbPage from "../../components/ui/KbPage.vue";
import KbButton from "../../components/ui/KbButton.vue";
import TaskSpecForm from "../../components/business/task-center/TaskSpecForm.vue";
import PendingTaskCommand from "../../components/business/task-center/PendingTaskCommand.vue";
import {
  copySpec,
  taskCenterEnabled,
  taskSpecError,
  taskTypeLabels,
  type TaskDetail,
  type TaskSpec,
} from "../../core/task-center";
import { useTaskCenterStore } from "../../stores/task-center";
import { useTaskCenterSession } from "../../adapters/platform/task-center-session";
import TaskCenterSessionNotice from "../../components/business/task-center/TaskCenterSessionNotice.vue";
import TaskAvailabilityNotice from "../../components/business/task-center/TaskAvailabilityNotice.vue";
import { taskAvailability } from "../../core/task-availability";
import { go, notify } from "../../adapters/platform/navigation";
const center = useTaskCenterStore(),
  error = ref(""),
  uploading = ref(false),
  feedback = ref("");
const taskId = ref(""),
  action = ref(""),
  base = ref<TaskDetail | null>(null),
  initialized = ref(false);
const active = ref(false),
  useTaskCenter = taskCenterEnabled();
onHide(() => {
  active.value = false;
});
onUnload(() => {
  active.value = false;
});
const title = computed(() =>
  action.value === "rework"
    ? "回调重做"
    : action.value === "reassign"
      ? "手动重派"
      : taskTypeLabels[center.spec.taskType] || "制作规格卡",
);
const locked = computed(
  () => center.busy || !!center.pending || uploading.value,
);
const availability = computed(() =>
  taskAvailability.forType(center.spec.taskType),
);
const pageRoute = computed(() =>
  taskId.value && action.value
    ? `/pages/task-center/compose?task=${encodeURIComponent(taskId.value)}&action=${action.value}`
    : "/pages/task-center/compose",
);
const { sessionExpired, sessionOwner, enterSession, sessionError } =
  useTaskCenterSession(
    () => pageRoute.value,
    () => center.owner,
  );
onLoad((query) => {
  taskId.value = String(query?.task || "");
  action.value = String(query?.action || "");
});
onShow(async () => {
  active.value = true;
  if (useTaskCenter && !action.value) return;
  if (!enterSession()) return;
  center.syncSession();
  if (!taskId.value || initialized.value) return;
  try {
    const task = await center.loadDetail(taskId.value);
    if (action.value === "rework" && task.state !== "AWAITING_CONFIRMATION")
      throw new Error("只有待确认的当前结果可以回调，请返回任务刷新");
    if (action.value === "reassign" && task.state !== "TERMINATED")
      throw new Error("只有已终止任务可以重派");
    base.value = task;
    if (!center.pending) {
      center.spec = copySpec(task.specSnapshot);
      center.sourceDraft = null;
      center.persist();
    }
    initialized.value = true;
  } catch (e) {
    if (!sessionError(e))
      error.value = e instanceof Error ? e.message : "原任务暂时无法读取";
  }
});
function update(spec: TaskSpec) {
  center.spec = spec;
  center.persist();
}
async function submit() {
  if (locked.value || !availability.value.available) return;
  error.value = "";
  try {
    const invalid = taskSpecError(center.spec);
    if (invalid) throw new Error(invalid);
    let receipt;
    if (base.value && action.value === "rework") {
      const result = base.value.currentResult;
      if (!result || !feedback.value.trim())
        throw new Error("请填写这次希望修改的内容");
      receipt = await center.command(base.value, "rework", {
        basedOnResultId: result.resultId,
        resultVersion: result.resultVersion,
        manifestHash: result.manifestHash,
        nextSpec: copySpec(center.spec),
        feedbackIds: [],
        feedbackText: feedback.value.trim(),
      });
    } else if (base.value && action.value === "reassign") {
      receipt = await center.command(base.value, "reassign", {
        reason: feedback.value.trim() || "按本次确认的规格手动重派",
        spec: copySpec(center.spec),
      });
    } else receipt = await center.submit();
    go(`/pages/task-center/task?id=${receipt.newTaskId || receipt.taskId}`);
  } catch (e) {
    if (!sessionError(e))
      error.value = e instanceof Error ? e.message : "提交未完成";
  }
}
</script>
<template>
  <TaskConfiguration v-if="useTaskCenter && !action" :active="active" />
  <KbPage
    v-else
    :title="title"
    :subtitle="
      action === 'rework'
        ? '保留旧成品，按本次规格重新制作'
        : action === 'reassign'
          ? '新建任务，原终止记录保留'
          : '确认规格后发布；执行完成后由你验收'
    "
    backable
    compact
  >
    <TaskCenterSessionNotice
      v-if="sessionExpired"
      :route="pageRoute"
      :owner="sessionOwner"
    />
    <template v-else>
      <PendingTaskCommand @session-expired="sessionError" />
      <text v-if="error" class="client-error">{{ error }}</text>
      <TaskAvailabilityNotice :task-type="center.spec.taskType" />
      <view v-if="base || !taskId" class="client-card"
        ><TaskSpecForm
          :model-value="center.spec"
          :disabled="center.busy || !!center.pending"
          :active="active"
          @update:model-value="update"
          @uploading="uploading = $event"
          @session-expired="sessionError"
      /></view>
      <view v-if="action" class="client-card"
        ><text class="client-label tc-first">{{
          action === "rework" ? "修改意见" : "重派说明（选填）"
        }}</text
        ><textarea
          v-model="feedback"
          class="client-textarea"
          maxlength="4000"
          :disabled="locked"
          placeholder="说明这次需要怎么调整……"
        /><text class="client-hint"
          >旧要求和旧成品保留，本次确认的完整规格会保存为新快照。</text
        ></view
      >
      <view class="tc-submit"
        ><KbButton
          :label="
            action === 'rework'
              ? '确认规格，回调重做'
              : action === 'reassign'
                ? '确认规格，新建重派任务'
                : '确认规格，发布任务'
          "
          :loading="center.busy"
          :disabled="locked || !availability.available || (!!taskId && !base)"
          @click="submit" /><view class="tc-save"
          ><KbButton
            label="保存本机草稿"
            secondary
            :disabled="locked"
            @click="
              center.persist();
              notify('草稿已保存在本机');
            " /></view
      ></view>
    </template>
  </KbPage>
</template>
<style scoped>
.tc-first {
  margin-top: 0;
}
.tc-submit {
  margin: 20px 0;
}
.tc-save {
  margin-top: 12px;
}
</style>
