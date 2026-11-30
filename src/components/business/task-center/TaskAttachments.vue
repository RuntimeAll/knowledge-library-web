<script setup lang="ts">
import { computed, ref } from "vue";
import type { TaskAttachment } from "../../../core/task-center";
import type { ClientAttachment } from "../../../core/client-task";
import {
  chooseImages,
  choosePdf,
  fileCapabilities,
} from "../../../adapters/platform/files";
import {
  clientTasksApi,
  uploadClientAttachment,
} from "../../../adapters/client/tasks";
import { readClientSession } from "../../../adapters/client/session";
const props = withDefaults(
  defineProps<{
    modelValue: TaskAttachment[];
    disabled?: boolean;
    label?: string;
  }>(),
  { disabled: false, label: "参考资料" },
);
const emit = defineEmits<{
  "update:modelValue": [value: TaskAttachment[]];
  uploading: [value: boolean];
}>();
const uploading = ref(false),
  error = ref(""),
  queue = ref<ClientAttachment[]>([]);
const locked = computed(() => props.disabled || uploading.value);
const selectionOwner = ref("");
function remove(index: number) {
  emit(
    "update:modelValue",
    props.modelValue
      .filter((_, i) => i !== index)
      .map((a, i) => ({ ...a, order: i + 1 })),
  );
}
async function pick(kind: "image" | "pdf") {
  if (locked.value || queue.value.length) return;
  error.value = "";
  try {
    const files = await (kind === "image" ? chooseImages() : choosePdf());
    if (props.modelValue.length + files.length > 100)
      throw new Error("每次最多100项参考资料");
    selectionOwner.value = readClientSession()?.token || "";
    queue.value = files.map((file) => ({
      ...file,
      uploadKey: `task-center-${file.id}`,
    }));
    await upload(false);
  } catch (e) {
    fail(e);
  }
}
function fail(e: unknown) {
  const message =
    e instanceof Error
      ? e.message
      : String((e as { errMsg?: string }).errMsg || "资料上传未完成");
  if (!message.includes("cancel")) error.value = message;
}
async function upload(lookup: boolean) {
  if (locked.value || !queue.value.length) return;
  if (
    !selectionOwner.value ||
    selectionOwner.value !== readClientSession()?.token
  ) {
    queue.value = [];
    error.value = "登录身份已变化，请重新选择原资料";
    return;
  }
  uploading.value = true;
  emit("uploading", true);
  error.value = "";
  try {
    const attachments = [...props.modelValue];
    while (queue.value.length) {
      const file = queue.value[0];
      const found = lookup
        ? await clientTasksApi.findOwnAsset(file.uploadKey)
        : null;
      const asset =
        found?.status === "READY" ? found : await uploadClientAttachment(file);
      if (selectionOwner.value !== readClientSession()?.token)
        throw new Error("登录身份已变化，请重新选择原资料");
      attachments.push({
        assetId: asset.assetId,
        order: attachments.length + 1,
        selectionNote: file.name,
      });
      emit("update:modelValue", [...attachments]);
      queue.value.shift();
    }
  } catch (e) {
    fail(e);
  } finally {
    uploading.value = false;
    emit("uploading", false);
  }
}
</script>
<template>
  <view>
    <text class="client-label">{{ label }}</text>
    <view
      v-for="(file, index) in modelValue"
      :key="file.assetId"
      class="tc-attachment"
    >
      <text>{{ file.selectionNote || `资料 ${index + 1}` }}</text>
      <button class="client-action" :disabled="locked" @click="remove(index)">
        移除
      </button>
    </view>
    <view class="client-buttons">
      <view
        ><button
          class="client-action tc-upload"
          :disabled="locked || !!queue.length"
          @click="pick('image')"
        >
          添加图片
        </button></view
      >
      <view v-if="fileCapabilities.pdf"
        ><button
          class="client-action tc-upload"
          :disabled="locked || !!queue.length"
          @click="pick('pdf')"
        >
          添加 PDF
        </button></view
      >
    </view>
    <text v-if="uploading" class="client-hint">正在保存原始资料……</text>
    <text v-if="error" class="client-error">{{ error }}</text>
    <view v-if="queue.length && !uploading">
      <text class="client-hint"
        >{{
          queue.length
        }}
        项资料尚未核对完成。保留当前页面，按原上传键查回或继续上传。</text
      >
      <button class="client-action" :disabled="disabled" @click="upload(true)">
        查回并继续上传
      </button>
    </view>
  </view>
</template>
<style scoped lang="scss">
.tc-attachment {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18rpx;
  padding: 12rpx 0;
  color: #514a6c;
}
.tc-upload {
  width: 100%;
}
</style>
