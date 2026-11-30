<script setup lang="ts">
import type { ProductFile } from "../../core/product-library";
import { productRoleLabel, productFileKind } from "../../core/product-library";
defineProps<{ file: ProductFile; busyFile: string; busyAction: string }>();
defineEmits<{ preview: [file: ProductFile]; download: [file: ProductFile] }>();
</script>
<template>
  <view class="file-entry">
    <view class="client-row"
      ><text class="file-role">{{ productRoleLabel(file.role) }}</text
      ><text class="file-size"
        >{{ (file.size / 1024 / 1024).toFixed(2) }} MB<text
          v-if="file.pageCount"
        >
          · {{ file.pageCount }} 页</text
        ></text
      ></view
    >
    <text class="file-name">{{ file.fileName }}</text>
    <view class="file-buttons"
      ><button
        v-if="!['other', 'document'].includes(productFileKind(file))"
        class="client-action preview-button"
        :disabled="!file.available || !!busyFile"
        @click="$emit('preview', file)"
      >
        {{
          busyFile === file.id && busyAction === "preview"
            ? "正在打开…"
            : "预览"
        }}</button
      ><button
        class="client-action"
        :disabled="!file.available || !!busyFile"
        @click="$emit('download', file)"
      >
        {{
          busyFile === file.id && busyAction === "download"
            ? "正在取用…"
            : "下载文件"
        }}</button
      ><text v-if="!file.available" class="client-hint"
        >文件暂不可取用</text
      ></view
    >
  </view>
</template>
<style scoped>
.file-role {
  font-size: 14px;
  font-weight: 600;
  color: #61536e;
}
.file-size {
  font-size: 11px;
  color: #a298ae;
  flex-shrink: 0;
}
.file-name {
  display: block;
  font-size: 12px;
  line-height: 1.8;
  color: #a099ad;
  overflow-wrap: anywhere;
  margin-top: 6px;
}
.file-buttons {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 15px;
}
.file-buttons .client-action {
  min-width: 82px;
}
.preview-button {
  background: #7963c9;
  color: #fff;
}
.file-entry .client-row {
  gap: 8px;
}
</style>
