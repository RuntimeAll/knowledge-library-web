<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";
import KbButton from "../../ui/KbButton.vue";
import {
  openTaskCenterFile,
  downloadTaskCenterFile,
} from "../../../adapters/client/task-center";
import {
  closeRemotePreview,
  type RemotePreview,
} from "../../../adapters/platform/remote-files";
import {
  readClientSession,
  clearClientSession,
} from "../../../adapters/client/session";
import { ClientApiError } from "../../../adapters/client/http";
import type { ManifestFile, TaskResult } from "../../../core/task-center";
// #ifdef H5
import ProductPreview from "../../../adapters/platform/ProductPreview.h5.vue";
// #endif
const props = defineProps<{ taskId: string; result: TaskResult }>();
const emit = defineEmits<{ "session-expired": [error: unknown] }>();
const error = ref(""),
  busy = ref(""),
  busyAction = ref(""),
  preview = ref<RemotePreview | null>(null);
let generation = 0;
function close() {
  closeRemotePreview(preview.value);
  preview.value = null;
}
function stop() {
  generation++;
  busy.value = "";
  close();
}
watch(() => props.result.resultId, stop);
onBeforeUnmount(stop);
defineExpose({ stop });
const roleLabels: Record<string, string> = {
  STUDENT: "学生版",
  TEACHER: "教师版",
  ANSWER: "答案版",
  REPORT: "检查报告",
  RECEIPT: "处理回执",
  COURSEWARE: "课件",
  OTHER: "成品文件",
};
async function fileAction(file: ManifestFile, action: "preview" | "download") {
  if (busy.value) return;
  const request = ++generation,
    token = readClientSession()?.token;
  error.value = "";
  busy.value = file.fileId;
  busyAction.value = action;
  try {
    if (action === "download") await downloadTaskCenterFile(props.taskId, file);
    else {
      const next = await openTaskCenterFile(props.taskId, file);
      if (request !== generation || token !== readClientSession()?.token)
        closeRemotePreview(next);
      else {
        close();
        preview.value = next;
      }
    }
  } catch (e) {
    if (request === generation)
      error.value = e instanceof Error ? e.message : "文件暂时无法取用";
    if (
      e instanceof ClientApiError &&
      e.code === "401" &&
      token === readClientSession()?.token
    ) {
      clearClientSession();
      emit("session-expired", e);
    }
  } finally {
    if (request === generation) busy.value = "";
  }
}
</script>
<template>
  <view>
    <text v-if="error" class="client-error">{{ error }}</text>
    <view
      v-for="file in result.manifest.files"
      :key="file.fileId"
      class="client-card"
    >
      <view class="client-row"
        ><text class="client-title">{{
          roleLabels[file.role] || "成品文件"
        }}</text
        ><text class="client-status">{{ file.order }}</text></view
      >
      <text class="client-hint">{{ file.name }}</text
      ><text class="client-hint"
        >{{ (file.size / 1024).toFixed(1) }} KB{{
          file.pageCount ? ` · ${file.pageCount} 页` : ""
        }}</text
      >
      <text v-if="file.answerForFileId" class="client-hint"
        >本文件为原题的配套答案／讲解，归属同一组成品。</text
      >
      <view class="client-buttons"
        ><view
          ><KbButton
            label="预览"
            secondary
            :loading="busy === file.fileId && busyAction === 'preview'"
            :disabled="!!busy"
            @click="fileAction(file, 'preview')" /></view
        ><view
          ><KbButton
            label="下载"
            :loading="busy === file.fileId && busyAction === 'download'"
            :disabled="!!busy"
            @click="fileAction(file, 'download')" /></view
      ></view>
    </view>
    <view v-if="!result.manifest.files.length" class="client-card"
      ><text class="client-title">结构化处理回执</text
      ><text class="tc-receipt">{{
        JSON.stringify(result.manifest.knowledgeReceipt, null, 2)
      }}</text
      ><text class="client-hint"
        >本次交付为结构化内容，没有独立下载文件。</text
      ></view
    >
    <!-- #ifdef H5 -->
    <ProductPreview v-if="preview" :preview="preview" @close="close" />
    <!-- #endif -->
  </view>
</template>
<style scoped>
.tc-receipt {
  display: block;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 12px;
  line-height: 1.8;
  color: #78708a;
  margin-top: 12px;
}
</style>
