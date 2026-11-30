<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad, onShow, onHide, onUnload } from "@dcloudio/uni-app";
import KbPage from "../../components/ui/KbPage.vue";
import KbButton from "../../components/ui/KbButton.vue";
import TaskAttachments from "../../components/business/task-center/TaskAttachments.vue";
import TaskDraftRecovery from "../../components/business/task-center/TaskDraftRecovery.vue";
import PendingTaskCommand from "../../components/business/task-center/PendingTaskCommand.vue";
import { useTaskCenterStore, taskOperationKey } from "../../stores/task-center";
import {
  copySpec,
  proposalSpec,
  taskTypeLabels,
  type DraftView,
} from "../../core/task-center";
import { useTaskCenterSession } from "../../adapters/platform/task-center-session";
import TaskCenterSessionNotice from "../../components/business/task-center/TaskCenterSessionNotice.vue";
import TaskAvailabilityNotice from "../../components/business/task-center/TaskAvailabilityNotice.vue";
import { taskAvailability } from "../../core/task-availability";
import { go } from "../../adapters/platform/navigation";
const center = useTaskCenterStore(),
  draftId = ref(""),
  error = ref(""),
  reading = ref(false),
  uploading = ref(false);
const draft = computed(() => center.drafts[draftId.value]);
const proposal = computed(() =>
  draft.value ? proposalSpec(draft.value) : null,
);
const unrestrictedTypes = taskAvailability.availableTypes() === null;
let timer: ReturnType<typeof setTimeout> | undefined,
  active = false,
  loadGeneration = 0;
const waiting = computed(() =>
  ["PENDING_TRIAGE", "TRIAGING"].includes(draft.value?.state || ""),
);
const pageRoute = computed(() =>
  draftId.value
    ? `/pages/task-center/conversation?id=${encodeURIComponent(draftId.value)}`
    : "/pages/task-center/conversation",
);
const { sessionExpired, sessionOwner, enterSession, sessionError } =
  useTaskCenterSession(
    () => pageRoute.value,
    () => center.owner,
    stop,
  );
