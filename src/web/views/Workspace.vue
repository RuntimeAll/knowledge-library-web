<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { deliverablesFor, validate } from "../config";
import type { EditableSpec } from "../contracts";
import { useWorkspace } from "../workspace";
import { taskTypeLabels } from "../../core/task-center";
import { exportConfig } from "../exports";
import Icon from "../components/Icon.vue";
import Modal from "../components/Modal.vue";
import ConfigFields from "../components/ConfigFields.vue";
const w = useWorkspace();
const { draft, catalog, chosen, requirements, refs, spec, schema, busy, error, loading, preset, presetSchema,
  presetUnsupported, unsupported, menu, more, quick, extra, selected, proposal, inputReference,
  configurationVisible, preparingConfig, hasPendingInput, draftStatus, publicationRequirements, pollFailures } = w;
const fileInput = ref<HTMLInputElement>(), composerInput = ref<HTMLTextAreaElement>();
const timelineEnd = ref<HTMLElement>(), configCard = ref<HTMLElement>(), composerDock = ref<HTMLElement>();
const dockHeight = ref(0);
watch(composerDock, (node, _, cleanup) => {
  if (!node) return;
  const observer = new ResizeObserver(() => { dockHeight.value = Math.ceil(node.getBoundingClientRect().height); });
  observer.observe(node);
  cleanup(() => observer.disconnect());
});
watch(() => [draft.value?.messages.length, configurationVisible.value] as const, async ([count, visible], prior) => {
  if (!count && !visible) return;
  if (visible && prior?.[1]) return;
  await nextTick();
  (visible ? configCard.value : timelineEnd.value)?.scrollIntoView({ block: visible ? "start" : "end", behavior: "instant" });
});
const presetName=ref("");
const currentConfig = ref<EditableSpec>(), currentConfigError = ref(""), currentUnsupported = ref(false);
function editCurrent() {
  if (!spec.value) return;
  currentConfig.value = JSON.parse(JSON.stringify(spec.value));
  currentConfigError.value = "";
}
function applyCurrent() {
  if (!currentConfig.value) return;
  if (currentUnsupported.value) { currentConfigError.value = "此配置包含待适配控件"; return; }
  const sample = { ...currentConfig.value, requirements: "配置校验", attachments: [{ assetId: "config-check", order: 1 }] };
  const error = validate(sample, schema.value);
  if (error) { currentConfigError.value = error; return; }
  w.setSpec(currentConfig.value); currentConfig.value = undefined;
}
const displayType = computed(() => catalog.value.find(t => t.taskType === chosen.value)?.displayName || "自动识别");
const practiceSummary = computed(() => {
  const current = spec.value;
  if (current?.taskType !== "PRACTICE") return "";
  const { exerciseCount: exercises, questionsPerExercise: questions, targetPageCount: pages } = current.parameters;
  if (typeof exercises !== "number" || !Number.isSafeInteger(exercises) || exercises < 1 ||
      typeof questions !== "number" || !Number.isSafeInteger(questions) || questions < 1) return "";
  const counts = `${exercises} 次练习 × 每次 ${questions} 小题，共 ${exercises * questions} 题`;
  const pageLabel = typeof pages === "number" && Number.isSafeInteger(pages) && pages > 0 ? `，目标 ${pages} 页` : "";
  const files = current.deliverables.some(file => file.role === "TEACHER") ? " · 学生版与教师版同组" :
    current.deliverables.some(file => file.role === "ANSWER") ? " · 学生版与独立答案同组" : " · 学生版";
  return counts + pageLabel + files;
});
const defaults = [
  { type: "PRACTICE", label: "四上简便运算练习", text: "做一份四上简便运算练习，共 5 页、5 次练习，每次 12 道实际小题，排成 4 组×3 题。" },
  { type: "VARIANT", label: "做举一反三", text: "根据我提供的母题，按原题顺序制作举一反三练习。" },
  { type: "GRADING", label: "批改作业", text: "按原题核对作答，圈出有证据的错误，另附分析报告。" },
  { type: "ERROR_COLLECTION", label: "收集错题", text: "整理已批改原件中确认的错题，保留完整题面和图表，另附分析报告。" },
];
function choose(type: string) {
  w.choose(type);
  if (type !== "AUTO" && spec.value?.taskType === type && draft.value) void pickConfig(type);
}
async function returnToInput() {
  w.returnToInput();
  await nextTick();
  composerInput.value?.focus();
}
async function useStarter(item: typeof defaults[number]) {
  choose(item.type); requirements.value = item.text;
  if (item.type !== "PRACTICE") return;
  await pickConfig(item.type);
  if (!spec.value || spec.value.taskType !== item.type) return;
  spec.value = {
    ...spec.value, title: "四上简便运算练习", materialTemplateSelection: null, deliverables: deliverablesFor("PRACTICE","INLINE"),
    parameters: { grade:"G4", term:"FIRST", exerciseTypeCode:"STANDARD",
      exerciseCount:5, questionsPerExercise:12, targetPageCount:5, difficulty:"保持难度", purpose:"FOCUSED", cycleLabel:"BY_SEQUENCE" },
  };
}
async function pickConfig(type: string) {
  try { await w.openConfiguration(type); }
  catch (e) { error.value = (e as Error).message; }
}
async function adopt() {
  const suggestion = proposal.value;
  const type = chosen.value !== "AUTO" ? chosen.value : spec.value?.taskType || suggestion?.taskType;
  if (!type) return;
  try { await w.openConfiguration(type, suggestion?.taskType === type ? suggestion : undefined); }
  catch (e) { error.value = (e as Error).message; }
}
function add(event: Event) {
  const input = event.target as HTMLInputElement;
  void w.addFiles(Array.from(input.files || []));
  input.value = "";
}
function exportDraft() {
  if (!spec.value) return;
  try { exportConfig({ ...spec.value, requirements: publicationRequirements.value }, schema.value); }
  catch (e) { error.value = (e as Error).message; }
}
</script>
<template>
  <main class="thread" :style="dockHeight ? { '--composer-height': dockHeight + 'px' } : undefined">
    <section v-if="!draft && !spec && !busy" class="welcome">
      <span class="mark"><Icon name="spark" /></span>
      <h1>今天想制作什么资料？</h1>
      <p>说说你的要求，也可以加入图片或 PDF。核对配置后，再发布制作任务。</p>
      <div class="starter-list"><button v-for="item in defaults" :key="item.type" class="starter" @click="useStarter(item)"><Icon name="file" />{{ item.label }}</button></div>
    </section>
    <p v-if="loading" class="muted small">正在读取工作台…</p>
    <p v-if="error" class="error status-box" role="alert">{{ error }}</p>
    <div v-if="inputReference" class="notice between"><span>本次将引用选定的成品版本。</span><button class="text-btn" @click="w.removeReference">移除成品参考</button></div>
    <section v-if="draft" class="message">
      <div v-for="(m,i) in draft.messages.filter(m => m.content || m.message || m.assetRefs?.length)" :key="m.messageId || i" :class="['message', m.role?.toUpperCase()==='USER' ? 'user-message' : '']">
        <div :class="m.role?.toUpperCase()==='USER' ? 'user-bubble' : 'assistant-copy'">
          <p v-if="m.content || m.message">{{ m.content || m.message }}</p>
          <ul v-if="m.assetRefs?.length" class="message-attachments"><li v-for="id in m.assetRefs" :key="id"><Icon name="file" />{{ w.referenceName(id) }}</li></ul>
        </div>
      </div>
    </section>
    <div v-if="(draft || busy || preparingConfig) && !configurationVisible" class="card between draft-status" aria-live="polite">
      <div><h3><span v-if="draftStatus.working" class="status-dot" aria-hidden="true"></span>{{ draftStatus.title }}</h3>
        <p class="muted small">{{ draftStatus.detail }}</p></div>
      <button v-if="spec || proposal" class="btn secondary" :disabled="busy || preparingConfig" @click="adopt">核对配置</button>
      <button v-else-if="pollFailures >= 5" class="btn secondary" @click="w.refreshStatus">重新连接</button>
    </div>
    <template v-if="spec && configurationVisible">
    <p class="assistant-copy">已把要求与参考资料放在一起。<br><strong>确认这张配置卡，再交给制作端处理。</strong></p>
    <section ref="configCard" class="card config-card">
      <div class="between config-head"><div><span class="badge">待确认配置</span><h2>{{ selected?.displayName || taskTypeLabels[spec.taskType] || spec.taskType }}</h2></div><div class="row"><button class="text-btn" @click="exportDraft">导出配置草案</button><button class="text-btn" @click="returnToInput">返回要求</button></div></div>
      <label class="block-field">资料名称 <span class="muted">（可留空）</span><input v-model="spec.title" maxlength="80" placeholder="输入资料名称"></label>
      <div v-if="spec.taskType==='VARIANT'" class="notice between"><div><strong>本次资料处理配置</strong><p class="muted small">原题 {{spec.parameters.originalCount}} ＋ 同类 {{spec.parameters.variantCount}} ＋ 提升 {{spec.parameters.extensionCount}}</p></div><button class="btn compact secondary" @click="editCurrent">调整本次配置</button></div>
      <p v-if="practiceSummary" class="notice practice-summary"><strong>整册交付</strong><br>{{ practiceSummary }}</p>
      <details class="config-details"><summary>查看和调整详细配置</summary><ConfigFields :spec="spec" :schema="schema" @update:spec="w.setSpec" @unsupported="unsupported=$event" /></details>
      <div class="card-foot between"><span class="muted small">发布后，制作端会按你的要求和配置领取任务。</span><button class="btn primary" :disabled="busy || loading" @click="w.publish">{{ w.publishing.value ? "正在发布…" : "确认并发布" }}</button></div>
    </section>
    </template>
    <span ref="timelineEnd" class="timeline-end" aria-hidden="true"></span>
    <div ref="composerDock" class="composer-dock">
      <section class="composer" aria-label="任务输入">
        <div v-if="refs.length" class="reference-tray"><div v-for="r in refs" :key="r.key" class="attachment"><span>{{ r.name }}</span>
          <small v-if="r.status!=='ready'" :title="r.message">{{ r.status==='uploading' ? '上传中' : r.status==='unknown' ? '待核对' : '失败' }}</small>
          <button v-if="r.status==='unknown'" class="text-btn" @click="w.checkFile(r)">查回</button>
          <button type="button" :aria-label="'移除 '+r.name" @click="refs=refs.filter(x=>x.key!==r.key)">×</button></div></div>
        <textarea ref="composerInput" v-model="requirements" aria-label="制作要求" maxlength="4000" :placeholder="draft ? '补充要求，或添加新的参考资料…' : '说说这次想做什么，也可以添加参考资料…'" rows="2"></textarea>
        <div class="composer-actions between">
          <div class="row">
            <div class="type-anchor">
              <button class="btn soft type-btn" aria-label="资料类型" :aria-expanded="menu" @click="menu=!menu; more=false"><Icon name="spark" />{{ displayType }}<Icon name="down" /></button>
              <section v-if="menu" class="composer-pop" aria-label="选择资料类型">
                <div class="between pop-head"><span>资料类型</span><button class="text-btn" @click="more=!more">{{ more ? "返回常用" : "更多" }}</button></div>
                <div v-if="!more" class="type-row"><button class="type-pick" @click="choose('AUTO')">自动识别</button></div>
                <div v-for="item in more ? extra : quick" :key="item.taskType" class="type-row">
                  <button class="type-pick" @click="choose(item.taskType)"><Icon name="file" />{{ item.displayName }}</button>
                  <button class="btn compact secondary" :aria-label="item.displayName+'常用配置'" @click="presetName='';w.openPreset(item.taskType)">配置</button>
                </div>
              </section>
            </div>
            <button class="icon-btn" aria-label="加入参考" title="加入参考" @click="fileInput?.click()"><Icon name="plus" /></button>
            <input ref="fileInput" type="file" multiple accept="image/*,application/pdf,.pdf" hidden @change="add">
          </div>
          <div class="row">
            <button v-if="chosen!=='AUTO' && !spec && draft" class="text-btn" :disabled="busy || preparingConfig" @click="pickConfig(chosen)">手动核对</button>
            <button class="btn primary send" :disabled="busy || loading || !hasPendingInput" @click="w.sendRequirements"><Icon name="arrow" /> <span>{{ busy && !w.publishing.value ? "正在保存…" : draft ? "补充要求" : "整理要求" }}</span></button>
          </div>
        </div>
        <p class="composer-hint muted">上传只添加参考；确认配置并发布后，任务才开始制作。</p>
      </section>
    </div>
    <Modal v-if="currentConfig" title="举一反三 · 本次配置" @close="currentConfig=undefined">
      <p class="muted small">这里的调整只影响当前草稿。</p>
      <ConfigFields :spec="currentConfig" :schema="schema" quick @update:spec="currentConfig=$event" @unsupported="currentUnsupported=$event" />
      <p v-if="currentConfigError" class="error" role="alert">{{currentConfigError}}</p>
      <template #footer><button class="btn secondary" @click="currentConfig=undefined">取消</button><button class="btn primary" @click="applyCurrent">应用于本次</button></template>
    </Modal>
    <Modal v-if="preset" :title="(catalog.find(t=>t.taskType===preset?.taskType)?.displayName || '')+' · 常用配置'" @close="preset=undefined">
      <p class="muted small">保存后应用于之后新建的任务。</p>
      <ConfigFields :spec="preset" :schema="presetSchema" :quick="preset.taskType==='VARIANT'" @update:spec="preset=$event" @unsupported="presetUnsupported=$event" />
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <label v-if="preset.configSchemaVersion" class="block-field">另存为命名配置<input v-model="presetName" maxlength="40" placeholder="可留空"></label>
      <template #footer><button class="btn secondary" @click="preset=undefined">取消</button><button v-if="presetName.trim()" class="btn primary" @click="w.writePreset(presetName)">保存命名配置</button><button v-else class="btn primary" @click="w.writePreset()">保存常用配置</button></template>
    </Modal>
  </main>
</template>

