<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { RouterLink } from "vue-router";
import { api, ApiError } from "../api";
import { taskStateLabels } from "../../core/task-center";
import type { ThreadRow } from "../contracts";
import Icon from "./Icon.vue";
const props = defineProps<{ compact?: boolean }>();
const rows = ref<ThreadRow[]>([]), total = ref(0), page = ref(1), keyword = ref(""), state = ref(""), busy = ref(false), error = ref("");
const canMore = computed(() => page.value * 15 < total.value);
let request = 0;
async function load(next = 1) {
  const id = ++request;
  busy.value = true; error.value = "";
  try {
    let result;
    try { result = await api.threads(next, keyword.value.trim(), state.value); }
    catch (e) {
      if (!(e instanceof ApiError) || e.code !== 404 || keyword.value) throw e;
      result = await api.tasks(next, state.value);
    }
    if (id === request) { rows.value = result.rows; total.value = result.total; page.value = next; }
  } catch (e) { if (id === request) error.value = (e as Error).message; }
  finally { if (id === request) busy.value = false; }
}
function dest(row: ThreadRow) {
  const draft = row.activeDraftId || row.draftId;
  const task = row.currentTaskId || row.latestTaskId || row.taskId || row.rootTaskId;
  return draft ? { name: "draft", params: { id: draft } } : task ? { name: "task", params: { id: task } } : { name: "records" };
}
onMounted(() => load());
</script>
<template>
  <section class="thread-list">
    <form v-if="!props.compact" class="row filter-bar" @submit.prevent="load(1)">
      <input v-model="keyword" aria-label="任务名称" placeholder="搜索任务">
      <select v-model="state" aria-label="任务状态" @change="load(1)"><option value="">全部状态</option><option v-for="(label, key) in taskStateLabels" :key="key" :value="key">{{ label }}</option></select>
      <button class="btn secondary">搜索</button>
    </form>
    <p v-if="busy" class="muted small">正在读取任务…</p>
    <p v-else-if="error" class="error" role="alert">{{ error }} <button class="text-btn" @click="load(page)">重试</button></p>
    <p v-else-if="!rows.length" class="muted small">暂无任务记录</p>
    <div v-else class="history">
      <RouterLink v-for="row in rows" :key="row.threadKey || row.key || row.activeDraftId || row.draftId || row.taskId || row.rootTaskId" :to="dest(row)">
        <Icon name="file" /><span class="grow"><strong>{{ row.displayTitle || row.title || '未命名任务' }}</strong>
        <small>{{ taskStateLabels[row.state as keyof typeof taskStateLabels] || '草稿' }}</small></span>
      </RouterLink>
    </div>
    <div v-if="!compact && (canMore || page > 1)" class="between page-actions">
      <button class="btn secondary" :disabled="busy || page <= 1" @click="load(page - 1)">上一页</button>
      <span>第 {{ page }} 页 · {{ total }} 条</span>
      <button class="btn secondary" :disabled="busy || !canMore" @click="load(page + 1)">下一页</button>
    </div>
  </section>
</template>

