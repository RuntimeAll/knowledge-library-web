<script setup lang="ts">
import { onMounted, ref } from "vue";
import { RouterLink } from "vue-router";
import { api } from "../api";
import { session } from "../session";
import { loadPreferences, savePreferences } from "../preferences";
import { grades, subjects, terms, blankPreferences } from "../config";
import type { CatalogItem, Preferences } from "../contracts";
import Icon from "../components/Icon.vue";
import ExtensionDraft from "../components/ExtensionDraft.vue";
const p=ref<Preferences>(blankPreferences()), version=ref(""), catalog=ref<CatalogItem[]>([]);
const error=ref(""), status=ref(""), busy=ref(false), tools=ref(false), extension=ref(false);
const toolChoices=[{name:"四上专项练习",type:"PRACTICE"},{name:"举一反三",type:"VARIANT"},{name:"数学作业批改",type:"GRADING",subject:"MATH"},{name:"科学作业批改",type:"GRADING",subject:"SCIENCE"},{name:"错题收集",type:"ERROR_COLLECTION"},{name:"离线课件",type:"COURSEWARE"}];
const copy=<T,>(value:T):T=>JSON.parse(JSON.stringify(value)) as T;
async function load(force=false){
  error.value=""; status.value="";
  try{
    const [value,list]=await Promise.all([loadPreferences(force),api.catalog()]);
    p.value=copy(value.preferences); version.value=value.rowVersion; catalog.value=list;
  }catch(e){error.value=(e as Error).message;}
}
function setSubject(value:string,e:Event){
  if((e.target as HTMLInputElement).checked){
    if(!p.value.subjects.includes(value))p.value.subjects.push(value);
    p.value.primarySubject ??=value;
    p.value.scopesBySubject[value]??={grade:null,term:null,textbookVersion:null};
  }else{
    p.value.subjects=p.value.subjects.filter(s=>s!==value);
    delete p.value.scopesBySubject[value];
    if(p.value.primarySubject===value)p.value.primarySubject=p.value.subjects[0]||null;
  }
}
function move(code:string,delta:number){
  const order=Array.from(new Set([...p.value.typeOrder,...catalog.value.map(t=>t.taskType)]));
  const i=order.indexOf(code), j=i+delta;
  if(i<0||j<0||j>=order.length)return;
  [order[i],order[j]]=[order[j],order[i]];
  p.value.typeOrder=order;
}
async function save(){
  busy.value=true;error.value="";status.value="";
  try{const r=await savePreferences(p.value,version.value);version.value=r.rowVersion;p.value=copy(r.preferences);status.value="已保存并读回个人配置";}
  catch(e){error.value=(e as Error).message;}
  finally{busy.value=false;}
}
onMounted(load);
</script>
<template>
 <main class="page-inner">
  <div class="card row"><span class="avatar">{{session?.identity.displayName.slice(0,1)}}</span><div><h1>我的</h1><p class="muted">{{session?.identity.displayName}}</p></div></div>
  <div class="card row"><RouterLink class="btn secondary" :to="{name:'templates'}"><Icon name="file" />资料模板</RouterLink><button class="btn secondary" @click="tools=!tools"><Icon name="spark" />制作工具</button></div>
  <div class="card"><button class="text-btn" @click="extension=true">补充一种制作需求</button></div>
  <ExtensionDraft v-if="extension" @close="extension=false" />
  <section v-if="tools" class="card"><h2>制作工具</h2><p class="muted page-lead">选择工具打开相应类型的配置草稿。</p>
    <div class="scope-list"><RouterLink v-for="t in toolChoices.filter(o=>catalog.some(c=>c.taskType===o.type))" :key="t.name" class="btn secondary" :to="{name:'workspace',query:{fresh:'1',type:t.type,subject:t.subject,configure:'1'}}">{{t.name}}</RouterLink></div></section>
  <section v-if="p.namedPresets.length" class="card form-stack"><h2>命名配置</h2><div v-for="item in p.namedPresets" :key="item.id" class="between mine-row"><span>{{item.name}}</span><div class="row"><RouterLink class="btn compact secondary" :to="{name:'workspace',query:{fresh:item.id,type:item.taskType,preset:item.id,configure:'1'}}">用于新任务</RouterLink><button class="text-btn" @click="p.namedPresets=p.namedPresets.filter(x=>x.id!==item.id);save()">删除</button></div></div></section>
  <form class="card form-stack" @submit.prevent="save">
    <h2>个人偏好</h2><p class="muted small">这些设置应用于新任务和默认成品筛选。</p>
    <div class="scope-list"><label v-for="s in subjects" :key="s.value"><input type="checkbox" :checked="p.subjects.includes(s.value)" @change="setSubject(s.value,$event)"> {{s.label}}</label></div>
    <label v-if="p.subjects.length">新任务默认学科<select v-model="p.primarySubject"><option v-for="s in subjects.filter(v=>p.subjects.includes(v.value))" :key="s.value" :value="s.value">{{s.label}}</option></select></label>
    <div v-for="s in subjects.filter(v=>p.subjects.includes(v.value) && p.scopesBySubject[v.value])" :key="s.value" class="form-grid">
      <h3 class="span-all">{{s.label}}范围</h3>
      <label>教材版本<input v-model="p.scopesBySubject[s.value].textbookVersion" maxlength="40" placeholder="不限教材"></label>
      <label>年级<select v-model="p.scopesBySubject[s.value].grade"><option :value="null">不限年级</option><option v-for="g in grades" :key="g.value" :value="g.value">{{g.label}}</option></select></label>
      <label>学期<select v-model="p.scopesBySubject[s.value].term"><option :value="null">不限学期</option><option v-for="t in terms" :key="t.value" :value="t.value">{{t.label}}</option></select></label>
    </div>
    <label><input v-model="p.outputDefaults.includeTeacherVersion" type="checkbox"> 支持配套答案的类型默认提供教师版</label>
    <div class="form-grid"><label>常用入口数量<select v-model.number="p.quickTypeCount"><option :value="3">3 项</option><option :value="4">4 项</option><option :value="5">5 项</option></select></label>
      <label>自动识别范围<select v-model="p.recognitionPreferences.scope"><option value="ALL_COMPATIBLE">全部适用类型</option><option value="FREQUENT_FIRST">常用类型优先</option></select></label></div>
    <h3>常用资料类型</h3>
    <div v-for="code in Array.from(new Set([...p.typeOrder,...catalog.map(c=>c.taskType)]))" :key="code" class="between mine-row">
      <label><input v-model="p.frequentTypes" type="checkbox" :value="code"> {{catalog.find(c=>c.taskType===code)?.displayName || code}}</label>
      <div class="row"><button type="button" class="text-btn" :aria-label="code+'上移'" @click="move(code,-1)">上移</button><button type="button" class="text-btn" :aria-label="code+'下移'" @click="move(code,1)">下移</button></div>
    </div>
    <p v-if="error" class="error" role="alert">{{error}} <button type="button" class="text-btn" @click="load(true)">重新读取</button></p>
    <p v-if="status" role="status">{{status}}</p>
    <button class="btn primary" :disabled="busy || !version">保存偏好</button>
  </form>
 </main>
</template>

