<script setup lang="ts">
import { computed, ref } from "vue";
import KbSelect from "../ui/KbSelect.vue";
import {
  productContentTypes,
  productLabel,
  productSubjects,
  updateProductFilter,
  type ProductFilters,
  type ProductFilterOptions,
  type ProductLookupKind,
  type ProductOption,
} from "../../core/product-library";
const props = defineProps<{
  modelValue: ProductFilters;
  options: ProductFilterOptions;
  optionError?: string;
  loading: boolean;
}>();
const emit = defineEmits<{
  "update:modelValue": [value: ProductFilters];
  search: [];
  reset: [];
  clear: [];
  lookup: [kind: ProductLookupKind];
  retryOptions: [];
}>();
const advanced = ref(false);
const subjectSelect = ref<InstanceType<typeof KbSelect>>();
const detailSelects = ref<InstanceType<typeof KbSelect>[]>([]);
function close() {
  subjectSelect.value?.close();
  detailSelects.value.forEach((select) => select.close());
}
defineExpose({ close });
const title = computed({
  get: () => props.modelValue.title,
  set: (value: string) => update("title", value),
});
function update(key: keyof ProductFilters, value: string) {
  emit("update:modelValue", updateProductFilter(props.modelValue, key, value));
}
function withAll(values: ProductOption[]) {
  return [{ value: "", label: "不限" }, ...values];
}
function clearLookup(kind: ProductLookupKind) {
  emit("update:modelValue", {
    ...props.modelValue,
    ...(kind === "kp"
      ? { kpId: "", kpLabel: "" }
      : {
          outlineId: "",
          outlineNodeId: "",
          outlineLabel: "",
          kpId: "",
          kpLabel: "",
        }),
  });
}
const detailFields = computed(() => [
  {
    key: "textbookVersion" as const,
    label: "教材版本",
    options: props.options.textbookVersions,
  },
  { key: "grade" as const, label: "年级", options: props.options.grades },
  { key: "term" as const, label: "学期", options: props.options.terms },
  {
    key: "containsRole" as const,
    label: "包含内容",
    options: productContentTypes,
  },
]);
</script>
<template>
  <view class="product-filter">
    <view class="product-search"
      ><up-icon name="search" size="20" color="#a69cb8" /><input
        v-model="title"
        placeholder="搜索资料名称"
        maxlength="200"
        confirm-type="search"
        aria-label="搜索资料名称"
        @confirm="$emit('search')"
      /><button :disabled="loading" @click="$emit('search')">搜索</button></view
    >
    <view class="product-quick">
      <KbSelect
        ref="subjectSelect"
        class="subject-select"
        :model-value="modelValue.subject"
        :options="[{ value: '', label: '全部学科' }, ...productSubjects]"
        control-label="筛选学科"
        variant="chip"
        placeholder="全部学科"
        @update:model-value="update('subject', $event)"
      />
      <button class="filter-chip" @click="$emit('lookup', 'type')">
        {{
          productLabel(
            modelValue.resourceType,
            options.resourceTypes,
            "成品分类",
          )
        }}<up-icon name="arrow-down" size="13px" color="#a396ba" />
      </button>
      <button
        class="filter-chip filter-more"
        :class="{ active: advanced }"
        @click="advanced = !advanced"
      >
        筛选
        <up-icon
          :name="advanced ? 'arrow-up' : 'arrow-down'"
          size="13px"
          color="#a396ba"
        />
      </button>
    </view>
    <view v-if="advanced" class="product-advanced">
      <view class="advanced-grid">
        <view v-for="field in detailFields" :key="field.key">
          <text class="filter-label">{{ field.label }}</text>
          <KbSelect
            ref="detailSelects"
            :model-value="modelValue[field.key]"
            :options="withAll(field.options)"
            :control-label="`筛选${field.label}`"
            variant="field"
            placeholder="不限"
            @update:model-value="update(field.key, $event)"
          />
        </view>
      </view>
      <view class="filter-lookup"
        ><text class="filter-label">教材大纲</text
        ><button @click="$emit('lookup', 'outline')">
          {{ modelValue.outlineLabel || "选择教材大纲" }}</button
        ><button
          v-if="modelValue.outlineId"
          class="clear"
          aria-label="清除大纲"
          @click="clearLookup('outline')"
        >
          清除
        </button></view
      >
      <view class="filter-lookup"
        ><text class="filter-label">考点</text
        ><button @click="$emit('lookup', 'kp')">
          {{ modelValue.kpLabel || "选择考点" }}</button
        ><button
          v-if="modelValue.kpId"
          class="clear"
          aria-label="清除考点"
          @click="clearLookup('kp')"
        >
          清除
        </button></view
      >
      <view class="filter-actions"
        ><button
          class="client-action"
          :disabled="loading"
          @click="$emit('clear')"
        >
          清空条件</button
        ><button
          class="client-action"
          :disabled="loading"
          @click="$emit('reset')"
        >
          恢复默认</button
        ><button
          class="client-action apply"
          :disabled="loading"
          @click="$emit('search')"
        >
          应用筛选
        </button></view
      >
    </view>
    <view v-if="optionError" class="filter-option-error"
      ><text class="client-hint">{{ optionError }}</text
      ><button class="client-action" @click="$emit('retryOptions')">
        重试选项
      </button></view
    >
  </view>
