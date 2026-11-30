<script setup lang="ts">
import { ref, watch } from "vue";
import { exportJson } from "../exports";
import { session, stored, save } from "../session";
import { subjects } from "../config";
import Modal from "./Modal.vue";
const emit=defineEmits<{close:[]}>();
const key=`knowledge-library:extension-draft:v1:${session.value?.identity.username}`;
const draft=ref(stored<{name:string;subject:string;purpose:string;requirements:string;deliverables:string}>(key)||{name:"",subject:"",purpose:"",requirements:"",deliverables:""});
const message=ref(""),error=ref("");
watch(draft,()=>{message.value="";error.value="";},{deep:true});
function write(exporting=false){
 error.value="";message.value="";
 if(!draft.value.name.trim()||!draft.value.purpose.trim()){error.value="请填写名称和用途";return;}
 try{
  if(exporting){exportJson({kind:"MATERIAL_TYPE_REQUEST_DRAFT",status:"LOCAL_DRAFT_NOT_REGISTERED",...draft.value},"资料类型需求草案.json");message.value="已交给浏览器下载。";}
  else if(save(key,draft.value))message.value="已保存本机草稿。";
  else error.value="浏览器无法保存，请导出草案。";
 }catch(e){error.value=(e as Error).message;}
}
</script>
<template><Modal title="补充一种制作需求" @close="emit('close')">
  <p class="notice">可以在此保存需求草案。制作能力需核对后由管理端登记，草案不会进入制作队列。</p>
  <div class="form-stack">
    <label>名称<input v-model="draft.name" maxlength="80" required></label>
    <label>学科<select v-model="draft.subject"><option value="">不限学科</option><option v-for="s in subjects" :key="s.value" :value="s.value">{{s.label}}</option></select></label>
    <label>用途<input v-model="draft.purpose" maxlength="200" required></label>
    <label>配置要求<textarea v-model="draft.requirements" rows="2" maxlength="2000"></textarea></label>
    <label>交付要求<textarea v-model="draft.deliverables" rows="2" maxlength="2000"></textarea></label>
  </div>
  <p v-if="error" class="error" role="alert">{{error}}</p><p v-if="message" class="muted" role="status">{{message}}</p>
  <template #footer><button class="btn secondary" @click="write(true)">导出草案</button><button class="btn primary" @click="write()">保存本机草案</button></template>
</Modal></template>

