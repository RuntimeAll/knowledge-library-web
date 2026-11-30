<script setup lang="ts">
import { computed } from "vue";
import {
  productFileGroups,
  type ProductFile,
} from "../../core/product-library";
import ProductFileEntry from "./ProductFileEntry.vue";
const props = defineProps<{
  files: ProductFile[];
  busyFile: string;
  busyAction: string;
}>();
defineEmits<{ preview: [file: ProductFile]; download: [file: ProductFile] }>();
const groups = computed(() => productFileGroups(props.files));
const supplements = computed(() =>
  props.files.filter((file) => ["SOURCE", "ATTACHMENT"].includes(file.role)),
);
</script>
<template>
  <view>
    <view
      v-for="group in groups"
      :key="group.main.id"
      class="client-card main-content"
    >
      <text
        v-if="group.representative.id !== group.main.id"
        class="client-hint"
      >
        原题文件暂不可取用，可先查看同版教师版。
      </text>
      <ProductFileEntry
        :file="group.representative"
        :busy-file="busyFile"
        :busy-action="busyAction"
        @preview="$emit('preview', $event)"
        @download="$emit('download', $event)"
      />
      <view v-if="group.answers.length" class="answer-panel"
        ><text class="answer-heading">这份内容的配套答案</text
        ><view
          v-for="answer in group.answers"
          :key="answer.id"
          class="answer-entry"
          ><ProductFileEntry
            :file="answer"
            :busy-file="busyFile"
            :busy-action="busyAction"
            @preview="$emit('preview', $event)"
            @download="$emit('download', $event)" /></view
      ></view>
    </view>
    <view v-if="supplements.length" class="client-card"
      ><text class="client-title">配套文件</text
      ><view v-for="file in supplements" :key="file.id" class="supplement-entry"
        ><ProductFileEntry
          :file="file"
          :busy-file="busyFile"
          :busy-action="busyAction"
          @preview="$emit('preview', $event)"
          @download="$emit('download', $event)" /></view
    ></view>
    <text v-if="!groups.length" class="client-empty"
      >当前没有可展示的主内容。</text
    >
  </view>
</template>
<style scoped>
.answer-panel {
  margin-top: 20px;
  border-left: 2px solid #ded4f4;
  padding: 16px 0 0 15px;
  border-top: 1px solid #f0eaf8;
}
.answer-heading {
  display: block;
  color: #a290b4;
  font-size: 11px;
  margin-bottom: 16px;
}
.answer-entry + .answer-entry {
  border-top: 1px solid #eee8f7;
  margin-top: 18px;
  padding-top: 18px;
}
.supplement-entry {
  padding-top: 18px;
}
.supplement-entry + .supplement-entry {
  margin-top: 18px;
  border-top: 1px solid #f0eaf8;
}
</style>
