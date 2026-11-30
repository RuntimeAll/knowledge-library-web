<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import KbPage from "../../ui/KbPage.vue";
import KbButton from "../../ui/KbButton.vue";
import KbBottomAction from "../../ui/KbBottomAction.vue";
import TaskSpecForm from "../task-center/TaskSpecForm.vue";
import TaskDraftRecovery from "../task-center/TaskDraftRecovery.vue";
import PendingTaskCommand from "../task-center/PendingTaskCommand.vue";
import TaskCenterSessionNotice from "../task-center/TaskCenterSessionNotice.vue";
import TaskAvailabilityNotice from "../task-center/TaskAvailabilityNotice.vue";
import { taskAvailability } from "../../../core/task-availability";
import {
  proposalSpec,
  proposalQuantityDefaults,
  retypeTaskSpec,
  taskSpecError,
  taskTypeLabels,
  type TaskSpec,
} from "../../../core/task-center";
import { useTaskCenterStore } from "../../../stores/task-center";
import { useTaskCenterSession } from "../../../adapters/platform/task-center-session";
import { go, notify } from "../../../adapters/platform/navigation";
const props = withDefaults(
  defineProps<{ active: boolean; draftId?: string }>(),
  { draftId: "" },
);
const center = useTaskCenterStore(),
  error = ref(""),
  reading = ref(false),
  uploading = ref(false),
  adjust = ref(false),
  ready = ref(false);
const draft = computed(() => center.drafts[props.draftId]);
const waiting = computed(() =>
  ["PENDING_TRIAGE", "TRIAGING"].includes(draft.value?.state || ""),
);
const locked = computed(
  () => center.busy || !!center.pending || uploading.value || !ready.value,
);
const defaultedQuantity = computed(() => {
  const spec = draft.value ? proposalSpec(draft.value) : null;
  return (
    !center.manualSourceDraftId &&
    spec &&
    Object.keys(proposalQuantityDefaults(spec)).length > 0
  );
});
const title = computed(() =>
  ready.value ? taskTypeLabels[center.spec.taskType] || "制作" : "确认这次制作",
);
const availability = computed(() =>
  taskAvailability.forType(center.spec.taskType),
);
const pageRoute = computed(() =>
  props.draftId
    ? `/pages/configure/index?draft=${encodeURIComponent(props.draftId)}`
    : "/pages/configure/index",
);
let generation = 0,
  timer: ReturnType<typeof setTimeout> | undefined;
function stop() {
  generation++;
  reading.value = false;
  adjust.value = false;
  if (timer) clearTimeout(timer);
  timer = undefined;
}
const { sessionExpired, sessionOwner, enterSession, sessionError } =
  useTaskCenterSession(
    () => pageRoute.value,
    () => center.owner,
    stop,
  );
