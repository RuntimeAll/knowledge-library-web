<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { api, ApiError, segment } from "../api";
import { command } from "../commands";
import { matchedResultRound } from "../history-result";
import { editable, productionSpec, validate } from "../config";
import { reference, upload, type Reference } from "../references";
import { save, session, stored } from "../session";
import { taskStateLabels, taskTypeLabels, type TaskDetail, type TaskResult, type TaskRound, type CommandReceipt, type TaskAttachment } from "../../core/task-center";
import type { ConfigSchema, EditableSpec } from "../contracts";
import FileRow from "../components/FileRow.vue";
import Modal from "../components/Modal.vue";
import ConfigFields from "../components/ConfigFields.vue";
type InputQuestion = { id?: string; questionId?: string; question?: string; text?: string; prompt?: string; options?: string[]; allowAttachments?: boolean; requiredEvidence?: string[] };
type Need = { requestId: string; sourceExecutionId?: string; requestHash: string; questions: InputQuestion[] };
type Detail = TaskDetail & { needsInput?: Need; reasonCode?: string; rootTaskId?: string; queuedContinuation?: (NonNullable<TaskDetail["queuedContinuation"]> & { requestHash?: string }) | null };
type Round = TaskRound & { taskId?: string };
const route = useRoute(), router = useRouter(), id = computed(() => String(route.params.id ?? ""));
const task = ref<Detail>(), historical = ref<TaskResult>(), historicalRound = shallowRef<TaskRound>(), rounds = shallowRef<Round[]>([]);
const page = ref(1), total = ref(0), history = ref(false), historyError = ref("");
const loading = ref(false), busy = ref(false), error = ref(""), modal = ref<"continue" | "terminate" | "withdraw" | null>(null);
const supplement = ref(""), refs = ref<Reference[]>([]), nextSpec = ref<EditableSpec>(), schema = ref<ConfigSchema>(), unsupported = ref(false);
const terminationReason = ref(""), openingContinue = ref(false);
const continuationCard = ref<HTMLElement>(), supplementInput = ref<HTMLTextAreaElement>();
interface ContinuationDraft { supplement: string; refs: Reference[]; spec?: EditableSpec; answers: Record<string, string> }
const continuationCacheKey = computed(() => task.value && !resultId.value && session.value ?
  `knowledge-library:web-continuation:v1:/api:${session.value.identity.username}:${task.value.taskId}:${task.value.revision}` : "");