</template>
<style scoped>
.product-filter {
  margin-bottom: 20px;
}
.product-search {
  display: flex;
  align-items: center;
  gap: 9px;
  background: white;
  border: 1px solid #eae6f2;
  border-radius: 15px;
  padding: 7px 8px 7px 13px;
}
.product-search input {
  min-width: 0;
  flex: 1;
  height: 35px;
  font-size: 14px;
}
.product-search button {
  font-size: 12px;
  padding: 0 13px;
  border-radius: 10px;
  line-height: 34px;
  color: #fff;
  background: #7963c9;
  margin: 0;
}
.product-search button::after,
.filter-chip::after,
.filter-lookup button::after {
  border: 0;
}
.product-quick {
  display: flex;
  gap: 8px;
  margin-top: 12px;
  align-items: center;
  flex-wrap: wrap;
}
.filter-chip {
  display: flex;
  align-items: center;
  gap: 8px;
  border: 1px solid #e9e5f2;
  border-radius: 10px;
  background: white;
  padding: 8px 10px;
  color: #888097;
  font-size: 12px;
  line-height: 1.6;
  max-width: 220px;
  overflow-wrap: anywhere;
  min-height: 44px;
}
.subject-select {
  min-width: 100px;
  max-width: 220px;
}
.filter-more {
  margin: 0 0 0 auto;
}
.filter-more.active {
  background: #eee8ff;
  color: #7963c9;
}
.product-advanced {
  margin-top: 12px;
  background: #fff;
  padding: 17px;
  border-radius: 16px;
  border: 1px solid #eee9f7;
}
.advanced-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 15px 12px;
}
.filter-label {
  display: block;
  color: #9f96ad;
  font-size: 11px;
  margin-bottom: 7px;
}
.filter-lookup {
  margin-top: 15px;
  display: flex;
  align-items: center;
  gap: 10px;
}
.filter-lookup > .filter-label {
  margin: 0;
  width: 54px;
  flex-shrink: 0;
}
.filter-lookup button {
  font-size: 12px;
  background: #f7f5fb;
  color: #817295;
  padding: 7px 10px;
  margin: 0;
  line-height: 1.7;
  text-align: left;
  flex: 1;
  overflow-wrap: anywhere;
}
.filter-lookup .clear {
  background: transparent;
  color: #b1a6c2;
  flex: none;
  padding: 5px;
}
.filter-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 18px;
}
.apply {
  background: #7963c9;
  color: #fff;
}
</style>
