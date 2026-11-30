<script setup lang="ts">
import { computed } from "vue";
import { taskAvailability } from "../../../core/task-availability";
const props = defineProps<{ taskType: string }>();
const availability = computed(() => taskAvailability.forType(props.taskType));
</script>
<template>
  <view v-if="!availability.available" class="task-availability">
    <text class="availability-badge">{{ availability.badge }}</text>
    <text>{{ availability.message }}</text>
  </view>
</template>
<style scoped>
.task-availability {
  margin: 0 0 14px;
  padding: 12px 14px;
  border: 1px solid #eee0bd;
  border-radius: 12px;
  background: #fffbf2;
  color: #9b8653;
  font-size: 12px;
  line-height: 1.8;
}
.availability-badge {
  display: inline-block;
  margin-right: 8px;
  font-size: 11px;
  font-weight: 600;
}
</style>
