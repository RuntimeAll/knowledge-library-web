<script setup lang="ts">
import {
  relatedProductLabel,
  type RelatedProduct,
} from "../../core/product-library";
defineProps<{ products: RelatedProduct[] }>();
defineEmits<{ open: [id: string] }>();
</script>
<template>
  <view class="client-card"
    ><text class="client-title">关联成品</text
    ><text v-if="!products.length" class="client-hint">暂未建立关联成品。</text
    ><button
      v-for="product in products"
      :key="product.relationId"
      class="related-product"
      @click="$emit('open', product.workId)"
    >
      <view
        ><text class="related-type">{{ relatedProductLabel(product) }}</text
        ><text class="related-title">{{ product.title }}</text
        ><text v-if="product.currentVersionNo" class="related-version"
          >当前版本 {{ product.currentVersionNo }}</text
        ></view
      ><up-icon name="arrow-right" size="15" color="#b6a9c8" /></button
  ></view>
</template>
<style scoped>
.related-product {
  background: transparent;
  display: flex;
  align-items: center;
  gap: 15px;
  justify-content: space-between;
  margin: 0;
  padding: 18px 0 0;
  text-align: left;
  width: 100%;
  line-height: 1.6;
}
.related-product::after {
  border: 0;
}
.related-product > view {
  flex: 1;
  min-width: 0;
}
.related-type {
  display: block;
  font-size: 11px;
  color: #ad9dbc;
}
.related-title {
  display: block;
  font-size: 14px;
  color: #70607e;
  overflow-wrap: anywhere;
  margin-top: 5px;
}
.related-version {
  display: block;
  font-size: 11px;
  color: #aea2b8;
  margin-top: 5px;
}
</style>
