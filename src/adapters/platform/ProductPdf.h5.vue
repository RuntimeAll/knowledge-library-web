<script setup lang="ts">
import { ref, watch, nextTick, onBeforeUnmount } from "vue";
import {
  getDocument,
  GlobalWorkerOptions,
  AnnotationMode,
  version,
  type PDFDocumentProxy,
  type PDFDocumentLoadingTask,
  type RenderTask,
} from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  mountPdfCanvas,
  pdfErrorDiagnostic,
  type PdfCanvasSurface,
} from "./pdf-canvas.h5";
const props = defineProps<{ url: string }>();
GlobalWorkerOptions.workerSrc = workerUrl;
const viewport = ref<HTMLElement>(),
  error = ref(""),
  errorCode = ref(""),
  busy = ref(false),
  pageNumber = ref(1),
  pageCount = ref(0);
let pdf: PDFDocumentProxy | undefined,
  loadingTask: PDFDocumentLoadingTask | undefined,
  renderingTask: RenderTask | undefined,
  generation = 0,
  renderGeneration = 0;
let surface: PdfCanvasSurface | undefined;
function dispose() {
  generation++;
  renderGeneration++;
  renderingTask?.cancel();
  renderingTask = undefined;
  void loadingTask?.destroy().catch(() => undefined);
  loadingTask = undefined;
  pdf = undefined;
  surface = undefined;
}
async function renderPage() {
  if (!pdf) return;
  const ticket = ++renderGeneration,
    previous = renderingTask;
  previous?.cancel();
  busy.value = true;
  try {
    if (previous) await previous.promise.catch(() => undefined);
    const page = await pdf.getPage(pageNumber.value);
    await nextTick();
    if (ticket !== renderGeneration || !viewport.value) return;
    if (!surface || surface.canvas.parentElement !== viewport.value)
      surface = mountPdfCanvas(viewport.value);
    const { canvas, context } = surface;
    const unscaled = page.getViewport({ scale: 1 });
    const width = Math.max(220, (viewport.value?.clientWidth || 360) - 20);
    const view = page.getViewport({
      scale: Math.min(2, width / unscaled.width),
    });
    const ratio = Math.min(
      window.devicePixelRatio || 1,
      2,
      Math.sqrt(16000000 / (view.width * view.height)),
    );
    canvas.width = Math.ceil(view.width * ratio);
    canvas.height = Math.ceil(view.height * ratio);
    canvas.style.width = `${view.width}px`;
    canvas.style.height = `${view.height}px`;
    canvas.setAttribute("aria-label", `PDF 第 ${pageNumber.value} 页`);
    renderingTask = page.render({
      canvas,
      canvasContext: context,
      viewport: view,
      transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
      annotationMode: AnnotationMode.DISABLE,
    });
    await renderingTask.promise;
  } catch (cause) {
    if (
      ticket === renderGeneration &&
      (cause as Error)?.name !== "RenderingCancelledException"
    ) {
      const diagnostic = pdfErrorDiagnostic(cause, "render", surface?.canvas);
      console.warn("[product-pdf-preview]", diagnostic);
      errorCode.value = `${diagnostic.phase}:${diagnostic.name}`;
      error.value = "PDF页面显示失败，请关闭预览后下载原件查看。";
    }
  } finally {
    if (ticket === renderGeneration) busy.value = false;
  }
}
watch(
  () => props.url,
  async (url) => {
    dispose();
    const ticket = generation;
    error.value = "";
    errorCode.value = "";
    busy.value = true;
    pageNumber.value = 1;
    pageCount.value = 0;
    try {
      if (!url.startsWith("blob:")) throw new Error("Invalid preview source");
      const data = new Uint8Array(await (await fetch(url)).arrayBuffer());
      if (ticket !== generation) return;
      const resources = `${import.meta.env.BASE_URL}pdfjs/${version}/`;
      const task = getDocument({
        data,
        cMapUrl: resources + "cmaps/",
        cMapPacked: true,
        standardFontDataUrl: resources + "standard_fonts/",
        wasmUrl: resources + "wasm/",
        iccUrl: resources + "iccs/",
        enableXfa: false,
      });
      loadingTask = task;
      const loaded = await task.promise;
      if (ticket !== generation) {
        await task.destroy();
        return;
      }
      pdf = loaded;
      pageCount.value = loaded.numPages;
      await renderPage();
    } catch (cause) {
      if (ticket === generation) {
        const diagnostic = pdfErrorDiagnostic(cause, "load", surface?.canvas);
        console.warn("[product-pdf-preview]", diagnostic);
        errorCode.value = `${diagnostic.phase}:${diagnostic.name}`;
        error.value =
          (cause as Error)?.name === "PasswordException"
            ? "此PDF已加密，请下载原件并使用密码打开。"
            : "PDF预览未完成，请关闭后重试，或下载原件查看。";
      }
    } finally {
      if (ticket === generation) busy.value = false;
    }
  },
  { immediate: true },
);
watch(pageNumber, renderPage);
onBeforeUnmount(dispose);
</script>
<template>
  <div class="pdf-preview">
    <p v-if="error" role="alert" class="pdf-error" :data-pdf-error="errorCode">
      {{ error }}
    </p>
    <template v-else
      ><div class="pdf-toolbar">
        <button
          type="button"
          :disabled="busy || pageNumber <= 1"
          @click="pageNumber--"
        >
          上一页</button
        ><span>第 {{ pageNumber }} / {{ pageCount || "—" }} 页</span
        ><button
          type="button"
          :disabled="busy || pageNumber >= pageCount"
          @click="pageNumber++"
        >
          下一页
        </button>
      </div>
      <p v-if="busy" class="pdf-loading">正在显示PDF……</p>
      <div ref="viewport" class="pdf-viewport" />
    </template>
  </div>
</template>
<style scoped>
.pdf-preview {
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
}
.pdf-toolbar {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 15px;
  padding: 12px;
  background: #fff;
  font-size: 12px;
  color: #8f819f;
}
.pdf-toolbar button {
  border: 0;
  border-radius: 9px;
  color: #7963c9;
  background: #f0ebfa;
  padding: 9px 12px;
  font-size: 12px;
}
.pdf-toolbar button:disabled {
  opacity: 0.4;
}
.pdf-viewport {
  flex: 1;
  min-height: 0;
  overflow: auto;
  text-align: center;
  padding: 10px;
}
.pdf-viewport :deep(canvas) {
  display: inline-block;
  background: #fff;
  box-shadow: 0 2px 10px #28203a12;
  max-width: none;
}
.pdf-error,
.pdf-loading {
  padding: 15px;
  text-align: center;
  font-size: 12px;
  line-height: 1.8;
  color: #aa6c7c;
}
.pdf-loading {
  color: #a095ad;
}
</style>
