<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import KbPage from "../../ui/KbPage.vue";
import TaskEntryComposer from "../task-center/TaskEntryComposer.vue";
import PendingTaskCommand from "../task-center/PendingTaskCommand.vue";
import TaskCenterSessionNotice from "../task-center/TaskCenterSessionNotice.vue";
import { taskAvailability } from "../../../core/task-availability";
import {
  taskStateLabels,
  type DraftView,
  type TaskAttachment,
} from "../../../core/task-center";
import {
  taskOperationKey,
  useTaskCenterStore,
} from "../../../stores/task-center";
import { useTaskCenterSession } from "../../../adapters/platform/task-center-session";
import { go } from "../../../adapters/platform/navigation";
const props = defineProps<{ active: boolean }>();
const center = useTaskCenterStore(),
  error = ref(""),
  uploading = ref(false);
const locked = computed(
  () => center.busy || !!center.pending || uploading.value,
);
const recent = computed(() => center.rows.slice(0, 3));
const availabilitySummary = taskAvailability.summary();
const savedDraft = computed(() => center.drafts[center.activeDraftId]);
const resumable = computed(
  () =>
    savedDraft.value &&
    savedDraft.value.state !== "CLOSED" &&
    savedDraft.value.messages.length > 0,
);
let generation = 0,
  timer: ReturnType<typeof setTimeout> | undefined;
function stop() {
  generation++;
  if (timer) clearTimeout(timer);
  timer = undefined;
}
const { sessionExpired, sessionOwner, enterSession, sessionError } =
  useTaskCenterSession(
    () => "/pages/index/index",
    () => center.owner,
    stop,
  );
async function load() {
  if (!props.active || sessionExpired.value) return;
  const current = ++generation;
  if (timer) clearTimeout(timer);
  error.value = "";
  const results = await Promise.allSettled([
    center.loadPage(1, ""),
    ...(center.activeDraftId ? [center.loadDraft(center.activeDraftId)] : []),
  ]);
  if (current !== generation) return;
  const failed = results.find((result) => result.status === "rejected");
  if (failed?.status === "rejected" && !sessionError(failed.reason))
    error.value =
      failed.reason instanceof Error
        ? failed.reason.message
        : "最近任务暂时无法读取";
  if (
    props.active &&
    !sessionExpired.value &&
    recent.value.some((task) => ["PENDING", "RUNNING"].includes(task.state))
  )
    timer = setTimeout(load, 6000);
}
watch(
  () => props.active,
  (active) => {
    stop();
    if (!active || !enterSession()) return;
    center.syncSession();
    void load();
  },
  { immediate: true },
);
onBeforeUnmount(stop);
function text(value: string) {
  center.chatText = value;
  center.persist();
}
function attachments(value: TaskAttachment[]) {
  center.chatAttachments = value;
  center.persist();
}
async function configure() {
  if (locked.value || !props.active) return;
  if (!center.chatText.trim() && !center.chatAttachments.length) {
    error.value = "请先写下制作要求或添加参考资料";
    return;
  }
  error.value = "";
  const message = center.chatText.trim() || "请根据附件整理制作要求";
  const assetRefs = center.chatAttachments.map((file) => file.assetId);
  try {
    let draft = savedDraft.value;
    if (!draft || draft.state !== "EDITING" || draft.messages.length) {
      const operationKey = taskOperationKey("draft");
      draft = (await center.send({
        kind: "draft",
        path: "/drafts",
        operationKey,
        body: { operationKey },
      })) as DraftView;
    }
    const operationKey = taskOperationKey("draft-message");
    const next = (await center.send({
      kind: "draft-message",
      path: `/drafts/${encodeURIComponent(draft.draftId)}/messages`,
      operationKey,
      body: {
        operationKey,
        expectedDraftRevision: draft.draftRevision,
        message,
        assetRefs,
      },
    })) as DraftView;
    if (props.active)
      go(
        `/pages/task-center/conversation?id=${encodeURIComponent(next.draftId)}`,
      );
  } catch (e) {
    if (!sessionError(e))
      error.value =
        e instanceof Error ? e.message : "制作要求暂未提交，请核对后继续";
  }
}
</script>
<template>
  <KbPage title="工作台" eyebrow="我的教学资料空间" compact>
    <template #action
      ><button
        class="workbench-avatar"
        aria-label="我的"
        @click="go('/pages/mine/index')"
      >
        我
      </button></template
    >
    <TaskCenterSessionNotice
      v-if="sessionExpired"
      route="/pages/index/index"
      :owner="sessionOwner"
    />
    <template v-else>
      <view class="workbench-greeting"
        ><text>今天，想做一份<text>什么资料？</text></text
        ><text class="client-hint">写下要求，添加参考，再确认这次配置。</text
        ><text v-if="availabilitySummary" class="client-hint">{{
          availabilitySummary
        }}</text></view
      >
      <PendingTaskCommand @resolved="load" @session-expired="sessionError" />
      <TaskEntryComposer
        :text="center.chatText"
        :attachments="center.chatAttachments"
        :disabled="locked"
        :loading="center.busy"
        @update:text="text"
        @update:attachments="attachments"
        @uploading="uploading = $event"
        @configure="configure"
      />
      <text v-if="error" class="client-error">{{ error }}</text>
      <view v-if="resumable" class="client-card workbench-resume"
        ><text class="client-title">上次的配置还在</text
        ><text class="client-hint">{{
          savedDraft?.state === "PROPOSED"
            ? "制作建议已整理好，可以继续确认。"
            : "已保存制作要求，可以继续查看配置。"
        }}</text
        ><button
          class="client-action"
          @click="
            go(
              savedDraft?.state === 'PROPOSED'
                ? `/pages/configure/index?draft=${encodeURIComponent(center.activeDraftId)}`
                : `/pages/task-center/conversation?id=${encodeURIComponent(center.activeDraftId)}`,
            )
          "
        >
          继续配置
        </button></view
      >
      <view class="client-row workbench-recent-head"
        ><text class="client-title">最近任务</text
        ><button class="workbench-link" @click="go('/pages/records/index')">
          全部记录 →
        </button></view
      >
      <text v-if="center.loading && !recent.length" class="client-hint"
        >正在读取最近任务……</text
      >
      <view
        v-for="task in recent"
        :key="task.taskId"
        class="client-card workbench-task"
        @click="go(`/pages/task-center/task?id=${task.taskId}`)"
        ><view class="client-row"
          ><text class="client-title">{{ task.displayTitle }}</text
          ><text class="client-status" :class="`state-${task.state}`">{{
            taskStateLabels[task.state]
          }}</text></view
        ><text class="client-hint"
          >第{{ task.revision }}轮制作{{
            task.queuedContinuation ? " · 下一轮已排队" : ""
          }}</text
        ><text v-if="task.stageMessage" class="client-hint">{{
          task.stageMessage
        }}</text></view
      >
      <view
        v-if="!center.loading && !recent.length && !error"
        class="client-empty"
        >还没有任务，从上方写下第一次制作要求吧。</view
      >
      <view class="workbench-tab-space" />
    </template>
  </KbPage>
