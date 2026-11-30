import { computed, onScopeDispose, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, ApiError, segment } from "./api";
import { command, takeRecoveredMessage } from "./commands";
import { coreQuick, deliverablesFor, editable, newSpec, productionSpec, validate } from "./config";
import { currentPreferences, loadPreferences, preferences, savePreferences } from "./preferences";
import { session, stored, save } from "./session";
import { specHash } from "./canonical";
import { reference, upload, type Reference } from "./references";
import { frozenProductReference, productReferenceIntent, type ProductReferenceContext } from "./product-reference";
import type { CommandReceipt, DraftView, TaskAttachment, TaskSpec } from "../core/task-center";
import type { CatalogItem, ConfigSchema, EditableSpec, Preferences, ProductReference } from "./contracts";

type Draft = DraftView & { recoveredSpec?: TaskSpec; referenceProduct?: ProductReferenceContext | null };
interface DraftCache {
  requirements: string;
  refs: Reference[];
  chosen: string;
  spec: EditableSpec | null;
  prefSnapshot?: Preferences;
  composerVersion?: number;
  referenceNames?: Record<string, string>;
  configurationVisible?: boolean;
  autoPaused?: boolean;
  linkedDraftId?: string;
}
function copy<T>(v: T): T { return JSON.parse(JSON.stringify(v)) as T; }
const DRAFT_CACHE = "knowledge-library:web-draft:v2:/api:";
const ASSET_ONLY_REQUIREMENT = "按本次提供的参考资料和已确认的配置制作。";
function userMessages(draft?: Draft) { return draft?.messages.filter(m => m.role?.toUpperCase() === "USER") ?? []; }
function isWaiting(draft?: Draft) { return draft?.state === "PENDING_TRIAGE" || draft?.state === "TRIAGING"; }
function withoutSavedText(current: string, sent: string) {
  if (current.trim() === sent.trim()) return "";
  if (sent && current.startsWith(sent) && /^\s/.test(current.slice(sent.length))) return current.slice(sent.length).trimStart();
  return current;
}
function messageText(draft?: Draft) {
  const texts = userMessages(draft).map(m => (m.content || m.message || "").trim()).filter(Boolean);
  return texts.filter((text, index) => text !== texts[index - 1]).join("\n\n");
}
function savedAssetIds(draft?: Draft) {
  return [...new Set([...userMessages(draft).flatMap(m => m.assetRefs || []), ...(draft?.recoveredSpec?.attachments || []).map(a => a.assetId)])];
}
export function useWorkspace() {
  const route = useRoute(), router = useRouter();
  const draftId = computed(() => String(route.params.id || route.query.draft || ""));
  const owner = session.value?.identity.username || "";
  const cacheFor = (id: string) => DRAFT_CACHE + owner + ":" + id;
  const cacheKey = computed(() => cacheFor(draftId.value || (route.query.fresh ? "new-" + route.query.fresh : "new")));
  const catalog = ref<CatalogItem[]>([]), draft = ref<Draft>(), chosen = ref("AUTO"), requirements = ref(""), refs = ref<Reference[]>([]);
  const prefSnapshot = ref(copy(currentPreferences()));
  const spec = ref<EditableSpec | null>(null), schema = ref<ConfigSchema>();
  const configurationVisible = ref(false), autoPaused = ref(false), preparingConfig = ref(false);
  const referenceNames = ref<Record<string, string>>({});
  const pollFailures = ref(0), pollEpoch = ref(0);
  const busy = ref(false), publishing = ref(false), error = ref(""), loading = ref(false);
  const preset = ref<EditableSpec>(), presetSchema = ref<ConfigSchema>(), presetUnsupported = ref(false);
  const unsupported = ref(false), menu = ref(false), more = ref(false);
  const selected = computed(() => catalog.value.find(t => t.taskType === (spec.value?.taskType || chosen.value)));
  const effectiveSpec = computed(() => spec.value && productionSpec(spec.value));
  const quick = computed(() => {
    const p = currentPreferences();
    const order = p.typeOrder.length ? p.typeOrder : coreQuick;
    return order.filter(t => p.frequentTypes.includes(t)).map(t => catalog.value.find(c => c.taskType === t))
      .filter((t): t is CatalogItem => !!t)
      .slice(0, p.quickTypeCount - 1);
  });
  const extra = computed(() => catalog.value.filter(c => !quick.value.some(q => q.taskType === c.taskType)));
  const proposal = computed(() => {
    const value = draft.value?.proposal;
    return value && "spec" in value ? value.spec : value;
  });
  const removedReference = ref(false);
  const routeReference = () => {
    const q = route.query;
    const hasOrigin = q.originTask || q.originResult || q.originVersion || q.originHash;
    const asString = (value: unknown) => typeof value === "string" ? value : undefined;
    return productReferenceIntent(q.refWork, q.refVersion, hasOrigin ? {
      taskId: asString(q.originTask), resultId: asString(q.originResult),
      resultVersion: Number(asString(q.originVersion)), manifestHash: asString(q.originHash),
    } : undefined);
  };
  const selectedReference = () => removedReference.value ? null : draft.value ? frozenProductReference(draft.value.referenceProduct) : routeReference();
  const inputReference = computed<ProductReference | null>(() => {
    try { return selectedReference()?.referenceProduct ?? null; }
    catch { return null; }
  });
  const savedRefs = computed(() => savedAssetIds(draft.value).map((assetId, index) => ({
    assetId, name: referenceNames.value[assetId] || `已保存参考 ${index + 1}`,
  })));
  const referenceName = (id: string) => savedRefs.value.find(r => r.assetId === id)?.name || "已保存参考";
  const attachments = (): TaskAttachment[] => [...new Set([
    ...savedRefs.value.map(r => r.assetId),
    ...refs.value.flatMap(r => r.status === "ready" && r.assetId ? [r.assetId] : []),
  ])].map((assetId, index) => ({ assetId, order: index + 1 }));
  const hasPendingInput = computed(() => !!requirements.value.trim() || refs.value.some(r => r.status === "ready"));
  const publicationRequirements = computed(() => {
    const savedText = messageText(draft.value) || draft.value?.recoveredSpec?.requirements || "";
    const text = [savedText, requirements.value.trim()].filter(Boolean).join("\n\n");
    return text || (attachments().length || inputReference.value ? ASSET_ONLY_REQUIREMENT : "");
  });
  const waiting = computed(() => isWaiting(draft.value));
  const draftStatus = computed(() => {
    if (publishing.value) return { title: "正在发布任务…", detail: "正在等候服务确认本轮任务。", working: true };
    if (busy.value) return { title: "正在保存要求…", detail: "保存后将原要求和参考留在当前对话。", working: true };
    if (preparingConfig.value) return { title: "正在准备核对配置…", detail: "完成后会在当前对话显示配置。", working: true };
    if (pollFailures.value >= 5 && waiting.value)
      return { title: "暂时无法读取整理状态", detail: "草稿已保留，可重新连接或手动选类型。", working: false };
    if (draft.value?.state === "PENDING_TRIAGE")
      return { title: "要求已保存，等待整理", detail: "尚未发布；可以继续等待，也可以直接选资料类型核对。", working: true };
    if (draft.value?.state === "TRIAGING")
      return { title: "正在整理制作要求…", detail: "尚未发布；整理完成后会自动显示配置。", working: true };
    if (proposal.value || spec.value)
      return { title: "配置可核对", detail: "确认配置后再发布给制作端。", working: false };
    if (draft.value?.diagnostic)
      return { title: "暂未生成配置建议", detail: "可补充要求，或手动选资料类型核对；草稿尚未发布。", working: false };
    return { title: "要求已保存", detail: "尚未发布；可以补充要求或手动选资料类型核对。", working: false };
  });
  let initializing = false, generation = 0, configSequence = 0;
  let cacheTimer: ReturnType<typeof setTimeout> | undefined;
  let bufferedCache: { key: string; snapshot: DraftCache } | undefined;
  function flushInput() {
    clearTimeout(cacheTimer);
    if (bufferedCache) save(bufferedCache.key, bufferedCache.snapshot);
    bufferedCache = undefined;
  }
  onScopeDispose(() => { generation++; flushInput(); });
  const currentScope = (ticket: number) => ticket === generation && session.value?.identity.username === owner;
  function draftCache(): DraftCache {
    return { requirements: requirements.value, refs: refs.value, chosen: chosen.value, spec: spec.value, prefSnapshot: prefSnapshot.value,
      composerVersion: 3, referenceNames: referenceNames.value, configurationVisible: configurationVisible.value, autoPaused: autoPaused.value,
      ...(draft.value && !draftId.value ? { linkedDraftId: draft.value.draftId } : {}),
    };
  }
  watch([requirements, refs, chosen, spec, configurationVisible, autoPaused], () => {
    if (initializing) return;
    const key = cacheKey.value;
    clearTimeout(cacheTimer);
    bufferedCache = { key, snapshot: copy(draftCache()) };
    cacheTimer = setTimeout(flushInput, 150);
  }, { deep: true, flush: "sync" });
  function persistCurrentInput(key = cacheKey.value) {
    flushInput();
    save(key, draftCache());
  }
  function acceptMessage(input: string, ids: Set<string>, sentRefs: Reference[]) {
    for (const entry of sentRefs) if (entry.assetId && ids.has(entry.assetId)) referenceNames.value[entry.assetId] = entry.name;
    requirements.value = withoutSavedText(requirements.value, input);
    refs.value = refs.value.filter(entry => !entry.assetId || !ids.has(entry.assetId));
  }
  async function loadCatalog() {
    if (catalog.value.length) return;
    catalog.value = await api.catalog();
  }
  async function reload(id = draftId.value || draft.value?.draftId) {
    if (!id) return;
    const ticket = generation;
    const value = await api.draft(id) as Draft;
    if (!currentScope(ticket) || (draftId.value && draftId.value !== id)) return;
    frozenProductReference(value.referenceProduct);
    if (draft.value?.draftId === id && BigInt(draft.value.rowVersion) > BigInt(value.rowVersion)) return draft.value;
    draft.value = value;
    if (value.submittedTaskId) await router.replace({ name: "task", params: { id: value.submittedTaskId } });
    return value;
  }
  async function refreshStatus() {
    error.value = "";
    pollFailures.value = 0;
    pollEpoch.value++;
    try { await reload(); } catch (e) { error.value = (e as Error).message; }
  }
  watch(() => [draftId.value, draft.value?.state, loading.value, pollEpoch.value] as const, ([id, state, isLoading], _old, onCleanup) => {
    if (!id || isLoading || (state !== "PENDING_TRIAGE" && state !== "TRIAGING")) return;
    const ticket = generation;
    let timer: ReturnType<typeof setTimeout>, stopped = false;
    const poll = async () => {
      if (stopped || !currentScope(ticket)) return;
      try { await reload(id); if (!stopped) pollFailures.value = 0; }
      catch { if (!stopped) pollFailures.value++; }
      if (!stopped && currentScope(ticket) && isWaiting(draft.value) && pollFailures.value < 5)
        timer = setTimeout(poll, pollFailures.value ? 5500 : 2500);
    };
    timer = setTimeout(poll, 2000);
    onCleanup(() => { stopped = true; clearTimeout(timer); });
  });
  async function load() {
    flushInput();
    const ticket = ++generation;
    error.value = ""; loading.value = true; busy.value = false; publishing.value = false; initializing = true;
    configSequence++; preparingConfig.value = false; pollFailures.value = 0;
    draft.value = undefined; schema.value = undefined; unsupported.value = false; removedReference.value = false;
    const fresh = !!route.query.fresh;
    const saved = stored<DraftCache>(cacheKey.value);
    const legacy = !draftId.value && !fresh && !saved ? stored<{ chatText?: string; chatAttachments?: TaskAttachment[] }>(`knowledge-library:task-center:v1:/api:${owner}`) : null;
    requirements.value = saved?.requirements ?? legacy?.chatText ?? "";
    refs.value = (saved?.refs || []).map(r => r.status === "uploading" ? { ...r, status: "unknown" } : r);
    if (legacy?.chatAttachments) refs.value = legacy.chatAttachments.map((a, i) => ({ key: "legacy-" + i, name: "已上传参考 " + (i + 1), contentType: "", assetId: a.assetId, status: "ready" }));
    chosen.value = saved?.chosen ?? (typeof route.query.type === "string" ? route.query.type : "AUTO");
    spec.value = saved?.spec ? productionSpec(saved.spec) : null;
    referenceNames.value = saved?.referenceNames ?? {};
    configurationVisible.value = saved?.configurationVisible ?? !!spec.value;
    autoPaused.value = saved?.autoPaused ?? false;
    try {
      const [catalogResult] = await Promise.allSettled([loadCatalog(), loadPreferences()]);
      if (catalogResult.status === "rejected") throw catalogResult.reason;
      if (ticket !== generation) return;
      prefSnapshot.value = copy(saved?.prefSnapshot ?? currentPreferences());
      const loaded = draftId.value || saved?.linkedDraftId ? await reload(draftId.value || saved?.linkedDraftId) : undefined;
      if (!currentScope(ticket)) return;
      if (loaded && (saved?.composerVersion ?? 0) < 3) {
        const historical = userMessages(loaded).map(m => (m.content || m.message || "").trim()).filter(Boolean);
        if (historical.includes(requirements.value.trim()) || historical.join("\n\n") === requirements.value.trim())
          requirements.value = "";
        acceptMessage("", new Set(savedAssetIds(loaded)), refs.value);
      }
      const recovered = loaded && takeRecoveredMessage(owner, loaded.draftId);
      if (recovered) acceptMessage(typeof recovered.message === "string" ? recovered.message : "",
        new Set(Array.isArray(recovered.assetRefs) ? recovered.assetRefs : []), refs.value);
      if (loaded?.recoveredSpec && !saved) {
        spec.value = productionSpec(editable(loaded.recoveredSpec));
        chosen.value = spec.value.taskType;
        configurationVisible.value = true;
      }
      if (spec.value && selected.value) {
        const configuredType = spec.value.taskType;
        const fetched = await api.schema(selected.value);
        if (currentScope(ticket) && spec.value?.taskType === configuredType) schema.value = fetched;
      } else if (!draftId.value && chosen.value !== "AUTO" && selected.value && route.query.configure === "1") await openConfiguration(chosen.value);
      if (currentScope(ticket) && (loaded || saved)) persistCurrentInput();
    } catch (e) { if (ticket === generation) error.value = (e as Error).message; }
    finally { if (ticket === generation) { initializing = false; loading.value = false; } }
  }
  watch(() => [draftId.value, route.query.fresh, route.query.type, route.query.refWork, route.query.refVersion, route.query.subject, route.query.template], load, { immediate: true });
  watch(() => [proposal.value, draft.value?.draftRevision, busy.value, loading.value, chosen.value, autoPaused.value] as const,
    async ([value, _revision, writing, isLoading, type, paused]) => {
      if (writing || isLoading || paused || spec.value || !draft.value || !userMessages(draft.value).length) return;
      if (type === "AUTO" && !value) return;
      try { await openConfiguration(type === "AUTO" ? value!.taskType : type, type === "AUTO" ? value ?? undefined : undefined); }
      catch (e) { error.value = (e as Error).message; }
    });
  function setSpec(value: EditableSpec) { spec.value = productionSpec(value); }
  function choose(type: string) {
    const changed = chosen.value !== type;
    configSequence++; preparingConfig.value = false;
    if (changed && (type === "AUTO" || spec.value?.taskType !== type)) {
      spec.value = null; schema.value = undefined; configurationVisible.value = false;
    }
    autoPaused.value = false;
    chosen.value = type; menu.value = false; more.value = false;
  }
  function returnToInput() { autoPaused.value = true; configurationVisible.value = false; }
  async function openConfiguration(type: string, suggestion?: TaskSpec) {
    const item = catalog.value.find(c => c.taskType === type);
    if (!item) { error.value = "请选择已登记的资料处理类型"; return; }
    if (chosen.value !== "AUTO" && chosen.value !== type) return;
    if (spec.value?.taskType === type && schema.value) {
      configurationVisible.value = true; autoPaused.value = false; return;
    }
    const ticket = generation, sequence = ++configSequence;
    const suggestionRevision = draft.value?.draftRevision;
    error.value = ""; preparingConfig.value = true;
    try {
      const fetched = await api.schema(item);
      if (!currentScope(ticket) || configSequence !== sequence ||
          (suggestion && suggestionRevision !== draft.value?.draftRevision)) return;
      const base = spec.value?.taskType === type ? spec.value : newSpec(item, fetched, prefSnapshot.value, publicationRequirements.value, attachments(), inputReference.value);
      if (!spec.value || spec.value.taskType !== type) {
        const template = route.query.template;
        if (typeof template === "string" && template) base.materialTemplateSelection = { templateId: template, policy: "LATEST_PUBLISHED" };
        const named = prefSnapshot.value.namedPresets.find(p => p.id === route.query.preset && p.taskType === type);
        if (named) {
          Object.assign(base.parameters, named.config.parameters);
          base.materialTemplateSelection = named.config.materialTemplateSelection;
          const mode = named.config.answerMode;
          if (mode && type !== "ERROR_COLLECTION") base.deliverables = deliverablesFor(type, mode === "STUDENT_ONLY" ? "NONE" : mode);
        }
        if (suggestion) {
          const candidate = editable(suggestion);
          base.title = candidate.title || base.title;
          base.parameters = { ...base.parameters, ...candidate.parameters };
          base.materialTemplateSelection = candidate.materialTemplateSelection ?? base.materialTemplateSelection;
        }
      }
      schema.value = fetched; setSpec(base); configurationVisible.value = true; autoPaused.value = false;
      menu.value = false; more.value = false;
    } finally { if (currentScope(ticket) && configSequence === sequence) preparingConfig.value = false; }
  }
  async function openPreset(type: string) {
    const item = catalog.value.find(t => t.taskType === type);
    if (!item) return;
    try {
      await loadPreferences();
      const fetched = await api.schema(item);
      presetSchema.value = fetched;
      presetUnsupported.value = false;
      preset.value = newSpec(item, fetched, currentPreferences(), "", []);
    } catch (e) { error.value = (e as Error).message; }
  }
  async function writePreset(name = '') {
    if (!preset.value || !preferences.value) return;
    if (presetUnsupported.value) { error.value = "此类型存在待适配控件"; return; }
    if (preset.value.taskType === "VARIANT") {
      const check = validate({ ...preset.value, requirements: "核对配置", attachments: [{ assetId: "validation", order: 1 }] }, presetSchema.value);
      if (check) { error.value = check; return; }
    }
    const old = copy(preferences.value.preferences);
    const type = preset.value.taskType;
    old.typeDefaults[type] = { configSchemaVersion: preset.value.configSchemaVersion, parameters: productionSpec(preset.value).parameters, materialTemplateSelection: preset.value.materialTemplateSelection };
    const answerMode = preset.value.deliverables.some(f => f.key === "answers") ? "SEPARATE" : preset.value.deliverables.some(f => f.role === "TEACHER") ? "INLINE" : "STUDENT_ONLY";
    if (["PRACTICE", "VARIANT"].includes(type)) old.typeDefaults[type].answerMode = answerMode;
    if (name.trim()) {
      const configSchemaVersion = preset.value.configSchemaVersion;
      if (!configSchemaVersion) {error.value='此类型暂未定义命名预设';return;}
      const found = old.namedPresets.find(p=>p.name===name.trim() && p.taskType===type);
      const item = {id:found?.id || crypto.randomUUID(),name:name.trim(),taskType:type,configSchemaVersion,config:old.typeDefaults[type]};
      old.namedPresets = [...old.namedPresets.filter(p=>p.id!==item.id),item];
      old.typeDefaults = copy(preferences.value.preferences.typeDefaults);
    }
    try { await savePreferences(old, preferences.value.rowVersion); preset.value = undefined; error.value = ""; }
    catch (e) { error.value = (e as Error).message; }
  }
  async function addFiles(files: File[]) {
    const key = cacheKey.value;
    if (files.length + refs.value.length + savedRefs.value.length > 100) { error.value = "一次最多加入 100 份参考原件"; return; }
    for (const file of files) {
      if (file.type !== "application/pdf" && !file.type.startsWith("image/")) { error.value = "请选择图片或 PDF"; continue; }
      const item = reference(file);
      refs.value.push(item);
      const result = await upload(item, file);
      if (key === cacheKey.value && owner === session.value?.identity.username)
        refs.value = refs.value.map(r => r.key === item.key ? result : r);
    }
  }
  async function checkFile(item: Reference) {
    const key = cacheKey.value, result = await upload(item);
    if (key === cacheKey.value && owner === session.value?.identity.username) refs.value = refs.value.map(r => r.key === item.key ? result : r);
  }
  async function ensureDraft() {
    const ticket = generation;
    if (draft.value) return draft.value;
    const intent = selectedReference();
    const created = await command("draft", "/drafts", intent ? { referenceProduct: intent.referenceProduct, ...(intent.originResult ? {originResult:intent.originResult} : {}) } : {}) as Draft;
    if (!currentScope(ticket)) throw new Error("已切换草稿，请返回原对话继续");
    draft.value = created;
    persistCurrentInput();
    const confirmed = frozenProductReference(created.referenceProduct);
    if (intent && (!confirmed || intent.referenceProduct.versionId !== confirmed.referenceProduct.versionId || intent.referenceProduct.workId !== confirmed.referenceProduct.workId))
      throw new Error("草稿未保存选定的成品版本，请重新核对");
    return created;
  }
  async function removeReference() {
    try {
      if (draft.value) {
        const d = draft.value;
        draft.value = await command('draft-message', `/drafts/${segment(d.draftId)}/messages`, { expectedDraftRevision:d.draftRevision, expectedRowVersion:d.rowVersion, referenceProductUpdate:{action:'CLEAR'} }) as Draft;
      }
      removedReference.value = true;
      if (spec.value) spec.value = { ...spec.value, referenceProduct: null };
      const { refWork, refVersion, originTask, originResult, originHash, originVersion, ...query } = route.query;
      void refWork;void refVersion;void originTask;void originResult;void originHash;void originVersion;
      await router.replace({path:route.path,query});
    } catch (e) { error.value = (e as Error).message; }
  }
  async function sendRequirements() {
    if (busy.value || loading.value) return;
    const ticket = generation, originKey = cacheKey.value, input = requirements.value;
    const sentRefs = refs.value.filter(r => r.status === "ready" && !!r.assetId);
    const ids = new Set(sentRefs.map(r => r.assetId!));
    busy.value = true; error.value = "";
    try {
      if (!input.trim() && !ids.size) throw new Error("请写明制作要求，或加入参考资料");
      if (refs.value.some(r => r.status === "uploading" || r.status === "unknown")) throw new Error("请先核对参考上传结果");
      persistCurrentInput(originKey);
      const current = await ensureDraft();
      const targetKey = cacheFor(current.draftId);
      persistCurrentInput(targetKey);
      const next = await command("draft-message", `/drafts/${segment(current.draftId)}/messages`, {
        expectedDraftRevision: current.draftRevision, ...(input.trim() ? { message: input.trim() } : {}),
        assetRefs: [...ids],
      }) as Draft;
      if (!currentScope(ticket)) {
        const saved = stored<DraftCache>(originKey) || stored<DraftCache>(targetKey);
        if (saved) save(targetKey, { ...saved, requirements: withoutSavedText(saved.requirements, input),
          refs: saved.refs.filter(r => !r.assetId || !ids.has(r.assetId)),
          referenceNames: { ...saved.referenceNames, ...Object.fromEntries(sentRefs.map(r => [r.assetId!, r.name])) },
        });
        return;
      }
      draft.value = next;
      acceptMessage(input, ids, sentRefs);
      autoPaused.value = false;
      if (spec.value) configurationVisible.value = true;
      persistCurrentInput(targetKey);
      if (originKey !== targetKey) {
        save(originKey, null);
        await router.replace({ name: "draft", params: { id: next.draftId } });
      }
    } catch (e) {
      if (currentScope(ticket)) {
        error.value = (e as Error).message;
        if (e instanceof ApiError && e.code === 409 && draft.value) await reload().catch(() => undefined);
      }
    } finally { if (currentScope(ticket)) busy.value = false; }
  }
  async function publish() {
    if (!effectiveSpec.value || busy.value || loading.value) return;
    const ticket = generation, id = draft.value?.draftId, previousRevision = draft.value?.draftRevision;
    busy.value = true; publishing.value = true; error.value = "";
    try {
      if (refs.value.some(r => r.status !== "ready")) throw new Error("请先核对或移除未上传完成的参考");
      const requestedReference = selectedReference()?.referenceProduct;
      const draftSpec = { ...effectiveSpec.value, requirements: publicationRequirements.value, attachments: attachments(),
        referenceProduct: requestedReference ?? (effectiveSpec.value.referenceProduct !== undefined ? null : undefined) };
      const check = validate(draftSpec, schema.value);
      if (check) throw new Error(check);
      const source = id ? await reload(id) : await ensureDraft();
      if (!source || !currentScope(ticket) || source.submittedTaskId) return;
      if (previousRevision !== undefined && source.draftRevision !== previousRevision)
        throw new Error("草稿已在其他页面更新，请重新核对再发布");
      const intent = frozenProductReference(source.referenceProduct);
      const final = { ...draftSpec, ...(intent ? { referenceProduct: intent.referenceProduct } : {}) };
      const draftRef = { draftId: source.draftId, draftRevision: source.draftRevision, expectedRowVersion: source.rowVersion, proposalHash: null };
      const draftConfirmation = { mode: "MANUAL", confirmedSpecHash: await specHash(final) };
      const result = await command("submit", final.referenceProduct ? "/product-reference-tasks" : "/tasks", {
        schemaVersion: "task-center/v1", origin: "WEB_CHAT", draftRef, draftConfirmation, spec: final,
        ...(intent ? { referenceProduct: intent.referenceProduct, ...(intent.originResult ? {originResult:intent.originResult} : {}) } : {}),
      }) as CommandReceipt;
      if (currentScope(ticket)) {
        flushInput();
        save(cacheKey.value, null);
        await router.push({ name: "task", params: { id: result.newTaskId || result.taskId } });
      }
    } catch (e) { if (currentScope(ticket)) error.value = (e as Error).message; }
    finally { if (currentScope(ticket)) { busy.value = false; publishing.value = false; } }
  }
  return { draftId, catalog, draft, chosen, requirements, refs, spec, schema, busy, error, loading, preset, presetSchema, presetUnsupported, unsupported, menu, more, selected, quick, extra, proposal, inputReference, publishing, configurationVisible, preparingConfig, hasPendingInput, draftStatus,
    referenceName, publicationRequirements, pollFailures, choose, openConfiguration, returnToInput, openPreset, writePreset,
    addFiles, checkFile, removeReference, sendRequirements, publish, refreshStatus, setSpec };
}

