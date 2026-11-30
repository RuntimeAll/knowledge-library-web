<script setup lang="ts">
import {
  productLabel,
  productSubjects,
  type ProductSummary,
  type ProductOption,
} from "../../core/product-library";
defineProps<{ product: ProductSummary; resourceTypes: ProductOption[] }>();
defineEmits<{ open: [id: string] }>();
</script>
<template>
  <button class="product-card" @click="$emit('open', product.id)">
    <view class="product-card-top"
      ><view class="product-symbol"
        ><up-icon name="file-text" size="25" color="#7963c9" /></view
      ><text class="product-card-type"
        >{{ productLabel(product.resourceType, resourceTypes, "教学资料")
        }}<text v-if="product.subject">
          ·
          {{ productLabel(product.subject, productSubjects, "其他学科") }}</text
        ></text
      ><up-icon name="arrow-right" size="14" color="#b2adbf"
    /></view>
    <text class="product-card-title">{{ product.title }}</text>
    <view class="product-card-meta"
      ><text>当前版本 {{ product.currentVersionNo }}</text
      ><text>{{ product.fileCount }} 个内容文件</text
      ><text v-if="product.relatedCount"
        >{{ product.relatedCount }} 份关联成品</text
      ></view
    >
    <view class="product-card-tags"
      ><text>主内容</text
      ><text v-if="product.contentTypes.includes('ANSWER_INLINE')"
        >含教师答案</text
      ><text v-if="product.contentTypes.includes('ANSWER_ONLY')"
        >含独立答案</text
      ><text v-if="product.contentTypes.includes('SOURCE')">含源稿</text></view
    >
  </button>
</template>
<style scoped>
.product-card {
  display: block;
  text-align: left;
  width: 100%;
  background: white;
  border: 1px solid #e9e6f2;
  border-radius: 20px;
  margin: 0 0 15px;
  padding: 20px;
  line-height: 1.6;
}
.product-card::after {
  border: 0;
}
.product-card-top {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 15px;
}
.product-symbol {
  width: 42px;
  height: 42px;
  display: flex;
  justify-content: center;
  align-items: center;
  background: #f4f0ff;
  border-radius: 13px;
}
.product-card-type {
  flex: 1;
  color: #9690a8;
  font-size: 12px;
}
.product-card-title {
  display: block;
  font-size: 17px;
  font-weight: 650;
  color: #39354f;
  overflow-wrap: anywhere;
}
.product-card-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 7px 14px;
  color: #9c96ad;
  font-size: 11px;
  margin-top: 8px;
}
.product-card-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 15px;
}
.product-card-tags > text {
  font-size: 11px;
  padding: 3px 8px;
  border-radius: 6px;
  background: #f3effc;
  color: #8a75b6;
}
</style>
