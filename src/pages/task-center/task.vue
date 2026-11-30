<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad, onShow, onHide, onUnload } from "@dcloudio/uni-app";
import KbPage from "../../components/ui/KbPage.vue";
import KbButton from "../../components/ui/KbButton.vue";
import PendingTaskCommand from "../../components/business/task-center/PendingTaskCommand.vue";
import TaskTimeline from "../../components/business/task-center/TaskTimeline.vue";
import TaskContinuation from "../../components/business/task-center/TaskContinuation.vue";
import TaskRoundHistory from "../../components/business/task-center/TaskRoundHistory.vue";
import TaskResultFiles from "../../components/business/task-center/TaskResultFiles.vue";
import { useTaskCenterStore } from "../../stores/task-center";
import { taskCenterApi } from "../../adapters/client/task-center";
import { readClientSession } from "../../adapters/client/session";
import {
  isCurrentResult,
  taskStateLabels,
  taskTypeLabels,
  taskSpecSummary,
  type ContinuationDraft,
  taskCheckLabel,
  taskCheckStatusLabel,
  type TaskResult,
} from "../../core/task-center";
import { useTaskCenterSession } from "../../adapters/platform/task-center-session";
import TaskCenterSessionNotice from "../../components/business/task-center/TaskCenterSessionNotice.vue";
import { go, notify } from "../../adapters/platform/navigation";
const center = useTaskCenterStore(),
  taskId = ref(""),
  error = ref(""),
  reading = ref(false),
  stopReason = ref("");
const selectedId = ref(""),
  historical = ref<TaskResult | null>(null),
  versions = ref<TaskResult[]>([]),
  versionsTotal = ref(0),
  versionsPage = ref(1);
const files = ref<{ stop: () => void }>(),
  showTerminate = ref(false),
  showContinuation = ref(false),
  uploading = ref(false),
  showVersions = ref(false);
const task = computed(() => center.details[taskId.value]);
const result = computed(() =>
  selectedId.value ? historical.value : task.value?.currentResult || null,
);
const visibleChecks = computed(() => {
  const checks = result.value?.manifest.selfCheck.checks || [];
  const roles = result.value?.manifest.files.map((f) => f.role) || [];
  return checks.filter(
    (c) =>
      c.status !== "NOT_CHECKED" ||
      (c.key === "student-dom-excludes-answers"
        ? roles.includes("STUDENT")
        : c.key === "teacher-answer-red"
          ? roles.some((r) => ["TEACHER", "ANSWER"].includes(r))
          : true),
  );
});
const mayConfirm = computed(
  () =>
    !!task.value && !!result.value && isCurrentResult(task.value, result.value),
);
const busy = computed(() => center.busy || !!center.pending || uploading.value);
const continuation = computed(() => center.continuationDraft(taskId.value));
const descriptions = {
  PENDING: "要求已提交，等待领取。稍后可在记录中查看进度。",
  RUNNING: "正在按本轮已提交的要求制作。补充要求后，可以直接排入下一轮。",
  AWAITING_CONFIRMATION:
    "先预览成品，再确认是否符合要求。需要补充时，直接提交下一轮制作。",
  COMPLETED: "当前成品与确认记录继续保留，可以沿用已有历史继续制作。",
  TERMINATED:
    "这次制作已终止，原要求、成品和记录保留。继续制作会沿用这些历史。",
};
function updateContinuation(value: ContinuationDraft) {
  center.continuations[taskId.value] = value;
  center.persist();
}
async function continueTask() {
  if (!task.value || busy.value) return;
  error.value = "";
  try {
    const receipt = await center.continueTask(task.value);
    showContinuation.value = false;
    selectedId.value = "";
    historical.value = null;
    if (receipt.newTaskId)
      go(`/pages/task-center/task?id=${receipt.newTaskId}`);
    else await refresh(true);
    notify("下一轮已排队");
  } catch (e) {
    if (!sessionError(e))
      error.value =
        e instanceof Error ? e.message : "提交未完成，请按原操作查回";
  }
}
const checkLabels: Record<string, string> = {
  PASSED: "自检通过",
  FAILED: "自检有未通过项",
  NOT_CHECKED: "部分检查尚未执行",
  NOT_REPORTED: "无历史自检记录",
};
let refreshCycle = 0;
let timer: ReturnType<typeof setTimeout> | undefined,
  active = false,
  resultRequest = 0,
  versionsRequest = 0,
  knownResult = "";
