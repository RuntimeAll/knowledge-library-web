<script setup lang="ts">
import { ref, watch } from "vue";
import { onShow, onHide, onUnload } from "@dcloudio/uni-app";
import KbPage from "../../components/ui/KbPage.vue";
import ProductCard from "../../components/business/ProductCard.vue";
import ProductFilters from "../../components/business/ProductFilters.vue";
import ProductLookup from "../../components/business/ProductLookup.vue";
import {
  newProductFilters,
  type ProductLookupItem,
  type ProductLookupKind,
} from "../../core/product-library";
import { useProductLibraryStore } from "../../stores/product-library";
import { go } from "../../adapters/platform/navigation";
import { ensureSession } from "../../adapters/platform/auth";
import { useProductLookupStore } from "../../stores/product-lookup";
import { readClientSession } from "../../adapters/client/session";
const library = useProductLibraryStore();
const hierarchy = useProductLookupStore();
const filters = ref({ ...library.filters });
const filterControls = ref<InstanceType<typeof ProductFilters>>();
let active = false;
onShow(async () => {
  active = true;
  library.restoreSession();
  if (!ensureSession("pages/library/index")) return;
  filters.value = { ...library.filters };
  void library.loadOptions();
  await refresh();
});
watch(
  () => library.sessionRequired,
  (required) => {
    if (required) ensureSession("pages/library/index");
  },
);
function stop() {
  active = false;
  filterControls.value?.close();
  library.stopList();
  hierarchy.close();
}
onHide(stop);
onUnload(stop);
watch(
  () => library.token,
  () => filterControls.value?.close(),
);
function search() {
  void library.loadPage(filters.value, 1);
}
function clear() {
  filters.value = newProductFilters();
  search();
}
async function refresh(resetDefaults = false) {
  const token = readClientSession()?.token;
  await library.open(resetDefaults);
  if (
    active &&
    token === readClientSession()?.token &&
    !library.sessionRequired
  )
    filters.value = { ...library.filters };
}
function reset() {
  void refresh(true);
}
async function lookup(kind: ProductLookupKind) {
  const token = readClientSession()?.token;
  if (kind === "type" && !library.optionsLoaded) await library.loadOptions();
  if (!active || token !== readClientSession()?.token) return;
  await hierarchy.open(kind, filters.value, library.options.resourceTypes);
  if (kind === "type" && library.optionError)
    hierarchy.error = library.optionError;
}
function select(item: ProductLookupItem) {
  if (hierarchy.kind === "type") filters.value.resourceType = item.id;
  else if (hierarchy.kind === "kp") {
    filters.value.kpId = item.id;
    filters.value.kpLabel =
      (item.path || hierarchy.path).map((part) => part.label).join(" / ") ||
      item.label;
  } else {
    const path = item.path || hierarchy.path;
    filters.value.outlineId = hierarchy.outline?.id || item.id;
    filters.value.outlineNodeId =
      hierarchy.outline && path.length > 1 ? item.id : "";
    filters.value.outlineLabel =
      path.map((part) => part.label).join(" / ") || item.label;
    filters.value.kpId = "";
    filters.value.kpLabel = "";
  }
  hierarchy.close();
}
function open(id: string) {
  go(`/pages/product-detail/index?id=${encodeURIComponent(id)}`);
}
</script>
<template>
  <KbPage title="成品库" subtitle="做好的资料，都在这里">
    <template #action
      ><button
        class="client-action"
        :disabled="library.loading || library.initializing"
        @click="refresh()"
      >
        刷新
      </button></template
    >
    <ProductFilters
      ref="filterControls"
      v-if="!library.sessionRequired"
      v-model="filters"
      :options="library.options"
      :option-error="library.optionError"
      :loading="library.loading || library.initializing"
      @search="search"
      @reset="reset"
      @clear="clear"
      @lookup="lookup"
      @retry-options="library.loadOptions()"
    />
    <view
      v-if="library.filtersInitialized && !library.sessionRequired"
      class="preference-note"
      ><text>{{
        library.usingPreferences
          ? "已使用个人偏好，可临时调整"
          : "当前为本次筛选，不影响个人偏好"
      }}</text
      ><button @click="go('/pages/settings/index')">个人偏好</button></view
    >
    <view
      v-if="library.filtersInitialized && !library.sessionRequired"
      class="library-summary"
      ><text>{{
        library.loading ? "正在查找成品…" : `共 ${library.total} 份主成品`
      }}</text
      ><text>当前有效版本</text></view
    >
    <view v-if="library.error" class="client-card"
      ><text class="client-error">{{ library.error }}</text
      ><button
        class="client-action"
        @click="
          library.sessionRequired
            ? ensureSession('pages/library/index')
            : refresh()
        "
      >
        {{ library.sessionRequired ? "去登录" : "重新读取" }}
      </button></view
    >
    <view
      v-else-if="library.loading || library.initializing"
      class="client-empty"
      >{{
        library.initializing ? "正在读取个人偏好…" : "正在读取成品库…"
      }}</view
    >
    <view v-else
      ><ProductCard
        v-for="product in library.rows"
        :key="product.id"
        :product="product"
        :resource-types="library.options.resourceTypes"
        @open="open"
      /><view v-if="!library.rows.length" class="client-empty"
        >暂无匹配的成品。<text class="empty-hint"
          >可以调整筛选条件后再查找。</text
        ></view
      ></view
    >
    <view
      v-if="!library.error && library.total > library.pageSize"
      class="client-row library-pager"
      ><button
        class="client-action"
        :disabled="library.pageNum <= 1 || library.loading"
        @click="library.loadPage(undefined, library.pageNum - 1)"
      >
        上一页</button
      ><text
        >{{ library.pageNum }} /
        {{ Math.max(1, Math.ceil(library.total / library.pageSize)) }}</text
      ><button
        class="client-action"
        :disabled="
          library.pageNum * library.pageSize >= library.total || library.loading
        "
        @click="library.loadPage(undefined, library.pageNum + 1)"
      >
        下一页
      </button></view
    >
    <ProductLookup
      :visible="hierarchy.visible"
      :title="hierarchy.title"
      :rows="hierarchy.rows"
      :total="hierarchy.total"
      :page-num="hierarchy.pageNum"
      :page-size="hierarchy.pageSize"
      :path="hierarchy.path"
      :current="hierarchy.current"
      :searchable="hierarchy.searchable"
      :keyword="hierarchy.keyword"
      :loading="hierarchy.loading"
      :error="hierarchy.error"
      @close="hierarchy.close()"
      @select="select"
      @search="hierarchy.search"
      @page="hierarchy.load"
      @enter="hierarchy.enter"
      @back="hierarchy.back"
    />
  </KbPage>
</template>
<style scoped>
.library-summary {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  color: #a89db8;
  font-size: 11px;
  margin: 3px 3px 16px;
}
.preference-note {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  font-size: 11px;
  color: #a496b5;
  margin: 3px 3px 12px;
}
.preference-note button {
  margin: 0;
  padding: 4px 0;
  font-size: 11px;
  line-height: 1.4;
  background: transparent;
  color: #9278bc;
}
.preference-note button::after {
  border: 0;
}
.library-pager {
  margin: 25px 0;
  color: #a69ab5;
  font-size: 12px;
}
.empty-hint {
  display: block;
  margin-top: 8px;
  font-size: 12px;
  color: #b5acbf;
}
</style>
