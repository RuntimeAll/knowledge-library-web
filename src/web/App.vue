<script setup lang="ts">
import { defineAsyncComponent, onMounted, ref, watch } from "vue";
import { RouterLink, RouterView, useRoute, useRouter } from "vue-router";
import { envelope, identity, ApiError } from "./api";
import { restoreToken, session, setSession } from "./session";
import { commandState, findPending, replayPending } from "./commands";
import Login from "./views/Login.vue";
import ThreadList from "./components/ThreadList.vue";
import Icon from "./components/Icon.vue";
import { preview } from "./files";
const environmentLabel = import.meta.env.DEV ? "开发环境" : "";
const Preview = defineAsyncComponent(() => import("./components/Preview.vue"));

const route = useRoute(), router = useRouter();
const loading = ref(true), startupError = ref(""), drawer = ref(false), pendingError = ref(""), revision = ref(0);
const { pending, working } = commandState;
const nav = [{ name: "workspace", label: "工作台", icon: "spark" }, { name: "records", label: "任务记录", icon: "records" }, { name: "library", label: "成品库", icon: "library" }, { name: "mine", label: "我的", icon: "user" }];
const labels: Record<string, string> = { workspace: "任务工作台", draft: "核对任务配置", task: "制作任务", library: "成品库", product: "成品详情", mine: "我的", templates: "资料模板", records: "任务记录", legacy: "旧入口" };
watch(() => route.fullPath, () => { drawer.value = false; preview.value = undefined; });
watch(session, (next, previous) => {
  if (!next || !previous || next.identity.username === previous.identity.username) return;
  void router.replace({ name: "workspace" });
});
async function restore() {
  const token = restoreToken();
  startupError.value = "";
  loading.value = true;
  try { if (token) setSession({ token, identity: await identity(token) }); }
  catch (e) { if (e instanceof ApiError && e.code === 401) setSession(null); else startupError.value = (e as Error).message; }
  finally { loading.value = false; }
}
onMounted(restore);
function createNew() { void router.push({ name: "workspace", query: { fresh: crypto.randomUUID() } }); }
async function recover(replay: boolean) {
  pendingError.value = "";
  try {
    const r = await (replay ? replayPending() : findPending());
    revision.value++;
    if ("draftId" in r) await router.push({ name: "draft", params: { id: r.draftId } });
    else await router.push({ name: "task", params: { id: r.newTaskId || r.taskId } });
  } catch (e) { pendingError.value = (e as Error).message; }
}
async function logout() {
  const token = session.value?.token;
  const response = token ? envelope("/logout", "POST", undefined, token).catch(() => undefined) : undefined;
  setSession(null);
  drawer.value = false; pendingError.value = "";
  await router.replace({ name: "workspace" });
  await response;
}
</script>
<template>
  <div v-if="loading || startupError" class="login-page"><p>{{ startupError || "正在核对登录身份…" }}</p><button v-if="startupError" class="btn secondary" @click="restore">重试连接</button></div>
  <Login v-else-if="!session" />
  <div v-else :key="session.identity.username" class="app-shell">
    <button v-if="drawer" class="drawer-backdrop" aria-label="关闭任务抽屉" @click="drawer=false"></button>
    <aside class="sidebar" :class="{ open: drawer }">
      <div class="brand"><span class="brand-symbol">K</span> 知识库<button class="icon-btn drawer-close" aria-label="关闭任务抽屉" @click="drawer=false">×</button></div>
      <button class="btn new-task secondary" @click="createNew"><Icon name="plus" /> 新建任务</button>
      <section class="sidebar-history"><p class="side-label">最近任务</p><ThreadList :key="route.fullPath + revision" compact /></section>
      <nav class="side-bottom" aria-label="主导航"><RouterLink v-for="item in nav" :key="item.name" :to="{ name: item.name }" @click="drawer=false"><Icon :name="item.icon" /> {{ item.label }}</RouterLink></nav>
      <div class="side-profile"><span class="avatar">{{ session.identity.displayName.slice(0,1) }}</span><span class="grow">{{ session.identity.displayName }}</span><button class="text-btn" @click="logout">退出</button></div>
    </aside>
    <div class="workspace">
      <header class="app-header"><button class="icon-btn mobile-only" aria-label="打开任务记录" @click="drawer=true"><Icon name="menu" /></button><span class="header-title">{{ labels[String(route.name)] || "知识库" }}</span><div class="row"><span v-if="environmentLabel" class="header-status">{{ environmentLabel }}</span><button class="icon-btn" aria-label="新建任务" title="新建任务" @click="createNew"><Icon name="plus" /></button></div></header>
      <section v-if="pending" class="pending-banner">
        <span>上次操作结果待核对</span><button class="text-btn" :disabled="working" @click="recover(false)">按原键查回</button><button class="text-btn" :disabled="working" @click="recover(true)">原样补交</button>
        <p v-if="pendingError" role="alert">{{ pendingError }}</p>
      </section>
      <RouterView :key="revision" />
      <Preview v-if="preview" :file="preview" @close="preview=undefined" />
    </div>
  </div>
</template>