const pageRoute = computed(
  () =>
    `/pages/task-center/task?id=${encodeURIComponent(taskId.value)}${selectedId.value ? `&result=${encodeURIComponent(selectedId.value)}` : ""}`,
);
const { sessionExpired, sessionOwner, enterSession, sessionError } =
  useTaskCenterSession(
    () => pageRoute.value,
    () => center.owner,
    stop,
  );
onLoad((query) => {
  taskId.value = String(query?.id || "");
  selectedId.value = String(query?.result || "");
});
onShow(async () => {
  if (!enterSession()) return;
  center.syncSession();
  active = true;
  if (taskId.value) await refresh();
});
function stop() {
  active = false;
  refreshCycle++;
  reading.value = false;
  versionsRequest++;
  if (timer) clearTimeout(timer);
  timer = undefined;
  resultRequest++;
  files.value?.stop();
}
onHide(stop);
onUnload(stop);
async function refresh(force = false) {
  if (sessionExpired.value || (reading.value && !force)) return;
  const cycle = ++refreshCycle;
  reading.value = true;
  error.value = "";
  try {
    const next = await center.loadDetail(taskId.value);
    if (cycle !== refreshCycle) return;
    if (
      knownResult !== (next.currentResultId || "") ||
      !versions.value.length
    ) {
      knownResult = next.currentResultId || "";
      await loadVersions();
    }
    if (selectedId.value && historical.value?.resultId !== selectedId.value)
      await selectResult(selectedId.value);
  } catch (e) {
    if (!sessionError(e))
      error.value = e instanceof Error ? e.message : "任务暂时无法读取";
  } finally {
    if (cycle === refreshCycle) {
      reading.value = false;
      if (timer) clearTimeout(timer);
      if (
        active &&
        task.value &&
        ["PENDING", "RUNNING"].includes(task.value.state)
      )
        timer = setTimeout(refresh, 4000);
    }
  }
}
async function loadVersions(page = 1) {
  const token = readClientSession()?.token,
    request = ++versionsRequest;
  try {
    const response = await taskCenterApi.results(taskId.value, page);
    if (token !== readClientSession()?.token || request !== versionsRequest)
      return;
    versions.value = response.rows;
    versionsTotal.value = response.total;
    versionsPage.value = response.pageNum;
  } catch (e) {
    if (!sessionError(e))
      error.value = e instanceof Error ? e.message : "结果版本暂不可读取";
  }
}
async function selectResult(id: string) {
  selectedId.value = id;
  historical.value = null;
  const request = ++resultRequest,
    token = readClientSession()?.token;
  if (!id) return;
  try {
    const value = await taskCenterApi.result(taskId.value, id);
    if (request === resultRequest && token === readClientSession()?.token)
      historical.value = value;
  } catch (e) {
    if (sessionError(e)) return;
    if (request === resultRequest)
      error.value = e instanceof Error ? e.message : "该版本暂不可读取";
  }
}
async function confirm() {
  if (!task.value || !result.value || !mayConfirm.value || busy.value) return;
  error.value = "";
  try {
    await center.command(task.value, "confirm", {
      resultId: result.value.resultId,
      resultVersion: result.value.resultVersion,
      manifestHash: result.value.manifestHash,
    });
    await refresh(true);
    notify("已确认完成");
  } catch (e) {
    if (!sessionError(e))
      error.value = e instanceof Error ? e.message : "确认未完成，请查回";
  }
}
async function terminate() {
  if (!task.value || !stopReason.value.trim() || busy.value) return;
  error.value = "";
  try {
    await center.command(task.value, "terminate", {
      reason: stopReason.value.trim(),
    });
    showTerminate.value = false;
    await refresh(true);
  } catch (e) {
    if (!sessionError(e))
      error.value = e instanceof Error ? e.message : "终止未完成";
  }
}
</script>
<template>
  <KbPage
    title="制作记录"
    :subtitle="task?.displayTitle"
    backable
    back-to="/pages/records/index"
    compact
  >
    <template #action
      ><button
        class="client-action"
        :disabled="reading || sessionExpired"
        @click="refresh(true)"
      >
        刷新
      </button></template
    >
    <TaskCenterSessionNotice
      v-if="sessionExpired"
      :route="pageRoute"
      :owner="sessionOwner"
    />
    <PendingTaskCommand
      v-else
      @resolved="refresh(true)"
      @session-expired="sessionError"
    />
    <text v-if="error && !sessionExpired" class="client-error">{{
      error
    }}</text>
    <view v-if="task && !sessionExpired">
      <view class="task-hero">
        <view
          class="task-symbol"
          :class="{
            done: ['COMPLETED', 'AWAITING_CONFIRMATION'].includes(task.state),
          }"
          ><up-icon
            :name="
              ['COMPLETED', 'AWAITING_CONFIRMATION'].includes(task.state)
                ? 'checkmark'
                : 'clock'
            "
            size="30"
            color="currentColor"
        /></view>
        <text class="client-status">{{ taskStateLabels[task.state] }}</text>
        <text class="task-title">{{ task.displayTitle }}</text>
        <text class="client-hint"
          >第 {{ task.attemptNo || task.revision }} 轮制作 ·
          {{
            taskTypeLabels[task.taskType || task.specSnapshot.taskType] ||
            "通用制作"
          }}</text
        >
      </view>
      <view v-if="task.queuedContinuation" class="client-card queued-round">
        <text class="client-title"
          >下一轮已排队 · 第 {{ task.queuedContinuation.nextRevision }} 轮</text
        >
        <text class="client-hint">本轮继续制作，补充内容将在下一轮使用。</text>
        <text class="client-hint requirements">{{
          task.queuedContinuation.supplement
        }}</text>
        <text
          v-if="task.queuedContinuation.attachments.length"
          class="client-hint"
          >新增 {{ task.queuedContinuation.attachments.length }} 份参考</text
        >
      </view>
      <view v-if="task.parentTaskId" class="client-card queued-round">
        <text class="client-title">已带入上一轮制作历史</text
        ><text class="client-hint"
          >已有要求、参考资料、成品与修改记录可供继续使用。</text
        >
        <button
          class="client-action tc-gap"
          @click="go(`/pages/task-center/task?id=${task.parentTaskId}`)"
        >
          查看上一轮记录
        </button>
      </view>
      <view class="client-card">
        <text class="client-title">{{
          task.state === "PENDING"
            ? "等待制作"
            : task.state === "RUNNING"
              ? "正在制作这份资料"
              : task.state === "AWAITING_CONFIRMATION"
                ? "成品已就绪"
                : taskStateLabels[task.state]
        }}</text>
        <text class="client-hint">{{ descriptions[task.state] }}</text>
        <text class="client-hint">{{
          taskSpecSummary(task.specSnapshot)
        }}</text>
      </view>
      <TaskRoundHistory
        :task-id="taskId"
        :row-version="task.rowVersion"
        :parent-task-id="task.parentTaskId"
        @session-expired="sessionError"
      />
      <view v-if="result" class="client-card">
        <view class="client-row"
          ><text class="client-title"
            >完整成品 · 第 {{ result.resultVersion }} 版</text
          ><text class="client-status">{{
            selectedId && selectedId !== task.currentResultId
              ? "历史版本"
              : ["PENDING", "RUNNING"].includes(task.state)
                ? "此前成品"
                : "当前可预览版本"
          }}</text></view
        >
        <text class="client-hint">{{
          checkLabels[result.manifest.selfCheck.status] || "自检状态待核对"
        }}</text>
        <text v-if="result.manifest.selfCheck.reason" class="client-hint">{{
          result.manifest.selfCheck.reason
        }}</text>
        <text v-for="item in visibleChecks" :key="item.key" class="client-hint"
          >{{ taskCheckLabel(item) }}：{{
            taskCheckStatusLabel(item.status)
          }}</text
        >
      </view>
      <TaskResultFiles
        v-if="result"
        ref="files"
        :task-id="taskId"
        :result="result"
        @session-expired="sessionError"
      />
      <view v-if="mayConfirm" class="client-card">
        <text class="client-title">这份成品符合要求吗？</text
        ><text class="client-hint"
          >预览后确认本轮成品；需要补充时，在下方继续制作。</text
        >
        <view class="tc-gap"
          ><KbButton
            label="确认成品，完成任务"
            :loading="center.busy"
            :disabled="busy"
            @click="confirm"
        /></view>
      </view>
      <TaskContinuation
        v-if="
          !task.queuedContinuation &&
          (showContinuation ||
            ['RUNNING', 'AWAITING_CONFIRMATION'].includes(task.state))
        "
        :task="task"
        :model-value="continuation"
        :disabled="busy"
        :loading="center.busy"
        @update:model-value="updateContinuation"
        @uploading="uploading = $event"
        @submit="continueTask"
      />
      <view v-else-if="!task.queuedContinuation" class="tc-gap"
        ><KbButton
          label="继续制作"
          secondary
          :disabled="busy"
          @click="showContinuation = true"
      /></view>
      <view v-if="versionsTotal" class="client-card tc-gap">
        <button class="history-toggle" @click="showVersions = !showVersions">
          {{ showVersions ? "收起" : "展开" }}历史成品版本（{{
            versionsTotal
          }}）
        </button>
        <view v-if="showVersions">
          <button
            class="tc-version"
            :class="{ 'tc-selected': !selectedId }"
            @click="selectResult('')"
          >
            查看当前可用成品
          </button>
          <button
            v-for="version in versions"
            :key="version.resultId"
            class="tc-version"
            :class="{ 'tc-selected': selectedId === version.resultId }"
            @click="selectResult(version.resultId)"
          >
            第 {{ version.resultVersion }} 版
          </button>
          <view v-if="versionsTotal > 10" class="client-row tc-gap"
            ><button
              class="client-action"
              :disabled="versionsPage <= 1"
              @click="loadVersions(versionsPage - 1)"
            >
              上一页</button
            ><text class="client-hint"
              >{{ versionsPage }} / {{ Math.ceil(versionsTotal / 10) }}</text
            ><button
              class="client-action"
              :disabled="versionsPage * 10 >= versionsTotal"
              @click="loadVersions(versionsPage + 1)"
            >
              下一页
            </button></view
          >
        </view>
      </view>
      <TaskTimeline
        :task-id="taskId"
        :row-version="task.rowVersion"
        @session-expired="sessionError"
      />
      <view
        v-if="!['COMPLETED', 'TERMINATED'].includes(task.state)"
        class="tc-stop"
      >
        <button
          v-if="!showTerminate"
          class="client-action tc-stop-button"
          :disabled="busy"
          @click="showTerminate = true"
        >
          终止此任务
        </button>
        <view v-else class="client-card"
          ><text class="client-title">终止说明</text
          ><text class="client-hint"
            >保留已有成品与记录，尚未领取的下一轮一并取消。</text
          ><textarea
            v-model="stopReason"
            class="client-textarea tc-gap"
            maxlength="1000"
            :disabled="busy"
            placeholder="请填写终止原因" /><view class="tc-gap"
            ><KbButton
              label="记录原因并终止"
              secondary
              :disabled="busy || !stopReason.trim()"
              @click="terminate" /></view
        ></view>
      </view>
    </view>
    <view v-else-if="reading" class="client-empty">正在读取任务……</view>
  </KbPage>
