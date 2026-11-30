<script setup lang="ts">
import { onBeforeUnmount, ref, watch, nextTick } from "vue";
import { AnnotationMode, getDocument, GlobalWorkerOptions, version, type PDFDocumentLoadingTask, type RenderTask } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
const props = defineProps<{ data: ArrayBuffer }>();
GlobalWorkerOptions.workerSrc = workerUrl;
const canvas = ref<HTMLCanvasElement>(), host = ref<HTMLElement>(), page = ref(1), total = ref(0), busy = ref(false), error = ref("");
let task: PDFDocumentLoadingTask | undefined, render: RenderTask | undefined, generation = 0;
function cancel() {
  generation++;
  render?.cancel();
  void task?.destroy().catch(() => undefined);
  render = undefined; task = undefined;
}
async function load() {
  cancel(); page.value = 1; total.value = 0; error.value = "";
  const g = generation;
  const path = `${import.meta.env.BASE_URL}pdfjs/${version}/`;
  task = getDocument({ data: new Uint8Array(props.data.slice(0)), cMapUrl: path + "cmaps/", cMapPacked: true, standardFontDataUrl: path + "standard_fonts/", wasmUrl: path + "wasm/", iccUrl: path + "iccs/", enableXfa: false });
  try {
    const doc = await task.promise;
    if (g !== generation) return;
    total.value = doc.numPages;
    await draw();
  } catch (e) { if (g === generation) error.value = (e as Error).name === "PasswordException" ? "PDF 已加密，请下载后用密码打开。" : "PDF 无法预览，可下载原件查看。"; }
}
async function draw() {
  const current = task;
  if (!current || !total.value) return;
  const g = generation;
  busy.value = true;
  try {
    const doc = await current.promise;
    const item = await doc.getPage(page.value);
    await nextTick();
    if (g !== generation || !canvas.value || !host.value) return;
    const target = canvas.value;
    const unscaled = item.getViewport({ scale: 1 });
    const viewport = item.getViewport({ scale: Math.min(2, Math.max(200, host.value.clientWidth - 16) / unscaled.width) });
    const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(12000000 / (viewport.width * viewport.height)));
    target.width = Math.ceil(viewport.width * ratio); target.height = Math.ceil(viewport.height * ratio);
    target.style.width = viewport.width + "px";
    render = item.render({ canvas: target, viewport, annotationMode: AnnotationMode.DISABLE, transform: [ratio, 0, 0, ratio, 0, 0] });
    await render.promise;
  } catch { if (g === generation) error.value = "本页预览失败，可下载原件查看。"; }
  finally { if (g === generation) busy.value = false; }
}
watch(() => props.data, load, { immediate: true });
watch(page, draw);
onBeforeUnmount(cancel);
</script>
<template>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <div class="preview-toolbar"><button class="btn secondary compact" :disabled="busy || page<=1" @click="page--">上一页</button>
    <span>第 {{ page }} / {{ total || '—' }} 页</span><button class="btn secondary compact" :disabled="busy || !total || page>=total" @click="page++">下一页</button></div>
  <div ref="host" class="pdf-host"><canvas ref="canvas" :aria-label="'PDF 第 '+page+' 页'"></canvas></div>
</template>

