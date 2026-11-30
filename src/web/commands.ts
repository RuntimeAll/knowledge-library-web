import { computed, ref, watch } from "vue";
import { api, ApiError } from "./api";
import { save, session, stored } from "./session";
import type { CommandReceipt, DraftView } from "../core/task-center";
type Result = CommandReceipt | DraftView;
interface Command { kind: "draft" | "draft-message" | "submit" | "task"; taskId?: string; path: string; operationKey: string; body: Record<string, unknown> }
export const operationKey = (name: string) => `web-${name}-${crypto.randomUUID()}`;
const pending = ref<Command | null>(null), working = ref(false);
interface ConfirmedMessage { owner: string; draftId: string; body: Command["body"] }
let confirmedMessage: ConfirmedMessage | undefined;
function rememberRecoveredMessage(value: Command, result: Result) {
  const owner = session.value?.identity.username;
  if (owner && value.kind === "draft-message" && "draftId" in result)
    confirmedMessage = { owner, draftId: result.draftId, body: value.body };
}
export function takeRecoveredMessage(owner: string, draftId: string) {
  if (confirmedMessage?.owner !== owner || confirmedMessage.draftId !== draftId) return;
  const body = confirmedMessage.body;
  confirmedMessage = undefined;
  return body;
}
const key = computed(() => session.value ? `knowledge-library:web-pending:v2:/api:${session.value.identity.username}` : "");
watch(key, value => {
  const legacy = session.value ? stored<{ pending?: Command }>(`knowledge-library:task-center:v1:/api:${session.value.identity.username}`) : null;
  pending.value = value ? stored<Command>(value) ?? (stored<{ done: true }>(value + ":read") ? null : legacy?.pending ?? null) : null;
  working.value = false;
  confirmedMessage = undefined;
}, { immediate: true, flush: "sync" });
function persist(command: Command | null) {
  if (!key.value || !save(key.value, command) || !save(key.value + ":read", { done: true }))
    throw new ApiError("浏览器无法保存请求凭据，请检查存储权限后再试", 400);
  pending.value = command;
}
function receipt(value: Result) {
  if (!value || (!("draftId" in value) && !("taskId" in value)) || typeof value.rowVersion !== "string")
    throw new ApiError("响应未能核对，请按原操作查回", 502, true);
  return value;
}
export async function command(kind: Command["kind"], path: string, body: Record<string, unknown>, taskId?: string) {
  if (pending.value || working.value) throw new ApiError("请先核对上一项未完成的请求", 409);
  const k = operationKey(kind);
  const value = { kind, taskId, path, operationKey: k, body: { ...body, operationKey: k } };
  persist(value);
  return send(value);
}
async function send(value: Command) {
  const current = session.value;
  if (working.value) throw new ApiError("正在核对当前请求", 409);
  working.value = true;
  try {
    const response = receipt(await api.post(value.path, value.body));
    if (session.value === current) persist(null);
    return response;
  } catch (e) {
    if (session.value === current && e instanceof ApiError && !e.uncertain && [400, 403, 404, 409, 422, 429].includes(e.code)) persist(null);
    throw e;
  } finally { if (session.value === current) working.value = false; }
}
export async function findPending() {
  const value = pending.value, current = session.value;
  if (!value || working.value) throw new ApiError("当前没有可查询的请求", 400);
  working.value = true;
  try {
    const k = value.operationKey;
    const result = value.kind === "draft" ? await api.findDraft(k) :
      value.kind === "submit" ? await api.findSubmission(k) :
      value.taskId ? await api.findOperation(value.taskId, k) :
      await api.findDraftMessage(decodeURIComponent(value.path.split("/")[2]), k);
    const verified = receipt(result);
    if (session.value === current) {
      rememberRecoveredMessage(value, verified);
      persist(null);
    }
    return verified;
  } finally { if (session.value === current) working.value = false; }
}
export async function replayPending() {
  const value = pending.value, current = session.value;
  if (!value) throw new ApiError("当前没有可补交的请求", 400);
  const result = await send(value);
  if (session.value === current) rememberRecoveredMessage(value, result);
  return result;
}
export const commandState = { pending, working };