</template>
<style scoped>
.workbench-avatar {
  width: 36px;
  height: 36px;
  line-height: 36px;
  border-radius: 50%;
  padding: 0;
  margin: 0;
  background: #eee7fa;
  color: #9279bf;
  font-size: 13px;
}
.workbench-avatar::after,
.workbench-link::after {
  border: 0;
}
.workbench-greeting {
  margin: 1px 3px 17px;
}
.workbench-greeting > text:first-child {
  display: block;
  font-size: 24px;
  line-height: 1.5;
  font-weight: 650;
  color: #49415b;
}
.workbench-greeting > text:first-child > text {
  color: #9b7dd2;
}
.workbench-greeting .client-hint {
  font-size: 11px;
  margin-top: 5px;
}
.workbench-recent-head {
  margin: 24px 2px 13px;
}
.workbench-recent-head > .client-title {
  font-size: 15px;
}
.workbench-link {
  background: none;
  color: #a68dc6;
  font-size: 11px;
  line-height: 30px;
  padding: 0;
  margin: 0;
}
.workbench-task {
  padding: 16px 17px;
  margin-bottom: 11px;
  cursor: pointer;
}
.workbench-task .client-title {
  font-size: 14px;
  min-width: 0;
  flex: 1;
}
.workbench-task .client-hint {
  font-size: 11px;
  margin-top: 5px;
}
.state-AWAITING_CONFIRMATION {
  color: #4a8d75;
  background: #e9f5ef;
}
.state-TERMINATED {
  color: #a56a70;
  background: #f5eded;
}
.workbench-resume {
  padding: 16px;
  background: #fbf9ff;
}
.workbench-resume .client-title {
  font-size: 13px;
}
.workbench-resume .client-action {
  margin-top: 10px;
  display: inline-block;
}
.workbench-tab-space {
  height: 24px;
}
</style>