</template>
<style scoped>
.tc-gap {
  margin-top: 14px;
}
.task-hero {
  text-align: center;
  padding: 12px 4px 24px;
}
.task-symbol {
  width: 70px;
  height: 70px;
  margin: 0 auto 16px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #9b85c4;
  background: #ede7fb;
}
.task-symbol.done {
  color: #6bad93;
  background: #e8f5ef;
}
.task-title {
  display: block;
  margin-top: 12px;
  color: #282a44;
  font-size: 21px;
  font-weight: 650;
}
.queued-round {
  background: #f5f1ff;
  border-color: #e4dbf8;
}
.requirements {
  white-space: pre-wrap;
}
.history-toggle {
  padding: 0;
  margin: 0;
  text-align: left;
  background: none;
  color: #9988ad;
  font-size: 13px;
  line-height: 1.8;
}
.history-toggle::after {
  border: 0;
}
.tc-version {
  margin: 10px 0 0;
  padding: 10px 13px;
  border: 1px solid #eee9f5;
  background: #faf9fd;
  border-radius: 10px;
  text-align: left;
  color: #8f82a6;
  font-size: 12px;
  line-height: 1.6;
}
.tc-version::after {
  border: 0;
}
.tc-selected {
  background: #eee9fb;
  color: #7963c9;
  border-color: #d9d0ec;
}
.tc-stop {
  margin: 26px 0;
}
.tc-stop-button {
  background: transparent;
  color: #a39aaa;
  margin: 0 auto;
}
</style>
