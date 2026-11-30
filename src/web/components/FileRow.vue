<script setup lang="ts">
import { ref } from "vue";
import { downloadFile, openFile, type FileAccess } from "../files";
import Icon from "./Icon.vue";
const props = defineProps<{ file: FileAccess; label?: string; disabled?: boolean }>();
const error = ref(""), busy = ref(false);
async function download() {
  busy.value = true; error.value = "";
  try { await downloadFile(props.file); }
  catch (e) { error.value = (e as Error).message; }
  finally { busy.value = false; }
}
</script>
<template><div class="file-row">
  <span class="file-icon"><Icon name="file" /></span><div class="grow file-title"><strong>{{ file.name }}</strong><span v-if="label" class="muted small">{{ label }}</span></div>
  <button class="btn compact secondary" :disabled="disabled" @click="openFile(file)">预览</button>
  <button class="btn compact secondary" :disabled="busy || disabled" @click="download">下载</button>
  <p v-if="error" class="error span-all" role="alert">{{ error }}</p>
</div></template>

