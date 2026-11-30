<script setup lang="ts">
import { ref, watch } from "vue";
import { onLoad, onShow, onHide, onUnload } from "@dcloudio/uni-app";
import KbPage from "../../components/ui/KbPage.vue";
import ProductFiles from "../../components/business/ProductFiles.vue";
import RelatedProducts from "../../components/business/RelatedProducts.vue";
import { useProductLibraryStore } from "../../stores/product-library";
import {
  productLabel,
  productSubjects,
  type ProductFile,
} from "../../core/product-library";
import { productFilePath } from "../../adapters/client/products";
import {
  closeRemotePreview,
  downloadRemoteFile,
  openRemoteFile,
  type RemotePreview,
} from "../../adapters/platform/remote-files";
import { readClientSession } from "../../adapters/client/session";
import { go } from "../../adapters/platform/navigation";
import { ensureSession } from "../../adapters/platform/auth";
// #ifdef H5
import ProductPreview from "../../adapters/platform/ProductPreview.h5.vue";
// #endif
const library = useProductLibraryStore(),
  id = ref(""),
  fileError = ref(""),
  busyFile = ref(""),
  busyAction = ref(""),
  preview = ref<RemotePreview | null>(null);
let fileRequest = 0;
onLoad((query) => {
  id.value = String(query?.id || "");
});
onShow(() => {
  library.restoreSession();
  if (!ensureSession("pages/product-detail/index")) return;
  void library.loadOptions();
  if (id.value) void library.loadDetail(id.value);
});
watch(
  () => library.sessionRequired,
  (required) => {
    if (required) {
      closePreview();
      ensureSession("pages/product-detail/index");
    }
  },
);
function closePreview() {
  closeRemotePreview(preview.value);
  preview.value = null;
}
function stop() {
  library.stopDetail();
  fileRequest++;
  busyFile.value = "";
  closePreview();
}
onHide(stop);
onUnload(stop);
async function fileAction(file: ProductFile, action: "preview" | "download") {
  if (busyFile.value || !file.available) return;
  const request = ++fileRequest,
    token = readClientSession()?.token;
  busyFile.value = file.id;
  busyAction.value = action;
  fileError.value = "";
  try {
    const path = productFilePath(id.value, file.id);
    if (action === "download") await downloadRemoteFile(path, file);
    else {
      const result = await openRemoteFile(path, file);
      if (request !== fileRequest || token !== readClientSession()?.token)
        closeRemotePreview(result);
      else {
        closePreview();
        preview.value = result;
      }
    }
  } catch (error) {
    if (library.rejectSession(error, token || "")) return;
    if (request === fileRequest && token === readClientSession()?.token)
      fileError.value =
        error instanceof Error ? error.message : "文件暂时无法取用";
  } finally {
    if (request === fileRequest) busyFile.value = "";
  }
}
function openRelated(workId: string) {
  go(`/pages/product-detail/index?id=${encodeURIComponent(workId)}`);
}
</script>
<template>
  <KbPage title="成品详情" :subtitle="library.detail?.title" backable>
    <view v-if="library.detailError" class="client-card"
      ><text class="client-error">{{ library.detailError }}</text
      ><button
        class="client-action"
        @click="
          library.sessionRequired
            ? ensureSession('pages/product-detail/index')
            : library.loadDetail(id)
        "
      >
        {{ library.sessionRequired ? "去登录" : "重新读取" }}
      </button></view
    >
    <text v-else-if="library.detailLoading" class="client-empty"
      >正在读取当前成品……</text
    >
    <view v-else-if="library.detail">
      <view class="client-card"
        ><text class="client-title">{{ library.detail.title }}</text
        ><text class="client-hint"
          >{{
            productLabel(
              library.detail.resourceType,
              library.options.resourceTypes,
              "教学资料",
            )
          }}<text v-if="library.detail.subject">
            ·
            {{
              productLabel(library.detail.subject, productSubjects, "其他学科")
            }}</text
          ></text
        ><text v-if="library.detail.currentVersion" class="current-version"
          >当前有效版本 {{ library.detail.currentVersion.versionNo }}</text
        ></view
      >
      <text v-if="fileError" class="client-error">{{ fileError }}</text>
      <ProductFiles
        v-if="library.detail.currentVersion"
        :files="library.detail.currentVersion.files"
        :busy-file="busyFile"
        :busy-action="busyAction"
        @preview="fileAction($event, 'preview')"
        @download="fileAction($event, 'download')"
      />
      <view v-else class="client-empty"
        >这份资料当前没有可取用的有效版本。</view
      >
      <RelatedProducts :products="library.detail.related" @open="openRelated" />
    </view>
    <view v-else class="client-empty">尚未读取到成品内容。</view>
    <!-- #ifdef H5 -->
    <ProductPreview v-if="preview" :preview="preview" @close="closePreview" />
    <!-- #endif -->
  </KbPage>
</template>
<style scoped>
.current-version {
  display: inline-block;
  font-size: 11px;
  padding: 5px 10px;
  margin-top: 14px;
  border-radius: 8px;
  background: #f0eafa;
  color: #977bbb;
}
</style>
