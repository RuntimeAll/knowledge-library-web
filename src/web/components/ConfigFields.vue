<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { api } from "../api";
import { labels, labelValue, schemaFields, deliverablesFor } from "../config";
import type { ConfigSchema, EditableSpec, Field, TemplateCandidate } from "../contracts";
import type { JsonValue } from "../../core/task-center";
const props = defineProps<{ spec: EditableSpec; schema?: ConfigSchema; quick?: boolean }>();
const emit = defineEmits<{ "update:spec": [EditableSpec]; "unsupported": [boolean] }>();
const candidates = ref<TemplateCandidate[]>([]), templateError = ref(""), templateBusy = ref(false);
const fields = computed(() => schemaFields(props.schema).filter(f =>
  f.key !== "exerciseTypeCode" && (!props.quick || ["originalCount","variantCount","extensionCount","difficulty"].includes(f.key))));
const paired = computed(() => ["PRACTICE", "VARIANT", "ERROR_COLLECTION", "KNOWLEDGE"].includes(props.spec.taskType));
const answers = computed(() => props.spec.deliverables.some(f => f.key === "answers") ? "SEPARATE" :
  props.spec.deliverables.some(f => f.role === "TEACHER") ? "INLINE" : "NONE");
function control(f: Field) {
  if (f.control) return f.control;
  if (f.enum || f.options) return "select";
  const type = Array.isArray(f.type) ? f.type.find(t => t !== "null") : f.type;
  return type === "integer" || type === "number" ? "number" : type === "array" ? "ids" : type === "boolean" ? "boolean" :
    type === "string" ? (f.format === "date" ? "date" : "text") : "";
}
function options(f: Field) {
  return (f.options ?? f.enum ?? []).map(v => {
    if (typeof v === "object" && v && "value" in v && "label" in v) return { value: v.value as JsonValue, label: String(v.label) };
    return { value: v as JsonValue, label: labelValue(v as JsonValue) };
  });
}
const supported = ["select", "number", "text", "date", "boolean", "id", "ids"];
watch(() => schemaFields(props.schema).some(f => !supported.includes(control(f))), v => emit("unsupported", v), { immediate: true });
function setField(key: string, value: JsonValue) {
  const parameters = { ...props.spec.parameters, [key]: value };
  if (key === "subject" && value !== props.spec.parameters.subject) {
    for (const k of ["textbookVersion","grade","term","outlineId","knowledgePointIds"]) delete parameters[k];
  }
  const spec = { ...props.spec, parameters };
  if (key === "analysisReport" && props.spec.taskType === "ERROR_COLLECTION")
    spec.deliverables = deliverablesFor(spec.taskType, answers.value, value !== "NONE");
  emit("update:spec", spec);
}
function setFromInput(field: Field & { key: string }, event: Event) {
  const input = event.target as HTMLInputElement;
  const kind = control(field);
  if (kind === "select") {
    const value = options(field)[Number(input.value)]?.value;
    setField(field.key, value === undefined ? null : value);
  } else if (kind === "number") setField(field.key, input.value === "" ? null : input.valueAsNumber);
  else if (kind === "boolean") setField(field.key, input.checked);
  else if (kind === "ids") setField(field.key, input.value.split(/[,，\s]+/).filter(Boolean));
  else setField(field.key, input.value || null);
}
function fieldValue(key: string) { return props.spec.parameters[key]; }
function shownValue(f: Field & { key: string }) {
  const value = fieldValue(f.key);
  if (control(f) === "select") return String(options(f).findIndex(o => o.value === value));
  return Array.isArray(value) ? value.join(", ") : String(value ?? "");
}
function setAnswers(e: Event) {
  emit("update:spec", { ...props.spec, deliverables: deliverablesFor(props.spec.taskType, (e.target as HTMLSelectElement).value, props.spec.parameters.analysisReport !== "NONE") });
}
function setTemplate(e: Event) {
  const templateId = (e.target as HTMLSelectElement).value;
  emit("update:spec", { ...props.spec, materialTemplateSelection: templateId ? { templateId, policy: "LATEST_PUBLISHED" } : null });
}
let generation = 0;
async function loadTemplates() {
  const ticket = ++generation;
  templateBusy.value = true; templateError.value = "";
  const keys = ["exerciseTypeCode", "subject", "textbookVersion", "grade", "term"];
  const lookup = Object.fromEntries(keys.map(k => [k, String(props.spec.parameters[k] ?? "")]));
  try {
    const rows = await api.templates({ taskType: props.spec.taskType, ...lookup });
    if (generation === ticket) candidates.value = rows;
  } catch (e) { if (generation === ticket) { templateError.value = (e as Error).message; candidates.value = []; } }
  finally { if (generation === ticket) templateBusy.value = false; }
}
watch(() => [props.spec.taskType, props.spec.parameters.exerciseTypeCode, props.spec.parameters.subject, props.spec.parameters.textbookVersion, props.spec.parameters.grade, props.spec.parameters.term].join("|"), loadTemplates, { immediate: true });
const unknownTemplate = computed(() => props.spec.materialTemplateSelection && !candidates.value.some(c => c.experienceId === props.spec.materialTemplateSelection?.templateId));
</script>
<template>
  <p v-if="spec.taskType==='VARIANT'" class="muted small skill-note">有参考题时按原顺序制作；也可以只写本次要求。</p>
  <p v-if="spec.taskType==='GRADING'" class="muted small skill-note">{{ spec.parameters.subject === "SCIENCE" ? "科学：独立核对答案，再在原卷圈出具体证据。" : "数学普通填空按最终答案判定；过程笔误单独提醒。" }}</p>
  <div class="form-grid">
    <label v-for="f in fields" :key="f.key">
      {{ f.label || labels[f.key] || f.key }}<span v-if="f.required" aria-hidden="true"> *</span>
      <select v-if="control(f)==='select'" :aria-label="f.label || labels[f.key] || f.key" :value="shownValue(f)" @change="setFromInput(f,$event)">
        <option v-if="!f.required" value="-1">请选择</option>
        <option v-for="(o,i) in options(f)" :key="i" :value="i">{{ o.label }}</option>
      </select>
      <input v-else-if="control(f)==='boolean'" type="checkbox" :checked="!!fieldValue(f.key)" @change="setFromInput(f,$event)">
      <input v-else-if="supported.includes(control(f))" :type="['number','date'].includes(control(f)) ? control(f) : 'text'" :value="shownValue(f)" :min="f.minimum ?? f.min" :max="f.maximum ?? f.max" :maxlength="f.maxLength" @input="setFromInput(f,$event)">
      <span v-else class="error">暂未支持此配置控件</span>
    </label>
    <label v-if="paired">答案方式<select :value="answers" @change="setAnswers">
      <option value="NONE">不附答案</option><option value="INLINE">原位红字答案</option><option value="SEPARATE">独立红字答案</option>
    </select></label>
    <label class="span-all">资料模板
      <select :value="spec.materialTemplateSelection?.templateId || ''" @change="setTemplate">
        <option value="">不指定资料模板</option>
        <option v-if="unknownTemplate" :value="spec.materialTemplateSelection?.templateId">{{ templateBusy ? "正在核对模板" : "原选模板不可用，请清空或改选" }}</option>
        <option v-for="c in candidates" :key="c.experienceId" :value="c.experienceId">{{ c.experienceName || c.name || c.experienceId }}</option>
      </select>
      <small v-if="templateError" class="error">{{ templateError }} <button type="button" class="text-btn" @click="loadTemplates">重试</button></small>
      <small v-else class="muted">发布时使用所选模板最新适用版；可留空。</small>
    </label>
  </div>
</template>

