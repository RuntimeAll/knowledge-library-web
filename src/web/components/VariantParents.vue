<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { data, segment } from "../api";
import type { VariantSelection } from "../contracts";

const props = defineProps<{ subject: string; selection: VariantSelection[] }>();
const emit = defineEmits<{ "update:selection": [VariantSelection[]] }>();
const id = ref(""), occurrence = ref(""), message = ref(""), loading = ref(false);
const labels = ref<Record<string, string>>({});
const current = ref<{ title: string; facts: Omit<VariantSelection, "occurrenceId">;
  sources: { id: string; label: string }[] }>();
const found = computed(() => current.value?.facts.questionId === id.value.trim() ? current.value : undefined);
const decimal = /^[1-9][0-9]{0,18}$/;
const hash = /^[a-f0-9]{64}$/;
watch(() => props.subject, () => { current.value = undefined; message.value = ""; occurrence.value = ""; });

async function lookup() {
  if (loading.value) return;
  const questionId = id.value.trim(), subject = props.subject;
  message.value = ""; current.value = undefined; occurrence.value = "";
  if (!decimal.test(questionId)) { message.value = "请输入准确的题库编号"; return; }
  if (props.selection.some(parent => parent.questionId === questionId)) { message.value = "这道母题已加入"; return; }
  loading.value = true;
  try {
    const route = "/knowledge/question/" + segment(questionId);
    const [q, review, rows] = await Promise.all([
      data<{ id: string; rowVersion: string; stemHash: string; subject: string; title?: string }>(route),
      data<{ questionId: string; rowVersion: string; status: string; eligible: boolean; contentHash: string;
        approvalBasisHash: string; approvalReceipt?: { action: string; outcome: string } }>(route + "/readiness"),
      data<{ id: string; questionId: string; sourceTitle?: string; questionNo?: string; pageFrom?: number;
        matchStatus: string; matchedStemHash: string }[]>(route + "/occurrences"),
    ]);
    if (subject !== props.subject || questionId !== id.value.trim()) return;
    if (q.id !== questionId || q.subject !== subject || !decimal.test(q.rowVersion) || !hash.test(q.stemHash) ||
      review.questionId !== questionId || review.rowVersion !== q.rowVersion || review.status !== "READY" ||
      !review.eligible || !hash.test(review.contentHash) || review.approvalBasisHash !== review.contentHash ||
      review.approvalReceipt?.action !== "APPROVE" || review.approvalReceipt.outcome !== "CONFIRMED")
      throw new Error("这道题不属于当前学科，或当前版本尚未通过批准");
    const sources = rows.filter(row => decimal.test(row.id) && row.questionId === questionId &&
      row.matchStatus === "VERIFIED" && row.matchedStemHash === q.stemHash)
      .map(row => ({ id: row.id, label: [row.sourceTitle || "来源 " + row.id,
        row.questionNo ? "第 " + row.questionNo + " 题" : "", row.pageFrom ? "第 " + row.pageFrom + " 页" : ""].filter(Boolean).join(" · ") }));
    if (!sources.length) throw new Error("该版本没有可核对的原件来源");
    current.value = { title: q.title || "题库 #" + questionId,
      facts: { questionId, rowVersion: q.rowVersion, stemHash: q.stemHash, contentHash: review.contentHash }, sources };
    if (sources.length === 1) occurrence.value = sources[0].id;
  } catch (error) { message.value = (error as Error).message; }
  finally { loading.value = false; }
}
function add() {
  const parent = found.value;
  if (!parent || props.selection.length >= 12 || !parent.sources.some(source => source.id === occurrence.value) ||
      props.selection.some(row => row.questionId === parent.facts.questionId)) return;
  labels.value[parent.facts.questionId] = parent.title;
  emit("update:selection", [...props.selection, { ...parent.facts, occurrenceId: occurrence.value }]);
  current.value = undefined; id.value = ""; occurrence.value = "";
}
function move(index: number, offset: number) {
  const other = index + offset;
  if (other < 0 || other >= props.selection.length) return;
  const copy = props.selection.slice();
  [copy[index], copy[other]] = [copy[other], copy[index]];
  emit("update:selection", copy);
}
</script>

<template>
  <section class="notice" aria-label="举一反三母题">
    <strong>母题顺序</strong>
    <p class="muted small">加入已批准的题库题并核对来源。练习按这里的顺序出题。</p>
    <ol v-if="selection.length">
      <li v-for="(item, i) in selection" :key="item.questionId" class="between">
        <span>{{ labels[item.questionId] || "题库 #" + item.questionId }}</span>
        <div class="row">
          <button type="button" class="text-btn" :disabled="i === 0" :aria-label="'上移第 ' + (i + 1) + ' 道母题'" @click="move(i, -1)">上移</button>
          <button type="button" class="text-btn" :disabled="i === selection.length - 1" :aria-label="'下移第 ' + (i + 1) + ' 道母题'" @click="move(i, 1)">下移</button>
          <button type="button" class="text-btn" :aria-label="'移除第 ' + (i + 1) + ' 道母题'"
            @click="emit('update:selection', selection.filter((_, n) => n !== i))">移除</button>
        </div>
      </li>
    </ol>
    <div v-if="selection.length < 12" class="row">
      <label>题库编号 <input v-model="id" inputmode="numeric" maxlength="19" @keyup.enter="lookup"></label>
      <button type="button" class="btn compact secondary" :disabled="loading" @click="lookup">{{ loading ? "核对中" : "核对母题" }}</button>
    </div>
    <p v-if="message" class="error small" role="alert">{{ message }}</p>
    <div v-if="found" class="row">
      <strong>{{ found.title }}</strong>
      <label>原件来源 <select v-model="occurrence">
        <option value="">请选择</option>
        <option v-for="source in found.sources" :key="source.id" :value="source.id">{{ source.label }}</option>
      </select></label>
      <button type="button" class="btn compact secondary" :disabled="!occurrence" @click="add">加入母题</button>
    </div>
  </section>
</template>
