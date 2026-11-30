<script setup lang="ts">
import KbButton from "../../ui/KbButton.vue";
import TaskAttachments from "./TaskAttachments.vue";
import type { TaskAttachment } from "../../../core/task-center";
withDefaults(
  defineProps<{
    text: string;
    attachments: TaskAttachment[];
    disabled?: boolean;
    loading?: boolean;
  }>(),
  { disabled: false, loading: false },
);
const emit = defineEmits<{
  "update:text": [value: string];
  "update:attachments": [value: TaskAttachment[]];
  uploading: [value: boolean];
  configure: [];
}>();
function input(event: unknown) {
  emit(
    "update:text",
    String((event as { detail?: { value?: string } }).detail?.value || ""),
  );
}
</script>
<template>
  <view class="entry-composer client-card">
    <textarea
      :value="text"
      class="entry-input"
      maxlength="4000"
      :disabled="disabled"
      placeholder="例如：做一份四上简便运算练习，共20次，每次10题，留足书写空间……"
      aria-label="这次的制作要求"
      @input="input"
    />
    <view class="entry-references">
      <view v-if="!attachments.length" class="entry-reference-empty">
        <up-icon name="plus" size="24" color="#aa9add" />
        <text>添加这次的参考资料</text>
        <text class="entry-reference-tip">照片、PDF，连同制作要求一起保存</text>
      </view>
      <TaskAttachments
        :model-value="attachments"
        :disabled="disabled"
        @update:model-value="emit('update:attachments', $event)"
        @uploading="emit('uploading', $event)"
      />
    </view>
    <KbButton
      label="开始配置"
      :loading="loading"
      :disabled="disabled"
      @click="emit('configure')"
    />
    <text class="entry-footnote">先整理这次要求，再确认配置</text>
  </view>
</template>
<style scoped>
.entry-composer {
  padding: 18px;
}
.entry-input {
  width: 100%;
  box-sizing: border-box;
  min-height: 110px;
  height: 110px;
  font-size: 15px;
  line-height: 1.8;
  color: #50475f;
  padding: 4px 0;
}
.entry-input::placeholder {
  color: #aba4bb;
}
.entry-references {
  border: 1px dashed #dcd3f3;
  background: #faf8ff;
  border-radius: 16px;
  margin: 10px 0 18px;
  padding: 14px;
}
.entry-reference-empty {
  text-align: center;
  padding: 9px 4px 13px;
  color: #8875af;
}
.entry-reference-empty > text {
  display: block;
  font-size: 13px;
  margin-top: 7px;
}
.entry-reference-empty > .entry-reference-tip {
  font-size: 10px;
  color: #afa3c1;
}
.entry-references :deep(.client-label) {
  display: none;
}
.entry-references :deep(.client-buttons) {
  margin-top: 8px;
}
.entry-references :deep(.client-action) {
  padding: 9px;
  background: #f0eafb;
  border-radius: 10px;
  color: #9b83bc;
  font-size: 12px;
}
.entry-footnote {
  display: block;
  margin-top: 11px;
  text-align: center;
  font-size: 10px;
  color: #b0a5bf;
}
</style>
