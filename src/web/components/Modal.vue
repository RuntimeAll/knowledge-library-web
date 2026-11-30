<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from "vue";
defineProps<{ title: string }>();
const emit = defineEmits<{ close: [] }>();
const dialog = ref<HTMLDialogElement>();
onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => dialog.value?.close());
</script>
<template>
  <dialog ref="dialog" class="modal" :aria-label="title" @cancel.prevent="emit('close')">
    <header class="modal-head between"><h2>{{ title }}</h2><button class="icon-btn" type="button" aria-label="关闭" @click="emit('close')">×</button></header>
    <section class="modal-body"><slot /></section>
    <footer v-if="$slots.footer" class="modal-foot"><slot name="footer" /></footer>
  </dialog>
</template>

