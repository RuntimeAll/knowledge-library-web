<script setup lang="ts">
import { computed, ref, watch } from "vue";
import KbSelect from "../../ui/KbSelect.vue";
import TaskLayoutPicker from "../client/TaskLayoutPicker.vue";
import TaskTeachingScope from "../client/TaskTeachingScope.vue";
import {
  copySpec,
  taskHasPairedFiles,
  type TaskSpec,
} from "../../../core/task-center";
import TaskAttachments from "./TaskAttachments.vue";
const props = withDefaults(
  defineProps<{ modelValue: TaskSpec; disabled?: boolean; active?: boolean }>(),
  { disabled: false, active: true },
);
const emit = defineEmits<{
  "update:modelValue": [value: TaskSpec];
  uploading: [value: boolean];
  "session-expired": [error: unknown];
}>();
const scopeOpen = ref(false);
const difficultyOptions = ["基础巩固", "保持难度", "稍作提升"].map((value) => ({
  value,
  label: value,
}));
const scopeSummary = computed(() => {
  const fields = props.modelValue.parameters;
  const subject =
    fields.subject === "SCIENCE"
      ? "科学"
      : fields.subject === "MATH"
        ? "数学"
        : String(fields.subject || "");
  const textbook =
    ({ RENJIAO: "人教版", ZHEJIAO: "浙教版" } as Record<string, string>)[
      String(fields.textbookVersion || "")
    ] || fields.textbookVersion;
  const grade = String(fields.grade || "").replace(/^G?([1-9])$/, "$1年级");
  const term =
    ({ FIRST: "上学期", SECOND: "下学期" } as Record<string, string>)[
      String(fields.term || "")
    ] || fields.term;
  return [subject, textbook, grade, term].filter(Boolean).join(" · ");
});
watch([() => props.active, () => props.disabled], () => {
  if (!props.active || props.disabled) scopeOpen.value = false;
});
const templateValue = computed(() =>
  typeof props.modelValue.taskTemplateRef === "object" &&
  props.modelValue.taskTemplateRef
    ? "pinned"
    : props.modelValue.taskTemplateRef || "",
);
const templateOptions = computed(() => {
  const value = props.modelValue.taskTemplateRef;
  return [
    { value: "", label: "不指定" },
    { value: "auto", label: "按本次要求匹配" },
    ...(typeof value === "object" && value
      ? [{ value: "pinned", label: `已选模板 ${value.id} · ${value.version}` }]
      : []),
  ];
});
const taskHint = computed(
  () =>
    (
      ({
        INTAKE: "按参考资料整理并录入完整题目，返回真实处理回执。",
        ERROR_COLLECTION: "从批改原件定位并收集整道错题，按实际题型整理。",
        GRADING: "按作答原件核对题面与答案，保留批改标记和学情说明。",
        COURSEWARE:
          "说明知识点、课堂场景与互动要求，参考资料会一并传给制作端。",
        KNOWLEDGE: "说明本次知识范围和默写要求，可附配套教师答案。",
        LESSON_PLAN: "说明教学目标、课时和活动安排等本次备课要求。",
        ADHOC: "说明需要完成的内容和交付要求，参考资料可选。",
      }) as Record<string, string>
    )[props.modelValue.taskType] || "",
);
const hasAnswers = computed(() =>
  props.modelValue.deliverables.some((file) =>
    ["TEACHER", "ANSWER"].includes(file.role),
  ),
);
const roles: Record<string, string> = {
  STUDENT: "学生版",
  TEACHER: "教师／答案版",
  ANSWER: "答案版",
  RECEIPT: "处理回执",
  REPORT: "批改与学情报告",
  COURSEWARE: "课件",
  MAIN: "主成品",
};
function value(event: unknown): string {
  return String(
    (event as { detail?: { value?: unknown } }).detail?.value ?? "",
  );
}
function patch(change: Partial<TaskSpec>) {
  if (!props.disabled)
    emit("update:modelValue", { ...copySpec(props.modelValue), ...change });
}
function parameter(key: string, next: string | number) {
  patch({ parameters: { ...props.modelValue.parameters, [key]: next } });
}
function step(key: string, delta: number, min: number, max: number) {
  parameter(
    key,
    Math.min(
      max,
      Math.max(min, Number(props.modelValue.parameters[key] || 0) + delta),
    ),
  );
}
function answers(event: unknown) {
  const enabled = Boolean(
    (event as { detail?: { value?: unknown } }).detail?.value,
  );
  const files = props.modelValue.deliverables
    .filter((file) => !["TEACHER", "ANSWER"].includes(file.role))
    .map((file) => ({ ...file }));
  if (enabled)
    files.push({
      key: "teacher",
      kind: "DOCUMENT",
      role: "TEACHER",
      format: "PDF",
      answerFor: files.find((file) => file.role === "STUDENT")?.key,
    });
  patch({ deliverables: files });
}
</script>
<template>
  <view class="task-spec-form">
    <text class="client-label tc-first"
      >资料名称 <text class="tc-optional">选填</text></text
    >
    <input
      :value="modelValue.title"
      class="client-input"
      maxlength="80"
      placeholder="给这份资料起个名字"
      :disabled="disabled"
      @input="patch({ title: value($event) })"
    />
    <template v-if="modelValue.taskType === 'PRACTICE'">
      <view class="tc-fields tc-quantity"
        ><view
          v-for="item in [
            { key: 'exerciseCount', label: '练习次数' },
            { key: 'questionsPerExercise', label: '每次题数' },
          ]"
          :key="item.key"
          ><text class="client-label">{{ item.label }}</text
          ><view class="tc-stepper"
            ><button
              :disabled="
                disabled || Number(modelValue.parameters[item.key]) <= 1
              "
              @click="step(item.key, -1, 1, 100)"
            >
              −</button
            ><input
              :value="String(modelValue.parameters[item.key] ?? '')"
              type="number"
              :aria-label="item.label"
              :disabled="disabled"
              @input="parameter(item.key, Number(value($event)))"
            /><button
              :disabled="
                disabled || Number(modelValue.parameters[item.key]) >= 100
              "
              @click="step(item.key, 1, 1, 100)"
            >
              ＋
            </button></view
          ></view
        ></view
      >
      <text class="client-hint"
        >{{
          modelValue.parameters.exerciseCount
        }}次不同练习汇成一份整册；学生版与教师版归在同一组。</text
      >
    </template>
    <view v-if="modelValue.taskType === 'VARIANT'">
      <text class="client-label">每道母题的组合</text
      ><view class="tc-recipe"
        ><view
          v-for="item in [
            { key: 'originalCount', label: '原题' },
            { key: 'variantCount', label: '同类变式' },
            { key: 'extensionCount', label: '提升拓展' },
          ]"
          :key="item.key"
          ><text class="client-hint">{{ item.label }}</text
          ><input
            :value="String(modelValue.parameters[item.key] ?? '')"
            class="client-input"
            type="number"
            :disabled="disabled"
            @input="parameter(item.key, Number(value($event)))" /></view></view
      ><text class="client-hint"
        >默认原题1＋同类变式2＋提升1，按参考母题顺序逐组合并。</text
      >
    </view>
    <template v-if="modelValue.taskType !== 'ADHOC'">
      <button class="tc-context" :disabled="disabled" @click="scopeOpen = true">
        <view
          ><text class="tc-context-title">教材与考点</text
          ><text class="tc-context-value">{{
            scopeSummary || "选择这次的教材范围"
          }}</text></view
        >
        <up-icon name="arrow-right" size="13" color="#b2a3c5" />
      </button>
      <up-popup
        :show="scopeOpen"
        mode="bottom"
        :round="22"
        @close="scopeOpen = false"
      >
        <view class="tc-scope-sheet">
          <view class="client-row"
            ><text class="client-title">教材与考点</text
            ><button class="client-action" @click="scopeOpen = false">
              完成
            </button></view
          >
          <TaskTeachingScope
            :model-value="modelValue.parameters"
            :disabled="disabled"
            @update:model-value="patch({ parameters: $event })"
          />
          <text class="client-hint"
            >这里调整教材范围；具体章节与考点可写在下方制作要求中。</text
          >
        </view>
      </up-popup>
    </template>
    <template v-if="['PRACTICE', 'VARIANT'].includes(modelValue.taskType)">
      <text class="client-label">难度</text>
      <view class="tc-difficulty">
        <button
          v-for="option in difficultyOptions"
          :key="option.value"
          :class="{
            selected:
              String(
                modelValue.parameters.difficulty ||
                  (modelValue.taskType === 'VARIANT' ? '保持难度' : '基础巩固'),
              ) === option.value,
          }"
          :disabled="disabled"
          @click="parameter('difficulty', option.value)"
        >
          {{ option.label }}
        </button>
      </view>
    </template>
    <view v-if="['ERROR_COLLECTION', 'GRADING'].includes(modelValue.taskType)"
      ><text class="client-label"
        >学生标识 <text class="tc-optional">选填</text></text
      ><input
        :value="String(modelValue.parameters.studentLabel || '')"
        class="client-input"
        maxlength="80"
        placeholder="用于这次资料"
        :disabled="disabled"
        @input="parameter('studentLabel', value($event))"
    /></view>
    <text class="client-label"
      >资料模板 <text class="tc-optional">选填</text></text
    ><KbSelect
      :model-value="templateValue"
      :options="templateOptions"
      variant="field"
      control-label="资料模板"
      :disabled="disabled"
      @update:model-value="
        $event !== 'pinned' &&
        patch({ taskTemplateRef: $event === 'auto' ? 'auto' : null })
      "
    /><text class="client-hint"
      >未指定模板也可以正常提交，按本次要求制作。</text
    >
    <TaskLayoutPicker
      v-if="modelValue.taskType !== 'INTAKE'"
      :model-value="modelValue.layoutVersionId"
      :task-type="modelValue.taskType"
      :exercise-type-code="
        String(modelValue.parameters.exerciseTypeCode || 'STANDARD')
      "
      :disabled="disabled"
      :active="active"
      @update:model-value="patch({ layoutVersionId: $event })"
      @session-expired="emit('session-expired', $event)"
    />
    <text class="client-label">本次交付</text>
    <view
      v-for="file in modelValue.deliverables"
      :key="file.key"
      class="tc-deliverable"
      ><text>{{ roles[file.role] || "成品文件" }}</text
      ><text>{{
        file.role === "RECEIPT"
          ? "处理记录"
          : file.format === "PDF"
            ? "默认 PDF"
            : file.format
      }}</text></view
    >
    <view
      v-if="taskHasPairedFiles(modelValue.taskType)"
      class="client-row tc-answer"
      ><text>附教师／答案版</text
      ><switch
        :checked="hasAnswers"
        color="#7963c9"
        :disabled="disabled"
        @change="answers"
    /></view>
    <text v-if="hasAnswers" class="client-hint"
      >学生版不含答案，教师／答案版中的答案默认红色。</text
    >
    <text class="client-label">制作要求</text>
    <textarea
      :value="modelValue.requirements"
      class="client-textarea"
      maxlength="4000"
      placeholder="说明内容、章节考点、范围和希望交付的内容……"
      :disabled="disabled"
      @input="patch({ requirements: value($event) })"
    />
    <text v-if="taskHint" class="client-hint">{{ taskHint }}</text>
    <TaskAttachments
      :model-value="modelValue.attachments"
      :disabled="disabled"
      @update:model-value="patch({ attachments: $event })"
      @uploading="emit('uploading', $event)"
    />
  </view>
