<script setup lang="ts">
import { ref, watch } from "vue";
import type {
  ProductLookupItem,
  ProductPathItem,
} from "../../core/product-library";
const props = defineProps<{
  visible: boolean;
  title: string;
  rows: ProductLookupItem[];
  total: number;
  pageNum: number;
  pageSize: number;
  path: ProductPathItem[];
  current: ProductPathItem | null;
  searchable: boolean;
  keyword: string;
  loading: boolean;
  error: string;
}>();
const emit = defineEmits<{
  close: [];
  search: [keyword: string];
  page: [page: number];
  enter: [item: ProductLookupItem];
  back: [index: number];
  select: [item: ProductLookupItem];
}>();
const searchTerm = ref("");
watch(
  () => props.visible,
  (visible) => {
    if (visible) searchTerm.value = "";
  },
);
watch(
  () => props.keyword,
  (value) => {
    searchTerm.value = value;
  },
);
</script>
<template>
  <view v-if="visible" class="lookup-cover" @click.self="$emit('close')">
    <view class="lookup-sheet">
      <view class="client-row"
        ><text class="client-title">{{ title }}</text
        ><button class="client-action" @click="$emit('close')">
          关闭
        </button></view
      >
      <scroll-view scroll-x class="lookup-path"
        ><view class="lookup-crumbs"
          ><button @click="$emit('back', -1)">全部</button
          ><template v-for="(part, index) in path" :key="part.id"
            ><text>›</text
            ><button @click="$emit('back', index)">
              {{ part.label }}
            </button></template
          ></view
        ></scroll-view
      >
      <button
        v-if="current"
        class="lookup-current"
        @click="$emit('select', current)"
      >
        选择当前层：{{ current.label }}
      </button>
      <view v-if="searchable" class="lookup-search"
        ><input
          v-model="searchTerm"
          :placeholder="`搜索${title}`"
          confirm-type="search"
          @confirm="emit('search', searchTerm)"
        /><button
          class="client-action"
          :disabled="loading"
          @click="emit('search', searchTerm)"
        >
          搜索
        </button></view
      >
      <view v-if="error" class="lookup-error"
        ><text class="client-error">{{ error }}</text
        ><button class="client-action" @click="$emit('page', pageNum)">
          重新读取
        </button></view
      >
      <scroll-view scroll-y class="lookup-results">
        <text v-if="loading" class="client-empty">正在查找……</text>
        <view v-else
          ><view v-for="item in rows" :key="item.id" class="lookup-item">
            <button
              class="lookup-label"
              @click="
                item.hasChildren ? $emit('enter', item) : $emit('select', item)
              "
            >
              <text>{{ item.label }}</text
              ><text
                v-if="item.detail || (item.path?.length || 0) > 1"
                class="lookup-detail"
                >{{
                  item.detail ||
                  item.path?.map((part) => part.label).join(" / ")
                }}</text
              ></button
            ><button
              v-if="item.hasChildren"
              class="lookup-select"
              @click="$emit('select', item)"
            >
              选择</button
            ><button
              v-if="item.hasChildren"
              class="lookup-next"
              :aria-label="`进入${item.label}`"
              @click="$emit('enter', item)"
            >
              ›
            </button></view
          ><text v-if="!rows.length && !error" class="client-empty"
            >没有匹配的条目</text
          ></view
        >
      </scroll-view>
      <view v-if="total > pageSize" class="client-row lookup-pager"
        ><button
          class="client-action"
          :disabled="loading || pageNum <= 1"
          @click="emit('page', pageNum - 1)"
        >
          上一页</button
        ><text
          >{{ pageNum }} / {{ Math.max(1, Math.ceil(total / pageSize)) }}</text
        ><button
          class="client-action"
          :disabled="loading || pageNum * pageSize >= total"
          @click="emit('page', pageNum + 1)"
        >
          下一页
        </button></view
      >
    </view>
  </view>
</template>
<style scoped>
.lookup-cover {
  position: fixed;
  inset: 0;
  z-index: 2000;
  background: #28223f55;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.lookup-sheet {
  background: #fff;
  border-radius: 24px 24px 0 0;
  padding: 22px 20px calc(22px + env(safe-area-inset-bottom));
  width: 100%;
  max-width: 760px;
  max-height: 86vh;
  display: flex;
  flex-direction: column;
}
.lookup-search {
  display: flex;
  gap: 8px;
  margin: 18px 0;
}
.lookup-search input {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  background: #f7f5fb;
  border-radius: 10px;
  padding: 9px 12px;
  height: 38px;
}
.lookup-results {
  height: 40vh;
  min-height: 120px;
}
.lookup-item {
  display: flex;
  align-items: center;
  text-align: left;
  width: 100%;
  border: 0;
  border-bottom: 1px solid #f0edf5;
  font-size: 14px;
  line-height: 1.6;
  padding: 16px 4px;
  color: #635871;
  background: #fff;
  border-radius: 0;
  overflow-wrap: anywhere;
}
.lookup-path {
  margin-top: 14px;
  white-space: nowrap;
}
.lookup-crumbs {
  display: flex;
  gap: 8px;
  align-items: center;
  width: max-content;
  color: #b8afc8;
}
.lookup-crumbs button {
  margin: 0;
  padding: 6px 0;
  line-height: 1.5;
  font-size: 12px;
  color: #9683b5;
  background: transparent;
  border: 0;
}
.lookup-crumbs button::after,
.lookup-label::after,
.lookup-next::after,
.lookup-select::after,
.lookup-current::after {
  border: 0;
}
.lookup-current {
  text-align: left;
  margin: 12px 0;
  padding: 11px 13px;
  border-radius: 10px;
  background: #f2edfc;
  color: #8265b6;
  font-size: 12px;
  line-height: 1.6;
}
.lookup-label {
  min-width: 0;
  flex: 1;
  text-align: left;
  padding: 0;
  margin: 0;
  background: transparent;
  color: inherit;
  line-height: 1.6;
  font-size: 14px;
}
.lookup-detail {
  display: block;
  font-size: 11px;
  color: #afa5bd;
  margin-top: 4px;
}
.lookup-select,
.lookup-next {
  margin: 0 0 0 8px;
  background: #f5f1fc;
  color: #9276b8;
  font-size: 11px;
  border-radius: 8px;
  line-height: 30px;
  padding: 0 10px;
}
.lookup-next {
  background: transparent;
  font-size: 22px;
}
.lookup-error {
  margin: 10px 0;
}
.lookup-item::after {
  border: 0;
}
.lookup-pager {
  margin-top: 16px;
  font-size: 12px;
  color: #a69cb6;
}
</style>
