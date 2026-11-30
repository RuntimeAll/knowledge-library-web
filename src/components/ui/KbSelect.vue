<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from "vue";
const props = withDefaults(
  defineProps<{
    modelValue: string;
    options: { value: string; label: string }[];
    placeholder?: string;
    disabled?: boolean;
    variant?: "plain" | "chip" | "field";
    controlLabel: string;
  }>(),
  { placeholder: "请选择", disabled: false, variant: "plain" },
);
const emit = defineEmits<{ "update:modelValue": [value: string] }>();
const select = ref<{ closeSelect: () => void }>();
// The library treats an empty current key as unselected; keep its keys separate
// from business values so the real empty-string “不限” option is selectable.
const items = computed(() =>
  props.options.map((option) => ({
    ...option,
    key: JSON.stringify([option.value]),
  })),
);
const currentKey = computed(
  () =>
    items.value.find((option) => option.value === props.modelValue)?.key || "",
);
const label = computed(
  () =>
    items.value.find((option) => option.value === props.modelValue)?.label ||
    props.modelValue ||
    props.placeholder,
);
function close() {
  select.value?.closeSelect();
}
function pick(key: string | number) {
  if (props.disabled) return;
  const option = items.value.find((item) => item.key === String(key));
  if (option) emit("update:modelValue", option.value);
}
watch([() => props.disabled, () => props.modelValue, items], close);
onBeforeUnmount(close);
onDeactivated(close);
defineExpose({ close });
</script>
<template>
  <view
    class="kb-select"
    :class="`kb-select--${variant}`"
    :aria-label="controlLabel"
    :aria-disabled="disabled"
  >
    <up-select
      ref="select"
      :current="currentKey"
      :options="items"
      key-name="key"
      label-name="label"
      :label="label"
      :disabled="disabled || !items.length"
      :show-options-label="true"
      placement="bottom"
      options-width="100%"
      max-height="240px"
      :arrow="false"
      :overlay-opacity="0"
      :duration="0"
      icon-size="14px"
      icon-color="#a396ba"
      active-color="#6c5ce7"
      item-color="#675d7d"
      @update:current="pick"
    >
      <template #text>
        <text class="kb-select__value">{{ label }}</text>
      </template>
    </up-select>
  </view>
</template>
<style scoped>
.kb-select {
  min-width: 0;
  max-width: 100%;
  color: #817295;
  font-size: 13px;
}
.kb-select :deep(.u-select__label) {
  min-height: 44px;
  gap: 10px;
  box-sizing: border-box;
}
.kb-select__value {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.kb-select--plain :deep(.u-select__label) {
  justify-content: flex-end;
}
.kb-select--chip :deep(.u-select__label) {
  padding: 0 10px;
  background: white;
  border: 1px solid #e9e5f2;
  border-radius: 10px;
  font-size: 12px;
}
.kb-select--field :deep(.u-select__label) {
  padding: 0 10px;
  background: #f7f5fb;
  border-radius: 9px;
  color: #675d7d;
}
.kb-select :deep(.u-select__options__wrap) {
  border-radius: 10px;
  box-shadow: 0 8px 28px #3830441f;
}
.kb-select :deep(.u-select__options) {
  border-radius: 10px;
  border-color: #eae6f2;
}
.kb-select :deep(.u-select__options_item) {
  min-height: 44px;
}
.kb-select :deep(.u-select__item_text) {
  overflow-wrap: anywhere;
  white-space: normal;
}
</style>
