<script setup lang="ts">
import { computed } from "vue";
import {
  layoutPreviewDocument,
  type LayoutExperienceVersion,
} from "../../core/layout-experience";
const props = defineProps<{ version: LayoutExperienceVersion }>();
const source = computed(() => layoutPreviewDocument(props.version));
</script>
<template>
  <iframe
    v-if="source"
    class="layout-frame"
    :title="`${version.name} · 已发布版式结构`"
    sandbox=""
    referrerpolicy="no-referrer"
    :srcdoc="source"
  />
</template>
<style scoped>
.layout-frame {
  display: block;
  width: 100%;
  height: 360px;
  border: 1px solid #e8e3f0;
  border-radius: 12px;
  background: #f4f2f8;
  box-sizing: border-box;
}
</style>
