<script setup lang="ts">
defineProps<{ name: string }>();
const paths: Record<string, string> = {
 menu:"M4 7h16M4 12h11M4 17h16", plus:"M12 5v14M5 12h14",
 spark:"m12 3 2.7 6.3L21 12l-6.3 2.7L12 21l-2.7-6.3L3 12l6.3-2.7L12 3Z",
 file:"M5 3h9l5 5v13H5V3Zm9 0v6h5M8 13h8m-8 4h8",
 records:"M12 7v5l3 2M3 12a9 9 0 1 1 9 9m-8-2v-6h6",
 library:"M4 5h5v15H4zm5 0h5v15H9zm6 2 4-2 4 13-4 2z",
 user:"M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 7c0-4 3-6 7-6s7 2 7 6",
 arrow:"m5 12 14 0m-6-6 6 6-6 6", down:"m6 9 6 6 6-6",
 clip:"m9 11 6-6a3 3 0 0 1 4 4l-9 9a5 5 0 0 1-7-7l9-9",
};
</script>
<template><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="paths[name] || paths.file" /></svg></template>