function applyProposal() {
  const current = draft.value;
  if (
    current &&
    center.manualSourceDraftId === current.draftId &&
    current.state !== "CLOSED"
  ) {
    ready.value = true;
    return;
  }
  const spec = current ? proposalSpec(current) : null;
  if (!current || current.state !== "PROPOSED" || !spec) {
    ready.value = false;
    return;
  }
  if (
    center.sourceDraft?.draftId !== current.draftId ||
    center.sourceDraft.proposalHash !== current.proposalHash ||
    center.sourceDraft.draftRevision !== current.draftRevision
  )
    center.useProposal(current, spec);
  ready.value = true;
}
async function load() {
  if (!props.active || sessionExpired.value || !props.draftId || reading.value)
    return;
  const current = ++generation;
  if (timer) clearTimeout(timer);
  reading.value = true;
  try {
    await center.loadDraft(props.draftId);
    if (current !== generation) return;
    applyProposal();
    error.value = "";
  } catch (e) {
    if (current === generation && !sessionError(e))
      error.value = e instanceof Error ? e.message : "制作建议暂时无法读取";
  } finally {
    if (current === generation) {
      reading.value = false;
      if (
        props.active &&
        waiting.value &&
        !ready.value &&
        !sessionExpired.value
      )
        timer = setTimeout(load, 3000);
    }
  }
}
watch(
  [() => props.active, () => props.draftId],
  ([active]) => {
    stop();
    ready.value = false;
    if (!active || !enterSession()) return;
    center.syncSession();
    void center.loadSkills().catch((e) => {
      if (!sessionError(e))
        error.value = e instanceof Error ? e.message : "制作能力暂时无法读取";
    });
    if (props.draftId) void load();
    else ready.value = true;
  },
  { immediate: true },
);
onBeforeUnmount(stop);
function update(spec: TaskSpec) {
  if (center.busy || center.pending) return;
  center.spec = spec;
  center.persist();
}
function useManual(type: string) {
  if (!draft.value || center.busy || center.pending || uploading.value) return;
  try {
    center.useManualDraft(draft.value, type);
    ready.value = true;
    error.value = "";
    if (timer) clearTimeout(timer);
    timer = undefined;
  } catch (e) {
    if (!sessionError(e))
      error.value = e instanceof Error ? e.message : "配置暂时无法打开";
  }
}
function changeType(type: string) {
  if (locked.value) return;
  if (type !== center.spec.taskType) {
    center.spec = retypeTaskSpec(center.spec, type, center.skills);
    center.persist();
  }
  adjust.value = false;
}
async function submit() {
  if (locked.value || !availability.value.available) return;
  error.value = "";
  try {
    const invalid = taskSpecError(center.spec);
    if (invalid) throw new Error(invalid);
    const receipt = await center.submit();
    if (props.active)
      go(`/pages/task-center/task?id=${receipt.newTaskId || receipt.taskId}`);
  } catch (e) {
    if (!sessionError(e))
      error.value =
        e instanceof Error ? e.message : "任务暂未提交，请查回后继续";
  }
}
</script>
<template>
  <KbPage
    :title="title"
    subtitle="核对这次要求，发布后进入制作队列"
    compact
    backable
  >
    <TaskCenterSessionNotice
      v-if="sessionExpired"
      :route="pageRoute"
      :owner="sessionOwner"
    />
    <template v-else>
      <PendingTaskCommand @resolved="load" @session-expired="sessionError" />
      <text v-if="error" class="client-error">{{ error }}</text>
      <TaskDraftRecovery
        v-if="draft && !ready && draft.state !== 'CLOSED'"
        :draft="draft"
        :disabled="center.busy || !!center.pending || uploading"
        :refreshing="reading"
        allow-edit
        @refresh="load"
        @edit="
          go(
            `/pages/task-center/conversation?id=${encodeURIComponent(draft.draftId)}`,
          )
        "
        @manual="useManual"
      />
      <view v-else-if="reading && !ready" class="client-card"
        ><text class="client-hint">正在读取已保存的制作要求……</text></view
      >
      <view v-else-if="draft?.state === 'CLOSED'" class="client-card"
        ><text class="client-title">{{
          draft.submittedTaskId ? "这次制作已提交" : "这次配置已结束"
        }}</text
        ><button
          v-if="draft.submittedTaskId"
          class="client-action"
          @click="go(`/pages/task-center/task?id=${draft.submittedTaskId}`)"
        >
          查看任务</button
        ><button v-else class="client-action" @click="go('/pages/index/index')">
          返回工作台
        </button></view
      >
      <template v-if="ready">
        <view class="configuration-recognition"
          ><view
            ><text>{{
              center.manualSourceDraftId ? "你选择的资料处理类型" : "根据要求识别为"
            }}</text
            ><text class="configuration-type">{{
              taskTypeLabels[center.spec.taskType] || center.spec.taskType
            }}</text></view
          ><button :disabled="locked" @click="adjust = true">调整</button></view
        >
        <TaskAvailabilityNotice :task-type="center.spec.taskType" />
        <text v-if="defaultedQuantity" class="client-hint"
          >本次建议未指定部分数量，已先填入默认值；请核对或修改后再发布。</text
        >
        <view class="client-card configuration-form"
          ><TaskSpecForm
            :model-value="center.spec"
            :disabled="center.busy || !!center.pending"
            :active="active"
            @update:model-value="update"
            @uploading="uploading = $event"
            @session-expired="sessionError"
        /></view>
        <button
          class="configuration-save"
          :disabled="locked"
          @click="
            center.persist();
            notify('配置已保存在本机');
          "
        >
          保存本机草稿
        </button>
        <KbBottomAction
          ><KbButton
            label="发布制作任务"
            :loading="center.busy"
            :disabled="locked || !availability.available"
            @click="submit"
        /></KbBottomAction>
      </template>
      <button
        v-if="!ready && error"
        class="client-action"
        :disabled="reading"
        @click="load"
      >
        重新读取建议
      </button>
      <up-popup :show="adjust" mode="bottom" :round="22" @close="adjust = false"
        ><view class="configuration-type-sheet"
          ><view class="client-row"
            ><text class="client-title">调整资料处理类型</text
            ><button class="client-action" @click="adjust = false">
              关闭
            </button></view
          ><text class="client-hint">保留已填要求、参考资料和教材范围。</text
          ><view class="configuration-types"
            ><button
              v-for="(label, type) in taskTypeLabels"
              :key="type"
              :class="{ selected: center.spec.taskType === type }"
              :disabled="locked"
              @click="changeType(String(type))"
            >
              <text>{{ label }}</text>
              <text
                v-if="!taskAvailability.forType(String(type)).available"
                class="configuration-unavailable"
                >待接入</text
              >
            </button></view
          ></view
        ></up-popup
      >
    </template>
  </KbPage>
</template>
<style scoped>
.configuration-recognition {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border: 1px solid #e7ddf6;
  background: #f5f0fd;
  border-radius: 14px;
  padding: 13px 15px;
  margin: 1px 0 14px;
}
.configuration-recognition > view {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  color: #9c8bb5;
  font-size: 11px;
}
.configuration-type {
  font-size: 13px;
  color: #9270bc;
  font-weight: 600;
}
.configuration-unavailable {
  margin-left: 10px;
  font-size: 11px;
  color: #b3a181;
}
.configuration-recognition > button {
  background: none;
  color: #a28bbb;
  line-height: 30px;
  font-size: 11px;
  padding: 0 4px;
  margin: 0;
  flex-shrink: 0;
}
.configuration-recognition > button::after,
.configuration-save::after,
.configuration-types > button::after {
  border: 0;
}
.configuration-form {
  padding: 18px;
}
.configuration-save {
  font-size: 11px;
  color: #a89bb9;
  background: none;
  margin: 0 auto;
  padding: 10px 20px;
  line-height: 25px;
}
.configuration-wait > .client-action {
  margin-top: 16px;
  display: inline-block;
}
.configuration-type-sheet {
  padding: 22px 20px calc(24px + env(safe-area-inset-bottom));
  max-width: 720px;
  margin: auto;
}
.configuration-types {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 9px;
  margin-top: 19px;
}
.configuration-types > button {
  margin: 0;
  padding: 12px 5px;
  border: 1px solid #eee8f6;
  background: #faf8fe;
  border-radius: 12px;
  font-size: 12px;
  line-height: 24px;
  color: #9a8bab;
}
.configuration-types > button.selected {
  color: #8260ae;
  background: #efe6fa;
  border-color: #c5aedf;
}
</style>
