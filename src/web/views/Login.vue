<script setup lang="ts">
import { onMounted, ref } from "vue";
import { envelope, identity } from "../api";
import { setSession } from "../session";

const username = ref(""), password = ref(""), code = ref(""), uuid = ref(""), image = ref("");
const captchaEnabled = ref(false), busy = ref(false), ready = ref(false), error = ref("");
async function captcha() {
  try {
    const body = await envelope<never>("/captchaImage", "GET", undefined, false) as { captchaEnabled?: boolean; uuid?: string; img?: string };
    captchaEnabled.value = body.captchaEnabled !== false;
    image.value = body.img ? "data:image/png;base64," + body.img : "";
    uuid.value = body.uuid || "";
    ready.value = true;
  } catch (e) { error.value ||= (e as Error).message; }
}
async function login() {
  if (busy.value || !ready.value) return;
  busy.value = true; error.value = "";
  try {
    const result = await envelope<never>("/login", "POST", { username: username.value.trim(), password: password.value, code: code.value.trim(), uuid: uuid.value }, false);
    if (!result.token) throw new Error("登录未返回有效会话");
    setSession({ token: result.token, identity: await identity(result.token) });
  } catch (e) {
    error.value = (e as Error).message;
    code.value = "";
    await captcha();
  } finally { busy.value = false; password.value = ""; }
}
onMounted(captcha);
</script>
<template>
  <main class="login-page">
    <div class="brand"><span class="brand-symbol">K</span> 知识库</div>
    <h1>欢迎回来</h1><p class="muted">用知识库账号登录任务工作台</p>
    <form class="card form-stack" @submit.prevent="login">
      <label>账号<input v-model="username" required autocomplete="username"></label>
      <label>密码<input v-model="password" required type="password" autocomplete="current-password"></label>
      <label v-if="captchaEnabled">验证码
        <span class="row"><input v-model="code" required autocomplete="off">
        <button v-if="image" type="button" title="刷新验证码" @click="captcha"><img :src="image" alt="点击刷新验证码"></button></span>
      </label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button v-if="!ready" type="button" class="btn secondary" @click="captcha">重试连接</button>
      <button v-else class="btn primary" :disabled="busy">{{ busy ? "正在登录…" : "登录" }}</button>
    </form>
  </main>
</template>