let loadedContinuationKey = "", continueSequence = 0;
const stages = [
  { label: "等待领取", state: "PENDING" }, { label: "制作中", state: "RUNNING" },
  { label: "等待确认", state: "AWAITING_CONFIRMATION" }, { label: "已完成", state: "COMPLETED" },
];
const stageIndex = computed(() => stages.findIndex(stage => stage.state === task.value?.state));
const inputWaiting = computed(() => task.value?.state === "RUNNING" && !!task.value.needsInput);
const statusLabel = computed(() => inputWaiting.value ? "等待补充" : task.value ? taskStateLabels[task.value.state] : "");
const inputQuestions = computed(() => task.value?.needsInput?.questions || []);
function questionText(question: InputQuestion) { return question.prompt || question.question || question.text || ""; }
const answers = ref<Record<string, string>>({}), queueDecision = ref<"MERGE" | "KEEP_INACTIVE">("KEEP_INACTIVE");
const selectedResult = computed(() => route.query.result ? historical.value : task.value?.currentResult);
const canConfirm = computed(() => !route.query.result && task.value?.state === "AWAITING_CONFIRMATION" && task.value.confirmationAvailable !== false && !!selectedResult.value);
const resultId = computed(() => String(route.query.result || ""));
const historicalSubmissionId = computed(() => typeof route.query.submission === 'string' ? route.query.submission : undefined);
let generation = 0, timer: ReturnType<typeof setTimeout> | undefined;
function refreshTimer() {
  clearTimeout(timer);
  if (!resultId.value && task.value && ["PENDING","RUNNING"].includes(task.value.state) && !task.value.needsInput)
    timer = setTimeout(() => load(false), 8000);
}
async function load(reset = true) {
  const g = ++generation, taskId = id.value;
  if (reset) {
    continueSequence++; openingContinue.value = false; loadedContinuationKey = ""; modal.value = null;
    task.value = undefined; historical.value = undefined; historicalRound.value = undefined; history.value = false; error.value = "";
    nextSpec.value = undefined; schema.value = undefined; supplement.value = ""; refs.value = []; answers.value = {};
  }
  const exactId = resultId.value, submissionId = historicalSubmissionId.value;
  loading.value = true;
  try {
    if (exactId) {
      const [exact, firstPage] = await Promise.all([api.result(taskId, exactId), api.rounds(taskId, 1).catch(() => undefined)]);
      if (g !== generation) return;
      historical.value = exact;
      historicalRound.value = firstPage ? matchedResultRound(firstPage.rows, exact, submissionId) : undefined;
    } else {
      const current = await api.task(taskId);
      if (g !== generation) return;
      task.value = current;
    }
  } catch (e) { if (g === generation) error.value = (e as Error).message; }
  finally { if (g === generation) { loading.value = false; refreshTimer(); } }
}
watch([id, resultId, historicalSubmissionId], () => load(), { immediate: true });
onBeforeUnmount(() => { generation++; continueSequence++; clearTimeout(timer); });
watch([supplement, refs, nextSpec, answers], () => {
  const key = continuationCacheKey.value;
  if (key && key === loadedContinuationKey)
    save(key, { supplement: supplement.value, refs: refs.value, spec: nextSpec.value, answers: answers.value });
}, { deep: true });
async function loadHistory(next = 1) {
  const current = task.value;
  if (!current) return;
  history.value = true; historyError.value = "";
  try {
    let result;
    try { result = await api.threadRounds(current.rootTaskId || current.taskId, next); }
    catch (e) { if (!(e instanceof ApiError) || e.code !== 404) throw e; result = await api.rounds(current.taskId, next); }
    if (task.value?.taskId !== current.taskId || !history.value) return;
    rounds.value = result.rows;
    total.value = result.total; page.value = next;
  } catch (e) { historyError.value = (e as Error).message; }
}
async function action(action: string, details: Record<string, unknown>) {
  if (!task.value || busy.value) return;
  const current = task.value;
  const cache = continuationCacheKey.value;
  busy.value = true; error.value = "";
  try {
    const result = await command("task", `/tasks/${segment(current.taskId)}/${action}`, { expectedRowVersion: current.rowVersion, ...details }, current.taskId);
    const receipt = result as CommandReceipt & { draftId?: string };
    if (action === "continue" || action === "input-answers") {
      if (cache) save(cache, null);
      loadedContinuationKey = ""; supplement.value = ""; refs.value = []; nextSpec.value = undefined; answers.value = {};
    }
    modal.value = null;
    if (action === "withdraw" && receipt.draftId) await router.push({ name: "draft", params: { id: receipt.draftId } });
    else if (receipt.newTaskId) await router.push({ name: "task", params: { id: receipt.newTaskId } });
    else await load(false);
  } catch (e) { error.value = (e as Error).message; }
  finally { busy.value = false; }
}
async function confirmResult() {
  const r = selectedResult.value;
  if (!r || !canConfirm.value) return;
  await action("confirm", { resultId: r.resultId, resultVersion: r.resultVersion, manifestHash: r.manifestHash });
}
async function openContinue() {
  const current = task.value, key = continuationCacheKey.value;
  if (!current || !key || openingContinue.value) return;
  const sequence = ++continueSequence;
  error.value = ""; unsupported.value = false; openingContinue.value = true; modal.value = "continue";
  if (loadedContinuationKey !== key) {
    const saved = stored<ContinuationDraft>(key);
    supplement.value = saved?.supplement || "";
    refs.value = (saved?.refs || []).map(item => item.status === "uploading" ? { ...item, status: "unknown" } : item);
    answers.value = saved?.answers || {};
    nextSpec.value = productionSpec(saved?.spec || editable(current.specSnapshot));
    loadedContinuationKey = key;
  }
  await nextTick();
  continuationCard.value?.scrollIntoView({ block: "start" });
  supplementInput.value?.focus({ preventScroll: true });
  try {
    const items = await api.catalog();
    const entry = items.find(c => c.taskType === current.specSnapshot.taskType);
    if (!entry) throw new Error("该类型当前未登记，请保留原任务");
    const fetched = await api.schema(entry);
    if (sequence !== continueSequence || continuationCacheKey.value !== key || !nextSpec.value) return;
    schema.value = fetched;
    nextSpec.value.configSchemaVersion ??= fetched.configSchemaVersion ?? entry.configSchemaVersion;
    if (!nextSpec.value.materialTemplateSelection && current.specSnapshot.layoutVersionId) {
      const t = await api.template(current.specSnapshot.layoutVersionId);
      if (sequence === continueSequence && continuationCacheKey.value === key && nextSpec.value)
        nextSpec.value.materialTemplateSelection = { templateId: t.experienceId, policy: "LATEST_PUBLISHED" };
    }
  } catch (e) { if (sequence === continueSequence) error.value = (e as Error).message; }
  finally { if (sequence === continueSequence) openingContinue.value = false; }
}
async function addRefs(e: Event) {
  const input = e.target as HTMLInputElement, files = Array.from(input.files ?? []);
  input.value = "";
  if (refs.value.length + files.length > 100) { error.value = "一次最多 100 份参考"; return; }
  for (const f of files) {
    if (f.type !== "application/pdf" && !f.type.startsWith("image/")) continue;
    const item = reference(f); refs.value.push(item);
    const r = await upload(item, f);
    refs.value = refs.value.map(x => x.key === r.key ? r : x);
  }
}
const added = () => refs.value.flatMap((r, i): TaskAttachment[] => r.assetId ? [{ assetId: r.assetId, order: i + 1 }] : []);
async function publishNext() {
  const current = task.value;
  if (!current || !nextSpec.value || openingContinue.value || busy.value) return;
  if (continuationCacheKey.value !== loadedContinuationKey) { error.value = "任务已更新，请重新打开本轮要求并核对"; return; }
  error.value = "";
  if (refs.value.some(r => r.status !== "ready")) { error.value = "请先核对或移除未上传完成的参考"; return; }
  const spec = nextSpec.value;
  const newAttachments = added();
  const questions = current.needsInput?.questions || [];
  const reply = questions.map((q,i) => ({ questionId: q.questionId || q.id || String(i), answer: answers.value[q.questionId || q.id || String(i)] || "" }));
  if (questions.length && reply.some(r => !r.answer.trim())) { error.value = "请回答当前待补充问题"; return; }
  const intent = current.queuedContinuation;
  const merge = current.needsInput && queueDecision.value === "MERGE" && intent;
  const text = [merge ? intent.supplement : "", ...reply.map((r,i)=>`${questionText(questions[i])}\n${r.answer}`), supplement.value.trim()].filter(Boolean).join("\n\n");
  if (!text && !newAttachments.length) { error.value = "请输入继续制作的要求或加入参考"; return; }
  const prev = current.specSnapshot.requirements;
  const combined = [...current.specSnapshot.attachments, ...(merge ? intent.attachments : []), ...newAttachments];
  const attachments = combined.filter((a, i) => combined.findIndex(b=>b.assetId===a.assetId)===i).map((a, i) => ({ ...a, order: i + 1 }));
  const next = { ...productionSpec(spec), requirements: text ? `${prev.trim() ? prev + "\n\n" : ""}补充要求\n${text}` : prev, attachments };
  const check = validate(next, schema.value);
  if (check) { error.value = check; return; }
  if (current.needsInput) {
    if (intent && !intent.requestHash) { error.value = "请刷新以核对排队要求"; return; }
    await action("input-answers", { requestId: current.needsInput.requestId, sourceExecutionId: current.needsInput.sourceExecutionId || current.currentExecutionId,
      requestHash: current.needsInput.requestHash, answers: reply, supplement: supplement.value.trim(), attachments: newAttachments, nextSpec: next,
      queuedIntentDecision: intent ? { mode: queueDecision.value, queuedActionId: intent.actionId, requestHash: intent.requestHash } : null });
  } else await action("continue", { supplement: supplement.value.trim(), attachments: newAttachments, nextSpec: next });
}
function date(ms: number) { return new Date(ms).toLocaleString("zh-CN"); }
function role(code: string) { return ({ STUDENT:"学生版", TEACHER:"答案/教师版", ANSWER:"独立答案", MAIN:"主文件", REPORT:"分析报告", COURSEWARE:"课件", RECEIPT:"回执" } as Record<string,string>)[code] || code; }
</script>
<template>
  <main class="page-inner">
    <p v-if="loading && !task && !historical" class="muted">{{ resultId ? '正在读取所选历史结果…' : '正在读取任务…' }}</p>
    <p v-if="error && !modal" role="alert" class="error status-box">{{ error }} <button class="text-btn" @click="load(false)">刷新任务</button></p>
    <template v-if="resultId && historical">
      <div class="between page-intro"><div><span class="badge">历史结果 · 只读</span><h1>{{ historicalRound?.inputEnvelope.spec.title || '制作成品' }}</h1></div><RouterLink class="btn secondary" :to="{ name:'task',params:{id} }">返回当前任务</RouterLink></div>
      <section v-if="historicalRound" class="card">
        <h2>第 {{ historicalRound.revision }} 轮 · 制作要求</h2><p class="historical-requirements">{{ historicalRound.inputEnvelope.spec.requirements }}</p>
      </section>
      <p v-else class="muted small page-lead">当前只读回了这份历史成品，未定位对应轮次的制作要求。</p>
      <section class="card result-card">
        <header class="between"><h2>历史成品文件</h2><span class="muted small">结果 v{{ historical.resultVersion }}</span></header>
        <FileRow v-for="file in historical.manifest.files" :key="file.fileId" :file="{ path: api.taskFile(id,file.fileId), name:file.name, contentType:file.contentType, sha256:file.sha256 }" :label="role(file.role)" />
      </section>
    </template>
    <template v-else-if="task && !resultId">
      <div class="between page-intro"><div><span class="badge">{{ statusLabel }}</span><h1>{{ task.displayTitle }}</h1></div><button class="btn secondary" :disabled="loading" @click="load(false)">刷新状态</button></div>
      <section class="message user-message"><p class="user-bubble">{{ task.specSnapshot.requirements }}</p></section>
      <section class="card state-card">
        <div class="between"><div><span class="muted small">{{ taskTypeLabels[task.specSnapshot.taskType] || task.specSnapshot.taskType }} · 第 {{ task.revision }} 轮</span><h2>{{ statusLabel }}</h2></div>
        <button class="text-btn" @click="history ? history=false : loadHistory()">制作历史</button></div>
        <div v-if="inputWaiting" class="notice form-stack" aria-label="制作端说明">
          <strong>制作已暂停</strong>
          <ul v-if="inputQuestions.length">
            <li v-for="(question, i) in inputQuestions" :key="question.id || question.questionId || i">{{ questionText(question) }}</li>
          </ul>
          <p v-else>制作端暂未提供具体说明，请刷新状态。</p>
          <p class="muted small">如果说明是制作端故障，无需填写或重发。</p>
        </div>
        <p v-else-if="task.stageMessage" class="historical-requirements">{{ task.stageMessage }}</p>
        <p v-if="task.queuedContinuation" class="notice">已记录下一轮要求：{{ task.queuedContinuation.supplement }}</p>
        <p v-if="task.state==='PENDING'" class="muted">等待制作端领取任务。</p>
        <ol v-if="stageIndex >= 0" class="task-stage-list" aria-label="真实制作阶段">
          <li v-for="(stage, index) in stages" :key="stage.state" :class="{ 'stage-passed': index < stageIndex, 'stage-current': index === stageIndex }" :aria-current="index === stageIndex ? 'step' : undefined">{{ inputWaiting && index === stageIndex ? statusLabel : stage.label }}</li>
        </ol>
        <div v-if="!resultId" class="row card-foot">
          <button v-if="!task.queuedContinuation || task.needsInput || ['COMPLETED','TERMINATED'].includes(task.state)" class="btn secondary" :disabled="openingContinue" @click="openContinue">{{ inputWaiting ? "查看续作入口" : "继续制作" }}</button>
          <button v-if="task.state==='PENDING'" class="btn secondary" @click="modal='withdraw'">撤回修改</button>
          <button v-if="['PENDING','RUNNING','AWAITING_CONFIRMATION'].includes(task.state)" class="text-btn" @click="terminationReason='';modal='terminate'">终止任务</button>
        </div>
      </section>
      <section v-if="selectedResult" class="card result-card">
        <header class="between"><h2>制作成品</h2><span class="muted small">结果 v{{ selectedResult.resultVersion }}</span></header>
        <FileRow v-for="file in selectedResult.manifest.files" :key="file.fileId" :file="{ path: api.taskFile(task.taskId,file.fileId), name:file.name, contentType:file.contentType, sha256:file.sha256 }" :label="role(file.role)" />
        <p v-if="selectedResult.manifest.selfCheck?.status" class="small muted">制作自检：{{ selectedResult.manifest.selfCheck.status==='PASSED' ? '通过' : selectedResult.manifest.selfCheck.status==='FAILED' ? '未通过' : '未记录通过' }}</p>
        <button v-if="canConfirm" class="btn primary" :disabled="busy" @click="confirmResult">确认完成</button>
      </section>
      <section v-if="history" class="card form-stack">
        <h2>制作轮次</h2>
        <p v-if="historyError" class="error">{{ historyError }}</p><p v-else-if="!rounds.length" class="muted">暂无可读轮次</p>
        <article v-for="r in rounds" :key="r.submissionId" class="round-row between">
          <div><strong>第 {{ r.revision }} 轮</strong><p class="muted small">{{ date(r.createdAt) }}</p></div>
          <RouterLink v-if="r.result" class="btn secondary" :to="{ name:'task',params:{id:r.taskId||task.taskId},query:{result:r.result.resultId,submission:r.submissionId} }">查看成品</RouterLink>
        </article>
        <div v-if="total>15" class="between"><button class="btn secondary" :disabled="page<=1" @click="loadHistory(page-1)">上一页</button><span>第 {{page}} 页</span><button class="btn secondary" :disabled="page*15>=total" @click="loadHistory(page+1)">下一页</button></div>
      </section>
    </template>
    <section v-if="modal==='continue' && nextSpec && task" ref="continuationCard" class="card continue-inline">
      <header class="between"><h2>{{ task.needsInput ? '补充信息并继续' : '补充本轮要求' }}</h2><button class="text-btn" @click="modal=null">收起</button></header>
      <p class="muted small">在这份任务下继续，原要求和成品版本会保留。</p>
      <div class="form-stack">
        <label v-for="(q,i) in inputQuestions" :key="q.questionId || q.id || i">{{ questionText(q) }}
          <select v-if="q.options?.length" v-model="answers[q.questionId || q.id || String(i)]"><option value="">请选择</option><option v-for="o in q.options" :key="o">{{ o }}</option></select>
          <input v-else v-model="answers[q.questionId || q.id || String(i)]"></label>
        <label v-if="task?.needsInput && task.queuedContinuation">之前排队的要求<select v-model="queueDecision"><option value="KEEP_INACTIVE">保留历史，本轮不采用</option><option value="MERGE">合并进本轮</option></select></label>
        <label>本轮补充要求<textarea ref="supplementInput" v-model="supplement" rows="2" maxlength="4000"></textarea></label>
        <label v-if="!task?.needsInput || task.needsInput.questions.some(q=>q.allowAttachments)">本轮新增参考<input type="file" multiple accept="image/*,.pdf" @change="addRefs"></label>
        <div v-for="item in refs" :key="item.key" class="between"><span>{{item.name}} · {{ item.status==='ready' ? '已上传' : item.message || '上传中' }}</span><button class="text-btn" @click="refs=refs.filter(r=>r.key!==item.key)">移除</button></div>
        <details class="config-details"><summary>核对本轮配置</summary>
          <label>资料名称<input v-model="nextSpec.title" maxlength="80"></label>
          <ConfigFields :spec="nextSpec" :schema="schema" @update:spec="nextSpec=$event" @unsupported="unsupported=$event" />
        </details>
      </div>
      <p v-if="openingContinue" class="muted small" aria-live="polite">正在读取本轮制作配置…</p>
      <p v-if="error" role="alert" class="error">{{ error }}</p>
      <div class="card-foot between"><span class="muted small">确认后提交下一轮。</span><button class="btn primary" :disabled="busy || openingContinue" @click="publishNext">{{ busy ? "正在提交…" : "确认继续制作" }}</button></div>
    </section>
    <Modal v-if="modal==='terminate' || modal==='withdraw'" :title="modal==='terminate' ? '终止任务' : '撤回修改'" @close="modal=null">
      <label v-if="modal==='terminate'" class="block-field">终止原因<textarea v-model="terminationReason" maxlength="500" rows="3"></textarea></label>
      <p v-else>仅未领取的任务可以撤回。撤回后会打开可编辑草稿。</p>
      <p v-if="error" role="alert" class="error">{{ error }}</p>
      <template #footer><button class="btn secondary" @click="modal=null">取消</button><button class="btn primary" :disabled="busy || (modal==='terminate' && !terminationReason.trim())" @click="action(modal!,modal==='terminate'?{reason:terminationReason.trim()}: {})">确认</button></template>
    </Modal>
  </main>
</template>

