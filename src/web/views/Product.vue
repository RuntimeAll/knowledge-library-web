<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { api, data, segment } from "../api";
import type { ProductDetail, ProductVersion } from "../../core/product-library";
import type { TaskPage } from "../../core/task-center";
import type { OriginPage } from "../contracts";
import FileRow from "../components/FileRow.vue";
const route=useRoute(), id=computed(()=>String(route.params.id||"")), selected=computed(()=>String(route.query.version||""));
const product=ref<ProductDetail>(), version=ref<ProductVersion>(), error=ref(""), busy=ref(false), origins=ref<OriginPage>(), originError=ref(""), originPage=ref(1);
interface Edition { versionId: string; versionNo: number; state: string; note?: string }
const editions=ref<TaskPage<Edition>>(), editionError=ref(""), editionPage=ref(1), showHistory=ref(false);
let generation=0, originSequence=0;
async function loadOrigins(p=1) {
  const current=version.value, ticket=++originSequence;
  if (!current) return;
  originError.value="";
  try { const result=await api.origins(id.value,current.id,p); if (originSequence===ticket) {origins.value=result;originPage.value=p;} }
  catch(e){if(originSequence===ticket) originError.value=(e as Error).message;}
}
async function load(){
  const seq=++generation;
  originSequence++;
  busy.value=true; error.value=""; originError.value=""; origins.value=undefined; version.value=undefined;
  try{
    const v=await api.product(id.value);
    const chosen=selected.value ? await api.productVersion(id.value,selected.value) : v.currentVersion;
    if(seq!==generation) return;
    product.value=v; version.value=chosen ?? undefined;
    if(chosen) void loadOrigins();
  }catch(e){if(seq===generation) error.value=(e as Error).message;}
  finally {if(seq===generation) busy.value=false;}
}
async function history(p=1){
  showHistory.value=true; editionError.value="";
  try{ editions.value=await data<TaskPage<Edition>>(`/knowledge/product-library/${segment(id.value)}/versions?pageNum=${p}&pageSize=15`); editionPage.value=p; }
  catch(e){ editionError.value=(e as Error).message; }
}
watch([id,selected],load,{immediate:true});
function role(code:string){return ({MAIN:"主内容",ANSWER_INLINE:"原位答案",ANSWER_ONLY:"独立答案",SOURCE:"源文件",ATTACHMENT:"附件"} as Record<string,string>)[code]||code;}
</script>
<template><main class="page-inner">
  <RouterLink class="text-btn" :to="{name:'library'}">‹ 返回成品库</RouterLink>
  <p v-if="busy" class="muted">正在读取所选成品版本…</p><p v-if="error" class="error" role="alert">{{error}} <button class="text-btn" @click="load">重试</button></p>
  <template v-if="product && !error">
    <div class="between page-intro"><div><h1>{{product.title}}</h1><span v-if="version" class="badge">{{ selected && selected!==product.currentVersion?.id ? '历史版' : '当前版' }} · v{{version.versionNo}}</span></div><button class="btn secondary" @click="showHistory ? showHistory=false : history()">历史版本</button></div>
    <section v-if="showHistory" class="card">
      <h2>成品历史版本</h2><p v-if="editionError" class="error">{{editionError}}</p>
      <p v-else-if="!editions?.rows.length" class="muted">暂无可读历史版本</p>
      <div v-for="item in editions?.rows" :key="item.versionId" class="between round-row"><span>v{{item.versionNo}} {{item.note}}</span><RouterLink class="btn compact secondary" :to="{name:'product',params:{id},query:{version:item.versionId}}">查看此版</RouterLink></div>
      <div v-if="editions && editions.total>15" class="between"><button class="btn secondary" :disabled="editionPage<=1" @click="history(editionPage-1)">上一页</button><button class="btn secondary" :disabled="editionPage*15>=editions.total" @click="history(editionPage+1)">下一页</button></div>
    </section>
    <section v-if="version" class="card result-card"><h2>本版配套文件</h2>
      <FileRow v-for="item in version.files" :key="item.id" :label="role(item.role)" :disabled="!item.available" :file="{path:api.productFile(id,item.id),name:item.fileName,contentType:item.contentType,sha256:item.sha256}" />
      <RouterLink class="btn primary" :to="{name:'workspace',query:{fresh:'1',refWork:id,refVersion:version.id}}">基于此版新建任务</RouterLink>
    </section><p v-else-if="!busy" class="muted">当前没有可取用的版本。</p>
    <section v-if="version" class="card form-stack">
      <h2>本版制作来源</h2><p v-if="originError" class="error">{{originError}} <button class="text-btn" @click="loadOrigins()">重试</button></p>
      <p v-else-if="origins && !origins.rows.length" class="muted">{{origins.provenanceStatus==='LEGACY_UNVERIFIED' ? '历史来源尚未核验。' : '当前账号没有可读的已核验制作来源。'}}</p>
      <p v-else-if="!origins" class="muted">正在核对制作来源…</p>
      <div v-for="item in origins?.rows" :key="item.resultId" class="between round-row"><span>第 {{item.revision}} 轮 · 结果 v{{item.resultVersion}}</span>
        <RouterLink class="btn secondary compact" :to="{name:'task',params:{id:item.taskId},query:{result:item.resultId,submission:item.submissionId}}">查看此轮</RouterLink>
        <RouterLink v-if="version" class="btn secondary compact" :to="{name:'workspace',query:{fresh:'1',refWork:id,refVersion:version.id,originTask:item.taskId,originResult:item.resultId,originVersion:item.resultVersion,originHash:item.manifestHash}}">以此来源制作</RouterLink></div>
      <div v-if="origins && origins.total>15" class="between"><button class="btn secondary" :disabled="originPage<=1" @click="loadOrigins(originPage-1)">上一页</button><button class="btn secondary" :disabled="originPage*15>=origins.total" @click="loadOrigins(originPage+1)">下一页</button></div>
    </section>
    <section v-if="product.related.length" class="card"><h2>关联成品</h2><div v-for="item in product.related" :key="item.relationId" class="mine-row"><RouterLink class="text-btn" :to="{name:'product',params:{id:item.workId}}">{{item.title}}</RouterLink></div></section>
  </template>
</main></template>

