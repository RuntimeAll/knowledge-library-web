<script setup lang="ts">
import { ref } from "vue";
import { onHide, onShow, onUnload } from "@dcloudio/uni-app";
import LegacyTaskRecords from "../../components/business/client/LegacyTaskRecords.vue";
const active = ref(false);
onShow(() => {
  active.value = true;
});
onHide(() => {
  active.value = false;
});
onUnload(() => {
  active.value = false;
});
</script>
<template>
  <LegacyTaskRecords :active="active" historical />
</template>
