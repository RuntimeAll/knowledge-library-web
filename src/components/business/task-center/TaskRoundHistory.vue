<script setup lang="ts">
import { ref, shallowRef, watch } from "vue";
import { taskCenterApi } from "../../../adapters/client/task-center";
import { readClientSession } from "../../../adapters/client/session";
import { taskSpecSummary, type TaskRound } from "../../../core/task-center";
import { go } from "../../../adapters/platform/navigation";
const props = defineProps<{
  taskId: string;
  rowVersion: string;
  parentTaskId?: string | null;
}>();
const emit = defineEmits<{ "session-expired": [error: unknown] }>();
const opened = ref(false),
  rows = shallowRef<TaskRound[]>([]),
  page = ref(1),
  total = ref(0),
  loading = ref(false),
  error = ref("");
let generation = 0;
async function load(next = 1) {
  const request = ++generation,
    token = readClientSession()?.token;
  loading.value = true;
  error.value = "";
  try {
    const data = await taskCenterApi.rounds(props.taskId, next);
    if (request !== generation || token !== readClientSession()?.token) return;
    rows.value = data.rows;
    page.value = data.pageNum;
    total.value = data.total;
  } catch (e) {
    if (request === generation) {
      error.value = e instanceof Error ? e.message : "历史要求暂时无法读取";
      emit("session-expired", e);
    }
  } finally {
    if (request === generation) loading.value = false;
  }
}
function toggle() {
  opened.value = !opened.value;
  if (opened.value) load();
}
watch(
  () => props.rowVersion,
  () => {
    if (opened.value) load(page.value);
  },
);
watch(
  () => props.taskId,
  () => {
    generation++;
    opened.value = false;
    rows.value = [];
  },
);
</script>
<template>
  <view class="client-card">
    <button class="history-toggle" :aria-expanded="opened" @click="toggle">
      {{ opened ? "收起已有制作记录" : "查看已有制作记录" }}
      <text>{{ opened ? "⌃" : "⌄" }}</text>
    </button>
    <view v-if="opened">
      <button
        v-if="parentTaskId"
        class="client-action parent"
        @click="go(`/pages/task-center/task?id=${parentTaskId}`)"
      >
        查看上一轮关联记录
      </button>
      <text v-if="error" class="client-error">{{ error }}</text>
      <text v-if="loading" class="client-hint">正在读取历史要求……</text>
      <view v-for="round in rows" :key="round.submissionId" class="round">
        <text class="client-title"
          >第 {{ round.attemptNo || round.revision }} 轮制作</text
        >
        <text class="client-hint requirements">{{
          round.inputEnvelope.spec.requirements
        }}</text>
        <text class="client-hint">{{
          taskSpecSummary(round.inputEnvelope.spec)
        }}</text>
        <text class="client-hint"
          >{{ round.inputEnvelope.spec.attachments.length }} 份参考{{
            round.result
              ? ` · 成品第${round.result.resultVersion}版`
              : " · 尚无成品"
          }}</text
        >
        <text
          v-for="file in round.inputEnvelope.spec.attachments"
          :key="file.assetId"
          class="client-hint reference-name"
          >{{ file.selectionNote || `参考资料 ${file.order}` }}</text
        >
      </view>
      <view v-if="total > 10" class="client-row pager">
        <button
          class="client-action"
          :disabled="loading || page <= 1"
          @click="load(page - 1)"
        >
          上一页</button
        ><text>{{ page }} / {{ Math.ceil(total / 10) }}</text
        ><button
          class="client-action"
          :disabled="loading || page * 10 >= total"
          @click="load(page + 1)"
        >
          下一页
        </button>
      </view>
    </view>
  </view>
</template>
<style scoped>
.history-toggle {
  margin: 0;
  padding: 0;
  background: none;
  color: #9988ad;
  font-size: 13px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  line-height: 1.8;
  text-align: left;
}
.history-toggle::after {
  border: 0;
}
.round {
  padding: 16px 0;
  border-bottom: 1px solid #eeebf4;
}
.round:last-child {
  border: 0;
}
.reference-name {
  padding-left: 10px;
  font-size: 11px;
}
.requirements {
  white-space: pre-wrap;
}
.parent,
.pager {
  margin-top: 14px;
}
</style>