</template>
<style scoped>
.tc-context {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  margin: 18px 0 0;
  padding: 14px 0;
  background: none;
  border-top: 1px solid #f0edf5;
  border-bottom: 1px solid #f0edf5;
  border-radius: 0;
  text-align: left;
  line-height: 1.7;
}
.tc-context::after {
  border: 0;
}
.tc-context > view {
  min-width: 0;
  flex: 1;
}
.tc-context-title {
  display: block;
  color: #70617e;
  font-size: 13px;
  font-weight: 500;
}
.tc-context-value {
  display: block;
  color: #a79bb5;
  font-size: 11px;
  margin-top: 5px;
  overflow-wrap: anywhere;
}
.tc-scope-sheet {
  padding: 22px 20px calc(24px + env(safe-area-inset-bottom));
  max-width: 720px;
  margin: auto;
}
.tc-difficulty {
  display: flex;
  gap: 8px;
}
.tc-difficulty > button {
  flex: 1;
  min-width: 0;
  margin: 0;
  padding: 9px 4px;
  background: #f4f0fa;
  color: #a18eb8;
  border-radius: 10px;
  border: 1px solid #eee7f6;
  font-size: 12px;
  line-height: 24px;
}
.tc-difficulty > button::after {
  border: 0;
}
.tc-difficulty > button.selected {
  color: #8e69b8;
  background: #eee3fa;
  border-color: #cdb5e4;
}
.tc-difficulty > button[disabled] {
  opacity: 0.5;
}
.tc-first {
  margin-top: 0;
}
.tc-optional {
  color: #a59cb7;
  font-size: 11px;
  font-weight: 400;
  margin-left: 4px;
}
.tc-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  column-gap: 12px;
}
.tc-fields > view {
  min-width: 0;
}
.tc-quantity .client-label {
  height: 20px;
  line-height: 20px;
  margin: 18px 0 8px;
}
.tc-stepper {
  display: flex;
  align-items: center;
  border: 1px solid #eae3f4;
  border-radius: 12px;
  height: 44px;
  overflow: hidden;
  background: #faf8fd;
}
.tc-stepper > button {
  width: 38px;
  flex: 0 0 38px;
  margin: 0;
  padding: 0;
  line-height: 44px;
  font-size: 19px;
  background: #f2edf9;
  color: #9884c0;
  border-radius: 0;
}
.tc-stepper > button::after {
  border: 0;
}
.tc-stepper > input {
  width: 0;
  flex: 1;
  text-align: center;
  font-size: 17px;
  font-weight: 600;
  color: #7961b1;
}
.tc-recipe {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  text-align: center;
}
.tc-recipe .client-input {
  text-align: center;
  box-sizing: border-box;
  margin-top: 7px;
}
.tc-deliverable {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 0;
  color: #756a8d;
  border-bottom: 1px solid #f0edf5;
  font-size: 12px;
}
.tc-deliverable > text:last-child {
  font-size: 11px;
  color: #a799b6;
}
.tc-answer {
  margin-top: 15px;
  font-size: 13px;
  color: #6a617c;
}
</style>
