<script setup lang="ts">
import { onMounted, ref } from "vue";
import { RouterLink } from "vue-router";
import { api, data } from "../api";
import { currentPreferences, loadPreferences } from "../preferences";
import { grades, labelValue, subjects, terms } from "../config";
import type { ProductOption, ProductSummary } from "../../core/product-library";
import Icon from "../components/Icon.vue";
const title = ref(""), subject = ref(""), grade = ref(""), term = ref(""), textbookVersion = ref(""), type = ref(""), role = ref("");
const types = ref<ProductOption[]>([]), books = ref<ProductOption[]>([]);
const rows = ref<ProductSummary[]>([]), total = ref(0), page = ref(1), busy = ref(false), error = ref(""), settingsError = ref("");
const byPreference = ref<string[]>([]);
let sequence = 0;
function flatten(opts: ProductOption[]): ProductOption[] { return opts.flatMap(o => [o, ...flatten(o.children || [])]); }
function setScope(value: string) {
  const scope = currentPreferences().scopesBySubject[value];
  grade.value = scope?.grade ?? ""; term.value = scope?.term ?? ""; textbookVersion.value = scope?.textbookVersion ?? "";
}
function usePreferences() {
  byPreference.value = [...currentPreferences().subjects];
  subject.value = byPreference.value.length === 1 ? byPreference.value[0] : "";
  setScope(subject.value);
}
async function load(next = 1) {
  const request = ++sequence;
  busy.value = true; error.value = "";
  try {
    const result = await api.productList({ pageNum:next, pageSize:15, title:title.value.trim(),
      subject:subject.value, subjects: !subject.value && byPreference.value.length > 1 ? byPreference.value : undefined,
      textbookVersion:textbookVersion.value, grade:grade.value, term:term.value, resourceType:type.value, containsRole:role.value });
    if (request !== sequence) return;
    rows.value = result.rows; total.value = result.total; page.value = next;
  } catch (e) { if (request===sequence) error.value = (e as Error).message; }
  finally { if (request===sequence) busy.value = false; }
}
async function startup() {
  const [pref, options, outline] = await Promise.allSettled([
    loadPreferences(), data<{resourceTypes:ProductOption[]}>("/knowledge/product-library/options"),
    data<{textbookVersions:ProductOption[]}>("/knowledge/outline/options"),
  ]);
  if (pref.status==="fulfilled") usePreferences();
  else settingsError.value = "个人筛选暂未读取，已使用不限学科。";
  if (options.status==="fulfilled") types.value = flatten(options.value.resourceTypes);
  if (outline.status==="fulfilled") books.value = outline.value.textbookVersions;
  await load();
}
onMounted(startup);
</script>
<template>
  <main class="page-inner">
    <header class="page-intro"><h1>成品库</h1><p class="muted page-lead">查看主成品、配套文件和制作来源。</p></header>
    <form class="card form-stack" @submit.prevent="load(1)">
      <div class="row filter-bar"><input v-model="title" aria-label="成品名称" placeholder="搜索成品名称"><button class="btn primary">搜索</button></div>
      <div class="row filter-bar">
        <select v-model="subject" aria-label="学科" @change="byPreference=[];setScope(subject);load(1)"><option value="">{{ byPreference.length>1 ? '常用学科合并' : '不限学科' }}</option><option v-for="o in subjects" :key="o.value" :value="o.value">{{ o.label }}</option></select>
        <select v-model="grade" aria-label="年级" :disabled="byPreference.length>1" @change="load(1)"><option value="">不限年级</option><option v-for="o in grades" :key="o.value" :value="o.value">{{ o.label }}</option></select>
        <select v-model="textbookVersion" aria-label="教材" :disabled="byPreference.length>1" @change="load(1)"><option value="">不限教材</option><option v-for="o in books" :key="o.value" :value="o.value">{{ o.label }}</option></select>
        <select v-model="term" aria-label="学期" :disabled="byPreference.length>1" @change="load(1)"><option value="">不限学期</option><option v-for="o in terms" :key="o.value" :value="o.value">{{ o.label }}</option></select>
        <select v-model="type" aria-label="成品类型" @change="load(1)"><option value="">不限类型</option><option v-for="o in types" :key="o.value" :value="o.value">{{ o.label }}</option></select>
        <select v-model="role" aria-label="配套文件" @change="load(1)"><option value="">不限配套</option><option value="ANSWER_INLINE">含原位答案</option><option value="ANSWER_ONLY">含独立答案</option><option value="SOURCE">含源文件</option></select>
      </div>
      <div class="between"><span class="muted small">{{ byPreference.length>1 ? byPreference.map(labelValue).join("、") : '临时筛选不会改变常用偏好' }}</span><button type="button" class="text-btn" @click="usePreferences();load(1)">使用我的范围</button></div>
    </form>
    <p v-if="settingsError" class="muted small">{{ settingsError }}</p>
    <p v-if="busy" class="muted">正在读取成品…</p><p v-else-if="error" class="error" role="alert">{{error}} <button class="text-btn" @click="load(page)">重试</button></p>
    <p v-else-if="!rows.length" class="card muted">没有找到符合当前筛选的成品。</p>
    <template v-else>
      <div class="between page-lead"><span class="muted small">共 {{total}} 份主成品</span><span class="muted small">默认展示当前有效版</span></div>
      <div class="work-grid"><article v-for="item in rows" :key="item.id" class="card work-card">
        <RouterLink :to="{name:'product',params:{id:item.id}}" class="work-art" :aria-label="item.title"><Icon name="file" /></RouterLink>
        <div class="work-info"><h3>{{item.title}}</h3><p class="muted small">{{ labelValue(item.subject) }} · v{{ item.currentVersionNo }} · {{item.fileCount}} 个文件</p>
          <RouterLink class="btn compact secondary" :to="{name:'product',params:{id:item.id}}">查看成品</RouterLink></div>
      </article></div>
      <div class="between page-actions" v-if="total>15"><button class="btn secondary" :disabled="page<=1" @click="load(page-1)">上一页</button><span>第 {{page}} 页</span><button class="btn secondary" :disabled="page*15>=total" @click="load(page+1)">下一页</button></div>
    </template>
  </main>
</template>

