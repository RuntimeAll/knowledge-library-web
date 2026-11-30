<script setup lang="ts">
import { computed } from "vue";
import type { RemotePreview } from "./remote-files";
import ProductPdf from "./ProductPdf.h5.vue";
const props = defineProps<{ preview: RemotePreview }>();
defineEmits<{ close: [] }>();
const htmlSource = computed(
  () =>
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; media-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'">${props.preview.html}`,
);
</script>
<template>
  <div
    class="product-preview"
    role="dialog"
    aria-modal="true"
    :aria-label="preview.title"
  >
    <header>
      <strong>{{ preview.title }}</strong
      ><button type="button" aria-label="关闭预览" @click="$emit('close')">
        关闭
      </button>
    </header>
    <p v-if="preview.kind === 'html'" class="preview-note">
      课件在隔离窗口中打开；外部资源可能不可用，可下载后离线查看。
    </p>
    <iframe
      v-if="preview.kind === 'html'"
      :title="preview.title"
      sandbox="allow-scripts"
      referrerpolicy="no-referrer"
      :srcdoc="htmlSource"
    />
    <ProductPdf v-else-if="preview.kind === 'pdf'" :url="preview.url" />
    <img
      v-else-if="preview.kind === 'image'"
      :src="preview.url"
      :alt="preview.title"
    />
    <video
      v-else-if="preview.kind === 'video'"
      :src="preview.url"
      controls
      playsinline
    />
  </div>
</template>
<style scoped>
.product-preview {
  position: fixed;
  inset: 0;
  background: #f7f8fc;
  z-index: 10000;
  display: flex;
  flex-direction: column;
  padding-top: env(safe-area-inset-top);
  padding-bottom: env(safe-area-inset-bottom);
}
header {
  display: flex;
  align-items: center;
  gap: 15px;
  padding: 14px 18px;
  background: #fff;
  border-bottom: 1px solid #eeedf5;
}
strong {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
  font: 600 14px/1.5 system-ui;
}
button {
  border: 0;
  border-radius: 10px;
  padding: 10px 15px;
  background: #f0edfb;
  color: #6c5ce7;
  white-space: nowrap;
}
iframe {
  width: 100%;
  flex: 1;
  min-height: 0;
  border: 0;
  background: #fff;
}
img {
  object-fit: contain;
  width: 100%;
  min-height: 0;
  flex: 1;
}
video {
  width: 100%;
  flex: 1;
  min-height: 0;
}
.preview-note {
  margin: 0;
  padding: 9px 16px;
  font: 12px/1.6 system-ui;
  color: #858296;
  background: #f1eefb;
}
</style>
