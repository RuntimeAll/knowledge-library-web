<script setup lang="ts">
import { ref, computed, onMounted } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { api } from "../api";
import { session } from "../session";
import { openFile } from "../files";
import { exportJson } from "../exports";
import { subjects } from "../config";
import { layoutPreviewDocument } from "../../core/layout-experience";
import type { LayoutExperienceVersion } from "../../core/layout-experience";
import type { CatalogItem, TemplateCandidate } from "../contracts";
import Modal from "../components/Modal.vue";
import Icon from "../components/Icon.vue";
type Template = TemplateCandidate & LayoutExperienceVersion;
const route=useRoute(), catalog=ref<CatalogItem[]>([]), options=ref<TemplateCandidate[]>([]), type=ref(""), subject=ref(""), error=ref(""), busy=ref(false);
const selected=ref<Template>(), detailError=ref("");
const nativePreview=computed(()=>selected.value ? layoutPreviewDocument(selected.value) : "");
const canManage=computed(()=>session.value?.identity.permissions?.some(p=>p==="*:*:*" || /^knowledge:experience:(add|edit|publish)$/.test(p)));
let generation=0;
async function load(){
  const id=++generation; busy.value=true;error.value="";
  try{
    const v=await api.templates({taskType:type.value,subject:subject.value,exerciseTypeCode:type.value==="INTAKE"?"NONE":"STANDARD"});
    if(generation===id) options.value=v;
  }catch(e){if(generation===id) error.value=(e as Error).message;}
  finally{if(generation===id)busy.value=false;}
}
async function detail(id:string){
  try{selected.value=await api.template(id) as Template;detailError.value="";}
  catch(e){error.value=(e as Error).message;}
}
function asset(item:NonNullable<Template["assets"]>[number]){
  openFile({path:`/knowledge/asset/${encodeURIComponent(item.assetId)}/content`, name:item.resourceKey,contentType:item.mimeType||""});
}
function exportDraft(){
  if(!selected.value)return;
  try{
    const {name,experienceName}=selected.value;
    const d=selected.value.definition?.page;
    const rules=d ? {size:d.size,orientation:d.orientation,marginTopMm:d.marginTopMm,marginBottomMm:d.marginBottomMm,columns:d.columns,answerSpaceMm:d.answerSpaceMm} : {};
    exportJson({schemaVersion:"material-config-draft/v1",kind:"MATERIAL_TEMPLATE_CONFIG",status:"DRAFT_NOT_PUBLISHED",exportedAt:new Date().toISOString(),name:experienceName||name||"",taskType:type.value,configSchemaVersion:null,config:{},template:{name:experienceName||name||"",rules,templateHint:{name:experienceName||name||"",selectionPolicy:"LATEST_PUBLISHED",requiresRevalidation:true}},requirements:[],references:[]},"资料模板配置草案.json");
  }catch(e){detailError.value=(e as Error).message;}
}
onMounted(async()=>{
  try{
    catalog.value=await api.catalog();
    type.value=String(route.query.type || catalog.value.find(c=>c.taskType==="PRACTICE")?.taskType || catalog.value[0]?.taskType || "");
    await load();
    if(typeof route.query.id==="string")await detail(route.query.id);
  }catch(e){error.value=(e as Error).message;}
});
</script>
<template><main class="page-inner">
  <div class="between page-intro"><div><h1>资料模板</h1><p class="muted">新任务使用已发布且适用的最新版本。</p></div>
    <a v-if="canManage" class="btn secondary" href="http://127.0.0.1:5273/knowledge/experience" target="_blank" rel="noopener noreferrer">管理资料模板</a></div>
  <div class="row filter-bar card">
    <select v-model="type" aria-label="资料类型" @change="load"><option v-for="item in catalog" :key="item.taskType" :value="item.taskType">{{item.displayName}}</option></select>
    <select v-model="subject" aria-label="学科" @change="load"><option value="">不限学科</option><option v-for="s in subjects" :key="s.value" :value="s.value">{{s.label}}</option></select>
  </div>
  <p v-if="busy" class="muted">正在读取适用模板…</p><p v-else-if="error" class="error" role="alert">{{error}} <button class="text-btn" @click="load">重试</button></p>
  <p v-else-if="!options.length" class="card muted">目前没有适用模板。可以不指定模板继续。</p>
  <div v-else class="work-grid"><article v-for="item in options" :key="item.experienceId" class="card work-card"><div class="work-art"><Icon name="file" /></div>
    <div class="work-info"><h3>{{item.experienceName||item.name||"资料模板"}}</h3><p class="muted small">当前适用发布版</p><button class="btn secondary compact" @click="detail(item.id)">查看模板</button></div></article></div>
  <Modal v-if="selected" :title="selected.experienceName||selected.name||'资料模板'" @close="selected=undefined">
    <iframe v-if="nativePreview" sandbox="" referrerpolicy="no-referrer" title="资料模板预览" class="html-preview" :srcdoc="nativePreview"></iframe>
    <div v-if="selected.assets?.length" class="form-stack"><button v-for="item in selected.assets" :key="item.resourceKey" class="btn secondary" @click="asset(item)">{{item.resourceKey}}</button></div>
    <p v-if="!nativePreview && !selected.assets?.length" class="muted">这个模板没有可预览的版式文件。</p>
    <p v-if="detailError" class="error" role="alert">{{detailError}}</p>
    <template #footer><button class="btn secondary" @click="exportDraft">导出配置草案</button><RouterLink class="btn primary" :to="{name:'workspace',query:{fresh:'1',type,configure:'1',template:selected.experienceId}}">用于新任务</RouterLink></template>
  </Modal>
</main></template>