onLoad((query) => {
  draftId.value = String(query?.id || "");
});
onShow(async () => {
  if (!enterSession()) return;
  center.syncSession();
  active = true;
  if (!draftId.value) draftId.value = center.activeDraftId;
  if (draftId.value) await load();
});
function stop() {
  active = false;
  loadGeneration++;
  reading.value = false;
  if (timer) clearTimeout(timer);
  timer = undefined;
}
onHide(stop);
onUnload(stop);
async function load(force = false) {
  if (sessionExpired.value || !draftId.value || (reading.value && !force))
    return;
  const generation = ++loadGeneration;
  reading.value = true;
  try {
    await center.loadDraft(draftId.value);
    if (generation === loadGeneration) error.value = "";
  } catch (e) {
    if (!sessionError(e) && generation === loadGeneration)
      error.value = e instanceof Error ? e.message : "会话暂时无法读取";
  } finally {
    if (generation === loadGeneration) {
      reading.value = false;
      if (timer) clearTimeout(timer);
      if (active && waiting.value) timer = setTimeout(load, 4000);
    }
  }
}
async function send() {
  if (
    center.busy ||
    center.pending ||
    uploading.value ||
    (!center.chatText.trim() && !center.chatAttachments.length)
  )
    return;
  error.value = "";
  const message = center.chatText.trim() || "请根据附件整理制作要求";
  try {
    if (!draftId.value) {
      const key = taskOperationKey("draft");
      const created = (await center.send({
        kind: "draft",
        path: "/drafts",
        operationKey: key,
        body: { operationKey: key },
      })) as DraftView;
      draftId.value = created.draftId;
      center.drafts[created.draftId] = created;
      center.activeDraftId = created.draftId;
      center.persist();
    }
    const current =
      center.drafts[draftId.value] || (await center.loadDraft(draftId.value));
    const key = taskOperationKey("draft-message");
    const next = (await center.send({
      kind: "draft-message",
      path: `/drafts/${encodeURIComponent(draftId.value)}/messages`,
      operationKey: key,
      body: {
        operationKey: key,
        expectedDraftRevision: current.draftRevision,
        message,
        assetRefs: center.chatAttachments.map((file) => file.assetId),
      },
    })) as DraftView;
    center.drafts[draftId.value] = next;
    center.chatText = "";
    center.chatAttachments = [];
    center.persist();
    await load(true);
  } catch (e) {
    if (!sessionError(e))
      error.value = e instanceof Error ? e.message : "会话提交未完成";
  }
}
function useSuggestion(asAdhoc = false) {
  if (!draft.value || !proposal.value) return;
  if (asAdhoc && !unrestrictedTypes) return;
  try {
    const spec = copySpec(proposal.value);
    if (asAdhoc) {
      spec.type = "adhoc";
      spec.taskType = "ADHOC";
      spec.skillRef = null;
    }
    center.useProposal(draft.value, spec);
    go("/pages/task-center/compose");
  } catch (e) {
    if (!sessionError(e))
      error.value = e instanceof Error ? e.message : "建议已变化，请刷新";
  }
}
function useManual(type: string) {
  if (!draft.value || center.busy || center.pending || uploading.value) return;
  try {
    center.useManualDraft(draft.value, type);
    go("/pages/task-center/compose");
  } catch (e) {
    if (!sessionError(e))
      error.value = e instanceof Error ? e.message : "配置暂时无法打开";
  }
}
function startNew() {
  if (center.pending || center.busy || uploading.value) return;
  loadGeneration++;
  reading.value = false;
  draftId.value = "";
  center.activeDraftId = "";
  center.chatText = "";
  center.chatAttachments = [];
  center.persist();
}
async function closeDraft() {
  if (!draft.value || center.busy || center.pending) return;
  try {
    const key = taskOperationKey("close-draft");
    await center.send({
      kind: "draft-message",
      path: `/drafts/${encodeURIComponent(draftId.value)}/close`,
      operationKey: key,
      body: {
        operationKey: key,
        expectedDraftRevision: draft.value.draftRevision,
        reason: "用户结束对话",
      },
    });
    await load(true);
  } catch (e) {
    if (!sessionError(e))
      error.value = e instanceof Error ? e.message : "暂时无法结束会话";
  }
}
</script>
<template>
  <KbPage
    title="聊聊制作要求"
    subtitle="先整理规格，你确认后才开始制作"
    backable
  >
    <template #action
      ><button
        class="client-action"
        :disabled="center.busy || !!center.pending || uploading"
        @click="startNew"
      >
        新对话
      </button></template
    >
    <TaskCenterSessionNotice
      v-if="sessionExpired"
      :route="pageRoute"
      :owner="sessionOwner"
    />
    <template v-else>
      <PendingTaskCommand
        @resolved="load(true)"
        @session-expired="sessionError"
      />
      <text v-if="error" class="client-error">{{ error }}</text>
      <view v-if="!draft?.messages?.length" class="client-card"
        ><text class="client-title">这次想做什么？</text
        ><text class="client-hint"
          >可以直接描述任务，不必先选功能。Mac Agent
          会建议已有功能，或整理成临时任务规格卡。</text
        ></view
      >
      <view
        v-for="(message, index) in draft?.messages || []"
        :key="message.messageId || index"
        class="client-card tc-message"
        :class="{ 'tc-own': message.role?.toUpperCase() === 'USER' }"
        ><text class="tc-speaker">{{
          message.role?.toUpperCase() === "USER" ? "我" : "Mac Agent"
        }}</text
        ><text class="tc-message-text">{{
          message.content || message.message || ""
        }}</text></view
      >
      <TaskDraftRecovery
        v-if="draft && !proposal && draft.state !== 'CLOSED'"
        :draft="draft"
        :disabled="center.busy || !!center.pending || uploading"
        :refreshing="reading"
        @refresh="load(true)"
        @manual="useManual"
      />
      <view
        v-if="proposal && draft?.state === 'PROPOSED'"
        class="client-card tc-proposal"
        ><text class="client-status">规格建议</text
        ><text class="client-title tc-gap">{{
          proposal.title || taskTypeLabels[proposal.taskType] || "临时任务"
        }}</text
        ><text class="client-hint">{{ proposal.requirements }}</text
        ><text class="client-hint"
          >交付：{{
            proposal.deliverables
              .map((f) => `${f.role} · ${f.format}`)
              .join("，")
          }}</text
        ><TaskAvailabilityNotice :task-type="proposal.taskType" /><text
          v-if="taskAvailability.forType(proposal.taskType).available"
          class="client-hint"
          >资料模板可不指定；没有匹配模板也会继续通用流程。</text
        ><view class="tc-gap"
          ><KbButton
            label="采用建议，编辑规格"
            :disabled="center.busy || !!center.pending"
            @click="useSuggestion()" /></view
        ><view
          v-if="proposal.type === 'skill' && unrestrictedTypes"
          class="tc-gap"
          ><KbButton
            label="不采用此功能，按临时任务继续"
            secondary
            :disabled="center.busy || !!center.pending"
            @click="useSuggestion(true)" /></view
      ></view>
      <view v-if="draft?.state === 'CLOSED'" class="client-card"
        ><text class="client-title">会话已结束</text
        ><button
          v-if="draft.submittedTaskId"
          class="client-action tc-refresh"
          @click="go(`/pages/task-center/task?id=${draft.submittedTaskId}`)"
        >
          查看已发布任务</button
        ><text v-else class="client-hint"
          >历史消息保留，可点右上角开始新对话。</text
        ></view
      >
      <view v-else class="client-card">
        <TaskAttachments
          v-model="center.chatAttachments"
          :disabled="center.busy || !!center.pending"
          @update:model-value="center.persist()"
          @uploading="uploading = $event"
        />
        <textarea
          v-model="center.chatText"
          class="client-textarea"
          maxlength="4000"
          :disabled="center.busy || !!center.pending"
          placeholder="例如：需要一份四年级简便运算思维练习，希望留足书写空间……"
          @input="center.persist()"
        /><view class="tc-gap"
          ><KbButton
            :label="draftId ? '发送补充，重新整理建议' : '发送给 Mac Agent'"
            :loading="center.busy"
            :disabled="
              uploading ||
              (!center.chatText.trim() && !center.chatAttachments.length) ||
              !!center.pending
            "
            @click="send" /></view
        ><button
          v-if="draftId"
          class="client-action tc-close"
          :disabled="center.busy || !!center.pending"
          @click="closeDraft"
        >
          结束此对话
        </button></view
      >
    </template>
  </KbPage>
</template>
<style scoped>
.tc-message {
  padding: 17px;
}
.tc-own {
  background: #f1ecfc;
}
.tc-speaker {
  display: block;
  font-size: 11px;
  color: #a195b8;
  margin-bottom: 7px;
}
.tc-message-text {
  display: block;
  white-space: pre-wrap;
  font-size: 14px;
  line-height: 1.9;
  color: #5a516d;
}
.tc-proposal {
  border-color: #d6cbee;
}
.tc-gap {
  margin-top: 14px;
}
.tc-refresh {
  margin-top: 12px;
}
.tc-close {
  margin: 14px auto 0;
  background: transparent;
  color: #a196b0;
}
</style>
