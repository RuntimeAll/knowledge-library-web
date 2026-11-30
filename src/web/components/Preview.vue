<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { checkedBlob, downloadFile, type FileAccess } from "../files";
import Modal from "./Modal.vue";
import Pdf from "./Pdf.vue";
const props = defineProps<{ file: FileAccess }>();
const emit = defineEmits<{ close: [] }>();
const bytes = ref<ArrayBuffer>(), url = ref(""), html = ref(""), busy = ref(false), error = ref("");
const kind = computed(() => {
  const f = props.file, type = f.contentType.toLowerCase(), name = f.name.toLowerCase();
  if (type.includes("pdf") || name.endsWith(".pdf")) return "pdf";
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  if (type.includes("html") || /\.html?$/.test(name)) return "html";
  return "other";
});
let generation = 0;
function dispose() { generation++; if (url.value) URL.revokeObjectURL(url.value); url.value = ""; }
async function load() {
  dispose();
  bytes.value = undefined; html.value = ""; error.value = "";
  if (kind.value === "other") { busy.value = false; return; }
  const g = generation;
  busy.value = true;
  try {
    const blob = await checkedBlob(props.file);
    if (generation !== g) return;
    if (kind.value === "pdf") {
      const content = await blob.arrayBuffer();
      if (generation === g) bytes.value = content;
    } else if (kind.value === "html") {
      const content = await blob.text();
      if (generation === g) html.value = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; form-action 'none'; base-uri 'none'\">" + content;
    } else url.value = URL.createObjectURL(blob);
  } catch (e) { if (generation === g) error.value = (e as Error).message; }
  finally { if (generation === g) busy.value = false; }
}
async function download() {
  try { await downloadFile(props.file); }
  catch (e) { error.value = (e as Error).message; }
}
watch(() => props.file, load, { immediate: true });
onBeforeUnmount(dispose);
</script>
<template>
  <Modal :title="file.name" @close="emit('close')">
    <p v-if="busy" class="muted">正在读取文件…</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <Pdf v-if="bytes" :data="bytes" />
    <img v-else-if="kind==='image' && url" class="file-image" :src="url" :alt="file.name">
    <video v-else-if="kind==='video' && url" class="file-image" controls :src="url"></video>
    <iframe v-else-if="html" class="html-preview" sandbox="" referrerpolicy="no-referrer" :title="file.name" :srcdoc="html"></iframe>
    <p v-else-if="kind==='other'" class="muted">此格式请下载，在本机应用中打开。</p>
    <template #footer><button class="btn primary" @click="download">下载原文件</button></template>
  </Modal>
</template>

