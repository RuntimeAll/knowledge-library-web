<script setup lang="ts">
import { ref } from "vue";
import { onHide, onShow, onUnload } from "@dcloudio/uni-app";
import TaskCenterRecords from "../../components/business/client/TaskCenterRecords.vue";
import LegacyTaskRecords from "../../components/business/client/LegacyTaskRecords.vue";
import { taskCenterEnabled } from "../../core/task-center";
const useTaskCenter = taskCenterEnabled(),
  active = ref(false);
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
  <TaskCenterRecords v-if="useTaskCenter" :active="active" />
  <LegacyTaskRecords v-else :active="active" />
</template>
