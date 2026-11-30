<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { data, segment } from "../api";
import type { ClientTaskDetail } from "../../core/client-task";
import FileRow from "../components/FileRow.vue";
const route=useRoute(), detail=ref<ClientTaskDetail>(), error=ref(""), busy=ref(false);
const oldTask=computed(()=>route.path==="/pages/result/index"||route.path==="/pages/record-detail/index");
const publication=computed(()=>route.path==="/pages/publication/index");
const id=computed(()=>String(route.query.order||route.query.id||""));
watch(()=>route.fullPath,async()=>{
 detail.value=undefined;error.value="";
 if(!oldTask.value||!id.value)return;
 const current=id.value;busy.value=true;
 try{const result=await data<ClientTaskDetail>(`/knowledge/client/tasks/${segment(current)}`);if(current===id.value)detail.value=result;}
 catch(e){if(current===id.value)error.value=(e as Error).message;}
 finally{if(current===id.value)busy.value=false;}
},{immediate:true});
</script>
<template><main class="page-inner">
 <h1>{{ oldTask ? "历史制作记录" : publication ? "发布台" : "旧入口" }}</h1>
 <p v-if="busy" class="muted">正在读取历史记录…</p><p v-if="error" class="error">{{error}}</p>
 <template v-if="detail"><h2>{{detail.displayTitle}}</h2>
   <section v-for="result in detail.results.filter(r=>!route.query.result||r.id===route.query.result)" :key="result.id" class="card"><h3>历史成品</h3>
    <FileRow v-for="file in result.files" :key="file.id" :file="{path:'/knowledge/client/tasks/'+segment(id)+'/files/'+segment(file.id),name:file.fileName,contentType:file.contentType}" /></section>
 </template>
 <a v-else-if="publication" class="btn secondary" href="http://127.0.0.1:5273/knowledge/publication" target="_blank" rel="noopener noreferrer">打开管理端发布台</a>
 <p v-else-if="!oldTask" class="muted">这个旧地址没有对应的新版页面。可以从任务记录或成品库查找原资料。</p>
 <div class="row page-lead"><RouterLink class="btn secondary" :to="{name:'records'}">任务记录</RouterLink><RouterLink class="btn secondary" :to="{name:'library'}">成品库</RouterLink></div>
</main></template>

