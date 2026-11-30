<script setup lang="ts">
import KbButton from "../../ui/KbButton.vue";
import { openTaskCenterLogin } from "../../../adapters/platform/task-center-navigation";
defineProps<{ route: string; owner: string }>();
</script>
<template>
  <view class="client-card">
    <text class="client-title">登录已过期，请重新登录</text>
    <text class="client-hint"
      >使用原账号登录后回到当前页面。待查请求会保留，需要你手动查回或补交。</text
    >
    <view class="tc-login"
      ><KbButton label="重新登录" @click="openTaskCenterLogin(route, owner)"
    /></view>
  </view>
</template>
<style scoped>
.tc-login {
  margin-top: 16px;
}
</style>
