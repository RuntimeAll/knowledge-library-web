<script setup lang="ts">
import { computed } from "vue";
import KbSelect from "../../ui/KbSelect.vue";
import type { JsonValue } from "../../../core/task-center";
const props = withDefaults(
  defineProps<{ modelValue: Record<string, JsonValue>; disabled?: boolean }>(),
  { disabled: false },
);
const emit = defineEmits<{
  "update:modelValue": [value: Record<string, JsonValue>];
}>();
const gradeOptions = computed(() => {
  const options = [
    { value: "", label: "未指定" },
    ...Array.from({ length: 9 }, (_, i) => ({
      value: `G${i + 1}`,
      label: `${i + 1}年级`,
    })),
  ];
  const current = String(props.modelValue.grade || "");
  if (current && !options.some((option) => option.value === current))
    options.push({
      value: current,
      label: /^\d$/.test(current) ? `${current}年级` : current,
    });
  return options;
});
function parameter(key: string, value: string) {
  if (!props.disabled)
    emit("update:modelValue", { ...props.modelValue, [key]: value });
}
function input(event: unknown): string {
  return String(
    (event as { detail?: { value?: unknown } }).detail?.value ?? "",
  );
}
</script>
<template>
  <view class="teaching-fields">
    <view
      ><text class="client-label">学科</text
      ><KbSelect
        :model-value="String(modelValue.subject || 'MATH')"
        :options="[
          { value: 'MATH', label: '数学' },
          { value: 'SCIENCE', label: '科学' },
        ]"
        control-label="任务学科"
        variant="field"
        :disabled="disabled"
        @update:model-value="parameter('subject', $event)"
    /></view>
    <view
      ><text class="client-label"
        >教材版本 <text class="teaching-optional">选填</text></text
      ><input
        :value="String(modelValue.textbookVersion || '')"
        class="client-input"
        maxlength="40"
        placeholder="例如：人教版"
        :disabled="disabled"
        @input="parameter('textbookVersion', input($event))"
    /></view>
    <view
      ><text class="client-label"
        >年级 <text class="teaching-optional">选填</text></text
      ><KbSelect
        :model-value="String(modelValue.grade || '')"
        :options="gradeOptions"
        control-label="任务年级"
        variant="field"
        :disabled="disabled"
        @update:model-value="parameter('grade', $event)"
    /></view>
    <view
      ><text class="client-label"
        >学期 <text class="teaching-optional">选填</text></text
      ><KbSelect
        :model-value="String(modelValue.term || '')"
        :options="[
          { value: '', label: '未指定' },
          { value: 'FIRST', label: '上学期' },
          { value: 'SECOND', label: '下学期' },
        ]"
        control-label="任务学期"
        variant="field"
        :disabled="disabled"
        @update:model-value="parameter('term', $event)"
    /></view>
  </view>
</template>
<style scoped>
.teaching-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  column-gap: 12px;
}
.teaching-fields > view {
  min-width: 0;
}
.teaching-optional {
  color: #a59cb7;
  font-size: 11px;
  font-weight: 400;
  margin-left: 4px;
}
.teaching-fields .client-label {
  height: 20px;
  line-height: 20px;
  white-space: nowrap;
  margin: 16px 0 8px;
}
.teaching-fields .client-input {
  height: 44px;
  min-height: 44px;
  box-sizing: border-box;
  padding: 0 12px;
  background: #f7f5fb;
  border-radius: 9px;
}
.teaching-fields :deep(.u-select__label) {
  height: 44px;
  min-height: 44px;
}
</style>
