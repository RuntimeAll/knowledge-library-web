<script setup lang="ts">
import { ref } from "vue";
import KbSelect from "../../ui/KbSelect.vue";
import type { DeliverableDefinition } from "../../../core/task-center";
const props = withDefaults(
  defineProps<{ modelValue: DeliverableDefinition[]; disabled?: boolean }>(),
  { disabled: false },
);
const emit = defineEmits<{
  "update:modelValue": [value: DeliverableDefinition[]];
}>();
const error = ref("");
const formats = [
  { value: "PDF", label: "PDF 文档" },
  { value: "HTML", label: "HTML 页面" },
  { value: "JSON", label: "JSON 数据" },
];
const roles: Record<string, string> = {
  MAIN: "成品文件",
  STUDENT: "学生版",
  TEACHER: "教师版",
  ANSWER: "答案版",
  REPORT: "报告",
  RECEIPT: "处理回执",
};
function options(file: DeliverableDefinition) {
  return formats.some((item) => item.value === file.format)
    ? formats
    : [...formats, { value: file.format, label: `已指定 ${file.format}` }];
}
function change(index: number, format: string) {
  if (props.disabled || !formats.some((item) => item.value === format)) return;
  error.value = "";
  emit(
    "update:modelValue",
    props.modelValue.map((file, i) =>
      i === index
        ? {
            ...file,
            format,
            kind: format === "JSON" ? "STRUCTURED" : "DOCUMENT",
          }
        : { ...file },
    ),
  );
}
function add() {
  if (props.disabled || props.modelValue.length >= 200) return;
  let key = "main";
  let suffix = 1;
  while (props.modelValue.some((file) => file.key === key))
    key = `main-${++suffix}`;
  error.value = "";
  emit("update:modelValue", [
    ...props.modelValue.map((file) => ({ ...file })),
    { key, kind: "DOCUMENT", role: "MAIN", format: "PDF" },
  ]);
}
function remove(index: number) {
  if (props.disabled || props.modelValue.length <= 1) return;
  const file = props.modelValue[index];
  if (props.modelValue.some((other) => other.answerFor === file.key)) {
    error.value = "该文件仍有配套内容，请先移除配套文件。";
    return;
  }
  error.value = "";
  emit(
    "update:modelValue",
    props.modelValue.filter((_, i) => i !== index).map((item) => ({ ...item })),
  );
}
</script>
<template>
  <view>
    <text class="client-label">本次交付文件</text>
    <text class="client-hint"
      >每一项对应一个独立文件，可以选择相同格式。已有分诊清单的用途和配套关系会保留。</text
    >
    <view v-for="(file, index) in modelValue" :key="file.key" class="tc-output">
      <view class="client-row">
        <text class="tc-output-label"
          >文件 {{ index + 1 }} · {{ roles[file.role] || "成品文件" }}</text
        >
        <button
          class="client-action"
          :disabled="disabled || modelValue.length <= 1"
          @click="remove(index)"
        >
          移除文件 {{ index + 1 }}
        </button>
      </view>
      <KbSelect
        :model-value="file.format"
        :options="options(file)"
        :control-label="`交付文件 ${index + 1} 格式`"
        variant="field"
        :disabled="disabled"
        @update:model-value="change(index, $event)"
      />
    </view>
    <text v-if="error" class="client-error">{{ error }}</text>
    <button
      class="client-action tc-add"
      :disabled="disabled || modelValue.length >= 200"
      @click="add"
    >
      添加交付文件
    </button>
  </view>
</template>
<style scoped>
.tc-output {
  padding: 14px 0;
  border-bottom: 1px solid #f0edf5;
}
.tc-output-label {
  font-size: 13px;
  color: #756a8d;
}
.tc-output :deep(.kb-select) {
  margin-top: 10px;
}
.tc-add {
  margin-top: 14px;
}
</style>
